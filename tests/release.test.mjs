import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  applyVersion,
  parseVersion,
  validateSignature,
} from "../scripts/release-lib.mjs";
import { publishRelease } from "../scripts/publish-lib.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "repoweft-release-"));
  await mkdir(path.join(root, "src-tauri"), { recursive: true });
  const files = {
    "package.json": '{ "name": "repoweft", "version": "0.1.0" }\n',
    "src-tauri/tauri.conf.json": '{ "version": "0.1.0" }\n',
    "src-tauri/Cargo.toml":
      '[package]\nname = "repoweft"\nversion = "0.1.0"\n\n[package.metadata]\nversion = "0.1.0"\n',
    "src-tauri/Cargo.lock":
      '[[package]]\nname = "repoweft"\nversion = "0.1.0"\n\n[[package]]\nname = "unrelated"\nversion = "0.1.0"\n',
    "README.md": "Download RepoWeft_0.1.0_x64-setup.exe.\n",
    "README.zh-CN.md": "下载 RepoWeft_0.1.0_x64-setup.exe。\n",
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(root, name), content);
  }
  return root;
}

test("parseVersion accepts plain and prefixed stable versions", () => {
  assert.equal(parseVersion("0.2.0"), "0.2.0");
  assert.equal(parseVersion(" v1.2.3 "), "1.2.3");
  assert.throws(() => parseVersion("0.1.0-beta.1"));
  assert.throws(() => parseVersion("latest"));
});

test("applyVersion updates each version-bearing file without touching dependencies", async () => {
  const root = await fixture();
  await applyVersion(root, "0.2.0");
  assert.match(
    await readFile(path.join(root, "package.json"), "utf8"),
    /"version": "0\.2\.0"/,
  );
  assert.match(
    await readFile(path.join(root, "src-tauri/tauri.conf.json"), "utf8"),
    /"version": "0\.2\.0"/,
  );
  const cargo = await readFile(path.join(root, "src-tauri/Cargo.toml"), "utf8");
  assert.match(cargo, /^version = "0\.2\.0"$/m);
  assert.match(cargo, /^version = "0\.1\.0"$/m);
  const lock = await readFile(path.join(root, "src-tauri/Cargo.lock"), "utf8");
  assert.match(lock, /name = "repoweft"\nversion = "0\.2\.0"/);
  assert.match(lock, /name = "unrelated"\nversion = "0\.1\.0"/);
  assert.match(
    await readFile(path.join(root, "README.md"), "utf8"),
    /RepoWeft_0\.2\.0/,
  );
  assert.match(
    await readFile(path.join(root, "README.zh-CN.md"), "utf8"),
    /RepoWeft_0\.2\.0/,
  );
  await applyVersion(root, "0.2.0");
});

function signFixture(content, installer, version) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const algorithm = Buffer.from([0x45, 0x44]);
  const id = Buffer.from("1234567890abcdef", "hex");
  const rawKey = publicKey
    .export({ format: "der", type: "spki" })
    .subarray(-32);
  const publicKeyConfig = Buffer.from(
    `untrusted comment: minisign public key: TEST\n${Buffer.concat([algorithm, id, rawKey]).toString("base64")}\n`,
  ).toString("base64");

  const trusted = `timestamp:1\tfile:${installer}\tversion:${version}`;
  const digest = createHash("blake2b512").update(content).digest();
  const ed25519 = sign(null, digest, privateKey);
  const global = sign(
    null,
    Buffer.concat([ed25519, Buffer.from(trusted)]),
    privateKey,
  );
  const signature = Buffer.from(
    [
      "untrusted comment: signature from tauri secret key",
      Buffer.concat([algorithm, id, ed25519]).toString("base64"),
      `trusted comment: ${trusted}`,
      global.toString("base64"),
    ].join("\n"),
  ).toString("base64");
  return { signature, publicKeyConfig };
}

test("validateSignature verifies the installer bytes against the updater key", () => {
  const installer = "RepoWeft_0.1.0_x64-setup.exe";
  const artifact = Buffer.from("installer bytes");
  const { signature, publicKeyConfig } = signFixture(
    artifact,
    installer,
    "0.1.0",
  );

  assert.doesNotThrow(() =>
    validateSignature(signature, installer, "0.1.0", artifact, publicKeyConfig),
  );
  assert.throws(() =>
    validateSignature(
      signature,
      "RepoWeft_0.2.0_x64-setup.exe",
      "0.1.0",
      artifact,
      publicKeyConfig,
    ),
  );
  assert.throws(() =>
    validateSignature(
      signature,
      installer,
      "0.1.0",
      Buffer.from("tampered bytes"),
      publicKeyConfig,
    ),
  );
});

