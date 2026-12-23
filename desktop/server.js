// 只聽本機的小伺服器：提供畫面與額度（只有百分比、時間和遮蔽過的帳號名稱）。
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const readers = require("./readers");
const { createAntigravity } = require("./antigravity");

const PORT = 47831;
const SITE = "https://ai-quota-widget-livid.vercel.app";
const FILES = { "/": "index.html", "/index.html": "index.html", "/app.css": "app.css", "/app.js": "app.js", "/backend.js": "backend.js", "/themes.js": "themes.js", "/strip.html": "strip.html", "/strip.js": "strip.js", "/strip.css": "strip.css", "/icon.png": "icon.png", "/manifest.webmanifest": "manifest.webmanifest" };
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
// 指令工具的官方安裝說明（按『安裝教學』時用預設瀏覽器開啟，不代為下載執行）。
const INSTALL_PAGES = { claude: "https://code.claude.com/docs/en/setup", codex: "https://developers.openai.com/codex/cli" };
const DEFAULTS = ["claude", "codex", "antigravity"].map((vendor) => ({ id: vendor, vendor, dir: null }));

function createStore(dataDir) {
  const file = path.join(dataDir, "accounts.json");
  const load = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return DEFAULTS.slice(); } };
  const save = (list) => { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(list, null, 1)); };
  return { load, save };
}

