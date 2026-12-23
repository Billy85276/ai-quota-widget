// Antigravity：直接用 Google 帳號授權（OAuth + PKCE，本機 127.0.0.1 接回呼）並讀額度，不需要 agy 指令。
// 常數、請求格式與解析規則都照 Android 版（app/.../providers/antigravity/*.kt、ProviderEndpoints.kt）移植。
// 更新用的權杖（refresh token）只存在 Electron safeStorage 加密過的檔案裡，絕不明文、不寫進 log。
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { mask } = require("./readers");

const HUB_VERSION = "2.25.0";
const AGY = {
  // 這是 Google「安裝型應用程式」的公開用戶端密鑰（RFC 8252 §8.5），不是機密；真正的保護是 PKCE。
  CLIENT_ID: "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com",
  CLIENT_SECRET: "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",
  AUTH_ENDPOINT: "https://accounts.google.com/o/oauth2/v2/auth",
  TOKEN_ENDPOINT: "https://oauth2.googleapis.com/token",
  USERINFO_ENDPOINT: "https://www.googleapis.com/oauth2/v2/userinfo?alt=json",
  REDIRECT_PORT: 51121,
  REDIRECT_PATH: "/oauth-callback",
  SCOPES: [
    "https://www.googleapis.com/auth/cloud-platform",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    "https://www.googleapis.com/auth/cclog",
    "https://www.googleapis.com/auth/experimentsandconfigs",
  ],
  LOAD_CODE_ASSIST_URLS: [
    "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist",
    "https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist",
  ],
  QUOTA_URLS: [
    "https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary",
    "https://daily-cloudcode-pa.sandbox.googleapis.com/v1internal:retrieveUserQuotaSummary",
    "https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary",
  ],
  USER_AGENT: `antigravity/hub/${HUB_VERSION} (aidev_client; os_type=darwin; arch=arm64)`,
};
// ideType 必須是 ANTIGRAVITY：用 Gemini Code Assist 的值會拿到沒有 Antigravity 額度群組的專案。
const LOAD_CODE_ASSIST_BODY = JSON.stringify({ metadata: { ideType: "ANTIGRAVITY", platform: "PLATFORM_UNSPECIFIED", pluginType: "GEMINI" } });

const LOGIN_TIMEOUT_MS = 5 * 60e3;
const REQUEST_TIMEOUT_MS = 20e3;
const REFRESH_MARGIN_MS = 120e3;
const FIVE_HOURS_SECONDS = 18000;
const WEEK_SECONDS = 604800;

const MSG = {
  needLogin: "尚未登入 Antigravity：請在面板按『登入』",
  expired: "Antigravity 登入已失效，需要重新登入：請在面板按『登入』",
  cannotDecrypt: "Antigravity 的登入資料無法解密（可能換了 Windows 使用者或重灌過）：請在面板按『登入』重新登入",
  noEncryption: "這台電腦目前無法使用 Windows 加密功能，為了安全不會儲存登入資料，所以無法登入 Antigravity",
  network: "暫時連不上 Google（網路或伺服器問題），稍後會自動重試",
  rateLimited: "Antigravity 查詢太頻繁被限流，稍後會自動重試",
  rejected: "Antigravity 拒絕存取（帳號可能還沒開通，或需要重新登入）：請在面板按『登入』",
  noQuota: "Antigravity 沒有回傳額度",
};

// 帶旗標的錯誤：needLogin 讓畫面知道要出現「登入」按鈕。
function failure(message, extra = {}) {
  return Object.assign(new Error(message), extra);
}
// 內部用的 HTTP 錯誤分類：auth（401/403）、limit（429）、http（其他狀態）、network（連線失敗）、bad（格式不對）。
const httpFailure = (kind, status, message) => Object.assign(new Error(message || kind), { kind, status });

// ---------- 寬鬆的 JSON 讀取（對應 JsonSupport.kt） ----------
const hasValue = (v) => v !== undefined && v !== null;
function field(obj, ...names) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  for (const name of names) if (hasValue(obj[name])) return obj[name];
  return null;
}
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function str(obj, ...names) {
  const v = field(obj, ...names);
  if (!hasValue(v) || isObject(v) || Array.isArray(v)) return null;
  const text = String(v).trim();
  return text && text !== "null" ? text : null;
}
function num(obj, ...names) {
  const v = field(obj, ...names);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}
