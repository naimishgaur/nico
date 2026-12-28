#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d .venv ]; then
  echo "Virtual environment missing — running ./setup.sh first..." >&2
  ./setup.sh
fi

# Validate config without launching the GUI when asked: ./run.sh --check
if [ "${1:-}" = "--check" ]; then
  exec .venv/bin/python main.py --check
fi

exec .venv/bin/python main.py "$@"
