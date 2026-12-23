"use strict";
// 工作列長條的「放哪裡、何時移動」。用假的 Electron、假的工作列偵測程式與假時鐘跑，不會在真的工作列上開任何東西。
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { EventEmitter } = require("node:events");

/** 一台假電腦：1920×1080、工作列高 48、置中的按鈕。系統匣圖示每顆 32 像素，新的排在最左邊。 */
function world({ apps = 400, mic = 0, hiddenIcons = false } = {}) {
  const w = { apps, mic, hiddenIcons, trays: [], win: null, child: null, moved: [], cursor: { x: 0, y: 0 } };
  const trayLeft = () => 1600 - w.mic - (w.hiddenIcons ? 0 : 32 * w.trays.length);
  w.probe = () => {
    const edge = trayLeft(), width = Math.min(w.apps, edge), start = Math.max(0, Math.min(Math.round((1920 - width) / 2), edge - width));
    const gaps = [[0, start], [start + width, edge]].filter(([a, b]) => b - a >= 20);
    return { found: true, bar: [0, 1032, 1920, 1080], trayLeft: edge, gaps, shown: 48, fullscreen: false };
  };
  w.feed = () => w.child.stdout.emit("data", JSON.stringify(w.probe()) + "\n");
  class Tray extends EventEmitter {
    constructor() { super(); w.trays.push(this); }
    destroy() { w.trays.splice(w.trays.indexOf(this), 1); }
    setToolTip() {}
    popUpContextMenu() {}
    getBounds() {
      const i = w.trays.indexOf(this), x = w.hiddenIcons ? 1600 : trayLeft() + 32 * (w.trays.length - 1 - i);
      return { x, y: 1032, width: 32, height: 48 };
    }
  }
  class BrowserWindow extends EventEmitter {
    constructor() {
      super();
      w.win = this;
      this.visible = false;
      this.bounds = { x: 0, y: 0, width: 76, height: 36 };
      this.webContents = Object.assign(new EventEmitter(), { send() {}, setWindowOpenHandler() {} });
    }
    setBounds(b) { this.bounds = { ...b }; w.moved.push(b.x); }
    getBounds() { return { ...this.bounds }; }
    getNativeWindowHandle() { return Buffer.alloc(8, 1); }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    isVisible() { return this.visible; }
    setAlwaysOnTop() {}
    loadURL() { queueMicrotask(() => {}); }
    destroy() { this.visible = false; }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1032 };
  const screen = {
    getPrimaryDisplay: () => ({ scaleFactor: 1, workArea: area }),
    getDisplayNearestPoint: () => ({ scaleFactor: 1, workArea: area }),
    getCursorScreenPoint: () => ({ ...w.cursor }),
    screenToDipRect: (_, r) => ({ ...r }),
    dipToScreenRect: (_, r) => ({ ...r }),
  };
  const electron = { BrowserWindow, Tray, screen, nativeImage: { createFromBuffer: () => ({}) } };
  const childProcess = {
    execFile() {},
    spawn() {
      w.child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { end() {} }) });
      return w.child;
    },
  };
  const load = Module._load;
  Module._load = function (request, ...rest) {
    if (request === "electron") return electron;
    if (request === "child_process") return childProcess;
    return load.call(this, request, ...rest);
  };
  delete require.cache[require.resolve("./widgets")];
  try { w.widgets = require("./widgets"); } finally { Module._load = load; }
  return w;
}

const { DEFAULTS, merge } = require("./display");

/** 開一條長條，回傳「時間往前走」的工具。 */
function start(t, options, settings = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  const w = world(options);
  w.saved = [];
  w.strip = w.widgets.createStrip({ url: "", preload: "", onStatus() {}, onClick() {}, onMenu() {}, onSlots() {}, onMoved: (at) => w.saved.push(at), log() {} });
  w.settings = merge(DEFAULTS, settings);
  w.strip.update([], w.settings);
  w.win.webContents.emit("did-finish-load");
  // 每 0.2 秒偵測一次，跟真的小程式一樣。
  w.run = (seconds) => { const seen = []; for (let i = 0; i < seconds * 5; i++) { w.feed(); t.mock.timers.tick(200); seen.push({ x: w.win.bounds.x, y: w.win.bounds.y, visible: w.win.visible, via: w.strip.status().via || "", slots: w.strip.slots.count() }); } return seen; };
  w.set = (next) => { w.settings = merge(w.settings, next); w.strip.update([], w.settings); };
  return w;
}
const distinct = (seen, key) => [...new Set(seen.map((s) => s[key]))];

