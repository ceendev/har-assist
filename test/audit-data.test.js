const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inspectLog, childFields, tableChildren, displayValue, fieldLocation } = require('../src/webview/audit/audit-data');
const sample = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/examples/har-audit-1.0.har'), 'utf8')).log;

test('body rows come from the original JSON, including unmatched leaves and exact values, without changing the report', () => {
    const log = sample();
    const req = log.entries[0].request;
    req.postData.text = '{"order":{"date":"?","untested":false,"amount":9223372036854775807,"literal.key":null,"items":[{"n":"5"},3]}}';
    const before = JSON.stringify(log);
    const file = inspectLog(log);
    const first = file.requests[0];
    const [order] = first.groups.request;
    const fields = childFields(order);
    assert.deepEqual(fields.map(n => n.name), ['date','untested','amount','literal.key','items']);
    assert.equal(order.missing, true);
    assert.equal(fields[0].audit.status, 'error');
    assert.equal(fields[1].missing, true);
    assert.equal(fields[2].audit.expected, 100);
    assert.equal(displayValue(fields[2].value), '9223372036854775807');
    assert.deepEqual(childFields(fields[2]), [], 'no computed inputs in the observed rows');
    assert.equal(fields[3].value, null);
    assert.deepEqual(childFields(fields[4]).map(n => n.name), ['[0]','[1]']);
    const paths = first.missing.map(issue => fieldLocation(first,issue.node).path);
    assert.deepEqual(paths.filter(p => p.startsWith('body')),[
        'body.order','body.order.untested','body.order.amount.unitPrice','body.order.amount.quantity',
        'body.order["literal.key"]','body.order.items','body.order.items[0]','body.order.items[0].n','body.order.items[1]'
    ]);
    assert.equal(file.issues.find(i => i.pointer === fields[2].pointer).node.value, fields[2].value);
    assert.equal(file.summary.unaudited, 1);
    assert.deepEqual(file.warnings, []);
    assert.equal(JSON.stringify(log), before);
});

test('body sources retain duplicate form fields, numeric strings, UTF-8, filename-only parts and raw scalars', () => {
    const inspect = (postData, audits) => {
        const item = {request:{url:'https://example.test/',postData,_audit:{id:'id',name:'req',postData:audits}}};
        return inspectLog({_audit:{},entries:[item]}).requests[0];
    };
    const audit = [{name:'tag',value:'2',status:'passed'},{name:'extra',status:'failed'}];
    const form = inspect({mimeType:'multipart/form-data',params:[
        {name:'tag',value:'1'}, {name:'tag',value:'2'}, {name:'file',fileName:'a.txt'}
    ]},audit);
    assert.deepEqual(form.groups.request.map(n=>[n.name,n.value,n.audit?.status]),[
        ['tag','1',undefined],['tag','2','passed'],['file','a.txt',undefined]
    ]);
    assert.equal(form.groups['obj.request.postData.params'], form.groups.request);
    assert.deepEqual(form.missing.filter(x=>x.node.location.location==='请求体').map(x=>x.node.name),['tag','file']);
    assert.equal(form.issues[0].node.name,'extra');
    const urlEncoded = inspect({mimeType:'application/x-www-form-urlencoded; charset=utf-8',text:'tag=1&tag=2&q=%E9%9B%AA+%2B&empty='}, audit);
    assert.deepEqual(urlEncoded.groups.request.map(n=>n.value),['1','2','雪 +','']);
    assert.equal(urlEncoded.groups.request[1].audit.status,'passed');
    const literal = inspect({mimeType:'text/plain',text:'123'},[{name:'$body',status:'unaudited'}]);
    assert.equal(literal.groups.request[0].value,'123');
    assert.equal(literal.groups.request[0].audit.status,'unaudited');
    const arr = inspect({mimeType:'application/json',encoding:'base64',text:Buffer.from('["雪",false]').toString('base64')},
        [{name:'$body',children:[{name:'[1]',status:'passed'}]}]);
    assert.deepEqual(arr.groups.request.map(n=>[n.name,n.value,n.audit?.status]),[
        ['[0]','雪',undefined],['[1]',false,'passed']
    ]);
    assert.equal(arr.groups.request[1].pointer,'/_audit/postData/0/children/0');
    const unannotated = inspect(arr.entry.request.postData,[]);
    assert.deepEqual(unannotated.groups.request.map(n => n.name),arr.groups.request.map(n => n.name));
    assert.equal(unannotated.groups.request[0].location.path,'body[0]');
    const obj = inspect({text:'{"__proto__":false,"a":null,"a":2,"0":3}'},[{name:'a',value:2,status:'failed'}]);
    assert.deepEqual(obj.groups.request.map(n=>n.name),['__proto__','a','a','0']);
    assert.equal(obj.groups.request[1].missing,true);
    assert.equal(obj.groups.request[2].audit.status,'failed');
    assert.deepEqual(inspect(undefined,audit).groups.request,[]);
    assert.deepEqual(inspect({text:''},audit).groups.request,[]);
});

