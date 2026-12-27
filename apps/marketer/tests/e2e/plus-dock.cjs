// The dock is outside the scroll view. Its entire row must stay reachable on narrow displays,
// including when Ads becomes available, regardless of how far the selected section has scrolled.
const assert = require("node:assert/strict");

async function checkPlusDock(page, active) {
  const tabs = page.getByRole("tablist", { name: "أقسام NatureCare Plus", exact: true });
  await tabs.getByRole("tab", { name: active, selected: true, exact: true }).waitFor();
  const geometry = await tabs.evaluate((bar) => {
    const rect = bar.getBoundingClientRect();
    const section = document.querySelector('[data-testid^="plus-tab-"]');
    let scroll = section?.parentElement;
    while (scroll && !/scroll|auto/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement;
    // Reanimated's former web pin was an absolute wrapper with margin 0 and a fixed inline width.
    const pinned = [...document.querySelectorAll("div")].filter((el) => el.style.position === "absolute" &&
      el.style.margin === "0px" && el.style.width && (el.contains(bar) || section && el.contains(section))).length;
    const controls = [...bar.querySelectorAll('[role="tab"]')].map((e) => {
      const b = e.getBoundingClientRect();
      const cut = [...e.querySelectorAll("div,span")].some((child) =>
        !child.children.length && child.textContent.trim() && child.scrollWidth > child.clientWidth + 1);
      return { label: e.getAttribute("aria-label"), selected: e.getAttribute("aria-selected") === "true", cut,
        visible: b.left >= -1 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1 && b.width >= 44 && b.height >= 44 };
    });
    return { pinned, controls, top: rect.top, bottom: rect.bottom, height: innerHeight, scrollBottom: scroll?.getBoundingClientRect().bottom };
  });
  const message = JSON.stringify(geometry);
  assert.equal(geometry.pinned, 0, "no Plus layer pinned out of flow " + message);
  assert.ok(geometry.bottom <= geometry.height + 1 && geometry.bottom > geometry.height * 0.75, "dock visible at bottom " + message);
  assert.ok(geometry.scrollBottom <= geometry.top + 1, "content viewport ends above the dock " + message);
  assert.deepEqual(geometry.controls.filter((c) => c.selected).map((c) => c.label), [active]);
  assert.deepEqual(geometry.controls.filter((c) => !c.visible || c.cut), [], "full targets and labels " + message);
  return geometry;
}

module.exports = { checkPlusDock };
