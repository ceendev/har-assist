const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { entry, createHost, openDOM } = require('./helpers/body-webview');
const sample = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/examples/har-audit-1.0.har'), 'utf8')).log;
const cells = (el, selector) => Array.from(el.querySelectorAll(selector), x => x.textContent.trim());

test('plain HAR: Aa inside the search input area, host before path, no audit controls', async t => {
    const a = entry(), b = entry();
    a.request.url = 'https://name:secret@example.test:8443/a/b?x=1';
    b.request.url = 'http://[2001:db8::1]:8080/';
    const ui = await openDOM(t, createHost().main, [a, b]);
    assert.equal(ui.query('.search-box .case-sensitive').textContent, 'Aa');
    ui.click('.case-sensitive');
    assert.equal(ui.query('.case-sensitive').getAttribute('aria-pressed'), 'true');
    assert.equal(ui.query('.toolbar [data-audit-panel]:not([hidden]), .request-report-header'), null);
    ui.click('.request-items [index="0"]', true);
    ui.click('.request-panel .tab[name="主机"]');
    const host = ui.query('.request-panel .page.show');
    assert.deepEqual(cells(host, '.data-row:not(.data-table-header) .data-value'), ['example.test:8443']);
    assert.equal(host.querySelector('.audit-table'), null);
    ui.click('.request-items [index="1"]');
    assert.deepEqual(cells(host, '.data-row:not(.data-table-header) .data-value'), ['[2001:db8::1]:8080']);
});

async function showLog(t, log = sample(), host = createHost()) {
    const ui = await openDOM(t, host.main);
    ui.window.loadHAR(JSON.stringify({log}));
    return { ...ui, host };
}

const labels = ['名称','值','预期值','归属','描述','输入','算法','补充信息','审计结果'];
function platformEntry(id, platform, platformVersion) {
    const item = entry('', '');
    item.request._audit = { id, name:id, platform, platformVersion };
    return item;
}

test('platform filter needs just one named request, drops orphan versions and resets on reload', async t => {
    const orphan = platformEntry('orphan', undefined, 'only-version');
    const plain = entry('', '');
    const ui = await showLog(t, {entries:[plain, orphan, platformEntry('blank', '  ', 'bad')]});
    const filter = ui.query('.platform-filter');
    assert.equal(filter.hidden, true);
    ui.click('.request-items [index="1"] .request-report button');
    assert.doesNotMatch(ui.query('.audit-dialog .audit-meta').textContent, /only-version/);
    ui.click('.audit-close');
    const log = { entries:[platformEntry('one', ' Demo ')] };
    ui.window.loadHAR(JSON.stringify({log}));
    assert.equal(filter.hidden, false);
    assert.equal(filter.previousElementSibling.querySelector('select').className, 'application-filter');
    assert.equal(filter.querySelector(':scope > span'), null);
    assert.equal(ui.query('.platform-summary').textContent, '全部平台');
    assert.equal(ui.query('.platform-toggle').getAttribute('aria-label'), '全部平台');
    ui.click('.platform-toggle');
    assert.equal(ui.query('.platform-menu').hidden, false);
    const reset = ui.query('.platform-menu button');
    assert.equal(reset.textContent.trim(), '全部平台');
    assert.equal(reset.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(cells(filter, '.platform-name'), ['Demo']);
    assert.doesNotMatch(filter.textContent, /未指定版本|匹配任意版本/);
    assert.equal(filter.querySelector('.platform-expand, .platform-versions'), null);
    assert.deepEqual(cells(filter, '.platform-count'), ['1']);
    ui.click('.platform-choice');
    assert.equal(reset.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(Array.from(ui.window.visibleIndicies), [0]);
    ui.window.loadHAR(JSON.stringify({log:{ entries:[orphan, plain] }}));
    assert.equal(filter.hidden, true);
    assert.equal(ui.query('.platform-menu').hidden, true);
    assert.deepEqual(Array.from(ui.window.visibleIndicies), [0,1]);
    ui.window.loadHAR(JSON.stringify({log:{ entries:[platformEntry('named', 'Next', '1.0'), plain] }}));
    assert.equal(ui.query('.platform-summary').textContent, '全部平台');
    assert.deepEqual(cells(filter, '.platform-name'), ['Next']);
    assert.equal(ui.query('.platform-choice').checked, false);
    assert.deepEqual(Array.from(ui.window.visibleIndicies), [0,1]);
});

test('multi-select lists only named versions and still includes versionless requests within their platform', async t => {
    const entries = [
        platformEntry('a', 'A', '1.0'), platformEntry('b', 'A', '2.0'), platformEntry('c', 'A', '10.0'),
        platformEntry('d', 'A'), platformEntry('e', 'A', ''), platformEntry('f', 'A', '1.0'),
        platformEntry('g', 'B', '1.0'), platformEntry('h', 'B', '2.0'), platformEntry('i', 'B', '  '),
        platformEntry('j', undefined, '1.0'), entry('', '')
    ];
    entries[3]._app = entries[7]._app = {id:'app.one', name:'One'};
    entries[7].request.method = 'GET';
    const original = JSON.stringify(entries);
    const ui = await showLog(t, {entries});
    const visible = () => Array.from(ui.window.visibleIndicies);
    const group = p => ui.query('.platform-group[data-platform="' + p + '"]');
    const platform = p => group(p).querySelector('.platform-choice');
    const version = (p,v) => group(p).querySelector('.platform-version[value="' + v + '"]');
    ui.click('.request-items [index="10"]', true);
    ui.click('.platform-toggle');
    assert.deepEqual(cells(ui.query('.platform-menu'), '.platform-name'), ['A','B']);
    assert.deepEqual(cells(group('A'), '.platform-count'), ['6','2','1','1']);
    assert.deepEqual(cells(group('A'), '.platform-version-name'), ['1.0','2.0','10.0']);
    assert.deepEqual(cells(group('B'), '.platform-count'), ['3','1','1']);
    assert.doesNotMatch(ui.query('.platform-menu').textContent, /未指定版本|匹配任意版本/);
    version('A', '1.0').click();
    assert.deepEqual(visible(), [0,3,4,5]);
    assert.equal(ui.window.selectedIndex, -1);
    assert.equal(platform('A').indeterminate, true);
    assert.equal(ui.query('.platform-menu').hidden, false);
    version('A', '10.0').click();
    version('B', '2.0').click();
    assert.deepEqual(visible(), [0,2,3,4,5,7,8]);
    platform('A').click();
    assert.deepEqual(visible(), [0,1,2,3,4,5,7,8]);
    assert.equal(version('A','2.0').checked, true);
    assert.equal(platform('A').indeterminate, false);
    ui.query('.application-filter').value = 'app.one';
    ui.query('.application-filter').dispatchEvent(new ui.window.Event('change', {bubbles:true}));
    assert.deepEqual(visible(), [3,7]);
    ui.click('.quick-filter[data-filter="GET"]');
    assert.deepEqual(visible(), [7]);
    assert.equal(ui.query('.platform-menu').hidden, true);
    ui.click('.quick-filter[data-filter="all"]');
    assert.deepEqual(visible(), [3,7]);
    ui.query('.application-filter').value = '';
    ui.query('.application-filter').dispatchEvent(new ui.window.Event('change', {bubbles:true}));
    assert.deepEqual(visible(), [0,1,2,3,4,5,7,8]);
    ui.click('.platform-toggle');
    platform('B').click();
    assert.deepEqual(visible(), [0,1,2,3,4,5,6,7,8]);
    platform('A').click();
    assert.deepEqual(visible(), [6,7,8]);
    ui.click('.platform-reset');
    assert.deepEqual(visible(), entries.map((_,i) => i));
    assert.equal(ui.query('.platform-summary').textContent, '全部平台');
    assert.equal(ui.query('.platform-reset').getAttribute('aria-pressed'), 'true');
    assert.equal(ui.query('.platform-options input:checked'), null);
    assert.equal(ui.query('.platform-options input:indeterminate'), null);
    version('A', '1.0').click();
    ui.query('.application-filter').value = 'app.one';
    ui.query('.application-filter').dispatchEvent(new ui.window.Event('change', {bubbles:true}));
    assert.deepEqual(visible(), [3]);
    ui.click('.platform-reset');
    assert.deepEqual(visible(), [3,7], 'All platforms keeps the application filter active');
    assert.equal(JSON.stringify(ui.window.har.log.entries), original);
});

test('platform and version labels are literal and the menu supports keyboard dismissal', async t => {
    const entries = [platformEntry('a', '<i>test</i>', '<img src=x>'), platformEntry('b', '__proto__', '1')];
    const ui = await showLog(t, {entries});
    ui.click('.platform-toggle');
    const menu = ui.query('.platform-menu');
    assert.equal(menu.querySelector('i, img'), null);
    assert.ok(menu.textContent.includes('<img src=x>'));
    ui.query('.platform-group[data-platform="__proto__"] .platform-choice').click();
    assert.deepEqual(Array.from(ui.window.visibleIndicies), [1]);
    menu.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
    assert.equal(menu.hidden, true);
    assert.equal(ui.query('.platform-toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(ui.window.document.activeElement, ui.query('.platform-toggle'));
    assert.deepEqual(Array.from(ui.window.visibleIndicies), [1]);
});

test('audited URL, header and parameter trees show nine direct columns and preserve repeated values', async t => {
    const ui = await showLog(t);
    ui.click('.request-items [index="0"]', true);
    for (const tab of ['主机', '路径', '参数', '请求头']) {
        ui.click('.request-panel .tab[name="' + tab + '"]');
        const table = ui.query('.request-panel .page.show .audit-table');
        assert.ok(table, tab);
        assert.deepEqual(cells(table,'th'), labels);
        assert.equal(table.querySelector('[title="详情"]'), null);
    }
    const header = ui.query('.request-panel .page.show .audit-table');
    assert.deepEqual(cells(header, 'td:first-child'), ['Host', 'Content-Type', 'X-Label', 'X-Label']);
    assert.deepEqual(cells(header, 'td:nth-child(9)'), ['审计缺失', '通过', '未审计', '通过']);
    ui.click('.request-panel .tab[name="参数"]');
    assert.deepEqual(cells(ui.query('.request-panel .page.show'), 'td:nth-child(2)'), ['new', 'new']);
    assert.deepEqual(cells(ui.query('.request-panel .page.show'), 'td:nth-child(9)'), ['通过', '未通过']);
    ui.click('.request-panel .tab[name="路径"]');
    const tree = ui.query('.request-path .audit-table');
    assert.deepEqual(cells(tree,'td:nth-child(2)'), ['/orders','orders']);
    ui.click('.request-path button[aria-expanded="true"]');
    assert.deepEqual(cells(tree,'tr:not([hidden]) td:nth-child(2)'), ['/orders']);
    ui.click('.request-path button[aria-expanded="false"]');
    assert.deepEqual(cells(tree,'tr:not([hidden]) td:nth-child(2)'), ['/orders','orders']);
    const handle = tree.querySelector('th [role="separator"]');
    const initialWidth = Number(handle.getAttribute('aria-valuenow'));
    assert.equal(ui.window.getComputedStyle(handle).width, '8px');
    handle.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key:'ArrowRight', bubbles:true }));
    assert.equal(Number(handle.getAttribute('aria-valuenow')), initialWidth + 12);
    handle.dispatchEvent(new ui.window.MouseEvent('pointerdown', { clientX:100, bubbles:true }));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX:140 }));
    ui.window.dispatchEvent(new ui.window.Event('pointercancel'));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX:220 }));
    assert.equal(Number(handle.getAttribute('aria-valuenow')), initialWidth + 52);
    ui.click('.inspector-maximize');
    ui.click('.inspector-maximize');
    assert.equal(tree.querySelector('col').style.width, (initialWidth + 52) + 'px');
    ui.click('.request-items [index="1"]');
    assert.deepEqual(cells(ui.query('.request-path'),'td:nth-child(2)'),['orders']);
    assert.deepEqual(cells(ui.query('.request-path'),'td:nth-child(9)'),['审计缺失']);
    for (const key of ['requestHost','obj.request.queryString','obj.request.headers']) {
        const box = ui.query('[data-table="' + key + '"]');
        const results = cells(box,'td:nth-child(9)');
        assert.ok(results.length && results.every(x=>x==='审计缺失'));
    }
    assert.equal(ui.query('.response-panel .audit-table'),null);
    const local = sample();
    delete local._audit;
    ui.window.loadHAR(JSON.stringify({log:local}));
    ui.click('.request-items [index="1"]',true);
    assert.equal(ui.query('.request-inspector .audit-table'), null);
    assert.deepEqual(cells(ui.query('.request-path'), '.data-table-header > div'), ['序号','路径值']);
    assert.equal(ui.query('.request-path .data-table-column-resizer').getAttribute('role'), 'separator');
});

test('audited host, segments, repeated pairs and form fields distinguish only their analyzed descendants', async t => {
    const log = sample();
    delete log._audit;
    const req = log.entries[0].request;
    const children = [{name:'parsed',value:'A',children:[{name:'part',value:0}]}];
    req._audit.url.host.children = children;
    req._audit.url.path.children[0].children = children;
    req.queryString[1]._audit.children = children;
    req.headers[2]._audit.children = children;
    req.postData = {mimeType:'multipart/form-data', params:[{name:'k',value:'raw'},{name:'k',value:'packed'}]};
    req._audit.postData = [{name:'k',value:'packed',children}];
    const ui = await showLog(t, log);
    ui.click('.request-items [index="0"]',true);
    const marked = 'tr[aria-description="审计解析的子字段"] td:first-child';
    for (const [table, names] of [
        ['requestHost',['主机','parsed','part']],
        ['requestPath',['路径','segment[0]','parsed','part']],
        ['obj.request.queryString',['tag','tag','parsed','part']],
        ['obj.request.headers',['Host','Content-Type','X-Label','parsed','part','X-Label']],
        ['obj.request.postData.params',['k','k','parsed','part']]
    ]) {
        const tree = ui.query('[data-table="' + table + '"]');
        assert.deepEqual(cells(tree,'tbody td:first-child'), names,table);
        assert.deepEqual(cells(tree,marked),['parsed','part'],table);
    }
    ui.click('.request-panel .tab[name="请求体"]');
    const viewer = ui.query('.request-panel .har-body-viewer');
    assert.deepEqual(cells(viewer,'tbody td:nth-child(2)'),['raw','packed','A','0']);
    assert.deepEqual(cells(viewer,marked),['parsed','part']);
});

