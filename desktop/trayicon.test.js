"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("zlib");
const { png, pixels, level, digits, BRANDS, COLORS, VENDORS } = require("./trayicon");

const at = (rgba, x, y, size = 16) => [...rgba.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
const near = (got, want, slack = 3) => want.every((v, i) => Math.abs(got[i] - v) <= slack);
const row = (vendor, short, week) => ({ vendor, short, week });

test("顏色分級：60 黃、80 橘、90 紅，讀不到為灰", () => {
  assert.deepEqual([0, 59.9, 60, 79.9, 80, 89.9, 90, 100, null, undefined, NaN].map(level), ["ok", "ok", "mid", "mid", "high", "high", "full", "full", "none", "none", "none"]);
});

test("PNG 結構正確且可解開（各種縮放）", () => {
  for (const size of [16, 18, 20, 24, 28, 32]) {
    const file = png(size, row("claude", 38, 12));
    assert.deepEqual([...file.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(file.readUInt32BE(16), size);
    const idat = file.indexOf("IDAT");
    assert.equal(zlib.inflateSync(file.subarray(idat + 4, idat + 4 + file.readUInt32BE(idat - 4))).length, (size * 4 + 1) * size);
  }
});

test("滿版：底色是各家自己的暗色，由左到右填到用量的位置", () => {
  for (const vendor of VENDORS) {
    const icon = pixels(16, row(vendor, 50, 0));
    assert.ok(near(at(icon, 15, 8), BRANDS[vendor].dark), `${vendor} 右邊是品牌底色`);
    const want = BRANDS[vendor].dark.map((v, i) => v + (COLORS.ok[i] - v) * 0.72);
    assert.ok(near(at(icon, 0, 8), want), `${vendor} 左邊是綠色進度`);
  }
  assert.ok(near(at(pixels(16, row("codex", 0, 90)), 0, 8), BRANDS.codex.dark), "0% 完全不填");
});

test("滿版：警戒色只出現在進度，不蓋掉品牌底色", () => {
  const icon = pixels(16, row("claude", 82, 0));
  const orange = BRANDS.claude.dark.map((v, i) => v + (COLORS.high[i] - v) * 0.72);
  assert.ok(near(at(icon, 1, 1), orange));
  assert.ok(near(at(icon, 15, 8), BRANDS.claude.dark));
});

test("關掉品牌底色：改中性底，頂端留一條品牌色", () => {
  const icon = pixels(16, row("antigravity", 0, 0), { brandBg: false });
  assert.ok(near(at(icon, 8, 0), BRANDS.antigravity.strip));
  assert.ok(near(at(icon, 1, 15 - 1), [22, 26, 30]));
});

test("加每週：左邊品牌色柱、底部每週進度條、5 小時高危時數字變色", () => {
  const icon = pixels(16, row("codex", 95, 50), { content: "week", brandBg: false });
  assert.ok(near(at(icon, 1, 8), BRANDS.codex.strip), "色柱");
  assert.ok(near(at(icon, 5, 14), COLORS.ok), "每週 50% 的左半是綠色");
  assert.ok(near(at(icon, 14, 14), [56, 65, 72]), "右半是空軌");
  let red = 0;
  for (let y = 2; y < 11; y++) for (let x = 4; x < 16; x++) if (near(at(icon, x, y), COLORS.full)) red++;
  assert.ok(red > 20, "數字是紅色");
  assert.ok(near(at(pixels(16, row("codex", 1, 1), { content: "week" }), 4, 14), COLORS.ok), "1% 也看得到一格");
});

test("警戒框：80% 起才出現，任一額度超過就算", () => {
  const edge = (r, frame) => at(pixels(16, r, { frame }), 0, 8);
  assert.ok(near(edge(row("claude", 10, 84), true), COLORS.high));
  assert.ok(near(edge(row("claude", 91, 5), true), COLORS.full));
  assert.ok(!near(edge(row("claude", 10, 79), true), COLORS.high));
  assert.ok(!near(edge(row("claude", 10, 84), false), COLORS.high), "開關關著就沒有");
  assert.ok(near(at(pixels(16, row("claude", 10, 84), { frame: true }), 14, 1), [239, 68, 68]), "右上紅點");
});

test("顯示剩餘：數字與長度改成剩餘，顏色仍看已用", () => {
  const used = pixels(16, row("claude", 95, 0)), left = pixels(16, row("claude", 95, 0), { percent: "left" });
  assert.ok(!used.equals(left));
  assert.ok(left.equals(pixels(16, row("claude", 95, 0), { percent: "left" })));
  assert.ok(near(at(left, 15, 8), BRANDS.claude.dark), "剩 5% 幾乎不填");
});

test("讀不到：畫一條短橫線，不當成 0；只有每週額度時改顯示每週", () => {
  const none = pixels(16, row("claude", null, null));
  assert.ok(!none.equals(pixels(16, row("claude", 0, 0))));
  assert.ok(near(at(none, 0, 8), BRANDS.claude.dark));
  assert.ok(pixels(16, row("codex", null, 40)).equals(pixels(16, row("codex", 40, 40))));
});

test("數字排版：0–100 都放得進格子", () => {
  const font = Object.fromEntries([...Array(10).keys()].map((d) => [d, Array(11).fill("######")]));
  for (let n = 0; n <= 100; n++) {
    const glyph = digits(n, font, 14);
    assert.ok(glyph[0].length <= 14 && glyph.every((r) => r.length === glyph[0].length), String(n));
  }
});
