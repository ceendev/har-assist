/* eslint-env browser */
'use strict';
const { ipcRenderer, webUtils } = require('electron');

// Keep native calls in the isolated preload. Never expose a path reader to
// the viewer or to captured HTML.
window.addEventListener('click', event => {
    if (event.isTrusted && event.target.closest('button[data-open]')) ipcRenderer.send('choose-har');
});

window.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    document.body.classList.add('dragging-har');
});
window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) document.body.classList.remove('dragging-har');
});
window.addEventListener('drop', event => {
    event.preventDefault();
    document.body.classList.remove('dragging-har');
    if (!event.isTrusted) return;
    const files = Array.from(event.dataTransfer.files, file => webUtils.getPathForFile(file)).filter(Boolean);
    if (files.length) ipcRenderer.send('drop-har', files);
});
