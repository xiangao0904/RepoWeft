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

## 这是什么

RepoWeft 是一个桌面 Git 客户端。本地仓库和 SSH 服务器上的仓库都能放在同一个窗口里管理，远程操作直接在那台服务器上执行，不用先同步到本地。

目前提供 Windows x64 安装包，版本 v0.1.0。

## 能做什么

- 打开、克隆、初始化本地仓库；通过 SSH 管理服务器上的仓库。最近访问、收藏和同时打开多个仓库都支持。
- 看提交关系图、分支和标签、提交搜索、文件差异，以及文件历史和逐行归属。
- 暂存 / 取消暂存、提交、修改上一次提交；未跟踪文件可以批量忽略或删除，删除前会确认。
- 新建、切换、重命名、删除分支，也可以从 HEAD 或孤立分支开始；合并、变基、重置、还原、拣选和改提交信息都能做。
- Fetch、Pull、Push，首次推送自动设置上游；冲突可以选版本或手动编辑。
- 标签和贮藏的常用操作。
- GitHub 设备码登录，支持多账号；也可以用个人访问令牌或系统里已有的 Git / SSH 凭据。
- 内置终端、命令面板、自定义快捷键；深浅主题，中英文界面。

## 下载并开始用

从 [GitHub Releases](https://github.com/xiangao0904/RepoWeft/releases/latest) 下载 `RepoWeft_0.1.0_x64-setup.exe` 安装。电脑里需要装 [Git for Windows](https://gitforwindows.org/)，终端里能跑 `git --version` 就行；WebView2 由安装程序处理。旁边的 `.sig` 和 `latest.json` 是自动更新用的，不用手动下载。

打开后选“打开仓库”“克隆仓库”或“初始化仓库”即可。要用 SSH 管理远程仓库，本机能跑 `ssh`、服务器装了 Git 就可以，具体配置在应用的服务器页面里。私有仓库先在账号菜单登录，并安装 RepoWeft GitHub App，或者换成其他适合该仓库的凭据方式。

## 自己编译

需要 Node.js 24、pnpm 11、Rust stable，以及对应平台的 [Tauri 开发环境](https://v2.tauri.app/start/prerequisites/)。Windows 还要装 Microsoft C++ Build Tools 和 WebView2。

```powershell
git clone https://github.com/xiangao0904/RepoWeft.git
cd RepoWeft
pnpm install --frozen-lockfile
pnpm tauri dev
```

只想看界面可以跑 `pnpm dev`，但浏览器里执行不了真正的 Git 操作。要生成可执行文件用 `pnpm desktop:build`，它不打包安装包，产物通常在 `src-tauri/target/release/repoweft.exe`。

跑测试：

```powershell
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## 更新

在 **设置 → 关于与更新** 里可以手动检查；启动检查默认开着，失败时静默跳过，不挡启动。发现新版本后可以看说明、稍后再说或跳过，下载并验签通过后才由你确认重启安装。安装前记得结束 Git 操作并关掉终端。自动更新需要能访问 GitHub Releases，也可以随时去 Releases 页面手动下载。

## 还没做的

v0.1.0 主要覆盖常用 Git 流程：完整的交互式变基编排、按行或按块暂存、子模块与 Git LFS、GitHub PR / Issue 界面都还没有。更复杂的操作可以用内置终端。正式安装包目前也只有 Windows x64。

反馈问题时请带上应用版本、操作系统、操作步骤和实际结果；截图或日志里记得抹掉令牌、密码等凭据。
