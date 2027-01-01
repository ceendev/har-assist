// Audit nodes keep their original HAR array position, even if a name and value repeat.
const { parse, stringify, isSafeNumber, isLosslessNumber, LosslessNumber, isNumber } = require('lossless-json');
const { alignObserved, alignResponse, pathRows } = require('./audit-observed');
const { formParams } = require('../viewer/form-params');
const record = value => value && typeof value === 'object' && !Array.isArray(value) && !isLosslessNumber(value);
function parseAuditJSON(text) {
    // Keep the native parser for ordinary captures. Retain only numbers that
    // would lose digits as a special value, including nested context data.
    if (!/"_(?:context|script|audit)"\s*:/.test(text)) return JSON.parse(text);
    return parse(text, null, {
        parseNumber: raw => isSafeNumber(raw) ? Number(raw) : new LosslessNumber(raw),
        onDuplicateKey: ({newValue}) => newValue
    });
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
const own = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const statusText = {
    passed: '通过', failed: '未通过', unaudited: '未审计', unauditable: '无法审计', error: '审计异常'
};
const validStatus = value => typeof value === 'string' && own(statusText, value);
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
function pairs(array, base) {
    if (!list(array).some(p => record(p?._audit))) return [];
    return array.map((p, i) => field(record(p?._audit) ? p._audit : undefined,
        base + '/' + i + '/_audit', p?.name, p?.value));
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
    if (!node.children) return auditChildren(node);
    if (!node.audit?.children?.length && !node.wrapped) return node.children;
    // Keep the recorded order and count separate from the extra analysis.
    const extra = auditChildren(node).filter(child => child.derived);
    if (node.wrapped) {
        const names = new Set(extra.map(child => child.name));
        for (const child of auditChildren(node.wrapped)) {
            if (child.derived && !names.has(child.name)) extra.push(child);
        }
    }
    return extra.length ? node.children.concat(extra) : node.children;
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
function producerGroups(entry) {
    const { request } = entry;
    const ra = request._audit;
    const group = (key, fallback) => {
        const a = ra?.url?.[key];
        return record(a) ? [field(a, '/_audit/url/' + key, nonempty(a.name) ? a.name : fallback)] : [];
    };
    return {
        requestHost: group('host', '主机'),
        requestPath: group('path', '路径'),
        'obj.request.queryString': pairs(request.queryString, '/queryString'),
        'obj.request.headers': pairs(request.headers, '/headers'),
        request: fields(ra?.postData, '/_audit/postData'),
        ...groupsFor(entry)
    };
}


const nonempty = value => typeof value === 'string' && value.trim() !== '';
const countKey = status => status === 'error' ? 'errors' : status;
const counts = () => ({ passed: 0, failed: 0, unaudited: 0, unauditable: 0, errors: 0 });
const richFields = ['description', 'inputs', 'algorithm', 'information'];
function namedValues(file, key, valueKey) {
    const values = Object.create(null);
    if (!own(file.log, key)) return values;
    const items = file.log[key];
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

function validateNode(a, path, warn) {
    if (!record(a)) { warn(path + ' 应为对象'); return; }
    if (own(a, 'status') && !validStatus(a.status)) warn(path + ' 的 status 无效');
    if (['unauditable','error'].includes(a.status) && !nonempty(a.information)) warn(path + ' 缺少原因 information');
    for (const key of [...richFields, 'name', 'ownership']) {
        if (own(a, key) && typeof a[key] !== 'string') warn(path + '/' + key + ' 应为文本');
    }
}
function validateArray(obj, key, path, warn) {
    if (!own(obj, key)) return;
    if (!Array.isArray(obj[key])) { warn(path + '/' + key + ' 应为数组'); return; }
    obj[key].forEach((a, i) => { if (!record(a)) warn(path + '/' + key + '/' + i + ' 应为对象'); });
}

function inspectRequest(file, entry, index) {
    const req = entry.request;
    if (!req || (!own(file.log,'_audit') && !own(req, '_audit') && ![req.headers, req.queryString].some(items =>
        list(items).some(p => own(p, '_audit'))))) return;
    const ra = req._audit;
    const result = { index, entry, counts: counts(), issues: [], missing: [], fields: new Map(), warnings: [] };
    result.formParams = formParams(req);
    result.platform = nonempty(ra?.platform) ? ra.platform.trim() : '';
    result.platformVersion = result.platform && nonempty(ra.platformVersion) ? ra.platformVersion.trim() : '';
    const warn = message => {
        result.warnings.push(message);
        file.warnings.push('entries[' + index + '] ' + message);
    };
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
            if (validStatus(ra.status)) {
                file.requestCounts[countKey(ra.status)]++;
                if (ra.status !== 'passed') result.issues.push({ status:ra.status, entry });
            }
            if (own(ra,'url') && !record(ra.url)) warn('/_audit/url 应为对象');
            for (const key of ['host','path']) {
                if (own(ra.url, key) && !record(ra.url[key])) warn('/_audit/url/' + key + ' 应为对象');
            }
            validateArray(ra, 'postData', '/_audit', warn);
            if (result.warnings.length > before) file.invalid.add(ra);
        }
    }
    for (const key of ['headers', 'queryString']) {
        list(req[key]).forEach((item, i) => {
            if (own(item, '_audit') && !record(item._audit)) warn('/' + key + '/' + i + '/_audit 应为对象');
        });
    }
    const groups = producerGroups(entry);
    result.groups = groups;
    // Build pointers from the original positions. Only these canonical pointers
    // can be valid in 1.0, so references cannot traverse arbitrary JSON keys.
    const stack = [groups.requestHost, groups.requestPath, groups['obj.request.queryString'],
        groups['obj.request.headers'], groups.request].flat().reverse();
    while (stack.length) {
        const node = stack.pop();
        const { audit, pointer } = node;
        if (!audit) continue;
        result.fields.set(pointer, node);
        const before = result.warnings.length;
        validateNode(audit, pointer, warn);
        validateArray(audit, 'children', pointer, warn);
        if (result.warnings.length > before) file.invalid.add(audit);
        const status = audit.status;
        if (validStatus(status)) {
            result.counts[countKey(status)]++;
            file.summary[countKey(status)]++;
            if (status !== 'passed') result.issues.push({ status, entry, node, pointer });
        }
        const children = childFields(node);
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
    result.provided = !!(record(ra) || result.fields.size);
    if (result.provided || own(file.log,'_audit')) return result;
}

// Use the same validated field map as the Inspector. Pair indices distinguish
// repeated query/header names, and the raw pointer is always available in details.
function fieldLocation(request, node) {
    if (node.location) return { ...node.location };
    const parts = node.pointer.split('/children/');
    let pointer = parts[0];
    const first = request.fields.get(pointer);
    const pair = /^\/(headers|queryString)\/(\d+)\/_audit$/.exec(pointer);
    let source = 'body', location = '请求体', name = display(first.name);
    if (pair) {
        const index = '[' + pair[2] + ']';
        source = pair[1] + index;
        location = (pair[1] === 'headers' ? '请求头 ' : '参数 ') + index;
    } else if (pointer.startsWith('/_audit/url/')) {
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

function inspectLog(log) {
    const report = log._audit;
    const file = {
        log, warnings: [], requests: [], issues: [], missing: [], ids: new Map(), invalid: new WeakSet(), requestCounts: counts(),
        summary: { requests: log.entries.length, ...counts() },
        supported: !own(report, 'version') || report.version === '1.0'
    };
    file.context = namedValues(file, '_context', 'value');
    file.scripts = namedValues(file, '_script', 'source');
    file.inputsValid = file.warnings.length === 0;
    if (!file.supported) {
        file.warnings.push('不支持的审计版本 ' + display(report.version) + '，仅展示原始信息');
        return file;
    }
    file.requests = log.entries.map((entry, i) => inspectRequest(file, entry, i));
    if (record(report)) checkReport(file, report);
    else if (own(log, '_audit')) file.warnings.push('log._audit 应为对象');
    // Only producer conclusions participate in protocol and pointer validation.
    for (const request of file.requests) {
        if (!request) continue;
        alignObserved(request, own(log, '_audit'));
        for (const issue of request.missing) file.missing.push(issue);
    }
    return file;
}

module.exports = {
    record, list, own, statusText, validStatus, label, display, displayValue, fieldValue,
    groupsFor, pathRows, formParams, childFields, tableChildren, fieldLocation, inspectLog, countKey,
    parseAuditJSON, readCapture, stringify
};
