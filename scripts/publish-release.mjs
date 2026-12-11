import { fileURLToPath } from "node:url";
import { publishRelease } from "./publish-lib.mjs";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(
    "Usage: pnpm release:publish [version] [--draft]\nDefaults to the version in src-tauri/Cargo.toml and reads its release notes automatically. Commit and push the matching source first.",
  );
} else {
  try {
    const versions = args.filter((arg) => arg !== "--draft");
    if (versions.length > 1 || versions.some((arg) => arg.startsWith("-")))
      throw new Error("Provide one version and/or --draft.");
    const result = await publishRelease(
      fileURLToPath(new URL("../", import.meta.url)),
      versions[0],
      { draft: args.includes("--draft") },
    );
    console.log(`${result.draft ? "Draft ready" : "Published"}: ${result.url}`);
  } catch (error) {
    console.error(`Publish failed: ${error.message}`);
    process.exitCode = 1;
  }
}
