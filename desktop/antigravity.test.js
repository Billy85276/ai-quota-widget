"use strict";
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const net = require("net");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { createAntigravity, parseQuotaRows, mergeRows, toDesktopQuota, parseInstant, extractProjectId, extractTierName, AGY } = require("./antigravity");
const { createService } = require("./server");

// 假的 safeStorage：可逆但不是明文，用來確認檔案裡看不到權杖。
const fakeSafeStorage = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (text) => Buffer.from("ENC1" + Buffer.from(text, "utf8").reverse().toString("base64")),
  decryptString: (buffer) => {
    const text = buffer.toString("utf8");
    if (!text.startsWith("ENC1")) throw new Error("not encrypted by us");
    return Buffer.from(text.slice(4), "base64").reverse().toString("utf8");
  },
});

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "agy-test-"));
const sha256url = (text) => crypto.createHash("sha256").update(text, "ascii").digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const readBody = async (req) => { let raw = ""; for await (const chunk of req) raw += chunk; return raw; };
const get = (port, pathAndQuery, host) => new Promise((resolve, reject) => {
  http.get({ host: "127.0.0.1", port, path: pathAndQuery, headers: host ? { host } : {} }, (res) => {
    let body = "";
    res.on("data", (d) => (body += d));
    res.on("end", () => resolve({ status: res.statusCode, body }));
  }).on("error", reject);
});
const portIsFree = (port) => new Promise((resolve) => {
  const probe = net.createServer();
  probe.once("error", () => resolve(false));
  probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
});

// Kotlin 測試裡的正式環境回應（AntigravityQuotaParserTest：the production quota payload ...）。
const PRODUCTION_PAYLOAD = { groups: [
  { displayName: "Gemini Models", buckets: [
    { bucketId: "gemini-weekly", displayName: "Weekly Limit Remaining", window: "weekly", resetTime: "2026-09-10T18:54:44Z", description: "x", remainingFraction: 0.5309938 },
    { bucketId: "gemini-5h", displayName: "Five Hour Limit Remaining", window: "5h", resetTime: "2026-09-10T01:26:47Z", remainingFraction: 0.9803985 } ] },
  { displayName: "Claude and GPT models", buckets: [
    { bucketId: "3p-weekly", window: "weekly", resetTime: "2026-09-16T21:14:41Z", remainingFraction: 1 },
    { bucketId: "3p-5h", window: "5h", resetTime: "2026-09-10T02:14:41Z", remainingFraction: 1 } ] },
] };

// ---------- 假的 Google ----------
async function fakeGoogle(overrides = {}) {
  const state = { calls: [], validAccess: new Set(), refreshCount: 0, challenge: null, quotaStatus: overrides.quotaStatus || (() => 200), refreshStatus: overrides.refreshStatus || (() => 200), quotaBody: overrides.quotaBody || PRODUCTION_PAYLOAD, ...overrides };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const raw = await readBody(req);
    const reply = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
    state.calls.push({ path: url.pathname, method: req.method, headers: req.headers, raw });
    if (url.pathname === "/token") {
      const form = new URLSearchParams(raw);
      if (form.get("client_id") !== AGY.CLIENT_ID || form.get("client_secret") !== AGY.CLIENT_SECRET) return reply(401, { error: "invalid_client" });
      if (form.get("grant_type") === "authorization_code") {
        if (form.get("code") !== "good-code" || sha256url(form.get("code_verifier") || "") !== state.challenge) return reply(400, { error: "invalid_grant" });
        state.validAccess.add("access-1");
        return reply(200, { access_token: "access-1", refresh_token: "refresh-SECRET-value", expires_in: 3600, id_token: "x" });
      }
      state.refreshCount++;
      const code = state.refreshStatus();
      if (code !== 200) return reply(code, { error: "invalid_grant" });
      if (form.get("refresh_token") !== "refresh-SECRET-value") return reply(400, { error: "invalid_grant" });
      const token = `access-r${state.refreshCount}`;
      state.validAccess.add(token);
      return reply(200, { access_token: token, expires_in: 3600 });
    }
    const bearer = (req.headers.authorization || "").replace("Bearer ", "");
    if (url.pathname === "/userinfo") return state.validAccess.has(bearer) ? reply(200, { id: "1234567890", email: "someone@example.com", name: "S" }) : reply(401, {});
    if (url.pathname === "/load") {
      if (!state.validAccess.has(bearer)) return reply(401, {});
      state.loadBody = JSON.parse(raw);
      return reply(200, state.loadReply || { cloudaicompanionProject: "proj-1", currentTier: { name: "Google AI Pro" } });
    }
    if (url.pathname.startsWith("/quota")) {
      const code = state.quotaStatus(url.pathname);
      if (code !== 200) return reply(code, {});
      if (!state.validAccess.has(bearer)) return reply(401, {});
      state.quotaProject = JSON.parse(raw).project;
      return reply(200, state.quotaBody);
    }
    reply(404, {});
  });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  return {
    state, server, base,
    endpoints: { AUTH_ENDPOINT: `${base}/auth`, TOKEN_ENDPOINT: `${base}/token`, USERINFO_ENDPOINT: `${base}/userinfo`, LOAD_CODE_ASSIST_URLS: [`${base}/load`], QUOTA_URLS: [`${base}/quota1`, `${base}/quota2`] },
    close: () => { server.closeAllConnections(); server.close(); },
  };
}

