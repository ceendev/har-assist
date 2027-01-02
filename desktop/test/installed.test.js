// Exercise the actual installed executable with a disposable profile. Chromium's
// local test port works with the production build's Node inspector disabled.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {mkdtempSync,readFileSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join,resolve} = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');
const {chromium} = require('playwright-core');
const {version} = require('../../package.json');

test('installed Harcat launches, opens a capture, and shows its report', {timeout:90000}, async t => {
    const profile = mkdtempSync(join(tmpdir(),'harcat-installed-'));
    const child = spawn(process.env.HARCAT_DESKTOP_EXE, [
        '--user-data-dir=' + profile, '--remote-debugging-port=0'
    ],{stdio:['ignore','ignore','pipe']});
    let output = '';
    child.stderr.on('data',chunk => { output += chunk; });
    let browser;
    t.after(async () => {
        await browser?.close();
        if (child.exitCode === null && !child.signalCode) {
            const closed = once(child,'exit');
            child.kill();
            await closed;
        }
        rmSync(profile,{recursive:true,force:true,maxRetries:8});
    });
    let endpoint;
    for (let i=0;i<450 && child.exitCode === null && !child.signalCode;i++) {
        // Windows GUI applications may not write DevTools messages to stderr.
        const ws = /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/.exec(output);
        if (ws) { endpoint = ws[1]; break; }
        try {
            const [port, path] = readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/);
            if (/^\d+$/.test(port) && path) { endpoint = 'ws://127.0.0.1:' + port + path; break; }
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        await delay(100);
    }
    assert.ok(endpoint,output.slice(-1000));
    browser = await chromium.connectOverCDP(endpoint);
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] || await ctx.waitForEvent('page',{timeout:12000});
    page.setDefaultTimeout(12000);
    await page.getByRole('button',{name:'打开 HAR 文件'}).waitFor();
    assert.equal(await page.title(),'Harcat');
    assert.equal(await page.locator('.version').textContent(),'Harcat ' + version);
    const cdp = await ctx.newCDPSession(page);
    const files = [resolve(__dirname,'../../docs/examples/har-audit-2.0.example.har')];
    for (const type of ['dragEnter','dragOver','drop']) {
        await cdp.send('Input.dispatchDragEvent',{type,x:190,y:200,data:{items:[],files,dragOperationsMask:1}});
    }
    await page.locator('.request-items .audit-report-button').first().click();
    assert.equal(await page.locator('.audit-dialog .todo-count').textContent(),'10');
});
