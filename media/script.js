/* eslint-env browser, jquery */
/* global acquireVsCodeApi */
var har;
var reqs = [];
var selectedReq;
var selectedAudit = {};
var auditFile;
var matchesPlatform;
var dismissToolbarHint;
var selectedIndex = -1;
var visibleIndicies = [];

const vscode = acquireVsCodeApi();
if (window.HarBodyViewer) window.HarBodyViewer.setHostApi(vscode);

function getHeaderValue(headers, name) {
    var header = (Array.isArray(headers) ? headers : []).find(function (entry) {
        return String(entry.name || "").toLowerCase() == name.toLowerCase();
    });
    return header ? String(header.value || "") : "";
}

function getProtocolGroup(url, reqItem) {
    var response = reqItem && reqItem.response || {};
    if (String(reqItem && reqItem._resourceType || "").toLowerCase() == "websocket" ||
        Array.isArray(reqItem && reqItem._webSocketMessages) ||
        (Number(response.status) == 101 && getHeaderValue(response.headers, "upgrade").toLowerCase() == "websocket")) {
        return "websocket";
    }
    var protocolMatch = /^([a-z][a-z0-9+.-]*):/i.exec(url || "");
    if (!protocolMatch) {
        return "other";
    }
    var protocol = protocolMatch[1].toLowerCase();
    if (protocol == "ws" || protocol == "wss") {
        return "websocket";
    }
    if (protocol == "http" || protocol == "https") {
        return protocol;
    }
    return "other";
}

function getHttpVersionGroup(reqItem) {
    var version = String((reqItem && reqItem.request && reqItem.request.httpVersion) ||
        (reqItem && reqItem.response && reqItem.response.httpVersion) || "").trim();
    if (/^(?:HTTP\/?)?2(?:\.0)?$/i.test(version) || /^h2$/i.test(version)) {
        return "http2";
    }
    if (/^(?:HTTP\/?)?1(?:\.\d+)?$/i.test(version) || /^h1$/i.test(version)) {
        return "http1";
    }
    return "other";
}

function getMethodGroup(method) {
    var normalizedMethod = String(method || "").toUpperCase();
    var standardMethods = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "CONNECT", "TRACE"];
    return standardMethods.includes(normalizedMethod) ? normalizedMethod : "other";
}

function getStatusGroup(status) {
    var statusCode = Number(status);
    if (!Number.isFinite(statusCode) || statusCode < 100 || statusCode >= 600) {
        return "other";
    }
    return Math.floor(statusCode / 100) + "xx";
}

function getRequestPathRows(url) {
    // Extract the recorded path without URL normalization or percent-decoding:
    // dot segments, encoded slashes and empty segments can be meaningful.
    var path = String(url || "").replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/?#]*/i, "").split(/[?#]/, 1)[0];
    if (!path.startsWith("/") || path == "/") {
        return [];
    }
    return path.slice(1).split("/").map(function (value, index) {
        return { name: String(index + 1), value: value };
    });
}

function getContentGroup(mimeType) {
    var normalizedMimeType = String(mimeType || "").toLowerCase().split(";", 1)[0].trim();
    if (normalizedMimeType.startsWith("image/")) {
        return "image";
    }
    if (normalizedMimeType.startsWith("audio/") || normalizedMimeType.startsWith("video/")) {
        return "media";
    }
    if (normalizedMimeType.includes("json")) {
        return "json";
    }
    if (normalizedMimeType == "text/html" || normalizedMimeType == "application/xhtml+xml") {
        return "html";
    }
    if (normalizedMimeType.includes("xml")) {
        return "xml";
    }
    if (normalizedMimeType.includes("javascript") || normalizedMimeType.includes("ecmascript")) {
        return "javascript";
    }
    if (normalizedMimeType.startsWith("text/")) {
        return "text";
    }
    return "binary";
}

function getRequestDomain(url) {
    try {
        return new URL(String(url || "").startsWith("//") ? "https:" + url : url).host;
    } catch (error) {
        var endpointMatch = /^[^:]*:\/\/([^/]+)/.exec(url || "");
        return endpointMatch ? endpointMatch[1] : "";
    }
}

function getApplicationInfo(reqItem) {
    var app = reqItem && reqItem._app;
    if (!app) {
        return { key: "__none__", label: "未标注" };
    }
    var key = String(app.id || app.name || "__none__");
    var label = String(app.name || app.id || "未标注");
    return { key: key, label: label };
}

function matchesSearchText(value, query, mode, caseSensitive) {
    var normalizedValue = String(value || "");
    var normalizedQuery = String(query || "");
    if (!caseSensitive) {
        normalizedValue = normalizedValue.toLowerCase();
        normalizedQuery = normalizedQuery.toLowerCase();
    }
    if (mode == "startsWith") return normalizedValue.startsWith(normalizedQuery);
    if (mode == "endsWith") return normalizedValue.endsWith(normalizedQuery);
    if (mode == "equals") return normalizedValue == normalizedQuery;
    if (mode == "notContains") return !normalizedValue.includes(normalizedQuery);
    if (mode == "notEquals") return normalizedValue != normalizedQuery;
    if (mode == "wildcard" || mode == "notWildcard") {
        var wildcard = normalizedQuery.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
        var wildcardMatch = new RegExp("^" + wildcard + "$", caseSensitive ? "" : "i").test(String(value || ""));
        return mode == "wildcard" ? wildcardMatch : !wildcardMatch;
    }
    if (mode == "regex" || mode == "notRegex") {
        var regexMatch = false;
        try { regexMatch = new RegExp(normalizedQuery, caseSensitive ? "" : "i").test(String(value || "")); } catch (error) { regexMatch = false; }
        return mode == "regex" ? regexMatch : !regexMatch;
    }
    return normalizedValue.includes(normalizedQuery);
}

function getHeaderSearchValues(headers) {
    var values = [];
    (Array.isArray(headers) ? headers : []).forEach(function (header) {
        values.push(header.name || "", header.value || "", (header.name || "") + ": " + (header.value || ""));
    });
    return values;
}

function readComment(value) {
    return typeof value == "string" && value.trim() ? value : "";
}

function createSearchValues(reqItem, entity, responseBody) {
    var request = reqItem.request;
    var response = reqItem.response;
    var notes = Object.values(entity.comments).filter(Boolean);
    var postData = request.postData || {};
    var requestValues = [entity.fullURL, entity.method, entity.rawRequest, postData.mimeType || ""]
        .concat(getHeaderSearchValues(request.headers), getHeaderSearchValues(request.cookies),
            getHeaderSearchValues(request.queryString), getHeaderSearchValues(postData.params), postData.text || "");
    (Array.isArray(postData.params) ? postData.params : []).forEach(function (parameter) {
        requestValues.push(parameter.fileName || "", parameter.contentType || "");
    });
    var responseValues = [String(response.status), response.statusText || "", entity.status,
        entity.mimeType, responseBody, entity.rawResponse]
        .concat(getHeaderSearchValues(response.headers), getHeaderSearchValues(response.cookies));
    return {
        url: [entity.fullURL],
        "request-method": [entity.method],
        "request-type": [entity.method, entity.protocolGroup],
        "request-headers": getHeaderSearchValues(request.headers),
        "request-body": [postData.text || ""],
        "request-params": getHeaderSearchValues(request.queryString).concat(getHeaderSearchValues(postData.params)),
        "request-cookies": getHeaderSearchValues(request.cookies),
        request: requestValues,
        "response-type": [entity.mimeType],
        "response-headers": getHeaderSearchValues(response.headers),
        "response-body": [responseBody],
        "response-cookies": getHeaderSearchValues(response.cookies),
        status: [String(response.status), response.statusText || ""],
        server: [reqItem.serverIPAddress || ""],
        client: [reqItem.clientIPAddress || ""],
        highlight: [],
        interceptor: [],
        notes: notes,
        console: [],
        response: responseValues,
        all: requestValues.concat(responseValues, notes, entity.domain, entity.applicationLabel,
            entity.application == "__none__" ? "" : entity.application)
    };
}

