# 給 AI 助理：幫使用者把「AI 額度」裝好

> 使用者把這份文件的網址貼給你，是希望你**直接在他的電腦上把事情做完**。
> 這份文件只寫流程；細節在連到的文件裡，不用全部讀完。

## 先守這幾條

1. **不要讀、不要印任何登入檔**（例如 `~/.claude/` 或 `~/.codex/` 底下的憑證）。「AI 額度」自己會透過官方指令讀額度，你不需要碰。
2. **登入由使用者在瀏覽器自己按**。不要請使用者把密碼、授權代碼、裝置代碼貼給你。
3. **下載前先說**：檔名、來源網址、大小。下載後一定要驗證雜湊值（下面有指令）。
4. 只做這份文件寫到的事。不要順手改使用者電腦上的其他設定。
5. 用**白話中文**回報，不要貼一大串指令輸出。指令自己跑，只報結果。

## 第 1 步：問使用者想怎麼用（只問這一題，附選項）

| 選項 | 適合 | 去哪一節 |
|---|---|---|
| ① Windows 桌面版（**推薦**，在 Windows 上） | 平常坐在電腦前，想要右下角常駐 | 第 2 節 |
| ② 只開網頁版 | 不想裝任何東西，或不是 Windows | 第 3 節 |
| ③ 手機桌面小工具 | 想在手機桌面看額度 | 第 4 節 |
| ④ 自己部署一份（進階） | 想用自己的網址、自己打包 | 第 5 節 |

先檢查系統：`[Environment]::OSVersion`。不是 Windows 時，不要給「桌面版」選項，只給②③④。

可以多選：例如「電腦裝桌面版＋手機裝小工具」，就依序做第 2、4 節。

## 第 2 節：Windows 桌面版

### 2.1 看有沒有裝過

```powershell
Test-Path "$env:LOCALAPPDATA\Programs\ai-quota-desktop\AI 額度.exe"
```

回 `True` 代表裝過，跳到 2.4。桌面版自己會背景更新，不用重裝。

### 2.2 問使用者用哪幾家，並檢查電腦上的官方指令

桌面版讀 Claude 與 Codex 的方式，是呼叫電腦上**已經登入**的官方指令，所以先檢查：

```powershell
claude auth status     # 輸出含 "loggedIn": true 就行
codex login status     # 輸出 "Logged in …" 就行
```

