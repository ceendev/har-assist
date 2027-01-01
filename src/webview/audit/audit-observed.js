// The producer's pointer index and the captured field tree serve different
// purposes. Join them without ever adding fields to the original HAR.
const { jsonLanguage } = require('@codemirror/lang-json');
const { LosslessNumber, isSafeNumber, stringify } = require('lossless-json');
const { describe } = require('../viewer/body-data');

function jsonRows(text) {
    // A syntax tree retains order, duplicate keys and original number tokens.
    const tree = jsonLanguage.parser.parse(text);
    function read(token, name) {
        const array = token.name === 'Array';
        if (!array && token.name !== 'Object') {
            const raw = text.slice(token.from,token.to);
            const value = token.name === 'Number' && !isSafeNumber(raw) ? new LosslessNumber(raw) : JSON.parse(raw);
            return {name,value};
        }
        const children = [];
        for (let part = token.firstChild.nextSibling; part; part = part.nextSibling) {
            if (part.name === ',') continue;
            if (part.name === ']' || part.name === '}') break;
            if (array) children.push(read(part,'[' + children.length + ']'));
            else {
                const key = part.firstChild;
                children.push(read(part.lastChild, JSON.parse(text.slice(key.from,key.to))));
            }
        }
        const value = array ? children.map(x => x.value) : Object.fromEntries(children.map(x => [x.name,x.value]));
        // Re-serializing an object would discard duplicate keys and change key order.
        return {name,value,children,rawJSON:text.slice(token.from,token.to)};
    }
    tree.iterate({enter(node) { if (node.type.isError) throw new SyntaxError('Invalid JSON'); }});
    const root = tree.topNode.firstChild;
    const node = read(root,'$body');
    return {rows:node.children || [node],array:root.name === 'Array'};
}

function bodyRows(request, params) {
    if (Array.isArray(params) && params.length) {
        const rows = params.filter(p => typeof p?.name === 'string').map(p =>
            ({name:p.name,value:p.value === undefined ? p.fileName : p.value}));
        return {rows,form:true};
    }
    return textRows(request.postData,request.headers);
}

