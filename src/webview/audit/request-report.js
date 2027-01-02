/* eslint-env browser */
const { display, displayValue, fieldValue, own, statusText, label, fieldLocation, hasVerdict, issueSource } = require('./audit-data');
const { element } = require('../dom');
const { icon, button, markDerived, appendRich, warnings, verdict, stats } = require('./audit-ui');
const { setupReportWindow } = require('./report-window');
const { attachValuePreview } = require('./audit-hover');

let activeReport;
function closeReport() {
    if (!activeReport) return;
    const { dialog, events } = activeReport;
    activeReport = null;
    events.abort();
    if (dialog.open && dialog.close) dialog.close();
    dialog.remove();
}
function dialogKeys(e) {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) { e.preventDefault(); closeReport(); }
}

function property(parent, title, value, scope) {
    const row = element('div');
    const content = element('dd');
    if (scope) appendRich(content, value, scope);
    else content.textContent = value;
    row.append(element('dt', '', title), content);
    parent.append(row);
}

function reportHeading(dialog, content, file, result) {
    const {entry, audit, displayId, platform, platformVersion} = result;
    const {method, url} = entry.request;
    const heading = element('header', 'audit-dialog-header');
    const title = element('h2', '', '请求报告');
    title.id = 'request-report-title';
    dialog.setAttribute('aria-labelledby', title.id);
    heading.append(icon('report'), title, element('span', 'report-number', '#' + displayId));
    const name = typeof result.name === 'string' && result.name.trim();
    if (name) heading.append(element('strong', 'report-name', name));
    const meta = element('div', 'audit-meta');
    const platformLabel = [platform, platformVersion].filter(Boolean).join(' ');
    const requestIssue = result.issues.find(issue => !issue.node);
    if (hasVerdict(file,audit) && (audit.status === 'passed' || (requestIssue && result.issues.length + result.missing.length > 1))) {
        meta.append(verdict(audit.status));
    }
    if (platformLabel) meta.append(element('span', 'report-platform', platformLabel));
    const close = button('audit-close', '', closeReport);
    close.setAttribute('aria-label', '关闭报告');
    close.append(icon('close'));
    heading.append(meta, close);
    dialog.append(heading);

    const info = element('details', 'report-info');
    const summary = element('summary');
    const more = element('span', 'report-more', '请求详情');
    more.append(icon('chevron-down'));
    summary.append(element('strong', 'report-method', method), element('code', 'report-url', url), more);
    const properties = element('dl', 'report-properties report-info-details');
    property(properties, 'URL', url);
    if (name) property(properties, '请求名称', name);
    if (!file.v2 && typeof audit?.id === 'string') property(properties, '审计 ID', audit.id);
    if (file.v2 && typeof audit?.code === 'string' && audit.code) property(properties, '错误码', audit.code);
    if (platformLabel) property(properties, '平台', platformLabel);
    const scope = {file, entry, audit};
    if (audit?.description) property(properties, '描述', audit.description, scope);
    if (audit?.information && !requestIssue) property(properties, '补充信息', audit.information, scope);
    info.append(summary, properties);
    content.append(info);
    if (result.warnings.length) {
        warnings(content, result.warnings);
        content.lastElementChild.open = false;
    }
    const count = Object.values(result.counts).reduce((total, n) => total + n, result.missing.length);
    if (!count && !file.hasReport) {
        dialog.classList.add('request-only');
        return;
    }
    const summaryRow = element('section', 'report-field-summary');
    const caption = element('h3', '', '字段统计');
    caption.append(element('span', 'audit-muted', count + ' 项'));
    summaryRow.append(caption, stats(result.counts, '字段统计', file.hasReport ? result.missing.length : undefined));
    content.append(summaryRow);
}

