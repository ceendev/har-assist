import { build } from 'esbuild';

await build({
    entryPoints: {
        'body-viewer.bundle': 'media/content-viewer.js',
        'audit-worker.bundle': 'media/audit-worker.js'
    },
    outdir: 'media',
    define: { 'import.meta.url': 'self.location.href' },
    charset: 'utf8',
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome100',
    minify: true,
    legalComments: 'inline'
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
