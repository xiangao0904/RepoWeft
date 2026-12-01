; Compile with /DREPOWEFT_TEST_OUTPUT=<exe> and /DREPOWEFT_TEST_REPORT=<txt>.
; This silent probe reuses installed Git and aborts if it is missing; it never
; installs RepoWeft or Git and writes only its temporary files and report.
Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "RepoWeft Git prerequisite smoke test"
OutFile "${REPOWEFT_TEST_OUTPUT}"
!include MUI2.nsh
!include FileFunc.nsh
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!include "..\src-tauri\installer\git-hooks.nsh"

Section
  InitPluginsDir
  StrCpy $INSTDIR "$PLUGINSDIR\RepoWeftSmoke"
  Call RepoWeftEnsureGit
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /D /C "git --version"'
  Pop $0
  Pop $1
  ${If} $0 != 0
    SetErrorLevel 2
    Quit
  ${EndIf}
  FileOpen $2 "${REPOWEFT_TEST_REPORT}" w
  FileWrite $2 "$1"
  FileClose $2
SectionEnd
