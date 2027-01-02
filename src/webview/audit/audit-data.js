// Audit nodes keep their original HAR array position, even if a name and value repeat.
const { stringify, isNumber } = require('lossless-json');
const { own, record, parseExact } = require('./audit-json');
const { declaration, readEntry } = require('./audit-v2');
const { displayIds } = require('./request-ids');
const { alignObserved, alignResponse, pathRows, preferFallback } = require('./audit-observed');
const { formParams } = require('../viewer/form-params');
function parseAuditJSON(text) {
    // Keep the native parser for ordinary captures. Retain only numbers that
    // would lose digits as a special value, including nested context data.
    if (!/"_(?:context|script|audit)"\s*:|AUDITHAR|"_id"\s*:\s*\d{16}/.test(text)) return JSON.parse(text);
    return parseExact(text);
}
// A capture can be valid JSON even if its optional extension exceeds the
// parser's recursion limit. Keep the HAR browser available in that case.
function readCapture(text) {
    let capture;
    try {
        capture = parseAuditJSON(text);
        const file = Array.isArray(capture?.log?.entries) ? inspectLog(capture.log) : undefined;
        return { capture, file };
    } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        capture = JSON.parse(text);
        return { capture, file: {
            log: capture.log, supported: false, unavailable: true, requests: [],
            warnings: ['审计扩展超出解析限制，已停用审计交互，仍可浏览原始 HAR。']
        } };
    }
}
const list = value => Array.isArray(value) ? value : [];
const statusText = {
    passed: '通过', failed: '未通过', unaudited: '未审计', unauditable: '无法审计', error: '审计异常'
};
const validStatus = value => typeof value === 'string' && own(statusText, value);
const hasVerdict = (file, audit) => validStatus(audit?.status) && (!file.v2 || !file.invalid.has(audit));
function issueSource(issue, request) {
    const audit = issue.node ? issue.node.audit : request?.audit;
    const code = issue.item?.code ?? audit?.code;
    return {audit, code:typeof code === 'string' ? code : undefined};
}
// "missing" is a reader finding, never a valid HAR Audit 1.0 status.
const label = key => key === 'missing' ? '审计缺失' : validStatus(key) ? statusText[key] : '—';
function display(value) {
    if (value === undefined) return '—';
    if (value === '') return '""';
    return typeof value === 'string' ? value : stringify(value);
}
function displayValue(value) {
    if (typeof value === 'string' && (isNumber(value) || ['true','false','null','-','—'].includes(value))) return JSON.stringify(value);
    return display(value);
}
function fieldValue(node) {
    return node.rawJSON ?? displayValue(node.value);
}
function field(audit, pointer, name, value) {
    return { audit, pointer, name: name ?? audit?.name, value: value === undefined ? audit?.value : value };
}
function fields(array, base) {
    return list(array).flatMap((a, i) => record(a) ? [field(a, base + '/' + i)] : []);
}
function pairs(array, base, decoded) {
    const audits = decoded || list(array).map(p => record(p?._audit) ? p._audit : undefined);
    if (!audits.some(Boolean)) return [];
    const suffix = decoded ? '/comment' : '/_audit';
    return audits.map((audit, i) => field(audit, base + '/' + i + suffix, array[i]?.name, array[i]?.value));
}
// Keep one node per producer pointer so matching a captured child also updates
// its origin in the two reports. Never put presentation state on the HAR.
function auditChildren(node) {
    if (!Array.isArray(node.audit?.children)) return [];
    if (!node.auditChildren) {
        node.auditChildren = fields(node.audit.children, node.pointer + '/children');
        for (const child of node.auditChildren) child.derived = true;
    }
    return node.auditChildren;
}
function childFields(node) {
    return node.children || auditChildren(node);
}
function tableChildren(node) {
    if (node.mergedChildren) return node.mergedChildren;
    if (!node.children) return auditChildren(node);
    if (!node.audit?.children?.length) return node.children;
    // Keep the recorded order and count separate from the extra analysis.
    const extra = auditChildren(node).filter(child => child.derived);
    return extra.length ? node.children.concat(extra) : node.children;
}
// Raw children were paired by matchBody. Pair the additional analysis by
// same-name occurrence at each depth, keeping both original pointers intact.
function mergeDerived(root) {
    const stack = [[root, root.wrapped]];
    while (stack.length) {
        const [primary, fallback] = stack.pop();
        const node = primary.shadowed ? fallback : primary;
        const extra = auditChildren(primary).filter(child => child.derived);
        const positions = new Map();
        for (let i = extra.length - 1; i >= 0; i--) {
            const {name} = extra[i];
            if (!positions.has(name)) positions.set(name,[]);
            positions.get(name).push(i);
        }
        for (const child of auditChildren(fallback)) {
            if (!child.derived) continue;
            const pos = positions.get(child.name)?.pop();
            if (pos === undefined) {
                extra.push(child);
                continue;
            }
            const direct = extra[pos];
            const useFallback = preferFallback(direct,child);
            const other = useFallback ? direct : child;
            if (useFallback) extra[pos] = child;
            other.shadowed = true;
            if (auditChildren(other).length) stack.push([direct,child]);
        }
        node.mergedChildren = node.children?.length ? node.children.concat(extra) : extra;
    }
}
function groupsFor({response}, result) {
    // A response may supply display-only extensions even with no request audit.
    if (result) return result.groups;
    const content = fields(response?._audit?.content, '/_audit/content');
    alignResponse(response,content,auditChildren);
    return {
        'obj.response.headers': pairs(response?.headers, '/headers'),
        response: content
    };
}
function producerGroups(result, decoded) {
    const { entry, audit:ra } = result;
    const { request } = entry;
    const group = (key, fallback) => {
        const a = ra?.url?.[key];
        return record(a) ? [field(a, (decoded ? '/comment/url/' : '/_audit/url/') + key, nonempty(a.name) ? a.name : fallback)] : [];
    };
    return {
        requestHost: group('host', '主机'),
        requestPath: group('path', '路径'),
        'obj.request.queryString': pairs(request.queryString, '/queryString', decoded?.queryString),
        'obj.request.headers': pairs(request.headers, '/headers', decoded?.headers),
        request: fields(result.postFields, result.postBase),
        ...(decoded ? {} : groupsFor(entry))
    };
}


