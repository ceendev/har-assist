import { chmod, copyFile, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

// Build a separate npm package. The root manifest belongs to the VS Code extension.
const output = 'dist/cli';
const bin = join(output, 'bin/har-assist.js');
await rm(output, {recursive:true, force:true});
const {metafile} = await build({
    entryPoints: ['src/cli/har-assist.js'],
    outfile: bin,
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
await include('LICENSE.md');
await include('scripts/build-cli.mjs');

// Include the exact reader sources and licenses used by this bundle.
const dependencies = new Set();
for (const file of Object.keys(metafile.inputs)) {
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