test('multipart text yields ordered form fields, exact repeated values and filenames without changing the capture', () => {
    const text = [
        '--Form-1', 'Content-Disposition: form-data; name="tag"', '', 'first',
        '--Form-1', 'Content-Disposition: form-data; name="tag"', '', ' 雪+%20 ', 'second line',
        '--Form-1', 'Content-Disposition: form-data; name="empty"', '', '',
        '--Form-1', 'Content-Disposition: form-data; name="upload"; filename="a;b.txt"',
        'Content-Type: text/plain', '', 'file contents', '--Form-1--', ''
    ].join('\r\n');
    const request = {
        url:'https://example.test/', postData:{mimeType:'multipart/form-data; boundary=Form-1',text},
        _audit:{id:'r1',name:'upload',postData:[{name:'tag',value:' 雪+%20 \r\nsecond line',status:'passed'}]}
    };
    const original = JSON.stringify(request);
    const result = inspectLog({_audit:{},entries:[{request}]}).requests[0];
    assert.deepEqual(result.groups.request.map(n=>[n.name,n.value,n.audit?.status]), [
        ['tag','first',undefined],['tag',' 雪+%20 \r\nsecond line','passed'],
        ['empty','',undefined],['upload','a;b.txt',undefined]
    ]);
    assert.equal(result.groups['obj.request.postData.params'], result.groups.request);
    assert.deepEqual(result.missing.filter(i=>i.node.location.location==='请求体').map(i=>i.node.location.name),
        ['tag[0]','empty','upload']);
    assert.equal(JSON.stringify(request),original);
});

test('multipart checks both MIME sources, infers only a complete form and falls back without partial rows', () => {
    const mimeType = 'multipart/form-data';
    const boundary = 'A+B.01(2)?';
    const header = 'Multipart/Form-Data; charset=UTF-8; Boundary="' + boundary + '"';
    const text = ['--'+boundary,'content-disposition: FORM-DATA; name="a;\\"b"', '',
        'alpha','--'+boundary+'-not-a-delimiter','omega','--'+boundary+'--',''].join('\n');
    function names(body, contentType) {
        const request = {url:'https://example.test/',postData:body,headers:[{name:'content-TYPE',value:contentType}]};
        return inspectLog({_audit:{},entries:[{request}]}).requests[0].groups.request.map(n=>n.name);
    }
    assert.deepEqual(names({mimeType,text},header),['a;"b']);
    assert.deepEqual(names({text:'preamble\n'+text},header),['a;"b']);
    assert.deepEqual(names({mimeType,text,params:[]}),['a;"b']);
    assert.deepEqual(names({mimeType,text,params:[{name:'recorded',value:'only'}]}),['recorded']);
    assert.deepEqual(names({mimeType:'text/plain',text}),['$body']);
    assert.deepEqual(names({mimeType,text},mimeType+'; boundary=wrong'),['$body']);
    assert.deepEqual(names({mimeType:header,text},mimeType+'; boundary=wrong'),['$body']);
    assert.deepEqual(names({mimeType,text:text.slice(0,-3)}),['$body']);
    assert.deepEqual(names({mimeType,text:text.replace('--'+boundary+'--','--'+boundary+'\nInvalid\n\nbad\n--'+boundary+'--')}),['$body']);
});

test('multipart extended filenames never expose the uploaded contents as a parameter value', () => {
    const postData = {mimeType:'multipart/form-data',text:[
        '--file', "Content-Disposition: form-data; name=upload; filename*=UTF-8''%E9%9B%AA%20map.png",
        'Content-Type: image/png', '', 'not-a-field', '--file--'
    ].join('\r\n')};
    const request = {url:'https://example.test/',postData};
    const [upload] = inspectLog({_audit:{},entries:[{request}]}).requests[0].groups.request;
    assert.equal(upload.name,'upload');
    assert.equal(upload.value,'雪 map.png');
});

test('Base64 multipart decodes text parts using their own charset and keeps binary uploads opaque', () => {
    const bytes = Buffer.concat([
        Buffer.from('--m\r\nContent-Disposition: form-data; name="city"\r\n\r\n杭州\r\n' +
            '--m\r\nContent-Disposition: form-data; name="accent"\r\nContent-Type: text/plain; charset=windows-1252\r\n\r\n'),
        Buffer.from([0xe9]),
        Buffer.from('\r\n--m\r\nContent-Disposition: form-data; name="file"; filename="图.bin"\r\n\r\n'),
        Buffer.from([0xff,0,0xfe]), Buffer.from('\r\n--m--\r\n')
    ]);
    const postData = {mimeType:'multipart/form-data; boundary="m"',encoding:'base64',text:bytes.toString('base64')};
    const request = {url:'https://example.test/',postData};
    const file = inspectLog({_audit:{},entries:[{request}]});
    assert.deepEqual(file.requests[0].groups.request.map(n=>[n.name,n.value]),[
        ['city','杭州'],['accent','é'],['file','图.bin']
    ]);
    assert.equal(postData.text,bytes.toString('base64'));
    postData.text = 'invalid!';
    assert.deepEqual(inspectLog({_audit:{},entries:[{request}]}).requests[0].groups.request.map(n=>n.name),['$body']);
});