function bool(obj, ...names) {
  const v = field(obj, ...names);
  if (!hasValue(v) || isObject(v) || Array.isArray(v)) return null;
  const text = String(v).trim().toLowerCase();
  return text === "true" ? true : text === "false" ? false : null;
}
const obj = (source, ...names) => (isObject(field(source, ...names)) ? field(source, ...names) : null);

// 對應 Instants.parse：數字是 epoch（秒或毫秒），否則是 ISO-8601（沒寫時區就當 UTC）。
function parseInstant(value) {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  const epoch = (n) => (n <= 0 ? null : n < 1e10 ? n * 1000 : n);
  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) {
    const n = Number(raw);
    return Number.isFinite(n) ? epoch(Math.trunc(n)) : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(raw)) return null;
  const normalized = raw.replace(/(\.\d{3})\d+/, "$1");
  const ms = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : normalized + "Z");
  return Number.isFinite(ms) ? ms : null;
}

// ---------- 額度解析（對應 AntigravityQuotaParser.kt） ----------
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "quota";
function classify(window) {
  switch ((window || "").trim().toLowerCase()) {
    case "5h": case "five-hour": case "five_hour": return { category: "five_hour", periodSeconds: FIVE_HOURS_SECONDS };
    case "weekly": case "week": return { category: "weekly", periodSeconds: WEEK_SECONDS };
    default: return { category: "other", periodSeconds: null };
  }
}
const rank = (category) => (category === "five_hour" ? 0 : category === "weekly" ? 1 : 2);

function toWindow(bucket, groupName, groupSlug, bucketIndex) {
  const fractionField = field(bucket, "remaining_fraction", "remainingFraction");
  const resetAt = parseInstant(str(bucket, "reset_time", "resetTime"));
  // Google 的 JSON 會省略 0：已用完的桶只會帶 resetTime。
  let remaining = num(bucket, "remaining_fraction", "remainingFraction");
  if (remaining === null && fractionField === null && resetAt !== null && bool(bucket, "disabled") !== true) remaining = 0;
  if (remaining !== null && !(remaining >= 0 && remaining <= 1)) remaining = null;
  const window = str(bucket, "window");
  const { category, periodSeconds } = classify(window);
  const id = str(bucket, "bucket_id", "bucketId") || `${groupSlug}-${window ? slug(window) : bucketIndex}`;
  return {
    id, label: str(bucket, "display_name", "displayName") || id, category, periodSeconds, resetAt,
    usedPercent: remaining === null ? null : (1 - remaining) * 100,
    exhausted: remaining === 0, group: groupName,
  };
}

function windowsFor(group, groupIndex) {
  const groupName = str(group, "display_name", "displayName");
  const groupSlug = slug(groupName || `group-${groupIndex}`);
  const hasBucketKey = ["buckets", "quotaBuckets", "quota_buckets"].some((k) => k in group);
  const bucketField = field(group, "buckets", "quotaBuckets", "quota_buckets");
  const hasQuota = ["remainingFraction", "remaining_fraction", "resetTime", "reset_time", "window"].some((k) => k in group);
  const buckets = Array.isArray(bucketField) ? bucketField : hasQuota ? [group] : [];
  const windows = buckets
    .map((bucket, i) => (isObject(bucket) ? toWindow(bucket, groupName, groupSlug, i) : null))
    .filter(Boolean)
    .sort((a, b) => rank(a.category) - rank(b.category) || (rank(a.category) === 2 ? (a.label.toLowerCase() < b.label.toLowerCase() ? -1 : a.label.toLowerCase() > b.label.toLowerCase() ? 1 : 0) : 0));
  if (!windows.length && !hasBucketKey && !hasQuota && groupName) {
    // 有名字的群組就算格式不認得也要留著，標成未知。
    return [{ isPlaceholder: true, window: { id: `${groupSlug}-unknown`, label: groupName, category: "other", periodSeconds: null, resetAt: null, usedPercent: null, exhausted: false, group: groupName } }];
  }
  return windows.map((window) => ({ isPlaceholder: false, window }));
}

function parseQuotaRows(payload) {
  const groups = field(payload, "groups", "quotaGroups", "quota_groups");
  const rows = [];
  if (Array.isArray(groups)) groups.forEach((g, i) => { if (isObject(g)) rows.push(...windowsFor(g, i)); });
  return rows;
}

