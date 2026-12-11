import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import path from "node:path";
import { access } from "node:fs/promises";
import { publishRelease, releaseCommand } from "./publish-lib.mjs";
import {
  applyVersion,
  parseVersion,
  readAppVersion,
  validateSignature,
} from "./release-lib.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const usage = `Usage: node scripts/release.mjs [version] [options]

By default, the version comes from src-tauri/Cargo.toml.

Options:
  --key-file <path>  Read the updater signing key from a local file.
  --reuse-built      Reuse an existing signed NSIS installer instead of building.
  --publish          Publish to GitHub after packaging (requires committed, pushed source).
  --draft            Upload as a draft instead of publishing.
  --help             Show this message.

Key lookup order: --key-file, TAURI_SIGNING_PRIVATE_KEY, then
%LOCALAPPDATA%\\RepoWeft\\signing\\updater.key on Windows.
TAURI_SIGNING_PRIVATE_KEY_PASSWORD is passed through when set.
`;

function parseArgs(argv) {
  let version;
  let keyFile;
  let reuseBuilt = false;
  let publish = false;
  let draft = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help") return { help: true };
    if (arg === "--publish") {
      publish = true;
    } else if (arg === "--draft") {
      draft = true;
      publish = true;
    } else if (arg === "--reuse-built") {
      reuseBuilt = true;
    } else if (arg === "--key-file") {
      keyFile = argv[++i];
      if (!keyFile) throw new Error("--key-file needs a path.");
    } else if (arg.startsWith("--key-file=")) {
      keyFile = arg.slice("--key-file=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (version) {
      throw new Error("Only one version can be given.");
    } else {
      version = arg;
    }
  }
  return {
    version: version && parseVersion(version),
    keyFile,
    reuseBuilt,
    publish,
    draft,
  };
}

async function run(command, args, options = {}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      shell: false,
      ...options,
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else
        reject(new Error(`${command} ${args.join(" ")} exited with ${code}.`));
    });
  });
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function signingEnv(keyFile) {
  const env = { ...process.env };
  const defaultKeyFile =
    process.platform === "win32" && env.LOCALAPPDATA
      ? path.join(env.LOCALAPPDATA, "RepoWeft", "signing", "updater.key")
      : undefined;
  if (keyFile) {
    env.TAURI_SIGNING_PRIVATE_KEY = (
      await readFile(path.resolve(keyFile), "utf8")
    ).trim();
  } else if (!env.TAURI_SIGNING_PRIVATE_KEY && defaultKeyFile) {
    try {
      env.TAURI_SIGNING_PRIVATE_KEY = (
        await readFile(defaultKeyFile, "utf8")
      ).trim();
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (!env.TAURI_SIGNING_PRIVATE_KEY) {
    throw new Error(
      "No updater signing key found. Set TAURI_SIGNING_PRIVATE_KEY, pass --key-file <path>, or store the key at %LOCALAPPDATA%\\RepoWeft\\signing\\updater.key on Windows.",
    );
  }
  return env;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(usage);
    return;
  }

  const { keyFile, reuseBuilt, publish, draft } = args;
  const currentVersion = await readAppVersion(root);
  const version = args.version ?? currentVersion;
  if (publish)
    await releaseCommand(
      "gh",
      ["auth", "status", "--hostname", "github.com"],
      root,
    );
  const installer = `RepoWeft_${version}_x64-setup.exe`;
  const bundle = path.join(root, "src-tauri/target/release/bundle/nsis");
  const staged = path.join(root, "release", `v${version}`);

  const env = reuseBuilt ? undefined : await signingEnv(keyFile);

  await readFile(path.join(root, `docs/releases/v${version}.md`)).catch(() => {
    throw new Error(
      `Add docs/releases/v${version}.md before packaging v${version}.`,
    );
  });

  if (reuseBuilt && version !== currentVersion) {
    throw new Error(
      `To reuse a build, the version in Cargo.toml must be ${version}.`,
    );
  }
  if (version !== currentVersion) await applyVersion(root, version);
  console.log(`Packaging v${version}.`);

  if (reuseBuilt) {
    const candidates = [
      path.join(bundle, installer),
      path.join(staged, installer),
    ];
    let source;
    for (const candidate of candidates) {
      if (await exists(candidate)) {
        source = path.dirname(candidate);
        break;
      }
    }
    if (!source) {
      throw new Error(`No signed installer found for v${version}.`);
    }
    const signature = await readFile(
      path.join(source, `${installer}.sig`),
      "utf8",
    );
    const artifact = await readFile(path.join(source, installer));
    const config = JSON.parse(
      await readFile(path.join(root, "src-tauri/tauri.conf.json"), "utf8"),
    );
    validateSignature(
      signature,
      installer,
      version,
      artifact,
      config.plugins.updater.pubkey,
    );
    console.log(`Reusing the signed installer from ${source}.`);
  } else {
    await run(
      process.execPath,
      [
        path.join(root, "node_modules/@tauri-apps/cli/tauri.js"),
        "build",
        "--bundles",
        "nsis",
      ],
      { env },
    );
  }

  await run(process.execPath, [path.join(root, "scripts/prepare-release.mjs")]);

  const output = path.relative(root, staged);
  console.log(`\nRelease package is ready in ${output}.`);
  console.log(
    `Upload ${installer}, ${installer}.sig and latest.json to the v${version} GitHub Release.`,
  );
  console.log("Use release-notes.md as the release description.");
  if (publish) {
    const result = await publishRelease(root, version, { draft });
    console.log(`${result.draft ? "Draft ready" : "Published"}: ${result.url}`);
  }
}

main().catch((error) => {
  console.error(`Release failed: ${error.message}`);
  process.exitCode = 1;
});