// options：safeStorage（Electron 的加密儲存）、openExternal（開預設瀏覽器）；其餘僅供測試注入。
function createService(dataDir, onUpdate = () => {}, options = {}) {
  const store = createStore(dataDir);
  const agy = options.antigravity || createAntigravity({ dir: path.join(dataDir, "agy-oauth"), safeStorage: options.safeStorage, openExternal: options.openExternal, ...options.antigravityOptions });
  const hasAgy = options.hasAgy || readers.hasAgy;
  let loginSeq = 0;
  const last = new Map();
  const reading = new Set(); // 正在讀的帳號；面板用它顯示「讀取額度中 1/3」
  let running = null, readAt = 0;

  const placeholder = (a) => last.get(a.id) || { id: a.id, vendor: a.vendor, name: { claude: "Claude", codex: "Codex", antigravity: "Antigravity" }[a.vendor], short: { used: null, resetAt: null }, long: { used: null, resetAt: null }, longKind: "week", pools: [], fetchedAt: null };

  // Antigravity 的讀取順序：有 OAuth 登入就走 OAuth；沒有但電腦有 agy 就沿用 CLI；都沒有就請使用者登入。
  async function readAntigravity(account) {
    if (agy.has(account.id)) return agy.readQuota(account.id);
    if (hasAgy()) return readers.read.antigravity(account.dir);
    throw Object.assign(new Error("尚未登入 Antigravity：請在面板按『登入』"), { needLogin: true });
  }

  const READ_LIMIT = options.readLimit || 270e3; // 保險：任何一家的讀取卡死，都不能讓之後的讀取全部跟著停擺
  const capped = (work) => { let timer; return Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("讀取太久沒有回應，先跳過這次")), READ_LIMIT); })]).finally(() => clearTimeout(timer)); };

  async function readOne(account) {
    const began = Date.now();
    // options.diag：故障記錄（沒勾選時它自己什麼都不寫）。
    const note = (event, text) => options.diag?.(event, `${account.vendor} ${Date.now() - began}ms ${text}${account.vendor === "claude" ? `；登入檔最後更新 ${readers.loginStamp(account.dir)}` : ""}`);
    try {
      const quota = await capped(account.vendor === "antigravity" ? readAntigravity(account) : (options.read || readers.read)[account.vendor](account.dir, (why) => note("登入失敗，重試一次", why)));
      last.set(account.id, { id: account.id, vendor: account.vendor, ...quota, fetchedAt: Date.now() });
      note("讀取成功", `5h=${quota.short?.used} 週=${quota.long?.used}`);
    } catch (error) {
      // 失敗時保留上次的數字，只標示錯誤；沒讀到的欄位不當成 0。needLogin 讓畫面顯示「登入」按鈕。
      last.set(account.id, { ...placeholder(account), error: error.message, needLogin: Boolean(error.needLogin), needInstall: Boolean(error.needInstall) });
      note("讀取失敗", `${error.message}${error.detail ? `；原始訊息：${error.detail}` : ""}`);
    }
  }

  // 每讀完一家就先送出去，不用等最慢的那一家。沒按重新整理時，2 分鐘內不重讀；連按則沿用進行中或剛完成的結果。
  function quota(force) {
    if (!running && (!readAt || Date.now() - readAt > (force ? 1500 : 120e3))) {
      const list = store.load();
      for (const a of list) reading.add(a.id);
      const one = (a) => readOne(a).finally(() => { reading.delete(a.id); if (reading.size) onUpdate(snapshot()); });
      running = Promise.all(list.map(one)).then(() => { readAt = Date.now(); }).finally(() => { running = null; onUpdate(snapshot()); });
      onUpdate(snapshot());
    }
    return (running || Promise.resolve()).then(snapshot);
  }
  const snapshot = () => ({ accounts: store.load().map(placeholder), updatedAt: readAt, reading: [...reading] });

  // 登入完成後立刻重讀；若剛好有一輪讀取在跑，等它結束再讀一次，免得被舊結果蓋掉。
  const refreshNow = () => { const again = () => { readAt = 0; return quota(true); }; return running ? running.then(again) : again(); };

  // Antigravity 登入：本機接 Google OAuth 回呼，成功後把更新權杖加密存起來。
  async function addAntigravity(list) {
    const known = list.filter((a) => a.vendor === "antigravity");
    // 優先重用「需要登入」的帳號（失效、登入失敗），或沒有任何讀取方式的空帳號，避免留下一堆殘骸。
    const reuse = known.find((a) => last.get(a.id)?.needLogin || (!agy.has(a.id) && !hasAgy()));
    const id = reuse ? reuse.id : known.length ? `antigravity-${crypto.randomBytes(3).toString("hex")}` : "antigravity";
    const mine = ++loginSeq;
    let login;
    try { login = await agy.beginLogin(); }
    catch (error) { return { message: `無法開始登入：${error.message}` }; }
    if (!reuse) store.save(store.load().concat({ id, vendor: "antigravity", dir: null }));
    last.set(id, { ...placeholder({ id, vendor: "antigravity" }), error: "等待你在瀏覽器完成 Google 授權…", needLogin: true });
    login.done.then(async (record) => {
      if (!store.load().some((a) => a.id === id)) return;
      agy.save(id, record);
      last.delete(id);
      await refreshNow();
    }).catch((error) => {
      if (mine !== loginSeq || !store.load().some((a) => a.id === id)) return;
      last.set(id, { ...placeholder({ id, vendor: "antigravity" }), error: `登入失敗：${error.message}`, needLogin: true });
      onUpdate(snapshot());
    });
    onUpdate(snapshot());
    return { message: "已用預設瀏覽器開啟 Google 授權頁。在瀏覽器按同意後，這個面板會自動完成登入（最多等 5 分鐘）；看不到結果可按重新整理。" };
  }

  function change(body) {
    const list = store.load();
    if (body.op === "remove") {
      store.save(list.filter((a) => a.id !== body.id));
      last.delete(body.id);
      // 連同加密的登入資料一起刪掉。
      if (list.some((a) => a.id === body.id && a.vendor === "antigravity")) agy.remove(body.id);
      return { message: "已移除" };
    }
    if (body.op === "add" && body.vendor === "antigravity") return addAntigravity(list);
    if (body.op === "login") {
      const account = list.find((a) => a.id === body.id);
      if (!account) throw new Error("找不到這個帳號");
      if (account.vendor === "antigravity") return addAntigravity(list);
      options.diag?.("按了重新登入", account.vendor);
      try { (options.openLogin || readers.openLogin)(account.vendor, account.dir); }
      catch (error) { return { message: error.message }; }
      readAt = 0;
      return { message: "已開啟登入視窗：在跳出的瀏覽器完成授權，這個面板會自動重新讀取。" };
    }
    if (body.op === "install" && INSTALL_PAGES[body.vendor]) {
      options.openExternal?.(INSTALL_PAGES[body.vendor]);
      readAt = 0;
      return { message: "已開啟官方安裝說明。安裝完成後回來按『重新偵測』。" };
    }
    if (body.op === "add" && ["claude", "codex", "antigravity"].includes(body.vendor)) {
      // 該服務還沒有任何帳號：沿用這台電腦原本的 CLI 登入；否則開新資料夾另外登入。
      const first = !list.some((a) => a.vendor === body.vendor);
      const id = first ? body.vendor : `${body.vendor}-${crypto.randomBytes(3).toString("hex")}`;
      const dir = first ? null : path.join(dataDir, "profiles", id);
      if (dir) { fs.mkdirSync(dir, { recursive: true }); readers.openLogin(body.vendor, dir); }
      store.save(list.concat({ id, vendor: body.vendor, dir }));
      readAt = 0;
      return { message: dir ? "已開啟登入視窗：依視窗指示在瀏覽器完成授權，再回來按重新整理。" : "已使用這台電腦現有的官方 CLI 登入。" };
    }
    throw new Error("不支援的操作");
  }

  const accounts = () => snapshot().accounts.map(({ id, vendor, name }) => ({ id, vendor, name }));
  return { quota, accounts, change, snapshot };
}

