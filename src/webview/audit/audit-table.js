/* eslint-env browser */
const { display, displayValue, fieldValue, label, tableChildren, hasVerdict } = require('./audit-data');
const { markDerived } = require('./audit-ui');
const { renderNoteCell, attachValuePreview } = require('./audit-hover');
const { element } = require('../dom');

const columns = [
    ['名称', 155], ['值', 120], ['预期值', 118], ['归属', 102], ['描述', 130],
    ['输入', 158], ['算法', 150], ['补充信息', 165], ['审计结果', 98]
];
function resizeColumn(cell, col, name, size, updateWidth) {
    const grip = element('span', 'audit-resizer');
    grip.tabIndex = 0;
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-label', '调整' + name + '列宽');
    grip.setAttribute('aria-orientation', 'vertical');
    grip.setAttribute('aria-valuemin', '72');
    function resize(width) {
        const previous = size;
        size = Math.max(72, Math.round(width));
        col.style.width = size + 'px';
        grip.setAttribute('aria-valuenow', size);
        updateWidth(size - previous);
    }
    resize(size);
    grip.addEventListener('keydown', e => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        resize(size + (e.key === 'ArrowLeft' ? -12 : 12));
    });
    grip.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture?.(e.pointerId);
        const x = e.clientX, start = size;
        const move = ev => resize(start + ev.clientX - x);
        function stop() {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', stop);
            window.removeEventListener('pointercancel', stop);
            window.removeEventListener('blur', stop);
        }
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', stop);
        window.addEventListener('pointercancel', stop);
        window.addEventListener('blur', stop);
    });
    cell.append(grip);
}

function renderTable(container, nodes, scope) {
    const viewport = element('div', 'audit-viewport');
    viewport.tabIndex = 0;
    const table = element('table', 'audit-table');
    const cols = element('colgroup');
    table.append(cols);
    const header = table.createTHead().insertRow();
    let width = columns.reduce((s, [, w]) => s + w, 0);
    columns.forEach(([title, initial]) => {
        const col = element('col'), th = element('th', '', title);
        th.scope = 'col';
        cols.append(col);
        header.append(th);
        resizeColumn(th, col, title, initial, delta => {
            width += delta;
            table.style.width = width + 'px';
        });
    });
    const body = table.createTBody();
    const stack = nodes.map(node => ({ node, depth: 0 })).reverse();
    while (stack.length) {
        const { node, depth } = stack.pop();
        const children = tableChildren(node);
        const a = node.audit || {};
        const row = body.insertRow();
        row.dataset.depth = depth;
        if (node.derived) markDerived(row);
        const name = element('div', 'audit-name');
        name.style.setProperty('--depth', depth);
        row.insertCell().append(name);
        if (children.length) {
            const toggle = element('button', 'audit-toggle');
            toggle.type = 'button';
            toggle.setAttribute('aria-label', '展开或折叠 ' + display(node.name));
            toggle.setAttribute('aria-expanded', 'true');
            toggle.addEventListener('click', event => {
                // A double-click on the arrow has already toggled it once.
                if (event.detail > 1) return;
                const open = toggle.getAttribute('aria-expanded') !== 'true';
                toggle.setAttribute('aria-expanded', String(open));
                let hiddenBelow = open ? Infinity : depth;
                for (let r = row.nextElementSibling; r && Number(r.dataset.depth) > depth; r = r.nextElementSibling) {
                    const level = Number(r.dataset.depth);
                    if (level <= hiddenBelow) hiddenBelow = Infinity;
                    r.hidden = level > hiddenBelow;
                    if (!r.hidden && r.querySelector('.audit-toggle[aria-expanded="false"]')) hiddenBelow = level;
                }
            });
            row.addEventListener('dblclick', event => {
                // Interactive notes can contain controls inside a shadow root.
                if (event.button !== 0 || event.defaultPrevented || event.composedPath().some(el =>
                    el.matches?.('button, input, select, textarea, label, summary'))) return;
                toggle.click();
            });
            name.append(toggle);
            for (let i = children.length - 1; i >= 0; i--) stack.push({node: children[i], depth: depth + 1});
        } else name.classList.add('audit-leaf');
        name.append(element('span', '', display(node.name)));
        // An individual scalar keeps its original value even when an audit
        // adds children. Expanded containers already show their data below.
        const group = node.bodyGroup || (node.rawJSON !== undefined && node.children?.length);
        for (const text of [group ? '-' : fieldValue(node), displayValue(a.expected)]) {
            const cell = row.insertCell();
            cell.textContent = text;
            attachValuePreview(cell, text);
        }
        row.insertCell().textContent = display(a.ownership);
        const context = { ...scope, node, audit:node.audit };
        for (const text of [a.description, a.inputs, a.algorithm, a.information]) {
            renderNoteCell(row.insertCell(), text, context);
        }
        const status = node.missing ? 'missing' : hasVerdict(scope.file,a) ? a.status : '';
        const result = element('span', 'audit-verdict', label(status));
        result.dataset.status = status;
        row.insertCell().append(result);
    }
    viewport.append(table);
    container.replaceChildren(viewport);
}
module.exports = { renderTable };
