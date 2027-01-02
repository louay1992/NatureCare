// Compositor effects on the live sales controls. No gesture, navigation or transaction is intercepted.
export function bindFeedback(original) {
  let alive = true;
  const $ = (q, r = document) => r?.querySelector(q);
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const can = () => !!(alive && !reduced.matches && typeof Element.prototype.animate === "function" && !document.hidden);
  const ms = (n) => n;
  const hue = () => (original ? "#159774" : "#d19738");
  const active = new Set(),
    latest = new WeakMap();
  const cleanups = new Set();
  const soft = "cubic-bezier(.21,.76,.22,1)";
  function fx(e, frames, duration, easing = soft, channel = "base", onDone) {
    if (!can() || !e?.isConnected) {
      onDone?.();
      return;
    }
    let l = latest.get(e);
    if (!l) {
      l = {};
      latest.set(e, l);
    }
    l[channel]?.cancel();
    const a = e.animate(frames, { duration: ms(duration), easing });
    l[channel] = a;
    active.add(a);
    let live = true;
    function done() {
      if (!live) return;
      live = false;
      active.delete(a);
      if (l[channel] === a) delete l[channel];
      onDone?.();
    }
    a.onfinish = done;
    a.oncancel = done;
    return a;
  }
  function cancelAll() {
    for (const a of active) a.cancel();
    active.clear();
    for (const fn of [...cleanups]) fn();
    for (const n of document.querySelectorAll(".fx107")) n.remove();
    focus = null;
  }
  const visibility = () => {
    if (document.hidden) cancelAll();
  };
  document.addEventListener("visibilitychange", visibility);
  reduced.addEventListener?.("change", cancelAll);
  window.addEventListener("pagehide", cancelAll);
  function decorate(parent, css, cls = "") {
    const n = document.createElement("span");
    n.setAttribute("aria-hidden", "true");
    n.className = "fx107 " + cls;
    n.style.cssText = css;
    parent.appendChild(n);
    return n;
  }
  function bounce(node, peak = 1.09) {
    if (!node || !can()) return;
    fx(
      node,
      [
        { scale: ".89", easing: "cubic-bezier(.16,.76,.28,1)" },
        { scale: String(peak), offset: 0.39, easing: soft },
        { scale: ".984", offset: 0.72, easing: soft },
        { scale: "1" },
      ],
      388,
      "linear",
      "bounce",
    );
  }
  // A petal burst stays inside the same scrolling card as the heart.
  function heart(e) {
    if (!can() || !e.closest("[data-testid=sales-active],[data-testid=shell-layer]")) return;
    const add = e.getAttribute("aria-selected") === "true";
    const icon = e.firstElementChild;
    for (const n of e.querySelectorAll(".burst107")) n.remove();
    if (!add) {
      fx(
        icon,
        [
          { scale: ".86", opacity: 0.65 },
          { scale: "1", opacity: 1 },
        ],
        215,
        soft,
        "bounce",
      );
      return;
    }
    bounce(icon, 1.22);
    const box = decorate(e, "inset:0;overflow:visible", "burst107");
    const border = decorate(box, "inset:6px;border-radius:50%;border:1.5px solid " + hue());
    fx(
      border,
      [
        { scale: ".55", opacity: 0.95 },
        { scale: "1.6", opacity: 0 },
      ],
      385,
      soft,
      "halo",
    );
    for (let i = 0; i < 8; i++) {
      const a = ((i * 45 - 16) * Math.PI) / 180,
        r = i % 2 ? 25 : 30,
        x = Math.cos(a),
        y = Math.sin(a);
      const leaf = decorate(
        box,
        "width:5px;height:7px;margin:-3px 0 0 -2px;left:50%;top:50%;border-radius:76% 10% 70% 14%;background:" +
          [hue(), "#a6c566", "#e8bd6b", "#207b4f"][i % 4],
      );
      const pos = (k, s, theta) =>
        "translate(" + x * k + "px," + y * k + "px) rotate(" + (i * 45 + theta) + "deg) scale(" + s + ")";
      fx(
        leaf,
        [
          { transform: pos(9, 0.3, 5), opacity: 0 },
          { transform: pos(20, 1.06, 50), offset: 0.26, opacity: 1 },
          { transform: pos(r, 0.78, 80), offset: 0.61, opacity: 0.94 },
          { transform: pos(r + 3, 0.3, 117), opacity: 0 },
        ],
        460 + (i % 3) * 42,
        "linear",
      );
    }
    fx(box, [{ opacity: 1 }, { opacity: 1, offset: 0.81 }, { opacity: 0 }], 565, "linear", "tail", () => box.remove());
  }
  // Use only the active live labels, never a copy of a financial amount.
  const parse = (s) => Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const counts = new WeakMap();
  function roll(node, old) {
    const cell = node.parentElement;
    if (!cell || !can()) return;
    const v = node.nodeValue || "",
      numbers = /^[0-9٠-٩]{1,4}$/;
    if (!numbers.test(v) || !numbers.test(old) || v === old) return;
    const owner = cell.closest("[data-testid=cart-count],[role=slider][aria-label=الكمية]");
    if (!owner || owner.closest("[data-testid=sales-parked]")) return;
    const host = cell.parentElement;
    counts.get(host)?.();
    if (!host || cell.childNodes.length !== 1 || cell.closest(".fx107")) return;
    const cr = cell.getBoundingClientRect();
    if (!cr.width || !cr.height || cr.bottom < 0 || cr.y > innerHeight) return;
    const st = getComputedStyle(cell);
    const ct = cell.offsetTop,
      cl = cell.offsetLeft,
      width = cell.offsetWidth,
      ht = cell.offsetHeight;
    const dir = parse(v) > parse(old) ? 1 : -1;
    const prior = cell.style.opacity;
    const cover = decorate(
      host,
      "left:" +
        cl +
        "px;top:" +
        ct +
        "px;width:" +
        width +
        "px;height:" +
        ht +
        "px;color:" +
        st.color +
        ";font-size:" +
        st.fontSize +
        ";line-height:" +
        st.lineHeight +
        ";font-family:" +
        st.fontFamily +
        ";font-weight:" +
        st.fontWeight +
        ";font-variant-numeric:tabular-nums;",
      "num107",
    );
    const range = new Range(),
      frames = [];
    for (let j = 0; j < v.length; j++) {
      const a = old[old.length - v.length + j] || "",
        b = v[j];
      range.setStart(node, j);
      range.setEnd(node, j + 1);
      const r = range.getBoundingClientRect(),
        k = width / cr.width;
      const box = decorate(
        cover,
        "left:" + ((r.left - cr.left) * k - 0.6) + "px;top:0;width:" + (r.width * k + 1.2) + "px;height:100%",
      );
      for (const [text, prev] of [
        [b, false],
        [a, true],
      ]) {
        if (!text || (prev && a === b)) continue;
        const mark = document.createElement("i");
        // Only the real counter contributes text. The overlay paints a glyph while it rolls.
        mark.dataset.glyph = text;
        box.appendChild(mark);
        if (a !== b) frames.push([mark, prev]);
      }
    }
    if (!frames.length) {
      cover.remove();
      return;
    }
    cell.style.opacity = "0";
    function restore() {
      if (counts.get(host) !== restore) return;
      cell.style.opacity = prior;
      cover.remove();
      counts.delete(host);
      cleanups.delete(restore);
    }
    counts.set(host, restore);
    cleanups.add(restore);
    const duration = original ? 244 : 294;
    for (const [mark, prev] of frames)
      fx(
        mark,
        prev
          ? [
              { transform: "translateY(0)", opacity: 1 },
              { transform: "translateY(" + -100 * dir + "%)", opacity: 0 },
            ]
          : [
              { transform: "translateY(" + 100 * dir + "%)", opacity: 0.34 },
              { transform: "translateY(" + -4 * dir + "%)", opacity: 1, offset: 0.76 },
              { transform: "translateY(0)", opacity: 1 },
            ],
        duration,
        "cubic-bezier(.24,.7,.25,1)",
      );
    fx(cover, [{ opacity: 1 }, { opacity: 1 }], duration, "linear", "finish", restore);
  }
  // Press is clipped to the control itself. The native gesture arbiter still owns the pointer.
  const actions =
    '[data-testid=shop-add],[data-testid=team-new-reward],[data-testid=item-save],[data-testid=team-invite],[data-testid=customer-pricing],[aria-label="أضيفي إلى السلة"],[aria-label="متابعة هدفي"],[aria-label^="تفاصيل الطلب "],[aria-label^="تطبيق فلتر:"],[data-testid^="item-plan-"],[data-testid=item-zero]';
  function press(button, ev) {
    if (!can() || !button.matches(actions) || button.disabled || button.getAttribute("aria-disabled") === "true")
      return false;
    const b = button.getBoundingClientRect();
    if (!b.width || !b.height) return false;
    const x = ev.clientX - b.x,
      y = ev.clientY - b.y;
    const mask = decorate(button, "inset:0;border-radius:inherit;overflow:hidden");
    const s = Math.max(b.width, b.height) * 2;
    const wave = decorate(
      mask,
      "background:radial-gradient(circle,#f9ebbd54, #f8f6df2b 61%,transparent 71%);width:" +
        s +
        "px;height:" +
        s +
        "px;left:" +
        (x - s / 2) +
        "px;top:" +
        (y - s / 2) +
        "px;border-radius:50%",
    );
    fx(
      wave,
      [
        { scale: ".02", opacity: 1 },
        { scale: "1", opacity: 0 },
      ],
      530,
      soft,
      "s",
      () => mask.remove(),
    );
    fx(
      button,
      [
        { scale: "1", easing: "ease-out" },
        { scale: ".965", offset: 0.19, easing: soft },
        { scale: "1.012", offset: 0.57, easing: soft },
        { scale: "1" },
      ],
      355,
      "linear",
      "press",
    );
    return true;
  }
  function announceSelection(el) {
    if (!can() || !el.isConnected || el.closest("[data-testid=sales-parked]")) return;
    const id = el.dataset.testid || "";
    if (id === "shop-heart") return heart(el);
    if (el.getAttribute("aria-selected") !== "true") return;
    if (el.closest("[data-testid=category-circles]")) {
      bounce(el.firstElementChild, 1.105);
      const n = decorate(el.firstElementChild, "inset:0;border-radius:50%;border:1.6px solid " + hue());
      fx(
        n,
        [
          { scale: ".77", opacity: 0.8 },
          { scale: "1.24", opacity: 0 },
        ],
        460,
        soft,
        "pulse",
        () => n.remove(),
      );
    } else if (el.matches("[data-testid^=sale-]")) bounce(el, 1.036);
    else if (el.closest("[data-testid=bottom-navigation]")) {
      const mark = el.lastElementChild;
      if (mark && !mark.dataset.testid)
        fx(
          mark,
          [{ translate: "0 2px", opacity: 0.78 }, { translate: "0 -1px", opacity: 1, offset: 0.71 }, { translate: "0 0" }],
          310,
          soft,
          "name",
        );
    }
  }
  // The underline follows the real selection in the coordinate system of its scroll rail.
  let focus = null;
  const stateTab = (b) =>
    b?.matches("button[aria-label]") &&
    /^(الكل|تحتاج متابعة|قيد التنفيذ|تم التسليم|قيد التوصيل|ملغاة|مرتجعة|ردود الزبائن) \([0-9٠-٩]+\)$/.test(
      b.getAttribute("aria-label"),
    );
  function prepareFilter(e) {
    if (!can()) return;
    const to = e.target.closest?.("[role=button]");
    if (!stateTab(to) || !to.closest("[data-testid=sales-active]")) return;
    const row = to.parentElement.parentElement;
    const items = Array.from(row.querySelectorAll("button")).filter(stateTab);
    const from =
      items.find(
        (b) => b.getAttribute("aria-selected") === "true" || b.querySelector('div:nth-child(3)[style*="linear-gradient"]'),
      ) ||
      items.find(
        (b) =>
          getComputedStyle(b).backgroundColor !== "rgba(0, 0, 0, 0)" &&
          getComputedStyle(b).backgroundColor !== "transparent",
      );
    if ((!from && !original) || to === from) return;
    const dest = to.getBoundingClientRect(),
      old = from?.getBoundingClientRect() || dest;
    const key = (focus = { to });
    let round = 0;
    const when = () => {
      if (!can() || focus !== key || !to.isConnected) return;
      const line = $('div:nth-child(3)[style*="linear-gradient"]', to);
      if (!original && !line) {
        if (++round <= 12) requestAnimationFrame(when);
        return;
      }
      const d = old.x - dest.x + (old.width - dest.width) / 2;
      if (line) {
        const ratio = old.width / dest.width;
        const frames = Array.from({ length: 26 }, (_, j) => {
          const u = j / 25,
            k = Math.exp(-6.3 * u) * (Math.cos(6 * u) + 1.05 * Math.sin(6 * u)) * (1 - u * u);
          const w = 1 + (ratio - 1) * k + 0.24 * Math.sin(Math.PI * u) * Math.exp(-1.3 * u);
          return { transform: "translateX(" + d * k + "px) scaleX(" + w + ")" };
        });
        fx(line, frames, 404, "linear", "filter");
      } else if (original) {
        fx(
          to,
          [{ scale: ".93 1.04", opacity: 0.8 }, { scale: "1.04 .985", opacity: 1, offset: 0.46 }, { scale: "1 1" }],
          355,
          soft,
          "pill",
        );
      }
      bounce(to.lastElementChild === line ? to.children[1] : to.lastElementChild, 1.13);
      reveal();
    };
    requestAnimationFrame(when);
  }
  function reveal() {
    if (!can()) return;
    const list = document.querySelectorAll(
      original
        ? '[data-testid=sales-active] button[aria-label^="طلب "]:has([data-testid^="order-moment-"])'
        : '[data-testid=sales-active] [aria-describedby^="order-summary-"]',
    );
    let i = 0;
    for (const node of list) {
      if (i >= 3) break;
      const b = node.getBoundingClientRect();
      if (!b.width || b.top > innerHeight || b.bottom < 0) continue;
      const wait = 0.08 * i;
      fx(
        original ? node : node.parentElement,
        [
          { opacity: 0.76, translate: "0 7px" },
          { opacity: 0.76, translate: "0 7px", offset: wait },
          { opacity: 1, translate: "0 0" },
        ],
        300 + 40 * i,
        soft,
        "list",
      );
      i++;
    }
  }
  document.addEventListener("click", prepareFilter, { capture: true, passive: true });
  const changes = new MutationObserver((records) => {
    if (!can()) return;
    for (const m of records) {
      const el = m.target;
      if (m.type === "characterData") {
        if (m.oldValue && /^\d{1,4}$|^[٠-٩]{1,4}$/.test(m.oldValue) && el.nodeValue !== m.oldValue) roll(el, m.oldValue);
      } else if (m.attributeName === "aria-selected") announceSelection(el);
      else if (m.attributeName === "aria-checked" && el.matches("[role=switch]")) {
        const cap = el.firstElementChild?.firstElementChild;
        if (cap)
          fx(
            cap,
            [{ scale: "1 1" }, { scale: "1.17 .91", offset: 0.22 }, { scale: ".93 1.055", offset: 0.64 }, { scale: "1 1" }],
            347,
            "linear",
            "toggle",
          );
      } else if (
        m.attributeName === "data-card" &&
        el.matches("[data-testid=stage-track]") &&
        el.closest("[data-testid=sales-active]")
      ) {
        const idx = el.closest("[data-testid=home-stage]")?.querySelector('[aria-label^="فهرس البطاقات"]');
        if (idx)
          fx(
            idx,
            [
              { opacity: 0.65, translate: "0 3px" },
              { opacity: 1, translate: "0 0" },
            ],
            347,
            soft,
            "index",
          );
      }
    }
  });
  changes.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-selected", "aria-checked", "data-card"],
    characterData: true,
    characterDataOldValue: true,
  });

  function down(event) {
    const button = event.target.closest?.("button,[role=button],[role=tab],[role=radio]");
    if (
      !button ||
      !event.isPrimary ||
      event.button !== 0 ||
      !can() ||
      button.disabled ||
      button.getAttribute("aria-disabled") === "true"
    )
      return;
    if (
      press(button, event) ||
      button.closest(".nct103,[data-testid=portal-logo],[data-testid=bottom-navigation],[data-testid=stage-track]")
    )
      return;
    if (button.matches("[role=tab],[role=radio]") || (button.offsetWidth < 200 && button.offsetHeight < 90))
      fx(button, [{ scale: "1" }, { scale: ".965", offset: 0.31 }, { scale: "1" }], original ? 178 : 218, soft, "press");
  }
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  return () => {
    alive = false;
    changes.disconnect();
    document.removeEventListener("click", prepareFilter, true);
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("visibilitychange", visibility);
    reduced.removeEventListener?.("change", cancelAll);
    window.removeEventListener("pagehide", cancelAll);
    cancelAll();
  };
}
