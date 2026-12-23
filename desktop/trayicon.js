// 系統匣圖示：一家一顆，16×16 裡就看得到「哪一家、用了多少」。
// 兩種內容：fill＝左到右進度滿版（5 小時大數字）；week＝左邊品牌色柱＋背景由左到右填 5 小時＋底部每週進度條。
// 品牌色只用在底色與色柱，額度警戒色（綠→黃→橘→紅）只用在兩種進度，兩者不混在一起。
// 自己畫成 PNG（不靠外部圖檔）；以 16×16 的整數格設計，100% 縮放時每個點都落在像素格上。
"use strict";
const zlib = require("zlib");
const { LOGOS, SIZE: LOGO } = require("./logos");

const VENDORS = ["claude", "codex", "antigravity"];
const BRANDS = {
  claude: { label: "Claude", dark: [64, 24, 12], strip: [234, 107, 50] },
  codex: { label: "Codex", dark: [24, 22, 62], strip: [99, 102, 241] },
  antigravity: { label: "Antigravity", dark: [13, 44, 56], strip: [6, 182, 212] },
};
const COLORS = { ok: [34, 197, 94], mid: [234, 179, 8], high: [249, 115, 22], full: [239, 68, 68], none: [148, 163, 184] };
const NEUTRAL = [22, 26, 30], TRACK = [56, 65, 72], WHITE = [255, 255, 255], INK = [10, 12, 15], DOT = [239, 68, 68];
const ALERT_AT = 80;

const isKnown = (used) => typeof used === "number" && !Number.isNaN(used);
// 已用 %：<60 綠、60–80 黃、80–90 橘、≥90 紅。
function level(used) {
  if (!isKnown(used)) return "none";
  return used >= 90 ? "full" : used >= ALERT_AT ? "high" : used >= 60 ? "mid" : "ok";
}