test('whole-body verdicts coexist with repeats and structured fields, while a literal $body stays a real field', () => {
    function inspect(postData, audits) {
        const request = {url:'https://example.test/',postData,_audit:{id:'r',name:'Test',postData:audits}};
        return inspectLog({_audit:{},entries:[{request}]}).requests[0].groups.request;
    }
    const wrapper = {name:'$body',status:'passed',children:[
        {name:'tag',value:'one',status:'failed'}, {name:'tag',value:'two',status:'unaudited'},
        {name:'parsed',value:0}
    ]};
    const direct = {name:'tag',value:'two',status:'passed'};
    for (const postData of [
        {mimeType:'application/x-www-form-urlencoded',text:'tag=one&tag=two&x='},
        {mimeType:'multipart/form-data',params:[{name:'tag',value:'one'},{name:'tag',value:'two'},{name:'x',value:''}]}
    ]) {
        const groups = inspect(postData,[direct,wrapper]);
        assert.deepEqual(groups.map(n=>n.name),['$body']);
        assert.deepEqual(tableChildren(groups[0]).map(n=>[n.name,n.value,n.pointer,!!n.derived,!!n.missing]),[
            ['tag','one','/_audit/postData/1/children/0',false,false],
            ['tag','two','/_audit/postData/0',false,false],
            ['x','',undefined,false,true],
            ['parsed',0,'/_audit/postData/1/children/2',true,true]
        ]);
    }
    const [obj] = inspect({text:'{"id":0}'},[{name:'$body',status:'passed'}]);
    assert.equal(obj.name,'$body');
    assert.equal(tableChildren(obj)[0].missing,true);
    const [arr] = inspect({text:'[1,2]'},[{name:'$body',status:'failed',children:[{name:'[1]',status:'passed'}]}]);
    assert.equal(arr.name,'$body');
    assert.deepEqual(tableChildren(arr).map(n=>[n.name,n.audit?.status,!!n.derived]),[['[0]',undefined,false],['[1]','passed',false]]);
    const literal = inspect({mimeType:'multipart/form-data',params:[{name:'$body',value:'actual'},{name:'x',value:'first'}]},
        [{name:'$body',status:'passed',children:[{name:'x',value:'computed'}]}]);
    assert.deepEqual(literal.map(n=>[n.name,n.value]),[['$body','actual'],['x','first']]);
    assert.equal(tableChildren(literal[0])[0].derived,true);
    const [opaque] = inspect({mimeType:'multipart/form-data',text:'truncated'},[wrapper]);
    assert.equal(opaque.value,'truncated');
    assert.ok(tableChildren(opaque).every(n=>n.derived));
});

test('direct body annotations take priority without dropping deeper $body evidence or duplicating children', () => {
    const request = {
        url:'https://example.test/', postData:{text:'{"device":{"disk":"25/64","raw":false}}'},
        _audit:{id:'r',name:'Read',url:{host:{status:'passed'}},postData:[
            {name:'device',children:[{name:'disk',status:'passed',children:[{name:'free',value:25}]}]},
            {name:'$body',status:'passed',children:[{name:'device',children:[
                {name:'disk',children:[{name:'free',value:1},{name:'total',value:64,status:'failed'}]},
                {name:'raw',status:'unaudited'}
            ]}]}
        ]}
    };
    const result = inspectLog({_audit:{},entries:[{request}]}).requests[0];
    const [root] = result.groups.request;
    const [device] = tableChildren(root);
    const members = tableChildren(device);
    assert.deepEqual(members.map(n=>[n.name,n.audit?.status,!!n.derived]),[
        ['disk','passed',false],['raw','unaudited',false]
    ]);
    const details = tableChildren(members[0]);
    assert.deepEqual(details.map(n=>[n.name,n.value,n.derived]),[['free',25,true],['total',64,true]]);
    assert.equal(details[1].pointer,'/_audit/postData/1/children/0/children/0/children/1');
    assert.equal(result.issues[0].node,details[1]);
    assert.deepEqual(result.missing.map(i=>i.node),[device,details[0]]);
});

test('observed JSON takes precedence over a stale form MIME type, with named array children and literal keys kept distinct', () => {
    const inspect = (text, postData) => {
        const item = {request:{url:'https://example.test/',postData:{mimeType:'application/x-www-form-urlencoded',text},
            _audit:{id:'id',name:'req',postData}}};
        return inspectLog({_audit:{},entries:[item]}).requests[0].groups.request;
    };
    const audit = [{name:'items[0]',children:[{name:'qty',status:'passed'}]}];
    const [items] = inspect('{"items":[{"qty":2},{"qty":3}]}',audit);
    assert.equal(items.name,'items');
    assert.equal(items.children[0].children[0].audit.status,'passed');
    assert.equal(items.children[1].children[0].missing,true);
    const both = inspect('{"items":[{"qty":2}],"items[0]":{"qty":4}}',audit);
    assert.equal(both[0].children[0].children[0].missing,true);
    assert.equal(both[1].children[0].audit.status,'passed');
    const top = inspect('[1,2]',[{name:'[1]',status:'unaudited'}]);
    assert.deepEqual(top.map(n=>[n.name,n.value,n.audit?.status]),[['[0]',1,undefined],['[1]',2,'unaudited']]);
    assert.equal(inspect('[user]=a&[test]=b',[])[0].name,'[user]');
});

