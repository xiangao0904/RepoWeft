import { readFile, mkdir, copyFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFile(path.join(root, name), "utf8");
const config = JSON.parse(await read("src-tauri/tauri.conf.json"));
const packageInfo = JSON.parse(await read("package.json"));
const cargo = await read("src-tauri/Cargo.toml");
const version = config.version;
if (
  !/^\d+\.\d+\.\d+$/.test(version) ||
  packageInfo.version !== version ||
  cargo.match(/^version = "([^"]+)"/m)?.[1] !== version
) {
  throw new Error(
    "Package, Cargo, and Tauri must have the same stable version.",
  );
}
const endpoint = config.plugins.updater.endpoints[0];
const repository = endpoint.match(
  /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/latest\/download\/latest\.json$/,
)?.[1];
if (!repository)
  throw new Error("Expected a GitHub Releases updater endpoint.");
const installer = `RepoWeft_${version}_x64-setup.exe`;
const source = path.join(root, "src-tauri/target/release/bundle/nsis");
const output = path.join(root, "release", `v${version}`);
const signature = (
  await readFile(path.join(source, `${installer}.sig`), "utf8")
).trim();
const decoded = Buffer.from(signature, "base64").toString("utf8");
if (
  !decoded.startsWith("untrusted comment:") ||
  !decoded.includes("\ntrusted comment:")
) {
  throw new Error(
    "The updater signature is missing or malformed. Build a signed installer first.",
  );
}
const notes = await read(`docs/releases/v${version}.md`);
await mkdir(output, { recursive: true });
await copyFile(path.join(source, installer), path.join(output, installer));
await copyFile(
  path.join(source, `${installer}.sig`),
  path.join(output, `${installer}.sig`),
);
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature,
      url: `https://github.com/${repository}/releases/download/v${version}/${encodeURIComponent(installer)}`,
    },
  },
};
await writeFile(
  path.join(output, "latest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
await writeFile(path.join(output, "release-notes.md"), notes);
const assets = [installer, `${installer}.sig`, "latest.json"];
const checksums = await Promise.all(
  assets.map(async (name) => {
    const hash = createHash("sha256")
      .update(await readFile(path.join(output, name)))
      .digest("hex");
    return `${hash}  ${name}`;
  }),
);
await writeFile(
  path.join(output, "SHA256SUMS.txt"),
  `${checksums.join("\n")}\n`,
);
console.log(`Prepared v${version} in ${output}`);
console.log(`Upload ${assets.join(", ")} to the v${version} release.`);
console.log(
  "Use release-notes.md for the description. SHA256SUMS.txt is optional.",
);
