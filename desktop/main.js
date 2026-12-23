// Windows 桌面版：系統匣圖示 + 小面板。畫面與瀏覽器版共用（由本機伺服器提供）。
"use strict";
const { app, BrowserWindow, Tray, Menu, shell, screen, nativeImage, dialog, ipcMain, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const { createService, startServer, PORT } = require("./server");
const { createDiag } = require("./diag");
const trayIcon = require("./trayicon");

const diag = createDiag(app.getPath("userData"));
let exitReason = "系統或其他程式要求結束";

const asset = (name) => path.join(__dirname, "assets", name);
const webDir = app.isPackaged ? path.join(process.resourcesPath, "web") : path.join(__dirname, "..", "web");
const POPUP = `http://127.0.0.1:${PORT}/?view=popup`;
const WIDTH = 400;
let tray = null, win = null, service = null, quitting = false, pinned = false, hiddenAt = 0;

const percent = (c) => (c.used === null ? "–" : Math.round(c.used) + "%");
const VENDOR_ORDER = ["claude", "codex", "antigravity"];

// 系統匣圖示：三根長條（Claude／Codex／Antigravity），高度與顏色隨用量變化；各種螢幕縮放都附上對應大小。
// 系統匣圖示設定（小圖放上緣／下緣、大小），存在使用者資料夾。
const trayFile = () => path.join(app.getPath("userData"), "tray-settings.json");
const MODES = ["bars", "focus", "dual", "app"], FOCUS_VENDORS = ["auto", ...VENDOR_ORDER], POSITIONS = ["off", "top", "bottom"], SIZES = Object.keys(trayIcon.LOGO_SIZES);
let traySettings = { ...trayIcon.DEFAULTS, dualVendors: [] };
let lastUsed = [null, null, null];
// 把一份設定裡合法的欄位挑出來放進 traySettings（讀檔與面板送來的都走這裡，不合法的一律忽略）。
function applyTrayFields(next) {
  if (MODES.includes(next?.mode)) traySettings.mode = next.mode;
  if (POSITIONS.includes(next?.logoPosition)) traySettings.logoPosition = next.logoPosition;
  if (SIZES.includes(next?.logoSize)) traySettings.logoSize = next.logoSize;
  if (FOCUS_VENDORS.includes(next?.focusVendor)) traySettings.focusVendor = next.focusVendor;
  if (Array.isArray(next?.dualVendors)) {
    const two = [...new Set(next.dualVendors.filter((v) => VENDOR_ORDER.includes(v)))];
    traySettings.dualVendors = two.length === 2 ? two : []; // 不是剛好兩家＝自動挑最吃緊的兩家
  }
}
function loadTraySettings() {
  try { applyTrayFields(JSON.parse(fs.readFileSync(trayFile(), "utf8"))); } catch {}
}
// 工作列是淺色還是深色（決定數字用什麼顏色）：讀 Windows 的個人化設定。
function taskbarIsLight() {
  try {
    const out = require("child_process").execFileSync("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", "/v", "SystemUsesLightTheme"], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    return /0x1\s*$/m.test(out);
  } catch { return false; }
}
function trayImage(usedList) {
  // 選了「只顯示應用圖示」：固定的程式圖示。沒有數據時不改用別的圖，而是畫成空的長條，表示還沒連線。
  if (traySettings.mode === "app") return nativeImage.createFromPath(asset("icon.ico"));
  const options = { ...traySettings, lightTaskbar: taskbarIsLight() };
  const image = nativeImage.createFromBuffer(trayIcon.png(16, usedList, options), { scaleFactor: 1 });
  for (const scale of [1.25, 1.5, 1.75, 2]) image.addRepresentation({ scaleFactor: scale, buffer: trayIcon.png(Math.round(16 * scale), usedList, options) });
  return image;
}
ipcMain.handle("aiq:getTray", () => traySettings);
ipcMain.handle("aiq:setTray", (event, next) => {
  if (!win || event.sender !== win.webContents) return traySettings;
  applyTrayFields(next);
  try { fs.writeFileSync(trayFile(), JSON.stringify(traySettings)); } catch {}
  tray?.setImage(trayImage(lastUsed));
  return traySettings;
});

function showInTray(data) {
  if (!tray) return;
  const lines = [];
  const used = {};
  for (const a of data.accounts) {
    if (a.vendor in used) continue;
    const label = { claude: "Claude", codex: "Codex", antigravity: "Antigravity" }[a.vendor];
    lines.push(a.fetchedAt ? `${label}  5h ${percent(a.short)}  週 ${percent(a.long)}` : `${label}  ${a.error ? "讀取失敗" : "–"}`);
    const values = [a.short.used, a.long.used].filter((v) => typeof v === "number");
    used[a.vendor] = a.fetchedAt && values.length ? Math.max(...values) : null;
  }
  // Windows 的系統匣提示最多約 127 個字。
  tray.setToolTip(["AI 額度（已用）", ...lines].join("\n").slice(0, 127));
  lastUsed = VENDOR_ORDER.map((v) => used[v] ?? null);
  tray.setImage(trayImage(lastUsed));
}

function placeNearTray() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const { height } = win.getBounds();
  win.setBounds({ x: area.x + area.width - WIDTH - 10, y: area.y + area.height - height - 10, width: WIDTH, height });
}
// 內容變高變矮時，底邊留在原位。
function fitHeight(wanted) {
  if (!win || !Number.isFinite(wanted)) return;
  const bounds = win.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const height = Math.max(160, Math.min(Math.round(wanted), area.height - 20));
  if (height === bounds.height) return;
  const y = Math.max(area.y + 10, Math.min(bounds.y + bounds.height - height, area.y + area.height - height - 10));
  win.setBounds({ x: bounds.x, y, width: WIDTH, height });
}
const fromPanel = (event) => win && event.sender === win.webContents;
ipcMain.on("aiq:resize", (event, height) => fromPanel(event) && fitHeight(height));
ipcMain.on("aiq:hide", (event) => fromPanel(event) && win.hide());
ipcMain.on("aiq:pin", (event, value) => { if (fromPanel(event)) pinned = Boolean(value); });
function openPanel() {
  if (!win) {
    win = new BrowserWindow({
      width: WIDTH, height: 360, show: false, title: "AI 額度", icon: asset("icon.ico"),
      frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
      webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    // 點到別的地方就收起（按了圖釘則留著）。
    win.on("blur", () => { if (!pinned && !process.env.AIQ_CAPTURE) { hiddenAt = Date.now(); win.hide(); } });
    win.loadURL(POPUP);
    // 關閉或最小化＝收進系統匣；要結束用匣圖示的「結束」。
    win.on("close", (event) => { if (!quitting) { event.preventDefault(); win.hide(); } });
    win.on("minimize", () => win.hide());
    win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
    win.once("ready-to-show", () => { placeNearTray(); win.show(); win.focus(); });
    return;
  }
  placeNearTray();
  win.show();
  win.focus();
}

function menu() {
  return Menu.buildFromTemplate([
    { label: "開啟面板", click: openPanel },
    { label: "在瀏覽器開啟", click: () => shell.openExternal(`http://127.0.0.1:${PORT}/`) },
    { label: "重新整理", click: () => { service.quota(true); win?.webContents.reload(); } },
    { type: "separator" },
    { label: "開機時自動啟動", type: "checkbox", checked: autoStart(), click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--hidden"] }) },
    { label: "檢查更新", click: () => checkUpdate(true) },
    { label: `版本 ${app.getVersion()}`, enabled: false },
    { type: "separator" },
    { label: "故障記錄（平常不用開）", type: "checkbox", checked: diag.enabled(), click: (item) => { diag.setEnabled(item.checked); if (item.checked) { diag.log("執行狀態", runInfo()); logLauncher(); } } },
    { label: "打開故障記錄檔位置", visible: diag.enabled(), click: () => shell.showItemInFolder(diag.file) },
    { type: "separator" },
    { label: "重新啟動", click: () => { exitReason = "從選單按重新啟動"; quitting = true; app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--hidden" && a !== "--updated") }); app.quit(); } },
    { label: "結束", click: () => { exitReason = "從選單按結束"; quitting = true; app.quit(); } },
  ]);
}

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

function checkUpdate(manual) {
  if (!app.isPackaged) return manual && dialog.showMessageBox({ message: "開發模式不檢查更新" });
  const { autoUpdater } = require("electron-updater");
  autoUpdater.removeAllListeners();
  autoUpdater.on("update-not-available", () => manual && dialog.showMessageBox({ message: "已是最新版本" }));
  autoUpdater.on("error", (error) => { diag.log("檢查更新失敗", error.message); if (manual) dialog.showMessageBox({ type: "warning", message: "檢查更新失敗", detail: error.message }); });
  autoUpdater.on("update-downloaded", async (info) => {
    diag.log("新版本已下載", info.version);
    const answer = await dialog.showMessageBox({ message: `新版本 ${info.version} 已下載`, buttons: ["立即更新", "稍後"], defaultId: 0, cancelId: 1 });
    if (answer.response === 0) { exitReason = "安裝更新"; quitting = true; autoUpdater.quitAndInstall(); }
  });
  autoUpdater.checkForUpdates().catch(() => {});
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
  app.on("before-quit", () => { quitting = true; logLife(`quit ${exitReason}`); diag.end(exitReason); });
  app.whenReady().then(async () => {
    app.setAppUserModelId("app.aiquota.desktop");
    logLife(`start ${app.getVersion()}`);
    watchHealth();
    loadTraySettings();
    service = createService(app.getPath("userData"), showInTray, { safeStorage, openExternal: (url) => shell.openExternal(url), diag: diag.log });
    try { await startServer(service, webDir); }
    catch (error) {
      dialog.showErrorBox("AI 額度無法啟動", `本機連接埠 ${PORT} 被占用。\n${error.message}`);
      exitReason = "本機連接埠被占用";
      return app.quit();
    }
    try { tray = new Tray(trayImage([null, null, null])); }
    catch (error) {
      // 畫圖失敗也不能讓程式變成看不見的殭屍：記下原因，改用內建的程式圖示。
      logError("tray", error);
      tray = new Tray(asset("icon.ico"));
    }
    tray.setToolTip("AI 額度：讀取中…");
    // 面板開著時點匣圖示：失焦已經把它收起，這一下不要又打開。
    tray.on("click", () => { if (win?.isVisible()) win.hide(); else if (Date.now() - hiddenAt > 400) openPanel(); });
    tray.on("right-click", () => tray.popUpContextMenu(menu()));
    if (!process.argv.includes("--hidden")) openPanel();
    await service.quota(false);
    setInterval(() => service.quota(true), 5 * 60e3);
    checkUpdate(false);
    // 長時間開著也會收到更新：每 6 小時再查一次（選「稍後」的話，結束程式時也會自動裝好）。
    setInterval(() => checkUpdate(false), 6 * 3600e3);
    // 截圖模式（做教學用）：畫面讀完後存圖。
    if (process.env.AIQ_CAPTURE) {
      openPanel();
      setTimeout(async () => {
        fs.writeFileSync(process.env.AIQ_CAPTURE, (await win.webContents.capturePage()).toPNG());
        console.log("captured", process.env.AIQ_CAPTURE, tray.getBounds());
      }, 6000);
    }
  });
}
