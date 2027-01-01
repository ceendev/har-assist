const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const fs = require('node:fs');
const root = process.env.HAR_ASSIST_TEST_ROOT || path.resolve(__dirname, '..');
const workerPath = path.join(root,'dist/webview/audit-worker.bundle.js');
const sample = () => JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/examples/har-audit-1.0.har'),'utf8')).log;

// Provide only a browser worker transport around the actual shipped WASM bundle.
async function run(handler, extra = {}) {
    const log = sample();
    const audit = log.entries[0].request._audit.postData[0].children[2];
    const message = JSON.stringify({
        log, entryIndex:0, field:audit, audit,
        contextNames:['app','order'], scriptNames:['total'],
        elements:[{tagName:'BUTTON',textContent:'单价 × 数量',next:1},{tagName:'OUTPUT',textContent:'',id:'out',previous:0}],
        target:0, event:'click', handler, ...extra
    });
    const worker = new Worker(
        "const {workerData,parentPort}=require('node:worker_threads');" +
        "global.self=global; global.WorkerGlobalScope=class {}; global.location={href:'https://local.test/worker'};" +
        "global.postMessage=m=>parentPort.postMessage(m);require(workerData);" +
        "parentPort.once('message',data=>self.onmessage({data}));",
        { eval:true, workerData:workerPath });
    let timer;
    try {
        return await new Promise((resolve,reject) => {
            timer = setTimeout(() => reject(new Error('No worker result')),8000);
            worker.once('message',resolve);
            worker.once('error',reject);
            worker.postMessage(message);
        });
    } finally { clearTimeout(timer); await worker.terminate(); }
}

test('the shipped isolated engine runs the producer example and async JavaScript on read-only data', async () => {
    const log = sample();
    const html = log.entries[0].request._audit.postData[0].children[2].algorithm;
    const first = await run(html.match(/onclick="([^"]+)"/)[1]);
    assert.equal(first.error,undefined);
    assert.equal(first.elements[1].textContent,'100');
    log._script[0].source = 'async function (x,y) { return (await Promise.resolve(x*y)) + response.status }';
    const second = await run('document.getElementById("out").value = await script.total(context.order.unitPrice, audit.children[1].value)',{log});
    assert.equal(second.elements[1].value,'300');
});

test('guest functions see no host capabilities, cannot edit inputs and can read other requests', async () => {
    const result = await run(
        'const env = [typeof fetch,typeof WebSocket,typeof XMLHttpRequest,typeof importScripts,typeof require,typeof process,' +
        'typeof acquireVsCodeApi,typeof window,typeof location,typeof parent,typeof postMessage,typeof Worker,typeof navigator,' +
        'typeof document.cookie,typeof document.defaultView];' +
        'try { context.app.currency = "EUR"; } catch (_) {}' +
        'try { log.entries[0].request.method = "GET"; } catch (_) {}' +
        'document.querySelector("#out").textContent = JSON.stringify([env,context.app.currency,entry.request.method,' +
        'log.entries[1].request._audit.id,field.value,request === entry.request,entry === log.entries[0],Object.isFrozen(audit.children)]);');
    assert.deepEqual(JSON.parse(result.elements[1].textContent),[Array(15).fill('undefined'),'CNY','POST','req-102',90,true,true,true]);
});

test('unused and ambiguous scripts are not evaluated, exceptions and nonterminating computations are confined', async () => {
    const log = sample();
    log._script.push({name:'unused',source:'(() => { throw Error("unexpected") })()'});
    const result = await run('this.nextElementSibling.textContent = typeof script.total',{log,scriptNames:['unused']});
    assert.equal(result.elements[1].textContent,'undefined');
    assert.match((await run('throw new Error("calculation failed")')).error,/calculation failed/);
    assert.match((await run('while (true) {}')).error,/超时|中断|interrupted/);
});

test('2.0 bindings run the sample calculation while keeping original HAR comments and other entries readable', async () => {
    const {log} = JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/examples/har-audit-2.0.example.har'),'utf8'));
    const {context,scripts} = JSON.parse(log.comment);
    const data = JSON.parse(log.entries[0].request.postData.comment);
    const amount = data.fields[0].children[2];
    const click = amount.algorithm.match(/onclick="([^"]+)"/)[1];
    const result = await run(click + ';this.nextElementSibling.textContent += "/" + [typeof log.comment,' +
        'JSON.parse(entry.comment).id,JSON.parse(log.entries[1].comment).id,typeof request.postData.comment,' +
        'typeof log._audit,typeof log._script,typeof acquireVsCodeApi,typeof fetch,Object.isFrozen(context.order)].join("/")',
        {log,field:amount,audit:amount,bindings:{context,scripts}});
    assert.equal(result.error,undefined);
    assert.equal(result.elements[1].textContent,'100/string/1/2/string/undefined/undefined/undefined/undefined/true');
});
