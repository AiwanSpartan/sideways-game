; Builds SIDEWAYS-Setup.exe: a small installer that downloads the game in pieces (see pack.ps1).
; makensis /DVERSION=1.3.0 /DMANIFEST=<manifest.json> /DBASE=<web folder> /DSIZE_KB=<installed size> /DOUTFILE=<setup.exe> sideways.nsi
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!define MUI_ICON "${__FILEDIR__}\icon.ico"
!define MUI_UNICON "${__FILEDIR__}\icon.ico"

Name "SIDEWAYS"
OutFile "${OUTFILE}"
RequestExecutionLevel user          ; installs for this user only, no admin prompt
InstallDir "$LOCALAPPDATA\Programs\SIDEWAYS"
SetCompressor /SOLID lzma
ShowInstDetails show
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SIDEWAYS"

!define MUI_WELCOMEPAGE_TEXT "This downloads and installs SIDEWAYS ${VERSION}. It is a big download, so plug in your PC and use good Wi-Fi.$\r$\n$\r$\nIf it gets interrupted, just run this installer again and it carries on."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SIDEWAYS.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section
  AddSize ${SIZE_KB}
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "${__FILEDIR__}\download.ps1"
  File /oname=manifest.json "${MANIFEST}"
  SetOutPath "$INSTDIR"
  DetailPrint "Downloading the game in the other window..."
  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\download.ps1" -Base "${BASE}" -Manifest "$PLUGINSDIR\manifest.json" -Dir "$INSTDIR"' $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION "The download did not finish. Run this installer again and it carries on where it stopped."
    Abort
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\SIDEWAYS.lnk" "$INSTDIR\SIDEWAYS.exe"
  CreateShortcut "$DESKTOP\SIDEWAYS.lnk" "$INSTDIR\SIDEWAYS.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "SIDEWAYS"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\SIDEWAYS.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\SIDEWAYS.lnk"
  Delete "$DESKTOP\SIDEWAYS.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
