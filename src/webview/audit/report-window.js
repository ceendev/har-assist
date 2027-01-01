/* eslint-env browser */
const { button, icon } = require('./audit-ui');
const { element } = require('../dom');

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

// Resizing keeps the opposite edge anchored, even near the viewport boundary.
function dragBounds({box, target, x, y}, event) {
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    const edge = target.dataset.edge;
    if (!edge) {
        return {
            left:clamp(box.left + dx, 0, window.innerWidth - box.width),
            top:clamp(box.top + dy, 0, window.innerHeight - box.height),
            width:box.width, height:box.height
        };
    }
    const minWidth = Math.min(340, box.width);
    const minHeight = Math.min(240, box.height);
    const left = edge.includes('w') ? clamp(box.left + dx, 0, box.right - minWidth) : box.left;
    const top = edge.includes('n') ? clamp(box.top + dy, 0, box.bottom - minHeight) : box.top;
    const right = edge.includes('e') ? clamp(box.right + dx, box.left + minWidth, window.innerWidth) : box.right;
    const bottom = edge.includes('s') ? clamp(box.bottom + dy, box.top + minHeight, window.innerHeight) : box.bottom;
    return {left, top, width:right - left, height:bottom - top};
}

// Compact reports scroll the body, taller ones scroll just the list. Keep
// the same row in view when it changes height or moves to the other scroller.
function rememberScroll(dialog) {
    const content = dialog.querySelector('.report-content');
    const list = dialog.querySelector('.todo-scroll, .todo-request');
    const scroller = () => !list || dialog.classList.contains('short') ? content : list;
    function firstLine(view) {
        const toolbar = view === content ? dialog.querySelector('.todo-toolbar').offsetHeight : 0;
        const head = dialog.querySelector('.todo-table thead')?.offsetHeight || 0;
        // In the stacked layout the column titles are visually hidden.
        return view.getBoundingClientRect().top + view.clientTop + toolbar + (head > 1 ? head : 0);
    }
    const from = scroller();
    const distance = from.scrollHeight - from.clientHeight;
    if (distance <= 0) return;
    const progress = distance - from.scrollTop <= 1 ? 1 : from.scrollTop / distance;
    const box = from.getBoundingClientRect();
    const top = firstLine(from);
    const row = document.elementFromPoint?.(box.left + box.width / 2, top + 2)?.closest('.todo-table tbody');
    const offset = row ? top - row.getBoundingClientRect().top : 0;
    return () => {
        const to = scroller();
        if (row && !row.hidden && progress > 0 && progress < 1) {
            to.scrollTop += row.getBoundingClientRect().top - firstLine(to) + offset;
        } else {
            to.scrollTop = progress * (to.scrollHeight - to.clientHeight);
        }
    };
}

function setupReportWindow(dialog, signal) {
    const heading = dialog.querySelector('.audit-dialog-header');
    const maximize = button('audit-maximize', '', toggle);
    heading.querySelector('.audit-close').before(maximize);
    let normal, drag, beforeMaximize;
    let resized = false;

    // Keep the preferred rectangle when an editor split temporarily shrinks.
    // Until the user drags, CSS can size the dialog to the current report.
    function layout() {
        const rect = !dialog.classList.contains('maximized') && normal;
        // Moving a content-sized window must not compress its title or rows.
        const available = rect && resized ? Math.min(rect.height, window.innerHeight) : window.innerHeight;
        dialog.classList.toggle('compact', available <= 630);
        dialog.classList.toggle('short', available <= 460);
        dialog.classList.toggle('positioned', !!rect);
        if (!rect) {
            for (const key of ['left', 'top', 'width', 'height']) dialog.style.removeProperty(key);
            return;
        }
        const width = Math.min(rect.width, window.innerWidth);
        const height = Math.min(rect.height, window.innerHeight);
        dialog.style.left = clamp(rect.left, 0, window.innerWidth - width) + 'px';
        dialog.style.top = clamp(rect.top, 0, window.innerHeight - height) + 'px';
        dialog.style.width = width + 'px';
        dialog.style.height = height + 'px';
    }

    function stop(event) {
        if (!drag || (event?.pointerId != null && event.pointerId !== drag.id)) return;
        const {target, id, restore} = drag;
        drag = null;
        if (target.hasPointerCapture?.(id)) target.releasePointerCapture(id);
        if (!signal.aborted) restore?.();
    }
    function start(event) {
        if (drag || event.button !== 0 || event.isPrimary === false || event.target.closest('button') ||
            dialog.classList.contains('maximized')) return;
        event.preventDefault();
        const target = event.currentTarget;
        drag = {target, id:event.pointerId, x:event.clientX, y:event.clientY, box:dialog.getBoundingClientRect()};
        if (target.dataset.edge) drag.restore = rememberScroll(dialog);
        if (event.isTrusted) target.setPointerCapture?.(event.pointerId);
    }
    function move(event) {
        if (!drag || event.pointerId !== drag.id) return;
        if (drag.target.dataset.edge) resized = true;
        normal = dragBounds(drag, event);
        layout();
    }
    heading.addEventListener('pointerdown', start);
    for (const edge of ['n','e','s','w','ne','nw','se','sw']) {
        const handle = element('span', 'report-resize');
        handle.dataset.edge = edge;
        handle.style.cursor = edge + '-resize';
        handle.setAttribute('aria-hidden', 'true');
        handle.addEventListener('pointerdown', start);
        dialog.append(handle);
    }
    dialog.addEventListener('lostpointercapture', stop);
    window.addEventListener('pointermove', move, {signal});
    for (const type of ['pointerup','pointercancel','blur']) window.addEventListener(type, stop, {signal});
    signal.addEventListener('abort', stop);
    window.addEventListener('resize', () => {
        stop();
        const restore = rememberScroll(dialog);
        layout();
        restore?.();
    }, {signal});

    function setMaximized(full) {
        stop();
        dialog.classList.toggle('maximized', full);
        maximize.setAttribute('aria-pressed', String(full));
        maximize.setAttribute('aria-label', full ? '还原报告' : '最大化报告');
        maximize.replaceChildren(icon(full ? 'screen-normal' : 'screen-full'));
        layout();
    }
    function toggle() {
        const full = !dialog.classList.contains('maximized');
        const restore = rememberScroll(dialog);
        if (full) beforeMaximize = restore;
        setMaximized(full);
        (restore || beforeMaximize)?.();
    }
    setMaximized(false);
    heading.addEventListener('dblclick', event => {
        if (!event.target.closest('button')) toggle();
    });
}

module.exports = { setupReportWindow };