test('file audit mode detects uncovered host, exact path segments, headers, query pairs and entire requests', () => {
    const request = {
        url:'https://example.test:8042/v1//a%2Fb/end/?x=1&x=1', method:'GET',
        queryString:[{name:'x',value:'1',_audit:{status:'unaudited'}},{name:'x',value:'1'}],
        headers:[{name:'Cookie',value:'a=1'}, {name:'X',value:'2',_audit:{status:'passed'}},{name:'X',value:'3',_audit:{}}],
        _audit:{id:'one',name:'One',url:{path:{value:'/not-the-path',status:'passed',children:[
            {name:'segment[2]',value:'a/b',status:'passed'},{name:'token',value:'end',status:'passed'}
        ]}}}
    };
    const plain = {url:'https://example.test/?a=1&a=2',headers:[],queryString:[],method:'GET'};
    const log = {_audit:{},entries:[{request},{request:plain}]};
    const original = JSON.stringify(log);
    const file = inspectLog(log);
    const [first,second] = file.requests;
    assert.equal(first.provided,true);
    assert.equal(second.provided,false);
    assert.equal(first.groups.requestHost[0].value,'example.test:8042');
    assert.equal(first.groups.requestPath[0].value,'/v1//a%2Fb/end/');
    const segments = childFields(first.groups.requestPath[0]);
    assert.deepEqual(segments.map(n=>n.value),['v1','','a%2Fb','end','']);
    assert.deepEqual(segments.map(n=>n.audit?.status),[undefined,undefined,'passed','passed',undefined]);
    assert.deepEqual(first.missing.map(i=>fieldLocation(first,i.node).path),[
        'url.host','url.path.children[0]','url.path.children[1]','url.path.children[4]',
        'queryString[1].x','headers[0].Cookie','headers[2].X'
    ]);
    assert.equal(first.counts.unaudited,1);
    assert.deepEqual(second.missing.map(i=>i.node.value),['example.test','1','2']);
    assert.equal(file.missing.length,10);
    assert.equal(JSON.stringify(log),original);
    request._audit.url.path = [{status:'passed'}];
    const invalid = inspectLog(log);
    assert.match(invalid.warnings.join('\n'),/url\/path 应为对象/);
    assert.equal(invalid.requests[0].groups.requestPath.filter(n=>n.missing).length,5);
    delete log._audit;
    const local = inspectLog(log);
    assert.deepEqual(local.missing,[]);
    assert.equal(local.requests[1],undefined);
});

test('malformed labels stay browsable and an invalid status leaves the field without a verdict', () => {
    const log = sample();
    const request = log.entries[0].request;
    request._audit.url.path.children[0].name = {toString:0};
    request._audit.url.host.name = {toString:0};
    request._audit.url.host.status = 'missing';
    const file = inspectLog(log);
    const first = file.requests[0];
    assert.equal(first.missing.length,6);
    assert.equal(first.missing[0].node,first.groups.requestHost[0]);
    assert.equal(first.groups.requestHost[0].name,'主机');
    assert.equal(childFields(first.groups.requestPath[0])[0].name,'第 1 段');
    assert.match(file.warnings.join(' '),/host 的 status 无效/);
    assert.equal(file.summary.missing,undefined);
    assert.equal(file.requestCounts.missing,undefined);
});

test('report checks independent nodes once and resolves original positions without grouping by URL', () => {
    const log = sample();
    const original = JSON.stringify(log);
    const result = inspectLog(log);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.summary, log._audit.summary);
    assert.deepEqual(result.requestCounts, { passed:0, failed:0, unaudited:1, unauditable:0, errors:0 });
    const [first, second, third] = result.requests;
    assert.equal(first.issues.length,5);
    assert.equal(second.issues.length,1);
    assert.equal(third.provided, false);
    assert.deepEqual(result.requests.map(r=>r.missing.length),[5,14,3]);
    assert.equal(result.missing.length,22);
    assert.equal(result.issues.length,6);
    assert.equal(result.issues.find(i => i.pointer === '/queryString/1/_audit').node.audit, log.entries[0].request.queryString[1]._audit);
    assert.equal(result.issues.find(i => !i.pointer).entry,log.entries[1]);
    assert.equal(JSON.stringify(log),original);
});

test('local audits work without report or request id and never count unaudited siblings or response fields', () => {
    const log = sample();
    delete log._audit;
    for (const {request} of log.entries) delete request._audit;
    log.entries[0].response._audit = {content:[{status:'error'}]};
    log.entries[0].response.headers[0]._audit = {status:'failed'};
    const result = inspectLog(log);
    assert.deepEqual(result.summary, { requests:3, passed:3, failed:1, unaudited:1, unauditable:0, errors:0 });
    assert.deepEqual(result.warnings, []);
    assert.ok(result.requests[0]);
    assert.equal(result.requests[1], undefined);
});

