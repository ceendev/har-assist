const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inspectLog, childFields, displayValue, fieldLocation } = require('../src/webview/audit/audit-data');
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
    assert.equal(order.missing, undefined);
    assert.equal(fields[0].audit.status, 'error');
    assert.equal(fields[1].missing, true);
    assert.equal(fields[2].audit.expected, 100);
    assert.equal(displayValue(fields[2].value), '9223372036854775807');
    assert.deepEqual(childFields(fields[2]), [], 'no computed inputs in the observed rows');
    assert.equal(fields[3].value, null);
    assert.deepEqual(childFields(fields[4]).map(n => n.name), ['[0]','[1]']);
    const paths = first.missing.map(issue => fieldLocation(first,issue.node).path);
    assert.deepEqual(paths.filter(p => p.startsWith('body')),['body.order.untested','body.order["literal.key"]','body.order.items[0].n','body.order.items[1]']);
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

test('malformed labels and producer-defined missing status never disable browsing or become inferred gaps', () => {
    const log = sample();
    const request = log.entries[0].request;
    request._audit.url.path.children[0].name = {toString:0};
    request._audit.url.host.name = {toString:0};
    request._audit.url.host.status = 'missing';
    const file = inspectLog(log);
    const first = file.requests[0];
    assert.equal(first.missing.length,1);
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
    assert.deepEqual(result.requests.map(r=>r.missing.length),[1,13,3]);
    assert.equal(result.missing.length,17);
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
