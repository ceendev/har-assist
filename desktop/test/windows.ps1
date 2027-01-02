# Run on a clean, disposable Windows runner.
param([ValidateSet('Build', 'WinGetDownload', 'WinGetManifest')] [string] $Source = 'Build')
$ErrorActionPreference = 'Stop'
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\85c07799-0902-500f-98d3-021b207ed1db'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Harcat.lnk'
if ((Test-Path $key) -or (Test-Path $link)) { throw 'Harcat is already installed.' }

if ($Source -ne 'Build') {
    $manifest = Resolve-Path "dist/desktop/winget/manifests/c/CeenDev/Harcat/$version"
    winget validate --manifest $manifest
    if ($LASTEXITCODE) { throw 'Invalid WinGet manifest.' }
    winget settings --enable LocalManifestFiles
    if ($LASTEXITCODE) { throw 'Could not enable local manifests on the runner.' }
}

if ($Source -eq 'WinGetManifest') {
    winget install --manifest $manifest --silent --disable-interactivity
    if ($LASTEXITCODE) { throw 'WinGet install failed.' }
} else {
    $file = "Harcat-$version-windows-x64.exe"
    if ($Source -eq 'WinGetDownload') {
        # Windows can prompt before an unsigned installer starts from a local
        # manifest. Test WinGet download and the verified NSIS installer separately.
        $dest = Join-Path $PWD 'dist/desktop/download'
        winget download --manifest $manifest --download-directory $dest --disable-interactivity
        if ($LASTEXITCODE) { throw 'WinGet download failed.' }
        $packages = @(Get-ChildItem $dest -File -Filter '*.exe')
        if ($packages.Count -ne 1) { throw 'Expected exactly one WinGet installer.' }
        $installer = $packages[0].FullName
        $hash = (Get-FileHash $installer -Algorithm SHA256).Hash
        if ((Get-Content dist/desktop/SHA256SUMS) -notcontains "$hash  $file") {
            throw 'Downloaded installer does not match the published release.'
        }
        Write-Host "Verified $file from WinGet against SHA256SUMS ($hash)."
    } else {
        $installer = Resolve-Path "dist/desktop/release/$file"
    }
    $install = Start-Process -FilePath $installer -ArgumentList '/S' -NoNewWindow -Wait -PassThru
    if ($install.ExitCode) { throw "NSIS install failed ($($install.ExitCode))." }
}
$info = Get-ItemProperty $key
$info | Select-Object DisplayName, DisplayVersion, Publisher
if ($info.DisplayName -ne 'Harcat' -or $info.Publisher -ne 'CeenDev' -or $info.DisplayVersion -ne $version) {
    throw 'Unexpected Apps and Features entry.'
}
if (!(Test-Path $link)) { throw 'Start menu shortcut is missing.' }
$target = (New-Object -ComObject WScript.Shell).CreateShortcut($link).TargetPath
if (!(Test-Path $target) -or (Split-Path -Leaf $target) -ne 'Harcat.exe') { throw 'Invalid Start menu shortcut.' }
Write-Host "Start menu shortcut launches $target"
$env:HARCAT_DESKTOP_EXE = $target
node --test desktop/test/installed.test.js
if ($LASTEXITCODE) { throw 'Installed app smoke test failed.' }
$uninstall = Join-Path (Split-Path $target) 'Uninstall Harcat.exe'
$remove = Start-Process -FilePath $uninstall -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode -or (Test-Path $link) -or (Test-Path $key)) { throw 'Uninstall failed.' }
Write-Host 'Harcat uninstalled.'
