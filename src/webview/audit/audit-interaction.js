/* eslint-env browser */
const { isLosslessNumber, isInteger } = require('lossless-json');
const workerURL = document.currentScript?.src && new URL('audit-worker.bundle.js',document.currentScript.src);
let workerCode;
const actions = new WeakMap();
const previews = new WeakMap();

function encodeNumber(key,value) {
    // Escape the prefix in real strings. QuickJS can use BigInt for large
    // integers. Preserve other non-representable decimal tokens as exact text.
    if (typeof value === 'string' && value.startsWith('\0')) return '\0' + value;
    if (!isLosslessNumber(value)) return value;
    const raw = value.toString();
    return isInteger(raw) ? '\0i' + raw : raw;
}
async function runWorker(input) {
    // VS Code requires Webview workers to use a blob or data URI. This URL
    // comes only from the bundled viewer, never from the open HAR.
    if (!workerCode) {
        const response = await fetch(workerURL.href);
        if (!response.ok) throw Error('无法加载审计运行环境');
        workerCode = new Blob([await response.text()], {type:'text/javascript'});
    }
    const url = URL.createObjectURL(workerCode);
    let worker, timeout;
    try {
        worker = new Worker(url);
        return await new Promise((resolve,reject) => {
            timeout = setTimeout(() => reject(Error('审计脚本运行超时')),5000);
            worker.onerror = () => reject(Error('审计运行环境不可用'));
            worker.onmessage = e => {
                if (!Array.isArray(e.data?.elements)) reject(Error(typeof e.data?.error === 'string' ? e.data.error : '脚本未完成'));
                else resolve(e.data.elements);
            };
            worker.postMessage(JSON.stringify(input,encodeNumber));
        });
    } finally {
        clearTimeout(timeout);
        worker?.terminate();
        URL.revokeObjectURL(url);
    }
}

function snapshot(elements) {
    const indices = new Map(elements.map((el,index) => [el,index]));
    return elements.map(el => ({
        tagName:el.tagName, id:el.id, className:el.className,
        textContent:el.textContent, value:el.value, checked:el.checked,
        previous:indices.get(el.previousElementSibling), next:indices.get(el.nextElementSibling)
    }));
}
function applyChanges(elements,before,after) {
    if (after.length !== elements.length) return;
    elements.forEach((el,i) => {
        const value = after[i];
        if (!el || !value || typeof value !== 'object') return;
        // No HTML, selectors, styles, URLs or actions from the VM. Changes are
        // applied only to the concrete elements captured in this shadow root.
        if (typeof value.textContent === 'string' && value.textContent !== before[i].textContent)
            el.textContent = value.textContent;
        if (['OUTPUT','INPUT','SELECT','TEXTAREA'].includes(el.tagName) &&
            typeof value.value === 'string' && value.value !== before[i].value) el.value = value.value;
        if (el.tagName === 'INPUT' && typeof value.checked === 'boolean' && value.checked !== before[i].checked)
            el.checked = value.checked;
    });
}

// The inline fragment owns the state, including any in-flight worker. A hover
// can invoke its existing handlers, but cannot acquire new ones from markup.
function connectPreview(shadow, preview, signal) {
    const copies = new Map();
    const originals = Array.from(shadow.querySelectorAll('*'));
    function sync(source) {
        const dest = copies.get(source);
        if (!dest || !source.matches('input,select,textarea')) return;
        dest.value = source.value;
        if (source.tagName === 'INPUT') dest.checked = source.checked;
    }
    preview.querySelectorAll('*').forEach((copy, i) => {
        const original = originals[i];
        copies.set(original, copy);
        copies.set(copy, original);
        sync(original);
        for (const [event, run] of actions.get(original) || []) copy.addEventListener(event, run, { signal });
    });
    for (const root of [shadow, preview]) {
        for (const event of ['input','change','click']) {
            root.addEventListener(event, e => sync(e.target), {capture:true, signal});
        }
    }
    previews.set(shadow, {preview, copies});
    signal.addEventListener('abort', () => previews.delete(shadow), {once:true});
}

function bindInteraction(shadow, target, event, handler, scope, data) {
    const {file, entry} = scope;
    const invalid = !file.supported || !file.inputsValid || file.invalid.has(scope.audit);
    if (!workerURL || typeof Worker !== 'function' || typeof WebAssembly !== 'object' || invalid) {
        target.disabled = true;
        target.title = invalid ? '审计数据有误，仅显示静态内容' : '无法启动隔离环境，仅显示静态内容';
        return;
    }
    async function run(e) {
        if (!e.isTrusted || !shadow.host.isConnected || shadow.host.hasAttribute('aria-busy')) return;
        e.stopPropagation();
        for (const root of [shadow, previews.get(shadow)?.preview]) {
            if (!root) continue;
            root.host.setAttribute('aria-busy','true');
            root.host.querySelector('.audit-script-error')?.remove();
        }
        const elements = Array.from(shadow.querySelectorAll('*:not(style)'));
        const before = snapshot(elements);
        try {
            const after = await runWorker({
                log:file.log, entryIndex:entry ? file.log.entries.indexOf(entry) : undefined,
                bindings:file.v2 ? {context:file.contextItems, scripts:file.scriptItems} : undefined,
                contextNames:Object.keys(file.context), scriptNames:Object.keys(file.scripts),
                field:data.field, audit:data.audit, target:elements.indexOf(target),
                elements:before, event, handler
            });
            if (!shadow.host.isConnected) return;
            applyChanges(elements,before,after);
            const mirror = previews.get(shadow);
            if (mirror) applyChanges(elements.map(el => mirror.copies.get(el)),before,after);
        } catch (error) {
            const note = document.createElement('div');
            note.className = 'audit-script-error';
            note.setAttribute('role','status');
            note.textContent = '复核未完成 · ' + error.message;
            for (const root of [shadow, previews.get(shadow)?.preview]) {
                if (!root) continue;
                root.host.append(note.cloneNode(true));
                if (!root.querySelector('slot')) root.append(document.createElement('slot'));
            }
        } finally {
            shadow.host.removeAttribute('aria-busy');
            previews.get(shadow)?.preview.host.removeAttribute('aria-busy');
        }
    }
    target.addEventListener(event, run);
    if (!actions.has(target)) actions.set(target, []);
    actions.get(target).push([event, run]);
}
module.exports = { bindInteraction, connectPreview };
