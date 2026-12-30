/* eslint-env browser */
// Parse into an inert template. Only fresh elements, safe attributes and text
// can reach the page. Neither markup nor interpolated data is ever executable.
const { own, display } = require('./audit-data');
const { bindInteraction } = require('./audit-interaction');
const allowed = new Set(('div span p h1 h2 h3 h4 h5 h6 strong b i em small u s sub sup kbd mark br hr code pre ' +
    'blockquote ul ol li dl dt dd table caption tbody thead tfoot tr th td details summary output button label ' +
    'input select option textarea').split(' '));
const blocked = new Set('script iframe frame frameset template object embed svg math link meta base audio video img picture noscript'.split(' '));
const properties = /^(?:color|background(?:-color)?|font(?:-size|-style|-weight|-family)?|white-space|text-(?:align|decoration|transform)|word-break|overflow-wrap|line-height|vertical-align|display|gap|align-items|justify-content|flex-direction|padding(?:-(?:left|right|top|bottom))?|margin(?:-(?:left|right|top|bottom))?|border(?:-(?:width|style|radius|color|collapse))?)$/;
function safeDeclarations(text) {
    const safe = [];
    for (const part of text.split(';')) {
        const index = part.indexOf(':');
        if (index < 0) continue;
        const property = part.slice(0,index).trim().toLowerCase();
        const value = part.slice(index + 1).trim();
        if (!properties.test(property) || !/^(?:[\w #.,%+-]+|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/.test(value)) continue;
        safe.push(property + ':' + value);
    }
    return safe.join(';');
}
function safeStyles(text) {
    const safe = [];
    for (const rule of text.split('}')) {
        const index = rule.indexOf('{');
        if (index < 0) continue;
        const selector = rule.slice(0, index).trim();
        if (!/^[\w .#*+,>\s-]+$/.test(selector)) continue;
        const css = safeDeclarations(rule.slice(index + 1));
        if (css) safe.push(selector + '{' + css + '}');
    }
    return safe.join('\n');
}

function variables({file, entry, node, audit}) {
    return {
        log: file.log, context: file.context, entry, request: entry?.request, response: entry?.response,
        field: node && { ...node.audit, name:node.name, value:node.value }, audit
    };
}
function interpolate(text, data) {
    return text.replace(/\{\{([^{}]+)\}\}/g, (all, expression) => {
        const path = expression.trim();
        if (!/^[a-zA-Z_$][\w$]*(?:\.[\w$-]+|\[\d+\])*$/.test(path)) return all;
        let value = data;
        for (const key of path.match(/[\w$-]+/g)) {
            if (!own(value,key)) return '—';
            value = value[key];
        }
        return typeof value === 'string' ? value : display(value);
    });
}

const baseCSS = [
    ':host{display:block;contain:paint;overflow:auto;max-height:40vh;white-space:normal;overflow-wrap:anywhere}',
    '*{box-sizing:border-box;max-width:100%}p,pre,ul,ol{margin:3px 0}pre{white-space:pre-wrap}',
    'button,input,textarea,select{padding:3px 6px;font:inherit;border:1px solid var(--audit-border);',
    'color:var(--vscode-input-foreground,inherit);background:var(--vscode-input-background,transparent);border-radius:3px}',
    'button{cursor:pointer;color:var(--vscode-button-foreground,#fff);background:var(--vscode-button-background,#1465a5)}',
    'button:disabled{cursor:default;opacity:.65}output{margin-inline-start:4px}'
].join('');

function renderFragment(container, text, scope) {
    if (typeof text !== 'string') { container.textContent = display(text); return; }
    const data = variables(scope);
    if (!text.includes('>') || !/<[a-z!/]/i.test(text) || !Element.prototype.attachShadow) {
        container.textContent = interpolate(text,data);
        return;
    }
    const template = document.createElement('template');
    template.innerHTML = text;
    const host = document.createElement('div');
    host.className = 'audit-fragment';
    const shadow = host.attachShadow({mode:'open'});
    const styles = document.createElement('style');
    styles.textContent = baseCSS;
    shadow.append(styles);
    function append(parent, node) {
        if (node.nodeType === Node.TEXT_NODE) {
            parent.append(document.createTextNode(interpolate(node.nodeValue,data)));
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
        const tag = node.localName;
        if (blocked.has(tag)) return;
        if (tag === 'style') { styles.textContent += safeStyles(node.textContent); return; }
        let target = parent;
        if (allowed.has(tag)) {
            target = document.createElement(tag);
            if (tag === 'button') target.type = 'button';
            if (tag === 'input') {
                if (!['text','number','checkbox','radio','range'].includes(node.type)) return;
                target.type = node.type;
                target.autocomplete = 'off';
            }
            for (const key of ['id','class','title','aria-label','placeholder','value','checked','readonly','disabled','selected','open','for','min','max','step']) {
                if (node.hasAttribute(key)) target.setAttribute(key,interpolate(node.getAttribute(key),data));
            }
            if (node.hasAttribute('style')) target.setAttribute('style',safeDeclarations(node.getAttribute('style')));
            for (const event of ['click','change','input']) {
                const handler = node.getAttribute('on' + event);
                if (handler) bindInteraction(shadow,target,event,handler,scope,data);
            }
            parent.append(target);
        }
        for (const child of node.childNodes) append(target,child);
    }
    for (const node of template.content.childNodes) append(shadow,node);
    container.append(host);
}
module.exports = { renderFragment };
