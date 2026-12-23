; 安裝檔的額外步驟：已經裝好的電腦又點到安裝檔時，先問要不要直接啟動程式。
; 自動更新（--updated）與靜默安裝（/S）不受影響；安裝檔比較新時直接升級，不多問。
!include "WordFunc.nsh"
!insertmacro VersionCompare

!macro customInit
  ${ifNot} ${Silent}
  ${andIfNot} ${isUpdated}
    ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${if} $R0 != ""
    ${andIf} ${FileExists} "$R1\${APP_EXECUTABLE_FILENAME}"
      ${VersionCompare} "${VERSION}" "$R0" $R2
      StrCpy $R3 ""
      ${if} $R2 == 0
        StrCpy $R3 "這是「安裝檔」，這台電腦已經裝好 ${PRODUCT_NAME} $R0 了。$\r$\n$\r$\n按「是」：直接啟動程式（平常請點開始選單或桌面上的「${PRODUCT_NAME}」）$\r$\n按「否」：重新安裝一次"
      ${elseIf} $R2 == 2
        StrCpy $R3 "這是舊版「安裝檔」（${VERSION}），這台電腦已經有比較新的 ${PRODUCT_NAME} $R0。$\r$\n$\r$\n按「是」：直接啟動程式（建議，這個安裝檔可以刪掉）$\r$\n按「否」：換回舊版 ${VERSION}"
      ${endIf}
      ${if} $R3 != ""
        MessageBox MB_YESNO|MB_ICONINFORMATION|MB_SETFOREGROUND|MB_TOPMOST "$R3" IDNO aiqInstallAnyway
        ExecShell "" "$R1\${APP_EXECUTABLE_FILENAME}"
        Quit
        aiqInstallAnyway:
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
