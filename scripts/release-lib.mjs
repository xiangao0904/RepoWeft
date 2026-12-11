import { readFile, writeFile } from "node:fs/promises";
import { createHash, createPublicKey, verify } from "node:crypto";
import path from "node:path";

const manifestFile = "src-tauri/Cargo.toml";
const versionLine = /^(version[ \t]*=[ \t]*")([^"\r\n]+)(")/m;

export function parseVersion(input) {
  const match = /^v?(\d+\.\d+\.\d+)$/.exec(String(input ?? "").trim());
  if (!match) {
    throw new Error("Version must be in the form 0.1.0 (or v0.1.0).");
  }
  return match[1];
}

function packageSection(manifest) {
  const section = manifest
    .split(/(?=^\[)/m)
    .find((part) => part.startsWith("[package]"));
  if (!section || !versionLine.test(section)) {
    throw new Error(`Missing package version in ${manifestFile}.`);
  }
  return section;
}

export async function readAppVersion(root) {
  const manifest = await readFile(path.join(root, manifestFile), "utf8");
  const section = packageSection(manifest);
  return parseVersion(versionLine.exec(section)[2]);
}

export async function applyVersion(root, version) {
  const file = path.join(root, manifestFile);
  const manifest = await readFile(file, "utf8");
  const section = packageSection(manifest);
  const updated = section.replace(
    versionLine,
    (_, before, _previous, after) =>
      `${before}${parseVersion(version)}${after}`,
  );
  if (updated !== section) {
    await writeFile(
      file,
      manifest.replace(section, () => updated),
    );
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