async function publishFixture() {
  const root = await fixture();
  const directory = path.join(root, "release/v0.1.0");
  await mkdir(directory, { recursive: true });
  const installer = "RepoWeft_0.1.0_x64-setup.exe";
  const bytes = Buffer.from("signed installer fixture");
  const { signature, publicKeyConfig } = signFixture(bytes, installer, "0.1.0");
  await writeFile(
    path.join(root, "src-tauri/tauri.conf.json"),
    JSON.stringify({
      version: "0.1.0",
      plugins: {
        updater: {
          pubkey: publicKeyConfig,
          endpoints: [
            "https://github.com/example/RepoWeft/releases/latest/download/latest.json",
          ],
        },
      },
    }),
  );
  const notes = "第一版\n\nRelease notes with literal `code` and $(text).\n";
  const manifest = {
    version: "0.1.0",
    notes,
    platforms: {
      "windows-x86_64": {
        signature,
        url: `https://github.com/example/RepoWeft/releases/download/v0.1.0/${installer}`,
      },
    },
  };
  const contents = {
    [installer]: bytes,
    [`${installer}.sig`]: signature,
    "latest.json": JSON.stringify(manifest),
  };
  const sums = [];
  for (const [name, content] of Object.entries(contents)) {
    await writeFile(path.join(directory, name), content);
    sums.push(`${createHash("sha256").update(content).digest("hex")}  ${name}`);
  }
  await writeFile(path.join(directory, "SHA256SUMS.txt"), sums.join("\n"));
  await writeFile(path.join(directory, "release-notes.md"), notes);
  return root;
}

function fakePublisher({
  dirty = false,
  failUpload = false,
  published = false,
  networkFailure = false,
  existingDraft = false,
  wrongTag = false,
} = {}) {
  const calls = [];
  return {
    calls,
    run: async (command, args) => {
      calls.push([command, args]);
      if (command === "git") {
        if (args[0] === "status") return dirty ? " M package.json" : "";
        if (args[0] === "rev-parse") return "abcdef";
        if (args[0] === "symbolic-ref") return "main";
        if (args[0] === "remote")
          return "https://github.com/example/RepoWeft.git";
        if (args.includes("--heads")) return "abcdef\trefs/heads/main";
        if (wrongTag) return "123456\trefs/tags/v0.1.0";
        return "";
      }
      if (args[0] === "api") {
        if (networkFailure) throw new Error("HTTP 503");
        if (published) return JSON.stringify({ draft: false });
        if (existingDraft)
          return JSON.stringify({ draft: true, target_commitish: "abcdef" });
        throw new Error("HTTP 404");
      }
      if (failUpload && args[1] === "upload") throw new Error("Upload failed");
      return "";
    },
  };
}

test("publisher reads notes from a file and uploads all assets before publishing", async () => {
  const root = await publishFixture();
  const fake = fakePublisher();
  await publishRelease(root, "0.1.0", fake);
  const mutations = fake.calls.filter(
    ([cmd, args]) => cmd === "gh" && args[0] === "release",
  );
  assert.deepEqual(
    mutations.map(([, args]) => args[1]),
    ["create", "upload", "edit"],
  );
  assert.ok(mutations[0][1].includes("--draft"));
  assert.ok(mutations[0][1].includes("--notes-file"));
  assert.equal(
    mutations[0][1].at(-1),
    path.join(root, "release/v0.1.0/release-notes.md"),
  );
  assert.ok(mutations[2][1].includes("--draft=false"));
});

test("an interrupted draft can resume while a conflicting tag cannot publish", async () => {
  const root = await publishFixture();
  const resumed = fakePublisher({ existingDraft: true });
  await publishRelease(root, "0.1.0", resumed);
  const mutations = resumed.calls.filter(
    ([command, args]) => command === "gh" && args[0] === "release",
  );
  assert.deepEqual(
    mutations.map(([, args]) => args[1]),
    ["edit", "upload", "edit"],
  );
  const conflict = fakePublisher({ wrongTag: true });
  await assert.rejects(
    publishRelease(root, "0.1.0", conflict),
    /another commit/,
  );
  assert.ok(
    !conflict.calls.some(
      ([command, args]) => command === "gh" && args[0] === "release",
    ),
  );
});

test("failed uploads leave a draft and draft mode does not publish", async () => {
  const root = await publishFixture();
  const failing = fakePublisher({ failUpload: true });
  await assert.rejects(publishRelease(root, "0.1.0", failing), /Upload failed/);
  assert.ok(!failing.calls.some(([, args]) => args.includes("--draft=false")));
  const draft = fakePublisher();
  await publishRelease(root, "0.1.0", { ...draft, draft: true });
  assert.ok(!draft.calls.some(([, args]) => args.includes("--draft=false")));
});

test("dirty sources, published releases and network failures prevent writes", async () => {
  const root = await publishFixture();
  for (const options of [
    { dirty: true },
    { published: true },
    { networkFailure: true },
  ]) {
    const fake = fakePublisher(options);
    await assert.rejects(publishRelease(root, "0.1.0", fake));
    assert.ok(
      !fake.calls.some(([cmd, args]) => cmd === "gh" && args[0] === "release"),
    );
  }
});
