// 用各家官方 CLI 讀額度。不碰登入檔內容：登入、權杖更新全由官方工具自己處理。
"use strict";
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TIMEOUT = 60e3;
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

function run(exe, args, env) {
  return new Promise((resolve, reject) => {
    const child = start(exe, args, env);
    let out = "", err = "";
    const timer = setTimeout(() => { killTree(child); reject(new Error("指令逾時")); }, TIMEOUT);
    child.stdin.end();
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, out, err }); });
  });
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

async function readClaude(dir) {
  const exe = findExe("claude");
  const env = cleanEnv(dir ? { CLAUDE_CONFIG_DIR: dir } : {});
  const status = await run(exe, ["auth", "status"], env);
  let who = {};
  try { who = JSON.parse(status.out); } catch { /* 舊版輸出非 JSON */ }
  if (who.loggedIn === false) throw loginError("Claude");
  let reply = await run(exe, ["-p", "/usage", "--output-format", "json", "--no-session-persistence"], env);
  if (reply.code !== 0 && /unknown option/i.test(reply.err)) reply = await run(exe, ["-p", "/usage", "--output-format", "json"], env);
  let text = "";
  try { text = JSON.parse(reply.out).result; } catch { throw new Error("Claude CLI 沒有回傳用量：" + (reply.err || reply.out).slice(0, 120)); }
  return { name: "Claude", plan: title(who.subscriptionType), email: mask(who.email), longKind: "week", pools: [], ...parseClaudeUsage(text) };
}

function readCodex(dir) {
  const exe = findExe("codex");
  return new Promise((resolve, reject) => {
    const child = start(exe, ["app-server"], cleanEnv(dir ? { CODEX_HOME: dir } : {}));
    let buffer = "", limits = null, email = "";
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
        if (message.id === 1) { send({ method: "initialized" }); send({ id: 2, method: "account/read", params: {} }); }
        if (message.id === 2) { email = message.result?.account?.email || ""; send({ id: 3, method: "account/rateLimits/read" }); }
        if (message.id === 3) {
          if (message.error) return finish(/auth/i.test(message.error.message) ? loginError("Codex") : new Error(message.error.message));
          limits = message.result.rateLimits;
          finish();
        }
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

module.exports = { read: { claude: readClaude, codex: readCodex, antigravity: readAntigravity }, openLogin, hasAgy, mask, parseClaudeUsage, parseReset, parseAgy, agyEmail };
