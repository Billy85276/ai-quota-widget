"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("zlib");
const { png, pixels, level } = require("./trayicon");

test("顏色分級", () => {
  assert.equal(level(0), "ok");
  assert.equal(level(59.9), "ok");
  assert.equal(level(60), "mid");
  assert.equal(level(80), "high");
  assert.equal(level(95), "full");
  assert.equal(level(null), "none");
  assert.equal(level(undefined), "none");
});

test("PNG 結構正確且可解開", () => {
  for (const size of [16, 20, 24, 32]) {
    const file = png(size, [10, 70, 99]);
    assert.deepEqual([...file.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(file.readUInt32BE(16), size);
    assert.equal(file.readUInt32BE(20), size);
    const idat = file.indexOf("IDAT");
    const length = file.readUInt32BE(idat - 4);
    const raw = zlib.inflateSync(file.subarray(idat + 4, idat + 4 + length));
    assert.equal(raw.length, (size * 4 + 1) * size);
  }
});

function pixel(rgba, size, x, y) {
  const i = (y * size + x) * 4;
  return [...rgba.subarray(i, i + 4)];
}

test("不同狀況畫出不同顏色，高度跟著用量", () => {
  const size = 16;
  const rgba = pixels(size, [10, 70, 99]);
  // 三根長條底部中央：綠、黃、紅
  const [g, y, r] = [pixel(rgba, size, 3, 14), pixel(rgba, size, 8, 14), pixel(rgba, size, 13, 14)];
  assert.ok(g[1] > g[0] && g[1] > 150 && g[3] === 255, `綠 ${g}`);
  assert.ok(y[0] > 200 && y[1] > 150 && y[2] < 50, `黃 ${y}`);
  assert.ok(r[0] > 200 && r[1] < 100 && r[3] === 255, `紅 ${r}`);
  // 用量低的那根上方只有半透明軌道；用量高的那根幾乎填滿
  assert.ok(pixel(rgba, size, 3, 3)[3] < 200);
  assert.equal(pixel(rgba, size, 13, 3)[3], 255);
});

test("沒有數據的那一家：長條照畫但是空的（只有淡淡的底，沒有顏色填充）；其他家照畫", () => {
  const size = 16;
  const rgba = pixels(size, [50, null, 70]);
  const empty = pixel(rgba, size, 8, 14); // 中間那根底部
  assert.ok(empty[3] > 100 && empty[3] < 160, `空長條應為半透明底 ${empty}`);
  assert.ok(Math.abs(empty[0] - 148) < 12 && Math.abs(empty[1] - 163) < 12, `空長條應是灰色底 ${empty}`);
  assert.ok(pixel(rgba, size, 3, 14)[3] === 255 && pixel(rgba, size, 13, 14)[3] === 255);
  // 三家都沒數據：三根空長條，不是一片空白
  const all = pixels(size, [null, undefined, null]);
  assert.ok(all.some((v, i) => i % 4 === 3 && v > 0), "三根空長條應該看得到");
  assert.ok(pixel(all, size, 3, 14)[3] < 200, "空長條不該有實心填色");
});

test("只顯示最吃緊的一家：左上大圖、右邊兩位數字、下面粗橫條", () => {
  const size = 16;
  const rgba = pixels(size, [10, 97, 40], { mode: "focus" });
  assert.ok(pixel(rgba, size, 3, 3)[3] > 200, "左上應有 Codex 小圖");
  // 數字「97」：9 的左上角那格（x=9,y=2）與 7 的右上角（x=15,y=2）要亮
  assert.ok(pixel(rgba, size, 9, 2)[3] === 255 && pixel(rgba, size, 15, 2)[3] === 255, "數字要畫出來");
  assert.ok(pixel(rgba, size, 10, 3)[3] === 0, "9 的中空處要是透明");
  const bar = pixel(rgba, size, 4, 13); // 橫條：97% → 紅，厚 7 格
  assert.ok(bar[0] > 200 && bar[1] < 100 && bar[3] === 255, `橫條應為紅色 ${bar}`);
  assert.ok(pixel(rgba, size, 8, 9)[3] === 255 && pixel(rgba, size, 8, 15)[3] === 255, "橫條至少 7 格厚");
  // 沒有任何數據：淡淡的小圖＋「--」＋空橫條
  const none = pixels(size, [null, null, null], { mode: "focus" });
  assert.ok(pixel(none, size, 11, 4)[3] > 0, "應畫出 -- 的橫線");
  assert.ok(pixel(none, size, 8, 12)[3] > 100 && pixel(none, size, 8, 12)[3] < 200, "空橫條只有半透明底");
});

test("單一項目可以指定要顯示哪一家：不是最吃緊的也照指定", () => {
  const size = 16;
  // Antigravity 最吃緊（97），但指定顯示 Claude（10）：數字是「10」、橫條是綠色、左上是 Claude 小圖
  const rgba = pixels(size, [10, 40, 97], { mode: "focus", focusVendor: "claude" });
  const auto = pixels(size, [10, 40, 97], { mode: "focus" });
  assert.notDeepEqual(rgba, auto, "指定 Claude 與自動（Antigravity）畫出來不一樣");
  const bar = pixel(rgba, size, 1, 13);
  assert.ok(bar[1] > bar[0] && bar[3] === 255, `10% 應是綠色 ${bar}`);
  assert.deepEqual(pixels(size, [10, 40, 97], { mode: "focus", focusVendor: "auto" }), auto, "auto 與沒設定相同");
  // 指定的那一家沒有數據：畫那一家的淡小圖與「--」，不會偷偷換成別家
  const none = pixels(size, [null, 40, 97], { mode: "focus", focusVendor: "claude" });
  assert.ok(pixel(none, size, 11, 4)[3] > 0, "應畫出 -- 的橫線");
  assert.ok(pixel(none, size, 8, 12)[3] > 100 && pixel(none, size, 8, 12)[3] < 200, "橫條是空的");
  assert.ok(pixel(none, size, 3, 3)[3] > 0 && pixel(none, size, 3, 3)[3] < 140, "Claude 小圖是淡的");
});

test("雙排：自動挑最吃緊的兩家、也可以指定哪兩家", () => {
  const { dualPick } = require("./trayicon");
  assert.deepEqual(dualPick([10, 40, 97], []), [1, 2], "自動＝最吃緊的兩家（Codex、Antigravity）");
  assert.deepEqual(dualPick([90, 40, 97], undefined), [0, 2]);
  assert.deepEqual(dualPick([null, 40, null], []), [0, 1], "沒數據的排後面：有數據的 Codex 先入選，再補 Claude");
  assert.deepEqual(dualPick([null, null, 30], []), [0, 2], "有數據的 Antigravity 入選，再補 Claude");
  assert.deepEqual(dualPick([10, 40, 97], ["antigravity", "claude"]), [0, 2], "指定兩家：依 Claude、Codex、Antigravity 的順序");
  assert.deepEqual(dualPick([10, 40, 97], ["claude"]), [1, 2], "只指定一家不算數，退回自動");
  assert.deepEqual(dualPick([10, 40, 97], ["claude", "claude"]), [1, 2], "重複的不算兩家");
  assert.deepEqual(dualPick([10, 40, 97], ["nope", "claude"]), [1, 2], "不認得的名字會被忽略");
});

test("雙排畫面：兩排各有小圖，數字顏色＝狀況；沒有第三排", () => {
  const size = 16;
  const rgba = pixels(size, [10, 40, 97], { mode: "dual", dualVendors: ["claude", "antigravity"] });
  const solid = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (pixel(rgba, size, x, y)[3] > 60) n++; return n; };
  assert.ok(solid(0, 0, 7, 7) > 20, "第一排左邊應有 Claude 小圖");
  assert.ok(solid(0, 9, 7, 16) > 10, "第二排左邊應有 Antigravity 小圖");
  // 第一排「10」＝綠色數字：1 的下橫（x=9..11、y=5）；第二排「97」＝紅色：9 的上橫（x=9..11、y=10）
  const g = pixel(rgba, size, 9, 5), r = pixel(rgba, size, 9, 10);
  assert.ok(g[3] === 255 && g[1] > g[0], `10 應是綠色數字 ${g}`);
  assert.ok(r[3] === 255 && r[0] > 200 && r[1] < 100, `97 應是紅色數字 ${r}`);
  // 兩排中間（y=7～8）是空的，不會黏在一起
  assert.equal(pixel(rgba, size, 3, 7)[3] === 0 || pixel(rgba, size, 3, 8)[3] === 0, true, "兩排之間留有空隙");
  // 沒有數據：淡小圖＋「--」，不是空白
  const none = pixels(size, [null, null, null], { mode: "dual" });
  assert.ok(none.some((v, i) => i % 4 === 3 && v > 0), "沒有數據也要畫出東西");
  // 設定放在別的欄位不影響（例如長條模式的小圖設定）
  assert.deepEqual(pixels(size, [10, 40, 97], { mode: "dual", logoPosition: "top" }), pixels(size, [10, 40, 97], { mode: "dual" }));
});

test("數字在淺色工作列改用深色，才看得到", () => {
  const dark = pixel(pixels(16, [45, 10, null], { mode: "focus" }), 16, 9, 2);
  const light = pixel(pixels(16, [45, 10, null], { mode: "focus", lightTaskbar: true }), 16, 9, 2);
  assert.ok(dark[0] > 200 && light[0] < 80, `深色工作列 ${dark}、淺色工作列 ${light}`);
});

test("沒有數據時小圖變淡（保留位置），有數據時是原本亮度", () => {
  const size = 32;
  const dim = pixel(pixels(size, [null, 50, 50], { logoPosition: "top", logoSize: "large" }), size, 5, 3);
  const lit = pixel(pixels(size, [50, 50, 50], { logoPosition: "top", logoSize: "large" }), size, 5, 3);
  assert.ok(dim[3] > 0 && dim[3] < lit[3] * 0.6, `dim ${dim[3]} lit ${lit[3]}`);
});

test("小圖放上緣或下緣：長條讓位、小圖有顏色、去背處透明", () => {
  const size = 32;
  const alphaAt = (rgba, x, y) => rgba[(y * size + x) * 4 + 3];
  const top = pixels(size, [50, 50, 50], { logoPosition: "top", logoSize: "large" });
  const bottom = pixels(size, [50, 50, 50], { logoPosition: "bottom", logoSize: "large" });
  const off = pixels(size, [50, 50, 50]);
  // 上緣：最上排有小圖（Claude 橘底不透明）；下緣：最下排仍有長條底
  assert.ok(alphaAt(top, 6, 4) > 200, "上緣應有 Claude 小圖");
  assert.ok(alphaAt(bottom, 6, 27) > 200, "下緣應有 Claude 小圖");
  // 關閉小圖時，與原本畫法完全相同
  assert.deepEqual(pixels(size, [50, 50, 50], { logoPosition: "off" }), off);
  // 小圖大小不同時像素不同
  assert.notDeepEqual(pixels(size, [50, 50, 50], { logoPosition: "top", logoSize: "small" }), top);
});

test("所有 JS 檔語法正確（避免再次出現字串被硬折行導致程式一啟動就當掉）", () => {
  const fs = require("fs");
  const path = require("path");
  const { execFileSync } = require("child_process");
  for (const file of fs.readdirSync(__dirname).filter((name) => name.endsWith(".js"))) {
    execFileSync(process.execPath, ["--check", path.join(__dirname, file)]);
  }
});
