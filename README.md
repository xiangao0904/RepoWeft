<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="80" height="80" alt="RepoWeft" />
  <h1>RepoWeft</h1>
  <p>在同一个桌面工作区中，管理本地与 SSH 服务器上的 Git 仓库。</p>
  <p>
    <a href="https://repoweft.huliawsl.workers.dev/">官方网站</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/releases/latest">下载最新版本</a> ·
    <a href="https://github.com/xiangao0904/RepoWeft/issues">反馈问题</a>
  </p>
</div>

## 简介

RepoWeft 是基于 Tauri、React 和 TypeScript 的桌面 Git 客户端，用于统一管理本地仓库与 SSH 服务器上的仓库。远程 Git 命令在目标服务器上执行，无需先同步到本地。

当前版本 v0.1.0，提供 Windows x64 安装包。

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

从 [GitHub Releases](https://github.com/xiangao0904/RepoWeft/releases/latest) 下载 `RepoWeft_0.1.0_x64-setup.exe` 并安装。运行前需安装 [Git for Windows](https://gitforwindows.org/)，并确认 `git --version` 可用；WebView2 运行时由安装程序按需安装。发布包中的 `.sig` 与 `latest.json` 用于自动更新，无需手动处理。

首次启动后可选择打开、克隆或初始化仓库。通过 SSH 管理远程仓库时，本机需具备 `ssh` 客户端，目标服务器需安装 Git；服务器配置参见应用内的服务器页面。访问 GitHub 私有仓库时，可在账号菜单中登录并安装 RepoWeft GitHub App，或配置其他适用的凭据。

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

## 更新

在“设置 → 关于与更新”中可手动检查更新。启动自动检查默认启用，网络不可用时会静默跳过。更新包经签名校验后需用户确认才会重启安装，安装前应结束 Git 操作并关闭终端。自动更新依赖对 GitHub Releases 的访问，也可手动下载安装包升级。

## 已知限制

v0.1.0 仅覆盖基础 Git 工作流，尚不支持完整的交互式变基编排、按行或按块暂存、子模块与 Git LFS 管理，以及 GitHub Pull Request / Issue 管理界面。复杂操作可通过内置终端完成。正式安装包目前仅提供 Windows x64 版本。

提交问题请提供应用版本、操作系统、复现步骤与实际结果；截图或日志中的令牌、密码等凭据信息请先移除。
