#!/usr/bin/env bash
# Deploy the Foodienod database cluster to Raspberry Pi boards over SSH.
#
# One board  = single-node cluster (quorum 1).
# Three boards = one leader (first board) and two followers, 2-of-3 quorum.
#
# Usage:
#   scripts/pi-deploy.sh [options] <user@board1> [<user@board2> <user@board3>]
#
# Options:
#   --dir NAME        install folder in the board user's home (default: foodienod)
#   --port N          cluster TCP port on each board (default: 7101)
#   --http-port N     read API port on each board (default: 7104)
#   --identity FILE   SSH private key (default: ssh agent and ~/.ssh keys)
#   --build           rebuild the ARM64 binary before copying it
#   --no-import       do not import the catalog on the leader
#   --meta            set <meta name="foodienod-db-api"> in index.html to the
#                     board APIs and bump the service worker cache version
#   --tailnet         use each target's host as its cluster address (Tailscale IP
#                     or name); use this when the board firewall allows only tailscale0
#   --state-dir DIR   local folder for the cluster CA, node certs, and auth token
#                     (default: ~/.foodienod); keep it out of the repository
#
# Security (DB-08): every deploy sets up TLS, token auth, and an audit log.
# The script makes one cluster CA and one node certificate (signed by the CA,
# with the board IP in its SAN) plus a random auth token on this machine, then
# copies the CA cert, node cert/key, and token to each board. The node TCP port
# and the read API use TLS and require the token on every TCP command; the
# read API adds a per-IP rate limit. Writes, auth failures, snapshot transfers,
# and rate-limit hits go to ~/foodienod/audit.log on each board. The page must
# trust the cluster CA once: the script prints the command for macOS.
#
# The script needs an ARM64 static binary. It builds one with cargo-zigbuild
# (zig on PATH) when the binary is missing. Each board needs 64-bit Raspberry
# Pi OS (aarch64), openssl, and SSH login with a key (BatchMode). If
# passwordless sudo works, the node is installed as a systemd service;
# otherwise it starts with nohup and a PID file (start it again after reboot).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ARM_BIN="${FOODIENOD_DB_ARM_BIN:-$ROOT/database/target/aarch64-unknown-linux-musl/release/foodienod-db}"
CATALOG="$ROOT/data/catalog/catalog.json"
SERVICE="foodienod-db-node"
DIR="foodienod"
PORT=7101
HTTP_PORT=7104
IDENTITY=""
DO_IMPORT=1
WRITE_META=0
TAILNET=0
BUILD=0
STATE_DIR="${FOODIENOD_STATE_DIR:-$HOME/.foodienod}"
TARGETS=()

usage() {
  sed -n '2,/^set -euo/p' "${BASH_SOURCE[0]}" | grep '^#' | sed 's/^# \{0,1\}//'
}

die() {
  echo "error: $*" >&2
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) DIR="${2:?--dir needs a value}"; shift 2 ;;
    --port) PORT="${2:?--port needs a value}"; shift 2 ;;
    --http-port) HTTP_PORT="${2:?--http-port needs a value}"; shift 2 ;;
    --identity) IDENTITY="${2:?--identity needs a value}"; shift 2 ;;
    --build) BUILD=1; shift ;;
    --no-import) DO_IMPORT=0; shift ;;
    --meta) WRITE_META=1; shift ;;
    --tailnet) TAILNET=1; shift ;;
    --state-dir) STATE_DIR="${2:?--state-dir needs a value}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    --) shift; break ;;
    -*) die "unknown option $1 (try --help)" ;;
    *) TARGETS+=("$1"); shift ;;
  esac