test('damaged references, repeated IDs and summary disagreements never silently repair or guess the report', () => {
    const log = sample();
    log.entries[1].request._audit.id = 'req-101';
    log._audit.summary.passed = 900;
    log._audit.failed.push({requestId:'missing', pointer:'/queryString/0/_audit'});
    const original = JSON.stringify(log);
    const result = inspectLog(log);
    assert.equal(result.summary.passed,7);
    assert.match(result.warnings.join('\n'), /重复.*req-101/);
    assert.match(result.warnings.join('\n'), /summary.passed/);
    assert.match(result.warnings.join('\n'), /missing/);
    assert.ok(result.issues.every(i => !i.entry && !i.node));
    assert.equal(JSON.stringify(log),original);
});

test('field references must point at exactly the indicated status and be complete, unique and canonical', () => {
    const log = sample(), report = log._audit;
    report.failed.push({...report.failed[0]});
    report.failed[1].pointer = '/_audit/postData/0/children/02';
    report.unauditable[0].pointer = '/queryString/0/_audit';
    report.errors.push({code:'FILE',information:'file issue'});
    const result = inspectLog(log);
    const problems = result.warnings.join('\n');
    assert.match(problems,/重复.*queryString/);
    assert.match(problems,/children\/02/);
    assert.match(problems,/缺少.*children\/2/);
    assert.match(problems,/不一致.*queryString/);
    assert.equal(result.summary.errors,1);
    assert.equal(result.issues.at(-1).item.code,'FILE');
});

const { readCapture } = require('../src/webview/audit/audit-data');
const sampleV2 = (name = 'example') => JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/examples/har-audit-2.0.' + name + '.har'), 'utf8')).log;
const readLog = log => readCapture(JSON.stringify({log})).file;

test('an exact AUDITHAR declaration and both version minimums enable coverage without any per-request audit', () => {
    const log = sampleV2('context-only');
    for (const entry of log.entries) delete entry.comment;
    for (const [har,version] of [['1.2','2.0'], ['1.10','2.0.1'], ['2.0','3.0']]) {
        const comment = JSON.stringify({engine:'AUDITHAR',version});
        const file = readLog({...log,version:har,comment});
        assert.deepEqual(file.requests.map(r => r?.missing.length), [14,14,3]);
        assert.ok(file.requests.every(r => !r.provided));
        assert.equal(file.missing.length,31);
        assert.equal(file.summary.unaudited,0);
        assert.deepEqual(file.warnings,[]);
    }
    for (const [har,version] of [['1.1','2.1'], ['1.2','1.99'], [undefined,'2.0'], ['1.2',undefined],
        ['1.2broken','2.0'], ['1.2','2.1.'], ['1.2',2], [1.2,'2.0']]) {
        const comment = JSON.stringify({engine:'AUDITHAR',version});
        assert.equal(readLog({...log,version:har,comment}).missing.length,0);
    }
    for (const comment of ['ordinary', '{', null, '[]', 'null', '{"version":"2.0"}',
        '{"engine":"audithar","version":"2.0"}', '{"engine":"AUDITHAR ","version":"3.0"}',
        '{"producer":{"engine":"AUDITHAR"},"version":"2.0"}', '[{"engine":"AUDITHAR","version":"2.0"}]',
        {engine:'AUDITHAR',version:'2.0'}, JSON.stringify(log.comment)]) {
        const file = readLog({...log,comment});
        assert.equal(file.missing.length,0);
        assert.deepEqual(file.warnings,[]);
    }
});

test('2.0 reads the order example from original comment strings and derives the report without a stored index', () => {
    const log = sampleV2();
    const original = JSON.stringify({log});
    const {file,capture} = readCapture(original);
    assert.deepEqual(file.summary,{requests:3,passed:7,failed:2,unaudited:1,unauditable:1,errors:1});
    assert.deepEqual(file.requestCounts,{passed:0,failed:0,unaudited:1,unauditable:0,errors:0});
    assert.deepEqual(file.requests.map(r => r.provided),[true,true,false]);
    assert.deepEqual(file.requests.map(r => r.missing.length),[5,14,3]);
    assert.equal(file.issues.length,6);
    assert.equal(file.issues.find(i => i.status === 'error').node.audit.code,'INVALID_DATE');
    assert.equal(file.requests[0].platform,'Demo');
    assert.equal(file.requests[0].platformVersion,'1.0');
    assert.equal(file.context.order.unitPrice,50);
    assert.match(file.scripts.total,/unitPrice/);
    const [order] = file.requests[0].groups.request;
    const amount = childFields(order)[2];
    assert.equal(amount.value,90);
    assert.equal(amount.audit.expected,100);
    assert.deepEqual(tableChildren(amount).map(row=>row.name),['unitPrice','quantity']);
    assert.deepEqual(file.warnings,[]);
    assert.deepEqual(file.report,JSON.parse(log.comment));
    assert.equal(JSON.stringify(capture),original);
    assert.equal(file.log,capture.log);
    assert.equal(file.requests[0].entry,capture.log.entries[0]);
});

