/* eslint-env browser */
const { fieldValue } = require('./audit-data');
const { renderFragment } = require('./audit-fragment');
const { connectPreview } = require('./audit-interaction');

// Only one preview is open per WebView. Mount it outside the nested scroll panes.
let active;
function dismiss() {
    if (!active) return;
    clearTimeout(active.show);
    clearTimeout(active.hide);
    active.events.abort();
    active.observer?.disconnect();
    active.popup.remove();
    active = null;
}

function place(popup, cell) {
    const box = cell.getBoundingClientRect();
    const viewport = cell.closest('.audit-viewport').getBoundingClientRect();
    const top = Math.max(0, box.top, viewport.top);
    const bottom = Math.min(innerHeight, box.bottom, viewport.bottom);
    const margin = 8;
    const above = top > innerHeight - bottom;
    const room = (above ? top : innerHeight - bottom) - margin;
    popup.style.maxHeight = Math.max(0, Math.min(room, innerHeight * 0.55)) + 'px';
    popup.style.top = above ? 'auto' : bottom + 'px';
    popup.style.bottom = above ? (innerHeight - top) + 'px' : 'auto';
    const center = (Math.max(box.left, viewport.left) + Math.min(box.right, viewport.right)) / 2;
    const width = popup.offsetWidth;
    popup.style.left = Math.max(margin, Math.min(center - width / 2, innerWidth - margin - width)) + 'px';
}

function showContent(popup, content, signal) {
    const source = content.querySelector('.audit-fragment');
    if (!source) {
        popup.textContent = content.textContent;
        return;
    }
    // Copy only the sanitized, interpolated DOM and the permitted interactions.
    const host = source.cloneNode(true);
    const preview = host.attachShadow({mode:'open'});
    for (const node of source.shadowRoot.childNodes) preview.append(node.cloneNode(true));
    connectPreview(source.shadowRoot, preview, signal);
    popup.append(host);
}

function enter(cell, content) {
    if (active?.cell === cell) {
        clearTimeout(active.hide);
        return;
    }
    dismiss();
    const popup = document.createElement('div');
    popup.className = 'audit-hover';
    if (content.classList.contains('audit-cell-json')) popup.classList.add('audit-hover-json');
    popup.tabIndex = 0;
    popup.setAttribute('role', 'region');
    popup.setAttribute('aria-label', cell.closest('table').tHead.rows[0].cells[cell.cellIndex].textContent);
    const events = new AbortController();
    const options = { capture:true, signal:events.signal };
    const current = active = { cell, popup, events };
    const inside = target => target instanceof Node && (cell.contains(target) || popup.contains(target));
    function leave(event) {
        if (inside(event.relatedTarget)) return;
        if (!popup.isConnected) return dismiss();
        clearTimeout(current.hide);
        current.hide = setTimeout(dismiss, 180);
    }
    cell.addEventListener('mouseout', leave, options);
    popup.addEventListener('mouseout', leave, options);
    popup.addEventListener('mouseover', () => clearTimeout(current.hide), options);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); }, options);
    document.addEventListener('scroll', e => { if (e.target.contains(cell)) dismiss(); }, options);
    document.addEventListener('click', e => { if (!inside(e.target)) dismiss(); }, options);
    window.addEventListener('resize', dismiss, options);
    window.addEventListener('blur', dismiss, {signal:events.signal});
    window.addEventListener('pagehide', dismiss, options);
    current.show = setTimeout(() => {
        if (!cell.isConnected) return dismiss();
        showContent(popup, content, events.signal);
        document.body.append(popup);
        place(popup, cell);
        if (typeof ResizeObserver === 'function') {
            current.observer = new ResizeObserver(() => {
                if (active !== current) return;
                if (!cell.isConnected || !cell.getClientRects().length) return dismiss();
                place(popup,cell);
            });
            current.observer.observe(cell);
            current.observer.observe(popup);
        }
    }, 240);
}

function previewContent(cell, className) {
    const content = document.createElement('div');
    content.className = className;
    cell.append(content);
    cell.addEventListener('mouseover', () => enter(cell, content));
    return content;
}

function renderNoteCell(cell, text, context) {
    if (typeof text !== 'string' || !text.trim()) return renderFragment(cell, text, context);
    renderFragment(previewContent(cell,'audit-cell-note'), text, context);
}

function renderValueCell(cell, node) {
    // A captured value is always literal data, even if it contains markup.
    const content = node.rawJSON === undefined ? cell : previewContent(cell,'audit-cell-json');
    content.textContent = fieldValue(node);
}

module.exports = { renderNoteCell, renderValueCell };
