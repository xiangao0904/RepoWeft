import { fileURLToPath } from "node:url";
import { publishRelease } from "./publish-lib.mjs";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(
    "Usage: pnpm release:publish <version> [--draft]\nReads release/v<version>/release-notes.md automatically. Commit and push the matching source first.",
  );
} else {
  try {
    const [version, ...options] = args;
    if (options.some((option) => option !== "--draft"))
      throw new Error("Only --draft is supported.");
    const result = await publishRelease(
      fileURLToPath(new URL("../", import.meta.url)),
      version,
      { draft: options.includes("--draft") },
    );
    console.log(`${result.draft ? "Draft ready" : "Published"}: ${result.url}`);
  } catch (error) {
    console.error(`Publish failed: ${error.message}`);
    process.exitCode = 1;
  }
}
