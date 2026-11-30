<p align="center">
  <a href="https://ai-quota-widget-livid.vercel.app/"><img src="docs/images/aiq/v2/hero.jpg" alt="AI 額度：手機 App、Windows 系統匣、瀏覽器三種用法" width="100%"></a>
</p>

<h1 align="center">AI 額度</h1>

<p align="center">
  一個畫面看完 <b>Claude · Codex · Antigravity</b> 的 5 小時與每週額度、重置時間，支援多帳號。<br>
  沒有自己的伺服器、沒有資料庫、沒有追蹤。
</p>

<p align="center">
  <b><a href="https://ai-quota-widget-livid.vercel.app/">下載與網頁版 ai-quota-widget-livid.vercel.app</a></b><br>
  <a href="https://ai-quota-widget-livid.vercel.app/?demo=1">先看示範（不用登入）</a> ·
  <a href="https://ai-quota-widget-livid.vercel.app/guide.html">使用教學</a> ·
  <a href="LICENSE">AGPL-3.0-or-later</a>
</p>

> English: a multi-account quota monitor for Claude, Codex and Antigravity (5-hour and weekly limits) as an Android home-screen widget, a Windows tray app and a web page. The Android and Windows apps talk straight to the services; only the optional web version goes through two stateless relay functions. Licensed AGPL-3.0-or-later; based on [Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile) (MIT).

## 三種用法，挑一個就好

| | 📱 手機（最簡單） | 🖥️ Windows 桌面版 | 🌐 瀏覽器（最麻煩） |
|---|---|---|---|
| 怎麼裝 | 下載 APK 安裝 | 下載 `.exe`，點兩下安裝 | 不用裝，打開網址 |
| 怎麼登入 | 在手機瀏覽器按授權，**自動跳回 App**，不用複製任何代碼 | Claude、Codex：沿用電腦上官方指令工具的登入；Antigravity：面板內按「登入」用 Google 授權 | Claude 要複製貼上一串代碼；Codex 要輸入裝置代碼 |
| 看哪幾家 | 三家 | 三家 | Claude、Codex（Antigravity 要同一台電腦開著桌面版） |
| 怎麼看 | 桌面小工具＋App，10 款主題 | 系統匣常駐，滑過看數字、點開看面板 | 網頁，10 款主題、明暗可切 |
| 更新 | 背景檢查，通知後一鍵更新 | 每 6 小時檢查並背景下載 | 重新整理就是最新版 |

> 桌面版的難度取決於你有沒有裝官方指令工具：已經在用 Claude Code、Codex，就是點兩下安裝、不用再設定。安裝檔沒有付費簽章，Windows 會跳藍色警告，按「其他資訊」→「仍要執行」即可。
> 網頁版最麻煩的原因：要手動貼代碼、資料只存在該瀏覽器、查詢會經過本站的轉送函式。想省事請用手機或桌面版。

![同一份額度，瀏覽器與桌機兩種看法：左瀏覽器、右 Windows 桌機，上深色、下淺色](docs/images/aiq/v2/compare.jpg)

## 有什麼

- **多帳號、三家服務**：Claude、Codex、Antigravity 的 5 小時與每週額度、重置時間，一眼看完，可同時掛多個帳號。
- **「最吃緊的一家」**：Windows 系統匣可以只顯示目前最快用完的那一家，小圖示加百分比數字，不用點開就知道。
- **沒資料就畫空長條**：還沒連線的帳號顯示空的長條與狀態，不會讓你以為程式當掉。
- **10 款主題、明暗都有**：桌面面板、手機小工具、網頁都能換。
- **已用／剩餘**：手機小工具可以切換要看「已用幾 %」還是「還剩幾 %」。
- **自動更新**：手機與桌面版都會在背景檢查；更新提示會標明這次是完整應用程式更新，還是只有網頁內容更新。

<details>
<summary><b>🖥️ 桌面面板 10 個主題</b>（點右上角調色盤切換）</summary>

![桌面面板 10 個主題，5 個淺色、5 個深色](docs/images/aiq/v2/desktop-themes.png)

</details>

<details>
<summary><b>🖥️ 系統匣四種樣式</b>（桌面面板「設定」裡切換）</summary>

動態長條、長條＋小圖、最吃緊的一家、固定圖示。實際只有 16×16 像素，下圖放大 4 倍；淺色工作列時數字會自動改成深色。

![深色工作列的四種系統匣樣式](docs/images/aiq/v2/tray-dark.png)
![淺色工作列的四種系統匣樣式](docs/images/aiq/v2/tray-light.png)

</details>

<details>
<summary><b>📱 手機小工具：10 個主題、各種高度</b></summary>

小工具拉高會多顯示內容：迷你只列三家一行，標準是 T 型版面，拉到最高會展開同一家的其他帳號。

![手機桌面小工具的 10 個主題與不同高度](docs/images/aiq/v2/phone-widgets.png)

</details>

<details>
<summary><b>📱 手機 App 畫面</b></summary>

總覽、帳號詳情、新增帳號、設定、淺色主題。

![手機 App 五個畫面](docs/images/aiq/v2/phone-app.png)

</details>

> 以上圖片都是用虛構帳號（`x***@example.com`）製作，不含任何真實帳號或個人畫面。

## 資料去哪裡？（重點）

- **沒有資料庫。** 作者不蒐集、不儲存任何人的帳號、額度或憑證。
- **手機與 Windows 版沒有伺服器。** 直接連官方服務；唯一連到作者網站的是「檢查有沒有新版」（讀一個 `update.json`／`latest.yml`）。
- **網頁版有兩支無狀態轉送函式**（`web/api/claude.js`、`web/api/codex.js`）：瀏覽器直連官方服務會被擋，所以由站台轉一手。它們只轉到固定的官方網址、只接受本站頁面發出的請求、程式碼裡不記錄不儲存任何內容。**但你的權杖會經過這台站台**，信任模型見 [docs/privacy-and-architecture.md](docs/privacy-and-architecture.md)。不想信任任何人：用手機或桌面版，或自己部署一份。
- 想自己驗證：整份原始碼都在這裡。

## 風險（請先看）

- **非官方工具。** 各服務條款不一定允許第三方讀取額度；使用造成的帳號限制或停權由使用者自行承擔。
- 本工具使用各官方工具（Claude Code、Codex CLI、Antigravity）的公開 OAuth 用戶端識別碼與其用量端點，這些端點隨時可能更動或封鎖。
- **Antigravity**：Android 版沿用上游的讀取方式，會送出相容官方用戶端的識別標頭，有 Google 帳號停權風險；本專案不另外維護那一段。桌面版是在面板內用 Google 授權登入（只在本機，權杖用 Windows 帳戶加密保存），不需要另外裝 `agy` 指令。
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
