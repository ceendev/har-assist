const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inspectLog } = require('../src/webview/audit/audit-data');
const sample = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/examples/har-audit-1.0.har'), 'utf8')).log;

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
    assert.equal(third, undefined);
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
