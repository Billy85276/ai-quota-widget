"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { parseClaudeUsage, parseReset, parseAgy, agyEmail } = require("./readers");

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
