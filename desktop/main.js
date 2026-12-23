// Windows 桌面版：系統匣圖示 + 工作列長條 + 小面板。畫面與瀏覽器版共用（由本機伺服器提供）。
"use strict";
const { app, BrowserWindow, Menu, shell, screen, dialog, ipcMain, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const { createService, startServer, PORT, SITE } = require("./server");
const { createDiag } = require("./diag");
const trayIcon = require("./trayicon");
const display = require("./display");
const { createTrays, createStrip, iconPins, iconOptions } = require("./widgets");

const diag = createDiag(app.getPath("userData"));
let exitReason = "系統或其他程式要求結束";

const asset = (name) => path.join(__dirname, "assets", name);
const webDir = app.isPackaged ? path.join(process.resourcesPath, "web") : path.join(__dirname, "..", "web");
const POPUP = `http://127.0.0.1:${PORT}/?view=popup`;
const WIDTH = 400;
let win = null, service = null, quitting = false, pinned = false, hiddenAt = 0, lastVendor = "";

// ---------- 顯示設定（系統匣、長條、面板共用），存在使用者資料夾 ----------
const settingsFile = () => path.join(app.getPath("userData"), "tray-settings.json");
let settings = { ...display.DEFAULTS };
let lastData = null, pins = { supported: false, total: 0, hidden: 0 }, news = null, updateInfo = { text: "", ready: "", loading: false, busy: false, failed: "", next: null, wanted: false };
function loadSettings() { try { settings = display.load(JSON.parse(fs.readFileSync(settingsFile(), "utf8"))); } catch { /* 第一次執行還沒有這個檔 */ } }
function saveSettings() { try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch (error) { logError("settings", error); } }

const trays = createTrays({
  fallback: asset("icon.ico"), onMenu: () => menu(), onError: (error) => logError("tray", error),
  // 面板開著時點同一家的圖示＝收起；失焦已經把它收起，這一下不要又打開。點別家＝換看那一家。
  onClick: (vendor) => togglePanel(vendor),
  // 使用者以前就把圖示固定在工作列的話，拆出來的另外兩顆也跟著固定。
  onCreated: () => setTimeout(() => refreshPins("inherit"), 4000),
});
const strip = createStrip({ url: `http://127.0.0.1:${PORT}/strip.html`, preload: path.join(__dirname, "preload.js"), onStatus: () => pushState(), onClick: () => togglePanel("", strip.bounds()), onMenu: () => menu(),
  onMoved: (at) => { settings = display.merge(settings, { floatAt: at }); saveSettings(); },
  // 有些 Windows 版本每顆圖示各記一筆：原本就固定顯示的話，佔位圖示也要跟著固定才擠得開。
  onSlots: () => { for (const ms of [700, 4000]) setTimeout(() => refreshPins("inherit"), ms); }, log: (...text) => diag.log(...text) });

// 勾了哪幾家就有哪幾顆，可以全關（這時從長條或開始功能表開面板）。
const trayRows = () => display.rows(lastData, settings.primary).filter((row) => settings.icons[row.vendor]);
function refreshWidgets() {
  trays.update(trayRows().reverse(), settings); // Windows 把後加的圖示放在左邊，倒著建立才會由左到右是 Claude、Codex、Antigravity
  strip.update(display.rows(lastData, settings.primary), settings);
  pushState();
}
async function refreshPins(action = "icons") {
  pins = await iconPins(action);
  trays.setIconSize(pins.iconSize);
  pushState();
}

// 面板要的全部狀態。圖示預覽就是真正放進系統匣的那幾張圖。
const state = () => ({
  settings, portable: display.PORTABLE, segments: display.segments(settings), version: app.getVersion(), news, notes: readNews()?.items || [], pins, strip: strip.status(), update: updateInfo, autoStart: autoStart(),
  icons: trayRows().map((row) => ({ vendor: row.vendor, url: `data:image/png;base64,${trayIcon.png(16, row, iconOptions(settings)).toString("base64")}` })),
});
function pushState() { if (win && !win.webContents.isLoading()) win.webContents.send("aiq:state", state()); }

const ACTIONS = {
  pinIcons: () => refreshPins("pin"),
  autoStart: (on) => app.setLoginItemSettings({ openAtLogin: Boolean(on), args: ["--hidden"] }),
  checkUpdate: () => checkUpdate(false, true),
  // 還在下載就先記下來，下載好直接安裝。
  installUpdate: () => (updateInfo.ready ? installUpdate() : updateInfo.next && setUpdate(updateInfo.text, { busy: updateInfo.busy, loading: updateInfo.loading, wanted: true })),
  retryUpdate: () => { updateInfo.failed = ""; updateInfo.ready ? installUpdate() : checkUpdate(false, true); },
  openInstaller: () => shell.openExternal(`${SITE}/desktop/AI-Quota-Setup.exe`),
  restart: () => restart("從面板按重新啟動"),
  quit: () => quit("從面板按結束"),
  newsSeen: () => { news = null; settings.seenVersion = app.getVersion(); saveSettings(); },
};
ipcMain.handle("aiq:getState", (event) => { if (!fromPanel(event)) return null; refreshPins(); return state(); });
ipcMain.handle("aiq:set", (event, next) => {
  if (!fromPanel(event)) return null;
  const every = settings.every;
  settings = display.merge(settings, { ...next, rev: undefined, floatAt: undefined, seenVersion: undefined, openedVersion: undefined, installing: undefined });
  saveSettings();
  if (settings.every !== every) schedule();
  refreshWidgets();
  return state();
});
// 設定匯出／匯入的存檔、開檔視窗。開著的時候面板不能因為失焦而收起。
let choosing = false;
ipcMain.handle("aiq:file", async (event, op, text) => {
  if (!fromPanel(event)) return null;
  choosing = true;
  const filters = [{ name: "AI 額度設定", extensions: ["json"] }];
  try {
    if (op === "save" && typeof text === "string") {
      const { filePath } = await dialog.showSaveDialog(win, { title: "匯出設定", defaultPath: path.join(app.getPath("documents"), "AI額度設定.json"), filters });
      if (!filePath) return { done: false };
      fs.writeFileSync(filePath, text);
      return { done: true };
    }
    if (op === "open") {
      const { filePaths } = await dialog.showOpenDialog(win, { title: "匯入設定", properties: ["openFile"], filters });
      if (!filePaths?.[0]) return { done: false };
      if (fs.statSync(filePaths[0]).size > 100e3) return { done: false, error: "這個檔案太大，不像設定檔" };
      return { done: true, text: fs.readFileSync(filePaths[0], "utf8") };
    }
    return null;
  } catch (error) {
    logError("file", error);
    return { done: false, error: error.message };
  } finally { choosing = false; win?.show(); }
});
ipcMain.handle("aiq:act", async (event, name, value) => {
  if (!fromPanel(event) || !Object.hasOwn(ACTIONS, name)) return null;
  await ACTIONS[name](value);
  return state();
});
ipcMain.on("aiq:stripAct", (event, action, vendor) => {
  if (!strip.owns(event.sender)) return;
  if (action === "dragStart" || action === "dragEnd") strip.drag(action === "dragStart");
  else if (action === "cycle" && settings.stripCycle && !settings.stripMix) {
    const next = (trayIcon.VENDORS.indexOf(settings.stripVendor) + 1) % trayIcon.VENDORS.length;
    settings = display.merge(settings, { stripVendor: trayIcon.VENDORS[next] });
    saveSettings();
    refreshWidgets();
  } else if (action === "menu") menu().popup({ window: strip.window() });
  else if (action === "panel") togglePanel(trayIcon.VENDORS.includes(vendor) ? vendor : "", strip.bounds());
});

// 每讀完一家就來一次：圖示、長條、開著的面板一起換上新數字。
function showInTray(data) {
  lastData = data;
  if (win && !win.webContents.isLoading()) win.webContents.send("aiq:quota", data);
  refreshWidgets();
}

let pollTimer = 0;
function schedule() { clearInterval(pollTimer); pollTimer = setInterval(() => service.quota(true), settings.every * 60e3); }

// 預設靠右下角（系統匣旁）；從工作列長條點開時，對齊長條的中央。
function placePanel(anchor) {
  const area = (anchor ? screen.getDisplayMatching(anchor) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
  const { height } = win.getBounds();
  const right = area.x + area.width - WIDTH - 10;
  const x = anchor ? Math.max(area.x + 10, Math.min(right, Math.round(anchor.x + anchor.width / 2 - WIDTH / 2))) : right;
  win.setBounds({ x, y: area.y + area.height - height - 10, width: WIDTH, height });
}
function togglePanel(vendor = "", anchor) {
  const same = vendor === lastVendor;
  if (same && win?.isVisible()) return win.hide();
  if (same && Date.now() - hiddenAt < 400) return;
  openPanel(vendor, anchor);
}
// 面板大小跟著內容：右下角留在原位。extra 是左邊滑出的顯示設定要多佔的寬度。
let panelSet = null; // 上次要求的位置大小：螢幕縮放下讀回來會差 1 像素，拿讀回來的值算邊會越飄越遠
function fitPanel(wanted, extra) {
  if (!win || !Number.isFinite(wanted)) return;
  const now = win.getBounds();
  const bounds = panelSet && ["x", "y", "width", "height"].every((key) => Math.abs(panelSet[key] - now[key]) <= 2) ? panelSet : now;
  const area = screen.getDisplayMatching(bounds).workArea;
  const width = WIDTH + Math.min(320, Math.max(0, Math.round(extra) || 0));
  const height = Math.min(Math.max(200, Math.round(wanted)), area.height - 20);
  if (height === bounds.height && width === bounds.width) return;
  const x = Math.max(area.x, bounds.x + bounds.width - width);
  const y = Math.max(area.y + 10, Math.min(bounds.y + bounds.height - height, area.y + area.height - height - 10));
  panelSet = { x, y, width, height };
  win.setBounds(panelSet);
}
const fromPanel = (event) => win && event.sender === win.webContents;
ipcMain.on("aiq:resize", (event, height, extra) => fromPanel(event) && fitPanel(height, extra));
ipcMain.on("aiq:hide", (event) => fromPanel(event) && win.hide());
ipcMain.on("aiq:pin", (event, value) => { if (fromPanel(event)) pinned = Boolean(value); });
function openPanel(vendor = "", anchor) {
  lastVendor = vendor;
  diag.log("面板打開", vendor || (anchor ? "從長條" : "一般"));
  if (Date.now() - checkedAt > 10 * 60e3) checkUpdate(false);
  if (!win) {
    win = new BrowserWindow({
      width: WIDTH, height: Math.min(640, screen.getPrimaryDisplay().workArea.height - 20), show: false, title: "AI 額度", icon: asset("icon.ico"),
      frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
      webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    // 點到別的地方就收起（按了圖釘則留著）。
    win.on("blur", () => { if (!pinned && !choosing && !process.env.AIQ_CAPTURE) { hiddenAt = Date.now(); diag.log("面板收起", "點到別的地方"); win.hide(); } });
    win.loadURL(POPUP);
    // 關閉或最小化＝收進系統匣；要結束用匣圖示的「結束」。
    win.on("close", (event) => { if (!quitting) { event.preventDefault(); win.hide(); } });
    win.on("minimize", () => win.hide());
    win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
    win.once("ready-to-show", () => { placePanel(anchor); win.show(); win.focus(); win.webContents.send("aiq:focus", lastVendor); });
    return;
  }
  placePanel(anchor);
  win.show();
  win.focus();
  win.webContents.send("aiq:focus", vendor);
  refreshPins();
}

function menu() {
  return Menu.buildFromTemplate([
    { label: "開啟面板", click: () => openPanel() },
    { label: "在瀏覽器開啟", click: () => shell.openExternal(`http://127.0.0.1:${PORT}/`) },
    { label: "重新整理", click: () => { service.quota(true); win?.webContents.reload(); } },
    { label: "關閉工作列長條", visible: settings.strip !== "off", click: () => { settings = display.merge(settings, { strip: "off" }); saveSettings(); refreshWidgets(); } },
    { type: "separator" },
    { label: "開機時自動啟動", type: "checkbox", checked: autoStart(), click: (item) => { ACTIONS.autoStart(item.checked); pushState(); } },
    { label: "檢查更新", click: () => checkUpdate(true) },
    { label: `版本 ${app.getVersion()}`, enabled: false },
    { type: "separator" },
    { label: "故障記錄（平常不用開）", type: "checkbox", checked: diag.enabled(), click: (item) => { diag.setEnabled(item.checked); if (item.checked) { diag.log("執行狀態", runInfo()); logLauncher(); } } },
    { label: "打開故障記錄檔位置", visible: diag.enabled(), click: () => shell.showItemInFolder(diag.file) },
    { type: "separator" },
    { label: "重新啟動", click: () => restart("從選單按重新啟動") },
    { label: "結束", click: () => quit("從選單按結束") },
  ]);
}

function quit(reason) { exitReason = reason; quitting = true; app.quit(); }
function restart(reason) { app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--hidden" && a !== "--updated") }); quit(reason); }

const autoStart = () => app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
const runInfo = () => `版本 ${app.getVersion()} pid=${process.pid} 參數=${process.argv.slice(1).join(" ") || "無"} 開機自動啟動=${autoStart() ? "開" : "關"}`;
// 記下是誰開的：曾經從別的工具裡啟動，那個工具更新時把它一起帶走。
function logLauncher() {
  if (!diag.enabled()) return;
  require("child_process").execFile("tasklist", ["/FI", `PID eq ${process.ppid}`, "/FO", "CSV", "/NH"], { windowsHide: true },
    (error, out) => diag.log("由誰啟動", error ? "查不到" : /^"([^"]+)"/.exec(out)?.[1] || "啟動它的程式已經結束"));
}
// 只在勾選故障記錄時才會真的寫：心跳、睡眠喚醒、畫面或子程序當掉。
function watchHealth() {
  const { powerMonitor } = require("electron");
  diag.begin(runInfo());
  logLauncher();
  setInterval(diag.beat, 60e3);
  for (const [name, label] of [["suspend", "電腦睡眠"], ["resume", "電腦喚醒"], ["lock-screen", "鎖定畫面"], ["unlock-screen", "解除鎖定"]]) powerMonitor.on(name, () => { diag.log(label); diag.beat(); });
  app.on("render-process-gone", (event, contents, details) => diag.log("畫面程序結束", `${details.reason} ${details.exitCode}`));
  app.on("child-process-gone", (event, details) => diag.log("子程序結束", `${details.type} ${details.reason} ${details.exitCode}`));
}

// 程式更新：啟動時、每小時、打開面板時（距上次超過 10 分鐘）、電腦喚醒時檢查。
// dialogs＝從右鍵選單按的，結果用對話框回報；asked＝使用者自己按的（面板或選單）。面板上的狀態文字一律會更新。
let checkedAt = 0, stall = 0;
function installUpdate() {
  if (!updateInfo.ready) return;
  settings.installing = updateInfo.ready; // 下次開起來版本沒變，就知道沒裝成功
  saveSettings();
  exitReason = "安裝更新";
  quitting = true;
  require("electron-updater").autoUpdater.quitAndInstall();
}
function setUpdate(text, more = {}) { updateInfo = { text, ready: "", loading: false, busy: false, failed: updateInfo.failed, next: updateInfo.next, wanted: updateInfo.wanted, ...more }; pushState(); }
// 版本資訊檔裡的更新說明（每行一條）：下載或安裝之前就能先看。
const noteLines = (text) => String(typeof text === "string" ? text : "").replace(/<[^>]+>/g, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => l.replace(/^-\s*/, ""));
// 檢查或下載一直沒有動靜就放棄這一次並說清楚，不能永遠停在「檢查中」「下載中」。
function watchStall(ms, text, cancel) { clearTimeout(stall); stall = setTimeout(() => { diag.log("更新停住", text); cancel?.(); setUpdate(text); }, ms); }
function checkUpdate(dialogs, asked = dialogs) {
  if (!app.isPackaged) { setUpdate("開發模式不檢查更新"); return dialogs && dialog.showMessageBox({ message: updateInfo.text }); }
  if (updateInfo.busy) return dialogs && dialog.showMessageBox({ message: updateInfo.text });
  if (updateInfo.ready && !asked) return;
  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoInstallOnAppQuit = false; // 只有按了安裝才換版本
  let token = null;
  checkedAt = Date.now();
  autoUpdater.removeAllListeners();
  setUpdate("檢查中…", { busy: true });
  watchStall(60e3, "檢查更新沒有回應，稍後會再試");
  const settle = (text, more) => { clearTimeout(stall); setUpdate(text, more); };
  const loading = (text) => { setUpdate(text, { busy: true, loading: true }); watchStall(180e3, "下載停住了，稍後會自動再試", () => token?.cancel()); };
  autoUpdater.on("update-not-available", () => { settle(`已是最新版本（${display.clockText(Date.now(), settings.clock)} 檢查）`, { failed: "", next: null, wanted: false }); if (dialogs) dialog.showMessageBox({ message: `已是最新版本（${app.getVersion()}）` }); });
  autoUpdater.on("update-available", (info) => { updateInfo.next = { version: info.version, notes: noteLines(info.releaseNotes) }; loading(`找到新版本 ${info.version}，下載中…`); if (dialogs) dialog.showMessageBox({ message: `找到新版本 ${info.version}`, detail: "正在下載，下載好會再跳出通知。" }); });
  autoUpdater.on("download-progress", (p) => loading(`正在下載新版本 ${Math.round(p.percent)}%`));
  autoUpdater.on("error", (error) => { diag.log("檢查更新失敗", error.message); settle("檢查更新失敗，稍後會再試"); if (dialogs) dialog.showMessageBox({ type: "warning", message: "檢查更新失敗", detail: error.message }); });
  autoUpdater.on("update-downloaded", async (info) => {
    diag.log("新版本已下載", info.version);
    settle(`${info.version} 已下載，按「立即更新」就會換上`, { ready: info.version });
    if (updateInfo.wanted) return installUpdate();
    const detail = noteLines(info.releaseNotes).map((l) => `• ${l}`).join("\n").slice(0, 900);
    const answer = await dialog.showMessageBox({ message: `AI 額度 ${info.version} 已下載`, detail, buttons: ["立即更新", "稍後"], defaultId: 0, cancelId: 1 });
    if (answer.response === 0) installUpdate();
  });
  autoUpdater.checkForUpdates().then((result) => { token = result?.cancellationToken; result?.downloadPromise?.catch(() => {}); }).catch(() => {});
}
const older = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
// 更新後第一次開啟：在面板最上面列出這版改了什麼，按「知道了」才收起。
function readNews() {
  try { return { version: app.getVersion(), items: fs.readFileSync(path.join(__dirname, "release-notes.md"), "utf8").split(/\r?\n/).filter((l) => l.startsWith("- ")).map((l) => l.slice(2)) }; }
  catch { return null; }
}

// 任何沒接住的錯誤都記到使用者資料夾的 error.log，不再默默失敗。
function logError(where, error) {
  diag.log("程式錯誤", `${where}: ${error?.message || error}`);
  try { fs.appendFileSync(path.join(app.getPath("userData"), "error.log"), `${new Date().toISOString()} ${where}: ${error?.stack || error}
`); } catch {}
}
// 開啟與結束都記一筆：程式「自己不見」時，有「開啟」沒有「結束」就代表是被外部關掉的。
function logLife(event) {
  try { fs.appendFileSync(path.join(app.getPath("userData"), "app.log"), `${new Date().toISOString()} ${event}
`); } catch {}
}
process.on("uncaughtException", (error) => logError("uncaught", error));
process.on("unhandledRejection", (error) => logError("rejection", error));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { diag.log("又點了一次啟動", "已經在執行，打開面板"); openPanel(); });
  app.on("window-all-closed", () => {});
  app.on("before-quit", () => { quitting = true; strip.close(); logLife(`quit ${exitReason}`); diag.end(exitReason); });
  app.whenReady().then(async () => {
    app.setAppUserModelId("app.aiquota.desktop");
    const firstInstall = !fs.existsSync(path.join(app.getPath("userData"), "app.log"));
    logLife(`start ${app.getVersion()}`);
    watchHealth();
    loadSettings();
    // 第一次安裝不用看更新說明；更新後說明會一直留在面板上，直到按「知道了」。
    const updated = !firstInstall && settings.openedVersion !== app.getVersion();
    if (firstInstall) settings.seenVersion = app.getVersion();
    if (settings.seenVersion !== app.getVersion()) news = readNews();
    if (settings.installing && older(app.getVersion(), settings.installing)) updateInfo.failed = settings.installing;
    settings.installing = "";
    settings.openedVersion = app.getVersion();
    saveSettings();
    service = createService(app.getPath("userData"), showInTray, { safeStorage, openExternal: (url) => shell.openExternal(url), diag: diag.log });
    try { await startServer(service, webDir); }
    catch (error) {
      dialog.showErrorBox("AI 額度無法啟動", `本機連接埠 ${PORT} 被占用。\n${error.message}`);
      exitReason = "本機連接埠被占用";
      return app.quit();
    }
    await refreshPins(); // 先問到圖示該畫多大
    screen.on("display-metrics-changed", async () => { await refreshPins(); refreshWidgets(); });
    refreshWidgets();
    // 剛更新完：就算是開機自動啟動也把面板打開一次，讓人看得到換了什麼。
    if (updated || !process.argv.includes("--hidden")) openPanel();
    checkUpdate(false);
    await service.quota(false);
    schedule();
    // 長時間開著也會收到更新：每小時再查一次（選「稍後」就不裝，之後在面板按「立即更新」）。電腦睡著時計時會停，所以喚醒後補查。
    setInterval(() => checkUpdate(false), 3600e3);
    require("electron").powerMonitor.on("resume", () => setTimeout(() => { service.quota(true); if (Date.now() - checkedAt > 10 * 60e3) checkUpdate(false); }, 15e3));
    // 截圖模式（做教學用）：畫面讀完後存圖。
    if (process.env.AIQ_CAPTURE) {
      openPanel();
      setTimeout(async () => {
        fs.writeFileSync(process.env.AIQ_CAPTURE, (await win.webContents.capturePage()).toPNG());
        console.log("captured", process.env.AIQ_CAPTURE, trays.list.map((t) => t.getBounds()));
      }, 6000);
    }
  });
}