function decodeResponseBody(responseContent, mimeType) {
    var text = responseContent.text || "";
    if (responseContent.encoding != "base64") {
        return text;
    }
    var binary;
    try { binary = atob(text); } catch (_) { return text; }
    var contentGroup = getContentGroup(mimeType);
    if (["image", "media", "binary"].includes(contentGroup) || typeof TextDecoder == "undefined") {
        return binary;
    }
    var charset = /charset\s*=\s*["']?([^;\s"']+)/i.exec(mimeType);
    var bytes = Uint8Array.from(binary, function (character) { return character.charCodeAt(0); });
    try {
        return new TextDecoder(charset ? charset[1] : "utf-8", { ignoreBOM: true }).decode(bytes);
    } catch (error) {
        return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    }
}

function matchesFilterGroups(filterValues, activeFilters) {
    for (var filterGroup in activeFilters) {
        if (!activeFilters[filterGroup].includes(filterValues[filterGroup])) {
            return false;
        }
    }
    return true;
}

function clampInspectorWidth(width, availableWidth, minimumWidth = 280) {
    return Math.max(0, Math.min(Math.max(minimumWidth, Number(width) || 0), availableWidth));
}

function resizeAdjacentColumns(widths, columnIndex, delta, minimumWidths) {
    var resizedWidths = widths.slice();
    var leftMinimum = minimumWidths[columnIndex] || 40;
    var rightMinimum = minimumWidths[columnIndex + 1] || 40;
    var availableWidth = resizedWidths[columnIndex] + resizedWidths[columnIndex + 1];
    var nextLeftWidth = Math.max(leftMinimum, Math.min(resizedWidths[columnIndex] + delta, availableWidth - rightMinimum));
    resizedWidths[columnIndex] = nextLeftWidth;
    resizedWidths[columnIndex + 1] = availableWidth - nextLeftWidth;
    return resizedWidths;
}

function resizeRequestColumns(widths, columnIndex, delta, minimumWidths) {
    // The two pinned columns share a fixed total width. Other columns can grow
    // the scrollable table, while URL never becomes narrower than its content.
    if (columnIndex === 4) return resizeAdjacentColumns(widths, columnIndex, delta, minimumWidths);
    var resized = widths.slice();
    resized[columnIndex] = Math.max(minimumWidths[columnIndex], widths[columnIndex] + delta);
    return resized;
}

function clampInspectorTableKeyWidth(width, tableWidth) {
    return Math.max(80, Math.min(Number(width) || 0, Math.max(80, Number(tableWidth) - 100)));
}

function getDisplayRequestId(entity) {
    return String((Number(entity && entity.index) || 0) + 1);
}

function toggleInspectorPanelState(state, panelName) {
    var requestExpanded = state.requestExpanded !== false;
    var responseExpanded = state.responseExpanded !== false;
    if (panelName == "request") {
        requestExpanded = !requestExpanded;
    } else if (panelName == "response") {
        responseExpanded = !responseExpanded;
    }
    if (!requestExpanded && !responseExpanded) {
        if (panelName == "request") {
            responseExpanded = true;
        } else {
            requestExpanded = true;
        }
    }
    return { requestExpanded: requestExpanded, responseExpanded: responseExpanded };
}

var inspectorPanelState = { requestExpanded: true, responseExpanded: true };

function applyInspectorPanelState() {
    var requestExpanded = inspectorPanelState.requestExpanded;
    var responseExpanded = inspectorPanelState.responseExpanded;
    $(".inspector-panel").each(function () {
        var panelName = $(this).attr("data-panel");
        var expanded = panelName == "request" ? requestExpanded : responseExpanded;
        var otherExpanded = panelName == "request" ? responseExpanded : requestExpanded;
        $(this).toggleClass("collapsed", !expanded);
        if (!expanded) {
            this.style.flex = "0 0 34px";
        } else if (!otherExpanded) {
            this.style.flex = "1 1 auto";
        } else {
            this.style.flex = "";
        }
        $(this).find(".inspector-panel-toggle")
            .attr("aria-expanded", String(expanded))
            .attr("aria-label", (expanded ? "收缩" : "展开") + (panelName == "request" ? "请求" : "响应") + "面板");
    });
}

function toggleInspectorPanel(panelName) {
    inspectorPanelState = toggleInspectorPanelState(inspectorPanelState, panelName);
    applyInspectorPanelState();
}

function getRawRequestTarget(url) {
    try {
        var parsedURL = new URL(url);
        return (parsedURL.pathname || "/") + (parsedURL.search || "");
    } catch (error) {
        return url || "/";
    }
}

function formatRawRequest(reqItem, content) {
    var request = reqItem && reqItem.request || {};
    var method = request.method || "GET";
    var version = request.httpVersion || "HTTP/1.1";
    var lines = [method + " " + getRawRequestTarget(request.url) + " " + version];
    var headers = Array.isArray(request.headers) ? request.headers : [];
    for (var i = 0; i < headers.length; i++) {
        lines.push(String(headers[i].name || "") + ": " + String(headers[i].value || ""));
    }
    if (content == null) {
        var payload = getBodyPayload("request", reqItem);
        content = decodeResponseBody(payload, payload.mimeType || "text/plain");
    }
    return lines.join("\n") + "\n\n" + content;
}

function formatRawResponse(reqItem, content) {
    var response = reqItem && reqItem.response || {};
    var request = reqItem && reqItem.request || {};
    var version = response.httpVersion || request.httpVersion || "HTTP/1.1";
    var status = response.status == null ? "" : response.status;
    var statusText = response.statusText || "";
    var lines = [version + " " + status + " " + statusText].filter(function (line) { return line.trim().length > 0; });
    var headers = Array.isArray(response.headers) ? response.headers : [];
    for (var i = 0; i < headers.length; i++) {
        lines.push(String(headers[i].name || "") + ": " + String(headers[i].value || ""));
    }
    if (content == null) {
        var payload = getBodyPayload("response", reqItem);
        content = decodeResponseBody(payload, payload.mimeType || "text/plain");
    }
    return lines.join("\n") + "\n\n" + (content || "");
}

var rawViewers = { request: null, response: null };
var rawViewerEntries = { request: null, response: null };
var rawViewModes = { request: "text", response: "text" };

function destroyRawEditor(source) {
    if (rawViewers[source]) {
        rawViewModes[source] = rawViewers[source].getMode();
        rawViewers[source].destroy();
    }
    rawViewers[source] = null;
    rawViewerEntries[source] = null;
}

function destroyRawEditors() {
    Object.keys(rawViewers).forEach(destroyRawEditor);
    $(".har-raw-viewer").each(function () {
        this.hidden = true;
        var section = this.parentElement;
        section.querySelector(".body-viewer-error").hidden = true;
        var fallback = section.querySelector(".raw-code");
        fallback.hidden = true;
        fallback.textContent = "";
    });
}

function renderRawViews() {
    $(".har-raw-viewer").each(function () {
        var source = this.getAttribute("data-raw-source");
        var fallback = this.parentElement.querySelector(".raw-code");
        var notice = this.parentElement.querySelector(".body-viewer-error");
        // Only keep an instance for an active Raw tab. Preserve its mode, and
        // keep its scroll/search state when only the other panel changes tabs.
        if (!selectedReq || !this.closest(".page").classList.contains("show")) {
            destroyRawEditor(source);
            this.hidden = true;
            notice.hidden = fallback.hidden = true;
            fallback.textContent = "";
            return;
        }
        if (rawViewers[source] && rawViewerEntries[source] === selectedReq) return;
        destroyRawEditor(source);
        var raw = source == "request" ? selectedReq.rawRequest : selectedReq.rawResponse;
        this.hidden = false;
        notice.hidden = fallback.hidden = true;
        fallback.textContent = "";
        try {
            var prefix = source == "request" ? formatRawRequest(selectedReq.obj, "") : formatRawResponse(selectedReq.obj, "");
            var httpMessage = { prefix: prefix, payload: getBodyPayload(source) };
            rawViewers[source] = window.HarBodyViewer.mount(this, raw, "text/plain", {
                mode: rawViewModes[source],
                httpMessage: httpMessage,
                onOpenTab: function (mode) { openViewerTab(source, mode, raw, httpMessage); }
            });
            rawViewerEntries[source] = selectedReq;
        } catch (_) {
            this.replaceChildren();
            this.hidden = true;
            notice.hidden = fallback.hidden = false;
            fallback.textContent = raw;
        }
    });
}

function runSearch() {
    while (visibleIndicies.length > 0) {
        visibleIndicies.pop();
    }
    var selectedDomain = $(".domain-filter").val() || "";
    var selectedApplication = $(".application-filter").val() || "";
    var query = $(".search").val() || "";
    var searchMode = $(".search-mode").val() || "contains";
    var searchField = $(".search-field").val() || "all";
    var caseSensitive = $(".case-sensitive").attr("aria-pressed") == "true";
    var activeFilters = {};
    $(".quick-filter.selected").each(function () {
        var filter = $(this).attr("data-filter");
        if (filter != "all") {
            var group = $(this).closest("[data-filter-group]").attr("data-filter-group");
            if (!activeFilters[group]) {
                activeFilters[group] = [];
            }
            activeFilters[group].push(filter);
        }
    });

    var i = -1;
    $(".request-items .request-item").each(function () {
        i++;
        var entity = reqs[i];
        var filterValues = {
            protocol: entity.protocolGroup,
            "http-version": entity.httpVersionGroup,
            method: entity.methodGroup,
            content: entity.contentGroup,
            status: entity.statusGroup
        };
        if (selectedDomain && entity.domain != selectedDomain) {
            $(this).hide();
            return;
        }
        if (selectedApplication && entity.application != selectedApplication) {
            $(this).hide();
            return;
        }
        if ((matchesPlatform && !matchesPlatform(i)) || !matchesFilterGroups(filterValues, activeFilters)) {
            $(this).hide();
            return;
        }
        var searchValues = entity.searchValues[searchField] || entity.searchValues.all;
        if (query.length > 0 && !searchValues.some(function (value) { return matchesSearchText(value, query, searchMode, caseSensitive); })) {
            $(this).hide();
            return;
        }
        $(this).show();
        visibleIndicies.push(i);
    });
    if (selectedIndex >= 0 && !visibleIndicies.includes(selectedIndex)) {
        closeInspector();
    }
    updateRequestURLWidth();
}

function handleRequestNavigation(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isInspectorMaximized() || document.querySelector(".audit-dialog[open]") ||
        (event.key != "ArrowUp" && event.key != "ArrowDown") || visibleIndicies.length == 0 ||
        $(event.target).closest(".toolbar, .request-inspector, .audit-hover, input, textarea, select, button, [contenteditable]:not([contenteditable='false']), [role='separator']").length > 0) {
        return;
    }
    event.preventDefault();
    var position = visibleIndicies.indexOf(selectedIndex);
    if (position < 0) {
        position = event.key == "ArrowDown" ? 0 : visibleIndicies.length - 1;
    } else {
        position = Math.max(0, Math.min(visibleIndicies.length - 1, position + (event.key == "ArrowDown" ? 1 : -1)));
    }
    selectReq(visibleIndicies[position]);
    var selectedItem = $(".request-items .request-item[index='" + selectedIndex + "']").get(0);
    if (selectedItem) {
        scrollRequestRowIntoView(selectedItem);
    }
}

