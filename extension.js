const fs = require('fs');
const vscode = require('vscode');

const VIEW_TYPE = 'har-assist.editor';

class HarCustomEditorProvider {
	constructor(context) {
		this.context = context;
	}

	openCustomDocument(uri) {
		return createHarDocument(uri);
	}

	async resolveCustomEditor(document, webviewPanel) {
		const markupPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'analyzer.html');
		const markup = await fs.promises.readFile(markupPath.fsPath, 'utf8');
		renderHarEditor(webviewPanel, document, {
			extensionUri: this.context.extensionUri,
			subscriptions: this.context.subscriptions,
			markup
		});
	}
}

function createHarDocument(uri) {
	return {
		uri,
		sourceUri: uri,
		dispose() {}
	};
}

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
	const provider = new HarCustomEditorProvider(context);
	context.subscriptions.push(
		vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
			supportsMultipleEditorsPerDocument: false,
			webviewOptions: {
				retainContextWhenHidden: true
			}
		})
	);

	const openCommand = vscode.commands.registerCommand('har-assist.open', async function () {
		if (vscode.window.activeTextEditor == null) {
			vscode.window.showErrorMessage('Open a HAR file before running Har Assist.');
			return;
		}

		await vscode.commands.executeCommand(
			'vscode.openWith',
			vscode.window.activeTextEditor.document.uri,
			VIEW_TYPE
		);
	});

	context.subscriptions.push(openCommand);
}

function deactivate() {}

function renderHarEditor(panel, document, context) {
	const cssPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'style.css');
	const codiconsPath = vscode.Uri.joinPath(context.extensionUri, 'node_modules', '@vscode', 'codicons', 'dist', 'codicon.css');
	const jqueryPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'jquery.min.js');
	const scriptPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'script.js');
	const bodyViewerPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'body-viewer.bundle.js');
	const bodyViewerCssPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'content-viewer.css');
	const harUri = panel.webview.asWebviewUri(document.sourceUri);
	const resourceRoots = [context.extensionUri, vscode.Uri.joinPath(document.sourceUri, '..')];

	panel.webview.options = {
		enableScripts: true,
		localResourceRoots: resourceRoots
	};
	panel.webview.html = `<!DOCTYPE html>
		<html lang="en">
		<head>
			<meta charset="UTF-8">
			<meta name="viewport" content="width=device-width, initial-scale=1.0">
			<link rel="stylesheet" href="${panel.webview.asWebviewUri(bodyViewerCssPath)}">
			<link rel="stylesheet" href="${panel.webview.asWebviewUri(cssPath)}">
			<link rel="stylesheet" href="${panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'audit.css'))}">
			<link href="${panel.webview.asWebviewUri(codiconsPath)}" rel="stylesheet" />
		</head>
		<body>
			<script>window.harSource = ${JSON.stringify(harUri.toString())};</script>
			<script src="${panel.webview.asWebviewUri(jqueryPath)}"></script>
			<script src="${panel.webview.asWebviewUri(bodyViewerPath)}"></script>
			<script src="${panel.webview.asWebviewUri(scriptPath)}"></script>
			${context.markup}
		</body>
		</html>`;

	const sides = new Map();
	const viewerTabs = new Map();
	panel.webview.onDidReceiveMessage(async message => {
		if (!message || typeof message !== 'object') return;
		if (message.action === 'openAuditPanel' && ['context', 'audit'].includes(message.panel) && typeof message.auditLog === 'string') {
			const kind = message.panel;
			if (sides.has(kind)) {
				const existing = sides.get(kind);
				if (existing) existing.reveal(existing.viewColumn);
				return;
			}
			sides.set(kind, null);
			try {
				if (panel.active === false) panel.reveal(panel.viewColumn);
				const isContext = kind === 'context';
				await vscode.commands.executeCommand(isContext ? 'workbench.action.newGroupLeft' : 'workbench.action.newGroupRight');
				const side = openViewer(context, kind, isContext ? 'HAR 上下文' : 'HAR 审计', vscode.ViewColumn.Active,
					{ panel: kind, auditLog: message.auditLog });
				sides.set(kind, side);
				side.onDidDispose(() => sides.delete(kind));
			} catch (error) {
				sides.delete(kind);
				vscode.window.showErrorMessage('无法打开 HAR 标签页。' + error.message);
			}
			return;
		}
		if (message.action === 'copyBody') {
			await copyBody(panel.webview, message);
			return;
		}
		if (message.action === 'openNewTab' && typeof message.text === 'string') {
			const { entryIndex, source, mode, httpMessage } = message;
			if (!Number.isSafeInteger(entryIndex) || entryIndex < 0 || !['request', 'response'].includes(source)) return;
			const raw = httpMessage != null;
			if (raw && (typeof httpMessage.prefix !== 'string' || typeof httpMessage.payload?.text !== 'string')) return;
			const key = [entryIndex, source, raw ? 'raw' : 'body'].join('/');
			const existing = viewerTabs.get(key);
			if (existing) {
				existing.reveal(existing.viewColumn);
				await existing.webview.postMessage({ command: 'setBodyViewMode', mode });
				return;
			}
			const side = source === 'request' ? '请求' : '响应';
			const title = raw ? 'HAR 原始' + side : 'HAR ' + side + '体';
			const data = { text: message.text, mode };
			if (raw) {
				data.mimeType = 'text/plain';
				data.httpMessage = httpMessage;
			} else {
				data.mimeType = message.mimeType;
				data.encoding = message.encoding;
				data.baseURL = message.baseURL;
				if (typeof message.auditLog === 'string') Object.assign(data, { auditLog: message.auditLog, entryIndex, source });
			}
			const viewer = openViewer(context, 'body', title, vscode.ViewColumn.Beside, data);
			viewerTabs.set(key, viewer);
			viewer.onDidDispose(() => viewerTabs.delete(key));
			return;
		}

		if (message.action === 'copyRequestUrl' && typeof message.text === 'string' && message.text.length > 0) {
			let success = true;
			try {
				await vscode.env.clipboard.writeText(message.text);
			} catch {
				success = false;
			}
			await panel.webview.postMessage({
				command: 'copyRequestUrlResult',
				success,
				clientX: Number.isFinite(message.clientX) ? message.clientX : 0,
				clientY: Number.isFinite(message.clientY) ? message.clientY : 0
			});
		}
	}, undefined, context.subscriptions);
}

