# 自己建置、自己部署

給想自己打包、或想把整套搬到自己網址的人。本機不需要 JDK 或 Android SDK：Android 全部在 GitHub Actions 建置。

## 專案結構

| 資料夾 | 內容 |
|---|---|
| `app/`、`shared/`、`tools/`、`ios/`、`docs/`（大部分） | 上游 Android 底座（MIT）。`ios/` 原樣保留，本專案不建置 |
| `app/src/main/kotlin/com/usagelimits/aiquota/` | 本專案新增的小工具、主題、設定與更新（AGPL） |
| `web/` | 網站根目錄：網頁版、`api/` 轉送函式、`vercel.json` |
| `desktop/` | Windows 系統匣版（Electron） |
| `release/` | 發布腳本、模擬器實測腳本、圖示裁切與程式碼比對腳本 |

**減法一律用隱藏、不刪檔**（`AiQuotaFeatures.SLIM` 只開放三家服務），方便持續合併上游：

```bash
git fetch upstream && git merge upstream/main
```

## 1. 打包 Android

1. 用自己的簽章金鑰（遺失就只能請使用者解除安裝再裝，請備份）：

   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore release.p12 -alias aiquota -keyalg RSA -keysize 4096 -validity 36500
   base64 -w0 release.p12      # 輸出貼到 Secret
   ```

2. 在 GitHub 倉庫 Settings → Secrets 新增：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_PASSWORD`（別名固定 `aiquota`，見 `.github/workflows/build.yml`）。
3. 推到 `main`，GitHub Actions 的 `build` 會建置簽章 APK、跑測試、產生小工具畫面截圖。版號 `versionCode = 1000 + 執行次數`，只能往上。
4. 這個 CI 缺少上面三個 Secrets 會直接失敗（fork 後第一次建置失敗是正常的，先設好 Secrets 再重跑）。本機自己建置時若沒設簽章，release 會退回倉庫內公開的 `app/debug.keystore`，**不可拿來發布**。

## 2. 換成自己的網址

下列位置寫著作者的網站網址，自己部署時請全部換成你的：

| 檔案 | 內容 |
|---|---|
| `app/build.gradle.kts` | `UPDATE_MANIFEST_URL`（可用環境變數 `UPDATE_MANIFEST_URL` 覆寫，在 `build.yml` 的建置步驟加上即可） |
| `desktop/package.json` | `build.publish.url`（桌面版更新來源） |
| `desktop/server.js` | `SITE`（只允許這個網站向本機桌面版借資料） |
| `web/app.js` | 桌面版頁面上「連到公開網站」的連結 |
| `release/publish.sh`、`release/smoke-update.sh` | `REPO`、`UPDATE_BASE_URL` |

## 3. 部署網站（Vercel）

```bash
cd web
vercel deploy --prod --yes
```

- `web/api/claude.js` 必須用 **edge** 執行環境（一般節點打用量端點會被限流），`web/api/codex.js` 必須用 **node**（edge 打 OpenAI 會被擋）。
- APK、`update.json`、`desktop/` 安裝檔放在 `web/` 但**不進 git**；每一次部署，這些檔案都要在資料夾裡，否則下載連結會消失。
- 部署後 CLI 會產生 `web/.env.local`、`web/.gitignore`，刪掉即可。
- Vercel 免費方案限制單檔 100 MB、每月流量約 100 GB（以 Vercel 當前規定為準）；桌面安裝檔約 91 MB，下載人多時請改放別處（例如 GitHub Releases）。

## 4. 發布一個版本

```bash
bash release/publish.sh "這版改了什麼"      # 抓最新成功的建置 → 寫 update.json → 部署 → 回讀驗證
bash release/deploy-web.sh                 # 只改網頁或文件時用：部署網站，不動 APK 版本
```

**只有改到 Android 原生程式才需要發新版 APK**（`app/`、`shared/`、`gradle`）。只改網頁、文件、桌面版就不要用 `publish.sh`，否則所有手機使用者都會收到更新通知。網頁版重新整理就是最新版；桌面版要另外打包。

更新實測（發布前建議跑，模擬器裝舊版後走完 App 內更新）：

```bash
gh workflow run smoke.yml -f run_id=<舊版 build 的 run id> -f scenario=update
```

## 5. 打包 Windows 版

```bash
cd desktop
npm install
pwsh -File native/build.ps1   # 用 Windows 內建編譯器產生 native/taskbar.exe（工作列偵測，長條與「固定顯示」要用）
npx electron-builder --win nsis --publish never
```

把 `dist/` 的 `AI-Quota-Setup.exe`、`.blockmap`、`latest.yml` 複製到 `web/desktop/` 再部署網站。版本號在 `desktop/package.json`，改版要調高。安裝檔需小於 100 MB。測試：在 `desktop/` 執行 `node --test`。

- `native/taskbar.cs`：量工作列的空位、把長條維持在工作列上面、把自己的圖示設為固定顯示。只讀視窗位置，不截圖、不連網。
- `native/installer.nsh`：安裝檔的額外步驟（已經裝好時先問要不要直接啟動）。自動更新與 `/S` 靜默安裝不受影響。
- `release-notes.md`：這一版改了什麼，會寫進更新通知與更新後第一次開啟的面板，改版時一起更新。
- `release/make-installer-icon.py`：由程式圖示產生安裝檔圖示（加下載箭頭）。

## 6. 改圖示

三家服務圖示是從一張提供的圖裁出來的（`release/icon-source.jpg` → `python release/cut-icons.py <來源圖> <輸出資料夾>`），輸出再放進 `app/src/main/res/drawable-nodpi/aiq_ic_*.png`，並更新 `web/themes.js` 內嵌的圖。需要 Python 與 Pillow、NumPy。

## 7. 重新比對程式來源

```bash
python release/provenance.py . <放 quota-widget、quota-deck clone 的資料夾>
```

見 [references-and-credits.md](references-and-credits.md)。

## 守則

- 不要把任何 token、金鑰或密碼寫進倉庫、log、Issue 或截圖。
- 本專案不維護 Antigravity 在 Android 上的相容識別做法（沿用上游）；不要擴大它。
