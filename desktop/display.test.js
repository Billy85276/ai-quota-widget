"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS, STRIPS, CHOICES, SWITCHES, PER_VENDOR, merge, load, rows, segments, segmentWidth, stripWidth, tooltip, placeStrip } = require("./display");

const account = (id, vendor, short, week, extra = {}) => ({ id, vendor, short: { used: short, resetAt: null }, long: { used: week, resetAt: null }, longKind: "week", fetchedAt: 1, ...extra });
const only = (...on) => ({ claude: on.includes("claude"), codex: on.includes("codex"), antigravity: on.includes("antigravity") });

test("預設：三家都勾、底部每週、警戒框、logo 背景；長條打開顯示 Claude、靠左、塞滿時擠開", () => {
  assert.deepEqual(DEFAULTS.icons, only("claude", "codex", "antigravity"));
  assert.deepEqual([DEFAULTS.content, DEFAULTS.frame, DEFAULTS.iconBg], ["week", true, "logo"]);
  assert.deepEqual([DEFAULTS.strip, DEFAULTS.stripVendor, DEFAULTS.stripSide, DEFAULTS.stripFull], ["G1", "claude", "left", "squeeze"]);
  assert.deepEqual([DEFAULTS.stripFrame, DEFAULTS.stripMix, DEFAULTS.stripCycle], [true, false, false]);
});

test("設定：舊版的檔案直接換成新預設，不認得的值忽略", () => {
  const old = { mode: "focus", logoPosition: "top", logoSize: "small", focusVendor: "codex", dualVendors: ["claude", "codex"] };
  assert.deepEqual(load(old), DEFAULTS);
  assert.deepEqual(load({ rev: 2, icons: "all", stripStyles: { claude: "G9", x: "G1" }, strip: "G6", frame: "yes", every: 7, floatAt: { x: "a" }, evil: 1 }), DEFAULTS);
  assert.deepEqual(load(null), DEFAULTS);
  assert.deepEqual(load("壞掉的檔案"), DEFAULTS);
});

test("升級：1.0.14 的設定套用一次新預設，原本開著的款式與靠右照舊；之後自己關掉的不再被打開", () => {
  const before = { content: "fill", frame: false, logoBg: true, strip: "off", stripSide: "auto", stripFrame: false, stripVendor: "codex" };
  const after = load(before);
  assert.deepEqual([after.content, after.frame, after.stripFrame, after.iconBg, after.strip, after.stripSide, after.stripVendor], ["week", true, true, "logo", "G1", "left", "codex"]);
  assert.deepEqual([load({ strip: "G4", stripSide: "right" }).strip, load({ strip: "G4", stripSide: "right" }).stripSide], ["G4", "right"]);
  const off = merge(after, { strip: "off", frame: false, content: "fill", iconBg: "plain" });
  assert.deepEqual(load(JSON.parse(JSON.stringify(off))), off);
});

test("設定：1.0.12 的圖示數量換成打勾", () => {
  assert.deepEqual(load({ count: "one", focusVendor: "codex" }).icons, only("codex"));
  assert.deepEqual(load({ count: "one", focusVendor: "auto" }).icons, DEFAULTS.icons);
  assert.deepEqual(load({ count: "three", focusVendor: "codex" }).icons, DEFAULTS.icons);
  // 新版自己存的檔，再讀回來不變。
  const mine = merge(DEFAULTS, { icons: only(), strip: "G1", stripMix: true, stripStyles: { claude: "G1", codex: "off", antigravity: "G3" }, stripSide: "float", floatAt: { x: 10.4, y: -3 } });
  assert.deepEqual(mine.floatAt, { x: 10, y: -3 });
  assert.deepEqual(load(JSON.parse(JSON.stringify(mine))), mine);
});

test("匯出的設定不帶這台電腦自己的東西", () => {
  const { PORTABLE } = require("./display");
  for (const key of ["primary", "floatAt", "seenVersion", "openedVersion", "installing", "rev"]) assert.ok(!PORTABLE.includes(key), key);
  for (const key of PORTABLE) assert.ok(key in DEFAULTS, key);
});

test("設定：每個選項與開關都改得動、改得回來", () => {
  for (const [key, values] of Object.entries(CHOICES)) for (const value of values) assert.equal(merge(DEFAULTS, { [key]: value })[key], value);
  for (const key of SWITCHES) for (const value of [true, false]) assert.equal(merge(DEFAULTS, { [key]: value })[key], value);
  for (const [key, values] of Object.entries(PER_VENDOR)) for (const vendor of Object.keys(DEFAULTS.icons)) for (const value of values) {
    const next = merge(DEFAULTS, { [key]: { [vendor]: value } })[key];
    assert.deepEqual(next, { ...DEFAULTS[key], [vendor]: value }, "只動那一家");
  }
  assert.deepEqual(DEFAULTS.icons, only("claude", "codex", "antigravity"), "預設值本身不能被改到");
});

