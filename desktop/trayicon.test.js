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

test("讀不到的長條是灰色矮條，四周透明", () => {
  const size = 16;
  const rgba = pixels(size, [null, undefined, null]);
  const base = pixel(rgba, size, 3, 14);
  assert.ok(Math.abs(base[0] - 148) < 8 && base[3] === 255);
  assert.equal(pixel(rgba, size, 0, 0)[3], 0);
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
