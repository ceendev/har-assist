/* eslint-env browser */
const { display, stringify, own, statusText, label, countKey } = require('./audit-data');
const { element } = require('../dom');
const { renderFragment } = require('./audit-fragment');
const { highlightTree, classHighlighter } = require('@lezer/highlight');

function icon(name) {
    const node = element('span', 'codicon codicon-' + name);
    node.setAttribute('aria-hidden', 'true');
    return node;
}

function button(className, title, onClick) {
    const b = element('button', className, title);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
}
function markDerived(row) {
    row.classList.add('audit-derived');
    row.setAttribute('aria-description', '审计解析的子字段');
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
const statusIcons = {
    passed:'pass', failed:'error', unaudited:'question', unauditable:'circle-slash', error:'warning', missing:'circle-large-outline'
};

function verdict(status) {
    const el = element('span', 'audit-verdict', label(status));
    el.dataset.status = typeof status === 'string' ? status : '';
    if (own(statusIcons, el.dataset.status)) el.prepend(icon(statusIcons[status]));
    return el;
}
function stats(values, title, missing) {
    const group = element('div', 'audit-stats');
    group.setAttribute('aria-label', title);
    const statuses = Object.keys(statusText);
    // Omit the column only when field coverage was not checked.
    if (missing !== undefined) {
        statuses.push('missing');
        group.classList.add('has-missing');
    }
    for (const status of statuses) {
        const item = element('div');
        item.dataset.status = status;
        const count = status === 'missing' ? missing : values?.[countKey(status)];
        item.append(element('strong', '', display(count)), verdict(status));
        group.append(item);
    }
    return group;
}

function original(parent, value, title) {
    const details = element('details', 'audit-original');
    details.append(element('summary', '', title), element('pre', '', stringify(value, null, 2)));
    parent.append(details);
}

// Source is always inert text. Skip token spans for very large payloads.
function sourceView(text, language, title) {
    const source = element('pre','audit-source');
    source.tabIndex = 0;
    source.setAttribute('aria-label',title);
    if (text.length <= 200000) {
        let offset = 0;
        highlightTree(language.parser.parse(text), classHighlighter, (from,to,classes) => {
            source.append(text.slice(offset,from), element('span',classes,text.slice(from,to)));
            offset = to;
        });
        source.append(text.slice(offset));
    } else source.textContent = text;
    return source;
}

module.exports = { icon, button, markDerived, appendRich, warnings, verdict, stats, original, sourceView };
