$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\src-tauri\installer\ensure-git.ps1')

function Assert-True($Value, [string]$Message) { if (!$Value) { throw $Message } }
function Assert-Throws([scriptblock]$Action, [string]$Message) {
    $failed = $false
    try { & $Action | Out-Null } catch { $failed = $true }
    Assert-True $failed $Message
}

$testRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('RepoWeft-GitTests-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
try {
    $fixture = Join-Path $testRoot 'fixture.exe'
    [System.IO.File]::WriteAllText($fixture, 'installer fixture')
    $digest = 'sha256:' + (Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash.ToLowerInvariant()
    $asset = [PSCustomObject]@{
        name = 'Git-2.50.0-64-bit.exe'
        browser_download_url = 'https://github.com/git-for-windows/git/releases/download/v2.50.0.windows.1/Git-2.50.0-64-bit.exe'
        digest = $digest
    }
    $release = [PSCustomObject]@{ draft = $false; prerelease = $false; assets = @($asset) }
    Assert-True ((Get-RepoWeftGitAsset $release).name -eq $asset.name) 'Select the stable x64 installer'
    Test-RepoWeftDownload $fixture $digest
    Assert-Throws { Test-RepoWeftDownload $fixture ('sha256:' + ('0' * 64)) } 'Reject changed download bytes'
    $asset.browser_download_url = 'https://example.com/Git-2.50.0-64-bit.exe'
    Assert-Throws { Get-RepoWeftGitAsset $release } 'Reject an unofficial installer URL'
    $asset.browser_download_url = 'https://github.com/git-for-windows/git/releases/download/v2.50.0.windows.1/Git-2.50.0-64-bit.exe'
    $asset.digest = $null
    Assert-Throws { Get-RepoWeftGitAsset $release } 'Reject a missing checksum'
    $asset.digest = $digest
    $release.prerelease = $true
    Assert-Throws { Get-RepoWeftGitAsset $release } 'Reject prereleases'
    $release.prerelease = $false
    Assert-True (!(Find-RepoWeftGit -PathEntries @() -InstallRoots @())) 'An empty search must not find Git'

    # The remaining scenarios use mocks, never a real network request or installer.
    $script:FoundGit = Join-Path $testRoot 'Git 工具\cmd'
    $script:ReleaseFixture = $release
    $script:Requests = 0; $script:Installs = 0; $script:NetworkFailure = $false; $script:CorruptDownload = $false
    $script:DownloadedDirectory = $null
    $script:SetupExitCode = 0; $script:LeaveGitMissing = $false
    function Find-RepoWeftGit { return $script:FoundGit }
    function Invoke-RestMethod { $script:Requests++; if ($script:NetworkFailure) { throw 'Network unavailable' }; return $script:ReleaseFixture }
    function Invoke-WebRequest {
        param([switch]$UseBasicParsing, $Uri, $OutFile, $TimeoutSec, $UserAgent)
        $script:DownloadedDirectory = Split-Path $OutFile
        [System.IO.File]::WriteAllText($OutFile, $(if ($script:CorruptDownload) { 'changed' } else { 'installer fixture' }))
    }
    function Start-Process {
        $script:Installs++
        if ($script:SetupExitCode -eq 0 -and !$script:LeaveGitMissing) { $script:FoundGit = Join-Path $testRoot 'Git 工具\cmd' }
        return [PSCustomObject]@{ ExitCode = $script:SetupExitCode }
    }
    $result = Join-Path $testRoot 'git.ini'
    Assert-True ((Invoke-RepoWeftEnsureGit -Check $true -OutputFile $result) -eq 0) 'Reuse an existing Git installation'
    Assert-True ($script:Requests -eq 0 -and $script:Installs -eq 0) 'Existing Git must not trigger downloads or installation'
    Assert-True (([System.IO.File]::ReadAllText($result)).Contains('Git 工具')) 'Preserve Unicode installation paths'

    $script:FoundGit = $null
    Assert-True ((Invoke-RepoWeftEnsureGit -Check $true -OutputFile $null) -eq 10) 'Report missing Git during the check'
    Assert-True ($script:Requests -eq 0) 'The check-only path must work offline'

    $script:NetworkFailure = $true
    $output = @(Invoke-RepoWeftEnsureGit -Check $false -OutputFile $null)
    Assert-True ($output[-1] -eq 20 -and $script:Installs -eq 0) 'Network failures must not start an installer'
    $script:NetworkFailure = $false; $script:CorruptDownload = $true
    $output = @(Invoke-RepoWeftEnsureGit -Check $false -OutputFile $null)
    Assert-True ($output[-1] -eq 20 -and $script:Installs -eq 0) 'Verify download bytes before running the installer'
    Assert-True (!(Test-Path -LiteralPath $script:DownloadedDirectory)) 'Remove failed temporary downloads'

    $script:CorruptDownload = $false; $script:SetupExitCode = 1
    $output = @(Invoke-RepoWeftEnsureGit -Check $false -OutputFile $null)
    Assert-True ($output[-1] -eq 20 -and !$script:FoundGit) 'Cancellation must not report a successful installation'
    $script:SetupExitCode = 0; $script:LeaveGitMissing = $true
    $output = @(Invoke-RepoWeftEnsureGit -Check $false -OutputFile $null)
    Assert-True ($output[-1] -eq 20) 'Recheck Git even when the installer reports success'
    $script:LeaveGitMissing = $false
    $output = @(Invoke-RepoWeftEnsureGit -Check $false -OutputFile $result)
    Assert-True ($output[-1] -eq 0 -and $script:Installs -eq 3) 'Retry a failed download and recheck Git after installation'
    Assert-True (!(Test-Path -LiteralPath $script:DownloadedDirectory)) 'Remove successful temporary downloads'
    Write-Output 'Git prerequisite tests passed: existing/missing Git, offline checks, network failures, official assets, checksum verification, retry, Unicode paths, and cleanup.'
} finally {
    $resolved = [System.IO.Path]::GetFullPath($testRoot)
    $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (!$resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -or [System.IO.Path]::GetFileName($resolved) -notmatch '^RepoWeft-GitTests-[0-9a-f]{32}$') { throw 'Unsafe test cleanup path' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
