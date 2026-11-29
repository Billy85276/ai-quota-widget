#!/usr/bin/env bash
# 只部署網站（網頁版、文件頁、桌面版安裝檔），不更動 APK 與 update.json。
# 用在：只改了 web/ 或桌面版，沒有改 Android 原生程式——不該讓手機使用者收到更新通知。
# 需要：vercel（已登入）。web/ 裡要已有 ai-quota.apk、update.json、desktop/（它們不進 git）。
set -euo pipefail
cd "$(dirname "$0")/../web"

for f in ai-quota.apk update.json desktop/latest.yml; do
  [ -f "$f" ] || { echo "web/$f 不存在：部署會讓下載連結消失。先跑一次 release/publish.sh 或補回檔案。" >&2; exit 1; }
done

BEFORE="$(sha256sum update.json | cut -d' ' -f1)"
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT
vercel deploy --prod --yes > "$LOG" 2>&1 || { cat "$LOG" >&2; exit 1; }
rm -f .env.local .gitignore

[ "$BEFORE" = "$(sha256sum update.json | cut -d' ' -f1)" ] || { echo "update.json 被改動了" >&2; exit 1; }
BASE="${UPDATE_BASE_URL:-https://ai-quota-widget-livid.vercel.app}"
LIVE="$(curl -sS --max-time 30 "$BASE/update.json?t=$(date +%s)")"
echo "線上版本資訊：$LIVE"
curl -sSI --max-time 30 "$BASE/ai-quota.apk" | head -1
echo "完成：$BASE"
