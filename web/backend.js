// 資料來源。兩種模式共用同一套畫面：
//  - local：頁面由 Windows 桌面版在本機提供，額度由官方 CLI 讀取（三家都有）。
//  - web：公開網站。登入資料存在這個瀏覽器，查詢經本站的轉送程式（不儲存）。
//    Antigravity 沒有網頁可用的官方登入方式，只能向同一台電腦上的桌面版借資料。
"use strict";

const LOCAL_PORT = 47831;
const IS_LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname) && location.port === String(LOCAL_PORT);

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem("aiq." + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { localStorage.setItem("aiq." + key, JSON.stringify(value)); },
};

// 每個請求都有時限：對方一直不回應時要報錯，畫面才不會永遠停在「讀取中」。
async function requestJson(url, { limit = 30e3, ...options } = {}) {
  let response, text;
  try {
    response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(limit), ...options });
    text = await response.text();
  } catch (error) { throw error.name === "TimeoutError" ? new Error(`等了 ${Math.round(limit / 1000)} 秒沒有回應`) : error; }
  let body = null;
  try { body = JSON.parse(text); } catch { /* 非 JSON：下面用狀態碼回報 */ }
  if (!response.ok || body === null) {
    const detail = body?.error?.message || body?.error_description || body?.detail || (typeof body?.error === "string" ? body.error : "");
    const error = new Error(`HTTP ${response.status}${detail ? "：" + detail : ""}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

// ---------- local（桌面版） ----------
const localBackend = {
  kind: "local",
  accounts: () => requestJson("/api/accounts"),
  // 先拿目前的數字，再每 0.6 秒問一次進度；讀完一家就交給 show 先換上。最多等 90 秒，之後由背景讀完再更新。
  async quota(force, show = () => {}) {
    let data = await requestJson("/api/quota?now=1" + (force ? "&force=1" : ""));
    for (const until = Date.now() + 90e3; data.reading?.length && Date.now() < until;) {
      show(data);
      await new Promise((resolve) => setTimeout(resolve, 600));
      data = await requestJson("/api/quota?now=1");
    }
    return data;
  },
  change: (body) => requestJson("/api/accounts", { method: "POST", headers: { "content-type": "application/json", "x-aiq": "1" }, body: JSON.stringify(body) }),
  add(vendor) { return this.change({ op: "add", vendor }); },
  remove(id) { return this.change({ op: "remove", id }); },
  login(id) { return this.change({ op: "login", id }); },
  install(vendor) { return this.change({ op: "install", vendor }); },
};

// ---------- web ----------
const CLAUDE = {
  clientId: "9d1c250a-e61b-44d9-88ed-5944d1962f5e",
  authorize: "https://claude.ai/oauth/authorize",
  redirect: "https://platform.claude.com/oauth/code/callback",
  // 只要讀個人資料與用量：不要求能代為對話、傳檔或用連接器的權限。
  scope: "user:profile",
};
const CODEX_VERIFY_URL = "https://auth.openai.com/codex/device";

const api = (vendor, op, body) => requestJson(`/api/${vendor}?op=${op}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomText = (n = 32) => base64url(crypto.getRandomValues(new Uint8Array(n)));
function jwtPayload(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))));
  } catch { return {}; }
}
const maskEmail = (email) => email ? email.replace(/^(.).*(@.*)$/, "$1***$2") : "";

function tokensFrom(reply, previous = {}) {
  if (!reply.access_token) throw new Error("沒有收到登入資料");
  return {
    access: reply.access_token,
    refresh: reply.refresh_token || previous.refresh,
    expiresAt: Date.now() + (reply.expires_in ? reply.expires_in * 1000 : (jwtPayload(reply.access_token).exp * 1000 - Date.now()) || 3600e3),
    accountId: jwtPayload(reply.id_token || reply.access_token)["https://api.openai.com/auth"]?.chatgpt_account_id || previous.accountId,
  };
}

const saved = () => store.get("accounts", []);
const save = (list) => store.set("accounts", list);
const refreshing = new Map();

// 每個帳號同一時間只更新一次：更新用的權杖用過就換，重複送會把登入弄壞。
async function freshTokens(account, force) {
  if (!force && account.tokens.expiresAt - Date.now() > 120e3) return account.tokens;
  if (!refreshing.has(account.id)) {
    refreshing.set(account.id, (async () => {
      const reply = await api(account.vendor, "refresh", { refreshToken: account.tokens.refresh });
      const tokens = tokensFrom(reply, account.tokens);
      save(saved().map((a) => (a.id === account.id ? { ...a, tokens } : a)));
      return tokens;
    })().finally(() => refreshing.delete(account.id)));
  }
  return refreshing.get(account.id);
}

const emptyCell = { used: null, resetAt: null };
const cell = (used, resetAt) => ({ used: typeof used === "number" ? used : null, resetAt: resetAt || null });

