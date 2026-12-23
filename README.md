<p align="center">
  <a href="https://ai-quota-widget-livid.vercel.app/"><img src="docs/images/aiq/v3/hero.jpg" alt="AI 額度：手機小工具與 Windows 面板的實際畫面" width="100%"></a>
</p>

<h1 align="center">AI 額度</h1>

<p align="center">
  一個畫面看完 <b>Claude、Codex、Antigravity</b> 的 5 小時與每週額度，<br>
  支援多帳號。沒有伺服器、沒有資料庫、沒有追蹤。
</p>

<p align="center">
  <b><a href="https://ai-quota-widget-livid.vercel.app/">下載與網頁版：ai-quota-widget-livid.vercel.app</a></b><br>
  <a href="https://ai-quota-widget-livid.vercel.app/?demo=1">先看示範（不用登入）</a>
  ・
  <a href="https://ai-quota-widget-livid.vercel.app/guide.html">使用教學</a>
  ・
  <a href="#授權">開源授權</a>
</p>

## 三種用法，挑一個就好

| | 📱 手機 | 🖥️ 桌面版 | 🌐 瀏覽器 |
|---|---|---|---|
| 難易度 | 最簡單 | 簡單 | 較麻煩 |
| 安裝 | 下載 APK | 下載安裝檔 | 免安裝 |
| 登入 | 瀏覽器授權 | 沿用電腦登入 | 手動貼代碼 |
| 看哪幾家 | 三家 | 三家 | Claude、Codex |
| 更新 | 跳通知，點了才裝 | 自動下載，按一下就換 | 重新整理 |

## 懶得自己裝？複製這段給你的 AI

```text
請讀 https://raw.githubusercontent.com/Billy85276/ai-quota-widget/main/docs/ai-setup.md ，然後照裡面的步驟，幫我在這台電腦上裝好並開起「AI 額度」。
先問我要用網頁版、電腦版還是手機版；需要登入的地方，讓我自己在瀏覽器按。
```

貼給能讀網址、也能在你電腦上執行指令的 AI 助理（例如 Claude Code、Codex）。它會先問你一題，其餘自己做完。

## 有什麼

- **三家、多帳號**：5 小時與每週額度、重置時間，同時掛多個帳號。
- **電腦右下角一家一顆圖示**：品牌 logo 上直接寫數字，滑過看剩多少、幾點重置。
- **工作列長條**：數字直接貼在工作列上，工作列塞滿也會自己擠出位置。
- **沒資料就說沒資料**：讀不到的帳號顯示空長條或「–」，不會當成 0。
- **14 款主題**：4 款玻璃、10 款純色，手機、桌面、網頁都能換。
- **已用／剩餘**：手機小工具可選看「已用幾 %」或「還剩幾 %」。
- **更新由你決定**：新版會先通知，並列出改了什麼；按下去才安裝。

---

## 📱 手機（最簡單）