function makeAgy(google, extra = {}) {
  const dir = tempDir();
  const opened = [];
  const agy = createAntigravity({
    dir, safeStorage: fakeSafeStorage(), endpoints: google.endpoints, redirectPort: 0, loginTimeoutMs: 5000,
    openExternal: async (url) => { opened.push(url); google.state.challenge = new URL(url).searchParams.get("code_challenge"); },
    ...extra,
  });
  return { agy, dir, opened, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// 模擬使用者在瀏覽器按同意：Google 把瀏覽器導回 redirect_uri。
const approve = (authUrl, overrides = {}) => {
  const params = new URL(authUrl).searchParams;
  const redirect = new URL(params.get("redirect_uri"));
  const query = new URLSearchParams({ code: "good-code", state: params.get("state"), ...overrides });
  for (const [k, v] of [...query]) if (v === "") query.delete(k);
  return get(Number(redirect.port), `${redirect.pathname}?${query}`);
};

// ---------- 常數與 Kotlin 一致 ----------
test("常數與 Android 版 ProviderEndpoints.kt 一致", (t) => {
  const file = path.join(__dirname, "..", "app", "src", "main", "kotlin", "com", "usagelimits", "core", "network", "ProviderEndpoints.kt");
  if (!fs.existsSync(file)) return t.skip("沒有 Android 原始碼");
  const kt = fs.readFileSync(file, "utf8");
  const block = kt.slice(kt.indexOf("object Antigravity"), kt.indexOf("object Xai"));
  const quoted = (name) => new RegExp(name + '\\s*=\\s*\\n?\\s*"([^"]+)"').exec(block)[1];
  assert.strictEqual(AGY.CLIENT_ID, quoted("CLIENT_ID"));
  assert.strictEqual(AGY.CLIENT_SECRET, quoted("CLIENT_SECRET"));
  assert.strictEqual(AGY.AUTH_ENDPOINT, quoted("AUTH_ENDPOINT"));
  assert.strictEqual(AGY.TOKEN_ENDPOINT, quoted("TOKEN_ENDPOINT"));
  assert.strictEqual(AGY.USERINFO_ENDPOINT, quoted("USERINFO_ENDPOINT"));
  assert.strictEqual(AGY.REDIRECT_PORT, Number(/REDIRECT_PORT = (\d+)/.exec(block)[1]));
  assert.strictEqual(AGY.REDIRECT_PATH, "/oauth-callback");
  const urls = (name) => [...new RegExp(name + "\\s*=\\s*listOf\\(([^)]*)\\)").exec(block)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(AGY.SCOPES, urls("SCOPES"));
  assert.deepStrictEqual(AGY.LOAD_CODE_ASSIST_URLS, urls("LOAD_CODE_ASSIST_URLS"));
  assert.deepStrictEqual(AGY.QUOTA_URLS, urls("QUOTA_URLS"));
  const hub = /HUB_VERSION = "([^"]+)"/.exec(block)[1];
  assert.strictEqual(AGY.USER_AGENT, `antigravity/hub/${hub} (aidev_client; os_type=darwin; arch=arm64)`);
});

// ---------- 額度解析（Kotlin 測試的 fixtures） ----------
const windowsOf = (payload) => mergeRows(parseQuotaRows(payload));

test("正式環境回應：兩組、整數 remainingFraction、已用百分比、分類", () => {
  const windows = windowsOf(PRODUCTION_PAYLOAD);
  assert.strictEqual(windows.length, 4);
  const by = Object.fromEntries(windows.map((w) => [w.id, w]));
  assert.ok(Math.abs(by["gemini-weekly"].usedPercent - 46.90062) < 0.001);
  assert.ok(Math.abs(by["gemini-5h"].usedPercent - 1.96015) < 0.001);
  assert.strictEqual(by["3p-weekly"].usedPercent, 0);
  assert.ok(windows.every((w) => !w.exhausted));
  assert.strictEqual(by["gemini-weekly"].category, "weekly");
  assert.strictEqual(by["gemini-weekly"].periodSeconds, 604800);
  assert.strictEqual(by["gemini-5h"].category, "five_hour");
  assert.strictEqual(by["gemini-5h"].periodSeconds, 18000);
  assert.notStrictEqual(by["gemini-weekly"].group, by["3p-weekly"].group);
});

const TWO_GROUPS = { groups: [
  { displayName: "Gemini Pro", buckets: [
    { bucketId: "gemini-5h", displayName: "5h limit", window: "5h", remainingFraction: 0.53, resetTime: "2026-09-09T17:30:00Z" },
    { bucketId: "gemini-weekly", displayName: "Weekly", window: "weekly", remainingFraction: 0.56, resetTime: "2026-09-10T20:00:00Z" } ] },
  { displayName: "Gemini Ultra", buckets: [
    { bucketId: "ultra-5h", displayName: "5h limit", window: "5h", remainingFraction: 1.0, resetTime: "2026-09-09T18:00:00Z" },
    { bucketId: "ultra-weekly", displayName: "Weekly", window: "weekly", remainingFraction: 0.0, resetTime: "2026-09-12T00:00:00Z" } ] },
] };

test("兩組四個桶：剩餘比例換成已用百分比；全空是 exhausted，全滿不是", () => {
  const windows = windowsOf(TWO_GROUPS);
  assert.deepStrictEqual(windows.map((w) => w.id), ["gemini-5h", "gemini-weekly", "ultra-5h", "ultra-weekly"]);
  assert.ok(Math.abs(windows[0].usedPercent - 47) < 1e-9);
  assert.ok(Math.abs(windows[1].usedPercent - 44) < 1e-9);
  assert.strictEqual(windows[2].usedPercent, 0);
  assert.strictEqual(windows[2].exhausted, false);
  assert.strictEqual(windows[3].usedPercent, 100);
  assert.strictEqual(windows[3].exhausted, true);
  assert.deepStrictEqual(windows.map((w) => w.group), ["Gemini Pro", "Gemini Pro", "Gemini Ultra", "Gemini Ultra"]);
});

test("snake_case 與 camelCase 解析結果相同；群組／桶的別名都認得", () => {
  const snake = JSON.parse(JSON.stringify(TWO_GROUPS).replace(/displayName/g, "display_name").replace(/bucketId/g, "bucket_id").replace(/remainingFraction/g, "remaining_fraction").replace(/resetTime/g, "reset_time"));
  assert.deepStrictEqual(windowsOf(snake), windowsOf(TWO_GROUPS));
  for (const groupKey of ["groups", "quotaGroups", "quota_groups"]) {
    for (const bucketKey of ["buckets", "quotaBuckets", "quota_buckets"]) {
      const w = windowsOf({ [groupKey]: [{ displayName: "Gemini Models", [bucketKey]: [{ bucketId: "a", window: "5h", remainingFraction: 0.5 }, { bucketId: "b", window: "weekly", remainingFraction: 0.8 }] }] });
      assert.deepStrictEqual(w.map((x) => x.id), ["a", "b"]);
      assert.strictEqual(w[0].usedPercent, 50);
    }
  }
});

test("缺 remainingFraction：有 resetTime 視為用完（Google 省略 0），disabled 則未知", () => {
  const w = windowsOf({ groups: [{ displayName: "Gemini Pro", buckets: [
    { bucketId: "a", window: "5h", resetTime: "2026-09-10T01:26:47Z" },
    { bucketId: "b", window: "weekly", resetTime: "2026-09-14T00:00:00Z", disabled: true },
    { bucketId: "c", window: "5h" } ] }] });
  assert.strictEqual(w[0].usedPercent, 100);
  assert.strictEqual(w[0].exhausted, true);
  assert.strictEqual(w.find((x) => x.id === "b").usedPercent, null);
  assert.strictEqual(w.find((x) => x.id === "b").exhausted, false);
  assert.strictEqual(w.find((x) => x.id === "c").usedPercent, null);
});

test("超出 0..1 的比例視為未知，不當成滿或空", () => {
  const w = windowsOf({ groups: [{ displayName: "Gemini Pro", buckets: [{ bucketId: "over", window: "5h", remainingFraction: 1.4 }, { bucketId: "under", window: "weekly", remainingFraction: -0.2 }] }] });
  for (const x of w) { assert.strictEqual(x.usedPercent, null); assert.strictEqual(x.exhausted, false); }
});

test("排序：5h、週、其餘依名稱；別名 FIVE_HOUR／week 認得", () => {
  const w = windowsOf({ groups: [{ displayName: "Gemini Pro", buckets: [
    { bucketId: "zulu", displayName: "Zulu window", window: "monthly", remainingFraction: 0.9 },
    { bucketId: "weekly", displayName: "Weekly", window: "week", remainingFraction: 0.8 },
    { bucketId: "alpha", displayName: "Alpha window", window: "burst", remainingFraction: 0.7 },
    { bucketId: "short", displayName: "5h limit", window: "FIVE_HOUR", remainingFraction: 0.6 } ] }] });
  assert.deepStrictEqual(w.map((x) => x.id), ["short", "weekly", "alpha", "zulu"]);
  assert.strictEqual(w[2].periodSeconds, null);
});

test("沒有桶格式的具名群組留成未知；明確空桶不憑空生出未知列；沒有 id 時用群組名與視窗組出 id", () => {
  const unknown = parseQuotaRows({ groups: [{ displayName: "Gemini Models" }] });
  assert.strictEqual(unknown.length, 1);
  assert.strictEqual(unknown[0].window.id, "gemini-models-unknown");
  assert.strictEqual(unknown[0].window.usedPercent, null);
  for (const key of ["buckets", "quotaBuckets", "quota_buckets"]) {
    for (const buckets of [[], [null, 42], null, {}]) assert.deepStrictEqual(parseQuotaRows({ groups: [{ displayName: "Gemini Models", [key]: buckets }] }), []);
  }
  const noId = windowsOf({ groups: [{ displayName: "Gemini Pro / Flash", buckets: [{ window: "5h", remainingFraction: 0.5 }, { remainingFraction: 0.5 }] }] });
  assert.deepStrictEqual(noId.map((x) => x.id), ["gemini-pro-flash-5h", "gemini-pro-flash-1"]);
  assert.strictEqual(noId[0].label, "gemini-pro-flash-5h");
  assert.deepStrictEqual(parseQuotaRows({}), []);
  assert.deepStrictEqual(parseQuotaRows({ groups: "unexpected" }), []);
});

test("多主機聯集：實際視窗取代同群組的未知佔位，相同 id 先到先贏", () => {
  const placeholder = parseQuotaRows({ groups: [{ displayName: "Gemini Models" }] });
  const real = parseQuotaRows({ groups: [{ displayName: "Gemini Models", buckets: [{ bucketId: "x-5h", window: "5h", remainingFraction: 0.5 }] }] });
  for (const order of [[...placeholder, ...real], [...real, ...placeholder]]) assert.deepStrictEqual(mergeRows(order).map((w) => w.id), ["x-5h"]);
  const dup = [...parseQuotaRows({ groups: [{ displayName: "G", buckets: [{ bucketId: "d", window: "5h", remainingFraction: 0.5 }] }] }), ...parseQuotaRows({ groups: [{ displayName: "G", buckets: [{ bucketId: "d", window: "5h", remainingFraction: 0.9 }] }] })];
  const merged = mergeRows(dup);
  assert.strictEqual(merged.length, 1);
  assert.strictEqual(merged[0].usedPercent, 50);
});

test("轉成桌面版格式：Gemini 為主、其餘進 pools、數字取到小數一位、重置時間 0 當沒有", () => {
  const quota = toDesktopQuota(windowsOf(PRODUCTION_PAYLOAD), { email: "s***@example.com", plan: "Google AI Pro" });
  assert.strictEqual(quota.name, "Antigravity");
  assert.strictEqual(quota.longKind, "week");
  assert.strictEqual(quota.email, "s***@example.com");
  assert.strictEqual(quota.plan, "Google AI Pro");
  assert.strictEqual(quota.short.used, 2);
  assert.strictEqual(quota.long.used, 46.9);
  assert.strictEqual(quota.short.resetAt, Date.parse("2026-09-10T01:26:47Z"));
  assert.strictEqual(quota.pools.length, 1);
  assert.strictEqual(quota.pools[0].label, "Claude and GPT models");
  assert.strictEqual(quota.pools[0].short.used, 0);
  assert.strictEqual(quota.pools[0].longKind, "week");
  const epochZero = toDesktopQuota(windowsOf({ groups: [{ displayName: "Gemini Models", buckets: [{ bucketId: "a", window: "5h", remainingFraction: 0.6, resetTime: "1970-01-01T00:00:00Z" }] }] }));
  assert.strictEqual(epochZero.short.used, 40);
  assert.strictEqual(epochZero.short.resetAt, null);
  assert.strictEqual(epochZero.long.used, null);
  assert.throws(() => toDesktopQuota([]), /沒有回傳額度/);
});

test("時間解析：ISO、無時區當 UTC、epoch 秒／毫秒、不合法為 null", () => {
  assert.strictEqual(parseInstant("2026-09-09T17:30:00Z"), Date.parse("2026-09-09T17:30:00Z"));
  assert.strictEqual(parseInstant("2026-09-09T17:30:00"), Date.parse("2026-09-09T17:30:00Z"));
  assert.strictEqual(parseInstant("2026-09-09T17:30:00.123456+08:00"), Date.parse("2026-09-09T17:30:00.123+08:00"));
  assert.strictEqual(parseInstant("1757400000"), 1757400000000);
  assert.strictEqual(parseInstant("1757400000000"), 1757400000000);
  assert.strictEqual(parseInstant("0"), null);
  assert.strictEqual(parseInstant("garbage"), null);
  assert.strictEqual(parseInstant(undefined), null);
});

test("專案 id 與方案名稱：字串或物件、多種別名", () => {
  assert.strictEqual(extractProjectId({ cloudaicompanionProject: "p1" }), "p1");
  assert.strictEqual(extractProjectId({ cloudaicompanionProject: { id: "p2" } }), "p2");
  assert.strictEqual(extractProjectId({ project_id: "p3" }), "p3");
  assert.strictEqual(extractProjectId({}), null);
  assert.strictEqual(extractTierName({ currentTier: { name: "Pro" } }), "Pro");
  assert.strictEqual(extractTierName({ paid_tier: { id: "g1-pro" } }), "g1-pro");
  assert.strictEqual(extractTierName({ currentTier: { name: " " } }), null);
});

// ---------- 登入流程 ----------
test("登入：授權網址參數、PKCE、state 檢查、取得專案與方案、信箱遮罩、用完關埠", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const login = await agy.beginLogin();
    assert.strictEqual(opened.length, 1);
    const auth = new URL(opened[0]);
    assert.strictEqual(`${auth.origin}${auth.pathname}`, google.endpoints.AUTH_ENDPOINT);
    const q = auth.searchParams;
    assert.strictEqual(q.get("client_id"), AGY.CLIENT_ID);
    assert.strictEqual(q.get("response_type"), "code");
    assert.strictEqual(q.get("scope"), AGY.SCOPES.join(" "));
    assert.strictEqual(q.get("access_type"), "offline");
    assert.strictEqual(q.get("prompt"), "consent");
    assert.strictEqual(q.get("code_challenge_method"), "S256");
    assert.ok(q.get("code_challenge").length >= 43);
    assert.ok(q.get("state").length >= 43);
    assert.match(q.get("redirect_uri"), /^http:\/\/localhost:\d+\/oauth-callback$/);
    const redirectPort = Number(new URL(q.get("redirect_uri")).port);
    assert.strictEqual(await portIsFree(redirectPort), false, "登入期間埠要被占著");
    const page = await approve(opened[0]);
    assert.strictEqual(page.status, 200);
    assert.match(page.body, /登入完成/);
    const record = await login.done;
    assert.strictEqual(record.refreshToken, "refresh-SECRET-value");
    assert.strictEqual(record.projectId, "proj-1");
    assert.strictEqual(record.plan, "Google AI Pro");
    assert.strictEqual(record.email, "s***@example.com");
    assert.strictEqual(google.state.loadBody.metadata.ideType, "ANTIGRAVITY");
    const loadCall = google.state.calls.find((c) => c.path === "/load");
    assert.strictEqual(loadCall.headers["user-agent"], AGY.USER_AGENT);
    assert.strictEqual(loadCall.headers.authorization, "Bearer access-1");
    assert.strictEqual(await portIsFree(redirectPort), true, "完成後要關埠");
  } finally { cleanup(); google.close(); }
});

