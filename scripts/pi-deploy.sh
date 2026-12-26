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
#
# The script needs an ARM64 static binary. It builds one with rust-lld when the
# binary is missing. Each board needs 64-bit Raspberry Pi OS (aarch64) and SSH
# login with a key (BatchMode). If passwordless sudo works, the node is
# installed as a systemd service; otherwise it starts with nohup and a PID file.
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
    echo "Building the ARM64 static binary with rust-lld ..."
    RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes -C link-arg=-static" \
      cargo build --release --manifest-path "$ROOT/database/Cargo.toml" --target aarch64-unknown-linux-musl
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
ROLE=()
COUNT="${#TARGETS[@]}"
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
  echo "  $target: $arch, IP $address"
  TARGET+=("$target"); BOARD_USER+=("$user"); IP+=("$address"); ROLE+=("$role")
done
for index in "${!IP[@]}"; do
  for other in "${!IP[@]}"; do
    [ "$index" -lt "$other" ] && [ "${IP[$index]}" = "${IP[$other]}" ] && die "two boards report the same IP ${IP[$index]}; give each board a stable LAN address"
  done
done

build_arm

# Copy the binary to every board and the catalog to the leader.
for index in "${!TARGET[@]}"; do
  target="${TARGET[$index]}"
  say "Copying binary to $target"
  ssh_run "$target" "mkdir -p $DIR/node$((index + 1))"
  scp "${SCP_OPTS[@]}" "$ARM_BIN" "$target:$DIR/foodienod-db.new"
  ssh_run "$target" "chmod +x $DIR/foodienod-db.new && mv -f $DIR/foodienod-db.new $DIR/foodienod-db"
  if [ "$index" -eq 0 ]; then
    echo "  copying catalog to $target"
    scp "${SCP_OPTS[@]}" "$CATALOG" "$target:$DIR/catalog.json"
  fi
done

health_http() {
  curl -fsS -m 3 "http://$1:$HTTP_PORT/api/health" >/dev/null 2>&1
}

node_seq() {
  local target="$1"
  ssh_run "$target" "$DIR/foodienod-db stats --endpoint 127.0.0.1:$PORT 2>/dev/null" 2>/dev/null \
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
  local args="--role $role --listen 0.0.0.0:$PORT --data-dir $data_dir --snapshot-every 1000 --http-listen 0.0.0.0:$HTTP_PORT"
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
  local home_dir
  home_dir="$(ssh_run "$target" 'echo $HOME' | tr -d '\r')"
  local abs_dir="$home_dir/${DIR#\~/}"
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
    die "${ROLE[$index]} on ${TARGET[$index]} did not answer http://${IP[$index]}:$HTTP_PORT/api/health. Check: ssh ${TARGET[$index]} 'tail -40 $DIR/node$((index + 1)).log; journalctl -u $SERVICE -n 40 --no-pager'"
  fi
  echo "  healthy at http://${IP[$index]}:$HTTP_PORT"
done

# Import the catalog once through the leader, unless the leader already has data.
leader_seq="$(node_seq "${TARGET[0]}" || true)"
leader_seq="${leader_seq:-0}"
if [ "$DO_IMPORT" -eq 1 ] && [ "$leader_seq" -eq 0 ]; then
  say "Importing the catalog through the leader ${IP[0]}:$PORT"
  ssh_run "${TARGET[0]}" "$DIR/foodienod-db import --catalog $DIR/catalog.json --endpoint 127.0.0.1:$PORT"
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
  url="http://${IP[$index]}:$HTTP_PORT"
  API_URLS+=("$url")
  counts="$(curl -fsS -m 8 "$url/api/graph?limit=30" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const g=JSON.parse(s);const e=g.graph&&g.graph.edges;console.log(`${g.dishes.length} dishes, ${g.ingredients.length} ingredients, ${e?e.length:"?"} links`)}catch{console.log("bad JSON")}})')" \
    || die "API check failed for $url. Open TCP $HTTP_PORT on the board and keep the API on the LAN only."
  search="$(curl -fsS -m 8 "$url/api/search?q=paella&limit=3" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const r=JSON.parse(s);console.log((r.results||r.dishes||[]).length)}catch{console.log("?")}})')" || search="?"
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
echo "Keep TCP $PORT and $HTTP_PORT on the LAN only. Do not forward them from the internet."
echo "Serve the page on the LAN: python3 -m http.server 4173 --bind 0.0.0.0"
echo "Stop a node: ssh ${TARGET[0]} 'sudo systemctl stop $SERVICE' (or kill \$(cat $DIR/node1.pid) without systemd)"
