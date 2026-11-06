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
  let apiCalls = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://**/*", async (route) => {
    if (route.request().url().startsWith("https://api.github.com/repos/")) {
      apiCalls++;
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          author: {
            login: "alice",
            avatar_url: "https://avatars.githubusercontent.com/u/123?v=4",
          },
        }),
      });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("repoweft.v1.locale", JSON.stringify("en"));
    localStorage.setItem("repoweft.v1.accountsWelcomeSeen", "true");
    const repos = ["alpha", "beta"].map((id) => ({
      id,
      name: id,
      location: { kind: "local", path: `C:/qa/${id}` },
      favorite: false,
      lastOpened: Date.now(),
    }));
    for (const key of ["repositories", "openRepositories"])
      localStorage.setItem(`repoweft.v1.${key}`, JSON.stringify(repos));
    if (localStorage.getItem("qaExpireImages")) {
      const saved = JSON.parse(
        localStorage.getItem("repoweft.avatar.images.v1"),
      );
      for (const [, entry] of saved) entry.checked = 0;
      localStorage.setItem("repoweft.avatar.images.v1", JSON.stringify(saved));
      localStorage.removeItem("qaExpireImages");
    }
    window.qaDownloads = [];
    window.qaHold = localStorage.getItem("qaHold") !== "false";
    window.qaRelease = null;
    window.qaImage = (color) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 16, 16);
      return canvas.toDataURL("image/png");
    };
    window.isTauri = true;
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" } },
      invoke: async (command, args = {}) => {
        if (command === "accounts_list")
          return {
            accounts: [
              {
                id: "123",
                login: "alice",
                method: "oauth",
                reauthorize: false,
              },
            ],
            activeId: "123",
          };
        if (command === "github_oauth_configuration")
          return { configured: true, installationUrl: null };
        if (command === "ssh_config_hosts") return [];
        if (command === "github_avatar_image") {
          window.qaDownloads.push(args.identity);
          if (localStorage.getItem("qaOffline")) throw new Error("offline");
          if (window.qaHold)
            await new Promise((resolve) => {
              window.qaRelease = resolve;
            });
          const png = window.qaImage(localStorage.getItem("qaColor") || "red");
          return {
            mime: "image/png",
            bytes: Array.from(atob(png.split(",")[1]), (c) => c.charCodeAt(0)),
          };
        }
        if (command === "repository_snapshot")
          return {
            branch: "main",
            commits: Array.from({ length: 6 }, (_, i) => ({
              hash: String(i + 1).repeat(40),
              parents: i < 5 ? [String(i + 2).repeat(40)] : [],
              message: `Commit ${i + 1}`,
              author: i % 2 ? "Alice" : "TwilightFox",
              email: [
                "123+alice@users.noreply.github.com",
                "alice@users.noreply.github.com",
                "alice@example.com",
              ][i % 3],
              timestamp: Date.now() - i * 60000,
              refs: i === 0 ? ["HEAD -> refs/heads/main"] : [],
            })),
            branches: [
              {
                name: "main",
                current: true,
                remote: false,
                hash: "1".repeat(40),
                upstream: "origin/main",
              },
            ],
            files: [],
            remotes: [
              { name: "origin", url: "https://github.com/owner/repo.git" },
            ],
            tags: [],
            stashes: [],
            tracking: { ahead: 0, behind: 0 },
            operation: null,
          };
        if (command === "repository_detail")
          return { message: "Commit 1", files: [] };
        if (command === "repository_commit_count") return 6;
        return null;
      },
    };
  });
  const openRepo = async () => {
    await page.locator(".sidebar-repo").first().click();
    await page.locator(".commit-row").first().waitFor();
  };
  const waitImages = () =>
    page.waitForFunction(() =>
      [
        ...document.querySelectorAll(".commit-row .avatar, .account-avatar"),
      ].every(
        (el) =>
          el.querySelector("img")?.complete &&
          el.querySelector("img")?.naturalWidth > 0,
      ),
    );
  const allSources = () =>
    page
      .locator(".avatar img, .account-avatar img")
      .evaluateAll((images) => images.map((img) => img.src));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.locator(".account-entry").waitFor();
  await page.locator(".account-entry").click();
  await page
    .getByRole("dialog", { name: "GitHub accounts", exact: true })
    .waitFor();
  await page.waitForFunction(() => window.qaRelease !== null);
  await page.evaluate(() => window.qaRelease());
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".account-avatar img").length === 2 &&
      [...document.querySelectorAll(".account-avatar img")].every(
        (img) => img.complete && img.naturalWidth,
      ),
  );
  assert.equal(new Set(await allSources()).size, 1);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), ["u/123"]);
  await page.keyboard.press("Escape");
  await openRepo();
  await waitImages();
  assert.equal(new Set(await allSources()).size, 1);
  const old = (await allSources())[0];
  assert.equal(apiCalls, 1);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), ["u/123"]);
  await page.evaluate(() => {
    window.qaEmptyAvatars = 0;
    const observer = new MutationObserver(() => {
      window.qaEmptyAvatars += document.querySelectorAll(
        ".commit-row .avatar:not(:has(img))",
      ).length;
    });
    observer.observe(document.querySelector("main"), {
      childList: true,
      subtree: true,
    });
  });
  await page.keyboard.press("Control+Alt+ArrowRight");
  await waitImages();
  await page.keyboard.press("Control+Alt+H");
  await page.locator(".home-page").waitFor();
  await openRepo();
  await waitImages();
  assert.equal(await page.evaluate(() => window.qaEmptyAvatars), 0);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), ["u/123"]);
  await page.waitForFunction(
    () => !!localStorage.getItem("repoweft.avatar.images.v1"),
  );
  // A process restart uses persisted bytes, including when image downloads are unavailable.
  await page.evaluate(() => {
    localStorage.setItem("qaOffline", "true");
    localStorage.setItem("qaHold", "false");
  });
  await page.reload();
  await page.locator(".account-entry img").waitFor();
  await openRepo();
  await waitImages();
  assert.equal((await allSources())[0], old);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), []);
  assert.equal(apiCalls, 1);
  // Expired bytes remain visible while a new image is withheld, then all consumers switch.
  await page.evaluate(() => {
    localStorage.setItem("qaExpireImages", "true");
    localStorage.removeItem("qaOffline");
    localStorage.setItem("qaHold", "true");
    localStorage.setItem("qaColor", "blue");
  });
  await page.reload();
  await page.locator(".account-entry img").waitFor();
  await page.waitForFunction(() => window.qaRelease !== null);
  await openRepo();
  await waitImages();
  assert.equal(new Set(await allSources()).size, 1);
  assert.equal((await allSources())[0], old);
  await page.evaluate(() => window.qaRelease());
  await page.waitForFunction(
    (old) =>
      [...document.querySelectorAll(".avatar img, .account-avatar img")].every(
        (img) => img.src !== old && img.complete && img.naturalWidth > 0,
      ),
    old,
  );
  const updated = (await allSources())[0];
  assert.notEqual(updated, old);
  assert.equal(new Set(await allSources()).size, 1);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), ["u/123"]);
  await page.locator(".account-entry").click();
  await page
    .getByRole("dialog", { name: "GitHub accounts", exact: true })
    .waitFor();
  assert.equal(new Set(await allSources()).size, 1);
  await page.screenshot({
    path: path.join(tmpdir(), "repoweft-shared-avatar-cache.png"),
  });
  await page.keyboard.press("Escape");
  // An offline revalidation keeps the last successful image everywhere.
  await page.waitForFunction(
    (updated) =>
      JSON.parse(
        localStorage.getItem("repoweft.avatar.images.v1") || "[]",
      )[0]?.[1].data === updated,
    updated,
  );
  await page.evaluate(() => {
    localStorage.setItem("qaExpireImages", "true");
    localStorage.setItem("qaOffline", "true");
  });
  await page.reload();
  await openRepo();
  await waitImages();
  assert.equal(new Set(await allSources()).size, 1);
  assert.equal((await allSources())[0], updated);
  assert.deepEqual(await page.evaluate(() => window.qaDownloads), ["u/123"]);
  assert.deepEqual(errors, []);
  console.log(
    "Avatar UI passed: one download shared by account controls and commit identities; no placeholder on repository remount; persisted offline image reuse; stale-while-revalidate; synchronized replacement; failed update preserves cached bytes.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
