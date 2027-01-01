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
    const reqable = new Map();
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
                if (!audit) reqable.set(id,i);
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
    // A partial Reqable export can claim the original number of a row
    // without an ID. Fall back along that chain, preserving valid audit IDs.
    for (let i = 0; i < ids.length; i++) {
        let row = i;
        while (row !== undefined && !ids[row]) {
            const id = String(row + 1);
            const previous = reqable.get(id);
            if (previous === undefined && taken.has(id)) break;
            ids[row] = id;
            taken.add(id);
            if (previous !== undefined) {
                reqable.delete(id);
                ids[previous] = undefined;
            }
            row = previous;
        }
    }
    // A stable audit ID can occupy the original ordinal after reordering.
    let next = 1;
    for (let i = 0; i < ids.length; i++) {
        if (ids[i]) continue;
        while (taken.has(String(next))) next++;
        ids[i] = String(next++);
    }
    return ids;
}

module.exports = { displayIds };
