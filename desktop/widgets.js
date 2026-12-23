// 工作列上的兩種東西：系統匣圖示（勾了哪幾家就有哪幾顆，可以全關）與長條小視窗。畫什麼由 trayicon.js／web/strip.js 決定，放哪裡由 display.js 計算。
"use strict";
const path = require("path");
const { spawn, execFile } = require("child_process");
const { BrowserWindow, Tray, nativeImage, screen } = require("electron");
const trayIcon = require("./trayicon");
const { placeStrip, forceStrip, slotSpot, segments, stripWidth, tooltip } = require("./display");

// 偵測程式不能從壓縮檔裡執行，打包時放在旁邊的 app.asar.unpacked。
const HELPER = path.join(__dirname, "native", "taskbar.exe").replace(/app\.asar(?=[\\/])/, "app.asar.unpacked");

const iconOptions = (s) => ({ content: s.content, logoBg: s.logoBg, brandBg: s.content === "week" ? s.weekBg : s.fillBg, frame: s.frame, percent: s.percent });

/** 系統匣圖示。建立的順序固定，Windows 才記得每一顆的位置與是否固定顯示。 */
function createTrays({ fallback, onClick, onMenu, onError, onCreated }) {
  const trays = [];
  let rows = [], iconSize = 16;
  // 依工作列圖示的真實像素大小畫一張，Windows 就不用再縮放，數字才不會糊。
  function image(row, settings) {
    return nativeImage.createFromBuffer(trayIcon.png(iconSize, row, iconOptions(settings)), { scaleFactor: 1 });
  }
  function add(row, settings) {
    const index = trays.length;
    let tray;
    try { tray = new Tray(image(row, settings)); }
    catch (error) { onError(error); tray = new Tray(fallback); } // 畫圖失敗也不能讓程式變成看不見的殭屍
    tray.on("click", () => onClick(rows[index]?.vendor));
    tray.on("right-click", () => tray.popUpContextMenu(onMenu()));
    trays.push(tray);
  }
  return {
    /** list：這次要顯示的每一列（零到三列）。 */
    update(list, settings) {
      rows = list;
      while (trays.length > list.length) trays.pop().destroy();
      const before = trays.length;
      list.forEach((row, i) => {
        if (i >= trays.length) add(row, settings);
        else trays[i].setImage(image(row, settings));
        trays[i].setToolTip(tooltip(row, settings));
      });
      if (trays.length > before) onCreated?.();
    },
    setIconSize(size) { if (size >= 16 && size <= 64) iconSize = size; },
    list: trays,
  };
}

/**
 * 佔位圖示：幾顆透明的系統匣圖示，讓 Windows 自己把工作列按鈕往左擠，長條再貼在上面。
 * 不給固定編號，才會共用這支程式原本那筆「固定顯示」設定，不留新紀錄。
 */
function createSlots({ onClick, onMenu, onCreated }) {
  const list = [];
  const blank = nativeImage.createFromBuffer(Buffer.alloc(16 * 16 * 4), { width: 16, height: 16 });
  return {
    resize(count) {
      if (count > list.length) onCreated?.();
      while (list.length > count) list.pop().destroy();
      while (list.length < count) {
        const tray = new Tray(blank);
        tray.setToolTip("AI 額度：長條的位置");
        tray.on("click", onClick);
        tray.on("right-click", () => tray.popUpContextMenu(onMenu()));
        list.push(tray);
      }
    },
    count: () => list.length,
    boxes: () => list.map((t) => screen.dipToScreenRect(null, t.getBounds())),
  };
}

