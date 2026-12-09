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

// 以 16×16 為基準的座標。
const BARS = [[1, 5], [6, 10], [11, 15]]; // 三根寬 4 的長條，左右各留 1，條間 1
const TOP = 1, BOTTOM = 15, RADIUS = 1;
const VENDORS = ["claude", "codex", "antigravity"];
const LOGO_SIZES = { small: 4, medium: 5, large: 16 / 3 }; // 小圖邊長（16 格座標）；large＝剛好占滿三分之一寬
// mode：bars＝三根長條（可加小圖）；focus＝只畫一家（大圖＋數字＋一條橫條）；dual＝雙排，畫兩家（每排小圖＋有顏色的數字）；app＝固定的程式圖示（由主程式處理）
// focusVendor：focus 要畫哪一家（auto＝最吃緊的那一家）；dualVendors：dual 要畫哪兩家（空陣列＝最吃緊的兩家）
const DEFAULTS = { mode: "bars", logoPosition: "off", logoSize: "medium", lightTaskbar: false, focusVendor: "auto", dualVendors: [] }; // logoPosition：off／top／bottom
const MISSING_ALPHA = 0.3; // 沒有數據的那一家：小圖淡淡地放著、長條畫成空的


// 3×5 點陣數字；每個字串是 5 列、每列 3 格（# 有色、. 空）
const DIGITS = {
  0: ["###", "#.#", "#.#", "#.#", "###"], 1: [".#.", "##.", ".#.", ".#.", "###"], 2: ["###", "..#", "###", "#..", "###"],
  3: ["###", "..#", ".##", "..#", "###"], 4: ["#.#", "#.#", "###", "..#", "..#"], 5: ["###", "#..", "###", "..#", "###"],
  6: ["###", "#..", "###", "#.#", "###"], 7: ["###", "..#", ".#.", ".#.", ".#."], 8: ["###", "#.#", "###", "#.#", "###"],
  9: ["###", "#.#", "###", "..#", "###"], "-": ["...", "...", "###", "...", "..."],
};

const isKnown = (used) => typeof used === "number" && !Number.isNaN(used);

function insideRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
  const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** 取樣小圖（雙線性），回傳 [r,g,b,a]（0–255），範圍外回傳 null。u、v 為 0–1。 */
