!define REPOWEFT_GIT_SCRIPT "${__FILEDIR__}\ensure-git.ps1"

; Installer strings use NSIS language resources; the first release ships English.
LangString RepoWeftGitChecking 1033 "Checking for Git..."
LangString RepoWeftGitMissing 1033 "RepoWeft needs Git for local repositories. Download Git for Windows and open its installation wizard now?$\r$\n$\r$\nChoose Yes to continue, No to open the manual download page, or Cancel to stop setup."
LangString RepoWeftGitDownloading 1033 "Downloading and verifying Git for Windows. Complete the Git installation wizard to continue..."
LangString RepoWeftGitFailed 1033 "Git could not be downloaded, verified, or installed. Check your connection and access to GitHub, or review the setup log.$\r$\n$\r$\nChoose Yes to retry, No to open the manual download page, or Cancel to stop setup."
LangString RepoWeftGitRequired 1033 "Git is required for unattended installation. Install Git for Windows first, then run RepoWeft setup again."
LangString RepoWeftGitFound 1033 "Git is ready. Continuing RepoWeft installation."

Function RepoWeftEnsureGit
  Push $0
  Push $R0
  Push $R1
  Push $R2
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=ensure-git.ps1 "${REPOWEFT_GIT_SCRIPT}"
  DetailPrint "$(RepoWeftGitChecking)"
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\ensure-git.ps1" -CheckOnly -ResultPath "$PLUGINSDIR\git.ini"'
  Pop $R0
  ${If} $R0 == 0
    Goto repoweft_git_ready
  ${EndIf}
  ; Hooks are included before Tauri declares its variables. Parse unattended
  ; switches ourselves instead of referencing template-private variables.
  StrCpy $R1 0
  ClearErrors
  ${GetOptions} $CMDLINE "/P" $R2
  ${IfNot} ${Errors}
    StrCpy $R1 1
  ${EndIf}
  ClearErrors
  ${GetOptions} $CMDLINE "/UPDATE" $R2
  ${IfNot} ${Errors}
    StrCpy $R1 1
  ${EndIf}
  ${If} ${Silent}
  ${OrIf} $R1 == 1
    DetailPrint "$(RepoWeftGitRequired)"
    SetErrorLevel 1
    Abort
  ${EndIf}
  MessageBox MB_ICONQUESTION|MB_YESNOCANCEL|MB_DEFBUTTON1 "$(RepoWeftGitMissing)" IDYES repoweft_git_install IDNO repoweft_git_manual
  Goto repoweft_git_abort

  repoweft_git_install:
    DetailPrint "$(RepoWeftGitDownloading)"
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\ensure-git.ps1" -ResultPath "$PLUGINSDIR\git.ini"'
    Pop $R0
    ${If} $R0 == 0
      Goto repoweft_git_ready
    ${EndIf}
    MessageBox MB_ICONEXCLAMATION|MB_YESNOCANCEL|MB_DEFBUTTON1 "$(RepoWeftGitFailed)" IDYES repoweft_git_install IDNO repoweft_git_manual
    Goto repoweft_git_abort

  repoweft_git_manual:
    ExecShell "open" "https://gitforwindows.org/"
  repoweft_git_abort:
    SetErrorLevel 1
    Abort

  repoweft_git_ready:
    ReadINIStr $R1 "$PLUGINSDIR\git.ini" "Git" "CommandDirectory"
    ${If} $R1 != ""
      ReadEnvStr $R2 "PATH"
      System::Call 'kernel32::SetEnvironmentVariableW(w "PATH", w "$R1;$R2") i .r0'
    ${EndIf}
    DetailPrint "$(RepoWeftGitFound)"
    SetOutPath "$INSTDIR"
    Pop $R2
    Pop $R1
    Pop $R0
    Pop $0
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  Call RepoWeftEnsureGit
!macroend
