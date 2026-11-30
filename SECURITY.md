# 安全政策

## 回報弱點

請用 GitHub 的私密回報：<https://github.com/Billy85276/ai-quota-widget/security/advisories/new>。請不要把弱點細節貼在公開的 Issue。

回報時請附上：版本（App 版本號、桌面版版本、或網頁）、平台、重現步驟、可能的影響。**請遮掉任何權杖、授權碼、金鑰與個人帳號資料**，不需要提供真實憑證就能回報。

## 這個專案處理什麼敏感資料

- 各服務的登入權杖（OAuth access／refresh token）。Android 版用 Android Keystore 加密保存；網頁版存在該瀏覽器的 localStorage（沒有加密）；桌面版：Claude、Codex 自己不保存，沿用官方命令列工具的登入；Antigravity 的更新權杖用 Windows 帳戶加密存在本機。
- 網頁版的轉送函式會讓權杖經過站台記憶體，但程式碼不記錄、不儲存。細節與信任模型見 [docs/privacy-and-architecture.md](docs/privacy-and-architecture.md)。

## 已知限制

- Windows 安裝檔沒有付費程式碼簽章；自動更新的雜湊值來自同一個下載站台。站台被入侵時，攻擊者可以推出惡意安裝檔。想避開這點：自己從原始碼建置，或把更新來源換成自己的站台。
- Android 版與桌面版讀取 Antigravity 時，都會送出相容官方用戶端的識別碼與標頭，有帳號被限制的風險。

上游專案（Android 底座）的安全模型文件在 [docs/security.md](docs/security.md)；上游原本的回報說明保留在 [docs/security-policy.upstream.md](docs/security-policy.upstream.md)。