test("登入：state 不符就中止、不去換權杖，並關埠", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const login = await agy.beginLogin();
    const port = Number(new URL(new URL(opened[0]).searchParams.get("redirect_uri")).port);
    const page = await approve(opened[0], { state: "forged" });
    assert.strictEqual(page.status, 400);
    await assert.rejects(login.done, /state.*不符/);
    assert.strictEqual(google.state.calls.filter((c) => c.path === "/token").length, 0);
    assert.strictEqual(await portIsFree(port), true);
    // 沒帶 state 也一樣
    const second = await agy.beginLogin();
    await approve(opened[1], { state: "" });
    await assert.rejects(second.done, /state.*不符/);
  } finally { cleanup(); google.close(); }
});

test("登入：不是答案的連線不會結束等待（錯路徑、沒有 code 也沒有 error、錯誤的主機名稱）", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const login = await agy.beginLogin();
    const port = Number(new URL(new URL(opened[0]).searchParams.get("redirect_uri")).port);
    assert.strictEqual((await get(port, "/")).status, 404);
    assert.strictEqual((await get(port, "/other?code=good-code")).status, 404);
    assert.strictEqual((await get(port, "/oauth-callback")).status, 400);
    assert.strictEqual((await get(port, "/oauth-callback?code=")).status, 400);
    assert.strictEqual((await get(port, "/oauth-callback?code=good-code", "evil.example:80")).status, 404);
    assert.strictEqual(await portIsFree(port), false, "還在等");
    await approve(opened[0]);
    assert.strictEqual((await login.done).projectId, "proj-1");
  } finally { cleanup(); google.close(); }
});

