import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { applyVersion, parseVersion, validateSignature } from "../scripts/release-lib.mjs";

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
  assert.match(await readFile(path.join(root, "package.json"), "utf8"), /"version": "0\.2\.0"/);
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
  assert.match(await readFile(path.join(root, "README.md"), "utf8"), /RepoWeft_0\.2\.0/);
  assert.match(await readFile(path.join(root, "README.zh-CN.md"), "utf8"), /RepoWeft_0\.2\.0/);
  await applyVersion(root, "0.2.0");
});

function signFixture(content, installer, version) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const algorithm = Buffer.from([0x45, 0x44]);
  const id = Buffer.from("1234567890abcdef", "hex");
  const rawKey = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const publicKeyConfig = Buffer.from(
    `untrusted comment: minisign public key: TEST\n${Buffer.concat([algorithm, id, rawKey]).toString("base64")}\n`,
  ).toString("base64");

  const trusted = `timestamp:1\tfile:${installer}\tversion:${version}`;
  const digest = createHash("blake2b512").update(content).digest();
  const ed25519 = sign(null, digest, privateKey);
  const global = sign(null, Buffer.concat([ed25519, Buffer.from(trusted)]), privateKey);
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
  const { signature, publicKeyConfig } = signFixture(artifact, installer, "0.1.0");

  assert.doesNotThrow(() =>
    validateSignature(signature, installer, "0.1.0", artifact, publicKeyConfig),
  );
  assert.throws(() =>
    validateSignature(signature, "RepoWeft_0.2.0_x64-setup.exe", "0.1.0", artifact, publicKeyConfig),
  );
  assert.throws(() =>
    validateSignature(signature, installer, "0.1.0", Buffer.from("tampered bytes"), publicKeyConfig),
  );
});