test('double-clicking an Inspector row toggles only its branch and preserves nested folds', async t => {
    const ui = await showLog(t);
    const table = auditedBody(ui);
    const visible = () => cells(table,'tbody tr:not([hidden]) td:first-child');
    const order = table.querySelector('[aria-label="展开或折叠 order"]');
    const amount = table.querySelector('[aria-label="展开或折叠 amount"]');
    const double = target => target.dispatchEvent(new ui.window.MouseEvent('dblclick',{bubbles:true,composed:true}));
    const original = visible();
    double(amount.closest('tr').cells[1]);
    assert.equal(amount.getAttribute('aria-expanded'),'false');
    assert.deepEqual(visible(),['order','currency','quantity','amount','draw','date']);
    double(order.nextElementSibling);
    assert.deepEqual(visible(),['order']);
    double(order.closest('tr').lastElementChild);
    assert.deepEqual(visible(),['order','currency','quantity','amount','draw','date']);
    amount.click();
    double(richRoot(amount.closest('tr')).querySelector('button'));
    double(table.tBodies[0].rows[1].cells[0]);
    assert.deepEqual(visible(),original);
});

test('audited bodies distinguish computed children from captured fields in Inspector and detached views', async t => {
    const log = sample();
    const first = log.entries[0];
    first.response._audit = { content: [{name:'ok', value:true, status:'passed'}] };
    first.response.headers[0]._audit = {status:'passed'};
    first.request._audit.postData[0].children[0].description = '</script><script>window.unsafe=1</script>';
    const body = JSON.parse(first.request.postData.text);
    body.order.amount = 87;
    body.order.extra = {unsent:false};
    first.request.postData.text = JSON.stringify(body);
    first.request._audit.postData.push({name:'absent',children:[{name:'notCaptured'}]});
    const ui = await showLog(t, log);
    ui.click('.request-items [index="0"]', true);
    ui.click('.response-panel .tab[name="响应头"]');
    assert.deepEqual(cells(ui.query('.response-panel .page.show'),'th'),labels);
    for (const [source, title] of [['request','请求体'],['response','响应体']]) {
        const parent = '.' + source + '-panel ';
        ui.click(parent + '.tab[name="' + title + '"]');
        const viewer = ui.query(parent + '.har-body-viewer');
        assert.deepEqual(cells(viewer, '[data-body-mode]'), ['JSON','文本','Hex','审计']);
        ui.click(parent + '[data-body-mode="audit"]');
        assert.ok(viewer.querySelector('.body-search').hidden);
        const names = source === 'request'
            ? ['order','currency','quantity','amount','unitPrice','quantity','draw','date','extra','unsent'] : ['ok'];
        assert.deepEqual(cells(viewer,'tbody tr:not([hidden]) td:first-child'),names);
        assert.deepEqual(cells(viewer,'th'), labels);
        if (source === 'request') {
            assert.equal(viewer.querySelector('tbody tr:first-child td:nth-child(2)').textContent,'-');
            assert.deepEqual(cells(viewer,'tbody tr:last-child td'),['unsent','false','—','—','—','—','—','—','审计缺失']);
            assert.deepEqual(cells(viewer,'tbody tr:nth-child(4) td').slice(1,4),['87','100','复合字段']);
            assert.deepEqual(cells(viewer, 'tr[aria-description="审计解析的子字段"] td:first-child'), ['unitPrice','quantity']);
            assert.deepEqual(cells(viewer, 'tr[aria-description="审计解析的子字段"] td:nth-child(2)'), ['50','2']);
            assert.deepEqual(cells(viewer, 'tr[aria-description="审计解析的子字段"] td:last-child'), ['审计缺失','审计缺失']);
            ui.click(parent + '.har-body-viewer [aria-label="展开或折叠 amount"]');
            assert.deepEqual(cells(viewer,'tbody tr:not([hidden]) td:first-child'), ['order','currency','quantity','amount','draw','date','extra','unsent']);
            ui.click(parent + '.har-body-viewer [aria-label="展开或折叠 amount"]');
            ui.click(parent + '.har-body-viewer [aria-label="展开或折叠 extra"]');
            ui.click(parent + '.har-body-viewer [data-depth="0"] .audit-toggle');
            assert.deepEqual(cells(viewer,'tbody tr:not([hidden]) td:first-child'), ['order']);
            assert.equal(viewer.querySelector('tbody tr:first-child td:nth-child(2)').textContent,'-');
            ui.click(parent + '.har-body-viewer [data-depth="0"] .audit-toggle');
            assert.deepEqual(cells(viewer,'tbody tr:not([hidden]) td:first-child'),names.slice(0,-1));
        }
        ui.click(parent + '.har-body-viewer .body-viewer-tools', true);
        await Promise.all(ui.pending);
        const tab = await openDOM(t, ui.host.panels.at(-1));
        assert.equal(tab.window.unsafe, undefined);
        assert.equal(tab.window.bodyViewer.getMode(), 'audit');
        assert.deepEqual(cells(tab.query('#body-editor'),'th'), labels);
        assert.deepEqual(cells(tab.query('#body-editor'),'td:first-child'), names);
        if (source === 'request') {
            assert.equal(tab.query('tbody tr:first-child td:nth-child(2)').textContent,'-');
            assert.equal(tab.query('tbody tr:last-child td:last-child').textContent,'审计缺失');
            assert.equal(tab.query('tbody tr:nth-child(4) td:nth-child(2)').textContent,'87');
            assert.deepEqual(cells(tab.query('#body-editor'), 'tr[aria-description="审计解析的子字段"] td:first-child'), ['unitPrice','quantity']);
        }
        tab.click('[data-body-mode="text"]');
        assert.equal(tab.window.bodyViewer.getText(), source === 'request' ? first.request.postData.text : first.response.content.text);
    }
    ui.click('.request-items [index="1"]');
    assert.ok(ui.query('.request-panel [data-body-mode="audit"]'));
    assert.equal(ui.query('.response-panel [data-body-mode="audit"]'),null);
});

test('multipart and $body keep one expandable tree, field coverage and original audit pointers in every view', async t => {
    const text = [
        '--demo', 'Content-Disposition: form-data; name="sku"', '', 'A',
        '--demo', 'Content-Disposition: form-data; name="disk"', '', '25/64',
        '--demo', 'Content-Disposition: form-data; name="notes"', '', 'retained',
        '--demo--', ''
    ].join('\r\n');
    const item = entry(text,'','multipart/form-data; boundary=demo');
    item.request.url = 'https://example.test/';
    item.request._audit = {id:'r',name:'Upload',url:{host:{status:'passed'}},postData:[
        {name:'$body',status:'failed',children:[
            {name:'sku',value:'old',description:'inside'},
            {name:'disk',status:'unaudited',children:[{name:'total',value:64}]},
            {name:'checksum',status:'failed',value:'computed'}
        ]},
        {name:'sku',status:'passed',description:'direct'}
    ]};
    const ref = pointer => ({requestId:'r',pointer:'/_audit/postData/0'+pointer});
    const log = {entries:[item],_audit:{
        id:'report',name:'Uploads',version:'1.0',producer:{name:'Test'},
        summary:{requests:1,passed:2,failed:2,unaudited:1,unauditable:0,errors:0},
        failed:[ref(''),ref('/children/2')],unaudited:[ref('/children/1')],unauditable:[],errors:[]
    }};
    const ui = await showLog(t,log);
    function check(table) {
        assert.deepEqual(cells(table,'tbody td:first-child'),['$body','sku','disk','total','notes','checksum']);
        assert.deepEqual(cells(table,'tbody td:nth-child(2)'),['-','A','25/64','64','retained','computed']);
        assert.deepEqual(cells(table,'tbody td:last-child'),['未通过','通过','未审计','审计缺失','审计缺失','未通过']);
        assert.deepEqual(cells(table,'tr[aria-description="审计解析的子字段"] td:first-child'),['total','checksum']);
        assert.equal(table.tBodies[0].rows[1].cells[4].textContent,'direct');
        const toggle = table.querySelector('[aria-label="展开或折叠 $body"]');
        toggle.click();
        assert.deepEqual(cells(table,'tbody tr:not([hidden]) td:first-child'),['$body']);
        toggle.click();
    }
    check(auditedBody(ui));
    ui.click('.request-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const detached = await openDOM(t,ui.host.panels.at(-1));
    check(detached.query('#body-editor .audit-table'));
    detached.click('[data-body-mode="text"]');
    assert.equal(detached.window.bodyViewer.getText(),text.replace(/\r\n/g,'\n'));
    assert.equal(detached.window.bodyViewer.body.original,text);
    ui.click('.request-panel .tab[name="参数"]');
    check(ui.query('[data-table="obj.request.postData.params"] .audit-table'));
    assert.equal(JSON.stringify(ui.window.har.log),JSON.stringify(log));
    assert.deepEqual(Array.from(ui.window.auditFile.warnings),[]);
    ui.click('.request-items [index="0"] .audit-report-button');
    assert.equal(ui.window.document.querySelectorAll('.todo-row').length,5);
    assert.deepEqual(cells(ui.window.document,'.todo-row[aria-description] .todo-name'),['$body.checksum','$body.disk.total']);
    ui.click('.audit-close');
    const report = await openSide(t,ui,'audit');
    assert.equal(report.window.document.querySelectorAll('.audit-issue').length,5);
    report.click('.issue-row[aria-description] .issue-toggle');
    assert.deepEqual(cells(report.window.document,'.audit-pointer'),['/_audit/postData/0/children/2']);
});

test('JSON groups show a dash in the body tree while reports keep the full captured JSON', async t => {
    const product = '{"id":9223372036854775807,"label":"<b>copy me</b>"}';
    const items = '[ ' + product + ', null ]';
    const payload = '{ "items":' + items + ', "rank":1, "rank":2 }';
    const item = entry('{"payload":' + payload + '}');
    item.request._audit = {id:'test',name:'Read',postData:[{
        name:'payload',status:'failed',value:'stale',children:[
            {name:'kind',value:'parsed'},
            {name:'items',children:[{name:'[0]',children:[{name:'id'}, {name:'source',value:'parsed'}]}]}
        ]
    }]};
    const log = {entries:[item],_audit:{
        id:'report', name:'Demo', version:'1.0', producer:{name:'Test'},
        summary:{requests:1,passed:0,failed:1,unaudited:0,unauditable:0,errors:0},
        failed:[{requestId:'test',pointer:'/_audit/postData/0'}], unaudited:[], unauditable:[], errors:[]
    }};
    const ui = await showLog(t,log);
    const table = auditedBody(ui);
    assert.deepEqual(cells(table,'tbody td:first-child'),['payload','items','[0]','id','label','source','[1]','rank','rank','kind']);
    assert.deepEqual(cells(table,'tr[aria-description="审计解析的子字段"] td:first-child'),['source','kind']);
    assert.deepEqual(cells(table,'tbody td:nth-child(2)'),[
        '-','-','-','9223372036854775807','<b>copy me</b>','parsed','null','1','2','parsed'
    ]);
    assert.equal(table.querySelector('b'),null);
    const value = table.tBodies[0].rows[0].cells[1];
    value.dispatchEvent(new ui.window.MouseEvent('mouseover',{bubbles:true}));
    await new Promise(resolve => setTimeout(resolve,350));
    assert.equal(ui.query('.audit-hover'),null);
    ui.click('.request-items [index="0"] .audit-report-button');
    ui.click('.audit-issue[data-status="failed"] .todo-toggle');
    assert.equal(ui.query('.todo-comparison dd').textContent,payload);
    ui.click('.audit-close');
    const panel = await openSide(t,ui,'audit');
    panel.click('.audit-issue[data-status="failed"] .issue-toggle');
    assert.equal(panel.query('.issue-compare code').textContent,payload);
});

test('only actual JSON containers with members hide their values and composite strings expand only with audit children', async t => {
    const item = entry('{"meta":{"gcd":{"net":123,"retries":0}},"disk":"25/64","object":{},"array":[],"marker":"-"}', '', 'application/octet-stream');
    const disk = {name:'disk',ownership:'复合字段',status:'unaudited',algorithm:'available/total'};
    item.request._audit = {id:'demo',name:'Read',postData:[disk]};
    const second = JSON.parse(JSON.stringify(item));
    second.request._audit.id = 'detailed';
    second.request._audit.postData[0].children = [{name:'available',value:25},{name:'total',value:64}];
    const ui = await showLog(t,{entries:[item,second]});
    const table = auditedBody(ui);
    assert.deepEqual(cells(table,'tbody td:first-child'),['meta','gcd','net','retries','disk','object','array','marker']);
    assert.deepEqual(cells(table,'tbody td:nth-child(2)'),['-','-','123','0','25/64','{}','[]','"-"']);
    assert.equal(table.querySelector('[aria-label="展开或折叠 disk"]'),null);
    ui.click('.request-items [index="1"]');
    ui.click('.request-panel [data-body-mode="audit"]');
    const detailed = ui.query('.request-panel .har-body-viewer .audit-table');
    assert.deepEqual(cells(detailed,'tbody td:nth-child(2)'),['-','-','123','0','25/64','25','64','{}','[]','"-"']);
    assert.deepEqual(cells(detailed,'tr[aria-description="审计解析的子字段"] td:first-child'),['available','total']);
    ui.click('[aria-label="展开或折叠 disk"]');
    assert.deepEqual(cells(detailed,'tbody tr:not([hidden]) td:nth-child(2)'),['-','-','123','0','25/64','{}','[]','"-"']);
});

test('a $body-wrapped response array keeps its recorded elements and fields unmarked', async t => {
    const item = entry('', '[{"id":"A-42"}]');
    item.response._audit = {content:[{name:'$body',children:[{name:'[0]',children:[
        {name:'id',value:'A-42',children:[{name:'prefix',value:'A'}]}
    ]}]}]};
    const ui = await showLog(t,{entries:[item]});
    ui.click('.request-items [index="0"]',true);
    ui.click('.response-panel .tab[name="响应体"]');
    ui.click('.response-panel [data-body-mode="audit"]');
    const table = ui.query('.response-panel .page.show .audit-table');
    assert.deepEqual(cells(table,'tbody td:first-child'),['$body','[0]','id','prefix']);
    assert.deepEqual(cells(table,'tr[aria-description] td:first-child'),['prefix']);
});

test('response tables leave captured JSON children unmarked and distinguish nested header and content analysis', async t => {
    const item = entry('', '{"data":{"items":[{"id":"A-42"}]}}');
    // Only request postData uses params. An unrelated extension cannot replace response text.
    item.response.content.params = [{name:'other',value:'unrelated'}];
    item.response.headers = [{name:'Set-Cookie',value:'sid=1',_audit:{children:[{name:'sid',value:'1'}]}}];
    item.response._audit = {content:[{name:'data',children:[{name:'items',children:[{
        name:'[0]',children:[{name:'id',value:'A-42',children:[{name:'prefix',value:'A'}]}, {name:'kind',value:'test'}]
    }]}]}]};
    const ui = await showLog(t,{entries:[item]});
    const marked = 'tr[aria-description="审计解析的子字段"] td:first-child';
    ui.click('.request-items [index="0"]',true);
    assert.equal(ui.query('.audit-report-button'),null);
    ui.click('.response-panel .tab[name="响应头"]');
    assert.deepEqual(cells(ui.query('.response-panel .page.show'),marked),['sid']);
    ui.click('.response-panel .tab[name="响应体"]');
    ui.click('.response-panel [data-body-mode="audit"]');
    const viewer = ui.query('.response-panel .har-body-viewer');
    assert.deepEqual(cells(viewer,'tbody td:first-child'),['data','items','[0]','id','prefix','kind']);
    assert.deepEqual(cells(viewer,marked),['prefix','kind']);
    ui.click('.response-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const tab = await openDOM(t,ui.host.panels.at(-1));
    assert.deepEqual(cells(tab.query('#body-editor'),marked),['prefix','kind']);
});

test('a root path verdict remains visible but audit-only rows never invent a request body', async t => {
    const plain = entry('', ''), audited = entry('', '');
    plain.request.url = audited.request.url = 'https://example.test/';
    delete audited.request.postData;
    audited.request._audit = { id:'root', name:'Root', url:{ path:{value:'/', status:'passed'} },
        postData:[{name:'input', status:'unauditable'}] };
    audited.response._audit = { content:[{name:'output', status:'passed'}] };
    const ui = await showLog(t, {entries:[plain, audited]});
    ui.click('.request-items [index="0"]', true);
    const absent = () => assert.equal(ui.query('.tab[name="路径"], .tab[name="请求体"], .tab[name="响应体"]'), null);
    absent();
    ui.click('.request-items [index="1"]');
    ui.click('.request-panel .tab[name="路径"]');
    assert.equal(ui.query('.request-path .inspector-section').hidden, false);
    assert.deepEqual(cells(ui.query('.request-path'), 'td:nth-child(2)'), ['/']);
    assert.equal(ui.query('.request-panel .tab[name="请求体"]'),null);
    ui.click('.response-panel .tab[name="响应体"]');
    assert.deepEqual(cells(ui.query('.response-panel .page.show'), '[data-body-mode]'), ['审计']);
    ui.click('.request-items [index="0"]');
    absent();
    assert.ok(ui.query('.request-panel .request-overview.show'));
    assert.ok(ui.window.rawViewers.response);
});

test('a form without raw text still has an audited body and retains original params', async t => {
    const form = entry();
    form.request.postData = { mimeType:'application/x-www-form-urlencoded', params:[{name:'tag',value:'new'}] };
    form.request._audit = { id:'form',name:'Form',postData:[{name:'tag',value:'new',status:'passed'}] };
    const ui = await showLog(t,{entries:[form]});
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="请求体"]');
    assert.equal(ui.query('.request-panel .har-body-viewer').hidden, false);
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'[data-body-mode]'),['审计']);
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'td:first-child'),['tag']);
    ui.click('.request-panel .tab[name="参数"]');
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'td:nth-child(2)'),['new']);
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'td:nth-child(9)'),['通过']);
});


