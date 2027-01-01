import { stageIntent } from "./stageIntent";
import * as React from "react";
import { useJasmine } from "../../design/Theme";
// Position and velocity live in the track, never in the sales state.
// The current face and its visible neighbour are the only interactive work.
export function SalesTrack({
  panels: list,
  index,
  width: W,
  height: Ht,
  transition: style,
  advance,
  reduced: quiet,
  hold: grab,
  draw,
}) {
  const jasmine = useJasmine();
  const ref = React.useRef(null);
  const current = list[index] || list[0];
  const [rail] = React.useState(() => createRail(current?.id));
  const faces = React.useSyncExternalStore(
    rail.subscribe,
    rail.snapshot,
    rail.snapshot,
  );
  React.useLayoutEffect(() => rail.mount(ref.current), [rail]);
  React.useLayoutEffect(() => {
    rail.update({
      advance,
      grab,
      quiet,
      style,
      list,
      index,
      jasmine,
      width: W,
    });
  });
  return React.createElement(
    "div",
    {
      ref,
      "data-testid": "stage-track",
      "data-card": current?.id,
      "data-index": index,
      style: {
        position: "relative",
        overflow: "hidden",
        height: Ht,
        width: "100%",
        touchAction: "pan-y pinch-zoom",
        isolation: "isolate",
        userSelect: "none",
      },
    },
    faces.map(([key, at]) => {
      const i = list.findIndex((item) => item.id === key);
      if (i < 0) return null;
      return React.createElement(
        "div",
        {
          key,
          "data-place": at,
          "data-face": key,
          "aria-hidden": !!at,
          inert: at ? true : undefined,
          style: {
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            pointerEvents: at ? "none" : "auto",
          },
        },
        draw(list[i], -i - 1, !!at),
      );
    }),
  );
}