test("登入：使用者按拒絕、授權頁錯誤文字會被跳脫", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const login = await agy.beginLogin();
    const page = await approve(opened[0], { code: "", error: "access_denied", error_description: "<img src=x onerror=alert(1)>" });
    assert.ok(!page.body.includes("<img"));
    assert.match(page.body, /&lt;img/);
    await assert.rejects(login.done, /你按了拒絕或取消/);
  } finally { cleanup(); google.close(); }
});

test("登入：逾時會失敗並關埠", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google, { loginTimeoutMs: 150 });
  try {
    const login = await agy.beginLogin();
    const port = Number(new URL(new URL(opened[0]).searchParams.get("redirect_uri")).port);
    await assert.rejects(login.done, /逾時/);
    assert.strictEqual(await portIsFree(port), true);
  } finally { cleanup(); google.close(); }
});

test("登入：連接埠被占用要在開瀏覽器之前就回報", async () => {
  const google = await fakeGoogle();
  const squatter = http.createServer();
  const busy = await listen(squatter);
  const { agy, opened, cleanup } = makeAgy(google, { redirectPort: busy });
  try {
    await assert.rejects(agy.beginLogin(), /連接埠 \d+.*占用/);
    assert.strictEqual(opened.length, 0);
  } finally { squatter.close(); cleanup(); google.close(); }
});