const nonempty = value => typeof value === 'string' && value.trim() !== '';
const countKey = status => status === 'error' ? 'errors' : status;
const counts = () => ({ passed: 0, failed: 0, unaudited: 0, unauditable: 0, errors: 0 });
const richFields = ['description', 'inputs', 'algorithm', 'information'];
function namedValues(file, items, key, valueKey) {
    const values = Object.create(null);
    if (items === undefined) return values;
    if (!Array.isArray(items)) file.warnings.push(key + ' 应为数组');
    const seen = new Set();
    list(items).forEach((item, i) => {
        if (!record(item) || !nonempty(item.name)) {
            file.warnings.push(key + '[' + i + '] 缺少有效名称');
        } else if (seen.has(item.name)) {
            delete values[item.name];
            file.warnings.push(key + ' 名称重复，无法引用 ' + item.name);
        } else {
            seen.add(item.name);
            if (!own(item, valueKey) || (valueKey === 'source' && !nonempty(item.source))) {
                file.warnings.push(key + '[' + i + '] 缺少有效的 ' + valueKey);
            } else values[item.name] = item[valueKey];
        }
    });
    return values;
}

function validateText(a, path, warn, keys) {
    let valid = true;
    for (const key of keys) {
        if (own(a, key) && typeof a[key] !== 'string') {
            warn(path + '/' + key + ' 应为文本');
            valid = false;
        }
    }
    return valid;
}
function validateNode(a, path, warn, extra = []) {
    if (!record(a)) { warn(path + ' 应为对象'); return; }
    if (own(a, 'status') && !validStatus(a.status)) warn(path + ' 的 status 无效');
    if (['unauditable','error'].includes(a.status) && !nonempty(a.information)) warn(path + ' 缺少原因 information');
    validateText(a, path, warn, [...richFields, 'name', 'ownership', ...extra]);
}
function validateArray(obj, key, path, warn) {
    if (!own(obj, key)) return;
    if (!Array.isArray(obj[key])) { warn(path + '/' + key + ' 应为数组'); return; }
    obj[key].forEach((a, i) => { if (!record(a)) warn(path + '/' + key + '/' + i + ' 应为对象'); });
}
function validateURL(ra, path, warn) {
    if (own(ra,'url') && !record(ra.url)) warn(path + '/url 应为对象');
    for (const key of ['host','path']) {
        if (own(ra.url, key) && !record(ra.url[key])) warn(path + '/url/' + key + ' 应为对象');
    }
}

