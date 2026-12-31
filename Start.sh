#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077

fail() { echo "ENGRAM startup failed. $*" >&2; exit 1; }
command -v npm >/dev/null && node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' || fail 'Install Node.js 24 with npm.'
python=backend/.venv/bin/python
if [[ ! -x "$python" ]]; then
  command -v python3.12 >/dev/null || fail 'Install Python 3.12 with venv support.'
  python3.12 -m venv backend/.venv
fi
"$python" -c 'import sys; sys.exit(sys.version_info[:2] != (3,12))' || fail 'Recreate backend/.venv with Python 3.12.'

checksum() {
  "$python" -c 'import hashlib, pathlib, sys; print(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest())' "$1"
}
stamp=backend/.venv/requirements.sha256
hash=$(checksum backend/requirements.txt)
if [[ ! -f "$stamp" || $(cat "$stamp") != "$hash" ]]; then
  echo 'Installing the CPU engine. This can take several minutes.'
  "$python" -m pip install -r backend/requirements.txt
  echo "$hash" > "$stamp"
fi
stamp=node_modules/.engram-lock.sha256
hash=$(checksum package-lock.json)
if [[ ! -f node_modules/vite/bin/vite.js || ! -f "$stamp" || $(cat "$stamp") != "$hash" ]]; then
  npm ci --include=dev
  echo "$hash" > "$stamp"
fi

export ENGRAM_DATA="${ENGRAM_DATA:-${LOCALAPPDATA:-$HOME/.local/share}/ENGRAM}"
mkdir -p "$ENGRAM_DATA"
app=http://127.0.0.1:8765/
backend=''
frontend=''
stop_services() {
  for pid in "$frontend" "$backend"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
}
trap stop_services EXIT
trap 'exit 130' INT TERM HUP

# Refuse occupied ports before starting services that access local data.
"$python" - <<'PY'
import socket
for port in (8765, 8766):
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", port))
        except OSError:
            raise SystemExit(f"Cannot bind port {port}. Stop the existing service and retry.")
PY

"$python" -m uvicorn backend.api:create_app --factory --host 127.0.0.1 --port 8766 --no-access-log >"$ENGRAM_DATA/engine.log" 2>&1 &
backend=$!
node node_modules/vite/bin/vite.js >"$ENGRAM_DATA/vite.log" 2>&1 &
frontend=$!
ready() {
  "$python" - <<'PY'
import urllib.request as http
from urllib.error import URLError
client = http.build_opener(http.ProxyHandler({}))
try:
    request = http.Request("http://127.0.0.1:8765/engine/health", headers={
        "X-Engram-Request":"1", "Sec-Fetch-Site":"same-origin"})
    with client.open(request, timeout=2) as response:
        raise SystemExit(response.status != 200)
except (URLError, OSError):
    raise SystemExit(1)
PY
}
running() { kill -0 "$backend" 2>/dev/null && kill -0 "$frontend" 2>/dev/null; }
for ((i=0; i<90; i++)); do
  running || fail "Check engine.log and vite.log in $ENGRAM_DATA."
  if ready; then
    echo "ENGRAM is running at $app"
    echo 'Keep this window open. Press Ctrl+C to stop.'
    if [[ "${ENGRAM_NO_OPEN:-0}" != 1 ]]; then
      "$python" -m webbrowser -t "$app" || true
    fi
    while running; do sleep 1; done
    fail "A service stopped. Check logs in $ENGRAM_DATA."
  fi
  sleep 1
done
fail "Timed out. Check engine.log and vite.log in $ENGRAM_DATA."