function normalizeClaude(data) {
  const read = (w) => (w ? cell(w.utilization, w.resets_at ? Date.parse(w.resets_at) : null) : emptyCell);
  return { short: read(data.five_hour), long: read(data.seven_day), longKind: "week", pools: [] };
}
function normalizeCodex(data) {
  const windows = [data.rate_limit?.primary_window, data.rate_limit?.secondary_window].filter(Boolean);
  const pick = (test) => windows.find((w) => test(w.limit_window_seconds));
  const read = (w) => (w ? cell(w.used_percent, w.reset_at ? w.reset_at * 1000 : null) : emptyCell);
  const week = pick((s) => s > 18000 && s <= 604800);
  const month = pick((s) => s > 604800);
  return { short: read(pick((s) => s <= 18000)), long: read(week || month), longKind: !week && month ? "month" : "week", pools: [], plan: data.plan_type && data.plan_type[0].toUpperCase() + data.plan_type.slice(1) };
}

// Claude 的方案名稱在個人資料裡；讀一次就記下來，讀不到不影響額度。
async function claudePlan(account, tokens) {
  try {
    const profile = await api("claude", "profile", { accessToken: tokens.access });
    const type = profile.organization?.organization_type?.replace("claude_", "") || "";
    const plan = profile.account?.has_claude_max ? "Max" : profile.account?.has_claude_pro ? "Pro" : type && type[0].toUpperCase() + type.slice(1);
    if (!plan) return account.plan;
    save(saved().map((a) => (a.id === account.id ? { ...a, plan } : a)));
    return plan;
  } catch { return account.plan; }
}

async function readAccount(account) {
  const base = { id: account.id, vendor: account.vendor, name: account.name, plan: account.plan, email: account.email };
  try {
    let tokens = await freshTokens(account);
    if (account.vendor === "claude" && !account.plan) base.plan = await claudePlan(account, tokens);
    const call = () => api(account.vendor, "usage", { accessToken: tokens.access, accountId: tokens.accountId });
    let data;
    try { data = await call(); } catch (error) {
      if (error.status !== 401) throw error;
      tokens = await freshTokens(account, true);
      data = await call();
    }
    const quota = account.vendor === "claude" ? normalizeClaude(data) : normalizeCodex(data);
    return { ...base, ...quota, fetchedAt: Date.now() };
  } catch (error) {
    return { ...base, short: emptyCell, long: emptyCell, longKind: "week", pools: [], error: error.message, fetchedAt: null };
  }
}

// 這個瀏覽器沒有自己登入的服務，向同一台電腦的桌面版借數字。
async function fromDesktopApp() {
  if (!store.get("bridge", false)) return [];
  const data = await requestJson(`http://127.0.0.1:${LOCAL_PORT}/api/quota`, { limit: 100e3 });
  const own = new Set(saved().map((a) => a.vendor));
  return data.accounts.filter((a) => !own.has(a.vendor)).map((a) => ({ ...a, id: "pc-" + a.id, bridged: true }));
}

