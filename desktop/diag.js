// 故障記錄：平常關著，在系統匣選單勾選後才寫。只記狀態和時間，不記登入憑證、信箱、使用者路徑。
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const MAX_BYTES = 1e6;
const clock = (ms) => new Date(ms).toLocaleString("sv-SE");

function scrub(value) {
  const home = os.homedir();
  return String(typeof value === "string" ? value : JSON.stringify(value))
    .split(home).join("~")
    .split(home.replace(/\\/g, "/")).join("~")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<信箱>")
    .replace(/\b(Bearer|access_token|refresh_token)(["'=:\s]+)[^\s"'&,}]+/gi, "$1$2<憑證>")
    .replace(/[A-Za-z0-9_-]{32,}(\.[A-Za-z0-9_-]+)*/g, "<長字串>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

// 勾選狀態是資料夾裡有沒有 diag-on 這個檔；diag-alive.json 記「最後還活著的時間」。
function createDiag(dir, { now = () => Date.now(), uptime = () => os.uptime() } = {}) {
  const flag = path.join(dir, "diag-on");
  const file = path.join(dir, "diag.log");
  const aliveFile = path.join(dir, "diag-alive.json");
  let closed = false;
  const enabled = () => fs.existsSync(flag);

  function log(event, detail) {
    if (!enabled()) return;
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${clock(now())} ${event}${detail === undefined || detail === "" ? "" : `｜${scrub(detail)}`}\n`);
    } catch { /* 記錄失敗不能影響主程式 */ }
  }
  function mark(ended) {
    if (!enabled()) return;
    try { fs.writeFileSync(aliveFile, JSON.stringify({ last: now(), ended })); } catch { /* 同上 */ }
  }
  // 啟動時先看上一次有沒有正常結束：被外部關掉或當掉時不會留下「結束」。
  function begin(info) {
    if (!enabled()) return;
    let previous = null;
    try { previous = JSON.parse(fs.readFileSync(aliveFile, "utf8")); } catch { /* 第一次記錄 */ }
    if (previous && !previous.ended) {
      const rebooted = now() - uptime() * 1000 > previous.last;
      log("上次沒有正常結束", `最後還活著 ${clock(previous.last)}；${rebooted ? "之後電腦重開過機" : "沒有偵測到重開機，可能是被外部關掉或當掉"}`);
    }
    log("啟動", info);
    mark();
  }
  const beat = () => { if (!closed) mark(); };
  function end(reason) { log("結束", reason); mark(reason); closed = true; }
  function setEnabled(on) {
    fs.mkdirSync(dir, { recursive: true });
    if (on) {
      fs.writeFileSync(flag, "");
      log("開始記錄");
      mark();
    } else {
      log("停止記錄");
      fs.rmSync(flag, { force: true });
      fs.rmSync(aliveFile, { force: true });
    }
  }
  return { file, enabled, log, begin, beat, end, setEnabled };
}

module.exports = { createDiag, scrub };
