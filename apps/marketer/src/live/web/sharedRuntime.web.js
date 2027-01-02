// Source: NatureCare-Web-10.7.ar.html (approved after), geometry and interruptible timelines.
// A shell owns exactly one scope. No preview data, navigation state or global animation service.
export function mountTransitions() {
  const controller = new AbortController();
  const listen = (target, name, fn, options = {}) =>
    target.addEventListener(name, fn, {
      ...options,
      signal: controller.signal,
    });
  const hero = (() => {
    "use strict";
    const btn = "button,[role=button]",
      card = '[data-testid^="shop-card-"]';
    const clean = (s) =>
      (s || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    const text = (e) => clean(e?.textContent);
    const title = "[data-testid=shell-title]";
    const q = (n, s) => n?.querySelector(s),
      box = (e) => e?.getBoundingClientRect();
    const fits = (r) =>
      r?.width > 1 &&
      r.height > 1 &&
      r.top < innerHeight &&
      r.bottom > 0 &&
      r.left < innerWidth &&
      r.right > 0;
    const leaf = (e) => !e.childElementCount && e.firstChild?.nodeType === 3;
    const leaves = (e) =>
      Array.from(e.querySelectorAll("div,span,h1,h2,h3")).filter(leaf);
    const clamp = (x) => Math.min(1, Math.max(x, 0));
    const mix = (a, b, t) => a + (b - a) * t;
    const ease = (t) => t * t * (3 - 2 * t);
    const held = new WeakMap(),
      details = new WeakMap();
    function conceal(e) {
      if (!e?.isConnected) return () => {};
      let state = held.get(e);
      if (!state) {
        state = {
          n: 0,
          v: e.style.getPropertyValue("visibility"),
          priority: e.style.getPropertyPriority("visibility"),
        };
        held.set(e, state);
        e.style.setProperty("visibility", "hidden", "important");
      }
      state.n++;
      return () => {
        if (--state.n) return;
        held.delete(e);
        if (e.style.getPropertyValue("visibility") !== "hidden") return;
        if (state.v) e.style.setProperty("visibility", state.v, state.priority);
        else e.style.removeProperty("visibility");
      };
    }
    function lettering(e, order = false) {
      if (!e || !leaf(e)) return null;
      const r = box(e);
      if (!fits(r)) return null;
      const raw = e.textContent,
        str = clean(raw);
      if (!str) return null;
      const cs = getComputedStyle(e),
        font = parseFloat(cs.fontSize),
        line = parseFloat(cs.lineHeight) || font * 1.35;
      const scale = e.offsetWidth
        ? Math.round((r.width / e.offsetWidth) * 50) / 50
        : 1;
      const range = document.createRange();
      range.selectNodeContents(e);
      const rc = range.getBoundingClientRect();
      if (rc.width < 1 || rc.height < 1) return null;
      const lines = [],
        y = r.top + (parseFloat(cs.paddingTop) + line / 2) * scale;
      // Keep an Arabic run intact, preserving joining, punctuation and bidi. Only a
      // truly wrapped label needs additional reads. No per-word rendering.
      if (
        rc.height > line * scale * 1.48 &&
        e.childNodes.length === 1 &&
        /\s/.test(str)
      ) {
        const node = e.firstChild;
        let base;
        for (const m of raw.matchAll(/\S+/gu)) {
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const t = range.getBoundingClientRect().top;
          if (base == null) base = t;
          if (
            !lines.length ||
            Math.abs(lines.at(-1).top - t) > line * scale * 0.6
          ) {
            lines.push({ top: t, start: m.index, end: m.index + m[0].length });
          } else lines.at(-1).end = m.index + m[0].length;
        }
        for (const line of lines) {
          range.setStart(node, line.start);
          range.setEnd(node, line.end);
          const b = range.getBoundingClientRect();
          Object.assign(line, {
            s: clean(raw.slice(line.start, line.end)),
            x: b.left + b.width / 2,
            y: y + line.top - base,
            w: b.width,
          });
        }
      }
      if (!lines.length)
        lines.push({ s: str, x: rc.left + rc.width / 2, y, w: rc.width });
      let id, prefix;
      // The short order code and the expanded title share a single uninterrupted
      // numeral, even if the # sign and the Arabic prefix sit on opposite sides.
      const n = order && lines.length === 1 && raw.match(/[٠-٩0-9]{2,}/);
      if (n && n.index && !clean(raw.slice(n.index + n[0].length))) {
        function at(i) {
          for (const node of e.childNodes) {
            if (node.nodeType !== 3) continue;
            if (i <= node.length) return [node, i];
            i -= node.length;
          }
          return [e, e.childNodes.length];
        }
        function run(start, end) {
          range.setStart(...at(start));
          range.setEnd(...at(end));
          const b = range.getBoundingClientRect();
          return {
            s: clean(raw.slice(start, end)),
            x: b.left + b.width / 2,
            y,
            w: b.width,
          };
        }
        id = run(n.index, n.index + n[0].length);
        const end = raw.slice(0, n.index).trimEnd().length;
        if (end > 0) prefix = run(0, end);
      }
      return {
        e,
        r,
        lines,
        str,
        id,
        prefix,
        font: font * scale,
        line: line * scale,
        color: cs.color,
        dir: cs.direction,
        weight: cs.fontWeight,
        family: cs.fontFamily,
        spacing: cs.letterSpacing,
      };
    }
    function media(e) {
      const r = box(e);
      if (!fits(r)) return null;
      const img = e.matches("img") ? e : q(e, "img");
      let w = r.width,
        h = r.height;
      if (img?.naturalWidth) {
        const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        w = img.naturalWidth * k;
        h = img.naturalHeight * k;
      }
      return {
        e,
        r,
        img: img?.currentSrc || img?.src,
        w,
        h,
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
        id: e.dataset.testid,
      };
    }
    // Match only unmasked, equally labelled amounts. Never derive a number from state or hidden text.
    function moneyKey(raw){return raw.replace(/[^٠-٩0-9.,٫٬]/g,"").replace(/[,٬]/g,"").replace(/\.+$/g,"")}
    function readAmount(n, except, like) {
      if (here?.privateAmounts) return null;
      for (const el of n.querySelectorAll(
        '[data-motion-amount],[data-testid^="motion-amount-"]',
      )) {
        if (
          el === except ||
          !leaf(el) ||
          !/[0-9٠-٩]/.test(text(el)) ||
          !fits(box(el))
        )
          continue;
        if (
          like &&
          (moneyKey(like.str)!==moneyKey(text(el)) || el.dataset.testid !== like.e.dataset.testid)
        )
          continue;
        if (
          el.closest("[aria-hidden=true]") ||
          getComputedStyle(el).visibility !== "visible"
        )
          continue;
        return lettering(el);
      }
    }
    function readCard(n, kind) {
      const children = leaves(n),
        label = clean(n.ariaLabel),
        product = kind === "product";
      let part, art, name;
      if (product) {
        const image = q(n, "[role=img] img") || q(n, "img");
        const name = clean(image?.closest("[role=img]")?.ariaLabel);
        part =
          children.find((e) => text(e) === name) ||
          children.find(
            (e) =>
              text(e).length > 5 &&
              parseFloat(getComputedStyle(e).fontSize) >= 14,
          );
        art = media(image);
      } else if (kind === "order") {
        const id = label.match(/طلب\s*#?\s*([٠-٩0-9]+)/)?.[1];
        part = children.find((e) => id && text(e).includes(id));
        name = lettering(
          children.find((e) => text(e) === clean(label.split("،")[1])),
        );
        art = media(q(n, '[data-testid^="jasmine-icon-"]'));
      } else {
        part = children.find((e) => text(e).length > 2 && fits(box(e)));
        art = media(q(n, '[data-testid^="jasmine-icon-"]') || q(n, "svg"));
      }
      const main = lettering(part, kind === "order");
      const amount = readAmount(n, part);
      if (!main && !art && !name) return null;
      return {
        n,
        kind,
        label,
        main,
        art,
        name,
        amount,
        r: box(n),
        id: n.dataset.testid,
      };
    }
    function capture(t) {
      if (
        !t?.closest ||
        t.closest(
          "[role=tab],[role=slider],input,textarea,[data-testid=shop-add],[data-testid=shop-heart],[data-testid=shell-header],[data-testid=portal-logo]",
        )
      )
        return null;
      const c = t.closest(card);
      if (c) return readCard(c, "product");
      const n = t.closest(btn);
      if (!n || n.disabled || n.ariaDisabled === "true") return null;
      const order = /^(?:تفاصيل )?طلب\s*#?\s*[٠-٩0-9]+/.test(
        clean(n.ariaLabel),
      );
      if (order) return readCard(n, "order");
      const r = box(n);
      if (r.width < 128 || r.height < 40 || r.height > 160 || !n.ariaLabel)
        return null;
      return readCard(n, "action");
    }
    function reRead(a, root) {
      if (a.n?.isConnected && root.contains(a.n) && fits(box(a.n)) &&
          (a.id ? a.n.dataset.testid === a.id : clean(a.n.ariaLabel) === a.label))
        return readCard(a.n, a.kind);
      const sel = a.id
        ? '[data-testid="' + CSS.escape(a.id) + '"]'
        : '[aria-label="' + CSS.escape(a.label) + '"]';
      const candidates = [...root.querySelectorAll(sel)];
      if (!candidates.length && root !== document)
        candidates.push(...document.querySelectorAll(sel));
      const dist = (n) => {
        const r = box(n);
        return Math.abs(a.r.y - r.y) + Math.abs(a.r.x - r.x);
      };
      const n = candidates
        .filter((n) => !n.closest("[aria-hidden=true]") && fits(box(n)))
        .sort((a, b) => dist(a) - dist(b))[0];
      return n && readCard(n, a.kind);
    }
    function destination(a, root) {
      if (a.kind === "product") {
        const main = lettering(q(root, "[data-testid=product-name]"));
        const gallery = q(root, "[data-testid=product-gallery]");
        let art = media(q(gallery, "img"));
        // The gallery's lazy image can mount after the route has committed.
        // Use its real frame and the decoded card image until it does.
        if (a.art?.img && (!art?.img || !art.e.naturalWidth)) {
          const frame = q(gallery, "[data-testid=product-deck]") || gallery;
          art = media(frame);
          if (art) {
            const k = Math.min(
              (art.r.width - 2) / a.art.w,
              (art.r.height - 2) / a.art.h,
            );
            art.w = a.art.w * k;
            art.h = a.art.h * k;
            art.img = a.art.img;
            art.lazy = true;
          }
        }
        if (!main || (a.main && a.main.str !== main.str)) return null;
        return {main,art,amount:a.amount && readAmount(root,main.e,a.amount)};
      }
      const main = lettering(q(document, title), a.kind === "order");
      if (!main) return null;
      if (a.kind === "order") {
        const id = a.label.match(/طلب\s*#?\s*([٠-٩0-9]+)/)?.[1];
        if (!id || !main.str.includes(id)) return null;
      }
      const labels = a.kind === "order" ? leaves(root) : [];
      const name =
        a.name && lettering(labels.find((e) => text(e) === a.name.str));
      const art =
        a.art?.id &&
        media(q(root, '[data-testid="' + CSS.escape(a.art.id) + '"]'));
      const twin =
        a.kind === "order" &&
        labels.find((e) => text(e) === main.str && fits(box(e)));
      return {
        main,
        name,
        art,
        twin,
        amount: a.amount && readAmount(root, main.e, a.amount),
      };
    }
    function prepare(desc, root, back) {
      if (!desc || !root) return null;
      const a = back ? reRead(desc, root) : desc;
      if (!a) return null;
      const b = back ? desc.detail : destination(a, root);
      if (!b) return null;
      if (!back) {
        desc.detail = b;
        details.set(root, desc);
      }
      const stage = document.createElement("div"),
        tracks = [],
        hide = new Set(),
        tasks = [];
      stage.setAttribute("aria-hidden", "true");
      stage.dataset.ncHero = a.kind;
      stage.inert = true;
      stage.style.cssText =
        "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2147483600;contain:strict;";
      function add(el) {
        el.style.cssText =
          "position:absolute;left:0;top:0;display:block;margin:0;padding:0;border:none;pointer-events:none;white-space:pre;transform-origin:50% 50%;will-change:transform;user-select:none;background:transparent;";
        stage.appendChild(el);
        return el;
      }
      function track(el, run) {
        tracks.push({ el, run });
      }
      function transform(x, y, w, h = w) {
        return (
          "translate3d(" +
          x.toFixed(3) +
          "px," +
          y.toFixed(3) +
          "px,0) translate(-50%,-50%) scale(" +
          w.toFixed(5) +
          "," +
          h.toFixed(5) +
          ")"
        );
      }
      // A soft-wrap changes only where lines are placed. Keep each complete line
      // intact while it unfolds, horizontally separating before vertical merging.
      function unfold(lines, one, font) {
        const gap = font * 0.25,
          scale = (one.w - gap) / Math.max(1, lines[0].w + lines[1].w);
        return lines.map((l, i) => ({
          s: l.s,
          w: l.w * scale,
          x: one.x + ((i ? -1 : 1) * (one.w - l.w * scale)) / 2,
          y: one.y,
        }));
      }
      function flyText(s, d) {
        if (!s || !d) return;
        hide.add(s.e);
        hide.add(d.e);
        let from = s.lines,
          to = d.lines,
          unfolding = 0;
        if (s.str === d.str && s.dir === "rtl" && d.dir === "rtl") {
          if (from.length === 2 && to.length === 1) {
            to = unfold(from, to[0], d.font);
            unfolding = 1;
          } else if (from.length === 1 && to.length === 2) {
            from = unfold(to, from[0], s.font);
            unfolding = -1;
          }
        }
        const same =
          from.length === to.length && from.every((l, i) => l.s === to[i].s);
        function label(u, v, mode, shift = 0) {
          const el = add(document.createElement("span"));
          const f = mode < 0 ? s : d;
          el.textContent = mode < 0 ? u.s : v.s;
          Object.assign(el.style, {
            fontFamily: f.family,
            fontSize: f.font + "px",
            lineHeight: f.line + "px",
            direction: f.dir,
            fontWeight: f.weight,
            letterSpacing: f.spacing,
            color: f.color,
          });
          // A faint glyph shadow keeps white lettering legible without a masking tile.
          const rgb = f.color.match(/\d+/g)?.slice(0, 3).map(Number);
          const bright = rgb && rgb[0] > 209 && rgb[1] > 185;
          if (bright) el.style.color = "#163e31";
          el.style.textShadow = bright
            ? "0 1px 2px #142c201f"
            : "0 1px 3px #ffffffb3";
          track(el, (p) => {
            const q = unfolding === 1 ? p : 1 - p;
            const horizontal = shift
              ? unfolding === 1
                ? 1 - (1 - q) ** 4
                : (1 - q) ** 4
              : p;
            const x = mix(u.x, v.x, horizontal);
            const y =
              mix(u.y, v.y, p) +
              (shift ? shift * (q - ease(clamp((q - 0.38) / 0.52))) : 0) -
              (Math.abs(u.y - v.y) < 20 ? 6 * Math.sin(Math.PI * p) : 0);
            const k = mix(s.font, d.font, p) / f.font;
            const w = mode ? k : mix(u.w, v.w, p) / Math.max(1, v.w);
            const frame = { transform: transform(x, y, w, k) };
            if (bright && mode >= 0) {
              const glow = ease(clamp((p - 0.906) / 0.023));
              frame.color =
                "rgb(" +
                [22, 62, 49]
                  .map((v, i) => Math.round(mix(v, rgb[i], glow)))
                  .join(",") +
                ")";
            }
            if (mode)
              frame.opacity =
                mode < 0
                  ? 1 - ease(clamp((p - 0.34) / 0.12))
                  : ease(clamp((p - 0.39) / 0.12));
            return frame;
          });
        }
        if (same) {
          to.forEach((v, i) =>
            label(
              from[i],
              v,
              0,
              unfolding > 0
                ? from[i].y - from[0].y
                : unfolding < 0
                  ? v.y - to[0].y
                  : 0,
            ),
          );
        } else if (s.id?.s && s.id.s === d.id?.s && s.id.w && d.id.w) {
          label(s.id, d.id, 0);
          const u = s.prefix,
            v = d.prefix;
          if (u?.s)
            label(
              u,
              { ...d.id, x: d.id.x + ((u.x - s.id.x) * d.font) / s.font },
              -1,
            );
          if (v?.s)
            label(
              { ...s.id, x: s.id.x + ((v.x - d.id.x) * s.font) / d.font },
              v,
              1,
            );
        } else {
          // A route title can expand an abbreviation. Cross the two whole
          // labels at the same moving anchor, never fly disconnected words.
          for (const u of from)
            label(
              u,
              {
                ...to[0],
                x: to[0].x + u.x - from[0].x,
                y: to[0].y + u.y - from[0].y,
              },
              -1,
            );
          for (const v of to)
            label(
              {
                ...from[0],
                x: from[0].x + v.x - to[0].x,
                y: from[0].y + v.y - to[0].y,
              },
              v,
              1,
            );
        }
      }
      if (a.art && (b.art || (a.kind === "action" && a.main && b.main))) {
        const u = a.art,
          d = b.art,
          matched = !!d;
        const v = d || {
          x: b.main.r.right + 11,
          y: b.main.r.top + b.main.r.height / 2,
          w: u.w * 0.72,
          h: u.h * 0.72,
        };
        const photo = u.img || d?.img;
        if (photo || u.e.matches("svg")) {
          const el = add(
            photo ? document.createElement("img") : u.e.cloneNode(true),
          );
          if (photo) {
            el.src = photo;
            el.style.objectFit = "contain";
            el.alt = "";
          }
          hide.add(u.e);
          if (d?.lazy) {
            root.setAttribute("data-nc-lazy-art", "");
          } else if (d) hide.add(d.e);
          el.style.width = v.w + "px";
          el.style.height = v.h + "px";
          track(el, (p) => {
            const frame = {
              transform: transform(
                mix(u.x, v.x, p),
                mix(u.y, v.y, p),
                mix(u.w / v.w, 1, p),
                mix(u.h / v.h, 1, p),
              ),
            };
            if (!matched) frame.opacity = 1 - ease(clamp((p - 0.28) * 1.8));
            return frame;
          });
        }
      }
      flyText(a.main, b.main);
      flyText(a.name, b.name);
      if (a.amount && b.amount && moneyKey(a.amount.str) === moneyKey(b.amount.str)) flyText(a.amount, b.amount);
      if (!tracks.length) return null;
      const restore = [...hide].map(conceal);
      if (b.art?.lazy) restore.push(() => root.removeAttribute("data-nc-lazy-art"));
      // The rank and the first action row lie on the arc of a rising name.
      // They fade into view only when the text has cleared them.
      if (a.kind === "product" && !back) {
        const label = q(root, "[data-testid=product-name]");
        let node = label?.nextElementSibling;
        for (let i = 0; i < 2 && node; i++, node = node.nextElementSibling) {
          const el = node,
            prev = el.style.opacity,
            offset = i === 0 ? 0.955 : 0.89;
          track(el, (p) => ({
            opacity: ease(clamp((p - offset) / (1 - offset))),
          }));
          restore.push(() => {
            el.style.opacity = prev;
          });
        }
      }
      if (
        back &&
        a.kind === "order" &&
        root?.dataset.testid === "sales-active"
      ) {
        const h = q(document, "[data-testid=shell-header]");
        if (h) {
          const brand = leaves(h).find((e) => text(e) === "NatureCare");
          const center = brand?.parentElement || q(h, title) || h;
          const old = center.style.opacity;
          track(center, (p) => ({ opacity: ease(clamp((0.88 - p) / 0.27)) }));
          restore.push(() => {
            center.style.opacity = old;
          });
        }
      }
      if (b.twin?.isConnected) {
        const twin = b.twin,
          old = twin.style.opacity;
        track(twin, (p) => ({ opacity: ease(clamp((p - 0.76) / 0.19)) }));
        restore.push(() => {
          twin.style.opacity = old;
        });
      }
      let active = true;
      function stop() {
        while (tasks.length) tasks.pop().cancel();
      }
      // Give the migrating element a small lead over the layer, so its label
      // reaches the empty title slot before the surrounding text becomes dense.
      function flight(value) {
        const p = clamp(value),
          k = p * (1 - p);
        // The wallet / account title often starts below the fold. Decelerate
        // earlier, above the balance, without changing either measured endpoint.
        return p + 0.7 * k + (a.kind === "action" ? k * (0.2 * p + k) : 0);
      }
      function paint(value) {
        if (!active) return;
        stop();
        const p = flight(value);
        for (const t of tracks) Object.assign(t.el.style, t.run(p));
      }
      function frames(anim, ms, p0, to, curve) {
        if (!active || !anim || !ms || typeof curve !== "function")
          return false;
        stop();
        // Share the panel timeline. No frame-by-frame layout, script loop or
        // DOM updates outside a real gesture. Sample progress for either direction.
        const n = Math.max(14, Math.min(40, Math.ceil(ms / 11)));
        const points = Array.from({ length: n + 1 }, (_, i) =>
          flight(mix(p0, to, curve(i / n))),
        );
        const timing = { duration: ms, easing: "linear", fill: "both" };
        try {
          const time = anim.currentTime,
            start = anim.startTime;
          for (const t of tracks) {
            const effect = t.el.animate(points.map(t.run), timing);
            tasks.push(effect);
            if (start != null) effect.startTime = start;
            else if (time > 0) effect.currentTime = time;
          }
          return true;
        } catch {
          stop();
          return false;
        }
      }
      function dispose() {
        if (!active) return;
        active = false;
        stop();
        stage.remove();
        for (const fn of restore) fn();
      }
      paint(back ? 1 : 0);
      document.body.appendChild(stage);
      return { paint, frames, dispose, origin: a, closing: back };
    }
    // A settled detail may have been scrolled, resized or switched to another
    // photo before closing. Re-read only on a potential back press, never per
    // scroll event. An interrupted flight keeps its original coordinate space.
    listen(
      document,
      "pointerdown",
      (e) => {
        if (
          !e.isPrimary ||
          !e.target?.closest?.(
            '#edge108,[data-testid=shell-header],[aria-label^="إغلاق"],[aria-label^="رجوع"]',
          )
        )
          return;
        const root = q(document, "[data-testid=shell-layer]"),
          desc = details.get(root);
        if (
          !desc ||
          q(document, "[data-nc-hero]") ||
          root.getAnimations?.().some((a) => a.playState === "running")
        )
          return;
        const fresh = destination(desc, root);
        if (fresh?.art?.img && desc.art?.img && desc.art.img !== fresh.art.img)
          fresh.art = null;
        desc.detail = fresh;
      },
      { capture: true, passive: true },
    );
    return { capture, prepare };
  })();
  const $ = (s, p = document) => p.querySelector(s),
    layerQ = "[data-testid=shell-layer]",
    activeQ = "[data-testid=sales-active]";
  const css = document.createElement("style");
  css.textContent = `
/* Leave the original flower's footprint free in a one-offer rail only. */
body[data-room9] #root [data-testid="home-rail-offers"] div:only-child:has(>[data-testid^="shop-card-"]){margin-left:58px!important}

#root [data-nc-leaving]{position:absolute!important;inset:0!important;display:flex!important;overflow:hidden!important;visibility:visible!important;pointer-events:none!important;contain:layout paint}

[data-testid=sales-parked]{pointer-events:none!important}
[data-testid=sales-parked]:not([data-nc-leaving],[data-nc-source]){content-visibility:hidden}
#root [data-nc-lazy-art] [data-testid=product-gallery] img{visibility:hidden!important}
[data-testid=sales-active],[data-testid=sales-parked],[data-testid=shell-layer]{contain:layout style}
#edge108{display:none;position:fixed;z-index:5;right:0;width:15px;touch-action:pan-y;user-select:none;-webkit-user-select:none;overscroll-behavior-x:contain}
`;
  document.head.append(css);
  const edge = document.createElement("div");
  edge.id = "edge108";
  edge.ariaHidden = "true";
  document.body.append(edge);
  const pref = matchMedia("(prefers-reduced-motion: reduce)"),
    stats = {
      trips: 0,
      turns: 0,
      shared: 0,
      drag: 0,
      cancel: 0,
      unsupported: 0,
    };
  let here = null,
    tap = null,
    tapAt = 0,
    share = null,
    drag = null,
    timer = 0,
    backStart = null;
  const paths = [],
    panels = new Map(),
    actions = new Map(),
    clamp = (v, l = 0, h = 1) => Math.min(h, Math.max(l, v)),
    now = () => performance.now();
  // Defer only nonessential work. Interactions and state are never queued.
  let turnFrame = 0;
  let anticip = null;
  function takeLead(desc) {
    const a = anticip;
    if (!a) return;
    anticip = null;
    const step = a.effect.effect?.getComputedTiming()?.progress || 0;
    const dy = step * a.height;
    a.effect.onfinish = null;
    a.effect.cancel();
    a.source?.removeAttribute("data-nc-source");
    if (a.desc !== desc || !dy || !desc) return;
    const liftLine = (t) => {
      if (t) t.y += dy;
    };
    for (const text of [desc.main, desc.name, desc.amount]) {
      if (!text) continue;
      text.lines.forEach(liftLine);
      liftLine(text.prefix);
      liftLine(text.id);
    }
    liftLine(desc.art);
    desc.lead101 = dy;
  }
  function anticipate() {
    if (
      anticip ||
      !tap ||
      !here ||
      api.rate !== 1 ||
      !api.enabled ||
      share ||
      drag ||
      here.depth ||
      !tap.n?.animate ||
      !["order", "product", "action"].includes(tap.kind) ||
      !tap.n.isConnected ||
      !here.el?.contains(tap.n) ||
      now() - tapAt > 600
    )
      return;
    const height = api.jade ? -9 : -8;
    const effect = tap.n.animate(
      [{ translate: "0px 0px" }, { translate: "0px " + height + "px" }],
      {
        duration: api.jade ? 214 : 180,
        easing: "cubic-bezier(.18,.58,.32,1)",
        fill: "both",
      },
    );
    // FlashList measures during the commit, before the flight can mark the
    // outgoing grid as leaving. Keep its layout until the handoff or cancel.
    const source = tap.kind === "product" ? here.el : null;
    source?.setAttribute("data-nc-source", "");
    const lead = (anticip = { effect, height, desc: tap, source });
    effect.onfinish = () => {
      if (anticip !== lead) return;
      if (lead.desc === tap && lead.desc.n.isConnected && now() - tapAt < 830) {
        setTimeout(() => {
          if (anticip === lead) {
            effect.onfinish = () => takeLead(null);
            effect.reverse();
          }
        }, 665);
      } else takeLead(null);
    };
  }

  const api = {
    jade: true,
    rate: 1,
    commit,
    anticipate,
    get enabled() {
      return (
        !pref.matches &&
        !here?.reduced &&
        here?.own &&
        !!Element.prototype.animate
      );
    },
  };
  function edgeStyle() {
    let el = here?.el;
    if (
      !api.enabled ||
      here?.blocked ||
      !here?.depth ||
      !here.own ||
      !el?.isConnected
    ) {
      return { display: "none" };
    }
    const b = el.getBoundingClientRect();
    return {
      display: "block",
      top: Math.max(86, b.top + 12) + "px",
      right: Math.max(0, innerWidth - b.right) + "px",
      bottom: Math.max(100, innerHeight - b.bottom + 15) + "px",
    };
  }
  function handle(style = edgeStyle()) {
    Object.assign(edge.style, style);
  }
  function unpark(el) {
    if (el.hasAttribute("data-nc-leaving")) {
      el.inert = false;
      el.removeAttribute("data-nc-leaving");
    }
  }
  function retire(el) {
    const a = panels.get(el);
    if (a) {
      panels.delete(el);
      a.anim.onfinish = null;
      a.anim.cancel();
    }
    unpark(el);
  }
  function release() {
    if (!share) return;
    cancelAnimationFrame(share.raf);
    share.obj.dispose();
    share = null;
  }
  function clear() {
    takeLead(null);
    cancelAnimationFrame(turnFrame);
    turnFrame = 0;
    lift();
    for (let el of panels.keys()) retire(el);
    release();
    for (let a of actions.values()) a.cancel();
    actions.clear();
    if (drag) dropDrag();
    if (backStart?.behind) {
      backStart.behind.a.cancel();
      unpark(backStart.behind.el);
    }
    backStart?.track?.cancel();
    if (backStart?.obj) backStart.obj.dispose();
    backStart = null;
  }
  listen(pref, "change", () => {
    clear();
    handle();
  });
  const atRest = [1, 0, 0, 1];
  const transform = ([a, x, y, s]) =>
    "translate3d(" + x + "px," + y + "px,0) scale(" + s + ")";
  // Preserve both the last composited position and the velocity at the instant of retargeting.
  function read(el) {
    const o = panels.get(el);
    if (!o) return null;
    const t = clamp((o.anim.currentTime || 0) / o.ms);
    return { pos: o.at(t), vel: o.vel(t), phase: t, anim: o.anim };
  }
  function move(el, src, dst, ms, exit = false, unfold = false) {
    retire(el);
    if (exit) {
      el.setAttribute("data-nc-leaving", "");
      el.inert = true;
    }
    const n = Math.max(14, Math.min(48, Math.ceil(ms / 11))),
      a = src.pos,
      d = dst.map((x, i) => x - a[i]);
    const v = d.map((x, i) => {
      const limit = [0.15, 3, 4, 0.008][i],
        w = src.vel ? src.vel[i] * ms : x * (api.jade ? 2.16 : 2.6);
      return (
        Math.sign(w) *
        Math.min(
          Math.abs(w),
          x * w < 0 ? limit : Math.max(limit, Math.abs(x) * 2.98),
        )
      );
    });
    const rampStart = unfold === "return" ? 0.52 : 0.30;
    const ramp = 0.96 - rampStart;
    function at(t) {
      let l = 1 - t;
      return d.map((q, i) => {
        if (!i && unfold) {
          const f = clamp((t - rampStart) / ramp);
          return a[0] + q * f * f * (3 - 2 * f);
        }
        const u = a[i] + q * t * t * (3 - 2 * t) + v[i] * l * l * t;
        return i ? u : clamp(u);
      });
    }
    function vel(t) {
      const u = clamp((t - rampStart) / ramp);
      return d.map((q, i) =>
        !i && unfold
          ? (q * 6 * u * (1 - u)) / (ramp * ms)
          : (6 * t * (1 - t) * q + v[i] * (1 - t) * (1 - 3 * t)) / ms,
      );
    }
    const frames = Array.from({ length: n + 1 }, (_, i) => {
      const z = at(i / n);
      return { opacity: z[0], transform: transform(z) };
    });
    const anim = el.animate(frames, {
      duration: ms,
      easing: "linear",
      fill: "both",
    });
    // Use the very same linear samples the compositor interpolated. No DOM style read here.
    const sampled = (t) => {
      const x = n * t,
        i = Math.min(n - 1, Math.floor(x)),
        f = x - i,
        l = at(i / n),
        r = at((i + 1) / n);
      return l.map((v, k) => v + (r[k] - v) * f);
    };
    const m = { anim, at: sampled, vel, ms };
    panels.set(el, m);
    anim.onfinish = () => {
      if (panels.get(el) === m) {
        if (share?.anim === anim) release();
        retire(el);
      }
    };
    return anim;
  }
  // Only when switching tabs mid-flight, bound the visible increment. A delayed
  // callback cannot spend the entire remaining distance in a single paint.
  // Ordinary taps use the browser compositor without a JS render loop.
  function guardTurn() {
    cancelAnimationFrame(turnFrame);
    const group = [],
      clock = {};
    for (const [el, m] of panels) {
      if (!el.matches("[data-testid=sales-active],[data-testid=sales-parked]")) continue;
      const t = clamp(m.anim.currentTime || 0, 0, m.ms);
      m.clock = clock;
      m.anim.pause();
      m.anim.currentTime = t;
      group.push({ el, m, t });
    }
    let last = document.timeline?.currentTime || 0;
    function frame(stamp) {
      const step = last ? clamp(stamp - last, 0, 1000 / 57) : 0;
      last = stamp;
      let another = false;
      for (const entry of group) {
        const { el, m } = entry;
        if (panels.get(el) !== m || m.clock !== clock) continue;
        if (entry.t >= m.ms) {
          retire(el);
          continue;
        }
        entry.t = Math.min(m.ms, entry.t + step);
        m.anim.currentTime = entry.t;
        another = true;
      }
      turnFrame = another ? requestAnimationFrame(frame) : 0;
    }
    if (group.length) turnFrame = requestAnimationFrame(frame);
  }
  function tabs(old, dest) {
    const el = dest.el,
      previous = old.el,
      axis = ["home", "products", "orders", "account"];
    const dir = Math.sign(axis.indexOf(old.tab) - axis.indexOf(dest.tab)) || 1;
    let dur = (api.jade ? 216 : 174) * api.rate;
    const src = read(el),
      interrupted = !!src || !!read(previous);
    if (src) stats.turns++;
    if (previous !== el && previous?.isConnected) {
      const from = read(previous) || { pos: atRest };
      move(
        previous,
        from,
        [0, -dir * (api.jade ? 8 : 11), -3, 0.995],
        dur * 0.61,
        true,
      );
    }
    for (const p of panels.keys()) if (!p.isConnected) retire(p);
    move(
      el,
      src || {
        pos: [0.055, dir * (api.jade ? 11 : 13), api.jade ? 6 : 5, 0.996],
      },
      atRest,
      dur * (src?.pos[0] > 0.65 ? 0.74 : 1),
    );
    if (interrupted) guardTurn();
  }
  // A second change of section inherits the displayed frame and velocity.
  // Never drive a page, a parked pane, or a gesture-owned overlay twice.
  function inner(el, type, duration) {
    if (!el?.isConnected || !el.animate || pref.matches || here?.reduced ||
        el.closest("[data-testid=sales-parked],[aria-hidden=true]")) return;
    const back = /back/i.test(type), rise = /rise/i.test(type);
    const dx = rise ? 0 : (back ? 1 : -1) * (/slide/i.test(type) ? 18 : 7);
    const dy = rise ? 16 : back ? -5 : 10;
    const prev = read(el);
    const ms = clamp(duration * (api.jade ? 0.985 : 0.88), 98, api.jade ? 245 : 203);
    move(el, prev || {pos:[0.36, dx, dy, 0.996]}, atRest, ms);
  }
  function attach(obj, anim, p0, to, ms, speed = 0) {
    if (!obj) return;
    stats.shared++;
    const o = (share = { obj, anim, to, raf: 0, p: p0, route: here.key, ms });
    // The opening gives the label a head start. On the way back the title
    // must clear intervening cards before they become legible. Keep endpoints
    // exact, even on a retarget, and let touch velocity override the preset.
    const k = speed ? clamp(2 - speed, -0.45, 2.45)
      : to === 0 ? (api.jade ? -0.84 : -0.97) : api.jade ? 0.55 : 0.11;
    const curve = (t) => 1 - (1 - t) * (1 - t) * (1 + k * t);
    if (obj.frames?.(anim, ms, p0, to, curve)) {
      Object.defineProperty(o, "p", {
        get: () => p0 + (to - p0) * curve(clamp((anim.currentTime || 0) / ms)),
      });
      return;
    }
    function paint() {
      if (share !== o) return;
      const t = clamp((anim.currentTime || 0) / ms);
      o.p = p0 + (to - p0) * curve(t);
      obj.paint(o.p);
      if (t < 1) o.raf = requestAnimationFrame(paint);
    }
    paint();
  }
  function commit(state) {
    const { tab, view, layers, jade, mode, dir } = state,
      depth = layers.length,
      top = layers.at(-1),
      key =
        tab +
        (tab === "products" ? "/" + view : "") +
        layers.map((x) => "/" + x.k + ":" + (x.id || x.orderId || x.view || x.room || x.details || "")).join("");
    const old = here;
    if (old && old.privateAmounts !== state.privateAmounts) {
      clear();
      tap = null;
      paths.length = 0;
    }
    api.jade = jade;
    if (!old || old.jade !== jade)
      document.body.toggleAttribute("data-room9", !jade);
    if (
      old &&
      old.key === key &&
      old.own === state.own &&
      old.reduced === state.reduced &&
      old.el?.isConnected &&
      old.jade === jade
    ) {
      const change = old.blocked !== state.blocked;
      Object.assign(old, state);
      if (change) handle();
      return;
    }
    const el = $(depth ? layerQ : activeQ);
    here = { ...state, key, depth, el };
    if (!state.own || state.system || old?.jade !== jade || state.reduced) {
      paths.length = 0;
      tap = null;
    }
    if (
      !old ||
      old.jade !== jade ||
      state.system ||
      old.key === key ||
      !el ||
      !api.enabled ||
      !state.own ||
      (!old.own && old.depth > 0)
    ) {
      clear();
      handle();
      return;
    }
    try {
      stats.trips++;
      const prev = read(old.el),
        pLast = share?.p,
        lastObj = share?.obj;
      release();
      if (drag) dropDrag();
      if (!old.depth && !depth) {
        takeLead(null);
        tap = null;
        handle();
        tabs(old, here);
        return;
      }
      const returning =
        depth < old.depth || (dir === "back" && depth === old.depth);
      const path = returning ? paths[old.depth] : null;
      // The committed item can arrive well after the tap on busy devices.
      // Keep the measured source only for the same selected product and source route.
      const itemKey =
        top?.k === "product" && top.id != null ? "shop-card-" + top.id : null;
      const exactCard =
        itemKey &&
        tap?.kind === "product" &&
        tap.id === itemKey &&
        tap.route101 === old.key &&
        depth > old.depth;
      const candidate =
        tap?.kind === "product" && itemKey
          ? exactCard
            ? tap
            : null
          : now() - tapAt < 1200
            ? tap
            : null;
      let desc = returning
        ? path?.from === key
          ? path.desc
          : null
        : candidate?.route101 === old.key
          ? candidate
          : null;
      const again = !!(
        pLast != null &&
        !returning &&
        lastObj?.closing &&
        desc &&
        lastObj?.origin?.kind === desc.kind &&
        lastObj?.origin?.id === desc.id &&
        lastObj.origin.label === desc.label
      );
      takeLead(returning ? null : desc);
      if (again && lastObj.origin.n?.isConnected) desc = lastObj.origin;
      if (depth > old.depth)
        paths[depth] = { desc, from: old.key, parent: old.el };
      paths.length = depth + 1;
      tap = null;
      const carried = backStart;
      backStart = null;
      carried?.track?.cancel();
      if (carried?.behind) {
        carried.behind.a.cancel();
        unpark(carried.behind.el);
      }
      carried?.obj?.dispose();
      const current = read(el);
      for (const p of panels.keys())
        if (p === old.el || p === el || !el.contains(p)) retire(p);
      const lifting = desc && !returning && !again && !old.depth && old.el?.isConnected &&
        old.el !== el && old.el.dataset.testid === "sales-parked";
      // Batch visibility and geometry so a newly parked source is never laid out twice.
      if (lifting) old.el.setAttribute("data-nc-leaving", "");
      // Measure before prepare inserts the shared artwork and hides its endpoints.
      const swipeEdge = edgeStyle();
      let obj = desc && hero?.prepare(desc, el, returning);
      if (lifting && !obj) unpark(old.el);
      handle(swipeEdge);
      const p0 = returning
        ? (carried?.openness ?? pLast ?? 1)
        : again
          ? pLast
          : 0;
      const settle = carried ? clamp(1 - carried.vel * 0.145, 0.66, 1.08) : 1;
      const ms =
        settle *
        (obj || (returning && desc?.detail) ? (jade ? 318 : 268) : jade ? 241 : 197) *
        api.rate *
        (returning
          ? Math.max(0.45, Math.sqrt(p0))
          : again
            ? Math.max(0.42, Math.sqrt(1 - p0))
            : 1);
      let start = returning
        ? [0.24, 2, -10, 0.991]
        : [0.12, -2, jade ? 27 : 23, 0.987];
      if (mode === "slide")
        start = returning ? [0.45, -17, 0, 1] : [0.26, 21, 0, 1];
      else if (mode === "expand") start = [0.24, 0, returning ? -8 : 11, 0.971];
      if (carried)
        start = carried.under || [
          1 - 0.51 * p0,
          -6 * p0,
          -10 * p0,
          1 - 0.009 * p0,
        ];
      if (again)
        start = [
          clamp(1 - (prev?.pos[0] ?? 1), 0.12, 1),
          0,
          13 * (1 - p0),
          1 - 0.013 * (1 - p0),
        ];
      if (returning && prev && !carried)
        start = [
          Math.max(start[0], 1 - prev.pos[0]),
          0,
          -7 * prev.pos[0],
          0.997,
        ];
      const a = !!obj && !returning && !again;
      const clearLanding =
        !!obj &&
        returning &&
        !carried &&
        (desc?.kind === "order" || desc?.kind === "action") &&
        depth === 0 &&
        p0 > 0.96;
      if (clearLanding) start[0] = 0.12;
      // Keep the real card alive for the first part of the lift. The incoming
      // label and art are the only copies that move. No screenshot or hit target.
      if (
        a &&
        old.depth === 0 &&
        old.el?.isConnected &&
        old.el !== el &&
        old.el.dataset.testid === "sales-parked"
      ) {
        const from =
          prev ||
          (desc.lead101 ? { pos: [1, 0, desc.lead101, 1] } : { pos: atRest });
        move(old.el, from, [0, 0, -6, 0.985], ms * 0.42, true);
      }
      const anim = move(
        el,
        current && el !== old.el
          ? current
          : {
              pos: start,
              vel: a ? [0.57 / ms, 3 / ms, -43 / ms, 0.018 / ms] : null,
            },
        atRest,
        ms,
        false,
        !current && (clearLanding ? "return" : a),
      );
      attach(
        obj,
        anim,
        p0,
        returning ? 0 : 1,
        ms,
        carried
          ? Math.max(
              0.15,
              (carried.vel * ms) / (carried.width * Math.max(p0, 0.1)),
            )
          : 0,
      );
      if (!obj && desc && hero) {
        requestAnimationFrame(() => {
          if (share || panels.get(el)?.anim !== anim || here?.el !== el) return;
          // A freshly materialised virtual list can supply the row after layout.
          const ms0 = anim.currentTime;
          anim.currentTime = ms;
          try {
            obj = hero.prepare(desc, el, returning);
          } finally {
            anim.currentTime = ms0;
          }
          if (obj) attach(obj, anim, p0, returning ? 0 : 1, ms);
        });
      }
      accent(el, ms, !!obj);
    } catch (e) {
      stats.unsupported++;
      if (old.el) unpark(old.el);
      clear();
      console.warn("NC motion guard", e.message);
    }
  }
  function cue(el, frames, duration, curve = "cubic-bezier(.2,.72,.24,1)") {
    if (!el || !api.enabled) return;
    const prev = actions.get(el);
    if (prev) prev.cancel();
    const a = el.animate(frames, { duration, easing: curve });
    actions.set(el, a);
    a.onfinish = () => {
      if (actions.get(el) === a) actions.delete(el);
    };
  }
  function accent(el, ms, shared) {
    const title = $("[data-testid=shell-title]");
    if (!shared && title)
      cue(
        title,
        [
          { translate: "0 5px", opacity: 0.68 },
          { translate: "0 0", opacity: 1 },
        ],
        ms * 0.84,
      );
    const money = $(
      "[data-testid=statement-balance],[data-testid=profit-total],[data-testid=action-total],[data-testid=price-card],[data-testid=reward-amount],[data-testid=voucher-amount],[data-testid=product-saved-price],[data-testid=figure-share]",
      el,
    );
    if (money)
      cue(
        money,
        [{ scale: ".977" }, { scale: "1.009", offset: 0.7 }, { scale: "1" }],
        ms,
      );
    const act = $(
      "[data-testid=primary-task-action],[data-testid=price-apply],[data-testid=action-summary],[data-testid=price-keep],[data-testid=door-confirm-message],[data-testid=ads-submit],[data-testid^=pricing-action-]",
      el,
    );
    if (act && act !== money)
      cue(
        act,
        [
          { translate: "0 6px", opacity: 0.72 },
          { translate: "0 0", opacity: 1 },
        ],
        ms * 1.07,
      );
  }
  const pressing = new WeakMap();
  let press = null;
  function lift() {
    if (!press) return;
    const { b, a } = press;
    press = null;
    if (b.isConnected && api.enabled) {
      if ((a.currentTime || 0) < 30)
        a.effect.updateTiming({
          direction: "alternate",
          iterations: 2,
          fill: "none",
        });
      else a.reverse();
      a.onfinish = () => a.cancel();
    } else a.cancel();
  }
  function feedback(b) {
    if (!b.isConnected || b.ariaDisabled === "true" || b.disabled) return;
    const tab =
      b.matches("[role=tab]") || b.closest("[data-testid=bottom-navigation]");
    pressing.get(b)?.cancel();
    const a = b.animate(
      tab
        ? [{ scale: ".983" }, { scale: api.jade ? ".942" : ".918" }]
        : [{ opacity: 0.975 }, { opacity: 0.883 }],
      {
        fill: "both",
        duration: api.jade ? 81 : 64,
        easing: "cubic-bezier(.15,.72,.24,1)",
      },
    );
    pressing.set(b, a);
    press = { b, a };
  }
  for (const ev of ["pointerup", "pointercancel"])
    listen(
      document,
      ev,
      (e) => {
        if (e.isPrimary) lift();
        if (e.isPrimary && e.type === "pointercancel") tap = null;
      },
      { capture: true, passive: true },
    );
  listen(window, "blur", lift);
  listen(document, "visibilitychange", () => {
    if (document.hidden) {
      clear();
      tap = null;
    }
  });
  const skip =
    "input,textarea,[role=slider],[data-testid=portal-logo],[data-testid=supervisor-team-entry],[data-testid^=pricing-plan-]";
  listen(
    document,
    "pointerdown",
    (e) => {
      if (!e.isPrimary) return;
      takeLead(null);
      tap = null;
      if (e.isPrimary) lift();
      if (
        !api.enabled ||
        here?.blocked ||
        !e.isPrimary ||
        e.button > 0 ||
        !e.target.closest("#root") ||
        e.target.closest(skip)
      )
        return;
      const b = e.target.closest(
        '[role=button],[role=tab],[role=radio],button,[tabindex="0"]',
      );
      if (!b) return;
      if (
        b.closest(
          ".nct103,[data-testid=stage-track],[data-testid=shop-heart],[data-testid=shop-add],[role=switch],input,textarea",
        )
      )
        return;
      if(!b.matches('[role=tab],[role=radio],[data-testid=customer-pricing],[data-testid=team-new-reward],[data-testid=team-invite]')) feedback(b);
      if (
        !b.closest("[data-testid=bottom-navigation],[data-testid=shell-header]")
      ) {
        tapAt = now();
        tap = hero?.capture(e.target);
        if (tap) tap.route101 = here?.key;
      }
      const icon = $('svg:not([width="100%"])', b) || $("img", b);
      if (!icon || icon.closest("[data-testid=product-name]")) return;
      const tag = b.dataset.testid || b.ariaLabel || "";
      const kind = /cart|bag|سلة|إضافة|زيادة/.test(tag)
        ? 1
        : /orders|طلب|رجوع|back/.test(tag)
          ? 2
          : /home|رئيس|account|حساب/.test(tag)
            ? 3
            : 0;
      const shift = kind === 2 ? "3px 0" : kind === 1 ? "0 -3px" : "0 -1px";
      const angle =
        kind === 3
          ? api.jade
            ? "3deg"
            : "6deg"
          : kind === 1
            ? "-5deg"
            : kind === 2
              ? "2deg"
              : "0deg";
      cue(
        icon,
        [
          { scale: ".974", translate: "0 0", rotate: "0deg" },
          {
            scale: api.jade ? ".946" : ".906",
            offset: 0.18,
            translate: "0 1px",
            rotate: "0deg",
          },
          {
            scale: api.jade ? "1.028" : "1.062",
            offset: 0.58,
            translate: shift,
            rotate: angle,
          },
          { scale: ".996", offset: 0.86, translate: "0 0", rotate: "0deg" },
          { scale: "1", translate: "0 0", rotate: "0deg" },
        ],
        (api.jade ? 310 : 238) * api.rate,
      );
    },
    { passive: true, capture: true },
  );
  function dropDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.track) d.track.cancel();
    if (d.behind) {
      d.behind.a.cancel();
      unpark(d.behind.el);
    }
    d.obj?.dispose();
    if (edge.hasPointerCapture(d.id)) edge.releasePointerCapture(d.id);
  }
  edge.onpointerdown = (e) => {
    if (
      !e.isPrimary ||
      !here?.depth ||
      !api.enabled ||
      drag ||
      here.blocked ||
      document.querySelector(
        "[aria-modal=true],[role=dialog]:not([aria-hidden=true])",
      )
    )
      return;
    const el = here.el;
    if (!el?.isConnected) return;
    edge.setPointerCapture(e.pointerId);
    drag = {
      el,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      last: e.clientX,
      t: e.timeStamp,
      v: 0,
      pos: null,
      width: el.clientWidth || innerWidth,
    };
  };
  edge.onpointermove = (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    let dx = d.x - e.clientX,
      dy = d.y - e.clientY;
    if (!d.pos) {
      if (Math.abs(dy) > 7 && Math.abs(dy) > dx) {
        dropDrag();
        return;
      }
      if (dx < 4) return;
      const p = read(d.el);
      d.base = p?.pos || atRest;
      d.start = share?.p ?? 1;
      release();
      retire(d.el);
      const desc = paths[here.depth]?.desc;
      if (desc?.detail) {
        try {
          d.obj = hero.prepare(desc, d.el, false);
        } catch {
          stats.unsupported++;
        }
      }
      d.to = [
        d.base[0] * 0.38,
        d.base[1] - d.width * 0.21,
        d.base[2] + 54,
        d.base[3] - 0.045,
      ];
      d.track = d.el.animate(
        [d.base, d.to].map((pos) => ({
          opacity: pos[0],
          transform: transform(pos),
        })),
        { duration: 1000, fill: "both" },
      );
      d.track.pause();
      const under = paths[here.depth]?.parent;
      if (
        here.depth === 1 &&
        under?.isConnected &&
        under.dataset.testid === "sales-parked"
      ) {
        retire(under);
        under.setAttribute("data-nc-leaving", "");
        under.inert = true;
        const a = under.animate(
          [
            { opacity: 0, transform: transform([0, -6, -10, 0.983]) },
            { opacity: 1, transform: transform(atRest) },
          ],
          { duration: 1000, fill: "both" },
        );
        a.pause();
        a.currentTime = 0;
        d.behind = { el: under, a };
      }
      stats.drag++;
    }
    const dt = e.timeStamp - d.t;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / 32);
      d.v = d.v * (1 - k) + clamp((d.last - e.clientX) / dt, -3, 3) * k;
      d.last = e.clientX;
      d.t = e.timeStamp;
    }
    const q = (d.q = clamp(dx / (d.width * 0.87)));
    d.pos = [
      d.base[0] * (1 - 0.62 * q),
      d.base[1] - q * d.width * 0.21,
      d.base[2] + q * 54,
      d.base[3] - 0.045 * q,
    ];
    d.track.currentTime = q * 1000;
    if (d.behind) {
      const z = clamp((q - 0.1) / 0.9),
        u = z * z * (3 - 2 * z);
      d.behind.a.currentTime = u * 1000;
      d.under = [u, -6 * (1 - u), -10 * (1 - u), 1 - 0.017 * (1 - u)];
    }
    d.obj?.paint(d.start * (1 - q));
  };
  function end(e) {
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.pos) {
      dropDrag();
      return;
    }
    const vel = d.v * Math.exp(-Math.max(0, e.timeStamp - d.t - 22) / 60);
    const done =
      e.type === "pointerup" &&
      vel > -0.32 &&
      d.q > 0.045 &&
      d.q + (vel * 124) / d.width > 0.34;
    const obj = d.obj;
    d.obj = null;
    const p = d.start * (1 - d.q),
      track = d.track,
      behind = d.behind;
    d.track = d.behind = null;
    dropDrag();
    function spring() {
      track?.cancel();
      const ms =
        (api.jade ? 237 : 192) *
        api.rate *
        clamp(0.65 + 0.45 * Math.sqrt(1 - p) + vel * 0.085, 0.54, 1.18);
      if (behind) {
        behind.a.cancel();
        unpark(behind.el);
        if (behind.el.isConnected)
          move(
            behind.el,
            { pos: d.under },
            [0, -6, -10, 0.983],
            ms * 0.86,
            true,
          );
      }
      const bounce = move(
        d.el,
        {
          pos: d.pos,
          vel: [
            (-0.62 * vel) / d.width,
            -0.21 * vel,
            (54 * vel) / d.width,
            (-0.045 * vel) / d.width,
          ],
        },
        atRest,
        ms,
      );
      if (obj)
        attach(
          obj,
          bounce,
          p,
          1,
          ms,
          clamp(
            (-vel * ms) / (d.width * 0.87 * Math.max(1 - p, 0.1)),
            0.12,
            2.8,
          ),
        );
    }
    if (done) {
      const token = (backStart = {
        openness: p,
        obj,
        track,
        vel,
        width: d.width * 0.87,
        behind,
        under: d.under,
      });
      here.back();
      setTimeout(() => {
        if (token === backStart) {
          backStart = null;
          track?.cancel();
          if (here.el === d.el) spring();
          else {
            obj?.dispose();
            if (behind) {
              behind.a.cancel();
              unpark(behind.el);
            }
          }
        }
      }, 125);
    } else {
      stats.cancel++;
      spring();
    }
  }
  edge.onpointerup = edge.onpointercancel = edge.onlostpointercapture = end;
  listen(window, "resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      clear();
      handle();
    }, 100);
  });

  return {
    commit,
    anticipate,
    inner,
    destroy() {
      controller.abort();
      clearTimeout(timer);
      clear();
      here = null;
      tap = null;
      paths.length = 0;
      css.remove();
      edge.remove();
      document.body.removeAttribute("data-room9");
    },
  };
}
