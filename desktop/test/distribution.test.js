const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync,readFileSync,rmSync,writeFileSync} = require('node:fs');
const {join,resolve} = require('node:path');
const {tmpdir} = require('node:os');
const {version} = require('../../package.json');

test('the Homebrew cask and WinGet manifest select the right release files', t => {
    const dest = mkdtempSync(join(tmpdir(),'harcat-manifests-'));
    t.after(() => rmSync(dest,{recursive:true,force:true}));
    const sums = join(dest,'SHA256SUMS');
    const command = [resolve(__dirname,'../manifests.mjs'),sums,dest];
    const write = entries => writeFileSync(sums,entries.map(([id,suffix]) =>
        id.repeat(64) + '  Harcat-' + version + '-' + suffix).join('\n'));
    write([['a','mac-arm64.dmg'], ['b','mac-x64.dmg'], ['2','windows-x64.exe']]);
    execFileSync(process.execPath,command);
    const cask = readFileSync(join(dest,'harcat.rb'),'utf8');
    assert.ok(cask.includes('version "' + version + '"'));
    assert.match(cask,/arm:\s*"a{64}",\s+intel:\s*"b{64}"/);
    assert.ok(cask.includes('app "Harcat.app"'));
    const manifests = join(dest,'winget/manifests/c/CeenDev/Harcat',version);
    const read = suffix => readFileSync(join(manifests,'CeenDev.Harcat' + suffix + '.yaml'),'utf8');
    const installer = read('.installer');
    assert.ok(installer.includes('https://github.com/ceendev/harcat/releases/download/v' + version +
        '/Harcat-' + version + '-windows-x64.exe'));
    assert.match(installer,/InstallerSha256: "2{64}"/);
    assert.match(installer,/InstallerType: nullsoft/);
    assert.match(read('.locale.en-US'),/Publisher: CeenDev/);
    assert.match(read(''),/PackageIdentifier: CeenDev.Harcat/);
    write([['2','windows-x64.exe']]);
    assert.throws(() => execFileSync(process.execPath,command,{stdio:'pipe'}),/mac-arm64/);
});