// 多個主機的結果取聯集：有實際視窗的群組不再顯示佔位列；相同 id 先到先贏。
function mergeRows(rows) {
  const real = new Set(rows.filter((r) => !r.isPlaceholder).map((r) => r.window.group).filter((g) => g !== null));
  const seen = new Set();
  const windows = [];
  for (const r of rows) {
    if (r.isPlaceholder && real.has(r.window.group)) continue;
    if (seen.has(r.window.id)) continue;
    seen.add(r.window.id);
    windows.push(r.window);
  }
  return windows;
}

// 轉成桌面版統一格式：每個群組一組 5h／週；Gemini 排最前面當主要，其餘放 pools。
function toDesktopQuota(windows, extra = {}) {
  const cell = (w) => (w ? { used: w.usedPercent === null ? null : Math.round(w.usedPercent * 10) / 10, resetAt: w.resetAt > 0 ? w.resetAt : null } : { used: null, resetAt: null });
  const groups = new Map();
  for (const w of windows) {
    const key = w.group || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  }
  const pools = [...groups].map(([label, list]) => ({
    label: label || "Antigravity",
    short: cell(list.find((w) => w.category === "five_hour")),
    long: cell(list.find((w) => w.category === "weekly")),
    longKind: "week",
  })).sort((a, b) => /gemini/i.test(b.label) - /gemini/i.test(a.label));
  if (!pools.length) throw failure(MSG.noQuota);
  const [main, ...others] = pools;
  const result = { name: "Antigravity", short: main.short, long: main.long, longKind: "week", pools: others, email: extra.email || "" };
  if (extra.plan) result.plan = extra.plan;
  return result;
}

// ---------- loadCodeAssist 回應 ----------
function extractProjectId(payload) {
  const keys = ["cloudaicompanionProject", "cloudaicompanion_project", "projectId", "project_id", "project"];
  const direct = str(payload, ...keys);
  if (direct) return direct;
  const nested = obj(payload, ...keys);
  return nested ? str(nested, "id", "projectId", "project_id") : null;
}
function extractTierName(payload) {
  for (const key of ["currentTier", "current_tier", "paidTier", "paid_tier"]) {
    const tier = obj(payload, key);
    if (!tier) continue;
    const name = str(tier, "name") || str(tier, "id");
    if (name) return name;
  }
  return null;
}

