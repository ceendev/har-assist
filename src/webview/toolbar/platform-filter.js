/* eslint-env browser */
const { element } = require('../dom');

// Counts describe all entries in this view, independent of the other filters.
function collectPlatforms(requests) {
    const platforms = new Map();
    for (const request of requests) {
        if (!request?.platform) continue;
        const { platform, platformVersion } = request;
        if (!platforms.has(platform)) platforms.set(platform, { count: 0, versions: new Map() });
        const group = platforms.get(platform);
        group.count++;
        if (platformVersion) group.versions.set(platformVersion, (group.versions.get(platformVersion) || 0) + 1);
    }
    return platforms;
}

function choice(row, className, name, count) {
    const label = element('label');
    const input = element('input', className);
    input.type = 'checkbox';
    input.value = name;
    label.append(input, element('span', className === 'platform-choice' ? 'platform-name' : 'platform-version-name', name),
        element('span', 'platform-count', count));
    row.append(label);
    return input;
}

function mountFilter(root) {
    const toggle = element('button', 'platform-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', 'platform-options');
    const chevron = element('span', 'codicon codicon-chevron-down');
    chevron.setAttribute('aria-hidden','true');
    toggle.append(element('span','platform-summary'), chevron);
    const menu = element('div','platform-menu');
    menu.id = 'platform-options';
    menu.setAttribute('role','group');
    menu.setAttribute('aria-label','平台和版本');
    const heading = element('div','platform-heading');
    const reset = element('button','platform-reset','全部平台');
    reset.type = 'button';
    const check = element('span','codicon codicon-check');
    check.setAttribute('aria-hidden','true');
    reset.prepend(check);
    heading.append(reset, element('strong','platform-stats'));
    menu.append(heading, element('div','platform-options'));
    root.append(toggle, menu);
}

// The report scrolls inside an editor group. Keep the popup in the viewport
// even when the issue list contains only one row or is near the lower edge.
function placeMenu(toggle, menu) {
    const rect = toggle.getBoundingClientRect();
    const above = rect.top - 12;
    const below = window.innerHeight - rect.bottom - 12;
    const upwards = below < menu.offsetHeight && above > below;
    menu.style.left = Math.max(8,Math.min(rect.right - menu.offsetWidth,window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = upwards ? 'auto' : rect.bottom + 4 + 'px';
    menu.style.bottom = upwards ? window.innerHeight - rect.top + 4 + 'px' : 'auto';
    menu.style.maxHeight = Math.max(0,upwards ? above : below) + 'px';
}

// The menu can be open when the same WebView loads a different file.
let activeMenu;
function setMenuOpen(root, open) {
    const toggle = root.querySelector('.platform-toggle');
    const menu = root.querySelector('.platform-menu');
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
        activeMenu = root;
        if (root.closest('.issue-toolbar')) {
            menu.style.maxHeight = '';
            placeMenu(toggle,menu);
            document.addEventListener('scroll', dismiss, true);
            window.addEventListener('resize', dismiss);
        }
        document.addEventListener('click', dismiss);
        document.addEventListener('focusin', dismiss);
        document.addEventListener('keydown', dismiss);
    } else if (activeMenu === root) {
        activeMenu = undefined;
        document.removeEventListener('scroll', dismiss, true);
        window.removeEventListener('resize', dismiss);
        document.removeEventListener('click', dismiss);
        document.removeEventListener('focusin', dismiss);
        document.removeEventListener('keydown', dismiss);
    }
}

function dismiss(event) {
    const root = activeMenu;
    if (event.type === 'keydown') {
        if (event.key === 'Escape') {
            event.preventDefault();
            setMenuOpen(root, false);
            root.querySelector('.platform-toggle').focus();
        }
    } else if (event.type === 'resize' || !root.contains(event.target)) setMenuOpen(root, false);
}

function setupPlatformFilter(requests, onChange, issueFilter) {
    const root = issueFilter || document.querySelector('.platform-filter');
    if (!root.querySelector('.platform-toggle')) mountFilter(root);
    const toggle = root.querySelector('.platform-toggle');
    const options = root.querySelector('.platform-options');
    const reset = root.querySelector('.platform-reset');
    const summary = root.querySelector('.platform-summary');
    const platforms = collectPlatforms(requests);
    const selected = new Map();
    setMenuOpen(root, false);
    options.replaceChildren();
    root.hidden = !platforms.size;
    if (!issueFilter) document.documentElement.classList.toggle('has-platforms', !root.hidden);
    toggle.onclick = reset.onclick = null;
    if (root.hidden) return;

    const collator = new Intl.Collator('zh-CN', { numeric:true });
    const byName = ([a], [b]) => collator.compare(a, b);
    toggle.onclick = () => setMenuOpen(root, toggle.getAttribute('aria-expanded') !== 'true');
    function updateSummary() {
        const labels = Array.from(selected, ([name, versions]) =>
            versions.size ? name + ' · ' + Array.from(versions).join('、') : name);
        summary.textContent = labels.length > 1 ? '已选 ' + labels.length + ' 个平台' : labels[0] || '全部平台';
        toggle.title = labels.length ? '平台 · ' + labels.join('，') : '全部平台';
        toggle.setAttribute('aria-label', toggle.title);
        toggle.classList.toggle('selected', selected.size > 0);
        reset.setAttribute('aria-pressed', String(!selected.size));
    }
    reset.onclick = () => {
        selected.clear();
        for (const input of options.querySelectorAll('input')) input.indeterminate = input.checked = false;
        updateSummary();
        onChange();
    };

    let total = 0;
    for (const [name, {count, versions}] of Array.from(platforms).sort(byName)) {
        total += count;
        const group = element('div', 'platform-group');
        group.dataset.platform = name;
        const header = element('div', 'platform-row');
        const checks = [];
        const all = choice(header, 'platform-choice', name, count);
        function apply() {
            const checked = checks.filter(input => input.checked);
            if (checks.length) all.checked = checked.length === checks.length;
            all.indeterminate = !all.checked && checked.length > 0;
            if (all.checked) selected.set(name, new Set());
            else if (checked.length) selected.set(name, new Set(checked.map(input => input.value)));
            else selected.delete(name);
            updateSummary();
            onChange();
        }
        all.onchange = () => {
            for (const input of checks) input.checked = all.checked;
            apply();
        };
        group.append(header);
        options.append(group);
        if (!versions.size) continue;

        const versionsList = element('div', 'platform-versions');
        for (const [version, size] of Array.from(versions).sort(byName)) {
            const input = choice(versionsList, 'platform-version', version, size);
            input.setAttribute('aria-label', name + ' · ' + version);
            input.onchange = apply;
            checks.push(input);
        }
        const expand = element('button', 'platform-expand codicon codicon-chevron-down');
        expand.type = 'button';
        expand.setAttribute('aria-label', name + ' 的版本');
        expand.setAttribute('aria-expanded', 'true');
        expand.onclick = () => {
            versionsList.hidden = !versionsList.hidden;
            expand.setAttribute('aria-expanded', String(!versionsList.hidden));
        };
        header.prepend(expand);
        group.append(versionsList);
    }
    root.querySelector('.platform-stats').textContent = platforms.size + ' 个平台 · ' + total + (issueFilter ? ' 项问题' : ' 条请求');
    updateSummary();
    return index => {
        if (!selected.size) return true;
        const request = requests[index];
        const versions = selected.get(request?.platform);
        // A whole platform accepts every version. An entry with no version
        // matches every selection within its own platform, never another one.
        return !!versions && (!versions.size || !request.platformVersion || versions.has(request.platformVersion));
    };
}

module.exports = { setupPlatformFilter };
