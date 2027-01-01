const assert = require('node:assert/strict');
const { test } = require('node:test');
const { entry, createHost, openDOM } = require('./helpers/body-webview');
const values = ui => Array.from(ui.query('.request-path-table').querySelectorAll('.data-row:not(.data-table-header)'), row => [row.querySelector('.data-key').textContent, row.querySelector('.data-value').textContent]);
const withURL = url => { const item = entry(); item.request.url = url; return item; };
const tabs = (ui, source) => Array.from(ui.query('.' + source + '-panel').querySelectorAll('.tab'), el => el.textContent);
function selected(ui, source, name) {
    const panel = ui.query('.' + source + '-panel');
    for (const selector of ['.tab.selected', '.page.show']) {
        assert.deepEqual(Array.from(panel.querySelectorAll(selector), el => el.getAttribute('name')), [name]);
    }
}

test('request tabs follow the requested order and Path lists numbered path segments only', async t => {
    const urls = [
        ['https://example.test/api/v1/users?id=123#detail', ['api', 'v1', 'users']],
        ['https://user:pass@example.test:8443/a%2Fb/%E4%B8%AD?q=/ignored#fragment', ['a%2Fb', '%E4%B8%AD']],
        ['https://example.test/a//b/', ['a', '', 'b', '']],
        ['https://example.test/a/.././b', ['a', '..', '.', 'b']],
        ['wss://[2001:db8::1]:8443/socket/channel', ['socket', 'channel']],
        ['https://example.test/中😀/a+b/%ZZ', ['中😀', 'a+b', '%ZZ']],
        ['//example.test/api/v2', ['api', 'v2']],
        ['/relative/path?query=/ignored', ['relative', 'path']],
        ['https://example.test/', []], ['https://example.test?query=/ignored', []],
        ['https://example.test#fragment/path', []], ['example.test:443', []], ['', []]
    ];
    const items = urls.map(([url]) => withURL(url));
    items[0].request.queryString = [{ name:'id', value:'123' }];
    items[0].request.headers = [{ name:'Host', value:'example.test' }];
    items[0].request.cookies = [{ name:'user', value:'' }];
    items[0].comment = 'Example';
    const captured = JSON.stringify(items);
    const ui = await openDOM(t, createHost().main, items);
    ui.click('.request-items [index="0"]', true);
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机', '路径', '参数', '请求头', '请求体', 'Cookies', '备注']);
    assert.equal(ui.query('.response-panel .tab[name="路径"]'), null);
    ui.click('.request-panel .tab[name="参数"]');
    assert.ok(ui.query('.request-panel .page.show [data-table="obj.request.queryString"]'));
    assert.ok(ui.query('.request-panel .page.show [data-table="obj.request.postData.params"]').parentElement.hidden);
    ui.click('.request-panel .tab[name="请求头"]');
    assert.ok(ui.query('.request-panel .page.show [data-table="obj.request.headers"]'));
    assert.equal(ui.query('.request-panel .page.show [data-table="obj.request.queryString"]'), null);
    ui.click('.request-panel .tab[name="路径"]');
    for (const [index, [, segments]] of urls.entries()) {
        ui.click('.request-items [index="' + index + '"]');
        assert.equal(tabs(ui, 'request').includes('路径'), segments.length > 0);
        selected(ui, 'request', segments.length ? '路径' : '总览');
        assert.deepEqual(values(ui), segments.map((value, i) => [String(i + 1), value]));
        if (!segments.length) continue;
        assert.deepEqual(Array.from(ui.query('.request-path .data-table-header').children, el => el.textContent), ['序号', '路径值']);
        assert.equal(ui.query('.request-path-table').querySelectorAll('.data-table-column-resizer').length, 1);
    }
    assert.equal(JSON.stringify(ui.window.har.log.entries), captured);
});

test('Inspector tabs reflect only the selected entry and fall back independently when content disappears', async t => {
    const full = entry(), partial = entry('', 'still here'), empty = withURL('https://example.test/');
    for (const source of ['request', 'response']) {
        full[source].headers = [{ name:'X-Example', value:'' }];
        full[source].cookies = [{ name:'cookie', value:'' }];
    }
    partial.request.cookies = null;
    partial.response.cookies = [{ name:'second', value:'2' }];
    empty.request.method = 'GET';
    delete empty.request.postData;
    delete empty.request.headers;
    delete empty.request.cookies;
    delete empty.response.cookies;
    empty.response.content = { size:0, mimeType:'text/plain' };
    const ui = await openDOM(t, createHost().main, [full, partial, empty]);
    ui.click('.request-items [index="0"]', true);
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机', '路径', '请求头', '请求体', 'Cookies']);
    assert.deepEqual(tabs(ui, 'response'), ['原始', '响应头', '响应体', 'Cookies']);
    ui.click('.request-panel .tab[name="请求体"]');
    ui.click('.response-panel .tab[name="Cookies"]');
    ui.click('.request-items [index="1"]');
    selected(ui, 'request', '总览');
    selected(ui, 'response', 'Cookies');
    assert.equal(ui.query('.response-panel .page.show .data-key').textContent, 'second');
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机', '路径']);
    ui.click('.request-panel .tab[name="主机"]');
    ui.click('.request-items [index="2"]');
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机']);
    assert.deepEqual(tabs(ui, 'response'), ['原始']);
    selected(ui, 'request', '主机');
    selected(ui, 'response', '原始');
    assert.ok(ui.window.rawViewers.response);
    assert.equal(ui.window.bodyViewers.response, null);
    ui.click('.request-items [index="0"]');
    ui.click('.request-panel .tab[name="请求体"]');
    ui.click('.response-panel .tab[name="响应体"]');
    for (const source of ['request', 'response']) {
        const section = ui.query('.' + source + '-panel .page.show .body-section');
        assert.equal(ui.window.getComputedStyle(section).display, 'flex');
        assert.ok(ui.window.bodyViewers[source]);
    }
});