function validateLegacyRequest(file, result, warn) {
    const { entry:{request:req}, audit:ra } = result;
    if (own(req, '_audit')) {
        const before = result.warnings.length;
        validateNode(ra, '/_audit', warn);
        if (record(ra)) {
            if (!nonempty(ra.id)) warn('缺少有效的请求审计 ID');
            else if (file.ids.has(ra.id)) {
                const previous = file.ids.get(ra.id);
                if (previous) file.invalid.add(previous.entry.request._audit);
                file.ids.set(ra.id, null);
                warn('请求审计 ID 重复，无法关联 ' + ra.id);
            } else file.ids.set(ra.id, result);
            if (!nonempty(ra.name)) warn('缺少请求审计名称');
            validateURL(ra,'/_audit',warn);
            validateArray(ra, 'postData', '/_audit', warn);
            if (result.warnings.length > before) file.invalid.add(ra);
        }
    }
    for (const key of ['headers', 'queryString']) {
        list(req[key]).forEach((item, i) => {
            if (own(item, '_audit') && !record(item._audit)) warn('/' + key + '/' + i + '/_audit 应为对象');
        });
    }
}

function requestWarning(file, result, message) {
    result.warnings.push(message);
    file.warnings.push('entries[' + result.index + '] ' + message);
}