test("登入：再按一次會取消上一次並重新綁埠", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const first = await agy.beginLogin();
    const second = await agy.beginLogin();
    await assert.rejects(first.done, /已取消/);
    await approve(opened[1]);
    assert.strictEqual((await second.done).projectId, "proj-1");
  } finally { cleanup(); google.close(); }
});

test("登入：Google 拒絕授權碼、打不開瀏覽器、沒有專案，都給中文訊息並關埠", async () => {
  const google = await fakeGoogle();
  const { agy, opened, cleanup } = makeAgy(google);
  try {
    const login = await agy.beginLogin();
    await approve(opened[0], { code: "stale-code" });
    await assert.rejects(login.done, /Google 拒絕了這次登入/);
    google.state.loadReply = { currentTier: { name: "x" } };
    const noProject = await agy.beginLogin();
    await approve(opened[1]);
    await assert.rejects(noProject.done, /還沒有 Antigravity 的專案/);
  } finally { cleanup(); google.close(); }
  const google2 = await fakeGoogle();
  const broken = makeAgy(google2, { openExternal: async () => { throw new Error("no browser"); } });
  try { await assert.rejects(broken.agy.beginLogin(), /無法開啟預設瀏覽器/); } finally { broken.cleanup(); google2.close(); }
});

// ---------- 加密儲存 ----------
test("加密儲存：檔案裡沒有明文權杖、可讀回、壞檔要求重新登入、不能加密就拒絕登入", async () => {
  const google = await fakeGoogle();
  const { agy, dir, cleanup } = makeAgy(google);
  try {
    agy.save("antigravity", { refreshToken: "refresh-SECRET-value", accessToken: "access-xyz", projectId: "p", email: "s***@e.com" });
    const raw = fs.readFileSync(path.join(dir, "antigravity.bin"), "utf8");
    assert.ok(!raw.includes("refresh-SECRET-value") && !raw.includes("access-xyz") && !raw.includes("refreshToken"));
    assert.ok(fs.readdirSync(dir).every((name) => !name.endsWith(".tmp")));
    assert.strictEqual(agy.has("antigravity"), true);
    fs.writeFileSync(path.join(dir, "antigravity.bin"), "not encrypted at all");
    await assert.rejects(agy.readQuota("antigravity"), (e) => e.needLogin === true && /無法解密/.test(e.message));
    agy.remove("antigravity");
    assert.strictEqual(agy.has("antigravity"), false);
    assert.throws(() => agy.save("../evil", { refreshToken: "x" }), /不合法/);
    await assert.rejects(agy.readQuota("antigravity"), (e) => e.needLogin === true && /尚未登入 Antigravity/.test(e.message));
  } finally { cleanup(); google.close(); }
  const google2 = await fakeGoogle();
  const noEnc = makeAgy(google2, { safeStorage: fakeSafeStorage(false) });
  try {
    await assert.rejects(noEnc.agy.beginLogin(), /無法使用 Windows 加密/);
    assert.strictEqual(noEnc.opened.length, 0);
    assert.throws(() => noEnc.agy.save("antigravity", { refreshToken: "x" }), /不會儲存/);
  } finally { noEnc.cleanup(); google2.close(); }
});

