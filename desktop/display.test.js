"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS, STRIPS, merge, rows, tightest, tooltip, placeStrip } = require("./display");

const account = (id, vendor, short, week, extra = {}) => ({ id, vendor, short: { used: short, resetAt: null }, long: { used: week, resetAt: null }, longKind: "week", fetchedAt: 1, ...extra });

test("預設：三家各一顆、滿版、長條與警戒框都關", () => {
  assert.equal(DEFAULTS.count, "three");
  assert.equal(DEFAULTS.content, "fill");
  assert.equal(DEFAULTS.strip, "off");
  assert.equal(DEFAULTS.frame, false);
});

test("設定：舊版的檔案直接換成新預設，不認得的值忽略", () => {
  const old = { mode: "focus", logoPosition: "top", logoSize: "small", focusVendor: "codex", dualVendors: ["claude", "codex"] };
  assert.deepEqual(merge(DEFAULTS, old), { ...DEFAULTS, focusVendor: "codex" });
  assert.deepEqual(merge(DEFAULTS, { count: "nine", strip: "G6", frame: "yes", every: 7, evil: 1 }), DEFAULTS);
  assert.deepEqual(merge(DEFAULTS, null), DEFAULTS);
});

test("設定：每個選項與開關都改得動、改得回來", () => {
  const { CHOICES, SWITCHES } = require("./display");
  for (const [key, values] of Object.entries(CHOICES)) for (const value of values) assert.equal(merge(DEFAULTS, { [key]: value })[key], value);
  for (const key of SWITCHES) for (const value of [true, false]) assert.equal(merge(DEFAULTS, { [key]: value })[key], value);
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

test("最吃緊的一家：5 小時與每週取較高者", () => {
  const list = rows({ accounts: [account("a", "claude", 60, 20), account("b", "codex", 5, 88), account("c", "antigravity", 70, 1)] });
  assert.equal(tightest(list).vendor, "codex");
  assert.equal(tightest(rows(null)).vendor, "claude");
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
const probe = { found: true, bar: [0, 1032, 1920, 1080], trayLeft: 1375, gaps: [[0, 652], [1269, 1375]], shown: 48, fullscreen: false };

test("長條位置：放得下就靠系統匣，放不下改到左邊空位", () => {
  const g1 = placeStrip(probe, "G1");
  assert.equal(g1.x + g1.width + 4, 1375);
  assert.ok(g1.x >= 1269 && g1.y >= 1032 && g1.y + g1.height <= 1080);
  const g5 = placeStrip(probe, "G5");
  assert.ok(g5.x + g5.width <= 652, "左邊空位");
  assert.ok(placeStrip(probe, "G1", "left").x < 652);
});

test("長條位置：永遠不蓋到按鈕或系統匣", () => {
  for (const scale of [1, 1.1, 1.25, 1.5, 2]) for (const variant of Object.keys(STRIPS)) for (const side of ["auto", "right", "left"]) {
    const scaled = { ...probe, bar: [0, 1080 - 48 * scale, 1920, 1080], shown: 48 * scale };
    const spot = placeStrip(scaled, variant, side, scale);
    if (spot.hide) continue;
    assert.ok(probe.gaps.some(([a, b]) => spot.x >= a && spot.x + spot.width <= b), `${variant} ${side} ${scale}`);
  }
});

test("長條：放不下、全螢幕、自動隱藏、直式工作列、讀不到時都收起來並說明原因", () => {
  const narrow = placeStrip({ ...probe, gaps: [[1300, 1375]] }, "G5");
  assert.deepEqual([narrow.hide, narrow.need, narrow.room], ["noSpace", 226, 67]);
  assert.equal(placeStrip({ ...probe, gaps: [] }, "G1").hide, "noSpace");
  assert.equal(placeStrip({ ...probe, fullscreen: true }, "G1").hide, "fullscreen");
  assert.equal(placeStrip({ ...probe, shown: 2 }, "G1").hide, "autohide");
  assert.equal(placeStrip({ ...probe, bar: [0, 0, 48, 1080] }, "G1").hide, "vertical");
  assert.equal(placeStrip({ ...probe, gaps: null }, "G1").hide, "unknown");
  assert.equal(placeStrip(null, "G1").hide, "noTaskbar");
  assert.equal(placeStrip(probe, "off").hide, "off");
});