test('row reports are optional, sticky and open only the requested summary without selecting a row', async t => {
    const ui = await showLog(t);
    assert.deepEqual(cells(ui.query('.request-list-header'),'[role=columnheader]').slice(-3),['耗时','状态','报告']);
    const buttons = '.request-items .request-report button';
    assert.deepEqual(cells(ui.query('.request-items'),'.request-report button'),['10 项','15 项','3 项']);
    assert.equal(ui.window.getComputedStyle(ui.query('.request-items .request-report')).position,'sticky');
    ui.click(buttons);
    ui.click(buttons,true);
    assert.equal(ui.window.selectedIndex,-1);
    assert.equal(ui.query('.main-layout.has-inspector'),null);
    const dialog = ui.query('.audit-dialog[open]');
    assert.ok(dialog);
    assert.match(dialog.textContent,/Create order/);
    assert.match(dialog.textContent,/Demo.*1\.0/);
    assert.deepEqual(cells(dialog,'.audit-stats strong'),['7','2','1','1','1','5']);
    assert.equal(dialog.querySelectorAll('.audit-issue').length,10);
    assert.match(dialog.textContent,/amount/);
    assert.deepEqual(cells(dialog,'.todo-table th'),['名称','位置','值','预期值','归属','审计结果']);
    assert.deepEqual(cells(dialog,'.todo-row .todo-name'),[
        'tag','X-Label','order.amount','order.draw','order.date','路径','Host','order','order.amount.unitPrice','order.amount.quantity'
    ]);
    assert.deepEqual(cells(dialog,'.todo-row .todo-location'),[
        '参数 [1]','请求头 [2]','请求体','请求体','请求体','URL','请求头 [0]','请求体','请求体','请求体'
    ]);
    assert.equal(dialog.querySelector('.report-number').textContent,'#1');
    assert.equal(dialog.querySelector('.todo-detail:not([hidden])'),null);
    assert.doesNotMatch(dialog.textContent,/没有独立证据|\/_audit\/postData/);
    ui.click('.audit-dialog .audit-issue[data-status=unauditable] .todo-toggle');
    assert.match(dialog.textContent,/没有独立证据/);
    ui.click('.audit-dialog .audit-close');
    assert.equal(ui.query('.audit-dialog[open]'),null);
    ui.click('.request-items [index="1"] .request-report button');
    assert.equal(ui.query('.todo-count').textContent,'15');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-stats strong'),['0','0','0','0','0','14']);
    assert.deepEqual(cells(ui.query('.todo-filter'),'option'),['全部状态','未审计 (1)','审计缺失 (14)']);
    ui.click('.todo-toggle');
    assert.match(ui.query('.audit-dialog').textContent,/尚未配置重试请求的规则/);
    ui.click('.audit-close');
    ui.click('.request-items [index="2"] .request-report button');
    assert.equal(ui.query('.todo-count').textContent,'3');
    ui.click('.todo-toggle');
    assert.match(ui.query('.todo-detail').textContent,/example.test.*url.host/);
    assert.doesNotMatch(ui.query('.todo-detail').textContent,/引用路径|undefined/);
    ui.click('.audit-close');
    const local = sample();
    delete local._audit;
    ui.window.loadHAR(JSON.stringify({log:local}));
    ui.click('.request-items [index="1"] .request-report button');
    assert.equal(ui.query('.audit-dialog .audit-stats, .todo-filter, .todo-search, .todo-table'),null);
    assert.equal(ui.query('.todo-count').textContent,'1');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-issue .audit-verdict'),['未审计']);
    assert.match(ui.query('.audit-dialog').textContent,/尚未配置重试请求的规则/);
    ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(ui.query('.audit-dialog[open]'),null);
    ui.window.loadHAR(JSON.stringify({log:{entries:[entry()]}}));
    assert.equal(ui.query('.request-report, .request-report-header'),null);
});

test('request report maximizes and restores without losing the search or expanded comparison', async t => {
    const ui = await showLog(t);
    ui.click('.audit-report-button');
    const input = ui.query('.todo-search input');
    input.value = 'amount';
    input.dispatchEvent(new ui.window.Event('input'));
    ui.click('.audit-issue:not([hidden]) .todo-toggle');
    const dialog = ui.query('.audit-dialog');
    const maximize = '.audit-dialog button[aria-label="最大化报告"]';
    const restore = '.audit-dialog button[aria-label="还原报告"]';
    ui.click(maximize);
    assert.equal(ui.query(restore).getAttribute('aria-pressed'), 'true');
    assert.equal(ui.query('.todo-count').textContent, '4 / 10');
    ui.click(restore);
    assert.equal(ui.query(maximize).getAttribute('aria-pressed'), 'false');
    assert.equal(ui.query('.todo-search input').value, 'amount');
    assert.deepEqual(cells(dialog, '.todo-detail:not([hidden]) .todo-comparison dd'), ['90','100']);
    ui.click('.audit-dialog-header h2', true);
    assert.ok(ui.query(restore));
    ui.click(restore, true);
    assert.ok(ui.query(restore), 'button events must not double as title bar actions');
    ui.click('.audit-close');
    assert.equal(ui.query('.audit-dialog'), null);
});

function reportPointer(ui, target, type, x, y, options) {
    target.dispatchEvent(new ui.window.MouseEvent(type, {
        bubbles:true, cancelable:true, clientX:x, clientY:y, ...options
    }));
}

test('request report moves by its title, stays in the editor and stops moving on release', async t => {
    const ui = await showLog(t);
    ui.click('.audit-report-button');
    const dialog = ui.query('.audit-dialog');
    const title = ui.query('.audit-dialog-header h2');
    const win = ui.window;
    // jsdom has no layout. Supply the original, centered dialog rectangle.
    dialog.getBoundingClientRect = () => new win.DOMRect(112, 60, 800, 500);
    const position = () => [dialog.style.left, dialog.style.top];
    reportPointer(ui, title, 'pointerdown', 180, 86);
    reportPointer(ui, win, 'pointermove', 225, 129);
    assert.deepEqual(position(), ['157px', '103px']);
    reportPointer(ui, win, 'pointermove', 1200, 900);
    assert.deepEqual(position(), ['224px', '268px']);
    reportPointer(ui, win, 'pointermove', 0, 0);
    assert.deepEqual(position(), ['0px', '0px']);
    reportPointer(ui, win, 'pointerup', 0, 0);
    reportPointer(ui, win, 'pointermove', 230, 100);
    assert.deepEqual(position(), ['0px', '0px']);
    for (const control of ['.audit-close .codicon', '.audit-maximize', '.todo-search input']) {
        reportPointer(ui, ui.query(control), 'pointerdown', 150, 22);
        reportPointer(ui, win, 'pointermove', 210, 80);
        reportPointer(ui, win, 'pointerup', 210, 80);
        assert.deepEqual(position(), ['0px', '0px']);
    }
});

test('request report resizes from both corners and edges, restores its size and fits a split editor', async t => {
    const ui = await showLog(t);
    ui.click('.audit-report-button');
    const win = ui.window;
    const dialog = ui.query('.audit-dialog');
    const bounds = () => ['left','top','width','height'].map(key => parseFloat(dialog.style[key]));
    dialog.getBoundingClientRect = () => new win.DOMRect(100, 80, 700, 480);
    function resize(edge, dx, dy) {
        const grip = dialog.querySelector('[data-edge="' + edge + '"]');
        assert.ok(grip, edge + ' resize grip');
        reportPointer(ui, grip, 'pointerdown', 100, 80);
        reportPointer(ui, win, 'pointermove', 100 + dx, 80 + dy);
        reportPointer(ui, win, 'pointerup', 100 + dx, 80 + dy);
    }
    resize('nw', -50, -60);
    assert.deepEqual(bounds(), [50, 20, 750, 540]);
    dialog.getBoundingClientRect = () => new win.DOMRect(...bounds());
    resize('e', 120, 60);
    assert.deepEqual(bounds(), [50, 20, 870, 540]);
    resize('se', -300, -130);
    assert.deepEqual(bounds(), [50, 20, 570, 410]);
    ui.click('.audit-maximize');
    ui.click('.audit-maximize');
    assert.deepEqual(bounds(), [50, 20, 570, 410]);
    win.innerWidth = 380;
    win.innerHeight = 205;
    win.dispatchEvent(new win.Event('resize'));
    assert.deepEqual(bounds(), [0, 0, 380, 205]);
    win.innerWidth = 1200;
    win.innerHeight = 800;
    win.dispatchEvent(new win.Event('resize'));
    assert.deepEqual(bounds(), [50, 20, 570, 410]);
    resize('sw', -500, 900);
    assert.deepEqual(bounds(), [0, 20, 620, 780]);
});

