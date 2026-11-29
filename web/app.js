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
// Antigravity 回傳的額度群組名稱是英文：能翻的翻成中文（Claude and GPT models → Claude 與 GPT 模型）。
const zhPool = (label) => String(label ?? "").replace(/\bmodels?\b/gi, "模型").replace(/\s+and\s+/gi, " 與 ").replace(/\s+/g, " ").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const prefs = { theme: 5, mode: "已用", every: 5, clock: "24", primary: {}, open: {}, ...store.get("prefs", {}) };
const savePrefs = () => store.set("prefs", prefs);
const desktop = window.aiqDesktop || null;
let trayCfg = null; // 桌面版的系統匣圖示設定（只有桌面版面板才有）
if (desktop?.getTray) desktop.getTray().then((cfg) => { trayCfg = cfg; renderPanels(); }).catch(() => {});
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
const color = (u) => (u >= 95 ? "#ef4444" : u >= 80 ? "#f97316" : u >= 60 ? "#eab308" : "#10b981");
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
  const subs = open ? extras.map((x) => `<div class="sub"${x.id ? ` data-primary="${vendor}:${x.id}" title="點一下設為主帳號"` : ""}><div class="item"><span class="mail">${esc(x.label)}</span>${x.plan}</div>${bars(x.pool, x.row, wide)}${x.row.error && x.id ? `<div class="err">${esc(x.row.error)}</div>` : ""}</div>`).join("") : "";
  const loginBtn = main.needLogin && backend.kind === "local" ? `<button class="login" data-add="${vendor}">登入</button>` : "";
  return `<div class="card">${head(main, wide ? chip : "")}${bars(main, main, wide)}${main.error ? `<div class="err">${esc(main.error)}</div>` : ""}${loginBtn}${foot}${subs}</div>`;
}

function applyTheme(index) {
  const theme = THEMES[index] || THEMES[5];
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.style.setProperty("--w-base", theme.group === "light" ? "#f4f7fb" : "#0f1420");
  root.style.colorScheme = theme.group === "light" ? "light" : "dark";
}

function renderPanels() {
  for (const [button, id] of [["themeBtn", "themeMenu"], ["accountsBtn", "accountsPanel"], ["settingsBtn", "settingsPanel"]]) {
    el(id).hidden = panel !== id;
    el(button).classList.toggle("on", panel === id);
  }
  if (panel === "themeMenu") {
    el("themeMenu").innerHTML = `<h2>主題（移過去預覽，點一下套用）</h2><div class="themes">${THEMES.map((t, i) => `<button class="theme${i === prefs.theme ? " on" : ""}" data-theme="${i}"><i style="background:${t.swatch}"></i>${t.name}</button>`).join("")}</div>`;
  }
  if (panel === "accountsPanel") {
    el("accountsPanel").innerHTML = `<h2>帳號與方案</h2>` + Object.entries(VENDORS).map(([vendor, meta]) => {
      const mine = rowsFor(vendor);
      const items = mine.map((a, i) => `<div class="item"><span class="mail">${esc(a.email || "（未提供信箱）")}</span>${planBadge(a)}${mine.length > 1 ? (i === 0 ? "<span title=\"主帳號\">★</span>" : `<button class="link" data-primary="${vendor}:${a.id}">設為主帳</button>`) : ""}<button class="link" data-remove="${a.id}">移除</button></div>`).join("");
      return `<div class="group">${getVendorIconSVG(meta.icon, 21)}<div class="list"><b>${meta.label}</b>${items || '<span class="note">尚未登入</span>'}<button class="link" data-add="${vendor}">＋ 新增帳號</button></div></div>`;
    }).join("") + (backend.kind === "web" ? `<div class="row"><span class="note">同一台電腦裝了桌面版？</span><button id="connect">連接桌面版</button></div>` : "");
  }
  if (panel === "settingsPanel") {
    const seg = (key, options, text = (o) => o) => `<div class="seg">${options.map((o) => `<button class="${prefs[key] === o ? "on" : ""}" data-pref="${key}" data-value="${o}">${text(o)}</button>`).join("")}</div>`;
    el("settingsPanel").innerHTML = `<h2>設定</h2><div class="row">百分比顯示${seg("mode", ["已用", "剩餘"])}</div><div class="row">自動更新${seg("every", [5, 15, 30, 60], (m) => m + " 分")}</div><div class="row">時間格式${seg("clock", ["24", "12"], (o) => o + " 小時")}</div>` +
      (trayCfg ? trayRows() : "") + (backend.kind === "web" ? `<div class="row">帳號備份<div class="seg"><button id="export">匯出</button><button id="import">匯入</button></div></div>` : "");
  }
}