function scrollRequestRowIntoView(row) {
    var pane = document.querySelector(".request-list-pane");
    var header = document.querySelector(".request-list-header");
    var bounds = row.getBoundingClientRect();
    var top = bounds.top - pane.getBoundingClientRect().top;
    var headerHeight = header.getBoundingClientRect().height;
    // Do not let scrollIntoView reset the user's horizontal URL position.
    if (top < headerHeight) pane.scrollTop += top - headerHeight;
    else if (top + bounds.height > pane.clientHeight) pane.scrollTop += top + bounds.height - pane.clientHeight;
}

function isInspectorMaximized() {
    return document.documentElement.classList.contains("inspector-maximized");
}

var splitURLScrollLeft = 0;
var requestURLWidthPending = false;

function setInspectorMaximized(maximized) {
    if (isInspectorMaximized() === maximized) return;
    var url = document.querySelector(".inspector-panel-url");
    // A wider URL bar can clamp its scroll position to zero.
    if (maximized) splitURLScrollLeft = url.scrollLeft;
    document.documentElement.classList.toggle("inspector-maximized", maximized);
    var label = maximized ? "还原 Inspector" : "最大化 Inspector";
    $(".inspector-maximize").attr("aria-pressed", String(maximized)).attr("aria-label", label).attr("title", label);
    if (!maximized && selectedReq) {
        url.scrollLeft = splitURLScrollLeft;
        if (requestURLWidthPending) updateRequestURLWidth();
    }
}

function closeInspector() {
    destroyBodyEditors();
    destroyRawEditors();
    selectedReq = null;
    selectedIndex = -1;
    setInspectorMaximized(false);
    clearTimeout(copyToastTimer);
    $(".copy-toast").removeClass("visible");
    inspectorPanelState = { requestExpanded: true, responseExpanded: true };
    $(".main-layout").removeClass("has-inspector resizing");
    $(".request-inspector").removeClass("ready");
    $(".request-item.selected").removeClass("selected");
    $(".inspector-id-badge").text("");
    var urlScroller = document.querySelector(".inspector-panel-url");
    if (urlScroller) {
        urlScroller.textContent = "";
        urlScroller.removeAttribute("title");
        urlScroller.scrollLeft = 0;
    }
    applyInspectorPanelState();
}

function setupInspectorURLScroller() {
    var scroller = document.querySelector(".inspector-panel-url");
    if (!scroller || scroller.dataset.bound == "true") {
        return;
    }
    scroller.dataset.bound = "true";
    var dragging = false;
    var dragged = false;
    var startX = 0;
    var startScrollLeft = 0;

    scroller.addEventListener("pointerdown", function (event) {
        if (event.button != 0) {
            return;
        }
        dragging = true;
        dragged = false;
        startX = event.clientX;
        startScrollLeft = scroller.scrollLeft;
        scroller.classList.add("dragging");
        if (scroller.setPointerCapture) {
            scroller.setPointerCapture(event.pointerId);
        }
    });

    scroller.addEventListener("pointermove", function (event) {
        if (!dragging) {
            return;
        }
        var delta = event.clientX - startX;
        if (Math.abs(delta) > 2) {
            dragged = true;
            event.preventDefault();
        }
        scroller.scrollLeft = startScrollLeft - delta;
    });

    function finishDrag(event) {
        if (!dragging) {
            return;
        }
        dragging = false;
        scroller.classList.remove("dragging");
        if (scroller.hasPointerCapture && scroller.hasPointerCapture(event.pointerId)) {
            scroller.releasePointerCapture(event.pointerId);
        }
    }

    scroller.addEventListener("pointerup", finishDrag);
    scroller.addEventListener("pointercancel", finishDrag);
    function copyURL(clientX, clientY) {
        if (!selectedReq || !selectedReq.fullURL) return;
        if (!clientX && !clientY) {
            var rect = scroller.getBoundingClientRect();
            clientX = rect.left + rect.width / 2;
            clientY = rect.top + rect.height / 2;
        }
        vscode.postMessage({ action: "copyRequestUrl", text: selectedReq.fullURL, clientX, clientY });
    }

    scroller.addEventListener("dblclick", function (event) {
        if (dragged || event.button !== 0) return;
        event.preventDefault();
        copyURL(event.clientX, event.clientY);
    });
    scroller.addEventListener("wheel", function (event) {
        if (scroller.scrollWidth <= scroller.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
            return;
        }
        event.preventDefault();
        scroller.scrollLeft += event.deltaY;
    }, { passive: false });
    scroller.addEventListener("keydown", function (event) {
        if (event.key == "Enter") {
            if (!event.repeat) copyURL();
        } else if (event.key == "ArrowLeft") {
            scroller.scrollLeft -= 40;
        } else if (event.key == "ArrowRight") {
            scroller.scrollLeft += 40;
        } else if (event.key == "Home") {
            scroller.scrollLeft = 0;
        } else if (event.key == "End") {
            scroller.scrollLeft = scroller.scrollWidth;
        } else {
            return;
        }
        event.preventDefault();
    });
}

