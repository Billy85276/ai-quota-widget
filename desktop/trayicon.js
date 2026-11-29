// 系統匣圖示：三根長條，由左到右是 Claude、Codex、Antigravity。
// 高度＝已用比例，顏色＝狀況（綠 <60、黃 60–80、橘 80–95、紅 ≥95；灰＝讀不到）。
// 自己畫成 PNG（不靠外部圖檔），掃一眼工作列就知道誰快用完了。
"use strict";
const zlib = require("zlib");

const COLORS = {
  ok: [16, 185, 129],
  mid: [234, 179, 8],
  high: [249, 115, 22],
  full: [239, 68, 68],
  none: [148, 163, 184],
};
const TRACK = [148, 163, 184];

function level(used) {
  if (typeof used !== "number" || Number.isNaN(used)) return "none";
  return used >= 95 ? "full" : used >= 80 ? "high" : used >= 60 ? "mid" : "ok";
}

// 以 16×16 為基準的座標：三根寬 4 的長條，左右各留 1，條間 1。
const BARS = [[1, 5], [6, 10], [11, 15]];
const TOP = 1, BOTTOM = 15, RADIUS = 1;

function insideRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
  const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** usedList：最多三個數字（或 null）。回傳 size×size 的 RGBA 像素。 */
function pixels(size, usedList) {
  const out = Buffer.alloc(size * size * 4);
  const SS = 4; // 每個像素取 4×4 個樣本做邊緣平滑
  const bars = BARS.map(([x0, x1], i) => {
    const used = usedList[i];
    const known = typeof used === "number" && !Number.isNaN(used);
    const height = known ? Math.max(2, Math.round((Math.min(100, Math.max(0, used)) / 100) * (BOTTOM - TOP))) : 3;
    return { x0, x1, color: COLORS[level(known ? used : null)], fillTop: BOTTOM - height };
  });
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let track = 0, fill = 0, fillColor = null;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = ((px + (sx + 0.5) / SS) / size) * 16, y = ((py + (sy + 0.5) / SS) / size) * 16;
          for (const bar of bars) {
            if (!insideRoundedRect(x, y, bar.x0, TOP, bar.x1, BOTTOM, RADIUS)) continue;
            if (y >= bar.fillTop) { fill++; fillColor = bar.color; } else track++;
            break;
          }
        }
      }
      const samples = SS * SS;
      const trackAlpha = (track / samples) * 0.5, fillAlpha = fill / samples;
      const alpha = fillAlpha + trackAlpha * (1 - fillAlpha);
      if (alpha <= 0) continue;
      const base = (py * size + px) * 4;
      for (let c = 0; c < 3; c++) {
        out[base + c] = Math.round(((fillColor ? fillColor[c] : 0) * fillAlpha + TRACK[c] * trackAlpha * (1 - fillAlpha)) / alpha);
      }
      out[base + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** 小型 PNG 編碼（RGBA、8 位元、無濾鏡）。 */
function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 位元深度
  header[9] = 6; // RGBA
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** 一張系統匣圖示的 PNG。 */
const png = (size, usedList) => encodePng(size, pixels(size, usedList));

module.exports = { png, pixels, level, COLORS };
