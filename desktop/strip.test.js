"use strict";
// 長條的畫法在網頁端（web/strip.js），這裡用同一份檔案測。
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULTS, merge, segments, segmentWidth } = require("./display");

const code = fs.readFileSync(path.join(__dirname, "..", "web", "strip.js"), "utf8");
const page = vm.createContext({ window: {}, document: {}, VENDOR_ICONS: { Claude: "c.png", Codex: "x.png", Gemini: "a.png" } });
const { STRIP_STYLES, stripHtml } = vm.runInContext(`${code}\n;({ STRIP_STYLES, stripHtml })`, page);

const VENDORS = ["claude", "codex", "antigravity"], RED = "#ef4444", ORANGE = "#f97316";
const rows = (...pairs) => VENDORS.map((vendor, i) => ({ vendor, short: pairs[i][0], week: pairs[i][1], month: false }));
const draw = (settings, list) => { const s = merge(DEFAULTS, settings); return stripHtml(segments(s), list, s); };
// 切出每一家自己的那一格（data-v 開頭到下一家之前）。
const cells = (html) => Object.fromEntries(html.split('data-v="').slice(1).map((part) => [part.slice(0, part.indexOf('"')), part]));
const framed = (cell) => /style="[^"]*?(?:border:1\.5px solid|outline:1px solid) (#[0-9a-f]{6})/.exec(cell.slice(0, cell.indexOf(">") + 1))?.[1] || "";

test("款式的寬度和主程式算的一致", () => {
  for (const [id, meta] of Object.entries(STRIP_STYLES)) assert.equal(meta.width, segmentWidth(id, 3), id);
});

test("警戒框：只框自己超過 80% 的那一家（每一款、一般與進階都一樣）", () => {
  const list = rows([12, 30], [100, 40], [5, 84]);
  const styles = [["G3", "G3", "G3"], ["G4", "G4", "G4"], ["G5", "G5", "G5"], ["G1", "G1", "G1"], ["G2", "G2", "G2"], ["G3", "G1", "G3"], ["G2", "G4", "G5"]];
  for (const [claude, codex, antigravity] of styles) {
    const all = cells(draw({ strip: "G3", stripMix: true, stripFrame: true, stripStyles: { claude, codex, antigravity } }, list)), name = [claude, codex, antigravity].join();
    assert.deepEqual([framed(all.claude), framed(all.codex), framed(all.antigravity)], ["", RED, ORANGE], name);
  }
  for (const strip of ["G3", "G4", "G5"]) {
    const html = draw({ strip, stripFrame: true }, list), all = cells(html);
    assert.deepEqual([framed(all.claude), framed(all.codex), framed(all.antigravity)], ["", RED, ORANGE], strip);
    assert.match(html, /^<div class="g-widget" style="[^"]*border:1px solid #3f484f"/, "整條的外框維持灰色");
    assert.equal(Object.values(cells(draw({ strip, stripFrame: false }, list))).some(framed), false, "開關關著就沒有");
  }
});

test("G1 自適應：每週到 80% 就同時顯示 5 小時與每週，寬度不變", () => {
  const both = (short, week, more) => { const html = draw({ strip: "G1", ...more }, rows([short, week], [0, 0], [0, 0])); return /<b/.test(html) ? "" : [...html.matchAll(/text-align:right">([^<]*)</g)].map((m) => m[1]).join("/"); };
  const big = (short, week, more) => { const html = draw({ strip: "G1", ...more }, rows([short, week], [0, 0], [0, 0])); return /<b[^>]*>([^<]*)<\/b>(?:<span[^>]*>([^<]*)<\/span>)?/.exec(html).slice(1, 3).join(""); };
  assert.equal(both(38, 84), "38/84");
  assert.equal(big(38, 79), "38%", "還沒到 80%");
  assert.equal(both(95, 85), "95/85", "5 小時更滿也一樣兩條都看得到");
  assert.match(draw({ strip: "G1" }, rows([38, 84], [0, 0], [0, 0])), /width:76px/);
  assert.equal(big(38, 84, { g1Week: false }), "38%", "開關關著就不換");
  assert.equal(both(38, 84, { percent: "left" }), "62/16", "顯示剩餘時換成剩餘");
  assert.equal(big(null, 40), "40週", "沒有 5 小時額度的方案，本來就只有每週");
  assert.equal(big(null, null), "–");
});

test("進階：只出現有選的那幾家", () => {
  const list = rows([1, 2], [3, 4], [5, 6]);
  assert.deepEqual(Object.keys(cells(draw({ strip: "G3", stripMix: true, stripStyles: { claude: "G3", codex: "off", antigravity: "G1" } }, list))), ["claude", "antigravity"]);
});