var copyToastTimer;

function showCopyToastAt(clientX, clientY, success) {
    var toast = document.querySelector(".copy-toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.className = "copy-toast";
        toast.setAttribute("role", "status");
        document.body.appendChild(toast);
    }

    toast.textContent = success === false ? "请求 URL 复制失败" : "已复制";
    toast.classList.toggle("error", success === false);
    toast.classList.remove("visible");

    var anchorX = Number.isFinite(clientX) ? clientX : window.innerWidth / 2;
    var anchorY = Number.isFinite(clientY) ? clientY : window.innerHeight / 2;
    var gap = 12;
    var margin = 8;
    var left = Math.max(margin, Math.min(anchorX + gap, window.innerWidth - toast.offsetWidth - margin));
    var top = anchorY + gap;
    if (top + toast.offsetHeight > window.innerHeight - margin) {
        top = Math.max(margin, anchorY - toast.offsetHeight - gap);
    }
    toast.style.left = left + "px";
    toast.style.top = top + "px";
    toast.classList.add("visible");

    clearTimeout(copyToastTimer);
    copyToastTimer = setTimeout(function () {
        toast.classList.remove("visible");
    }, 1600);
}

function setupInspectorResizer() {
    var splitter = document.querySelector(".inspector-splitter");
    if (!splitter || splitter.dataset.bound == "true") {
        return;
    }
    splitter.dataset.bound = "true";
    var layout = document.querySelector(".main-layout");
    var inspector = document.querySelector(".request-inspector");
    var pane = document.querySelector(".request-list-pane");
    var idHeader = pane.querySelector(".request-list-header > :first-child");

    function updateWidth(width) {
        if (isInspectorMaximized()) return;
        // A filtered list can gain or lose a scrollbar even without a window resize.
        var gutter = pane.offsetWidth - pane.clientWidth;
        var available = layout.getBoundingClientRect().width - splitter.getBoundingClientRect().width
            - idHeader.getBoundingClientRect().width - gutter;
        var minimum = parseFloat(getComputedStyle(inspector).minWidth) || 280;
        var current = width === undefined ? inspector.getBoundingClientRect().width
            : clampInspectorWidth(width, available, minimum);
        layout.style.setProperty("--request-list-gutter", gutter + "px");
        if (width !== undefined) {
            // At the stop, keep tracking the ID column as the editor or column changes size.
            layout.style.setProperty("--inspector-width", current === available ? "100%" : current + "px");
        }
        pane.classList.toggle("id-only", current >= available - 0.5);
        splitter.setAttribute("aria-valuemin", Math.round(minimum));
        splitter.setAttribute("aria-valuemax", Math.round(available));
        splitter.setAttribute("aria-valuenow", Math.round(current));
    }
    if (typeof ResizeObserver === "function") {
        var observer = new ResizeObserver(function () {
            if (layout.classList.contains("has-inspector")) updateWidth();
        });
        observer.observe(pane);
        observer.observe(inspector);
        observer.observe(idHeader);
    }

    splitter.addEventListener("pointerdown", function (event) {
        if (event.button !== 0) {
            return;
        }
        event.preventDefault();
        var startX = event.clientX;
        var startWidth = inspector.getBoundingClientRect().width;
        if (splitter.setPointerCapture) splitter.setPointerCapture(event.pointerId);
        layout.classList.add("resizing");

        function handleMove(moveEvent) {
            updateWidth(startWidth + startX - moveEvent.clientX);
        }

        function handleUp() {
            layout.classList.remove("resizing");
            window.removeEventListener("pointermove", handleMove);
            window.removeEventListener("pointerup", handleUp);
            window.removeEventListener("pointercancel", handleUp);
            window.removeEventListener("blur", handleUp);
        }

        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
        window.addEventListener("pointercancel", handleUp);
        window.addEventListener("blur", handleUp);
    });

    splitter.addEventListener("keydown", function (event) {
        if (event.key != "ArrowLeft" && event.key != "ArrowRight") {
            return;
        }
        event.preventDefault();
        var direction = event.key == "ArrowLeft" ? 20 : -20;
        updateWidth(inspector.getBoundingClientRect().width + direction);
    });

    var horizontalSplitter = document.querySelector(".inspector-horizontal-splitter");
    if (!horizontalSplitter || horizontalSplitter.dataset.bound == "true") {
        return;
    }
    horizontalSplitter.dataset.bound = "true";

    var panels = document.querySelector(".inspector-panels");
    var requestPanel = document.querySelector(".request-panel");
    var responsePanel = document.querySelector(".response-panel");
    if (!panels || !requestPanel || !responsePanel) return;

    function resizePanels(height) {
        var available = panels.getBoundingClientRect().height - horizontalSplitter.getBoundingClientRect().height;
        var requestHeight = Math.max(62, Math.min(height, available - 62));
        // Restoring the toolbar can leave less space than the last drag allowed.
        requestPanel.style.flex = "0 1 " + requestHeight + "px";
        responsePanel.style.flex = "1 0 62px";
    }

    horizontalSplitter.addEventListener("pointerdown", function (event) {
        if (requestPanel.classList.contains("collapsed") || responsePanel.classList.contains("collapsed")) {
            return;
        }
        event.preventDefault();
        var startY = event.clientY;
        var startRequestHeight = requestPanel.getBoundingClientRect().height;

        function handleMove(moveEvent) {
            resizePanels(startRequestHeight + moveEvent.clientY - startY);
        }

        function handleUp() {
            window.removeEventListener("pointermove", handleMove);
            window.removeEventListener("pointerup", handleUp);
        }

        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
    });

    horizontalSplitter.addEventListener("keydown", function (event) {
        if (event.key != "ArrowUp" && event.key != "ArrowDown") {
            return;
        }
        if (requestPanel.classList.contains("collapsed") || responsePanel.classList.contains("collapsed")) {
            return;
        }
        event.preventDefault();
        var delta = event.key == "ArrowUp" ? -20 : 20;
        resizePanels(requestPanel.getBoundingClientRect().height + delta);
    });
}

function updateRequestURLWidth() {
    var layout = document.querySelector(".main-layout");
    if (!layout) return;
    // Hidden rows have no geometry. Defer a resize or font change until the list returns.
    requestURLWidthPending = isInspectorMaximized();
    if (requestURLWidthPending) return;
    var width = 160;
    // Measure unwrapped spans with the actual VS Code font. Read all sizes
    // before the single style write, and only include visible filtered rows.
    document.querySelectorAll(".request-items .request-url-text").forEach(function (span) {
        if (span.closest(".request-item").style.display === "none") return;
        width = Math.max(width, Math.ceil(span.getBoundingClientRect().width) + 18);
    });
    layout.style.setProperty("--request-url-content-width", width + "px");
}