function* requestFields(groups, childrenOf) {
    // Form parameters are an alternate view of the same request body.
    const stack = [groups.requestHost, groups.requestPath, groups['obj.request.queryString'],
        groups['obj.request.headers'], groups.request].flat().reverse();
    while (stack.length) {
        const node = stack.pop();
        yield node;
        const children = childrenOf(node);
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
}

function inspectRequest(file, entry, index) {
    const req = entry.request;
    if (!req || (!file.hasReport && !own(req, '_audit') && ![req.headers, req.queryString].some(items =>
        list(items).some(p => own(p, '_audit'))))) return;
    const result = { index, entry, counts: counts(), issues: [], missing: [], fields: new Map(), warnings: [] };
    result.formParams = formParams(req);
    const warn = message => requestWarning(file, result, message);
    const decoded = file.v2 ? readEntry(entry, warn) : undefined;
    const ra = decoded ? decoded.audit : req._audit;
    const metadata = decoded ? decoded.metadata : ra;
    result.metadata = decoded?.metadata;
    result.audit = ra;
    result.name = metadata?.name;
    result.platform = nonempty(metadata?.platform) ? metadata.platform.trim() : '';
    result.platformVersion = result.platform && nonempty(metadata.platformVersion) ? metadata.platformVersion.trim() : '';
    result.postFields = decoded ? decoded.post?.fields : ra?.postData;
    result.postBase = decoded ? '/postData/comment/fields' : '/_audit/postData';
    if (decoded) {
        result.comments = decoded.comments;
        validateText(metadata,'entry.comment',warn,['name','platform','platformVersion','comment']);
        validateText(decoded.post,'/postData/comment',warn,['comment']);
        if (ra) {
            const before = result.warnings.length;
            validateNode(ra,'/comment',warn,['code','comment']);
            if (result.warnings.length > before) file.invalid.add(ra);
            validateURL(ra,'/comment',warn);
        }
        validateArray(decoded.post, 'fields', '/postData/comment', warn);
    } else validateLegacyRequest(file, result, warn);
    const requestVerdict = hasVerdict(file,ra);
    if (requestVerdict) {
        file.requestCounts[countKey(ra.status)]++;
        if (ra.status !== 'passed') result.issues.push({ status:ra.status, entry, index });
    }
    const groups = producerGroups(result, decoded);
    result.groups = groups;
    // Capture all producer locations before joining the raw field tree.
    for (const node of requestFields(groups, auditChildren)) {
        const { audit, pointer } = node;
        if (!audit) continue;
        result.fields.set(pointer, node);
        const before = result.warnings.length;
        validateNode(audit, pointer, warn, decoded ? ['code','comment'] : []);
        validateArray(audit, 'children', pointer, warn);
        if (result.warnings.length > before) file.invalid.add(audit);
        node.verdict = hasVerdict(file,audit);
    }
    if (decoded) checkAnnotations(result.fields, file.invalid);
    alignObserved(result, file.hasReport);
    for (const node of result.fields.values()) if (node.wrapped) mergeDerived(node);

    // Walk the same merged tree as the Inspector. A parent, a captured
    // child and an audit-derived child each need their own verdict.
    if (file.hasReport) {
        for (const node of requestFields(groups, tableChildren)) {
            if (node.verdict) continue;
            node.missing = true;
            result.missing.push({status:'missing', entry, index, node, pointer:node.audit && node.pointer});
        }
    }

    // Keep independent findings even if their raw data was not captured.
    // Only suppress a 2.0 fallback matched to the very same recorded field.
    let provided = decoded ? requestVerdict : record(ra);
    for (const node of result.fields.values()) {
        if (node.uncovered || (decoded && node.shadowed)) continue;
        provided = true;
        const { status } = node.audit;
        if (node.verdict) {
            result.counts[countKey(status)]++;
            file.summary[countKey(status)]++;
            if (status !== 'passed') result.issues.push({ status, entry, index, node, pointer:node.pointer });
        }
    }
    result.provided = provided;
    if (result.provided || file.hasReport) return result;
}

// An annotation can provide analysis or help match a fallback even when
// the field has no independent verdict. Check the children first.
function checkAnnotations(fields, invalid) {
    for (const node of [...fields.values()].reverse()) {
        const {audit} = node;
        const annotated = own(audit,'status') || own(audit,'expected') || nonempty(audit.ownership) ||
            richFields.some(key => nonempty(audit[key])) || auditChildren(node).some(child =>
                !child.uncovered || (!invalid.has(child.audit) && nonempty(child.name) && own(child.audit,'value')));
        if (invalid.has(audit) || !annotated) node.uncovered = true;
    }
}

// Use the same validated field map as the Inspector. Pair indices distinguish
// repeated query/header names, and the raw pointer is always available in details.
function fieldLocation(request, node) {
    if (node.location) return { ...node.location };
    const parts = node.pointer.split('/children/');
    let pointer = parts[0];
    const first = request.fields.get(pointer);
    const pair = /^\/(headers|queryString)\/(\d+)\/(?:_audit|comment)$/.exec(pointer);
    let source = 'body', location = '请求体', name = display(first.name);
    if (pair) {
        const index = '[' + pair[2] + ']';
        source = pair[1] + index;
        location = (pair[1] === 'headers' ? '请求头 ' : '参数 ') + index;
    } else if (pointer.startsWith('/_audit/url/') || pointer.startsWith('/comment/url/')) {
        source = 'url';
        location = 'URL';
        name = pointer.split('/').pop();
    }
    for (const index of parts.slice(1)) {
        pointer += '/children/' + index;
        const child = request.fields.get(pointer);
        name += child?.name == null ? '[' + index + ']' : '.' + display(child.name);
    }
    const path = source + '.' + name;
    if (source === 'url' && parts.length === 1) name = display(node.name);
    return {path, location, name};
}

function checkReport(file, report) {
    const before = file.warnings.length;
    const warn = text => file.warnings.push(text);
    if (!nonempty(report.id) || !nonempty(report.name) || !nonempty(report.producer?.name))
        warn('文件审计缺少 id、name 或 producer.name');
    if (report.version !== '1.0') warn('文件审计缺少 version');
    for (const [key, count] of Object.entries(file.summary)) {
        if (report.summary?.[key] !== count) warn('summary.' + key + ' 不一致，报告 ' + display(report.summary?.[key]) + '，复核 ' + count);
    }
    const seen = new Set();
    for (const status of ['failed','unaudited','unauditable','error']) {
        const key = countKey(status);
        if (!Array.isArray(report[key])) warn(key + ' 应为数组');
        list(report[key]).forEach((item, index) => {
            const path = key + '[' + index + ']';
            const issue = { status, item };
            file.issues.push(issue);
            if (!record(item)) { warn(path + ' 应为对象'); return; }
            if (status === 'error' && !nonempty(item.information)) warn(path + ' 缺少异常详情');
            if (status === 'error' && !own(item, 'requestId') && !own(item, 'pointer')) {
                issue.fileLevel = true;
                return;
            }
            const request = file.ids.get(item.requestId);
            if (!request) { warn(path + ' 无法关联请求 ' + display(item.requestId)); return; }
            const { pointer } = item;
            const node = request.fields.get(pointer);
            if (own(item,'pointer') && !node) { warn(path + ' 无效引用 ' + display(pointer)); return; }
            const target = node?.audit || request.entry.request._audit;
            if (target.status !== status) { warn(path + ' 结论不一致 ' + item.requestId + ' ' + (pointer || '整条请求')); return; }
            issue.entry = request.entry;
            issue.pointer = pointer;
            issue.node = node;
            if (seen.has(target)) warn(path + ' 重复引用 ' + item.requestId + ' ' + (pointer || '整条请求'));
            seen.add(target);
        });
    }
    for (const request of file.requests) {
        if (!request) continue;
        for (const problem of request.issues) {
            const ra = request.entry.request._audit;
            if (!seen.has(problem.node?.audit || ra))
                warn('清单缺少 ' + (nonempty(ra?.id) ? ra.id : 'entries[' + request.index + ']') + ' ' + (problem.pointer || '整条请求'));
        }
    }
    if (file.warnings.length > before) file.invalid.add(report);
}

function inspectDeclaration(file) {
    const report = file.report;
    const warn = message => file.warnings.push(message);
    const before = file.warnings.length;
    validateNode(report, 'log.comment', warn, ['id','startedDateTime','endedDateTime','comment']);
    if (file.warnings.length > before) file.invalid.add(report);
    if (own(report,'producer')) {
        if (!record(report.producer) || !nonempty(report.producer.name)) warn('log.comment/producer/name 应为有效文本');
        validateText(report.producer,'log.comment/producer',warn,['version']);
    }
    validateArray(report,'errors','log.comment',warn);
    list(report.errors).forEach((item,i) => {
        if (!record(item)) return;
        if (!validateText(item, 'log.comment/errors/' + i, warn, ['code'])) return;
        if (!nonempty(item.information)) {
            warn('log.comment/errors/' + i + ' 缺少异常详情');
            return;
        }
        file.issues.push({status:'error', fileLevel:true, item});
    });
}

function inspectLog(log) {
    const audit = declaration(log);
    const report = audit || log._audit;
    const file = {
        log, warnings: [], requests: [], issues: [], missing: [], ids: new Map(), invalid: new WeakSet(), requestCounts: counts(),
        summary: { requests: log.entries.length, ...counts() },
        report, v2: !!audit, hasReport: !!audit || own(log, '_audit'),
        supported: !!audit || !own(report, 'version') || report.version === '1.0'
    };
    file.contextItems = audit ? audit.context : log._context;
    file.scriptItems = audit ? audit.scripts : log._script;
    file.context = namedValues(file, file.contextItems, audit ? 'context' : '_context', 'value');
    file.scripts = namedValues(file, file.scriptItems, audit ? 'scripts' : '_script', 'source');
    file.inputsValid = file.warnings.length === 0;
    if (file.supported) file.requests = log.entries.map((entry, i) => inspectRequest(file, entry, i));
    file.displayIds = displayIds(log.entries, file.requests, (r, message) => requestWarning(file, r, message));
    if (!file.supported) {
        file.warnings.push('不支持的审计版本 ' + display(report.version) + '，仅展示原始信息');
        return file;
    }
    if (audit) inspectDeclaration(file);
    else if (record(report)) checkReport(file, report);
    else if (own(log, '_audit')) file.warnings.push('log._audit 应为对象');
    // Only producer conclusions participate in protocol and pointer validation.
    for (const request of file.requests) {
        if (!request) continue;
        request.displayId = file.displayIds[request.index];
        if (audit) {
            for (const issue of request.issues) file.issues.push(issue);
            for (const node of request.fields.values()) {
                if (!nonempty(node.audit.comment)) continue;
                const {location,name} = fieldLocation(request,node);
                request.comments.extra.push({title:location + ' · ' + name, text:node.audit.comment});
            }
        }
        for (const issue of request.missing) file.missing.push(issue);
    }
    return file;
}

module.exports = {
    record, list, own, statusText, validStatus, hasVerdict, issueSource, label, display, displayValue, fieldValue,
    groupsFor, pathRows, formParams, childFields, tableChildren, fieldLocation, inspectLog, countKey,
    parseAuditJSON, readCapture, stringify
};