test('2.0 keeps the right decisions and display IDs when identical entries and pairs change order or disappear', () => {
    const log = sampleV2();
    log.entries.reverse();
    const first = log.entries[2].request;
    first.headers.reverse();
    first.queryString.reverse();
    const file = readLog(log);
    assert.deepEqual(file.requests.map(r => r.displayId),['3','2','1']);
    const groups = file.requests[2].groups;
    assert.deepEqual(groups['obj.request.queryString'].map(n => n.audit.status),['failed','passed']);
    assert.deepEqual(groups['obj.request.headers'].slice(0,2).map(n => n.audit.status),['passed','unaudited']);
    assert.equal(file.issues.filter(i => i.index === 2).length,5);
    log.entries.splice(1,1);
    first.headers.shift();
    first.queryString.shift();
    const remaining = readLog(log);
    assert.deepEqual(remaining.requests.map(r => r.displayId),['3','1']);
    assert.deepEqual(remaining.summary,{requests:2,passed:6,failed:1,unaudited:1,unauditable:1,errors:1});
    assert.equal(remaining.requestCounts.unaudited,0);
    assert.equal(remaining.requests[1].groups['obj.request.queryString'][0].audit.status,'passed');
    assert.equal(remaining.missing.length,8);
    assert.ok(remaining.issues.every(i=>i.entry===remaining.log.entries[1]));
    assert.deepEqual(remaining.warnings,[]);
});

test('duplicate or invalid 2.0 IDs fall back without merging issues or stealing a valid display ID', () => {
    const log = sampleV2();
    log.creator = {name:'Reqable',version:'1'};
    const [a,b,c] = log.entries;
    a.comment = JSON.stringify({id:7,name:'First'});
    b.comment = JSON.stringify({id:7,name:'Other'});
    c.comment = JSON.stringify({id:1});
    a._id = 38;
    b._id = '41';
    c._id = 42;
    const file = readLog(log);
    assert.deepEqual(file.requests.map(r => r.displayId),['38','41','1']);
    assert.ok(file.warnings.some(w => w.includes('重复') && w.includes('7')));
    assert.equal(file.requests[0].issues.length,5);
    assert.equal(file.requests[1].issues.length,1);
    a.comment = JSON.stringify({id:0});
    b.comment = JSON.stringify({id:'2'});
    delete a._id;
    const fallback = readLog(log);
    assert.equal(new Set(fallback.requests.map(r=>r.displayId)).size,3);
    assert.equal(fallback.requests[2].displayId,'1');
    assert.equal(fallback.requests[1].displayId,'41');
    assert.ok(fallback.requests[0].warnings.length);
    assert.ok(fallback.requests[1].warnings.length);
});

test('2.0 keeps sibling results for damaged nodes and counts empty annotations and original notes as missing', () => {
    const log = sampleV2();
    const r = log.entries[0].request;
    r.comment = '{';
    r.headers[1].comment = JSON.stringify({comment:'内容类型备注'});
    r.queryString[1].comment = JSON.stringify({status:'missing'});
    const damaged = readLog(log);
    assert.equal(damaged.requests[0].missing.length,8);
    assert.equal(damaged.summary.failed,1);
    assert.equal(damaged.summary.unaudited,1);
    assert.equal(damaged.summary.errors,1);
    assert.match(damaged.warnings.join(' '),/comment.*JSON/);
    assert.match(damaged.warnings.join(' '),/queryString.*status/);
    for (const comment of ['{}','{"comment":"备注"}','{"status":"other"}','{"children":{}}']) {
        const empty = sampleV2('context-only');
        empty.entries[0].request.headers[0].comment = comment;
        const file = readLog(empty);
        assert.equal(file.missing.length,31,comment);
        assert.equal(file.requests[0].provided,false,comment);
    }
    r.postData.comment = '{"fields":{}}';
    const brokenBody = readLog(log);
    assert.equal(brokenBody.requests[0].missing.length,11);
    assert.equal(brokenBody.summary.errors,0);
    assert.match(brokenBody.warnings.join(' '),/postData.*fields/);
    r.comment = '{"url":{"path":[{"status":"passed"}]},"postData":[{"name":"order","status":"passed"}]}';
    const badPath = readLog(log);
    assert.match(badPath.warnings.join(' '),/url.*path/);
    assert.equal(badPath.requests[0].missing.length,11);
});