test('body and parameter tabs follow actual text and form rows, even on GET or sparse entries', async t => {
    const get = withURL('//example.test/'), form = withURL('/relative'), empty = entry('', '');
    get.request.method = 'GET';
    get.request.queryString = [{ name:'flag', value:'' }];
    form.request.postData = { mimeType:'multipart/form-data', params:[{ name:'upload', fileName:'sample.txt' }] };
    delete form.request.queryString;
    delete form.response.content;
    empty.request.postData = { params:[] };
    empty.request.queryString = null;
    empty.response.content = null;
    const ui = await openDOM(t, createHost().main, [get, form, empty]);
    ui.click('.request-items [index="0"]', true);
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机', '参数', '请求体']);
    ui.click('.request-panel .tab[name="参数"]');
    assert.equal(ui.query('.request-panel .page.show .data-key').textContent, 'flag');
    ui.click('.request-items [index="1"]');
    selected(ui, 'request', '参数');
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '路径', '参数']);
    assert.deepEqual(tabs(ui, 'response'), ['原始']);
    assert.equal(ui.query('.request-panel .page.show .inspector-section:not([hidden]) .data-value').textContent, 'sample.txt');
    ui.click('.request-items [index="2"]');
    selected(ui, 'request', '总览');
    assert.deepEqual(tabs(ui, 'request'), ['总览', '原始', '主机', '路径']);
    assert.deepEqual(tabs(ui, 'response'), ['原始']);
});

test('plain multipart captures expose searchable parameters and keep file contents in the original body only', async t => {
    const text = ['--up','Content-Disposition: form-data; name="tag"','','one',
        '--up','Content-Disposition: form-data; name="tag"','','<b>two</b>',
        '--up','Content-Disposition: form-data; name="photo"; filename="a.txt"','','file-content','--up--'].join('\r\n');
    const item = entry(text,'','multipart/form-data');
    item.request.headers = [{name:'Content-Type',value:'multipart/form-data; boundary="up"'}];
    const broken = entry(text.slice(0,-2),'','multipart/form-data');
    const entries = [item,broken];
    const ui = await openDOM(t,createHost().main,entries);
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="参数"]');
    const page = ui.query('.request-panel .page.show');
    assert.deepEqual(Array.from(page.querySelectorAll('.data-key'),e=>e.textContent),['tag','tag','photo']);
    assert.deepEqual(Array.from(page.querySelectorAll('.data-value'),e=>e.textContent),['one','<b>two</b>','a.txt']);
    assert.equal(page.querySelector('b, .audit-table'),null);
    ui.click('.request-panel .tab[name="请求体"]');
    assert.equal(ui.query('.request-panel [data-body-mode="audit"]'),null);
    assert.equal(ui.window.bodyViewers.request.body.original,text);
    ui.click('.request-items [index="1"]');
    assert.equal(tabs(ui,'request').includes('参数'),false);
    ui.query('.search-field').value = 'request-params';
    for (const term of ['<b>two</b>','a.txt','file-content']) {
        ui.query('.search').value = term;
        ui.query('.search').dispatchEvent(new ui.window.Event('input',{bubbles:true}));
        assert.deepEqual(Array.from(ui.window.visibleIndicies),term==='file-content'?[]:[0]);
    }
    assert.equal(JSON.stringify(ui.window.har.log.entries),JSON.stringify(entries));
});