1. 到[下載頁](https://ai-quota-widget-livid.vercel.app/)下載 APK 並安裝。
2. 打開 App，按「新增帳號」，在手機瀏覽器按授權，授權完會自動跳回 App。
3. 長按手機桌面，選「小工具」，把「AI 額度」拖到桌面。

**桌面小工具：4×3、4×2、4×1 三種大小**
標準大小可選三格並排或上一下二；一排可選三家並排、只看一家，或每 2.5～10 秒輪播。放好後拉邊框就能改大小。

![手機桌面小工具：標準、一排並排、只看一家、輪播](docs/images/aiq/v3/phone-widgets.jpg)

**App 畫面**
總覽、帳號詳情、新增帳號、設定、淺色主題。

![手機 App 五個畫面](docs/images/aiq/v2/phone-app.png)

---

## 🖥️ Windows 桌面版

1. 到[下載頁](https://ai-quota-widget-livid.vercel.app/)下載「AI額度-安裝檔.exe」，點兩下安裝。裝完可以刪掉，平常點開始功能表的「AI 額度」。
2. 安裝檔沒有付費簽章，Windows 若跳出藍色警告：按「其他資訊」，再按「仍要執行」。
3. 裝好後右下角有三顆圖示（可能收在「^」裡，面板設定可以一鍵固定顯示）：左鍵開面板，右鍵有更多選項。
4. Claude、Codex：電腦上登入過官方指令工具就自動讀到。
5. Antigravity：在面板內按「登入」，用 Google 授權。

**面板與設定**

![桌面版面板、圖示設定、長條設定](docs/images/aiq/v3/desktop.jpg)

**14 款主題**
點面板右上角的調色盤切換，滑過就能預覽。

![14 款主題：4 款玻璃、10 款純色](docs/images/aiq/v3/themes.jpg)

**右下角的圖示：一家一顆**
背景是品牌 logo，數字是 5 小時已用幾 %，由左到右填色；60% 變黃、80% 變橘、90% 變紅。
面板「設定」可以改：

- 要顯示哪幾家，也能全部關掉
- 在底部加一條每週用量
- 加警戒框，只框超過 80% 的那一家
- 關掉 logo，改成純色底

![系統匣圖示的樣式，實際 16×16 像素，放大 4 倍](docs/images/aiq/v3/tray.png)

**工作列長條（預設關閉）**
把數字直接貼在工作列上，五種款式。打開「進階」可以每家各選款式，或只放其中幾家。

![工作列長條的五種款式與進階混搭](docs/images/aiq/v3/strips.png)

- **工作列塞滿時**：預設把按鈕擠開；也可以改成蓋在按鈕上、浮在工作列上方或收起來。
- **單家大字（G1）**：每週用到 80% 時，自動改成 5 小時與每週兩條一起顯示，可關閉。
- **不擋畫面**：全螢幕或工作列自動隱藏時會自己收起來。

![工作列塞滿時，收起來與擠開按鈕的差別（示意圖）](docs/images/aiq/v3/squeeze.png)

---

## 🌐 瀏覽器（最麻煩）

1. 打開[網址](https://ai-quota-widget-livid.vercel.app/)，不用安裝。想先看看可以按「顯示示範資料」。
2. Claude：新增帳號，開授權頁，複製代碼，貼回網頁。
3. Codex：新增帳號，在授權頁輸入網頁給的裝置代碼。

比較麻煩的地方：

- Antigravity 要同一台電腦開著桌面版才看得到。
- 資料只存在這個瀏覽器，不會和手機、桌面版互通。
- 查詢會經過本站的轉送函式（不儲存）。

> 以上圖片都是用虛構帳號（`@example.com`）和範例數字製作，不含任何真實帳號或個人畫面。

---

## 資料去哪裡？

- **沒有資料庫**：作者不蒐集、不儲存任何人的帳號、額度或憑證。
- **手機與桌面版沒有伺服器**：直接連官方服務。
  - 唯一連到作者網站的，是「檢查有沒有新版」。
- **網頁版有兩支轉送函式**（`web/api/claude.js`、`web/api/codex.js`）：
  - 瀏覽器直連官方服務會被擋，所以由本站轉一手。
  - 只轉到固定的官方網址，只接受本站頁面發出的請求，不記錄、不儲存。
  - 但你的權杖會經過這台站台，信任模型見 [docs/privacy-and-architecture.md](docs/privacy-and-architecture.md)。
- 不想信任任何人：用手機或桌面版，或自己部署一份。
- 想自己驗證：整份原始碼都在這裡。

## 風險（請先看）

- **非官方工具**
  - 各服務條款不一定允許第三方讀取額度。
  - 使用造成的帳號限制或停權，由使用者自行承擔。
- **官方端點可能變動**
  - 本工具使用各官方工具公開的登入識別碼與用量端點。
  - 這些端點隨時可能更動或封鎖。
- **Antigravity**
  - 手機版與桌面版都會送出相容官方用戶端的識別碼與標頭，有 Google 帳號停權風險。
  - 桌面版在面板內用 Google 授權登入，更新權杖只存在本機並加密，不需要另外裝指令工具。
- **Windows 安裝檔沒有付費簽章**
  - 安裝時 Windows 會跳出警告。
  - 更新檔的完整性靠下載站台本身，詳見隱私文件。

## 自己建置或部署

見 [docs/fork-development.md](docs/fork-development.md)：

- 雲端打包 Android
- 打包 Windows 版
- 部署網頁到自己的 Vercel
- 換掉更新網址與簽章金鑰

## 來源與致謝

- **底座**：[ZepiGit/Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile)（MIT）。
- **我們新增的**：T 型小工具、主題、繁體中文、App 內更新、桌面版、網頁版。
- **相關專案調查**：看過哪些專案、各自借鏡什麼、程式碼比對結果，見 [docs/references-and-credits.md](docs/references-and-credits.md)。
- **上游原本的說明**：保留在 [README.upstream.md](README.upstream.md)，內容是上游專案的功能，不代表本版行為。

## 授權

[GNU Affero General Public License v3.0 or later](LICENSE)。

- 你可以自由使用、修改、散布。
- **散布，或把它架成網路服務時，必須用同樣的授權公開完整原始碼。**
- 上游的 MIT 授權檔原樣保留在 [LICENSES/](LICENSES/)。
- 三家服務的名稱與商標屬於各自的公司，圖示僅用於辨識服務，不在本授權範圍內，詳見 [NOTICE.md](NOTICE.md)。
