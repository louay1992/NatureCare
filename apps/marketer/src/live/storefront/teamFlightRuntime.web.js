export const flight = (() => {
  let active = null,
    uid = 0;
  const elem = (id) => document.querySelector('[data-testid="' + id + '"]');
  const rangeRect = (h) => {
    const r = document.createRange();
    r.selectNodeContents(h);
    return r.getBoundingClientRect();
  };
  const rect = (e) => {
    const b = e.getBoundingClientRect();
    return {
      x: b.x + b.width / 2,
      y: b.y + b.height / 2,
      w: b.width,
      h: b.height,
    };
  };
  const pose = (p, scale) =>
    "translate3d(" +
    p.x +
    "px," +
    p.y +
    "px,0) translate(-50%,-50%) scale(" +
    scale +
    ")";
  const reset = (s) => {
    if (!s) return;
    clearTimeout(s.expiry);
    s.obs?.disconnect();
    cancelAnimationFrame(s.raf);
    s.layer?.remove();
    s.plate?.remove();
    s.header?.classList.remove("heading104", "hide104");
    s.header?.style.removeProperty("--icon104");
    if (active === s) active = null;
  };
  function make(s) {
    const host = (s.layer = document.createElement("div"));
    host.className = "flight104";
    host.setAttribute("aria-hidden", "true");
    s.logo = document.createElement("img");
    s.logo.src = s.uri;
    s.logo.alt = "";
    s.label = document.createElement("b");
    s.label.textContent = s.title;
    s.label.dir = "rtl";
    s.veil = document.createElement("span");
    s.veil.className = "haze104";
    host.append(s.veil, s.label, s.logo);
    document.body.appendChild(host);
    if (s.back) {
      s.veil.animate([{ opacity: 0.28 }, { opacity: 0 }], {
        duration: 224 * s.speed,
        easing: "ease-out",
        fill: "forwards",
      });
    }
  }
  function anchor(h) {
    const b = h.getBoundingClientRect(),
      r = rangeRect(h);
    return [
      { x: b.right - 14.5, y: b.top + b.height * 0.5, w: 29 },
      { x: r.x + r.width * 0.5, y: r.y + r.height * 0.5, w: r.width },
    ];
  }
  const loc = (e, p, k) => {
    e.getAnimations().forEach((x) => x.cancel());
    e.style.transform = pose(p, k);
  };
  function arrive(s, h) {
    if (active !== s || s.back || s.header) return;
    const bound = h.getBoundingClientRect(),
      w = rangeRect(h).width;
    if (!bound.width || !w || bound.width < w + 39) {
      reset(s);
      return;
    }
    s.header = h;
    clearTimeout(s.expiry);
    h.style.setProperty("--icon104", 'url("' + s.uri + '")');
    h.classList.add("heading104", "hide104");
    const [dest, title] = anchor(h),
      duration = (s.jade ? 344 : 298) * s.speed;
    s.veil.animate(
      [
        { opacity: 1 },
        { offset: 0.19, opacity: 0.94 },
        { offset: 0.62, opacity: 0.25 },
        { opacity: 0 },
      ],
      {
        duration: duration * 0.98,
        easing: "ease-in-out",
        fill: "forwards",
      },
    );
    const src = rect(s.logo),
      srcText = rect(s.label);
    const shift = (to, from, t, dx, dy) => ({
      x: from.x + (to.x - from.x) * t + dx,
      y: from.y + (to.y - from.y) * t + dy,
    });
    const curve = s.jade
      ? "cubic-bezier(.17,.76,.19,1)"
      : "cubic-bezier(.12,.77,.24,1)";
    const side = Math.max(-27, Math.min(27, (dest.x - src.x) * 0.18));
    loc(s.logo, src, src.w / 48);
    loc(s.label, srcText, srcText.w / s.label.offsetWidth);
    const top = s.logo.animate(
      [
        { transform: s.logo.style.transform },
        {
          offset: 0.56,
          transform: pose(shift(dest, src, 0.6, side, -10), 0.77),
        },
        { transform: pose(dest, 29 / 48) },
      ],
      { duration, easing: curve, fill: "forwards" },
    );
    const landing = { duration, easing: curve, fill: "forwards" };
    const same = h.textContent.trim() === s.title;
    const mid = shift(dest, src, 0.6, side, -10);
    const q = shift(dest, mid, 0.52, 0, 0);
    s.label.animate(
      [
        { transform: s.label.style.transform, opacity: 1 },
        {
          offset: 0.56,
          transform: pose({ x: mid.x - 8, y: mid.y + 36 }, 1),
          opacity: 0.98,
        },
        {
          offset: 0.7888,
          transform: pose(
            { x: q.x + (title.x - dest.x) * 0.91, y: q.y + 30 },
            1.02,
          ),
          opacity: same ? 0.97 : 0.72,
        },
        {
          transform: pose(
            title,
            same ? title.w / Math.max(1, s.label.offsetWidth - 6) : 1.1,
          ),
          opacity: same ? 0.97 : 0.18,
        },
      ],
      landing,
    );
    function finish() {
      if (active !== s || s.back || s.done) return;
      s.done = true;
      h.classList.remove("hide104");
      s.layer.style.transition = "opacity " + s.speed * 83 + "ms";
      s.layer.style.opacity = "0";
      const old = s.layer;
      setTimeout(() => old.remove(), s.speed * 90);
    }
    top.onfinish = finish;
    s.expiry = setTimeout(finish, duration + 130);
    // Decorations apply only to the visited team view, never to another tab.
    s.obs.disconnect();
    s.obs = new MutationObserver(() => {
      if (active !== s || s.back) return;
      if (
        !h.isConnected ||
        s.heading !== h.textContent ||
        (s.name === "finance" &&
          elem("manage-team")?.getAttribute("aria-selected") === "true")
      )
        reset(s);
    });
    s.heading = h.textContent;
    s.obs.observe(elem("supervisor-app") || document.getElementById("root"), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-selected"],
    });
  }
  function launch(i, button, hub, key, title, name) {
    reset(active);
    const s = (active = {
      id: ++uid,
      name,
      title,
      uri: button.querySelector("img").src,
      from: rect(button),
      hub: rect(hub),
      speed: 1,
      jade: !document.body.classList.contains("o102"),
    });
    const a = rect(button.querySelector(".tm103-mark")),
      b = rect(button.querySelector("b"));
    if (a.w < 15 || !document.body) {
      reset(s);
      return;
    }
    make(s);
    // Use only two inert decorations. Neither owns an event nor copies a live button.
    const source = button.closest(".nct103");
    const siblings = [...source.querySelectorAll(".tm103-option")].filter(
      (x) => x !== button,
    );
    for (const [index, other] of siblings.entries()) {
      const boundary = rect(other);
      const disk = document.createElement("span"),
        art = document.createElement("img"),
        caption = document.createElement("span");
      disk.className = "fold104" + (s.jade ? "" : " original104");
      art.src = other.querySelector("img").src;
      art.alt = "";
      caption.textContent = other.querySelector("b").textContent;
      disk.style.width = boundary.w + "px";
      disk.style.height = boundary.h + "px";
      disk.append(art, caption);
      s.layer.insertBefore(disk, s.label);
      const bend = {
        x: boundary.x * 0.56 + s.hub.x * 0.44,
        y: boundary.y * 0.56 + s.hub.y * 0.44 - 16,
      };
      disk.animate(
        [
          { transform: pose(boundary, 1), opacity: 1 },
          { offset: 0.54, transform: pose(bend, 0.71), opacity: 0.86 },
          { transform: pose(s.hub, 0.2), opacity: 0 },
        ],
        {
          duration: ((s.jade ? 222 : 184) + index * 17) * s.speed,
          easing: "cubic-bezier(.36,.01,.36,1)",
          fill: "forwards",
        },
      );
    }
    loc(s.logo, a, a.w / 48);
    loc(s.label, b, b.w / s.label.offsetWidth);
    const c = {
      duration: (s.jade ? 230 : 184) * s.speed,
      easing: "cubic-bezier(.18,.65,.25,1)",
      fill: "forwards",
    };
    s.logo.animate(
      [
        { transform: s.logo.style.transform },
        { transform: pose({ ...a, y: a.y - 39 }, 1.04) },
      ],
      c,
    );
    s.label.animate(
      [
        { transform: s.label.style.transform },
        { transform: pose({ ...b, y: b.y - 39 }, 1) },
      ],
      c,
    );
    const mount = () => {
      if (active !== s || s.back || s.header) return;
      const h = elem("supervisor-greeting");
      if (
        h &&
        h.closest("[data-testid=supervisor-app]") &&
        h.textContent.trim() &&
        h.offsetWidth > 0
      )
        arrive(s, h);
    };
    s.obs = new MutationObserver(mount);
    s.obs.observe(document.getElementById("root"), {
      childList: true,
      subtree: true,
      characterData: true,
    });
    s.expiry = setTimeout(() => {
      if (!s.header) reset(s);
    }, 2200 * s.speed);
    mount();
    return s.id;
  }
  // A mouse or touch activation never moves keyboard focus. The two pages
  // may mount after a device check, a lazy import, or a reduced-motion turn.
  let returnFocus = false, stopWaiting = () => {};
  function waitForControl(id) {
    stopWaiting();
    const root = document.getElementById("root");
    if (!root) return;
    const focus = () => {
      const target = elem(id);
      if (!target?.getClientRects().length || target.closest('[inert],[aria-hidden="true"]')) return;
      target.focus({ preventScroll: true });
      if (document.activeElement === target) stopWaiting();
    };
    const observer = new MutationObserver(focus);
    const timer = setTimeout(() => stopWaiting(), 5000);
    const cancel = () => stopWaiting();
    stopWaiting = () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("pointerdown", cancel, true);
      window.removeEventListener("keydown", cancel, true);
      stopWaiting = () => {};
    };
    window.addEventListener("pointerdown", cancel, true);
    window.addEventListener("keydown", cancel, true);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-hidden", "inert"] });
  }
  function back(ok) {
    stopWaiting();
    if (returnFocus && ok) waitForControl("supervisor-team-entry");
    returnFocus = false;
    const s = active;
    if (!s || s.back) return;
    if (
      !ok ||
      !s.header?.isConnected ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      reset(s);
      return;
    }
    clearTimeout(s.expiry);
    s.obs.disconnect();
    const [at, words] = anchor(s.header);
    const src = s.done ? at : rect(s.logo),
      text = s.done ? words : rect(s.label);
    s.back = true;
    s.layer.remove();
    s.header.classList.add("hide104");
    make(s);
    s.label.textContent = s.done ? s.heading : s.title;
    loc(s.logo, src, src.w / 48);
    loc(
      s.label,
      text,
      Math.min(1.38, text.w / Math.max(1, s.label.offsetWidth - 6)),
    );
    const dt = (s.jade ? 394 : 336) * s.speed;
    const p = s.from,
      u = s.hub;
    const reverseCurve = "cubic-bezier(.3,.08,.28,1)";
    const rp = { x: p.x, y: p.y - 8 };
    const lx = src.x - text.x;
    const side = Math.abs(lx) > 25;
    const pos = (k, ax, ay) => ({
      x: src.x + (rp.x - src.x) * k + ax,
      y: src.y + (rp.y - src.y) * k + ay,
    });
    s.label.animate(
      [
        { transform: s.label.style.transform, opacity: 1 },
        {
          offset: 0.204,
          transform: pose(pos(0.3, side ? -66 : -2, side ? 15 : 38), 1),
          opacity: 0.82,
        },
        {
          offset: 0.36,
          transform: pose(
            pos(0.36 / 0.68, side ? -61 : 0, side ? 31 : 39),
            0.89,
          ),
          opacity: 0.36,
        },
        {
          offset: 0.5,
          transform: pose(pos(0.5 / 0.68, -25, 43), 0.78),
          opacity: 0,
        },
        { transform: pose(p, 0.6), opacity: 0 },
      ],
      { duration: dt, easing: reverseCurve, fill: "forwards" },
    );
    let last = s.logo.animate(
      [
        { transform: s.logo.style.transform },
        {
          offset: 0.68,
          transform: pose({ x: p.x, y: p.y - 8 }, 0.92),
          opacity: 1,
        },
        { transform: pose(u, 0.3), opacity: 0 },
      ],
      { duration: dt, easing: "cubic-bezier(.3,.08,.28,1)", fill: "forwards" },
    );
    const complete = () => {
      if (active !== s) return;
      let hub = document.querySelector(".tm103-hub");
      const pt = hub && rect(hub);
      if (pt && Math.hypot(u.x - pt.x, u.y - pt.y) < 24)
        hub
          .querySelector(".tm103-cameo")
          .animate(
            [
              { transform: "scale(.89)" },
              { offset: 0.59, transform: "scale(1.062)" },
              { transform: "scale(1)" },
            ],
            {
              duration: 187 * s.speed,
              easing: "ease-out",
            },
          );
      reset(s);
    };
    last.onfinish = complete;
    s.expiry = setTimeout(complete, dt + 105);
  }
  function resetOnChange(e) {
    if (e.target.closest?.('.tm103-option,.tm103-hub[aria-expanded="false"]')) {
      returnFocus = e.detail === 0;
      if (returnFocus) waitForControl("supervisor-team-close");
    }
    const s = active;
    if (
      !s ||
      s.back ||
      !s.header ||
      e.target.closest?.("[data-testid=supervisor-team-close]")
    )
      return;
    if (
      e.target.closest?.(
        "[data-testid=manage-team],[data-testid=members-rewards],[data-testid^=tab-]",
      )
    )
      reset(s);
  }
  const clear = () => reset(active);
  const resize = () => {
    if (active && (!active.done || active.back)) reset(active);
  };
  const interrupt = () => {
    if (!elem("team-workspace")) returnFocus = false;
    if (active?.back) reset(active);
  };
  function listen() {
    window.addEventListener("click", resetOnChange, true);
    window.addEventListener("pagehide", clear);
    window.addEventListener("resize", resize);
    window.addEventListener("pointerdown", interrupt, true);
    return () => {
      stopWaiting();
      returnFocus = false;
      clear();
      window.removeEventListener("click", resetOnChange, true);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", interrupt, true);
    };
  }
  return {
    listen,
    launch,
    back,
    abort: (id) => {
      if (id === active?.id) reset(active);
    },
  };
})();
