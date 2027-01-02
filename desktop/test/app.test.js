/* global window */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { _electron } = require('playwright-core');

const appDir = resolve(__dirname, '../../dist/desktop/app');

async function launch(t, files = []) {
    assert.ok(existsSync(join(appDir, 'package.json')), 'Build the desktop app first');
    const profile = mkdtempSync(join(tmpdir(), 'harcat-desktop-'));
    let app;
    t.after(async () => {
        await app?.close();
        rmSync(profile, {recursive:true, force:true, maxRetries:8});
    });
    app = await _electron.launch({
        executablePath: require('electron'),
        args: [appDir, '--user-data-dir=' + profile, ...files],
        timeout: 30000
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(9000);
    return {app, page, profile};
}

test('starting Harcat without a file opens a local file chooser window', async t => {
    const {page} = await launch(t);
    await page.getByRole('button', {name:'打开 HAR 文件'}).waitFor();
    assert.equal(await page.title(), 'Harcat');
    assert.match(await page.locator('body').innerText(), /\.har 文件拖到窗口/i);
    assert.match(await page.url(), /^harcat:\/\//);
    assert.deepEqual(await page.evaluate(() => [typeof window.require, typeof window.process]), ['undefined','undefined']);
    assert.ok(await page.locator('main img').evaluate(async img => {
        await img.decode();
        return img.naturalWidth >= img.width * 2;
    }));
});

const sample = resolve(__dirname, '../../docs/examples/har-audit-2.0.example.har');

test('opening a capture via the system picker reads the selected file locally and keeps its name literal', async t => {
    const {app,page,profile} = await launch(t);
    const file = join(profile, '订单 & $1 #1.HAR');
    copyFileSync(sample,file);
    // Stub just the native OS file chooser. The rest runs in the real app.
    await app.evaluate(({dialog}, selected) => {
        dialog.showOpenDialog = async () => ({canceled:false, filePaths:[selected]});
    },file);
    await page.getByRole('button',{name:'打开 HAR 文件'}).click();
    await page.locator('.request-items .request-item').first().waitFor();
    assert.equal(await page.locator('.request-items .request-item').count(),3);
    assert.equal(await page.title(),'订单 & $1 #1.HAR · Harcat');
    assert.equal(await page.locator('.capture-info bdi').textContent(),'订单 & $1 #1.HAR');
    assert.match(await page.url(),/^harcat:\/\/[a-z0-9-]+\/$/);
    assert.deepEqual(readFileSync(file),readFileSync(sample));
});

test('dropping HAR files opens separate viewers without navigating to a file URL', async t => {
    const {app,page} = await launch(t);
    await page.getByRole('button',{name:'打开 HAR 文件'}).waitFor();
    const cdp = await page.context().newCDPSession(page);
    const plain = resolve(__dirname, '../../test/fixtures/example.har');
    const data = {items:[], files:[sample,plain], dragOperationsMask:1};
    const second = app.waitForEvent('window',{timeout:9000});
    for (const type of ['dragEnter','dragOver','drop']) {
        await cdp.send('Input.dispatchDragEvent',{type, x:200, y:200, data});
    }
    const other = await second;
    for (const [view,count] of [[page,3],[other,1]]) {
        await view.locator('.request-items .request-item').first().waitFor({timeout:9000});
        assert.equal(await view.locator('.request-items .request-item').count(), count);
        assert.match(view.url(), /^harcat:\/\//);
    }
    assert.notEqual(page.url(), other.url());
    assert.equal(await other.locator('.audit-report-button').count(),0);
});

test('a malformed HAR shows an error without preventing another file from opening', async t => {
    const {app,page,profile} = await launch(t);
    const broken = join(profile, 'broken.har');
    writeFileSync(broken, '{"log":');
    await app.evaluate(({dialog}, files) => {
        dialog.showOpenDialog = async () => ({canceled:false, filePaths:[files.shift()]});
    }, [broken,sample]);
    const open = page.getByRole('button',{name:'打开 HAR 文件'});
    await open.click();
    assert.match(await page.locator('.load-error').textContent(), /not valid JSON/);
    const [next] = await Promise.all([app.waitForEvent('window',{timeout:9000}), open.click()]);
    await next.locator('.request-items .audit-report-button').first().waitFor({timeout:9000});
    assert.equal(await next.locator('.request-items .request-item').count(),3);
    assert.equal(readFileSync(broken,'utf8'), '{"log":');
});

test('opening a HAR from the file manager starts directly in the viewer with an Open menu', async t => {
    const {app,page} = await launch(t,[sample]);
    await page.locator('.request-items .audit-report-button').first().waitFor();
    assert.equal(app.windows().length,1);
    assert.match(await page.title(),/har-audit-2\.0\.example\.har/);
    await page.getByRole('button',{name:'打开 HAR 文件'}).waitFor();
    const shortcut = await app.evaluate(({Menu}) => {
        const items = Menu.getApplicationMenu().items.flatMap(item => item.submenu?.items || []);
        return items.find(item => item.label.includes('打开 HAR'))?.accelerator;
    });
    assert.match(shortcut,/^(CmdOrCtrl|CommandOrControl)\+O$/);
});

test('Inspector, detached body, audit worker and report use the same local capture', async t => {
    const {app,page} = await launch(t,[sample]);
    const row = page.locator('.request-items [index="0"]');
    await row.locator('.request-url').dblclick();
    await page.locator('.request-panel .tab[name="请求体"]').click();
    await page.locator('.request-panel [data-body-mode="audit"]').click();
    const amount = page.locator('.request-panel .audit-toggle[aria-label="展开或折叠 amount"]');
    const branch = amount.locator('xpath=ancestor::tr');
    for (const [index,value] of [[1,'90'],[2,'100']]) {
        await branch.locator('td').nth(index).hover();
        const preview = page.locator('.audit-hover');
        await preview.waitFor();
        assert.equal(await preview.textContent(),value);
        assert.equal(await preview.locator('*').count(),0);
    }
    await page.keyboard.press('Escape');
    await branch.locator('td').nth(1).dblclick();
    assert.equal(await amount.getAttribute('aria-expanded'),'false');
    await row.locator('.audit-report-button').click();
    assert.equal(await page.locator('.audit-dialog .todo-count').textContent(),'10');
    await page.locator('.audit-close').click();
    const open = async action => {
        const [tab] = await Promise.all([app.waitForEvent('window',{timeout:7000}), action()]);
        tab.setDefaultTimeout(10000);
        assert.equal(await tab.evaluate(() => window.opener === null),true);
        return tab;
    };
    const tools = page.locator('.request-panel .har-body-viewer .body-viewer-tools');
    assert.equal(await tools.locator('.body-open-hint').textContent(), '双击在新窗口打开');
    assert.match(await tools.getAttribute('aria-label'), /按 Enter 在新窗口打开/);
    const body = await open(() => tools.press('Enter'));
    await body.getByRole('button',{name:'单价 × 数量',exact:true}).first().click();
    await body.locator('output').filter({hasText:'100'}).first().waitFor();
    await body.close();
    const report = await open(() => page.locator('[data-audit-panel="audit"]').click());
    const gaps = report.locator('.field-summary [data-status=missing] strong');
    assert.equal(await gaps.textContent(),'22');
    await page.close();
    await report.reload();
    assert.equal(await gaps.textContent(),'22');
    await report.locator('[data-issue-filter=missing]').click();
    assert.equal(await report.locator('.audit-issue:not([hidden])').count(),22);
});