done
while [ $# -gt 0 ]; do TARGETS+=("$1"); shift; done

[ "${#TARGETS[@]}" -ge 1 ] || { usage >&2; exit 2; }
[ "${#TARGETS[@]}" -le 3 ] || die "use 1 board (single node) or 3 boards (leader + 2 followers); got ${#TARGETS[@]}"
case "$DIR" in /*|*..*) die "--dir must be a folder name in the board user's home (for example foodienod)" ;; esac
case "$PORT$HTTP_PORT" in *[!0-9]*) die "ports must be numbers" ;; esac
[ "$PORT" != "$HTTP_PORT" ] || die "--port and --http-port must differ"
TLS_DIR="$STATE_DIR/tls"
TOKEN_FILE="$STATE_DIR/token"

SSH_OPTS=(-x -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -o LogLevel=ERROR)
SCP_OPTS=(-q -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -o LogLevel=ERROR)
if [ -n "$IDENTITY" ]; then
  SSH_OPTS+=(-i "$IDENTITY" -o IdentitiesOnly=yes)
  SCP_OPTS+=(-i "$IDENTITY" -o IdentitiesOnly=yes)
fi

say() { printf '\n== %s\n' "$*"; }
ssh_run() { local target="$1"; shift; ssh "${SSH_OPTS[@]}" "$target" "$@"; }

build_arm() {
  if [ "$BUILD" -eq 1 ] || [ ! -x "$ARM_BIN" ]; then
    cargo zigbuild --version >/dev/null 2>&1 || die "cargo-zigbuild is needed for the Pi build. Install: cargo install cargo-zigbuild (and zig on PATH)"
    echo "Building the ARM64 static binary with cargo-zigbuild ..."
    RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes -C link-arg=-static" \
      cargo zigbuild --release --manifest-path "$ROOT/database/Cargo.toml" --target aarch64-unknown-linux-musl
  fi
  [ -x "$ARM_BIN" ] || die "ARM64 binary not found at $ARM_BIN"
  if command -v file >/dev/null 2>&1; then
    file "$ARM_BIN" | grep -q 'ARM aarch64' || die "$ARM_BIN is not an ARM64 binary"
  fi
  [ -f "$CATALOG" ] || die "catalog not found at $CATALOG"
}

# Resolve user@host, the board IP (for cluster addresses), and the SSH user.
TARGET=()
BOARD_USER=()
IP=()
DNS=()
ROLE=()
COUNT="${#TARGETS[@]}"

node_dns_name() {
  ssh_run "$1" "if command -v tailscale >/dev/null 2>&1; then tailscale status --json 2>/dev/null | python3 -c 'import sys,json; print(json.load(sys.stdin)[\"Self\"][\"DNSName\"].rstrip(\".\"))' 2>/dev/null || true; fi" \
    | tr -d '\r' | grep -E '^[A-Za-z0-9.-]+$' | head -1 || true
}
for index in "${!TARGETS[@]}"; do
  raw="${TARGETS[$index]}"
  if [[ "$raw" == *@* ]]; then
    user="${raw%%@*}"
    host="${raw#*@}"
  else
    user="pi"
    host="$raw"
  fi
  target="$user@$host"
  [ "$index" -eq 0 ] && role="leader" || role="follower"
  say "Checking $target ($role)"
  arch="$(ssh_run "$target" 'uname -m' | tr -d '\r')" || die "cannot log in to $target with a key. Add your public key to the board (~/.ssh/authorized_keys) or pass --identity FILE."
  case "$arch" in
    aarch64|arm64) ;;
    *) die "$target reports '$arch'. Use 64-bit Raspberry Pi OS (aarch64)." ;;
  esac
  address="$host"
  if [ "$TAILNET" -eq 0 ]; then
    address="$(ssh_run "$target" "if command -v hostname >/dev/null 2>&1; then hostname -I 2>/dev/null | awk '{print \$1}'; fi; ip -4 -o addr show scope global 2>/dev/null | awk '\$2 != \"tailscale0\" {sub(/\\/.*/, \"\", \$4); print \$4}'" | tr -d '\r' | grep -E '^[0-9]+(\.[0-9]+){3}$' | head -1 || true)"
    [ -n "$address" ] || address="$host"
  fi
  dns="$(node_dns_name "$target")"
  echo "  $target: $arch, IP $address${dns:+, DNS $dns}"
  TARGET+=("$target"); BOARD_USER+=("$user"); IP+=("$address"); DNS+=("$dns"); ROLE+=("$role")
done
for index in "${!IP[@]}"; do
  for other in "${!IP[@]}"; do
    [ "$index" -lt "$other" ] && [ "${IP[$index]}" = "${IP[$other]}" ] && die "two boards report the same IP ${IP[$index]}; give each board a stable LAN address"
  done
done

build_arm