function startServer(service, webDir, port = PORT) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const host = req.headers.host || "";
    // 擋掉用其他網域名稱指到本機的請求（DNS rebinding）。
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return res.writeHead(403).end();
    const origin = req.headers.origin;
    const own = !origin || origin === `http://${host}`;
    const bridge = origin === SITE && url.pathname === "/api/quota";
    if (bridge) {
      res.setHeader("Access-Control-Allow-Origin", SITE);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
    if (req.method === "OPTIONS") return res.writeHead(bridge ? 204 : 403).end();
    const json = (code, body) => res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(body));
    try {
      if (url.pathname.startsWith("/api/")) {
        if (!own && !bridge) return json(403, { error: "forbidden" });
        if (req.method === "GET" && url.pathname === "/api/quota") {
          // now：面板用的，立刻回目前的數字與還在讀的帳號，再回來問進度；沒帶就等全部讀完（公開網站借資料）。
          const work = service.quota(url.searchParams.has("force"));
          const data = url.searchParams.has("now") ? service.snapshot() : await work;
          // 公開網站（使用者按了「連接桌面版」）借到的同樣只有百分比、時間和遮蔽過的名稱。
          return json(200, data);
        }
        if (req.method === "GET" && url.pathname === "/api/accounts") return json(200, service.accounts());
        if (req.method === "POST" && url.pathname === "/api/accounts") {
          if (!own || req.headers["x-aiq"] !== "1") return json(403, { error: "forbidden" });
          let raw = "";
          for await (const chunk of req) { raw += chunk; if (raw.length > 4096) return json(413, { error: "too large" }); }
          return json(200, await service.change(JSON.parse(raw)));
        }
        return json(404, { error: "not found" });
      }
      const name = FILES[url.pathname];
      if (!name || req.method !== "GET") return res.writeHead(404).end();
      res.writeHead(200, { "content-type": TYPES[path.extname(name)], "cache-control": "no-store" });
      fs.createReadStream(path.join(webDir, name)).pipe(res);
    } catch (error) {
      json(500, { error: error.message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

module.exports = { createService, startServer, PORT, SITE };

// 不開桌面程式、只開本機網頁時：node server.js <資料夾>
if (require.main === module) {
  const dataDir = process.argv[2] || path.join(process.env.APPDATA || ".", "ai-quota-desktop");
  startServer(createService(dataDir), path.join(__dirname, "..", "web")).then(() => console.log(`http://127.0.0.1:${PORT}/`));
}
