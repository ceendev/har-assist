/* eslint-env browser */
const { record, own, display, displayValue, fieldValue, statusText, validStatus, countKey, label, fieldLocation, stringify } = require('./audit-data');
const { element } = require('../dom');
const { setupPlatformFilter } = require('../toolbar/platform-filter');
const { icon, button, markDerived, appendRich, warnings, verdict, stats, sourceView } = require('./audit-ui');
const { jsonLanguage } = require('@codemirror/lang-json');

function reportHeader(file, report) {
    const header = element('header', 'report-header');
    const title = element('div','report-title');
    title.append(icon('report'), element('h2','',typeof report.name === 'string' && report.name.trim() ? report.name : '审计报告'));
    if (file.v2 && validStatus(report.status)) title.append(verdict(report.status));
    if (report.version) title.append(element('span','report-version','HAR Audit ' + display(report.version)));
    header.append(title);
    const meta = element('dl','report-meta');
    function property(name, value, date = false) {
        if (typeof value !== 'string' || !value.trim()) return;
        const group = element('div');
        const text = date ? value.replace(/(\d)T(\d)/,'$1 $2').replace(/\.000(?=Z|[+-])/,'').replace(/Z$/, ' UTC') : value;
        const item = element('dd','',text);
        item.title = value;
        group.append(element('dt','',name),item);
        meta.append(group);
    }
    property('审计 ID',report.id);
    property('生成工具',[report.producer?.name,report.producer?.version].filter(x => typeof x === 'string').join(' '));
    property('开始时间',report.startedDateTime,true);
    property('结束时间',report.endedDateTime,true);
    if (meta.childElementCount) header.append(meta);
    const scope = {file,audit:report};
    appendRich(header,report.description,scope);
    appendRich(header,report.information,scope);
    if (file.v2 && typeof report.comment === 'string' && report.comment.trim()) {
        header.append(element('div','report-comment',report.comment));
    }
    return header;
}

function requestCoverage(file) {
    const total = file.summary.requests;
    const provided = file.requests.filter(r => r?.provided).length;
    const section = element('section','coverage-section');
    const cards = element('div','request-coverage');
    section.append(element('h3','','请求审计'),cards);
    for (const [name,value,symbol] of [
        ['总请求',total,'list-unordered'],
        ['提供审计',provided,'checklist'],
        ['未提供审计',total - provided,'circle-slash']
    ]) {
        const card = element('div','coverage-card');
        const amount = element('div','coverage-count');
        amount.append(element('strong','',value),element('span','','次'));
        card.append(icon(symbol),element('span','coverage-label',name),amount);
        cards.append(card);
    }
    return section;
}

function summarySection(title, values, description, requests = false, missing = 0) {
    const section = element('section','report-summary ' + (requests ? 'request-summary' : 'field-summary'));
    const heading = element('header');
    heading.append(element('h3','',title));
    const numbers = Object.keys(statusText).map(key => values?.[countKey(key)]);
    if (numbers.every(n => Number.isSafeInteger(n) && n >= 0)) {
        const count = numbers.reduce((a,b) => a + b,missing);
        heading.append(element('span','audit-muted',requests ? '有独立结论 ' + count + ' 次' : '共 ' + count + ' 项'));
    }
    section.append(heading,stats(values,description,missing));
    return section;
}

function groupIssues(file) {
    const groups = [];
    const matches = new Map();
    for (const issue of file.issues.concat(file.missing)) {
        const {status,entry,item,node,fileLevel} = issue;
        // Only legacy external references need ID resolution. V2 issues and
        // locally observed gaps are tied directly to the recorded occurrence.
        const request = issue.index !== undefined ? file.requests[issue.index] : entry && file.ids.get(item.requestId);
        const level = fileLevel ? 'file' : !request ? 'unresolved' : node ? 'field' : 'request';
        const named = typeof request?.name === 'string' && request.name.trim();
        const name = request ? named || '请求 #' + request.displayId : fileLevel ? '文件级异常' : '无法定位';
        const path = node ? fieldLocation(request,node).path : request ? '整条请求' : display(item?.pointer ?? item?.code);
        const owner = node?.audit?.ownership;
        const derived = !!node?.derived;
        const code = item?.code ?? (node ? node.audit : request?.audit)?.code;
        // Never guess matches for file errors, bad pointers or anonymous requests.
        const key = request && named && JSON.stringify([
            request.platform, request.platformVersion, name, level, path, issue.pointer, derived, owner, status, code
        ]);
        let group = key && matches.get(key);
        if (!group) {
            group = {status,level,name,path,derived,owner,request,hits:[]};
            if (key) matches.set(key,group);
            groups.push(group);
        }
        group.hits.push({issue,request});
    }
    return groups;
}