test('request report keeps the window controls outside scrolling content and reveals a new search result', async t => {
    const ui = await showLog(t);
    ui.click('.request-items [index="1"] .audit-report-button');
    const content = ui.query('.audit-dialog [role=region][aria-label="报告内容"]');
    const list = ui.query('.todo-scroll');
    assert.ok(content && content.contains(list));
    assert.equal(content.contains(ui.query('.audit-close')), false);
    assert.equal(content.contains(ui.query('.audit-maximize')), false);
    assert.equal(content.tabIndex, 0);
    assert.equal(list.tabIndex, 0);
    // Short windows scroll the report, tall windows scroll the list itself.
    Object.defineProperty(ui.query('.report-todos'), 'offsetTop', {value:145});
    content.scrollTop = 540;
    list.scrollTop = 300;
    const input = ui.query('.todo-search input');
    input.value = 'host';
    input.dispatchEvent(new ui.window.Event('input'));
    assert.equal(content.scrollTop, 145);
    assert.equal(list.scrollTop, 0);
    assert.ok(ui.query('.audit-issue:not([hidden])'));
});

test('request report keeps the last todo in view when switching between body and list scrolling', async t => {
    const ui = await showLog(t);
    ui.click('.request-items [index="1"] .audit-report-button');
    const win = ui.window;
    const dialog = ui.query('.audit-dialog');
    const content = ui.query('.report-content');
    const list = ui.query('.todo-scroll');
    const grip = dialog.querySelector('[data-edge=s]');
    dialog.getBoundingClientRect = () => new win.DOMRect(50, 30, 880, 650);
    Object.defineProperties(list, {scrollHeight:{value:620}, clientHeight:{value:420}});
    Object.defineProperties(content, {scrollHeight:{value:850}, clientHeight:{value:300}});
    list.scrollTop = 200;
    reportPointer(ui, grip, 'pointerdown', 300, 680);
    reportPointer(ui, win, 'pointermove', 300, 370);
    reportPointer(ui, win, 'pointerup', 300, 370);
    assert.equal(content.scrollTop, 550);
    list.scrollTop = 0;
    ui.click('.audit-maximize');
    assert.equal(list.scrollTop, 200);
    content.scrollTop = 0;
    ui.click('.audit-maximize');
    assert.equal(content.scrollTop, 550);
});

test('reports distinguish an analyzed child from a captured field at the same path and pointer', async t => {
    const make = (id, value) => {
        const item = entry(JSON.stringify({payload:value}));
        item.request._audit = {id, name:'Read', postData:[{
            name:'payload', children:[{name:'code', value:17, expected:19, status:'failed'}]
        }]};
        return item;
    };
    const pointer = '/_audit/postData/0/children/0';
    const log = {entries:[make('derived','A17'), make('captured',{code:17})], _audit:{
        id:'demo', name:'Demo', version:'1.0', producer:{name:'Test'},
        summary:{requests:2,passed:0,failed:2,unaudited:0,unauditable:0,errors:0},
        failed:[{requestId:'derived',pointer},{requestId:'captured',pointer}], unaudited:[], unauditable:[], errors:[]
    }};
    const ui = await showLog(t, log);
    const marked = '[aria-description="审计解析的子字段"]';
    for (const index of [0,1]) {
        ui.click('.request-items [index="' + index + '"] .audit-report-button');
        const dialog = ui.query('.audit-dialog');
        assert.deepEqual(cells(dialog,'.todo-row' + marked + ' .todo-name'), index ? [] : ['payload.code']);
        ui.click('.todo-toggle');
        assert.equal(!!ui.query('.todo-row' + marked), index === 0);
        assert.deepEqual(cells(dialog, '.todo-comparison dd'), ['17','19']);
        ui.click('.audit-close');
    }
    const page = await openSide(t,ui,'audit');
    const panel = page.query('.file-report');
    assert.equal(panel.querySelector('.audit-warnings'),null);
    page.click('[data-issue-filter="failed"]');
    assert.deepEqual(cells(panel, '.audit-issue:not([hidden]) .issue-path'), ['body.payload.code','body.payload.code']);
    assert.deepEqual(cells(panel, '.issue-row' + marked + ' .issue-id'), ['#1']);
    assert.equal(panel.querySelector('.field-summary [data-status="failed"] strong').textContent, '2');
    page.click('[data-report-mode="raw"]');
    assert.deepEqual(JSON.parse(page.query('.report-raw pre').textContent),log._audit);
});

test('local fields alone can open their report without displaying either file button', async t => {
    const row = entry();
    row.request.headers.push({name:'Cookie', value:'a=1', _audit:{children:[{name:'a',value:'1',status:'failed'}]}});
    row._app = {name:'Test', package:'example.app'};
    const ui = await showLog(t,{entries:[row]});
    assert.equal(ui.query('[data-audit-panel]:not([hidden])'),null);
    ui.click('.request-items .request-report button');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-stats strong'),['0','1','0','0','0']);
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.todo-table th'),['名称','位置','值','审计结果']);
    assert.equal(ui.query('.todo-row .todo-name').textContent,'Cookie.a');
    ui.click('.todo-row .todo-name');
    assert.match(ui.query('.audit-dialog').textContent,/headers\/0\/_audit\/children\/0/);
});

test('request report combines status and local search without resetting open details or changing the HAR filter', async t => {
    const ui = await showLog(t);
    ui.click('.audit-report-button');
    const dialog = ui.query('.audit-dialog');
    const filter = ui.query('.todo-filter');
    const input = ui.query('.todo-search input');
    const names = () => cells(dialog, '.audit-issue:not([hidden]) .todo-name');
    const search = text => {
        input.value = text;
        input.dispatchEvent(new ui.window.Event('input',{bubbles:true}));
    };
    assert.deepEqual(cells(filter, 'option'), ['全部状态','未通过 (2)','未审计 (1)','无法审计 (1)','审计异常 (1)','审计缺失 (5)']);
    filter.value = 'missing';
    filter.dispatchEvent(new ui.window.Event('change'));
    assert.deepEqual(names(),['路径','Host','order','order.amount.unitPrice','order.amount.quantity']);
    filter.value = 'failed';
    filter.dispatchEvent(new ui.window.Event('change'));
    assert.deepEqual(names(),['tag','order.amount']);
    assert.equal(ui.query('.todo-count').textContent,'2 / 10');
    search('复合字段');
    assert.deepEqual(names(),['order.amount']);
    const toggle = ui.query('.audit-issue:not([hidden]) .todo-toggle');
    const details = ui.window.document.getElementById(toggle.getAttribute('aria-controls'));
    assert.equal(details.querySelector('.audit-fragment'), null);
    toggle.click();
    assert.equal(toggle.getAttribute('aria-expanded'),'true');
    assert.deepEqual(cells(details, '.todo-comparison dd'),['90','100']);
    assert.match(details.textContent, /单价 50，数量 2/);
    const algorithm = richRoot(details).querySelector('button');
    assert.equal(algorithm.textContent,'单价 × 数量');
    search('X-Label');
    assert.equal(ui.query('.todo-empty').hidden,false);
    assert.equal(ui.query('.todo-count').textContent,'0 / 10');
    search('SALE');
    assert.deepEqual(names(),['tag']);
    search('  参数  ');
    assert.deepEqual(names(),['tag']);
    search('body.order.amount');
    assert.deepEqual(names(),['order.amount']);
    assert.equal(details.hidden,false);
    assert.equal(richRoot(details).querySelector('button'),algorithm);
    toggle.click();
    assert.equal(details.hidden,true);
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    assert.equal(ui.query('.search').value,'');
    assert.deepEqual(Array.from(ui.window.visibleIndicies),[0,1,2]);
    ui.click('.audit-close');
    ui.click('.audit-report-button');
    assert.equal(ui.query('.todo-search input').value,'');
    assert.equal(ui.query('.todo-filter').value,'');
    assert.equal(ui.query('.todo-count').textContent,'10');
});

test('request report keeps duplicate positions, typed values and whole-request outcomes distinct', async t => {
    const item = platformEntry('one','Demo');
    const audit = item.request._audit;
    audit.status = 'unaudited';
    audit.information = '本次请求尚未审计';
    audit.url = {host:{status:'failed'},path:{status:'failed'}};
    for (const pairs of [item.request.queryString, item.request.headers]) {
        pairs.push({name:'same',value:'0'}, ...[0,false].map(expected => ({
            name:'same', value:'0', _audit:{status:'failed',expected}
        })));
    }
    const ui = await showLog(t,{entries:[item]});
    ui.click('.audit-report-button');
    const dialog = ui.query('.audit-dialog');
    assert.deepEqual(cells(dialog,'.audit-stats strong'), ['0','6','0','0','0']);
    assert.equal(ui.query('.todo-count').textContent,'7');
    assert.deepEqual(cells(dialog,'.todo-name > span'),['整条请求','主机','路径','same','same','same','same']);
    assert.equal(ui.query('.todo-row').cells.length,2,'the request verdict has no field value cells');
    assert.deepEqual(cells(dialog,'.todo-row .todo-location'),['URL','URL','参数 [1]','参数 [2]','请求头 [1]','请求头 [2]']);
    assert.deepEqual(cells(dialog,'.todo-value > span'),['example.test','/api','"0"','"0"','"0"','"0"']);
    assert.deepEqual(cells(dialog,'.todo-expected > span'),['—','—','0','false','0','false']);
    ui.click('.todo-toggle');
    assert.match(ui.query('.todo-detail').textContent,/本次请求尚未审计/);
    ui.click('.audit-issue:last-child .todo-toggle');
    assert.match(dialog.textContent,/headers\[2\]\.same.*\/headers\/2\/_audit/);
    ui.window.loadHAR(JSON.stringify({log:{entries:[entry()]}}));
    assert.equal(ui.query('.audit-dialog'),null);
});

test('one status keeps search available for many todos, with lazy isolated notes and no false pass on empty data', async t => {
    const item = platformEntry('many','Demo');
    item.request._audit.postData = Array.from({ length:193 }, (_,i) => ({
        name:'part.' + i, status:'unaudited', value:i === 192 ? 'z'.repeat(5000) + 'tail' : null,
        expected:i === 192 ? '' : null,
        information:'<b>{{field.name}}</b><script>window.bad=1</script><img src="https://bad.test/" onerror="window.bad=1">'
    }));
    const ui = await showLog(t,{entries:[item]});
    ui.click('.audit-report-button');
    assert.equal(ui.query('.todo-filter, .todo-detail .audit-fragment'),null);
    const input = ui.query('.todo-search input');
    input.value = 'tail';
    input.dispatchEvent(new ui.window.Event('input'));
    assert.equal(ui.query('.todo-count').textContent,'1 / 193');
    ui.click('.audit-issue:not([hidden]) .todo-row');
    const details = ui.query('.todo-detail:not([hidden])');
    assert.deepEqual(cells(details,'.todo-comparison dd'),['z'.repeat(5000) + 'tail','""']);
    assert.equal(richRoot(details).querySelector('b').textContent,'part.192');
    assert.equal(richRoot(details).querySelector('img,script'),null);
    assert.equal(ui.window.bad,undefined);
    assert.equal(ui.window.document.querySelectorAll('.todo-detail .audit-fragment').length,1);
    const completed = platformEntry('ok','Demo');
    completed.request._audit.postData = [{name:'ok',status:'passed'}];
    ui.window.loadHAR(JSON.stringify({log:{entries:[completed,platformEntry('empty','Demo')]}}));
    for (const index of [0,1]) {
        ui.click('.request-items [index="' + index + '"] .audit-report-button');
        assert.equal(ui.query('.todo-empty').textContent,'暂无待办');
        assert.equal(ui.query('.todo-filter, .todo-search, .todo-table, .audit-meta .audit-verdict'),null);
        assert.equal(ui.query('.audit-dialog .audit-stats strong')?.textContent, index ? undefined : '1');
        ui.click('.audit-close');
    }
});


async function openSide(t, ui, kind) {
    ui.click('[data-audit-panel="' + kind + '"]');
    await Promise.all(ui.pending);
    return openDOM(t, ui.host.panels.at(-1));
}

test('toolbar labels appear inside the WebView, stay within its edges and dismiss without changing search state', async t => {
    const ui = await showLog(t);
    const win = ui.window;
    const hint = ui.query('.toolbar [role="tooltip"]');
    assert.ok(hint?.hidden);
    const enter = button => button.dispatchEvent(new win.MouseEvent('pointerenter'));
    const leave = button => button.dispatchEvent(new win.MouseEvent('pointerleave'));
    const settle = () => new Promise(resolve => win.setTimeout(resolve,350));
    Object.defineProperty(hint, 'offsetWidth', { value:84 });
    const cases = [
        ['[data-audit-panel="context"]','上下文',0],
        ['[data-audit-panel="audit"]','审计',win.innerWidth-32],
        ['.case-sensitive','区分大小写',520],
        ['.clear-search','清除搜索',552]
    ];
    for (const [selector,text,left] of cases) {
        const button = ui.query(selector);
        assert.equal(button.hasAttribute('title'),false);
        button.getBoundingClientRect = () => ({left,width:32,top:8,bottom:40});
        enter(button);
        assert.equal(hint.hidden,true);
        await settle();
        assert.equal(hint.hidden,false);
        assert.equal(hint.textContent,text);
        const x = parseFloat(hint.style.left);
        assert.ok(x >= 0 && x + hint.offsetWidth <= win.innerWidth);
        assert.ok(parseFloat(hint.style.top) >= 40);
        leave(button);
        assert.equal(hint.hidden,true);
    }
    const aa = ui.query('.case-sensitive');
    enter(aa);
    leave(aa);
    await settle();
    assert.equal(hint.hidden,true);
    aa.focus();
    assert.equal(hint.textContent,'区分大小写');
    assert.equal(hint.hidden,false);
    aa.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(hint.hidden,true);
    assert.equal(aa.getAttribute('aria-pressed'),'false');
    enter(aa);
    await settle();
    ui.click('.case-sensitive');
    assert.equal(hint.hidden,true);
    assert.equal(aa.getAttribute('aria-pressed'),'true');
    enter(ui.query('[data-audit-panel="context"]'));
    await settle();
    ui.window.loadHAR(JSON.stringify({log:{entries:[entry()]}}));
    assert.equal(hint.hidden,true);
    assert.equal(win.document.querySelectorAll('.toolbar [role="tooltip"]').length,1);
});

