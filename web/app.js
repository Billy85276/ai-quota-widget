"use strict";
const VENDORS = { claude: { label: "Claude", icon: "Claude" }, codex: { label: "Codex", icon: "Codex" }, antigravity: { label: "Antigravity", icon: "Gemini" } };
const ICONS = {
  themeBtn: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.3-1.6-1.3-2.8 0-.9.8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
  accountsBtn: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>',
  settingsBtn: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5"/>',
  pinBtn: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7"/>',
  closeBtn: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const el = (id) => document.getElementById(id);
const put = (node, html) => { if (node.__html !== html) { node.__html = html; node.innerHTML = html; } };
// Antigravity 回傳的額度群組名稱是英文：能翻的翻成中文（Claude and GPT models → Claude 與 GPT 模型）。
const zhPool = (label) => String(label ?? "").replace(/\bmodels?\b/gi, "模型").replace(/\s+and\s+/gi, " 與 ").replace(/\s+/g, " ").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// ---------- 版面名稱與偏好 ----------
// 電腦版（桌面面板與本機頁面）只有電腦自己的版面與設定；手機小工具的兩組只在公開網站上當預覽。
const PC = backend.kind === "local";
const PC_LAYOUT_NAMES = { rows: "獨立區塊", tiles: "水平並排" };
const PC_TABS = { home: "額度", tray: "系統匣", strip: "工具列", app: "程式" };
// 底部導覽列的圖示。
const TAB_ICONS = {
  home: '<path d="M4 17a8 8 0 1 1 16 0M12 17l4-5M4 20h16"/>',
  tray: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 15h18M15 17.5h3"/>',
  strip: '<rect x="3" y="14" width="18" height="6" rx="2"/><path d="M6 17h6"/>',
  app: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
};
// 重置時間與倒數各自決定要顯示哪幾條。
const SHOW_NAMES = { both: "5 小時和每週", five: "只有 5 小時", week: "只有每週", none: "不顯示" };
// 匯出、複製設定時帶走的面板偏好（帳號、登入資料、主帳號是這台電腦自己的，不帶走）。
const PANEL_KEYS = ["pcLayout", "mode", "clock", "every", "theme", "stripStyle", "showReset", "showLeft"];
// 手機小工具的設定分兩組：4×2／4×3 小工具（layout：三格並排／上一下二）、4×1 小工具（miniVendor、miniBars、rotateSec）。
// view 決定頁面上預覽哪一組："std"＝4×2／4×3、"mini"＝4×1 一排。
const LAYOUT_NAMES = { tiles: "三格並排", classic: "上一下二（舊）" };
const MINI_VENDOR_NAMES = { all: "三家並排", lines: "三行文字（舊版樣式）", rotate: "輪播", claude: "Claude", codex: "Codex", antigravity: "Antigravity" };
const MINI_BAR_NAMES = { both: "5h＋週", five: "只 5h", week: "只週" };
const ROTATE_SECS = [2.5, 3, 5, 10]; // 輪播間隔（秒），不是分鐘
const DEFAULT_ROTATE_SEC = 2.5;
const NUMERIC_PREFS = ["every", "rotateSec"];
// 主題：最常用的三款直接點，其他收在「更多主題」。
const FEATURED_THEMES = ["glass-clear", "glass-obsidian", "dark-aurora"];
// 動到哪一組的選項，頁面就跟著預覽那一組。
const PREF_VIEW = { layout: "std", miniVendor: "mini", miniBars: "mini", rotateSec: "mini" };
const savedPrefs = store.get("prefs", {});
const prefs = { pcLayout: "rows", pcTab: "home", showReset: "both", showLeft: "both", stripStyle: "G1", layout: "tiles", view: "std", miniVendor: "all", miniBars: "both", rotateSec: DEFAULT_ROTATE_SEC, miniPaused: false, theme: 5, mode: "已用", every: 5, clock: "24", primary: {}, open: {}, ...(savedPrefs && typeof savedPrefs === "object" ? savedPrefs : {}) };
// 舊資料相容：舊版把「一排」存成 layout="mini"，現在視為標準版面 tiles ＋ 預覽 4×1 一排；缺的或不認得的值一律回預設。
if (prefs.layout === "mini") prefs.view = "mini";
const known = (names, key) => Object.prototype.hasOwnProperty.call(names, key);
if (!known(LAYOUT_NAMES, prefs.layout)) prefs.layout = "tiles";
if (prefs.view !== "mini") prefs.view = "std";
if (!known(PC_LAYOUT_NAMES, prefs.pcLayout)) prefs.pcLayout = "rows";
prefs.pcTab = "home"; // 打開面板一律先看額度
if (!THEMES[prefs.theme]) prefs.theme = prefs.theme === 13 ? 10 : 5; // 13 是已併進「液態晶透」的舊款
if (!known(STRIP_STYLES, prefs.stripStyle)) prefs.stripStyle = "G1";
if (!known(SHOW_NAMES, prefs.showReset)) prefs.showReset = "both";
if (!known(SHOW_NAMES, prefs.showLeft)) prefs.showLeft = "both";
if (!known(MINI_VENDOR_NAMES, prefs.miniVendor)) prefs.miniVendor = "all";
if (!known(MINI_BAR_NAMES, prefs.miniBars)) prefs.miniBars = "both";
prefs.rotateSec = ROTATE_SECS.includes(Number(prefs.rotateSec)) ? Number(prefs.rotateSec) : DEFAULT_ROTATE_SEC;
if (!prefs.primary || typeof prefs.primary !== "object") prefs.primary = {};
if (!prefs.open || typeof prefs.open !== "object") prefs.open = {};
const savePrefs = () => store.set("prefs", prefs);
const desktop = window.aiqDesktop || null;
let pc = null; // 主程式送來的狀態：系統匣與長條設定、圖示預覽、更新狀況（只有桌面版面板才有）
let hot = ""; // 從哪一家的圖示點進來，那張卡就標出來
let accounts = [];
let quota = { accounts: [], updatedAt: null };
let busy = false;
let failure = "";
let panel = null; // "themeMenu" | "accountsPanel" | "settingsPanel"
let pinned = false;

const root = document.documentElement;
if (new URLSearchParams(location.search).get("view") === "popup") root.classList.add("popup");
if (desktop) root.classList.add("desktop");
if (backend.kind === "local") document.querySelectorAll("[data-remote]").forEach((a) => { a.href = "https://ai-quota-widget-livid.vercel.app/" + a.getAttribute("href"); a.target = "_blank"; });
for (const [id, path] of Object.entries(ICONS)) el(id).innerHTML = `<svg viewBox="0 0 24 24">${path}</svg>`;
if (PC) { el("themeBtn").innerHTML = `<svg viewBox="0 0 24 24">${ICONS.settingsBtn}</svg>`; el("themeBtn").title = "顯示設定"; el("themeBtn").setAttribute("aria-label", "顯示設定"); }
// 桌面版：顯示設定從面板左邊滑出來，卡片留在原位，改了馬上看得到。
if (PC && desktop) { el("shell").before(el("themeMenu")); el("themeMenu").classList.add("flyout"); }
if (backend.kind === "demo") {
  el("demoBar").hidden = false;
  // 示範預設把多帳號展開，一進來就看到兩個 Codex、兩個 Antigravity。
  for (const vendor of ["codex", "antigravity"]) if (!(vendor in prefs.open)) prefs.open[vendor] = true;
}
// 網頁版的「顯示示範資料」開關（桌面版沒有）。
if (backend.kind !== "local") {
  el("demoSwitchBox").hidden = false;
  el("demoSwitch").checked = backend.kind === "demo";
  el("demoSwitch").addEventListener("change", (event) => {
    store.set("demoOn", event.target.checked);
    location.href = location.pathname;
  });
}

const clock = (at) => {
  const d = new Date(at), now = new Date(), pad = (n) => String(n).padStart(2, "0");
  // 12 小時制寫成 5:40pm（欄位窄，不用「下午 5:40」）。
  const time = prefs.clock === "12" ? `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}${d.getHours() < 12 ? "am" : "pm"}` : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
};
// 電腦版與系統匣圖示、工作列長條同一套分級（90% 起紅色）；手機預覽照手機 App 的分級（95%）。
const color = (u) => (u >= (PC ? 90 : 95) ? "#ef4444" : u >= 80 ? "#f97316" : u >= 60 ? "#eab308" : PC ? "#22c55e" : "#10b981");
const isDue = (c, row) => c.resetAt && c.resetAt <= Date.now() && (row.fetchedAt || 0) < c.resetAt;
const planBadge = (a) => (a.plan ? `<span class="plan">${esc(a.plan)}</span>` : "");

function bar(label, c, row, wide) {
  const klass = `bar${wide ? " wide" : ""}`;
  // 沒有數據：長條照畫，只是空的（沒有填色、沒有百分比），表示「還沒連線」；原因寫在卡片上的狀態文字。
  if (c.used === null && !isDue(c, row)) return `<div class="${klass} none"><span>${label}</span><span class="track"></span><span class="pct"></span>${wide ? "<span class=\"rs\"></span>" : ""}</div>`;
  const due = isDue(c, row);
  let shown = prefs.mode === "已用" ? c.used : 100 - c.used;
  shown = shown > 0 && shown < 1 ? 1 : shown > 99 && shown < 100 ? 99 : Math.round(shown);
  const reset = due ? "待更新" : c.resetAt > Date.now() ? clock(c.resetAt) : "";
  return `<div class="${klass}"><span>${label}</span><span class="track"><span class="fill" style="width:${due ? 0 : shown}%;background:${color(c.used)}"></span></span><span class="pct">${due ? "–" : shown + "%"}</span>${wide ? `<span class="rs">${reset}</span>` : ""}</div>`;
}
// 兩個數字都沒有：畫兩條空長條；若讀取成功但官方沒給數字、也沒有錯誤，補一句說明。
const empty = (pool, row) => pool.short.used === null && pool.long.used === null && !isDue(pool.short, row) && !isDue(pool.long, row);
const bars = (pool, row, wide) => bar("5h", pool.short, row, wide) + bar(pool.longKind === "month" ? "月" : "週", pool.long, row, wide) + (empty(pool, row) ? (row.error ? "" : `<div class="err">${row.fetchedAt ? "官方沒有回報用量" : "尚未連線"}</div>`) : "");

function rowsFor(vendor) {
  const list = accounts.filter((a) => a.vendor === vendor).map((a) => quota.accounts.find((q) => q.id === a.id) || { ...a, short: { used: null }, long: { used: null }, pools: [] });
  return list.sort((a, b) => (a.id === prefs.primary[vendor] ? -1 : b.id === prefs.primary[vendor] ? 1 : 0));
}

// 讀取失敗時的處理按鈕（只有桌面版／本機頁面能操作這台電腦的指令工具）。
function fixButtons(vendor, row) {
  if (backend.kind !== "local" || !row.error) return "";
  const primary = row.needInstall ? `<button class="login" data-install="${vendor}">安裝教學</button>`
    : !row.needLogin ? ""
    : vendor === "antigravity" ? `<button class="login" data-add="${vendor}">登入</button>`
    : `<button class="login" data-login="${row.id}">重新登入</button>`;
  return `${primary}<button class="link" data-retry>重新偵測</button>`;
}

function card(vendor, wide) {
  const meta = VENDORS[vendor], list = rowsFor(vendor), main = list[0];
  const head = (a, extra = "") => `<div class="who">${getVendorIconSVG(meta.icon, 21)}<div class="id"><div class="title">${meta.label}${a ? planBadge(a) : ""}</div>${a?.email ? `<div class="mail" title="${esc(a.email)}">${esc(a.email)}</div>` : ""}</div>${extra}</div>`;
  if (!main) {
    const viaDesktop = vendor === "antigravity" && backend.kind === "web";
    const emptyBars = bar("5h", { used: null }, {}, wide) + bar("週", { used: null }, {}, wide);
    return `<div class="card">${head(null)}${emptyBars}<div class="err">${viaDesktop ? "需要同一台電腦開著桌面版" : "尚未登入"}</div><button class="login" data-add="${vendor}">${viaDesktop ? "連接桌面版" : "登入"}</button></div>`;
  }
  const extras = list.slice(1).map((a) => ({ label: a.email || meta.label, plan: planBadge(a), row: a, pool: a, id: a.id })).concat((main.pools || []).map((p) => ({ label: zhPool(p.label), plan: "", row: main, pool: p })));
  const open = prefs.open[vendor];
  const chip = extras.length ? `<button class="more" data-open="${vendor}">${open ? "收合" : "+" + extras.length}</button>` : "";
  const next = [main.short, main.long].map((c) => c.resetAt).find((t) => t > Date.now());
  const foot = wide ? "" : `<div class="foot"><span class="rs">${next ? "重置 " + clock(next) : ""}</span>${chip}</div>`;
  const subs = open ? extras.map((x) => `<div class="sub"${x.id ? ` data-primary="${vendor}:${x.id}" title="點一下設為主帳號"` : ""}><div class="item"><span class="mail">${esc(x.label)}</span>${x.plan}</div>${bars(x.pool, x.row, wide)}${x.row.error && x.id ? `<div class="err">${esc(x.row.error)}</div>${fixButtons(vendor, x.row)}` : ""}</div>`).join("") : "";
  const loginBtn = fixButtons(vendor, main);
  return `<div class="card">${head(main, wide ? chip : "")}${bars(main, main, wide)}${main.error ? `<div class="err">${esc(main.error)}</div>` : ""}${loginBtn}${foot}${subs}</div>`;
}

// ---------- 版面：4×2／4×3（三格並排 tiles、上一下二 classic）與 4×1 一排（mini） ----------
const longLabel = (pool) => (pool.longKind === "month" ? "月" : "週");
// 單一視窗的數字：沒數字或「待更新」＝u 為 null，顯示 –；剩餘模式只改顯示，u 仍是已用。
function stat(c, row) {
  if (!c || c.used == null || isDue(c, row)) return { u: null, text: "–" };
  let shown = prefs.mode === "已用" ? c.used : 100 - c.used;
  shown = shown > 0 && shown < 1 ? 1 : shown > 99 && shown < 100 ? 99 : Math.round(shown);
  return { u: c.used, text: shown + "%" };
}
// 最吃緊的視窗：5h 與週取已用較高者；其中一個沒數字就取另一個。
function worst(main) {
  const s5 = stat(main.short, main), sw = stat(main.long, main);
  if (s5.u === null && sw.u === null) return { u: null, text: "–", label: "" };
  if (s5.u === null) return { ...sw, label: longLabel(main) };
  if (sw.u === null) return { ...s5, label: "5h" };
  return s5.u > sw.u ? { ...s5, label: "5h" } : { ...sw, label: longLabel(main) };
}
const bigNum = (w) => `<div class="big"><b style="color:${w.u === null ? "var(--w-muted)" : color(w.u)}">${w.text}</b><small>${w.label}</small></div>`;
const nextReset = (r) => [r.short, r.long].map((c) => c.resetAt).find((t) => t > Date.now());
const loginRow = (vendor) => {
  const viaDesktop = vendor === "antigravity" && backend.kind === "web";
  return { msg: viaDesktop ? "需要桌面版" : "尚未登入", btn: viaDesktop ? "連接桌面版" : "登入" };
};

// ---------- 電腦版：一家一張卡，直接寫出名稱、還剩多少、幾點重置、什麼時候更新的 ----------
function countdown(at) {
  const minutes = Math.max(1, Math.round((at - Date.now()) / 60e3)), h = Math.floor(minutes / 60);
  return h >= 24 ? `${Math.floor(h / 24)} 天 ${h % 24} 小時` : h ? `${h} 小時 ${minutes % 60} 分` : `${minutes} 分鐘`;
}
const shows = (pref, which) => pref === "both" || pref === which;
function pcBar(label, c, row, which) {
  const s = stat(c, row), due = isDue(c, row), at = shows(prefs.showReset, which), left = shows(prefs.showLeft, which);
  const when = at ? `${clock(c.resetAt)} 重置` : "", rest = left ? `還有 ${countdown(c.resetAt)}` : "";
  const reset = !at && !left ? "" : due ? "已到重置時間<small>等下次更新</small>" : c.resetAt > Date.now() ? (when ? `${when}${rest ? `<small>${rest}</small>` : ""}` : rest) : "";
  const width = s.u === null ? 0 : parseInt(s.text, 10);
  return `<div class="pbar${s.u === null ? " none" : ""}${at || left ? "" : " bare"}"><span class="pl">${label}</span><span class="track"><span class="fill" style="width:${width}%;background:${color(s.u ?? 0)}"></span></span><span class="pp"><small>${s.u === null ? "" : prefs.mode === "已用" ? "已用" : "剩"}</small>${s.text}</span>${at || left ? `<span class="pr">${reset}</span>` : ""}</div>`;
}
const pcBars = (pool, row) => pcBar("5 小時", pool.short, row, "five") + pcBar(pool.longKind === "month" ? "每月" : "每週", pool.long, row, "week");
function pcCard(vendor) {
  const meta = VENDORS[vendor], list = rowsFor(vendor), main = list[0], mark = hot === vendor ? " hot" : "";
  const head = (a, right) => `<div class="who">${getVendorIconSVG(meta.icon, 25)}<div class="id"><div class="title">${meta.label}${a ? planBadge(a) : ""}</div>${a?.email ? `<div class="mail" title="${esc(a.email)}">${esc(a.email)}</div>` : ""}</div>${right}</div>`;
  if (!main) return `<div class="card pc${mark}">${head(null, "")}<div class="err">尚未登入</div><button class="login" data-add="${vendor}">登入</button></div>`;
  const w = worst(main), long = main.longKind === "month" ? "每月" : "每週";
  const remain = w.u === null ? "" : `<div class="remain"><b style="color:${color(w.u)}">${100 - Math.round(w.u)}%</b><small>還剩（${w.label === "5h" ? "5 小時" : long}）</small></div>`;
  const extras = list.slice(1).map((a) => ({ label: a.email || meta.label, plan: planBadge(a), row: a, pool: a, id: a.id })).concat((main.pools || []).map((p) => ({ label: zhPool(p.label), plan: "", row: main, pool: p })));
  const open = prefs.open[vendor];
  const chip = extras.length ? `<button class="more" data-open="${vendor}">${open ? "收合" : `另外 ${extras.length} 組`}</button>` : "";
  const subs = open ? extras.map((x) => `<div class="sub"${x.id ? ` data-primary="${vendor}:${x.id}" title="點一下設為主帳號"` : ""}><div class="item"><span class="mail">${esc(x.label)}</span>${x.plan}</div>${pcBars(x.pool, x.row)}${x.row.error && x.id ? `<div class="err">${esc(x.row.error)}</div>${fixButtons(vendor, x.row)}` : ""}</div>`).join("") : "";
  const nothing = empty(main, main) && !main.error ? `<div class="err">${main.fetchedAt ? "官方沒有回報用量" : "讀取中…"}</div>` : "";
  const wait = !isReading(main.id) ? "" : working() ? "，重讀中…" : "，這家還沒回應，讀到會自動換上";
  const when = main.fetchedAt ? `${main.error ? "上次讀到" : "更新於"} ${clock(main.fetchedAt)}${wait}` : "";
  return `<div class="card pc${mark}">${head(main, remain)}${pcBars(main, main)}${nothing}${main.error ? `<div class="err">${esc(main.error)}</div>` : ""}${fixButtons(vendor, main)}<div class="foot"><span class="rs">${when}</span>${chip}</div>${subs}</div>`;
}

function tile(vendor) {
  const meta = VENDORS[vendor], list = rowsFor(vendor), main = list[0];
  if (!main) {
    const lr = loginRow(vendor);
    return `<div class="tile">${tileHead(meta, null)}<div class="big"><b style="color:var(--w-muted)">–</b></div>${bar("5h", { used: null }, {})}${bar("週", { used: null }, {})}<div class="err">${lr.msg}</div><button class="login" data-add="${vendor}">${lr.btn}</button></div>`;
  }
  const w = worst(main), next = PC && prefs.showReset === "none" ? 0 : PC && prefs.showReset !== "both" ? [prefs.showReset === "five" ? main.short.resetAt : main.long.resetAt].find((at) => at > Date.now()) : nextReset(main), n = list.length - 1;
  const chip = n > 0 ? `<button class="more" data-open="${vendor}">${prefs.open[vendor] ? "收合" : "+" + n}</button>` : "";
  const loginBtn = fixButtons(vendor, main);
  const nothing = empty(main, main) && !main.error ? `<div class="err">${main.fetchedAt ? "官方沒有回報用量" : "尚未連線"}</div>` : "";
  return `<div class="tile">${tileHead(meta, main)}${bigNum(w)}${bar("5h", main.short, main)}${bar(longLabel(main), main.long, main)}${nothing}${main.error ? `<div class="err">${esc(main.error)}</div>` : ""}${loginBtn}<div class="foot"><span class="rs">${next ? "重置 " + clock(next) : ""}</span>${chip}</div></div>`;
}
// 電腦版寫出名稱（格子窄，方案改放在滑鼠提示裡）；手機預覽照手機的樣子只有圖示與方案。
const tileHead = (meta, a) => `<div class="thead"${PC && a?.plan ? ` title="${esc(a.plan)}"` : ""}>${getVendorIconSVG(meta.icon, PC ? 15 : 21)}${PC ? `<b class="tn">${meta.label}</b>` : a ? planBadge(a) : ""}</div>`;

// 其他帳號區：各家展開（prefs.open）後的非主帳號，點一列＝設為主帳號。
function othersBlock() {
  const rows = [];
  for (const vendor of Object.keys(VENDORS)) {
    if (!prefs.open[vendor]) continue;
    for (const a of rowsFor(vendor).slice(1)) {
      rows.push(`<div class="acc" data-primary="${vendor}:${a.id}" title="點一下設為主帳號">${getVendorIconSVG(VENDORS[vendor].icon, 15)}<span class="nm"><span class="mail">${esc(a.email || VENDORS[vendor].label)}</span>${planBadge(a)}</span>${bar("5h", a.short, a)}${bar(longLabel(a), a.long, a)}</div>`);
    }
  }
  return rows.length ? `<div class="others"><div class="lbl">其他帳號</div>${rows.join("")}</div>` : "";
}

// 迷你：all 模式的每一小格。
function miniTile(vendor) {
  const meta = VENDORS[vendor], main = rowsFor(vendor)[0];
  if (!main) return `<div class="tile mini-tile">${getVendorIconSVG(meta.icon, 19)}<div class="mini-val"><button class="link" data-add="${vendor}">${loginRow(vendor).btn}</button></div></div>`;
  let val;
  if (prefs.miniBars === "both") {
    const a = stat(main.short, main), b = stat(main.long, main), lab = longLabel(main);
    const line = (l, s) => `<div class="ml"><em>${l}</em><b style="color:${s.u === null ? "var(--w-muted)" : color(s.u)}">${s.text}</b></div>`;
    val = line("5h", a) + line(lab, b);
  } else {
    const five = prefs.miniBars === "five", s = five ? stat(main.short, main) : stat(main.long, main);
    val = `<div class="big"><b style="color:${s.u === null ? "var(--w-muted)" : color(s.u)}">${s.text}</b><small>${five ? "5h" : longLabel(main)}</small></div>`;
  }
  return `<div class="tile mini-tile" title="${esc(meta.label)}">${getVendorIconSVG(meta.icon, 19)}<div class="mini-val">${val}</div></div>`;
}

// 迷你：單一廠商的寬版一格。
function miniWide(vendor) {
  const meta = VENDORS[vendor], main = rowsFor(vendor)[0];
  if (!main) {
    const lr = loginRow(vendor);
    return `<div class="tile mini-wide">${tileHead(meta, null)}<div class="err">${lr.msg}</div><button class="login" data-add="${vendor}">${lr.btn}</button></div>`;
  }
  const bs = (prefs.miniBars !== "week" ? bar("5h", main.short, main, true) : "") + (prefs.miniBars !== "five" ? bar(longLabel(main), main.long, main, true) : "");
  return `<div class="tile mini-wide">${tileHead(meta, main)}${bs}${main.error ? `<div class="err">${esc(main.error)}</div>` : ""}${fixButtons(vendor, main)}</div>`;
}

// 迷你：三行文字（舊版樣式），每家一行：圖示、5h xx%、週 xx%（一律兩個都顯示，不受「長條」選項影響）。
function miniLines() {
  const rows = rotVendors.map((vendor) => {
    const meta = VENDORS[vendor], main = rowsFor(vendor)[0], icon = getVendorIconSVG(meta.icon, 19);
    if (!main) return `<div class="ln" title="${esc(meta.label)}">${icon}<span class="lmsg"><button class="link" data-add="${vendor}">${loginRow(vendor).btn}</button></span></div>`;
    const cell = (label, s) => `<span class="lc"><em>${label}</em><b style="color:${s.u === null ? "var(--w-muted)" : color(s.u)}">${s.text}</b></span>`;
    return `<div class="ln" title="${esc(meta.label)}">${icon}${cell("5h", stat(main.short, main))}${cell(longLabel(main), stat(main.long, main))}</div>`;
  });
  return `<div class="tile mini-lines">${rows.join("")}</div>`;
}

// 輪播狀態與計時器：每次重畫都先清掉舊的，不疊加；間隔 = prefs.rotateSec 秒（預設 2.5）。
let rotIdx = 0, rotTimer = 0, rotHover = false;
const rotVendors = Object.keys(VENDORS);
const rotateMs = () => Math.round((ROTATE_SECS.includes(prefs.rotateSec) ? prefs.rotateSec : DEFAULT_ROTATE_SEC) * 1000);
function rotStep(delta) {
  rotIdx = (rotIdx + delta + rotVendors.length) % rotVendors.length;
  renderCards();
}
function renderCards() {
  clearInterval(rotTimer);
  rotTimer = 0;
  const box = el("cards");
  if (PC) {
    // 只有「額度」分頁（和開著顯示設定時）放卡片。
    box.hidden = panel === "accountsPanel" || (panel !== "themeMenu" && prefs.pcTab !== "home");
    put(box, prefs.pcLayout === "tiles" ? `<div class="row3">${rotVendors.map(tile).join("")}</div>${othersBlock()}` : rotVendors.map(pcCard).join(""));
    return;
  }
  if (prefs.view === "mini") {
    const mv = prefs.miniVendor;
    if (mv === "all") box.innerHTML = `<div class="row3 mini-row">${rotVendors.map(miniTile).join("")}</div>`;
    else if (mv === "lines") box.innerHTML = miniLines();
    else if (mv === "rotate") {
      const cur = rotVendors[rotIdx % rotVendors.length];
      box.innerHTML = `${miniWide(cur)}<div class="rotbar"><button data-rot="-1" title="上一家">‹</button><span class="dots">${rotVendors.map((v, i) => `<i class="${i === rotIdx ? "on" : ""}"></i>`).join("")}</span><button data-rot="1" title="下一家">›</button><button data-pause title="暫停或繼續自動切換">${prefs.miniPaused ? "繼續" : "暫停"}</button></div>`;
      if (!prefs.miniPaused) rotTimer = setInterval(() => { if (!rotHover && !document.hidden) rotStep(1); }, rotateMs());
    } else box.innerHTML = miniWide(mv in VENDORS ? mv : "claude");
    return;
  }
  if (prefs.layout === "classic") { box.innerHTML = `${card("claude", true)}<div class="cols">${card("codex")}${card("antigravity")}</div>`; return; }
  box.innerHTML = `<div class="row3">${rotVendors.map(tile).join("")}</div>${othersBlock()}`;
}

function applyTheme(index) {
  const theme = THEMES[index] || THEMES[5];
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.style.setProperty("--w-base", theme.base || (theme.group === "light" ? "#f4f7fb" : "#0f1420"));
  root.classList.toggle("glass", !!theme.glass);
  root.style.colorScheme = theme.group === "light" ? "light" : "dark";
}

function renderPanels() {
  if (PC) { renderCards(); renderTabs(); el("ver").textContent = pc?.version ? `v${pc.version}` : ""; }
  const open = { themeMenu: panel === "themeMenu", accountsPanel: panel === "accountsPanel", settingsPanel: PC ? !panel && prefs.pcTab !== "home" : panel === "settingsPanel" };
  for (const [button, id] of [["themeBtn", "themeMenu"], ["accountsBtn", "accountsPanel"], ["settingsBtn", "settingsPanel"]]) {
    el(id).hidden = !open[id];
    el(button).classList.toggle("on", panel === id);
  }
  if (PC) renderNews();
  // 正在挑下拉選單時不重畫，不然選單會自己收起來。
  const picking = (id) => document.activeElement?.tagName === "SELECT" && el(id).contains(document.activeElement);
  if (panel === "themeMenu" && !picking("themeMenu")) put(el("themeMenu"), PC ? displayMenu() : `<h2>主題</h2>${themePicker()}`);
  if (panel === "accountsPanel") {
    put(el("accountsPanel"), `<h2>帳號與方案</h2>` + Object.entries(VENDORS).map(([vendor, meta]) => {
      const mine = rowsFor(vendor);
      const items = mine.map((a, i) => `<div class="item"><span class="mail">${esc(a.email || "（未提供信箱）")}</span>${planBadge(a)}${mine.length > 1 ? (i === 0 ? "<span title=\"主帳號\">★</span>" : `<button class="link" data-primary="${vendor}:${a.id}">設為主帳</button>`) : ""}<button class="link" data-remove="${a.id}">移除</button></div>`).join("");
      return `<div class="group">${getVendorIconSVG(meta.icon, 21)}<div class="list"><b>${meta.label}</b>${items || '<span class="note">尚未登入</span>'}<button class="link" data-add="${vendor}">＋ 新增帳號</button></div></div>`;
    }).join("") + (backend.kind === "web" ? `<div class="row"><span class="note">同一台電腦裝了桌面版？</span><button id="connect">連接桌面版</button></div>` : ""));
  }
  if (open.settingsPanel && !picking("settingsPanel")) put(el("settingsPanel"), PC ? pcSettings() : webSettings());
  fit();
}

// 四格：三款常用＋「更多主題」（就地展開其他款）。點了才換，不做滑過預覽。
let moreThemes = false;
function themePicker() {
  const tile = (i) => `<button class="theme${i === prefs.theme ? " on" : ""}" data-theme="${i}"><i style="background:${THEMES[i].swatch}"></i>${THEMES[i].name}</button>`;
  const rest = THEMES.map((t, i) => i).filter((i) => !FEATURED_THEMES.includes(THEMES[i].id));
  const here = rest.includes(prefs.theme);
  const swatch = here ? THEMES[prefs.theme].swatch : "linear-gradient(90deg,#bae6fd 0 25%,#fed7aa 0 50%,#831843 0 75%,#0f766e 0)";
  const more = `<button class="theme${here ? " on" : ""}" data-more aria-expanded="${moreThemes}"><i style="background:${swatch}"></i>${here ? THEMES[prefs.theme].name : "更多主題"} ${moreThemes ? "▴" : "▾"}</button>`;
  const group = (id, label) => `<h2>${label}</h2><div class="theme-more">${rest.filter((i) => THEMES[i].group === id).map((i) => tile(i)).join("")}</div>`;
  return `<div class="theme-grid">${FEATURED_THEMES.map((id) => tile(THEMES.findIndex((t) => t.id === id))).join("")}${more}</div>${moreThemes ? group("light", "明亮") + group("dark", "深色") : ""}`;
}
// 左右滑塊：點一下或按住拖過去，卡片立刻跟著變。
const knob = (label, key, options) => `<div class="knob"><span>${label}</span><div class="slide" data-slide="${key}" style="--n:${options.length};--i:${Math.max(0, options.findIndex(([value]) => String(prefs[key]) === String(value)))}"><i></i>${options.map(([value, text]) => `<button class="${String(prefs[key]) === String(value) ? "on" : ""}" data-pref="${key}" data-value="${value}">${text}</button>`).join("")}</div></div>`;
// 顯示設定：只放「看起來怎樣」的選項。
function displayMenu() {
  const show = [["both", "都顯示"], ["five", "5 小時"], ["week", "每週"], ["none", "不顯示"]];
  return `<div class="ghead"><h3>顯示設定</h3><button class="link" data-side aria-label="關閉顯示設定">✕</button></div>` + themePicker() + `<div class="sub-title">額度怎麼顯示</div>` +
    knob("版面", "pcLayout", Object.entries(PC_LAYOUT_NAMES)) +
    knob("百分比", "mode", [["已用", "已用"], ["剩餘", "剩餘"]]) +
    knob("時間格式", "clock", [["24", "24 小時"], ["12", "12 小時"]]) +
    knob("重置時間", "showReset", show) +
    knob("倒數", "showLeft", show) +
    (prefs.pcLayout === "tiles" ? `<p class="note">水平並排比較窄，只放重置時間，不放倒數。</p>` : "") +
    `<p class="note">百分比和時間格式，系統匣與工作列長條也一起套用。</p>` +
    (desktop ? "" : `<p class="note">系統匣圖示與工作列長條，請點右下角的圖示，在那個面板裡改。</p>`);
}

// 電腦版的導覽列固定在最下面。系統匣、長條、程式要桌面版面板才有得設定，瀏覽器開的本機頁面就不放導覽列。
function renderTabs() {
  const bar = el("tabbar");
  bar.hidden = !desktop;
  el("settingsBtn").hidden = true;
  put(bar, Object.entries(PC_TABS)
    .map(([id, name]) => { const on = (!panel || panel === "themeMenu") && prefs.pcTab === id; return `<button role="tab" aria-selected="${on}" class="${on ? "on" : ""}" data-tab="${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${TAB_ICONS[id]}</svg><span>${name}</span></button>`; }).join(""));
}

// 面板多高看當頁內容；主程式固定住右下角，所以導覽列不會跑位。顯示設定打開時，視窗往左加寬。
function fit() {
  if (!desktop) return;
  const shell = el("shell"), inner = el("inner").offsetHeight, side = el("themeMenu"), open = panel === "themeMenu";
  if (inner) desktop.resize(Math.max(Math.ceil(shell.offsetHeight - el("body").clientHeight + inner) + 2, open ? side.scrollHeight + 4 : 0), open ? side.offsetWidth + 8 : 0);
}

const seg = (key, options, text = (o) => o) => `<div class="seg">${options.map((o) => `<button class="${prefs[key] === o ? "on" : ""}" data-pref="${key}" data-value="${o}">${text(o)}</button>`).join("")}</div>`;
const block = (title, rows, side = "") => `<div class="sgroup"><div class="ghead"><h3>${title}</h3>${side}</div>${rows}</div>`;

// 公開網站：這一頁自己的設定，與手機小工具樣式的預覽。
function webSettings() {
  // 兩組手機小工具各有標題；右邊的按鈕決定頁面上方預覽哪一組（動到那一組的選項也會自動預覽它）。
  const group = (view, title, rows) => { const on = prefs.view === view; return block(title, rows, `<button class="${on ? "on" : ""}" data-view="${view}">${on ? "預覽中" : "預覽這組"}</button>`); };
  return `<h2>這一頁的設定</h2>` +
    block("一般", `<div class="row">百分比顯示${seg("mode", ["已用", "剩餘"])}</div><div class="row">自動更新${seg("every", [5, 15, 30, 60], (m) => m + " 分")}</div><div class="row">時間格式${seg("clock", ["24", "12"], (o) => o + " 小時")}</div>` +
      (backend.kind === "web" ? `<div class="row">帳號備份<div class="seg"><button id="export">匯出</button><button id="import">匯入</button></div></div>` : "")) +
    `<h2>手機小工具樣式預覽</h2><p class="note">只改變這一頁上方的樣子；手機上真正的小工具，請在手機 App 的設定裡改。電腦版的系統匣圖示與工作列長條，在桌面版面板的設定裡。</p>` +
    group("std", "手機 4×2／4×3", `<div class="row">版面${seg("layout", Object.keys(LAYOUT_NAMES), (o) => LAYOUT_NAMES[o])}</div>`) +
    group("mini", "手機 4×1",
      `<div class="row">顯示內容${seg("miniVendor", Object.keys(MINI_VENDOR_NAMES), (o) => MINI_VENDOR_NAMES[o])}</div>` +
      // 三行文字一律同時顯示 5h 與週，所以不需要「長條」；輪播才需要「輪播間隔」。
      (prefs.miniVendor !== "lines" ? `<div class="row">長條${seg("miniBars", Object.keys(MINI_BAR_NAMES), (o) => MINI_BAR_NAMES[o])}</div>` : "") +
      (prefs.miniVendor === "rotate" ? `<div class="row">輪播間隔${seg("rotateSec", ROTATE_SECS, (s) => s + " 秒")}</div>` : ""));
}

// 電腦版：系統匣圖示、工作列長條、程式。沒有任何手機小工具的選項。
const VENDOR_CHOICES = Object.entries(VENDORS).map(([vendor, meta]) => [vendor, meta.label]);
const choose = (key, options) => `<div class="seg">${options.map(([value, text]) => `<button class="${pc.settings[key] === value ? "on" : ""}" data-set="${key}:${value}">${text}</button>`).join("")}</div>`;
const slide = (key, options) => `<div class="slide" style="--n:${options.length};--i:${Math.max(0, options.findIndex(([value]) => pc.settings[key] === value))}"><i></i>${options.map(([value, text]) => `<button class="${pc.settings[key] === value ? "on" : ""}" data-set="${key}:${value}">${text}</button>`).join("")}</div>`;
const select = (attrs, options, current) => `<select ${attrs}>${options.map(([value, text]) => `<option value="${value}"${String(current) === String(value) ? " selected" : ""}>${text}</option>`).join("")}</select>`;
const pickRow = (label, key, options) => `<label class="row pick-row">${label}${select(`data-select="${key}"`, options, prefs[key])}</label>`;
const toggleRow = (on, attrs, label, hint = "") => `<button class="sw" role="switch" aria-checked="${Boolean(on)}" ${attrs}><span>${label}${hint ? `<small>${hint}</small>` : ""}</span><i></i></button>`;
// 每家各自打勾，可以全關。
const checks = (key, on) => `<div class="seg checks">${VENDOR_CHOICES.map(([vendor, text]) => `<button role="checkbox" aria-checked="${on(vendor)}" class="${on(vendor) ? "on" : ""}" data-set="${key}.${vendor}:${!on(vendor)}"><i></i>${text}</button>`).join("")}</div>`;
const setSwitch = (key, label, hint) => toggleRow(pc.settings[key], `data-set="${key}:${!pc.settings[key]}"`, label, hint);
const STRIP_STATUS = {
  shown: ({ via }) => ({
    floating: "懸浮在螢幕上：按住可以拖到任何地方。左鍵開面板、右鍵開選單。",
    squeeze: "工作列滿了，已在系統匣旁把按鈕擠開來顯示。", cover: "工作列空位不夠，先蓋在按鈕上。", float: "工作列滿了，先浮在工作列上方。",
    blocked: "工作列滿了但擠不開，先蓋在按鈕上。請到「系統匣」分頁按「固定顯示」，或不要把別的圖示拖進長條的位置。",
  })[via] || "顯示中。左鍵開面板、右鍵開選單。",
  starting: () => "準備中…",
  empty: () => "三家都選了關，所以沒有東西可顯示。",
  noSpace: ({ room, need }) => `工作列空位不夠（剩 ${room}、需要 ${need} 像素），${pc.settings.stripFull === "squeeze" ? "正在把按鈕擠開…" : "先收起來；有空位會自動出現。"}`,
  fullscreen: () => "有全螢幕程式在前面，先收起來。",
  autohide: () => "工作列自動隱藏中，長條跟著收起來。",
  vertical: () => "工作列放在螢幕左右兩側時，長條放不下；可以改用「懸浮」。",
};
const stripStatus = (s) => (STRIP_STATUS[s.shown ? "shown" : s.hide] || (() => "讀不到工作列的位置，暫時顯示不了。"))(s);
const WHEN_FULL = [["squeeze", "塞滿：擠開按鈕"], ["cover", "塞滿：蓋在按鈕上"], ["float", "塞滿：浮在上方"], ["hide", "塞滿：收起來"]];

function pcSettings() {
  if (!pc) return "";
  const s = pc.settings, week = s.content === "week", on = s.strip !== "off", none = !pc.icons.length;
  const icons = none ? "" : `<div class="tray-preview">${pc.icons.map((i) => `<figure><img src="${i.url}" alt=""><figcaption>${VENDORS[i.vendor].label}</figcaption></figure>`).join("")}<span>目前的圖示<br>（放大兩倍）</span></div>`;
  const hidden = !none && pc.pins.supported && pc.pins.hidden > 0 ? `<div class="tip"><span>Windows 把圖示收在「^」裡，工作列上看不到。</span><button class="primary" data-act="pinIcons">固定顯示</button></div>` : "";
  const away = none ? `<p class="note">三顆都關了。要再打開這個面板：${on ? "點工作列長條，或" : ""}從開始功能表再點一次「AI 額度」。</p>` : "";
  const trayBlock = () => block("右下角的圖示", `<div class="row">要顯示哪幾家${checks("icons", (v) => s.icons[v])}</div>` + away + icons + hidden + (none ? "" :
    toggleRow(week, `data-set="content:${week ? "fill" : "week"}"`, "底部顯示每週用量", week ? "背景由左到右是 5 小時，底部那條是每週" : "關掉時整顆由左到右填滿，只看 5 小時") +
    setSwitch("frame", "警戒框", "哪一家的 5 小時或每週用到 80%，就只框那一家") +
    `<div class="row">背景${slide("iconBg", [["plain", "空背景"], ["brand", "品牌底色"], ["logo", "品牌 Logo"]])}</div>`), `<button data-set="icons.*:${none}">${none ? "全部打開" : "全部關閉"}</button>`);
  const mix = s.stripMix, single = !mix && ["G1", "G2"].includes(s.strip), floating = s.stripSide === "float";
  const rows = rotVendors.map((vendor) => { const m = rowsFor(vendor)[0]; return { vendor, short: m?.short?.used ?? null, week: m?.long?.used ?? null, month: m?.longKind === "month" }; });
  const usesG1 = mix ? rotVendors.some((v) => s.stripStyles[v] === "G1") : s.strip === "G1";
  const gallery = () => `<div class="strips">${Object.entries(STRIP_STYLES).map(([id, meta]) => `<button class="strip-pick${s.strip === id ? " on" : ""}" data-set="strip:${id}" title="${meta.hint}">${stripHtml([{ style: id, vendors: ["G1", "G2"].includes(id) ? [s.stripVendor] : rotVendors, width: meta.width }], rows, s)}<span>${meta.name}<small>${id}・寬 ${meta.width}</small></span></button>`).join("")}</div>`;
  const styleOf = (vendor) => `<div class="seg pick">${[["off", "關", "這一家不放"], ...Object.entries(STRIP_STYLES).map(([id, meta]) => [id, `${id}<small>${meta.short}</small>`, meta.name])].map(([id, text, title]) => `<button class="${(s.stripStyles[vendor] || "off") === id ? "on" : ""}" data-set="stripStyles.${vendor}:${id}" title="${title}">${text}</button>`).join("")}</div>`;
  const mixer = () => `<div class="strip-now">${pc.segments.length ? stripHtml(pc.segments, rows, s) : "三家都關了"}<span>現在的樣子${pc.segments.length ? `<br>寬 ${pc.segments.reduce((sum, x) => sum + x.width, 0)}` : ""}</span></div>` +
    VENDOR_CHOICES.map(([vendor, text]) => `<div class="mix">${getVendorIconSVG(VENDORS[vendor].icon, 19)}<b>${text}</b>${styleOf(vendor)}</div>`).join("") + `<p class="note">G3、G4、G5 選同一款的會併成一塊；G1、G2 一家一塊。</p>`;
  const place = `<div class="row">位置<div class="place">${slide("stripSide", [["left", "靠左"], ["right", "靠右"], ["float", "懸浮"]])}${floating ? "" : select('data-setting="stripFull" title="工作列塞滿、放不下時"', WHEN_FULL, s.stripFull)}</div></div>`;
  const stripBlock = () => block("工作列長條", toggleRow(on, `data-set="strip:${on ? "off" : prefs.stripStyle}"`, "在工作列上顯示長條", on ? stripStatus(pc.strip) : "把數字直接貼在工作列的空位上；點下面任一款就打開") +
    (on && mix ? mixer() : gallery()) +
    (on ? (single ? `<div class="row">顯示哪一家${choose("stripVendor", VENDOR_CHOICES)}</div>` : "") + place +
      setSwitch("stripFrame", "警戒框", "哪一家的 5 小時或每週用到 80%，就只框那一家") + setSwitch("stripBg", "品牌底色", "關掉時底色是深灰") +
      `<div class="sub-title">進階</div>` +
      (usesG1 ? setSwitch("g1Week", "G1 每週快滿時顯示兩條", "每週用到 80% 時，改成上面 5 小時、下面每週") : "") +
      (single ? setSwitch("stripCycle", "點品牌圖示換下一家", "關著時點長條任何地方都是打開面板") : "") +
      setSwitch("stripMix", "每家各選款式", "可以只放其中幾家，也可以兩家用 G3、另一家用 G1") : ""));
  const u = pc.update;
  const versionBlock = () => block("版本與更新", `<div class="row"><span>目前版本 ${esc(pc.version)}${u.text ? `<small class="note">　${esc(u.text)}</small>` : ""}</span><button data-act="checkUpdate"${u.busy ? " disabled" : ""}>檢查更新</button></div>` +
    (u.ready || u.next ? newVersion() : `<div class="up-head"><b>這個版本改了什麼</b>${notesToggle()}</div>${noteList(pc.notes)}`) +
    `<p class="note">每小時與打開面板時會自己檢查新版本，下載好也不會自己裝，按了才裝。右上角的「讀取額度中」是在讀用量，和程式更新無關。</p>`);
  const appBlock = () => versionBlock() + block("程式", pickRow("多久讀一次額度", "every", [5, 15, 30, 60].map((m) => [m, m + " 分"])) + toggleRow(pc.autoStart, `data-act="autoStart" data-value="${pc.autoStart ? "" : "1"}"`, "開機時自動啟動") +
    `<div class="row">關閉或重開<div class="seg"><button data-act="restart">重新啟動</button><button data-act="quit">結束程式</button></div></div>` +
    `<div class="sub-title">把設定帶到另一台電腦</div>` +
    `<div class="row">複製貼上<div class="seg"><button id="copySettings">複製設定</button><button id="pasteSettings">貼上設定</button></div></div>` +
    `<div class="row">用檔案<div class="seg"><button id="saveSettings">匯出</button><button id="openSettings">匯入</button></div></div>` +
    `<p class="note">只包含面板、系統匣圖示與長條的設定，不含帳號和登入資料。</p>`);
  return { tray: trayBlock, strip: stripBlock, app: appBlock }[prefs.pcTab]?.() || "";
}

// ---------- 設定的複製、匯出、匯入 ----------
const settingsText = () => JSON.stringify({ app: "ai-quota", kind: "settings", version: 1, tray: Object.fromEntries(pc.portable.map((key) => [key, pc.settings[key]])), panel: Object.fromEntries(PANEL_KEYS.map((key) => [key, prefs[key]])) }, null, 1);
const PANEL_OK = {
  pcLayout: (v) => known(PC_LAYOUT_NAMES, v), mode: (v) => v === "已用" || v === "剩餘", clock: (v) => v === "24" || v === "12", every: (v) => [5, 15, 30, 60].includes(v),
  theme: (v) => Number.isInteger(v) && Boolean(THEMES[v]), stripStyle: (v) => known(STRIP_STYLES, v), showReset: (v) => known(SHOW_NAMES, v), showLeft: (v) => known(SHOW_NAMES, v),
};
async function applySettings(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (data?.app !== "ai-quota" || data.kind !== "settings" || typeof data.tray !== "object" || !data.tray) return "這不是「AI 額度」匯出的設定。";
  for (const key of PANEL_KEYS) if (PANEL_OK[key](data.panel?.[key])) prefs[key] = data.panel[key];
  savePrefs();
  applyTheme(prefs.theme);
  takeState(await desktop.set(Object.fromEntries(pc.portable.filter((key) => key in data.tray).map((key) => [key, data.tray[key]]))));
  render();
  await syncDesktop();
  return "設定已套用。";
}
const tell = (title, message) => dialog(`<h3>${title}</h3><p>${esc(message)}</p><div class="actions"><button data-close class="primary">知道了</button></div>`);
async function settingsAction(id) {
  if (id === "copySettings") {
    const text = settingsText();
    try { await navigator.clipboard.writeText(text); tell("已複製", "到另一台電腦的「程式」分頁按「貼上設定」，貼上就好。"); }
    catch { dialog(`<h3>複製這段文字</h3><textarea class="paste" readonly>${esc(text)}</textarea><div class="actions"><button data-close class="primary">好了</button></div>`).querySelector("textarea").select(); }
  } else if (id === "pasteSettings") {
    const box = dialog(`<h3>貼上設定</h3><textarea class="paste" placeholder="在另一台電腦按「複製設定」，再貼到這裡（Ctrl+V）"></textarea><p class="note" id="result"></p><div class="actions"><button data-close>取消</button><button class="primary" id="apply">套用</button></div>`);
    box.querySelector("#apply").onclick = async () => {
      const message = await applySettings(box.querySelector("textarea").value);
      if (message !== "設定已套用。") return void (box.querySelector("#result").textContent = message);
      box.close();
      tell("完成", message);
    };
  } else if (id === "saveSettings") {
    const reply = await desktop.file("save", settingsText());
    if (reply?.done) tell("已匯出", "把這個檔案帶到另一台電腦，在那邊按「匯入」。");
    else if (reply?.error) tell("匯出失敗", reply.error);
  } else if (id === "openSettings") {
    const reply = await desktop.file("open");
    if (reply?.done) tell("匯入", await applySettings(reply.text));
    else if (reply?.error) tell("匯入失敗", reply.error);
  }
}

// 更新區塊：有新版、或剛更新完，改了什麼直接展開寫出來，不想看可以收起。
let notesOpen = true;
const noteList = (items) => (notesOpen && items?.length ? `<ul class="notes">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");
const notesToggle = () => `<button class="link" data-notes aria-expanded="${notesOpen}">${notesOpen ? "收起 ▴" : "改了什麼 ▾"}</button>`;
// 還沒安裝就先看得到版本號與內容；要不要裝由使用者按。
function newVersion() {
  const u = pc.update, version = u.ready || u.next.version;
  const action = u.ready ? `<button class="primary" data-act="installUpdate">立即更新</button>` : u.wanted ? `<button class="primary" disabled>下載好就安裝</button>` : `<button class="primary" data-act="installUpdate">下載後安裝</button>`;
  return `<div class="up-head"><b>有新版本 ${esc(version)}</b>${notesToggle()}</div>${noteList(u.next?.notes)}<div class="up-foot"><small>目前 ${esc(pc.version)}・${u.ready ? "新版已下載好" : esc(u.text)}</small>${action}</div>`;
}
function renderNews() {
  const box = el("news"), u = pc?.update || {}, tab = panel && panel !== "themeMenu" ? "" : prefs.pcTab;
  const home = tab === "home", news = home ? pc?.news : null, fresh = u.ready || u.next;
  const failed = u.failed && !u.ready ? `<div class="tip"><span>上次更新到 ${esc(u.failed)} 沒有裝成功</span><div class="seg"><button class="primary" data-act="retryUpdate">再試一次</button><button data-act="openInstaller">下載安裝檔</button></div></div>` : "";
  // 「額度」分頁放完整的區塊；其他分頁只在下載好時放一行（「程式」分頁裡本來就有整塊）。
  const card = home && fresh ? newVersion() : news ? `<div class="up-head"><b>已更新到 ${esc(news.version)}</b>${notesToggle()}</div>${noteList(news.items)}<div class="up-foot"><div class="seg"><button data-side>調整顯示</button><button data-tab="tray">調整圖示</button><button data-tab="strip">調整工具列</button></div><button class="primary" data-act="newsSeen">知道了</button></div>` : "";
  const line = !home && tab !== "app" && u.ready ? `<div class="tip"><span>新版本 ${esc(u.ready)} 已下載</span><button class="primary" data-act="installUpdate">立即更新</button></div>` : "";
  box.hidden = !failed && !card && !line;
  put(box, failed + card + line);
}
function takeState(next) {
  if (!next) return;
  pc = next;
  if (panel === null) renderPanels();
  else renderNews();
}
// 面板上選的顯示方式也套用到系統匣圖示、滑鼠提示與工作列長條。
const syncDesktop = () => desktop?.set({ percent: prefs.mode === "剩餘" ? "left" : "used", clock: prefs.clock, every: prefs.every, primary: prefs.primary }).then(takeState).catch(() => {});

// 正在讀額度（和「程式更新」是兩回事，所以字面分開寫）。讀超過 90 秒就先放手，畫面回到上次的時間；背景讀到會自己換上。
let readSince = 0;
function takeQuota(next) {
  quota = next;
  if (!quota.reading?.length) readSince = 0;
  else readSince ||= Date.now();
}
const isReading = (id) => Boolean(quota.reading?.includes(id));
const working = () => busy || (readSince > 0 && Date.now() - readSince < 90e3);
function readingText() {
  const all = quota.accounts.length, left = quota.reading?.length || 0;
  return left && all ? `讀取額度中 ${all - left}/${all}` : "讀取額度中…";
}

function render() {
  const shown = Object.keys(VENDORS).map((v) => rowsFor(v)[0]).filter(Boolean);
  const times = shown.map((r) => r.fetchedAt).filter(Boolean);
  const stale = failure || !times.length || shown.some((r) => r.error);
  el("dot").classList.toggle("stale", Boolean(stale));
  el("status").textContent = working() ? readingText() : failure ? "讀取失敗" : times.length ? `${clock(Math.min(...times))} 更新` : "尚無資料";
  el("refresh").classList.toggle("spin", working());
  el("notice").hidden = !failure;
  el("notice").textContent = failure;
  renderCards();
  renderPanels();
}

async function load(force) {
  if (busy) return;
  busy = true;
  // 畫面畫到一半出錯也要放開 busy，不然會永遠停在「讀取中」、按重新整理也沒反應。
  try {
    render();
    takeQuota(await backend.quota(force, (part) => { takeQuota(part); render(); }));
    accounts = await backend.accounts();
    failure = "";
  } catch (error) {
    failure = "讀取失敗：" + error.message;
  } finally { busy = false; }
  render();
}

function dialog(html) {
  const box = el("dialog");
  box.innerHTML = html;
  if (!box.open) box.showModal();
  box.querySelector("[data-close]")?.addEventListener("click", () => box.close());
  return box;
}

function demoNotice() {
  dialog(`<h3>這是示範資料</h3><p>示範畫面的數字是假的，不能登入。要看自己的額度，請關掉上方的「顯示示範資料」開關再登入；或安裝手機版／桌面版。</p><div class="actions"><button data-close>繼續看示範</button><button id="leaveDemo" class="primary">關閉示範並登入</button><a class="btn" href="guide.html">看教學</a></div>`);
  el("dialog").querySelector("#leaveDemo").addEventListener("click", () => { store.set("demoOn", false); location.href = location.pathname; });
}

async function add(vendor) {
  if (backend.kind === "demo") return demoNotice();
  if (backend.kind === "local") {
    const reply = await backend.add(vendor);
    dialog(`<h3>新增 ${VENDORS[vendor].label} 帳號</h3><p>${esc(reply.message)}</p><div class="actions"><button data-close class="primary">知道了</button></div>`);
    accounts = await backend.accounts();
    return render();
  }
  if (vendor === "claude") return addClaude();
  if (vendor === "codex") return addCodex();
  return connectDesktop();
}

// 開了登入視窗或安裝說明之後，每 10 秒重讀一次，該帳號恢復就停（最多 5 分鐘）。
let fixTimer = 0;
function watchFix(vendor) {
  clearInterval(fixTimer);
  const until = Date.now() + 5 * 60e3;
  fixTimer = setInterval(async () => {
    await load(true);
    if (Date.now() > until || rowsFor(vendor).every((row) => !row.error)) clearInterval(fixTimer);
  }, 10e3);
}

async function fix(action, key, vendor) {
  try {
    const reply = await backend[action](key);
    dialog(`<h3>${action === "login" ? "重新登入" : "安裝指令工具"}</h3><p>${esc(reply.message)}</p><div class="actions"><button data-close class="primary">知道了</button></div>`);
    watchFix(vendor);
  } catch (error) {
    failure = "操作失敗：" + error.message;
    render();
  }
}

function connectDesktop() {
  const box = dialog(`<h3>連接這台電腦的桌面版</h3><p>在同一台電腦開著「AI 額度」桌面版時，本頁可以向它讀取三家的額度（Antigravity 只能用這個方式）。瀏覽器詢問是否允許存取本機網路時，請按允許。</p><div class="actions"><button data-close>取消</button><button class="primary" id="bridge">連接桌面版</button></div><p class="note" id="result"></p>`);
  box.querySelector("#bridge").onclick = async () => {
    store.set("bridge", true);
    box.querySelector("#result").textContent = "連接中…（請看瀏覽器是否跳出詢問）";
    try {
      await fetch(`http://127.0.0.1:${LOCAL_PORT}/api/quota`).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); });
      box.close();
      load(true);
    } catch (error) {
      box.querySelector("#result").textContent = "連不到桌面版：" + error.message;
    }
  };
}

