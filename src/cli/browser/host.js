/* eslint-env browser */
'use strict';

// A separate browser tab reads its own copy of the same grant. No request
// contents, filesystem paths or serialized audit data go in its URL.
window.harSource = 'capture.har';
window.harcatHost = (() => {
    const panel = /^#(context|audit)$/.exec(location.hash);
    const body = /^#(raw|body)\/(\d+)\/(request|response)\/(code|text|hex|audit|preview)$/.exec(location.hash);

    function openPanel(fragment) {
        window.open('#' + fragment,'_blank','noopener,noreferrer');
    }

    async function copy(text) {
        if (navigator.clipboard?.writeText) {
            try { await navigator.clipboard.writeText(text); return true; }
            catch { /* The browser may require the user-initiated fallback. */ }
        }
        // Remote HTTP pages generally lack the secure-context Clipboard API.
        const previous = document.activeElement;
        const field = document.createElement('textarea');
        field.style.cssText = 'position:fixed;left:-10000px;top:0';
        field.readOnly = true;
        field.value = text;
        document.body.append(field);
        try {
            field.select();
            return document.execCommand('copy');
        } catch { return false; }
        finally {
            field.remove();
            previous?.focus({preventScroll:true});
        }
    }

    function renderTab(file,helpers) {
        const root = document.createElement('main');
        let label;
        if (panel) {
            label = panel[1] === 'context' ? '上下文' : '审计';
            root.className = 'audit-panel';
            window.HarAudit.renderPanel(root,file,panel[1]);
        } else {
            const [,kind,index,source,mode] = body;
            const entry = file.log.entries[index];
            if (!entry) throw new Error('找不到这条请求。');
            label = '#' + file.displayIds[index] + (source === 'request' ? ' 请求' : ' 响应');
            const payload = helpers.getBodyPayload(source,entry);
            let options = {...payload,mode};
            if (kind === 'raw') {
                const format = source === 'request' ? helpers.formatRawRequest : helpers.formatRawResponse;
                options = {text:format(entry),mimeType:'text/plain',mode,httpMessage:{prefix:format(entry,''),payload}};
                label += '原始报文';
            } else {
                const nodes = window.HarAudit.groupsFor(entry,file.requests[index])[source];
                if (nodes?.length) options.audit = {nodes, scope:{file,entry}};
                label += '体';
            }
            root.id = 'body-editor';
            const editor = window.HarBodyViewer.mount(root,options.text,options.mimeType,options);
            window.addEventListener('pagehide',() => editor.destroy(),{once:true});
        }
        document.title = label + ' · ' + document.title;
        document.documentElement.classList.add(panel ? 'audit-tab-page' : 'body-tab');
        document.body.replaceChildren(root);
    }

    return {
        openPanel,
        openTarget: location.protocol === 'harcat:' ? '新窗口' : '新标签页',
        staticHTML: true,
        showCount(visible,total) {
            const count = visible === total ? total : visible + ' / ' + total;
            document.querySelector('.capture-count').textContent = count + ' 次请求';
        },
        async postMessage({action,text,id,clientX,clientY}) {
            if (action !== 'copyRequestUrl' && action !== 'copyBody') return;
            const success = await copy(text);
            window.postMessage({command:action + 'Result',success,id,clientX,clientY},location.origin);
        },
        openBody(index,source,mode,raw) {
            openPanel([raw ? 'raw' : 'body',index,source,mode].join('/'));
        },
        renderTab: panel || body ? renderTab : undefined
    };
})();
