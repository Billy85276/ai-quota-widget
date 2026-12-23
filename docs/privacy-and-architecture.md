# 資料流、後端與信任模型

這份文件回答：**有沒有伺服器？有沒有資料庫？我的帳號資料去了哪裡？要信任誰？**
（上游 Android 底座自己的安全模型在 [security.md](security.md)，本文是整個專案三種形式的總覽。）

## 一句話

- **沒有資料庫**，三種形式都沒有。
- **有一個靜態網站**（部署在 Vercel）：放網頁、Android 安裝檔、桌面安裝檔與更新清單。
- **只有網頁版會經過後端程式**：兩支無狀態的轉送函式。Android 與 Windows 版沒有。

## 三種形式比較

| | Android App | Windows 桌面版 | 網頁版 |
|---|---|---|---|
| 權杖存哪 | App 私有空間，用 Android Keystore 加密 | Claude、Codex：自己不保存，沿用官方 CLI 的登入檔（額外帳號各用獨立資料夾）；Antigravity：自己的 Google 授權，更新權杖用 Windows 帳戶加密（Electron safeStorage／DPAPI）存在本機 `userData/agy-oauth/` | 該瀏覽器的 localStorage，**沒有加密** |
| 額度怎麼查 | 手機直連 Anthropic／OpenAI／Google | Claude、Codex：呼叫電腦上官方 `claude`、`codex` 指令；Antigravity：用上述授權直接查 Google 的額度端點（`agy` 指令僅作備援） | 瀏覽器 → **本站轉送函式** → 官方服務 |
| 連到作者網站的是什麼 | 讀 `update.json`（版本號、檔案雜湊） | 讀 `desktop/latest.yml`（更新檢查） | 載入網頁本身 |
| 本機服務 | 無 | 只聽 `127.0.0.1:47831`，只回百分比、重置時間與遮蔽過的名稱 | 無（可選擇向本機桌面版借 Antigravity 的數字） |
| 讀寫系統設定 | 無 | 讀工作列上各按鈕的位置（算空位放長條，不截圖、不記錄）；只改自己那幾顆圖示的顯示開關（按「固定顯示」，或原本就固定時讓新增的圖示沿用，包含擠開工作列用的透明佔位圖示）；勾「開機時自動啟動」時寫一筆開機項目 | 無 |
| 分析／廣告／當機回報 | 沒有（相依套件與權限已檢查，見下） | 沒有 | 沒有 |

## 網頁版的轉送函式（唯一的後端）

`web/api/claude.js`（Vercel Edge）與 `web/api/codex.js`（Vercel Node）。存在的原因：Claude 與 OpenAI 的端點不開放瀏覽器跨網域直連，所以必須有人轉一手。

它們做的事：

- 只接受 `POST`，且請求的 `Origin` 必須是本站自己的網址。
- 只轉到固定的官方位址（Claude：`platform.claude.com`、`api.anthropic.com`；OpenAI：`auth.openai.com`、`chatgpt.com`），不能被指定去別的地方。
- 程式碼中沒有任何寫入、記錄、儲存。回應標頭固定 `cache-control: no-store`。

它們**不能**做到的保證：

- 權杖在函式執行時一定經過伺服器記憶體。部署這個站的人（目前是作者）**技術上可以**改程式去記錄它，所以使用網頁版 = 信任部署者。
- 平台（Vercel）本身會有標準的請求中繼資料紀錄（時間、網址、狀態碼、來源 IP），這不是本專案能控制的。

**不想信任任何人**：用 Android 或桌面版（沒有轉送），或把整個 `web/` 部署到自己的 Vercel（見 [fork-development.md](fork-development.md)）。公開原始碼的目的之一就是讓這件事可以被檢查。

## 更新機制與信任

| 形式 | 更新來源 | 完整性怎麼保證 |
|---|---|---|
| Android | `https://ai-quota-widget-livid.vercel.app/update.json`（可在建置時用環境變數 `UPDATE_MANIFEST_URL` 改掉） | 下載後驗 SHA-256；**系統只接受與已安裝版本同一把簽章金鑰簽的更新**，站台被入侵也無法推出別人簽的惡意版 |
| Windows | `desktop/latest.yml` | electron-updater 驗檔案雜湊，**但雜湊與安裝檔來自同一個站台，安裝檔也沒有付費簽章**。站台被入侵 = 可以推惡意安裝檔。這是已知限制 |
| 網頁 | 網站本身 | 每次載入都是最新版；內容安全政策（CSP）限制只能連本站與 `127.0.0.1:47831` |

## 檢查過什麼

- Android：相依套件沒有 Firebase、Crashlytics、Play Services、廣告或分析 SDK；權限只有網路、網路狀態、通知、前景服務、開機啟動、安裝更新；`allowBackup=false`。
- 原始碼搜尋沒有 `client_secret` 以外的寫死金鑰：唯一一組是 Antigravity 用戶端密鑰，上游寫在 `ProviderEndpoints.kt`，桌面版 `desktop/antigravity.js` 沿用同一組。上游程式註解說明它是 Google 公開的「已安裝應用程式」密鑰，依 RFC 8252 §8.5 這類密鑰不被視為機密；它是官方用戶端的識別，不是作者或使用者的機密。
- 簽章金鑰不在倉庫裡（放在 GitHub Secrets 與倉庫外的備份）。`app/debug.keystore` 是上游刻意提交的共用除錯金鑰，**只用於除錯建置，不用於發布**；自己建置發布版請用自己的金鑰。
- 提交歷史已掃過 token、私鑰與個人資料樣式，並將作者信箱統一改為 GitHub noreply。

沒有檢查的：相依套件的二進位內容、Android 以外各平台的作業系統層行為。**APK 與原始碼是否一致，需要自己建置才能證明。**

## 使用者自己該知道的風險

- 本工具使用官方命令列工具的公開 OAuth 用戶端識別碼與用量端點。這些不是官方給第三方的正式 API，可能隨時變動或被封鎖。
- 是否符合各服務條款、是否可能導致帳號被限制，由使用者自行判斷與承擔。
- Antigravity：Android 版與桌面版都會送出相容官方用戶端的識別碼與標頭，有 Google 帳號被限制的風險；桌面版改用自己的 Google 授權登入（本機 loopback 回呼、PKCE），權杖只存在本機並加密；但它和 Android 版一樣使用 Antigravity 官方用戶端的識別碼與標頭，風險相同。