function textRows(body, headers) {
    if (typeof body?.text !== 'string' || !body.text) return {rows:[]};
    const header = Array.isArray(headers) && headers.find(p => String(p?.name).toLowerCase() === 'content-type');
    const mime = body.mimeType || header?.value || '';
    const text = body.encoding === 'base64' ? describe(body.text,mime,body.encoding).text : body.text;
    // A recorder may save decoded JSON while retaining the wire Content-Type.
    if (/^\s*[[{]/.test(text) || /json/i.test(mime)) {
        try { return jsonRows(text); }
        catch (_) { /* A form key such as [user] can also start with '['. */ }
    }
    if (/^application\/x-www-form-urlencoded\b/i.test(mime)) {
        return {rows:Array.from(new URLSearchParams(text), ([name,value]) => ({name,value}))};
    }
    return {rows:[{name:'$body',value:text}]};
}

function keyPart(name) {
    return !name || /[.[\]"\\]/.test(name) ? '[' + JSON.stringify(name) + ']' : '.' + name;
}

function observe(result, node, location, coverage) {
    node.location = location;
    if (node.derived) node.derived = false;
    if (coverage && !node.children?.length && (node.uncovered || !node.audit || !Object.keys(node.audit).length)) {
        node.missing = true;
        result.missing.push({status:'missing', entry:result.entry, index:result.index, node});
    }
    return node;
}

function bodyIndex(result, audits, base, array) {
    const byName = new Map();
    if (Array.isArray(audits)) audits.forEach((audit,i) => {
        const node = result.fields.get(base + '/' + i);
        if (!node) return;
        const key = audit.name ?? (array ? '[' + i + ']' : undefined);
        if (!byName.has(key)) byName.set(key,[]);
        byName.get(key).push(node);
    });
    return byName;
}

function takeCandidate(candidates, value, duplicate) {
    if (!candidates?.length) return;
    if (!duplicate) return candidates.shift();
    // A partial audit of repeated names may describe a later occurrence.
    const raw = stringify(value);
    let match = candidates.findIndex(n => stringify(n.value) === raw);
    if (match < 0) match = candidates.findIndex(n => n.value === undefined);
    if (match >= 0) return candidates.splice(match,1)[0];
}

function matchBody(result, rows, audits, base, parent, coverage, {array, indexed, wrapper} = {}) {
    const byName = bodyIndex(result,audits,base,array);
    const fallback = wrapper && bodyIndex(result,wrapper.audit.children,wrapper.pointer + '/children',array);
    const counts = new Map();
    const positions = new Map();
    for (const row of rows) counts.set(row.name,(counts.get(row.name) || 0) + 1);
    return rows.map(({name,value,children,rawJSON}) => {
        const duplicate = counts.get(name) > 1;
        const index = positions.get(name) || 0;
        positions.set(name,index + 1);
        let direct = takeCandidate(byName.get(name) || indexed?.(name),value,duplicate);
        let wrapped = takeCandidate(fallback?.get(name),value,duplicate);
        // An annotation containing only an original note must not mask the
        // fallback verdict. Keep its location for the remarks panel.
        if (direct?.uncovered && wrapped && !wrapped.uncovered) [direct,wrapped] = [wrapped,direct];
        const node = direct || wrapped || {};
        const path = parent + (array ? name : keyPart(name)) + (duplicate ? '[' + index + ']' : '');
        // A writer may label array items "items[0]" at the parent level.
        // Derive that key from the captured array; a literal sibling wins.
        const indexedItem = Array.isArray(value) && !node.audit && !duplicate
            ? suffix => !counts.has(name + suffix) && byName.get(name + suffix) : undefined;
        const nested = children?.length ? matchBody(result,children,node.audit?.children,
            node.pointer + '/children',path,coverage,{array:Array.isArray(value),indexed:indexedItem,wrapper:direct && wrapped}) : [];
        // The optional response extension is display-only. Match origins, but
        // keep its values, order and membership out of the request report.
        if (result.displayOnly) {
            if (node.derived) node.derived = false;
            if (wrapped) wrapped.derived = false;
            return node;
        }
        node.name = name;
        node.value = value;
        if (rawJSON !== undefined) node.rawJSON = rawJSON;
        node.children = nested;
        const location = {path,location:'请求体',name:path.slice(4).replace(/^\./,'')};
        // Two pointers can refer to the same recorded field. Keep both valid
        // for reports but show the direct annotation only once in the tree.
        if (direct && wrapped) {
            wrapped.shadowed = true;
            wrapped.value = value;
            if (rawJSON !== undefined) wrapped.rawJSON = rawJSON;
            if (wrapped.audit.children?.length) node.wrapped = wrapped;
            observe(result,wrapped,location,false);
        }
        return observe(result,node,location,coverage);
    });
}

// Preserve dot segments, empty segments and encoded slashes exactly as recorded.
function recordedPath(url) {
    return String(url || '').replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/?#]*/i, '').split(/[?#]/, 1)[0];
}
function pathRows(url) {
    const path = recordedPath(url);
    if (!path.startsWith('/') || path === '/') return [];
    return path.slice(1).split('/').map((value,i) => ({name:String(i + 1),value}));
}

function alignURL(result, coverage) {
    const {groups, entry:{request}} = result;
    const url = String(request.url || '');
    let host;
    try { host = new URL(url, url.startsWith('//') ? 'https://example.invalid' : undefined).host; }
    catch (_) { /* Relative URLs have no observed host. */ }
    if (host && (coverage || groups.requestHost.length)) {
        const node = groups.requestHost[0] || {name:'主机'};
        node.value = host;
        groups.requestHost = [observe(result,node,{path:'url.host',location:'URL',name:node.name},coverage)];
    }

    const parent = groups.requestPath[0];
    if (!parent && !coverage) return;
    const rows = pathRows(url);
    const assigned = new Map();
    const children = parent?.audit.children;
    if (Array.isArray(children)) children.forEach((child,i) => {
        const node = result.fields.get(parent.pointer + '/children/' + i);
        if (!node) return;
        // An explicit segment index survives a partial export. A named segment
        // can also be located by its unique recorded value.
        const explicit = typeof child.name === 'string' && /^(?:segment)?\[(\d+)\]$/.exec(child.name);
        let pos = explicit ? Number(explicit[1]) : i;
        if (!explicit && typeof child.value === 'string' && child.value !== rows[i]?.value) {
            const matches = rows.flatMap((row,n) => row.value === child.value ? [n] : []);
            if (matches.length !== 1) return;
            pos = matches[0];
        }
        if (rows[pos] && !assigned.has(pos)) assigned.set(pos,node);
    });
    const segments = rows.map(({value},i) => {
        const node = assigned.get(i) || {};
        if (typeof node.name !== 'string' || !node.name.trim()) node.name = '第 ' + (i + 1) + ' 段';
        node.value = value;
        return observe(result,node,{path:'url.path.children[' + i + ']',location:'路径',name:node.name},coverage);
    });
    if (parent) {
        parent.value = recordedPath(url);
        parent.children = segments;
    } else groups.requestPath = segments;
}

function alignPairs(result, key) {
    const {request} = result.entry;
    let pairs = Array.isArray(request[key]) ? request[key] : [];
    if (key === 'queryString' && !pairs.length) {
        const url = String(request.url || '').split('#',1)[0];
        const start = url.indexOf('?');
        if (start >= 0) pairs = Array.from(new URLSearchParams(url.slice(start + 1)),([name,value]) => ({name,value}));
    }
    const annotated = result.groups['obj.request.' + key];
    result.groups['obj.request.' + key] = pairs.flatMap((pair,i) => {
        if (typeof pair?.name !== 'string') return [];
        const node = annotated[i] || {name:pair.name,value:pair.value};
        const index = '[' + i + ']';
        const location = (key === 'headers' ? '请求头 ' : '参数 ') + index;
        return [observe(result,node,{path:key + index + keyPart(pair.name),location,name:pair.name},true)];
    });
}

function alignBody(result, {rows,array}, audits, base, coverage) {
    // A real field named $body (or the one opaque row) takes precedence.
    const index = Array.isArray(audits) && rows.length && !rows.some(row => row.name === '$body')
        ? audits.findIndex(a => a?.name === '$body') : -1;
    const wrapper = index < 0 ? undefined : result.fields.get(base + '/' + index);
    const fields = matchBody(result,rows,audits,base,'body',coverage,{array,wrapper});
    if (!wrapper || result.displayOnly) return fields;
    // Legacy top-level arrays may use $body solely to index the elements.
    if (array && Object.keys(wrapper.audit).every(key => key === 'name' || key === 'children') &&
        !wrapper.auditChildren?.some(n => n.derived)) return fields;
    wrapper.children = fields;
    wrapper.bodyGroup = true;
    wrapper.value = result.entry.request.postData.text ?? wrapper.value;
    return [wrapper];
}

function alignResponse(response, nodes, childrenOf) {
    if (!response?.content?.text || !nodes.some(n => n.audit.children?.length)) return;
    const fields = new Map();
    const stack = nodes.slice();
    while (stack.length) {
        const node = stack.pop();
        fields.set(node.pointer, node);
        for (const child of childrenOf(node)) stack.push(child);
    }
    alignBody({fields, displayOnly:true}, textRows(response.content,response.headers),
        response._audit.content, '/_audit/content', false);
}

function alignObserved(result, coverage) {
    const {request} = result.entry;
    alignURL(result,coverage);
    if (coverage) {
        alignPairs(result,'queryString');
        alignPairs(result,'headers');
    }
    const audits = result.postFields;
    if (!coverage && !Array.isArray(audits)) return;
    const body = bodyRows(request,result.formParams);
    result.groups.request = alignBody(result,body,audits,result.postBase,coverage);
    if (body.form) result.groups['obj.request.postData.params'] = result.groups.request;
}

module.exports = { alignObserved, alignResponse, pathRows };