function occurrence(file, {issue,request}) {
    const {entry,item,node,pointer} = issue;
    const audit = node ? node.audit : request?.audit;
    const hit = element('article','issue-occurrence');
    const heading = element('div','occurrence-meta');
    if (request) heading.append(element('strong','','#' + request.displayId));
    const id = file.v2 ? undefined : item?.requestId ?? request?.audit?.id;
    if (id != null) heading.append(element('code','',display(id)));
    const code = item?.code ?? audit?.code;
    if (code != null) heading.append(element('code','issue-code',display(code)));
    if (heading.childElementCount) hit.append(heading);
    if (pointer || item?.pointer != null) hit.append(element('code','audit-pointer',display(pointer || item.pointer)));
    if (node) {
        const comparison = element('div','issue-compare');
        const value = (name,v) => {
            const field = element('div','issue-value');
            field.append(element('span','audit-muted',name),element('code','',v));
            comparison.append(field);
        };
        value('值',fieldValue(node));
        if (own(audit,'expected')) value('预期值',displayValue(audit.expected));
        hit.append(comparison);
    }
    const scope = {file,entry,node,audit:audit || file.report};
    appendRich(hit, audit?.information, scope);
    if (item?.information !== audit?.information) appendRich(hit, item?.information, scope);
    if (!hit.childElementCount) hit.append(element('span','audit-muted','请在原始报告中核对该条记录'));
    return hit;
}

const columns = ['状态','平台','请求','字段路径','归属','出现次数','请求编号'];
function issueRow(file, group, i) {
    const {status,level,name,path,owner,request,hits} = group;
    const body = element('tbody','audit-issue');
    body.dataset.status = status;
    body.dataset.level = level;
    const row = element('tr','issue-row');
    if (group.derived) markDerived(row);
    const detail = element('tr','issue-detail');
    detail.id = 'issue-details-' + i;
    detail.hidden = true;
    const content = detail.insertCell();
    content.colSpan = columns.length;

    function expand() {
        if (!content.childElementCount) {
            for (const hit of hits) content.append(occurrence(file,hit));
        }
        detail.hidden = !detail.hidden;
        toggle.setAttribute('aria-expanded',String(!detail.hidden));
        body.classList.toggle('expanded',!detail.hidden);
    }
    const toggle = button('issue-toggle','',expand);
    toggle.setAttribute('aria-controls',detail.id);
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-label',[label(status),name,path,'详情'].join('，'));
    toggle.append(icon('chevron-right'),verdict(status));

    row.insertCell().append(toggle);
    const platform = row.insertCell();
    platform.append(element('span','',request?.platform || '—'));
    if (request?.platformVersion) platform.append(element('span','issue-version',request.platformVersion));
    row.insertCell().textContent = name;
    row.insertCell().append(element('code','issue-path',path));
    row.insertCell().append(owner ? element('span','issue-owner',display(owner)) : element('span','audit-muted','—'));
    row.insertCell().textContent = hits.length + ' 次';
    const ids = row.insertCell();
    const numbers = [...new Set(hits.filter(x => x.request).map(x => x.request.displayId))];
    for (const n of numbers.slice(0,3)) ids.append(element('span','issue-id','#' + n));
    if (numbers.length > 3) ids.append(element('span','audit-muted','+' + (numbers.length - 3)));
    if (!numbers.length) ids.textContent = display(hits[0].issue.item?.requestId);
    row.addEventListener('click',e => {
        if (!toggle.contains(e.target) && !window.getSelection()?.toString()) expand();
    });
    body.append(row,detail);
    return body;
}

