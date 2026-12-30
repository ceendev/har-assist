/* eslint-env browser */
const { display, displayValue, label, childFields } = require('./audit-data');
const { renderFragment } = require('./audit-fragment');

function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}
const columns = [
    ['名称', 155], ['值', 120], ['描述', 130], ['归属', 102], ['输入', 158],
    ['算法', 150], ['预期值', 118], ['审计结果', 98], ['补充信息', 165]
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
        const children = childFields(node);
        const a = node.audit || {};
        const row = body.insertRow();
        row.dataset.depth = depth;
        const name = element('div', 'audit-name');
        name.style.setProperty('--depth', depth);
        row.insertCell().append(name);
        if (children.length) {
            const toggle = element('button', 'audit-toggle');
            toggle.type = 'button';
            toggle.setAttribute('aria-label', '展开或折叠 ' + display(node.name));
            toggle.setAttribute('aria-expanded', 'true');
            toggle.addEventListener('click', () => {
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
            name.append(toggle);
            for (let i = children.length - 1; i >= 0; i--) stack.push({node: children[i], depth: depth + 1});
        } else name.classList.add('audit-leaf');
        name.append(element('span', '', display(node.name)));
        row.insertCell().textContent = displayValue(node.value);
        const context = { ...scope, node, audit:node.audit };
        renderFragment(row.insertCell(), a.description, context);
        row.insertCell().textContent = display(a.ownership);
        renderFragment(row.insertCell(), a.inputs, context);
        renderFragment(row.insertCell(), a.algorithm, context);
        row.insertCell().textContent = displayValue(a.expected);
        const result = element('span', 'audit-verdict', label(a.status));
        result.dataset.status = typeof a.status === 'string' ? a.status : '';
        row.insertCell().append(result);
        renderFragment(row.insertCell(), a.information, context);
    }
    viewport.append(table);
    container.replaceChildren(viewport);
}
module.exports = { renderTable, element };