// ---------- 加密儲存 ----------
// 每個帳號一個檔案：userData/agy-oauth/<帳號 id>.bin，內容是 safeStorage.encryptString(JSON)。
function createVault(dir, safeStorage) {
  const fileOf = (id) => {
    if (!/^[\w-]{1,64}$/.test(String(id))) throw new Error("帳號代號不合法");
    return path.join(dir, id + ".bin");
  };
  const available = () => { try { return Boolean(safeStorage && safeStorage.isEncryptionAvailable()); } catch { return false; } };
  return {
    available,
    has(id) { try { return fs.existsSync(fileOf(id)); } catch { return false; } },
    save(id, record) {
      if (!available()) throw failure(MSG.noEncryption);
      const file = fileOf(id);
      fs.mkdirSync(dir, { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temp, safeStorage.encryptString(JSON.stringify(record)));
      fs.renameSync(temp, file);
    },
    load(id) {
      let data;
      try { data = fs.readFileSync(fileOf(id)); } catch { return null; }
      try {
        if (!available()) throw new Error("no encryption");
        const record = JSON.parse(safeStorage.decryptString(data));
        if (!isObject(record) || typeof record.refreshToken !== "string") throw new Error("bad record");
        return record;
      } catch { throw failure(MSG.cannotDecrypt, { needLogin: true }); }
    },
    remove(id) { try { fs.rmSync(fileOf(id), { force: true }); } catch { /* 已不存在 */ } },
  };
}

// ---------- 網頁小工具 ----------
const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function constantTimeEquals(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function resultPage(ok, detail) {
  const title = ok ? "登入完成" : "登入失敗";
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#05070D;color:#E8ECF5;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}.card{background:#111726;border-radius:20px;padding:32px;max-width:360px;text-align:center}h1{font-size:20px;margin:0 0 8px}p{color:#93A0B8;margin:0;font-size:14px}</style></head><body><div class="card"><h1>${title}</h1><p>${escapeHtml(detail)}</p></div></body></html>`;
}

// 只綁 127.0.0.1 的一次性接收器：只認 /oauth-callback，非答案的連線（沒有 code 也沒有 error）不結束等待，
// 檢查 state，逾時或用完就關埠。
function listenForRedirect({ port, state, timeoutMs, callbackPath }) {
  let boundPort = 0, settled = false, timer = null, settle = () => {};
  const result = new Promise((resolve, reject) => {
    settle = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      server.closeIdleConnections?.();
      // 回應已經送出；Connection: close 會讓連線自己結束，這裡再保險地過一下子強制收尾。
      setTimeout(() => server.closeAllConnections?.(), 1000).unref();
      error ? reject(error) : resolve(value);
    };
  });
  const server = http.createServer((req, res) => {
    const send = (code, body, type = "text/html; charset=utf-8") => {
      res.writeHead(code, { "content-type": type, "cache-control": "no-store", connection: "close", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" });
      res.end(body);
    };
    let url;
    try { url = new URL(req.url, "http://localhost"); } catch { return send(400, ""); }
    const host = req.headers.host || "";
    if (req.method !== "GET" || url.pathname !== callbackPath || (host !== `localhost:${boundPort}` && host !== `127.0.0.1:${boundPort}`)) return send(404, "");
    const code = (url.searchParams.get("code") || "").trim();
    const error = (url.searchParams.get("error") || "").trim();
    if (!code && !error) return send(400, resultPage(false, "這不是登入回應"));
    if (error) {
      const detail = (url.searchParams.get("error_description") || error).slice(0, 120);
      send(200, resultPage(false, "Google 回報授權沒有完成：" + detail));
      return settle(failure(`登入沒有完成（${error === "access_denied" ? "你按了拒絕或取消" : detail}）`));
    }
    const returned = url.searchParams.get("state");
    if (!returned || !constantTimeEquals(state, returned)) {
      send(400, resultPage(false, "這次回應不是由這次登入產生的"));
      return settle(failure("登入回應的驗證碼（state）不符，已中止。請再按一次『登入』"));
    }
    send(200, resultPage(true, "可以關閉這個分頁，回到 AI 額度面板。"));
    settle(null, { code });
  });
  // 瀏覽器可能先開幾條空連線，別讓它們卡住真正的回呼。
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  const ready = new Promise((resolve, reject) => {
    server.once("error", (error) => reject(failure(`無法使用本機連接埠 ${port} 接收登入結果（${error.code === "EADDRINUSE" ? "已被別的程式占用" : error.message}）。請關閉占用的程式後再試`)));
    server.listen(port, "127.0.0.1", () => {
      boundPort = server.address().port;
      timer = setTimeout(() => settle(failure("等待瀏覽器授權逾時（超過 5 分鐘），請再按一次『登入』")), timeoutMs);
      resolve(boundPort);
    });
  });
  return { ready, result, cancel: () => settle(failure("登入已取消")) };
}

// ---------- 主要模組 ----------
function createAntigravity(options = {}) {
  const {
    dir, safeStorage, openExternal,
    fetch: fetchImpl = globalThis.fetch,
    now = Date.now,
    redirectPort = AGY.REDIRECT_PORT,
    loginTimeoutMs = LOGIN_TIMEOUT_MS,
    endpoints = {},
  } = options;
  const ep = { ...AGY, ...endpoints };
  const vault = createVault(dir, safeStorage);
  const refreshing = new Map();
  let currentLogin = null;

  async function call(url, { method = "GET", headers = {}, body } = {}) {
    let response, text;
    try {
      response = await fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      text = await response.text();
    } catch { throw httpFailure("network", 0, "連線失敗"); }
    if (response.status === 401 || response.status === 403) throw httpFailure("auth", response.status);
    if (response.status === 429) throw httpFailure("limit", 429);
    if (!response.ok) throw httpFailure("http", response.status);
    return text;
  }
  const parseObject = (text) => {
    let value;
    try { value = JSON.parse(text); } catch { throw httpFailure("bad", 0, "回應不是 JSON"); }
    if (!isObject(value)) throw httpFailure("bad", 0, "回應不是 JSON 物件");
    return value;
  };
  const form = (fields) => new URLSearchParams(fields).toString();
  const postForm = (fields) => call(ep.TOKEN_ENDPOINT, { method: "POST", headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: form(fields) });
  const bearer = (accessToken) => ({ authorization: `Bearer ${accessToken}`, "content-type": "application/json", "user-agent": ep.USER_AGENT });

  function toTokens(payload) {
    const accessToken = str(payload, "access_token", "accessToken");
    if (!accessToken) throw httpFailure("bad", 0, "回應沒有 access_token");
    const expiresIn = num(payload, "expires_in", "expiresIn");
    return { accessToken, refreshToken: str(payload, "refresh_token", "refreshToken"), expiresAt: expiresIn !== null && expiresIn >= 0 ? now() + expiresIn * 1000 : null };
  }

  async function exchangeCode(code, verifier, redirectUri) {
    let text;
    try {
      text = await postForm({ code, client_id: ep.CLIENT_ID, client_secret: ep.CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: verifier });
    } catch (error) {
      if (error.kind === "network" || error.kind === "http" && error.status >= 500) throw failure(MSG.network);
      throw failure("Google 拒絕了這次登入（授權碼無效或已使用過），請再按一次『登入』");
    }
    return toTokens(parseObject(text));
  }

  async function resolveProject(accessToken) {
    let lastError = null;
    for (const url of ep.LOAD_CODE_ASSIST_URLS) {
      try {
        const payload = parseObject(await call(url, { method: "POST", headers: bearer(accessToken), body: LOAD_CODE_ASSIST_BODY }));
        const projectId = extractProjectId(payload);
        if (projectId) return { projectId, plan: extractTierName(payload) };
      } catch (error) { lastError = error; }
    }
    if (lastError) throw failure(lastError.kind === "network" ? MSG.network : "Google 帳號資料讀取失敗，請再按一次『登入』");
    throw failure("這個 Google 帳號還沒有 Antigravity 的專案：請先用 Antigravity 桌面程式登入一次完成開通，再回來按『登入』");
  }

  // 授權碼 → 權杖 → 帳號資料 → 專案，回傳要加密存檔的紀錄（這裡不存檔，由呼叫端決定）。
  async function completeLogin(code, verifier, redirectUri) {
    const tokens = await exchangeCode(code, verifier, redirectUri);
    if (!tokens.refreshToken) throw failure("Google 沒有給長期登入權杖，請再按一次『登入』並在授權頁按同意");
    let profile;
    try { profile = parseObject(await call(ep.USERINFO_ENDPOINT, { headers: { authorization: `Bearer ${tokens.accessToken}`, accept: "application/json" } })); }
    catch { throw failure("讀不到 Google 帳號資料，請再按一次『登入』"); }
    const { projectId, plan } = await resolveProject(tokens.accessToken);
    return { refreshToken: tokens.refreshToken, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt, projectId, plan: plan || "", email: mask(str(profile, "email") || ""), sub: str(profile, "id") || "" };
  }

  // 開始登入：先綁好連接埠（衝突就直接回報，不會把使用者送去授權卻沒人接），再用預設瀏覽器開授權頁。
  async function beginLogin() {
    if (!vault.available()) throw failure(MSG.noEncryption);
    cancelLogin();
    const verifier = base64url(crypto.randomBytes(32));
    const challenge = base64url(crypto.createHash("sha256").update(verifier, "ascii").digest());
    const state = base64url(crypto.randomBytes(32));
    const listener = listenForRedirect({ port: redirectPort, state, timeoutMs: loginTimeoutMs, callbackPath: AGY.REDIRECT_PATH });
    const boundPort = await listener.ready;
    const redirectUri = `http://localhost:${boundPort}${AGY.REDIRECT_PATH}`;
    const query = new URLSearchParams({
      client_id: ep.CLIENT_ID, response_type: "code", redirect_uri: redirectUri, scope: ep.SCOPES.join(" "), state,
      code_challenge: challenge, code_challenge_method: "S256",
      // 少了 access_type=offline 不會給 refresh token；少了 prompt=consent 第二次起不會再給。
      access_type: "offline", prompt: "consent",
    });
    const url = `${ep.AUTH_ENDPOINT}?${query}`;
    currentLogin = listener;
    const done = listener.result.then(({ code }) => completeLogin(code, verifier, redirectUri)).finally(() => { if (currentLogin === listener) currentLogin = null; });
    done.catch(() => {});
    try {
      if (!openExternal) throw new Error("no opener");
      await openExternal(url);
    } catch {
      listener.cancel();
      throw failure("無法開啟預設瀏覽器，請確認電腦有設定預設瀏覽器後再試");
    }
    return { url, done };
  }
  function cancelLogin() { currentLogin?.cancel(); currentLogin = null; }

  // ---------- 讀額度 ----------
  async function refresh(id, record) {
    let text;
    try {
      text = await postForm({ client_id: ep.CLIENT_ID, client_secret: ep.CLIENT_SECRET, refresh_token: record.refreshToken, grant_type: "refresh_token" });
    } catch (error) {
      // 400／401 = 更新權杖已被撤銷或過期，要重新登入；其他（網路、5xx、429）只是暫時的，保留登入資料。
      if (error.kind === "auth" || error.kind === "http" && error.status === 400) throw failure(MSG.expired, { needLogin: true });
      throw failure(error.kind === "limit" ? MSG.rateLimited : MSG.network);
    }
    let tokens;
    try { tokens = toTokens(parseObject(text)); } catch { throw failure("Google 回傳的登入資料格式不認得，稍後會自動重試"); }
    // Google 更新時不會再給新的 refresh token，原本那顆繼續有效，要沿用。
    const next = { ...record, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt };
    try { vault.save(id, next); } catch { /* 存不了就這次先用記憶體裡的 */ }
    return next;
  }
  // 同一個帳號同一時間只更新一次。
  function freshRecord(id, record, force) {
    if (!force && record.accessToken && record.expiresAt && record.expiresAt - now() > REFRESH_MARGIN_MS) return Promise.resolve(record);
    if (!refreshing.has(id)) refreshing.set(id, refresh(id, record).finally(() => refreshing.delete(id)));
    return refreshing.get(id);
  }

  async function fetchWindows(record) {
    if (!record.projectId) throw failure(MSG.needLogin, { needLogin: true });
    const body = JSON.stringify({ project: record.projectId });
    let firstError = null, authRejection = null, rateLimit = null, emptyHosts = 0;
    const rows = [];
    // 幾台主機同時問（一台慢不會拖住其他台）；合併時仍照清單順序，先列的主機優先。
    const answers = await Promise.allSettled(ep.QUOTA_URLS.map((url) => call(url, { method: "POST", headers: bearer(record.accessToken), body }).then((text) => parseQuotaRows(parseObject(text)))));
    for (const { status, value: found, reason: error } of answers) {
      if (status === "fulfilled") {
        rows.push(...found);
        if (!found.length) emptyHosts++;
      } else {
        firstError = firstError || error;
        if (error.kind === "limit") rateLimit = rateLimit || error;
        if (error.kind === "auth") authRejection = authRejection || error;
      }
    }
    const windows = mergeRows(rows);
    if (windows.length) return windows;
    if (rateLimit) throw rateLimit;
    if (authRejection) throw authRejection;
    if (firstError) throw firstError;
    throw httpFailure("empty", 0, emptyHosts ? "沒有額度群組" : "沒有額度主機");
  }

  async function readQuota(id) {
    let record = vault.load(id);
    if (!record) throw failure(MSG.needLogin, { needLogin: true });
    record = await freshRecord(id, record, false);
    let windows;
    try { windows = await fetchWindows(record); }
    catch (error) {
      if (error.kind !== "auth") throw describe(error);
      // 權杖可能剛好被撤銷或提早失效：強制換一顆再試一次。
      record = await freshRecord(id, record, true);
      try { windows = await fetchWindows(record); } catch (second) { throw describe(second); }
    }
    return toDesktopQuota(windows, { email: record.email, plan: record.plan });
  }
  function describe(error) {
    if (!error.kind) return error;
    if (error.kind === "auth") return failure(MSG.rejected, { needLogin: true });
    if (error.kind === "limit") return failure(MSG.rateLimited);
    if (error.kind === "network") return failure(MSG.network);
    if (error.kind === "empty") return failure(MSG.noQuota);
    return failure(error.kind === "http" ? `Antigravity 伺服器回應異常（HTTP ${error.status}），稍後會自動重試` : "Antigravity 回傳的資料格式不認得");
  }

  return {
    beginLogin, cancelLogin, readQuota,
    has: (id) => vault.has(id),
    save: (id, record) => vault.save(id, record),
    remove: (id) => vault.remove(id),
    canStore: () => vault.available(),
  };
}

module.exports = { createAntigravity, parseQuotaRows, mergeRows, toDesktopQuota, parseInstant, extractProjectId, extractTierName, AGY, MSG };