# Cluster CA, per-node certificates, and the shared auth token live on this
# machine under $STATE_DIR and are copied to each board. The CA key stays here.
ensure_pki() {
  command -v openssl >/dev/null 2>&1 || die "openssl is needed to create the cluster CA and node certificates"
  mkdir -p "$TLS_DIR"
  chmod 700 "$STATE_DIR" "$TLS_DIR" 2>/dev/null || true
  if [ ! -f "$TLS_DIR/ca.crt" ] || [ ! -f "$TLS_DIR/ca.key" ]; then
    echo "Creating the cluster CA in $TLS_DIR ..."
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$TLS_DIR/ca.key" 2>/dev/null \
      || die "cannot create the CA key"
    openssl req -x509 -new -key "$TLS_DIR/ca.key" -sha256 -days 3650 -subj "/CN=Foodienod DB CA" \
      -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" \
      -out "$TLS_DIR/ca.crt" 2>/dev/null || die "cannot create the cluster CA certificate"
    chmod 600 "$TLS_DIR/ca.key"
  fi
  if [ ! -f "$TOKEN_FILE" ]; then
    echo "Creating the cluster auth token in $TOKEN_FILE ..."
    (umask 077; openssl rand -hex 32 > "$TOKEN_FILE")
  fi
  chmod 600 "$TOKEN_FILE"
  for index in "${!IP[@]}"; do
    local n="$((index + 1))"
    local san="IP:127.0.0.1,IP:${IP[$index]},DNS:localhost"
    [ -n "${DNS[$index]:-}" ] && san="$san,DNS:${DNS[$index]}"
    local ext="$TLS_DIR/node$n.ext"
    printf 'basicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=%s\n' "$san" > "$ext"
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$TLS_DIR/node$n.key" 2>/dev/null \
      || die "cannot create the key for ${TARGET[$index]}"
    openssl req -new -key "$TLS_DIR/node$n.key" -subj "/CN=foodienod-node$n" -out "$TLS_DIR/node$n.csr" 2>/dev/null \
      || die "cannot create the certificate request for ${TARGET[$index]}"
    openssl x509 -req -in "$TLS_DIR/node$n.csr" -CA "$TLS_DIR/ca.crt" -CAkey "$TLS_DIR/ca.key" \
      -CAcreateserial -days 365 -sha256 -extfile "$ext" -out "$TLS_DIR/node$n.crt" 2>/dev/null \
      || die "cannot sign the certificate for ${TARGET[$index]}"
    chmod 600 "$TLS_DIR/node$n.key"
    rm -f "$TLS_DIR/node$n.csr" "$ext"
  done
  echo "  cluster CA: $TLS_DIR/ca.crt; token: $TOKEN_FILE (mode 600, not in the repository)"
}

ensure_pki

# Copy the binary to every board and the catalog to the leader.
for index in "${!TARGET[@]}"; do
  target="${TARGET[$index]}"
  say "Copying binary to $target"
  ssh_run "$target" "mkdir -p $DIR/node$((index + 1)) $DIR/tls && chmod 700 $DIR/tls"
  scp "${SCP_OPTS[@]}" "$ARM_BIN" "$target:$DIR/foodienod-db.new"
  ssh_run "$target" "chmod +x $DIR/foodienod-db.new && mv -f $DIR/foodienod-db.new $DIR/foodienod-db"
  n="$((index + 1))"
  scp "${SCP_OPTS[@]}" "$TLS_DIR/ca.crt" "$TLS_DIR/node$n.crt" "$TLS_DIR/node$n.key" "$target:$DIR/tls/"
  scp "${SCP_OPTS[@]}" "$TOKEN_FILE" "$target:$DIR/token"
  ssh_run "$target" "chmod 600 $DIR/token $DIR/tls/node$n.key && chmod 644 $DIR/tls/ca.crt $DIR/tls/node$n.crt"
  if [ "$index" -eq 0 ]; then
    echo "  copying catalog to $target"
    scp "${SCP_OPTS[@]}" "$CATALOG" "$target:$DIR/catalog.json"
  fi
done

health_http() {
  curl -fsS -m 5 --cacert "$TLS_DIR/ca.crt" "https://$1:$HTTP_PORT/api/health" >/dev/null 2>&1
}

node_seq() {
  local target="$1"
  ssh_run "$target" "$DIR/foodienod-db stats --endpoint 127.0.0.1:$PORT --token-file $DIR/token --tls-ca $DIR/tls/ca.crt 2>/dev/null" 2>/dev/null \
    | tr -d ' \n' | sed -n 's/.*"seq":\([0-9]*\).*/\1/p'
}

wait_http() {
  local address="$1" tries="${2:-120}" i=0
  while [ "$i" -lt "$tries" ]; do
    health_http "$address" && return 0
    i=$((i + 1)); sleep 1
  done
  return 1
}

