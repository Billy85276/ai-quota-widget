# 參考與致謝：調查了哪些專案、各取用什麼

調查日期：2026-11-28。這份文件記錄「市面上有哪些相關專案」以及「本專案實際取用了什麼」，方便判斷授權與來源。

## 1. 直接取用：Android 底座

| 專案 | 授權 | 取用了什麼 |
|---|---|---|
| [ZepiGit/Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile)（調查時 v0.5.1，commit `c239237`） | MIT | **整個 Android 應用程式**：各服務的登入與讀取額度（`providers/`）、權杖加密保存（`core/auth/`）、資料庫與背景同步、通知、小工具基礎、多語系、測試與文件。`ios/` 原樣保留但本專案不建置 |

本專案對上游的改動很小且集中：**新增約 80 個檔案（約 9,000 行，含資源、桌面版與網頁版）、修改 17 個既有檔案（約 180 行新增）、刪除 10 個上游的自動化流程檔**。
修改既有檔案主要是：只顯示三家服務的開關（`AiQuotaFeatures.SLIM`，隱藏而非刪除）、註冊我們的小工具、啟動時排程更新檢查、繁體中文字串。上游目前沒有比我們更新的提交（可用 `git merge upstream/main` 繼續合併）。

## 2. 本專案自己寫的部分

| 部分 | 位置 |
|---|---|
| T 型小工具（依高度三種密度）、10 款主題、主帳號與展開狀態、標題大小設定、App 內更新與背景更新通知 | `app/src/main/kotlin/com/usagelimits/aiquota/` |
| 網頁版（含轉送函式） | `web/` |
| Windows 桌面版（系統匣、本機服務、用官方 CLI 讀額度） | `desktop/` |
| 打包與發布、模擬器實測腳本 | `release/`、`.github/workflows/` |

版面與配色的最初原型由專案發起人提供（以 AI 輔助產生的互動原型），不屬於第三方專案。

## 3. 調查過、**只比較功能、沒有取用程式碼**的專案

| 專案 | 授權 | 當時看到的特點 |
|---|---|---|
| [657kbps/quota-widget](https://github.com/657kbps/quota-widget)（v1.13.0） | **沒有授權檔** | 沒有 Claude；有 Codex、Antigravity 與小工具；有繁中 |
| [juliendevelopment/quota-deck](https://github.com/juliendevelopment/quota-deck)（v0.1.5） | **沒有授權檔** | 三家都有；手機直接登入、無後端 |
| supervisor-515/ai-quota-widget | **沒有授權檔** | 靠電腦橋接取得 Antigravity |
| hyunnnchoi/CodexBar-android | 未查 | Claude 的重新整理已知損壞；Antigravity 用舊路徑；3 月後未更新 |
| claude-pulse-android、sessionsense、ClaudeWatch 等 | MIT | 只調查，未使用 |

沒有授權檔的專案，依著作權法預設「保留所有權利」，**所以本專案沒有複製它們的程式碼**，只用來比較「別人做了哪些功能、有哪些做法」。

### 程式碼比對結果（2026-11-29）

對本專案新增與修改的全部程式與資源（約 2,650 行有效程式碼，排除空白、註解、import 與過短的行），逐行比對兩個沒有授權檔的參考專案：

| 比對對象 | 完全相同的單行 | 連續 4 行相同的區塊 |
|---|---|---|
| 657kbps/quota-widget | 67 行 | **0** |
| juliendevelopment/quota-deck | 35 行 | **0** |

相同的單行全是 Android／Kotlin 通用寫法（例如 `val context = LocalContext.current`、`val scope = rememberCoroutineScope()`、AppWidget 的 manifest 標準宣告），不構成可歸屬的創作內容。比對腳本在 [`release/provenance.py`](../release/provenance.py)，可自行重跑。
supervisor-515 與 CodexBar-android 未下載原始碼，沒有比對；調查時只看了說明與檔案列表。

## 4. 沿用的外部資訊（非程式碼）

- 各官方命令列工具使用的公開 OAuth 用戶端識別碼，與其用量端點（Claude Code 的 `/api/oauth/usage`、Codex 的 `/backend-api/wham/usage`）。這是各服務對外公開的通訊行為，不是任何專案的原始碼。
- Antigravity 用戶端識別與密鑰：來自上游 `ProviderEndpoints.kt`，上游註解說明為 Google 公開的「已安裝應用程式」密鑰（RFC 8252 §8.5）。沿用上游，不由本專案維護。

## 5. 第三方素材

見 [NOTICE.md](../NOTICE.md)：字型（SIL OFL 1.1）、服務圖示、函式庫，各自保留原授權；三家服務的商標屬於各自公司，圖示僅用於辨識服務。

## 6. 如何重新比對

```bash
git fetch upstream
python release/provenance.py . <放參考專案 clone 的資料夾>   # 資料夾內放 quota-widget、quota-deck 的 clone
```

腳本列出本專案新增與修改的檔案，與參考專案的原始碼逐行（正規化空白後）比對，輸出相同單行數與連續 4 行相同的區塊數。參考專案需自行下載到本機。