function issueDetails(parent, file, issue, data) {
    const {node, entry, pointer} = issue;
    const {audit, code} = issueSource(issue,file.requests[issue.index]);
    const scope = {file, entry, node, audit};
    if (node) {
        const values = element('dl', 'todo-comparison');
        property(values, '值', data.value);
        if (data.expected !== undefined) property(values, '预期值', data.expected);
        parent.append(values);
    }
    const details = element('dl', 'report-properties');
    if (file.v2 && code) property(details, '错误码', code);
    for (const [key,title] of [['information','补充信息'], ['description','描述'], ['inputs','输入'], ['algorithm','算法']]) {
        if ((!node && key !== 'information') || !audit?.[key]) continue;
        property(details, title, audit[key], scope);
    }
    if (data.owner) property(details, '归属', data.owner);
    if (node) {
        property(details, '字段路径', data.path);
        if (pointer) property(details, '引用路径', pointer);
    } else if (!details.childElementCount) property(details, '请求结论', label(issue.status));
    parent.append(details);
}

function todoRow(file, result, issue, index, columns) {
    const {node, status} = issue;
    const data = node ? fieldLocation(result, node) : {name:'整条请求', path:'整条请求'};
    if (node) {
        data.value = fieldValue(node);
        if (own(node.audit, 'expected')) data.expected = displayValue(node.audit.expected);
        if (node.audit?.ownership) data.owner = display(node.audit.ownership);
    }
    const {code} = issueSource(issue,result);
    if (file.v2 && code) data.code = code;
    const body = element('tbody', 'audit-issue');
    body.dataset.status = status;
    const row = body.insertRow();
    row.className = 'todo-row';
    if (node?.derived) markDerived(row);
    const detail = body.insertRow();
    detail.className = 'todo-detail';
    detail.id = 'todo-detail-' + index;
    detail.hidden = true;
    const content = detail.insertCell();
    content.colSpan = columns.length;

    function expand() {
        if (!content.childElementCount) issueDetails(content, file, issue, data);
        detail.hidden = !detail.hidden;
        toggle.setAttribute('aria-expanded', String(!detail.hidden));
        body.classList.toggle('expanded', !detail.hidden);
        // Include the summary in the scroll target. A detail taller than the
        // list then opens at its start, with the selected field still visible.
        if (!detail.hidden) body.scrollIntoView({block:'nearest', inline:'nearest'});
    }
    const toggle = button('todo-toggle', '', expand);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', detail.id);
    toggle.setAttribute('aria-label', [label(status), data.path, '详情'].join('，'));
    toggle.append(icon('chevron-right'));
    for (const [key, title] of columns) {
        if (!node && key !== 'name' && key !== 'status') continue;
        const cell = row.insertCell();
        cell.className = 'todo-' + key;
        if (key === 'status') {
            cell.append(verdict(status));
        } else {
            const text = element('span', data[key] === undefined ? 'audit-muted' : '', data[key] ?? '—');
            if (key === 'name') {
                cell.append(toggle);
                if (!node) cell.colSpan = columns.length - 1;
                const leaf = display(node?.name);
                if (node?.name != null && data.name !== leaf && data.name.endsWith(leaf)) {
                    text.replaceChildren(element('span', 'todo-parent', data.name.slice(0, -leaf.length)), element('span', '', leaf));
                    text.className = 'todo-nested';
                }
            }
            if (key === 'value' || key === 'expected') {
                cell.append(element('small', 'audit-muted', title));
                attachValuePreview(cell, data[key]);
            }
            cell.append(text);
        }
    }
    row.addEventListener('click', e => {
        if (!toggle.contains(e.target) && !window.getSelection()?.toString()) expand();
    });
    const search = [...Object.values(data), issue.pointer].join('\n').toLowerCase();
    return {body, status, search};
}

