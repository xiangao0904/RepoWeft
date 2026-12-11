import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
const { chromium } = await import(
  process.env.REPOWEFT_PLAYWRIGHT_MODULE
    ? pathToFileURL(path.resolve(process.env.REPOWEFT_PLAYWRIGHT_MODULE)).href
    : "playwright"
);
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../dist");
const server = createServer(async (req, res) => {
  try {
    const file = path.resolve(
      root,
      "." + (req.url === "/" ? "/index.html" : req.url.split("?")[0]),
    );
    if (!file.startsWith(path.resolve(root) + path.sep))
      throw new Error("invalid path");
    res.setHeader(
      "Content-Type",
      file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : file.endsWith(".html")
            ? "text/html"
            : "application/octet-stream",
    );
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--disable-gpu", "--renderer-process-limit=1"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://**/*", (route) => route.abort());
  await page.addInitScript(() => {
    const repo = {
      id: "file-menu",
      name: "file-menu",
      location: { kind: "local", path: "C:/qa/menu" },
      favorite: false,
      lastOpened: Date.now(),
    };
    for (const key of ["openRepositories", "repositories"])
      localStorage.setItem(`repoweft.v1.${key}`, JSON.stringify([repo]));
    localStorage.setItem("repoweft.v1.locale", JSON.stringify("en"));
    localStorage.setItem("repoweft.v1.accountsWelcomeSeen", "true");
    const files = [
      { path: "src/staged-one.ts", index: "M", worktree: " " },
      { path: "src/staged-two.ts", index: "A", worktree: " " },
      { path: "src/working-one.ts", index: " ", worktree: "M" },
      { path: "src/draft.md", index: "?", worktree: "?" },
    ];
    window.qaActions = [];
    window.qaDiffOpen = 0;
    window.qaActionDelay = 0;
    window.qaClipboard = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.qaClipboard = value;
        },
      },
    });
    window.isTauri = true;
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" } },
      invoke: async (command, args = {}) => {
        if (command === "accounts_list")
          return { accounts: [], activeId: null };
        if (command === "github_oauth_configuration")
          return { configured: false, installationUrl: null };
        if (command === "ssh_config_hosts") return [];
        if (command === "repository_snapshot")
          return {
            branch: "main",
            commits: [
              {
                hash: "1".repeat(40),
                parents: [],
                message: "Initial commit",
                author: "QA",
                email: "",
                timestamp: Date.now() - 60000,
                refs: ["HEAD -> refs/heads/main"],
              },
            ],
            branches: [
              {
                name: "main",
                current: true,
                remote: false,
                hash: "1".repeat(40),
                upstream: "",
              },
            ],
            files,
            remotes: [],
            tags: [],
            stashes: [],
            tracking: { ahead: 0, behind: 0 },
            operation: null,
          };
        if (command === "repository_commit_count") return 1;
        if (command === "repository_log")
          return [
            {
              hash: "1".repeat(40),
              parents: [],
              message: "Initial commit",
              author: "QA",
              email: "",
              timestamp: Date.now() - 60000,
              refs: [],
            },
          ];
        if (command === "repository_action") {
          window.qaActions.push(args.action);
          if (window.qaActionDelay)
            await new Promise((resolve) =>
              setTimeout(resolve, window.qaActionDelay),
            );
          return "ok";
        }
        if (command === "repository_diff_open") {
          window.qaDiffOpen += 1;
          return { id: args.sessionId, totalLines: 2, pageSize: 128 };
        }
        if (command === "repository_diff_page")
          return {
            start: 0,
            lines: [
              { text: "-old", kind: "remove" },
              { text: "+new", kind: "add" },
            ],
          };
        if (command === "repository_diff_close") return null;
        return null;
      },
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.locator(".sidebar-repo").first().click();
  await page.locator(".commit-row").first().waitFor();
  await page
    .locator(".workspace-tabs")
    .getByRole("button", { name: /^Changes/ })
    .click();
  await page.locator(".file-row").first().waitFor();
  assert.deepEqual(await page.locator(".file-group h3").allInnerTexts(), [
    "Working tree\n2",
    "Staged changes\n2",
  ]);

  const staged = page.locator(".file-row").filter({ hasText: "staged-one.ts" });
  const stagedBox = await staged.boundingBox();
  await staged.click({ button: "right", position: { x: 120, y: 16 } });
  await page.getByRole("menu").waitFor();
  assert.equal(await page.getByRole("menuitem").count(), 11);
  const labels = await page.getByRole("menuitem").allInnerTexts();
  for (const label of [
    "Unstage file",
    "View diff",
    "Open file",
    "Reveal in File Explorer",
    "Copy path",
    "Copy full path",
    "View file history",
    "Stash changes…",
    "Stage all",
    "Unstage all",
  ])
    assert.ok(labels.includes(label), `missing menu item: ${label}`);
  assert.equal(await page.getByRole("menu").getByRole("separator").count(), 3);
  const menuBox = await page.getByRole("menu").boundingBox();
  assert.ok(Math.abs(menuBox.x - stagedBox.x - 120) <= 1);
  assert.ok(Math.abs(menuBox.y - stagedBox.y - 16) <= 1);
  assert.match(await staged.getAttribute("class"), /context-target/);
  assert.equal(await page.evaluate(() => window.qaDiffOpen), 0);

  await page.getByRole("menuitem", { name: "Copy path", exact: true }).click();
  assert.equal(
    await page.evaluate(() => window.qaClipboard),
    "src/staged-one.ts",
  );
  assert.equal(await page.getByRole("menu").count(), 0);

  await staged.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page
    .getByRole("menuitem", { name: "Copy full path", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.qaClipboard),
    "C:\\qa\\menu\\src\\staged-one.ts",
  );

  await staged.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden" });

  await staged.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.mouse.click(1200, 860);
  await page.getByRole("menu").waitFor({ state: "hidden" });

  await staged.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.qaDiffOpen > 0);
  assert.equal(await page.getByRole("menu").count(), 0);
  assert.match(await staged.getAttribute("class"), /selected/);

  await staged.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page
    .getByRole("menuitem", { name: "Unstage file", exact: true })
    .click();
  await page.waitForFunction(() =>
    window.qaActions.some((action) => action.kind === "unstage"),
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.qaActions.find((action) => action.kind === "unstage"),
    ),
    { kind: "unstage", paths: ["src/staged-one.ts"] },
  );

  const working = page
    .locator(".file-row")
    .filter({ hasText: "working-one.ts" });
  await working
    .getByRole("button", {
      name: "Stage file src/working-one.ts",
      exact: true,
    })
    .click();
  await page.waitForFunction(() =>
    window.qaActions.some((action) => action.kind === "stage"),
  );

  const draft = page.locator(".file-row").filter({ hasText: "draft.md" });
  await draft.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  const untrackedLabels = await page.getByRole("menuitem").allInnerTexts();
  assert.ok(untrackedLabels.includes("Add to .gitignore"));
  assert.ok(untrackedLabels.includes("Delete file…"));
  assert.ok(!untrackedLabels.includes("View diff"));
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden" });

  await page.evaluate(() => (window.qaActionDelay = 1500));
  await staged
    .getByRole("button", {
      name: "Unstage file src/staged-one.ts",
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () =>
      window.qaActions.filter((action) => action.kind === "unstage").length >=
      2,
  );
  await page.locator(".file-row").filter({ hasText: "staged-two.ts" }).click({
    button: "right",
  });
  await page.getByRole("menu").waitFor();
  assert.equal(
    await page
      .getByRole("menuitem", { name: "Copy path", exact: true })
      .isDisabled(),
    false,
  );
  assert.equal(
    await page
      .getByRole("menuitem", { name: "Unstage file", exact: true })
      .isDisabled(),
    true,
  );
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden" });
  assert.doesNotMatch(
    await page
      .locator(".file-row")
      .filter({ hasText: "staged-two.ts" })
      .getAttribute("class"),
    /context-target/,
  );
  await page.waitForFunction(() => window.qaActions.length >= 3);
  await page.evaluate(() => (window.qaActionDelay = 0));

  assert.deepEqual(errors, []);
  await page.screenshot({
    path: path.join(tmpdir(), "repoweft-file-context-menu.png"),
  });
} finally {
  await browser?.close();
  server.close();
}