// ---------- 讀額度 ----------
async function loggedIn(google, extra) {
  const made = makeAgy(google, extra);
  const login = await made.agy.beginLogin();
  await approve(made.opened[0]);
  made.agy.save("antigravity", await login.done);
  return made;
}
const fileText = (made) => fs.readFileSync(path.join(made.dir, "antigravity.bin"), "utf8");
const savedRecord = (made, safeStorage = fakeSafeStorage()) => JSON.parse(safeStorage.decryptString(fs.readFileSync(path.join(made.dir, "antigravity.bin"))));

test("讀額度：權杖有效不更新，帶專案、Bearer 與 User-Agent，結果是桌面版格式", async () => {
  const google = await fakeGoogle();
  const made = await loggedIn(google);
  try {
    const quota = await made.agy.readQuota("antigravity");
    assert.strictEqual(google.state.refreshCount, 0);
    assert.strictEqual(google.state.quotaProject, "proj-1");
    const call = google.state.calls.find((c) => c.path === "/quota1");
    assert.strictEqual(call.headers.authorization, "Bearer access-1");
    assert.strictEqual(call.headers["user-agent"], AGY.USER_AGENT);
    assert.strictEqual(quota.name, "Antigravity");
    assert.strictEqual(quota.short.used, 2);
    assert.strictEqual(quota.long.used, 46.9);
    assert.strictEqual(quota.pools[0].label, "Claude and GPT models");
    assert.strictEqual(quota.email, "s***@example.com");
    assert.strictEqual(quota.plan, "Google AI Pro");
    // 所有主機都問（取聯集）
    assert.ok(google.state.calls.some((c) => c.path === "/quota2"));
  } finally { made.cleanup(); google.close(); }
});

