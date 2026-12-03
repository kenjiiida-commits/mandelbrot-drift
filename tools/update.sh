#!/bin/bash
# Claude から届いた zip を取りこんで、そのまま GitHub に反映する。
# 使い方:  bash tools/update.sh 版の番号 "変更の説明"
# 例:      bash tools/update.sh 3.0.0 "ライブ壁紙を追加"
# 「ダウンロード」フォルダにある、いちばん新しい mandelbrot_drift_github*.zip を使う。
set -e
cd "$(dirname "$0")/.."
if [ -z "$1" ]; then
  echo "版の番号を付けてください。例: bash tools/update.sh 3.0.0 \"変更の説明\""
  exit 1
fi
DL="$HOME/ダウンロード"
[ -d "$DL" ] || DL="$HOME/Downloads"
Z=$(ls -t "$DL"/mandelbrot_drift_github*.zip 2>/dev/null | head -1)
if [ -z "$Z" ]; then
  echo "「ダウンロード」フォルダに mandelbrot_drift_github.zip が見つかりません。"
  exit 1
fi
echo "== 使うzip: $Z"
rm -rf /tmp/md && mkdir /tmp/md
unzip -q "$Z" -d /tmp/md
cp -r /tmp/md/mandelbrot_drift/. .
# Android側の録画などのプログラムを、識別名に合わせて置き直す（何度やっても大丈夫）
bash tools/setup_recorder.sh >/dev/null
exec bash tools/release.sh "$@"
