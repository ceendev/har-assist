import { copyFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { build } from 'esbuild';

// Keep the classic scripts and styles unchanged. Both hosts locate the
// isolated audit worker relative to components.bundle.js.
export async function buildWebview(outdir, extraAssets = []) {
    await mkdir(outdir, { recursive: true });
    const sources = [
        'analyzer.css', 'analyzer.js', 'viewer/content-viewer.css', 'toolbar/platform-filter.css',
        'audit/audit.css', 'audit/audit-report.css', 'audit/request-report.css', ...extraAssets
    ].map(file => 'src/webview/' + file);
    await Promise.all(sources.map(file => copyFile(file, join(outdir, basename(file)))));
    const { metafile } = await build({
        entryPoints: {
            'components.bundle': 'src/webview/components.js',
            'audit-worker.bundle': 'src/webview/audit/audit-worker.js'
        },
        outdir,
        define: { 'import.meta.url': 'self.location.href' },
        charset: 'utf8',
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: 'chrome100',
        minify: true,
        legalComments: 'inline',
        metafile: true
    });
    return [...sources, ...Object.keys(metafile.inputs)];
}