wait_seq() {
  local target="$1" want="$2" tries="${3:-240}" i=0 got=""
  while [ "$i" -lt "$tries" ]; do
    got="$(node_seq "$target" || true)"
    [ -n "$got" ] && [ "$got" -ge "$want" ] && return 0
    i=$((i + 1)); sleep 1
  done
  return 1
}

start_node() {
  local index="$1"
  local target="${TARGET[$index]}"
  local role="${ROLE[$index]}"
  local data_dir="$DIR/node$((index + 1))"
  local n="$((index + 1))"
  local home_dir
  home_dir="$(ssh_run "$target" 'echo $HOME' | tr -d '\r')"
  local abs_dir="$home_dir/${DIR#\~/}"
  local args="--role $role --listen 0.0.0.0:$PORT --data-dir $data_dir --snapshot-every 1000 --http-listen 0.0.0.0:$HTTP_PORT --tls-cert $abs_dir/tls/node$n.crt --tls-key $abs_dir/tls/node$n.key --tls-ca $abs_dir/tls/ca.crt --token-file $abs_dir/token --audit-log $abs_dir/audit.log"
  if [ "$role" = "leader" ]; then
    local followers="" other
    for other in "${!IP[@]}"; do
      [ "$other" -ne 0 ] && followers="${followers:+$followers,}${IP[$other]}:$PORT"
    done
    args="$args --cluster-size $COUNT"
    [ -n "$followers" ] && args="$args --followers $followers"
  else
    args="$args --leader ${IP[0]}:$PORT"
  fi
  say "Starting $role on $target ($args)"
  local unit="[Unit]
Description=Foodienod database node ($role)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${BOARD_USER[$index]}
WorkingDirectory=$abs_dir
ExecStart=$abs_dir/foodienod-db serve $args
Restart=always
RestartSec=3
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target"
  local service_ok=0
  if ssh_run "$target" "systemctl --version >/dev/null 2>&1 && sudo -n true 2>/dev/null"; then
    printf '%s\n' "$unit" | ssh_run "$target" "cat > $DIR/$SERVICE.service" \
      && ssh_run "$target" "sudo -n install -m 644 $DIR/$SERVICE.service /etc/systemd/system/$SERVICE.service && sudo -n systemctl daemon-reload && sudo -n systemctl enable $SERVICE >/dev/null 2>&1 || true; sudo -n systemctl restart $SERVICE" \
      && service_ok=1
  fi
  if [ "$service_ok" -eq 1 ]; then
    echo "  installed as systemd service $SERVICE (starts on boot)"
  else
    echo "  no passwordless sudo; starting with nohup (start it again after a reboot)"
    ssh_run "$target" "cd $abs_dir && if [ -f node.pid ] && kill -0 \$(cat node.pid) 2>/dev/null; then kill \$(cat node.pid) || true; sleep 1; fi; nohup ./foodienod-db serve $args > node.log 2>&1 < /dev/null & echo \$! > node.pid"
  fi
}

# Start the leader first, then each follower. Followers sync from the leader.
for index in "${!TARGET[@]}"; do
  start_node "$index"
  if ! wait_http "${IP[$index]}" 120; then
    die "${ROLE[$index]} on ${TARGET[$index]} did not answer https://${IP[$index]}:$HTTP_PORT/api/health. Check: ssh ${TARGET[$index]} 'tail -40 $DIR/node$((index + 1)).log; journalctl -u $SERVICE -n 40 --no-pager'"
  fi
  echo "  healthy at https://${IP[$index]}:$HTTP_PORT"
done

# Import the catalog once through the leader, unless the leader already has data.
leader_seq="$(node_seq "${TARGET[0]}" || true)"
leader_seq="${leader_seq:-0}"
if [ "$DO_IMPORT" -eq 1 ] && [ "$leader_seq" -eq 0 ]; then
  say "Importing the catalog through the leader ${IP[0]}:$PORT"
  ssh_run "${TARGET[0]}" "$DIR/foodienod-db import --catalog $DIR/catalog.json --endpoint 127.0.0.1:$PORT --token-file $DIR/token --tls-ca $DIR/tls/ca.crt"
  leader_seq="$(node_seq "${TARGET[0]}")" || die "cannot read stats from the leader after import"
  echo "  import done: seq $leader_seq"
elif [ "$DO_IMPORT" -eq 1 ]; then
  echo "Leader already has data (seq $leader_seq); skipping import."
else
  echo "Import skipped (--no-import)."
fi