async function addClaude() {
  const flow = await backend.claudeStart();
  const box = dialog(`<h3>登入 Claude</h3><ol><li><a href="${flow.url}" target="_blank" rel="noopener" id="open">開啟 Claude 授權頁</a>，確認帳號後按授權。</li><li>把授權後頁面顯示的整串代碼複製下來。</li><li>回到這裡貼上：</li></ol><input type="text" id="code" placeholder="貼上授權代碼" autocomplete="off"><p class="note" id="result"></p><div class="actions"><button data-close>取消</button><button class="primary" id="finish">完成登入</button></div>`);
  box.querySelector("#finish").onclick = async () => {
    const result = box.querySelector("#result");
    result.textContent = "登入中…";
    try {
      await backend.claudeFinish(box.querySelector("#code").value, flow);
      box.close();
      load(true);
    } catch (error) { result.textContent = "登入失敗：" + error.message; }
  };
}

async function addCodex() {
  const box = dialog(`<h3>登入 Codex</h3><p class="note" id="result">向 OpenAI 取得登入代碼…</p><div id="body"></div><div class="actions"><button data-close>取消</button></div>`);
  try {
    const flow = await backend.codexStart();
    box.querySelector("#body").innerHTML = `<ol><li><a href="${flow.url}" target="_blank" rel="noopener">開啟 OpenAI 裝置登入頁</a></li><li>輸入這組代碼並按同意：</li></ol><div class="code">${esc(flow.userCode)}</div><button id="copyCode" class="primary">複製代碼</button><p class="note">OpenAI 頁面若要求先開啟「裝置代碼登入」：打開 chatgpt.com → 左下角頭像 → 設定 → 安全性與登入 → 拉到最下面，打開「啟用 Codex、Excel、PowerPoint 和 Word 的裝置代碼登入」，再回來重做這一步。代碼只用在你自己按出來的這次登入，不要給別人。</p>`;
    const copyBtn = box.querySelector("#copyCode");
    copyBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(flow.userCode); copyBtn.textContent = "已複製 ✓"; }
      catch { const range = document.createRange(); range.selectNodeContents(box.querySelector(".code")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); copyBtn.textContent = "已選取，請按 Ctrl+C"; }
    };
    box.querySelector("#result").textContent = "等你在 OpenAI 頁面完成授權…（最多 15 分鐘）";
    const deadline = Date.now() + 15 * 60e3;
    while (box.open && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, flow.interval * 1000));
      if (box.open && await backend.codexPoll(flow)) { box.close(); return load(true); }
    }
  } catch (error) { box.querySelector("#result").textContent = "登入失敗：" + error.message; }
}

