const assert = require('node:assert/strict');
const { test } = require('node:test');
const { entry, createHost, openDOM } = require('./helpers/body-webview');

test('Inspector shows the original list ID for identical URLs and copies only the URL', async t => {
    const host = createHost();
    const first = entry();
    first.request.url = 'https://example.test/other';
    const repeated = entry();
    repeated._id = 99;
    const ui = await openDOM(t, host.main, [first, repeated, repeated]);
    const search = ui.query('.search');
    search.value = '/api';
    search.dispatchEvent(new ui.window.Event('input', { bubbles: true }));
    ui.click('.request-items [index="1"] .request-id', true);
    const badge = ui.query('.inspector-bar .inspector-id-badge');
    assert.ok(badge);
    assert.equal(badge.textContent, '#2');
    assert.equal(ui.query('.request-item.selected .request-id').textContent, '2');
    ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.equal(badge.textContent, '#3');
    assert.equal(ui.query('.request-item.selected .request-id').textContent, '3');
    assert.equal(ui.query('.inspector-panel-url').textContent, repeated.request.url);
    ui.click('.inspector-panel-url', true);
    await Promise.all(ui.pending);
    assert.deepEqual(host.copiedTexts, [repeated.request.url]);
    ui.click('.request-items [index="1"] .request-id');
    assert.equal(badge.textContent, '#2');
    ui.click('.inspector-close');
    assert.equal(badge.textContent, '');
});

test('URL dragging never copies, double-click and Enter copy the whole URL and await the host result', async t => {
    const host = createHost(), item = entry();
    item.request.url += '?payload=' + '长%20path&'.repeat(30) + 'end=1';
    const ui = await openDOM(t, host.main, [item]);
    ui.click('.request-items .request-id', true);
    const url = ui.query('.inspector-panel-url');
    const send = (type, clientX) => url.dispatchEvent(new ui.window.MouseEvent(type, { clientX, clientY: 45, bubbles: true }));
    ui.click('.inspector-panel-url');
    send('pointerdown', 380);
    send('pointermove', 180);
    send('pointerup', 180);
    send('click', 180);
    send('dblclick', 180);
    assert.equal(url.scrollLeft, 200);
    assert.deepEqual(host.copiedTexts, []);
    send('pointerdown', 240);
    send('pointerup', 240);
    send('dblclick', 240);
    assert.equal(ui.query('.copy-toast.visible'), null);
    await Promise.all(ui.pending);
    assert.deepEqual(host.copiedTexts, [item.request.url]);
    const toast = ui.query('.copy-toast.visible');
    assert.equal(toast.textContent, '已复制');
    assert.equal(toast.style.left, '252px');
    assert.equal(toast.style.top, '57px');
    await host.main.webview.postMessage({ command: 'copyRequestUrlResult', success: false });
    assert.equal(ui.query('.copy-toast.visible.error').textContent, '请求 URL 复制失败');
    for (const repeat of [false, true]) url.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'Enter', repeat }));
    await Promise.all(ui.pending);
    assert.deepEqual(host.copiedTexts, [item.request.url, item.request.url]);
    assert.equal(ui.query('.copy-toast.visible').textContent, '已复制');
    assert.equal(ui.query('.copy-toast.error'), null);
    ui.click('.inspector-close');
    assert.equal(ui.query('.copy-toast.visible'), null);
});

test('maximizing fills the editor and restoring keeps the selection, split, collapsed panel and body viewer', async t => {
    const ui = await openDOM(t, createHost().main, [entry(), entry()]);
    ui.click('.request-items [index="0"]', true);
    ui.click('.request-panel .tab[name="请求体"]');
    ui.click('.request-panel .har-body-viewer [data-body-mode="hex"]');
    ui.click('.response-panel .inspector-panel-toggle');
    const viewer = ui.window.bodyViewers.request;
    const layout = ui.query('.main-layout');
    const button = ui.query('.inspector-maximize');
    const display = selector => ui.window.getComputedStyle(ui.query(selector)).display;
    layout.style.setProperty('--inspector-width', '625px');
    layout.style.setProperty('--request-url-content-width', '1900px');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    ui.click('.inspector-maximize');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.match(button.title, /还原/);
    for (const selector of ['.toolbar', '.request-list-pane', '.inspector-splitter']) assert.equal(display(selector), 'none');
    assert.equal(display('.request-inspector'), 'flex');
    ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    ui.window.dispatchEvent(new ui.window.Event('resize'));
    assert.equal(layout.style.getPropertyValue('--request-url-content-width'), '1900px');
    ui.click('.inspector-maximize');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.match(button.title, /最大化/);
    for (const selector of ['.toolbar', '.request-list-pane', '.inspector-splitter']) assert.notEqual(display(selector), 'none');
    assert.equal(layout.style.getPropertyValue('--inspector-width'), '625px');
    assert.equal(ui.query('.inspector-id-badge').textContent, '#1');
    assert.equal(ui.query('.request-panel .tab.selected').textContent, '请求体');
    assert.ok(ui.query('.response-panel.collapsed'));
    assert.ok(ui.query('.request-panel .har-body-viewer[data-mode="hex"]'));
    assert.equal(ui.window.bodyViewers.request, viewer);
});

