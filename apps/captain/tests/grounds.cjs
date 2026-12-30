/* A surface has no outline: its ground alone tells it apart (src/ui/palettes.ts). So a control painted in the colour of
   what stands behind it is a control nobody sees. This watches every page of a journey for one, without touching it.

   A control whose own ground is left transparent is not looked at: it shows itself by its words and its icon, as the
   parts of a segment that are not chosen do. Nor is one that floats, because its shadow tells it apart. */

function watch() {
  const CLEAR = "rgba(0, 0, 0, 0)";
  const CONTROLS = "[role=button],[role=radio],[role=checkbox],[role=switch],[role=tab],button,a[href],input,textarea";
  const seenBefore = new WeakMap();
  const groundBehind = (el) => {
    for (let at = el.parentElement; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.backgroundImage !== "none") return "";
      if (style.backgroundColor !== CLEAR) return style.backgroundColor;
    }
    return "";
  };
  setInterval(() => {
    const lost = [];
    for (const el of document.querySelectorAll(CONTROLS)) {
      const style = getComputedStyle(el);
      const edge = ["Top", "Right", "Bottom", "Left"].some((side) =>
        parseFloat(style["border" + side + "Width"]) > 0 && style["border" + side + "Color"] !== CLEAR);
      const box = el.getBoundingClientRect();
      const alone = style.backgroundColor !== CLEAR && style.backgroundImage === "none" && style.boxShadow === "none"
        && !edge && box.width > 14 && box.height > 14 && style.backgroundColor === groundBehind(el);
      // Twice in a row: a ground on its way from one colour to another passes through every colour between them.
      const times = alone ? (seenBefore.get(el) || 0) + 1 : 0;
      seenBefore.set(el, times);
      if (times !== 2) continue;
      const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "").trim().slice(0, 60);
      const near = el.closest("[data-testid]");
      lost.push([el.dataset.testid || "in " + (near ? near.dataset.testid : "the page"), name, style.backgroundColor].join(" · "));
    }
    if (lost.length) window.lostGrounds(lost);
  }, 450);
}

/** Watches every page of `context`; `lost()` lists the controls that had no ground of their own, each once. */
exports.watchGrounds = async (context) => {
  const found = new Set();
  await context.exposeBinding("lostGrounds", (_source, list) => { for (const one of list) found.add(one); });
  await context.addInitScript(watch);
  return { lost: () => [...found].sort() };
};