let lastRead = store.get("lastRead", []);
const webBackend = {
  kind: "web",
  // 開頁面時先顯示上次讀到的數字，再背景更新。
  cached: () => ({ accounts: lastRead, updatedAt: store.get("readAt", 0) }),
  async accounts() {
    const summary = ({ id, vendor, name, plan, email }) => ({ id, vendor, name, plan, email });
    const own = saved().map(summary);
    const have = new Set(own.map((a) => a.vendor));
    return own.concat(lastRead.filter((a) => a.bridged && !have.has(a.vendor) && store.get("bridge", false)).map(summary));
  },
  async quota(force) {
    // 30 秒內重複按刷新直接回上次結果，避免連續打官方伺服器。
    if (!force && lastRead.length && Date.now() - store.get("readAt", 0) < 30e3) return { accounts: lastRead, updatedAt: store.get("readAt", 0) };
    const results = await Promise.all(saved().map(readAccount));
    try { results.push(...await fromDesktopApp()); } catch (error) { console.warn("讀不到本機桌面版", error.message); }
    // 這次失敗的帳號保留上次讀到的數字，並標示未更新。
    lastRead = results.map((now) => {
      const before = lastRead.find((a) => a.id === now.id);
      return now.error && before?.fetchedAt ? { ...before, error: now.error } : now;
    });
    store.set("lastRead", lastRead);
    store.set("readAt", Date.now());
    return { accounts: lastRead, updatedAt: Date.now() };
  },
  remove(id) {
    if (id.startsWith("pc-")) store.set("bridge", false);
    save(saved().filter((a) => a.id !== id));
    lastRead = lastRead.filter((a) => a.id !== id);
    store.set("lastRead", lastRead);
    if (!saved().length) store.set("readAt", 0);
    return Promise.resolve();
  },
  addSaved(vendor, tokens, email, plan) {
    const label = vendor === "claude" ? "Claude" : "Codex";
    const shownPlan = plan ? plan[0].toUpperCase() + plan.slice(1) : "";
    save(saved().concat({ id: randomText(8), vendor, name: label, plan: shownPlan, email: maskEmail(email), tokens }));
    store.set("readAt", 0);
  },
  // Claude：開授權頁，使用者同意後把頁面給的代碼貼回來。
  async claudeStart() {
    const verifier = randomText(48);
    const state = randomText(24);
    const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const query = new URLSearchParams({ code: "true", client_id: CLAUDE.clientId, response_type: "code", redirect_uri: CLAUDE.redirect, scope: CLAUDE.scope, code_challenge: challenge, code_challenge_method: "S256", state });
    return { url: `${CLAUDE.authorize}?${query}`, verifier, state };
  },
  async claudeFinish(pasted, flow) {
    const [code, state] = pasted.trim().split("#");
    if (!code || (state && state !== flow.state)) throw new Error("代碼不完整，或不是這一次登入產生的");
    const reply = await api("claude", "token", { code, state: flow.state, verifier: flow.verifier, redirectUri: CLAUDE.redirect });
    this.addSaved("claude", tokensFrom(reply), reply.account?.email_address, reply.organization?.organization_type?.replace("claude_", ""));
  },
  // Codex：裝置代碼登入。
  async codexStart() {
    const reply = await api("codex", "devicecode", {});
    return { url: CODEX_VERIFY_URL, userCode: reply.user_code || reply.usercode, deviceAuthId: reply.device_auth_id, interval: Math.max(5, Number(reply.interval) || 5) };
  },
  async codexPoll(flow) {
    let approved;
    try { approved = await api("codex", "devicepoll", { deviceAuthId: flow.deviceAuthId, userCode: flow.userCode }); }
    catch (error) { if (error.status === 403 || error.status === 404) return false; throw error; }
    if (!approved.authorization_code) return false;
    const reply = await api("codex", "exchange", { code: approved.authorization_code, verifier: approved.code_verifier });
    const claims = jwtPayload(reply.id_token || "");
    this.addSaved("codex", tokensFrom(reply), claims.email, claims["https://api.openai.com/auth"]?.chatgpt_plan_type);
    return true;
  },
  exportData: () => JSON.stringify({ version: 1, accounts: saved() }, null, 1),
  importData(text) {
    const data = JSON.parse(text);
    const incoming = (data.accounts || []).filter((a) => a.id && ["claude", "codex"].includes(a.vendor) && a.tokens?.access);
    if (!incoming.length) throw new Error("檔案裡沒有可用的帳號");
    save(saved().filter((a) => !incoming.some((b) => b.id === a.id)).concat(incoming));
    store.set("readAt", 0);
    return incoming.length;
  },
};

// ---------- demo ----------
// 示範資料：數字是假的，不讀也不寫任何登入資料。
// 首次到訪預設顯示示範；網頁上的開關會記住選擇；網址 ?demo=1／?demo=0 可強制指定；已經登入過自己帳號的人預設看自己的。
const DEMO = (() => {
  if (IS_LOCAL) return false;
  const param = new URLSearchParams(location.search).get("demo");
  if (param === "1") return true;
  if (param === "0") return false;
  const chosen = store.get("demoOn", null);
  return chosen === null ? saved().length === 0 : Boolean(chosen);
})();
function demoRows() {
  const now = Date.now(), hour = 3600e3;
  const row = (id, vendor, name, plan, email, short, long, pools = []) => ({ id, vendor, name, plan, email, short: cell(short, now + 2.4 * hour), long: cell(long, now + 71 * hour), longKind: "week", pools, fetchedAt: now });
  return [
    row("demo-claude-1", "claude", "Claude", "Max", "d***@example.com", 42, 63),
    row("demo-codex-1", "codex", "Codex", "Plus", "d***@example.com", 18, 37),
    row("demo-codex-2", "codex", "Codex", "Pro", "w***@example.com", 64, 81),
    row("demo-agy-1", "antigravity", "Antigravity", "Pro", "d***@example.com", 9, 22,
      [{ label: "Claude 與 GPT 模型", short: cell(31, now + 4 * hour), long: cell(55, now + 120 * hour), longKind: "week" }]),
    row("demo-agy-2", "antigravity", "Antigravity", "", "w***@example.com", 47, 38),
  ];
}
const demoBackend = {
  kind: "demo",
  accounts: async () => demoRows().map(({ id, vendor, name, plan, email }) => ({ id, vendor, name, plan, email })),
  quota: async () => ({ accounts: demoRows(), updatedAt: Date.now() }),
  remove: async () => {},
};

const backend = IS_LOCAL ? localBackend : DEMO ? demoBackend : webBackend;