test("靠左：系統匣多出麥克風圖示，長條一步都不動", (t) => {
  const w = start(t, {});
  const before = w.run(2).at(-1);
  assert.equal(before.x, 4);
  w.mic = 32;
  assert.deepEqual(distinct(w.run(20), "x"), [4]);
});

test("靠右：語音輸入期間只跟著系統匣挪一點，不跳到左邊、不擠按鈕，結束後回原位", (t) => {
  const w = start(t, { apps: 1100 }, { stripSide: "right" }); // 系統匣旁剩 90 像素，剛好放得下 G1
  w.run(2);
  const home = w.win.bounds.x;
  assert.ok(home > 1400);
  w.mic = 32;
  const during = w.run(20);
  assert.ok(during.every((s) => s.visible && s.x > 1300 && s.slots === 0), JSON.stringify(distinct(during, "x")));
  assert.equal(during.at(-1).x, home - 32);
  w.mic = 0;
  assert.equal(w.run(3).at(-1).x, home);
});

test("塞滿時擠開：佔位圖示有上限，長條放好後 60 秒完全不動", (t) => {
  const w = start(t, { apps: 1600 });
  w.run(5);
  const settled = w.run(1).at(-1);
  assert.equal(settled.via, "squeeze");
  const later = w.run(60);
  assert.deepEqual([distinct(later, "x"), distinct(later, "slots"), distinct(later, "visible")], [[settled.x], [settled.slots], [true]]);
  assert.ok(settled.slots <= 4);
});

test("圖示被收進「^」：改蓋在按鈕上，不會一直加佔位圖示、也不會往左爬", (t) => {
  const w = start(t, { apps: 1600, hiddenIcons: true });
  const seen = w.run(90);
  assert.ok(Math.max(...seen.map((s) => s.slots)) <= 3);
  // 跨過每分鐘一次的重放，位置也不能變。
  const end = seen.slice(-400);
  assert.deepEqual([distinct(end, "via"), distinct(end, "x"), distinct(end, "visible")], [["blocked"], [1600 - 4 - 76], [true]]);
});

test("塞滿解除：等 5 秒確定有空位才收掉佔位圖示，中間不閃", (t) => {
  const w = start(t, { apps: 1600 });
  w.run(5);
  w.apps = 400;
  const soon = w.run(4);
  assert.ok(soon.every((s) => s.visible && s.slots > 0));
  const after = w.run(3);
  assert.deepEqual([after.at(-1).slots, after.at(-1).x, after.every((s) => s.visible)], [0, 4, true]);
});

test("塞滿時的其他選項：浮在上方、蓋在按鈕上、收起來", (t) => {
  const w = start(t, { apps: 1600 }, { stripFull: "float" });
  const float = w.run(3).at(-1);
  assert.deepEqual([float.visible, float.via, float.y, float.x], [true, "float", 1032 - 36 - 4, 4]);
  w.set({ stripFull: "cover" });
  assert.equal(w.run(1).at(-1).y, 1032 + 6);
  w.set({ stripFull: "hide" });
  assert.equal(w.run(1).at(-1).visible, false);
});

test("懸浮：不管工作列多滿都看得到；拖到哪就記在哪，拖出螢幕會拉回來", (t) => {
  const w = start(t, { apps: 1600 }, { stripSide: "float" });
  const first = w.run(3).at(-1);
  assert.deepEqual([first.visible, first.via, first.slots, first.x, first.y], [true, "floating", 0, 8, 1032 - 36 - 8]);
  w.cursor = { x: 20, y: 1000 };
  w.strip.drag(true);
  w.cursor = { x: 620, y: 500 };
  t.mock.timers.tick(100);
  w.run(1); // 拖動中偵測結果不能把它拉回去
  assert.equal(w.win.bounds.x, 608);
  w.strip.drag(false);
  assert.deepEqual(w.saved, [{ x: 608, y: 488 }]);
  w.set({ floatAt: { x: 9000, y: 9000 } });
  const back = w.run(1).at(-1);
  assert.deepEqual([back.x, back.y], [1920 - 76, 1032 - 36]);
});
