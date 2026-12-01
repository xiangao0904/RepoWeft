param([switch]$CheckOnly, [string]$ResultPath)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Test-RepoWeftGit([string]$Executable) {
    if (!(Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo.FileName = $Executable
    $process.StartInfo.Arguments = '--version'
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.CreateNoWindow = $true
    $process.StartInfo.RedirectStandardOutput = $true
    $process.StartInfo.RedirectStandardError = $true
    try {
        if (!$process.Start()) { return $false }
        if (!$process.WaitForExit(5000)) { $process.Kill(); $process.WaitForExit(); return $false }
        return $process.ExitCode -eq 0 -and $process.StandardOutput.ReadToEnd() -match '^git version '
    } catch { return $false }
    finally { $process.Dispose() }
}

function Get-RepoWeftGitRoots {
    foreach ($hive in @([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryHive]::LocalMachine)) {
        foreach ($view in @([Microsoft.Win32.RegistryView]::Registry64, [Microsoft.Win32.RegistryView]::Registry32)) {
            $base = $null; $key = $null
            try {
                $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
                $key = $base.OpenSubKey('Software\GitForWindows')
                if ($key) { $value = $key.GetValue('InstallPath'); if ($value) { [string]$value } }
            } catch { } finally { if ($key) { $key.Dispose() }; if ($base) { $base.Dispose() } }
        }
    }
    if ($env:ProgramW6432) { Join-Path $env:ProgramW6432 'Git' }
    if ($env:ProgramFiles) { Join-Path $env:ProgramFiles 'Git' }
    if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs\Git' }
}

function Find-RepoWeftGit {
    param([string[]]$PathEntries = ($env:PATH -split ';'), [string[]]$InstallRoots = @(Get-RepoWeftGitRoots))
    $candidates = @($PathEntries | Where-Object { $_ } | ForEach-Object { Join-Path $_ 'git.exe' })
    $candidates += @($InstallRoots | Where-Object { $_ } | ForEach-Object { Join-Path $_ 'cmd\git.exe' })
    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        if (Test-RepoWeftGit $candidate) { return [System.IO.Path]::GetDirectoryName([System.IO.Path]::GetFullPath($candidate)) }
    }
    return $null
}

function Get-RepoWeftGitAsset($Release) {
    if ($Release.draft -or $Release.prerelease) { throw 'Expected a stable Git for Windows release.' }
    $assets = @($Release.assets | Where-Object { $_.name -match '^Git-[0-9][0-9.]*-64-bit\.exe$' })
    if ($assets.Count -ne 1) { throw 'The official Windows x64 Git installer could not be identified.' }
    $asset = $assets[0]
    if ($asset.browser_download_url -notmatch '^https://github\.com/git-for-windows/git/releases/download/[^/]+/Git-[0-9][0-9.]*-64-bit\.exe$') {
        throw 'The Git installer URL is not an official release URL.'
    }
    if ($asset.digest -notmatch '^sha256:[0-9a-fA-F]{64}$') { throw 'The official release does not provide a SHA-256 checksum.' }
    return $asset
}

function Test-RepoWeftDownload([string]$File, [string]$Digest) {
    if ($Digest -notmatch '^sha256:([0-9a-fA-F]{64})$') { throw 'Invalid SHA-256 checksum.' }
    $expected = $Matches[1]
    if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $expected) { throw 'The Git installer checksum does not match the official release.' }
}

function Save-RepoWeftGitResult([string]$Directory, [string]$OutputFile) {
    if ($OutputFile) {
        # NSIS ReadINIStr uses the Windows INI API, which supports UTF-16 BOM files.
        [System.IO.File]::WriteAllText($OutputFile, "[Git]`r`nCommandDirectory=$Directory`r`n", [System.Text.Encoding]::Unicode)
    }
}

function Invoke-RepoWeftEnsureGit {
    param([bool]$Check, [string]$OutputFile)
    $downloadDirectory = $null
    try {
        $directory = Find-RepoWeftGit
        if ($directory) { Save-RepoWeftGitResult $directory $OutputFile; return 0 }
        if ($Check) { return 10 }

        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' -TimeoutSec 20 -Headers @{ Accept = 'application/vnd.github+json' } -UserAgent 'RepoWeft-Installer'
        $asset = Get-RepoWeftGitAsset $release
        # Each attempt owns its own temporary directory; never reuse a previous download.
        $downloadDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ('RepoWeft-Git-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $downloadDirectory | Out-Null
        $installer = Join-Path $downloadDirectory 'Git-setup.exe'
        Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $installer -TimeoutSec 300 -UserAgent 'RepoWeft-Installer'
        Test-RepoWeftDownload $installer $asset.digest

        # Keep the official Git wizard visible so users can review its license and options.
        $setup = Start-Process -FilePath $installer -ArgumentList @('/NORESTART', '/o:PathOption=Cmd') -Wait -PassThru
        if ($setup.ExitCode -notin @(0, 3010)) { throw "Git setup did not complete (exit code $($setup.ExitCode))." }
        $directory = Find-RepoWeftGit
        if (!$directory) { throw 'Git setup finished, but a working Git executable was not found.' }
        Save-RepoWeftGitResult $directory $OutputFile
        return 0
    } catch {
        [Console]::Error.WriteLine($_.Exception.Message)
        return 20
    } finally {
        if ($downloadDirectory -and (Test-Path -LiteralPath $downloadDirectory)) {
            # This path is created locally above, never obtained from release metadata.
            $resolved = [System.IO.Path]::GetFullPath($downloadDirectory)
            $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
            if ($resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and [System.IO.Path]::GetFileName($resolved) -match '^RepoWeft-Git-[0-9a-f]{32}$') {
                Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    exit (Invoke-RepoWeftEnsureGit -Check ([bool]$CheckOnly) -OutputFile $ResultPath)
}
