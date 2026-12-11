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
      id: "commit-file-menu",
      name: "commit-file-menu",
      location: { kind: "local", path: "C:/qa/history" },
      favorite: false,
      lastOpened: Date.now(),
    };
    for (const key of ["openRepositories", "repositories"])
      localStorage.setItem(`repoweft.v1.${key}`, JSON.stringify([repo]));
    localStorage.setItem("repoweft.v1.locale", JSON.stringify("en"));
    localStorage.setItem("repoweft.v1.accountsWelcomeSeen", "true");
    window.qaDiffOpen = 0;
    window.qaActions = [];
    window.qaClipboard = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.qaClipboard = value;
        },
      },
    });
    const hash = "2".repeat(40);
    const commit = {
      hash,
      parents: [],
      message: "Improve homepage spacing",
      author: "QA",
      email: "",
      timestamp: Date.now() - 60000,
      refs: ["HEAD -> refs/heads/main"],
    };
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
            commits: [commit],
            branches: [
              {
                name: "main",
                current: true,
                remote: false,
                hash,
                upstream: "",
              },
            ],
            files: [],
            remotes: [],
            tags: [],
            stashes: [],
            tracking: { ahead: 0, behind: 0 },
            operation: null,
          };
        if (command === "repository_commit_count") return 1;
        if (command === "repository_log") return [commit];
        if (command === "repository_detail")
          return {
            message: "Improve homepage spacing\n\nRefine layout.",
            files: [
              { path: "src/main.ts", added: "4", deleted: "4" },
              { path: "src/style.css", added: "2", deleted: "1" },
            ],
          };
        if (command === "repository_action") {
          window.qaActions.push(args.action);
          return "main.ts\nstyle.css\n";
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
  await page.locator(".commit-row").first().click();
  const row = page
    .locator(".changed-files > button")
    .filter({ hasText: "main.ts" });
  await row.waitFor();

  const box = await row.boundingBox();
  await row.click({ button: "right", position: { x: 60, y: 16 } });
  await page.getByRole("menu").waitFor();
  const labels = await page.getByRole("menuitem").allInnerTexts();
  assert.deepEqual(labels, [
    "View diff",
    "Open file",
    "Reveal in File Explorer",
    "Copy path",
    "Copy full path",
    "View file history",
    "View blame",
  ]);
  const menuBox = await page.getByRole("menu").boundingBox();
  // The inspector sits against the right edge, so the menu is expected to hug
  // the pointer and then be clamped back inside the viewport.
  const expectedX = Math.max(8, Math.min(box.x + 60, 1440 - menuBox.width - 8));
  const expectedY = Math.max(
    8,
    Math.min(box.y + 16, 1000 - menuBox.height - 8),
  );
  assert.ok(Math.abs(menuBox.x - expectedX) <= 1);
  assert.ok(Math.abs(menuBox.y - expectedY) <= 1);
  assert.match(await row.getAttribute("class"), /context-target/);
  assert.equal(await page.evaluate(() => window.qaDiffOpen), 0);

  await page.getByRole("menuitem", { name: "Copy path", exact: true }).click();
  assert.equal(await page.evaluate(() => window.qaClipboard), "src/main.ts");
  assert.equal(await page.getByRole("menu").count(), 0);
  assert.doesNotMatch(await row.getAttribute("class"), /context-target/);

  await row.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page
    .getByRole("menuitem", { name: "Copy full path", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.qaClipboard),
    "C:\\qa\\history\\src\\main.ts",
  );

  await row.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden" });

  await row.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.mouse.click(1200, 880);
  await page.getByRole("menu").waitFor({ state: "hidden" });

  await row.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page.getByRole("menuitem", { name: "View diff", exact: true }).click();
  await page.waitForFunction(() => window.qaDiffOpen > 0);
  assert.match(await row.getAttribute("class"), /active/);

  await row.click({ button: "right" });
  await page.getByRole("menu").waitFor();
  await page
    .getByRole("menuitem", { name: "View file history", exact: true })
    .click();
  await page.locator(".file-info-output").waitFor();
  assert.match(await page.locator(".file-info-output").innerText(), /main\.ts/);
  assert.deepEqual(
    await page.evaluate(() =>
      window.qaActions.find((action) => action.kind === "fileHistory"),
    ),
    { kind: "fileHistory", paths: ["src/main.ts"] },
  );
  await page.keyboard.press("Escape");
  await page.locator(".file-info-output").waitFor({ state: "hidden" });

  // A plain left click must still select the file, and no menu should survive.
  const css = page
    .locator(".changed-files > button")
    .filter({ hasText: "style.css" });
  await css.click();
  await page.waitForFunction(() => window.qaDiffOpen > 1);
  assert.equal(await page.getByRole("menu").count(), 0);
  assert.match(await css.getAttribute("class"), /active/);

  // Keyboard access, matching the commit rows.
  await css.focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menu").waitFor();
  assert.equal(await page.getByRole("menuitem").count(), 7);
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "hidden" });

  assert.deepEqual(errors, []);
  await page.screenshot({
    path: path.join(tmpdir(), "repoweft-commit-file-menu.png"),
  });
} finally {
  await browser?.close();
  server.close();
}