function issueList(file) {
    const groups = groupIssues(file);
    const section = element('section','issue-list');
    const bar = element('header','issue-toolbar');
    const counts = element('div','issue-counts');
    counts.setAttribute('aria-live','polite');
    bar.append(element('h3','','问题清单'),counts);
    section.append(bar);
    if (!groups.length) {
        section.append(element('div','issue-empty','暂无待办'));
        return section;
    }
    const filters = element('div','issue-filters');
    filters.setAttribute('role','group');
    filters.setAttribute('aria-label','按问题状态筛选');
    const platform = element('div','platform-filter');
    bar.append(filters,platform);
    const table = element('table','issue-table');
    table.setAttribute('aria-label','问题清单');
    const header = table.createTHead().insertRow();
    for (const title of columns) {
        const col = element('th','',title);
        col.scope = 'col';
        header.append(col);
    }
    const rows = groups.map((group,i) => {
        const row = issueRow(file,group,i);
        table.append(row);
        return row;
    });
    const options = ['all','failed','unaudited','unauditable','error'];
    if (file.missing.length) options.push('missing');
    const empty = element('div','issue-empty','没有符合筛选条件的问题');
    let active = 'all';
    const matches = setupPlatformFilter(groups.map(group => group.request),filter,platform);
    function filter() {
        let shown = 0, hits = 0;
        const totals = Object.fromEntries(options.map(key => [key,0]));
        groups.forEach((group,i) => {
            const match = !matches || matches(i);
            if (match) { totals.all++; totals[group.status]++; }
            rows[i].hidden = !match || (active !== 'all' && active !== group.status);
            if (!rows[i].hidden) { shown++; hits += group.hits.length; }
        });
        empty.hidden = !!shown;
        table.hidden = !shown;
        counts.replaceChildren(element('strong','',shown + ' 项'),element('span','audit-muted','共出现 ' + hits + ' 次'));
        for (const b of filters.children) {
            const key = b.dataset.issueFilter;
            b.setAttribute('aria-pressed',String(key === active));
            b.lastElementChild.textContent = totals[key];
            b.disabled = key !== 'all' && totals[key] === 0;
        }
    }
    for (const key of options) {
        const tab = button('issue-filter',key === 'all' ? '全部' : label(key),() => { active = key; filter(); });
        tab.append(element('span'));
        tab.dataset.issueFilter = key;
        filters.append(tab);
    }
    section.append(table,empty);
    filter();
    return section;
}

function fileReport(file) {
    const page = element('section','file-report');
    const visual = element('div','report-visual');
    const raw = element('div','report-raw');
    page.append(visual,raw);
    const report = file.report;
    const supported = file.supported && record(report);
    if (supported) {
        visual.append(reportHeader(file,report));
        warnings(visual,file.warnings);
        const totals = element('div','report-summaries');
        totals.append(summarySection('请求统计',file.requestCounts,'整条请求的独立结论',true));
        totals.append(summarySection('字段统计',file.v2 ? file.summary : report.summary,'报告字段及本地发现的审计缺失',false,file.missing.length));
        if (file.warnings.some(w => w.startsWith('summary.'))) {
            totals.append(summarySection('字段复核结果',file.summary,'根据字段树重新计算'));
        }
        visual.append(requestCoverage(file),totals,issueList(file));
    } else warnings(raw,file.warnings);

    const tools = element('div','report-modes');
    tools.setAttribute('role','group');
    tools.setAttribute('aria-label','报告视图模式');
    function select(mode) {
        visual.hidden = mode !== 'visual';
        raw.hidden = mode !== 'raw';
        for (const b of tools.children) b.setAttribute('aria-pressed',String(b.dataset.reportMode === mode));
        if (!raw.hidden && !raw.querySelector('pre')) {
            raw.append(sourceView(stringify(report,null,2),jsonLanguage,'原始报告 JSON'));
        }
    }
    for (const [mode,title,symbol] of [['visual','可视报告','graph'],['raw','原始报告','json']]) {
        const b = button('report-mode',title,() => select(mode));
        b.prepend(icon(symbol));
        b.dataset.reportMode = mode;
        b.disabled = mode === 'visual' && !supported;
        tools.append(b);
    }
    select(supported ? 'visual' : 'raw');
    return {title:'报告',page,tools};
}

module.exports = { fileReport };
