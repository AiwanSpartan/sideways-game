; Builds SIDEWAYS-Setup.exe from the exported game.
; makensis /DVERSION=1.0.0 /DSOURCE=<export folder> /DOUTFILE=<setup.exe> sideways.nsi
Unicode true
!include "MUI2.nsh"
!define MUI_ICON "${__FILEDIR__}\icon.ico"
!define MUI_UNICON "${__FILEDIR__}\icon.ico"

Name "SIDEWAYS"
OutFile "${OUTFILE}"
RequestExecutionLevel user          ; installs for this user only, no admin prompt
InstallDir "$LOCALAPPDATA\Programs\SIDEWAYS"
SetCompressor /SOLID lzma
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SIDEWAYS"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SIDEWAYS.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*.*"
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
