/* eslint-env browser */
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

function place(popup, cell, pointerY) {
    const box = cell.getBoundingClientRect();
    const viewport = cell.closest('.audit-viewport, .todo-scroll').getBoundingClientRect();
    // Modal dialogs live in the top layer. Position their previews
    // relative to the dialog instead of the browser viewport.
    const frame = popup.closest('dialog')?.getBoundingClientRect() ||
        {top:0, left:0, width:innerWidth, height:innerHeight};
    let top = Math.max(0, Math.max(box.top, viewport.top) - frame.top);
    let bottom = Math.min(frame.height, Math.min(box.bottom, viewport.bottom) - frame.top);
    const margin = 8;
    // A long value can fill the viewport. Leave the pointer clear while
    // allowing the preview to overlap the rest of that tall row.
    if (bottom - top > frame.height / 2) {
        top = pointerY - frame.top - margin;
        bottom = pointerY - frame.top + margin;
    }
    const above = top > frame.height - bottom;
    const room = (above ? top : frame.height - bottom) - margin;
    popup.style.maxHeight = Math.max(0, Math.min(room, frame.height * 0.55)) + 'px';
    popup.style.top = above ? 'auto' : bottom + 'px';
    popup.style.bottom = above ? (frame.height - top) + 'px' : 'auto';
    const center = (Math.max(box.left, viewport.left) + Math.min(box.right, viewport.right)) / 2 - frame.left;
    const width = popup.offsetWidth;
    popup.style.left = Math.max(margin, Math.min(center - width / 2, frame.width - margin - width)) + 'px';
}

function showContent(popup, content, signal) {
    // Captured and expected values are literal data, including any HTML
    // or template syntax. Only note cells use rendered fragments.
    if (typeof content === 'string') {
        popup.classList.add('audit-hover-value');
        popup.textContent = content;
        return;
    }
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

function enter(cell, content, pointerY) {
    if (active?.cell === cell) {
        clearTimeout(active.hide);
        return;
    }
    dismiss();
    const dialog = cell.closest('dialog');
    const popup = document.createElement('div');
    popup.className = 'audit-hover';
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
    cell.addEventListener('mousemove', e => {
        if (!popup.isConnected) pointerY = e.clientY;
    }, options);
    popup.addEventListener('mouseout', leave, options);
    popup.addEventListener('mouseover', () => clearTimeout(current.hide), options);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.isComposing) return;
        if (dialog && popup.isConnected) e.preventDefault();
        dismiss();
    }, options);
    document.addEventListener('scroll', e => {
        // A final scroll event may follow mouseover at the new position.
        if (e.target.contains(cell) && (popup.isConnected || !cell.matches(':hover'))) dismiss();
    }, options);
    document.addEventListener('click', e => {
        if (!inside(e.target) || (dialog && cell.contains(e.target))) dismiss();
    }, options);
    window.addEventListener('resize', dismiss, options);
    window.addEventListener('blur', dismiss, {signal:events.signal});
    window.addEventListener('pagehide', dismiss, options);
    current.show = setTimeout(() => {
        if (!cell.isConnected) return dismiss();
        showContent(popup, content, events.signal);
        (dialog || document.body).append(popup);
        place(popup, cell, pointerY);
        if (typeof ResizeObserver === 'function') {
            current.observer = new ResizeObserver(() => {
                if (active !== current) return;
                if (!cell.isConnected || !cell.getClientRects().length) return dismiss();
                place(popup, cell, pointerY);
            });
            current.observer.observe(cell);
            current.observer.observe(popup);
        }
    }, 240);
}

function attachValuePreview(cell, text) {
    // Actual strings containing either dash are displayed with quotes.
    if (text === undefined || text === '-' || text === '—') return;
    cell.addEventListener('mouseover', e => enter(cell, text, e.clientY));
}

function renderNoteCell(cell, text, context) {
    if (typeof text !== 'string' || !text.trim()) return renderFragment(cell, text, context);
    const content = document.createElement('div');
    content.className = 'audit-cell-note';
    renderFragment(content, text, context);
    cell.append(content);
    cell.addEventListener('mouseover', e => enter(cell, content, e.clientY));
}

module.exports = { renderNoteCell, attachValuePreview };