test('Reqable entry comments and standard HAR message comments are literal, scoped and searchable', async t => {
    const noted = entry(), blank = entry(), requestOnly = entry(), responseOnly = entry();
    noted.comment = 'HA_ENTRY_33\n<img src=x onerror=alert(1)>';
    noted.request.comment = 'HA_REQUEST_33';
    noted.response.comment = 'HA_RESPONSE_33';
    blank.comment = '';
    blank.request.comment = ' \t\n';
    blank.response.comment = null;
    blank._notes = 'private';
    requestOnly.request.comment = 'other request';
    responseOnly.response.comment = 'other response';
    const log = { creator:{ name:'Reqable', version:'3.0.30' }, entries:[noted, blank, requestOnly, responseOnly] };
    const ui = await openDOM(t, createHost().main);
    ui.window.loadHAR(JSON.stringify({ log }));
    ui.click('.request-items [index="0"]', true);
    for (const source of ['request', 'response']) ui.click('.' + source + '-panel .tab[name="备注"]');
    const requestPage = ui.query('.request-panel .page.show'), responsePage = ui.query('.response-panel .page.show');
    assert.ok(requestPage.textContent.includes(noted.comment));
    assert.ok(requestPage.textContent.includes(noted.request.comment));
    assert.equal(requestPage.textContent.includes(noted.response.comment), false);
    assert.equal(requestPage.querySelector('img'), null);
    assert.ok(responsePage.textContent.includes(noted.response.comment));
    ui.click('.request-items [index="2"]');
    selected(ui, 'request', '备注');
    assert.ok(requestPage.textContent.includes('other request'));
    assert.equal(requestPage.textContent.includes('HA_ENTRY_33'), false);
    assert.equal(tabs(ui, 'response').includes('备注'), false);
    ui.click('.request-items [index="3"]');
    assert.equal(tabs(ui, 'request').includes('备注'), false);
    assert.ok(tabs(ui, 'response').includes('备注'));
    ui.click('.request-items [index="1"]');
    for (const source of ['request','response']) assert.equal(tabs(ui, source).includes('备注'), false);
    for (const scope of ['notes','all']) {
        ui.query('.search-field').value = scope;
        for (const term of ['HA_ENTRY_33', 'HA_REQUEST_33', 'HA_RESPONSE_33']) {
            ui.query('.search').value = term;
            ui.query('.search').dispatchEvent(new ui.window.Event('input', {bubbles:true}));
            assert.deepEqual(Array.from(ui.window.visibleIndicies), [0]);
        }
    }
    assert.equal(JSON.stringify(ui.window.har.log), JSON.stringify(log));
});

test('request paths remain literal, complete and unredacted while switching tabs and requests', async t => {
    const segment = '<img src=x onerror="window.injected=1">&token=captured-secret-' + '中😀'.repeat(150);
    const items = [withURL('https://example.test/' + segment + '/last'), withURL('https://example.test/next')];
    for (const source of ['request', 'response']) items[0][source].headers = [{ name: 'X-测试😀', value: segment }];
    const captured = JSON.stringify(items), ui = await openDOM(t, createHost().main, items);
    ui.click('.request-items [index="0"]', true);
    ui.click('.request-panel .tab[name="路径"]');
    assert.deepEqual(values(ui), [['1', segment], ['2', 'last']]);
    assert.equal(ui.query('.request-path img'), null);
    assert.equal(ui.window.injected, undefined);
    assert.equal(ui.query('.request-path details, .request-path .collapsable'), null);
    for (const source of ['request', 'response']) {
        const headerTable = ui.query('[data-table="obj.' + source + '.headers"]');
        assert.equal(headerTable.querySelector('.data-key').textContent, 'X-测试😀');
        assert.equal(headerTable.querySelector('.data-value').textContent, segment);
        assert.equal(headerTable.querySelector('img'), null);
    }
    ui.click('.request-panel .tab[name="原始"]');
    assert.ok(ui.window.rawViewers.request);
    ui.click('.request-panel .tab[name="路径"]');
    assert.equal(ui.window.rawViewers.request, null);
    assert.deepEqual(values(ui), [['1', segment], ['2', 'last']]);
    ui.click('.request-items [index="1"]');
    assert.deepEqual(values(ui), [['1', 'next']]);
    ui.click('.inspector-close');
    ui.click('.request-items [index="0"]', true);
    assert.deepEqual(values(ui), [['1', segment], ['2', 'last']]);
    assert.equal(JSON.stringify(ui.window.har.log.entries), captured);
});

test('path index column resizes independently of headers and persists across selection', async t => {
    const ui = await openDOM(t, createHost().main, [withURL('https://example.test/a/b'), withURL('https://example.test/c')]);
    ui.click('.request-items [index="0"]', true);
    ui.click('.request-panel .tab[name="路径"]');
    const inspector = ui.query('.request-inspector'), table = ui.query('.request-path-table');
    const resizer = table.querySelector('.data-table-column-resizer');
    table.getBoundingClientRect = () => ({ left: 0, width: 600 });
    resizer.getBoundingClientRect = () => ({ left: (parseFloat(inspector.style.getPropertyValue('--request-path-index-width')) || 80) - 4, width: 8 });
    resizer.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    assert.equal(inspector.style.getPropertyValue('--request-path-index-width'), '92px');
    resizer.dispatchEvent(new ui.window.MouseEvent('pointerdown', { clientX: 92, bubbles: true }));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX: 132 }));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointerup'));
    assert.equal(inspector.style.getPropertyValue('--request-path-index-width'), '132px');
    assert.equal(inspector.style.getPropertyValue('--inspector-key-width'), '');
    assert.equal(ui.window.document.body.classList.contains('resizing-columns'), false);
    ui.click('.request-items [index="1"]');
    assert.equal(inspector.style.getPropertyValue('--request-path-index-width'), '132px');
    assert.equal(table.querySelectorAll('.data-table-column-resizer').length, 1);
    assert.equal(ui.window.getComputedStyle(table.querySelector('.data-row')).display, 'grid');
    assert.deepEqual(values(ui), [['1', 'c']]);
});