test('closing, filtering out a request or reloading exits maximized Inspector and avoids duplicate handlers', async t => {
    const host = createHost();
    const ui = await openDOM(t, host.main, [entry()]);
    const open = () => ui.click('.request-items .request-id', true);
    const toggle = () => ui.click('.inspector-maximize');
    const reset = () => {
        assert.equal(ui.query('.inspector-maximize').getAttribute('aria-pressed'), 'false');
        assert.equal(ui.window.getComputedStyle(ui.query('.toolbar')).display, 'flex');
        assert.equal(ui.window.getComputedStyle(ui.query('.request-inspector')).display, 'none');
    };
    open();
    toggle();
    ui.click('.inspector-close');
    reset();
    open();
    toggle();
    ui.query('.search').value = 'no such request';
    ui.window.runSearch();
    reset();
    ui.click('.clear-search');
    open();
    toggle();
    ui.window.loadHAR(JSON.stringify({ log: { entries: [entry()] } }));
    reset();
    open();
    toggle();
    assert.equal(ui.query('.inspector-maximize').getAttribute('aria-pressed'), 'true');
    ui.click('.inspector-panel-url', true);
    await Promise.all(ui.pending);
    assert.deepEqual(host.copiedTexts, [entry().request.url]);
});

test('request URLs retain complete text and size the shared grid from visible rows', async t => {
    const long = entry(), short = entry();
    long.request.url = 'https://example.test/long?text=' + '中😀<&>'.repeat(40) + '&end=complete';
    short.request.url = 'https://example.test/short';
    const ui = await openDOM(t, createHost().main, [long, short]);
    const spans = ui.window.document.querySelectorAll('.request-items .request-url-text');
    assert.equal(spans[0].textContent, long.request.url);
    assert.equal(spans[0].parentElement.title, long.request.url);
    // jsdom has no glyph measurement; supply geometry but run the real sizing
    // and filtering code, and verify real Chromium scrolling separately.
    spans[0].getBoundingClientRect = () => ({ width: 1700.4 });
    spans[1].getBoundingClientRect = () => ({ width: 220 });
    ui.window.updateRequestURLWidth();
    const layout = ui.query('.main-layout');
    assert.equal(layout.style.getPropertyValue('--request-url-content-width'), '1719px');
    const search = ui.query('.search');
    search.value = '/short';
    search.dispatchEvent(new ui.window.Event('input', { bubbles: true }));
    assert.equal(layout.style.getPropertyValue('--request-url-content-width'), '238px');
    search.value = 'no matches';
    search.dispatchEvent(new ui.window.Event('input', { bubbles: true }));
    assert.equal(layout.style.getPropertyValue('--request-url-content-width'), '160px');
    ui.click('.clear-search');
    assert.equal(layout.style.getPropertyValue('--request-url-content-width'), '1719px');
    assert.equal(ui.window.getComputedStyle(ui.query('.request-list-pane')).overflowX, 'auto');
    for (const selector of ['.request-time-header', '.request-status-header', '.request-items .time', '.request-items .status']) {
        assert.equal(ui.window.getComputedStyle(ui.query(selector)).position, 'sticky');
    }
});

