import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Stage only the viewer, licenses and desktop host. The service and the
// development dependencies of the three hosts stay out of the app.
const output = 'dist/desktop/app';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
await rm(output, {recursive:true, force:true});
await mkdir(output, {recursive:true});
for (const name of ['web', 'licenses', 'LICENSE.md', 'THIRD_PARTY_NOTICES.md']) {
    await cp(join('dist/cli', name), join(output, name), {recursive:true});
}
await cp('desktop/app', output, {recursive:true});
await cp('assets/icon-master.png', join(output, 'web/icon.png'));
await cp('src/cli/browser/page.js', join(output, 'page.js'));
await writeFile(join(output, 'package.json'), JSON.stringify({
    desktopName:'harcat-desktop.desktop',
    name:'harcat-desktop', productName:'Harcat', version:pkg.version, main:'main.js',
    description:pkg.description, author:'CeenDev', homepage:pkg.homepage,
    license:pkg.license, repository:pkg.repository
}, null, 2));
