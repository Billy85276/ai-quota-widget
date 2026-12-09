#!/usr/bin/env bash
# Runs inside the emulator job: install an OLDER build and let the app update itself from the
# published download page, then check that the installed version really changed.
set -euo pipefail
APK="$1"
PKG=app.aiquota.widget
OUT=smoke-out
mkdir -p "$OUT"

version() { adb shell dumpsys package "$PKG" | grep -m1 -oE 'versionCode=[0-9]+' | cut -d= -f2; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

# Tap the first element whose text equals one of the arguments, waiting up to a minute.
tap() {
  for _ in $(seq 1 12); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
    adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1 || true
    point="$(python3 - "$OUT/ui.xml" "$@" <<'PY'
import re, sys, xml.etree.ElementTree as ET
wanted = {w.lower() for w in sys.argv[2:]}
for node in ET.parse(sys.argv[1]).iter('node'):
    if (node.get('text') or '').lower() in wanted:
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
PY
)"
    if [ -n "$point" ]; then adb shell input tap $point; sleep 3; return 0; fi
    sleep 5
  done
  echo "找不到畫面元素：$*" >&2
  shot failed
  return 1
}

LATEST="$(curl -sS --max-time 30 https://ai-quota-widget-livid.vercel.app/update.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["versionCode"])')"
adb install -r "$APK"
# The one-time "install unknown apps" permission a person grants on the first update.
adb shell appops set "$PKG" REQUEST_INSTALL_PACKAGES allow
adb shell cmd locale set-app-locales "$PKG" --locales zh-TW
OLD="$(version)"
echo "installed $OLD, published $LATEST"
[ "$OLD" -lt "$LATEST" ] || { echo "要測更新，安裝的版本必須比線上版舊" >&2; exit 1; }

adb logcat -c
adb shell am start -W -n "$PKG/com.usagelimits.MainActivity"
sleep 10
shot 1-update-offer
tap "立即更新"
sleep 20
shot 2-system-installer
# On Android 12+ a later update of an app that installed itself needs no confirmation: then the version has already changed.
if [ "$(version)" != "$LATEST" ]; then tap "更新" "Update" "安裝" "Install"; else echo "silent update: no confirmation screen"; fi
for _ in $(seq 1 30); do
  [ "$(version)" = "$LATEST" ] && break
  sleep 3
done
NEW="$(version)"
echo "now installed: $NEW"
adb logcat -d > "$OUT/logcat.txt"
[ "$NEW" = "$LATEST" ] || { shot failed; echo "更新後版本不對" >&2; exit 1; }

# Close the installer's "App installed" window, then open the new version.
sleep 5
tap "Done" "完成" || echo "no installer window to close"
adb logcat -c
adb shell am start -W -n "$PKG/com.usagelimits.MainActivity"
sleep 15
shot 3-after-update
tap "設定"
# The settings page has two tall layout cards (real widget previews): scroll down a screen at a time,
# take a picture of each, switch the one-row widget to "rotation" when its choice shows up (two pictures a few
# seconds apart show the preview turning by itself), and stop when the update card is on screen.
sleep 3
shot 3a-settings-top
rotated=0
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  adb shell input swipe 540 1800 540 600 400; sleep 2
  shot "3b-settings-$i"
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
  adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1 || true
  if [ "$rotated" = 0 ] && grep -q 'text="輪播"' "$OUT/ui.xml"; then
    tap "輪播" || true
    sleep 1; shot 3d-rotate-a
    sleep 3; shot 3d-rotate-b
    rotated=1
    continue
  fi
  if grep -q 'text="檢查更新"' "$OUT/ui.xml"; then break; fi
done
tap "檢查更新"
sleep 8
shot 4-up-to-date
adb shell uiautomator dump /sdcard/ui.xml > /dev/null
adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null
adb logcat -d > "$OUT/logcat-after.txt"
adb shell pidof "$PKG" > /dev/null || { echo "更新後 App 沒有在執行" >&2; exit 1; }
if grep -E -A3 "FATAL EXCEPTION" "$OUT/logcat-after.txt" | grep -q "$PKG"; then echo "App 發生閃退" >&2; exit 1; fi
grep -q "已是最新版本" "$OUT/ui.xml" || { echo "更新後沒有顯示已是最新版本" >&2; exit 1; }
echo "更新實測通過：$OLD -> $NEW"
