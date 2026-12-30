// Native and web use one document. Only project-owned static art enters the
// markup. Campaigns, names and other server fields go to text nodes or canvas.
import art from "../../../../.expo/plus-tearArt.js";

let typeReady;
function loadType() {
  if (!typeReady) {
    typeReady = Promise.all(
      [
        ["ncTear", art.regular, "400"],
        ["ncTear", art.bold, "700"],
        ["pcTear", art.display, "700"],
      ].map(async ([name, url, weight]) => {
        const face = new FontFace(name, 'url("' + url + '")', { weight });
        document.fonts.add(await face.load());
      }),
    ).catch(() => {}); // The system Arabic font remains usable offline.
  }
  return typeReady;
}

export function mountTear(root, send) {
  root.innerHTML = tearMarkup;
  const $ = (id) => root.getElementById(id),
    all = (q) => Array.from(root.querySelectorAll(q)),
    body = $("ticketRoot");
  const q = (s) => root.querySelector(s);
  const faceReady = loadType();
  $("sprout").src = art.jasmine;
  $("keptJas").src = art.jasmine;
  q("#award .awardRose .jas").src = art.jasmine;
  $("petal").src = art.petal;
  q(".delivery .jas").src = art.package;
  body.style.setProperty("--sprout", 'url("' + art.jasmine + '")');
  body.style.setProperty("--atlas", 'url("' + art.stage + '")');
  body.style.setProperty("--leaf", 'url("' + art.leaf + '")');
  let haptics = true,
    alive = true,
    ticket = null,
    busy = null,
    serial = 0,
    hideAmounts = false,
    overrideMotion = null;
  let reduced = false,
    sound = false,
    theme = "original",
    phase = "attached",
    state = "boot",
    sx = 1,
    active = null,
    cut = 0,
    side = 1,
    gen = 0,
    particles = [],
    drawing = false,
    lastTone = -100,
    lastTip = 0;
  const money = (n) =>
    Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  function formatStamp(value, close = false) {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(+date)) return "";
    const format = (options) =>
      new Intl.DateTimeFormat("ar-SY-u-nu-latn", {
        timeZone: "Asia/Damascus",
        ...options,
      });
    const day = format({ day: "numeric", month: "numeric" });
    const stamp = format({
      hour: "numeric",
      minute: date.getMinutes() === 0 ? undefined : "2-digit",
      hour12: true,
    }).format(date);
    const weekday = format({ weekday: "long" }).format(date);
    const today = day.format(date) === day.format(new Date());
    return close
      ? (Math.abs(+date - Date.now()) < 6 * 86400000
          ? weekday
          : day.format(date)) +
          " " +
          stamp
      : (today ? "اليوم" : day.format(date)) + "، " + stamp;
  }
  function textTo(selector, s) {
    q(selector).textContent = s;
  }
  function fitText(el, max, min = 11) {
    el.style.fontSize = "";
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (size > min && el.scrollWidth > max) {
      size -= 0.5;
      el.style.fontSize = size + "px";
    }
  }
  function fill() {
    const {
      name,
      code,
      orderNo,
      deliveredAt,
      amount,
      min,
      count,
      firstName,
      rule,
      close,
    } = ticket;
    const sum = rule === "sum" || orderNo == null;
    const ref = sum ? "مجموع المبيعات" : "الطلب #" + orderNo;
    const heading = firstName?.trim().split(/\s+/)[0];
    const label = heading ? "مبروك، " + heading + "!" : "مبروك!";
    textTo("#orderCaption", sum ? "مجموع المبيعات" : "الطلب ");
    textTo("#orderNo", sum ? "" : "#" + orderNo);
    textTo("#deliveredTime", sum ? "طلبات مُسلّمة" : formatStamp(deliveredAt));
    textTo("#ticketValue", hideAmounts ? "••••" : money(amount));
    textTo(
      "#fine",
      hideAmounts
        ? "استوفيتِ شرط الحصول على كوبون القرعة"
        : sum
          ? "بلغت مبيعاتكِ شرط القرعة البالغ " + money(min) + " ل.س"
          : (amount > min ? "تجاوزت" : "بلغت") +
            " قيمة طلبكِ شرط القرعة البالغ " +
            money(min) +
            " ل.س",
    );
    $("voucher").setAttribute(
      "aria-label",
      "كوبون " +
        name +
        "، " +
        code +
        "، " +
        ref +
        (hideAmounts ? "" : "، " + money(amount) + " ليرة سورية"),
    );
    textTo("#award h2", label);
    textTo("#award p", "صار عندكِ فرصة جديدة في " + name);
    textTo("#depositActions .meta b", count);
    textTo("#depositDeadline", "الإغلاق " + formatStamp(close, true));
    textTo("#entryLine>b", code);
    textTo("#entryLine span", ref);
    textTo("#receipt .goldButton b", count);
    textTo(".keepId b", code);
    textTo("#keptOrder", ref);
    textTo(
      "#savedDeadline",
      "ضعيه في الصندوق قبل " + formatStamp(close, true) + ".",
    );
    $("dropTouch").setAttribute(
      "aria-label",
      "اسحبي الكوبون " + code + " إلى الفتحة أو اضغطي لإيداعه",
    );
    fitText($("fine"), 302);
    fitText(q(".delivery .caption"), 122);
    fitText(q(".values div"), 109);
  }
  function request(action) {
    if (!alive || busy) return Promise.resolve(null);
    clearTimeout(msgTimer);
    display("bubble", false);
    return new Promise((resolve) => {
      const n = ++serial;
      const timeout = setTimeout(
        () =>
          finish({
            n,
            error: "تعذّر تأكيد العملية. تحقّقي من الاتصال ثم أعيدي المحاولة.",
          }),
        25000,
      );
      busy = { resolve, n, timeout, action };
      $("phone").setAttribute("aria-busy", "true");
      $("pending").textContent =
        action === "tear" ? "جارٍ حفظ الكوبون…" : "جارٍ تأكيد الإيداع…";
      busy.notice = setTimeout(() => display("pending", true), 550);
      send(JSON.stringify({ kind: "request", n, action }));
    });
  }
  function finish({ n, error, value }) {
    if (!busy || n !== busy.n) return;
    const { resolve, action, timeout, notice } = busy;
    busy = null;
    clearTimeout(timeout);
    clearTimeout(notice);
    display("pending", false);
    $("phone").removeAttribute("aria-busy");
    failure = typeof error === "string" ? error : "";
    const ok =
      !error &&
      value &&
      value.id === ticket.id &&
      value.uid === ticket.uid &&
      (value.status === "deposited" ||
        (action === "tear" && value.status === "saved"));
    if (ok) {
      ticket = value;
      fill();
    }
    resolve(ok ? value : null);
  }
  function emitClose(destination) {
    if (!alive) return;
    send(JSON.stringify({ kind: "close", destination }));
  }
  function settings(msg) {
    theme = msg.theme === "jasmine" ? "jasmine" : "original";
    body.dataset.theme = theme;
    hideAmounts = !!msg.hideAmounts;
    haptics = msg.haptics !== false;
    sound = !msg.mute;
    if (!sound) foley.enable(false);
    reduced = overrideMotion ?? !!msg.reduce;
    setStatus();
    if (ticket && state !== "boot") {
      fill();
      const level = cut;
      paint();
      if (phase !== "attached") tornFlat();
      else if (level) curl(level);
    }
  }
  async function receive(raw) {
    if (!alive) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (msg.kind === "answer") {
      finish(msg);
      return;
    }
    if (msg.kind === "settings") {
      settings(msg);
      return;
    }
    if (msg.kind !== "open" || ticket || !msg.ticket) return;
    ticket = msg.ticket;
    settings(msg);
    await Promise.all([
      faceReady,
      ...all("img").map((img) => img.decode?.().catch(() => {})),
    ]);
    if (!alive) return;
    resize();
    body.style.visibility = "visible";
    fill();
    paint();
    if (ticket.status === "deposited") {
      phase = "deposited";
      previous();
    } else if (ticket.status === "saved") {
      phase = "free";
      kept(false);
    } else openTicket();
  }
  function leave() {
    if (!alive) return;
    alive = false;
    gen++;
    active = null;
    particles = [];
    observer.disconnect();
    clearTimeout(msgTimer);
    if (busy) finish({ n: busy.n, error: true });
    foley.dispose();
    root.removeEventListener("click", click);
    root.removeEventListener("keydown", keydown);
    root.replaceChildren();
  }
  function setStatus() {
    body.classList.toggle("reduced", reduced);
    $("motion").setAttribute("aria-pressed", String(reduced));
  }
  function click(e) {
    const target = e.target.closest("button");
    if (!target) return;
    const op = target.dataset.op;
    if (op === "motion") {
      overrideMotion = !reduced;
      reduced = overrideMotion;
      setStatus();
      return;
    }
    if (op === "later") {
      emitClose();
      return;
    }
    if (busy || active) return;
    foley.enable(sound);
    if (op === "defer" && (state === "ready" || state === "transition"))
      defer();
    if (op === "deposit" && state === "transition") {
      queued = true;
      return;
    }
    if (op === "deposit") deposit();
    if (op === "cut") separate();
    if (op === "raffle") emitClose("draw");
    if (op === "logged") emitClose("tickets");
    if (op === "inbox") emitClose("inbox");
  }
  function keydown(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      emitClose();
    }
  }
  let queued = false;
  let failure = "";
  // Touch-driven paper and glass Foley. Never starts before a user gesture.
  const foley = (() => {
    let ctx,
      master,
      hiss,
      armed = false,
      lastRip = -1;
    const rand = (a, b) => a + (b - a) * Math.random();
    function enable(on) {
      armed = !!on;
      if (!armed && !ctx) return;
      try {
        if (!ctx) {
          const Audio = window.AudioContext || window.webkitAudioContext;
          if (!Audio) return;
          ctx = new Audio({ latencyHint: "interactive" });
          master = ctx.createGain();
          master.gain.value = 0.85;
          const guard = ctx.createDynamicsCompressor();
          guard.threshold.value = -12;
          guard.knee.value = 8;
          guard.ratio.value = 5;
          guard.release.value = 0.09;
          master.connect(guard).connect(ctx.destination);
          hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const data = hiss.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = rand(-1, 1);
        }
        if (armed && ctx.state !== "running") ctx.resume()?.catch(() => {});
        master.gain.setTargetAtTime(armed ? 0.85 : 0, ctx.currentTime, 0.004);
      } catch (_) {
        armed = false;
      }
    }
    function play(name, intensity = 1) {
      if (!armed || !ctx || !master || ctx.state === "closed") return;
      const t = ctx.currentTime + 0.002,
        v = Math.min(1, Math.max(0, +intensity || 0));
      if (!v) return;
      const shape = (node, when, length, amp, attack) => {
        const gain = ctx.createGain(),
          a = gain.gain;
        a.setValueAtTime(0, when);
        a.linearRampToValueAtTime(amp * v, when + attack);
        a.exponentialRampToValueAtTime(0.00001, when + length);
        a.linearRampToValueAtTime(0, when + length + 0.002);
        node.connect(gain).connect(master);
      };
      const air = (dt, length, from, to, amp, q = 0.92, attack = 0.0012) => {
        const when = t + dt,
          src = ctx.createBufferSource(),
          band = ctx.createBiquadFilter();
        src.buffer = hiss;
        band.type = "bandpass";
        band.frequency.setValueAtTime(from, when);
        band.frequency.exponentialRampToValueAtTime(to, when + length);
        band.Q.value = q;
        src.connect(band);
        shape(band, when, length, amp, attack);
        src.start(when, rand(0, 0.99 - length), length + 0.003);
      };
      const mode = (dt, length, from, to, amp) => {
        const when = t + dt,
          src = ctx.createOscillator();
        src.frequency.setValueAtTime(from, when);
        src.frequency.exponentialRampToValueAtTime(to, when + length);
        shape(src, when, length, amp, 0.0013);
        src.start(when);
        src.stop(when + length + 0.003);
      };
      const glass = (dt, hz, amp) => {
        air(dt, 0.034, 5600, 1800, amp * 0.67);
        mode(dt, 0.72, hz, hz * 0.998, amp);
        mode(dt + 0.002, 0.46, hz * 1.012, hz * 1.011, amp * 0.39);
        mode(dt, 0.36, hz * 2.53, hz * 2.53, amp * 0.28);
        mode(dt, 0.16, hz * 4.16, hz * 4.15, amp * 0.1);
      };
      const flap = (dt, f, a) => {
        air(dt, 0.085, f * 3.1, f * 0.78, a, 1.18, 0.005);
        air(dt + 0.012, 0.061, f, f * 0.47, a * 0.94, 2);
        air(dt + 0.027, 0.093, f * 5, f * 2, a * 0.29, 1.3);
      };
      switch (name) {
        case "appear":
          air(0, 0.41, 430, 3300, 0.105, 0.75, 0.119);
          flap(0.119, 740, 0.17);
          glass(0.18, 1577, 0.035);
          break;
        case "tear": {
          if (t - lastRip < 0.019) return;
          lastRip = t;
          const f = rand(1800, 3030);
          air(0, 0.074, f * 0.66, f * 1.1, 0.28, 0.81, 0.003);
          for (let i = 0; i < 5; i++) {
            const start = 0.0073 * i + rand(0, 0.0045),
              h = f * rand(0.94, 2.26);
            air(
              start,
              rand(0.008, 0.027),
              h,
              h * rand(0.35, 0.95),
              rand(0.2, 0.34),
              rand(0.73, 1.84),
            );
          }
          air(0.012, 0.046, f * 0.41, 433, 0.19, 1.67);
          break;
        }
        case "snap":
          air(0, 0.066, 4400, 1620, 0.41, 0.84);
          flap(0.009, 781, 0.42);
          mode(0.01, 0.081, 365, 92, 0.096);
          flap(0.085, 506, 0.098);
          break;
        case "float":
          air(0, 0.5, 280, 2910, 0.127, 0.79, 0.176);
          air(0.093, 0.34, 2150, 548, 0.083, 1.3, 0.113);
          flap(0.22, 915, 0.082);
          break;
        case "slot":
          air(0, 0.23, 3170, 737, 0.135, 1.08, 0.041);
          flap(0.041, 595, 0.17);
          glass(0.062, 1933, 0.036);
          break;
        case "land":
          flap(0, 686, 0.17);
          mode(0.004, 0.16, 242, 83, 0.113);
          glass(0.008, 935, 0.085);
          flap(0.114, 530, 0.068);
          break;
        case "sparkle":
          glass(0, 1773, 0.055);
          glass(0.051, rand(2570, 2830), 0.035);
          glass(0.106, rand(2120, 2280), 0.024);
          air(0.036, 0.46, 3860, 8300, 0.037, 0.87, 0.083);
          break;
        case "tap":
          air(0, 0.034, 2270, 630, 0.158);
          mode(0, 0.069, 472, 231, 0.096);
          break;
      }
    }
    return {
      enable,
      play,
      dispose() {
        armed = false;
        ctx?.close()?.catch(() => {});
        ctx = null;
      },
    };
  })();
  const brandFlower = $("petal").src;
  all(".foliage img").forEach((el) => (el.src = brandFlower));
  $("leafSeal").setAttribute("href", brandFlower);
  body.style.setProperty("--petal-stencil", 'url("' + brandFlower + '")');
  const icons = {
    clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2.5",
    up: "M12 21V3m-7 7 7-7 7 7",
    ticket: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4ZM15 5v3m0 3v2m0 3v3",
    bell: "M4 17h16l-1.2-2.2c-.8-1.5-.8-3.2-.8-5a6 6 0 00-12 0c0 1.8 0 3.5-.8 5zM10 20q2 2.8 4 0M12 2v1",
    volume: "M3 9v6h4l5 4V5L7 9z M15.5 8.4q3 3.6 0 7.2M18 5q6 7 0 14",
    mute: "M3 9v6h4l5 4V5L7 9zM16 9l5 6m-5 0 5-6",
    restart: "M3 5v6h6M4 10a8.4 8.4 0 1 1 .7 6",
    play: "M7 4.5L20 12 7 19.5Z",
    pause: "M8 5v14M16 5v14",
    motion:
      "M2 6h6M3 12h3m-4 6h6M22 12a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15.5 8.8v3.6l2.2 1.3",
    app: "M8 2.5h8a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 19V5A2.5 2.5 0 0 1 8 2.5M11 18h2",
    list: "M4 5h16v12H9l-5 4zM8 9h8m-8 4h6",
    tick: "M5 12l4.5 4.5L19 7",
    check: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M7.5 12l3 3.2 6-6.2",
    close: "M6 6l12 12M6 18 18 6",
    more: "M14.5 5l-7 7 7 7",
    chev: "M12 6l-6 6 6 6m6-12-6 6 6 6",
    package: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7 5l9 5v4",
    drag: "M2 6h20M5 3L2 6l3 3m14-6 3 3-3 3M9 20l-4-5q-.4-2.6 2-1.7l2 2V9q1-2.4 3 0v5-2q1.3-1.4 3 .4 1.6-.5 2.5.8 2.7-.3 2.2 3.4L18.5 21H10z",
    tap: "M8 8a4 4 0 1 1 7.6 0m-5.2 7.2V7.6a1.4 1.4 0 1 1 2.8 0V13l1-.8q1-.4 2 .8 1.8-.2 2.2 1 2.1.1 1.5 3l-1.2 4H10l-4.7-6q-.7-2.2 1.5-2.3z",
    inbox:
      "M12 3v11m-4-4 4 4 4-4M7 8H5l-3 7v5h20v-5l-3-7h-2M2 15h5l2 2h6l2-2h5",
  };
  function icon(name) {
    return (
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="' +
      (name === "play" ? "currentColor" : "none") +
      '" stroke="currentColor" stroke-width="' +
      (name === "pause" ? 4 : 1.85) +
      '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      icons[name] +
      '"/></svg>'
    );
  }
  all("[data-icon]").forEach((i) => (i.innerHTML = icon(i.dataset.icon)));
  const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n)),
    mix = (x, y, t) => x + (y - x) * t,
    smooth = (u) => u * u * (3 - 2 * u),
    ease = (u) => 1 - (1 - u) ** 3,
    arc = (u) => Math.sin(u * Math.PI);
  const display = (id, on) => $(id).toggleAttribute("hidden", !on),
    vis = (id, o) => ($(id).style.opacity = clamp(o)),
    tf = (id, v) => ($(id).style.transform = v);
  function announce(t) {
    $("live").textContent = t;
  }
  function showActions() {
    // Scroll only inside the ticket, without moving the host page or the status messages.
    const viewport = $("ticketScroll");
    if (viewport.scrollHeight > viewport.clientHeight) viewport.scrollTop = viewport.scrollHeight;
  }
  function resize() {
    sx = Math.min(
      1.3,
      $("phone").clientWidth / 390,
      ($("phone").clientHeight - 4) / 720,
    );
    body.style.setProperty("--sx", sx);
    if (state === "ready" || state === "success" || state === "offer") showActions();
  }
  const observer = new ResizeObserver(resize);
  observer.observe($("phone"));
  observer.observe($("ticketScroll"));
  resize();
  function loc(e) {
    let r = $("stage").getBoundingClientRect();
    return { x: (e.clientX - r.x) / sx, y: (e.clientY - r.y) / sx };
  }
  function sfx(n, v = 1) {
    if (sound) foley.play(n, v);
  }
  function vibrate(l) {
    if (
      haptics &&
      !reduced &&
      navigator.vibrate &&
      navigator.userActivation?.isActive
    )
      try {
        navigator.vibrate(l);
      } catch {}
  }
  function delay(ms, token = gen) {
    return new Promise((ok) => setTimeout(() => ok(token === gen), ms));
  }
  function tween(ms, update, token = gen) {
    return new Promise((ok) => {
      if (!alive || token !== gen) return ok(false);
      if (reduced || ms <= 0) {
        update(1);
        return ok(true);
      }
      const t0 = performance.now();
      update(0);
      const frame = (now) => {
        if (!alive || token !== gen) return ok(false);
        const p = reduced ? 1 : clamp((now - t0) / ms);
        update(p);
        if (p < 1) requestAnimationFrame(frame);
        else ok(true);
      };
      requestAnimationFrame(frame);
    });
  }
  let msgTimer;
  function toast(msg) {
    announce(msg);
    clearTimeout(msgTimer);
    $("bubble").textContent = msg;
    display("bubble", true);
    msgTimer = setTimeout(() => display("bubble", false), 3900);
  }
  const texture = document.createElement("canvas");
  texture.width = 990;
  texture.height = 420;
  const paper = texture.getContext("2d"),
    ctx = $("print").getContext("2d"),
    fx = $("fx").getContext("2d");
  let seed = 134;
  function rng() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const rough = Array.from(
    { length: 331 },
    (_, i) => 1.15 + rng() * 2.5 + Math.sin(i * 0.8) * 0.6,
  );
  function paint() {
    const jas = theme === "jasmine",
      c = paper;
    seed = 345;
    c.setTransform(3, 0, 0, 3, 0, 0);
    c.clearRect(0, 0, 330, 140);
    const grad = (x, y, w, h, cols) => {
      let g = c.createLinearGradient(x, y, w, h);
      cols.forEach((v, i) => g.addColorStop(i / (cols.length - 1), v));
      return g;
    };
    c.save();
    c.beginPath();
    c.moveTo(0, 14);
    c.arc(0, 0, 14, Math.PI / 2, 0, true);
    c.lineTo(316, 0);
    c.arc(330, 0, 14, Math.PI, Math.PI / 2, true);
    c.lineTo(330, 119);
    c.quadraticCurveTo(330, 140, 309, 140);
    c.lineTo(21, 140);
    c.quadraticCurveTo(0, 140, 0, 119);
    c.closePath();
    c.clip();
    c.fillStyle = jas
      ? grad(5, 125, 320, 0, [
          "#edc87f",
          "#fff0bd",
          "#fff8d9",
          "#f4d795",
          "#fff3bd",
        ])
      : grad(0, 0, 220, 140, ["#f7ecd3", "#fffcf0", "#f6e6c0"]);
    c.fillRect(0, 0, 330, 140);
    c.lineWidth = 0.45;
    for (let j = 0; j < 2; j++) {
      c.save();
      c.translate(j ? 340 : -5, j ? 125 : 0);
      c.strokeStyle = jas ? "#91611c34" : "#91611c20";
      for (let i = 0; i < 44; i++) {
        c.beginPath();
        c.ellipse(0, 0, 42, 99, i * 0.074, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }
    for (let i = 0; i < 8400; i++) {
      c.fillStyle = i % 2 ? "#966b2423" : "#fffffe51";
      c.fillRect(rng() * 330, rng() * 140, 0.55, 0.44);
    }
    c.strokeStyle = jas ? "#91601b" : "#c9a152";
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(22, 10);
    c.lineTo(308, 10);
    c.quadraticCurveTo(311, 19, 321, 21);
    c.lineTo(321, 117);
    c.quadraticCurveTo(321, 131, 307, 131);
    c.lineTo(23, 131);
    c.quadraticCurveTo(9, 131, 9, 117);
    c.lineTo(9, 21);
    c.quadraticCurveTo(20, 18, 22, 10);
    c.closePath();
    c.stroke();
    c.lineWidth = 0.4;
    c.translate(0, 2);
    c.stroke();
    c.translate(0, -2);
    c.save();
    c.translate(69, 70);
    c.fillStyle = jas ? "#0c432a" : "#fff9e8";
    c.beginPath();
    c.arc(0, 0, 40, 0, 7);
    c.fill();
    c.strokeStyle = "#a47228";
    c.lineWidth = 1.3;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 37, 0, 7);
    c.strokeStyle = jas ? "#e6c170" : "#aa883c";
    c.lineWidth = 0.9;
    c.stroke();
    for (let n = 0; n < 52; n++) {
      c.rotate((2 * Math.PI) / 52);
      c.fillStyle = n % 4 ? "#a4742c" : "#845616";
      c.fillRect(-0.52, 42, 1, n % 4 ? 1.5 : 3.9);
    }
    c.restore();
    c.save();
    c.shadowColor = "#07220d66";
    c.shadowBlur = 8;
    c.shadowOffsetY = 5;
    c.drawImage(
      jas ? $("sprout") : $("petal"),
      jas ? 29 : 40,
      jas ? 29 : 41,
      jas ? 84 : 58,
      jas ? 84 : 58,
    );
    c.restore();
    c.strokeStyle = "#966322aa";
    c.setLineDash([2, 3.5]);
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(129, 16);
    c.lineTo(129, 124);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = "#103d26";
    c.textAlign = "center";
    c.direction = "rtl";
    c.font = "700 21px ncTear";
    c.fillText(ticket.name, 224, 47, 176);
    c.direction = "ltr";
    c.font = "bold 21px Arial";
    c.letterSpacing = "2px";
    c.fillText(ticket.code, 225, 78, 172);
    c.letterSpacing = "0px";
    c.fillStyle = "#163923";
    let x = 157;
    for (let i = 0; x < 292; i++) {
      let w = (i % 6 === 0 ? 3 : rng() > 0.7 ? 2 : 1) * 0.85;
      c.fillRect(x, 90, w, i % 7 ? 19 : 22);
      x += w + (rng() > 0.85 ? 2.8 : 1.45);
    }
    c.restore();
    curl(cut);
  }
  function curl(p) {
    cut = clamp(p);
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.clearRect(0, 0, 344, 228);
    const c = ctx,
      tip = side > 0 ? 330 - 330 * cut : 330 * cut;
    if (cut <= 0) {
      c.drawImage(texture, 7, 4, 330, 140);
      return;
    }
    const lift = 62 * Math.pow(cut, 0.81),
      fall = 8 * Math.pow(cut, 9);
    const bend = (x) => {
      const t = clamp((side * (x - tip)) / (330 * cut));
      return lift * (0.18 * t + 0.82 * t * t) + fall;
    };
    c.save();
    c.translate(7, 4);
    c.beginPath();
    c.moveTo(0, 250);
    for (let i = 0; i <= 330; i++) {
      const x = side * (i - tip);
      c.lineTo(i, bend(i) + clamp(x / 7) * rough[i]);
    }
    c.lineTo(330, 250);
    c.closePath();
    c.clip();
    for (let i = 0; i < 330; i += 2) {
      const b = bend(i),
        d = clamp((side * (i - tip)) / Math.max(1, 330 * cut));
      c.save();
      c.translate(i, b);
      c.transform(1, (bend(i + 2) - b) / 2, 0, 1 - 0.045 * d * d, 0, 0);
      c.drawImage(texture, i * 3, 0, 6, 420, 0, 0, 2.24, 140);
      c.restore();
    }
    c.globalCompositeOperation = "source-atop";
    let g = c.createLinearGradient(tip - side * 32, 0, tip + side * 150, 0);
    g.addColorStop(0, "#0000");
    g.addColorStop(0.15, "#4c2c0638");
    g.addColorStop(0.32, "#ffffe573");
    g.addColorStop(0.6, "#552a0036");
    g.addColorStop(1, "#fffeee06");
    c.fillStyle = g;
    c.fillRect(-4, -4, 340, 240);
    c.strokeStyle = "#fff9e1";
    c.lineWidth = 1.4;
    c.beginPath();
    for (let i = 0; i <= 330; i++) {
      if (side * (i - tip) < 1) continue;
      c.lineTo(i, bend(i) + rough[i]);
    }
    c.stroke();
    c.restore();
  }
  function tornFlat() {
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    ctx.clearRect(0, 0, 344, 228);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(7, 150);
    for (let x = 0; x <= 330; x++) ctx.lineTo(7 + x, 4 + rough[x]);
    ctx.lineTo(337, 150);
    ctx.clip();
    ctx.drawImage(texture, 7, 4, 330, 140);
    ctx.restore();
  }
  let pose = {};
  function position(x = 195, y = 466, s = 1, a = 0, rx = 0, ry = 0) {
    pose = { x, y, s, a, rx, ry };
    tf(
      "coupon",
      "translate3d(" +
        (x - 195) +
        "px," +
        (y - 466) +
        "px,0) perspective(850px) rotateZ(" +
        a +
        "deg) rotateY(" +
        ry +
        "deg) rotateX(" +
        rx +
        "deg) scale(" +
        s +
        ")",
    );
  }
  function burst(x, y, n, type = "star", dir = 1) {
    if (reduced) return;
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      let a = Math.random() * 6.283,
        speed = 70 + Math.random() * 145,
        thread = type === "fiber",
        rain = type === "rain";
      let vx = thread ? dir * (10 + Math.random() * 63) : speed * Math.cos(a),
        vy = thread
          ? -20 - Math.random() * 100
          : speed * Math.sin(a) - (rain ? 196 : 33);
      particles.push({
        x,
        y,
        t: now,
        t0: Math.random() * (rain ? 180 : 22),
        vx,
        vy,
        g: thread ? 430 : rain ? 530 : 180,
        r: Math.random() * 6,
        w: (thread ? 0.5 : 1.1) + Math.random() * (thread ? 1 : 2.4),
        life: thread
          ? 300 + Math.random() * 280
          : rain
            ? 1200 + Math.random() * 790
            : 600 + Math.random() * 690,
        type: rain ? ["leaf", "gold", "leaf", "star", "gold"][i % 5] : type,
        color: ["#f6ca62", "#fffbd6", "#e2a143", "#f8e6a1", "#fffbee"][i % 5],
      });
    }
    if (!drawing) {
      drawing = true;
      requestAnimationFrame(frameFX);
    }
  }
  function frameFX(now) {
    if (!alive) return;
    fx.setTransform(2, 0, 0, 2, 0, 0);
    fx.clearRect(0, 0, 390, 720);
    if (reduced) particles = [];
    particles = particles.filter((v) => {
      let ms = now - v.t - v.t0,
        u = ms / v.life;
      if (u > 1) return false;
      if (ms < 0) return true;
      let t = ms / 1000,
        rot = v.r + t * 8;
      let x = v.x + (v.vx * t) / (1 + 0.68 * t) + Math.sin(rot) * 10 * t,
        y = v.y + v.vy * t + 0.5 * v.g * t * t;
      fx.save();
      fx.translate(x, y);
      fx.rotate(rot);
      fx.globalAlpha = Math.min(1, u * 12, (1 - u) * 3);
      fx.fillStyle = v.color;
      const w = v.w;
      if (v.type === "star") {
        fx.rotate(-rot * 0.75);
        fx.beginPath();
        fx.moveTo(0, -w * 2.6);
        fx.quadraticCurveTo(0, 0, w * 2.1, 0);
        fx.quadraticCurveTo(0, 0, 0, w * 2.6);
        fx.quadraticCurveTo(0, 0, -w * 2.1, 0);
        fx.quadraticCurveTo(0, 0, 0, -w * 2.6);
        fx.fill();
      } else if (v.type === "leaf") {
        fx.scale(Math.cos(rot * 0.73), 1);
        fx.beginPath();
        fx.moveTo(0, -w * 2.7);
        fx.bezierCurveTo(w * 2, -w, w * 0.95, w, 0, w * 2.2);
        fx.bezierCurveTo(-w, w, -w * 2, -w, 0, -w * 2.7);
        fx.fill();
      } else fx.fillRect(-w * 0.55, 0, Math.cos(rot) * w * 1.4, w * 3);
      fx.restore();
      return true;
    });
    if (particles.length) requestAnimationFrame(frameFX);
    else {
      drawing = false;
      fx.clearRect(0, 0, 390, 720);
    }
  }
  for (let i = 0; i < 43; i++) {
    const b = document.createElement("b");
    b.style.cssText =
      "left:" +
      rng() * 99 +
      "%;top:" +
      rng() * 105 +
      "%;animation-duration:" +
      (3.9 + rng() * 4) +
      "s;animation-delay:-" +
      rng() * 7 +
      "s;scale:" +
      (rng() * 0.8 + 0.27);
    $("filigree").append(b);
  }
  let sweepLen = 0;
  function sweepStart(d) {
    if (reduced) return;
    $("sweep").setAttribute("d", d);
    display("thread", true);
    sweepLen = $("sweep").getTotalLength();
    display("needle", true);
    sweepAt(0);
  }
  function sweepAt(t) {
    if (reduced || t >= 1 || !sweepLen) {
      display("needle", false);
      display("thread", false);
      return;
    }
    let p = clamp(t * 1.21),
      tail = clamp((t - 0.14) * 1.17);
    const pt = $("sweep").getPointAtLength(sweepLen * p);
    $("sweep").setAttribute(
      "stroke-dasharray",
      "0 " + tail + " " + Math.max(0, p - tail) + " 2",
    );
    tf(
      "needle",
      "translate(" + pt.x + "px," + pt.y + "px) rotate(" + p * 420 + "deg)",
    );
    vis("needle", clamp((1 - t) * 7));
    vis("thread", clamp((1 - t) * 6) * 0.9);
    if (t < 0.82 && Math.random() > 0.45) burst(pt.x, pt.y, 2);
  }
  function setCut(p, quiet = false) {
    p = clamp(p);
    const x = 30 + 330 * (side > 0 ? 1 - p : p),
      dx = p - cut,
      now = performance.now();
    curl(p);
    $("shine").classList.toggle("live", p === 0 && !active);
    display("goldTip", p > 0 && p < 1 && !reduced);
    tf(
      "goldTip",
      "translate(" +
        x +
        "px," +
        (397 - 7 * p) +
        "px) rotate(" +
        side * p * 280 +
        "deg)",
    );
    $("dashes").style.clipPath =
      "inset(0 " +
      (side > 0 ? p * 100 : 0) +
      "% 0 " +
      (side < 0 ? p * 100 : 0) +
      "%)";
    vis("pull", 1 - p * 13);
    vis("guide", p ? 0 : 1);
    vis("tearHelp", 1 - p * 2);
    tf(
      "voucher",
      "translateY(" + -p * 3.5 + "px) rotate(" + -side * p * 1.15 + "deg)",
    );
    if (!quiet && p > 0 && dx > 0.0005) {
      if (now - lastTone > 34) {
        sfx("tear", 0.64 + Math.min(0.36, dx * 6));
        lastTone = now;
      }
      if (Math.abs(p - lastTip) > 0.047) {
        vibrate(5);
        lastTip = p;
      }
      burst(x, 396 - p * 6, Math.min(14, Math.ceil(190 * dx)), "fiber", side);
      if (Math.random() > 0.48) burst(x, 395, 1);
    }
  }
  function node(name, parent, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }
  function pile() {
    $("pile").replaceChildren();
    $("fall").replaceChildren();
    seed = 9451;
    for (let i = 0; i < 42; i++) {
      const x = 87 + (i % 9) * 27 + rng() * 13,
        y =
          224 -
          Math.floor(i / 9) * 12 +
          rng() * 9 -
          13 * Math.cos(((i % 9) * Math.PI) / 4);
      node("use", $("pile"), {
        href: "#t" + (i % 4),
        transform:
          "translate(" +
          x +
          " " +
          y +
          ") rotate(" +
          (rng() * 94 - 47) +
          ") scale(" +
          (0.72 + rng() * 0.32) +
          ")",
      });
    }
  }
  pile();
  function clearVisual() {
    gen++;
    active = null;
    $("tearHelp").inert = false;
    $("depositActions").inert = false;
    particles = [];
    clearTimeout(msgTimer);
    display("savedChoice", false);
    [
      "needle",
      "thread",
      "goldTip",
      "proofStamp",
      "proof",
      "filigree",
      "tearTouch",
      "tearHelp",
      "seam",
      "voucher",
      "coupon",
      "award",
      "draw",
      "receipt",
      "dropTouch",
      "bubble",
    ].forEach((i) => display(i, false));
    for (let k of [
      "voucher",
      "coupon",
      "award",
      "art",
      "draw",
      "drawBottom",
      "seam",
      "tearHelp",
      "scrim",
      "body3",
      "seal",
      "trail",
      "drawNote",
      "drawTitle",
      "entryLine",
      "garden",
    ]) {
      $(k).style.transform = "";
      $(k).style.opacity = "";
    }
    $("coupon").style.clipPath = "none";
    $("coupon").style.filter = "";
    $("fall").replaceChildren();
    $("signal").style.animation = "";
    $("signal").style.opacity = "";
    $("art").style.filter = "";
    for (let e of root.querySelectorAll(
      "#voucher .hero,#paper h2,#paper .item,#fine",
    )) {
      e.style.transform = "";
      e.style.opacity = "";
    }
    display("close", true);
    display("motion", true);
    display("depositActions", true);
    display("trail", true);
    position();
    vis("garden", 0);
    $("phone").removeAttribute("aria-busy");
  }
  function openTicket() {
    clearVisual();
    state = "offer";
    showActions();
    side = 1;
    orient();
    setCut(0, true);
    ["voucher", "coupon", "tearHelp", "seam", "tearTouch"].forEach((k) =>
      display(k, true),
    );
    fitText($("fine"), 310);
    fitText(q(".delivery .caption"), 122);
    fitText(q(".values div"), 109);
    announce(
      $("voucher").getAttribute("aria-label") +
        "، اسحبي على الخط أو اختاري فصل بلمسة.",
    );
    sfx("appear", 0.76);
    const parts = all("#paper h2,#paper .item,#fine");
    parts.forEach((e) => delete e.dataset.shown);
    tween(950, (p) => {
      if (state !== "offer" || cut > 0 || active) {
        if (!parts[0].dataset.shown) {
          parts.forEach((e) => {
            e.style.transform = "";
            e.style.opacity = "1";
            e.dataset.shown = "y";
          });
          root.querySelector(".hero").style.transform = "";
          vis("voucher", 1);
          vis("seam", 1);
          vis("coupon", 1);
          vis("scrim", 1);
          tf("seam", "");
          position();
        }
        return;
      }
      const fade = smooth(clamp(p * 2.65)),
        u = clamp((p - 0.07) / 0.75),
        slide = 1 - Math.exp(-6.7 * u) * Math.cos(6.6 * u),
        y = 174 * (1 - slide),
        s = 0.79 + 0.21 * slide;
      vis("scrim", smooth(clamp(p * 2.1)));
      for (let id of ["seam", "voucher", "coupon"]) vis(id, fade);
      tf(
        "voucher",
        p === 1
          ? "none"
          : "translateY(" +
              y +
              "px) scale(" +
              s +
              ") perspective(900px) rotateX(" +
              29 * (1 - slide) +
              "deg)",
      );
      position(195, 396 + y + 70 * s, s, 0, 17 * (1 - slide));
      tf("seam", "translateY(" + y + "px) scale(" + s + ")");
      vis("tearHelp", smooth(clamp((p - 0.53) / 0.47)));
      tf("tearHelp", "translateY(" + 18 * (1 - p) + "px)");
      const hero = root.querySelector(".hero");
      hero.style.transform =
        "scale(" + (0.58 + 0.42 * ease(clamp((p - 0.1) / 0.68))) + ")";
      parts.forEach((e, i) => {
        let q = ease(clamp((p - 0.26 - i * 0.09) / 0.46));
        e.style.opacity = q;
        e.style.transform = "translateY(" + 14 * (1 - q) + "px)";
      });
    }).then((ok) => {
      if (ok && state === "offer" && !active) burst(194, 146, 12);
    });
  }
  function offTouch() {
    ["seam", "tearTouch", "tearHelp"].forEach((i) => display(i, false));
  }
  async function separate(ms = 1030) {
    if (state !== "offer") return;
    state = "cutting";
    const token = gen;
    active = null;
    display("tearTouch", false);
    $("tearHelp").inert = true;
    $("shine").classList.remove("live");
    const reply = request("tear");
    const start = cut;
    if (
      !(await tween(
        ms,
        (p) => setCut(start + (1 - start) * (p * 0.36 + 0.64 * smooth(p))),
        token,
      ))
    )
      return;
    const value = await reply;
    if (!alive || token !== gen) return;
    if (!value) {
      openTicket();
      toast(
        failure || "تعذّر تأكيد فصل الكوبون. تحقّقي من الاتصال وأعيدي المحاولة.",
      );
      return;
    }
    if (value.status === "deposited") {
      phase = "deposited";
      previous();
      return;
    }
    phase = "free";
    offTouch();
    display("filigree", true);
    display("goldTip", false);
    sweepStart(
      side > 0
        ? "M40 394 C-56 255 310 252 289 151 S58 78 124 183 Q146 214 195 180"
        : "M350 394 C435 235 84 260 101 151 S341 78 266 183 Q244 214 195 180",
    );
    $("tearHelp").inert = false;
    state = "award";
    sfx("snap");
    vibrate([14, 30, 12]);
    burst(side === 1 ? 40 : 350, 395, 26, "fiber", side);
    burst(195, 396, 19);
    display("award", true);
    fitText(q("#award h2"), 350, 18);
    announce(
      q("#award h2").textContent +
        " " +
        q("#award p").textContent +
        "، الكوبون بانتظار الإيداع.",
    );
    let flashed = false;
    if (
      !(await tween(
        1110,
        (p) => {
          const u = ease(clamp(p / 0.64)),
            v = smooth(clamp((p - 0.13) / 0.62)),
            z = ease(clamp((p - 0.2) / 0.68));
          sweepAt(p);
          if (!flashed && p > 0.23) {
            flashed = true;
            burst(66, 300, 31, "rain");
            burst(325, 310, 31, "rain");
            sfx("sparkle");
          }
          if (p < 0.33) curl(1 - smooth(p / 0.33));
          else if (cut !== 0) {
            cut = 0;
            tornFlat();
          }
          vis("garden", smooth(clamp(p / 0.55)));
          tf(
            "voucher",
            "perspective(850px) translateY(" +
              (-3.5 - u * 280) +
              "px) rotateX(" +
              -28 * u +
              "deg) rotate(" +
              (-1.15 * side - 8 * side * u) +
              "deg) scale(" +
              (1 - 0.3 * u) +
              ")",
          );
          vis("voucher", 1 - smooth(clamp(p / 0.42)));
          position(
            195 + 12 * side * arc(v),
            466 + 32 * arc(u) - 42 * v,
            1 - 0.045 * v,
            (0.7 + 6.3 * arc(v) - 4.5 * v) * side,
            -10 * arc(v),
            -15 * arc(v) * side,
          );
          vis("award", smooth(clamp((p - 0.15) / 0.36)));
          tf(
            "award",
            "translateY(" +
              66 * (1 - z) +
              "px) scale(" +
              (1 - 0.25 * (1 - z) + 0.028 * arc(z)) +
              ")",
          );
        },
        token,
      ))
    )
      return;
    cut = 0;
    tornFlat();
    display("voucher", false);
    if (!(await delay(reduced ? 950 : 940, token))) return;
    toDraw(true);
  }
  function configureDraw(success = false) {
    display("draw", true);
    display("coupon", !success);
    display("depositActions", !success);
    display("receipt", success);
    display("trail", !success);
    $("drawTitle").textContent = success ? "دخل كوبونكِ القرعة!" : ticket.name;
    fitText($("drawTitle"), 350, 16);
    $("drawNote").textContent = success
      ? "فرصكِ داخل الصندوق · " + ticket.count
      : "اسحبي الكوبون إلى فتحة الصندوق";
    display("filigree", true);
    display("proof", success);
    if (success) {
      $("signal").style.animation = "none";
      $("signal").style.opacity = 0;
    }
  }
  const readyY = 212;
  async function toDraw(transit = false) {
    if (!transit) {
      clearVisual();
      vis("garden", 1);
      cut = 0;
      tornFlat();
    }
    $("shine").classList.add("live");
    state = "transition";
    const token = gen;
    configureDraw();
    display("filigree", true);
    if (transit) {
      sfx("float");
      sweepStart("M196 497 C451 385 297 146 94 268 C-6 329 110 361 195 346");
    }
    if (
      !(await tween(
        transit ? 1030 : 440,
        (p) => {
          const u = smooth(clamp(p / 0.95)),
            v = ease(clamp((p - 0.2) / 0.78)),
            r = smooth(clamp((p - 0.25) / 0.5));
          if (transit) {
            sweepAt(p);
            vis("award", 1 - smooth(clamp(p / 0.35)));
            tf(
              "award",
              "translateY(" + -145 * u + "px) scale(" + (1 - u * 0.4) + ")",
            );
            position(
              195 - 30 * arc(u) * side,
              424 - (424 - readyY) * u,
              0.955 - 0.135 * u,
              -3.8 * side * (1 - u) - 2 * u - 11 * arc(u) * side,
              16 * arc(u),
              22 * side * arc(u),
            );
          } else position(195, readyY, 0.82, -2);
          vis("draw", r);
          tf(
            "art",
            "perspective(1000px) translateY(" +
              235 * (1 - v) +
              "px) rotateX(" +
              26 * (1 - v) +
              "deg) scale(" +
              (0.69 + 0.31 * v) +
              ")",
          );
          tf("drawBottom", "translateY(" + 90 * (1 - v) + "px)");
          vis("drawBottom", smooth(clamp((p - 0.55) / 0.45)));
        },
        token,
      ))
    )
      return;
    tf("art", "none");
    display("award", false);
    display("dropTouch", true);
    state = "ready";
    showActions();
    if (queued) {
      queued = false;
      deposit();
      return;
    }
    burst(194, 347, 12);
    announce(
      ticket.name + "، اسحبي الكوبون نحو الفتحة أو اختاري سأضعها لاحقاً.",
    );
  }
  function light(k) {
    $("signal").style.animation = "none";
    $("signal").style.opacity = k;
    $("art").style.filter = k > 0.65 ? "drop-shadow(0 0 11px #ffd57660)" : "";
  }
  function dragTicket(dx, dy) {
    const t = clamp(dy / 118),
      a = smooth(t);
    position(
      195 + clamp(dx, -60, 60) * (1 - a * 0.84),
      readyY + clamp(dy, -39, 99) * (0.91 - 0.05 * t),
      mix(0.82, 0.5, a),
      mix(-2, 0, t) + clamp(dx * 0.105, -6, 6) * (1 - t),
      6 * t,
      0,
    );
    vis("trail", 1 - t * 1.7);
    light(0.3 + 0.7 * t);
    $("drawNote").textContent =
      t > 0.6 ? "أفلتيه الآن ليدخل الصندوق" : "اسحبي الكوبون إلى فتحة الصندوق";
  }
  async function deposit() {
    if (state !== "ready" || busy || phase !== "free") return;
    const token = gen;
    state = "deposit";
    $("shine").classList.remove("live");
    active = null;
    display("dropTouch", false);
    display("trail", false);
    $("depositActions").inert = true;
    $("drawNote").textContent = "جارٍ إيداع الكوبون…";
    sfx("float", 0.8);
    const value = await request("deposit");
    if (!alive || token !== gen) return;
    if (!value) {
      toDraw();
      toast(failure || "تعذّر تأكيد الإيداع. تحقّقي من الاتصال ثم حاولي مجدداً.");
      return;
    }
    const from = pose;
    let entered = false,
      fall = node("use", $("fall"), { href: "#t0", opacity: 0 }),
      impact = false;
    if (
      !(await tween(
        1630,
        (p) => {
          let u = smooth(clamp(p / 0.35)),
            v = smooth(clamp((p - 0.35) / 0.29)),
            b = clamp((p - 0.51) / 0.41),
            s = mix(from.s, 0.41, u),
            y = mix(from.y, 316, u) + 62 * v;
          position(
            mix(from.x, 195, u) + side * arc(u) * (from.y > 260 ? 5 : 26),
            y,
            s,
            mix(from.a, 0, u) + side * arc(u) * (from.y > 260 ? 3 : 11),
            18 * arc(u),
            -8 * arc(u),
          );
          $("coupon").style.clipPath =
            "inset(0 0 " +
            (v > 0 ? Math.max(0, 228 - 74 - (346 - y) / s) : 0) +
            "px 0)";
          if (v > 0 && !entered) {
            entered = true;
            sfx("slot");
            vibrate(8);
            burst(195, 345, 21);
          }
          vis("coupon", 1 - clamp((v - 0.82) * 6));
          vis("drawBottom", 1 - ease(clamp(p / 0.25)));
          light(p < 0.56 ? 0.99 : clamp(1 - (p - 0.56) * 4));
          fall.setAttribute("opacity", b > 0 ? 1 : 0);
          const by = 65 + 93 * (b * b) + 10 * b,
            fx = 200 + 75 * ease(b) + 16 * arc(b),
            w = 1.57 - 0.58 * b;
          fall.setAttribute(
            "transform",
            "translate(" +
              fx +
              "," +
              by +
              ") rotate(" +
              (41 * Math.sin(b * 5.25) - 16 * b + 14 * b * b) +
              ") scale(" +
              w +
              "," +
              (1 - 0.36 * Math.sin(b * 7.6)) * w +
              ")",
          );
          if (p > 0.9 && !impact) {
            impact = true;
            sfx("land");
            vibrate(12);
          }
          let wob = arc(clamp((p - 0.87) / 0.13));
          tf(
            "body3",
            "translateY(" +
              2.5 * wob +
              "px) scale(" +
              (1 + 0.009 * wob) +
              "," +
              (1 - 0.018 * wob) +
              ")",
          );
        },
        token,
      ))
    )
      return;
    phase = "deposited";
    state = "success";
    $("depositActions").inert = false;
    configureDraw(true);
    showActions();
    $("art").style.filter = "";
    sfx("sparkle");
    vibrate([9, 38, 17]);
    burst(195, 442, 39);
    burst(77, 457, 26, "rain");
    burst(313, 465, 26, "rain");
    announce(
      "دخل الكوبون " + ticket.code + " القرعة. فرصكِ الآن " + ticket.count,
    );
    await tween(845, (p) => {
      const v = ease(p),
        amp = Math.sin(p * Math.PI * 1.67) * (1 - p);
      tf("seal", "scale(" + (1 + 0.26 * amp) + ") rotate(" + 10 * amp + "deg)");
      tf("drawTitle", "translateY(" + 17 * (1 - v) + "px)");
      tf("drawNote", "translateY(" + 20 * (1 - v) + "px)");
      vis("drawTitle", v);
      vis("drawNote", v);
      tf("drawBottom", "translateY(" + 50 * (1 - v) + "px)");
      vis("drawBottom", v);
      display("coupon", true);
      vis("coupon", v);
      $("coupon").style.clipPath = "none";
      position(195, 204 + 105 * (1 - v), 0.78 * v, 8 * (1 - v));
      const j = clamp((p - 0.48) / 0.52);
      display("proofStamp", true);
      vis("proofStamp", clamp(j * 3));
      vis("proof", v);
      tf(
        "proofStamp",
        "scale(" + (1 + 1.4 * (1 - ease(j)) - 0.17 * arc(j)) + ")",
      );
    });
    if (gen !== token) return;
    display("coupon", true);
    vis("coupon", 1);
    $("coupon").style.clipPath = "none";
    position(195, 204, 0.78, 0);
    stamp();
  }
  function stamp() {
    display("proofStamp", true);
    tf("proofStamp", "none");
    vis("proofStamp", 1);
    $("shine").classList.add("live");
  }
  function previous() {
    clearVisual();
    vis("garden", 1);
    configureDraw(true);
    showActions();
    display("coupon", true);
    vis("proof", 1);
    state = "success";
    position(195, 204, 0.78);
    tornFlat();
    stamp();
    node("use", $("fall"), {
      href: "#t0",
      transform: "translate(275 168) rotate(-36)",
    });
    announce("هذا الكوبون مُودَع بالفعل. فرصكِ الآن " + ticket.count);
  }
  function bind(id, mode) {
    let el = $(id);
    el.addEventListener("pointerdown", (e) => {
      if (
        active ||
        e.button !== 0 ||
        state !== (mode === "tear" ? "offer" : "ready") ||
        busy
      )
        return;
      e.preventDefault();
      foley.enable(sound);
      $("shine").classList.remove("live");
      let a = loc(e);
      active = { id: e.pointerId, mode, start: a, drag: false, dx: 0, dy: 0 };
      if (mode === "tear") {
        side = a.x >= 195 ? 1 : -1;
        orient();
        lastTip = 0;
        lastTone = -100;
        vis("guide", 0);
        vis("pull", 0.35);
      }
      el.setPointerCapture(e.pointerId);
      sfx("tap", 0.5);
    });
    el.addEventListener("pointermove", (e) => {
      if (!active || active.id !== e.pointerId) return;
      const a = loc(e),
        q = active;
      q.dx = a.x - q.start.x;
      q.dy = a.y - q.start.y;
      if (!q.drag && Math.hypot(q.dx, q.dy) < 6) return;
      if (
        !q.drag &&
        mode === "tear" &&
        Math.abs(q.start.x - 195) < 95 &&
        Math.abs(q.dx) > 4
      )
        side = q.dx < 0 ? 1 : -1;
      q.drag = true;
      if (mode === "tear") {
        const len = clamp(
          side === 1 ? q.start.x - 33 : 357 - q.start.x,
          142,
          303,
        );
        setCut(Math.max(0, (-side * q.dx + 0.43 * Math.max(0, q.dy)) / len));
      } else dragTicket(q.dx, q.dy);
    });
    const up = (e, cancel) => {
      let q = active;
      if (!q || q.id !== e.pointerId) return;
      active = null;
      $("shine").classList.add("live");
      if (mode === "tear") {
        if (!cancel && (!q.drag || cut >= 0.69)) {
          separate(q.drag ? 140 + (1 - cut) * 380 : 1000);
          return;
        }
        const start = cut;
        state = "returning";
        tween(305, (p) => setCut(start * (1 - ease(p)), true)).then((ok) => {
          if (ok) {
            state = "offer";
            side = 1;
            orient();
            setCut(0, true);
          }
        });
      } else {
        if (!cancel && (!q.drag || q.dy >= 72)) {
          deposit();
          return;
        }
        state = "settling";
        tween(340, (p) =>
          dragTicket(q.dx * (1 - ease(p)), q.dy * (1 - ease(p))),
        ).then((ok) => {
          if (ok) {
            state = "ready";
            $("signal").style.animation = "";
            $("signal").style.opacity = "";
          }
        });
      }
    };
    el.addEventListener("pointerup", (e) => up(e, false));
    el.addEventListener("pointercancel", (e) => up(e, true));
    el.addEventListener("lostpointercapture", (e) => up(e, true));
    el.addEventListener("click", (e) => {
      if (e.detail === 0 && !busy) {
        foley.enable(sound);
        if (mode === "tear") separate();
        else deposit();
      }
    });
  }
  bind("tearTouch", "tear");
  bind("dropTouch", "drop");
  function orient() {
    tf("pull", side < 0 ? "translateX(-298px) rotate(180deg)" : "none");
  }
  function kept(enter = false) {
    clearVisual();
    state = "kept";
    vis("garden", 1);
    display("filigree", true);
    display("savedChoice", true);
    announce(
      "حفظنا لكِ الكوبون " +
        ticket.code +
        "، ستجدينه في قرعة المبيعات جاهزاً للإيداع.",
    );
    if (enter) {
      sfx("sparkle", 0.48);
      tween(555, (p) => {
        const v = ease(p);
        vis("savedChoice", v);
        tf(
          "savedChoice",
          "translateY(" + 27 * (1 - v) + "px) scale(" + (0.97 + 0.03 * v) + ")",
        );
      });
      burst(195, 191, 18);
    } else {
      vis("savedChoice", 1);
      tf("savedChoice", "none");
    }
  }
  async function defer(withMotion = true) {
    if (!["free", "saved"].includes(phase)) return;
    if (phase === "saved") return kept();

    const animate = withMotion && state === "ready" && !reduced;
    const token = ++gen;
    phase = "saved";

    state = "saving";
    active = null;
    display("dropTouch", false);
    display("trail", false);
    $("depositActions").inert = true;
    if (animate) {
      const old = pose;
      sfx("float", 0.52);
      if (
        !(await tween(
          610,
          (p) => {
            const v = smooth(p);
            vis("draw", 1 - smooth(clamp(p * 1.7)));
            position(
              mix(old.x, 103, v) - 78 * arc(v),
              mix(old.y, 648, v) - 55 * arc(v),
              mix(old.s, 0.18, v),
              mix(old.a, -9, v) - 21 * arc(v),
              -11 * arc(v),
              -15 * arc(v),
            );
            vis("coupon", 1 - smooth(clamp((p - 0.69) / 0.31)));
          },
          token,
        ))
      )
        return;
    }
    kept(withMotion);
  }

  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  Promise.resolve().then(() => {
    if (alive) send(JSON.stringify({ kind: "ready" }));
  });
  return { receive, leave };
}

