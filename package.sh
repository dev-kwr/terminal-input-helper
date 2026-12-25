#!/bin/sh
# TerminalInputHelper を配布用に vsix パッケージ化する。
#
# 使い方: ./package.sh  →  dist/terminal-input-helper-v<version>.vsix
set -e
cd "$(dirname "$0")"

VERSION=$(node -pe "require('./package.json').version")
OUT_DIR="dist"
OUT="${OUT_DIR}/terminal-input-helper-v${VERSION}.vsix"

mkdir -p "$OUT_DIR"
rm -f "${OUT_DIR}"/terminal-input-helper-*.vsix

npx @vscode/vsce package -o "$OUT" --allow-missing-repository

echo ""
echo "created: $OUT"