async function copyBody(webview, message) {
	if (message.action !== 'copyBody' || typeof message.text !== 'string' || !Number.isSafeInteger(message.id)) return;
	let success = true;
	try { await vscode.env.clipboard.writeText(message.text); } catch (_) { success = false; }
	await webview.postMessage({ command: 'copyBodyResult', id: message.id, success });
}

function openViewer(context, kind, title, column, data) {
	const panel = vscode.window.createWebviewPanel('har-assist.' + kind, title, column, {
		enableScripts: true,
		retainContextWhenHidden: true,
		localResourceRoots: [context.extensionUri]
	});
	const viewerScript = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'body-viewer.bundle.js'));
	const viewerCss = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'content-viewer.css'));
	const panelScript = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'body-panel.js'));
	const payload = JSON.stringify(data).replace(/</g, '\\u003c');
	const body = kind === 'body';
	const codicons = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'node_modules', '@vscode', 'codicons', 'dist', 'codicon.css'));
	panel.webview.html = `<!doctype html><html class="${body ? 'body-tab' : 'audit-tab-page'}" lang="zh-CN"><head><meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1.0">
		<link rel="stylesheet" href="${viewerCss}">
		<link rel="stylesheet" href="${panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'audit.css'))}">
		${kind === 'audit' ? `<link rel="stylesheet" href="${codicons}">
		<link rel="stylesheet" href="${panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'audit-report.css'))}">` : ''}
		</head>
		<body><main id="body-editor" class="${body ? 'body-viewer' : 'audit-panel'}"></main>
		<script id="body-payload" type="application/json">${payload}</script>
		<script src="${viewerScript}"></script><script src="${panelScript}"></script>
		</body></html>`;
	if (body) panel.webview.onDidReceiveMessage(message => copyBody(panel.webview, message), undefined, context.subscriptions);
	return panel;
}

module.exports = {
	activate,
	deactivate,
	HarCustomEditorProvider,
	createHarDocument,
	renderHarEditor
};
