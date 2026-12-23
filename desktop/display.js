// 電腦版的顯示設定與純計算：設定檢查、每家要顯示的數字、提示文字、長條要放哪裡。不碰視窗，方便測試。
"use strict";
const { VENDORS, BRANDS, isKnown } = require("./trayicon");

// 工作列長條的五款。one＝一塊只放一家（寬度固定）；其餘可放 1–3 家，寬度＝base＋每家 per。高一律 36。
const STRIPS = { G1: { one: 76 }, G2: { one: 118 }, G3: { base: 84, per: 0 }, G4: { base: 10, per: 158 / 3 }, G5: { base: 8, per: 218 / 3 } };
const STRIP_HEIGHT = 36;
const CHOICES = {
  content: ["fill", "week"], // 左到右進度滿版／底部加每週
  strip: ["off", ...Object.keys(STRIPS)],
  stripVendor: VENDORS, // 單家長條顯示哪一家
  stripSide: ["auto", "right", "left"],
  stripFull: ["squeeze", "cover", "float", "hide"], // 工作列塞滿時：把按鈕擠開／蓋在按鈕上／浮在工作列上方／收起來
  percent: ["used", "left"],
  clock: ["24", "12"],
  every: [5, 15, 30, 60],
};
// stripMix＝進階：每家各選款式；g1Week＝G1 在每週快滿時改成 5 小時與每週一起顯示。
const SWITCHES = ["logoBg", "fillBg", "weekBg", "frame", "stripBg", "stripFrame", "stripMix", "g1Week"];
// 每家各一個值的設定：icons＝系統匣要不要這顆；stripStyles＝進階模式下各家用哪一款（空字串＝還沒選過）。
const PER_VENDOR = { icons: [true, false], stripStyles: ["", "off", ...Object.keys(STRIPS)] };
const each = (value) => Object.fromEntries(VENDORS.map((v) => [v, value]));
const DEFAULTS = {
  icons: each(true), content: "fill", logoBg: true, fillBg: true, weekBg: false, frame: false,
  strip: "off", stripVendor: "claude", stripSide: "auto", stripFull: "squeeze", stripBg: false, stripFrame: false, stripMix: false, stripStyles: each(""), g1Week: true,
  percent: "used", clock: "24", every: 5, primary: {}, seenVersion: "", openedVersion: "", installing: "",
};

/** 把一份設定裡合法的欄位併進目前設定；不認得的一律忽略（舊版的長條、雙排等選項就這樣淘汰）。 */
function merge(current, next) {
  const out = { ...current };
  if (!next || typeof next !== "object") return out;
  for (const [key, allowed] of Object.entries(CHOICES)) if (allowed.includes(next[key])) out[key] = next[key];
  for (const key of SWITCHES) if (typeof next[key] === "boolean") out[key] = next[key];
  for (const [key, allowed] of Object.entries(PER_VENDOR)) {
    out[key] = { ...current[key] };
    for (const vendor of VENDORS) if (allowed.includes(next[key]?.[vendor])) out[key][vendor] = next[key][vendor];
  }
  for (const key of ["seenVersion", "openedVersion", "installing"]) if (typeof next[key] === "string") out[key] = next[key].slice(0, 20);
  if (next.primary && typeof next.primary === "object") {
    out.primary = {};
    for (const vendor of VENDORS) if (typeof next.primary[vendor] === "string") out.primary[vendor] = next.primary[vendor].slice(0, 80);
  }
  // 第一次打開進階：從目前的樣子開始，不會突然變成別的。
  if (out.stripMix && VENDORS.every((v) => !out.stripStyles[v])) {
    const style = STRIPS[out.strip] ? out.strip : "G3";
    out.stripStyles = Object.fromEntries(VENDORS.map((v) => [v, STRIPS[style].one && v !== out.stripVendor ? "off" : style]));
  }
  return out;
}

/** 讀設定檔。1.0.12 的「只留一顆」換成只勾那一家；「最吃緊的」沒有固定是哪一家，換成三家都勾。 */
function load(saved) {
  const icons = !saved?.icons && saved?.count === "one" && VENDORS.includes(saved.focusVendor) ? Object.fromEntries(VENDORS.map((v) => [v, v === saved.focusVendor])) : saved?.icons;
  return merge(DEFAULTS, saved && typeof saved === "object" ? { ...saved, icons } : null);
}

const segmentWidth = (style, count) => STRIPS[style].one || Math.round(STRIPS[style].base + STRIPS[style].per * count);
/**
 * 長條由哪幾塊組成：[{ style, vendors, width }]。
 * 一般：一款到底（G1、G2 一家，其餘三家）。進階：每家各自的款式，G3–G5 選同一款的併成一塊，其餘各自一塊。
 */
function segments(settings) {
  if (settings.strip === "off") return [];
  const list = [];
  if (!settings.stripMix) list.push({ style: settings.strip, vendors: STRIPS[settings.strip].one ? [settings.stripVendor] : VENDORS.slice() });
  else for (const vendor of VENDORS) {
    const style = settings.stripStyles[vendor];
    if (!STRIPS[style]) continue;
    const same = !STRIPS[style].one && list.find((s) => s.style === style);
    if (same) same.vendors.push(vendor);
    else list.push({ style, vendors: [vendor] });
  }
  return list.map((s) => ({ ...s, width: segmentWidth(s.style, s.vendors.length) }));
}
const stripWidth = (list) => list.reduce((sum, s) => sum + s.width, 0);