test("讀額度：access token 過期會用 refresh token 換新並加密存回，refresh token 沿用", async () => {
  const google = await fakeGoogle();
  let clock = Date.now();
  const made = await loggedIn(google, { now: () => clock });
  try {
    clock += 3600e3;
    await made.agy.readQuota("antigravity");
    assert.strictEqual(google.state.refreshCount, 1);
    const record = savedRecord(made);
    assert.strictEqual(record.accessToken, "access-r1");
    assert.strictEqual(record.refreshToken, "refresh-SECRET-value");
    assert.ok(!fileText(made).includes("access-r1"));
    assert.strictEqual(google.state.calls.filter((c) => c.path === "/quota1").pop().headers.authorization, "Bearer access-r1");
    // 同時多次讀取只更新一次
    clock += 3600e3;
    await Promise.all([made.agy.readQuota("antigravity"), made.agy.readQuota("antigravity"), made.agy.readQuota("antigravity")]);
    assert.strictEqual(google.state.refreshCount, 2);
  } finally { made.cleanup(); google.close(); }
});

test("讀額度：更新被拒（400）要求重新登入但保留檔案；暫時性失敗（500）不要求重新登入", async () => {
  const google = await fakeGoogle({ refreshStatus: () => 400 });
  let clock = Date.now();
  const made = await loggedIn(google, { now: () => clock });
  try {
    clock += 3600e3;
    await assert.rejects(made.agy.readQuota("antigravity"), (e) => e.needLogin === true && /需要重新登入.*『登入』/.test(e.message));
    assert.strictEqual(made.agy.has("antigravity"), true);
    google.state.refreshStatus = () => 500;
    await assert.rejects(made.agy.readQuota("antigravity"), (e) => !e.needLogin && /暫時連不上 Google/.test(e.message));
    google.state.refreshStatus = () => 401;
    await assert.rejects(made.agy.readQuota("antigravity"), (e) => e.needLogin === true);
    google.state.refreshStatus = () => 200;
    assert.strictEqual((await made.agy.readQuota("antigravity")).name, "Antigravity");
  } finally { made.cleanup(); google.close(); }
});

test("讀額度：額度查詢 401 會強制換權杖再試一次；換了還被拒就要求重新登入", async () => {
  const google = await fakeGoogle();
  const made = await loggedIn(google);
  try {
    google.state.validAccess.delete("access-1");
    const quota = await made.agy.readQuota("antigravity");
    assert.strictEqual(google.state.refreshCount, 1);
    assert.strictEqual(quota.short.used, 2);
    google.state.quotaStatus = () => 403;
    await assert.rejects(made.agy.readQuota("antigravity"), (e) => e.needLogin === true && /拒絕存取/.test(e.message));
  } finally { made.cleanup(); google.close(); }
});

test("讀額度：某台主機失敗不影響其他主機；429、伺服器錯誤、空回應各給中文訊息", async () => {
  const google = await fakeGoogle({ quotaStatus: (p) => (p === "/quota1" ? 503 : 200) });
  const made = await loggedIn(google);
  try {
    assert.strictEqual((await made.agy.readQuota("antigravity")).short.used, 2);
    google.state.quotaStatus = () => 429;
    await assert.rejects(made.agy.readQuota("antigravity"), (e) => !e.needLogin && /限流/.test(e.message));
    google.state.quotaStatus = () => 503;
    await assert.rejects(made.agy.readQuota("antigravity"), /HTTP 503/);
    google.state.quotaStatus = () => 200;
    google.state.quotaBody = { groups: [] };
    await assert.rejects(made.agy.readQuota("antigravity"), /沒有回傳額度/);
  } finally { made.cleanup(); google.close(); }
});

test("錯誤訊息與 console 都不含權杖", async () => {
  const google = await fakeGoogle({ refreshStatus: () => 400 });
  let clock = Date.now();
  const logs = [];
  const original = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...args) => logs.push(args.join(" "));
  const made = await loggedIn(google, { now: () => clock });
  try {
    clock += 3600e3;
    const error = await made.agy.readQuota("antigravity").catch((e) => e);
    assert.ok(!/refresh-SECRET|access-1/.test(error.message + error.stack));
  } finally { Object.assign(console, original); made.cleanup(); google.close(); }
  assert.deepStrictEqual(logs.filter((l) => /SECRET|access-/.test(l)), []);
});

