/* eslint-env browser */
const { record, display, displayValue, stringify, own } = require('./audit-data');
const { element } = require('./audit-table');
const { icon, button, appendRich, warnings, verdict, stats, original, sourceView } = require('./audit-ui');
const { fileReport } = require('./audit-report');
const { setupPlatformFilter } = require('./platform-filter');
const { javascriptLanguage } = require('@codemirror/lang-javascript');

function showIssues(parent, issues, file) {
    if (!issues.length) parent.append(element('p', 'audit-muted', '暂无待办'));
    for (const {status, entry, item, node, pointer, fileLevel} of issues) {
        const card = element('article', 'audit-issue');
        const heading = element('div', 'audit-issue-title');
        const ra = entry?.request?._audit;
        const audit = node?.audit || ra;
        const name = node ? display(node.name) : entry ? '整条请求' : fileLevel ? '文件' : '无法定位';
        heading.append(verdict(status), element('strong', '', name));
        if (item?.code) heading.append(element('code', '', display(item.code)));
        card.append(heading);
        if (pointer || item?.pointer) card.append(element('code', 'audit-pointer', display(pointer || item.pointer)));
        if (node) {
            const values = element('div', 'audit-compare');
            values.append(element('span', '', '值 ' + displayValue(node.value)));
            if (own(audit, 'expected')) values.append(element('span', '', '预期值 ' + displayValue(audit.expected)));
            card.append(values);
        }
        const scope = {file, entry, node, audit: audit || file.log._audit};
        appendRich(card, audit?.information, scope);
        if (item?.information !== audit?.information) appendRich(card, item?.information, scope);
        parent.append(card);
    }
}
function closeReport() {
    const dialog = document.querySelector('.audit-dialog');
    if (!dialog) return;
    if (dialog.open && dialog.close) dialog.close();
    dialog.remove();
    document.removeEventListener('keydown', dialogKeys);
}
function dialogKeys(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeReport(); }
}
function openReport(file, result) {
    closeReport();
    const {entry, counts, issues, index} = result;
    const ra = entry.request._audit;
    const dialog = element('dialog', 'audit-dialog');
    const header = element('div', 'audit-dialog-header');
    const close = button('audit-close', '×', closeReport);
    close.setAttribute('aria-label', '关闭报告');
    const title = element('h2', '', '请求报告 · ' + (typeof ra?.name === 'string' ? ra.name : '#' + (index + 1)));
    title.id = 'request-report-title';
    dialog.setAttribute('aria-labelledby', title.id);
    header.append(title, close);
    dialog.append(header);
    const meta = element('div', 'audit-meta');
    if (ra?.status) meta.append(verdict(ra.status));
    meta.append(element('span', '', [ra?.id, result.platform, result.platformVersion].filter(x => typeof x === 'string' && x).join(' · ')));
    dialog.append(meta, element('code', 'audit-pointer', entry.request.method + ' ' + entry.request.url));
    const scope = {file, entry, audit:ra};
    appendRich(dialog, ra?.description, scope);
    if (!issues.some(issue => !issue.node)) appendRich(dialog, ra?.information, scope);
    warnings(dialog, result.warnings);
    dialog.append(element('h3', '', '字段统计'), stats(counts, '字段统计'), element('h3', '', '待办 · ' + issues.length));
    showIssues(dialog, issues, file);
    dialog.addEventListener('cancel', closeReport);
    dialog.addEventListener('click', e => {
        if (e.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeReport();
    });
    document.body.append(dialog);
    document.addEventListener('keydown', dialogKeys);
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    close.focus();
}

function prepareReports(file, host) {
    closeReport();
    for (const control of document.querySelectorAll('[data-audit-panel]')) {
        const panel = control.dataset.auditPanel;
        control.disabled = !!file.unavailable;
        control.hidden = panel === 'context' ? !own(file.log, '_context') : !(own(file.log, '_script') || own(file.log, '_audit'));
        control.onclick = () => host.postMessage({action: 'openAuditPanel', panel, auditLog: stringify(file.log)});
    }
    document.querySelector('.audit-alert')?.remove();
    if (file.warnings.length) {
        const notice = element('div', 'audit-alert');
        warnings(notice, file.warnings);
        notice.firstElementChild.open = false;
        document.querySelector('.request-list-pane').prepend(notice);
    }
    document.querySelector('.request-report-header')?.remove();
    file.hasReports = file.requests.some(Boolean);
    document.querySelector('.main-layout').classList.toggle('has-reports', file.hasReports);
    if (file.hasReports) {
        const header = element('div', 'request-report-header', '报告');
        header.setAttribute('role', 'columnheader');
        document.querySelector('.request-list-header').append(header);
    }
}
function reportCell(file, index) {
    const cell = element('div', 'request-report');
    const result = file.requests[index];
    if (!result) return cell;
    const count = result.issues.length;
    const title = count ? count + ' 项' : '查看';
    const control = button('audit-report-button', title, event => {
        event.stopPropagation();
        openReport(file, result);
    });
    control.title = '查看请求报告 · ' + count + ' 项待办';
    control.setAttribute('aria-label', '第 ' + (index + 1) + ' 条请求报告，' + count + ' 项待办');
    control.setAttribute('aria-haspopup', 'dialog');
    control.addEventListener('dblclick', event => event.stopPropagation());
    cell.append(control);
    return cell;
}


function contextPanel(file) {
    const root = element('section', 'audit-context');
    root.append(element('h2', '', '上下文'));
    warnings(root, file.warnings.filter(w => w.startsWith('_context')));
    const data = file.log._context;
    if (!Array.isArray(data) || !data.length) root.append(element('p', 'audit-muted', '没有可展示的上下文'));
    const stack = Array.isArray(data) ? data.map((item,i) => ({
        parent:root, key:typeof item?.name === 'string' ? item.name : '[' + i + ']', value:item?.value
    })).reverse() : [];
    while (stack.length) {
        const {parent, key, value} = stack.pop();
        const object = record(value) || Array.isArray(value);
        if (object) {
            const branch = element('details');
            branch.open = true;
            const summary = element('summary','',key);
            const keys = Object.keys(value);
            summary.append(element('small','audit-muted',Array.isArray(value) ? ' [' + keys.length + ']' : ' {' + keys.length + '}'));
            branch.append(summary);
            parent.append(branch);
            for (let i = keys.length - 1; i >= 0; i--) {
                const k = keys[i];
                stack.push({parent:branch,key:Array.isArray(value) ? '[' + k + ']' : k,value:value[k]});
            }
        } else {
            const row = element('div','context-row');
            row.append(element('span','',key), element('code','',typeof value === 'string' ? JSON.stringify(value) : display(value)));
            parent.append(row);
        }
    }
    if (file.warnings.some(w => w.startsWith('_context'))) original(root, data, '原始上下文');
    return root;
}

// Each tab list owns its own focus and selection. Hidden panels keep their state.
function tabs(parent, pages, prefix, label, bar = parent) {
    const strip = element('div', prefix + '-tabs');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', label);
    bar.append(strip);
    let current = -1;
    function select(index, focus) {
        if (current !== index) {
            if (current >= 0) {
                strip.children[current].setAttribute('aria-selected', 'false');
                strip.children[current].tabIndex = -1;
                pages[current].page.hidden = true;
                if (pages[current].tools) pages[current].tools.hidden = true;
            }
            current = index;
            const tab = strip.children[index];
            tab.setAttribute('aria-selected', 'true');
            tab.tabIndex = 0;
            const item = pages[index];
            item.page.hidden = false;
            if (item.tools) item.tools.hidden = false;
            if (item.render) {
                item.render(item.page);
                item.render = null;
            }
        }
        if (focus) {
            const tab = strip.children[index];
            tab.focus({ preventScroll:true });
            tab.scrollIntoView({ block:'nearest', inline:'nearest' });
        }
    }
    pages.forEach(({title,page},i) => {
        const tab = button(prefix + '-tab', '', () => select(i, true));
        tab.title = title;
        tab.id = prefix + '-tab-' + i;
        tab.setAttribute('role','tab');
        tab.setAttribute('aria-selected', 'false');
        tab.tabIndex = -1;
        tab.append(icon(prefix === 'script' ? 'symbol-function' : i ? 'code' : 'checklist'), element('span','tab-title',title));
        page.id = prefix + '-page-' + i;
        page.hidden = true;
        page.setAttribute('role','tabpanel');
        page.setAttribute('aria-labelledby',tab.id);
        tab.setAttribute('aria-controls',page.id);
        tab.addEventListener('keydown',e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const n = pages.length;
            const target = { ArrowLeft:(i+n-1)%n, ArrowRight:(i+1)%n, Home:0, End:n-1 }[e.key];
            if (!Number.isInteger(target)) return;
            e.preventDefault();
            select(target, true);
        });
        strip.append(tab);
        parent.append(page);
    });
    strip.addEventListener('wheel', e => {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        const left = strip.scrollLeft;
        strip.scrollLeft += e.deltaY;
        if (strip.scrollLeft !== left) e.preventDefault();
    }, { passive:false });
    select(0, false);
}