/** 每家一列：主帳號（面板上選的那個，沒選就第一個）的數字。 */
function rows(data, primary = {}) {
  return VENDORS.map((vendor) => {
    const mine = (data?.accounts || []).filter((a) => a.vendor === vendor);
    const a = mine.find((x) => x.id === primary[vendor]) || mine[0];
    const read = (c) => (a?.fetchedAt && isKnown(c?.used) ? c.used : null);
    return {
      vendor, label: BRANDS[vendor].label, plan: a?.plan || "", month: a?.longKind === "month",
      short: read(a?.short), week: read(a?.long), shortReset: a?.short?.resetAt || null, weekReset: a?.long?.resetAt || null,
      fetchedAt: a?.fetchedAt || null, error: a?.error || "", missing: !a,
    };
  });
}

function clockText(at, clock = "24", now = Date.now()) {
  const d = new Date(at), pad = (n) => String(n).padStart(2, "0");
  const time = clock === "12" ? `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}${d.getHours() < 12 ? "am" : "pm"}` : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

/** 滑鼠移到圖示上的提示。Windows 最多約 127 個字。 */
function tooltip(row, { clock = "24" } = {}, now = Date.now()) {
  if (row.missing) return `${row.label}：尚未登入`;
  const line = (label, used, reset) => (isKnown(used) ? `${label} 已用 ${Math.round(used)}%，剩 ${100 - Math.round(used)}%${reset > now ? `｜${clockText(reset, clock, now)} 重置` : ""}` : `${label} 沒有數字`);
  const lines = [`${row.label}${row.plan ? `（${row.plan}）` : ""}`];
  if (row.fetchedAt) lines.push(line("5 小時", row.short, row.shortReset), line(row.month ? "每月" : "每週", row.week, row.weekReset), `${clockText(row.fetchedAt, clock, now)} 更新${row.error ? "（這次讀取失敗）" : ""}`);
  else lines.push(row.error ? "讀取失敗，點開看原因" : "讀取中…");
  return lines.join("\n").slice(0, 127);
}

/**
 * 長條放在哪個空位。probe 是偵測程式回報的內容（實體像素）；need＝長條寬度；scale＝螢幕縮放。
 * 回傳 { x, y, width, height }（實體像素）或 { hide: 原因, room }。
 */
function placeStrip(probe, need, side = "auto", scale = 1) {
  if (!need) return { hide: "empty" };
  if (!probe?.found) return { hide: "noTaskbar" };
  const [left, top, right, bottom] = probe.bar;
  if (right - left < bottom - top) return { hide: "vertical" };
  if (probe.fullscreen) return { hide: "fullscreen" };
  if (probe.shown < 20 * scale) return { hide: "autohide" };
  if (!Array.isArray(probe.gaps)) return { hide: "unknown" };
  const width = Math.round(need * scale), height = Math.round(STRIP_HEIGHT * scale);
  const margin = Math.round(4 * scale);
  const size = ([a, b]) => b - a;
  const byTray = probe.gaps.filter((g) => g[1] === probe.trayLeft), others = probe.gaps.filter((g) => g[1] !== probe.trayLeft);
  // 自動：先放系統匣旁邊；放不下就用其他空位裡最寬的（置中的工作列，左半邊通常是空的）。
  const wanted = side === "right" ? byTray : side === "left" ? others : [...byTray, ...others.sort((a, b) => size(b) - size(a))];
  const gap = wanted.find((g) => size(g) >= width + margin * 2);
  if (!gap) return { hide: "noSpace", room: Math.max(0, Math.round((Math.max(0, ...wanted.map(size)) - margin * 2) / scale)), need };
  return { x: gap[1] === probe.trayLeft ? gap[1] - margin - width : gap[0] + margin, y: Math.round((top + bottom - height) / 2), width, height };
}

/** 塞滿時的另外兩種放法：蓋在系統匣左邊的按鈕上，或浮在工作列正上方。 */
function forceStrip(probe, need, how, scale = 1) {
  const [, top, , bottom] = probe.bar, margin = Math.round(4 * scale), width = Math.round(need * scale), height = Math.round(STRIP_HEIGHT * scale);
  return { x: Math.max(probe.bar[0], probe.trayLeft - margin - width), y: how === "float" ? top - height - margin : Math.round((top + bottom - height) / 2), width, height };
}

/**
 * 擠開：佔位圖示讓出來的那一段。boxes＝每顆佔位圖示的位置（實體像素）。
 * 被收進「^」的圖示位置會重疊、使用者把別的圖示拖進中間會斷開，這兩種都不能用 → null；寬度還不夠 → { short: 差幾像素 }。
 */
function slotSpot(boxes, probe, need, scale = 1) {
  if (boxes.length < 2) return null;
  const list = boxes.slice().sort((a, b) => a.x - b.x);
  for (let i = 0; i < list.length; i++) {
    if (!(list[i].width > 0) || list[i].x < probe.trayLeft - 2 || list[i].x + list[i].width > probe.bar[2]) return null;
    if (i && (list[i].x - list[i - 1].x < list[i].width * 0.5 || list[i].x - list[i - 1].x > list[i].width * 1.3)) return null;
  }
  const last = list[list.length - 1], left = list[0].x, room = last.x + last.width - left, width = Math.round(need * scale), height = Math.round(STRIP_HEIGHT * scale);
  if (room < width) return { short: width - room };
  return { x: left + Math.round((room - width) / 2), y: Math.round((probe.bar[1] + probe.bar[3] - height) / 2), width, height };
}

module.exports = { forceStrip, slotSpot, STRIPS, STRIP_HEIGHT, CHOICES, SWITCHES, PER_VENDOR, DEFAULTS, merge, load, rows, segments, segmentWidth, stripWidth, clockText, tooltip, placeStrip };
