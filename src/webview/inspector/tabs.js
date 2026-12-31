/* eslint-env browser */
function refreshInspectorTabs(onChange) {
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
                onChange();
            };
            return tab;
        }));
        activate(available.find(page => page.classList.contains("show")) || available[0]);
    });
}

module.exports = { refreshInspectorTabs };
