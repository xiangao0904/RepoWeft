import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  parseVersion,
  readAppVersion,
  validateSignature,
} from "./release-lib.mjs";

const exec = promisify(execFile);
export async function releaseCommand(command, args, cwd) {
  try {
    const result = await exec(command, args, {
      cwd,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return result.stdout.trim();
  } catch (error) {
    if (error.code === "ENOENT")
      throw new Error(
        `${command} is not installed or is not on PATH. For GitHub CLI, install gh and run gh auth login.`,
      );
    throw new Error(
      `${command} failed: ${error.stderr?.trim() || error.message}`,
    );
  }
}

export async function publishRelease(
  root,
  input,
  { draft = false, run = releaseCommand } = {},
) {
  const appVersion = await readAppVersion(root);
  const version = input === undefined ? appVersion : parseVersion(input);
  const config = JSON.parse(
    await readFile(path.join(root, "src-tauri/tauri.conf.json"), "utf8"),
  );
  const repository = config.plugins.updater.endpoints[0].match(
    /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/latest\/download\/latest\.json$/,
  )?.[1];
  if (!repository || appVersion !== version)
    throw new Error(
      "The release version or GitHub updater endpoint does not match the project.",
    );
  const directory = path.join(root, "release", `v${version}`);
  const installer = `RepoWeft_${version}_x64-setup.exe`;
  const files = [
    installer,
    `${installer}.sig`,
    "latest.json",
    "SHA256SUMS.txt",
  ].map((name) => path.join(directory, name));
  const [bytes, signature, rawManifest, notes] = await Promise.all([
    readFile(files[0]),
    readFile(files[1], "utf8"),
    readFile(files[2], "utf8"),
    readFile(path.join(directory, "release-notes.md"), "utf8"),
  ]);
  const checksums = (await readFile(files[3], "utf8")).trim().split(/\r?\n/);
  for (const file of files.slice(0, 3)) {
    const entries = checksums.filter((line) =>
      line.endsWith(`  ${path.basename(file)}`),
    );
    const hash = createHash("sha256")
      .update(await readFile(file))
      .digest("hex");
    if (entries.length !== 1 || entries[0].split("  ")[0] !== hash)
      throw new Error(
        "Release checksums do not match. Run pnpm release:prepare again.",
      );
  }
  validateSignature(
    signature,
    installer,
    version,
    bytes,
    config.plugins.updater.pubkey,
  );
  const manifest = JSON.parse(rawManifest);
  const platform = manifest.platforms?.["windows-x86_64"];
  if (
    manifest.version !== version ||
    manifest.notes !== notes ||
    platform?.signature !== signature.trim() ||
    platform?.url !==
      `https://github.com/${repository}/releases/download/v${version}/${installer}`
  ) {
    throw new Error("Release files disagree. Run pnpm release:prepare again.");
  }

  const call = (command, args) => run(command, args, root);
  await call("gh", ["auth", "status", "--hostname", "github.com"]);
  if (await call("git", ["status", "--porcelain"]))
    throw new Error(
      "Commit project changes and push them before publishing. Then run pnpm release:publish with this version; rebuilding is not required.",
    );
  const head = await call("git", ["rev-parse", "HEAD"]);
  const branch = await call("git", ["symbolic-ref", "--short", "HEAD"]);
  const remoteUrl = await call("git", ["remote", "get-url", "origin"]);
  if (
    ![
      `https://github.com/${repository}`,
      `https://github.com/${repository}.git`,
      `git@github.com:${repository}.git`,
      `ssh://git@github.com/${repository}.git`,
    ].includes(remoteUrl)
  )
    throw new Error("Origin does not match the updater repository.");
  const remoteHead = await call("git", [
    "ls-remote",
    "--heads",
    "origin",
    `refs/heads/${branch}`,
  ]);
  if (remoteHead.split(/\s/)[0] !== head)
    throw new Error(`Push ${branch} to origin before publishing.`);
  const tag = `v${version}`;
  const tagRefs = await call("git", [
    "ls-remote",
    "--tags",
    "origin",
    `refs/tags/${tag}`,
    `refs/tags/${tag}^{}`,
  ]);
  const refs = tagRefs
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(/\s+/));
  const taggedCommit =
    refs.find(([, ref]) => ref.endsWith("^{}"))?.[0] ?? refs[0]?.[0];
  if (taggedCommit && taggedCommit !== head)
    throw new Error(
      `${tag} already points to another commit. Choose a new version.`,
    );
  let existing;
  try {
    existing = JSON.parse(
      await call("gh", ["api", `repos/${repository}/releases/tags/${tag}`]),
    );
  } catch (error) {
    if (!/HTTP 404/.test(error.message)) throw error;
  }
  if (existing && !existing.draft)
    throw new Error(
      `${tag} is already published. Published releases will not be overwritten.`,
    );
  if (existing?.target_commitish && existing.target_commitish !== head)
    throw new Error(
      "The existing draft targets another commit. Update or remove that draft before retrying.",
    );

  const common = ["--repo", repository];
  const description = [
    "--title",
    `RepoWeft ${tag}`,
    "--notes-file",
    path.join(directory, "release-notes.md"),
  ];
  if (!existing)
    await call("gh", [
      "release",
      "create",
      tag,
      ...common,
      "--target",
      head,
      "--draft",
      ...description,
    ]);
  else await call("gh", ["release", "edit", tag, ...common, ...description]);
  // Keep the release hidden until all required update files have uploaded.
  await call("gh", [
    "release",
    "upload",
    tag,
    ...files,
    ...common,
    "--clobber",
  ]);
  if (!draft)
    await call("gh", [
      "release",
      "edit",
      tag,
      ...common,
      "--draft=false",
      "--prerelease=false",
      "--latest",
    ]);
  return { url: `https://github.com/${repository}/releases/tag/${tag}`, draft };
}
