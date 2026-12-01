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

RepoWeft 是使用 Rust、Tauri、React 和 TypeScript 构建的桌面 Git 客户端。你可以浏览提交历史、查看差异、暂存文件和提交改动，也可以通过 SSH 直接操作服务器上的仓库。远程 Git 命令在对应服务器上执行。

首个发行版本为 **v0.1.0**，提供 **Windows x64 安装包**。

## 主要功能

- **本地与远程工作区**：打开、克隆和初始化本地仓库，通过 SSH 浏览和管理远程仓库；支持最近访问、收藏和多个已打开的仓库。
- **提交历史与差异**：提交关系图、分支和标签标记、提交搜索、文件差异，以及文件历史和逐行归属查询。
- **暂存与提交**：暂存、取消暂存、批量操作、修改上一次提交，以及工作目录文件的右键菜单。未跟踪文件支持忽略和批量删除，删除前会要求确认。
- **分支与历史操作**：创建、切换、重命名和删除分支，从当前 HEAD 创建分支、创建孤立分支，以及合并、变基、重置、还原、拣选和编辑提交信息。
- **同步与冲突处理**：Fetch、Pull、Push，首次推送设置上游分支，以及冲突版本选择和手动编辑。Pull 使用快进合并；强制推送使用 lease 检查远程状态。
- **标签与贮藏**：创建、推送和删除标签，保存、应用、恢复和删除贮藏。
- **GitHub 账号**：设备授权登录、多账号和仓库账号选择，也支持个人访问令牌及已有的系统 Git / SSH 凭据配置。
- **内置终端与快捷键**：在仓库目录打开终端，使用命令面板和可自定义的键盘快捷键。
- **外观与更新**：深色、浅色主题，中英文界面；手动检查更新和默认开启的启动检查。网络不可用时，自动检查会静默结束，不阻塞启动。

## 下载与开始使用

1. 从 [GitHub Releases](https://github.com/xiangao0904/RepoWeft/releases/latest) 下载 `RepoWeft_0.1.0_x64-setup.exe` 并安装。
2. 确保电脑已安装 [Git for Windows](https://gitforwindows.org/)，并且能在终端运行 `git --version`。Windows 界面使用 Microsoft Edge WebView2；安装程序会按需要处理运行环境。
3. 打开 RepoWeft，选择“打开仓库”“克隆仓库”或“初始化仓库”。
4. 操作 GitHub 私有仓库时，在账号菜单登录，并将 RepoWeft GitHub App 安装到需要访问的仓库；也可以选择适合该仓库的其他凭据方式。
5. 使用远程工作区时，确保本机能运行 `ssh`，且目标服务器已安装 Git。SSH 配置和主机连接说明见应用的服务器页面。

首次安装使用 Release 中的 `.exe` 文件即可，旁边的 `.sig` 和 `latest.json` 用于软件内更新。

## 更新

在 **设置 → 关于与更新** 中点击“检查更新”。“启动时自动检查更新”默认勾选，可随时关闭。

发现新版本后，可以查看更新说明、稍后处理或跳过该版本。确认下载后会显示进度，下载并通过签名校验后，再由你确认重启安装。安装前需要完成 Git 操作并关闭终端。手动检查失败时可以重试；启动自动检查失败不会弹窗。

自动更新需要能够访问 GitHub Releases。也可以随时从 Releases 页面下载安装包手动更新。

## 从源码运行

准备 Node.js 24、pnpm 11、Rust stable，以及对应平台的 [Tauri 开发环境](https://v2.tauri.app/start/prerequisites/)。Windows 开发还需要 Microsoft C++ Build Tools 和 WebView2。

```powershell
git clone https://github.com/xiangao0904/RepoWeft.git
cd RepoWeft
pnpm install --frozen-lockfile
pnpm tauri dev
```

只预览前端界面：

```powershell
pnpm dev
```

浏览器预览不能执行真实的桌面 Git 操作。开发构建不在启动时自动检查更新，也不执行更新安装。

构建独立桌面程序：

```powershell
pnpm desktop:build
```

该命令不生成安装包。Windows 输出通常位于 `src-tauri/target/release/repoweft.exe`。日常使用及操作 RepoWeft 自身源码仓库时，建议运行独立构建，避免开发模式的文件监视触发重启。

## 验证

```powershell
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Git 操作测试使用临时仓库和本地远程仓库。需要真实凭据、网络或独立控制台的测试按各自说明单独运行。

## 当前范围

v0.1.0 聚焦核心 Git 工作流。暂不提供完整的交互式变基编排、按行或按块暂存、子模块与 Git LFS 管理，以及 GitHub Pull Request / Issue 管理界面。可以通过内置终端完成更复杂的操作。

目前正式安装包面向 Windows x64，其他平台的安装包与更新流程尚未完成发行验证。

## 项目文档

- [运行与构建](docs/running.md)
- [Git 工作流](docs/git-workflows.md)
- [GitHub 登录与凭据](docs/github-app-oauth.md)
- [键盘快捷键](docs/keyboard-shortcuts.md)
- [更新与手动发布](docs/application-updates.md)
- [v0.1.0 发布说明](docs/releases/v0.1.0.md)

反馈问题时，请说明应用版本、操作系统、操作步骤和实际结果。截图或日志中请移除令牌、密码等凭据信息。
