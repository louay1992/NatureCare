// The slot, word and team badge follow one browser scroll timeline.
// The passive fallback writes a translation only, with no React updates per scroll.
export function follow(layer, node, flow) {
  if (!layer || !node || !flow?.sc) return;
  const { sc, base, above, below } = flow;
  const clip = "inset(" + above + "px 0px " + below + "px 0px)";
  layer.dataset.follow106 = "yes";
  layer.style.setProperty("--clip106", clip);
  let anim = null,
    live = true,
    max = -1,
    tl;
  if (typeof ScrollTimeline === "function" && CSS.supports("translate:0 1px")) {
    try {
      tl = new ScrollTimeline({ source: sc, axis: "block" });
    } catch {}
  }
  function sync() {
    const y = base - sc.scrollTop;
    if (CSS.supports("translate:0 1px")) node.style.translate = "0 " + y + "px";
    else node.style.marginTop = y + "px";
  }
  function size() {
    const range = Math.max(0, sc.scrollHeight - sc.clientHeight);
    if (!live || range === max) return;
    max = range;
    if (tl && max > 0) {
      const frames = [base, base - max].map((y) => ({ translate: "0px " + y + "px" }));
      try {
        if (anim) anim.effect.setKeyframes(frames);
        else anim = node.animate(frames, { timeline: tl, easing: "linear", fill: "both" });
        if (anim.timeline !== tl) throw Error("timeline");
        node.style.translate = "";
        sc.removeEventListener("scroll", sync);
        return;
      } catch {
        tl = null;
      }
    }
    anim?.cancel();
    anim = null;
    sc.addEventListener("scroll", sync, { passive: true });
    sync();
  }
  size();
  const ro = new ResizeObserver(size);
  ro.observe(sc);
  if (sc.firstElementChild) ro.observe(sc.firstElementChild);
  const clean = () => {
    live = false;
    ro.disconnect();
    anim?.cancel();
    sc.removeEventListener("scroll", sync);
    node.style.translate = "";
    node.style.marginTop = "";
    delete layer.dataset.follow106;
    layer.style.removeProperty("--clip106");
  };
  return clean;
}
export function watch(get, set) {
  let sc,
    root,
    seat,
    team,
    ro,
    stopped = false,
    pin = 0,
    frame,
    content,
    sizeFrame = 0,
    last = -1e5;
  function moved() {
    last = performance.now();
  }
  function measure(take = false) {
    if (stopped) return;
    const slot = get("homeplus"),
      second = get("hometeam"),
      host = get("root");
    if (!slot?.isConnected || !host?.isConnected) return;
    if (!sc || seat !== slot || root !== host || team !== second || !sc.contains(slot)) {
      let node = slot.parentElement;
      while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
      if (!node) return;
      sc?.removeEventListener("scroll", moved);
      sc = node;
      sc.addEventListener("scroll", moved, { passive: true });
      root = host;
      seat = slot;
      team = second;
      pin = sc.scrollTop;
      ro?.disconnect();
      ro = new ResizeObserver(() => {
        if (!sizeFrame)
          sizeFrame = requestAnimationFrame(() => {
            sizeFrame = 0;
            measure();
          });
      });
      content = sc.firstElementChild;
      for (const el of [sc, root, seat, team, content, seat.closest("[data-testid=home-shortcuts]")]) if (el) ro.observe(el);
      if (content)
        for (const el of content.children) {
          if (el.contains(seat)) break;
          ro.observe(el);
        }
    }
    if (take) pin = sc.scrollTop;
    const box = root.getBoundingClientRect(),
      scroll = sc.getBoundingClientRect(),
      p = seat.getBoundingClientRect(),
      t = team?.getBoundingClientRect();
    if (!box.width || !box.height || !p.width || !scroll.height || !p.height || (team && !t.width)) return;
    const shift = sc.scrollTop - pin;
    const at = (b, gap) => ({
      x: Math.round(b.left - box.left + b.width / 2),
      y: Math.round(b.top - box.top + b.height / 2 + shift) + gap,
    });
    const above = Math.max(0, Math.round(scroll.top - box.top)),
      below = Math.max(0, Math.round(box.bottom - scroll.bottom));
    if (!frame || frame.sc !== sc || pin !== frame.base || above !== frame.above || below !== frame.below)
      frame = { sc, above, below, base: pin, following: () => performance.now() - last < 380 };
    set({ page: "home", plus: at(p, 6), team: t ? at(t, 0) : { x: box.width - 40, y: 32 }, away: false, flow: frame });
  }
  function engage(ev) {
    if (
      !sc ||
      pin === sc.scrollTop ||
      ev.target.closest?.(".air106") ||
      !ev.target.closest?.("[data-testid=portal-logo],.tm103-hub,[data-testid=portal-capsule]")
    )
      return;
    measure(true);
  }
  document.addEventListener("pointerdown", engage, true);
  document.addEventListener("keydown", engage, true);
  return {
    measure,
    stop() {
      stopped = true;
      sc?.removeEventListener("scroll", moved);
      cancelAnimationFrame(sizeFrame);
      ro?.disconnect();
      document.removeEventListener("pointerdown", engage, true);
      document.removeEventListener("keydown", engage, true);
    },
  };
}
