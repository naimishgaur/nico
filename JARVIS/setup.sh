#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

PY=""
for cand in python3.13 python3.12 python3.11 python3; do
  if command -v "$cand" >/dev/null 2>&1; then
    ver=$("$cand" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
    major_ok=$(printf '%s' "$ver" | awk -F. '$1==3 && $2>=11')
    if [ -n "$major_ok" ]; then PY="$cand"; break; fi
  fi
done
if [ -z "$PY" ]; then
  echo "ERROR: Python >= 3.11 not found. Install via: brew install python@3.12" >&2
  exit 1
fi
echo "Using $PY ($($PY --version))"

[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

mkdir -p data
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example — add your GEMINI_API_KEY (https://aistudio.google.com/apikey)"
fi

echo "Running health check (demo mode is fine without a key)..."
.venv/bin/python main.py --check || true
echo
echo "Setup complete. Launch with ./run.sh"
echo "macOS permissions: grant Microphone/Camera in System Settings > Privacy & Security when prompted."