test("圖示：八種打勾組合都存得住，包括全關", () => {
  for (let n = 0; n < 8; n++) {
    const icons = { claude: Boolean(n & 1), codex: Boolean(n & 2), antigravity: Boolean(n & 4) };
    assert.deepEqual(merge(DEFAULTS, { icons }).icons, icons);
  }
});

const shape = (settings) => segments(merge(DEFAULTS, settings)).map((s) => `${s.style}:${s.vendors.map((v) => v[0]).join("")}:${s.width}`);
test("長條一般模式：一款到底", () => {
  assert.deepEqual(shape({ strip: "off" }), []);
  assert.deepEqual(shape({}), ["G1:c:76"]);
  assert.deepEqual(shape({ strip: "G1", stripVendor: "codex" }), ["G1:c:76"]);
  for (const [style, width] of [["G3", 84], ["G4", 168], ["G5", 226]]) assert.deepEqual(shape({ strip: style }), [`${style}:cca:${width}`]);
});

test("長條進階：每家各選款式、可以關掉其中幾家，同款直疊的併成一塊", () => {
  const mix = (claude, codex, antigravity) => shape({ strip: "G3", stripMix: true, stripStyles: { claude, codex, antigravity } });
  assert.deepEqual(mix("G3", "G3", "G1"), ["G3:cc:84", "G1:a:76"], "兩家 G3、另一家 G1");
  assert.deepEqual(mix("G2", "G3", "G3"), ["G2:c:118", "G3:ca:84"]);
  assert.deepEqual(mix("G3", "G1", "G3"), ["G3:ca:84", "G1:c:76"], "中間隔一家也併在一起");
  assert.deepEqual(mix("G1", "G1", "off"), ["G1:c:76", "G1:c:76"], "G1 一家一塊");
  assert.deepEqual(mix("off", "G4", "off"), ["G4:c:63"]);
  assert.deepEqual(mix("off", "off", "off"), []);
  assert.equal(placeStrip({ found: true }, stripWidth([])).hide, "empty");
  assert.equal(segmentWidth("G5", 3), 226);
});

test("第一次打開進階：從目前的樣子開始；關掉再打開不會蓋掉選過的", () => {
  assert.deepEqual(shape({ strip: "G4", stripMix: true }), ["G4:cca:168"]);
  assert.deepEqual(shape({ strip: "G1", stripVendor: "codex", stripMix: true }), ["G1:c:76"]);
  let s = merge(DEFAULTS, { strip: "G4", stripMix: true });
  s = merge(s, { stripStyles: { codex: "G1" } });
  s = merge(merge(s, { stripMix: false }), { stripMix: true });
  assert.deepEqual(s.stripStyles, { claude: "G4", codex: "G1", antigravity: "G4" });
});

test("每家一列：用面板選的主帳號；沒有帳號或還沒讀到都不是 0", () => {
  const data = { accounts: [account("a", "claude", 10, 20), account("b", "claude", 70, 5), account("c", "codex", 0, 0, { fetchedAt: null })] };
  const [claude, codex, agy] = rows(data, { claude: "b" });
  assert.equal(claude.short, 70);
  assert.equal(rows(data)[0].short, 10);
  assert.equal(codex.short, null);
  assert.equal(agy.missing, true);
  assert.equal(rows(null).length, 3);
});

test("滑鼠提示：哪一家、用了多少、剩多少、幾點重置、何時更新，而且不超過 Windows 上限", () => {
  const now = new Date(2026, 11, 23, 14, 30).getTime();
  const row = { vendor: "antigravity", label: "Antigravity", plan: "Pro", month: false, short: 38.4, week: 84, shortReset: now + 3600e3, weekReset: now + 3 * 86400e3, fetchedAt: now, error: "" };
  const text = tooltip(row, {}, now);
  assert.equal(text, "Antigravity（Pro）\n5 小時 已用 38%，剩 62%｜15:30 重置\n每週 已用 84%，剩 16%｜12/26 14:30 重置\n14:30 更新");
  assert.ok(tooltip({ ...row, error: "x" }, { clock: "12" }, now).length <= 127);
  assert.match(tooltip({ ...row, short: null }, {}, now), /5 小時 沒有數字/);
  assert.equal(tooltip({ label: "Codex", missing: true }), "Codex：尚未登入");
});

