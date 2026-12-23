"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createDiag, scrub } = require("./diag");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "aiq-diag-"));
const read = (diag) => (fs.existsSync(diag.file) ? fs.readFileSync(diag.file, "utf8") : "");

test("沒勾選就什麼都不寫", () => {
  const dir = temp();
  const diag = createDiag(dir);
  diag.begin("x"); diag.log("讀取成功", "claude"); diag.beat(); diag.end("結束");
  assert.deepStrictEqual(fs.readdirSync(dir), []);
});

test("信箱、登入憑證、使用者路徑不會寫進記錄", () => {
  const secret = "sk-ant-oat01-" + "a".repeat(60);
  const text = scrub(`someone@example.com Bearer abc123 "refresh_token":"zzz" ${secret} ${os.homedir()}\\x`);
  for (const leak of ["someone@example.com", "abc123", "zzz", secret, os.homedir()]) assert.ok(!text.includes(leak), leak);
  assert.ok(text.includes("~"));
});

test("上次沒正常結束會記下最後活著的時間，並分辨有沒有重開機", () => {
  const dir = temp();
  let time = Date.UTC(2026, 11, 22, 3, 0);
  createDiag(dir, { now: () => time }).setEnabled(true);
  time += 3600e3;
  const next = createDiag(dir, { now: () => time, uptime: () => 86400 });
  next.begin("第二次");
  assert.match(read(next), /上次沒有正常結束.*沒有偵測到重開機/);
  time += 3600e3;
  const third = createDiag(dir, { now: () => time, uptime: () => 60 });
  third.begin("第三次");
  assert.match(read(third), /之後電腦重開過機/);
});

test("正常結束後再啟動不誤報；結束後的心跳不會蓋掉結束紀錄", () => {
  const dir = temp();
  const first = createDiag(dir);
  first.setEnabled(true); first.end("從選單按結束"); first.beat();
  const next = createDiag(dir);
  next.begin("再開一次");
  assert.ok(!read(next).includes("上次沒有正常結束"));
});

test("取消勾選後不再寫，也清掉心跳紀錄，重新勾選不會拿舊紀錄誤報", () => {
  const dir = temp();
  const diag = createDiag(dir);
  diag.setEnabled(true); diag.setEnabled(false);
  const before = read(diag);
  diag.log("讀取成功", "claude"); diag.beat();
  assert.strictEqual(read(diag), before);
  assert.ok(!fs.existsSync(path.join(dir, "diag-alive.json")));
});

test("記錄太大會換一個新檔", () => {
  const dir = temp();
  const diag = createDiag(dir);
  diag.setEnabled(true);
  fs.writeFileSync(diag.file, "x".repeat(1e6 + 1));
  diag.log("讀取成功", "claude");
  assert.ok(fs.existsSync(`${diag.file}.1`));
  assert.ok(fs.statSync(diag.file).size < 200);
});
