#!/bin/sh
# Локальный Vite. В обычном zsh npm нет в PATH.
# Node на этой машине: ~/.local/node-v22.15.0-darwin-arm64/bin
# npm вызывает node через env, поэтому в PATH нужен весь каталог, не только путь к npm.
set -e
cd "$(dirname "$0")"
NODE_BIN="${HOME}/.local/node-v22.15.0-darwin-arm64/bin"
if ! command -v npm >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
  if [ -x "$NODE_BIN/npm" ] && [ -x "$NODE_BIN/node" ]; then
    PATH="$NODE_BIN:$PATH"
    export PATH
  else
    echo "npm не найден, каталога Node нет: $NODE_BIN" >&2
    echo "Откройте интерфейс Docker: http://127.0.0.1:8080" >&2
    exit 127
  fi
fi
npm install
exec npm run dev
