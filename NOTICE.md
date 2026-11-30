# 授權聲明（NOTICE）

## 整體授權

本專案整體以 **GNU Affero General Public License v3.0 或更新版本（AGPL-3.0-or-later）** 釋出，全文見 [LICENSE](LICENSE)。

選 AGPL 而不是一般 GPL 的原因：網頁版有轉送函式在伺服器上執行，GPL 管不到「只架成網路服務、不散布程式」的情況；AGPL 第 13 條要求這種情況也必須提供原始碼。

著作權：Copyright (C) 2026 Billy85276 與貢獻者（僅限本專案新增與修改的部分）。

## 上游專案（MIT）

本專案的 Android 底座來自 [ZepiGit/Usage-Limit-Viewer-Mobile](https://github.com/ZepiGit/Usage-Limit-Viewer-Mobile)（Copyright (c) 2026 ZepiGit，MIT License）。
上游授權全文保留在 [LICENSES/MIT-ZepiGit-Usage-Limit-Viewer-Mobile.txt](LICENSES/MIT-ZepiGit-Usage-Limit-Viewer-Mobile.txt)。MIT 允許再授權，因此：

- 上游原有的檔案（`app/` 下大部分、`ios/`、`docs/` 大部分、`shared/`、`tools/`、`assets/`、`third_party/`）仍保有 MIT 授權，使用者可依 MIT 取用。
- 本專案新增與修改的部分（見下表）以 AGPL-3.0-or-later 釋出；把兩者合在一起的完整程式整體適用 AGPL。

| 本專案新增的部分 | 位置 |
|---|---|
| T 型小工具、10 款主題、小工具設定、App 內更新 | `app/src/main/kotlin/com/usagelimits/aiquota/` 與對應 `res/` |
| 網頁版與轉送函式 | `web/` |
| Windows 桌面版 | `desktop/` |
| 打包與發布腳本 | `release/`、`.github/workflows/` |
| 文件 | `README.md`、`NOTICE.md`、`SECURITY.md`、`docs/` 內標示為本專案的檔案 |

## 第三方素材與函式庫

- 字型（`third_party/fonts/`）：六套 SIL Open Font License 1.1 字型，沿用上游，各自保留原授權檔。
- 服務圖示（`assets/providers/`）：沿用上游，各自依原來源的授權。
- 多數服務圖示來自 [LobeHub icons](https://github.com/lobehub/lobe-icons) v1.96.0（MIT，Copyright (c) 2023 LobeHub），授權全文見 [LICENSES/MIT-LobeHub-icons.txt](LICENSES/MIT-LobeHub-icons.txt)；Meta 圖示來自 Simple Icons（CC0 1.0）。細節見 [docs/providers/assets.md](docs/providers/assets.md)。
- Android 相依套件（AndroidX、Kotlin、OkHttp 等）多為 Apache-2.0；桌面版使用 Electron 與 electron-updater（MIT）。授權清單隨各自套件提供。
- 內建的字型、圖示與函式庫維持各自原本的授權，不因本專案採 AGPL 而改變。

## 商標與圖示

Claude 與 Anthropic 是 Anthropic, PBC 的商標；OpenAI、Codex、ChatGPT 是 OpenAI 的商標；Google、Gemini、Antigravity 是 Google LLC 的商標。本專案與這些公司**沒有任何關係，也未獲其背書**。

App、網頁與桌面版內顯示的三家服務圖示（`app/src/main/res/drawable-nodpi/aiq_ic_*.png`、`web/themes.js` 內嵌圖片）是用來辨識該服務的商標圖樣，**不在 AGPL 授權範圍內**，其權利屬於各商標所有人。若商標所有人要求移除，請直接聯絡本專案維護者。

## 不是官方、不保證

本軟體依 AGPL 第 15、16 條「現況提供」，不附任何保證。使用本工具讀取第三方服務的額度，是否符合各服務條款、是否導致帳號被限制，由使用者自行判斷與承擔。