test('2.0 file exceptions remain separate from recalculated issues and mixed 1.0 or response data stays inactive', () => {
    const log = sampleV2();
    const v1 = sample();
    const errors = [{code:'CAPTURE',information:'Missing evidence'}];
    log.comment = JSON.stringify({...JSON.parse(log.comment),errors,summary:{requests:99},failed:[{requestId:'old'}]});
    log._audit = v1._audit;
    log._script = [{name:'stale',source:'function () {}'}];
    log._context = [{name:'stale',value:1}];
    const first = log.entries[0];
    first.request._audit = {id:'legacy',name:'Stale',status:'error'};
    first.request.headers[0]._audit = {status:'failed'};
    first.response.comment = '{"status":"failed"}';
    first.response._audit = {content:[{name:'x',status:'failed'}]};
    first.response.headers[0].comment = '{"status":"error"}';
    const file = readLog(log);
    assert.equal(file.issues.length,7);
    assert.deepEqual(file.issues.filter(i=>i.fileLevel).map(i=>i.item),errors);
    assert.deepEqual(file.summary,{requests:3,passed:7,failed:2,unaudited:1,unauditable:1,errors:1});
    assert.equal(file.requestCounts.errors,0);
    assert.equal(file.missing.length,22);
    assert.equal(file.requests[0].groups.response,undefined);
    assert.equal(file.context.stale,undefined);
    assert.equal(file.scripts.stale,undefined);
    assert.deepEqual(file.warnings,[]);
    assert.equal(file.report.summary.requests,99);
    log.comment = '{"engine":"OTHER","version":"2.0"}';
    assert.equal(readLog(log).report.version,'1.0');
});

test('2.0 preserves precision across raw log transfers, including Reqable IDs, context and nested annotations', () => {
    const log = sampleV2('context-only');
    const key = '9223372036854775807';
    const decimal = '1.123456789012345678901';
    delete log.entries[0].comment;
    log.entries[0]._id = 'PLACEHOLDER';
    log.comment = '{"engine":"AUDITHAR","version":"2.0","context":[{"name":"price","value":' + decimal + '}]}';
    log.entries[0].request.headers[1].comment = '{"expected":'+key+',"status":"failed"}';
    const text = JSON.stringify({log}).replace('"PLACEHOLDER"',key);
    const {file} = readCapture(text);
    assert.equal(file.requests[0].displayId,key);
    assert.equal(displayValue(file.context.price),decimal);
    assert.equal(displayValue(file.requests[0].groups['obj.request.headers'][1].audit.expected),key);
    assert.equal(require('../src/webview/audit/audit-data').stringify({log:file.log}),text);
});

test('2.0 counts the direct multipart annotation once and only fills gaps from $body children', () => {
    const log = sampleV2('context-only');
    const item = log.entries[0];
    log.entries = [item];
    const text = ['--x','Content-Disposition: form-data; name="sku"','','X','--x',
        'Content-Disposition: form-data; name="amount"','','300','--x--',''].join('\r\n');
    item.request.postData = {mimeType:'multipart/form-data; boundary=x',text,comment:JSON.stringify({fields:[
        {name:'$body',status:'passed',children:[
            {name:'sku',status:'failed',expected:'Y'},
            {name:'amount',status:'unaudited'},
            {name:'checksum',status:'failed',value:'extra'}
        ]},
        {name:'sku',status:'passed'}
    ]})};
    const file = readLog(log);
    const [body] = file.requests[0].groups.request;
    assert.deepEqual(tableChildren(body).map(n=>[n.name,n.audit.status]),[
        ['sku','passed'],['amount','unaudited'],['checksum','failed']
    ]);
    assert.deepEqual(file.summary,{requests:1,passed:2,failed:1,unaudited:1,unauditable:0,errors:0});
    assert.deepEqual(file.issues.map(i=>i.node.name),['amount','checksum']);
    assert.equal(file.missing.length,8);
});

test('2.0 retains independent producer findings in reports without inventing top-level body rows', () => {
    const log = sampleV2('context-only');
    const post = log.entries[0].request.postData;
    post.text = '{"recorded":42}';
    post.comment = JSON.stringify({fields:[{name:'other',status:'failed',expected:1,children:[{name:'derived',status:'passed'}]}]});
    const file = readLog(log);
    const first = file.requests[0];
    assert.deepEqual(first.groups.request.map(n=>n.name),['recorded']);
    assert.equal(first.groups.request[0].missing,true);
    assert.equal(first.issues.length,1);
    assert.equal(fieldLocation(first,first.issues[0].node).path,'body.other');
    assert.equal(file.summary.passed,1);
    assert.equal(file.summary.failed,1);
});

test('an empty direct field can fall back to valid $body evidence, without suppressing real child notes', () => {
    const log = sampleV2('context-only');
    const post = log.entries[0].request.postData;
    post.text = '{"sku":"A","untested":"B"}';
    post.comment = JSON.stringify({fields:[
        {name:'$body',children:[{name:'sku',status:'failed',expected:'C'}]},
        {name:'sku',comment:'原字段备注'}
    ]});
    const file = readLog(log);
    const first = file.requests[0];
    const [sku,missing] = tableChildren(first.groups.request[0]);
    assert.equal(sku.audit.status,'failed');
    assert.equal(sku.audit.expected,'C');
    assert.equal(missing.missing,true);
    assert.equal(first.counts.failed,1);
    assert.equal(first.issues[0].node,sku);
    assert.equal(first.groups.request[0].missing,true);
    assert.equal(file.missing.length,27);
});

