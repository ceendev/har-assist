// Read MIME parameters without splitting semicolons inside quoted filenames.
function parameters(header) {
    const values = new Map();
    const parameter = /;[ \t]*([^=;\s]+)[ \t]*=[ \t]*(?:"((?:[^"\\]|\\.)*)"|([^;"\s]+))[ \t]*(?=;|$)/y;
    let start = header.indexOf(';');
    while (start >= 0 && start < header.length) {
        parameter.lastIndex = start;
        const match = parameter.exec(header);
        if (!match) return;
        const key = match[1].toLowerCase();
        if (values.has(key)) return;
        values.set(key, match[2] === undefined ? match[3] : match[2].replace(/\\(.)/g, '$1'));
        start = parameter.lastIndex;
    }
    return values;
}

function decodeBytes(value, charset) {
    return new TextDecoder(charset || 'utf-8',{fatal:true,ignoreBOM:true})
        .decode(Uint8Array.from(value,c => c.charCodeAt(0)));
}

function partField(part, encoded) {
    const separator = /\r?\n\r?\n/.exec(part);
    if (!separator) return;
    const headers = new Map();
    const head = part.slice(0,separator.index);
    for (const line of (encoded ? decodeBytes(head) : head).split(/\r?\n/)) {
        const colon = line.indexOf(':');
        if (colon < 1) return;
        const key = line.slice(0,colon).trim().toLowerCase();
        if (headers.has(key)) return;
        headers.set(key,line.slice(colon+1).trim());
    }
    const disposition = headers.get('content-disposition');
    if (!/^form-data\s*;/i.test(disposition)) return;
    const fields = parameters(disposition);
    if (!fields?.has('name')) return;
    const name = fields.get('name');
    if (fields.has('filename') || fields.has('filename*')) {
        // Some producers send only the extended filename. Never use the
        // bytes of a file as the form parameter, even for an empty filename.
        const extended = fields.get('filename*');
        const utf8 = /^utf-8'[^']*'(.*)$/i.exec(extended);
        const fileName = utf8 ? decodeURIComponent(utf8[1]) : fields.get('filename') ?? extended;
        return {name,fileName,contentType:headers.get('content-type')};
    }
    const value = part.slice(separator.index + separator[0].length);
    if (!encoded) return {name,value};
    const charset = parameters(headers.get('content-type') || '')?.get('charset');
    return {name,value:decodeBytes(value,charset)};
}

function multipart(text, boundary, encoded) {
    if (!boundary || boundary.length > 70 || boundary.endsWith(' ') || !/^[\w'()+,./:=? -]+$/.test(boundary)) return;
    // Only complete delimiter lines separate parts. Discard partial results
    // if a part cannot be identified or the capture has no closing boundary.
    const literal = boundary.replace(/[.+()?]/g, '\\$&');
    const delimiter = new RegExp('(?:^|\\r?\\n)--' + literal + '(--)?[ \\t]*(?:\\r?\\n|$)', 'g');
    const fields = [];
    let marker = delimiter.exec(text);
    if (!marker || marker[1]) return;
    for (;;) {
        const start = delimiter.lastIndex;
        marker = delimiter.exec(text);
        if (!marker) return;
        const field = partField(text.slice(start,marker.index),encoded);
        if (!field) return;
        fields.push(field);
        if (marker[1]) return fields;
    }
}

function formParams(request) {
    const body = request.postData;
    if (Array.isArray(body?.params) && body.params.length) return body.params;
    if (typeof body?.text !== 'string' || !body.text) return;
    const headers = Array.isArray(request.headers) ? request.headers : [];
    const types = [body.mimeType, ...headers.filter(h => typeof h?.name === 'string' && h.name.toLowerCase() === 'content-type').map(h => h.value)]
        .filter(type => typeof type === 'string' && /^\s*multipart\/form-data\s*(?:;|$)/i.test(type));
    if (!types.length) return;
    // Some recorders put the boundary only in Content-Type. Never guess over
    // a malformed or contradictory declaration.
    let boundary;
    for (const type of types) {
        const attributes = parameters(type.trim());
        if (!attributes) return;
        if (!attributes.has('boundary')) continue;
        const value = attributes.get('boundary');
        if (boundary !== undefined && value !== boundary) return;
        boundary = value;
    }
    // Frame the original bytes first. Binary uploads must not be fed to the
    // text decoder, even when the surrounding form is saved as Base64.
    const encoded = body.encoding === 'base64';
    try {
        const text = encoded ? atob(body.text) : body.text;
        if (boundary === undefined) boundary = /^--([^\r\n]+)\r?\n/.exec(text)?.[1].trimEnd();
        return multipart(text,boundary,encoded);
    } catch (_) {
        // Invalid Base64, unsupported charset or undecodable text: keep $body.
        return undefined;
    }
}

module.exports = { formParams };
