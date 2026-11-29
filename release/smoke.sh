#!/usr/bin/env bash
# Runs inside the emulator job: install, open, walk the three screens, fail on a crash.
set -euo pipefail
APK="$1"
ANIM="${2:-off}"
PKG=app.aiquota.widget
OUT=smoke-out
mkdir -p "$OUT"

adb install -r "$APK"
adb shell cmd locale set-app-locales "$PKG" --locales zh-TW
adb logcat -c
adb shell am start -W -n "$PKG/com.usagelimits.MainActivity"
sleep 20

shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

# Tap the centre of the first on-screen element whose text or description equals $1.
tap() {
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null
  adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null
  local point
  point="$(python3 - "$OUT/ui.xml" "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
for node in ET.parse(sys.argv[1]).iter('node'):
    if sys.argv[2] in (node.get('text'), node.get('content-desc')):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
PY
)"
  [ -n "$point" ] || { echo "找不到畫面元素：$1" >&2; return 1; }
  adb shell input tap $point
  sleep "${TAP_WAIT:-4}"
}

shot 1-overview
if [ "${ANIM:-off}" = on ]; then
  # Animations are running: keep a frame taken while the screen is still sliding in.
  TAP_WAIT=0.25 tap "新增帳號"
  shot 2a-add-account-mid
  sleep 4
fi
[ "${ANIM:-off}" = on ] || tap "新增帳號"
shot 2-add-account
adb shell uiautomator dump /sdcard/ui.xml > /dev/null
adb pull /sdcard/ui.xml "$OUT/add-account.xml" > /dev/null
adb shell input keyevent KEYCODE_BACK
sleep 3
tap "設定"
shot 3-settings
tap "檢查更新" || true
shot 4-update-check
adb shell input swipe 540 1900 540 500 600
sleep 3
shot 5-settings-lower

adb logcat -d > "$OUT/logcat.txt"
if grep -E "FATAL EXCEPTION|Process: $PKG" "$OUT/logcat.txt"; then
  echo "App 發生閃退" >&2
  exit 1
fi
adb shell pidof "$PKG" > /dev/null || { echo "App 已不在執行" >&2; exit 1; }
adb shell dumpsys appwidget | grep -i "$PKG" | head -20 > "$OUT/widgets.txt" || true
echo "冒煙測試通過"
