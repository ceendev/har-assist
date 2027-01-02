const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir, networkInterfaces } = require('node:os');
const { join, resolve, delimiter } = require('node:path');
const { execFile, execFileSync, spawnSync } = require('node:child_process');
const { promisify } = require('node:util');
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');

const root = resolve(__dirname,'..');
const scratch = mkdtempSync(join(tmpdir(),'harcat-cli-'));
const cli = join(scratch,'node_modules/@suminwell/harcat/bin/harcat.js');
const example = name => join(root, 'docs/examples/har-audit-' + name + '.har');
const manifest = require('../src/cli/manifest.json');

// Exercise the installable artifact without access to project dependencies or a registry.
before(() => {
    const npm = args => execFileSync(process.execPath, [process.env.npm_execpath,
        '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...args], {cwd:scratch,encoding:'utf8'});
    const [pack] = JSON.parse(npm(['pack',join(root,'dist/cli'),'--json']));
    assert.equal(pack.id, '@suminwell/harcat@' + manifest.version);
    assert.equal(manifest.version, require('../package.json').version, 'CLI and extension versions must match');
    assert.deepEqual(manifest.bin, {harcat:'bin/harcat.js'});
    assert.ok(pack.files.some(f => f.path === 'bin/harcat.js' && (f.mode & 0o111)));
    for (const file of pack.files) {
        assert.match(file.path,/^(bin\/(harcat|service)\.js|src\/.+\.(?:js|json|html|css|txt)|licenses\/.+|scripts\/build-(cli|webview)\.mjs|package\.json|README\.md|LICENSE\.md|THIRD_PARTY_NOTICES\.md|web\/[\w.-]+\.(?:js|css|ttf|html|png))$/);
    }
    const archive = join(scratch,pack.filename);
    npm(['install','--prefix',scratch,archive]);
    assert.equal(npm(['exec','--','harcat','--version']).trim(),manifest.version);
    // CI publishes these exact bytes only after the whole suite passes.
    if (process.env.HARCAT_CLI_ARCHIVE) copyFileSync(archive,process.env.HARCAT_CLI_ARCHIVE);
});
after(() => rmSync(scratch,{recursive:true,force:true}));

function run(args,input) {
    return execFileSync(process.execPath,[cli,...args],{cwd:scratch,input,encoding:'utf8'});
}
function json(command,path,input) {
    const {result,warnings} = JSON.parse(run([command,path,'--json'],input));
    assert.deepEqual(warnings,[]);
    return result;
}

// Each service test gets a fresh user directory, even on a developer machine
// where another Harcat instance may already be serving private captures.
function viewer(t) {
    const home = mkdtempSync(join(scratch, 'home-'));
    const options = {
        cwd: scratch, encoding: 'utf8', timeout: 15000,
        env: { ...process.env, HOME: home, USERPROFILE: home, SSH_CONNECTION: 'test' }
    };
    const call = (...args) => execFileSync(process.execPath, [cli, ...args], options);
    call.env = options.env;
    call.open = async (cwd,file) => (await promisify(execFile)(process.execPath,[cli,file],{...options,cwd})).stdout;
    call.try = (...args) => spawnSync(process.execPath,[cli,...args],options);
    t.after(() => spawnSync(process.execPath, [cli,'stop'], options));
    return call;
}

function address(info) {
    return new URL(info.match(/http:\/\/127\.0\.0\.1:\d+\/\S+/)[0]);
}

// The HTML, styles, scripts, fonts and capture come from the installed service.
// jsdom supplies the DOM. Only browser APIs missing in jsdom need stand-ins.
async function browse(t,url,ready) {
    const response = await fetch(url);
    assert.equal(response.status,200);
    const errors = [];
    const tabs = [];
    const console = new VirtualConsole();
    console.on('jsdomError', error => errors.push(error.message));
    class Assets extends ResourceLoader {
        fetch(resource,options) {
            assert.equal(new URL(resource).origin,url.origin);
            return super.fetch(resource,options);
        }
    }
    const dom = new JSDOM(await response.text(), {
        url:url.href, resources:new Assets(), runScripts:'dangerously', pretendToBeVisual:true, virtualConsole:console,
        beforeParse(window) {
            window.fetch = path => fetch(new URL(path,url));
            window.open = path => tabs.push(new URL(path,url));
            window.TextEncoder = TextEncoder;
            window.TextDecoder = TextDecoder;
            window.Range.prototype.getClientRects = () => [];
            window.Range.prototype.getBoundingClientRect = () => new window.DOMRect();
            window.HTMLElement.prototype.scrollIntoView = () => {};
        }
    });
    t.after(() => {
        dom.window.dispatchEvent(new dom.window.Event('pagehide'));
        dom.window.close();
        assert.deepEqual(errors,[]);
    });
    const doc = dom.window.document;
    const deadline = Date.now()+5000;
    while (!doc.querySelector(ready) && !doc.querySelector('.load-error') && !errors.length && Date.now()<deadline) {
        await new Promise(resolve => setTimeout(resolve,20));
    }
    assert.ok(doc.querySelector(ready),doc.querySelector('.load-error')?.textContent || 'Missing ' + ready);
    return {doc,tabs};
}

test('installed browser viewer loads the capture, inspects requests and opens request reports', async t => {
    const call = viewer(t);
    const url = address(call(example('2.0.example')));
    const {doc} = await browse(t,url,'.request-items .request-item');
    assert.match(doc.title,/har-audit-2\.0\.example\.har/);
    const info = doc.querySelector('[aria-label="文件信息"]');
    assert.match(info?.textContent || '',/har-audit-2\.0\.example\.har.*3 次请求/s);
    const rows = doc.querySelectorAll('.request-items .request-item');
    assert.equal(rows.length,3);
    rows[0].dispatchEvent(new doc.defaultView.MouseEvent('dblclick',{bubbles:true}));
    assert.equal(doc.querySelector('.inspector-panel-url').textContent,'https://example.test/orders?tag=new&tag=new');
    doc.querySelector('.request-panel .tab[name="请求体"]').click();
    doc.querySelector('.request-panel [data-body-mode="audit"]').click();
    assert.match(doc.querySelector('.request-panel .page.show .audit-table').textContent,/amount.*90.*100/s);
    rows[0].querySelector('.audit-report-button').click();
    assert.match(doc.querySelector('.audit-dialog').textContent,/order\.amount请求体值90预期值100/);
    doc.querySelector('.audit-close').click();
    doc.querySelector('[data-filter="GET"]').click();
    assert.equal(rows[0].style.display,'none');
    assert.match(info.textContent,/1 \/ 3 次请求/);
});

test('browser tabs display the same file’s audit, context, body and raw HTTP message', async t => {
    const url = address(viewer(t)(example('2.0.example')));
    const {doc,tabs} = await browse(t,url,'.request-items .request-item');
    async function open(selector,ready,action = 'click') {
        const element = doc.querySelector(selector);
        element.dispatchEvent(new doc.defaultView.MouseEvent(action,{bubbles:true}));
        const tab = tabs.shift();
        assert.ok(tab,'No new tab from ' + selector);
        assert.equal(tab.origin + tab.pathname,url.href);
        assert.equal(tab.search,'');
        assert.ok(!tab.href.includes('example.test'),'capture data must stay out of URLs');
        return (await browse(t,tab,ready)).doc;
    }
    const report = await open('[data-audit-panel="audit"]','.report-version');
    assert.equal(report.querySelector('.report-version').textContent,'HAR Audit 2.0');
    assert.equal(report.querySelectorAll('.report-visual .audit-issue').length,28);
    const context = await open('[data-audit-panel="context"]','.audit-context');
    assert.match(context.querySelector('.audit-context').textContent,/app.*CNY.*order.*50/s);
    doc.querySelector('.request-items .request-item').dispatchEvent(new doc.defaultView.MouseEvent('dblclick',{bubbles:true}));
    doc.querySelector('.request-panel .tab[name="请求体"]').click();
    doc.querySelector('.request-panel [data-body-mode="audit"]').click();
    const body = await open('.request-panel .har-body-viewer .body-viewer-tools','.audit-table','dblclick');
    assert.match(body.querySelector('.audit-table').textContent,/amount.*90.*100/s);
    doc.querySelector('.response-panel .tab[name="原始"]').click();
    const raw = await open('.response-panel .har-raw-viewer .body-viewer-tools','.cm-content','dblclick');
    assert.match(raw.querySelector('.cm-content').textContent,/HTTP\/1\.1 200 OK.*application\/json.*"ok":true/s);
});

test('shared captures keep filenames literal and HTML previews inert', async t => {
    const call = viewer(t);
    const filename = '订单 & $&.har';
    const file = join(scratch,filename);
    const data = JSON.parse(readFileSync(join(root,'test/fixtures/example.har'),'utf8'));
    data.log.entries[0].response.content = {mimeType:'text/html',text:'<h1>Receipt</h1><script>window.test = 1</script>'};
    writeFileSync(file,JSON.stringify(data));
    const url = address(call(file));
    const page = await fetch(url);
    assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.ok(!(await page.text()).includes(scratch));
    const {doc} = await browse(t,url,'.request-items .request-item');
    assert.ok(doc.title.includes(filename));
    doc.querySelector('.request-items .request-item').dispatchEvent(new doc.defaultView.MouseEvent('dblclick',{bubbles:true}));
    doc.querySelector('.response-panel .tab[name="响应体"]').click();
    doc.querySelector('.response-panel [data-body-mode="preview"]').click();
    assert.equal(doc.querySelector('iframe'),null);
    doc.querySelector('.body-html-start').click();
    const frame = doc.querySelector('.body-html-preview');
    assert.equal(frame.getAttribute('sandbox'),'');
    assert.equal(frame.referrerPolicy,'no-referrer');
    assert.match(frame.srcdoc,/default-src 'none'/);
    assert.match(frame.srcdoc,/Receipt/);
});

test('a partial capture opens without a response or initiator stack and explains when the file changes', async t => {
    const call = viewer(t);
    const file = join(scratch,'partial.har');
    const target = 'https://example.test/pending';
    writeFileSync(file,JSON.stringify({log:{entries:[{request:{url:target}, _initiator:{type:'script'}}]}}));
    const url = address(call(file));
    const {doc} = await browse(t,url,'.request-items .request-item');
    doc.querySelector('.request-items .request-item').dispatchEvent(new doc.defaultView.MouseEvent('dblclick',{bubbles:true}));
    assert.equal(doc.querySelector('.request-inspector.ready .inspector-panel-url').textContent,target);
    assert.doesNotMatch(doc.body.textContent,/undefined|NaNms/);
    writeFileSync(file,'private replacement');
    const expired = await browse(t,url,'.load-error');
    assert.match(expired.doc.querySelector('.load-error').textContent,/文件.*重新运行 harcat/);
    assert.doesNotMatch(expired.doc.body.textContent,/private replacement/);
});

test('opening a capture returns a browser address and PID, and stop shuts down the server', async t => {
    const call = viewer(t);
    const file = example('2.0.example');
    const info = call(file);
    assert.match(info, /HTTP.*已启动/);
    assert.match(info, /har-audit-2\.0\.example\.har/);
    assert.match(info, /3\s*次请求/);
    assert.match(info, /PID\s+\d+/);
    assert.match(info, /harcat stop/);
    const url = address(info);
    assert.equal((await fetch(url)).status, 200);
    const capture = await fetch(new URL('capture.har', url));
    assert.equal(await capture.text(), readFileSync(file,'utf8'));
    assert.match(call('stop'), /已停止/);
    await assert.rejects(fetch(url, {signal: AbortSignal.timeout(2000)}));
    assert.match(call('stop'), /未运行/);
});

test('help describes the network exposure and an invalid file never starts a listener', t => {
    const call = viewer(t);
    const help = call('--help');
    assert.match(help,/后台.*HTTP/);
    assert.match(help,/完整 HAR/);
    assert.match(help,/status.*地址/);
    assert.match(help,/stop.*停止/);
    const invalid = join(scratch,'broken.har');
    writeFileSync(invalid,'{');
    for (const args of [[invalid], [join(scratch,'missing.har')], [example('1.0'),'--daemon'], ['-d',example('1.0')]]) {
        const result = call.try(...args);
        assert.equal(result.status,2);
        assert.equal(result.stdout,'');
    }
    assert.match(call('status'),/未运行/);
});

test('concurrent opens in different directories share a server, with one private link per file', async t => {
    const call = viewer(t);
    const name = '订单 #1 & demo.HAR';
    const folders = ['1.0','2.0.example'].map(version => {
        const dir = mkdtempSync(join(scratch,'captures-'));
        copyFileSync(example(version),join(dir,name));
        return dir;
    });
    const [a,b] = await Promise.all(folders.map(dir => call.open(dir,name)));
    const pid = info => info.match(/PID\s+(\d+)/)[1];
    assert.equal(pid(a),pid(b));
    assert.equal(address(a).origin,address(b).origin);
    assert.notEqual(address(a).pathname,address(b).pathname);
    assert.ok(!address(a).href.includes('demo'));
    const again = call(join(folders[0],name));
    assert.match(again,/已复用/);
    assert.equal(address(again).href,address(a).href);
    const status = call('status');
    for (const [index,info] of [a,b].entries()) {
        assert.ok(status.includes(address(info).href));
        const data = new URL('capture.har',address(info));
        assert.equal(await (await fetch(data)).text(),readFileSync(join(folders[index],name),'utf8'));
    }
    // A token is a grant to see this file, not the contents of its directory.
    for (const path of ['/', '/stop','/status','/capture.har','/missing/',address(a).pathname + 'other.har']) {
        assert.equal((await fetch(new URL(path,address(a)))).status,404);
    }
    const changed = join(folders[0],name);
    writeFileSync(changed,'private replacement');
    assert.equal((await fetch(new URL('capture.har',address(a)))).status,409);
    assert.equal((await fetch(new URL('capture.har',address(b)))).status,200);
    assert.equal(call.try(changed).status,2);
    copyFileSync(example('1.0'),changed);
    assert.notEqual(address(call(changed)).href,address(a).href);
    assert.equal((await fetch(address(a))).status,404);
});

test('concurrent opens recover a single service after an unexpected exit', {skip:process.platform === 'win32'}, async t => {
    const call = viewer(t);
    const first = call(example('1.0'));
    assert.match(first,/已启动/);
    const pid = Number(first.match(/PID\s+(\d+)/)[1]);
    process.kill(pid,'SIGKILL');
    await assert.rejects(fetch(address(first),{signal:AbortSignal.timeout(2000)}));
    const attempts = await Promise.allSettled(['1.0','2.0.example','2.0.context-only','1.0'].map(name =>
        call.open(scratch,example(name))));
    const results = attempts.map(result => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
    });
    assert.equal(results.filter(info => info.includes('已启动')).length,1);
    assert.equal(new Set(results.map(info => address(info).origin)).size,1);
    assert.equal(new Set(results.map(info => address(info).href)).size,3);
    assert.notEqual(address(results[0]).pathname,address(first).pathname);
    for (const info of results) assert.equal((await fetch(address(info))).status,200);
});

test('a headless user can share the full network URL without exposing control operations', async t => {
    const call = viewer(t);
    const info = call(example('1.0'));
    assert.match(info,/链接.*完整 HAR/);
    const local = address(info);
    const network = Object.values(networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal);
    for (const {address:ip} of network) {
        const remote = new URL(local);
        remote.hostname = ip;
        assert.ok(info.includes(remote.href));
    }
    if (!network.length) return t.diagnostic('No external IPv4 interface on this host');
    const remote = new URL(local);
    remote.hostname = network[0].address;
    const response = await fetch(new URL('capture.har',remote),{signal:AbortSignal.timeout(5000)});
    assert.equal(await response.text(),readFileSync(example('1.0'),'utf8'));
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    assert.equal(response.headers.get('access-control-allow-origin'),null);
    assert.equal((await fetch(new URL('/stop',remote),{method:'POST'})).status,404);
    assert.equal((await fetch(remote)).status,200);
});

test('desktop opens each local link, SSH only prints the addresses', {skip:process.platform === 'win32'}, async t => {
    const call = viewer(t);
    const browser = join(call.env.HOME,process.platform === 'darwin' ? 'open' : 'xdg-open');
    const log = join(call.env.HOME,'opened');
    writeFileSync(browser,'#!/bin/sh\necho "$1" >> "$HOME/opened"\n',{mode:0o755});
    writeFileSync(log,'');
    call.env.PATH = call.env.HOME + delimiter + process.env.PATH;
    call.env.DISPLAY = ':1';
    for (const key of ['CI','SSH_CLIENT','SSH_TTY','BROWSER']) delete call.env[key];
    call(example('2.0.context-only'));
    delete call.env.SSH_CONNECTION;
    const urls = [address(call(example('1.0'))).href, address(call(example('2.0.example'))).href];
    const deadline = Date.now()+2500;
    while (Date.now()<deadline && readFileSync(log,'utf8').trim().split('\n').length < 2) {
        await new Promise(resolve => setTimeout(resolve,30));
    }
    // Both browser processes are detached and may run in either order.
    assert.deepEqual(readFileSync(log,'utf8').trim().split('\n').sort(),urls.sort());
});

test('installed CLI prints usage and version and accepts standard HAR and Reqable IDs', () => {
    assert.match(run(['--help']),/harcat .*summary\|list\|issues/);
    assert.equal(run(['--version']).trim(),manifest.version);
    const plain = join(root,'test/fixtures/example.har');
    const summary = json('summary',plain);
    assert.equal(summary.audit,null);
    assert.equal(summary.missing,null);
    assert.deepEqual(json('issues',plain),[]);
    const source = JSON.stringify({log:{version:'1.2',creator:{name:'Reqable'},entries:[{
        _id:312, request:{method:'GET',url:'https://user:secret@example.test/api?token=value#fragment'},response:{status:204}
    }]}});
    assert.deepEqual(json('list','-',source),[
        {id:'312',method:'GET',target:'example.test/api',status:204,platform:null}
    ]);
});

test('both protocols share the reader totals, field locations and issue IDs', () => {
    for (const [name,version] of [['1.0','1.0'],['2.0.example','2.0']]) {
        const file = example(name);
        const summary = json('summary',file);
        assert.equal(summary.audit,version);
        assert.equal(summary.requests,3);
        assert.equal(summary.provided,2);
        assert.deepEqual(summary.fields,{passed:7,failed:2,unaudited:1,unauditable:1,errors:1});
        assert.equal(summary.missing,22);
        assert.equal(summary.issues,28);
        const items = json('issues',file);
        assert.equal(items.length,28);
        assert.equal(items.filter(i => i.status === 'missing').length,22);
        assert.ok(items.some(i => i.id === '1' && i.field === 'body.order.amount' && i.status === 'failed'));
        assert.ok(items.some(i => i.id === '2' && i.field === '整条请求' && i.status === 'unaudited'));
    }
});

test('each disk field needs its own verdict, whether captured or decoded by the auditor', () => {
    function disk(text, status, free, total) {
        const field = {name:'disk',description:'Disk usage',status,children:[
            {name:'free',value:25,status:free}, {name:'total',value:64,status:total}
        ]};
        return {request:{url:'https://example.test/',comment:JSON.stringify({url:{host:{status:'passed'}}}),
            postData:{text,comment:JSON.stringify({fields:[field]})}}};
    }
    const raw = '{"disk":{"free":25,"total":64}}';
    const packed = '{"disk":"25/64"}';
    const input = JSON.stringify({log:{version:'1.2',comment:JSON.stringify({engine:'AUDITHAR',version:'2.0'}),
        entries:[disk(raw),disk(packed),disk(raw,undefined,'passed','passed'),disk(packed,'unaudited')]}});
    const summary = json('summary','-',input);
    assert.equal(summary.missing,9);
    assert.equal(summary.fields.unaudited,1);
    assert.equal(summary.issues,10);
    const items = json('issues','-',input);
    const gaps = id => items.filter(i=>i.id===id && i.status==='missing').map(i=>i.field);
    assert.deepEqual(gaps('1'),['body.disk','body.disk.free','body.disk.total']);
    assert.deepEqual(gaps('2'),gaps('1'));
    assert.deepEqual(gaps('3'),['body.disk']);
    assert.deepEqual(gaps('4'),['body.disk.free','body.disk.total']);
});

test('stdin accepts a BOM and distinguishes missing coverage from explicit unaudited verdicts', () => {
    const input = '\uFEFF' + readFileSync(example('2.0.context-only'),'utf8');
    const summary = json('summary','-',input);
    assert.equal(summary.provided,0);
    assert.equal(summary.fields.unaudited,0);
    assert.equal(summary.missing,31);
    assert.equal(json('issues','-',input).length,31);
});

test('invalid input fails with empty stdout and capture text cannot emit terminal controls', () => {
    for (const input of ['{','{"log":{"entries":[null]}}','{}']) {
        const result = spawnSync(process.execPath,[cli,'summary','-','--json'],{input,encoding:'utf8'});
        assert.equal(result.status,2);
        assert.equal(result.stdout,'');
        assert.match(result.stderr,/HAR/);
    }
    const plain = JSON.parse(readFileSync(join(root,'test/fixtures/example.har'),'utf8'));
    plain.log.entries[0].request.method = 'x\u001b[2J\nGET';
    const output = run(['list','-'],JSON.stringify(plain));
    assert.ok(!output.includes('\u001b'));
    assert.equal(output.trim().split('\n').length,2);
});
