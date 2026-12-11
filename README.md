<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="80" height="80" alt="RepoWeft" />
  <h1>RepoWeft</h1>
  <p>Manage local and SSH-hosted Git repositories in a single desktop workspace.</p>
  <p>
    <a href="https://repoweft.huliawsl.workers.dev/">Website</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/releases/latest">Download</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/issues">Report an issue</a>
  </p>
  <p><a href="README.zh-CN.md">简体中文</a></p>
</div>

## Overview

RepoWeft is a desktop Git client built with Tauri, React and TypeScript. It manages local repositories and repositories on SSH servers in one workspace. Remote Git commands run on the target server, so no local clone is required.

## Features

- Open, clone and initialize local repositories; access and manage remote repositories over SSH; keep recent and favorite repositories, and work with several at once.
- Commit graph with branch and tag labels, commit search, file diffs, file history and line-by-line blame.
- Stage and unstage changes, commit, and amend the last commit; ignore or delete untracked files in bulk, with confirmation before deletion.
- Create, switch, rename and delete branches, including branches from HEAD and orphan branches; merge, rebase, reset, revert, cherry-pick and edit commit messages.
- Fetch, pull and push; set the upstream automatically on the first push; resolve conflicts by choosing a version or editing manually.
- Create, push and delete tags; save, apply, pop and drop stashes.
- GitHub device authorization login with multiple accounts; personal access tokens and existing system Git / SSH credentials are also supported.
- Built-in terminal, command palette and configurable shortcuts; light and dark themes, with English and Chinese UI.

## Installation

Download `RepoWeft_0.1.1_x64-setup.exe` from [GitHub Releases](https://github.com/xiangao0904/RepoWeft/releases/latest) and run it. Setup reuses an existing Git installation. If Git is missing, it offers to download and verify the official Git for Windows installer, opens its setup wizard, and continues once Git is ready. Failed downloads can be retried, or Git can be installed manually from [gitforwindows.org](https://gitforwindows.org/). WebView2 is installed by the setup program if needed.

## Building from source

Requirements: Node.js 24, pnpm 11, Rust stable, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Windows development also requires Microsoft C++ Build Tools and WebView2.

```powershell
git clone https://github.com/xiangao0904/RepoWeft.git
cd RepoWeft
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm dev` only previews the frontend and cannot run desktop Git operations. `pnpm desktop:build` produces an executable without bundling an installer; on Windows it is typically written to `src-tauri/target/release/repoweft.exe`.

Run tests with:

```powershell
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## Packaging a release

Add `docs/releases/vX.Y.Z.md`, provide the updater private key, then run:

```powershell
pnpm release:pack 0.1.0
```

On Windows, the script defaults to `%LOCALAPPDATA%\RepoWeft\signing\updater.key`. Set `TAURI_SIGNING_PRIVATE_KEY` or pass `--key-file <path>` to override it.

The command updates the version in the project files, builds and signs the installer, and writes the upload set to `release/v0.1.0`. Upload the installer, its `.sig` file and `latest.json` to the GitHub Release, using `release-notes.md` as the description. You can pass `--key-file .\repoweft.key` instead of the environment variable, or `--reuse-built` to package an installer that has already been signed.

Install [GitHub CLI](https://cli.github.com/) and run `gh auth login` once. After packaging, commit and push the matching source, then publish with:

```powershell
pnpm release:publish 0.1.0
```

The script reads `release-notes.md`, uploads the installer, signature, update manifest and checksums, then publishes the release as latest. Use `--draft` to keep a draft. Failed uploads leave a draft that can be retried; published releases are never overwritten. `release:pack` also accepts `--publish` or `--draft` when the version files are already committed and pushed.

## Updates

Use **Settings → About & Updates** to check for updates manually. Automatic checks on startup are enabled by default and fail silently when the network is unavailable. An update is installed only after its signature has been verified and you confirm the restart; finish any Git operations and close the terminal first. Automatic updates require access to GitHub Releases, but installers can always be downloaded manually.