function todoList(file, result) {
    const issues = result.issues.concat(result.missing);
    const section = element('section', 'report-todos');
    const bar = element('header', 'todo-toolbar');
    const count = element('span', 'todo-count', issues.length);
    count.setAttribute('aria-live', 'polite');
    bar.append(element('h3', '', '待办'), count);
    const empty = element('div', 'todo-empty');
    section.append(bar);
    if (!issues.length) {
        empty.append(icon('checklist'), '暂无待办');
        section.append(empty);
        return section;
    }
    if (issues.length === 1 && !issues[0].node) {
        const {entry, status} = issues[0];
        const audit = result.audit;
        const card = element('article', 'audit-issue todo-request');
        const header = element('header');
        header.append(element('strong', '', '整条请求'), verdict(status));
        if (file.v2 && audit.code) header.append(element('code', '', display(audit.code)));
        card.append(header);
        appendRich(card, audit.information, {file, entry, audit});
        section.append(card);
        return section;
    }
    const table = element('table', 'todo-table');
    const columns = [['name','名称'], ['location','位置'], ['value','值']];
    if (issues.some(issue => own(issue.node?.audit,'expected'))) columns.push(['expected','预期值']);
    else table.classList.add('no-expected');
    if (issues.some(issue => issue.node?.audit?.ownership)) columns.push(['owner','归属']);
    columns.push(['status','审计结果']);
    table.setAttribute('aria-label', '请求待办');
    const header = table.createTHead().insertRow();
    for (const [key,title] of columns) {
        const th = element('th', 'todo-' + key, title);
        th.scope = 'col';
        header.append(th);
    }
    const rows = issues.map((issue, index) => todoRow(file, result, issue, index, columns));
    for (const {body} of rows) table.append(body);
    const scroll = element('div', 'todo-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', '待办列表');
    scroll.append(table);
    section.append(scroll);
    if (rows.length === 1) return section;
    section.append(empty);

    const filter = element('select', 'todo-filter');
    filter.setAttribute('aria-label', '按待办状态筛选');
    filter.append(new Option('全部状态', ''));
    for (const status of [...Object.keys(statusText),'missing']) {
        const n = rows.filter(row => row.status === status).length;
        if (n) filter.append(new Option(label(status) + ' (' + n + ')', status));
    }
    if (filter.options.length > 2) bar.append(filter);
    const search = element('label', 'todo-search');
    const input = element('input');
    input.type = 'search';
    input.placeholder = '搜索待办';
    input.setAttribute('aria-label', '搜索待办');
    search.append(icon('search'), input);
    bar.append(search);
    function apply() {
        const query = input.value.trim().toLowerCase();
        let shown = 0;
        for (const row of rows) {
            row.body.hidden = !!((filter.value && row.status !== filter.value) || !row.search.includes(query));
            if (!row.body.hidden) shown++;
        }
        count.textContent = shown === rows.length ? String(shown) : shown + ' / ' + rows.length;
        empty.hidden = shown !== 0;
        scroll.hidden = !shown;
        scroll.scrollTop = 0;
        // In short windows the whole body scrolls under the fixed title.
        const content = section.closest('.report-content');
        if (content?.scrollTop) content.scrollTop = Math.min(content.scrollTop, section.offsetTop);
    }
    empty.append(icon('search'), '没有匹配的待办');
    filter.addEventListener('change', apply);
    input.addEventListener('input', apply);
    apply();
    return section;
}

function openReport(file, result) {
    closeReport();
    const dialog = element('dialog', 'audit-dialog');
    const events = new AbortController();
    activeReport = { dialog, events };
    const content = element('div', 'report-content');
    content.tabIndex = 0;
    content.setAttribute('role', 'region');
    content.setAttribute('aria-label', '报告内容');
    reportHeading(dialog, content, file, result);
    content.append(todoList(file, result));
    dialog.append(content);
    setupReportWindow(dialog, events.signal);
    dialog.addEventListener('cancel', closeReport);
    dialog.addEventListener('click', e => {
        if (e.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeReport();
    });
    document.body.append(dialog);
    document.addEventListener('keydown', dialogKeys, {signal:events.signal});
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.querySelector('.audit-close').focus();
}

module.exports = { openReport, closeReport };