function sampleLogo(data, size, u, v) {
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
  const fx = u * size - 0.5, fy = v * size - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const at = (x, y) => {
    const i = (Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const out = [0, 0, 0, 0];
  const taps = [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]];
  let alpha = 0;
  for (const [x, y, w] of taps) {
    const [r, g, b, a] = at(x, y);
    out[0] += r * a * w; out[1] += g * a * w; out[2] += b * a * w; alpha += a * w;
  }
  if (alpha <= 0) return [0, 0, 0, 0];
  return [out[0] / alpha, out[1] / alpha, out[2] / alpha, alpha];
}

/** 雙排要畫哪兩家（回傳兩個家的索引、依 Claude／Codex／Antigravity 的順序）：指定了兩家就照指定；否則取最吃緊的兩家（沒數據的排後面）。 */
function dualPick(usedList, wanted) {
  const chosen = Array.isArray(wanted) ? [...new Set(wanted.map((v) => VENDORS.indexOf(v)).filter((i) => i >= 0))] : [];
  if (chosen.length === 2) return chosen.sort((a, b) => a - b);
  const ranked = [0, 1, 2].sort((a, b) => {
    const ka = isKnown(usedList[a]), kb = isKnown(usedList[b]);
    if (ka !== kb) return ka ? -1 : 1;
    return ka ? usedList[b] - usedList[a] || a - b : a - b;
  });
  return ranked.slice(0, 2).sort((a, b) => a - b);
}

/** 把要畫的東西排成清單（先出現的先贏）：每一項 hit(x, y) 回傳 [r,g,b,a(0–1)] 或 null。 */
function layout(usedList, options) {
  const { mode, logoPosition, logoSize, lightTaskbar, focusVendor, dualVendors } = { ...DEFAULTS, ...options };
  const logos = require("./logos");
  const logoItem = (vendorIndex, x0, y0, w, h, dim) => ({
    hit: (x, y) => {
      if (x < x0 || x >= x0 + w || y < y0 || y >= y0 + h) return null;
      const pixel = sampleLogo(logos[VENDORS[vendorIndex]], logos.SIZE, (x - x0) / w, (y - y0) / h);
      return pixel ? [pixel[0], pixel[1], pixel[2], (pixel[3] / 255) * (dim ? MISSING_ALPHA : 1)] : null;
    },
  });
  const barItems = (x0, x1, top, bottom, fillTop, color) => [
    { hit: (x, y) => (y >= fillTop && insideRoundedRect(x, y, x0, top, x1, bottom, RADIUS) ? [...color, 1] : null) },
    { hit: (x, y) => (insideRoundedRect(x, y, x0, top, x1, bottom, RADIUS) ? [...TRACK, 0.5] : null) },
  ];
  const items = [];

  if (mode === "focus") {
    // 只畫一家（預設最吃緊的那一家，也可以指定）：左上大圖、右邊兩位數字（已用 %）、下面一條粗橫條（寬度＝已用比例、顏色＝狀況）。
    // 全部以 16×16 的整數格設計，100% 縮放（16 像素）下每個點都落在像素格上，才看得清楚。
    // 指定的那一家沒有數據時：還是畫那一家的淡淡小圖＋「--」，不要偷偷換成別家。
    let best = VENDORS.indexOf(focusVendor);
    if (best < 0) usedList.forEach((used, i) => { if (isKnown(used) && (best < 0 || used > usedList[best])) best = i; });
    const known = best >= 0 && isKnown(usedList[best]);
    const used = known ? Math.min(100, Math.max(0, usedList[best])) : 0;
    const ink = lightTaskbar ? [31, 41, 55] : [248, 250, 252];
    items.push(logoItem(best >= 0 ? best : 0, 0, 0, 8, 8, !known));
    const text = known ? String(Math.min(99, Math.round(used))) : "--";
    const digits = text.split("");
    const width = digits.length * 3 + (digits.length - 1); // 兩位數＝7 格；一位數靠右對齊
    let x = 16 - width;
    for (const digit of digits) {
      const left = x; // 迴圈裡的 x 會一直變，先固定這一位數字的左邊位置
      DIGITS[digit].forEach((row, dy) => [...row].forEach((cell, dx) => {
        if (cell === "#") items.push({ hit: (px, py) => (px >= left + dx && px < left + dx + 1 && py >= 2 + dy && py < 3 + dy ? [...ink, known ? 1 : 0.55] : null) });
      }));
      x += 4;
    }
    const x0 = 0, x1 = 16, y0 = 9, y1 = 16;
    const fillRight = known ? x0 + Math.max(2, (used / 100) * (x1 - x0)) : x0;
    if (known) items.push({ hit: (px, py) => (px < fillRight && insideRoundedRect(px, py, x0, y0, x1, y1, 1.2) ? [...COLORS[level(used)], 1] : null) });
    items.push({ hit: (px, py) => (insideRoundedRect(px, py, x0, y0, x1, y1, 1.2) ? [...TRACK, known ? 0.5 : 0.6] : null) });
    return items;
  }

  if (mode === "dual") {
    // 雙排：兩家各一排（每排高 7 格）。左邊 7×7 小圖，右邊兩位數字（已用 %），數字的顏色＝狀況，掃一眼就知道哪家快滿。
    const picks = dualPick(usedList, dualVendors);
    const ink = lightTaskbar ? [31, 41, 55] : [248, 250, 252];
    picks.forEach((vendorIndex, row) => {
      const top = row === 0 ? 0 : 9;
      const used = usedList[vendorIndex];
      const known = isKnown(used);
      items.push(logoItem(vendorIndex, 0, top, 7, 7, !known));
      const digits = (known ? String(Math.min(99, Math.round(Math.max(0, used)))) : "--").split("");
      const color = known ? COLORS[level(used)] : ink;
      const width = digits.length * 3 + (digits.length - 1);
      let x = 16 - width;
      for (const digit of digits) {
        const left = x;
        DIGITS[digit].forEach((cells, dy) => [...cells].forEach((cell, dx) => {
          if (cell === "#") items.push({ hit: (px, py) => (px >= left + dx && px < left + dx + 1 && py >= top + 1 + dy && py < top + 2 + dy ? [...color, known ? 1 : 0.55] : null) });
        }));
        x += 4;
      }
    });
    return items;
  }

  const withLogos = logoPosition !== "off";
  const L = LOGO_SIZES[logoSize] || LOGO_SIZES.medium;
  const barTop = withLogos && logoPosition === "top" ? TOP + L + 1 : TOP;
  const barBottom = withLogos && logoPosition === "bottom" ? BOTTOM - L - 1 : BOTTOM;
  const logoTop = logoPosition === "top" ? TOP : BOTTOM - L;
  BARS.forEach(([x0, x1], i) => {
    const used = usedList[i];
    const cx = (16 / 6) * (2 * i + 1);
    if (withLogos) items.push(logoItem(i, cx - L / 2, logoTop, L, L, !isKnown(used)));
    // 沒有數據：長條照樣畫，只是空的（只有淡淡的底），表示「還沒連線」，而不是留一片空白
    const height = isKnown(used) ? Math.max(2, Math.round((Math.min(100, Math.max(0, used)) / 100) * (barBottom - barTop))) : 0;
    items.push(...barItems(x0, x1, barTop, barBottom, barBottom - height, isKnown(used) ? COLORS[level(used)] : TRACK));
  });
  return items;
}

/** usedList：最多三個數字（或 null）。options：{ mode, logoPosition, logoSize }。回傳 size×size 的 RGBA 像素。 */
function pixels(size, usedList, options = {}) {
  const items = layout(usedList, options);
  const out = Buffer.alloc(size * size * 4);
  const SS = 4; // 每個像素取 4×4 個樣本做邊緣平滑
  const samples = SS * SS;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sumA = 0, sumR = 0, sumG = 0, sumB = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = ((px + (sx + 0.5) / SS) / size) * 16, y = ((py + (sy + 0.5) / SS) / size) * 16;
          for (const item of items) {
            const c = item.hit(x, y);
            if (!c || c[3] <= 0) continue;
            sumA += c[3]; sumR += c[0] * c[3]; sumG += c[1] * c[3]; sumB += c[2] * c[3];
            break;
          }
        }
      }
      if (sumA <= 0) continue;
      const base = (py * size + px) * 4;
      out[base] = Math.round(sumR / sumA);
      out[base + 1] = Math.round(sumG / sumA);
      out[base + 2] = Math.round(sumB / sumA);
      out[base + 3] = Math.round((sumA / samples) * 255);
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
const png = (size, usedList, options) => encodePng(size, pixels(size, usedList, options));

module.exports = { png, pixels, level, dualPick, COLORS, LOGO_SIZES, DEFAULTS, VENDORS, isKnown };
