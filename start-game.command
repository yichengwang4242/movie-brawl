#!/bin/zsh

cd "$(dirname "$0")" || exit 1

if curl -fsS "http://127.0.0.1:4173/api/health" >/dev/null 2>&1; then
  open "http://127.0.0.1:4173"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Please install Node.js 20 or later."
  read -r "?Press Return to close..."
  exit 1
fi

echo "Starting Movie Brawl..."
(sleep 1; open "http://127.0.0.1:4173") &
node server.js
