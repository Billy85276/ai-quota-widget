// 用各家官方 CLI 讀額度。不讀登入檔內容（故障記錄只看它的修改時間）：登入、權杖更新全由官方工具自己處理。
"use strict";
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TIMEOUT = 60e3, HARD_TIMEOUT = 4 * 60e3; // 硬上限短於 5 分鐘的自動讀取間隔
const lingering = new Set(); // 已回報逾時、但還讓它跑完的指令
const workDir = () => {
  const dir = path.join(os.tmpdir(), "ai-quota-read");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

function findExe(name) {
  const home = os.homedir();
  const extra = {
    claude: [path.join(home, ".local", "bin", "claude.exe"), path.join(process.env.APPDATA || "", "npm", "claude.cmd"), path.join(home, "AppData", "Roaming", "npm", "claude.cmd")],
    codex: [path.join(process.env.APPDATA || "", "npm", "codex.cmd"), path.join(home, ".local", "bin", "codex.exe"), path.join(home, "AppData", "Roaming", "npm", "codex.cmd")],
    agy: [path.join(process.env.LOCALAPPDATA || "", "agy", "bin", "agy.exe"), path.join(home, "AppData", "Local", "agy", "bin", "agy.exe"), path.join(home, ".local", "bin", "agy.exe")],
  }[name];
  let found = [];
  try { found = execFileSync("where.exe", [name], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).split(/\r?\n/); } catch { /* 不在 PATH */ }
  const hit = [...found, ...extra].find((p) => p && /\.(exe|cmd|bat)$/i.test(p) && fs.existsSync(p));
  if (!hit) throw Object.assign(new Error(name === "agy" ? "尚未登入 Antigravity：請在面板按『登入』" : `這台電腦找不到 ${name} 指令工具，按『安裝教學』裝好後再按『重新偵測』`), name === "agy" ? { needLogin: true } : { needInstall: true });
  return hit;
}

// 指令工具自己的登入和桌面 App 的登入是分開的：App 能用，這裡的登入一樣可能過期。
const loginError = (tool) => Object.assign(new Error(`${tool} 指令工具的登入已過期或尚未登入（和桌面 App 的登入分開），請按『重新登入』`), { needLogin: true });
const AUTH_FAILED = /log ?in|not logged|failed to authenticate|oauth|session expired/i;

// 其他工具注入的環境變數會讓 CLI 改用別的登入，讀到的就不是這台電腦的帳號。
function cleanEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(CLAUDE|ANTHROPIC|ELECTRON)/i.test(key)) env[key] = value;
  return { ...env, ...extra };
}

function start(exe, args, env) {
  const options = { env, cwd: workDir(), windowsHide: true };
  if (/\.(cmd|bat)$/i.test(exe)) {
    const quoted = [exe, ...args].map((a) => `"${a}"`).join(" ");
    return spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${quoted}"`], { ...options, windowsVerbatimArguments: true });
  }
  return spawn(exe, args, options);
}
const killTree = (child) => { try { execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { windowsHide: true, stdio: "ignore" }); } catch { /* 已結束 */ } };

// patient：超過時間只回報逾時、不馬上砍。claude 可能正在換新登入憑證，這時砍掉就得重新登入。
function run(exe, args, env, { patient = false, soft = TIMEOUT, hard = HARD_TIMEOUT } = {}) {
  const key = `${exe}|${env.CLAUDE_CONFIG_DIR || ""}`;
  if (patient && lingering.has(key)) return Promise.reject(new Error("上一次讀取還沒結束，稍後再試"));
  return new Promise((resolve, reject) => {
    const child = start(exe, args, env);
    let out = "", err = "";
    const softTimer = setTimeout(() => {
      if (patient) lingering.add(key); else killTree(child);
      reject(Object.assign(new Error("指令逾時"), { detail: `${path.basename(exe)} ${args.join(" ")} 超過 ${soft / 1000} 秒` }));
    }, soft);
    const hardTimer = patient ? setTimeout(() => killTree(child), hard) : null;
    const done = () => { clearTimeout(softTimer); clearTimeout(hardTimer); lingering.delete(key); };
    child.stdin.end();
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => { done(); reject(e); });
    child.on("close", (code) => { done(); resolve({ code, out, err }); });
  });
}

// 登入失敗先隔幾秒再試一次：別的程式剛換新憑證時，第一次可能拿到舊的。
async function retryLogin(read, onRetry = () => {}, wait = 5000) {
  try { return await read(); }
  catch (error) {
    if (!error.needLogin) throw error;
    onRetry(error.detail || error.message);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return read();
  }
}

// 只看登入檔的修改時間（不讀內容），用來判斷指令工具上次換新登入是什麼時候。
function loginStamp(dir) {
  try { return new Date(fs.statSync(path.join(dir || path.join(os.homedir(), ".claude"), ".credentials.json")).mtimeMs).toLocaleString("sv-SE"); }
  catch { return "沒有登入檔"; }
}

