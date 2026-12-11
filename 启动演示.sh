#!/bin/sh
# ClassFlow 演示入口（macOS / Linux）
# 需要 Python 3（绝大多数系统自带）。若没有 Python，可在仓库根目录执行任意静态服务，
# 但「课堂记录 / 答题记录」的零交互写入需要本脚本提供 /api/write。

cd "$(dirname "$0")" || exit 1

if command -v python3 >/dev/null 2>&1; then
  exec python3 tools/serve.py "$@"
elif command -v python >/dev/null 2>&1; then
  exec python tools/serve.py "$@"
else
  echo "未找到 Python。请安装 Python 3，或在仓库根目录用任意静态服务器打开 demo.html。"
  echo "提示：没有本地服务时，归档将退回「选择目录 / 下载归档包」，功能仍可用。"
  exit 1
fi
