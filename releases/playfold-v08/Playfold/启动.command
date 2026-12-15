#!/bin/zsh
set -u
cd -- "$(dirname -- "$0")"
candidates=()
if command -v node >/dev/null 2>&1; then candidates+=("$(command -v node)"); fi
candidates+=(/opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/v*/bin/node(NOn))
for node_path in "${candidates[@]}"; do
  if [[ -x "$node_path" ]] && "$node_path" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=18?0:1)' >/dev/null 2>&1; then
    exec "$node_path" scripts/launch.mjs
  fi
done
echo "未找到 Node.js 22.18 或更新版本，将打开离线工作台。"
open ./build/Playfold.html