test('context opens on the left, audit on the right, each side is reused and the original report is retained', async t => {
    const ui = await showLog(t);
    const bar = ui.query('.toolbar-controls');
    for (const [button,name,icon] of [[bar.firstElementChild,'上下文','symbol-variable'],[bar.lastElementChild,'审计','checklist']]) {
        assert.equal(button.textContent.trim(),'');
        assert.equal(button.getAttribute('aria-label'),name);
        assert.ok(button.querySelector('.codicon-' + icon + '[aria-hidden="true"]'));
    }
    const left = await openSide(t, ui, 'context');
    assert.deepEqual(ui.host.commands,['workbench.action.newGroupLeft']);
    assert.equal(ui.host.panels.at(-1).title, 'fixture.har - [上下文]');
    assert.match(left.query('.audit-context').textContent,/app.*currency.*CNY.*order.*unitPrice.*50/s);
    assert.equal(left.query('.audit-context details').open,true);
    ui.click('[data-audit-panel="context"]');
    await Promise.all(ui.pending);
    assert.equal(ui.host.panels.length,2);
    assert.ok(ui.host.panels[1].revealed);
    const right = await openSide(t,ui,'audit');
    assert.deepEqual(ui.host.commands,['workbench.action.newGroupLeft','workbench.action.newGroupRight']);
    assert.equal(ui.host.panels.at(-1).title, 'fixture.har - [审计]');
    assert.deepEqual(cells(right.query('.audit-panel'), '.audit-tabs > [role=tab]'),['报告','脚本']);
    const report = right.query('.file-report');
    assert.match(report.textContent,/订单请求审计/);
    assert.equal(report.querySelectorAll('.audit-issue').length,28);
    assert.equal(report.querySelector('.audit-warnings'),null);
    assert.deepEqual(cells(report,'.field-summary .audit-stats strong'),['7','2','1','1','1','22']);
    assert.equal(report.querySelector('.audit-original'),null);
    right.click('[data-report-mode="raw"]');
    assert.deepEqual(JSON.parse(report.querySelector('.report-raw pre').textContent),sample()._audit);
    right.click('.audit-tabs > [role=tab]:last-child');
    assert.equal(report.hidden,true);
    assert.equal(right.query('.audit-scripts').hidden,false);
    assert.equal(right.query('.audit-scripts pre').textContent,sample()._script[0].source);
    ui.host.panels.at(-1).dispose();
    ui.click('[data-audit-panel="audit"]');
    await Promise.all(ui.pending);
    assert.equal(ui.host.panels.length,4);
    await ui.host.main.webview.handler({action:'openAuditPanel',panel:'anything',auditLog:'{}'});
    assert.equal(ui.host.panels.length,4);
});

test('the HAR tab label is preferred over the basename and other open tabs', async () => {
    const host = createHost();
    const uri = {toString:()=>'https://har.test/fixture.har'};
    host.window.tabGroups = {all:[{tabs:[
        {label:'Other',input:{viewType:'harcat.editor',uri:{toString:()=>'https://har.test/other.har'}}},
        {label:'Text',input:{uri}},
        {label:'支付流程 · Android',input:{viewType:'harcat.editor',uri}}
    ]}]};
    for (const panel of ['context','audit']) {
        await host.main.webview.handler({action:'openAuditPanel',panel,auditLog:JSON.stringify(sample())});
    }
    assert.deepEqual(host.panels.slice(1).map(p=>p.title),['支付流程 · Android - [上下文]','支付流程 · Android - [审计]']);
    assert.deepEqual(host.panels.slice(1).map(p=>p.type),['harcat.context','harcat.audit']);
});

test('single file features open directly, with no unused sub-tabs, and partial or unknown reports cannot break HAR browsing', async t => {
    const log = sample();
    const ui = await showLog(t, { entries:[entry()], _script:log._script });
    assert.equal(ui.query('[data-audit-panel="context"]').hidden,true);
    const scripts = await openSide(t,ui,'audit');
    assert.equal(scripts.query('.audit-tabs'),null);
    assert.equal(scripts.query('.report-modes'),null);
    assert.deepEqual(cells(scripts.query('.audit-scripts'), '[role=tab]'), ['total']);
    ui.host.panels.at(-1).dispose();
    delete log._script;
    log._audit.summary.passed = 644;
    log._audit.failed[0].pointer = '/queryString/77/_audit';
    ui.window.loadHAR(JSON.stringify({log}));
    const report = await openSide(t,ui,'audit');
    assert.equal(report.query('[role=tab]'),null);
    assert.match(report.query('.audit-warnings').textContent,/644.*7.*77/s);
    report.click('[data-report-mode="raw"]');
    assert.match(report.query('.report-raw pre').textContent,/644/);
    ui.host.panels.at(-1).dispose();
    log._audit.version = '8.1';
    ui.window.loadHAR(JSON.stringify({log}));
    assert.equal(ui.query('.request-report-header'),null);
    ui.click('.request-items [index="0"]',true);
    assert.equal(ui.query('.audit-table, [data-body-mode="audit"]'),null);
    ui.click('.request-panel .tab[name="请求体"]');
    assert.match(ui.query('.request-panel .har-body-viewer').textContent,/amount/);
    const unsupported = await openSide(t,ui,'audit');
    assert.match(unsupported.query('.audit-warnings').textContent,/不支持.*8\.1/);
    assert.equal(unsupported.query('[data-report-mode="visual"]').disabled,true);
    assert.equal(unsupported.query('[data-report-mode="raw"]').getAttribute('aria-pressed'),'true');
    assert.equal(unsupported.query('.report-raw').hidden,false);
    assert.deepEqual(JSON.parse(unsupported.query('.report-raw pre').textContent),log._audit);
    ui.window.loadHAR(JSON.stringify({log:{entries:[],_context:[]}}));
    assert.equal(ui.query('[data-audit-panel="context"]').hidden,false);
    assert.equal(ui.query('[data-audit-panel="audit"]').hidden,true);
});


test('large numeric identifiers stay exact in the field tree, detached body and context, distinct from JSON strings', async t => {
    const log = sample(), id = '9223372036854775807';
    log._context[0].value = { id:'LARGE', nested:{decimal:'DECIMAL'}, code:id, literal:'<b>keep</b>' };
    log.entries[0].request._audit.postData = [undefined,null,'',false,0,'0','LARGE',id,'DECIMAL'].map((value,i) => ({name:'field' + i,value}));
    log.entries[0].request.postData.text = '{"field1":null,"field2":"","field3":false,"field4":0,"field5":"0","field6":' + id +
        ',"field7":"' + id + '","field8":1.123456789012345678901}';
    const host = createHost(), ui = {...await openDOM(t,host.main),host};
    ui.window.loadHAR(JSON.stringify({log}).replaceAll('"LARGE"',id).replaceAll('"DECIMAL"','1.123456789012345678901'));
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="请求体"]');
    ui.click('.request-panel [data-body-mode="audit"]');
    const values = ['null','""','false','0','"0"',id,'"' + id + '"','1.123456789012345678901'];
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'td:nth-child(2)'),values);
    ui.click('.request-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const body = await openDOM(t,host.panels.at(-1));
    assert.deepEqual(cells(body.query('#body-editor'),'td:nth-child(2)'),values);
    const left = await openSide(t,ui,'context');
    assert.deepEqual(cells(left.query('.audit-context'),'.context-row code').slice(0,4),[id,values.at(-1),values.at(-2),'"<b>keep</b>"']);
    assert.equal(left.query('.audit-context b'),null);
});

function richRoot(cell) {
    const host = cell.querySelector('.audit-fragment');
    assert.ok(host?.shadowRoot, 'HTML rendered into a local shadow root');
    return host.shadowRoot;
}
function auditedBody(ui) {
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="请求体"]');
    ui.click('.request-panel [data-body-mode="audit"]');
    return ui.query('.request-panel .page.show .audit-table');
}

test('value and expected previews show literal text in the Inspector and detached tables', async t => {
    const actual = '<strong>{{field.name}}</strong>\n' + '明细 '.repeat(90) + '末尾';
    const expected = '<input value="25"> & {{field.value}}\n<script>window.bad=1</script>';
    const item = entry(JSON.stringify({disk:actual,zero:0,absent:null}));
    item.request._audit = {id:'one',name:'Read',postData:[
        {name:'disk',expected}, {name:'zero',expected:false}
    ]};
    const ui = await showLog(t,{entries:[item]});
    const table = auditedBody(ui);
    async function preview(view,cell,label,text) {
        cell.dispatchEvent(new view.window.MouseEvent('mouseover',{bubbles:true}));
        await new Promise(resolve => setTimeout(resolve,320));
        const popup = view.query('.audit-hover');
        if (text === undefined) return assert.equal(popup,null);
        assert.ok(popup,label);
        assert.equal(popup.getAttribute('aria-label'),label);
        assert.equal(popup.textContent,text);
        assert.equal(popup.childElementCount,0);
        assert.equal(view.window.bad,undefined);
        view.window.document.dispatchEvent(new view.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        assert.equal(view.query('.audit-hover'),null);
    }
    const rows = table.tBodies[0].rows;
    await preview(ui,rows[0].cells[1],'值',actual);
    await preview(ui,rows[0].cells[2],'预期值',expected);
    await preview(ui,rows[1].cells[1],'值','0');
    await preview(ui,rows[1].cells[2],'预期值','false');
    await preview(ui,rows[2].cells[1],'值','null');
    await preview(ui,rows[2].cells[2],'预期值',undefined);
    ui.click('.request-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const body = await openDOM(t,ui.host.panels.at(-1));
    const cells = body.query('.audit-table').tBodies[0].rows[0].cells;
    await preview(body,cells[1],'值',actual);
    await preview(body,cells[2],'预期值',expected);
});

test('request report previews are literal, keep the report open on Escape and preserve row clicks', async t => {
    const log = sample();
    const tag = log.entries[0].request.queryString[1];
    tag.value = '<b>actual</b>';
    tag._audit.expected = '<input value="expected"> {{field.value}}';
    const ui = await showLog(t,log);
    ui.click('.audit-report-button');
    const dialog = ui.query('.audit-dialog');
    const row = dialog.querySelector('.todo-row');
    const escape = () => ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown',{
        key:'Escape',bubbles:true,cancelable:true
    }));
    for (const [col,expected] of [['value',tag.value],['expected',tag._audit.expected]]) {
        const cell = row.querySelector('.todo-' + col);
        cell.dispatchEvent(new ui.window.MouseEvent('mouseover',{bubbles:true}));
        await new Promise(resolve => setTimeout(resolve,320));
        const popup = dialog.querySelector('.audit-hover');
        assert.ok(popup);
        assert.equal(popup.textContent,expected);
        assert.equal(popup.childElementCount,0);
        assert.equal(row.querySelector('.todo-toggle').getAttribute('aria-expanded'),'false');
        if (col === 'value') escape();
        else cell.click();
        assert.equal(dialog.querySelector('.audit-hover'),null);
        assert.equal(dialog.open,true);
    }
    assert.deepEqual(cells(dialog,'.todo-comparison dd'),[tag.value,tag._audit.expected]);
    escape();
    assert.equal(ui.query('.audit-dialog'),null);
});

