#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

fail() { printf 'Error: %s\n' "$1" >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || fail 'Python 3.12 or 3.13 is required.'
command -v node >/dev/null 2>&1 || fail 'Node.js 20.9 or later is required.'
command -v npm >/dev/null 2>&1 || fail 'npm is required; install it with Node.js.'

python_version="$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
case "$python_version" in
  3.12|3.13) ;;
  *) fail "Python 3.12 or 3.13 is required (found $python_version)." ;;
esac
node_version="$(node -p 'process.versions.node')"
node_major="${node_version%%.*}"
node_minor="$(printf '%s' "$node_version" | cut -d. -f2)"
if (( node_major < 20 || (node_major == 20 && node_minor < 9) )); then
  fail "Node.js 20.9 or later is required (found $node_version)."
fi

if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install --disable-pip-version-check -r backend/requirements.txt
.venv/bin/python scripts/get-models.py
npm ci --no-audit --no-fund

api_port="${ATTENDANCE_API_PORT:-8000}"
if ! [[ "$api_port" =~ ^[0-9]{1,5}$ ]] || (( api_port < 1 || api_port > 65535 )); then
  fail 'ATTENDANCE_API_PORT must be a valid TCP port.'
fi

if [[ -n "${ATTENDANCE_API_PORT:-}" || ! -f .next/BUILD_ID ]]; then
  npm run build
fi

api_pid=''
cleanup() {
  if [[ -n "$api_pid" ]] && kill -0 "$api_pid" 2>/dev/null; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port "$api_port" \
  --timeout-graceful-shutdown 4 --no-access-log &
api_pid=$!

ready=0
for _ in {1..40}; do
  if ! kill -0 "$api_pid" 2>/dev/null; then
    fail "The API failed to start on port $api_port. Check the port and config.toml."
  fi
  if .venv/bin/python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:$api_port/api/health', timeout=1)" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.25
done
(( ready == 1 )) || fail "The API did not become ready on port $api_port."

export NEXT_TELEMETRY_DISABLED=1
printf 'Open http://127.0.0.1:3000 in your browser. Press Ctrl+C here to stop both servers.\n'
if [[ "${1:-}" == "--development" ]]; then
  npm run dev
else
  npm run start
fi
