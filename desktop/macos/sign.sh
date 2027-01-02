#!/bin/bash
# Run on a fresh GitHub-hosted Mac. No dependency installs or app execution
# until this process has removed its signing identity and notary credentials.
set +x
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
export -n MAC_CERTIFICATE_P12 MAC_CERTIFICATE_PASSWORD APPLE_TEAM_ID APPLE_ID APPLE_APP_SPECIFIC_PASSWORD
: "${MAC_CERTIFICATE_P12:?}" "${MAC_CERTIFICATE_PASSWORD:?}" "${APPLE_ID:?}" "${APPLE_APP_SPECIFIC_PASSWORD:?}"
[[ "${APPLE_TEAM_ID:?}" =~ ^[A-Z0-9]{10}$ ]] || exit 1
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_REPOSITORY_ID" == 1359690326 ]] || exit 1
[[ "$GITHUB_REF" == refs/heads/ceen && "$GITHUB_REF_PROTECTED" == true ]] || exit 1

case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) exit 1 ;;
esac
version=$(plutil -extract version raw package.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
image="dist/desktop/release/Harcat-$version-mac-$arch.dmg"
[[ -f "$image" && ! -L "$image" ]] || exit 1
work=$(mktemp -d "${RUNNER_TEMP:?}/harcat-sign.XXXXXXXX")
work=$(realpath "$work")
volume="$work/volume"
app="$work/Harcat.app"
keychain="$work/signing.keychain-db"
mounted=false
cleanup() {
    local result=$?
    trap - EXIT
    if [[ -e "$keychain" ]]; then
        security delete-keychain "$keychain" >/dev/null || result=1
    fi
    if $mounted; then hdiutil detach "$volume" -quiet || exit 1; fi
    rm -rf "$work"
    exit "$result"
}
trap cleanup EXIT

# Keep the installer layout, volume icon and Applications link. Work on a
# writable copy, with space for the new code signatures and stapled ticket.
echo "Checking the $arch build of Harcat $version"
hdiutil convert "$image" -format UDRW -o "$work/writable.dmg" -quiet
hdiutil resize -size 650m "$work/writable.dmg" -quiet
mkdir "$volume"
hdiutil attach "$work/writable.dmg" -nobrowse -noautoopen -mountpoint "$volume" -quiet
mounted=true
test "$(readlink "$volume/Applications")" = /Applications
test "$(realpath "$volume/Harcat.app")" = "$volume/Harcat.app"
# Discard the ad hoc signature attributes from electron-builder's resources.
(umask 022; ditto --noextattr "$volume/Harcat.app" "$app")
codesign --verify --strict --deep "$app"
plist="$app/Contents/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$plist")" = io.github.ceendev.harcat
test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$version"
test "$(lipo -archs "$app/Contents/MacOS/Harcat")" = "$(uname -m)"

echo 'Importing the Developer ID into an ephemeral keychain'
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 5400 "$keychain"
security unlock-keychain -p "$password" "$keychain"
printf '%s' "$MAC_CERTIFICATE_P12" | base64 -D > "$work/identity.p12"
security import "$work/identity.p12" -k "$keychain" -f pkcs12 \
    -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign >/dev/null
rm "$work/identity.p12"
unset MAC_CERTIFICATE_P12 MAC_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
unset password
identity=$(security find-identity -v -p codesigning "$keychain" |
    awk -v team="($APPLE_TEAM_ID)" '/"Developer ID Application: / && index($0,team) {print $2}')
[[ "$identity" =~ ^[0-9A-F]{40}$ ]] || { echo 'Expected one valid Developer ID for this team' >&2; exit 1; }
requirement="=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = \"$APPLE_TEAM_ID\""
if ! xcrun notarytool store-credentials harcat --keychain "$keychain" \
    --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" \
    --validate >/dev/null 2>&1; then
    echo 'Apple notary credentials could not be validated' >&2
    exit 1
fi
unset APPLE_TEAM_ID APPLE_ID APPLE_APP_SPECIFIC_PASSWORD

sign_code() {
    local target=$1
    test "$(realpath "$target")" = "$target"
    shift
    codesign --force --timestamp --options runtime --keychain "$keychain" \
        --sign "$identity" "$@" "$target"
    codesign --verify --strict -R "$requirement" "$target"
}
notarize() {
    local upload=$1 target=$2
    echo "Submitting $(basename "$upload") to Apple"
    xcrun notarytool submit "$upload" --keychain "$keychain" -p harcat \
        --wait --timeout 30m --output-format json > "$work/result.json"
    if [[ "$(plutil -extract status raw "$work/result.json")" != Accepted ]]; then
        echo 'Apple did not accept the submission. Check the notary log.' >&2
        exit 1
    fi
    echo "Apple accepted $(basename "$upload")"
    for delay in 1 5 15; do
        if xcrun stapler staple -q "$target"; then break; fi
        sleep "$delay"
    done
    xcrun stapler validate "$target"
}

# Sign from the inside out. Only Electron application bundles need V8 JIT.
fw="$app/Contents/Frameworks"
electron="$fw/Electron Framework.framework/Versions/A"
sign_code "$electron/Helpers/app_shim_loader"
sign_code "$electron/Helpers/chrome_crashpad_handler"
sign_code "$electron/Libraries/libffmpeg.dylib"
sign_code "$electron/Libraries/libvk_swiftshader.dylib"
sign_code "$fw/Squirrel.framework/Versions/A/Resources/ShipIt"
for framework in "$fw"/*.framework; do sign_code "$framework"; done
for bundle in "$fw"/*.app "$app"; do
    sign_code "$bundle" --entitlements desktop/macos/entitlements.plist
done
codesign --verify --deep --strict -R "$requirement" "$app"
ditto -c -k --keepParent "$app" "$work/Harcat.zip"
notarize "$work/Harcat.zip" "$app"

# Staple the app before packing so it can also be assessed outside the DMG.
cmp "$app/Contents/Resources/app.asar" "$volume/Harcat.app/Contents/Resources/app.asar"
rm -rf "$volume/Harcat.app"
(umask 022; ditto "$app" "$volume/Harcat.app")
xcrun stapler validate "$volume/Harcat.app"
hdiutil detach "$volume" -quiet
mounted=false
hdiutil resize -size min "$work/writable.dmg" -quiet
hdiutil convert "$work/writable.dmg" -format UDZO -imagekey zlib-level=9 -o "$work/Harcat.dmg" -quiet
codesign --timestamp --keychain "$keychain" --sign "$identity" "$work/Harcat.dmg"
notarize "$work/Harcat.dmg" "$work/Harcat.dmg"
codesign --verify --strict -R "$requirement" "$work/Harcat.dmg"
mv "$work/Harcat.dmg" "$image"
