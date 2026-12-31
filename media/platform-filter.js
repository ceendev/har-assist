/* eslint-env browser */
const { element } = require('./audit-table');

// Counts describe the entire file. Other filters only affect the request list.
function collectPlatforms(requests) {
    const platforms = new Map();
    for (const request of requests) {
        if (!request?.platform) continue;
        const { platform, platformVersion } = request;
        if (!platforms.has(platform)) platforms.set(platform, { count: 0, versions: new Map() });
        const group = platforms.get(platform);
        group.count++;
        group.versions.set(platformVersion, (group.versions.get(platformVersion) || 0) + 1);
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

// The menu can be open when the same WebView loads a different file.
function setMenuOpen(root, open) {
    const toggle = root.querySelector('.platform-toggle');
    root.querySelector('.platform-menu').hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
        document.addEventListener('click', dismiss);
        document.addEventListener('focusin', dismiss);
        document.addEventListener('keydown', dismiss);
    } else {
        document.removeEventListener('click', dismiss);
        document.removeEventListener('focusin', dismiss);
        document.removeEventListener('keydown', dismiss);
    }
}

function dismiss(event) {
    const root = document.querySelector('.platform-filter');
    if (event.type === 'keydown') {
        if (event.key === 'Escape') {
            event.preventDefault();
            setMenuOpen(root, false);
            root.querySelector('.platform-toggle').focus();
        }
    } else if (!root.contains(event.target)) setMenuOpen(root, false);
}

function setupPlatformFilter(requests, onChange) {
    const root = document.querySelector('.platform-filter');
    const toggle = root.querySelector('.platform-toggle');
    const options = root.querySelector('.platform-options');
    const reset = root.querySelector('.platform-reset');
    const summary = root.querySelector('.platform-summary');
    const platforms = collectPlatforms(requests);
    const selected = new Map();
    setMenuOpen(root, false);
    options.replaceChildren();
    root.hidden = !platforms.size;
    document.documentElement.classList.toggle('has-platforms', !root.hidden);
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
        const versionsList = element('div', 'platform-versions');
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
        for (const [version, size] of Array.from(versions).sort(byName)) {
            if (!version) continue;
            const input = choice(versionsList, 'platform-version', version, size);
            input.setAttribute('aria-label', name + ' · ' + version);
            input.onchange = apply;
            checks.push(input);
        }
        if (versions.has('')) {
            const note = element('div', 'platform-unspecified', '未指定版本，匹配任意版本');
            note.append(element('span', 'platform-count', versions.get('')));
            versionsList.append(note);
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
        group.append(header, versionsList);
        options.append(group);
    }
    root.querySelector('.platform-stats').textContent = platforms.size + ' 个平台 · ' + total + ' 条请求';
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
