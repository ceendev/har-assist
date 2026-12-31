import { copyFile, mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { build } from 'esbuild';

const webview = 'dist/webview';
await mkdir(webview, { recursive: true });

// Keep the two classic entry scripts and the markup/styles in their original
// form. The shared components and worker must be siblings for worker discovery.
const assets = [
    'analyzer.html', 'analyzer.css', 'analyzer.js', 'panel.js',
    'viewer/content-viewer.css', 'toolbar/platform-filter.css', 'audit/audit.css', 'audit/audit-report.css', 'audit/request-report.css'
];
await Promise.all([
    ...assets.map(file => copyFile(`src/webview/${file}`, `${webview}/${basename(file)}`)),
    build({
        entryPoints: ['src/extension.js'],
        outfile: 'dist/extension.js',
        bundle: true,
        platform: 'node',
        external: ['vscode'],
        target: 'node16',
        charset: 'utf8',
        sourcemap: true
    }),
    build({
        entryPoints: {
            'components.bundle': 'src/webview/components.js',
            'audit-worker.bundle': 'src/webview/audit/audit-worker.js'
        },
        outdir: webview,
        define: { 'import.meta.url': 'self.location.href' },
        charset: 'utf8',
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: 'chrome100',
        minify: true,
        legalComments: 'inline'
    })
]);
