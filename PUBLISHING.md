# Publishing Harcat

Harcat ships the desktop app, VS Code extension and CLI under one version.
The [desktop installers](README.md#desktop-app) are GitHub Release assets.
The extension uses the
Marketplace ID [`suminwell.harcat`](https://marketplace.visualstudio.com/items?itemName=suminwell.harcat).
The npm package [`@suminwell/harcat`](https://www.npmjs.com/package/@suminwell/harcat)
provides the `harcat` executable. See the [installation and migration instructions](README.md#install-in-vs-code).

## Release a new version

1. Run `npm version patch --no-git-tag-version` or specify the new version in
   place of `patch`. npm updates the root manifest and lockfile. The version
   hook updates `src/cli/manifest.json` and the version and source link in
   [README.md](README.md). Document the release in [CHANGELOG.md](CHANGELOG.md).
2. Run the checks below with Node.js 22.12 or later and install `harcat.vsix`
   in an isolated VS Code profile. Check a standard HAR and both audit formats.
3. Commit the changes and push to `ceen`. [Build and Publish](.github/workflows/actions.yml) compares
   the version with the branch tip before the push. A new version runs the
   [desktop checks](.github/workflows/desktop.yml) on four native runners.
   Both Mac builds must also pass [Developer ID signing and notarization](#macos-signing).
   When all checks pass, the workflow creates a tag and a GitHub Release with
   `harcat.vsix`, six desktop installers and their `SHA256SUMS`.
4. After the GitHub Release succeeds, two jobs publish independently.
   Marketplace receives the verified `harcat.vsix` release asset. npm receives
   the exact archive installed by the CLI tests. Each job verifies the SHA-256
   before publishing. Confirm the public versions and install both after validation.
5. Update the [Homebrew and WinGet manifests](#desktop-distribution) from the
   published checksums. The package manager indexes update separately.

```sh
npm ci
npm run lint
npm run check
npm run check:cli
npm run package
npm run check:package
npm ci --prefix desktop
npm run check:desktop
npm run package:desktop
```

Only version changes pushed to protected `ceen` create a release. Pull requests,
tag pushes, pushes to `main` and pushes without a version change run checks only.
Both registries require a new version for every release.

If a Marketplace upload fails after GitHub release creation, first check
the publisher dashboard for an upload still being validated. For a failed
job, rerun the failed jobs on the original workflow run. A manual retry
from `ceen` also checks that the tag points to the current commit and
the rebuilt VSIX has identical contents. The existing asset stays intact.

```sh
gh workflow run actions.yml --repo ceendev/harcat --ref ceen -f publish=true \
  -f release_tag="v$(node -p "require('./package.json').version")"
```

## Desktop distribution

Desktop tooling uses a separate lockfile in `desktop/`. Build on each target OS
and architecture. Use `xvfb-run -a npm run check:desktop` on headless Linux.
The native tests in `desktop/test/` exercise real installers and menu entries
on disposable machines. The macOS jobs mount the DMGs on Intel and Apple
silicon. Windows checks a per-user NSIS install, its Start menu shortcut and
uninstall. Ubuntu checks all three Linux packages and installs the DEB.
The app launches and opens a sample HAR on each runner.

Mac releases through 0.2.8 have ad hoc signatures. New releases require
notarized apps and DMGs on both architectures. The Windows installer is
unsigned and Windows may show a SmartScreen warning.

Once all six assets are available, run the following from the released source.

```sh
version=$(node -p "require('./package.json').version")
dist=$(mktemp -d)
gh release download "v$version" --repo ceendev/harcat -D "$dist" -p SHA256SUMS -p 'Harcat-*'
(cd "$dist" && shasum -a 256 -c SHA256SUMS)
node desktop/manifests.mjs "$dist/SHA256SUMS" "$dist"
gh workflow run desktop.yml --repo ceendev/harcat --ref ceen -f verify_winget=true
```

- Review the generated `$dist/harcat.rb` and copy it to `Casks/harcat.rb` in
  both [suminwell/homebrew-homebrew](https://github.com/suminwell/homebrew-homebrew)
  (`main`, for one-command installs) and this repository (`ceen`, for existing
  `ceendev/harcat/harcat` users). Commit and push the same file to each branch
  without changing the package version. Both casks download the DMGs from
  `ceendev/harcat` releases. Verify a [fresh install](README.md#macos) with
  no prior tap and check the version with `brew list --cask --versions harcat`.
- The manual WinGet job runs `winget validate` and `winget download` on a
  fresh Windows runner. It verifies the downloaded EXE against `SHA256SUMS`,
  runs the NSIS installer with `/S`, checks the Start menu shortcut, opens
  the app and verifies removal. Compare the `verified-winget-manifest`
  artifact with `$dist/winget`.
- Test `winget install --manifest` separately. Windows may prompt before
  starting an unsigned EXE from a local manifest. On a disposable Windows
  desktop with WinGet 1.28 or newer, install the desktop test dependencies
  with `npm ci --prefix desktop --ignore-scripts` and extract the verified
  artifact into `dist/desktop/winget`. In an elevated PowerShell, run
  `./desktop/test/windows.ps1 -Source WinGetManifest`. This enables local
  manifests on the test machine. Record any Windows prompts in the PR.
- Submit only that version's manifest directory to
  [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs/blob/master/CONTRIBUTING.md).
  Check the PR and confirm `winget search --id CeenDev.Harcat --exact`
  returns the new version before announcing catalog availability.

## macOS signing

Use the **Desktop packages** workflow from `ceen` to test Apple signing on
Intel and Apple silicon without publishing anything.

```sh
gh workflow run desktop.yml --repo ceendev/harcat --ref ceen -f sign_mac=true
```

This run submits the app and disk image for each architecture to Apple.
It leaves only the ad hoc build inputs as short-lived Actions artifacts.
It does not upload the signed installers, create a tag or update any channel.

The GitHub environment `harcat-macos` allows only the `ceen` branch, with
administrator bypass disabled. Limit pushes to trusted maintainers, enforce
protection for administrators and disable force pushes and branch deletion.
Review changes to all workflows on this branch before pushing. Any workflow
on an allowed branch can request the environment.

Keep these secrets in **Settings → Environments → harcat-macos**. Rotate
the certificate and its password together and rerun the check above.

| Environment secret | Contents |
| --- | --- |
| `MAC_CERTIFICATE_P12` | Base64 of an encrypted PKCS#12 containing one Developer ID Application identity and its intermediate certificate |
| `MAC_CERTIFICATE_PASSWORD` | Password for that PKCS#12 |
| `APPLE_TEAM_ID` | Team that issued the certificate |
| `APPLE_ID` | Apple developer account email |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for the Apple notary service |

Normal builds use ad hoc signing and have no Apple credentials. A fresh
GitHub-hosted Mac downloads the tested DMG from the same run. Only
[`desktop/macos/sign.sh`](desktop/macos/sign.sh) receives the five secrets.
It signs nested code with Hardened Runtime, submits the app to Apple,
staples its ticket, then repeats the process for the DMG. The script
removes the temporary keychain before installing test dependencies or
launching Harcat. The mounted app must pass signature, ticket, Gatekeeper,
distribution, architecture and HAR opening checks. A signing failure blocks
the release. Check the signing order and entitlements when upgrading Electron.

## Marketplace authentication

[Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace)
uses a short-lived GitHub OIDC token. The `suminwell` publisher policy
**Harcat Marketplace** authorizes these settings.

| Setting | Value |
| --- | --- |
| Repository owner | `ceendev` (ID `325867239`) |
| Repository | [`harcat`](https://github.com/ceendev/harcat) (ID `1359690326`) |
| Workflow | `actions.yml` |
| GitHub environment | `harcat-marketplace` |
| Deployment branch | `ceen` only |

The Marketplace job runs `vsce publish --packagePath harcat.vsix --oidc`
with the pinned `@vscode/vsce` from the lockfile. It requires no stored
Marketplace PAT or Azure login. Only the Marketplace and npm jobs can request
OIDC tokens. Each uses its own environment restricted to the `ceen` branch.

After a repository rename, update the repository name in both trusted
publisher configurations even when the numeric IDs stay the same.
Update both manifests, repository links and this table. Check the generated
Marketplace README, npm README and image URLs before the next release.

## npm CLI

The [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for
`@suminwell/harcat` authorizes `ceendev/harcat`, `actions.yml` and the
`harcat-npm` environment. On a version change pushed to `ceen`, GitHub
publishes the tested CLI archive with provenance using a short-lived OIDC
credential. The root extension manifest stays private to npm.

To check the trust relationship without creating a release or publishing
anything, run the following from `ceen`. The check exchanges an OIDC token
with npm and discards the credential.

```sh
gh workflow run actions.yml --repo ceendev/harcat --ref ceen \
  -f verify_npm=true -f publish=false \
  -f release_tag="v$(node -p "require('./package.json').version")"
```

To inspect the same archive that the CLI tests installed, run these local
checks before pushing.

```sh
npm ci
archive="$(mktemp -d)/harcat.tgz"
HARCAT_CLI_ARCHIVE="$archive" npm run check:cli
npm publish "$archive" --access public --dry-run
```

If publishing fails, check the registry before retrying the failed job on
the original run. After processing, compare the registry integrity to the
`harcat-cli` workflow artifact. Install the published package in a fresh
profile and try the following commands with the synthetic examples.

```sh
harcat summary docs/examples/har-audit-2.0.example.har
harcat docs/examples/har-audit-2.0.example.har
harcat docs/examples/har-audit-1.0.har
harcat status
harcat stop
```

Before stopping, check both links share the PID and port, inspect a request
and open the file report in a browser. Test a network URL on a trusted
network. Confirm both links stop responding after `harcat stop`.

## Package contents and checks

`.vscodeignore` is a runtime allowlist. `npm run build` creates the extension
entry point at `dist/extension.js` and the browser runtime in `dist/webview/`.
`components.bundle.js` includes the Inspector, toolbar, audit UI, viewer,
CodeMirror and lossless JSON support. Its sibling `audit-worker.bundle.js`
contains QuickJS and its WebAssembly runtime for user-triggered checks.
The other browser scripts, styles and markup are copied without rewriting.

`npm run build:cli` uses the same webview builder for the standalone
viewer in `dist/cli/web`. The npm archive includes the CLI, its background
service, browser resources, sources and licenses. `npm run check:cli`
packs and installs this archive offline and tests the viewer through HTTP
with a separate user directory for each service.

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