test('2.0 checks each visible field for a verdict independently of whether analysis was provided', () => {
    const log = sampleV2('context-only');
    const header = log.entries[0].request.headers[0];
    for (const [child,extra,provided] of [
        [{},1,false],
        [{comment:'原备注'},1,false],
        [{children:[{name:'x',comment:'原备注'}]},2,false],
        [{name:'x',value:1,status:'invalid'},1,false],
        [{children:[{status:'error'}]},2,false],
        [{name:'parts',children:[{name:'port',status:'passed'}]},1,true],
        [{name:'port',value:0},1,true],
        [{name:'port',status:'passed'},0,true]
    ]) {
        header.comment = JSON.stringify({children:[child]});
        const file = readLog(log);
        assert.equal(file.requests[0].groups['obj.request.headers'][0].missing,true);
        assert.equal(file.missing.length,31 + extra,header.comment);
        assert.equal(file.requests[0].provided,provided,header.comment);
    }
});

test('2.0 merges derived body children recursively and uses the same conclusions in the tree and both reports', () => {
    const log = sampleV2('context-only');
    const post = log.entries[0].request.postData;
    post.text = '{"sku":"raw"}';
    post.comment = JSON.stringify({fields:[
        {name:'$body',children:[{name:'sku',children:[
            {name:'part',status:'failed',children:[{name:'size',status:'failed'},{name:'color',status:'unaudited'}]},
            {name:'mark',status:'failed'}, {name:'mark',status:'passed'}
        ]}]},
        {name:'sku',children:[
            {name:'part',status:'passed',children:[{name:'size',status:'passed'}]},
            {name:'mark',comment:'原备注'}
        ]}
    ]});
    const file = readLog(log);
    const first = file.requests[0];
    const [sku] = tableChildren(first.groups.request[0]);
    const children = tableChildren(sku);
    const values = rows => rows.map(n => [n.name,n.audit.status]);
    assert.deepEqual(values(children),[['part','passed'],['mark','failed'],['mark','passed']]);
    assert.deepEqual(values(tableChildren(children[0])),[['size','passed'],['color','unaudited']]);
    assert.deepEqual(file.summary,{requests:3,passed:3,failed:1,unaudited:1,unauditable:0,errors:0});
    assert.equal(first.counts.failed,1);
    assert.deepEqual(file.issues.map(i=>i.node.name),['color','mark']);
    assert.deepEqual(first.issues.map(i=>i.node.name),['color','mark']);
    assert.equal(first.comments.extra[0].text,'原备注');
});

test('display IDs preserve original row numbers when partial Reqable IDs collide and always reserve valid audit IDs', () => {
    const entries = ids => ids.map(_id => ({request:{},_id}));
    for (const [ids,expected] of [
        [[2,undefined],['1','2']],
        [[2,3,undefined,88],['1','2','3','88']],
        [[2,1,undefined],['2','1','3']],
        [[7,7,undefined],['1','2','3']]
    ]) {
        assert.deepEqual(readLog({entries:entries(ids)}).displayIds,expected);
    }
    const log = sampleV2('context-only');
    const [first,second,third] = log.entries;
    first.comment = '{"id":2}';
    delete second.comment;
    delete third.comment;
    assert.deepEqual(readLog(log).displayIds,['2','1','3']);
    third._id = '1';
    assert.deepEqual(readLog(log).displayIds,['2','3','1']);
});

test('2.0 flags wrong property types and omits invalid conclusions without dropping valid siblings', () => {
    const log = sampleV2('context-only');
    const entry = log.entries[0];
    log.comment = JSON.stringify({engine:'AUDITHAR',version:'2.0',producer:{name:5},comment:false,
        errors:[{code:9,information:'Bad code'},{code:'IO',information:'Read error'}]});
    entry.comment = JSON.stringify({id:5,platform:[],platformVersion:0,comment:false});
    entry.request.comment = JSON.stringify({status:'error',url:{host:{status:'passed'}}});
    entry.request.postData.comment = '{"comment":false}';
    entry.request.headers[0].comment = '{"status":"passed","code":54,"comment":1}';
    entry.request.headers[1].comment = '{"status":"unauditable","information":""}';
    const file = readLog(log);
    const messages = file.warnings.join('\n');
    for (const path of ['log.comment/producer/name','log.comment/comment','errors/0/code','entry.comment/platform ',
        'entry.comment/platformVersion','entry.comment/comment','/postData/comment/comment','headers/0/comment/code',
        'headers/0/comment/comment','/comment 缺少原因','headers/1/comment 缺少原因']) assert.ok(messages.includes(path),path);
    assert.deepEqual(file.issues.map(i => i.item?.code),['IO']);
    assert.equal(file.summary.passed,1);
    assert.equal(file.missing.length,30);
    assert.equal(file.requestCounts.errors,0);
    assert.equal(file.requests[0].provided,true);
    entry.request.comment = '{"status":"error"}';
    assert.equal(readLog(log).requests[0].provided,false);
});