test('the four audit notes have a hoverable preview of rendered content, including in detached bodies', async t => {
    const log = sample();
    const amount = log.entries[0].request._audit.postData[0].children[2];
    amount.description = '<style>strong{color:teal}</style><strong>{{field.name}}</strong>' +
        '<img src="https://external.invalid"><script>window.bad = 1</script>';
    amount.information = '核对金额\n'.repeat(70) + '最后一行 {{field.value}}';
    const ui = await showLog(t,log);
    const row = auditedBody(ui).tBodies[0].rows[3];
    const hover = (view, el) => el.dispatchEvent(new view.window.MouseEvent('mouseover', { bubbles:true }));
    const leave = (view, el) => el.dispatchEvent(new view.window.MouseEvent('mouseout', { bubbles:true }));
    const wait = () => new Promise(resolve => setTimeout(resolve, 350));
    const preview = () => ui.query('.audit-hover');
    hover(ui,row.cells[3]);
    await wait();
    assert.equal(preview(),null);
    hover(ui,row.cells[4]);
    await wait();
    const popup = preview();
    assert.ok(popup);
    const root = richRoot(popup);
    assert.equal(root.querySelector('strong').textContent,'amount');
    assert.match(root.querySelector('style').textContent,/color:teal/);
    assert.equal(root.querySelector('script,img'),null);
    assert.equal(ui.window.bad,undefined);
    leave(ui,row.cells[4]);
    hover(ui,popup);
    await wait();
    assert.equal(preview(),popup);
    leave(ui,popup);
    await wait();
    assert.equal(preview(),null);
    hover(ui,row.cells[5]);
    await wait();
    assert.match(preview().textContent,/单价 50，数量 2/);
    ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(preview(),null);
    hover(ui,row.cells[6]);
    await wait();
    assert.equal(richRoot(preview()).querySelector('button').textContent,'单价 × 数量');
    assert.equal(ui.window.blobResources.size,0);
    leave(ui,row.cells[6]);
    hover(ui,row.cells[7]);
    await wait();
    assert.match(preview().textContent,/最后一行 90/);
    row.closest('.audit-viewport').dispatchEvent(new ui.window.Event('scroll'));
    assert.equal(preview(),null);
    ui.click('.request-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const body = await openDOM(t,ui.host.panels.at(-1));
    const otherRow = body.query('.audit-table').tBodies[0].rows[3];
    hover(body,otherRow.cells[4]);
    await wait();
    assert.equal(richRoot(body.query('.audit-hover')).querySelector('strong').textContent,'amount');
    body.click('[data-body-mode="text"]');
    assert.equal(body.query('.audit-hover'),null);
});

test('HTML controls retain their current state between the inline cell and its preview', async t => {
    const log = sample();
    const amount = log.entries[0].request._audit.postData[0].children[2];
    amount.inputs = '<input value="50"><select><option>USD</option><option>CNY</option></select><input type="checkbox">';
    const ui = await showLog(t,log);
    const cell = auditedBody(ui).tBodies[0].rows[3].cells[5];
    const original = richRoot(cell);
    original.querySelector('select').selectedIndex = 1;
    cell.dispatchEvent(new ui.window.MouseEvent('mouseover',{bubbles:true}));
    await new Promise(resolve => setTimeout(resolve,350));
    const mirror = richRoot(ui.query('.audit-hover'));
    assert.equal(mirror.querySelector('select').value,'CNY');
    const input = mirror.querySelector('input');
    input.value = '60';
    input.dispatchEvent(new ui.window.Event('input',{bubbles:true}));
    assert.equal(original.querySelector('input').value,'60');
    original.querySelector('input[type=checkbox]').click();
    assert.ok(mirror.querySelector('input[type=checkbox]').checked);
    ui.click('.request-items [index="1"]');
    assert.equal(ui.query('.audit-hover'),null);
    input.value = '90';
    input.dispatchEvent(new ui.window.Event('input',{bubbles:true}));
    assert.equal(original.querySelector('input').value,'60');
    assert.equal(ui.window.blobResources.size,0);
});

test('rich cells interpolate only read-only paths and keep styles, untrusted values and event code isolated', async t => {
    const log = sample(), req = log.entries[0].request;
    const markup = '<img src="https://external.invalid/pixel" onerror="window.bad=1">';
    log._context[0].value.currency = markup;
    const amount = req._audit.postData[0].children[2];
    amount.description = '<b style="color:teal">{{field.name}} {{field.value}} {{audit.expected}} {{response.status}}</b>';
    amount.information = '<style>body { color:red } i{background:url(https://external.invalid/)}</style>' +
        '<i>{{log.entries[1].request._audit.name}} / {{entry.time}} / {{request.method}}</i>' +
        '<script>window.bad=1</script><iframe srcdoc="test"></iframe><svg onload="window.bad=2"></svg>' +
        '<a href="command:invalid">bad</a><input type="file"><button autofocus onclick="window.bad=1">click</button>';
    req.headers[2]._audit.description = '<em>{{field.name}} / {{field.value}} / {{audit.status}}</em>';
    const ui = await showLog(t,log);
    const table = auditedBody(ui), row = table.tBodies[0].rows[3];
    assert.deepEqual(cells(row, 'td').slice(0,4), ['amount','90','100','复合字段']);
    assert.equal(row.cells[8].textContent, '未通过');
    const currency = richRoot(table.tBodies[0].rows[1].cells[5]);
    assert.equal(currency.querySelector('b').textContent,markup);
    assert.equal(currency.querySelector('img'),null);
    assert.equal(richRoot(row.cells[4]).querySelector('b').textContent,'amount 90 100 200');
    assert.equal(row.cells[5].textContent,'单价 50，数量 2');
    const alg = richRoot(row.cells[6]);
    assert.match(alg.querySelector('style').textContent,/font-weight:\s*bold/);
    assert.equal(alg.querySelector('output').textContent,'');
    const information = richRoot(row.cells[7]);
    assert.equal(information.querySelector('i').textContent,'Retry order / 12 / POST');
    assert.equal(information.querySelector('script,iframe,img,svg,[href],[onclick],[autofocus],[type=file]'),null);
    assert.doesNotMatch(information.querySelector('style')?.textContent || '', /url\(|external/);
    assert.equal(ui.window.bad,undefined);
    assert.equal(ui.messages.length,0);
    ui.click('.request-panel .tab[name="请求头"]');
    const header = ui.query('.request-panel .page.show .audit-table');
    assert.equal(richRoot(header.tBodies[0].rows[2].cells[4]).querySelector('em').textContent,'X-Label / demo / unaudited');
});

test('report and request notes share templates, ignore duplicate bindings and leave raw script source inert', async t => {
    const log = sample();
    log._audit.description = '<strong>{{log.creator.name}} / {{audit.name}}</strong>';
    log._script[0].description = '<em>{{context.order.unitPrice}}</em>';
    log.entries[0].request._audit.description = '<b>{{context.app.currency}} / {{request.method}} / {{audit.name}}</b>';
    log._context.push({name:'app',value:{currency:'ambiguous'}});
    log._script[0].source = '() => { globalThis.intrusion = 1 }';
    const ui = await showLog(t,log);
    ui.click('.request-items .request-report button');
    assert.equal(richRoot(ui.query('.audit-dialog .audit-note')).querySelector('b').textContent,'— / POST / Create order');
    ui.click('.audit-close');
    const right = await openSide(t,ui,'audit');
    assert.match(right.query('.audit-warnings').textContent,/重复.*app/);
    assert.equal(richRoot(right.query('.file-report .audit-note')).querySelector('strong').textContent,'Example HAR writer / 订单请求审计');
    assert.equal(richRoot(right.query('.audit-scripts .audit-note')).querySelector('em').textContent,'50');
    assert.equal(right.window.intrusion,undefined);
});


test('broken extensions cannot disable ordinary browsing or execute handlers for malformed nodes', async t => {
    const log = sample();
    const req = log.entries[0].request;
    const bad = {toString:1};
    req._audit.id = bad;
    req._audit.name = bad;
    req._audit.postData[0].children[2].status = bad;
    req._audit.url.path.children = [null,42];
    req._audit.url.host = 42;
    req.headers[2]._audit = false;
    log._audit.errors.push(null, {requestId:bad,pointer:bad}, {information:'文件级异常'});
    log._script.push(null, {name:'total',source:'async () => 42'});
    log._context = {};
    const ui = await openDOM(t,createHost().main);
    ui.window.Worker = class UnexpectedWorker {};
    ui.window.loadHAR(JSON.stringify({log}));
    assert.match(ui.query('.audit-alert').textContent,/重复.*total/);
    assert.equal(ui.window.reqs.length,3);
    const table = auditedBody(ui);
    assert.equal(richRoot(table.tBodies[0].rows[3].cells[6]).querySelector('button').disabled,true);
    ui.click('.request-panel .tab[name="主机"]');
    assert.deepEqual(cells(ui.query('.request-host'),'th'),labels);
    assert.equal(ui.query('.request-host td:nth-child(2)').textContent,'example.test');
    assert.equal(ui.query('.request-host .audit-verdict').textContent,'审计缺失');
    ui.click('.request-panel .tab[name="原始"]');
    assert.match(ui.window.rawViewers.request.getText(),/amount/);
    ui.click('.request-items [index="0"] .request-report button');
    assert.ok(ui.query('.audit-dialog .audit-warnings'));
    ui.click('.audit-close');
    const search = ui.query('.search');
    search.value = '/health';
    search.dispatchEvent(new ui.window.Event('input',{bubbles:true}));
    assert.deepEqual(Array.from(ui.window.visibleIndicies),[2]);
});

test('invalid field shapes disable only their own interaction, while sibling input still renders', async t => {
    const log = sample();
    const fields = log.entries[0].request._audit.postData[0].children;
    fields[1].algorithm = fields[2].algorithm;
    fields[1].children = 'bad';
    const ui = await showLog(t,log);
    ui.window.Worker = class UnexpectedWorker {};
    const table = auditedBody(ui);
    const buttons = [2,3].map(index => richRoot(table.tBodies[0].rows[index].cells[6]).querySelector('button'));
    assert.ok(buttons[0].disabled);
    assert.equal(buttons[1].disabled,false);
    buttons[1].click();
    assert.equal(ui.window.blobResources.size,0,'a synthetic click cannot start a script');
});

test('an extension deeper than the lossless parser stack falls back to the original HAR browser', async t => {
    const ui = await openDOM(t,createHost().main,[entry()]);
    const deep = '['.repeat(8000) + '0' + ']'.repeat(8000);
    ui.window.loadHAR('{"log":{"entries":' + JSON.stringify([entry()]) + ',"_context":[{"name":"deep","value":' + deep + '}]}}');
    assert.equal(ui.query('.load-error'),null);
    assert.match(ui.query('.audit-alert').textContent,/原始 HAR/);
    assert.ok(ui.query('[data-audit-panel="context"]').disabled);
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="原始"]');
    assert.match(ui.window.rawViewers.request.getText(),/example.test|POST \/api/);
    ui.window.loadHAR('{"log":{"entries":[],"_context":[');
    assert.match(ui.query('.load-error').textContent,/not valid JSON/);
});

test('named script tabs keep independent selection, render scoped notes and show literal inert JavaScript', async t => {
    const log = sample();
    log._script.push(
        { name:'normalize', description:'<b>单价 {{context.order.unitPrice}}</b>', source:'value => value.trim()' },
        { name:'<em>raw</em>', source:'globalThis.ran = true;\nconst s = "</script><img src=x>";' }
    );
    const right = await openSide(t, await showLog(t,log), 'audit');
    const panel = right.query('.audit-scripts');
    const tabs = [...panel.querySelectorAll('[role=tab]')];
    assert.deepEqual(tabs.map(t => t.textContent),log._script.map(s => s.name));
    function selected(index) {
        assert.deepEqual(tabs.map(t => t.tabIndex), tabs.map((_,i) => i === index ? 0 : -1));
        assert.equal(tabs[index].getAttribute('aria-selected'),'true');
        const active = panel.querySelectorAll('[role=tabpanel]:not([hidden])');
        assert.equal(active.length,1);
        assert.equal(active[0].id,tabs[index].getAttribute('aria-controls'));
        assert.equal(active[0].getAttribute('aria-labelledby'),tabs[index].id);
        assert.equal(active[0].querySelector('pre').textContent,log._script[index].source);
        return active[0];
    }
    right.click('.audit-tabs [role=tab]:last-child');
    selected(0);
    const key = k => right.window.document.activeElement.dispatchEvent(new right.window.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
    tabs[0].focus();
    key('ArrowLeft');
    selected(2);
    assert.equal(panel.querySelector('img, script, .script-tabs em'),null);
    assert.equal(right.window.ran,undefined);
    key('Home'); selected(0);
    key('End'); selected(2);
    key('ArrowRight'); selected(0);
    tabs[1].click();
    assert.equal(richRoot(selected(1).querySelector('.audit-note')).querySelector('b').textContent,'单价 50');
    right.click('.audit-tabs [role=tab]:first-child');
    right.click('.audit-tabs [role=tab]:last-child');
    selected(1);
});

test('report modes share the top bar, show only the chosen view and retain filters, details and literal JSON', async t => {
    const log = sample();
    log._audit.description = '<b>示例</b><script>window.injected = true</script>';
    const page = await openSide(t,await showLog(t,log),'audit');
    const bar = page.query('.audit-navigation');
    const modes = bar.querySelector('.report-modes');
    assert.equal(modes.getAttribute('aria-label'),'报告视图模式');
    assert.deepEqual(cells(modes,'button'),['可视报告','原始报告']);
    const [visual,raw] = modes.children;
    const view = page.query('.report-visual'), json = page.query('.report-raw');
    assert.equal(page.query('.file-report .audit-original'),null);
    assert.equal(json.querySelector('pre'),null);
    function active(isRaw) {
        assert.equal(visual.getAttribute('aria-pressed'),String(!isRaw));
        assert.equal(raw.getAttribute('aria-pressed'),String(isRaw));
        assert.equal(view.hidden,isRaw);
        assert.equal(json.hidden,!isRaw);
        assert.equal(modes.hidden,false);
    }
    active(false);
    page.click('[data-issue-filter="failed"]');
    page.click('.issue-toggle');
    view.scrollTop = 100;
    raw.click();
    active(true);
    const source = json.querySelector('pre');
    assert.deepEqual(JSON.parse(source.textContent),log._audit);
    assert.equal(source.querySelector('b,script'),null);
    assert.equal(page.window.injected,undefined);
    page.click('.audit-tabs [role=tab]:last-child');
    assert.equal(modes.hidden,true);
    page.click('.audit-tabs [role=tab]:first-child');
    active(true);
    visual.click();
    active(false);
    assert.equal(view.scrollTop,100);
    assert.equal(view.querySelectorAll('.audit-issue:not([hidden])').length,2);
    assert.equal(view.querySelector('.issue-detail').hidden,false);
    raw.click();
    assert.equal(json.querySelector('pre'),source);
});

test('the report platform and version filter combines with issue status without changing file totals', async t => {
    const log = sample();
    const report = log._audit;
    const add = (id, platform, version) => {
        const item = platformEntry(id, platform, version);
        item.request._audit.status = 'failed';
        report.failed.push({requestId:id});
        log.entries.push(item);
    };
    add('v2', 'Demo', '2.0');
    add('any', 'Demo');
    add('other', 'Other', '3');
    report.summary.requests = log.entries.length;
    const page = await openSide(t,await showLog(t,log),'audit');
    const panel = page.query('.issue-list');
    const ids = () => cells(panel,'.audit-issue:not([hidden]) .issue-id');
    assert.equal(panel.querySelector('.platform-summary').textContent,'全部平台');
    page.click('[data-issue-filter="failed"]');
    page.click('.platform-toggle');
    page.query('.platform-version[value="2.0"]').click();
    assert.deepEqual(ids(), ['#4','#5']);
    assert.equal(page.query('[data-issue-filter="failed"] span').textContent,'2');
    assert.equal(page.query('[data-issue-filter="unaudited"] span').textContent,'1');
    page.query('.platform-choice[value="Other"]').click();
    assert.deepEqual(ids(), ['#4','#5','#6']);
    page.click('[data-report-mode="raw"]');
    assert.deepEqual(JSON.parse(page.query('.report-raw pre').textContent),report);
    page.click('[data-report-mode="visual"]');
    assert.deepEqual(ids(), ['#4','#5','#6']);
    assert.deepEqual(cells(page.query('.request-coverage'),'strong'),['6','5','1']);
    page.click('.platform-toggle');
    page.click('.platform-reset');
    assert.deepEqual(ids(), ['#1','#1','#4','#5','#6']);
    page.query('.platform-choice[value="Other"]').click();
    assert.deepEqual(ids(), ['#6']);
    assert.equal(page.query('[data-issue-filter="unaudited"]').disabled,true);
    page.query('.platform-toggle').dispatchEvent(new page.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(page.query('.platform-menu').hidden,true);
    page.click('[data-issue-filter="missing"]');
    assert.ok(ids().every(id=>id==='#6'));
    page.click('.platform-toggle');
    page.click('.platform-reset');
    page.click('[data-issue-filter="error"]');
    page.click('.platform-toggle');
    page.query('.platform-choice[value="Other"]').click();
    assert.equal(page.query('.issue-empty').hidden,false);
    assert.equal(page.query('.issue-table').hidden,true);
    page.click('[data-issue-filter="all"]');
    assert.equal(page.query('.issue-empty').hidden,true);
    assert.ok(ids().length && ids().every(id=>id==='#6'));
});

test('report separates field verdicts from audit coverage and exposes filtered issue details', async t => {
    const log = sample();
    const page = await openSide(t,await showLog(t,log),'audit');
    const report = page.query('.file-report');
    assert.equal(report.querySelector('h2').textContent,log._audit.name);
    assert.match(report.querySelector('.report-meta').textContent,/audit-example-001.*Example audit writer.*12:00:00.*12:00:03/s);
    assert.deepEqual(cells(report,'h3'),['请求审计','请求统计','字段统计','问题清单']);
    assert.deepEqual(cells(report,'.coverage-label'),['总请求','提供审计','未提供审计']);
    assert.deepEqual(cells(report,'.request-coverage strong'),['3','2','1']);
    assert.deepEqual(cells(report,'.request-summary .audit-stats strong'),['0','0','1','0','0']);
    const rows = () => [...report.querySelectorAll('.audit-issue:not([hidden])')];
    assert.equal(rows().length,28);
    assert.match(rows()[0].textContent,/queryString.*tag/);
    const amount = rows().find(row => row.textContent.includes('body.order.amount'));
    assert.ok(amount);
    assert.match(amount.textContent,/复合字段/);
    assert.match(amount.textContent,/#1/);
    const toggle = amount.querySelector('[aria-expanded]');
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    toggle.click();
    const detail = page.window.document.getElementById(toggle.getAttribute('aria-controls'));
    assert.equal(detail.hidden,false);
    assert.match(detail.textContent,/req-101/);
    assert.match(detail.textContent,/\/_audit\/postData\/0\/children\/2/);
    assert.deepEqual(cells(detail,'.issue-value code'),['90','100']);
    assert.match(detail.textContent,/金额与预期相差 10/);
    for (const [filter,n] of [['failed',2],['unaudited',2],['unauditable',1],['error',1],['missing',22],['all',28]]) {
        const b = report.querySelector('[data-issue-filter="'+filter+'"]');
        b.click();
        assert.equal(b.getAttribute('aria-pressed'),'true');
        assert.equal(rows().length,n);
        assert.ok(rows().every(row=>filter==='all'||row.dataset.status===filter));
    }
    assert.equal(detail.hidden,false);
    assert.equal(report.querySelector('.report-raw pre'),null);
    page.click('[data-issue-filter="missing"]');
    const plain = rows().find(row=>row.textContent.includes('#3') && row.textContent.includes('url.host'));
    assert.ok(plain);
    plain.querySelector('.issue-toggle').click();
    assert.deepEqual(cells(plain,'.issue-value code'),['example.test']);
    assert.equal(plain.querySelector('.audit-pointer,.audit-note'),null);
    page.click('.platform-toggle');
    page.click('.platform-choice');
    assert.equal(rows().length,19);
    assert.ok(rows().every(row=>!row.textContent.includes('#3')));
    assert.equal(page.query('.field-summary [data-status="missing"] strong').textContent,'22');
    page.click('[data-report-mode="raw"]');
    assert.deepEqual(JSON.parse(page.query('.report-raw pre').textContent),log._audit);
});

test('only matching issue paths and request contexts merge, each occurrence keeps its own details', async t => {
    const log = sample();
    const first = log.entries[0];
    const duplicate = structuredClone(first);
    duplicate.request._audit.id = 'req-104';
    duplicate.request.postData.text = duplicate.request.postData.text.replace('"amount":90','"amount":82');
    duplicate.request._audit.postData[0].children[2].information = '<b>另一笔 {{field.value}}</b>';
    const version = structuredClone(first);
    version.request._audit.id = 'req-105';
    version.request._audit.platformVersion = '2.0';
    log.entries.push(duplicate,version);
    for (const group of ['failed','unaudited','unauditable','errors']) {
        const hits = log._audit[group].filter(x=>x.requestId==='req-101');
        for(const id of ['req-104','req-105']) log._audit[group].push(...hits.map(x=>({...x,requestId:id})));
    }
    for (const key of Object.keys(log._audit.summary)) log._audit.summary[key] *= 3;
    log._audit.summary.requests = 5;
    const page = await openSide(t,await showLog(t,log),'audit');
    const report = page.query('.file-report');
    assert.equal(report.querySelector('.audit-warnings'),null);
    const rows = [...report.querySelectorAll('.audit-issue')];
    assert.equal(rows.length,38);
    assert.match(report.querySelector('.issue-counts').textContent,/38.*48/);
    assert.equal(rows.filter(row=>row.dataset.status==='missing').length,27);
    assert.equal(report.querySelector('.field-summary [data-status="missing"] strong').textContent,'32');
    const gaps = rows.filter(x=>x.dataset.status==='missing' && x.querySelector('.issue-path').textContent==='body.order.amount');
    assert.equal(gaps.length,1);
    assert.deepEqual(cells(gaps[0],'.issue-id'),['#2']);
    const amounts = rows.filter(x=>x.dataset.status==='failed' && x.textContent.includes('body.order.amount'));
    assert.equal(amounts.length,2);
    assert.deepEqual(cells(amounts[0],'.issue-id'),['#1','#4']);
    amounts[0].querySelector('[aria-expanded]').click();
    assert.deepEqual(cells(amounts[0],'.issue-value code'),['90','100','82','100']);
    const note = amounts[0].querySelectorAll('.audit-note')[1];
    assert.equal(richRoot(note).querySelector('b').textContent,'另一笔 82');
    assert.deepEqual(cells(amounts[1],'.issue-id'),['#5']);
});

test('missing references, file errors, empty lists and damaged scripts still expose their original data', async t => {
    const log = sample();
    log._audit.errors.push({code:'OFFLINE',information:'文件分析中断'});
    log._audit.failed[0].pointer='/headers/99/_audit';
    log._script.push(null,{name:'total',source:'() => 17'});
    const page=await openSide(t,await showLog(t,log),'audit');
    assert.match(page.query('.audit-warnings').textContent,/无效引用/);
    assert.equal(page.window.document.querySelectorAll('.audit-issue').length,29);
    const fileIssue = page.query('.audit-issue[data-level="file"]');
    assert.match(fileIssue.textContent,/文件.*OFFLINE/);
    fileIssue.querySelector('[aria-expanded]').click();
    assert.match(fileIssue.textContent,/文件分析中断/);
    const invalid = page.query('.audit-issue[data-level="unresolved"]');
    assert.match(invalid.textContent,/无法定位/);
    assert.equal(invalid.querySelector('.issue-id'),null);
    invalid.querySelector('[aria-expanded]').click();
    assert.match(invalid.textContent,/headers\/99/);
    assert.ok(page.query('.audit-scripts .audit-original'));
    assert.equal(page.query('.script-tabs').querySelectorAll('[role=tab]').length,2);
    assert.equal(page.window.document.querySelectorAll('.script-tabs em').length,0);

    const empty = sample();
    empty.entries = [];
    empty._script = [];
    for (const k of Object.keys(empty._audit.summary)) empty._audit.summary[k] = 0;
    for (const k of ['failed','unaudited','unauditable','errors']) empty._audit[k] = [];
    const emptyPage = await openSide(t,await showLog(t,empty),'audit');
    assert.match(emptyPage.query('.file-report').textContent,/暂无待办/);
    assert.equal(emptyPage.query('.audit-issue'),null);
    assert.deepEqual(cells(emptyPage.query('.file-report'),'.request-coverage strong'),['0','0','0']);
    assert.match(emptyPage.query('.audit-scripts').textContent,/没有可展示的脚本/);
});

test('context menus keep usable selection and edit actions and skip unrelated empty space across WebViews', async t => {
    const ui = await showLog(t);
    function permits(panel,target,x = 0) {
        return target.dispatchEvent(new panel.window.MouseEvent('contextmenu', {
            bubbles:true, cancelable:true, composed:true, clientX:x, clientY:x
        }));
    }
    function check(panel, selector, blank) {
        const target = panel.query(selector);
        assert.equal(permits(panel,target),false);
        const range = panel.window.document.createRange();
        range.selectNodeContents(target);
        range.getClientRects = () => [{left:5,right:44,top:5,bottom:22}];
        const selection = panel.window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        assert.ok(selection.toString());
        assert.equal(permits(panel,target,12),true);
        assert.equal(permits(panel,target,120),false);
        assert.equal(permits(panel,panel.query(blank),12),false);
        assert.equal(permits(panel,target),true);
        selection.removeAllRanges();
        assert.equal(permits(panel,panel.query(blank)),false);
    }
    const search = ui.query('.search');
    assert.equal(permits(ui,search),true);
    search.value = 'sample';
    search.readOnly = true;
    search.setSelectionRange(0,0);
    assert.equal(permits(ui,search),false);
    search.setSelectionRange(0,3);
    assert.equal(permits(ui,search),true);
    ui.click('.request-items [index="2"]',true);
    ui.click('.request-panel .tab[name="主机"]');
    check(ui,'.request-host tbody td:nth-child(2)','.request-items');
    const context = await openSide(t,ui,'context');
    check(context,'.context-row code','summary');
    const audit = await openSide(t,ui,'audit');
    check(audit,'.issue-path','.report-title');
    audit.click('.audit-tabs [role=tab]:last-child');
    check(audit,'.script-source pre','.script-tabs');
    ui.click('.response-panel .tab[name="响应体"]');
    ui.click('.response-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const body = await openDOM(t,ui.host.panels.at(-1));
    check(body,'.cm-line','.body-viewer-tools');
    ui.window.loadHAR(JSON.stringify({log:{entries:[entry()]}}));
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="主机"]');
    check(ui,'.request-host .data-row:not(.data-table-header) .data-value','.request-items');
});

const v2 = (name = 'example') => JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/examples/har-audit-2.0.' + name + '.har'),'utf8')).log;

function hostOnlyLog(host) {
    const item = entry('', '');
    item.request.url = 'https://example.test/';
    item.request.comment = JSON.stringify({url:{host}});
    return {version:'1.2', comment:JSON.stringify({engine:'AUDITHAR',version:'2.0'}), entries:[item]};
}

test('2.0 reports show zero missing fields separately from explicit unaudited fields', async t => {
    const ui = await showLog(t,hostOnlyLog({status:'unaudited'}));
    const page = await openSide(t,ui,'audit');
    const fields = page.query('.field-summary');
    assert.deepEqual(cells(fields,'.audit-stats strong'),['0','0','1','0','0','0']);
    assert.equal(fields.querySelector('[data-status="missing"] .audit-verdict').textContent,'审计缺失');
    assert.equal(fields.querySelector('header span').textContent,'共 1 项');
    assert.deepEqual(cells(page.query('.request-summary'),'.audit-stats strong'),['0','0','0','0','0']);
    const filter = page.query('[data-issue-filter="missing"]');
    assert.equal(filter.querySelector('span').textContent,'0');
    assert.equal(filter.disabled,true);
    assert.deepEqual(cells(page.query('.issue-counts'),'strong, span'),['1 项','共出现 1 次']);
    ui.click('.audit-report-button');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-stats strong'),['0','0','1','0','0','0']);
    assert.equal(ui.query('.todo-count').textContent,'1');
});

test('a description alone leaves a field missing and a valid verdict clears the last gap', async t => {
    const ui = await showLog(t,hostOnlyLog({description:'服务主机'}));
    ui.click('.audit-report-button');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'[data-status="missing"] strong'),['1']);
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.todo-row .todo-name'),['主机']);
    ui.click('.audit-close');
    ui.window.loadHAR(JSON.stringify({log:hostOnlyLog({description:'服务主机',status:'passed'})}));
    ui.click('.audit-report-button');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'[data-status="missing"] strong'),['0']);
    assert.equal(ui.query('.todo-empty').textContent,'暂无待办');
});

