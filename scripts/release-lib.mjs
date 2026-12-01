import { readFile, writeFile } from "node:fs/promises";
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

export function validateSignature(signature, installer, version) {
  let decoded;
  try {
    decoded = Buffer.from(signature, "base64").toString("utf8");
  } catch {
    throw new Error("The updater signature is not valid base64.");
  }
  const lines = decoded.trimEnd().split("\n");
  if (
    lines.length < 4 ||
    !lines[0].startsWith("untrusted comment:") ||
    !lines[2].startsWith("trusted comment:")
  ) {
    throw new Error("The updater signature is missing or malformed.");
  }
  if (
    !lines[2].includes(`\tfile:${installer}\t`) ||
    !lines[2].includes(`\tversion:${version}`)
  ) {
    throw new Error(
      `The signature is for a different build than ${installer} (v${version}).`,
    );
  }
}
