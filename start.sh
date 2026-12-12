#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "Installing root dependencies..."
  npm install
fi

if [ ! -d "server/node_modules" ]; then
  echo "Installing server dependencies..."
  npm install --prefix server
fi

if [ ! -d "client/node_modules" ]; then
  echo "Installing client dependencies..."
  npm install --prefix client
fi

echo "Starting Talvy at http://localhost:5173 ..."
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 2 && xdg-open "http://localhost:5173") &
elif command -v open >/dev/null 2>&1; then
  (sleep 2 && open "http://localhost:5173") &
fi

npm run dev