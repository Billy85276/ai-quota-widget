#!/usr/bin/env bash
# Publish the newest successful cloud build to the public download page.
# Usage: bash release/publish.sh "這版改了什麼"
# Needs: gh (logged in), vercel (logged in). Only publish when users should update.
set -euo pipefail
cd "$(dirname "$0")/.."

NOTES="${1:?用法: bash release/publish.sh \"這版改了什麼\"}"
REPO="Billy85276/ai-quota-widget"
SITE="release/site"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

HEAD_SHA="$(git rev-parse HEAD)"
RUN="$(gh run list -R "$REPO" --workflow build.yml --branch main --status success -L 20 \
  --json databaseId,headSha --jq ".[] | select(.headSha==\"$HEAD_SHA\") | .databaseId" | head -1)"
[ -n "$RUN" ] || { echo "目前的 commit ($HEAD_SHA) 沒有成功的雲端打包；先推送並等打包完成。" >&2; exit 1; }

gh run download "$RUN" -R "$REPO" -n apk -D "$WORK"
SHA="$(sha256sum "$WORK/ai-quota.apk" | cut -d' ' -f1)"
[ "$SHA" = "$(cat "$WORK/sha256.txt")" ] || { echo "下載的安裝檔雜湊不符" >&2; exit 1; }

cp "$WORK/ai-quota.apk" "$SITE/ai-quota.apk"
NOTES="$NOTES" BUILD="$WORK/build.json" python -c '
import json, os
build = json.load(open(os.environ["BUILD"], encoding="utf-8"))
build.update(apkUrl="ai-quota.apk", notes=os.environ["NOTES"])
json.dump(build, open("release/site/update.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
'
cat "$SITE/update.json"; echo

(cd "$SITE" && vercel deploy --prod --yes)

BASE="${UPDATE_BASE_URL:-https://ai-quota-widget-livid.vercel.app}"
LIVE="$(curl -sS --max-time 30 "$BASE/update.json?t=$(date +%s)")"
echo "線上版本資訊：$LIVE"
echo "$LIVE" | grep -q "$SHA" || { echo "線上的版本資訊與本次安裝檔不符，請檢查 $BASE" >&2; exit 1; }
echo "完成：$BASE/"