const tearMarkup = String.raw`<div id="ticketRoot" lang="ar" dir="rtl" style="visibility:hidden"><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
#ticketRoot{font:16px/1.65 ncTear,Arial,sans-serif;color:#113b28;--line:#d9e2d7;--cream:#fff8e0;--gold:#f8d78a;--forest:#0d492e;--ink:#0b3822;--sx:1}
button{font:inherit;font-weight:700;line-height:1.55;min-height:44px;border:0;border-radius:17px;cursor:pointer;display:flex;justify-content:center;align-items:center;gap:8px;color:inherit;padding:0;background:none;touch-action:manipulation;transition:background .18s,scale .14s}
button:active{scale:.96}button:focus-visible{outline:3px solid #c39028;outline-offset:3px}
h1,h2,p{margin:0}i{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}i svg{height:21px;width:21px;display:block}
[hidden],#ticketRoot[data-theme="jasmine"] .ori,#ticketRoot[data-theme="original"] .jas{display:none!important}
.sr{position:absolute;overflow:hidden;clip-path:inset(50%);width:1px;height:1px;white-space:nowrap}
.brand,.plus{font-family:pcTear,Georgia,serif;letter-spacing:-.7px;font-weight:700;direction:ltr}
em{font-style:normal;color:#98691f}
#home,#scrim,#screens{position:absolute;inset:0}
#scrim{background:linear-gradient(180deg,#001a10ac,#01180fc7 67%,#001a11da);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
#stage{position:absolute;direction:rtl;left:50%;top:50%;width:390px;height:720px;transform:translate(-50%,-50%) scale(var(--sx));transform-origin:center;text-align:center;pointer-events:none}
#stage button{pointer-events:auto}
#garden{position:absolute;inset:-450px;background:linear-gradient(145deg,#032a1b,#0b412a 45%,#07251b 67%);opacity:0;overflow:hidden}
.aurora,.beams,.orbit{position:absolute;top:50%;left:50%;translate:-50% -46%;width:720px;height:880px;background:radial-gradient(ellipse at center,#308754 0%,#145537 30%,#04261c00 65%)}
.beams{mask-image:radial-gradient(ellipse,#fff 2%,transparent 65%);background:repeating-conic-gradient(from -3deg at 50% 50%,#fff1a90f 0deg,transparent 4deg,transparent 12deg);height:850px;width:850px;animation:turn 80s linear infinite}
.orbit{height:520px;width:520px;border-radius:50%;border:1px solid #fdd47121;background:none;box-shadow:0 0 0 6px #d5ff9506,0 0 0 11px #fbd3870c;top:49%}
.orbit.two{width:580px;height:580px;border-style:dashed;opacity:.6}
#voucher{position:absolute;top:66px;left:30px;width:330px;height:330px;transform-origin:center bottom}
#book{position:absolute;inset:0;filter:drop-shadow(0 12px 23px #0004)}
#paper{background:radial-gradient(ellipse 88% 74% at 46% -2%,#255d37,#06331f 72%,#042d20 98%);position:absolute;inset:0;overflow:hidden;border-radius:29px 29px 0 0;border:1px solid #f1d285;box-shadow:inset 1px 2px 6px #ffde8750,inset 0 0 27px #060e09a8;mask-image:radial-gradient(circle 13.5px at 0% 100%,transparent 98%,#000 100%),radial-gradient(circle 13.5px at 100% 100%,transparent 98%,#000 100%);mask-composite:intersect}
#paper:after{content:"";position:absolute;inset:6px 6px 0;border:1px solid #ebca763e;border-bottom:none;border-radius:23px 23px 0 0}
.hero{height:162px;position:relative;width:100%;isolation:isolate}
.lines{position:absolute;inset:0;mask-image:linear-gradient(#000 65%,transparent);background:url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMzAiIGhlaWdodD0iMTc1IiB2aWV3Qm94PSIwIDAgMzMwIDE3NSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZjRjZTcyIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIuNSIgeTE9IjAiIHgyPSIuNSIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IndoaXRlIi8+PHN0b3Agb2Zmc2V0PSIuNzMiIHN0b3AtY29sb3I9IndoaXRlIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSJibGFjayIvPjwvbGluZWFyR3JhZGllbnQ+PG1hc2sgaWQ9Im0iPjxyZWN0IHdpZHRoPSIzMzAiIGhlaWdodD0iMTc1IiBmaWxsPSJ1cmwoI2cpIiBzdHJva2U9Im5vbmUiLz48L21hc2s+PC9kZWZzPjxnIG1hc2s9InVybCgjbSkiPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSgwLjAgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSg1LjYyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDExLjI1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMTYuODc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMjIuNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDI4LjEyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDMzLjc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMzkuMzc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoNDUuMCAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDUwLjYyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDU2LjI1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoNjEuODc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoNjcuNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDczLjEyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDc4Ljc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoODQuMzc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoOTAuMCAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDk1LjYyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDEwMS4yNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDEwNi44NzUgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSgxMTIuNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDExOC4xMjUgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSgxMjMuNzUgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSgxMjkuMzc1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMTM1LjAgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxlbGxpcHNlIGN4PSIxNjUiIGN5PSI4MSIgcng9IjExNSIgcnk9IjcxIiB0cmFuc2Zvcm09InJvdGF0ZSgxNDAuNjI1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMTQ2LjI1IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMTUxLjg3NSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDE1Ny41IDE2NSA4MSkiIHN0cm9rZS13aWR0aD0iLjQyIiBvcGFjaXR5PSIuMzQiLz48ZWxsaXBzZSBjeD0iMTY1IiBjeT0iODEiIHJ4PSIxMTUiIHJ5PSI3MSIgdHJhbnNmb3JtPSJyb3RhdGUoMTYzLjEyNSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDE2OC43NSAxNjUgODEpIiBzdHJva2Utd2lkdGg9Ii40MiIgb3BhY2l0eT0iLjM0Ii8+PGVsbGlwc2UgY3g9IjE2NSIgY3k9IjgxIiByeD0iMTE1IiByeT0iNzEiIHRyYW5zZm9ybT0icm90YXRlKDE3NC4zNzUgMTY1IDgxKSIgc3Ryb2tlLXdpZHRoPSIuNDIiIG9wYWNpdHk9Ii4zNCIvPjxjaXJjbGUgY3g9IjE2NSIgY3k9IjgxIiByPSI5MyIgc3Ryb2tlLXdpZHRoPSIuNiIgc3Ryb2tlLWRhc2hhcnJheT0iMCIgb3BhY2l0eT0iLjYiLz48Y2lyY2xlIGN4PSIxNjUiIGN5PSI4MSIgcj0iOTciIHN0cm9rZS13aWR0aD0iLjYiIHN0cm9rZS1kYXNoYXJyYXk9IjMiIG9wYWNpdHk9Ii42Ii8+PGNpcmNsZSBjeD0iMTY1IiBjeT0iODEiIHI9IjEyOCIgc3Ryb2tlLXdpZHRoPSIuNiIgc3Ryb2tlLWRhc2hhcnJheT0iNCIgb3BhY2l0eT0iLjYiLz48Y2lyY2xlIGN4PSIxNjUiIGN5PSI4MSIgcj0iMTM0IiBzdHJva2Utd2lkdGg9Ii42IiBzdHJva2UtZGFzaGFycmF5PSIwIiBvcGFjaXR5PSIuNiIvPjxwYXRoIGQ9Ik0yNzAuMCA4MS4wTDI4Mi4wIDgxLjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNjkuOSA4NS44TDI3NC45IDg2LjEiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNjkuNiA5MC43TDI4MS41IDkxLjgiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNjkuMCA5NS41TDI3My45IDk2LjIiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNjguMiAxMDAuM0wyODAuMCAxMDIuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTI2Ny4yIDEwNS4wTDI3Mi4xIDEwNi4yIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY2LjAgMTA5LjdMMjc3LjUgMTEzLjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNjQuNiAxMTQuNEwyNjkuMyAxMTYuMCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTI2Mi45IDExOC45TDI3NC4xIDEyMy4zIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjYxLjEgMTIzLjRMMjY1LjYgMTI1LjQiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNTkuMCAxMjcuOEwyNjkuNyAxMzMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTI1Ni43IDEzMi4xTDI2MS4xIDEzNC41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjU0LjMgMTM2LjNMMjY0LjUgMTQyLjYiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNTEuNiAxNDAuM0wyNTUuNyAxNDMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTI0OC44IDE0NC4zTDI1OC40IDE1MS41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjQ1LjggMTQ4LjFMMjQ5LjYgMTUxLjMiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yNDIuNiAxNTEuN0wyNTEuNSAxNTkuOCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIzOS4yIDE1NS4yTDI0Mi44IDE1OC44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjM1LjcgMTU4LjZMMjQzLjggMTY3LjUiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yMzIuMSAxNjEuOEwyMzUuMyAxNjUuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIyOC4zIDE2NC44TDIzNS41IDE3NC40IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjI0LjMgMTY3LjZMMjI3LjIgMTcxLjciIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yMjAuMyAxNzAuM0wyMjYuNiAxODAuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIxNi4xIDE3Mi43TDIxOC41IDE3Ny4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjExLjggMTc1LjBMMjE3LjIgMTg1LjciIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yMDcuNCAxNzcuMUwyMDkuNCAxODEuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIwMi45IDE3OC45TDIwNy4zIDE5MC4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTk4LjQgMTgwLjZMMjAwLjAgMTg1LjMiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xOTMuNyAxODIuMEwxOTcuMCAxOTMuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE4OS4wIDE4My4yTDE5MC4yIDE4OC4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTg0LjMgMTg0LjJMMTg2LjUgMTk2LjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNzkuNSAxODUuMEwxODAuMiAxODkuOSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE3NC43IDE4NS42TDE3NS44IDE5Ny41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTY5LjggMTg1LjlMMTcwLjEgMTkwLjkiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNjUuMCAxODYuMEwxNjUuMCAxOTguMCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE2MC4yIDE4NS45TDE1OS45IDE5MC45IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTU1LjMgMTg1LjZMMTU0LjIgMTk3LjUiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNTAuNSAxODUuMEwxNDkuOCAxODkuOSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE0NS43IDE4NC4yTDE0My41IDE5Ni4wIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTQxLjAgMTgzLjJMMTM5LjggMTg4LjEiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xMzYuMyAxODIuMEwxMzMuMCAxOTMuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEzMS42IDE4MC42TDEzMC4wIDE4NS4zIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTI3LjEgMTc4LjlMMTIyLjcgMTkwLjEiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xMjIuNiAxNzcuMUwxMjAuNiAxODEuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTExOC4yIDE3NS4wTDExMi44IDE4NS43IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTEzLjkgMTcyLjdMMTExLjUgMTc3LjEiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xMDkuNyAxNzAuM0wxMDMuNCAxODAuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEwNS43IDE2Ny42TDEwMi44IDE3MS43IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTAxLjcgMTY0LjhMOTQuNSAxNzQuNCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTk3LjkgMTYxLjhMOTQuNyAxNjUuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTk0LjMgMTU4LjZMODYuMiAxNjcuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTkwLjggMTU1LjJMODcuMiAxNTguOCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTg3LjQgMTUxLjdMNzguNSAxNTkuOCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTg0LjIgMTQ4LjFMODAuNCAxNTEuMyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTgxLjIgMTQ0LjNMNzEuNiAxNTEuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTc4LjQgMTQwLjNMNzQuMyAxNDMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTc1LjcgMTM2LjNMNjUuNSAxNDIuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTczLjMgMTMyLjFMNjguOSAxMzQuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTcxLjAgMTI3LjhMNjAuMyAxMzMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY4LjkgMTIzLjRMNjQuNCAxMjUuNCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY3LjEgMTE4LjlMNTUuOSAxMjMuMyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY1LjQgMTE0LjRMNjAuNyAxMTYuMCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY0LjAgMTA5LjdMNTIuNSAxMTMuMCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTYyLjggMTA1LjBMNTcuOSAxMDYuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTYxLjggMTAwLjNMNTAuMCAxMDIuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTYxLjAgOTUuNUw1Ni4xIDk2LjIiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik02MC40IDkwLjdMNDguNSA5MS44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNNjAuMSA4NS44TDU1LjEgODYuMSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTYwLjAgODEuMEw0OC4wIDgxLjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik02MC4xIDc2LjJMNTUuMSA3NS45IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNNjAuNCA3MS4zTDQ4LjUgNzAuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTYxLjAgNjYuNUw1Ni4xIDY1LjgiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik02MS44IDYxLjdMNTAuMCA1OS41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNNjIuOCA1Ny4wTDU3LjkgNTUuOCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY0LjAgNTIuM0w1Mi41IDQ5LjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik02NS40IDQ3LjZMNjAuNyA0Ni4wIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNNjcuMSA0My4xTDU1LjkgMzguNyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTY4LjkgMzguNkw2NC40IDM2LjYiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik03MS4wIDM0LjJMNjAuMyAyOC44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNNzMuMyAyOS45TDY4LjkgMjcuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTc1LjcgMjUuN0w2NS41IDE5LjQiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik03OC40IDIxLjdMNzQuMyAxOC44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNODEuMiAxNy43TDcxLjYgMTAuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTg0LjIgMTMuOUw4MC40IDEwLjciIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik04Ny40IDEwLjNMNzguNSAyLjIiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik05MC44IDYuOEw4Ny4yIDMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTk0LjMgMy40TDg2LjIgLTUuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTk3LjkgMC4yTDk0LjcgLTMuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEwMS43IC0yLjhMOTQuNSAtMTIuNCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEwNS43IC01LjZMMTAyLjggLTkuNyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEwOS43IC04LjNMMTAzLjQgLTE4LjUiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xMTMuOSAtMTAuN0wxMTEuNSAtMTUuMSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTExOC4yIC0xMy4wTDExMi44IC0yMy43IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTIyLjYgLTE1LjFMMTIwLjYgLTE5LjYiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xMjcuMSAtMTYuOUwxMjIuNyAtMjguMSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTEzMS42IC0xOC42TDEzMC4wIC0yMy4zIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTM2LjMgLTIwLjBMMTMzLjAgLTMxLjUiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNDEuMCAtMjEuMkwxMzkuOCAtMjYuMSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE0NS43IC0yMi4yTDE0My41IC0zNC4wIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTUwLjUgLTIzLjBMMTQ5LjggLTI3LjkiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNTUuMyAtMjMuNkwxNTQuMiAtMzUuNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE2MC4yIC0yMy45TDE1OS45IC0yOC45IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTY1LjAgLTI0LjBMMTY1LjAgLTM2LjAiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xNjkuOCAtMjMuOUwxNzAuMSAtMjguOSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE3NC43IC0yMy42TDE3NS44IC0zNS41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTc5LjUgLTIzLjBMMTgwLjIgLTI3LjkiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xODQuMyAtMjIuMkwxODYuNSAtMzQuMCIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTE4OS4wIC0yMS4yTDE5MC4yIC0yNi4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMTkzLjcgLTIwLjBMMTk3LjAgLTMxLjUiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0xOTguNCAtMTguNkwyMDAuMCAtMjMuMyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIwMi45IC0xNi45TDIwNy4zIC0yOC4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjA3LjQgLTE1LjFMMjA5LjQgLTE5LjYiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yMTEuOCAtMTMuMEwyMTcuMiAtMjMuNyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIxNi4xIC0xMC43TDIxOC41IC0xNS4xIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjIwLjMgLTguM0wyMjYuNiAtMTguNSIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIyNC4zIC01LjZMMjI3LjIgLTkuNyIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIyOC4zIC0yLjhMMjM1LjUgLTEyLjQiIG9wYWNpdHk9Ii40IiBzdHJva2Utd2lkdGg9Ii41NSIvPjxwYXRoIGQ9Ik0yMzIuMSAwLjJMMjM1LjMgLTMuNiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTIzNS43IDMuNEwyNDMuOCAtNS41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjM5LjIgNi44TDI0Mi44IDMuMiIgb3BhY2l0eT0iLjQiIHN0cm9rZS13aWR0aD0iLjU1Ii8+PHBhdGggZD0iTTI0Mi42IDEwLjNMMjUxLjUgMi4yIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjQ1LjggMTMuOUwyNDkuNiAxMC43IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjQ4LjggMTcuN0wyNTguNCAxMC41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjUxLjYgMjEuN0wyNTUuNyAxOC44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjU0LjMgMjUuN0wyNjQuNSAxOS40IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjU2LjcgMjkuOUwyNjEuMSAyNy41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjU5LjAgMzQuMkwyNjkuNyAyOC44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjYxLjEgMzguNkwyNjUuNiAzNi42IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjYyLjkgNDMuMUwyNzQuMSAzOC43IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY0LjYgNDcuNkwyNjkuMyA0Ni4wIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY2LjAgNTIuM0wyNzcuNSA0OS4wIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY3LjIgNTcuMEwyNzIuMSA1NS44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY4LjIgNjEuN0wyODAuMCA1OS41IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY5LjAgNjYuNUwyNzMuOSA2NS44IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY5LjYgNzEuM0wyODEuNSA3MC4yIiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48cGF0aCBkPSJNMjY5LjkgNzYuMkwyNzQuOSA3NS45IiBvcGFjaXR5PSIuNCIgc3Ryb2tlLXdpZHRoPSIuNTUiLz48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgwIDApIiBzdHJva2Utd2lkdGg9Ii44IiBvcGFjaXR5PSIuNzciPjxwYXRoIGQ9Ik03IDc4QzcgNDAgMjMgOSA2NiA3TTcgNTJRMjEgNTEgMjUgMzJRNDAgMjcgNDMgN00xMCA0MFEyOSA0MiAyMyAxOFE3IDIzIDEwIDQwWk0yNSAxMlEyOCAyNiAzNiAxMloiLz48cGF0aCBmaWxsPSIjZmZlNWE2IiBkPSJNMzAgNDVxMCA1IDQgNi00IDEtNCA2IDAtNS00LTYgNC0xIDQtNloiLz48L2c+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMzMwIDApIHNjYWxlKC0xIDEpIiBzdHJva2Utd2lkdGg9Ii44IiBvcGFjaXR5PSIuNzciPjxwYXRoIGQ9Ik03IDc4QzcgNDAgMjMgOSA2NiA3TTcgNTJRMjEgNTEgMjUgMzJRNDAgMjcgNDMgN00xMCA0MFEyOSA0MiAyMyAxOFE3IDIzIDEwIDQwWk0yNSAxMlEyOCAyNiAzNiAxMloiLz48cGF0aCBmaWxsPSIjZmZlNWE2IiBkPSJNMzAgNDVxMCA1IDQgNi00IDEtNCA2IDAtNS00LTYgNC0xIDQtNloiLz48L2c+PC9nPjwvc3ZnPg==) center top/100% auto no-repeat}
.crystal,.originalMark{position:absolute;top:1px;left:50%;margin-left:-80px;height:160px;width:160px;background:var(--atlas) 0 0/200% 200% no-repeat;mask-image:radial-gradient(ellipse closest-side,#000 64%,#000b 78%,transparent 100%)}
.crystal{filter:brightness(1.08)}
.originalMark{background:none;mask-image:none;display:grid;place-items:center;filter:drop-shadow(0 6px 9px #001f1699)}
.originalMark svg{height:116px;width:116px}
.spray,.sprig{position:absolute;background:var(--sprout) center/contain no-repeat;filter:drop-shadow(0 7px 4px #041d15a8)}
.spray.l{left:-10px;top:98px;width:78px;height:75px;transform:rotate(29deg)}
.spray.r{right:-6px;top:18px;width:68px;height:63px;transform:scaleX(-1) rotate(23deg)}
.star{position:absolute;width:26px;height:26px;background:radial-gradient(#fff4a990,transparent 70%);animation:tw 3.8s ease-in-out infinite}
.star:after{content:"";position:absolute;inset:0;background:#fff9da;clip-path:polygon(50% 0,56% 43%,96% 50%,56% 55%,50% 100%,45% 55%,4% 50%,45% 45%)}
.s1{left:96px;top:29px;animation-delay:-.75s}.s2{right:78px;top:110px;animation-delay:-2.7s}.s3{left:178px;top:69px;animation-delay:-1.76s}
.plus{color:#fffaea;font-size:17px;line-height:1.4;letter-spacing:-.4px;display:flex;align-items:center;justify-content:center;gap:4px}
.plus:before,.plus:after{content:"";height:1px;width:37px;background:linear-gradient(90deg,transparent,#edd283);display:block;margin:0 6px}
.plus:after{transform:rotate(180deg)}.plus em{color:#ffda85}
#paper .plus{position:absolute;top:149px;width:100%;font-size:16px}
#paper h2{position:absolute;top:175px;width:100%;font-size:26px;line-height:1.58;color:#fff9e6;text-shadow:0 3px 8px #0005}
.item{position:absolute;inset:226px 25px auto;display:flex;justify-content:space-between;align-items:center;border-top:1px solid #fff5b232;padding-top:10px;color:#fff;font-size:15px;font-weight:700;line-height:1.58}
.delivery{display:flex;align-items:center;text-align:right;gap:10px}.delivery img{width:40px;height:40px}.delivery i svg{width:30px;height:30px;color:#edc571}
.delivery small{display:block;font-size:12px;color:#c9dfcf;font-weight:400}.values{display:flex;align-items:flex-end;flex-direction:column;gap:2px;font-size:14px}.values span{display:flex;align-items:center;gap:3px;color:#c9f3bb;font-size:12px}.values svg{width:16px;height:16px}
#fine{position:absolute;inset:289px 0 auto;font-size:12px;color:#eadcb4}
#paper .ribbon{position:absolute;bottom:0;height:8px;left:0;right:0;background:linear-gradient(0deg,#b2893d30,transparent)}
[data-theme=original] #paper{background:radial-gradient(ellipse 70% 60% at 32% 0,#3e6337,transparent),linear-gradient(145deg,#23543b,#0d4027 68%,#0b3722);box-shadow:none;border-color:#b69e5e;border-radius:21px 21px 0 0}
[data-theme=original] .lines{opacity:.32}
[data-theme=original] #paper:after{display:none}
#coupon{position:absolute;left:23px;top:392px;width:344px;height:228px;transform-origin:172px 74px;z-index:6;filter:drop-shadow(0 16px 13px #00170cb0)}
#print{display:block;width:100%;height:100%}
#seam{position:absolute;top:394px;left:43px;width:304px;height:4px;z-index:7}
.dashes{position:absolute;inset:0;background:repeating-linear-gradient(90deg,#143e29 0px 6px,transparent 6px 12px);border-top:1px dashed #f5d37b}
.guide{position:absolute;height:2px;top:0;right:0;width:100%;background:linear-gradient(90deg,transparent,#fff6bb 50%,transparent) no-repeat 140% 0 / 36% 100%;animation:guide 3.2s ease-in-out infinite}
#pull{position:absolute;right:-15px;top:-16px;border-radius:50%;background:linear-gradient(140deg,#ffedb7,#dfaf57 70%,#f8da84);height:36px;width:36px;box-shadow:0 2px 6px #36240666,inset 1px 1px 1px #fff8bf,0 0 0 4px #fff2be33;color:#18371d;display:grid;place-items:center;border:1px solid #fff1b3}
#pull i{animation:nudge 2s ease-in-out infinite}
#tearTouch,#dropTouch{position:absolute;top:363px;left:21px;width:348px;height:178px;cursor:grab;touch-action:none;z-index:9}
#tearTouch:active,#dropTouch:active{cursor:grabbing}
#tearHelp{position:absolute;top:567px;width:100%;left:0}
.gesture,.actions,.row,.meta{display:flex;align-items:center;justify-content:center;gap:10px}.gesture{color:#fffaed;font-size:16px;text-shadow:0 2px 4px #0006}
.gesture i{color:#ffdc91;animation:nudge 2s infinite}.gesture svg{width:24px;height:24px}
.actions{margin-top:15px;gap:13px}.actions button{font-size:14px;padding:0 12px;color:#f4f9ef}.actions button:first-child{color:#ffe3a6}.actions span{width:1px;height:15px;background:#f9f5df54}.actions i svg{width:19px}
.round{height:44px;width:44px;border-radius:50%;color:white;background:#00190f44;border:1px solid #fff3;z-index:15}
#close,#motion{position:absolute;top:max(9px,env(safe-area-inset-top));right:13px}
#motion{right:auto;left:13px}.round[aria-pressed=true]{background:var(--cream);color:var(--ink)}
#fx{width:390px;height:720px;position:absolute;inset:0;z-index:8;pointer-events:none}
@keyframes tw{0%,44%,100%{opacity:.1;transform:rotate(0deg) scale(.3)}55%{opacity:1;transform:rotate(20deg) scale(1.15)}70%{opacity:0;transform:rotate(70deg) scale(.2)}}
@keyframes nudge{0%,55%,100%{transform:translateX(1px)}70%{transform:translateX(-4px)}84%{transform:translateX(0)}92%{transform:translateX(-2px)}}
@keyframes guide{0%,18%{background-position:160% 0}65%,100%{background-position:-60% 0}}
@keyframes turn{to{rotate:360deg}}
@keyframes pulse{from{opacity:.34}to{opacity:.95}}
#award,#draw{position:absolute;inset:0}
#award .halo{position:absolute;inset:0;background:radial-gradient(circle at 50% 49%,#ffc54d40,transparent 55%)}
.awardRose{width:123px;height:123px;margin:107px auto 14px;filter:drop-shadow(0 10px 13px #00170c6b)}.awardRose>*{width:100%}
#award h2,#draw h2{font-size:33px;color:#fff8dc;line-height:1.6}#award p,#draw p{font-size:16px;color:#e4eddc;margin-top:2px}
#draw .plus{margin-top:34px}#draw h2{font-size:29px;margin-top:8px}#draw p{font-size:15px}
#dropTouch{top:152px;left:40px;width:310px;height:121px}
#art{position:absolute;left:-5px;top:293px;width:400px;height:302px}
#vault{position:absolute;inset:0;overflow:visible;display:block;width:100%;height:100%;direction:ltr}
#signal{animation:pulse 1.15s ease-in-out infinite alternate}#body3,#seal{transform-box:fill-box;transform-origin:center}
.glimmer{animation:pulse 1.6s alternate ease-in-out infinite}.alt{animation-delay:-1s}
#trail{position:absolute;left:155px;top:258px;animation:floatdown 1.8s ease-in-out infinite}
@keyframes floatdown{0%,100%{transform:translateY(-4px);opacity:.6}50%{transform:translateY(3px);opacity:1}}
.ground,.shelf{position:absolute;top:237px;left:6px;width:388px;height:68px;border-radius:50%;border:1px solid #c2a2567d;background:radial-gradient(ellipse at 50% 38%,#8cba7150,#205a36 54%,#0a3625 68%,#c69b4f88 71%,#02271c 74%);box-shadow:0 5px 0 #0a271a,0 6px 0 #ccad6296,0 9px 0 #042217,0 22px 18px #00190fb3}
.shelf{top:249px;height:48px;left:32px;width:336px;background:none;box-shadow:none;border:1px dashed #f6d99868}
.sprig{width:83px;height:83px;top:184px;left:0;rotate:18deg}.sprig.b{left:auto;right:0;transform:scaleX(-1);top:207px;rotate:-32deg;width:95px;height:95px}
[data-theme=original] .sprig{background-image:var(--leaf);filter:brightness(.92);width:70px;left:7px;rotate:-24deg}
[data-theme=original] .sprig.b{left:auto;right:6px;rotate:20deg}
#drawBottom{position:absolute;top:621px;left:28px;width:334px}
.goldButton{width:100%;background:linear-gradient(110deg,#e6ba67,#ffe9ac 42%,#e4b762);color:#143b25;border:1px solid #ffecb3;box-shadow:0 6px 16px #00180844,inset 0 1px #ffefbd;min-height:51px;font-size:16px}
[data-theme=original] .goldButton{background:#e2ba68}
.meta{font-size:12.5px;color:#e9e9d3;margin-top:10px;gap:14px}
.meta b{font-size:16px;color:#ffe7a3;margin-right:3px}
.meta span+span{border-right:1px solid #e5ecbe50;padding-right:14px}
#entryLine{display:flex;justify-content:center;align-items:center;gap:12px;font-size:14px;color:#f8e8bf;margin:0 0 12px}
#entryLine span{border-right:1px solid #e5ecbe50;padding-right:15px}#entryLine>b{letter-spacing:1.5px;font:700 17px Arial;color:white}#entryLine i{color:#bdf0a3}
.quiet{border:1px solid #fff5;min-height:50px;min-width:106px}
#receipt .goldButton b{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#16412b;color:white;font-size:14px}
#bubble{background:#fffae9;color:#193e2d;border-radius:20px;padding:9px 17px;box-shadow:0 6px 30px #00160836}
.reduced *{animation:none!important;transition:none!important}.reduced #signal{opacity:.8}
#thread{position:absolute;inset:0;width:390px;height:720px;z-index:5;pointer-events:none;overflow:visible}
#needle,#goldTip{position:absolute;z-index:8;top:0;left:0;pointer-events:none;width:45px;height:45px;translate:-50% -50%;background:radial-gradient(circle,#fff 0%,#fffbd8 4%,#ffd7689e 14%,#edab3628 39%,transparent 70%)}
#needle:after,#goldTip:after{content:'';position:absolute;inset:5px;background:#fffad2;clip-path:polygon(50% 0,54% 44%,100% 50%,54% 56%,50% 100%,46% 56%,0 50%,46% 44%)}
#filigree{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1}
#filigree b{position:absolute;width:3px;height:3px;border-radius:50%;background:#ffe6aa;box-shadow:0 0 6px #ffbe42;animation:dust 5s infinite linear}
@keyframes dust{0%{transform:translate(0,50px) scale(.3);opacity:0}25%{opacity:.6}75%{opacity:.4}100%{transform:translate(14px,-60px) scale(1.2);opacity:0}}
#draw,#award,#voucher{z-index:2}
#shine{position:absolute;left:19px;top:12px;width:306px;height:123px;overflow:hidden;border-radius:15px 15px 10px 10px;opacity:0}
#shine:after,.foil:after{content:'';position:absolute;inset:0;background:linear-gradient(113deg,transparent 28%,#fff7cb36 39%,#fffef7a8 46%,#fff5 48%,transparent 53%,#fffdc74a 57%,transparent 62%);animation:glint 5s cubic-bezier(.52,.09,.24,.85) infinite}
#shine.live{opacity:.74}.foil{position:absolute;inset:0;overflow:hidden;border-radius:29px 29px 18px 18px;pointer-events:none;opacity:.27;mask-image:radial-gradient(ellipse 65% 50% at 50% 14%,#000,transparent)}
.foil:after{animation-delay:-.15s}
@keyframes glint{0%,5%{transform:translateX(-95%)}32%,100%{transform:translateX(95%)}}
#award .halo{top:2%;background:radial-gradient(ellipse 60% 32% at 50% 27%,#ffdd8055,transparent 65%)}
#award .halo:before,#award .halo:after{content:"";position:absolute;width:210px;height:210px;left:90px;top:45px;border-radius:50%;background:url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0xMDUgLTEwNSAyMTAgMjEwIiBzdHJva2U9IiNmZmRhNzUiIGZpbGw9Im5vbmUiIHN0cm9rZS13aWR0aD0iLjUiPjxnIHRyYW5zZm9ybT0icm90YXRlKDApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDEwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgyMCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMzApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDQwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSg1MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoNjApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDcwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSg4MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoOTApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDEwMCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMTEwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgxMjApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDEzMCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMTQwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgxNTApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDE2MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMTcwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgxODApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDE5MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMjAwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgyMTApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDIyMCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMjMwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgyNDApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDI1MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMjYwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgyNzApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDI4MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMjkwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgzMDApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDMxMCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMzIwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48ZyB0cmFuc2Zvcm09InJvdGF0ZSgzMzApIj48cGF0aCBkPSJNMCAtNTJRNDUgLTgyIDAgLTEwMFEtNDUgLTgyIDAgLTUyIiBvcGFjaXR5PSIuNzIiLz48Y2lyY2xlIGN5PSItMTAzIiByPSIxIiBmaWxsPSIjZmZlNjg3Ii8+PC9nPjxnIHRyYW5zZm9ybT0icm90YXRlKDM0MCkiPjxwYXRoIGQ9Ik0wIC01MlE0NSAtODIgMCAtMTAwUS00NSAtODIgMCAtNTIiIG9wYWNpdHk9Ii43MiIvPjxjaXJjbGUgY3k9Ii0xMDMiIHI9IjEiIGZpbGw9IiNmZmU2ODciLz48L2c+PGcgdHJhbnNmb3JtPSJyb3RhdGUoMzUwKSI+PHBhdGggZD0iTTAgLTUyUTQ1IC04MiAwIC0xMDBRLTQ1IC04MiAwIC01MiIgb3BhY2l0eT0iLjcyIi8+PGNpcmNsZSBjeT0iLTEwMyIgcj0iMSIgZmlsbD0iI2ZmZTY4NyIvPjwvZz48L3N2Zz4=) center/contain;animation:turn 60s linear infinite;opacity:.83;mask-image:linear-gradient(#000 66%,transparent 95%)}
#award .halo:after{animation-direction:reverse;animation-duration:85s;rotate:6deg;opacity:.55}
.awardRose{position:relative;z-index:1}
#draw h2,#award h2,#award p,#draw p{position:relative}
#draw p{padding:0 4px}
#heroGlare{position:absolute;top:20px;left:99px;width:130px;height:123px;z-index:4;overflow:hidden;border-radius:50%;mask-image:radial-gradient(#000 30%,transparent 71%)}
#heroGlare:after{position:absolute;content:"";inset:0;background:linear-gradient(115deg,transparent 34%,#fffdc8aa 47%,transparent 61%);animation:glint 4.5s infinite ease-in-out}
#award .awardRose{animation:drift 2.9s infinite ease-in-out}
@keyframes drift{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-5px) rotate(3deg)}}
#trail{z-index:2}
#draw .proof{position:absolute;top:268px;left:0;width:100%;text-align:center;display:flex;gap:10px;align-items:center;justify-content:center;color:#f5deaa;font-size:13px}
.proof:before,.proof:after{content:"";width:38px;height:1px;background:#ebd29369}
#proofStamp{z-index:7;position:absolute;top:170px;left:86px;width:69px;height:69px;border-radius:50%;border:2px solid #ffdb7b;box-shadow:inset 0 0 0 3px #0a432a,inset 0 0 0 4px #e1c474,0 3px 6px #00241746;color:#ffedb1;display:flex;align-items:center;justify-content:center;flex-direction:column;background:radial-gradient(circle at 40% 23%,#246442,#032b1d);rotate:-13deg;font-size:14px;font-weight:700}
#proofStamp i svg{stroke-width:3;width:23px;height:23px}
.reduced #heroGlare,.reduced #filigree,.reduced .foil,.reduced #shine{display:none}
.reduced *:before,.reduced *:after{animation:none!important}
#fx,#print{direction:ltr}
#stage button[disabled]{pointer-events:none}
#proofStamp{box-shadow:inset 0 0 0 2px #16402a,inset 0 0 0 3px #e1c474,0 2px 5px #0004}
#seam{touch-action:none}
#pull{pointer-events:none}
#thread[hidden]{display:none!important}
.cinema .themes button:before{width:30px;height:30px}
#sweep{filter:drop-shadow(0 0 3px #f5c05a)}
/* Finish the same eight-leaf emblem used on the coupon. */
[data-theme=original] .lines{
  opacity:.36;
  mask-image:linear-gradient(#000 63%,transparent),radial-gradient(circle at 50% 81px,transparent 52px,#0009 86px,#000 120px);
  mask-composite:intersect;
}
[data-theme=original] .originalMark{
  top:-1px;background:radial-gradient(ellipse closest-side at 48% 46%,#deed9045 14%,#afd56129 56%,transparent 100%);
  filter:none;
}
.foliage{
  display:block;position:relative;width:123px;height:123px;isolation:isolate;
}
.foliage img{display:block;width:100%;height:100%;object-fit:contain}
.originalMark .foliage img{
  filter:drop-shadow(0 1.3px .35px #795422) drop-shadow(0 4px 3.4px #001d13a3);
}
[data-theme=original] #award .awardRose{
  filter:drop-shadow(0 1.4px .46px #71501a) drop-shadow(0 5px 4.5px #001e16a8)
}
.foliage:after{
  content:"";position:absolute;inset:0;pointer-events:none;
  mask:var(--petal-stencil) center/contain no-repeat;
  background:linear-gradient(118deg,transparent 39%,#f3e9a054 44%,#fff8d6a1 47%,#ffffef96 48%,#fff7b94d 51%,transparent 57%) no-repeat;
  background-size:330% 100%;background-position:112% 0;
  animation:leafSweep 5.8s cubic-bezier(.38,0,.27,1) .46s infinite;
  mix-blend-mode:screen;
}
@keyframes leafSweep{0%{background-position:111% 0}32%,100%{background-position:-11% 0}}
[data-theme=original] #heroGlare,[data-theme=original] #paper .s3{display:none}
[data-theme=original] #paper .s1{top:35px;left:105px;width:18px;height:18px;animation-delay:-.68s}
[data-theme=original] #paper .s2{top:93px;right:95px;width:17px;height:17px;animation-delay:-2.3s}
[data-theme=original] #paper .foil{opacity:.13}
.reduced .foliage:after{display:none}
[data-theme=original] #seal .ori{filter:drop-shadow(0px 1.3px 1px #65471969)}


/* Retain the approved opening and box, with a second choice beside the direct action. */
#depositActions .decision{display:grid;grid-template-columns:1.19fr 1fr;gap:9px}
.decision button{font-size:15.4px;min-height:53px;gap:6px;white-space:nowrap}
.decision [data-op=defer]{color:#fff1c9;border:1px solid #f7d58a85;background:#ffffff0a}
.decision [data-op=defer] i{color:#ffdd8d}
.decision i svg{width:19px;height:19px}
#depositActions .meta{margin-top:8px}
#depositActions .meta b{margin-right:4px}
#depositActions .decision button:disabled{opacity:.65}
#savedChoice{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;isolation:isolate}
#savedChoice .halo{position:absolute;top:18px;left:20px;width:350px;height:244px;background:radial-gradient(ellipse,#f9b64538,transparent 70%);z-index:-1}
#savedChoice .plus{margin:12px 0 0}
#savedChoice h2{font-size:29px;line-height:1.7;color:#fff6dc;margin:10px 0 0}
#savedChoice p{font-weight:500;color:#eef6e7;line-height:1.85;font-size:15.5px;margin:2px 0 12px}
#savedChoice .awardRose{margin:0 auto;position:relative;width:115px;height:115px}
#savedChoice .awardRose .foliage{width:100%;height:100%}
#savedChoice .awardRose>img{object-fit:contain;height:100%}
#savedChoice .awardRose .kept{position:absolute;width:36px;height:36px;bottom:2px;right:-3px;display:grid;place-items:center;border-radius:50%;color:#183a24;background:linear-gradient(135deg,#fff8d4,#efbd5b);border:2px solid #2f5335;box-shadow:0 2px 10px #021b0b66}
#savedChoice .kept svg{width:21px;height:21px;stroke-width:2.8}
.keepId{display:flex;align-items:center;gap:12px;padding:8px 14px;font-size:14px;color:#f6f3db;line-height:1.5}
.keepId b{font:700 16px Arial;letter-spacing:1px;color:#ffdf91}
.keepId span{height:16px;border-right:1px solid #eddfa96b}
#savedChoice .keepAction{display:flex;flex-direction:column;width:324px;gap:12px;margin-top:21px}
#savedChoice .keepAction .row{font-size:14px;color:#f1e0ac;justify-content:space-between}
#savedChoice .keepAction .row:before,#savedChoice .keepAction .row:after{content:'';flex:1;height:1px;background:linear-gradient(90deg,transparent,#e7c97375)}
#savedChoice .keepAction .row:after{rotate:180deg}
#savedChoice .goldButton{justify-content:space-between;padding:0 15px;min-height:61px}
#savedChoice .goldButton span{display:flex;align-items:center;gap:9px}
#savedChoice .goldButton small{font-weight:600;font-size:13px}
#savedChoice .moreInbox{margin-top:10px;color:#ffedc3;font-size:15px;padding:0 14px}
#savedChoice .storageNote{font-size:12px;line-height:1.7;color:#f1ede2;max-width:300px;margin-top:9px}

#ticketRoot{position:absolute;inset:0;direction:rtl;text-align:center;overflow:hidden}
#ticketScroll{position:absolute;inset:0;overflow:auto;overscroll-behavior:contain}
#phone{display:block;position:relative;isolation:isolate;overflow:hidden;width:100%;height:100%;min-height:555px;color:#fffdf1;user-select:none;-webkit-user-select:none;touch-action:manipulation}
#scrim{background-color:#001c106b}
#draw h2,#award h2,.caption,.values div,#fine{white-space:nowrap}
#draw h2,#award h2{max-width:350px;overflow:hidden;text-overflow:ellipsis;margin-inline:auto}
#award p{padding:0 14px;max-height:54px;overflow:hidden}
#bubble,#pending{position:absolute;z-index:20;top:calc(max(9px,env(safe-area-inset-top)) + 56px);left:50%;translate:-50% 0;width:max-content;max-width:93%;font-size:14px;overflow-wrap:anywhere;pointer-events:none}
#pending{border-radius:16px;color:#143b25;background:#fff3cc;padding:8px 16px}
#fine{left:10px;right:10px}#fine,.caption,.values div{white-space:nowrap}.values div{min-width:0}
#depositActions .meta{font-size:12px;gap:10px;white-space:nowrap}
#depositDeadline{padding-inline-start:9px}
#stage button:focus-visible{outline-color:#fff3c3}
#stage .actions button,#close,#motion{min-height:48px}
#motion,#close{width:48px}
#savedChoice p{max-width:360px}
#savedChoice .moreInbox{min-height:54px}
@media(max-width:360px),(max-height:645px){#stage .actions button,#depositActions button{min-height:60px}}

</style>
<svg width="0" height="0" aria-hidden="true" style="position:absolute;overflow:hidden"><defs><radialGradient id="leaf" cx=".45" cy=".35" r=".7"><stop offset="0.0%" stop-color="#c9f49c" stop-opacity="1"/><stop offset="33.33%" stop-color="#83cb56" stop-opacity="1"/><stop offset="66.67%" stop-color="#35833e" stop-opacity="1"/><stop offset="100.0%" stop-color="#135727" stop-opacity="1"/></radialGradient><g id="flower"><path d="M298 992C293 990 278 972 269 959C266 955 263 950 261 948C256 940 251 932 246 922C230 889 231 892 228 881C223 864 222 861 221 855C220 851 219 848 219 847C218 844 216 830 215 823C215 819 215 815 214 812C214 810 214 804 214 799L213 791L219 785L224 779L216 771L208 763L203 767C196 774 194 775 174 772C153 770 146 768 133 764C130 763 126 762 125 761C104 755 75 741 61 732C58 730 54 727 51 725C33 713 16 698 13 690C12 689 12 688 12 684C13 682 13 677 14 674C15 662 18 647 25 623C29 609 39 588 48 571C52 563 54 560 60 551C63 547 71 537 76 531C78 529 81 525 83 523C85 520 89 516 92 514C95 511 101 505 105 501L113 493L104 484C94 474 92 472 84 460C80 455 76 450 75 448C65 436 56 419 49 402C48 398 46 394 45 392C43 388 38 372 36 364C35 361 34 356 33 353C32 349 31 346 31 346C31 345 30 343 30 341C30 339 29 335 29 333C28 330 28 326 28 325C27 321 26 303 25 294C25 283 25 283 31 276C44 262 93 233 116 227C118 226 123 225 127 224C130 222 137 221 142 220C147 218 152 217 155 216C168 213 178 212 193 212C205 212 204 212 211 219L216 223L224 215L233 207L227 201C224 198 222 196 222 195C222 189 224 176 227 161C228 158 228 154 229 151C230 144 232 138 235 129C244 104 246 98 252 87C254 83 256 80 256 80C256 79 257 77 259 74C261 72 263 68 264 67C273 51 290 30 305 17C315 8 316 7 330 10C335 10 340 11 341 11C342 11 345 11 347 12C349 12 353 13 357 13C364 14 373 16 376 17C377 17 379 18 382 19C385 19 388 20 389 21C390 21 395 23 404 26C412 28 415 29 424 34C430 36 435 38 435 38C435 39 438 40 441 42C444 44 448 47 451 48C453 50 457 52 459 53C461 54 463 56 464 56C466 57 474 63 478 66C485 72 490 76 502 88L515 102L526 91C531 86 537 80 538 79C547 72 554 67 556 66C580 52 612 38 627 35C628 34 632 33 636 32C640 31 644 30 645 30C654 28 659 27 666 27C670 26 675 25 677 25C683 24 694 23 702 23L709 23L712 27C720 35 730 48 736 57C737 58 739 62 741 64C742 66 744 70 745 71C746 73 748 77 750 81C755 88 762 102 764 108C765 110 766 114 767 117C768 120 770 125 771 128C776 143 778 149 782 174C784 184 785 192 785 202L785 210L779 216L774 221L783 229L791 238L796 233C803 226 803 226 822 228C837 229 847 231 859 235C863 236 866 237 867 237C868 237 877 240 881 241C883 242 887 244 890 245C894 246 898 248 899 249C901 250 907 253 912 254C916 256 929 264 931 266C932 266 935 268 937 269C942 272 953 279 954 281C955 282 961 286 963 288C964 288 967 290 970 293C985 304 989 311 988 319C988 321 987 325 987 329C987 333 987 338 986 341C986 344 985 348 985 350C985 353 984 356 984 357C984 358 983 361 982 364C976 393 961 431 944 456C934 473 926 481 914 493L903 504L909 511C913 514 917 518 918 518C919 519 930 531 933 535C944 550 958 573 963 585C968 597 975 615 975 617C975 617 975 618 975 619C977 622 985 656 986 665C988 677 989 703 987 706C986 708 981 714 977 717C975 719 971 722 968 724C959 732 955 735 953 737C952 738 949 740 947 741C929 754 887 774 866 779C864 780 860 781 856 782C853 783 849 784 848 784C846 784 843 785 841 785C834 787 818 789 806 789C793 789 794 789 788 783L783 778L774 786L766 795L771 800C777 806 777 806 776 817C776 822 776 827 775 828C775 830 774 835 774 841C769 879 753 916 725 957C717 968 706 981 701 984L698 985L691 985C685 985 677 984 671 983C670 983 667 982 665 982C657 981 646 978 638 976C636 975 633 975 631 974C614 969 595 962 580 954C577 953 574 951 572 950C569 948 565 946 562 944C560 943 558 942 557 942C556 942 554 941 553 940C549 936 546 934 540 930C531 924 525 919 513 907L503 897L497 903C494 906 491 910 490 911C487 915 482 921 478 923C476 925 473 927 471 929C468 931 465 934 463 935C462 936 459 938 457 940C454 943 442 951 437 953C435 954 430 957 427 959C416 965 381 979 369 982C368 982 364 983 361 984C357 985 353 986 351 986C349 987 344 987 340 988C336 989 331 990 328 990C326 991 322 991 321 991C317 992 300 992 298 992Z" fill="#fff9df" stroke="none" stroke-width="1" /><path d="M298 988C293 986 281 972 272 959C270 955 266 950 265 948C259 940 254 932 250 922C233 889 234 892 231 881C226 864 225 861 224 855C223 851 222 848 222 847C222 844 219 830 219 823C218 819 218 815 218 812C217 804 217 791 217 790C219 789 224 788 229 789C234 789 241 788 254 787C268 785 292 780 302 777C324 770 354 756 365 749C367 747 370 746 371 745C375 743 383 737 390 731C394 728 405 721 406 721C407 721 407 724 407 729C407 738 408 744 412 760C413 764 415 769 415 773C416 776 417 780 417 781C418 783 419 786 419 789C421 798 429 818 432 823C433 824 435 829 438 834C445 849 455 865 465 878C467 881 471 885 472 887C475 891 482 899 486 904C489 907 489 908 486 912C483 915 480 918 474 923C471 925 468 928 467 929C466 930 464 931 463 932C461 933 459 935 457 936C454 939 442 947 437 950C435 951 430 953 427 955C416 961 381 975 369 978C368 979 364 980 361 981C357 981 353 982 351 983C349 983 344 984 340 985C336 986 331 986 328 987C326 987 322 988 321 988C317 989 300 989 298 988ZM689 982C685 981 677 980 673 980C670 979 667 979 665 978C657 977 646 975 638 973C636 972 633 971 631 971C614 966 595 959 580 951C577 949 574 947 572 947C569 945 565 943 562 941C560 940 558 939 557 938C556 938 554 937 553 937C549 933 546 931 540 927C529 920 518 910 518 908C518 906 521 902 524 898C525 896 530 890 534 884C538 879 542 873 543 872C548 866 551 861 554 855C556 851 559 846 560 844C563 839 568 829 570 824C571 822 571 820 572 820C572 820 574 815 576 809C582 794 588 767 590 751C590 748 590 744 591 742C591 741 591 738 591 737C592 736 592 735 592 734C593 734 597 737 603 741C611 748 613 750 616 751C617 752 622 755 625 758C637 765 640 768 643 769C644 769 650 772 656 775C662 778 668 781 671 782C681 786 684 787 690 789C704 794 711 796 714 796C716 797 720 798 723 798C735 801 750 803 761 804C771 804 772 804 773 807C773 809 773 823 772 828C772 830 771 835 770 841C765 879 750 916 721 957C721 959 717 963 714 967C702 982 701 982 689 982ZM501 893C500 893 498 890 496 888C494 885 491 881 490 879C489 878 486 874 484 871C482 869 479 865 478 864C477 862 475 859 473 856C472 854 470 851 469 849C466 843 462 837 461 833C460 831 457 824 454 819C448 806 445 798 442 785C440 779 438 773 437 770C434 760 431 745 428 727C428 721 428 704 428 701C429 698 433 693 446 678C454 668 459 661 462 655C464 653 467 647 469 644C474 636 477 630 481 620C488 604 489 601 494 587L498 577L499 580C499 583 502 593 503 597C504 598 505 602 506 606C508 609 509 615 510 618C513 626 526 652 532 663C534 665 536 668 537 670C538 673 541 677 546 683C547 685 550 688 551 689C555 696 558 699 562 703C567 709 571 714 572 717C573 723 567 763 564 774C563 776 562 781 560 786C556 802 555 807 548 821C547 824 545 829 543 831C538 844 524 867 518 876C516 879 513 882 512 883C507 890 503 894 501 893ZM796 785C793 785 793 785 793 778C793 774 792 768 792 765C791 761 791 755 791 752C790 742 786 725 782 709C776 692 775 686 772 679C766 663 764 660 758 648C756 645 753 641 751 637C749 632 746 629 737 616C729 605 728 604 730 604C731 604 734 604 737 603C739 603 744 602 746 601C756 600 765 598 778 594C780 594 784 593 785 593C787 592 790 592 792 591C794 591 797 590 800 589C804 588 815 584 826 579C829 577 835 574 839 572C842 571 847 568 849 567C851 566 854 564 855 563C859 561 867 555 871 552C873 550 876 548 878 547C879 546 882 545 883 543C885 542 889 539 892 537C895 534 900 530 903 527C912 520 912 520 914 520C916 520 918 522 923 528C934 539 952 569 959 585C964 597 971 615 971 617C971 617 972 618 972 619C973 622 981 656 982 665C984 676 985 703 984 706C983 708 980 711 977 714C975 715 971 718 968 721C959 729 955 732 953 734C952 734 949 736 947 738C929 751 887 771 866 776C864 776 860 777 856 778C853 779 849 780 848 780C846 781 843 781 841 782C831 785 807 786 796 785ZM756 784C736 782 722 779 704 772C699 771 694 769 691 768C685 766 674 762 671 760C670 759 667 758 663 756C660 754 656 752 655 751C654 751 652 749 650 749C648 748 646 746 644 745C643 744 639 743 637 741C623 733 613 726 600 713C593 706 593 706 592 699C592 696 591 690 591 687C591 684 590 679 590 675C590 671 589 666 589 664C587 651 585 641 584 638C584 637 583 634 582 632C578 615 569 594 556 569C552 562 552 562 556 564C561 566 570 570 576 574C587 580 607 588 614 589C618 590 631 594 634 595C635 595 638 596 641 597C645 598 648 599 658 600C660 601 664 601 666 602C670 603 671 603 681 603C699 603 702 604 712 617C717 625 719 626 722 631C728 639 730 643 733 648C736 653 737 656 744 669C746 671 748 676 750 680C751 683 753 687 753 688C757 696 761 709 765 725C767 729 768 738 768 740C768 740 769 742 769 744C771 753 772 761 772 764C772 766 773 769 773 771C774 777 774 783 773 784C771 785 764 785 756 784ZM173 769C153 766 145 764 133 760C130 760 126 758 125 758C104 752 75 738 61 728C58 726 54 723 51 721C33 709 19 697 16 690C15 689 15 688 16 684C16 682 17 677 17 674C18 665 21 651 24 640C30 617 31 615 37 599C46 579 60 555 71 541C73 538 76 535 78 533C80 531 85 525 90 519C91 518 94 515 97 512C103 507 103 507 110 513C113 516 118 520 121 523C124 525 129 528 132 531C135 533 140 537 143 538C145 540 150 543 152 544C155 546 160 549 165 552C169 554 174 557 175 558C178 560 184 562 194 566C205 571 207 572 215 574C220 576 226 578 230 579C239 581 243 582 252 584C266 586 275 588 275 590C275 590 274 592 273 593C271 595 270 597 269 598C268 599 266 602 263 605C258 610 245 629 240 639C233 650 218 682 214 692C209 707 207 715 205 731C204 735 203 740 203 742C202 745 201 747 200 760C199 768 199 769 196 769C192 770 184 770 173 769ZM219 767C219 762 221 751 221 749C222 748 222 746 222 745C222 740 230 710 234 701C234 700 235 697 236 694C237 691 240 685 241 682C248 668 249 665 252 661C253 659 256 653 258 649C260 645 264 639 266 635C269 632 272 627 273 625C278 618 281 615 288 608C292 604 297 598 299 596C303 593 304 591 307 590L310 588L325 588C338 588 340 588 345 587C347 586 353 586 357 585C371 583 378 581 398 575C403 573 409 571 411 571C413 570 417 568 420 567C424 565 427 564 428 563C429 563 431 562 433 561C434 561 437 560 439 558C442 557 443 557 444 557C444 557 441 564 438 570C436 574 434 578 431 587C429 590 427 595 426 597C424 601 419 618 418 624C417 627 416 631 416 633C415 636 414 641 413 645C410 659 408 669 408 678C407 688 407 689 402 695C399 697 396 701 394 702C393 703 390 705 389 706C382 712 372 720 366 724C362 727 350 734 349 734C349 734 344 737 337 740C331 743 324 746 322 747C321 748 318 749 316 750C314 750 311 752 309 753C307 753 304 755 302 756C295 759 290 761 273 764C269 765 265 766 263 766C262 766 259 767 257 767C246 769 234 770 224 770L219 770L219 767ZM567 677C560 671 538 632 528 610C526 604 519 583 516 571C514 561 510 539 511 537C511 536 518 543 522 549C527 556 538 577 542 584C551 603 552 606 554 614C555 617 557 622 559 626C561 633 566 650 566 654C566 656 567 659 568 662C569 667 569 678 569 678C568 678 567 678 567 677ZM431 661C432 656 433 651 433 647C434 641 436 634 437 630C438 629 439 625 440 621C443 610 444 606 449 595C451 592 453 587 454 584C461 567 470 550 482 535C485 532 486 530 487 530C488 530 489 531 487 538C485 547 483 556 482 560C481 565 479 573 477 578C475 584 469 597 468 599C468 601 466 604 465 607C463 612 459 620 456 627C453 633 443 649 438 656C432 663 430 665 431 661ZM711 584C709 584 708 583 705 580C703 578 699 575 697 573C690 567 687 565 683 561C677 555 675 554 666 548C650 537 648 536 641 533C638 531 633 528 630 526C625 523 620 520 611 517C607 516 599 514 593 512C588 510 581 508 579 507C575 506 575 506 578 505C580 504 585 502 590 501C594 499 600 497 603 497C605 496 608 495 609 494C610 494 614 492 618 491C631 485 635 484 644 479C660 470 674 461 693 447C694 445 699 442 702 439C705 436 709 432 710 432C711 431 713 430 713 429C719 424 726 423 739 426C745 427 752 429 755 429C758 429 765 431 769 432C770 432 774 433 778 434C786 436 804 442 809 445C810 445 812 446 814 447C818 448 838 458 842 460C843 461 846 463 848 464C851 465 855 468 857 469C860 470 863 472 864 473C866 474 870 478 875 482C881 488 884 490 887 492C895 497 900 501 900 504C900 508 891 516 871 531C863 536 846 546 833 552C830 553 825 556 822 558C807 566 790 572 781 574C778 574 775 575 773 576C766 577 753 579 744 581C742 581 738 582 735 582C723 585 715 586 711 584ZM675 582C674 582 671 582 668 582C665 581 661 581 660 580C658 580 656 579 654 579C649 578 635 576 633 575C632 574 631 574 630 574C629 574 605 566 600 564C597 563 593 561 591 560C583 557 577 554 571 550C568 548 563 545 560 544C551 540 548 538 545 536C544 534 541 532 538 530C532 526 527 521 525 518L524 516L528 516C530 516 533 516 535 516C537 516 540 517 541 517C543 517 558 520 562 521C563 521 566 522 568 522C574 524 587 528 593 531C594 531 596 532 598 533C610 537 618 541 625 545C628 547 632 549 634 550C637 552 642 555 646 559C647 560 650 562 653 564C658 566 667 572 670 575C671 575 673 577 675 579C680 583 680 584 675 582ZM289 569C286 569 283 568 275 567C273 567 269 566 266 566C259 565 253 564 236 559C230 558 218 553 214 551C211 550 204 547 195 543C173 534 167 531 162 528C152 521 146 517 140 513C134 510 122 499 120 496C118 493 124 488 151 471C161 465 170 461 189 453C211 444 238 437 263 434C277 432 279 432 287 432C297 432 297 432 305 440C309 444 313 447 316 449C318 451 321 453 322 454C326 456 334 462 337 463C338 464 340 466 342 467C347 470 357 477 360 478C362 478 366 481 370 483C378 486 385 489 393 493C395 493 402 496 409 498C416 501 422 503 422 503C422 503 415 506 404 510C400 511 394 513 392 514C389 515 385 517 382 518C373 521 346 534 343 536C343 537 340 538 337 540C330 544 322 549 321 551C320 551 317 553 315 555C313 557 309 560 306 562C297 570 296 570 289 569ZM332 568C332 567 337 563 352 554C359 549 373 542 379 539C400 529 409 526 426 522C432 521 439 519 441 519C443 518 445 518 445 518C446 518 448 517 451 516C457 515 472 514 472 514C472 517 462 525 444 535C437 540 435 541 432 542C431 542 427 544 423 546C415 549 410 551 402 553C399 553 395 555 393 556C383 559 368 563 356 564C354 565 351 565 349 565C348 566 345 566 342 566C340 567 337 567 336 568C333 568 332 568 332 568ZM527 493C527 492 527 490 535 483C546 472 556 465 572 457C574 456 580 454 584 451C588 449 592 447 592 447C593 447 596 446 600 444C611 439 631 433 641 432C643 431 646 431 649 430C651 430 654 429 656 429C659 428 667 427 676 425C680 425 685 425 685 426C685 427 675 436 671 439C662 446 654 451 644 456C640 458 634 461 631 463C626 467 612 474 607 475C605 476 603 477 601 477C594 481 582 485 575 486C574 486 569 487 564 489C555 491 546 492 538 493C535 493 532 494 530 494C528 494 527 494 527 493ZM463 492C461 492 458 491 455 491C449 490 442 488 437 487C434 486 431 485 429 485C427 484 425 484 424 484C422 483 420 482 417 482C415 481 411 480 407 478C396 473 388 469 382 466C376 464 369 461 362 457C354 454 344 447 337 441C331 434 331 434 333 434C338 435 344 436 348 437C351 438 356 439 360 440C368 442 373 444 379 446C394 450 398 452 403 454C405 455 408 456 408 457C415 459 442 473 449 479C451 480 454 482 455 482C456 483 458 484 460 485C461 487 464 488 465 489C466 490 467 491 467 492C467 493 467 493 463 492ZM906 485C904 482 899 478 897 476C894 474 891 471 890 470C885 466 875 458 875 458C874 456 866 451 861 449C859 448 854 445 852 444C835 433 816 425 803 421C796 419 788 416 777 413C769 410 764 409 753 408C744 406 738 405 737 404C737 403 739 400 749 386C758 375 763 365 775 340C785 318 792 296 796 276C796 271 797 266 798 264C799 258 800 245 800 241C800 229 800 229 822 231C837 233 847 235 859 238C863 239 866 240 867 240C868 240 877 243 881 245C883 245 887 247 890 249C894 250 898 252 899 252C901 253 907 256 912 258C916 259 929 267 931 269C932 270 935 271 937 273C943 276 953 283 954 284C955 285 958 288 963 291C980 302 986 310 985 319C984 321 984 325 984 329C984 333 983 338 983 341C982 344 982 348 982 350C981 353 981 356 981 357C980 358 980 361 979 364C974 388 962 419 948 445C942 456 924 480 918 486C913 491 913 491 906 485ZM488 481C481 475 459 437 451 418C440 393 436 382 434 367C433 364 432 359 432 356C429 345 427 321 429 321C429 321 431 324 434 327C445 340 457 361 467 386C468 388 470 392 471 395C476 405 481 420 482 429C483 431 484 435 484 437C485 439 485 442 485 443C485 445 486 448 487 451C489 461 490 467 490 475C490 483 490 483 488 481ZM103 479C101 478 96 472 87 460C84 455 80 450 78 448C69 436 59 419 53 402C51 398 50 394 49 392C47 388 42 372 40 364C39 361 37 356 36 353C35 349 34 346 34 346C34 345 34 343 33 341C33 339 32 335 32 333C32 330 31 326 31 325C29 315 28 286 29 283C32 276 48 264 79 247C94 239 106 233 116 230C118 230 123 228 127 227C130 226 137 224 142 223C147 222 153 220 156 220C173 215 203 214 205 217C205 218 206 220 206 223C206 246 209 274 214 292C215 295 216 299 217 301C218 307 225 326 229 335C231 340 233 344 233 344C233 345 244 366 245 368C247 371 252 379 257 385C259 388 261 392 263 394C265 397 268 401 271 404C277 412 277 412 271 412C270 412 266 413 263 413C260 414 256 414 255 414C251 414 244 415 238 417C235 418 231 419 229 419C227 419 224 420 222 420C220 421 216 422 213 423C210 423 206 424 204 425C202 426 199 427 198 427C195 428 183 433 181 434C180 435 179 436 178 436C167 439 134 459 117 471C112 475 105 480 105 480C104 480 104 480 103 479ZM511 475C511 473 513 457 514 452C515 450 516 445 517 440C522 424 524 416 527 408C530 400 542 377 544 374C544 373 545 371 546 370C547 367 551 360 553 358C554 357 556 354 559 350C561 347 564 343 565 342C566 340 569 337 570 335C576 327 583 320 584 320C586 320 584 336 582 344C581 347 580 353 579 358C577 367 573 381 568 391C567 393 566 397 565 399C560 411 557 419 552 426C550 430 547 435 546 437C541 448 527 466 517 473C513 476 512 477 511 475ZM443 454C422 441 395 429 377 424C373 423 368 422 366 421C360 419 355 418 341 416C336 416 330 414 326 414C316 411 314 411 311 411C306 411 301 408 293 398C291 394 287 389 284 387C279 381 278 379 276 375C275 374 272 369 269 365C261 353 260 351 257 345C256 342 255 339 255 339C250 334 236 293 232 277C230 268 229 264 229 261C228 260 228 257 228 256C225 245 224 225 225 221C227 216 227 216 232 215C237 215 255 217 264 220C266 220 270 222 274 222C291 226 295 227 312 234C315 235 321 238 325 240C330 242 334 244 336 245C338 246 341 248 345 250C353 253 359 257 366 262C369 264 374 268 377 270C381 272 384 275 386 276C391 280 403 292 405 293L407 295L407 302C407 305 408 314 408 321C409 345 410 352 413 368C419 394 420 395 422 401C426 414 435 433 441 442C445 450 448 455 447 455C446 455 445 454 443 454ZM570 437C570 436 570 435 571 433C574 429 579 417 583 407C585 403 587 398 588 396C591 388 598 367 600 359C600 357 601 353 602 351C603 347 604 338 605 330C605 329 606 322 606 315L606 302L608 299C612 290 627 279 653 265C670 256 679 252 686 250C689 248 694 247 696 246C702 244 710 241 721 238C741 233 741 233 769 231C776 230 780 231 781 232C782 233 782 241 780 247C779 252 778 260 777 269C775 279 771 295 767 305C762 318 756 330 753 337C752 339 750 344 748 348C743 358 735 371 727 380C725 383 723 386 722 387C715 398 712 401 709 402L707 404L696 404C688 404 684 404 681 405C670 407 667 407 657 408C652 409 640 411 633 414C630 415 625 416 622 417C615 419 599 424 596 426C594 427 590 428 587 430C575 435 570 437 570 438C570 438 570 437 570 437ZM500 418C500 416 498 410 497 406C494 399 493 397 488 383C483 369 476 354 472 347C470 344 467 340 467 339C466 337 463 334 461 331C459 328 456 324 455 322C449 313 444 307 440 303C436 298 431 292 430 290C429 287 429 283 431 269C431 266 432 263 432 261C433 245 439 223 445 211C447 208 449 203 450 200C452 193 456 185 457 182C458 181 460 178 461 175C464 168 466 164 471 157C473 154 476 149 478 147C479 144 482 141 484 139C489 132 494 126 496 123C499 119 510 107 512 106C513 106 516 105 517 106C521 109 537 131 544 144C546 147 548 150 549 152C551 155 552 158 556 166C558 169 559 173 560 175C561 177 563 181 564 185C565 188 566 192 567 192C567 193 568 196 569 198C570 201 571 204 572 204C574 208 577 219 578 225C581 243 583 254 584 258C584 260 584 264 585 266C586 279 586 286 584 291C583 292 577 299 567 308C563 312 560 315 557 319C555 322 551 327 549 330C547 332 545 335 544 337C543 338 541 341 540 342C534 349 527 360 522 372C512 393 509 401 505 415C504 419 502 422 502 423C502 423 501 421 500 418ZM607 269C606 269 606 266 606 263C606 261 606 255 605 252C604 248 604 242 603 239C601 227 596 208 592 197C580 165 576 156 568 144C562 135 561 133 559 130C556 124 550 117 546 112C539 106 530 93 530 91C530 90 536 84 540 81C555 70 553 71 567 63C589 52 614 41 627 38C628 38 632 37 636 36C640 35 644 34 645 33C654 32 659 31 666 30C670 29 675 29 677 28C683 27 694 26 702 27L709 27L710 29C711 30 714 33 716 35C722 43 728 50 732 57C733 58 736 62 737 64C739 66 741 70 741 71C742 73 745 77 747 81C752 88 759 102 761 108C761 110 763 114 764 117C765 120 766 125 767 128C773 143 775 149 779 174C781 186 782 206 781 209C781 211 780 211 769 211C764 212 759 212 757 212C756 212 752 213 750 213C732 215 724 216 717 218C714 219 711 220 709 221C695 225 665 236 662 238C662 238 658 240 654 243C635 252 628 257 618 263C607 270 607 270 607 269ZM405 266C404 265 400 262 396 260C392 257 387 253 385 252C383 250 378 247 375 245C370 241 361 235 360 235C360 235 358 235 357 234C356 233 352 231 348 229C345 227 340 225 338 223C329 218 320 214 309 211C306 210 302 209 299 208C293 207 284 204 281 204C275 203 268 202 261 200C257 200 252 199 249 199C247 199 244 198 242 198C241 198 236 197 233 197C229 196 226 196 226 195C225 195 227 179 231 161C231 158 232 154 232 151C234 144 235 138 238 129C247 104 250 98 256 87C258 83 260 80 260 80C260 79 261 77 263 74C264 72 266 68 267 67C276 51 293 30 307 19C315 11 317 11 330 13C335 14 340 14 341 14C342 14 345 15 347 15C349 15 353 16 357 17C364 18 373 19 376 20C377 20 379 21 382 22C385 23 388 24 389 24C390 25 395 27 404 29C412 32 415 33 424 37C430 40 435 42 435 42C435 42 438 44 441 46C444 47 448 50 451 52C453 53 457 55 459 57C461 58 463 59 464 60C473 64 499 87 499 90C499 92 494 99 484 109C479 115 474 120 473 121C473 122 470 126 467 129C460 137 459 139 455 145C453 148 450 152 449 153C447 157 432 185 428 195C424 206 420 217 417 229C417 232 416 236 415 238C413 244 412 249 411 256C411 259 411 261 410 262C410 263 410 264 409 266C409 268 409 268 405 266Z" fill="url(#leaf)" stroke="none" stroke-width="1" fill-rule="evenodd"/></g></defs></svg>
<div id="ticketScroll"><main id="phone">
<div id="scrim"></div>
<div id="stage">
 <div id="garden" aria-hidden="true"><div class="aurora"></div><div class="beams"></div><div class="orbit"></div><div class="orbit two"></div></div>
 <div id="filigree" aria-hidden="true" hidden></div>
<svg id="thread" viewBox="0 0 390 720" fill="none" aria-hidden="true" hidden>
 <defs><linearGradient id="lustre"><stop stop-color="#e5a943"/><stop offset=".38" stop-color="#fff4a4"/><stop offset=".62" stop-color="#fff7d9"/><stop offset="1" stop-color="#dba249"/></linearGradient></defs>
 <path id="sweep" stroke="url(#lustre)" stroke-linecap="round" stroke-width="1.6" pathLength="1"/>
 <use id="comet" href="#sweep" stroke-width="6" opacity=".32" style="filter:blur(3px)"/>
</svg><div id="needle" hidden></div><div id="goldTip" hidden></div>
<div id="proofStamp" hidden><i data-icon="tick"></i>مُودَع</div>
<div id="draw" hidden><div class="proof" id="proof" hidden>إيصال المشاركة</div>
  <div class="plus">NatureCare <em>Plus</em></div><h2 id="drawTitle">قرعة الأسبوع</h2><p id="drawNote">اسحبي الكوبون إلى فتحة الصندوق</p>
  <div id="trail"><svg width="80" height="87" viewBox="0 0 80 87"><path d="M40 0V73" stroke="#ffda81" stroke-dasharray="1 6" stroke-linecap="round" stroke-width="1.6"/><path d="M32 58l8 7 8-7M32 67l8 7 8-7" fill="none" stroke="#ffeeb4" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
  <div id="art"><div class="ground"></div><div class="shelf"></div><div class="sprig a"></div><div class="sprig b"></div><svg id="vault" viewBox="0 0 400 302" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="au" x2="100%" y2="0%">
<stop offset="0.0%" stop-color="#74400f" stop-opacity="1"/>
<stop offset="10.0%" stop-color="#eeb650" stop-opacity="1"/>
<stop offset="20.0%" stop-color="#ffefad" stop-opacity="1"/>
<stop offset="30.0%" stop-color="#a8631a" stop-opacity="1"/>
<stop offset="40.0%" stop-color="#f3c768" stop-opacity="1"/>
<stop offset="50.0%" stop-color="#fff9cd" stop-opacity="1"/>
<stop offset="60.0%" stop-color="#e0a64c" stop-opacity="1"/>
<stop offset="70.0%" stop-color="#9a5c14" stop-opacity="1"/>
<stop offset="80.0%" stop-color="#edb54c" stop-opacity="1"/>
<stop offset="90.0%" stop-color="#fff1ab" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#8a5214" stop-opacity="1"/>
</linearGradient>
<linearGradient id="am" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#91541c" stop-opacity="1"/>
<stop offset="14.29%" stop-color="#fffecc" stop-opacity="1"/>
<stop offset="28.57%" stop-color="#f1c16d" stop-opacity="1"/>
<stop offset="42.86%" stop-color="#a26120" stop-opacity="1"/>
<stop offset="57.14%" stop-color="#f5ce71" stop-opacity="1"/>
<stop offset="71.43%" stop-color="#fff5b1" stop-opacity="1"/>
<stop offset="85.71%" stop-color="#99571c" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#cf9c42" stop-opacity="1"/>
</linearGradient>
<linearGradient id="line" x2="0%" y2="100%">
<stop offset="0.0%" stop-color="#fff9be" stop-opacity="1"/>
<stop offset="20.0%" stop-color="#ffe6a2" stop-opacity="1"/>
<stop offset="40.0%" stop-color="#bc741d" stop-opacity="1"/>
<stop offset="60.0%" stop-color="#78410c" stop-opacity="1"/>
<stop offset="80.0%" stop-color="#c48e33" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#fffaaf" stop-opacity="1"/>
</linearGradient>
<linearGradient id="side" x2="85%" y2="18%">
<stop offset="0.0%" stop-color="#4e2a12" stop-opacity="1"/>
<stop offset="14.29%" stop-color="#b2762d" stop-opacity="1"/>
<stop offset="28.57%" stop-color="#f5b748" stop-opacity="1"/>
<stop offset="42.86%" stop-color="#fffbcc" stop-opacity="1"/>
<stop offset="57.14%" stop-color="#f1c770" stop-opacity="1"/>
<stop offset="71.43%" stop-color="#a87029" stop-opacity="1"/>
<stop offset="85.71%" stop-color="#774f24" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#fef2b1" stop-opacity="1"/>
</linearGradient>
<linearGradient id="lacquer" x2="100%" y2="0%">
<stop offset="0.0%" stop-color="#07261b" stop-opacity="1"/>
<stop offset="12.5%" stop-color="#0b4b37" stop-opacity="1"/>
<stop offset="25.0%" stop-color="#1a7251" stop-opacity="1"/>
<stop offset="37.5%" stop-color="#0c4934" stop-opacity="1"/>
<stop offset="50.0%" stop-color="#07251d" stop-opacity="1"/>
<stop offset="62.5%" stop-color="#104531" stop-opacity="1"/>
<stop offset="75.0%" stop-color="#1c6243" stop-opacity="1"/>
<stop offset="87.5%" stop-color="#0c311f" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#031c14" stop-opacity="1"/>
</linearGradient>
<linearGradient id="shade" x2="0%" y2="100%">
<stop offset="0.0%" stop-color="#000f0b" stop-opacity="0.65"/>
<stop offset="33.33%" stop-color="#081d15" stop-opacity="0.05"/>
<stop offset="66.67%" stop-color="#103c29" stop-opacity="0.04"/>
<stop offset="100.0%" stop-color="#00150e" stop-opacity="0.6"/>
</linearGradient>
<linearGradient id="lid" x2="0%" y2="100%">
<stop offset="0.0%" stop-color="#1c634b" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#105137" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#0c3f2d" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#0e3125" stop-opacity="1"/>
</linearGradient>
<linearGradient id="glass" x2="100%" y2="0%">
<stop offset="0.0%" stop-color="#447460" stop-opacity=".65"/>
<stop offset="14.29%" stop-color="#86c8ac" stop-opacity=".23"/>
<stop offset="28.57%" stop-color="#c5faf3" stop-opacity=".14"/>
<stop offset="42.86%" stop-color="#37836b" stop-opacity=".15"/>
<stop offset="57.14%" stop-color="#8ab19a" stop-opacity=".28"/>
<stop offset="71.43%" stop-color="#2e8b6a" stop-opacity=".25"/>
<stop offset="85.71%" stop-color="#9ef8da" stop-opacity=".32"/>
<stop offset="100.0%" stop-color="#164c37" stop-opacity=".75"/>
</linearGradient>
<linearGradient id="glare" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#e3fff4" stop-opacity="0"/>
<stop offset="25.0%" stop-color="#d9fff7" stop-opacity=".37"/>
<stop offset="50.0%" stop-color="#ffffff" stop-opacity=".02"/>
<stop offset="75.0%" stop-color="#f9fffc" stop-opacity=".18"/>
<stop offset="100.0%" stop-color="#d0ffd9" stop-opacity="0"/>
</linearGradient>
<linearGradient id="sealrim" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#fffde1" stop-opacity="1"/>
<stop offset="20.0%" stop-color="#fed373" stop-opacity="1"/>
<stop offset="40.0%" stop-color="#c28326" stop-opacity="1"/>
<stop offset="60.0%" stop-color="#fffbd5" stop-opacity="1"/>
<stop offset="80.0%" stop-color="#f4bf59" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#774006" stop-opacity="1"/>
</linearGradient>
<radialGradient id="pinGold" cx=".45" cy=".35" r=".7">
<stop offset="0.0%" stop-color="#ffffe6" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#fce8a6" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#d99b36" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#865212" stop-opacity="1"/>
</radialGradient>
<radialGradient id="glassTint" cx=".45" cy=".35" r=".7">
<stop offset="0.0%" stop-color="#5d9c71" stop-opacity="0.68"/>
<stop offset="33.33%" stop-color="#348463" stop-opacity="0.55"/>
<stop offset="66.67%" stop-color="#0f533d" stop-opacity="0.75"/>
<stop offset="100.0%" stop-color="#06271d" stop-opacity="1"/>
</radialGradient>
<radialGradient id="aura" cx=".5" cy=".5" r=".5">
<stop offset="0.0%" stop-color="#ffffc4" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#ffd467" stop-opacity=".42"/>
<stop offset="66.67%" stop-color="#ffd266" stop-opacity=".1"/>
<stop offset="100.0%" stop-color="#ffff78" stop-opacity="0"/>
</radialGradient>
<radialGradient id="baseGlow" cx=".5" cy=".5" r=".5">
<stop offset="0.0%" stop-color="#00170e" stop-opacity="1"/>
<stop offset="50.0%" stop-color="#00170e" stop-opacity=".64"/>
<stop offset="100.0%" stop-color="#00170e" stop-opacity="0"/>
</radialGradient>
<clipPath id="window">
<rect x="81" y="77" width="238" height="168" rx="8"/>
</clipPath>
<clipPath id="port">
<rect x="0" y="-70" width="400" height="124"/>
</clipPath>
<g id="spark">
<circle cx="0" cy="0" r="19" fill="url(#aura)" stroke="none" stroke-width="1"/>
<path d="M0 -16 Q1 -1 11 0 Q1 1 0 16 Q-1 1 -11 0 Q-1 -1 0 -16" fill="#fffadd" stroke="none" stroke-width="1" />
</g>
<linearGradient id="pp0" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#fff6df" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#fce9ad" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#e7ab4b" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#f1c776" stop-opacity="1"/>
</linearGradient>
<g id="t0">
<rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/>
<path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp0)" stroke="#efd38b" stroke-width="0.5" />
<rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#935c20" stroke-width="0.65" />
<path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#935c20" stroke-width="0.65" stroke-dasharray="2,1.5"/>
<path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#935c20" stroke-width="0.5" />
<text y="2.4" text-anchor="middle" fill="#935c20" font-family="pc" font-weight="700" font-size="7">NC</text>
<rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
<rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" />
</g>
<linearGradient id="pp1" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#f7ebc7" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#fffef2" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#fef2c3" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#e9d2a7" stop-opacity="1"/>
</linearGradient>
<g id="t1">
<rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/>
<path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp1)" stroke="#efd38b" stroke-width="0.5" />
<rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#886f37" stroke-width="0.65" />
<path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#886f37" stroke-width="0.65" stroke-dasharray="2,1.5"/>
<path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#886f37" stroke-width="0.5" />
<text y="2.4" text-anchor="middle" fill="#886f37" font-family="pc" font-weight="700" font-size="7">NC</text>
<rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
<rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" />
</g>
<linearGradient id="pp2" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#1a8662" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#0e6647" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#106247" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#0a362e" stop-opacity="1"/>
</linearGradient>
<g id="t2">
<rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/>
<path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp2)" stroke="#efd38b" stroke-width="0.5" />
<rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#f4cc79" stroke-width="0.65" />
<path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#f4cc79" stroke-width="0.65" stroke-dasharray="2,1.5"/>
<path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#f4cc79" stroke-width="0.5" />
<text y="2.4" text-anchor="middle" fill="#f4cc79" font-family="pc" font-weight="700" font-size="7">NC</text>
<rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
<rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" />
</g>
<linearGradient id="pp3" x1=".15" y1="0" x2=".95" y2=".8">
<stop offset="0.0%" stop-color="#ffedbd" stop-opacity="1"/>
<stop offset="33.33%" stop-color="#f2c271" stop-opacity="1"/>
<stop offset="66.67%" stop-color="#e6a444" stop-opacity="1"/>
<stop offset="100.0%" stop-color="#b86c26" stop-opacity="1"/>
</linearGradient>
<g id="t3">
<rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/>
<path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp3)" stroke="#efd38b" stroke-width="0.5" />
<rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#875021" stroke-width="0.65" />
<path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#875021" stroke-width="0.65" stroke-dasharray="2,1.5"/>
<path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#875021" stroke-width="0.5" />
<text y="2.4" text-anchor="middle" fill="#875021" font-family="pc" font-weight="700" font-size="7">NC</text>
<rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
<rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" />
</g>
<g id="pin">
<circle cx="0" cy="0" r="3.8" fill="#3a1c06" stroke="none" stroke-width="1"/>
<circle cx="0" cy="-0.8" r="3.4" fill="url(#pinGold)" stroke="none" stroke-width="1"/>
<circle cx="-0.8" cy="-1.7" r="0.95" fill="#fffac7" stroke="none" stroke-width="1"/>
</g>
<g id="col">
<rect x="-6" y="86" width="12" height="154" rx="3" fill="url(#side)" stroke="none" stroke-width="1" />
<rect x="-2" y="87" width="1.5" height="145" rx="1" fill="#fffdd1" stroke="none" stroke-width="1" opacity=".6"/>
<rect x="-8" y="86" width="16" height="14" rx="2" fill="url(#au)" stroke="#855521" stroke-width="0.8" />
<rect x="-8.5" y="86" width="17" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<rect x="-8.5" y="97" width="17" height="2.4" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<use href="#pin" transform="translate(0 93) scale(0.83)" />
<rect x="-8" y="221" width="16" height="14" rx="2" fill="url(#au)" stroke="#855521" stroke-width="0.8" />
<rect x="-8.5" y="221" width="17" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<rect x="-8.5" y="232" width="17" height="2.4" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<use href="#pin" transform="translate(0 228) scale(0.83)" />
</g>
</defs>
<ellipse cx="200" cy="279" rx="198" ry="19" fill="url(#baseGlow)"/>
<ellipse cx="200" cy="273" rx="144" ry="7" fill="#00170c" opacity=".8"/>
<g id="body3">
<rect x="80" y="259" width="36" height="16" rx="6" fill="url(#au)" stroke="none" stroke-width="1" />
<rect x="83" y="271" width="30" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" />
<rect x="284" y="259" width="36" height="16" rx="6" fill="url(#au)" stroke="none" stroke-width="1" />
<rect x="287" y="271" width="30" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" />
<rect x="71" y="73" width="258" height="169" rx="6" fill="url(#glassTint)" stroke="#f6d179" stroke-width="2" />
<path d="M80 80L109 64 H291 L320 80V240L291 220H108L80 240Z" fill="#22472e" stroke="none" stroke-width="1" opacity=".36"/>
<rect x="99" y="73" width="6" height="152" rx="2" fill="url(#am)" stroke="none" stroke-width="1" opacity=".56"/>
<rect x="295" y="73" width="6" height="152" rx="2" fill="url(#am)" stroke="none" stroke-width="1" opacity=".56"/>
<rect x="79" y="78" width="242" height="160" rx="1" fill="url(#glass)" stroke="none" stroke-width="1" />
<rect x="79" y="78" width="242" height="160" rx="1" fill="url(#shade)" stroke="none" stroke-width="1" />
<g clip-path="url(#window)">
<g id="pile">
</g>
<g id="fall">
</g>
<rect x="80" y="77" width="240" height="167" rx="2" fill="url(#glare)" stroke="none" stroke-width="1" />
<path d="M76 90L148 90L89 227L78 226Z M163 90 L175 90 L117 226H106Z M268 90H311L251 226H204Z" fill="#eefff7" stroke="none" stroke-width="1" opacity=".095"/>
<path d="M86 96V211 M313 96V211" fill="none" stroke="#eefff5" stroke-width="2.2" opacity=".68"/>
<path d="M93 99V193 M306 99V186" fill="none" stroke="#d2fff3" stroke-width="0.9" opacity=".40"/>
</g>
<use href="#col" transform="translate(77 0) scale(1)" />
<use href="#col" transform="translate(323 0) scale(1)" />
<rect x="67" y="229" width="266" height="37" rx="8" fill="url(#au)" stroke="#503510" stroke-width="1.2" />
<rect x="63" y="254" width="274" height="12" rx="5" fill="url(#au)" stroke="none" stroke-width="1" />
<rect x="64" y="259" width="272" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" />
<rect x="68" y="232" width="264" height="25" rx="5" fill="url(#lacquer)" stroke="none" stroke-width="1" />
<rect x="68" y="232" width="264" height="25" rx="5" fill="url(#shade)" stroke="none" stroke-width="1" />
<rect x="63" y="226" width="274" height="8" rx="4" fill="url(#au)" stroke="#ffecab" stroke-width="0.75" />
<rect x="65" y="227" width="270" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<use href="#pin" transform="translate(80 245) scale(1)" />
<use href="#pin" transform="translate(320 245) scale(1)" />
<text x="200" y="251" fill="#ffe5a7" font-size="17" font-family="pc" font-weight="700" text-anchor="middle" direction="ltr">NatureCare</text>
<path d="M97 245H143M257 245H303" fill="none" stroke="#e4bc6b" stroke-width="0.8" />
<use href="#spark" transform="translate(140 245) scale(0.25)" />
<use href="#spark" transform="translate(260 245) scale(0.25)" />
<g transform="translate(200 153)">
<g id="seal">
<circle cx="0" cy="4" r="45" fill="#0c281e88" stroke="none" stroke-width="1"/>
<circle cx="0" cy="2" r="44" fill="url(#side)" stroke="#513716" stroke-width="1"/>
<circle cx="0" cy="0" r="44" fill="url(#am)" stroke="#ffe9a8" stroke-width="1"/>
<circle cx="0" cy="0" r="40" fill="#144631" stroke="#805114" stroke-width="1.2"/>
<circle cx="0" cy="0" r="35.8" fill="url(#sealrim)" stroke="#ffedab" stroke-width="0.8"/>
<circle cx="0" cy="0" r="33.2" fill="#fcf2d7" stroke="#9c6a1a" stroke-width="0.6"/>
<circle cx="38.0" cy="0.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="37.72" cy="4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="36.9" cy="9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="35.53" cy="13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="33.65" cy="17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="31.27" cy="21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="28.44" cy="25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="25.2" cy="28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="21.59" cy="31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="17.66" cy="33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="13.47" cy="35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="9.09" cy="36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="4.58" cy="37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="0.0" cy="38.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-4.58" cy="37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-9.09" cy="36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-13.47" cy="35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-17.66" cy="33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-21.59" cy="31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-25.2" cy="28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-28.44" cy="25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-31.27" cy="21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-33.65" cy="17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-35.53" cy="13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-36.9" cy="9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-37.72" cy="4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-38.0" cy="0.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-37.72" cy="-4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-36.9" cy="-9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-35.53" cy="-13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-33.65" cy="-17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-31.27" cy="-21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-28.44" cy="-25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-25.2" cy="-28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-21.59" cy="-31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-17.66" cy="-33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-13.47" cy="-35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-9.09" cy="-36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-4.58" cy="-37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="-0.0" cy="-38.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="4.58" cy="-37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="9.09" cy="-36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="13.47" cy="-35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="17.66" cy="-33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="21.59" cy="-31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="25.2" cy="-28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="28.44" cy="-25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="31.27" cy="-21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="33.65" cy="-17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="35.53" cy="-13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="36.9" cy="-9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<circle cx="37.72" cy="-4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/>
<use class="jas" href="#flower" transform="translate(-29 -29) scale(0.058)" /><image class="ori" id="leafSeal" x="-29" y="-29" width="58" height="58" preserveAspectRatio="xMidYMid meet"/>
</g>
</g>
<rect x="61" y="62" width="278" height="30" rx="8" fill="url(#au)" stroke="#583b19" stroke-width="1.5" />
<rect x="62" y="67" width="276" height="19" rx="5" fill="url(#lacquer)" stroke="none" stroke-width="1" />
<rect x="62" y="67" width="276" height="19" rx="5" fill="url(#shade)" stroke="none" stroke-width="1" />
<rect x="60" y="84" width="280" height="6" rx="3" fill="url(#au)" stroke="none" stroke-width="1" />
<rect x="62" y="84" width="276" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" />
<path d="M61 65 L84 37 Q87 34 95 34 H305 Q313 34 316 37 L339 65 Q341 70 332 70 H68 Q59 70 61 65Z" fill="url(#am)" stroke="#fbdf8b" stroke-width="0.9" />
<path d="M69 64L89 39H311L331 64Z" fill="url(#lid)" stroke="#81511e" stroke-width="0.9" />
<path d="M78 62L93 41H307L322 62Z" fill="none" stroke="#c99f57" stroke-width="0.8" />
<rect x="58" y="65" width="284" height="7" rx="3.5" fill="url(#au)" stroke="none" stroke-width="1" />
<rect x="61" y="66" width="278" height="1.5" rx="1" fill="#ffecab" stroke="none" stroke-width="1" />
<path d="M105 78 H176 M224 78H295" fill="none" stroke="#e3c36f" stroke-width="0.75" />
<use href="#spark" transform="translate(200 78) scale(0.4)" />
<use href="#pin" transform="translate(76 78) scale(0.85)" />
<use href="#pin" transform="translate(324 78) scale(0.85)" />
<path d="M119 57L126 47H274L281 57Z" fill="url(#line)" stroke="#f0d483" stroke-width="1" />
<path d="M127 54 L130 50 H270L273 54Z" fill="#00120d" stroke="#321d04" stroke-width="1" />
<g id="signal" opacity="0">
<ellipse cx="200" cy="53" rx="123" ry="22" fill="url(#aura)"/>
<rect x="127" y="51" width="146" height="3" rx="2" fill="#fff5a2"/>
</g>
<g clip-path="url(#port)">
<g id="rising">
</g>
</g>
<use href="#spark" transform="translate(67 68) scale(0.76)" class="glimmer"/>
<use href="#spark" transform="translate(327 231) scale(0.54)" class="glimmer alt"/>
<use href="#spark" transform="translate(231 123) scale(0.48)" class="glimmer alt"/>
</g>
<g id="sparks">
</g>
</svg></div>

<div id="drawBottom">
   <div id="depositActions"><div class="decision">
<button class="goldButton" data-op="deposit" aria-label="ضعي الكوبون في الصندوق الآن"><i data-icon="inbox"></i>ضعي الكوبون الآن</button>
<button data-op="defer"><i data-icon="clock"></i>سأضعها لاحقاً</button></div>
    <div class="meta"><span>كوبوناتك المودعة <b></b></span><span id="depositDeadline"></span></div>
   </div>
   <div id="receipt" hidden><div id="entryLine"><i data-icon="check"></i><b dir="ltr"></b><span></span></div>
    <div class="row"><button data-op="logged" class="goldButton">كوبوناتي <b></b></button><button class="quiet" data-op="later">تمّ</button></div>
   </div>
  </div>
 </div>
 <div id="savedChoice" hidden>
 <div class="halo" aria-hidden="true"></div>
 <div class="awardRose" aria-hidden="true"><img class="jas" id="keptJas" alt=""><span class="foliage ori"><img alt=""></span><i class="kept" data-icon="tick"></i></div>
 <div class="plus">NatureCare <em>Plus</em></div>
 <h2>حفظنا لكِ الكوبون</h2>
 <div class="keepId"><b dir="ltr"></b><span></span><bdi id="keptOrder"></bdi></div>
 <p>بتلاقيه جاهز للإيداع في قرعة المبيعات.<br><span id="savedDeadline"></span></p>
 <div class="keepAction">
  <div class="row">مكافآتي</div>
  <button data-op="raffle" class="goldButton" aria-label="فتح قرعة المبيعات، كوبون جاهز للإيداع"><span><i data-icon="ticket"></i>قرعة المبيعات</span><span><small>كوبون جاهز</small><i data-icon="more"></i></span></button>
 </div>
 <button class="moreInbox" data-op="inbox"><i data-icon="bell"></i>مركز الإشعارات</button>

</div>

<div id="award" hidden><div class="halo"></div><div class="awardRose"><img class="jas" alt=""><span class="foliage ori" aria-hidden="true"><img alt="" width="123" height="123"></span></div><h2>مبروك!</h2><p></p></div>
 <div id="voucher" role="group" aria-label="كوبون القرعة" hidden>
  <div id="book">
   <div id="paper">
    <div class="hero"><div class="lines"></div><div class="petals"></div><div class="crystal jas"></div><div class="originalMark ori"><span class="foliage ori" aria-hidden="true"><img alt="" width="123" height="123"></span></div>
    <div class="spray jas l"></div><div class="spray jas r"></div><div id="heroGlare"></div><div class="star s1"></div><div class="star s2"></div><div class="star s3"></div></div>
    <div class="plus">NatureCare <em>Plus</em></div>
    <h2>وصلكِ كوبون قرعة!</h2>
    <div class="item">
     <div class="delivery"><img class="jas" alt=""><i class="ori" data-icon="package"></i><div class="caption"><span id="orderCaption"></span><bdi dir="ltr" id="orderNo"></bdi><small id="deliveredTime"></small></div></div>
     <div class="values"><span><i data-icon="tick"></i>تمّ التسليم</span><div><bdi dir="ltr" id="ticketValue"></bdi> ل.س</div></div>
    </div>
    <div id="fine"></div>
    <div class="ribbon"></div>
   </div>
   <div class="foil"></div>
  </div>
 </div>
 <div id="coupon" aria-hidden="true"><canvas id="print" width="1032" height="684"></canvas><div id="shine"></div></div>
 <div id="seam" aria-hidden="true"><div id="dashes" class="dashes"></div><div id="guide" class="guide"></div><div id="pull"><i data-icon="chev"></i></div></div>
 <button id="tearTouch" aria-label="اسحبي على الخط، أو اضغطي لفصل الكوبون"></button>
 <div id="tearHelp"><div class="gesture"><i data-icon="drag"></i><b>اسحبي على الخط لفصل الكوبون</b></div>
 <div class="actions"><button data-op="cut"><i data-icon="tap"></i>فصل بلمسة</button><span></span><button data-op="later">لاحقاً</button></div></div>
 <button id="dropTouch" hidden aria-label="اسحبي الكوبون إلى فتحة الصندوق، أو اضغطي لإيداعه"></button>
 <canvas id="fx" aria-hidden="true" width="780" height="1440"></canvas>

</div>
</main></div>
<button id="close" class="round" data-op="later" aria-label="إغلاق وحفظ الكوبون لوقت لاحق"><i data-icon="close"></i></button>
<button id="motion" class="round" data-op="motion" aria-label="تقليل الحركة" title="تقليل الحركة"><i data-icon="motion"></i></button>
<div id="pending" role="status" hidden></div><div id="bubble" hidden></div>
<div id="live" class="sr" aria-live="polite" aria-atomic="true"></div>
<div hidden><img id="sprout" alt=""><img id="petal" alt=""></div></div>`;
