import { build } from 'esbuild';
import { buildWebview } from './build-webview.mjs';

await Promise.all([
    buildWebview('dist/webview', ['analyzer.html', 'panel.js']),
    build({
        entryPoints: ['src/extension.js'],
        outfile: 'dist/extension.js',
        bundle: true,
        platform: 'node',
        external: ['vscode'],
        target: 'node16',
        charset: 'utf8',
        sourcemap: true
    })
]);
