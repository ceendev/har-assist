/* eslint-env browser */
/* global acquireVsCodeApi */
(function () {
    "use strict";
    var payload = JSON.parse(document.getElementById("body-payload").textContent);
    var container = document.getElementById("body-editor");
    var editor;
    try {
        document.getElementById("body-payload").remove();
        if (payload.auditLog) {
            var log = window.HarAudit.parseAuditJSON(payload.auditLog);
            var file = window.HarAudit.inspectLog(log);
            if (payload.panel) {
                window.HarAudit.renderPanel(container, file, payload.panel);
                return;
            }
            var entry = log.entries[payload.entryIndex];
            var nodes = entry && window.HarAudit.groupsFor(entry, file.requests[payload.entryIndex])[payload.source];
            if (nodes && nodes.length) payload.audit = { nodes, scope: { file, entry } };
            delete payload.auditLog;
        }
        window.HarBodyViewer.setHostApi(acquireVsCodeApi());
        editor = window.HarBodyViewer.mount(container, payload.text, payload.mimeType, payload);
        window.bodyViewer = editor;
        window.addEventListener("message", function (event) {
            if (!window.HarBodyViewer.isHostMessage(event)) return;
            var data = event.data;
            if (data && data.command === "setBodyViewMode" && data.mode !== editor.getMode()) editor.setMode(data.mode);
        });
    } catch (_) {
        container.textContent = "";
        var notice = document.createElement("p");
        notice.textContent = payload.panel ? "审计数据未能加载。" : "内容查看器未能加载，以下显示原始文本。";
        var fallback = document.createElement("pre");
        fallback.textContent = payload.text;
        container.append(notice, fallback);
    }
    window.addEventListener("pagehide", function () { if (editor) editor.destroy(); }, { once: true });
})();