const DIGITS_6x11 = {
  0: [".####.", "######", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "######", ".####."],
  1: ["..##..", ".###..", "####..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "######", "######"],
  2: [".####.", "######", "##..##", "....##", "...###", "..###.", ".###..", "###...", "##....", "######", "######"],
  3: [".####.", "######", "....##", "....##", "..###.", "..###.", "....##", "....##", "##..##", "######", ".####."],
  4: ["...##.", "..###.", ".##.##", "##..##", "##..##", "######", "######", "...##.", "...##.", "...##.", "...##."],
  5: ["######", "######", "##....", "##....", "#####.", "######", "....##", "....##", "##..##", "######", ".####."],
  6: [".####.", "######", "##....", "##....", "#####.", "######", "##..##", "##..##", "##..##", "######", ".####."],
  7: ["######", "######", "....##", "...##.", "...##.", "..##..", "..##..", ".##...", ".##...", ".##...", ".##..."],
  8: [".####.", "######", "##..##", "##..##", ".####.", ".####.", "##..##", "##..##", "##..##", "######", ".####."],
  9: [".####.", "######", "##..##", "##..##", "##..##", "######", ".#####", "....##", "....##", "######", ".####."],
};
const DIGITS_5x9 = {
  0: [".###.", "#####", "##.##", "##.##", "##.##", "##.##", "##.##", "#####", ".###."],
  1: [".##..", "###..", ".##..", ".##..", ".##..", ".##..", ".##..", "#####", "#####"],
  2: [".###.", "#####", "...##", "..##.", ".##..", "##...", "##...", "#####", "#####"],
  3: ["####.", "#####", "...##", ".###.", ".###.", "...##", "...##", "#####", "####."],
  4: ["..###", ".####", "##.##", "##.##", "#####", "#####", "...##", "...##", "...##"],
  5: ["#####", "#####", "##...", "####.", "#####", "...##", "...##", "#####", "####."],
  6: [".###.", "#####", "##...", "####.", "#####", "##.##", "##.##", "#####", ".###."],
  7: ["#####", "#####", "...##", "..##.", "..##.", ".##..", ".##..", ".##..", ".##.."],
  8: [".###.", "#####", "##.##", ".###.", ".###.", "##.##", "##.##", "#####", ".###."],
  9: [".###.", "#####", "##.##", "#####", ".####", "...##", "...##", "#####", ".###."],
};
const HUNDRED_14x10 = ["##..###...###.", "##.#####.#####", ".#.##.##.##.##", ".#.##.##.##.##", ".#.##.##.##.##", ".#.##.##.##.##", ".#.##.##.##.##", ".#.##.##.##.##", ".#.#####.#####", "###.###...###."];
const HUNDRED_12x9 = [".#..##...##.", "##.#..#.#..#", ".#.#..#.#..#", ".#.#..#.#..#", ".#.#..#.#..#", ".#.#..#.#..#", ".#.#..#.#..#", ".#.#..#.#..#", "###.##...##."];
const DASH = ["######", "######"];

function trim(rows) {
  const columns = [...rows[0]].map((_, c) => rows.some((r) => r[c] === "#"));
  return rows.map((r) => r.slice(columns.indexOf(true), columns.lastIndexOf(true) + 1));
}
/** 把數字排成點陣（# 有色、. 空）；讀不到＝一條短橫線。 */
function digits(value, font, maxWidth) {
  if (!isKnown(value)) return DASH;
  const n = Math.max(0, Math.min(100, Math.round(value)));
  if (n >= 100) return maxWidth >= 14 ? HUNDRED_14x10 : HUNDRED_12x9;
  const [a, b] = String(n).split("").map((d) => trim(font[d]));
  if (!b) return a;
  const gap = a[0].length + 1 + b[0].length <= maxWidth ? "." : "";
  return trim(a.map((r, i) => r + gap + b[i]));
}

// logoBg：背景放品牌 logo 原色（打開時不看 brandBg）。content：fill／week；brandBg：底色用品牌暗色（關掉＝中性深灰）；frame：≥80% 加警戒框；percent：顯示已用或剩餘。
const DEFAULTS = { content: "fill", logoBg: false, brandBg: true, frame: false, percent: "used" };

/** row：{ vendor, short, week }（已用 %，讀不到為 null）。回傳 (x, y) → [r,g,b,a(0–1)]，座標為 16×16 格。 */
function painter(row, options) {
  const { content, logoBg, brandBg, frame, percent } = { ...DEFAULTS, ...options };
  const brand = BRANDS[row.vendor];
  // 沒有 5 小時額度的方案（例如只有每週或每月）：大數字改放長週期的那一個。
  const main = isKnown(row.short) ? row.short : row.week;
  const show = (used) => (isKnown(used) ? Math.max(0, Math.min(100, percent === "left" ? 100 - used : used)) : null);
  const ground = brandBg ? brand.dark : NEUTRAL;
  const worst = Math.max(isKnown(row.short) ? row.short : 0, isKnown(row.week) ? row.week : 0);
  const mix = (under, over, alpha) => under.map((v, i) => v + (over[i] - v) * alpha);
  const at = (rows, x, y) => rows[y]?.[x] === "#";
  const logo = LOGOS[row.vendor];
  const picture = (x, y) => {
    const i = (Math.min(LOGO - 1, Math.floor((y / 16) * LOGO)) * LOGO + Math.min(LOGO - 1, Math.floor((x / 16) * LOGO))) * 4;
    return mix(NEUTRAL, [logo[i], logo[i + 1], logo[i + 2]], logo[i + 3] / 255);
  };
  let inside;

  if (logoBg) {
    // 整格都是 logo：由左到右疊上 5 小時的顏色；有每週時，底部 3 列改成每週進度條、數字縮小。
    const weekly = content === "week", value = show(main), glyph = digits(value, weekly ? DIGITS_5x9 : DIGITS_6x11, weekly ? 12 : 14);
    const cells = (used) => (used > 0 ? Math.max(1, Math.round((16 * used) / 100)) : 0);
    const x0 = Math.floor((16 - glyph[0].length) / 2), y0 = Math.floor(((weekly ? 12 : 16) - glyph.length) / 2);
    const fill = cells(value), week = cells(show(row.week));
    inside = (x, y) => {
      if (weekly && y >= 13) return x < week ? COLORS[level(row.week)] : TRACK;
      if (weekly && y >= 12) return NEUTRAL;
      const cx = Math.floor(x) - x0, cy = Math.floor(y) - y0;
      let color = picture(x, y);
      if (x < fill) {
        color = mix(color, COLORS[level(main)], 0.5);
        if (fill < 16 && x >= fill - 1) color = mix(color, WHITE, 0.45);
      }
      if (at(glyph, cx, cy)) return WHITE;
      if (at(glyph, cx - 1, cy) || at(glyph, cx + 1, cy) || at(glyph, cx, cy - 1) || at(glyph, cx, cy + 1)) return mix(color, INK, 0.82);
      return color;
    };
  } else if (content === "week") {
    // 色柱佔 0–2 格，右邊 4–15 格：上面 12 列是 5 小時的背景進度與數字，下面 3 列是每週。
    const value = show(main), glyph = digits(value, DIGITS_5x9, 12);
    const x0 = 4 + Math.floor((12 - glyph[0].length) / 2), y0 = glyph === DASH ? 5 : 2;
    const cells = (used) => (used > 0 ? Math.max(1, Math.round((12 * used) / 100)) : 0);
    const week = cells(show(row.week)), fill = cells(value);
    inside = (x, y) => {
      if (x < 3) return brand.strip;
      if (y >= 13) return x < 4 ? ground : x < 4 + week ? COLORS[level(row.week)] : TRACK;
      const cx = Math.floor(x) - x0, cy = Math.floor(y) - y0;
      let color = ground;
      if (x >= 4 && y < 12 && x < 4 + fill) color = mix(color, COLORS[level(main)], 0.66);
      if (at(glyph, cx, cy)) return glyph === DASH ? mix(color, WHITE, 0.6) : WHITE;
      if (at(glyph, cx - 1, cy) || at(glyph, cx, cy - 1) || at(glyph, cx - 1, cy - 1)) return mix(color, INK, 0.45); // 數字的影子
      return color;
    };
  } else {
    const value = show(main), fill = isKnown(value) ? Math.round((16 * value) / 100) : 0;
    const glyph = digits(value, DIGITS_6x11, 14);
    const x0 = Math.floor((16 - glyph[0].length) / 2), y0 = Math.floor((16 - glyph.length) / 2);
    inside = (x, y) => {
      const cx = Math.floor(x) - x0, cy = Math.floor(y) - y0;
      let color = ground;
      if (x < fill) {
        color = mix(color, COLORS[level(main)], 0.72);
        if (fill < 16 && x >= fill - 1) color = mix(color, WHITE, 0.45);
      }
      if (!brandBg && y < 2) color = brand.strip; // 中性底時用頂端一條細線認品牌
      if (at(glyph, cx, cy)) return glyph === DASH ? mix(color, WHITE, 0.6) : WHITE;
      if (at(glyph, cx - 1, cy) || at(glyph, cx + 1, cy) || at(glyph, cx, cy - 1) || at(glyph, cx, cy + 1)) return mix(color, INK, 0.82);
      return color;
    };
  }

  const alert = frame && worst >= ALERT_AT ? COLORS[level(worst)] : null;
  const R = 2;
  return (x, y) => {
    if (alert) {
      if (x >= 13 && y < 3) return [...DOT, 1];
      if (x < 1 || x >= 15 || y < 1 || y >= 15) return [...alert, 1];
    }
    const cx = x < R ? R : x > 16 - R ? 16 - R : x, cy = y < R ? R : y > 16 - R ? 16 - R : y;
    if ((x - cx) ** 2 + (y - cy) ** 2 > R * R) return [0, 0, 0, 0];
    return [...inside(x, y), 1];
  };
}

/** 回傳 size×size 的 RGBA 像素。 */
function pixels(size, row, options = {}) {
  const paint = painter(row, options);
  const out = Buffer.alloc(size * size * 4);
  const SS = 4, samples = SS * SS; // 每個像素取 4×4 個樣本做邊緣平滑
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let a = 0, r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = paint(((px + (sx + 0.5) / SS) / size) * 16, ((py + (sy + 0.5) / SS) / size) * 16);
          a += c[3]; r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3];
        }
      }
      if (a <= 0) continue;
      const base = (py * size + px) * 4;
      out[base] = Math.round(r / a);
      out[base + 1] = Math.round(g / a);
      out[base + 2] = Math.round(b / a);
      out[base + 3] = Math.round((a / samples) * 255);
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
const png = (size, row, options) => encodePng(size, pixels(size, row, options));

module.exports = { png, pixels, level, isKnown, digits, BRANDS, COLORS, DEFAULTS, VENDORS, ALERT_AT };
