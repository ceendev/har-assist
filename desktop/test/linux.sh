#!/bin/bash
# Run on a clean Ubuntu runner under Xvfb.
set -euo pipefail
version=$(node -p 'require("./package.json").version')
base="$PWD/dist/desktop/release/Harcat-$version-linux-x64"
test "$(dpkg-deb -f "$base.deb" Version)" = "$version"
test "$(rpm -qp --queryformat '%{VERSION}' "$base.rpm")" = "$version"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
check_launcher() {
    local entry="$1"
    desktop-file-validate "$entry"
    grep -Fx 'Name=Harcat' "$entry"
    grep -E '^Exec=.*harcat-desktop.*%F' "$entry"
    grep -F 'application/har+json' "$entry"
}
(
    cd "$temp"
    rpm2cpio "$base.rpm" | cpio -idm --quiet
    check_launcher usr/share/applications/harcat-desktop.desktop
    test -x opt/Harcat/harcat-desktop
    chmod +x "$base.AppImage"
    "$base.AppImage" --appimage-extract > /dev/null
    test -x squashfs-root/AppRun
    test -x squashfs-root/harcat-desktop
)
sudo apt-get install --no-install-recommends -y "$base.deb"
check_launcher /usr/share/applications/harcat-desktop.desktop
test -x /opt/Harcat/harcat-desktop
grep -F '*.har' /usr/share/mime/packages/harcat-desktop.xml
HARCAT_DESKTOP_EXE=/opt/Harcat/harcat-desktop node --test desktop/test/installed.test.js
sudo apt-get remove -y harcat-desktop
test ! -e /usr/share/applications/harcat-desktop.desktop