// 桌面版專用：系統匣圖示上的三家小圖要不要顯示、放上緣或下緣、多大。
function trayRows() {
  const seg = (key, options) => `<div class="seg">${options.map(([value, text]) => `<button class="${trayCfg[key] === value ? "on" : ""}" data-tray="${key}:${value}">${text}</button>`).join("")}</div>`;
  const bars = trayCfg.mode === "bars";
  return `<div class="row">系統匣圖示${seg("mode", [["bars", "動態長條"], ["focus", "最吃緊的一家"], ["app", "固定圖示"]])}</div>` +
    (bars ? `<div class="row">長條上的小圖${seg("logoPosition", [["off", "不顯示"], ["top", "上緣"], ["bottom", "下緣"]])}</div>` : "") +
    (bars && trayCfg.logoPosition !== "off" ? `<div class="row">小圖大小${seg("logoSize", [["small", "小"], ["medium", "中"], ["large", "大"]])}</div>` : "");
}

function render() {
  const shown = Object.keys(VENDORS).map((v) => rowsFor(v)[0]).filter(Boolean);
  const times = shown.map((r) => r.fetchedAt).filter(Boolean);
  const stale = failure || !times.length || shown.some((r) => r.error);
  el("dot").classList.toggle("stale", Boolean(stale));
  el("status").textContent = busy ? "更新中…" : failure ? "讀取失敗" : times.length ? `${clock(Math.min(...times))} 更新` : "尚無資料";
  el("refresh").classList.toggle("spin", busy);
  el("notice").hidden = !failure;
  el("notice").textContent = failure;
  el("cards").innerHTML = `${card("claude", true)}<div class="cols">${card("codex")}${card("antigravity")}</div>`;
  renderPanels();
}

async function load(force) {
  if (busy) return;
  busy = true;
  render();
  try {
    quota = await backend.quota(force);
    accounts = await backend.accounts();
    failure = "";
  } catch (error) {
    failure = "讀取失敗：" + error.message;
  }
  busy = false;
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
  applyTheme(prefs.theme);
  renderPanels();
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button,[data-primary]");
  if (!target) return;
  const d = target.dataset;
  if (target.id === "themeBtn") return toggle("themeMenu");
  if (target.id === "accountsBtn") return toggle("accountsPanel");
  if (target.id === "settingsBtn") return toggle("settingsPanel");
  if (target.id === "refresh") return load(true);
  if (target.id === "closeBtn") return desktop?.hide();
  if (target.id === "pinBtn") { pinned = !pinned; desktop?.pin(pinned); return target.classList.toggle("on", pinned); }
  if (target.id === "connect") return connectDesktop();
  if (d.add) return add(d.add);
  if (d.remove) {
    if (backend.kind === "demo") return demoNotice();
    if (!confirm("移除這個帳號？")) return;
    await backend.remove(d.remove);
    accounts = await backend.accounts();
    return load(true);
  }
  if (d.tray && desktop?.setTray) {
    const [key, value] = d.tray.split(":");
    trayCfg = await desktop.setTray({ [key]: value });
    return renderPanels();
  }
  if (d.pref) { prefs[d.pref] = d.pref === "every" ? Number(d.value) : d.value; schedule(); }
  else if (d.theme) { prefs.theme = Number(d.theme); panel = null; applyTheme(prefs.theme); }
  else if (d.open) prefs.open[d.open] = !prefs.open[d.open];
  else if (d.primary) { const [vendor, id] = d.primary.split(":"); prefs.primary[vendor] = id; }
  else if (target.id === "export") {
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([backend.exportData()], { type: "application/json" })), download: "ai-quota-accounts.json" });
    return link.click();
  } else if (target.id === "import") return el("file").click();
  else return;
  savePrefs();
  render();
});
// 滑過主題就預覽，移開還原成已選的那一款。
el("themeMenu").addEventListener("mouseover", (event) => { const item = event.target.closest("[data-theme]"); if (item) applyTheme(Number(item.dataset.theme)); });
el("themeMenu").addEventListener("mouseleave", () => applyTheme(prefs.theme));
el("file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try { const n = backend.importData(await file.text()); alert(`已匯入 ${n} 個帳號`); accounts = await backend.accounts(); load(true); }
  catch (error) { alert("匯入失敗：" + error.message); }
  event.target.value = "";
});

// 桌面面板的高度跟著內容走。
if (desktop) new ResizeObserver(() => desktop.resize(Math.ceil(el("shell").scrollHeight) + 2)).observe(el("cards").parentElement);
if (desktop) new MutationObserver(() => desktop.resize(Math.ceil(el("shell").scrollHeight) + 2)).observe(el("shell"), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });

let timer = 0;
function schedule() {
  clearInterval(timer);
  timer = setInterval(() => load(true), prefs.every * 60e3);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
(async () => {
  applyTheme(prefs.theme);
  if (backend.cached) quota = backend.cached();
  try { accounts = await backend.accounts(); } catch (error) { failure = error.message; }
  render();
  schedule();
  load(false);
})();
