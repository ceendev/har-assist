/* eslint-env browser */
// Both the HAR editor and standalone tabs load this bundle before their entry script.
window.HarAudit = {
    ...require('./audit/audit-data'),
    ...require('./audit/audit-table'),
    ...require('./audit/audit-panels')
};
window.HarInspector = { ...require('./inspector/overview'), ...require('./inspector/tabs') };
window.HarToolbar = { ...require('./toolbar/platform-filter'), ...require('./toolbar/hints') };
window.HarBodyViewer = require('./viewer/content-viewer');
