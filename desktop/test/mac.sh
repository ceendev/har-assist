#!/bin/bash
# Exercise the app inside the actual DMG, without copying into /Applications.
set -euo pipefail
version=$(node -p 'require("./package.json").version')
arch=$(node -p 'process.arch')
image="dist/desktop/release/Harcat-$version-mac-$arch.dmg"
if [[ ! -f "$image" ]]; then echo "Missing $image"; exit 1; fi
volume=$(mktemp -d)
hdiutil attach "$image" -readonly -nobrowse -mountpoint "$volume"
detach_image() {
    # macOS may hold the image briefly after Electron's last process exits.
    for delay in 1 2 4; do
        if hdiutil detach "$volume"; then
            rmdir "$volume" 2>/dev/null || true
            return 0
        fi
        sleep "$delay"
    done
    return 1
}
trap detach_image EXIT
app="$volume/Harcat.app"
plist="$app/Contents/Info.plist"
codesign --verify --deep --strict --verbose=2 "$app"
test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = io.github.ceendev.harcat
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeExtensions.0 raw "$plist")" = har
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeRole raw "$plist")" = Viewer
test -L "$volume/Applications"
cmp desktop/node_modules/electron/dist/LICENSE "$app/Contents/Resources/LICENSE.electron.txt"
cmp desktop/node_modules/electron/dist/LICENSES.chromium.html "$app/Contents/Resources/LICENSES.chromium.html"
HARCAT_DESKTOP_EXE="$app/Contents/MacOS/Harcat" node --test desktop/test/installed.test.js
