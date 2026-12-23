"use strict";
// 讀額度的流程：先回目前的數字、讀完一家換一家、卡住的那家不會拖住其他家，也不會讓之後都讀不了。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createService, startServer } = require("./server");

const PORT = 40000 + (process.pid % 20000); // 同時跑好幾份測試也不會撞
const cell = (used) => ({ used, resetAt: null });
const reply = (short) => ({ name: "x", short: cell(short), long: cell(1), longKind: "week", pools: [] });
const later = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));
function make(read, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiq-server-")), seen = [];
  const antigravity = { has: () => true, readQuota: async () => reply(3) };
  const service = createService(dir, (data) => seen.push(data), { read, antigravity, hasAgy: () => false, ...options });
  return { service, seen, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
// 由測試決定什麼時候回來，不靠計時（電腦忙的時候才不會誤判）。
function gate(value) { let open; const wait = new Promise((resolve) => { open = () => resolve(value); }); return { wait, open }; }
const until = async (ready) => { for (let i = 0; i < 400 && !ready(); i++) await later(10); };
const used = (data) => data.accounts.map((a) => a.short.used);

test("最慢的一家還沒回來，其他家的數字先出現", async () => {
  const slow = gate(reply(1));
  const { service, seen, done } = make({ claude: () => slow.wait, codex: async () => reply(2) });
  const work = service.quota(true);
  assert.deepEqual(service.snapshot().reading, ["claude", "codex", "antigravity"]);
  await until(() => service.snapshot().reading.length === 1);
  assert.deepEqual(service.snapshot().reading, ["claude"]);
  assert.deepEqual(used(service.snapshot()), [null, 2, 3]);
  slow.open();
  assert.deepEqual(used(await work), [1, 2, 3]);
  assert.deepEqual(service.snapshot().reading, []);
  assert.ok(seen.length >= 3, "每讀完一家就通知一次");
  done();
});

test("某一家永遠不回應：到時限就標示錯誤，之後照樣能再讀", async () => {
  let calls = 0;
  const { service, done } = make({ claude: () => (++calls === 1 ? new Promise(() => {}) : Promise.resolve(reply(9))), codex: async () => reply(2) }, { readLimit: 60 });
  const first = await service.quota(true);
  assert.match(first.accounts[0].error, /沒有回應/);
  assert.equal(first.accounts[1].short.used, 2);
  await later(1600);
  assert.equal((await service.quota(true)).accounts[0].short.used, 9);
  done();
});

test("沒按重新整理時兩分鐘內不重讀；讀取中再按會沿用同一次", async () => {
  let calls = 0;
  const { service, done } = make({ claude: () => { calls++; return later(30, reply(1)); }, codex: async () => reply(2) });
  await Promise.all([service.quota(true), service.quota(true), service.quota(false)]);
  await service.quota(false);
  assert.equal(calls, 1);
  done();
});

test("網址：帶 now 立刻回目前的數字，沒帶就等讀完", async () => {
  const slow = gate(reply(1));
  const { service, done } = make({ claude: () => slow.wait, codex: async () => reply(2) });
  const server = await startServer(service, os.tmpdir(), PORT);
  const get = async (query) => (await fetch(`http://127.0.0.1:${PORT}/api/quota${query}`)).json();
  assert.ok((await get("?now=1&force=1")).reading.includes("claude"), "Claude 還沒回來就已經有回應");
  let finished = false;
  const full = get("").then((data) => { finished = true; return data; });
  await later(80);
  assert.equal(finished, false, "沒帶 now 的還在等");
  slow.open();
  const data = await full;
  assert.deepEqual([data.reading, data.accounts[0].short.used], [[], 1]);
  await new Promise((resolve) => server.close(resolve));
  server.closeAllConnections?.();
  done();
});
