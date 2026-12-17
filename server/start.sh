#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="$SCRIPT_DIR/.venv"

# Pick Python 3.12 / 3.11 / 3.10 for PyTorch & Demucs compatibility
PYTHON_BIN=""
for candidate in /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3.11 /opt/homebrew/bin/python3.10 /usr/local/bin/python3.12 /usr/local/bin/python3.11; do
  if [ -x "$candidate" ]; then
    PYTHON_BIN="$candidate"
    break
  fi
done

if [ -z "$PYTHON_BIN" ]; then
  echo "❌ 找不到 Python 3.10–3.12（PyTorch / Demucs 需要 Python 3.10–3.12）。"
  echo "   請先執行：brew install python@3.12"
  exit 1
fi

if [ ! -d "$VENV_DIR" ]; then
  echo "📦 建立虛擬環境 ($PYTHON_BIN) 並安裝 FastAPI + Meta Demucs..."
  "$PYTHON_BIN" -m venv "$VENV_DIR"
  "$VENV_DIR/bin/pip" install --upgrade pip
  "$VENV_DIR/bin/pip" install -r "$SCRIPT_DIR/requirements.txt"
fi

echo "🚀 啟動 RiffLab 本機 AI 分軌服務 (http://127.0.0.1:8765)..."
exec "$VENV_DIR/bin/python" "$SCRIPT_DIR/stem_server.py"
