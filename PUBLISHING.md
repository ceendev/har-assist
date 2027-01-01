# Publishing Harcat

Harcat has two independent distributions. The VS Code extension uses the
Marketplace ID [`suminwell.harcat`](https://marketplace.visualstudio.com/items?itemName=suminwell.harcat).
The npm package [`@suminwell/harcat`](https://www.npmjs.com/package/@suminwell/harcat)
provides the `harcat` executable. See the [installation and migration instructions](README.md#install-in-vs-code).

## VS Code releases

1. Update the version in `package.json` and `package-lock.json`. Update the
   version and source link in [README.md](README.md) and document the release
   in [CHANGELOG.md](CHANGELOG.md).
2. Run the checks below with Node.js 22 or later and install `harcat.vsix`
   in an isolated VS Code profile. Check a standard HAR and both audit formats.
3. Push to `ceen`. [Build and Publish](.github/workflows/actions.yml) compares
   the version with the branch tip before the push. A new version produces
   a tag, a GitHub Release, and the tested `harcat.vsix`.
4. The Marketplace job downloads the release asset, verifies its SHA-256,
   and runs `vsce publish --packagePath harcat.vsix --oidc`. Check the public
   listing and install the published version after validation finishes.

```sh
npm ci
npm run lint
npm run check
npm run check:cli
npm run package
npm run check:package
```

Pull requests and branch pushes without a version change run checks only.
Tag pushes and version changes on `main` can create GitHub releases. Only
`ceen` can publish to Marketplace. A Marketplace version is immutable.

If a Marketplace upload fails after GitHub release creation, first check
the publisher dashboard for an upload still being validated. For a failed
job, rerun the failed jobs on the original workflow run. A manual retry
from `ceen` also checks that the tag points to the current commit and
the rebuilt VSIX has identical contents. The existing asset stays intact.

```sh
gh workflow run actions.yml --ref ceen -f publish=true \
  -f release_tag="v$(node -p "require('./package.json').version")"
```

## Marketplace authentication

[Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace)
uses a short-lived GitHub OIDC token. The `suminwell` publisher policy
**Harcat release** authorizes these settings.

| Setting | Value |
| --- | --- |
| Repository owner | `ceendev` (ID `325867239`) |
| Repository | [`harcat`](https://github.com/ceendev/harcat) (ID `1359690326`) |
| Workflow | `actions.yml` |
| GitHub environment | `harcat-marketplace` |
| Deployment branch | `ceen` only |

Only the Marketplace job has `id-token: write`. The workflow uses the
pinned `@vscode/vsce` from the lockfile. It requires no stored Marketplace
PAT or Azure login. Do not point this job at the old publisher's environment.

After a repository rename, verify the permanent owner and repository IDs in
the publisher dashboard. Update both manifests, repository links and this
table. Check the generated Marketplace README, npm README and image URLs
before the next release. The extension ID and npm package name stay the same.

## npm CLI

The CLI version and executable are defined in `src/cli/manifest.json`. The
root extension manifest is private to npm. Publish only the archive built
from `dist/cli`. The VS Code release workflow does not publish to npm.

```sh
npm ci
npm run check:cli
npm pack ./dist/cli --pack-destination ./dist
version=$(node -p "require('./src/cli/manifest.json').version")
archive="./dist/suminwell-harcat-$version.tgz"
npm publish "$archive" --access public --dry-run
```

Inspect the archive and install it into a clean prefix. For a public release,
use `npm publish "$archive" --access public` with that exact archive. After
processing, compare the registry integrity to the local tarball and try
`npx @suminwell/harcat summary docs/examples/har-audit-2.0.example.har`.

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
3 MiB installed). The release workflow runs this check before uploading.
The check requires `unzip`, available on the Ubuntu runners and macOS.

Use a temporary directory for local checks to keep the source directory clean.

```bash
task_package_dir=$(mktemp -d)
npx --no-install vsce package --out "$task_package_dir/harcat.vsix"
HARCAT_VSIX="$task_package_dir/harcat.vsix" npm run check:package
```

## Icon provenance

The Harcat icon was created specifically for this project on September 11,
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