// ---------- 與服務整合 ----------
function makeService(extra = {}) {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "accounts.json"), JSON.stringify([{ id: "antigravity", vendor: "antigravity", dir: null }]));
  const calls = [];
  const fakeAgy = {
    has: (id) => extra.has?.(id) ?? false,
    readQuota: async (id) => { calls.push(["read", id]); return { name: "Antigravity", short: { used: 5, resetAt: null }, long: { used: 6, resetAt: null }, longKind: "week", pools: [], email: "a***@b.com" }; },
    beginLogin: extra.beginLogin || (async () => { throw new Error("不該被呼叫"); }),
    save: (id, record) => calls.push(["save", id, record]),
    remove: (id) => calls.push(["remove", id]),
  };
  const service = createService(dir, () => {}, { antigravity: fakeAgy, hasAgy: extra.hasAgy || (() => false) });
  return { service, calls, dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("服務：沒有 OAuth 也沒有 agy → 中文「尚未登入」且標示要登入，不再說沒安裝 agy", async () => {
  const s = makeService();
  try {
    const data = await s.service.quota(true);
    const row = data.accounts[0];
    assert.strictEqual(row.error, "尚未登入 Antigravity：請在面板按『登入』");
    assert.strictEqual(row.needLogin, true);
    assert.ok(!/沒有安裝|agy/.test(row.error));
    assert.strictEqual(row.short.used, null);
  } finally { s.cleanup(); }
});

test("服務：有 OAuth 登入就走 OAuth，並清掉登入旗標", async () => {
  const s = makeService({ has: () => true });
  try {
    const row = (await s.service.quota(true)).accounts[0];
    assert.deepStrictEqual(s.calls, [["read", "antigravity"]]);
    assert.strictEqual(row.short.used, 5);
    assert.strictEqual(row.error, undefined);
    assert.strictEqual(row.needLogin, undefined);
    assert.ok(row.fetchedAt);
  } finally { s.cleanup(); }
});

test("服務：OAuth 失敗時保留上次數字並標示需要登入", async () => {
  let fail = false;
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "accounts.json"), JSON.stringify([{ id: "antigravity", vendor: "antigravity", dir: null }]));
  const fakeAgy = {
    has: () => true,
    readQuota: async () => { if (fail) throw Object.assign(new Error("Antigravity 登入已失效，需要重新登入：請在面板按『登入』"), { needLogin: true }); return { name: "Antigravity", short: { used: 5, resetAt: null }, long: { used: 6, resetAt: null }, longKind: "week", pools: [] }; },
  };
  const service = createService(dir, () => {}, { antigravity: fakeAgy, hasAgy: () => false });
  try {
    await service.quota(true);
    fail = true;
    const realNow = Date.now;
    Date.now = () => realNow() + 10000; // 跳過 5 秒的刷新防抖
    let row;
    try { row = (await service.quota(true)).accounts[0]; } finally { Date.now = realNow; }
    assert.strictEqual(row.short.used, 5);
    assert.strictEqual(row.needLogin, true);
    assert.match(row.error, /重新登入/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("服務：按登入 → 開始授權、完成後加密存檔並立刻重讀；失敗會顯示登入失敗", async () => {
  let finish, fail;
  const started = [];
  const s = makeService({
    beginLogin: async () => { started.push(1); return { url: "https://example.test/auth", done: new Promise((resolve, reject) => { finish = resolve; fail = reject; }) }; },
  });
  try {
    await s.service.quota(true);
    const reply = await s.service.change({ op: "add", vendor: "antigravity" });
    assert.match(reply.message, /授權頁/);
    assert.strictEqual(started.length, 1);
    // 重用同一個「尚未登入」的帳號，不新增空殼
    assert.strictEqual(s.service.accounts().length, 1);
    assert.match(s.service.snapshot().accounts[0].error, /等待你在瀏覽器/);
    finish({ refreshToken: "r", projectId: "p" });
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(s.calls.some((c) => c[0] === "save" && c[1] === "antigravity" && c[2].refreshToken === "r"));
  } finally { s.cleanup(); }
  const f = makeService({ beginLogin: async () => ({ url: "u", done: Promise.reject(new Error("登入沒有完成（你按了拒絕或取消）")) }) });
  try {
    await f.service.change({ op: "add", vendor: "antigravity" });
    await new Promise((r) => setTimeout(r, 50));
    const row = f.service.snapshot().accounts[0];
    assert.match(row.error, /^登入失敗：登入沒有完成/);
    assert.strictEqual(row.needLogin, true);
  } finally { f.cleanup(); }
});

test("服務：連接埠被占用時回傳中文訊息（不丟例外）；已登入的帳號再按新增會另開新帳號；移除會刪加密登入資料", async () => {
  const busy = makeService({ beginLogin: async () => { throw new Error("無法使用本機連接埠 51121 接收登入結果（已被別的程式占用）。請關閉占用的程式後再試"); } });
  try {
    const reply = await busy.service.change({ op: "add", vendor: "antigravity" });
    assert.match(reply.message, /無法開始登入：.*51121/);
    assert.strictEqual(busy.service.accounts().length, 1);
  } finally { busy.cleanup(); }
  const s = makeService({ has: () => true, beginLogin: async () => ({ url: "u", done: new Promise(() => {}) }) });
  try {
    await s.service.quota(true);
    await s.service.change({ op: "add", vendor: "antigravity" });
    const accounts = s.service.accounts();
    assert.strictEqual(accounts.length, 2);
    const added = accounts.find((a) => a.id !== "antigravity");
    assert.match(added.id, /^antigravity-[0-9a-f]{6}$/);
    s.service.change({ op: "remove", id: added.id });
    assert.deepStrictEqual(s.calls.filter((c) => c[0] === "remove"), [["remove", added.id]]);
    assert.strictEqual(s.service.accounts().length, 1);
  } finally { s.cleanup(); }
});
