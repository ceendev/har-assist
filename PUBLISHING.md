# Publishing Har Assist

The extension identity is `yeceen.har-assist`:

- Marketplace publisher ID: `yeceen`.
- Extension name: `har-assist`.
- Source repository: <https://github.com/ceendev/har-assist>.

This identity and its Marketplace presentation are independent from the upstream
project. The README retains the required license attribution and states the
non-affiliation prominently.

## npm CLI

The CLI version and executable are defined in `src/cli/manifest.json`. Its
release is independent of the VS Code version. The root `package.json` is
the extension manifest. Publish only an archive built from `dist/cli`.

```sh
npm ci
npm run check:cli
npm pack ./dist/cli --pack-destination ./dist
version=$(node -p "require('./src/cli/manifest.json').version")
archive="./dist/har-assist-$version.tgz"
npm publish "$archive" --access public --dry-run
```

Inspect the archive and install it into a clean prefix. For a public release,
use `npm publish "$archive" --access public` with that exact archive. Verify
the registry version, integrity, executable and a sample command after the
registry finishes processing the upload.

## One-time setup

Create a GitHub environment named `marketplace` under **Settings > Environments**.
If deployment restrictions are configured, allow the version tags used for
releases.

Har Assist uses Microsoft Entra ID with GitHub OIDC for long-term publishing; no
stored PAT is required.

1. Configure a user-assigned managed identity in Azure and record its client ID
   and tenant ID.
2. Configure its GitHub federated credential with:
   - Issuer: `https://token.actions.githubusercontent.com`
   - Subject: `repo:ceendev@325867239/har-assist@1359690326:environment:marketplace`
   - Audience: `api://AzureADTokenExchange`
3. Add the managed identity to the Azure DevOps organization connected to the
   Marketplace publisher, with **Stakeholder** access.
4. Add its Azure DevOps profile ID to publisher `yeceen` as a **Contributor**.
5. Set GitHub Actions variables `AZURE_CLIENT_ID` and `AZURE_TENANT_ID` at the
   repository or `marketplace` environment level.

The numeric organization and repository IDs in the immutable OIDC subject stay
stable across a GitHub repository rename, but the repository name embedded in the
subject changes. Update the Azure federated credential to the exact subject above
after renaming the repository.

References: [Marketplace authentication](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace)
and [Azure Login with OIDC](https://github.com/Azure/login#login-with-openid-connect-oidc-recommended).

## Release a version

1. Update the version in `package.json` and synchronize `package-lock.json`.
2. Run `npm ci`, `npm run check`, `npm run package`, and `npm run check:package`.
3. Install and verify `har-assist.vsix` locally.
4. Commit and push to `ceen` or `main`.
5. The **Auto Release on Version Bump** workflow detects the version change,
   builds and checks the VSIX, creates its tag and GitHub Release, then publishes
   to Marketplace.

Pushes without a version change and pull requests build and verify only. Existing
release/tag and manual publishing workflows remain available for retries. A
published version cannot be reused; increment the version for every release.

## Package contents and checks

`.vscodeignore` is a runtime allowlist. `npm run build` creates the extension
entry point at `dist/extension.js` and the browser runtime in `dist/webview/`.
`components.bundle.js` includes the Inspector, toolbar, audit UI, viewer,
CodeMirror and lossless JSON support. Its sibling `audit-worker.bundle.js`
contains QuickJS and its WebAssembly runtime for user-triggered checks.
The other browser scripts, styles and markup are copied without rewriting.

Git ignores `dist/`. Both `npm run check` and VSCE's `vscode:prepublish` hook
rebuild it. Ship the listed runtime files, icon, jQuery, Codicons CSS/font and
dependency notices. Source maps, development previews and HAR files stay out
of the VSIX.

`npm run check:package` extracts the actual VSIX into a temporary directory and
runs viewer and audit tests using only its packaged runtime resources. It also
checks CSS image/font references, licenses, and size budgets (1 MiB compressed,
3 MiB installed). Both publishing workflows run this check before uploading.
The check requires `unzip`, available on the Ubuntu runners and macOS.

For local checks without leaving a VSIX in the source directory:

```bash
task_package_dir=$(mktemp -d)
npx --no-install vsce package --out "$task_package_dir/har-assist.vsix"
HAR_ASSIST_VSIX="$task_package_dir/har-assist.vsix" npm run check:package
```

To retry a release explicitly:

```bash
gh workflow run actions.yml --repo ceendev/har-assist --ref v0.1.0 \
  -f publish=true -f release_tag=v0.1.0
```

The Marketplace URL will be
<https://marketplace.visualstudio.com/items?itemName=yeceen.har-assist> after the
first approved publication.

Because the publisher was previously restricted by Marketplace enforcement,
contact `VSMarketplace@microsoft.com` and obtain confirmation that the publisher
is unlocked before attempting the first Har Assist release. A new extension ID
must not be used to bypass an unresolved Marketplace restriction.

## Icon provenance

The Har Assist icon was created specifically for this project on September 11,
2026 using OpenAI image-generation tooling. No upstream artwork, screenshots, or
other extension icons were provided as inputs or references.

The written brief requested three cyan and blue network request traces converging
toward a mint assistant sparkle on a navy rounded-square tile. It explicitly
excluded text, letters, trademarks, the VS Code logo, browser logos, pencils,
document outlines, magnifying glasses, and generic robot imagery.

The selected image was resized without compositing it with third-party artwork.

| File | Role | SHA-256 |
| --- | --- | --- |
| `assets/icon.png` | 128 x 128 Marketplace icon | `0988dcda3b52688cedccb19387358c92ea7225ec41e4ff7d3aabec660a2ee85e` |
| `assets/icon-master.png` | 1254 x 1254 generated master | `c74bbb9d4180e60ce384498c1b889d9ee9da67f2fe4d998a272ef278ad5ac145` |

The high-resolution master is kept in the source repository for provenance and
excluded from the packaged VSIX.
