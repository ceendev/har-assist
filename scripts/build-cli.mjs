import { chmod, copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';
import { buildWebview } from './build-webview.mjs';

// Build a separate npm package. The root manifest belongs to the VS Code extension.
const output = 'dist/cli';
const bin = join(output, 'bin/harcat.js');
await rm(output, {recursive:true, force:true});
const {metafile} = await build({
    entryPoints: ['src/cli/harcat.js','src/cli/service.js'],
    outdir: dirname(bin),
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    bundle: true,
    metafile: true,
    charset: 'utf8',
    legalComments: 'inline'
});
await chmod(bin, 0o755);

async function include(file, relative = file) {
    const to = join(output,relative);
    await mkdir(dirname(to), {recursive:true});
    await copyFile(file,to);
}
await include('src/cli/manifest.json','package.json');
await include('src/cli/README.md','README.md');
for (const file of ['LICENSE.md','THIRD_PARTY_NOTICES.md','scripts/build-cli.mjs','scripts/build-webview.mjs']) {
    await include(file);
}

const web = join(output,'web');
const webInputs = await buildWebview(web);
const template = await readFile('src/cli/browser/index.html','utf8');
const markup = await readFile('src/webview/analyzer.html','utf8');
await writeFile(join(web,'index.html'),template.replace('<!-- analyzer -->',() => markup));
await include('src/cli/browser/host.js','web/host.js');
await include('src/cli/browser/theme.css','web/theme.css');
await include('assets/icon.png','web/icon.png');
await include('assets/vendor/jquery.min.js','web/jquery.min.js');
for (const file of ['codicon.css','codicon.ttf']) {
    await include('node_modules/@vscode/codicons/dist/' + file,'web/' + file);
}

// Retain the exact sources and licenses used by both bundles.
const dependencies = new Set(['node_modules/@vscode/codicons']);
const inputs = new Set([...Object.keys(metafile.inputs), ...webInputs, 'src/webview/analyzer.html',
    'src/cli/browser/index.html', 'src/cli/browser/host.js', 'src/cli/browser/theme.css']);
for (const file of inputs) {
    if (file.startsWith('src/')) {
        await include(file);
        continue;
    }
    const match = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(file);
    if (!match) throw new Error('Unexpected CLI input ' + file);
    dependencies.add(match[1]);
}
for (const directory of dependencies) {
    const {name,version} = JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
    const files = (await readdir(directory)).filter(f => /^(license|notice)/i.test(f));
    if (!files.length) throw new Error('Missing license for ' + name);
    for (const file of files) {
        await include(join(directory,file),join('licenses', name + '-' + version, file));
    }
}
