import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Monitor, GitFork, Keyboard, Check, Globe, Scan } from "lucide-react";
import logo from "./assets/repoweft-icon.svg";
import github from "./assets/github-mark.svg";
import workspaceEn from "./assets/workspace-en.webp";
import workspaceCn from "./assets/workspace-zh-CN.webp";
import "./style.css";

const repo = "https://github.com/xiangao0904/RepoWeft";
const copy = {
  en: {
    features: "Features",
    workspace: "Workspace",
    type: "Desktop Git client",
    lead: "Git, ",
    title: "wherever you work.",
    desc: "Bring your local repositories and remote SSH workspaces together in one desktop app.",
    getStarted: "Get started",
    source: "View on GitHub",
    preview: "Workspace preview",
    alt: "RepoWeft showing the commit graph and details for the video-editing demo repository",
    full: "Open full-size preview",
    nav: "Main navigation",
    language: "Language",
    cards: [
      [
        "Local & remote",
        "Open a local project or connect to a repository over SSH.",
      ],
      [
        "Visual Git history",
        "Follow branches through the graph and inspect the changes in each commit.",
      ],
      [
        "Keyboard shortcuts",
        "Open the command menu and set shortcuts for the actions you use most.",
      ],
    ],
    closing: ["One workspace.", "Every repository."],
    checks: [
      "Review file changes and stage your next commit.",
      "Keep branches, tags and remotes within reach.",
      "Open a terminal right where you work.",
    ],
    footer: "A desktop Git workspace",
    pageTitle: "RepoWeft · A desktop Git workspace",
  },
  cn: {
    features: "功能",
    workspace: "工作区",
    type: "桌面 Git 客户端",
    lead: "随时随地，",
    title: "用 Git 协作。",
    desc: "在同一个桌面应用里，管理本地 Git 仓库和通过 SSH 连接的远程仓库。",
    getStarted: "开始使用",
    source: "在 GitHub 查看",
    preview: "工作区预览",
    alt: "RepoWeft 中 video-editing 演示仓库的提交图和提交详情",
    full: "查看原图",
    nav: "主导航",
    language: "页面语言",
    cards: [
      ["本地与远程仓库", "打开本地项目，或通过 SSH 直接连接服务器上的仓库。"],
      ["可视化提交历史", "沿着提交图查看分支的来龙去脉，逐次核对代码变更。"],
      ["自定义快捷键", "用键盘打开命令面板，为常用操作设置顺手的快捷键。"],
    ],
    closing: ["一个工作区，", "掌握所有仓库。"],
    checks: [
      "查看文件差异，暂存要提交的改动。",
      "随时查看和管理分支、标签与远程仓库。",
      "在当前工作区直接打开终端。",
    ],
    footer: "桌面 Git 工作区",
    pageTitle: "RepoWeft · 桌面 Git 工作区",
  },
};

function Brand() {
  return (
    <a className="brand" href="#top">
      <img src={logo} alt="" />
      RepoWeft
    </a>
  );
}
function Threads() {
  return (
    <svg
      className="threads"
      aria-hidden="true"
      viewBox="0 0 1500 360"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="thread">
          <stop stopColor="#609deb" />
          <stop offset=".48" stopColor="#8b7fe5" />
          <stop offset="1" stopColor="#bd8af9" />
        </linearGradient>
      </defs>
      {Array.from({ length: 34 }, (_, i) => (
        <path
          key={i}
          d={`M -60 ${62 + i * 3} C 160 ${-54 + i}, 250 ${125 + i * 5}, 530 ${200 + i * 2} S 905 ${355 - i * 3}, 1110 ${208 + i} S 1370 ${14 + i * 3}, 1560 ${47 - i * 0.9}`}
          fill="none"
          stroke="url(#thread)"
          opacity={0.14 + i * 0.007}
        />
      ))}
    </svg>
  );
}
function App() {
  const [lang, setLang] = useState<"en" | "cn">(() => {
    try {
      return localStorage.getItem("repoweft-site-lang") === "cn" ? "cn" : "en";
    } catch {
      return "en";
    }
  });
  const t = copy[lang];
  const screenshot = lang === "en" ? workspaceEn : workspaceCn;
  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.title = t.pageTitle;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", t.desc);
    try {
      localStorage.setItem("repoweft-site-lang", lang);
    } catch {}
  }, [lang, t]);
  const icons = [Monitor, GitFork, Keyboard];
  return (
    <div id="top">
      <header>
        <div className="bar">
          <Brand />
          <nav aria-label={t.nav}>
            <a href="#workspace">{t.workspace}</a>
            <a href="#features">{t.features}</a>
          </nav>
          <div className="languages" role="group" aria-label={t.language}>
            <Globe size={15} />
            {(["en", "cn"] as const).map((l) => (
              <button
                key={l}
                aria-label={l === "en" ? "English" : "简体中文"}
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main>
        <div className="stage">
          <Threads />
          <section className="hero">
            <div className="eyebrow">
              <i />
              {t.type}
            </div>
            <h1>
              {t.lead}
              <span>{t.title}</span>
            </h1>
            <p>{t.desc}</p>
            <div className="actions">
              <a className="primary" href={`${repo}/releases/latest`}>
                {t.getStarted}
              </a>
              <a className="secondary" href={repo}>
                <img src={github} alt="" />
                {t.source}
              </a>
            </div>
          </section>
          <figure id="workspace">
            <figcaption>
              <span className="lights" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                RepoWeft <b>/</b> {t.preview}
              </span>
              <a
                href={screenshot}
                target="_blank"
                rel="noreferrer"
                aria-label={t.full}
                title={t.full}
              >
                <Scan size={16} />
              </a>
            </figcaption>
            <img
              className="workspace"
              src={screenshot}
              alt={t.alt}
              width="2040"
              height="900"
            />
          </figure>
        </div>
        <section id="features" aria-label={t.features}>
          {t.cards.map(([title, desc], i) => {
            const Icon = icons[i];
            return (
              <article key={i}>
                <span className="tile">
                  <Icon size={23} />
                </span>
                <div>
                  <h2>{title}</h2>
                  <p>{desc}</p>
                </div>
              </article>
            );
          })}
        </section>
        <section className="summary">
          <h2>
            {t.closing[0]}
            <br />
            <span>{t.closing[1]}</span>
          </h2>
          <ul>
            {t.checks.map((s) => (
              <li key={s}>
                <Check size={17} />
                {s}
              </li>
            ))}
          </ul>
          <svg
            className="graph"
            viewBox="0 0 260 92"
            fill="none"
            aria-hidden="true"
          >
            <g strokeWidth="2">
              <path stroke="#ac92ee" d="M1 24h75c34 0 42 44 78 44h105" />
              <path stroke="#619ceb" d="M1 68h90c32 0 40-44 76-44h92" />
            </g>
            {[
              [47, 24],
              [90, 68],
              [164, 68],
              [219, 24],
            ].map(([x, y], i) => (
              <circle
                key={x}
                cx={x}
                cy={y}
                r="5"
                fill="#171820"
                stroke={i === 0 || i === 2 ? "#ac92ee" : "#619ceb"}
                strokeWidth="3"
              />
            ))}
          </svg>
        </section>
      </main>
      <footer>
        <Brand />
        <small>{t.footer}</small>
        <a className="git" href={repo}>
          <img src={github} alt="" />
          GitHub
        </a>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
