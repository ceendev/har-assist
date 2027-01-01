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
    // A partially migrated capture may still contain ordinary HAR notes.
    // Keep them as text without treating them as an audit or decoding twice.
    const note = (node, decoded) => {
        const text = decoded ? decoded.comment : node?.comment;
        return typeof text === 'string' && text.trim() ? text : undefined;
    };
    const metadata = read(entry,'entry.comment');
    const audit = read(request,'/comment');
    const post = read(request.postData,'/postData/comment');
    const comments = {entry:note(entry,metadata), request:note(request,audit), extra:[]};
    const text = note(request.postData,post);
    if (text) comments.extra.push({title:'请求体备注', text});
    function pairs(key, label) {
        if (!Array.isArray(request[key])) return [];
        return request[key].map((item,i) => {
            const field = read(item, '/' + key + '/' + i + '/comment');
            if (!field && note(item)) comments.extra.push({title:label + ' [' + i + '] · ' + item.name, text:note(item)});
            return field;
        });
    }
    return {metadata, audit, post, comments, headers:pairs('headers','请求头'), queryString:pairs('queryString','参数')};
}

module.exports = { declaration, readEntry };
