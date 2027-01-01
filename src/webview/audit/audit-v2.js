const { own, record, parseExact } = require('./audit-json');

// Both minimum versions have a zero patch level. Validate every segment,
// then compare the two significant ones numerically (1.10 > 1.2).
function atLeast(obj, major, minor) {
    if (!own(obj,'version') || typeof obj.version !== 'string' || !/^\d+(?:\.\d+)*$/.test(obj.version)) return false;
    const [a,b = 0] = obj.version.split('.',2).map(Number);
    return a > major || (a === major && b >= minor);
}

function declaration(log) {
    if (!atLeast(log,1,2) || typeof log.comment !== 'string') return;
    try {
        const audit = parseExact(log.comment);
        if (record(audit) && own(audit,'engine') && audit.engine === 'AUDITHAR' && atLeast(audit,2,0)) return audit;
    } catch (_) { /* Ordinary HAR comments need not contain JSON. */ }
}

// Keep decoded data beside the HAR. Raw viewers, standalone panels and
// scripts all need the original comment strings, including unknown keys.
function readEntry(entry, warn) {
    const request = entry.request;
    function read(node, path) {
        if (!own(node,'comment')) return;
        if (typeof node.comment === 'string') {
            try {
                const value = parseExact(node.comment);
                if (record(value)) return value;
            } catch (_) { /* One malformed comment must not hide its siblings. */ }
        }
        warn(path + ' 应为 JSON 对象字符串');
    }
    const pairs = key => Array.isArray(request[key])
        ? request[key].map((item,i) => read(item, '/' + key + '/' + i + '/comment')) : [];
    return {
        metadata: read(entry,'entry.comment'),
        audit: read(request,'/comment'),
        post: read(request.postData,'/postData/comment'),
        headers: pairs('headers'),
        queryString: pairs('queryString')
    };
}

module.exports = { declaration, readEntry };