/** 工作列長條：貼在工作列空位上的小視窗。Windows 11 沒有開放把東西放進工作列，所以是蓋在上面、隨空位移動。 */
function createStrip({ url, preload, onStatus, onClick, onMenu, onSlots, log }) {
  const slots = createSlots({ onClick, onMenu, onCreated: onSlots });
  let fullSince = 0, slotsAt = 0, rebuiltAt = 0, timer = 0;
  // 整組重放：新加的圖示都排在最左邊，全部重放才會相連（中間可能已經插進別的程式的圖示）。
  const putSlots = (count) => { slots.resize(0); slots.resize(count); slotsAt = Date.now(); };
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(place, ms); timer.unref?.(); };
  // 工作列塞滿時要放哪裡。佔位圖示只在真的不夠時才放，而且連續 1.2 秒都不夠才動，免得開關視窗時一直跳。
  function whenFull(noSpace, need, scale) {
    const how = wanted.stripFull, now = Date.now();
    if (how === "hide") return noSpace;
    if (how !== "squeeze") return { ...forceStrip(probe, need, how, scale), via: how };
    fullSince ||= now;
    if (!slots.count()) {
      if (now - fullSince < 1200) { later(1300 - (now - fullSince)); return noSpace; }
      putSlots(Math.max(2, Math.ceil(need / 29)));
      later(400);
      return noSpace;
    }
    const spot = slotSpot(slots.boxes(), probe, need, scale);
    if (spot?.short && slots.count() < 14 && now - slotsAt > 800) putSlots(slots.count() + Math.max(1, Math.ceil(spot.short / (32 * scale))));
    else if (!spot && now - slotsAt > 1500 && now - rebuiltAt > 60000) { putSlots(slots.count()); rebuiltAt = now; }
    if (spot && !spot.short) return { ...spot, via: "squeeze" };
    later(500);
    // 等 Windows 排好；3 秒還不行（圖示被收進「^」或被拖開）就先蓋在按鈕上。
    return now - slotsAt < 3000 ? noSpace : { ...forceStrip(probe, need, "cover", scale), via: "blocked" };
  }
  let win = null, helper = null, probe = null, wanted = null, parts = [], spotNow = "", ready = false, payload = null, status = { hide: "off" }, restarts = 0;

  function report(next) {
    if (JSON.stringify(next) === JSON.stringify(status)) return;
    status = next;
    onStatus(status);
  }
  function place() {
    if (!win || !wanted) return;
    const scale = screen.getPrimaryDisplay().scaleFactor;
    const need = stripWidth(parts);
    let spot = placeStrip(probe, need, wanted.stripSide, scale);
    if (wanted.stripFull !== "squeeze" && slots.count()) slots.resize(0);
    // 已經擠開時，要多出 40 像素才把佔位圖示收掉，避免一收又不夠。
    const roomy = !spot.hide && (!slots.count() || !placeStrip(probe, need + 40, wanted.stripSide, scale).hide);
    if (roomy) { fullSince = 0; slots.resize(0); }
    else if (!spot.hide || spot.hide === "noSpace") spot = whenFull({ hide: "noSpace", need, room: spot.room || 0 }, need, scale);
    const via = spot.via;
    delete spot.via;
    if (spot.hide) { win.hide(); return report(probe ? spot : { hide: "starting" }); }
    if (JSON.stringify(spot) !== spotNow) { spotNow = JSON.stringify(spot); win.setBounds(screen.screenToDipRect(null, spot)); }
    if (!ready) return; // 內容還沒畫好，先不要出現空殼
    if (!win.isVisible()) win.showInactive();
    report(via ? { shown: true, via } : { shown: true });
  }
  function startHelper() {
    const handle = win.getNativeWindowHandle();
    const id = handle.length >= 8 ? handle.readBigUInt64LE() : BigInt(handle.readUInt32LE());
    const child = spawn(HELPER, ["watch", String(id)], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    helper = child;
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) { try { probe = JSON.parse(line); restarts = 0; } catch { /* 不完整的行略過 */ } }
      place();
    });
    const ended = (why) => {
      if (helper !== child) return;
      helper = null; probe = null;
      log("工作列偵測程式結束", why);
      win?.hide();
      report({ hide: "helper" });
      if (++restarts <= 5) setTimeout(() => { if (win && !helper) startHelper(); }, 5000).unref?.();
    };
    child.on("error", (error) => ended(error.message));
    child.on("exit", (code) => ended(`代碼 ${code}`));
    child.stdin.on("error", () => {});
  }
  function open() {
    win = new BrowserWindow({
      width: 76, height: 36, show: false, title: "AI 額度 工作列長條", type: "toolbar",
      // 不用透明視窗：瀏覽器核心會把透明視窗撐到至少 64 像素高，多出來的部分會擋到旁邊。圓角由 Windows 11 處理。
      frame: false, backgroundColor: "#161a1e", resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
      skipTaskbar: true, focusable: false, alwaysOnTop: true, hasShadow: false,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setAlwaysOnTop(true, "screen-saver");
    win.webContents.on("did-finish-load", () => { ready = true; send(); place(); });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.on("closed", () => { win = null; });
    win.loadURL(url);
    startHelper();
  }
  function close() {
    clearTimeout(timer);
    slots.resize(0);
    fullSince = 0;
    const child = helper;
    helper = null; probe = null; restarts = 0;
    child?.stdin.end(); // 關掉標準輸入，它就自己結束
    win?.destroy();
    win = null;
    spotNow = "";
    ready = false;
    report({ hide: "off" });
  }
  const send = () => { if (win && payload && ready) win.webContents.send("aiq:strip", payload); };
  return {
    update(rows, settings) {
      wanted = settings;
      parts = segments(settings);
      payload = { rows, settings, segments: parts };
      if (settings.strip === "off") { if (win) close(); return; }
      if (!win) open();
      send();
      place();
    },
    owns: (contents) => Boolean(win) && contents === win.webContents,
    bounds: () => win?.getBounds(),
    status: () => status,
    window: () => win,
    slots,
    close,
  };
}

/** 圖示是否被 Windows 收進「^」。action：icons＝只看、pin＝全部固定顯示、inherit＝使用者固定過其中一顆才跟著固定。 */
function iconPins(action, exe = process.execPath) {
  return new Promise((resolve) => execFile(HELPER, [action, exe], { windowsHide: true, timeout: 8000 }, (error, out) => {
    try { const { total, shown, icon } = JSON.parse(out); resolve({ supported: total >= 0, total, hidden: Math.max(0, total - shown), iconSize: icon }); }
    catch { resolve({ supported: false, total: 0, hidden: 0 }); }
  }));
}

module.exports = { createTrays, createStrip, iconPins, iconOptions, HELPER };
