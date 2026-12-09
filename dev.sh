#!/bin/sh
set -e
root=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
trap 'kill 0' INT TERM EXIT
(
  cd "$root/backend"
  exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
) &
(
  cd "$root/frontend"
  exec npm run dev -- --hostname 127.0.0.1 --port 3000
) &
wait
