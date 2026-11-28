// 只聽本機的小伺服器：提供畫面與額度（只有百分比、時間和遮蔽過的帳號名稱）。
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const readers = require("./readers");

const PORT = 47831;
const SITE = "https://ai-quota-widget-livid.vercel.app";
const FILES = { "/": "index.html", "/index.html": "index.html", "/app.css": "app.css", "/app.js": "app.js", "/backend.js": "backend.js", "/themes.js": "themes.js", "/icon.png": "icon.png", "/manifest.webmanifest": "manifest.webmanifest" };
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const DEFAULTS = ["claude", "codex", "antigravity"].map((vendor) => ({ id: vendor, vendor, dir: null }));

function createStore(dataDir) {
  const file = path.join(dataDir, "accounts.json");
  const load = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return DEFAULTS.slice(); } };
  const save = (list) => { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(list, null, 1)); };
  return { load, save };
}

function createService(dataDir, onUpdate = () => {}) {
  const store = createStore(dataDir);
  const last = new Map();
  let running = null, readAt = 0;

  const placeholder = (a) => last.get(a.id) || { id: a.id, vendor: a.vendor, name: { claude: "Claude", codex: "Codex", antigravity: "Antigravity" }[a.vendor], short: { used: null, resetAt: null }, long: { used: null, resetAt: null }, longKind: "week", pools: [], fetchedAt: null };

  async function readOne(account) {
    try {
      const quota = await readers.read[account.vendor](account.dir);
      last.set(account.id, { id: account.id, vendor: account.vendor, ...quota, fetchedAt: Date.now() });
    } catch (error) {
      // 失敗時保留上次的數字，只標示錯誤；沒讀到的欄位不當成 0。
      last.set(account.id, { ...placeholder(account), error: error.message });
    }
  }

  function quota(force) {
    // 30 秒防抖：連按刷新沿用進行中或剛完成的結果。
    if (!running && (!readAt || (force ? Date.now() - readAt > 5e3 : Date.now() - readAt > 30e3))) {
      running = Promise.all(store.load().map(readOne)).then(() => { readAt = Date.now(); }).finally(() => { running = null; onUpdate(snapshot()); });
    }
    return (running || Promise.resolve()).then(snapshot);
  }
  const snapshot = () => ({ accounts: store.load().map(placeholder), updatedAt: readAt });

  function change(body) {
    const list = store.load();
    if (body.op === "remove") {
      store.save(list.filter((a) => a.id !== body.id));
      last.delete(body.id);
      return { message: "已移除" };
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
          const data = await service.quota(url.searchParams.has("force"));
          // 公開網站（使用者按了「連接桌面版」）借到的同樣只有百分比、時間和遮蔽過的名稱。
          return json(200, data);
        }
        if (req.method === "GET" && url.pathname === "/api/accounts") return json(200, service.accounts());
        if (req.method === "POST" && url.pathname === "/api/accounts") {
          if (!own || req.headers["x-aiq"] !== "1") return json(403, { error: "forbidden" });
          let raw = "";
          for await (const chunk of req) { raw += chunk; if (raw.length > 4096) return json(413, { error: "too large" }); }
          return json(200, service.change(JSON.parse(raw)));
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