test('folding disk leaves all three missing fields in the request and file reports', async t => {
    const log = hostOnlyLog({status:'passed'});
    const post = log.entries[0].request.postData;
    post.text = '{"disk":"25/64"}';
    post.comment = JSON.stringify({fields:[{name:'disk',children:[
        {name:'free',value:25}, {name:'total',value:64}
    ]}]});
    const ui = await showLog(t,log);
    const table = auditedBody(ui);
    assert.deepEqual(cells(table,'tbody td:last-child'),['审计缺失','审计缺失','审计缺失']);
    ui.click('.request-panel .page.show .audit-table tbody tr:first-child td:nth-child(2)',true);
    assert.deepEqual(cells(table,'tbody tr:not([hidden]) td:first-child'),['disk']);
    assert.equal(ui.query('.audit-report-button').textContent,'3 项');
    ui.click('.audit-report-button');
    const names = ['disk','disk.free','disk.total'];
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.todo-row .todo-name'),names);
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-stats strong'),['1','0','0','0','0','3']);
    ui.click('.audit-close');
    const page = await openSide(t,ui,'audit');
    page.click('[data-issue-filter="missing"]');
    assert.equal(page.query('.field-summary [data-status="missing"] strong').textContent,'3');
    assert.deepEqual(cells(page.query('.issue-table'),'.audit-issue:not([hidden]) .issue-path'),names.map(n=>'body.'+n));
    assert.deepEqual(cells(page.query('.issue-counts'),'strong, span'),['3 项','共出现 3 次']);
});

