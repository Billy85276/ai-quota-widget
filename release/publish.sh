#!/usr/bin/env bash
# Publish the newest successful cloud build to the public download page.
# Usage: bash release/publish.sh "這版改了什麼"
# Needs: gh (logged in), vercel (logged in). Only publish when users should update.
# BUILD_BRANCH=<branch> picks builds from another branch (default main).
# UPDATE_KIND=apk|content 標示這次是完整 App（要裝 APK，預設）還是只有內容更新；會顯示在使用者的更新提示上。
set -euo pipefail
cd "$(dirname "$0")/.."

NOTES="${1:?用法: bash release/publish.sh \"這版改了什麼\"}"
REPO="Billy85276/ai-quota-widget"
SITE="web"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# The newest successful build whose app sources equal the current commit's.
APP_PATHS=(app gradle shared third_party build.gradle.kts settings.gradle.kts gradle.properties)
RUN=""
RUNSHA=""
while read -r id sha; do
  if git diff --quiet "$sha" HEAD -- "${APP_PATHS[@]}" 2>/dev/null; then RUN="$id"; RUNSHA="$sha"; break; fi
done < <(gh run list -R "$REPO" --workflow build.yml --branch "${BUILD_BRANCH:-main}" --status success -L 20 \
  --json databaseId,headSha --jq '.[] | "\(.databaseId) \(.headSha)"')
git diff --quiet HEAD -- "${APP_PATHS[@]}" || { echo "App 程式有尚未提交的變更；先提交、推送並等打包完成。" >&2; exit 1; }
[ -n "$RUN" ] || { echo "找不到與目前 App 程式相符的成功打包；先推送並等打包完成。" >&2; exit 1; }

gh run download "$RUN" -R "$REPO" -n apk -D "$WORK"
SHA="$(sha256sum "$WORK/ai-quota.apk" | cut -d' ' -f1)"
[ "$SHA" = "$(cat "$WORK/sha256.txt")" ] || { echo "下載的安裝檔雜湊不符" >&2; exit 1; }

cp "$WORK/ai-quota.apk" "$SITE/ai-quota.apk"
NOTES="$NOTES" BUILD="$WORK/build.json" RUNSHA="$RUNSHA" REPO="$REPO" python -c '
import json, os
build = json.load(open(os.environ["BUILD"], encoding="utf-8"))
kind = os.environ.get("UPDATE_KIND", "apk")
assert kind in ("apk", "content"), "UPDATE_KIND 只能是 apk 或 content"
# 更新提示上的「查看改了什麼」連結：上一版發布的 commit → 這一版（沒有上一版紀錄就連到這次 commit）
repo, new = os.environ["REPO"], os.environ["RUNSHA"]
try:
    prev = json.load(open("web/update.json", encoding="utf-8")).get("commit", "")
except Exception:
    prev = ""
base = "https://github.com/" + repo
change = base + ("/compare/%s...%s" % (prev, new) if prev and prev != new else "/commit/" + new)
build.update(apkUrl="ai-quota.apk", notes=os.environ["NOTES"], kind=kind, sizeBytes=os.path.getsize("web/ai-quota.apk"), commit=new, changeUrl=change)
json.dump(build, open("web/update.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
'
cat "$SITE/update.json"; echo

(cd "$SITE" && vercel deploy --prod --yes > "$WORK/deploy.log" 2>&1) || { cat "$WORK/deploy.log" >&2; exit 1; }

BASE="${UPDATE_BASE_URL:-https://ai-quota-widget-livid.vercel.app}"
LIVE="$(curl -sS --max-time 30 "$BASE/update.json?t=$(date +%s)")"
echo "線上版本資訊：$LIVE"
echo "$LIVE" | grep -q "$SHA" || { echo "線上的版本資訊與本次安裝檔不符，請檢查 $BASE" >&2; exit 1; }
echo "完成：$BASE/"
