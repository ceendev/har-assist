const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const run = promisify(execFile);
const root = path.resolve(__dirname, '..');
const vsix = path.resolve(process.env.HARCAT_VSIX || path.join(root, 'harcat.vsix'));

test('the actual VSIX stays lean and its isolated body viewers remain functional', async t => {
	assert.ok(fs.existsSync(vsix), 'Build the VSIX first with npm run package');
	const compressed = fs.statSync(vsix).size;
	assert.ok(compressed < 1024 * 1024, 'VSIX exceeds the 1 MiB compressed size budget');
	const { stdout: listing } = await run('unzip', ['-Z1', vsix]);
	const files = listing.trim().split(/\r?\n/);
	assert.ok(files.length < 100, 'Unexpected increase in packaged file count');
	for (const name of files) {
		assert.ok(!name.startsWith('/') && !name.includes('\\') && !name.split('/').includes('..'), 'Unsafe archive path: ' + name);
	}
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'harcat-vsix-test-'));
	t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
	await run('unzip', ['-q', vsix, '-d', temp]);
	const extensionRoot = path.join(temp, 'extension');
	const bundledAssets = new Set([
		'dist/extension.js',
		'dist/webview/analyzer.html',
		'dist/webview/analyzer.js',
		'dist/webview/analyzer.css',
		'dist/webview/components.bundle.js',
		'dist/webview/audit-worker.bundle.js',
		'dist/webview/platform-filter.css',
		'dist/webview/audit.css',
		'dist/webview/audit-report.css',
		'dist/webview/request-report.css',
		'dist/webview/content-viewer.css',
		'dist/webview/panel.js',
		'assets/icon.png',
		'assets/vendor/jquery.min.js',
		'node_modules/@vscode/codicons/dist/codicon.css',
		'node_modules/@vscode/codicons/dist/codicon.ttf'
	]);
	let expanded = 0;
	for (const name of files) {
		const file = path.join(temp, name);
		if (!fs.statSync(file).isFile()) continue;
		expanded += fs.statSync(file).size;
		const relative = path.relative(extensionRoot, file).split(path.sep).join('/');
		assert.ok(!/^(src|test|scripts|docs|\.github)\//.test(relative), 'Development files leaked into VSIX: ' + relative);
		if (/^(dist|assets)\//.test(relative)) {
			assert.ok(bundledAssets.has(relative), 'Unexpected runtime asset: ' + relative);
		}
		if (relative.startsWith('node_modules/')) {
			assert.ok(bundledAssets.has(relative) || /^(LICENSE[^/]*|NOTICE[^/]*|package\.json)$/.test(path.basename(relative)), 'Unneeded dependency asset: ' + relative);
		}
		assert.ok(!/\.(har|map|vsix)$/.test(relative), 'Development/user data leaked into VSIX: ' + relative);
		// jsdom loads scripts/styles but not fonts or CSS images. Check those
		// references separately so slimming cannot silently remove their files.
		if (relative.endsWith('.css')) {
			for (const match of fs.readFileSync(file, 'utf8').matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) {
				const url = match[1];
				assert.ok(!/^https?:/.test(url), 'Runtime CSS must not fetch remote assets');
				if (url.startsWith('data:') || url.startsWith('#')) continue;
				assert.ok(fs.existsSync(path.resolve(path.dirname(file), url.split(/[?#]/)[0])), 'Missing CSS asset: ' + url);
			}
		}
	}
	assert.ok(expanded < 3 * 1024 * 1024, 'VSIX exceeds the 3 MiB installed size budget');
	for (const file of [...bundledAssets, 'LICENSE.md', 'THIRD_PARTY_NOTICES.md', 'node_modules/@codemirror/view/LICENSE', 'node_modules/@codemirror/state/LICENSE', 'node_modules/@vscode/codicons/LICENSE', 'node_modules/@vscode/codicons/LICENSE-CODE']) {
		assert.ok(fs.existsSync(path.join(extensionRoot, file)), 'Missing runtime asset or license: ' + file);
	}
	const manifest = JSON.parse(fs.readFileSync(path.join(extensionRoot, 'package.json'), 'utf8'));
	assert.equal(manifest.publisher + '.' + manifest.name, 'suminwell.harcat');
	assert.equal(manifest.displayName, require('../package.json').displayName);
	assert.equal(manifest.contributes.customEditors[0].viewType, 'harcat.editor');
	assert.equal(manifest.contributes.commands[0].command, 'harcat.open');
	const metadata = fs.readFileSync(path.join(temp, 'extension.vsixmanifest'), 'utf8');
	const xml = new JSDOM(metadata, { contentType: 'text/xml' });
	t.after(() => xml.window.close());
	const info = xml.window.document.querySelector('Metadata');
	assert.equal(info.querySelector('Identity').getAttribute('Id'), manifest.name);
	assert.equal(info.querySelector('Identity').getAttribute('Publisher'), manifest.publisher);
	assert.equal(info.querySelector('DisplayName').textContent, manifest.displayName, 'Marketplace title must match the extension manifest');
	assert.equal(manifest.version, require('../package.json').version);
	assert.equal(manifest.main, './dist/extension.js');
	assert.ok(fs.existsSync(path.join(extensionRoot, manifest.icon)), 'Missing Marketplace icon');
	const childEnv = { ...process.env, HARCAT_TEST_ROOT: extensionRoot };
	// Start an independent runner; inheriting the parent test context can cause
	// Node to skip the child suite silently instead of reporting its failures.
	delete childEnv.NODE_TEST_CONTEXT;
	const suites = [
		'test/content-viewer.test.js', 'test/request-list.test.js', 'test/overview.test.js',
		'test/request-path.test.js', 'test/audit-view.test.js', 'test/audit-worker.test.js',
		'test/toolbar.test.js'
	];
	const { stdout } = await run(process.execPath, ['--test', '--test-reporter=tap', ...suites], {
		cwd: root,
		env: childEnv,
		timeout: 300000
	}).catch(error => {
		if (error.stdout) t.diagnostic(error.stdout.trim());
		if (error.killed) t.diagnostic('The isolated VSIX test runner timed out.');
		throw error;
	});
	assert.match(stdout, /# pass [1-9]\d*\b/, 'The isolated body-viewer suite did not execute');
	assert.match(stdout, /# fail 0\b/);
	t.diagnostic(stdout.trim());
	t.diagnostic(`${files.length} files; ${compressed} bytes compressed; ${expanded} bytes expanded`);
});

test('Marketplace README links to both protocols and the published 2.0 producer examples', async () => {
	const { stdout: readme } = await run('unzip', ['-p', vsix, 'extension/readme.md']);
	assert.ok(readme.includes('https://marketplace.visualstudio.com/items?itemName=suminwell.harcat'));
	assert.ok(readme.includes('https://www.npmjs.com/package/@suminwell/harcat'));
	assert.ok(!readme.includes('npm install -g harcat'));
	const manifest = require('../package.json');
	const repository = manifest.repository.url;
	assert.ok(readme.includes(repository + '/tree/v' + manifest.version + ')'), 'Missing source link for this release');
	for (const file of ['AUDITHAR2.0.md', 'AUDITHAR.md', 'THIRD_PARTY_NOTICES.md', 'src/cli/README.md', 'docs/examples/har-audit-2.0.d.ts',
		'docs/examples/har-audit-2.0.example.har', 'docs/examples/har-audit-2.0.context-only.har']) {
		assert.ok(fs.existsSync(path.join(root, file)), 'Missing repository file ' + file);
		assert.ok(readme.includes(repository + '/blob/HEAD/' + file + ')'), 'Unlinked ' + file);
	}
});