test('column resizing expands scrollable columns and keeps pinned widths synchronized', async t => {
    const ui = await openDOM(t, createHost().main, [entry()]);
    const widths = [56, 150, 78, 1018, 72, 58];
    const minimums = [42, 90, 60, 1018, 60, 54];
    assert.deepEqual(Array.from(ui.window.resizeRequestColumns(widths, 0, 40, minimums)), [96, 150, 78, 1018, 72, 58]);
    assert.deepEqual(Array.from(ui.window.resizeRequestColumns(widths, 3, -200, minimums)), widths);
    assert.deepEqual(Array.from(ui.window.resizeRequestColumns(widths, 3, 200, minimums)), [56, 150, 78, 1218, 72, 58]);
    assert.deepEqual(Array.from(ui.window.resizeRequestColumns(widths, 4, 100, minimums)), [56, 150, 78, 1018, 76, 54]);
    Array.from(ui.query('.request-list-header').children).forEach((cell, i) => {
        cell.getBoundingClientRect = () => ({ width: widths[i] });
    });
    const layout = ui.query('.main-layout');
    layout.style.setProperty('--request-url-content-width', '1018px');
    const key = (index, value) => ui.query('[data-column-index="' + index + '"]').dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
    key(0, 'ArrowRight');
    assert.equal(layout.style.getPropertyValue('--request-id-width'), '68px');
    assert.equal(layout.style.getPropertyValue('--request-url-user-width'), '');
    key(4, 'ArrowRight');
    assert.equal(layout.style.getPropertyValue('--request-time-width'), '76px');
    assert.equal(layout.style.getPropertyValue('--request-status-width'), '54px');
    key(3, 'ArrowLeft');
    assert.equal(layout.style.getPropertyValue('--request-url-user-width'), '1018px');
    const handle = ui.query('[data-column-index="1"]');
    handle.dispatchEvent(new ui.window.MouseEvent('pointerdown', { clientX: 200, bubbles: true }));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX: 240 }));
    assert.equal(layout.style.getPropertyValue('--request-application-width'), '190px');
    ui.window.dispatchEvent(new ui.window.Event('pointercancel'));
    assert.equal(ui.window.document.body.classList.contains('resizing-columns'), false);
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX: 500 }));
    assert.equal(layout.style.getPropertyValue('--request-application-width'), '190px');
});

test('dragging or using the splitter leaves only the current ID column and any vertical scrollbar', async t => {
    const ui = await openDOM(t, createHost().main, [entry()]);
    ui.click('.request-items .request-id', true);
    const layout = ui.query('.main-layout');
    const pane = ui.query('.request-list-pane');
    const inspector = ui.query('.request-inspector');
    const splitter = ui.query('.inspector-splitter');
    const id = ui.query('.request-list-header > :first-child');
    // jsdom has no layout. Provide the same geometry as a 1200px WebView.
    layout.getBoundingClientRect = () => ({ width: 1200 });
    splitter.getBoundingClientRect = () => ({ width: 6 });
    inspector.getBoundingClientRect = () => ({ width: 500 });
    id.getBoundingClientRect = () => ({ width: 56 });
    splitter.dispatchEvent(new ui.window.MouseEvent('pointerdown', { clientX: 697 }));
    ui.window.dispatchEvent(new ui.window.MouseEvent('pointermove', { clientX: 0 }));
    assert.equal(splitter.getAttribute('aria-valuenow'), '1138');
    ui.window.dispatchEvent(new ui.window.Event('pointercancel'));
    assert.equal(layout.classList.contains('resizing'), false);
    // A wider ID and a non-overlay scrollbar both take space away from the Inspector.
    id.getBoundingClientRect = () => ({ width: 82 });
    Object.defineProperty(pane, 'offsetWidth', { value: 104 });
    Object.defineProperty(pane, 'clientWidth', { value: 92 });
    inspector.getBoundingClientRect = () => ({ width: 1090 });
    const key = value => splitter.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: value, bubbles: true }));
    key('ArrowLeft');
    assert.equal(splitter.getAttribute('aria-valuenow'), '1100');
    inspector.getBoundingClientRect = () => ({ width: 1100 });
    key('ArrowRight');
    assert.equal(splitter.getAttribute('aria-valuenow'), '1080');
});

test('vertical request navigation preserves horizontal URL scrolling and accounts for the sticky header', async t => {
    const ui = await openDOM(t, createHost().main, [entry(), entry()]);
    const pane = ui.query('.request-list-pane'), row = ui.query('.request-items [index="0"]');
    pane.getBoundingClientRect = () => ({ top: 100 });
    Object.defineProperty(pane, 'clientHeight', { value: 300 });
    ui.query('.request-list-header').getBoundingClientRect = () => ({ height: 36 });
    row.getBoundingClientRect = () => ({ top: 110, height: 35 });
    pane.scrollLeft = 800; pane.scrollTop = 100;
    ui.window.scrollRequestRowIntoView(row);
    assert.equal(pane.scrollLeft, 800);
    assert.equal(pane.scrollTop, 74);
    row.getBoundingClientRect = () => ({ top: 390, height: 35 });
    ui.window.scrollRequestRowIntoView(row);
    assert.equal(pane.scrollLeft, 800);
    assert.equal(pane.scrollTop, 99);
    ui.click('.request-items [index="0"]');
    ui.window.document.dispatchEvent(new ui.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    assert.equal(ui.window.selectedIndex, 1);
    assert.equal(pane.scrollLeft, 800);
});
