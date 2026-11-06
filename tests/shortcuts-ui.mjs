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
    args: ["--disable-gpu"],
  });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 850 },
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://**/*", (route) => route.abort());
  await page.addInitScript(() => {
    if (localStorage.getItem("qa-seeded")) return;
    localStorage.setItem("repoweft.v1.locale", JSON.stringify("en"));
    localStorage.setItem("repoweft.v1.accountsWelcomeSeen", "true");
    const repositories = ["alpha", "beta"].map((id) => ({
      id,
      name: id,
      location: { kind: "local", path: `C:/qa/${id}` },
      demo: true,
      favorite: false,
      lastOpened: Date.now(),
    }));
    for (const key of ["repositories", "openRepositories"])
      localStorage.setItem(`repoweft.v1.${key}`, JSON.stringify(repositories));
    localStorage.setItem("qa-seeded", "true");
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const binding = (name) =>
    page.getByRole("button", { name: `Change shortcut: ${name}`, exact: true });
  const expectVisible = async (locator) => assert.ok(await locator.isVisible());
  const waitVisible = async (locator) => {
    try {
      await locator.waitFor({ state: "visible" });
    } catch (e) {
      console.log(await page.locator("body").innerText());
      throw e;
    }
  };
  await page.locator(".home-page").waitFor();
  await page.keyboard.press("Control+,");
  await waitVisible(binding("Open repository"));
  await binding("Open repository").click();
  await page.keyboard.press("Control+k");
  await expectVisible(page.getByRole("alert"));
  assert.match(await page.getByRole("alert").innerText(), /already assigned/);
  await page.keyboard.press("Control+c");
  assert.match(await page.getByRole("alert").innerText(), /reserved/);
  await page.keyboard.press("Control+Shift+j");
  assert.match(
    await binding("Open repository").innerText(),
    /Ctrl \+ Shift \+ J/,
  );
  await binding("Open repository").click();
  await page.keyboard.press("Escape");
  assert.equal(
    await binding("Open repository").getAttribute("aria-pressed"),
    "false",
  );
  await page.keyboard.press("Tab");
  // Save, reload, and prove the old binding no longer opens a dialog.
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("repoweft.v1.shortcuts") || "{}").open ===
      "Mod+Shift+J",
  );
  await page.reload();
  await page.locator(".home-page").waitFor();
  await page.keyboard.press("Control+,");
  await waitVisible(binding("Open repository"));
  assert.match(
    await binding("Open repository").innerText(),
    /Ctrl \+ Shift \+ J/,
  );
  await page.locator("h1").click();
  await page.keyboard.press("Control+o");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.keyboard.press("Control+Shift+j");
  await waitVisible(page.getByRole("dialog"));
  await page.keyboard.press("Control+k");
  assert.equal(
    await page
      .getByRole("dialog", { name: "Command menu", exact: true })
      .count(),
    0,
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await waitVisible(
    page.getByRole("combobox", { name: "What would you like to do?" }),
  );
  await page
    .getByRole("combobox", { name: "What would you like to do?" })
    .fill("does not exist");
  await expectVisible(page.getByText("No matching results", { exact: true }));
  await page
    .getByRole("combobox", { name: "What would you like to do?" })
    .fill("home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await waitVisible(page.locator(".home-page"));
  assert.match(
    await page.locator(".action-card").first().innerText(),
    /Ctrl \+ Shift \+ J/,
  );
  await page.getByRole("button", { name: /alpha/ }).first().click();
  await waitVisible(page.locator(".workspace-toolbar"));
  await page.keyboard.press("Control+2");
  await waitVisible(page.locator(".commit-form"));
  await page.keyboard.press("Control+Shift+a");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".file-group")].some(
      (el) =>
        el.textContent.includes("Staged") &&
        el.querySelector(".count")?.textContent === "3",
    ),
  );
  await page.keyboard.press("Control+Shift+u");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".file-group")].some(
      (el) =>
        el.textContent.includes("Working") &&
        el.querySelector(".count")?.textContent === "3",
    ),
  );
  await page.keyboard.press("Control+Shift+a");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".file-group")].some(
      (el) =>
        el.textContent.includes("Staged") &&
        el.querySelector(".count")?.textContent === "3",
    ),
  );
  await page.keyboard.press("Control+Shift+c");
  assert.equal(
    await page
      .locator(".commit-form input")
      .first()
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.keyboard.type("Shortcut commit");
  await page.keyboard.press("Control+1");
  await expectVisible(page.locator(".commit-form"));
  await page.keyboard.press("Control+Enter");
  await page.waitForFunction(
    () => document.querySelector(".commit-form input")?.value === "",
  );
  await page.locator(".workspace-toolbar").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+1");
  await page.keyboard.press("Control+`");
  await waitVisible(page.locator(".terminal-panel"));
  // A terminal textarea must keep Ctrl+K but permit the configurable toggle.
  await page.locator(".terminal-panel").evaluate((el) => {
    const input = document.createElement("textarea");
    el.append(input);
    input.focus();
  });
  await page.keyboard.press("Control+k");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.keyboard.press("Control+`");
  assert.equal(await page.locator(".terminal-panel").count(), 0);
  await page.keyboard.press("Control+Alt+ArrowRight");
  await page.waitForFunction(() =>
    document.querySelector(".breadcrumbs")?.textContent.includes("beta"),
  );
  await page.keyboard.press("Control+Shift+x");
  await page.waitForFunction(() =>
    document.querySelector(".breadcrumbs")?.textContent.includes("alpha"),
  );
  await page.keyboard.press("Control+,");
  await waitVisible(binding("Open repository"));
  await page
    .getByRole("button", {
      name: "Remove binding: Open repository",
      exact: true,
    })
    .click();
  assert.match(await binding("Open repository").innerText(), /Unassigned/);
  await page
    .getByRole("button", {
      name: "Restore default: Open repository",
      exact: true,
    })
    .click();
  assert.match(await binding("Open repository").innerText(), /Ctrl \+ O/);
  await page
    .getByRole("searchbox", { name: "Search keyboard shortcuts" })
    .fill("terminal");
  await expectVisible(binding("Terminal"));
  assert.equal(await binding("Open repository").count(), 0);
  await page
    .getByRole("searchbox", { name: "Search keyboard shortcuts" })
    .fill("");
  await page
    .getByRole("button", { name: "Restore all defaults", exact: true })
    .click();
  await page.screenshot({
    path: path.join(tmpdir(), "repoweft-shortcuts-settings.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 960, height: 680 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Shortcut UI passed: recording, conflicts, cancellation, persistence, synchronized hints, palette keyboard navigation, modal isolation, staging, commit, terminal ownership, repository switching, reset, search, responsive layout.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
