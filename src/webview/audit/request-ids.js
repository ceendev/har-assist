const { isLosslessNumber } = require('lossless-json');

function integer(value) {
    if (Number.isSafeInteger(value) && value >= 0) return String(value);
    if (isLosslessNumber(value) && /^\d+$/.test(value.toString())) return value.toString();
}

// A displayed number never identifies a request internally. Reserve all
// unique audit IDs first, then Reqable IDs, then original row numbers.
function displayIds(entries, requests, warn) {
    const ids = new Array(entries.length);
    const taken = new Set();
    function reserve(candidates, audit) {
        const counts = new Map();
        for (const id of candidates) if (id) counts.set(id, (counts.get(id) || 0) + 1);
        candidates.forEach((id,i) => {
            if (!id || ids[i]) return;
            if (counts.get(id) > 1) {
                if (audit) warn(requests[i], '记录审计 ID 重复 ' + id);
            } else if (!taken.has(id)) {
                ids[i] = id;
                taken.add(id);
            }
        });
    }
    if (requests.some(r => r?.metadata)) {
        reserve(requests.map(r => {
            if (!r?.metadata) return;
            const id = integer(r.metadata.id);
            if (id && id !== '0') return id;
            warn(r, '记录审计 ID 应为正整数');
        }), true);
    }
    if (entries.some(e => e?._id != null)) {
        reserve(entries.map(e => typeof e?._id === 'string' ? e._id.trim() : integer(e?._id)), false);
    }
    let next = entries.length + 1;
    for (let i = 0; i < ids.length; i++) {
        if (ids[i]) continue;
        let id = String(i + 1);
        while (taken.has(id)) id = String(next++);
        ids[i] = id;
    }
    return ids;
}

module.exports = { displayIds };