test('a direct description cannot hide a $body verdict or change the priority of child verdicts', async t => {
    const log = hostOnlyLog({status:'passed'});
    log.entries[0].request.postData.text = '{"disk":"25/64"}';
    log.entries[0].request.postData.comment = JSON.stringify({fields:[
        {name:'$body',status:'passed',children:[
            {name:'disk',status:'unaudited',children:[
                {name:'free',status:'passed'}, {name:'total',status:'passed'}
            ]}
        ]},
        {name:'disk',description:'Usage',children:[
            {name:'free',status:'failed'}, {name:'total',description:'Capacity'}
        ]}
    ]});
    const ui = await showLog(t,log);
    const table = auditedBody(ui);
    assert.deepEqual(cells(table,'tbody td:first-child'),['$body','disk','free','total']);
    assert.deepEqual(cells(table,'tbody td:last-child'),['通过','未审计','未通过','通过']);
    ui.click('.audit-report-button');
    assert.deepEqual(cells(ui.query('.audit-dialog'),'.audit-stats strong'),['3','1','1','0','0','0']);
    assert.equal(ui.query('.todo-count').textContent,'2');
});

test('2.0 and Reqable keep the same ID in the list, Inspector and single request report across filtering', async t => {
    const log = v2();
    log.creator = {name:'Reqable',version:'3'};
    log.entries[0]._id = 804;
    log.entries[0].comment = JSON.stringify({id:92,name:'Payment',platform:'App',platformVersion:'4.2'});
    log.entries[1]._id = 809;
    delete log.entries[1].comment;
    const ui = await showLog(t,log);
    const ids = () => cells(ui.query('.request-items'), '.request-id');
    assert.deepEqual(ids(),['92','809','3']);
    ui.click('.platform-toggle');
    ui.click('.platform-choice');
    assert.deepEqual(Array.from(ui.window.visibleIndicies),[0]);
    ui.click('.request-items [index="0"]',true);
    assert.equal(ui.query('.inspector-id-badge').textContent,'#92');
    ui.click('.request-items [index="0"] .request-report button');
    assert.equal(ui.query('.report-number').textContent,'#92');
    assert.equal(ui.query('.report-name').textContent,'Payment');
    assert.equal(ui.query('.report-platform').textContent,'App 4.2');
    ui.click('.audit-close');
    ui.window.loadHAR(JSON.stringify({log:{creator:log.creator,version:'1.2',entries:log.entries}}));
    assert.deepEqual(ids(),['804','809','3']);
    ui.click('.request-items [index="1"]',true);
    assert.equal(ui.query('.inspector-id-badge').textContent,'#809');
    assert.equal(ui.query('.request-report-header'),null);
});

test('2.0 remarks expose only original text in Inspector and search, never serialized audit attributes', async t => {
    const log = v2();
    const first = log.entries[0];
    const annotate = (node, comment) => {node.comment = JSON.stringify({...JSON.parse(node.comment || '{}'),comment});};
    annotate(first,'<img src=x>原始记录');
    annotate(first.request,'{"version":"9","comment":"保持原文"}');
    annotate(first.request.headers[2],'头部原文');
    annotate(first.request.queryString[1],'参数原文');
    first.response.comment = '响应备注原文';
    const ui = await showLog(t,log);
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="备注"]');
    const page = ui.query('.request-panel .page.show');
    const expected = ['<img src=x>原始记录','{"version":"9","comment":"保持原文"}','订单原文，金额单位为元。','头部原文','参数原文'];
    assert.deepEqual(cells(page,'.inspector-comment').sort(), expected.sort());
    assert.equal(page.querySelector('img'),null);
    assert.doesNotMatch(page.textContent,/platformVersion|INVALID_DATE|status|expected/);
    ui.click('.response-panel .tab[name="备注"]');
    assert.equal(ui.query('.response-panel .page.show .inspector-comment').textContent,'响应备注原文');
    ui.click('.request-items [index="1"]');
    assert.equal(ui.query('.request-panel .tab[name="备注"]'),null);
    ui.click('.request-items [index="2"]');
    ui.click('.request-panel .tab[name="备注"]');
    assert.match(ui.query('.request-panel .page.show').textContent,/健康检查/);
    for (const term of ['订单原文','头部原文','参数原文','保持原文','响应备注原文','platformVersion','INVALID_DATE']) {
        ui.query('.search-field').value = 'notes';
        ui.query('.search').value = term;
        ui.query('.search').dispatchEvent(new ui.window.Event('input', {bubbles:true}));
        assert.deepEqual(Array.from(ui.window.visibleIndicies), ['platformVersion','INVALID_DATE'].includes(term) ? [] : [0],term);
    }
    assert.equal(JSON.stringify(ui.window.har.log),JSON.stringify(log));
});

test('2.0 side panels read file inputs, show computed issues by platform and preserve original report JSON', async t => {
    const log = v2();
    const report = JSON.parse(log.comment);
    report.comment = '<em>文件备注</em>';
    report.status = 'failed';
    report.futureProperty = {keep:true};
    log.comment = JSON.stringify(report);
    const order = log.entries[0];
    order.comment = JSON.stringify({...JSON.parse(order.comment),id:81});
    log.entries.reverse();
    const ui = await showLog(t,log);
    assert.equal(ui.query('.toolbar [data-audit-panel="context"]').hidden,false);
    assert.equal(ui.query('.toolbar [data-audit-panel="audit"]').hidden,false);
    const context = await openSide(t,ui,'context');
    assert.match(context.query('.audit-context').textContent,/app.*CNY.*order.*50/s);
    const page = await openSide(t,ui,'audit');
    const visual = page.query('.report-visual');
    assert.equal(ui.host.panels.at(-1).webview.options.enableFindWidget,true,'VS Code Find can search file notes');
    assert.equal(page.query('.audit-warnings'),null);
    assert.equal(page.query('.report-version').textContent,'HAR Audit 2.0');
    assert.equal(page.query('.report-title .audit-verdict').textContent,'未通过');
    assert.match(page.query('.report-header').textContent,/<em>文件备注<\/em>/);
    assert.deepEqual(cells(visual,'.coverage-card strong'),['3','2','1']);
    assert.deepEqual(cells(visual,'.field-summary .audit-stats strong'),['7','2','1','1','1','22']);
    assert.deepEqual(cells(visual,'.request-summary .audit-stats strong'),['0','0','1','0','0']);
    assert.equal(visual.querySelectorAll('.audit-issue').length,28);
    const problem = page.query('.audit-issue[data-status="error"]');
    assert.match(problem.textContent, /Create order.*body\.order\.date.*#81/);
    problem.querySelector('.issue-toggle').click();
    assert.equal(problem.querySelector('.issue-code').textContent,'INVALID_DATE');
    assert.match(problem.querySelector('.audit-pointer').textContent,/postData\/comment\/fields\/0\/children\/4/);
    assert.doesNotMatch(problem.textContent,/_audit/);
    page.click('.platform-toggle');
    page.click('.platform-choice');
    assert.equal(visual.querySelectorAll('.audit-issue:not([hidden])').length,25);
    page.click('[data-report-mode="raw"]');
    assert.deepEqual(JSON.parse(page.query('.report-raw pre').textContent),report);
    page.click('.audit-tabs > [role=tab]:last-child');
    assert.equal(page.query('.script-tab').textContent,'total');
    assert.equal(page.query('.audit-scripts pre').textContent,report.scripts[0].source);
});

test('2.0 body, detached tab and request issue share precise values, origin, code and a decoded field path', async t => {
    const log = v2();
    const data = log.entries[0].request.postData;
    const precision = '9223372036854775807';
    data.text = data.text.replace('"amount":90','"amount":'+precision);
    data.comment = data.comment.replace('"expected":100','"expected":'+precision);
    const ui = await showLog(t,log);
    function check(table) {
        assert.deepEqual(cells(table,'tbody td:first-child'),['order','currency','quantity','amount','unitPrice','quantity','draw','date']);
        assert.deepEqual(cells(table,'tr.audit-derived td:first-child'),['unitPrice','quantity']);
        assert.equal(table.tBodies[0].rows[0].cells[1].textContent,'-');
        assert.equal(table.tBodies[0].rows[3].cells[1].textContent,precision);
        assert.equal(table.tBodies[0].rows[3].cells[2].textContent,precision);
        assert.match(table.tBodies[0].rows[3].cells[5].textContent,/单价 50，数量 2/);
    }
    check(auditedBody(ui));
    ui.click('.request-panel .har-body-viewer .body-viewer-tools',true);
    await Promise.all(ui.pending);
    const body = await openDOM(t,ui.host.panels.at(-1));
    check(body.query('#body-editor .audit-table'));
    assert.equal(body.window.bodyViewer.body.original,data.text);
    ui.click('.request-items [index="0"] .request-report button');
    ui.click('.audit-dialog .audit-issue[data-status="error"] .todo-toggle');
    const detail = ui.query('.audit-dialog .audit-issue[data-status="error"]');
    assert.match(detail.textContent,/INVALID_DATE/);
    assert.match(detail.textContent,/postData\/comment\/fields\/0\/children\/4/);
    assert.doesNotMatch(detail.textContent,/_audit/);
});

test('2.0 exceptions and error codes stay distinct when the same request and field repeat', async t => {
    const log = v2();
    const a = log.entries[0];
    const b = structuredClone(a);
    b.comment = JSON.stringify({...JSON.parse(b.comment),id:8});
    b.request.postData.comment = b.request.postData.comment.replace('INVALID_DATE','CLOCK_UNAVAILABLE');
    log.entries = [a,b];
    log.comment = JSON.stringify({engine:'AUDITHAR',version:'3.0',errors:[{code:'OFFLINE',information:'文件级错误说明'}]});
    const ui = await showLog(t,log);
    assert.equal(ui.query('[data-audit-panel="context"]').hidden,true);
    const page = await openSide(t,ui,'audit');
    assert.equal(page.query('.audit-tabs'),null);
    assert.equal(page.query('.report-version').textContent,'HAR Audit 3.0');
    const declarations = page.query('.audit-issue[data-level="file"]');
    assert.ok(declarations);
    declarations.querySelector('.issue-toggle').click();
    assert.match(declarations.textContent,/OFFLINE.*文件级错误说明/s);
    assert.deepEqual(cells(page.query('.file-report'),'.audit-issue[data-level="field"][data-status="error"] .issue-id'),['#1','#8']);
    assert.equal(page.query('.file-report').querySelectorAll('.audit-issue[data-level="field"][data-status="error"]').length,2);
    assert.equal(page.query('.field-summary [data-status="error"] strong').textContent,'2');
});

test('2.0 keeps unwrapped HAR notes visible and searchable while their annotations remain missing', async t => {
    const log = v2('context-only');
    const first = log.entries[0];
    first.comment = '<b>普通记录备注</b>';
    first.request.comment = '请求原文';
    first.request.postData.comment = '未包装正文';
    first.request.headers[0].comment = '未包装请求头';
    first.request.queryString[1].comment = '未包装参数';
    const ui = await showLog(t,log);
    assert.match(ui.query('.audit-alert').textContent,/JSON/);
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="备注"]');
    const page = ui.query('.request-panel .page.show');
    const notes = ['<b>普通记录备注</b>','请求原文','未包装正文','未包装请求头','未包装参数'];
    assert.deepEqual(cells(page,'.inspector-comment').sort(),notes.sort());
    assert.equal(page.querySelector('b'),null);
    ui.query('.search-field').value = 'notes';
    for (const text of notes) {
        ui.query('.search').value = text;
        ui.query('.search').dispatchEvent(new ui.window.Event('input',{bubbles:true}));
        assert.deepEqual(Array.from(ui.window.visibleIndicies),[0]);
    }
    const report = await openSide(t,ui,'audit');
    assert.deepEqual(cells(report.query('.report-visual'),'.coverage-card strong'),['3','0','3']);
    assert.equal(cells(report.query('.report-visual'),'.field-summary .audit-stats strong').at(-1),'31');
    assert.equal(JSON.stringify(ui.window.har.log),JSON.stringify(log));
});

test('damaged 2.0 verdicts show local warnings and no success badge in either report', async t => {
    const log = v2('context-only');
    log.comment = JSON.stringify({engine:'AUDITHAR',version:'2.0',status:'error'});
    const first = log.entries[0];
    first.request.comment = '{"status":"passed","code":9}';
    first.request.headers[0].comment = '{"status":"passed","comment":true,"children":[{"name":"port","status":"error"}]}';
    const ui = await showLog(t,log);
    ui.click('.request-items [index="0"] .request-report button');
    assert.match(ui.query('.audit-dialog .audit-warnings').textContent,/code/);
    assert.equal(ui.query('.audit-dialog .audit-meta .audit-verdict'),null);
    assert.doesNotMatch(ui.query('.report-info-details').textContent,/错误码/);
    ui.click('.audit-close');
    ui.click('.request-items [index="0"]',true);
    ui.click('.request-panel .tab[name="请求头"]');
    assert.deepEqual(cells(ui.query('.request-panel .page.show'),'.audit-verdict').slice(0,2),['审计缺失','审计缺失']);
    const panel = await openSide(t,ui,'audit');
    assert.match(panel.query('.audit-warnings').textContent,/information/);
    assert.equal(panel.query('.report-title .audit-verdict'),null);
    assert.deepEqual(cells(panel.query('.report-visual'),'.coverage-card strong'),['3','0','3']);
});
