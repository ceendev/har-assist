// Generate both package manager definitions from the immutable release digests.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const [sums, out = 'dist/desktop'] = process.argv.slice(2);
const {version} = JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const base = 'https://github.com/ceendev/harcat';
const prefix = 'Harcat-' + version + '-';
const checksums = new Map();
for (const line of (await readFile(sums,'utf8')).split(/\r?\n/)) {
    if (!line) continue;
    const parsed = /^([a-f0-9]{64})  ([\w.-]+)$/i.exec(line);
    if (!parsed || checksums.has(parsed[2])) throw Error('Invalid or duplicate entry in SHA256SUMS');
    checksums.set(parsed[2],parsed[1].toLowerCase());
}
function sha(suffix) {
    const name = prefix + suffix;
    if (!checksums.has(name)) throw Error('Missing release digest for ' + name);
    return checksums.get(name);
}

const arm = sha('mac-arm64.dmg');
const intel = sha('mac-x64.dmg');
const win = sha('windows-x64.exe');
const folder = join(out,'winget/manifests/c/CeenDev/Harcat',version);
await mkdir(folder,{recursive:true});
await writeFile(join(out,'harcat.rb'),`cask "harcat" do
  arch arm: "arm64", intel: "x64"

  version "${version}"
  sha256 arm:   "${arm}",
         intel: "${intel}"

  url "${base}/releases/download/v#{version}/Harcat-#{version}-mac-#{arch}.dmg"
  name "Harcat"
  desc "Inspect HTTP Archive files and audit reports"
  homepage "${base}"

  depends_on macos: ">= :ventura"

  app "Harcat.app"
end
`);

const schema = '1.28.0';
async function manifest(type, suffix, fields) {
    const text = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${schema}.schema.json

PackageIdentifier: CeenDev.Harcat
PackageVersion: ${version}
${fields}
ManifestType: ${type}
ManifestVersion: ${schema}
`;
    await writeFile(join(folder,'CeenDev.Harcat' + suffix + '.yaml'),text);
}
await manifest('version','','DefaultLocale: en-US');
await manifest('defaultLocale','.locale.en-US',`PackageLocale: en-US
Publisher: CeenDev
PublisherUrl: https://github.com/ceendev
PublisherSupportUrl: ${base}/issues
PackageName: Harcat
PackageUrl: ${base}
License: GPL-3.0-only
LicenseUrl: ${base}/blob/v${version}/LICENSE.md
ShortDescription: Inspect HTTP Archive files, compare requests and responses, and review HAR audit reports.
Moniker: harcat
Tags:
- developer-tools
- har
- http
- network
ReleaseNotesUrl: ${base}/releases/tag/v${version}`);
await manifest('locale','.locale.zh-CN',`PackageLocale: zh-CN
Publisher: CeenDev
PackageName: Harcat
ShortDescription: 在本机打开 HAR 文件，查看 HTTP 请求、响应和审计报告。`);
await manifest('installer','.installer',`InstallerType: nullsoft
Scope: user
UpgradeBehavior: install
Installers:
- Architecture: x64
  InstallerUrl: ${base}/releases/download/v${version}/${prefix}windows-x64.exe
  InstallerSha256: ${win.toUpperCase()}
  ProductCode: 85c07799-0902-500f-98d3-021b207ed1db`);
