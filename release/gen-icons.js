// 產生三家圖示：同一份幾何 → SVG（網頁/桌面）與 Android vector drawable
const fs = require("fs");
const path = require("path");
const out = process.argv[2] || __dirname;
const f = (n) => +n.toFixed(2);
const TILE = "M11,0 L29,0 C35.1,0 40,4.9 40,11 L40,29 C40,35.1 35.1,40 29,40 L11,40 C4.9,40 0,35.1 0,29 L0,11 C0,4.9 4.9,0 11,0 Z";
const circle = (cx, cy, r) => `M${f(cx - r)},${f(cy)} A${r},${r} 0 1,0 ${f(cx + r)},${f(cy)} A${r},${r} 0 1,0 ${f(cx - r)},${f(cy)} Z`;

// Claude：橘色磁磚＋白色放射光芒（長短交錯 16 道）
const rays = [];
for (let i = 0; i < 16; i++) {
  const a = (i * 22.5 - 90 + (i % 2 ? 4 : 0)) * Math.PI / 180;
  const r1 = 3.2, r2 = i % 2 ? 10.2 : 13;
  rays.push(`M${f(20 + r1 * Math.cos(a))},${f(20 + r1 * Math.sin(a))} L${f(20 + r2 * Math.cos(a))},${f(20 + r2 * Math.sin(a))}`);
}
const claudeRays = rays.join(" ");

// Codex：紫藍漸層七瓣雲＋白色 >_
const lobes = [];
for (let k = 0; k < 7; k++) {
  const a = (k * 360 / 7 - 90) * Math.PI / 180;
  lobes.push(circle(20 + 9.6 * Math.cos(a), 20.6 + 7.6 * Math.sin(a), 5.9));
}
const cloud = circle(20, 20.6, 9.4) + " " + lobes.join(" ");
const prompt = "M13.8,16.6 L18.2,20.4 L13.8,24.2 M20.2,24.8 L26.4,24.8";

// Antigravity：彩虹「A」拱門（左腳粗、右腳收細）
const arch = "M6.4,30.2 C10.4,25.6 14.6,13.2 20.6,8.6 C24.2,5.9 27.9,8.1 29.2,12.9 C30.8,18.7 32,25.6 33.8,31 C34.3,32.6 32.5,33.6 31.5,32.4 C29.2,29 27.3,22.2 25.3,18.1 C24,15.6 21.9,15.5 20.4,17.6 C17,22.3 13.6,28.4 10.2,32.7 C8.7,34.5 5.2,32.2 6.4,30.2 Z";
const RAINBOW = [[0, "#2F6BFF"], [0.22, "#16B8D9"], [0.4, "#3DD68C"], [0.52, "#FFD23F"], [0.64, "#FF8A2B"], [0.76, "#F43F5E"], [0.88, "#D946EF"], [1, "#6D5BFF"]];

const svg = {
  Claude: (id) => `<svg viewBox="0 0 40 40" width="100%" height="100%"><defs><linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7A072"/><stop offset=".55" stop-color="#EE7A45"/><stop offset="1" stop-color="#D9602F"/></linearGradient><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="${TILE}" fill="url(#${id}a)"/><path d="${TILE}" fill="url(#${id}b)"/><path d="${claudeRays}" stroke="#fff" stroke-width="2.1" stroke-linecap="round" fill="none"/></svg>`,
  Codex: (id) => `<svg viewBox="0 0 40 40" width="100%" height="100%"><defs><linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#ECEEFF"/></linearGradient><linearGradient id="${id}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9B8CFF"/><stop offset=".5" stop-color="#6F6BF5"/><stop offset="1" stop-color="#4C5FEA"/></linearGradient></defs><path d="${TILE}" fill="url(#${id}t)"/><path d="${cloud}" fill="url(#${id}c)"/><path d="${prompt}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  Gemini: (id) => `<svg viewBox="0 0 40 40" width="100%" height="100%"><defs><linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F1F3F8"/></linearGradient><linearGradient id="${id}r" gradientUnits="userSpaceOnUse" x1="6" y1="30" x2="34" y2="24">${RAINBOW.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient></defs><path d="${TILE}" fill="url(#${id}t)"/><path d="${arch}" fill="url(#${id}r)"/></svg>`,
};

// Android vector
const grad = (attr, x1, y1, x2, y2, stops) => `
            <aapt:attr name="${attr}">
              <gradient android:type="linear" android:startX="${x1}" android:startY="${y1}" android:endX="${x2}" android:endY="${y2}">
${stops.map(([o, c]) => `                <item android:offset="${o}" android:color="${c}" />`).join("\n")}
              </gradient>
            </aapt:attr>`;
const vec = (body) => `<?xml version="1.0" encoding="utf-8"?>
<!-- 由 gen.js 產生：依使用者提供的三家圖示樣式重畫 -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="24dp" android:height="24dp" android:viewportWidth="40" android:viewportHeight="40">
${body}
</vector>
`;
const android = {
  aiq_ic_claude: vec(`    <path android:pathData="${TILE}">${grad("android:fillColor", 0, 0, 40, 40, [[0, "#F7A072"], [0.55, "#EE7A45"], [1, "#D9602F"]])}
    </path>
    <path android:pathData="${TILE}">${grad("android:fillColor", 20, 0, 20, 40, [[0, "#47FFFFFF"], [0.5, "#00FFFFFF"]])}
    </path>
    <path android:strokeColor="#FFFFFF" android:strokeWidth="2.1" android:strokeLineCap="round" android:pathData="${claudeRays}" />`),
  aiq_ic_codex: vec(`    <path android:pathData="${TILE}">${grad("android:fillColor", 20, 0, 20, 40, [[0, "#FFFFFF"], [1, "#ECEEFF"]])}
    </path>
    <path android:pathData="${cloud}">${grad("android:fillColor", 6, 9, 34, 33, [[0, "#9B8CFF"], [0.5, "#6F6BF5"], [1, "#4C5FEA"]])}
    </path>
    <path android:strokeColor="#FFFFFF" android:strokeWidth="2.5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${prompt}" />`),
  aiq_ic_antigravity: vec(`    <path android:pathData="${TILE}">${grad("android:fillColor", 20, 0, 20, 40, [[0, "#FFFFFF"], [1, "#F1F3F8"]])}
    </path>
    <path android:pathData="${arch}">${grad("android:fillColor", 6, 30, 34, 24, RAINBOW)}
    </path>`),
};

fs.writeFileSync(path.join(out, "icons.json"), JSON.stringify({ svg: Object.fromEntries(Object.entries(svg).map(([k, fn]) => [k, fn("ID")])) }, null, 1));
for (const [name, xml] of Object.entries(android)) fs.writeFileSync(path.join(out, name + ".xml"), xml);
const sizes = [96, 48, 24];
const row = (bg) => `<div style="background:${bg};padding:18px;display:flex;gap:22px;align-items:center">${Object.entries(svg).map(([k, fn]) => sizes.map((s) => `<div style="width:${s}px;height:${s}px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.18))">${fn(k + s + bg.length)}</div>`).join("")).join('<span style="width:18px"></span>')}</div>`;
fs.writeFileSync(path.join(out, "preview.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0;font-family:sans-serif">${row("#f4f5fb")}${row("#1b1d2a")}${row("linear-gradient(135deg,#e0f2fe,#bae6fd)")}</body>`);
console.log("ok");
