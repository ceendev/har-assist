/* eslint-env browser */
const { record, display, displayValue, stringify, statusText, label, countKey, own } = require('./audit-data');
const { element } = require('./audit-table');
const { renderFragment } = require('./audit-fragment');
const { setupPlatformFilter } = require('./platform-filter');

function button(className, title, onClick) {
    const b = element('button', className, title);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}
function appendRich(parent, text, scope) {
    if (text === undefined) return;
    const note = element('div', 'audit-note');
    renderFragment(note, text, scope);
    parent.append(note);
}
function warnings(parent, messages) {
    if (!messages.length) return;
    const list = element('details', 'audit-warnings');
    list.open = true;
    list.append(element('summary', '', '审计数据提示 · ' + messages.length));
    for (const text of messages) list.append(element('div', '', text));
    parent.append(list);
}
function verdict(status) {
    const el = element('span', 'audit-verdict', label(status));
    el.dataset.status = typeof status === 'string' ? status : '';
    return el;
}
function stats(values, title) {
    const group = element('div', 'audit-stats');
    group.setAttribute('aria-label', title);
    for (const status of Object.keys(statusText)) {
        const item = element('div');
        item.append(element('strong', '', display(values?.[countKey(status)])), verdict(status));
        group.append(item);
    }
    return group;
}
function showIssues(parent, issues, file, showRequest) {
    if (!issues.length) parent.append(element('p', 'audit-muted', '暂无待办'));
    for (const {status, entry, item, node, pointer, fileLevel} of issues) {
        const card = element('article', 'audit-issue');
        const heading = element('div', 'audit-issue-title');
        const ra = entry?.request?._audit;
        const audit = node?.audit || ra;
        const name = node ? display(node.name) : entry ? '整条请求' : fileLevel ? '文件' : '无法定位';
        heading.append(verdict(status), element('strong', '', name));
        if (showRequest) {
            if (entry) heading.append(element('span', 'audit-muted', [ra.name, ra.id].map(display).join(' · ')));
            else if (item?.requestId) heading.append(element('span', 'audit-muted', display(item.requestId)));
        }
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
    showIssues(dialog, issues, file, false);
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


function original(parent, value, title) {
    const details = element('details', 'audit-original');
    details.append(element('summary', '', title), element('pre', '', stringify(value, null, 2)));
    parent.append(details);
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

function fileReport(file) {
    const root = element('section', 'file-report');
    const report = file.log._audit;
    warnings(root, file.warnings);
    if (file.supported && record(report)) {
        const scope = {file, audit:report};
        root.append(element('h2', '', typeof report.name === 'string' ? report.name : '审计报告'));
        const meta = [report.id, report.producer?.name, report.producer?.version].filter(x => typeof x === 'string').join(' · ');
        root.append(element('div', 'audit-muted',meta));
        const dates = [report.startedDateTime, report.endedDateTime].filter(x => typeof x === 'string').join(' — ');
        if (dates) root.append(element('div','audit-muted', dates));
        appendRich(root, report.description, scope);
        appendRich(root, report.information, scope);
        root.append(element('h3', '', '字段统计'), stats(report.summary, '报告中的字段数'));
        if (file.warnings.some(w => w.startsWith('summary.'))) {
            root.append(element('h3', '', '字段复核结果'), stats(file.summary, '根据字段树重新计算'));
        }
        root.append(element('h3', '', '请求统计 · 共 ' + file.summary.requests + ' 次'), stats(file.requestCounts, '整条请求的独立结论'));
        const count = file.requests.filter(Boolean).length;
        root.append(element('div','audit-muted', count + ' 次提供审计数据，' + (file.summary.requests - count) + ' 次未提供'));
        root.append(element('h3', '', '问题清单 · ' + file.issues.length));
        showIssues(root, file.issues, file, true);
    }
    original(root, report, '原始报告');
    return root;
}

function scriptPanel(file) {
    const root = element('section', 'audit-scripts');
    root.append(element('h2', '', '脚本'));
    const notes = file.warnings.filter(w => !file.supported || w.startsWith('_script'));
    warnings(root, notes);
    const scripts = file.log._script;
    if (!Array.isArray(scripts) || !scripts.length) root.append(element('p', 'audit-muted', '没有可展示的脚本'));
    else for (const script of scripts) {
        if (!record(script)) continue;
        const section = element('article');
        section.append(element('h3','',display(script.name)));
        if (file.supported) appendRich(section,script.description,{file});
        section.append(element('pre','',display(script.source)));
        root.append(section);
    }
    if (notes.length) original(root,scripts,'原始脚本');
    return root;
}

function renderPanel(parent, file, kind) {
    if (kind === 'context') { parent.append(contextPanel(file)); return; }
    const pages = [];
    if (own(file.log, '_audit')) pages.push(['报告', fileReport(file)]);
    if (own(file.log, '_script')) pages.push(['脚本', scriptPanel(file)]);
    if (pages.length === 1) { parent.append(pages[0][1]); return; }
    const tabs = element('div','audit-tabs');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label','审计');
    parent.append(tabs);
    function select(index) {
        pages.forEach(([,page], i) => {
            const tab = tabs.children[i];
            tab.setAttribute('aria-selected',String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            page.hidden = i !== index;
        });
    }
    pages.forEach(([title,page],i) => {
        const tab = button('audit-tab',title,() => select(i));
        tab.id = 'audit-tab-' + i;
        tab.setAttribute('role','tab');
        page.id = 'audit-page-' + i;
        page.setAttribute('role','tabpanel');
        page.setAttribute('aria-labelledby',tab.id);
        tab.setAttribute('aria-controls',page.id);
        tab.addEventListener('keydown',e => {
            if (['ArrowLeft','ArrowRight'].includes(e.key)) {
                e.preventDefault(); select(1 - i); tabs.children[1 - i].focus();
            }
        });
        tabs.append(tab);
        parent.append(page);
    });
    select(0);
}
module.exports = { prepareReports, reportCell, renderPanel, setupPlatformFilter };
