# AI 額度

在一個畫面看 **Claude、Codex、Antigravity** 的 5 小時與每週額度、重置時間，支援多帳號。
Android 桌面小工具、Windows 系統匣、網頁三種用法；沒有自己的伺服器，沒有資料庫，沒有追蹤。

> English: a multi-account quota monitor for Claude, Codex and Antigravity (5-hour and weekly limits) as an Android home-screen widget, a Windows tray app and a web page. The Android app and the Windows app talk straight to the services; only the optional web version goes through two stateless relay functions. Licensed AGPL-3.0-or-later; based on [Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile) (MIT).

- 下載與網頁版：<https://ai-quota-widget-livid.vercel.app/>
- 使用教學（含安裝、登入、更新、疑難排解）：<https://ai-quota-widget-livid.vercel.app/guide.html>，文字版在 [docs/user-guide.md](docs/user-guide.md)
- 先看示範（不用登入）：<https://ai-quota-widget-livid.vercel.app/?demo=1>
- 授權：[AGPL-3.0-or-later](LICENSE)（改自 MIT 專案，見 [NOTICE.md](NOTICE.md)）

![桌面小工具各種大小與主題](docs/images/aiq/widget-sizes.png)

## 三種用法

| | Android | Windows 桌面版 | 網頁版 |
|---|---|---|---|
| 形式 | App＋桌面小工具（T 型版面、10 款主題） | 系統匣面板 | 瀏覽器網頁 |
| 能看哪幾家 | 三家 | 三家 | Claude、Codex；Antigravity 需同一台電腦開著桌面版 |
| 怎麼登入 | 在手機瀏覽器授權 | 沿用電腦上官方 CLI 的登入，不用另外登入 | 在網頁授權（Claude 貼代碼、Codex 裝置代碼） |
| 更新 | 背景檢查，Android 12 以上第一次更新後可自動安裝 | 每 6 小時檢查並背景下載 | 重新整理就是最新版 |

![App 畫面](docs/images/aiq/app-screens.png)

## 資料去哪裡？（重點）

- **沒有資料庫。** 作者不蒐集、不儲存任何人的帳號、額度或憑證。
- **Android 與 Windows 版沒有伺服器。** 直接連官方服務；唯一連到作者網站的是「檢查有沒有新版」（讀一個 `update.json`／`latest.yml`）。
- **網頁版有兩支無狀態轉送函式**（`web/api/claude.js`、`web/api/codex.js`）：瀏覽器直連官方服務會被擋，所以由站台轉一手。它們只轉到固定的官方網址、只接受本站頁面發出的請求、程式碼裡不記錄不儲存任何內容。**但你的權杖會經過這台站台**，信任模型見 [docs/privacy-and-architecture.md](docs/privacy-and-architecture.md)。不想信任任何人：用 Android 或桌面版，或自己部署一份。
- 想自己驗證：整份原始碼都在這裡。

## 風險（請先看）

- **非官方工具。** 各服務條款不一定允許第三方讀取額度；使用造成的帳號限制或停權由使用者自行承擔。
- 本工具使用各官方命令列工具（Claude Code、Codex CLI）的公開 OAuth 用戶端識別碼與其用量端點，這些端點隨時可能更動或封鎖。
- **Antigravity**：Android 版沿用上游的讀取方式，會送出相容官方用戶端的識別標頭，有 Google 帳號停權風險；本專案不另外維護那一段。桌面版則是呼叫你電腦上官方的 `agy` 指令，不冒充任何用戶端。
- Windows 安裝檔沒有付費程式碼簽章，安裝時 Windows 會跳出警告；更新檔的完整性靠下載站台本身，詳見隱私文件。

## 自己建置或自己部署

見 [docs/fork-development.md](docs/fork-development.md)：雲端打包 Android、打包 Windows 版、部署網頁到自己的 Vercel、換掉更新網址與簽章金鑰。

## 來源與致謝

底座是 [ZepiGit/Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile)（MIT）。我們新增 T 型小工具、主題、繁體中文、App 內更新、桌面版與網頁版。
調查過哪些相關專案、各自借鏡什麼、程式碼比對結果：[docs/references-and-credits.md](docs/references-and-credits.md)。
上游原本的 README 保留在 [README.upstream.md](README.upstream.md)（內容是上游專案的功能，不代表本版行為）。

## 授權

[GNU Affero General Public License v3.0 or later](LICENSE)。簡單說：你可以自由使用、修改、散布，但**散布或把它架成網路服務時，必須用同樣的授權公開你的完整原始碼**。
上游的 MIT 授權檔原樣保留在 [LICENSES/](LICENSES/)。三家服務的名稱與商標屬於各自的公司，圖示僅用於辨識服務，不在本授權範圍內，詳見 [NOTICE.md](NOTICE.md)。
