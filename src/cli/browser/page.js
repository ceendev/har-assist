'use strict';

// Both standalone hosts render the same HTML and run audit code only in a worker.
const policy = [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    "script-src 'self' 'wasm-unsafe-eval'", "connect-src 'self'", "worker-src blob:",
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' blob: data:",
    "media-src blob:", "frame-src 'self'"
].join('; ');

function renderPage(template, filename) {
    const title = filename.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    return template.replaceAll('{{filename}}', () => title);
}

module.exports = { policy, renderPage };
