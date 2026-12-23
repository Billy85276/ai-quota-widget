"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { parseClaudeUsage, parseReset, parseAgy, agyEmail, run, retryLogin, cleanEnv } = require("./readers");

// 開一個過一陣子才寫檔的子程序，用「檔案有沒有出現」判斷它有沒有被砍掉。
// Windows 的 taskkill 本身要花零點幾秒到一兩秒，要砍掉的那種得延遲久一點。
const slow = (delay) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiq-run-")), "done");
  return { file, args: ["-e", `setTimeout(() => require("fs").writeFileSync(${JSON.stringify(file)}, "1"), ${delay})`] };
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("一般指令逾時就砍掉", async () => {
  const job = slow(5000);
  await assert.rejects(run(process.execPath, job.args, cleanEnv(), { soft: 100 }), /指令逾時/);
  await sleep(6000);
  assert.ok(!fs.existsSync(job.file));
});

test("claude 逾時不馬上砍，讓它跑完；跑完前不再開第二個", async () => {
  const job = slow(600), env = cleanEnv({ CLAUDE_CONFIG_DIR: "patient-test" });
  const options = { patient: true, soft: 100, hard: 5000 };
  await assert.rejects(run(process.execPath, job.args, env, options), /指令逾時/);
  await assert.rejects(run(process.execPath, ["-e", ""], env, options), /還沒結束/);
  await sleep(1500);
  assert.ok(fs.existsSync(job.file));
  // 這一次要它跑完：電腦忙的時候開程序超過 0.1 秒，不能用上面那個短的逾時。
  assert.strictEqual((await run(process.execPath, ["-e", ""], env, { ...options, soft: 5000 })).code, 0);
});

test("登入失敗重試一次；其他錯誤不重試", async () => {
  const needLogin = Object.assign(new Error("未登入"), { needLogin: true });
  let calls = 0;
  const flaky = async () => { if (++calls === 1) throw needLogin; return "ok"; };
  assert.strictEqual(await retryLogin(flaky, () => {}, 0), "ok");
  calls = 0;
  await assert.rejects(retryLogin(async () => { calls++; throw needLogin; }, () => {}, 0), /未登入/);
  assert.strictEqual(calls, 2);
  calls = 0;
  await assert.rejects(retryLogin(async () => { calls++; throw new Error("指令逾時"); }, () => {}, 0), /指令逾時/);
  assert.strictEqual(calls, 1);
});

const NOW = new Date(2026, 10, 29, 0, 50);

test("Claude 用量文字讀出百分比與重置時間", () => {
  const text = "Current session: 6% used · resets Nov 29, 1:10am (Asia/Taipei)\nCurrent week (all models): 52% used · resets Nov 29, 8pm (Asia/Taipei)\nCurrent week (Fable): 8% used";
  const r = parseClaudeUsage(text);
  assert.strictEqual(r.short.used, 6);
  assert.strictEqual(r.long.used, 52);
});

test("重置時間：有日期、只有時刻、跨日", () => {
  assert.strictEqual(parseReset("Nov 29, 1:10am", NOW), new Date(2026, 10, 29, 1, 10).getTime());
  assert.strictEqual(parseReset("8pm", NOW), new Date(2026, 10, 29, 20, 0).getTime());
  assert.strictEqual(parseReset("12:30am", NOW), new Date(2026, 10, 30, 0, 30).getTime());
  assert.strictEqual(parseReset("Jan 2, 3am", new Date(2026, 11, 30)), new Date(2027, 0, 2, 3, 0).getTime());
  assert.strictEqual(parseReset(undefined), null);
});

test("Antigravity 信箱從官方紀錄檔取得", () => {
  assert.strictEqual(agyEmail("I1129 server_oauth.go:226] OAuth: authenticated successfully as someone@example.com\n"), "someone@example.com");
  assert.strictEqual(agyEmail("nothing here"), "");
});

test("沒登入要說沒登入，不回 0", () => {
  assert.throws(() => parseClaudeUsage("Please log in"), (e) => e.needLogin === true && /尚未登入/.test(e.message));
  assert.throws(() => parseClaudeUsage("Failed to authenticate: OAuth session expired and could not be refreshed"), (e) => e.needLogin === true);
});

test("Antigravity：Gemini 組在前，缺的欄位是 null", () => {
  const r = parseAgy({ groups: [
    { name: "Claude and GPT models", buckets: [{ window: "5h", remaining_fraction: 0.6, reset_time: "1970-01-01T00:00:00Z" }] },
    { name: "Gemini Models", buckets: [{ window: "weekly", remaining_fraction: 0.99, reset_time: "2026-12-05T14:10:23Z" }] },
  ] });
  assert.strictEqual(r.short.used, null);
  assert.strictEqual(r.long.used, 1);
  assert.strictEqual(r.pools[0].short.used, 40);
  assert.strictEqual(r.pools[0].short.resetAt, null);
});