// 使用者電腦實際量到的工作列：系統匣左邊 106 像素、開始鈕左邊 652 像素。
const W = Object.fromEntries(Object.keys(STRIPS).map((id) => [id, segmentWidth(id, 3)]));
const probe = { found: true, bar: [0, 1032, 1920, 1080], trayLeft: 1375, gaps: [[0, 652], [1269, 1375]], shown: 48, fullscreen: false };

test("長條位置：靠左放最左邊放得下的空位，靠右只放系統匣旁，不會自己跳邊", () => {
  const left = placeStrip(probe, W.G1, "left");
  assert.equal(left.x, 4);
  const right = placeStrip(probe, W.G1, "right");
  assert.equal(right.x + right.width + 4, 1375);
  assert.ok(right.y >= 1032 && right.y + right.height <= 1080);
  // 語音輸入多出麥克風圖示、系統匣旁放不下時：靠右回報放不下，而不是搬到左邊。
  const mic = { ...probe, trayLeft: 1343, gaps: [[0, 652], [1269, 1343]] };
  assert.equal(placeStrip(mic, W.G1, "right").hide, "noSpace");
  assert.equal(placeStrip(mic, W.G1, "left").x, 4);
  assert.ok(placeStrip(probe, W.G5, "right").hide);
});

test("長條位置：永遠不蓋到按鈕或系統匣", () => {
  for (const scale of [1, 1.1, 1.25, 1.5, 2]) for (const variant of Object.keys(STRIPS)) for (const side of ["right", "left"]) {
    const scaled = { ...probe, bar: [0, 1080 - 48 * scale, 1920, 1080], shown: 48 * scale };
    const spot = placeStrip(scaled, W[variant], side, scale);
    if (spot.hide) continue;
    assert.ok(probe.gaps.some(([a, b]) => spot.x >= a && spot.x + spot.width <= b), `${variant} ${side} ${scale}`);
  }
});

test("懸浮：預設在左下角，拖出螢幕外會拉回來", () => {
  const { floatSpot } = require("./display");
  const area = { x: 0, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(floatSpot(null, 76, area), { x: 8, y: 988, width: 76, height: 36 });
  assert.deepEqual(floatSpot({ x: 500, y: 200 }, 76, area), { x: 500, y: 200, width: 76, height: 36 });
  assert.deepEqual(floatSpot({ x: 5000, y: -900 }, 76, area), { x: 1844, y: 0, width: 76, height: 36 });
});

test("長條：放不下、全螢幕、自動隱藏、直式工作列、讀不到時都收起來並說明原因", () => {
  const narrow = placeStrip({ ...probe, gaps: [[1300, 1375]] }, W.G5);
  assert.deepEqual([narrow.hide, narrow.need, narrow.room], ["noSpace", 226, 67]);
  assert.equal(placeStrip({ ...probe, gaps: [] }, W.G1).hide, "noSpace");
  assert.equal(placeStrip({ ...probe, fullscreen: true }, W.G1).hide, "fullscreen");
  assert.equal(placeStrip({ ...probe, shown: 2 }, W.G1).hide, "autohide");
  assert.equal(placeStrip({ ...probe, bar: [0, 0, 48, 1080] }, W.G1).hide, "vertical");
  assert.equal(placeStrip({ ...probe, gaps: null }, W.G1).hide, "unknown");
  assert.equal(placeStrip(null, W.G1).hide, "noTaskbar");
  assert.equal(placeStrip(probe, 0).hide, "empty");
});

test("塞滿時：蓋住、浮在上方與擠開的位置", () => {
  const { forceStrip, slotSpot } = require("./display");
  const full = { found: true, bar: [0, 1032, 1920, 1080], trayLeft: 1200, gaps: [], shown: 48, fullscreen: false };
  assert.deepEqual(forceStrip(full, 84, "cover"), { x: 1112, y: 1038, width: 84, height: 36 });
  assert.equal(forceStrip(full, 84, "float").y, 992, "整條都在工作列上方");
  assert.equal(forceStrip(full, 84, "float", 1, "left").x, 4, "靠左就浮在左邊");
  const box = (x) => ({ x, y: 1032, width: 32, height: 48 });
  assert.deepEqual(slotSpot([box(1294), box(1230), box(1262)], full, 84), { x: 1236, y: 1038, width: 84, height: 36 }, "順序無關，置中");
  assert.deepEqual(slotSpot([box(1230), box(1262)], full, 84), { short: 20 });
  assert.equal(slotSpot([box(1230), box(1230), box(1230)], full, 84), null, "被收進「^」");
  assert.equal(slotSpot([box(1230), box(1262), box(1326)], full, 84), null, "中間夾了別的圖示");
  assert.equal(merge(DEFAULTS, { stripFull: "x" }).stripFull, "squeeze");
});