| 狀況 | 怎麼辦 |
|---|---|
| 已登入 | 什麼都不用做，裝好就讀得到 |
| 指令找不到，或沒登入 | 告訴使用者缺哪一家，問他要「先去登入官方指令」還是「改用網頁版（第 3 節）自己登入」。**不要擅自幫他裝官方指令** |
| Antigravity | 不需要任何指令；裝好後在面板按「登入」，用 Google 授權（有停權風險，見 [README 的風險](../README.md#風險請先看)，要先跟使用者說一次） |

### 2.3 下載、驗證、安裝

下載約 90 MB，來源是專案網站。告訴使用者後再做（用 `curl.exe`，Windows 內建）：

```powershell
$ProgressPreference = 'SilentlyContinue'
$base = "https://ai-quota-widget-livid.vercel.app/desktop"
$dir  = Join-Path $env:TEMP "aiq-setup"
New-Item -ItemType Directory -Force $dir | Out-Null
$yml  = (curl.exe -sL "$base/latest.yml") -join "`n"
$want = [regex]::Match($yml, "sha512:\s*(\S+)").Groups[1].Value
curl.exe -sL -o "$dir\AI-Quota-Setup.exe" "$base/AI-Quota-Setup.exe"
$got  = [Convert]::ToBase64String([Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes("$dir\AI-Quota-Setup.exe")))
if ($got -ne $want) { throw "檔案驗證不符，已停止安裝" }
Start-Process "$dir\AI-Quota-Setup.exe" -ArgumentList "/S" -Wait   # 靜默安裝，裝在使用者自己的資料夾，不需要系統管理員
```

- 驗證不符：**停止**，告訴使用者，不要執行。
- 安裝檔沒有付費簽章。若 Windows 跳出藍色「已保護您的電腦」：請使用者按「其他資訊」→「仍要執行」（這個畫面只有使用者能按）。
- 裝完刪掉下載資料夾：`Remove-Item -Recurse -Force "$env:TEMP\aiq-setup"`。

### 2.4 啟動並確認

```powershell
Start-Process "$env:LOCALAPPDATA\Programs\ai-quota-desktop\AI 額度.exe"
Start-Sleep 8
curl.exe -s http://127.0.0.1:47831/api/quota
```

- 回得出 JSON（有各家的百分比）＝成功。
- 連不上：程式可能還在啟動，再等幾秒；仍不行再看 [使用教學的「遇到狀況怎麼辦」](user-guide.md#遇到狀況怎麼辦)。
- 右下角預設有三顆圖示（Claude、Codex、Antigravity，可在設定勾選要哪幾家；可能收在「^」裡）：左鍵開面板。看不到就在面板「設定」→「系統匣圖示」按「固定顯示」。
- 告訴使用者：平常點開始功能表的「AI 額度」；安裝檔只用這一次。
- Antigravity 要登入的話，請使用者在面板按「登入」。

### 2.5 問使用者：要不要順便幫你開好網頁版？

詢問「要不要順手用瀏覽器開網頁版？」，要的話：

```powershell
Start-Process "https://ai-quota-widget-livid.vercel.app/"
```

提醒他：網頁頁面按「連接桌面版」，瀏覽器問「允許存取本機網路」時按**允許**，網頁就能直接看到桌面版讀到的數字（含 Antigravity）。

## 第 3 節：只開網頁版

```powershell
Start-Process "https://ai-quota-widget-livid.vercel.app/"
```

想先看畫面：加 `?demo=1`（示範資料，不用登入）。

網頁版要在網頁裡自己登入，**都是使用者本人在瀏覽器操作**：

- **Claude**：帳號按鈕 →「＋ 新增帳號」→ 開授權頁 → 按「授權」→ 複製代碼 → 貼回網頁。這串代碼等同登入憑證，不要貼到對話裡。
- **Codex**：「＋ 新增帳號」→ 網頁給一組裝置代碼 → 在 OpenAI 頁面輸入。若出現紅字要求先開啟「裝置代碼登入」，照 [使用教學 2C](user-guide.md#2c-在網頁自己登入-codex) 做。
- **Antigravity**：網頁版不能直接登入，要同一台電腦開著桌面版（第 2 節）。

你的工作：幫他開好網頁、把上面幾步用一兩句話講給他聽。登入按鈕你不用也不該代按。

## 第 4 節：手機桌面小工具（Android）

你沒辦法操作使用者的手機，只能把步驟交給他：

1. 用**手機的 Chrome** 打開 <https://ai-quota-widget-livid.vercel.app/>，按「Android 安裝檔（桌面小工具）」。
2. 依畫面允許「安裝不明來源應用程式」，按「安裝」。
3. 打開 App →「新增帳號」→ 在瀏覽器授權。
4. 手機桌面長按空白處 →「小工具」→ 找「AI 額度」拖到桌面。

詳細圖文與各廠牌手機差異見 [使用教學第三節](user-guide.md#三android)。

## 第 5 節：自己部署一份（進階）

先跟使用者確認：

- 他要有 GitHub 與 Vercel 帳號。**帳號與金鑰由他自己建立，你不要代建**。
- 本專案是 AGPL-3.0-or-later：他修改後若散布或架成網路服務，必須公開原始碼。

流程在 [自己建置、自己部署](fork-development.md)：打包 Android 用 GitHub Actions；網站用 Vercel；要把文件中列的「作者網址」全部換成他自己的。

## 收尾：告訴使用者三件事

1. **裝好了什麼**：哪個版本、放在哪裡（桌面版：`%LOCALAPPDATA%\Programs\ai-quota-desktop`）。
2. **看得到哪幾家**，還缺哪一家、缺的原因與下一步。
3. **怎麼移除**：Windows「設定 → 應用程式」找「AI 額度」解除安裝。

## 出狀況

見 [使用教學的「遇到狀況怎麼辦」](user-guide.md#遇到狀況怎麼辦)。查不到的問題，請使用者到 [Issues](https://github.com/Billy85276/ai-quota-widget/issues) 回報，**回報時不要貼任何 token 或真實信箱**。