function setupRequestColumnResizers() {
    var header = document.querySelector(".request-list-header");
    var layout = document.querySelector(".main-layout");
    if (!header || !layout) {
        return;
    }
    var minimumWidths = [42, 90, 60, 160, 60, 54];
    var columnProperties = ["--request-id-width", "--request-application-width", "--request-method-width", "--request-url-user-width", "--request-time-width", "--request-status-width"];

    if (layout.dataset.requestSizingBound !== "true") {
        layout.dataset.requestSizingBound = "true";
        window.addEventListener("resize", updateRequestURLWidth);
        if (document.fonts) {
            document.fonts.ready.then(updateRequestURLWidth);
            document.fonts.addEventListener("loadingdone", updateRequestURLWidth);
        }
    }

    function getColumnWidths() {
        return Array.from(header.children).map(function (cell) {
            return cell.getBoundingClientRect().width;
        });
    }

    function applyColumnWidths(widths, columnIndex, delta) {
        minimumWidths[3] = parseFloat(layout.style.getPropertyValue("--request-url-content-width")) || 160;
        var resized = resizeRequestColumns(widths, columnIndex, delta, minimumWidths);
        var changed = columnIndex === 4 ? [4, 5] : [columnIndex];
        changed.forEach(function (index) {
            layout.style.setProperty(columnProperties[index], Math.round(resized[index] * 10) / 10 + "px");
        });
    }

    document.querySelectorAll(".request-column-resizer").forEach(function (resizer) {
        if (resizer.dataset.bound == "true") {
            return;
        }
        resizer.dataset.bound = "true";
        var columnIndex = Number(resizer.dataset.columnIndex);

        resizer.addEventListener("pointerdown", function (event) {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            if (resizer.setPointerCapture) resizer.setPointerCapture(event.pointerId);
            var startX = event.clientX;
            var startWidths = getColumnWidths();
            document.body.classList.add("resizing-columns");

            function handleMove(moveEvent) {
                applyColumnWidths(startWidths, columnIndex, moveEvent.clientX - startX);
            }

            function handleUp() {
                document.body.classList.remove("resizing-columns");
                window.removeEventListener("pointermove", handleMove);
                window.removeEventListener("pointerup", handleUp);
                window.removeEventListener("pointercancel", handleUp);
            }

            window.addEventListener("pointermove", handleMove);
            window.addEventListener("pointerup", handleUp);
            window.addEventListener("pointercancel", handleUp);
        });

        resizer.addEventListener("keydown", function (event) {
            if (event.key != "ArrowLeft" && event.key != "ArrowRight") {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            applyColumnWidths(getColumnWidths(), columnIndex, event.key == "ArrowLeft" ? -12 : 12);
        });
    });
}

function setupDataTableColumnResizers() {
    var inspector = document.querySelector(".request-inspector");
    if (!inspector) {
        return;
    }
    document.querySelectorAll("[data-table], [data-overview-table]").forEach(function (table) {
        if (table.classList.contains("with-audit") || table.parentElement.hidden) return;
        var resizer = document.createElement("div");
        resizer.className = "data-table-column-resizer";
        resizer.setAttribute("role", "separator");
        resizer.setAttribute("aria-label", "调整 Inspector 表格列宽");
        resizer.setAttribute("aria-orientation", "vertical");
        resizer.setAttribute("tabindex", "0");
        table.appendChild(resizer);

        function applyKeyWidth(width) {
            var nextWidth = clampInspectorTableKeyWidth(width, table.getBoundingClientRect().width);
            var property = table.hasAttribute("data-overview-table") ? "--overview-key-width"
                : table.classList.contains("request-path-table") ? "--request-path-index-width" : "--inspector-key-width";
            inspector.style.setProperty(property, nextWidth + "px");
            resizer.setAttribute("aria-valuenow", Math.round(nextWidth));
        }

        resizer.addEventListener("pointerdown", function (event) {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            if (resizer.setPointerCapture) resizer.setPointerCapture(event.pointerId);
            var tableRect = table.getBoundingClientRect();
            var startX = event.clientX;
            var resizerRect = resizer.getBoundingClientRect();
            var startWidth = resizerRect.left + resizerRect.width / 2 - tableRect.left;
            document.body.classList.add("resizing-columns");

            function handleMove(moveEvent) {
                applyKeyWidth(startWidth + moveEvent.clientX - startX);
            }

            function handleUp() {
                document.body.classList.remove("resizing-columns");
                window.removeEventListener("pointermove", handleMove);
                window.removeEventListener("pointerup", handleUp);
                window.removeEventListener("pointercancel", handleUp);
            }

            window.addEventListener("pointermove", handleMove);
            window.addEventListener("pointerup", handleUp);
            window.addEventListener("pointercancel", handleUp);
        });

        resizer.addEventListener("keydown", function (event) {
            if (event.key != "ArrowLeft" && event.key != "ArrowRight") {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            var tableRect = table.getBoundingClientRect();
            var resizerRect = resizer.getBoundingClientRect();
            var currentWidth = resizerRect.left + resizerRect.width / 2 - tableRect.left;
            applyKeyWidth(currentWidth + (event.key == "ArrowLeft" ? -12 : 12));
        });
    });
}

function populateFilterOptions(entries) {
    var domains = Object.create(null);
    var applications = Object.create(null);
    var hasUnlabeledApplication = false;
    for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        var domain = getRequestDomain(entry.request && entry.request.url);
        if (domain) {
            domains[domain] = true;
        }
        var application = getApplicationInfo(entry);
        if (application.key == "__none__") {
            hasUnlabeledApplication = true;
        } else {
            applications[application.key] = application.label;
        }
    }

    // Keep each filter's own first option when switching captures.
    $(".domain-filter, .application-filter").each(function () {
        this.options.length = 1;
        this.selectedIndex = 0;
    });
    var domainSelect = $(".domain-filter");
    Object.keys(domains).sort().forEach(function (domain) {
        domainSelect.append($("<option>").attr("value", domain).text(domain));
    });

    var applicationSelect = $(".application-filter");
    Object.keys(applications).sort(function (left, right) {
        return applications[left].localeCompare(applications[right]);
    }).forEach(function (key) {
        applicationSelect.append($("<option>").attr("value", key).text(applications[key]));
    });
    if (hasUnlabeledApplication) {
        applicationSelect.append($("<option>").attr("value", "__none__").text("未标注"));
    }
}

// Build the tab list after rendering. A page can contain several independent
// sections (query and form rows, or entry and request comments).
function refreshInspectorTabs() {
    document.querySelectorAll(".inspector-panel").forEach(function (panel) {
        var group = panel.querySelector(".tab-group");
        var pages = Array.from(panel.querySelectorAll(".inspector-panel-content > .page:not([disabled])"));
        var available = pages.filter(function (page) {
            return !page.querySelector(":scope > .inspector-section") ||
                page.querySelector(":scope > .inspector-section:not([hidden])");
        });
        function activate(current) {
            pages.forEach(function (page) {
                page.classList.toggle("show", page === current);
                page.inert = page !== current;
            });
            for (var tab of group.children) {
                var active = tab.name === current.getAttribute("name");
                tab.classList.toggle("selected", active);
                tab.setAttribute("aria-pressed", active);
            }
            group.querySelector(".selected")?.scrollIntoView({block:"nearest", inline:"nearest"});
        }
        group.replaceChildren(...available.map(function (page) {
            var tab = document.createElement("button");
            tab.type = "button";
            tab.name = tab.textContent = page.getAttribute("name");
            tab.className = "tab";
            tab.onclick = function () {
                activate(page);
                renderRawViews();
            };
            return tab;
        }));
        activate(available.find(page => page.classList.contains("show")) || available[0]);
    });
}

// Native title popups are unreliable in WebViews. Keep one tooltip outside
// the search box so its overflow clipping cannot hide the hint.
function bindToolbarHints(toolbar) {
    const tip = toolbar.querySelector(".toolbar-tooltip");
    const view = toolbar.ownerDocument.defaultView;
    let timer;
    function dismiss() {
        clearTimeout(timer);
        tip.hidden = true;
    }
    function show(button) {
        dismiss();
        if (button.hidden || button.disabled) return;
        const rect = button.getBoundingClientRect();
        tip.textContent = button.getAttribute("aria-label");
        tip.hidden = false;
        const margin = 6;
        const center = rect.left + (rect.width - tip.offsetWidth) / 2;
        const below = rect.bottom + margin;
        const top = below + tip.offsetHeight <= view.innerHeight ? below : rect.top - tip.offsetHeight - margin;
        tip.style.left = Math.max(margin, Math.min(center, view.innerWidth - tip.offsetWidth - margin)) + "px";
        tip.style.top = Math.max(margin, top) + "px";
    }
    for (const button of toolbar.querySelectorAll("[data-toolbar-hint]")) {
        button.addEventListener("pointerenter", event => {
            if (event.pointerType === "touch" || event.buttons) return;
            dismiss();
            timer = setTimeout(() => show(button), 240);
        });
        button.addEventListener("focus", () => {
            if (button.matches(":focus-visible")) show(button);
        });
        button.addEventListener("pointerleave", dismiss);
        button.addEventListener("blur", dismiss);
    }
    toolbar.addEventListener("pointerdown", dismiss);
    toolbar.addEventListener("click", dismiss);
    view.addEventListener("keydown", event => { if (event.key === "Escape") dismiss(); });
    view.addEventListener("blur", dismiss);
    view.addEventListener("resize", dismiss);
    return dismiss;
}

function setupGUI() {
    if (dismissToolbarHint) dismissToolbarHint();
    else dismissToolbarHint = bindToolbarHints($(".toolbar")[0]);

    $(".inspector-panel").each(function () {
        $(this).find(".tab-group").empty();
        $(this).find(".page").removeClass("show").first().addClass("show");
    });

    $(".inspector-panel-toggle").off().on("click", function () {
        toggleInspectorPanel($(this).closest(".inspector-panel").attr("data-panel"));
    });

    applyInspectorPanelState();
    renderRawViews();

    $(".quick-filter").off().on("click", function () {
        var filter = $(this).attr("data-filter");
        if (filter == "all") {
            $(".quick-filter").removeClass("selected");
            $(this).addClass("selected");
        } else {
            $(".quick-filter[data-filter='all']").removeClass("selected");
            $(this).toggleClass("selected");
            if ($(".quick-filter.selected").length == 0) {
                $(".quick-filter[data-filter='all']").addClass("selected");
            }
        }
        runSearch();
    });

    $(".domain-filter,.application-filter,.search-field,.search-mode").off().on("change", runSearch);
    $(".search").off().on("input", runSearch);
    $(".case-sensitive").off().on("click", function () {
        var enabled = $(this).attr("aria-pressed") != "true";
        $(this).attr("aria-pressed", enabled ? "true" : "false").toggleClass("selected", enabled);
        runSearch();
    });
    $(".clear-search").off().on("click", function () {
        $(".search").val("");
        runSearch();
        $(".search").focus();
    });
    $(".inspector-maximize").off().on("click", function () {
        setInspectorMaximized(!isInspectorMaximized());
    });
    $(".inspector-close").off().on("click", closeInspector);

    $(".request-items .request-item").off()
        .on("click", function () {
            var index = Number($(this).attr("index"));
            if ($(".main-layout").hasClass("has-inspector")) {
                selectReq(index);
                return;
            }
            selectedIndex = index;
            $(".request-item.selected").removeClass("selected");
            $(this).addClass("selected");
        })
        .on("dblclick", function () {
            selectReq(Number($(this).attr("index")));
        });

    setupInspectorResizer();
    setupInspectorURLScroller();
    setupRequestColumnResizers();

    document.removeEventListener('keydown', handleRequestNavigation);
    document.addEventListener('keydown', handleRequestNavigation);
    runSearch();
}

function getNested(path) {
    var args = path.split('.');
    var obj = selectedReq;

    for (var i = 0; i < args.length; i++) {
        if (!obj || !Object.prototype.hasOwnProperty.call(obj, args[i])) {
            return "";
        }
        obj = obj[args[i]];
    }
    return obj;
}

function round(num, place) {
    return +(Math.round(num + "e+" + place) + "e-" + place);
}

function selectReq(index) {
    if (!reqs[index]) {
        return;
    }
    selectedIndex = index;
    selectedReq = reqs[index];
    $(".main-layout").addClass("has-inspector");
    $(".request-inspector").addClass("ready");
    $(".request-item.selected").removeClass("selected");
    $(".request-item[index='" + index + "']").addClass("selected");
    $(".inspector-id-badge").text("#" + getDisplayRequestId(selectedReq));
    $(".inspector-method-badge").attr("type", selectedReq.method);
    $(".response-panel").attr("data-status-group", selectedReq.statusGroup);
    $(".inspector-panel-url").attr("title", selectedReq.fullURL);
    $("*[data]:not([round])").each(function () {
        var value = getNested($(this).attr("data"));
        $(this).text(value == null ? "" : String(value));
    });
    var urlScroller = document.querySelector(".inspector-panel-url");
    if (urlScroller) {
        urlScroller.scrollLeft = 0;
    }
    $(".inspector-comment").each(function () {
        this.parentElement.hidden = !this.textContent;
    });
    $("*[data][round]").each(function () {
        $(this).text(round(getNested($(this).attr("data")), $(this).attr("round")));
    });
    selectedAudit = auditFile?.supported
        ? window.HarAudit.groupsFor(selectedReq.obj) : {};
    $(".inspector-section.has-audit-table").removeClass("has-audit-table");
    $("*[data-table]").html("").removeClass("with-audit");
    $("*[data-table]").each(function () {
        var fields = selectedAudit[this.dataset.table];
        if (fields && fields.length) {
            this.parentElement.hidden = false;
            this.parentElement.classList.add("has-audit-table");
            this.classList.add("with-audit");
            window.HarAudit.renderTable(this, fields, { file: auditFile, entry: selectedReq.obj });
            return;
        }
        var table = getNested(this.dataset.table);
        // A multipart file can have a fileName but no inline value in HAR 1.2.
        var form = this.dataset.table === "obj.request.postData.params";
        var rows = Array.isArray(table) ? table.filter(row => row?.value !== undefined || (form && row?.fileName)) : [];
        this.parentElement.hidden = !rows.length;
        if (!rows.length) return;
        if ($(this).attr("data-key-label")) {
            $(this).append($("<div>").addClass("data-row data-table-header").append(
                $("<div>").addClass("data-key").text($(this).attr("data-key-label")),
                $("<div>").addClass("data-value").text($(this).attr("data-value-label"))
            ));
        }
        for (var tableItem of rows) {
            $(this).append($("<div>").addClass("data-row").append(
                $("<div>").addClass("data-key").text(String(tableItem.name)),
                $("<div>").addClass("data-value").text(String(tableItem.value === undefined ? tableItem.fileName : tableItem.value))
            ));
        }
    });
    if (window.HarOverview) {
        window.HarOverview.renderOverview(document.querySelector(".request-overview"), selectedReq.obj, har.log.creator);
    }
    setupDataTableColumnResizers();

    $("*[require-value]").each(function () {
        var components = $(this).attr("require-value").split("=");
        var value = getNested(components[0]);
        if (new RegExp(components[1]).test(value)) {
            $(this).show();
        } else {
            $(this).hide();
        }
    });

    $("*[data-to]").each(function () {
        if (typeof $(this).attr("require-value") !== 'undefined' && $(this).attr("require-value") !== false) {
            var components = $(this).attr("require-value").split("=");
            var value = getNested(components[0]);
            if (!new RegExp(components[1]).test(value)) {
                return;
            }
        }
        var components = $(this).attr("data-to").split("=");
        var value = getNested(components[1]);
        $(this).attr(components[0], value);
    });

    $(".code-block.shorten").each(function () {
        $(this).scrollTop(0);
        if (selectedReq.formatted) {
            $(this).addClass("formatted");
        } else {
            $(this).removeClass("formatted");
        }
        // if(selectedReq != null && selectedReq.content.length > 10000){
        //     $(this).addClass("collapsable").addClass("collapsed");
        //     $(this).html(selectedReq.contentShort);
        // }else{
        //     $(this).removeClass("collapsable").removeClass("collapsed");
        //     $(this).html(selectedReq.content);
        // }
        $(this).html(selectedReq.contentShort.toString().toHtmlEntities());
    });

    // Run after the generic field visibility updates so they cannot reveal the old text view.
    renderBodyViews();
    refreshInspectorTabs();
    renderRawViews();

    $(".stack").html("");
    if (selectedReq.obj._initiator?.type == "script") {
        for (var i = 0; i < selectedReq.obj._initiator.stack.callFrames.length; i++) {
            var frame = selectedReq.obj._initiator.stack.callFrames[i];
            const re = new RegExp('(?:.+\/)([^\/?]+)', 'gm');
            var URLMatch = re.exec(frame.url);
            var file = URLMatch == null ? "" : URLMatch[1];
            $(".stack").append(`<tr>
                <td class="stack-frame-function">`+ (frame.functionName.length == 0 ? "(anonymous)" : frame.functionName) + `</td>
                <td class="stack-frame-sID">`+ frame.scriptId + `</td>
                <td class="stack-frame-location">(`+ frame.lineNumber + ":" + frame.columnNumber + `)</td>
                <td class="stack-frame-file"><div>`+ file + `</div></td>
            </tr>`);
        }
    }

    $(".request-inspector").addClass("ready");
}

function toggleBlockCollapse(block) {
    if (block.hasClass("collapsed")) {
        block.removeClass("collapsed");
        $(block).html(getNested($(block).attr("data")).toString().toHtmlEntities());
    } else {
        block.addClass("collapsed");
        $(block).html(getNested($(block).attr("data") + "Short").toString().toHtmlEntities());
    }
}

function formatXML(input, indent) {
    indent = indent || '\t'; //you can set/define other ident than tabs


    //PART 1: Add \n where necessary
    xmlString = input.replace(/^\s+|\s+$/g, '');  //trim it (just in case) {method trim() not working in IE8}

    xmlString = input
        .replace(/(<([a-zA-Z]+\b)[^>]*>)(?!<\/\2>|[\w\s])/g, "$1\n") //add \n after tag if not followed by the closing tag of pair or text node
        .replace(/(<\/[a-zA-Z]+[^>]*>)/g, "$1\n") //add \n after closing tag
        .replace(/>\s+(.+?)\s+<(?!\/)/g, ">\n$1\n<") //add \n between sets of angled brackets and text node between them
        .replace(/>(.+?)<([a-zA-Z])/g, ">\n$1\n<$2") //add \n between angled brackets and text node between them
        .replace(/\?></, "?>\n<") //detect a header of XML

    xmlArr = xmlString.split('\n');  //split it into an array (for analise each line separately)



    //PART 2: indent each line appropriately

    var tabs = '';  //store the current indentation
    var start = 0;  //starting line

    if (/^<[?]xml/.test(xmlArr[0])) start++;  //if the first line is a header, ignore it

    for (var i = start; i < xmlArr.length; i++) //for each line
    {
        var line = xmlArr[i].replace(/^\s+|\s+$/g, '');  //trim it (just in case)

        if (/^<[/]/.test(line))  //if the line is a closing tag
        {
            tabs = tabs.replace(indent, '');  //remove one indent from the store
            xmlArr[i] = tabs + line;  //add the tabs at the beginning of the line
        }
        else if (/<.*>.*<\/.*>|<.*[^>]\/>/.test(line))  //if the line contains an entire node
        {
            //leave the store as is
            xmlArr[i] = tabs + line; //add the tabs at the beginning of the line
        }
        else if (/<.*>/.test(line)) //if the line starts with an opening tag and does not contain an entire node
        {
            xmlArr[i] = tabs + line;  //add the tabs at the beginning of the line
            tabs += indent;  //and add one indent to the store
        }
        else  //if the line contain a text node
        {
            xmlArr[i] = tabs + line;  // add the tabs at the beginning of the line
        }
    }


    //PART 3: return formatted string (source)
    return xmlArr.join('\n');  //rejoin the array to a string and return it
}

function formatJSON(text) {
    try {
        return JSON.stringify(JSON.parse(text), null, 4);
    } catch (e) {
        return text;
    }
}

function format(text, mimeType) {
    var normalizedMimeType = String(mimeType || "").toLowerCase().split(";", 1)[0].trim();
    if (normalizedMimeType == "text/html" || normalizedMimeType == "text/xml" || normalizedMimeType == "application/xhtml+xml") {
        return formatXML(text);
    } else if (normalizedMimeType == "application/json" || normalizedMimeType.endsWith("+json")) {
        return formatJSON(text);
    } else {
        return text;
    }
}

var bodyViewers = { request: null, response: null };

function getBodyPayload(source, entry) {
    entry = entry || selectedReq && selectedReq.obj || {};
    var request = entry.request || {};
    var response = entry.response || {};
    var record = source == "request" ? request.postData || {} : response.content || {};
    var header = getHeaderValue(source == "request" ? request.headers : response.headers, "content-type");
    var mime = record.mimeType || header || "";
    var charset = /charset\s*=\s*["']?([^;\s"']+)/i.exec(header);
    if (charset && !/charset\s*=/i.test(mime)) mime += "; charset=" + charset[1];
    return { text: String(record.text == null ? "" : record.text), mimeType: mime, encoding: typeof record.text === "string" ? record.encoding || "" : "", baseURL: request.url || "" };
}

function openViewerTab(source, mode, raw, httpMessage) {
    var message = { action: "openNewTab", source: source, mode: mode, entryIndex: selectedReq.index };
    if (httpMessage) {
        message.text = raw;
        message.httpMessage = httpMessage;
    } else {
        Object.assign(message, getBodyPayload(source));
        if (selectedAudit[source]?.length) message.auditLog = window.HarAudit.stringify(har.log);
    }
    vscode.postMessage(message);
}

function destroyBodyEditors() {
    Object.keys(bodyViewers).forEach(function (source) {
        if (bodyViewers[source]) bodyViewers[source].destroy();
        bodyViewers[source] = null;
    });
}

function renderBodyViews() {
    destroyBodyEditors();
    $(".har-body-viewer").each(function () {
        var viewer = this;
        var source = viewer.getAttribute("data-body-source");
        var payload = getBodyPayload(source);
        viewer.innerHTML = "";
        viewer.hidden = true;
        var textBlock = source == "request" ? document.querySelector(".request-body-text") : document.querySelector(".response-panel .code-block.shorten");
        var notice = viewer.parentElement.querySelector(".body-viewer-error");
        if (selectedAudit[source]?.length) {
            payload.audit = { nodes: selectedAudit[source], scope: { file: auditFile, entry: selectedReq.obj } };
        }
        var hasBody = payload.text.length > 0 || !!payload.audit;
        viewer.closest(".page").classList.toggle("fitted-body", hasBody);
        viewer.parentElement.hidden = !hasBody;
        notice.hidden = true;
        if (selectedReq && hasBody) {
            viewer.hidden = false;
            try {
                payload.onOpenTab = function (mode) { openViewerTab(source, mode); };
                bodyViewers[source] = window.HarBodyViewer.mount(viewer, payload.text, payload.mimeType, payload);
            } catch (error) {
                viewer.textContent = "";
                viewer.hidden = true;
                notice.hidden = false;
            }
        }
        if (textBlock) {
            textBlock.hidden = !viewer.hidden || !hasBody;
            textBlock.textContent = textBlock.hidden ? "" : payload.text;
        }
    });
}

async function loadHARByURL(harURL) {
    try {
        const response = await fetch(harURL);
        if (!response.ok) {
            throw new Error(`Unable to read HAR file (${response.status})`);
        }
        loadHAR(await response.text());
    } catch (error) {
        showLoadError(error);
    }
}

function loadHAR(harText) {
    try {
        var parsed = window.HarAudit?.readCapture(harText);
        har = parsed ? parsed.capture : JSON.parse(harText);
        if (!har?.log || !Array.isArray(har.log.entries)) {
            throw new Error("The HAR file does not contain a valid log.entries array.");
        }
    } catch (error) {
        showLoadError(error instanceof SyntaxError ? new Error("The HAR file is not valid JSON.") : error);
        return;
    }
    reqs.length = 0;
    visibleIndicies.length = 0;
    closeInspector();
    $(".request-items").empty();
    auditFile = parsed?.file;
    if (auditFile) window.HarAudit.prepareReports(auditFile, vscode);
    matchesPlatform = auditFile && window.HarAudit.setupPlatformFilter(auditFile.requests, runSearch);
    populateFilterOptions(har.log.entries);
    for (var i = 0; i < har.log.entries.length; i++) {
        addRequestItem(har.log.entries[i]);
    }
    setupGUI();
    $(".item-loader").addClass("hide");
}

function showLoadError(error) {
    if (selectedReq) closeInspector();
    $(".item-loader").addClass("hide");
    $(".request-items").empty().append($("<div>").addClass("load-error").text(error.message));
    console.error(error);
}

function addRequestItem(reqItem) {
    var endpointRegEx = new RegExp("^[^:]*:\/\/([^/]*)([^?]*)");
    var endpointComponents = endpointRegEx.exec(reqItem.request.url);
    var responseContent = reqItem.response.content || {};
    var mimeType = responseContent.mimeType || getHeaderValue(reqItem.response.headers, "content-type") || "text/plain";
    var application = getApplicationInfo(reqItem);
    var domain = getRequestDomain(reqItem.request.url);
    var endpoint = endpointComponents ? endpointComponents[2] : reqItem.request.url;
    var requestHeaders = Array.isArray(reqItem.request.headers) ? reqItem.request.headers : [];
    var referer = "";
    for (var i = 0; i < requestHeaders.length; i++) {
        if (String(requestHeaders[i].name || "").toLowerCase() == "referer") {
            referer = requestHeaders[i].value;
        }
    }
    var content = "";
    var formatted = false;
    var responseBody = decodeResponseBody(responseContent, mimeType);
    var requestPostData = reqItem.request.postData || {};
    var requestBody = format(requestPostData.text || "", requestPostData.mimeType || getHeaderValue(reqItem.request.headers, "content-type"));
    if (responseContent.text != null) {
        content = responseBody;
        if (mimeType != "text/plain") {
            if (mimeType.includes("image/")) {
                content = responseContent.encoding == "base64"
                    ? "data:" + mimeType + ";base64," + responseContent.text
                    : "data:" + mimeType + "," + encodeURIComponent(responseContent.text);
            } else {
                formatted = true;
            }
        }
        content = format(content, mimeType);
    }
    var item = {
        "method": reqItem.request.method,
        "time": reqItem.time,
        "fullURL": reqItem.request.url,
        "requestHost": domain ? [{ name: "主机", value: domain }] : [],
        "requestPath": getRequestPathRows(reqItem.request.url),
        "comments": {
            entry: readComment(reqItem.comment),
            request: readComment(reqItem.request.comment),
            response: readComment(reqItem.response.comment)
        },
        "domain": domain,
        "endpoint": endpoint,
        "application": application.key,
        "applicationLabel": application.label,
        "httpVersion": reqItem.request.httpVersion || reqItem.response.httpVersion || "HTTP/1.1",
        "referer": referer,
        "status": reqItem.response.status + " " + reqItem.response.statusText,
        "index": reqs.length,
        "content": content,
        "requestBody": requestBody,
        "requestBodyRaw": requestPostData.text || "",
        "requestBodyMime": requestPostData.mimeType || getHeaderValue(reqItem.request.headers, "content-type") || "",
        "responseBodyRaw": responseBody,
        "contentShort": content.substring(0, 5000),
        "mimeType": mimeType,
        "formatted": formatted,
        "protocolGroup": getProtocolGroup(reqItem.request.url, reqItem),
        "httpVersionGroup": getHttpVersionGroup(reqItem),
        "methodGroup": getMethodGroup(reqItem.request.method),
        "contentGroup": getContentGroup(mimeType),
        "statusGroup": getStatusGroup(reqItem.response.status),
        "rawRequest": formatRawRequest(reqItem),
        "rawResponse": formatRawResponse(reqItem),
        "obj": reqItem
    };
    item.searchValues = createSearchValues(reqItem, item, responseBody);
    reqs.push(item);
    addRequestGUIItem(item);
}

function addRequestGUIItem(entity) {
    var newItem = $(".templates .request-item").first().clone();
    newItem.attr("type", entity.obj.request.method);
    newItem.attr("reqType", entity.obj._resourceType);
    newItem.attr("time", entity.obj.time);
    newItem.attr("endpoint", entity.endpoint);
    newItem.attr("fullURL", entity.fullURL);
    newItem.attr("domain", entity.domain);
    newItem.attr("application", entity.application);
    newItem.attr("protocol", entity.protocolGroup);
    newItem.attr("http-version", entity.httpVersionGroup);
    newItem.attr("method-group", entity.methodGroup);
    newItem.attr("content", entity.contentGroup);
    newItem.attr("status-group", entity.statusGroup);
    newItem.attr("status", entity.obj.response.status);
    newItem.attr("index", entity.index);
    if (entity.obj.response.status !== 200) {
        if (entity.obj.response.status >= 400) {
            newItem.attr("highlight", "red");
        } else {
            newItem.attr("highlight", "yellow");
        }
    }
    newItem.attr("index", entity.index);
    newItem.find(".time").text(Math.round(entity.obj.time) + "ms");
    newItem.find(".status").attr("status", entity.obj.response.status);
    newItem.find(".request-id").text(getDisplayRequestId(entity));
    newItem.find(".application").text(entity.applicationLabel).attr("title", entity.applicationLabel);
    if (entity.method.length > 4) {
        switch (entity.method) {
            case "DELETE":
                newItem.find(".method").text("DLTE");
                break;
            case "OPTIONS":
                newItem.find(".method").text("OPNS");
                break;
            default:
                newItem.find(".method").text(entity.method);
                break;
        }
    } else {
        newItem.find(".method").text(entity.method);
    }
    newItem.find(".request-url").attr("title", entity.fullURL);
    newItem.find(".request-url-text").text(entity.fullURL);
    if (auditFile?.hasReports) newItem.append(window.HarAudit.reportCell(auditFile, entity.index));
    newItem.appendTo(".request-items");
}

window.addEventListener('message', event => {
    if (!window.HarBodyViewer?.isHostMessage(event)) return;
    const message = event.data; // The JSON data our extension sent
    if (!message || typeof message !== 'object') return;

    if (message.command === 'copyRequestUrlResult' && selectedReq) {
        showCopyToastAt(message.clientX, message.clientY, message.success);
        return;
    }

    if (message.command === 'loadError') {
        showLoadError(new Error(message.message));
        return;
    }
});

$(document).ready(function () {
    if (window.harSource) {
        loadHARByURL(window.harSource);
    } else {
        showLoadError(new Error("No HAR file was provided to the analyzer."));
    }
});

String.prototype.toHtmlEntities = function () {
    return this.replace(/./gm, function (s) {
        // return "&#" + s.charCodeAt(0) + ";";
        return (s.match(/[a-z0-9\s]+/i)) ? s : "&#" + s.charCodeAt(0) + ";";
    });
};

String.fromHtmlEntities = function (string) {
    return (string + "").replace(/&#\d+;/gm, function (s) {
        return String.fromCharCode(s.match(/\d+/gm)[0]);
    })
};
