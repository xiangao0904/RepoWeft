import { readFile, writeFile } from "node:fs/promises";
import { createHash, createPublicKey, verify } from "node:crypto";
import path from "node:path";

const VERSION_FILES = [
  "package.json",
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "README.md",
  "README.zh-CN.md",
];

export function parseVersion(input) {
  const match = /^v?(\d+\.\d+\.\d+)$/.exec(String(input ?? "").trim());
  if (!match) {
    throw new Error("Version must be in the form 0.1.0 (or v0.1.0).");
  }
  return match[1];
}

async function updateFile(root, name, version) {
  const file = path.join(root, name);
  const current = await readFile(file, "utf8");
  let updated;

  if (name.endsWith(".json")) {
    updated = current.replace(/("version"\s*:\s*)"[^"]+"/, (_, prefix) => {
      return `${prefix}"${version}"`;
    });
  } else if (name === "src-tauri/Cargo.toml") {
    updated = current.replace(
      /(\[package\][\s\S]*?)^version = "[^"]+"/m,
      (_, prefix) => `${prefix}version = "${version}"`,
    );
  } else if (name === "src-tauri/Cargo.lock") {
    updated = current.replace(
      /(\[\[package\]\]\nname = "repoweft"\nversion = ")[^"]+"/,
      (_, prefix) => `${prefix}${version}"`,
    );
  } else if (name.startsWith("README")) {
    updated = current.replace(
      /RepoWeft_\d+\.\d+\.\d+_x64-setup\.exe/g,
      `RepoWeft_${version}_x64-setup.exe`,
    );
  } else {
    throw new Error(`Don't know how to update ${name}.`);
  }

  if (updated === current) {
    if (!isCurrent(name, current, version)) {
      throw new Error(`Could not find the version in ${name}.`);
    }
    return current;
  }
  await writeFile(file, updated);
  return updated;
}

function isCurrent(name, content, version) {
  if (name.endsWith(".json")) return JSON.parse(content).version === version;
  if (name === "src-tauri/Cargo.toml") {
    return /^\[package\][\s\S]*?^version = "([^"]+)"/m.exec(content)?.[1] === version;
  }
  if (name === "src-tauri/Cargo.lock") {
    return (
      /\[\[package\]\]\nname = "repoweft"\nversion = "([^"]+)"/.exec(content)?.[1] ===
      version
    );
  }
  return content.includes(`RepoWeft_${version}_x64-setup.exe`);
}

export async function applyVersion(root, version) {
  for (const name of VERSION_FILES) {
    await updateFile(root, name, version);
  }

  const [pkg, config, cargo, lock, readme, readmeZh] = await Promise.all(
    VERSION_FILES.map((name) => readFile(path.join(root, name), "utf8")),
  );
  const cargoVersion = /^\[package\][\s\S]*?^version = "([^"]+)"/m.exec(cargo)?.[1];
  const lockVersion =
    /\[\[package\]\]\nname = "repoweft"\nversion = "([^"]+)"/.exec(lock)?.[1];
  if (
    JSON.parse(pkg).version !== version ||
    JSON.parse(config).version !== version ||
    cargoVersion !== version ||
    lockVersion !== version ||
    !readme.includes(`RepoWeft_${version}_x64-setup.exe`) ||
    !readmeZh.includes(`RepoWeft_${version}_x64-setup.exe`)
  ) {
    throw new Error("Version verification failed after the update.");
  }
}

function publicKeyFromConfig(encoded) {
  const lines = Buffer.from(encoded, "base64")
    .toString("utf8")
    .trimEnd()
    .split("\n");
  const keyLine = lines.find((line) => !line.startsWith("untrusted comment:"));
  const bytes = Buffer.from(keyLine ?? "", "base64");
  if (bytes.length !== 42) {
    throw new Error("The configured updater public key is malformed.");
  }
  const spki = Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    bytes.subarray(10, 42),
  ]);
  return {
    algorithm: bytes.subarray(0, 2),
    id: bytes.subarray(2, 10),
    key: createPublicKey({ key: spki, format: "der", type: "spki" }),
  };
}

export function validateSignature(
  signature,
  installer,
  version,
  artifact,
  publicKey,
) {
  const decoded = Buffer.from(signature, "base64").toString("utf8");
  const lines = decoded.trimEnd().split("\n");
  if (
    lines.length < 4 ||
    !lines[0].startsWith("untrusted comment:") ||
    !lines[2].startsWith("trusted comment:")
  ) {
    throw new Error("The updater signature is missing or malformed.");
  }
  const trusted = lines[2].slice("trusted comment: ".length);
  if (
    !trusted.includes(`\tfile:${installer}\t`) ||
    !trusted.includes(`\tversion:${version}`)
  ) {
    throw new Error(
      `The signature is for a different build than ${installer} (v${version}).`,
    );
  }

  if (!artifact || !publicKey) return;

  const signed = Buffer.from(lines[1], "base64");
  const global = Buffer.from(lines[3], "base64");
  if (signed.length !== 74 || global.length !== 64) {
    throw new Error("The updater signature is malformed.");
  }
  const key = publicKeyFromConfig(publicKey);
  if (!signed.subarray(2, 10).equals(key.id)) {
    throw new Error("The updater signature was made with a different key.");
  }
  const algorithm = signed.subarray(0, 2);
  const message = algorithm.equals(Buffer.from([0x45, 0x44]))
    ? createHash("blake2b512").update(artifact).digest()
    : algorithm.equals(Buffer.from([0x45, 0x64]))
      ? artifact
      : null;
  if (!message) {
    throw new Error("The updater signature uses an unsupported algorithm.");
  }
  const ed25519 = signed.subarray(10, 74);
  if (
    !verify(null, message, key.key, ed25519) ||
    !verify(
      null,
      Buffer.concat([ed25519, Buffer.from(trusted)]),
      key.key,
      global,
    )
  ) {
    throw new Error("The updater signature does not match the installer.");
  }
}