function scriptSource(parent, text) {
    const view = element('div', 'script-source');
    const lines = text.split(/\r\n?|\n/).length;
    const toolbar = element('div', 'script-caption');
    toolbar.append(icon('file-code'), element('span', '', 'JavaScript'), element('span', 'audit-muted', lines + ' 行'));
    view.append(toolbar,sourceView(text,javascriptLanguage,'JavaScript 源码'));
    parent.append(view);
}

function scriptPanel(file) {
    const root = element('section', 'audit-scripts');
    const notes = file.warnings.filter(w => !file.supported || w.startsWith('_script'));
    warnings(root, notes);
    const scripts = file.log._script;
    const pages = [];
    if (Array.isArray(scripts)) scripts.forEach((script,index) => {
        if (!record(script)) return;
        const named = typeof script.name === 'string' && script.name.trim();
        pages.push({
            title: named ? script.name : '脚本 ' + (index + 1),
            page: element('section','script-page'),
            render(page) {
                if (file.supported) appendRich(page, script.description, {file});
                scriptSource(page, typeof script.source === 'string' ? script.source : display(script.source));
            }
        });
    });
    if (pages.length) tabs(root, pages, 'script', '脚本名称');
    else root.append(element('p', 'audit-muted', '没有可展示的脚本'));
    if (notes.length) original(root,scripts,'原始脚本');
    return root;
}

function renderPanel(parent, file, kind) {
    if (kind === 'context') { parent.append(contextPanel(file)); return; }
    const scripts = own(file.log, '_script') && scriptPanel(file);
    if (!own(file.log, '_audit')) {
        if (scripts) parent.append(scripts);
        return;
    }
    const bar = element('div','audit-navigation');
    const report = fileReport(file);
    parent.append(bar);
    if (scripts) tabs(parent,[report,{title:'脚本',page:scripts}],'audit','审计',bar);
    else {
        const title = element('strong','report-label');
        title.append(icon('checklist'),'报告');
        bar.append(title);
        parent.append(report.page);
    }
    bar.append(report.tools);
}
module.exports = { prepareReports, reportCell, renderPanel, setupPlatformFilter };