const cell = (used = null, resetAt = null) => ({ used, resetAt });
const mask = (email) => (email ? email.replace(/^(.).*(@.*)$/, "$1***$2") : "");
const title = (word) => (word ? word[0].toUpperCase() + word.slice(1) : "");

// "Nov 29, 1:10am"、"8pm"：CLI 給的是這台電腦時區的時間。
function parseReset(text, now = new Date()) {
  const m = /(?:([A-Z][a-z]{2}) (\d{1,2})(?:, | at ))?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(text || "");
  if (!m) return null;
  const date = new Date(now);
  date.setSeconds(0, 0);
  if (m[1]) date.setMonth("JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3, Number(m[2]));
  date.setHours((Number(m[3]) % 12) + (m[5].toLowerCase() === "pm" ? 12 : 0), Number(m[4] || 0));
  if (!m[1] && date < now) date.setDate(date.getDate() + 1);
  if (m[1] && now - date > 180 * 864e5) date.setFullYear(date.getFullYear() + 1);
  return date.getTime();
}

function parseClaudeUsage(text) {
  const read = (label) => {
    const m = new RegExp(label + ":\\s*(\\d+(?:\\.\\d+)?)% used(?:[^\\n]*?resets ([^\\n(]+))?", "i").exec(text);
    return m ? cell(Number(m[1]), parseReset(m[2])) : cell();
  };
  const short = read("Current session"), long = read("Current week \\(all models\\)");
  if (short.used === null && long.used === null) throw AUTH_FAILED.test(text) ? loginError("Claude") : new Error("讀不到 Claude 的用量文字");
  return { short, long };
}

// 登入狀態（帳號、方案）只在登入檔有變動時重問，平常直接查用量，少等一次指令啟動。
const knownWho = new Map();
async function readClaudeOnce(dir) {
  const exe = findExe("claude");
  const env = cleanEnv(dir ? { CLAUDE_CONFIG_DIR: dir } : {});
  const ask = (args) => run(exe, args, env, { patient: true });
  const key = dir || "", stamp = loginStamp(dir), cached = knownWho.get(key);
  let who = cached?.stamp === stamp ? cached.who : null;
  if (!who) {
    const status = await ask(["auth", "status"]);
    who = {};
    try { who = JSON.parse(status.out); } catch { /* 舊版輸出非 JSON */ }
    if (who.loggedIn === false) throw Object.assign(loginError("Claude"), { detail: "claude auth status 回報未登入" });
    if (who.loggedIn) knownWho.set(key, { stamp: loginStamp(dir), who });
  }
  // 查用量用不到連接器，不載入它們啟動比較快；舊版不認得參數就退回最基本的寫法。
  let reply = await ask(["-p", "/usage", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config"]);
  if (reply.code !== 0 && /unknown option/i.test(reply.err)) reply = await ask(["-p", "/usage", "--output-format", "json"]);
  let text = "";
  try { text = JSON.parse(reply.out).result; } catch { knownWho.delete(key); throw new Error("Claude CLI 沒有回傳用量：" + (reply.err || reply.out).slice(0, 120)); }
  try { return { name: "Claude", plan: title(who.subscriptionType), email: mask(who.email), longKind: "week", pools: [], ...parseClaudeUsage(text) }; }
  catch (error) { knownWho.delete(key); throw Object.assign(error, { detail: `結束代碼 ${reply.code}：${String(text || reply.err).slice(0, 200)}` }); }
}

const readClaude = (dir, onRetry) => retryLogin(() => readClaudeOnce(dir), onRetry);

function readCodex(dir) {
  const exe = findExe("codex");
  return new Promise((resolve, reject) => {
    const child = start(exe, ["app-server"], cleanEnv(dir ? { CODEX_HOME: dir } : {}));
    let buffer = "", limits = null, email = null; // 帳號和額度同時問，兩個都回來才算完成
    const finish = (error) => {
      clearTimeout(timer);
      killTree(child);
      if (error) return reject(error);
      const windows = [limits.primary, limits.secondary].filter(Boolean);
      const read = (w) => (w ? cell(w.usedPercent, w.resetsAt ? w.resetsAt * 1000 : null) : cell());
      const short = windows.find((w) => w.windowDurationMins <= 300);
      const week = windows.find((w) => w.windowDurationMins > 300 && w.windowDurationMins <= 10080);
      const month = windows.find((w) => w.windowDurationMins > 10080);
      resolve({ name: "Codex", plan: title(limits.planType), email: mask(email), short: read(short), long: read(week || month), longKind: !week && month ? "month" : "week", pools: [] });
    };
    const timer = setTimeout(() => finish(new Error("Codex 回應逾時")), TIMEOUT);
    const send = (message) => child.stdin.write(JSON.stringify(message) + "\n");
    child.on("error", finish);
    child.on("close", () => { if (!limits) finish(new Error("Codex CLI 提早結束")); });
    child.stdout.on("data", (data) => {
      buffer += data;
      let end;
      while ((end = buffer.indexOf("\n")) >= 0) {
        let message;
        try { message = JSON.parse(buffer.slice(0, end)); } catch { message = {}; }
        buffer = buffer.slice(end + 1);
        if (message.id === 1) { send({ method: "initialized" }); send({ id: 2, method: "account/read", params: {} }); send({ id: 3, method: "account/rateLimits/read" }); }
        if (message.id === 2) email = message.result?.account?.email || "";
        if (message.id === 3) {
          if (message.error) return finish(/auth/i.test(message.error.message) ? Object.assign(loginError("Codex"), { detail: message.error.message }) : new Error(message.error.message));
          limits = message.result.rateLimits;
        }
        if (limits && email !== null) return finish();
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "ai-quota", title: "AI 額度", version: "1.0.0" } } });
  });
}

// 額外帳號各用一個資料夾，登入存成檔案，不動主帳號在 Windows 認證管理員的登入。
const agyArgs = (dir) => (dir ? [`--gemini_dir=${dir}`] : []);
const agyEnv = (dir) => cleanEnv({ AGY_CLI_DISABLE_AUTO_UPDATE: "true", ...(dir ? { AGY_CLI_FORCE_FILE_TOKEN_STORAGE: "true" } : {}) });

function parseAgy(data) {
  const bucket = (b) => {
    const resetAt = Date.parse(b?.reset_time) > 0 ? Date.parse(b.reset_time) : null;
    return b && typeof b.remaining_fraction === "number" ? cell(Math.round((1 - b.remaining_fraction) * 1000) / 10, resetAt) : cell(null, resetAt);
  };
  const pools = (data.groups || [])
    .map((g) => ({ label: g.name, short: bucket(g.buckets.find((b) => b.window === "5h")), long: bucket(g.buckets.find((b) => b.window === "weekly")), longKind: "week" }))
    .sort((a, b) => /gemini/i.test(b.label) - /gemini/i.test(a.label));
  if (!pools.length) throw new Error("Antigravity 沒有回傳額度");
  const [main, ...others] = pools;
  return { name: "Antigravity", short: main.short, long: main.long, longKind: "week", pools: others };
}

// 官方指令的回覆沒有帳號；它自己的紀錄檔會寫登入的信箱。
function agyEmail(log) {
  return /authenticated successfully as (\S+@[\w.-]+)/.exec(log)?.[1] || /applyAuthResult: email=(\S+@[\w.-]+?),/.exec(log)?.[1] || "";
}

async function readAntigravity(dir) {
  const logFile = path.join(workDir(), `agy-${process.pid}-${Math.random().toString(36).slice(2)}.log`);
  let reply, email = "";
  try {
    reply = await run(findExe("agy"), [...agyArgs(dir), `--log-file=${logFile}`, "-p", "/usage", "--output-format", "json", "--print-timeout", "40s"], agyEnv(dir));
    try { email = agyEmail(fs.readFileSync(logFile, "utf8")); } catch { /* 沒有紀錄檔就不顯示信箱 */ }
  } finally { fs.rmSync(logFile, { force: true }); }
  let data;
  try { data = JSON.parse(reply.out).command.data; } catch { throw Object.assign(new Error(/auth|log ?in/i.test(reply.out + reply.err) ? "尚未登入 Antigravity：請在面板按『登入』" : "Antigravity CLI 沒有回傳額度"), /auth|log ?in/i.test(reply.out + reply.err) ? { needLogin: true } : {}); }
  return { ...parseAgy(data), email: mask(email) };
}

// 這台電腦有沒有 agy 指令（沒有 OAuth 登入時的備援讀取路徑）。
function hasAgy() {
  try { findExe("agy"); return true; } catch { return false; }
}

// 登入開在看得到的終端機視窗：瀏覽器授權由官方工具帶起。
function openLogin(vendor, dir) {
  const exe = findExe({ claude: "claude", codex: "codex", antigravity: "agy" }[vendor]);
  const args = { claude: ["auth", "login"], codex: ["login"], antigravity: agyArgs(dir) }[vendor];
  // dir 是 null＝這台電腦的主帳號：不能把 null 塞進環境變數（會變成字串 "null"）。
  const env = vendor === "claude" ? cleanEnv(dir ? { CLAUDE_CONFIG_DIR: dir } : {}) : vendor === "codex" ? cleanEnv(dir ? { CODEX_HOME: dir } : {}) : agyEnv(dir);
  const command = [exe, ...args].map((a) => `"${a}"`).join(" ");
  spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `start "AI Quota ${vendor} login" cmd /k "${command}"`], { env, cwd: workDir(), windowsVerbatimArguments: true, detached: true, stdio: "ignore" }).unref();
}

module.exports = { read: { claude: readClaude, codex: readCodex, antigravity: readAntigravity }, openLogin, hasAgy, mask, parseClaudeUsage, parseReset, parseAgy, agyEmail, run, retryLogin, loginStamp, cleanEnv };
