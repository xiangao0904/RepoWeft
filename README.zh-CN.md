<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="80" height="80" alt="RepoWeft" />
  <h1>RepoWeft</h1>
  <p>在同一个桌面工作区中，管理本地与 SSH 服务器上的 Git 仓库。</p>
  <p>
    <a href="https://repoweft.huliawsl.workers.dev/">官方网站</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/releases/latest">下载最新版本</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/issues">反馈问题</a>
  </p>
  <p><a href="README.md">English</a></p>
</div>

## 简介

RepoWeft 是基于 Tauri、React 和 TypeScript 的桌面 Git 客户端，用于统一管理本地仓库与 SSH 服务器上的仓库。远程 Git 命令在目标服务器上执行，无需先同步到本地。

## 功能

- 本地仓库的打开、克隆与初始化；通过 SSH 访问和管理远程仓库；支持最近访问、收藏及多仓库同时打开。
- 提交历史图、分支与标签标识、提交搜索、文件差异、文件历史及逐行归属查询。
- 暂存与取消暂存、提交、修改最近一次提交；未跟踪文件可忽略或批量删除，删除前会确认。
- 分支的创建、切换、重命名与删除，包括从 HEAD 创建分支和创建孤立分支；支持合并、变基、重置、还原、拣选及提交信息编辑。
- Fetch、Pull、Push；首次推送自动设置上游分支；冲突解决支持选择版本或手动编辑。
- 标签与贮藏的创建、推送、应用、恢复及删除。
- GitHub 设备授权登录、多账号管理；支持个人访问令牌及系统已有的 Git / SSH 凭据。
- 内置终端、命令面板与可自定义快捷键；提供深浅主题及中英文界面。

## 安装

从 [GitHub Releases](https://github.com/xiangao0904/RepoWeft/releases/latest) 下载 `RepoWeft_0.1.1_x64-setup.exe` 并安装。安装程序会复用已有 Git；缺少时，经确认后下载并校验官方 Git for Windows 安装程序，打开 Git 安装向导，完成后继续安装 RepoWeft。下载失败时可以重试，或从 [gitforwindows.org](https://gitforwindows.org/) 手动安装 Git。WebView2 运行时由安装程序按需安装。

## 从源码构建

环境要求：Node.js 24、pnpm 11、Rust stable，以及对应平台的 [Tauri 开发环境](https://v2.tauri.app/start/prerequisites/)。Windows 开发另需 Microsoft C++ Build Tools 与 WebView2。

```powershell
git clone https://github.com/xiangao0904/RepoWeft.git
cd RepoWeft
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm dev` 仅启动前端预览，无法执行桌面端 Git 操作。`pnpm desktop:build` 生成可执行文件但不打包安装包，Windows 下产物通常位于 `src-tauri/target/release/repoweft.exe`。

测试命令：

```powershell
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## 打包发行版

先添加 `docs/releases/vX.Y.Z.md`，提供更新签名私钥，然后运行：

```powershell
pnpm release:pack 0.1.0
```

在 Windows 上，脚本默认读取 `%LOCALAPPDATA%\RepoWeft\signing\updater.key`。也可以设置 `TAURI_SIGNING_PRIVATE_KEY` 或传入 `--key-file <path>` 来指定其他私钥。

命令会更新项目文件中的版本号，构建并签名安装包，再把待上传文件整理到 `release/v0.1.0`。将安装包、`.sig` 文件和 `latest.json` 上传到 GitHub Release，并用 `release-notes.md` 作为说明。也可以改用 `--key-file .\repoweft.key` 指定私钥，或用 `--reuse-built` 打包已经签名好的安装包。

安装 [GitHub CLI](https://cli.github.com/)，首次使用先运行 `gh auth login` 登录。打包后，提交并推送对应的源码，再执行：

```powershell
pnpm release:publish 0.1.0
```

脚本会自动读取 `release-notes.md`，上传安装包、签名、更新清单和校验值，再发布为最新版本。加 `--draft` 可保留草稿。上传失败时保留草稿，重新执行即可补传；已正式发布的版本不会覆盖。版本文件已经提交并推送时，也可以在 `release:pack` 后加 `--publish` 或 `--draft`。

## 更新

在“设置 → 关于与更新”中可手动检查更新。启动自动检查默认启用，网络不可用时会静默跳过。更新包经签名校验后需用户确认才会重启安装，安装前应结束 Git 操作并关闭终端。自动更新依赖对 GitHub Releases 的访问，也可手动下载安装包升级。
