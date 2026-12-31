/* eslint-env browser */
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

module.exports = { bindToolbarHints };
