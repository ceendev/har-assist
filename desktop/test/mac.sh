#!/bin/bash
# Exercise the app inside the actual DMG, without copying into /Applications.
set -euo pipefail
case "${1:-}" in
    "") notarized=false ;;
    --notarized) notarized=true ;;
    *) echo "Usage: $0 [--notarized]" >&2; exit 2 ;;
esac
version=$(node -p 'require("./package.json").version')
arch=$(node -p 'process.arch')
image="dist/desktop/release/Harcat-$version-mac-$arch.dmg"
if [[ ! -f "$image" ]]; then echo "Missing $image"; exit 1; fi
if $notarized; then
    requirement='=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'
    codesign --verify --strict -R "$requirement" "$image"
    details=$(codesign --display --verbose=3 "$image" 2>&1)
    grep -q '^Timestamp=' <<< "$details"
    team=$(awk -F= '/^TeamIdentifier=/{print $2}' <<< "$details")
    [[ "$team" =~ ^[A-Z0-9]{10}$ ]] || exit 1
    requirement+=" and certificate leaf[subject.OU] = \"$team\""
    xcrun stapler validate "$image"
    spctl --assess --ignore-cache --no-cache --type open --context context:primary-signature "$image"
fi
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
test "$(lipo -archs "$app/Contents/MacOS/Harcat")" = "$(uname -m)"
if $notarized; then
    codesign --verify --strict -R "$requirement" "$app"
    details=$(codesign --display --verbose=3 "$app" 2>&1)
    grep -q '^Timestamp=' <<< "$details"
    grep 'flags=.*(runtime)' <<< "$details"
    xcrun stapler validate "$app"
    spctl --assess --ignore-cache --no-cache --type execute "$app"
    syspolicy_check distribution "$app"
fi
test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = io.github.ceendev.harcat
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeExtensions.0 raw "$plist")" = har
test "$(plutil -extract CFBundleDocumentTypes.0.CFBundleTypeRole raw "$plist")" = Viewer
test "$(readlink "$volume/Applications")" = /Applications
cmp desktop/node_modules/electron/dist/LICENSE "$app/Contents/Resources/LICENSE.electron.txt"
cmp desktop/node_modules/electron/dist/LICENSES.chromium.html "$app/Contents/Resources/LICENSES.chromium.html"
HARCAT_DESKTOP_EXE="$app/Contents/MacOS/Harcat" node --test desktop/test/installed.test.js
