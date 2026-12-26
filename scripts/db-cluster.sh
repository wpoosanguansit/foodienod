#!/usr/bin/env bash
# Start, stop, and inspect a local three-node Foodienod database cluster.
# Each node keeps its own persistent data directory. One leader and two
# followers form a three-copy cluster; writes need a majority (2 of 3).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="${FOODIENOD_DB_BIN:-$ROOT/database/target/release/foodienod-db}"
BASE="${FOODIENOD_DB_CLUSTER_DIR:-$ROOT/.data/cluster}"
LOGS="$BASE/logs"
LEADER="127.0.0.1:7101"
NODE2="127.0.0.1:7102"
NODE3="127.0.0.1:7103"
HTTP1="127.0.0.1:7104"
HTTP2="127.0.0.1:7105"
HTTP3="127.0.0.1:7106"
PORTS=("$LEADER" "$NODE2" "$NODE3")
HTTP_PORTS=("$HTTP1" "$HTTP2" "$HTTP3")

build_if_needed() {
  if [ ! -x "$BIN" ]; then
    echo "Building $BIN ..."
    cargo build --release --manifest-path "$ROOT/database/Cargo.toml"
  fi
}

health() {
  "$BIN" health --endpoint "$1" >/dev/null 2>&1
}

wait_health() {
  local addr="$1"
  local tries="${2:-120}"
  local i=0
  while [ "$i" -lt "$tries" ]; do
    if health "$addr"; then
      return 0
    fi
    i=$((i + 1))
    sleep 0.25
  done
  return 1
}

pid_file() {
  echo "$BASE/node$1.pid"
}

is_running() {
  local file
  file="$(pid_file "$1")"
  if [ -f "$file" ]; then
    local pid
    pid="$(cat "$file")"
    if kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

start_node() {
  local index="$1"
  local role="$2"
  local listen="$3"
  shift 3
  local log="$LOGS/node$index.log"
  if is_running "$index"; then
    echo "node$index already running (pid $(cat "$(pid_file "$index")"))"
    return 0
  fi
  if lsof -nP -iTCP:"${listen##*:}" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "port ${listen##*:} is already in use; run '$0 down' or stop the other process first" >&2
    return 1
  fi
  nohup "$BIN" serve --role "$role" --listen "$listen" --data-dir "$BASE/node$index" "$@" >"$log" 2>&1 &
  echo $! >"$(pid_file "$index")"
  echo "started node$index ($role) on $listen, pid $(cat "$(pid_file "$index")")"
}

up() {
  build_if_needed
  mkdir -p "$BASE" "$LOGS"
  start_node 1 leader "$LEADER" --followers "$NODE2,$NODE3" --cluster-size 3 --snapshot-every 1000 --http-listen "$HTTP1"
  if ! wait_health "$LEADER"; then
    echo "leader did not become healthy; see $LOGS/node1.log" >&2
    tail -20 "$LOGS/node1.log" >&2 || true
    exit 1
  fi
  start_node 2 follower "$NODE2" --leader "$LEADER" --snapshot-every 1000 --http-listen "$HTTP2"
  start_node 3 follower "$NODE3" --leader "$LEADER" --snapshot-every 1000 --http-listen "$HTTP3"
  for addr in "$NODE2" "$NODE3"; do
    # A follower may replay its WAL and pull a full snapshot before it listens.
    if ! wait_health "$addr" 240; then
      echo "follower $addr did not become healthy; see logs in $LOGS" >&2
      exit 1
    fi
  done
  echo "cluster is up: leader $LEADER, followers $NODE2 and $NODE3"
  echo "read API: http://$HTTP1, http://$HTTP2, http://$HTTP3 (loopback only)"
  echo "data directories: $BASE/node1, $BASE/node2, $BASE/node3"
}

down() {
  for index in 3 2 1; do
    local file
    file="$(pid_file "$index")"
    if [ -f "$file" ]; then
      local pid
      pid="$(cat "$file")"
      if kill -0 "$pid" 2>/dev/null; then
        kill "$pid" 2>/dev/null || true
        for _ in $(seq 1 40); do
          if ! kill -0 "$pid" 2>/dev/null; then
            break
          fi
          sleep 0.1
        done
        if kill -0 "$pid" 2>/dev/null; then
          kill -9 "$pid" 2>/dev/null || true
        fi
        echo "stopped node$index (pid $pid); data kept in $BASE/node$index"
      fi
      rm -f "$file"
    fi
  done
}

status() {
  local codes=0
  for index in 1 2 3; do
    local addr="${PORTS[$((index - 1))]}"
    if health "$addr"; then
      echo "node$index $addr (HTTP http://${HTTP_PORTS[$((index - 1))]}):"
      "$BIN" health --endpoint "$addr"
      "$BIN" stats --endpoint "$addr" | grep -E '"(dishes|ingredients|links|seq|lastBatchId)"' || true
    else
      echo "node$index $addr: DOWN or not responding"
      codes=1
    fi
  done
  return "$codes"
}

logs() {
  for index in 1 2 3; do
    echo "--- node$index ---"
    tail -20 "$LOGS/node$index.log" 2>/dev/null || echo "(no log yet)"
  done
}

case "${1:-help}" in
  up) up ;;
  down) down ;;
  restart) down; up ;;
  status) status ;;
  logs) logs ;;
  *)
    echo "Usage: $0 {up|down|restart|status|logs}"
    echo "Environment: FOODIENOD_DB_BIN (binary path), FOODIENOD_DB_CLUSTER_DIR (data root)"
    exit 2
    ;;
esac
