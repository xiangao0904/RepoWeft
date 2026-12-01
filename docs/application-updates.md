# Application updates

RepoWeft uses the Tauri v2 updater and the stable GitHub Release manifest:

`https://github.com/xiangao0904/RepoWeft/releases/latest/download/latest.json`

The initial release workflow builds Windows x64 NSIS installers and signed updater artifacts. Only publish a stable release after its installer, signature, and `latest.json` are present. Draft releases and prereleases are excluded from automatic updates. Keep the latest stable release's update assets available.

## Signing setup

The public verification key is committed in `src-tauri/tauri.conf.json`. Its matching private key was generated outside this repository, at `%LOCALAPPDATA%\RepoWeft\signing\updater.key` on the development machine. Back up this private key securely: existing installations require future updates to be signed by the same key.

Before running the release workflow, create the repository Actions secret `TAURI_SIGNING_PRIVATE_KEY` with the contents of that private key. It currently has an empty password; `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` may remain unset. Never commit or print the private key. No signing secret is configured automatically by this change.

For a local signed installer build in PowerShell:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Join-Path $env:LOCALAPPDATA 'RepoWeft\signing\updater.key'
pnpm tauri build --bundles nsis
```

## Manual release from a local build

GitHub Actions and repository signing secrets are optional when building and signing on your own computer.

1. Build the signed installer using the PowerShell command above. Keep the same private key for future releases.
2. Add the release notes to `docs/releases/vX.Y.Z.md`, then run `pnpm release:prepare`.
3. Open `release/vX.Y.Z/`. The script copies the installer and signature, generates `latest.json`, and prepares release notes and SHA-256 checksums. The current script prepares Windows x64 NSIS releases from the default Tauri output directory.
4. On GitHub, create a release with the exact tag `vX.Y.Z` pointing to the corresponding committed source. Paste the contents of `release-notes.md` into the description.
5. Upload the `.exe`, `.exe.sig`, and `latest.json` together. You may also upload `SHA256SUMS.txt`. Keep their filenames unchanged: the manifest points to the installer under this exact tag and filename.
6. Publish as a stable release and mark it as the latest release. Download the installer once to test the published asset. A complete automatic-upgrade test needs a later signed version as well.

The upload directory is ignored by Git. `pnpm release:prepare` packages existing build artifacts; run the signed build again after changing application code. It does not upload files or publish a release.

## Release process with GitHub Actions

1. Set the same version in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`, and update the Cargo lockfile.
2. Commit the version change, then push a matching `vX.Y.Z` tag when ready to release. You can also run the workflow manually.
3. The workflow creates a **draft** GitHub Release containing the signed installer and updater manifest. Review its release notes and artifacts, then publish it as a stable release.
4. Test an older installed version: check, download, verify, restart, and confirm the installed version and settings. This final installation test needs two signed released builds and must run outside the development session.

## Runtime behavior

- Settings retain the automatic-check preference (enabled by default), skipped version, and last successful check time. Storage failures fall back to in-memory settings.
- Installed builds check once, three seconds after startup, without blocking the main interface. Development builds skip startup checks and cannot install updates.
- Checks use a ten-second timeout and do not retry automatically during the same startup. Concurrent checks share the same request.
- Startup failures show no toast or modal; their status remains visible in Settings. Manual checks display a result, and can rediscover a skipped version.
- An available update prompts before downloading. Downloads have a five-minute timeout and display progress. Installation is a separate explicit action after signature verification. On failure, the current installation remains usable.
- Installation waits for the user to finish Git operations and close terminal sessions. On Windows, starting the installer exits the app; NSIS handles restarting it. Other supported platforms use the process plugin to restart after installation.

References: [Tauri updater](https://v2.tauri.app/plugin/updater/) and [Tauri GitHub Action](https://github.com/tauri-apps/tauri-action).
