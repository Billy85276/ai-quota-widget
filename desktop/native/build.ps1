# 用 Windows 內建的編譯器把 taskbar.cs 編成 taskbar.exe（不需要安裝任何東西）。
# 用法：pwsh -File desktop/native/build.ps1 [輸出路徑]
param([string]$Out = (Join-Path $PSScriptRoot "taskbar.exe"))
$ErrorActionPreference = "Stop"
$net = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319"
$refs = "UIAutomationClient.dll", "UIAutomationTypes.dll", "WindowsBase.dll" | ForEach-Object { "/reference:" + (Join-Path $net "WPF\$_") }
& (Join-Path $net "csc.exe") /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 "/win32icon:$(Join-Path $PSScriptRoot '..\assets\icon.ico')" "/out:$Out" $refs (Join-Path $PSScriptRoot "taskbar.cs")
if ($LASTEXITCODE -ne 0) { throw "taskbar.cs 編譯失敗" }
Get-Item $Out | Select-Object Name, Length