// Keep pointer state and spring integration outside React. Only a change in the
// visible card IDs or their relative slots needs a React render.
function createRail(first) {
  const ref = { current: null },
    latest = { current: null };
  const b = {
    focus: first,
    x: 0,
    speed: 0,
    f: 0,
    t: 0,
    hand: null,
    cache: new Map(),
    near: 0,
  };
  let faces = first == null ? [] : [[first, 0]];
  const listeners = new Set();
  function invalidate() {
    const next = [...b.cache].map(([id, item]) => [id, item.at]);
    if (
      next.length === faces.length &&
      next.every(([id, at], i) => faces[i][0] === id && faces[i][1] === at)
    )
      return;
    faces = next;
    for (const fn of listeners) fn();
  }
  function stop() {
    cancelAnimationFrame(b.f);
    b.f = 0;
    b.t = 0;
  }
  function paint() {
    const nodes = ref.current?.children;
    if (!nodes) return;
    // Reduced motion still gives direct feedback under the finger. No tilt,
    // depth or autonomous travel: spring() closes immediately on release.
    const scene = latest.current.quiet ? "slide" : latest.current.style;
    const soft =
      !latest.current.quiet && !["slide", "dissolve"].includes(scene);
    if (soft && b.hand?.active && b.x) {
      ref.current.style.setProperty(
        "--tilt107",
        Math.min(1, Math.max(-1, b.x)).toFixed(3),
      );
    } else if (ref.current.style.getPropertyValue("--tilt107"))
      ref.current.style.removeProperty("--tilt107");
    for (const node of nodes) {
      const u = Number(node.dataset.place) - b.x;
      const a = Math.min(1, Math.abs(u)),
        z = node.style;
      const flip = scene === "leaf",
        fade = scene === "dissolve",
        slide = scene === "slide";

      const rise = slide ? 0 : (latest.current.jasmine ? 6 : 4) * a,
        depth = slide ? 0 : flip ? 0.048 : fade ? 0.025 : 0.03;
      const tx = fade ? 0 : -u * (slide ? 100 : flip ? 92 : 96);
      const scale = 1 - depth * a * (soft ? 1.27 : 1);
      const alpha = fade ? 1 - a : slide ? 1 : 1 - a * a * (flip ? 0.51 : 0.33);
      z.transform =
        Math.abs(u) < 0.00001
          ? "none"
          : "translate3d(" +
            tx.toFixed(3) +
            "%," +
            rise.toFixed(2) +
            "px,0) " +
            (flip || soft
              ? "perspective(1060px) rotateY(" +
                (u * (flip ? 13 : 5.2)).toFixed(2) +
                "deg) "
              : "") +
            "scale(" +
            scale.toFixed(4) +
            ")";
      z.opacity = Math.abs(u) >= 1.01 ? "0" : String(+alpha.toFixed(4));
      z.visibility = Math.abs(u) >= 1.01 ? "hidden" : "";
      z.zIndex = String(5 - Math.round(4 * a));
      z.borderRadius = slide ? "0" : (a * 16).toFixed(2) + "px";
      z.willChange = b.hand?.active || b.x !== 0 ? "transform,opacity" : "auto";
    }
  }
  function close() {
    stop();
    b.speed = b.x = b.near = 0;

    for (const [key] of b.cache) if (key !== b.focus) b.cache.delete(key);
    paint();
    invalidate();
  }
  function spring() {
    if (b.f || b.hand?.active) return;
    if (latest.current.quiet) {
      close();
      return;
    }
    const run = (now) => {
      b.f = 0;
      if (!ref.current || b.hand?.active) return;
      if (latest.current.quiet) return close();
      const dt = b.t ? Math.min(0.066, Math.max(0, (now - b.t) / 1000)) : 0;
      b.t = now;

      const w = latest.current.jasmine ? 19.2 : 22.6,
        k = Math.exp(-w * dt),
        q = b.speed + w * b.x;
      b.speed = (b.speed - w * q * dt) * k;
      b.x = (b.x + q * dt) * k;
      if (Math.abs(b.x) < 0.0013 && Math.abs(b.speed) < 0.04) return close();
      paint();
      b.f = requestAnimationFrame(run);
    };
    b.t = performance.now();
    b.f = requestAnimationFrame(run);
  }
  const clamp = (x) => Math.max(-1, Math.min(1, x));

  function update(options) {
    latest.current = options;
    const { list, index, quiet } = options,
      count = list.length,
      current = list[index] || list[0];
    if (!current) {
      stop();
      b.cache.clear();
      b.hand = null;
      invalidate();
      return;
    }
    const get = (i) => list[((i % count) + count) % count];
    if (current && b.focus !== current.id) {
      const before = list.findIndex((k) => k.id === b.focus);
      const amount = before < 0 ? 0 : index - before;
      let dir = before < 0 ? 0 : Math.sign(amount);
      if (count > 2 && Math.abs(amount) === count - 1) dir = -dir;
      if (b.intent && get(before + b.intent)?.id === current.id) dir = b.intent;
      b.intent = 0;
      if (quiet || !dir) {
        b.x = b.speed = 0;
        b.cache.clear();
      } else {
        const move = b.cache.get(current.id)?.at ?? dir;
        b.x -= move;
        for (const [key, item] of b.cache) {
          item.at -= move;
          if (Math.abs(item.at - b.x) > 1.01 && key !== current.id)
            b.cache.delete(key);
        }
      }
      b.near = 0;
      b.focus = current.id;
    }
    if (current) {
      b.cache.set(current.id, { at: 0 });
      if (b.near && count > 1) {
        const near = get(index + b.near);
        b.cache.set(near.id, { at: b.near });
      }
    }

    invalidate();
    paint();
    if (!b.hand?.active && (Math.abs(b.x) > 0.00001 || b.cache.size > 1))
      spring();
  }
  function mount(element) {
    ref.current = element;
    const root = ref.current;
    const start = (e) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        b.hand ||
        latest.current.list.length < 2
      )
        return;
      const now = performance.now();
      b.width = root.getBoundingClientRect().width;
      b.hand = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        last: e.clientX,
        t: now,
        active: false,
        v: 0,
      };
      latest.current.grab(true);
    };
    const move = (e) => {
      const f = b.hand;
      if (!f || e.pointerId !== f.id) return;
      const dx = e.clientX - f.x,
        dy = e.clientY - f.y;
      if (!f.active) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.12) {
          b.hand = null;
          latest.current.grab(false);
          return;
        }
        f.active = true;
        stop();
        f.origin = b.x;
        try {
          root.setPointerCapture(f.id);
        } catch {}
      }
      const now = performance.now(),
        dt = Math.max(2, now - f.t);
      f.v = (dt > 90 ? 0 : f.v * 0.35) + ((e.clientX - f.last) / dt) * 0.65;
      f.last = e.clientX;
      f.t = now;
      f.delta = dx / b.width;
      const x = f.origin + f.delta;
      b.x =
        Math.abs(f.origin) <= 1
          ? clamp(x)
          : Math.max(-Math.abs(f.origin), Math.min(x, Math.abs(f.origin)));
      const dir = Math.sign(b.x);
      if (dir && b.near !== dir) {
        b.near = dir;
        update(latest.current);
      } else paint();
      if (e.cancelable) e.preventDefault();
    };
    const up = (e) => {
      const f = b.hand;
      if (!f || e.pointerId !== f.id) return;
      b.hand = null;
      latest.current.grab(false);
      if (!f.active) return;
      const canceled = e.type !== "pointerup";
      const velocity =
        performance.now() - f.t > 96 ? 0 : Math.max(-2.2, Math.min(f.v, 2.2));
      const dx = f.delta || 0,
        dest = latest.current.quiet ? dx : b.x;
      const go = !canceled && stageIntent(dx, dest, velocity, b.width);
      b.speed = canceled
        ? 0
        : Math.max(-5, Math.min(5, (velocity * 1000) / b.width));
      if (go) {
        b.intent = Math.sign(dx);
        b.near = b.intent;
        latest.current.advance(b.intent);
      } else spring();
      b.guard = performance.now() + 240;
    };
    const suppress = (e) => {
      if (performance.now() < b.guard && e.detail !== 0) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    root.addEventListener("pointerdown", start, true);
    root.addEventListener("click", suppress, true);
    window.addEventListener("pointermove", move, {
      passive: false,
      capture: true,
    });
    for (const event of ["pointerup", "pointercancel"])
      window.addEventListener(event, up, true);
    return () => {
      stop();
      ref.current = null;
      root.removeEventListener("pointerdown", start, true);
      root.removeEventListener("click", suppress, true);
      window.removeEventListener("pointermove", move, true);
      for (const event of ["pointerup", "pointercancel"])
        window.removeEventListener(event, up, true);
    };
  }
  return {
    update,
    mount,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    snapshot() {
      return faces;
    },
  };
}