if [ "$leader_seq" -gt 0 ]; then
  for index in 1 2; do
    [ "$index" -lt "$COUNT" ] || continue
    if ! wait_seq "${TARGET[$index]}" "$leader_seq" 240; then
      die "follower ${TARGET[$index]} did not reach seq $leader_seq. Check: ssh ${TARGET[$index]} 'tail -40 $DIR/node$((index + 1)).log; journalctl -u $SERVICE -n 40 --no-pager'"
    fi
    echo "  follower ${IP[$index]} is at seq $(node_seq "${TARGET[$index]}")"
  done
fi

say "Checking the read API on each board"
API_URLS=()
for index in "${!IP[@]}"; do
  url="https://${IP[$index]}:$HTTP_PORT"
  API_URLS+=("$url")
  counts="$(curl -fsS -m 8 --cacert "$TLS_DIR/ca.crt" "$url/api/graph?limit=30" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const g=JSON.parse(s);const e=g.graph&&g.graph.edges;console.log(`${g.dishes.length} dishes, ${g.ingredients.length} ingredients, ${e?e.length:"?"} links`)}catch{console.log("bad JSON")}})')" \
    || die "API check failed for $url. Check the node log on ${TARGET[$index]} and that $TLS_DIR/ca.crt matches the node certificate."
  search="$(curl -fsS -m 8 --cacert "$TLS_DIR/ca.crt" "$url/api/search?q=paella&limit=3" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const r=JSON.parse(s);console.log((r.results||r.dishes||[]).length)}catch{console.log("?")}})')" || search="?"
  echo "  $url: start graph ${counts}; search 'paella' returned $search"
  if [ "$leader_seq" -gt 0 ] && [ "$counts" = "0 dishes, 0 ingredients, 0 links" ]; then
    die "$url returned an empty graph. Check the node log on ${TARGET[$index]}."
  fi
done

META_CONTENT="$(IFS=,; echo "${API_URLS[*]}")"
say "Page meta for Raspberry Pi read API"
echo "  <meta name=\"foodienod-db-api\" content=\"$META_CONTENT\">"

if [ "$WRITE_META" -eq 1 ]; then
  say "Updating index.html ($META_CONTENT)"
  FOODIENOD_META="$META_CONTENT" ROOT="$ROOT" node -e '
const fs = require("fs");
const path = require("path");
const root = process.env.ROOT;
const meta = process.env.FOODIENOD_META;
const page = path.join(root, "index.html");
let html = fs.readFileSync(page, "utf8");
const tag = /(<meta name="foodienod-db-api" content=")([^"]*)(">)/;
const found = html.match(tag);
if (!found) { console.error("meta foodienod-db-api not found in index.html"); process.exit(1); }
if (found[2] === meta) {
  console.log("  index.html already points at these boards");
} else {
  html = html.replace(tag, `$1${meta}$3`);
  fs.writeFileSync(page, html);
  console.log("  index.html foodienod-db-api = " + meta);
  const swFile = path.join(root, "sw.js");
  let sw = fs.readFileSync(swFile, "utf8");
  const cache = sw.match(/foodienod-shell-v(\d+)/);
  if (cache) {
    const next = `foodienod-shell-v${Number(cache[1]) + 1}`;
    sw = sw.replace(/foodienod-shell-v\d+/g, next);
    fs.writeFileSync(swFile, sw);
    console.log("  service worker cache is now " + next + " (reload the page once)");
  }
}
'
fi

say "Done"
echo "Cluster: ${COUNT} board(s); leader ${IP[0]}:$PORT; APIs: $META_CONTENT"
echo "Security: TLS with the cluster CA, token auth on TCP, audit log on each board."
echo "  CA certificate: $TLS_DIR/ca.crt   token: $TOKEN_FILE (mode 600; never commit it)"
echo "  Audit log: ssh ${TARGET[0]} 'tail -20 $DIR/audit.log'"
echo "Trust the cluster CA once on each device that opens the page:"
echo "  macOS: sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain $TLS_DIR/ca.crt"
echo "  (or open ${API_URLS[0]}/api/health in the browser and accept the certificate warning for that board)"
echo "Keep TCP $PORT and $HTTP_PORT on the private network only. Do not forward them from the internet."
echo "Build and serve the page: npm run build, then npm start (or python3 -m http.server 4173 --bind 0.0.0.0 --directory dist)"
echo "Stop a node: ssh ${TARGET[0]} 'sudo systemctl stop $SERVICE' (or kill \$(cat $DIR/node1.pid) without systemd)"