function toggle(id) {
  panel = panel === id ? null : id;
  moreThemes = false;
  applyTheme(prefs.theme);
  renderPanels();
}

document.addEventListener("click", async (event) => {
  // 顯示設定旁邊的透明處：收起來。
  if (desktop && panel === "themeMenu" && event.target.matches("html, body, .page, .stage")) return toggle("themeMenu");
  const target = event.target.closest("button,[data-primary]");
  if (!target) return;
  const d = target.dataset;
  if (["copySettings", "pasteSettings", "saveSettings", "openSettings"].includes(target.id)) return settingsAction(target.id);
  if ("notes" in d) { notesOpen = !notesOpen; return renderPanels(); }
  if ("more" in d) { moreThemes = !moreThemes; return renderPanels(); }
  if (target.id === "themeBtn" || "side" in d) { if (PC) { prefs.pcTab = "home"; el("body").scrollTop = 0; } return toggle("themeMenu"); }
  if (target.id === "accountsBtn") return toggle("accountsPanel");
  if (target.id === "settingsBtn") return toggle("settingsPanel");
  if (target.id === "refresh") return load(true);
  if (target.id === "closeBtn") return desktop?.hide();
  if (target.id === "pinBtn") { pinned = !pinned; desktop?.pin(pinned); return target.classList.toggle("on", pinned); }
  if (target.id === "connect") return connectDesktop();
  if (d.add) return add(d.add);
  if (d.login) return fix("login", d.login, accounts.find((x) => x.id === d.login)?.vendor);
  if (d.install) return fix("install", d.install, d.install);
  if ("retry" in d) return load(true);
  if (d.remove) {
    if (backend.kind === "demo") return demoNotice();
    if (!confirm("移除這個帳號？")) return;
    await backend.remove(d.remove);
    accounts = await backend.accounts();
    return load(true);
  }
  if (d.set && desktop) {
    const [key, raw] = d.set.split(":"), [name, vendor] = key.split("."), value = raw === "true" ? true : raw === "false" ? false : raw;
    if (key === "strip" && raw !== "off") { prefs.stripStyle = raw; savePrefs(); }
    // 開關與滑動選擇先在畫面上動起來，動畫播完才重畫。
    const slider = target.parentElement.classList.contains("slide") ? target.parentElement : null;
    if (slider) slider.style.setProperty("--i", [...slider.querySelectorAll("button")].indexOf(target));
    if (slider) for (const b of slider.querySelectorAll("button")) b.classList.toggle("on", b === target);
    if (target.classList.contains("sw")) target.setAttribute("aria-checked", value !== "off" && value !== false && value !== "fill");
    const moving = slider || target.classList.contains("sw") ? new Promise((resolve) => setTimeout(resolve, 200)) : null;
    // 「icons.claude」＝只改那一家；「icons.*」＝三家一起。
    const next = await desktop.set({ [name]: !vendor ? value : Object.fromEntries((vendor === "*" ? rotVendors : [vendor]).map((v) => [v, value])) });
    await moving;
    return takeState(next);
  }
  if (d.act && desktop) return takeState(await desktop.act(d.act, d.value));
  if (d.tab) {
    if (prefs.pcTab !== d.tab || panel) { prefs.pcTab = d.tab; panel = null; applyTheme(prefs.theme); el("body").scrollTop = 0; renderPanels(); }
    return;
  }
  if (d.rot) return rotStep(Number(d.rot));
  if ("pause" in d) { prefs.miniPaused = !prefs.miniPaused; savePrefs(); return renderCards(); }
  if (d.pref) {
    prefs[d.pref] = NUMERIC_PREFS.includes(d.pref) ? Number(d.value) : d.value;
    if (PREF_VIEW[d.pref]) prefs.view = PREF_VIEW[d.pref];
    schedule(); // 自動更新間隔；輪播間隔會在下面 render() → renderCards() 重設計時器，目前顯示的那一家不變
    // 滑塊：卡片馬上換，整頁等底色塊滑到位再重畫。
    const slider = target.parentElement.classList.contains("slide") ? target.parentElement : null;
    if (slider) {
      const buttons = [...slider.querySelectorAll("button")];
      slider.style.setProperty("--i", buttons.indexOf(target));
      for (const b of buttons) b.classList.toggle("on", b === target);
      savePrefs();
      renderCards();
      syncDesktop();
      return void setTimeout(render, 190);
    }
  }
  else if (d.view) prefs.view = d.view === "mini" ? "mini" : "std";
  else if (d.theme) { prefs.theme = Number(d.theme); if (!PC) panel = null; applyTheme(prefs.theme); }
  else if (d.open) prefs.open[d.open] = !prefs.open[d.open];
  else if (d.primary) { const [vendor, id] = d.primary.split(":"); prefs.primary[vendor] = id; }
  else if (target.id === "export") {
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([backend.exportData()], { type: "application/json" })), download: "ai-quota-accounts.json" });
    return link.click();
  } else if (target.id === "import") return el("file").click();
  else return;
  savePrefs();
  render();
  syncDesktop();
});
// 下拉選單：面板偏好存在這一頁，工作列的設定交給主程式。
document.addEventListener("change", async (event) => {
  const target = event.target.closest("select");
  if (!target) return;
  const { select: pref, setting } = target.dataset;
  const value = target.value;
  target.blur();
  if (setting) return takeState(await desktop.set({ [setting]: value }));
  prefs[pref] = NUMERIC_PREFS.includes(pref) ? Number(value) : value;
  savePrefs();
  schedule();
  render();
  syncDesktop();
});
// 滑塊可以按住往左右拖，拖到哪一格就換到哪一格。
let dragging = "";
document.addEventListener("pointerdown", (event) => { dragging = event.target.closest(".slide[data-slide]")?.dataset.slide || ""; });
document.addEventListener("pointerup", () => { dragging = ""; });
document.addEventListener("pointermove", (event) => {
  if (!dragging || !(event.buttons & 1)) return;
  const button = document.elementFromPoint(event.clientX, event.clientY)?.closest(".slide[data-slide] button");
  if (button && button.parentElement.dataset.slide === dragging && !button.classList.contains("on")) button.click();
});
// 輪播：滑鼠移上去暫停、左右滑動切換（位移超過 40px）。
(() => {
  const box = el("cards");
  let startX = null;
  box.addEventListener("mouseenter", () => { rotHover = true; });
  box.addEventListener("mouseleave", () => { rotHover = false; });
  box.addEventListener("pointerdown", (e) => { startX = e.clientX; });
  box.addEventListener("pointerup", (e) => {
    if (startX === null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (prefs.view === "mini" && prefs.miniVendor === "rotate" && Math.abs(dx) > 40) rotStep(dx < 0 ? 1 : -1);
  });
  box.addEventListener("pointercancel", () => { startX = null; });
})();
el("file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try { const n = backend.importData(await file.text()); alert(`已匯入 ${n} 個帳號`); accounts = await backend.accounts(); load(true); }
  catch (error) { alert("匯入失敗：" + error.message); }
  event.target.value = "";
});

// 內容變高變矮時，面板跟著調整。
if (desktop) { const watch = new ResizeObserver(fit); watch.observe(el("inner")); watch.observe(el("themeMenu")); }

let timer = 0;
function schedule() {
  clearInterval(timer);
  if (desktop) return; // 桌面版由主程式定時讀，讀到就送過來（onQuota）
  timer = setInterval(() => load(true), prefs.every * 60e3);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
// 電腦版的「還有多久重置」每 30 秒往下跳。
if (PC) setInterval(() => { if (!document.hidden && !busy) render(); }, 30e3);
if (desktop) {
  desktop.onState(takeState);
  desktop.onQuota?.((data) => { takeQuota(data); if (!busy) render(); });
  desktop.onFocusVendor((vendor) => { hot = vendor; prefs.pcTab = "home"; panel = null; applyTheme(prefs.theme); el("body").scrollTop = 0; renderPanels(); });
  desktop.getState().then(takeState).then(syncDesktop).catch(() => {});
}
(async () => {
  applyTheme(prefs.theme);
  if (backend.cached) quota = backend.cached();
  try { accounts = await backend.accounts(); } catch (error) { failure = error.message; }
  render();
  schedule();
  load(false);
})();
