import { flight as transfer } from "./teamFlight.web";
// Geometry of the three branches is calculated from the actual landing space.
// Only bundled icon URLs go into this static template. No account data is HTML.
export function mountCompass(root, initial, marks, jade) {
  const $ = (s) => root.querySelector(s),
    names = ["requests", "members", "finance"],
    titles = ["الانضمام", "المسوّقات", "المالية"],
    labels = ["طلبات الانضمام", "المسوّقات", "مالية الفريق"],
    art = ["useradd", "people", "wallet"],
    reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const tint = jade ? "#ffcd6d" : "#5ce9b8";
  let opts = initial,
    destroyed = false,
    active = false,
    hover = -1,
    mx = 0,
    my = 0,
    hand = null,
    busy = false,
    endTimer = 0,
    holdTimer = 0,
    holdAt = 0,
    expandedAt = 0,
    closeAt = 0,
    glintAt = -1e4,
    chosen = -1,
    run = 0,
    last = 0,
    geo,
    stamp = "",
    ring = 0,
    kb = false;
  const pressMs = jade ? 330 : 295;
  const media = () => opts.quiet || reduce.matches;
  const rate = () => 1;
  const clamp = (a, b, c) => Math.max(a, Math.min(c, b));
  const goldLeaf =
    '<path d="M1 14C0 3 6 1 17 1c-1 9-5 15-16 13Z" fill="currentColor"/><path d="M.8 15 13 4" stroke="#387b4c" stroke-width="1" opacity=".8"/>';
  const leaf =
    '<svg aria-hidden="true" viewBox="0 0 18 16">' + goldLeaf + "</svg>";
  const img = (k, cls = "") =>
    '<img alt="" aria-hidden="true" class="' +
    cls +
    '" draggable="false" src="' +
    marks[k].replace(/["&<>]/g, (ch) => "&#" + ch.charCodeAt(0) + ";") +
    '">';
  const beam = (i) =>
    '<g class="tm103-wire"><path class="tw103-back"/><path class="tw103-line" pathLength="1"/><path class="tw103-fire" pathLength="1"/><g class="tm103-leaves"><path d="M0 0 Q-13 -2 -12 -14 Q-1 -12 0 0" fill="#c6e7ad"/><path d="M0 0 Q2 -10 12 -11 Q9 -1 0 0" fill="#ffda87"/></g></g>';
  const glyph = (i) =>
    '<span class="part104 p' +
    i +
    '">' +
    img(art[i], "glyph104-body") +
    img(art[i], "glyph104-a") +
    (i === 0 ? "" : img(art[i], "glyph104-b")) +
    (i === 2 ? '<i class="glow104"></i>' : "") +
    "</span>";
  const card = (k, i) =>
    '<button type="button" role="button" class="tm103-option" data-k="' +
    i +
    '" aria-label="' +
    labels[i] +
    '" tabindex="-1"><span class="tm103-surface"><span class="tm103-mark">' +
    glyph(i) +
    "</span><b>" +
    titles[i] +
    "</b></span></button>";
  root.innerHTML =
    '<button type="button" role="button" class="tm103-shade" tabindex="-1" aria-label="إغلاق الاختصارات" aria-hidden="true"></button>' +
    '<div class="tm103-fan" aria-hidden="true"><div class="tm103-wash"></div><svg aria-hidden="true" class="tm103-wires" width="100%" height="100%">' +
    names.map(beam).join("") +
    '<path class="tw103-string"/><circle class="tw103-bead" r="3.3"/></svg>' +
    '<div class="tm103-follow"><i></i><i></i></div>' +
    '<div role="group" aria-label="اختصارات فريقي">' +
    names.map(card).join("") +
    "</div>" +
    '<div class="tm103-hint" aria-hidden="true"></div></div>' +
    '<button type="button" class="tm103-hub" data-testid="supervisor-team-entry" aria-expanded="false" aria-haspopup="true" aria-keyshortcuts="ArrowUp">' +
    '<span class="pressure104" aria-hidden="true"></span><span class="tm103-disc"><span class="tm103-cameo"><span class="tm103-botany"></span><i class="contact104"></i>' +
    img("people", "tm103-people") +
    '<i class="tm103-sheen"></i></span>' +
    '<span class="tm103-sprigs">' +
    leaf +
    leaf +
    '</span><span class="tm103-pending"></span></span>' +
    '<svg class="tm103-gauge" aria-hidden="true" viewBox="0 0 80 80"><circle cx="40" cy="40" r="35.6" stroke="#749972" opacity=".38"/><circle class="tm103-progress" transform="rotate(-90 40 40)" cx="40" cy="40" r="35.6" pathLength="100" stroke="' +
    tint +
    '"/><g class="tm103-tick"><circle cx="40" cy="4.4" r="3.6" fill="#fff"/><circle cx="40" cy="4.4" r="2.2" fill="#ffbd50"/></g></svg>' +
    '<span class="tm103-word">فريقي</span></button>';
  const hub = $(".tm103-hub"),
    shade = $(".tm103-shade"),
    disc = $(".tm103-disc"),
    counter = $(".tm103-pending"),
    gauge = $(".tm103-gauge"),
    progress = $(".tm103-progress"),
    tick = $(".tm103-tick"),
    caption = $(".tm103-word"),
    wash = $(".tm103-wash"),
    fan = $(".tm103-fan"),
    hint = $(".tm103-hint"),
    line = $(".tw103-string"),
    bead = $(".tw103-bead"),
    aura = $(".tm103-follow"),
    buttons = [...root.querySelectorAll(".tm103-option")],
    icons = buttons.map((b) => b.querySelector(".part104")),
    rings = $(".pressure104"),
    shineSpot = $(".contact104"),
    hubLeaves = [...root.querySelectorAll(".tm103-sprigs svg")],
    units = icons.map((icon) => [...icon.children]),
    stems = [...root.querySelectorAll(".tm103-wire")].map((e) => [
      ...e.children,
    ]);
  const spring = (x = 0) => ({ x, v: 0 }),
    arms = names.map(() => spring()),
    lights = names.map(() => spring()),
    trim = spring(),
    press = spring(),
    shine = spring(),
    tx = spring(),
    ty = spring();
  let dirty = false,
    contactX = 0,
    contactY = 0,
    reclaim = false;
  const magnets = names.map(() => [spring(), spring()]),
    boot = spring(),
    bloom = spring();
  const seal = spring(),
    curves = [],
    dragX = spring(),
    dragY = spring();
  const curve = (x, y, n, m, arc, t) => {
    const a = n - x,
      b = m - y,
      q = 2 * t * (1 - t) * arc;
    return [x + t * a - b * q, y + t * b + a * q];
  };
  function contact(cx = 0, cy = 0) {
    contactX = clamp(-1, cx, 1);
    contactY = clamp(-1, cy, 1);
    shineSpot.style.background =
      "radial-gradient(circle at " +
      (50 + contactX * 36) +
      "% " +
      (50 + contactY * 36) +
      "%,#fff 0%,var(--spark) 22%,transparent 65%)";
  }
  function articulate(i, on, f, t, a) {
    const u = units[i],
      icon = icons[i];
    icon.style.transform =
      "translate3d(0," +
      (-1.3 * on + 5 * (1 - a)) +
      "px,0) rotate(" +
      (i === 0 ? -10 : i === 1 ? 6 : 11) * t +
      "deg) scale(" +
      (1 + 0.047 * on) +
      ")";
    if (i === 0) {
      u[0].style.transform =
        "translateX(" + -2 * on + "%) rotate(" + -4 * on + "deg)";
      u[1].style.transform =
        "translate(" +
        (5 * on + 5 * f) +
        "%," +
        (-8 * on - 7 * f) +
        "%) rotate(" +
        (-90 * on - 6 * f) +
        "deg) scale(" +
        (1 + 0.085 * on + 0.12 * f) +
        ")";
    } else if (i === 1) {
      u[0].style.transform =
        "translateY(" +
        (-4 * on - 2 * f) +
        "%) scale(" +
        (1 + 0.063 * on) +
        ")";
      u[1].style.transform =
        "translate(" +
        (5 * on - 5 * f) +
        "%," +
        (2 * on - 3 * f) +
        "%) rotate(" +
        7 * on +
        "deg)";
      u[2].style.transform =
        "translate(" +
        (-5 * on + 5 * f) +
        "%," +
        (2 * on - 4 * f) +
        "%) rotate(" +
        -7 * on +
        "deg)";
    } else {
      u[0].style.transform = "translateY(" + 3 * on + "%)";
      u[1].style.transform =
        "translateY(" +
        (-8 * on - 6 * f) +
        "%) scaleX(" +
        (1 - 0.28 * f) +
        ") rotate(" +
        7 * f +
        "deg)";
      u[2].style.transform =
        "translate(" +
        6 * on +
        "%," +
        2 * on +
        "%) rotate(" +
        (13 * on + 8 * f) +
        "deg)";
      u[3].style.opacity = (0.54 * f).toFixed(3);
      u[3].style.transform =
        "translateX(" + (on * 2 - 1) * 65 + "%) rotate(18deg)";
    }
  }
  function to(s, v, w, dt) {
    if (media() || (Math.abs(s.x - v) < 0.00075 && Math.abs(s.v) < 0.021)) {
      s.x = v;
      s.v = 0;
      return v;
    }
    let l = s.x - v,
      a = s.v + w * l,
      b = Math.exp(-w * dt);
    s.v = (s.v - a * w * dt) * b;
    s.x = v + (l + a * dt) * b;
    dirty = true;
    return s.x;
  }
  function show(el, b) {
    // Hidden absolute overlays still extend WebKit's scroll area while the
    // screen slides away. Remove the box once the closing motion finishes.
    if (el.hidden === b) el.hidden = !b;
    el.style.visibility = b ? "visible" : "hidden";
  }
  function setHubLabel() {
    const n = opts.pending || 0;
    hub.setAttribute(
      "aria-label",
      active
        ? "إغلاق اختصارات فريقي"
        : (n ? "فريقي، " + n + " طلب انضمام" : "فريقي") +
            "، ضغطة مطوّلة للاختصارات",
    );
    counter.hidden = !n;
    counter.textContent = n > 99 ? "99+" : String(n);
  }
  function layout(force = false) {
    if (destroyed) return;
    let { x, y, sign } = opts.layout;
    let bounds = root.getBoundingClientRect(),
      W = bounds.width,
      H = bounds.height;
    if (!W || !H) return;
    const head = opts.free && !opts.rowFlow && y < 87,
      row = opts.free && !head,
      corner = !opts.free;
    let key = [x, y, W, H, sign, opts.free].join(":");
    if (!force && key === stamp) return;
    stamp = key;
    // Mobile innerWidth can already include a transitioning layer's overflow.
    // Size the dismiss target to the layout viewport, even during that frame.
    shade.style.width = document.documentElement.clientWidth + "px";
    shade.style.height = document.documentElement.clientHeight + "px";
    shade.style.inset = -bounds.top + "px auto auto " + -bounds.left + "px";
    // After scrolling, the first arrow key rebases the shortcut to its visible
    // position. Its focused option can follow that change without re-hit-testing.
    if (active && !kb && geo && Math.hypot(x - geo.x, y - geo.y) > 24) hide(true);
    let size = head ? 44 : corner ? 65 : clamp(48, W * 0.145, 57);
    root.classList.toggle("tm103-header", head);
    root.classList.toggle("tm103-corner", corner);
    root.classList.toggle("tm103-inrow", row);
    root.style.setProperty("--diam", size + "px");
    root.style.setProperty("--hx", x + "px");
    root.style.setProperty("--hy", y + "px");
    const up = y >= H * 0.5 ? -1 : 1,
      avail = up < 0 ? y : H - y;
    const pad = 10,
      span = clamp(54, (W - 28) / 3, 112),
      bw = Math.floor(Math.min(corner ? 94 : 100, span - 8)),
      bh = Math.round(
        clamp(66, Math.min(92, bw * 0.89), Math.max(66, (avail - 24) / 2)),
      );
    let far = Math.min(avail - bh / 2 - 12, 156),
      mid = Math.min(far - 17, 102);
    const min = bw / 2 + pad,
      max = W - min;
    let coords;
    if (corner) {
      const f = sign > 0 ? 1 : -1;
      const z = Math.min(174, avail - bh / 2 - 13, f > 0 ? max - x : x - min),
        inset = 12;
      // Sector around the thumb: near-vertical, diagonal, near-horizontal.
      const a = clamp(min, x + f * inset, max),
        m = clamp(min, x + f * z * 0.735, max);
      coords = [
        [a, y + up * z],
        [m, y + up * z * 0.69],
        [x + f * z, y + up * inset],
      ];
    } else if (head) {
      let cx = clamp(min + span, x, max - span);
      coords = [
        [cx + span, y + up * 85],
        [cx, y + up * 137],
        [cx - span, y + up * 85],
      ];
      if (x > W * 0.68 || x < W * 0.32) {
        let d = x > W / 2 ? -1 : 1;
        let a = clamp(min, x, max),
          c = clamp(min, a + d * span, max);
        coords = [
          [a, y + up * 121],
          [c, y + up * 104],
          [clamp(min, c + d * span, max), y + up * 67],
        ];
      }
    } else {
      let cx = clamp(min + span, x, max - span);
      coords = [
        [cx + span, y + up * mid],
        [cx, y + up * far],
        [cx - span, y + up * mid],
      ];
    }
    coords = coords.map(([a, b]) => [
      clamp(min, a, max),
      clamp(bh / 2 + 8, b, H - bh / 2 - 8),
    ]);
    geo = { x, y, W, H, size, coords, up, bw, bh, corner, row, head };
    root.style.setProperty("--bw", bw + "px");
    root.style.setProperty("--bh", bh + "px");
    root.style.setProperty(
      "--tmbrush",
      Math.round(Math.min(bh * 0.542, bw * 0.53)) + "px",
    );
    root.style.setProperty(
      "--tmfont",
      (bw < 77 ? 11.8 : bw < 86 ? 12.5 : 14) + "px",
    );
    const first = coords[1];
    wash.style.setProperty("--wash-x", (x + first[0]) / 2 + "px");
    wash.style.setProperty("--wash-y", (y + first[1]) / 2 + "px");
    // Keep the layout box on screen before and after the springs run.
    // A transform alone leaves the untransformed width in the scroll range.
    const hintWidth = Math.min(322, W);
    hint.style.left =
      clamp(0, (corner ? W / 2 : x) - hintWidth / 2, W - hintWidth) + "px";
    const hy =
      up < 0
        ? Math.min(...coords.map((p) => p[1])) - bh / 2 - 42
        : Math.max(...coords.map((p) => p[1])) + bh / 2 + 41;
    hint.style.top = hy + "px";
    hint.hidden = hy < 17 || hy > H - 17 || H < 370;
    if (!active) {
      tx.x = x;
      ty.x = y;
    }
    for (let i = 0; i < 3; i++) {
      const [ex, ey] = coords[i],
        vx = ex - x,
        vy = ey - y;
      const l = stems[i];
      const bow = corner
        ? [0.07, 0.15, 0.13][i] * (sign < 0 ? 1 : -1) * -up
        : (1 - i) * up * 0.235;
      curves[i] = bow;
      const path =
        "M" +
        x +
        " " +
        y +
        " Q" +
        (x + vx * 0.5 - vy * bow) +
        " " +
        (y + vy * 0.5 + vx * bow) +
        " " +
        ex +
        " " +
        ey;
      l.slice(0, 3).forEach((n) => n.setAttribute("d", path));
      const pt = curve(x, y, ex, ey, bow, 0.435);
      l[3].setAttribute(
        "transform",
        "translate(" +
          pt[0] +
          " " +
          pt[1] +
          ") rotate(" +
          ((Math.atan2(vy, vx) * 180) / Math.PI + 90) +
          ")",
      );
    }
    paint(performance.now(), true);
  }
  function kick() {
    if (!run && !destroyed) {
      last = performance.now();
      run = requestAnimationFrame(paint);
    }
  }
  function paint(now, direct = false) {
    if (!direct) run = 0;
    if (!geo || destroyed) return;
    const reduced = media(),
      slow = rate(),
      dt = clamp(0, (now - last) / 1000, 0.067) / slow;
    last = now;
    dirty = false;
    const { x, y, up, bw, bh, coords, corner } = geo;
    const holding = !!hand && !active && hand.start === -1 && !hand.aborted;
    const held = holding ? clamp(0, (now - holdAt) / pressMs, 1) : 0;
    let age = (now - expandedAt) / slow,
      ret = (now - closeAt) / slow;
    const canceled = !active && chosen < 0,
      closeSpeed = jade ? 26 : 31;
    const a = to(
      trim,
      active ? 1 : 0,
      active ? (jade ? 21 : 26) : canceled ? closeSpeed - 6 : 36,
      dt,
    );
    const p = to(
      press,
      holding ? 1 : 0,
      holding ? 52 : 38,
      Math.min(0.06, dt * slow),
    );
    let pop =
      !reduced && active && age > 0 && age < 360
        ? Math.sin((Math.PI * age) / 360) * Math.exp(-age / 235)
        : 0;
    const recover =
      !reduced && canceled && reclaim && ret > 110 && ret < 430
        ? Math.sin((Math.PI * (ret - 110)) / 320) * Math.exp(-(ret - 110) / 220)
        : 0;
    const sc = reduced
      ? 1
      : 1 -
        0.088 * p -
        0.06 * p * ring +
        0.048 * a +
        (jade ? 0.112 : 0.142) * pop +
        0.121 * recover;
    to(seal, active && hover >= 0 ? 1 : 0, 33, dt);
    const dragTo = hover < 0 ? [x, y] : coords[hover];
    const ox = to(dragX, clamp(-1, (dragTo[0] - x) / 102, 1), 30, dt);
    const oy = to(dragY, clamp(-1, (dragTo[1] - y) / 102, 1), 30, dt);
    disc.style.transform =
      "translate3d(" +
      (reduced ? 0 : contactX * 2 * p + ox * 1.35) +
      "px," +
      (reduced ? 0 : (1 - sc) * 5 + contactY * 2 * p + oy * 1.35) +
      "px,0) scale(" +
      sc +
      ") rotate(" +
      (reduced ? 0 : contactX * 3 * p + ox * 2.7) +
      "deg)";
    shineSpot.style.opacity = 0.76 * p;
    rings.style.opacity = reduced
      ? 0
      : Math.min(1, p * 0.66 + pop * 0.89 + recover * 0.84);
    rings.style.transform =
      "scale(" + (1.02 + 0.27 * ring + 0.21 * pop + 0.11 * recover) + ")";
    const blade = to(bloom, active ? 1 : 0, jade ? 20 : 27, dt);
    if (!reduced)
      hubLeaves.forEach((v, i) => {
        v.style.transform =
          "scaleX(" +
          (i ? -1 : 1) +
          ") rotate(" +
          (11 - 35 * p + 22 * blade + 14 * pop) +
          "deg) scale(" +
          (1 - 0.11 * p + 0.13 * blade) +
          ")";
      });
    if (!active && reclaim && ret < 440 && !reduced) dirty = true;
    const ringOpacity = Math.max(held > 0 ? 1 : 0, a * 0.66, p);
    if (holding) {
      ring = held;
      dirty = true;
    } else if (active) ring = 1;
    gauge.style.opacity = ringOpacity;
    gauge.style.transform = "scale(" + sc * 0.999 + ")";
    progress.style.strokeDashoffset = 100 * (1 - ring);
    tick.setAttribute("transform", "rotate(" + ring * 360 + " 40 40)");
    tick.style.opacity = holding ? "1" : "0";
    shade.style.opacity = Math.max(0.19 * p, 1 * a);
    show(shade, p > 0.001 || holding || active || a > 0.001);
    if (!active && a < 0.002 && !arms.some((s) => s.x > 0.002)) {
      show(fan, false);
      if (dirty && !direct) run = requestAnimationFrame(paint);
      return;
    }
    show(fan, true);
    wash.style.opacity = a;
    hint.style.opacity = Math.max(0, (a - 0.46) * 1.85);
    hint.style.transform =
      "translateY(-50%) translateY(" + -up * 9 * (1 - a) + "px)";
    const h = to(shine, active && hover >= 0 ? 1 : 0, 33, dt);
    let ddx = 0,
      ddy = 0;
    const speed = jade ? 21.7 : 26.3;
    for (let i = 0; i < 3; i++) {
      let mark = lights[i],
        delay = (corner ? i : Math.abs(i - 1)) * (jade ? 36 : 21);
      const retract =
        !active &&
        reclaim &&
        !reduced &&
        ret < (corner ? 2 - i : 1 - Math.abs(i - 1)) * (jade ? 26 : 16);
      if ((active && age < delay) || retract) dirty = true;
      const target = active && (age >= delay || reduced || arms[i].x > 0.015);
      const z = retract
        ? arms[i].x
        : to(
            arms[i],
            target ? 1 : 0,
            target ? speed : chosen >= 0 ? 35 : closeSpeed,
            dt,
          );
      const on = to(mark, active && hover === i ? 1 : 0, jade ? 32 : 38, dt);
      const arm = buttons[i],
        end = coords[i];
      const t = reduced ? 0 : z * (1 - z) * 4;
      const springUp = target && !reduced ? Math.sin(Math.PI * z) * z : 0;
      const walk = reduced ? z : z + (jade ? 0.325 : 0.399) * springUp;
      const [ax, ay] = curve(x, y, end[0], end[1], curves[i], walk);
      const adx = to(magnets[i][0], hover === i ? mx : 0, 38, dt),
        ady = to(magnets[i][1], hover === i ? my : 0, 38, dt);
      if (hover === i) {
        ddx = adx;
        ddy = ady;
      }
      const lift = reduced ? 0 : corner ? 5.8 : 7.7;
      let cx = ax + adx,
        cy = ay + up * lift * on + ady;
      cx = clamp(bw * 0.565 + 3, cx, geo.W - bw * 0.565 - 3);
      const v = 0.285 + 0.715 * z + 0.079 * on + 0.081 * springUp;
      const tilt =
        (corner ? (i - 1) * 10 : (i - 1) * 13) * t + (reduced ? 0 : adx * 0.31);
      arm.style.transform =
        "translate3d(" +
        (cx - bw / 2).toFixed(2) +
        "px," +
        (cy - bh / 2).toFixed(2) +
        "px,0) rotate(" +
        tilt.toFixed(2) +
        "deg) scale(" +
        v.toFixed(4) +
        ")";
      arm.style.opacity =
        !active && chosen === i ? 0 : clamp(0, (z - 0.105) / 0.68, 1);
      arm.style.zIndex = String(hover === i ? 8 : 3 + i);
      const sparkle = clamp(
        0,
        (now - glintAt) / ((jade ? 310 : 255) * slow),
        1,
      );
      const swing = hover === i && !reduced ? Math.sin(sparkle * Math.PI) : 0;
      if (hover === i && sparkle < 1 && !reduced) dirty = true;
      articulate(i, on, swing, t, z);
      const l = stems[i];
      l[0].style.opacity = z * 0.16;
      l[1].style.strokeDashoffset = 1 - z;
      l[1].style.opacity = z * 0.91;
      l[2].style.opacity = on * 0.9;
      l[2].style.strokeDashoffset = 1 - z;
      const petal = clamp(0, (z - 0.31) / 0.53, 1);
      l[3].style.opacity = petal * (0.81 + on * 0.19);
      l[3].firstChild.style.transform =
        "rotate(" +
        ((1 - petal) * 32 + on * 7) +
        "deg) scale(" +
        (0.64 * petal + 0.16 * on) +
        ")";
      l[3].lastChild.style.transform =
        "rotate(" +
        ((1 - petal) * -32 - on * 7) +
        "deg) scale(" +
        (0.63 * petal + 0.21 * on) +
        ")";
    }
    const pos = hover === -1 ? [x, y] : coords[hover];
    const u = to(tx, pos[0] + ddx, jade ? 34 : 41, dt),
      v = to(ty, pos[1] + ddy, jade ? 34 : 41, dt);
    const bow = to(boot, hover === -1 ? 0 : curves[hover], 33, dt);
    const w = u - x,
      k = v - y;
    const path =
      "M" +
      x +
      " " +
      y +
      " Q" +
      (x + w * 0.5 - k * bow) +
      " " +
      (y + k * 0.5 + w * bow) +
      " " +
      u +
      " " +
      v;
    line.setAttribute("d", path);
    line.style.opacity = h * 0.85;
    const fly = reduced
      ? 1
      : clamp(0, (now - glintAt) / ((jade ? 230 : 175) * slow), 1);
    const dot = curve(x, y, u, v, bow, 0.24 + 0.35 * (1 - (1 - fly) ** 3));
    bead.setAttribute("cx", dot[0]);
    bead.setAttribute("cy", dot[1]);
    bead.style.opacity = h;
    aura.style.transform =
      "translate3d(" +
      u.toFixed(2) +
      "px," +
      (v + up * 5).toFixed(2) +
      "px,0) translate(-50%,-50%) scale(" +
      (h * 0.68 + 0.42) +
      ")";
    aura.style.opacity = h * 0.86;
    if ((dirty || pop > 0) && !direct) run = requestAnimationFrame(paint);
  }

  function setHot(i, haptic = true) {
    if (i === hover) return;
    hover = i;
    mx = my = 0;
    glintAt = performance.now();
    if (hand && i >= 0) hand.visited = true;
    root.dataset.hot = i < 0 ? "" : names[i];
    buttons.forEach((b, j) => {
      b.classList.toggle("tm103-on", i === j);
      b.setAttribute("aria-pressed", String(i === j));
    });
    if (i >= 0 && haptic) opts.buzz();
    if (active)
      hint.textContent =
        i < 0
          ? hand
            ? "اسحبي لاختيار القسم"
            : "اختاري قسمًا"
          : hand
            ? "أفلتي هنا لفتح " + labels[i]
            : labels[i];
    kick();
  }
  function toggle(on) {
    hub.setAttribute("aria-expanded", String(on));
    root.classList.toggle("tm103-show", on);
    shade.setAttribute("aria-hidden", String(!on));
    if (on) shade.dataset.testid = "orbit-dismiss";
    else delete shade.dataset.testid;
    fan.setAttribute("aria-hidden", String(!on));
    // Arrow navigation focuses the option in this event, before the first paint.
    if (on && kb) show(fan, true);
    buttons.forEach((b, i) => {
      if (on) b.dataset.testid = "orbit-" + names[i];
      else delete b.dataset.testid;
      b.tabIndex = on ? 0 : -1;
    });
    caption.textContent = on ? "إغلاق" : "فريقي";
    setHubLabel();
    opts.setShown(on);
    opts.onExpand(on);
  }
  function reveal() {
    if (!geo || destroyed || active || hand?.aborted) return;
    clearTimeout(holdTimer);
    reclaim = false;
    chosen = -1;
    active = true;
    expandedAt = performance.now();
    hint.textContent = hand ? "اسحبي لاختيار القسم" : "اختاري قسمًا";
    if (hand) hand.expanded = true;
    toggle(true);
    opts.buzz();
    kick();
  }
  function releaseCapture() {
    clearTimeout(holdTimer);
    if (hand && hand.id >= 0) {
      try {
        if (root.hasPointerCapture(hand.id))
          root.releasePointerCapture(hand.id);
      } catch {}
    }
    hand = null;
  }
  function hide(byKey = false, selected = -1) {
    chosen = selected;
    reclaim = active && selected < 0;
    if (selected >= 0) {
      // Reparent only the visuals of the selected branch. The native route remains live.
      for (const spring of [
        trim,
        ...arms,
        ...lights,
        shine,
        seal,
        dragX,
        dragY,
        boot,
      ]) {
        spring.x = 0;
        spring.v = 0;
      }
      show(fan, false);
      show(shade, false);
    }
    releaseCapture();
    setHot(-1, false);
    const was = active;
    active = false;
    closeAt = performance.now();
    if (was) toggle(false);
    if (byKey && was) hub.focus({ preventScroll: true });
    kb = false;
    kick();
    return !!was;
  }
  function choose(i) {
    if (destroyed || busy) return;
    busy = true;
    if (i >= 0 && hover !== i) setHot(i, false);
    opts.buzz();
    clearTimeout(endTimer);
    endTimer = setTimeout(() => {
      busy = false;
    }, 190);
    const flight =
      i >= 0 &&
      !media() &&
      transfer?.launch(i, buttons[i], hub, art[i], titles[i], names[i]);
    hide(false, flight ? i : -1);
    const result = i < 0 ? opts.open() : opts.open(names[i]);
    if (flight && result?.then)
      result.then(
        (ok) => {
          if (ok === false) transfer?.abort(flight);
        },
        () => transfer?.abort(flight),
      );
  }
  let vx = 0,
    vy = 0,
    px0 = null,
    py0 = null,
    previousTime = 0;
  function hit(px, py, touch) {
    const { coords, bw, bh, x, y } = geo;
    if (Math.hypot(px - x, py - y) < geo.size * 0.66) return -1;
    let nearest = -1,
      dist = Infinity,
      previousDist = Infinity;
    for (let i = 0; i < 3; i++) {
      const ex = px - coords[i][0],
        ey = py - coords[i][1];
      const slack = (touch ? 14 : 7) + (i === hover ? 9 : 0);
      if (Math.abs(ex) > bw / 2 + slack || Math.abs(ey) > bh / 2 + slack + 4)
        continue;
      const d = Math.hypot(ex, ey);
      if (i === hover) previousDist = d;
      if (d < dist) {
        dist = d;
        nearest = i;
      }
    }
    if (hover < 0 || nearest === hover || !isFinite(previousDist))
      return nearest;
    const p = coords[hover],
      n = coords[nearest],
      vx1 = n[0] - p[0],
      vy1 = n[1] - p[1];
    const intent = Math.max(0, (vx * vx1 + vy * vy1) / Math.hypot(vx1, vy1));
    const guard = touch ? clamp(11, 19 - intent * 6, 19) : 9;
    return previousDist - dist > guard ? nearest : hover;
  }
  function track(px, py, touch = true) {
    if (!geo || !active) return;
    const t = performance.now(),
      dt = Math.max(8, t - previousTime);
    if (px0 != null && dt < 130) {
      vx = vx * 0.22 + (0.78 * (px - px0)) / dt;
      vy = vy * 0.22 + (0.78 * (py - py0)) / dt;
    } else vx = vy = 0;
    px0 = px;
    py0 = py;
    previousTime = t;
    const i = hit(px, py, touch);
    setHot(i);
    if (i >= 0 && !media()) {
      mx = clamp(-6, (px - geo.coords[i][0]) * 0.146, 6);
      my = clamp(-5, (py - geo.coords[i][1]) * 0.135, 5);
    }
    kick();
  }
  function grip(e) {
    if (destroyed || busy || !geo || e.button !== 0) return;
    if (e.target === shade) {
      e.preventDefault();
      e.stopPropagation();
      setHot(-1, false);
      if (hand) releaseCapture();
      try {
        root.setPointerCapture(e.pointerId);
      } catch {}
      hand = { id: e.pointerId, dismiss: true };
      return;
    }
    if (!e.isPrimary || (hand && hand.id >= 0)) {
      hide();
      return;
    }

    let entry = e.target.closest(".tm103-hub"),
      item = e.target.closest(".tm103-option");
    if (!entry && !item) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    const b = root.getBoundingClientRect();
    let start = entry ? -1 : +item.dataset.k;
    px0 = py0 = null;
    vx = vy = 0;
    const was = active;
    if (was && entry) setHot(-1, false);
    if (!was && start !== -1) return;
    try {
      root.setPointerCapture(e.pointerId);
    } catch {}
    hand = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      ox: b.left,
      oy: b.top,
      start,
      was,
      expanded: was,
      visited: false,
      far: 0,
    };
    if (start >= 0) {
      setHot(start);
      return;
    }
    if (was) return;
    contact(
      (e.clientX - b.left - geo.x) / (geo.size * 0.5),
      (e.clientY - b.top - geo.y) / (geo.size * 0.5),
    );
    holdAt = performance.now();
    ring = 0;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(reveal, pressMs);
    kick();
  }
  function move(e) {
    if (!hand) {
      if (active && e.pointerType === "mouse" && !kb) {
        const b = root.getBoundingClientRect();
        track(e.clientX - b.left, e.clientY - b.top, false);
      }
      return;
    }
    if (e.pointerId !== hand.id || hand.dismiss) return;
    if (e.cancelable) e.preventDefault();
    let dist = Math.hypot(e.clientX - hand.x, e.clientY - hand.y);
    hand.far = Math.max(hand.far, dist);
    if (!active && !hand.aborted && performance.now() - holdAt >= pressMs)
      reveal();
    if (!active) {
      if (!hand.aborted && dist < 14)
        contact(
          (e.clientX - hand.ox - geo.x) / (geo.size * 0.5),
          (e.clientY - hand.oy - geo.y) / (geo.size * 0.5),
        );
      if (dist > 13) {
        hand.aborted = true;
        clearTimeout(holdTimer);
        kick();
      }
      return;
    }
    if (active && dist > 3) track(e.clientX - hand.ox, e.clientY - hand.oy);
  }
  function end(e) {
    if (!hand || hand.id !== e.pointerId) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    const f = hand;
    if (f.dismiss) {
      hide();
      return;
    }
    const px = e.clientX - f.ox,
      py = e.clientY - f.oy;
    const dist = Math.hypot(e.clientX - f.x, e.clientY - f.y);
    if (f.aborted) {
      hide();
      return;
    }
    if (!active && performance.now() - holdAt >= pressMs) reveal();
    if (!active && dist > 13) {
      hide();
      return;
    }
    const i = f.start >= 0 && dist < 11 ? f.start : hit(px, py, true);
    releaseCapture();
    if (!f.expanded) {
      if (dist < 17) choose(-1);
      else hide();
      return;
    }
    if (i >= 0) {
      choose(i);
      return;
    }
    if (f.was || f.far > 23 || f.visited || dist > 23) {
      hide();
      return;
    }
    setHot(-1, false);
    hint.textContent = "اختاري قسمًا";
    kick();
  }
  function click(e) {
    e.stopPropagation();
    if (e.detail !== 0 || busy) return;

    if (e.target === shade) {
      hide(true);
      return;
    }
    const b = e.target.closest(".tm103-option");
    if (b && active) choose(+b.dataset.k);
    else if (e.target.closest(".tm103-hub")) {
      if (active) hide();
      else choose(-1);
    }
  }
  function keys(e) {
    if (!active && !root.contains(e.target)) return;
    if (e.key === "Escape") {
      if (active) {
        e.stopPropagation();
        e.preventDefault();
        hide(true);
      }
      return;
    }
    if (!root.contains(e.target)) return;
    let i = hover;
    if (
      [
        "ArrowRight",
        "ArrowLeft",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
      ].includes(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
      kb = true;
      if (!active) reveal();
      if (i < 0) i = 1;
      else
        i =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? 2
              : e.key === "ArrowRight"
                ? (i + 2) % 3
                : (i + 1) % 3;
      setHot(i);
      buttons[i].focus({ preventScroll: true });
    } else if (active && e.key === "Tab") {
      e.preventDefault();
      kb = true;
      let a = [hub, ...buttons],
        k = (a.indexOf(document.activeElement) + (e.shiftKey ? 3 : 1)) % 4;
      setHot(k - 1);
      a[k].focus({ preventScroll: true });
    }
  }
  function abort() {
    hide();
  }
  const events = [];
  function listen(node, type, fn, cap = false) {
    node.addEventListener(type, fn, cap);
    events.push(() => node.removeEventListener(type, fn, cap));
  }
  // Native synthesized clicks must never reach an element revealed by pointerup.
  listen(
    root,
    "touchstart",
    (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    },
    { passive: false, capture: true },
  );
  listen(
    root,
    "touchend",
    (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    },
    { passive: false, capture: true },
  );
  // Own the complete touch stream. Forward pointer gestures only once.
  for (const type of ["touchmove", "touchcancel"])
    listen(
      root,
      type,
      (e) => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      },
      { passive: false, capture: true },
    );
  listen(root, "pointerdown", grip);
  listen(window, "pointermove", move, { passive: false, capture: true });
  listen(window, "pointerup", end, true);
  listen(
    window,
    "pointercancel",
    (e) => {
      if (e.pointerId === hand?.id) hide();
    },
    true,
  );
  listen(
    window,
    "pointerdown",
    (e) => {
      if (hand && hand.id !== -1 && e.pointerId !== hand.id) hide();
      if (active && !root.contains(e.target)) hide();
    },
    true,
  );
  listen(window, "blur", abort);
  listen(document, "visibilitychange", abort);
  listen(root, "contextmenu", (e) => e.preventDefault());
  listen(root, "click", click);
  listen(document, "keydown", keys, true);
  listen(root, "pointerover", (e) => {
    if (e.pointerType === "mouse" && !hand && active) {
      kb = false;
      let b = e.target.closest(".tm103-option");
      if (b) setHot(+b.dataset.k);
    }
  });
  const observer = new ResizeObserver(() => layout());
  observer.observe(root);
  show(fan, false);
  show(shade, false);
  return {
    update(v) {
      opts = v;
      layout();
      setHubLabel();
    },
    cancel: hide,
    destroy() {
      destroyed = true;
      clearTimeout(holdTimer);
      releaseCapture();
      clearTimeout(endTimer);
      observer.disconnect();
      cancelAnimationFrame(run);
      events.forEach((f) => f());
      root.replaceChildren();
      if (active) opts.onExpand(false);
    },
  };
}
