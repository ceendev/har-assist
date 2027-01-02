#!/bin/bash
# Exercise the app inside the actual DMG, without copying into /Applications.
set -euo pipefail
version=$(node -p 'require("./package.json").version')
arch=$(node -p 'process.arch')
image="dist/desktop/release/Harcat-$version-mac-$arch.dmg"
if [[ ! -f "$image" ]]; then echo "Missing $image"; exit 1; fi
volume=$(mktemp -d)
hdiutil attach "$image" -readonly -nobrowse -mountpoint "$volume"
trap 'hdiutil detach "$volume"; rmdir "$volume" 2>/dev/null || true' EXIT
app="$volume/Harcat.app"
plist="$app/Contents/Info.plist"
codesign --verify --deep --strict --verbose=2 "$app"
test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = io.github.ceendev.harcat
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeExtensions.0 raw "$plist")" = har
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeRole raw "$plist")" = Viewer
test -L "$volume/Applications"
HARCAT_DESKTOP_EXE="$app/Contents/MacOS/Harcat" node --test desktop/test/installed.test.js
