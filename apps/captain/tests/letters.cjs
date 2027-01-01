/* An amount that is cut shows another amount («…8,000» of 188,000), and a word broken inside («واتسا/ب») reads as two.
   This watches every page of a journey for both, without touching it. An address or a name that ends in «…» is not
   looked at: it is long by nature, and its own page shows it whole. */

function watch() {
  const CURRENCY = /ل\.س/, FIGURES = /^[−+\-]?[\d,.]+$/;
  const place = (el) => { const near = el.closest("[data-testid]"); return near ? near.dataset.testid : "the page"; };
  let before = [];
  setInterval(() => {
    if (!document.body) return;
    const now = [];
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node; node = words.nextNode()) {
      const el = node.parentElement;
      if (!node.data.trim() || !el || !el.offsetParent) continue;
      const box = el.getBoundingClientRect(), style = getComputedStyle(el);
      if (box.width < 2 || box.height < 2 || style.visibility === "hidden") continue;
      const whole = el.textContent.trim();
      const cut = el.scrollWidth - el.clientWidth > 1 || (style.webkitLineClamp !== "none" && el.scrollHeight - el.clientHeight > 3);
      if (cut && style.overflowX !== "visible" && /\d/.test(whole) && (CURRENCY.test(whole) || FIGURES.test(whole))) now.push([innerWidth, place(el), "cut", whole].join(" · "));
      const line = parseFloat(style.lineHeight) || 20;
      let at = 0;
      for (const word of node.data.split(/(\s+)/)) {
        const from = at;
        at += word.length;
        if (word.trim().length < 2) continue;
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, at);
        const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => r.top);
        if (Math.max(...tops) - Math.min(...tops) > line * 0.6) now.push([innerWidth, place(el), "broken", word].join(" · "));
      }
    }
    // Twice in a row: what is still opening or turning is not judged.
    const lost = now.filter((one) => before.includes(one));
    before = now;
    if (lost.length) window.lostLetters(lost);
  }, 450);
}

/** Watches every page of `context`; `lost()` lists the amounts that were cut and the words that were broken, each once. */
exports.watchLetters = async (context) => {
  const found = new Set();
  await context.exposeBinding("lostLetters", (_source, list) => { for (const one of list) found.add(one); });
  await context.addInitScript(watch);
  return { lost: () => [...found].sort() };
};
