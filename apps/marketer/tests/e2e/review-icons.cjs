// «نمط الأيقونات» (owner, 3 December 2026): the optional animated and interactive icons beside the classic ones, against
// synthetic server answers only. Walks the preference journey (cards, preview, choose, cancel, a refused write that keeps
// the classic icons with its explicit retry, waiting, success), proves the classic header and account rows are pixel for
// pixel unchanged after a full classic → animated → classic round trip (same cart and badge state, any differing pixel
// fails), then drives the hero icons from real events: the gear's adjust, press, launch entrance and recalled check, the
// bell's arrival, burst, 99+, read one, read all, muted (arrivals do not ring) and refused by the phone, the bag's
// flight and landing, quantities, opening, removal, undo, last removal, the three cart shapes, a refused add, and the
// checkout's waiting, lost answer and success. Amounts hidden by her setting never show while the icons change.
// Motion evidence: frame strips at device scale 2 started before the triggering event, each frame labelled with its time
// from the trigger (screenshot latency stretches the gaps; the labels give the real times). The quick motions (round 3:
// the gear's refusal and saving, finger up, the launch, the bell's burst, the lost send) are filmed instead: captures
// 30–40 ms apart, the followed icon found in each frame, the page's own frames under each one, and a .json beside each
// strip with every frame's probed values. Their timing and counts are asserted from the page's frames.
//   REVIEW_ICONS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1 (still states), ICONS_CARDS_ONLY=1 (stop after
// the preference journey), ICONS_SCREENCAST=1 (frames of the whole run for a motion recording), ICONS_FILM_RAW=1 (the
// uncropped captures behind each filmed strip).
const { openAllProducts } = require("./products-entry.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { restingGold } = require("./resting-gold.cjs");

function createIconsFixture(catalog) {
  const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
  let next = 2;
  const state = {
    notices: [
      { id: "icons-1", kind: "general", title: "تحديث من الإدارة", body: "تذكير بمواعيد التوصيل", created_at: minutesAgo(30), read_at: null },
      { id: "icons-2", kind: "general", title: "رسالة الفريق", body: "اجتماع الفريق غداً", created_at: minutesAgo(50), read_at: null },
    ],
    extraUnread: 0,
    submits: 0,
    // Every send loses its answer (the order stays pending, the app's own retries included) until the review allows it.
    allowSend: false,
  };
  const now = () => new Date().toISOString();
  state.add = (count = 1) => {
    for (let i = 0; i < count; i++) {
      next += 1;
      state.notices.unshift({ id: "icons-" + next, kind: "general", title: `إشعار جديد ${next}`, body: "تحديث للمراجعة", created_at: now(), read_at: null });
    }
  };
  state.unread = () => state.notices.filter((notice) => !notice.read_at).length + state.extraUnread;
  /** Read on another device: the next refresh brings the new count. */
  state.readFirst = () => { const notice = state.notices.find((n) => !n.read_at); if (notice) notice.read_at = now(); };
  state.readAll = () => { for (const notice of state.notices) notice.read_at = notice.read_at ?? now(); state.extraUnread = 0; };
  /** Back to the state of the classic baseline: two unread. */
  state.baseline = () => {
    state.readAll();
    for (const id of ["icons-1", "icons-2"]) state.notices.find((n) => n.id === id).read_at = null;
  };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_activity") {
      j({ notices: state.notices, unread: state.unread(), followups: [] });
      return true;
    }
    if (name === "marketer_read_notice") {
      const { p_notice } = JSON.parse(r.request().postData() || "{}");
      for (const notice of state.notices) if (p_notice == null || notice.id === p_notice) notice.read_at = notice.read_at ?? now();
      if (p_notice == null) state.extraUnread = 0;
      j(null);
      return true;
    }
    if (name === "commerce_submit_order") {
      const ok = state.allowSend;
      state.submits += 1;
      // A slow answer each time, so the waiting state is visible.
      setTimeout(() => void Promise.resolve(ok ? j("o-icons") : r.abort("failed")).catch(() => {}), 1100);
      return true;
    }
    return false;
  };
  return state;
}

// Runs in the page (and before the app at a reload): every animation frame, the followed element's box and the probed
// values, read from what the browser draws (computed transforms and opacities, SVG paint attributes). Started and stopped
// by `record`; it reads nothing while stopped. Probes: [key, CSS selector, kind], kind one of rot (degrees, the inline
// rotate first so whole turns are kept), scale, sy (vertical scale), tx/ty (px), op (opacity), attr:<name>, text, exists.
function filmSampler() {
  if (window.__film) return;
  const read = (el, kind) => {
    if (!el) return null;
    if (kind === "exists") return 1;
    if (kind === "text") return el.textContent;
    if (kind.startsWith("attr:")) { const v = el.getAttribute(kind.slice(5)); return v == null ? null : Number(v); }
    const style = getComputedStyle(el);
    if (kind === "op") return Math.round(Number(style.opacity) * 1000) / 1000;
    const m = /matrix\(([^)]+)\)/.exec(style.transform || "");
    const [a, b, c, d, e, f] = m ? m[1].split(",").map(Number) : [1, 0, 0, 1, 0, 0];
    const round = (v, k = 1000) => Math.round(v * k) / k;
    if (kind === "rot") {
      const inline = /rotate\((-?[\d.e+-]+)deg\)/.exec(el.style.transform || "");
      return round(inline ? Number(inline[1]) : (Math.atan2(b, a) * 180) / Math.PI, 100);
    }
    if (kind === "scale") return round(Math.hypot(a, b));
    if (kind === "sy") return round(Math.hypot(c, d));
    if (kind === "tx") return round(e, 100);
    if (kind === "ty") return round(f, 100);
    return null;
  };
  const film = { samples: [], events: [], on: false, follow: null, probes: [] };
  window.__film = film;
  const onEvent = (event) => film.events.push({ type: event.type, t: performance.timeOrigin + event.timeStamp });
  const tick = () => {
    if (!film.on) return;
    const el = film.follow ? document.querySelector(film.follow) : null;
    const r = el && el.getBoundingClientRect();
    const p = {};
    for (const [key, selector, kind] of film.probes) p[key] = read(document.querySelector(selector), kind);
    film.samples.push({ t: performance.timeOrigin + performance.now(), box: r && r.width ? [r.x, r.y, r.width, r.height] : null, p });
    requestAnimationFrame(tick);
  };
  film.start = (follow, probes) => {
    film.samples = [];
    film.events = [];
    film.follow = follow;
    film.probes = probes || [];
    if (film.on) return;
    film.on = true;
    for (const type of ["pointerdown", "pointerup"]) document.addEventListener(type, onEvent, true);
    requestAnimationFrame(tick);
  };
  film.stop = () => {
    film.on = false;
    for (const type of ["pointerdown", "pointerup"]) document.removeEventListener(type, onEvent, true);
    return { samples: film.samples, events: film.events };
  };
}

async function runIconsReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const cardsOnly = process.env.ICONS_CARDS_ONLY === "1";
  const view = page.viewportSize();
  const tag = [night ? "night" : "nature", view.width !== 390 ? String(view.width) : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `icons-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: view, theme: night ? "night" : "nature", textSize: larger ? "larger" : "normal", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("icons-review:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const brandCount = () => page.locator('[data-testid^="brand-icon-"], [data-testid^="brand-badge-"]').count();
  const gearButton = () => button("الإعدادات");
  const bellButton = () => page.getByRole("button", { name: /^الإشعارات/ }).first();
  const cartButton = () => page.getByRole("button", { name: /^السلة/ }).first();
  const bellBadge = () => testId("brand-badge-bell");
  const bagBadge = () => testId("brand-badge-bag");
  // Two saves close together each have their own toast: this waits until none of them is visible.
  const toastGone = () => page.getByText("اعتُمدت التغييرات", { exact: true }).filter({ visible: true }).first().waitFor({ state: "hidden", timeout: 8000 });
  const sharp = require("sharp");
  const ink = night ? "#e8f0ea" : "#14301f";
  const ground = night ? "#0f1611" : "#ffffff";

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(view.width - x, right - x), height: Math.min(view.height - y, bottom - y) };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); return file; };
  // The transient unread reminder overlaps the bottom of the header crop. Compare the
  // same settled state each time, including after the simulated arrival of two notices.
  const settledHeader = async () => {
    await page.waitForTimeout(1600);
    await testId("bell-unread-hint").waitFor({ state: "hidden", timeout: 8000 });
    await page.waitForTimeout(200);
  };
  const headerBox = () => union([gearButton(), bellButton(), cartButton()], 10);
  // Frames of a motion at real size (deviceScaleFactor 2) laid side by side, each labelled with its time. With a trigger,
  // the first frame is taken before it ("قبل") and the rest are timed from the moment it fires.
  // `follow`: a locator the clip stays centred on (a sheet that grows or shrinks moves its rows; the clip moves with them).
  const strip = async (n, box, { count = 8, every = 60, trigger, follow } = {}) => {
    const frames = [], times = [];
    let start = Date.now(), fired = Promise.resolve(), at0 = box;
    for (let i = 0; i < count; i++) {
      if (i === 1 && trigger) { start = Date.now(); fired = Promise.resolve().then(trigger); }
      const at = Date.now();
      if (follow) {
        const b = await follow.boundingBox().catch(() => null);
        if (b) at0 = { ...box, x: Math.max(0, Math.min(view.width - box.width, b.x + b.width / 2 - box.width / 2)), y: Math.max(0, Math.min(view.height - box.height, b.y + b.height / 2 - box.height / 2)) };
      }
      frames.push(await page.screenshot({ clip: at0 }));
      times.push(i === 0 && trigger ? null : at - start);
      if (i < count - 1 && every) await page.waitForTimeout(every);
    }
    await fired;
    const meta = await sharp(frames[0]).metadata();
    const gap = 8, label = 30;
    const labels = times.map((t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${label}"><text x="${meta.width / 2}" y="21" font-family="sans-serif" font-size="18" text-anchor="middle" fill="${ink}">${t === null ? "before" : `+${t} ms`}</text></svg>`));
    await sharp({ create: { width: frames.length * (meta.width + gap) - gap, height: meta.height + label, channels: 4, background: ground } })
      .composite([...frames.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 })), ...labels.map((input, i) => ({ input, left: i * (meta.width + gap), top: meta.height }))])
      .png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
    return frames;
  };
  // A motion film, for motion that is too quick or moves too much for `strip` (round 3). Two recordings run together:
  //  - screenshots as fast as the browser gives them (CDP, device scale 2, about 30–40 ms apart), each timed by the frame
  //    it returns (see grab);
  //  - in the page, every animation frame: the followed element's box and probed values (a part's angle, a badge's scale,
  //    a hub's opacity), timed by the page.
  // A followed element is cropped out of a wider capture (its column, or a band round it) at the box it had at that frame's
  // time, so a sheet that moves under the icon cannot pull it out of the frame. `cut` lays chosen frames out labelled from
  // an anchor: the trigger, a pointer event, a network event or a page event, with the probed values under each frame.
  const cdp = await page.context().newCDPSession(page);
  const deviceScale = await page.evaluate(() => window.devicePixelRatio);
  // `boot`: the page's recorder was started by an init script (a reload); `resume`: screenshots pause after the trigger
  // until this settles (a navigation's commit: a capture asked for mid-navigation can wait for a frame that never comes).
  const record = async ({ box, follow, probes = [], trigger, duration = 1200, until, after = 800, timeout = 8000, reach, boot = false, resume }) => {
    if (!boot) await page.evaluate(filmSampler);
    const wide = box.width >= view.width - 1;
    const room = reach ?? (follow ? (wide ? { x: 0, y: 160 } : { x: 24, y: view.height }) : { x: 0, y: 0 });
    const ax = Math.max(0, Math.floor(box.x - room.x)), ay = Math.max(0, Math.floor(box.y - room.y));
    const area = { x: ax, y: ay, width: Math.min(view.width - ax, Math.ceil(box.width + 2 * room.x)), height: Math.min(view.height - ay, Math.ceil(box.height + 2 * room.y)) };
    if (!boot) await page.evaluate(([f, p]) => window.__film.start(f, p), [follow ?? null, probes]);
    const shots = [];
    const grab = async () => {
      try {
        // The clip's scale is the output's pixels per CSS pixel: the device scale, as in every other strip.
        const { data } = await Promise.race([cdp.send("Page.captureScreenshot", { format: "png", clip: { ...area, scale: deviceScale }, optimizeForSpeed: true }),
          new Promise((_, refuse) => setTimeout(() => refuse(new Error("no frame")), 1500))]);
        // Calibrated on a page that paints its own clock: the frame a capture returns is the one drawn about 4 ms before
        // the answer arrives (about 27 ms after the request for a 31 ms capture), so a frame is timed at its answer − 4 ms.
        shots.push({ t: Date.now() - 4, png: Buffer.from(data, "base64") });
      } catch { await new Promise((done) => setTimeout(done, 16)); } // a navigation in progress
    };
    for (let i = 0; i < 3; i++) await grab();
    const fired = Date.now();
    let event = null;
    const waited = until ? Promise.resolve(until).then((at) => { event = at; }) : null;
    const done = trigger ? Promise.resolve().then(trigger) : Promise.resolve();
    if (resume) await Promise.race([resume, new Promise((ok) => setTimeout(ok, timeout))]);
    for (;;) {
      await grab();
      const now = Date.now();
      if (now - fired > timeout) break;
      if (until ? event !== null && now > event + after : now > fired + duration) break;
    }
    await done;
    if (waited) await Promise.race([waited, new Promise((ok) => setTimeout(ok, 50))]);
    // The page's clock against node's (both epoch milliseconds, measured round the call).
    const n0 = Date.now();
    const { samples, events, page: p0 } = await page.evaluate(() => ({ ...window.__film.stop(), page: performance.timeOrigin + performance.now() }));
    const offset = p0 - (n0 + Date.now()) / 2;
    const toNode = (t) => t - offset;
    const meta = await sharp(shots[shots.length - 1].png).metadata();
    return { box, follow, area, shots, fired, event, toNode, dsf: meta.width / area.width,
      samples: samples.map((s) => ({ ...s, t: toNode(s.t) })), events: events.map((e) => ({ ...e, t: toNode(e.t) })) };
  };
  // Following in the pixels. The box the page reports and the frame the compositor draws can be a frame or two apart
  // while a sheet glides (its layout transitions run on the compositor on the web), which is enough to lose a 20 px icon.
  // So a followed icon is found in each frame: the frame before the event gives its picture, and each later frame is
  // searched round the reported box for the place that matches it best (grey levels, sum of differences). A frame where
  // nothing matches well (the icon clipped or covered) keeps the reported box and says so in the trace.
  const grey = async (png) => {
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
  };
  // A layout transition can also scale the row it sits in, so the picture is tried at 100, 85 and 70 %. Coarse search on a
  // 2 px grid, then the best place refined to the pixel. Distinct: its difference at most 55 % of the window's mean.
  const shrink = (tpl, k) => {
    const w = Math.max(4, Math.round(tpl.w * k)), h = Math.max(4, Math.round(tpl.h * k)), data = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = tpl.data[Math.min(tpl.h - 1, Math.floor(j / k)) * tpl.w + Math.min(tpl.w - 1, Math.floor(i / k))];
    return { data, w, h };
  };
  const locate = (img, picture, cx, cy, rx, ry) => {
    let result = null;
    for (const k of [1, 0.85, 0.7]) {
      const tpl = k === 1 ? picture : shrink(picture, k);
      const sad = (x, y) => {
        let s = 0;
        for (let j = 0; j < tpl.h; j += 2) {
          const row = (y + j) * img.w + x, trow = j * tpl.w;
          for (let i = 0; i < tpl.w; i += 2) s += Math.abs(img.data[row + i] - tpl.data[trow + i]);
        }
        return s;
      };
      const x0 = Math.max(0, Math.round(cx - tpl.w / 2 - rx)), x1 = Math.min(img.w - tpl.w, Math.round(cx - tpl.w / 2 + rx));
      const y0 = Math.max(0, Math.round(cy - tpl.h / 2 - ry)), y1 = Math.min(img.h - tpl.h, Math.round(cy - tpl.h / 2 + ry));
      let best = Infinity, bx = x0, by = y0, sum = 0, n = 0;
      for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const s = sad(x, y); sum += s; n += 1; if (s < best) { best = s; bx = x; by = y; } }
      for (let y = Math.max(y0, by - 2); y <= Math.min(y1, by + 2); y++) for (let x = Math.max(x0, bx - 2); x <= Math.min(x1, bx + 2); x++) { const s = sad(x, y); if (s < best) { best = s; bx = x; by = y; } }
      if (!n) continue;
      const ratio = best / (sum / n);
      if (!result || ratio < result.ratio) result = { x: bx + tpl.w / 2, y: by + tpl.h / 2, ratio: Math.round(ratio * 100) / 100, scale: k };
    }
    return result ? { ...result, distinct: result.ratio <= 0.55 } : { x: cx, y: cy, distinct: false, ratio: 1, scale: 1 };
  };
  /** The probed values the page had at time t (its last animation frame at or before t). */
  const sampleAt = (rec, t) => {
    let found = rec.samples[0];
    for (const s of rec.samples) { if (s.t <= t) found = s; else break; }
    return found;
  };
  // `frame`: a fixed clip (CSS px) instead of the followed icon, for the context round it.
  // `match: false`: crop at the reported box only (for an element that changes shape, like a button that morphs).
  const cut = async (rec, n, { at = rec.fired, from = 0, span = 600, every = 0, max = 24, perRow = 12, describe, beforeAt = Math.min(at + from, rec.fired), frame, match = true } = {}) => {
    const before = [...rec.shots].reverse().find((s) => s.t < beforeAt - 4);
    let picked = rec.shots.filter((s) => s.t >= at + from - 1 && s.t <= at + span + 4);
    // About `every` ms apart: each frame at least three quarters of it after the last one kept (every frame when the
    // captures already come that far apart).
    if (every) picked = picked.reduce((kept, s) => (!kept.length || s.t - kept[kept.length - 1].t >= every * 0.75 ? [...kept, s] : kept), []);
    picked = picked.slice(0, max);
    const frames = [...(before ? [{ shot: before, label: "before" }] : []), ...picked.map((shot) => ({ shot, label: null }))];
    if (process.env.ICONS_FILM_RAW === "1") {
      const dir = path.join(out, n + "-raw");
      fs.mkdirSync(dir, { recursive: true });
      frames.forEach(({ shot }, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(2, "0")}-${Math.round(shot.t - at)}.png`), shot.png));
      fs.writeFileSync(path.join(dir, "area.json"), JSON.stringify({ area: rec.area, box: rec.box, samples: frames.map(({ shot }) => sampleAt(rec, shot.t)?.box) }));
    }
    const ref = before ? sampleAt(rec, before.t)?.p : rec.samples[0]?.p;
    const { area, dsf } = rec;
    const box = frame ?? rec.box;
    const follow = frame ? null : rec.follow;
    const w = Math.round(box.width * dsf), h = Math.round(box.height * dsf);
    const cells = [];
    const trace = [];
    // The followed icon's picture: the first frame of the recording (before the trigger, at rest), at its reported box.
    let tpl = null;
    const first = rec.shots[0], firstBox = follow && match ? sampleAt(rec, first.t)?.box : null;
    if (firstBox) {
      const img = await grey(first.png);
      const tw = Math.round(firstBox[2] * dsf), th = Math.round(firstBox[3] * dsf), tx = Math.round((firstBox[0] - area.x) * dsf), ty = Math.round((firstBox[1] - area.y) * dsf);
      if (tx >= 0 && ty >= 0 && tx + tw <= img.w && ty + th <= img.h) {
        const data = new Uint8Array(tw * th);
        for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) data[j * tw + i] = img.data[(ty + j) * img.w + tx + i];
        tpl = { data, w: tw, h: th };
      }
    }
    for (const { shot, label } of frames) {
      const s = sampleAt(rec, shot.t);
      let x = box.x, y = box.y, found = null;
      if (follow && s?.box) {
        x = s.box[0] + s.box[2] / 2 - box.width / 2; y = s.box[1] + s.box[3] / 2 - box.height / 2;
        if (tpl) {
          const img = await grey(shot.png);
          found = locate(img, tpl, (s.box[0] + s.box[2] / 2 - area.x) * dsf, (s.box[1] + s.box[3] / 2 - area.y) * dsf, 10 * dsf, 120 * dsf);
          if (found.distinct) { x = found.x / dsf + area.x - box.width / 2; y = found.y / dsf + area.y - box.height / 2; }
        }
      }
      const meta = await sharp(shot.png).metadata();
      const left = Math.max(0, Math.min(meta.width - w, Math.round((x - area.x) * dsf))), top = Math.max(0, Math.min(meta.height - h, Math.round((y - area.y) * dsf)));
      const input = await sharp(shot.png).extract({ left, top, width: Math.min(w, meta.width), height: Math.min(h, meta.height) }).png().toBuffer();
      const t = Math.round(shot.t - at);
      const text = label ?? `${t >= 0 ? "+" : "−"}${Math.abs(t)} ms`;
      const hidden = found && !found.distinct;
      trace.push({ label: text, t, values: s?.p ?? null, ...(found ? { found: found.distinct ? "in the frame" : "not found (clipped or covered)", match: found.ratio, matchScale: found.scale, shiftFromReported: Math.round((y - (s.box[1] + s.box[3] / 2 - box.height / 2)) * 10) / 10 } : {}) });
      cells.push({ input, text: hidden ? `${text} · hidden` : text, sub: describe && s?.p ? describe(s.p, ref ?? s.p) : "" });
    }
    const cellW = Math.max(w, describe ? 150 : 0);
    // Labels grow with wide frames so they stay readable when the strip is viewed whole.
    const font = Math.max(18, Math.round(cellW / 26)), small = Math.max(14, Math.round(font * 0.78));
    const label = Math.round(describe ? font * 1.3 + small * 1.5 : font * 1.65), gap = 8;
    const cols = Math.min(perRow, cells.length), rows = Math.ceil(cells.length / cols);
    const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const layers = [];
    cells.forEach((cell, i) => {
      const left = (i % cols) * (cellW + gap), top = Math.floor(i / cols) * (h + label + gap);
      layers.push({ input: cell.input, left: left + Math.floor((cellW - w) / 2), top });
      layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cellW}" height="${label}"><text x="${cellW / 2}" y="${Math.round(font * 1.15)}" font-family="sans-serif" font-size="${cell.text.length > 12 && font === 18 ? 15 : font}" text-anchor="middle" fill="${ink}">${escape(cell.text)}</text>${cell.sub ? `<text x="${cellW / 2}" y="${Math.round(font * 1.3 + small * 1.15)}" font-family="sans-serif" font-size="${small}" text-anchor="middle" fill="${ink}">${escape(cell.sub)}</text>` : ""}</svg>`), left, top: top + h });
    });
    await sharp({ create: { width: cols * (cellW + gap) - gap, height: rows * (h + label + gap) - gap, channels: 4, background: ground } }).composite(layers).png().toFile(path.join(out, n + ".png"));
    const rel = (t) => Math.round(t - at);
    fs.writeFileSync(path.join(out, n + ".json"), JSON.stringify({ anchor: "times in ms from the anchor (negative: before it)", trigger: rel(rec.fired),
      event: rec.event == null ? null : rel(rec.event), pointer: rec.events.map((e) => ({ type: e.type, t: rel(e.t) })), frames: trace,
      samples: rec.samples.map((s) => ({ t: rel(s.t), ...s.p })) }, null, 1));
    console.log("capture:", n);
    return trace;
  };
  /** Stretches of a recording where `holds` is true, merged across gaps shorter than `gap` ms. */
  const episodes = (rec, holds, gap = 120) => {
    const found = [];
    for (const s of rec.samples) {
      if (!s.p || !holds(s.p)) continue;
      const last = found[found.length - 1];
      if (last && s.t - last.end <= gap) last.end = s.t;
      else found.push({ start: s.t, end: s.t });
    }
    return found;
  };
  /** When a probed value starts and stops changing (null if it never changes): from the first frame that leaves its
   *  first value to the last frame not yet at its final one (`settled`: the next frame, the first at rest). */
  const moving = (rec, key, epsilon = 0.002) => {
    const values = rec.samples.filter((s) => typeof s.p?.[key] === "number");
    if (values.length < 2) return null;
    const first = values[0].p[key], last = values[values.length - 1].p[key];
    const start = values.find((s) => Math.abs(s.p[key] - first) > epsilon);
    if (!start) return null;
    const i = values.findLastIndex((s) => Math.abs(s.p[key] - last) > epsilon);
    return { start: start.t, end: values[i].t, settled: (values[i + 1] ?? values[i]).t };
  };
  // Where the parts of each animated icon sit in the page (IconFrame > Part layers, see parts.tsx).
  const part = (root, ...nth) => [root, ...nth.map((i) => `:nth-child(${i})`)].join(" > ");
  const gearProbes = (root) => [["turn", part(root, 1), "rot"], ["hub", part(root, 3), "scale"], ["hubShown", part(root, 3), "op"],
    ["loading", part(root, 2), "op"], ["alarm", `${part(root, 3)} circle:nth-of-type(2)`, "attr:fill-opacity"]];
  const bellProbes = (root) => [["dome", part(root, 2), "rot"], ["clapper", part(root, 1), "rot"]];
  const bagProbes = (root) => [["lift", part(root, 1), "ty"], ["squash", part(root, 1), "sy"], ["handle", part(root, 1, 1), "rot"], ["opening", part(root, 1, 1), "sy"]];
  const badgeProbes = (id, key) => [[`${key}Scale`, `[data-testid="${id}"]`, "scale"], [`${key}Op`, `[data-testid="${id}"]`, "op"], [`${key}Text`, `[data-testid="${id}"]`, "text"]];
  // The pressed poses (tokens.ts and the glyphs): the gear turns 18° on, the bell's dome tips −8°, the bag's handle −12°.
  const iconPress = { gear: 18, bell: -8, bag: -12 };
  /** The bell's ring for what is waiting swings 14° (the entrance's greeting only 9°). */
  const iconRing = 14;
  const sel = { gear: '[data-testid="brand-icon-settings"]', bell: '[data-testid="brand-icon-bell"]', bag: '[data-testid="brand-icon-bag"]' };
  const deg = (v) => `${v < 0 ? "−" : ""}${Math.abs(Math.round(v * 10) / 10)}°`;
  const describeGear = (p, ref) => `${deg((p.turn ?? 0) - (ref.turn ?? 0))}${p.alarm > 0.02 ? ` danger ${p.alarm.toFixed(2)}` : p.loading > 0.02 ? ` loading ${p.loading.toFixed(1)}` : ""}`;
  const describeBell = (p) => `${deg(p.dome ?? 0)} Δ${deg((p.clapper ?? 0) - (p.dome ?? 0))}`;
  // Pixels that differ at all (no tolerance): the classic icons must be identical.
  const differing = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return Number.POSITIVE_INFINITY;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) changed += 1;
    }
    return changed;
  };
  const received = () => page.evaluate(() => window.dispatchEvent(new Event("naturecare:notification-received")));
  // The phone's notification state, stood in: the bell takes the event at once, and on the web the centre reads the state
  // again when it opens (push.status, which answers with the stand-in while one is set), so both hold the same state.
  const pushState = (detail) => page.evaluate((d) => {
    window.__naturecarePushReview = { ...d };
    window.dispatchEvent(new CustomEvent("naturecare:push-status", { detail: d }));
  }, detail);
  // The phone's encrypted storage on the web uses WebCrypto: a review switch makes the next writes slow or refused.
  const storageSwitch = () => page.evaluate(() => {
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    window.__iconSave = { mode: "ok", delay: 0 };
    crypto.subtle.encrypt = async (...args) => {
      const plan = window.__iconSave;
      if (plan.delay) await new Promise((done) => setTimeout(done, plan.delay));
      // The refusal's moment, the anchor of the gear's failure strip.
      if (plan.mode === "fail") { window.__iconSaveRefusedAt = window.__iconSaveRefusedAt ?? performance.timeOrigin + performance.now(); throw new Error("review: storage refused"); }
      return original(...args);
    };
  });
  await storageSwitch();
  const savePlan = (mode, delay = 0) => page.evaluate(([m, d]) => { window.__iconSave = { mode: m, delay: d }; window.__iconSaveRefusedAt = undefined; }, [mode, delay]);
  const openAppearance = async () => {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  const checked = async (style) => (await testId(`icon-style-${style}`).getAttribute("aria-checked")) === "true";
  const review = async () => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
  };
  // The save's toast covers the header. Wait for it to come here: `toastGone` alone returned before it had appeared, and
  // the baseline of the header was a picture of the toast (run 52836690391). An earlier save's toast (choosing the original
  // design right before) goes first, so the one seen here is this save's (run 52850557954 found both on the screen).
  const apply = async () => {
    await review();
    await toastGone();
    await button("اعتماد المظهر").click();
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "visible" });
  };
  // Both cards, the preview control and the changes bar fully on screen (360 wide, larger text included).
  const cardsInView = async (where) => {
    await button(reduced ? "عرض الحالات" : "تشغيل المعاينة").scrollIntoViewIfNeeded();
    const boxes = await Promise.all([testId("icon-style-classic"), testId("icon-style-animated"), button(reduced ? "عرض الحالات" : "تشغيل المعاينة")].map((l) => l.boundingBox()));
    const bar = await testId("changes-bar").boundingBox().catch(() => null);
    const floor = bar ? bar.y : view.height;
    for (const box of boxes) assert.ok(box && box.y >= 0 && box.y + box.height <= floor + 1 && box.x >= -1 && box.x + box.width <= view.width + 1, `${where}: cards and preview control fully visible`);
  };

  // The bell and bag counts each card's preview shows (cells: gear, bell, bag, eye), once the play has settled.
  const cardCounts = () => page.evaluate(() => Object.fromEntries(["classic", "animated"].map((style) => {
    const cells = [...document.querySelector(`[data-testid="icon-style-${style}"]`).firstElementChild.children];
    const digits = (cell) => (cell?.textContent.match(/\d+\+?/g) ?? []).join(",");
    return [style, { bell: digits(cells[1]), bag: digits(cells[2]) }];
  })));
  const sameCounts = async (when, expected) => {
    await page.waitForTimeout(500);
    const counts = await cardCounts();
    assert.deepEqual(counts.animated, counts.classic, `${when}: both cards show the same bell and bag counts (${JSON.stringify(counts)})`);
    assert.deepEqual(counts.classic, expected, `${when}: the counts are ${JSON.stringify(expected)}`);
    mark(`cards ${when}: classic ${JSON.stringify(counts.classic)} = animated ${JSON.stringify(counts.animated)}`);
    (report.cardCounts ??= []).push({ when, ...counts });
  };

  // ICONS_SCREENCAST=1: a CDP screencast of the whole review (where Playwright's video recording is unavailable).
  let stopScreencast = async () => {};
  if (process.env.ICONS_SCREENCAST === "1") {
    const dir = path.join(out, `screencast-${tag}`);
    fs.mkdirSync(dir, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on("Page.screencastFrame", (frame) => {
      const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(frame.data, "base64"));
      frames.push({ file, at: frame.metadata.timestamp });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: view.width * 2, maxHeight: view.height * 2 });
    stopScreencast = async () => {
      await cdp.send("Page.stopScreencast").catch(() => {});
      fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
    };
  }
  const finish = async () => {
    await stopScreencast();
    fs.writeFileSync(path.join(out, `icons-${tag}-report.json`), JSON.stringify(report, null, 2));
  };

  // Sign in; the theme and text size of the run are applied first (classic icons).
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await require("./choose-original.cjs")(page);
  // A reminder behind home content still has a visible bounding box. Check its
  // painted bottom padding below the header, without changing its hit testing.
  const reminder = testId("bell-unread-hint");
  await reminder.waitFor({ state: "visible" });
  const stage = testId("home-stage-frame");
  await stage.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await page.waitForTimeout(350); // 180 ms fade-in
  const box = await reminder.boundingBox();
  const header = await testId("shell-header").boundingBox();
  const y = Math.floor(box.y + box.height - 4);
  assert.ok(y > header.y + header.height && y > (await stage.boundingBox()).y, "probe where the hint overlaps the carousel");
  const [pointerEvents, background] = await reminder.evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.pointerEvents, style.backgroundColor.match(/\d+/g).slice(0, 3).map(Number)];
  });
  assert.equal(pointerEvents, "none", "the reminder lets touches through");
  const reminderStrip = await page.screenshot({ scale: "css", clip: { x: Math.round(box.x + box.width / 2) - 30, y, width: 60, height: 1 } });
  const pixels = await sharp(reminderStrip).removeAlpha().raw().toBuffer();
  assert.ok(pixels.every((value, i) => Math.abs(value - background[i % 3]) <= 2), "the unread reminder paints above home content");
  // Restore the initial scroll before comparing the header crops (they include the first few pixels below it).
  await stage.evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
  if (night || larger) {
    await openAppearance();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await apply();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone();
    await tab("الرئيسية").click();
  }
  await page.getByRole("button", { name: "الإشعارات، 2 غير مقروء", exact: true }).waitFor();
  await page.getByRole("button", { name: "السلة فارغة", exact: true }).waitFor();

  // 1) Classic is the default: no animated icon anywhere. Baselines of the header (2 unread, empty cart) and the rows.
  assert.equal(await brandCount(), 0, "classic draws no icon of the animated family");
  await settledHeader();
  const headerArea = await headerBox();
  const classicHeader = await clip(name("01-classic-header"), headerArea);
  await tab("حسابي").click();
  const rowsOf = () => union([button("مظهر التطبيق"), button("تفضيلات العرض"), button("تخصيص بطاقات الرئيسية")], 4);
  // The page above the rows can still be filling: it pushed them behind the tab bar after a single scroll, and the
  // baseline was cut. Put them in the middle again until they stay there and nothing covers the last one.
  const settledRows = async () => {
    const last = button("تخصيص بطاقات الرئيسية");
    let before = null;
    for (let i = 0; i < 20; i++) {
      await button("مظهر التطبيق").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(400);
      const now = (await button("مظهر التطبيق").boundingBox())?.y;
      const clear = await last.evaluate((el) => {
        const box = el.getBoundingClientRect(), top = document.elementFromPoint(box.x + box.width / 2, box.bottom - 2);
        return !!top && (el === top || el.contains(top));
      });
      if (clear && now === before) return;
      before = now;
    }
    assert.fail("the account rows settle in the middle of the page, with nothing over them");
  };
  await settledRows();
  const classicRows = await clip(name("02-classic-account-rows"), await rowsOf());
  mark("classic is the default: header and account rows captured as the classic baseline");

  // 2) The preference: both cards, the same four icons in the same states, classic selected; the preview saves nothing.
  await button("مظهر التطبيق").click();
  await heading("مظهر التطبيق").waitFor();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  assert.ok(await checked("classic"), "classic is selected for an existing account");
  assert.ok(!(await checked("animated")));
  await cardsInView("cards");
  await page.waitForTimeout(400);
  const cards = await union([testId("icon-style-classic"), testId("icon-style-animated")], 4);
  await clip(name("03-cards-classic"), cards);
  await shot(name("03b-sheet-cards-classic"));
  const preview = await union([testId("preview-gear"), testId("preview-bag")], 16);
  const previewBox = { ...preview, x: Math.max(0, preview.x - 70), width: Math.min(view.width - Math.max(0, preview.x - 70), preview.width + 80) };
  await strip(name("04-preview-play"), previewBox, { count: reduced ? 4 : 14, every: 90, trigger: () => button(reduced ? "عرض الحالات" : "تشغيل المعاينة").click() });
  // Each play adds one notice and one piece in both cards at once: after it, both show the same counts.
  await sameCounts("after a preview play", { bell: "3", bag: "3" });
  assert.ok(await checked("classic"), "the preview does not change her choice");
  assert.equal(await testId("changes-bar").count(), 0, "nor create a change");
  // Adjust: another appearance choice turns the preview gear one tooth (nothing saved); discarded right after.
  const gearCell = await union([testId("preview-gear")], 8);
  await strip(name("04b-gear-adjust"), gearCell, { count: reduced ? 3 : 8, every: 40, follow: testId("preview-gear"), trigger: () => page.getByRole("radio", { name: "كبير", exact: true }).click() });
  await button("تجاهل التغييرات").click();
  await testId("changes-bar").waitFor({ state: "detached" });
  mark("cards: the same four icons in the same states, classic marked; the preview and an adjust step change nothing saved");

  // 3) Choosing «متحرّك وتفاعلي» previews it everywhere but saves nothing; leaving restores the classic header exactly.
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  assert.ok(await checked("animated"));
  await testId("icon-style-saved").waitFor();
  await page.waitForTimeout(reduced ? 200 : 1700);
  await cardsInView("draft");
  await clip(name("05-cards-animated-draft"), cards);
  await shot(name("05b-sheet-cards-draft"));
  // Choosing the animated style played the preview again: one more notice and piece, in both cards.
  await sameCounts("after choosing «متحرّك وتفاعلي» (its own play)", { bell: "4", bag: "4" });
  await review();
  await page.getByLabel("نمط الأيقونات: من كلاسيكي إلى متحرّك وتفاعلي", { exact: true }).waitFor();
  await page.waitForTimeout(400);
  await shot(name("06-review"));
  await button("إغلاق").last().click();
  await heading("مراجعة التغييرات").waitFor({ state: "hidden" });
  await button("إغلاق").click();
  await testId("changes-leave").waitFor();
  await button("الخروج دون حفظ").click();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await page.waitForTimeout(500);
  assert.equal(await brandCount(), 0, "leaving without saving returns every icon to classic");
  await tab("الرئيسية").click();
  await settledHeader();
  const afterCancel = await clip(name("07-classic-header-after-cancel"), headerArea);
  const cancelDiff = await differing(classicHeader, afterCancel);
  assert.equal(cancelDiff, 0, `the classic header is identical after the preview (${cancelDiff} pixels differ)`);
  mark("cancel restores: classic header identical to its baseline (0 pixels differ)");

  // 4) A refused write keeps classic, says so for her account and offers an explicit retry; the retry waits, then succeeds.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await testId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  await savePlan("fail", 350);
  await review();
  await page.waitForTimeout(500);
  const reviewGear = await union([testId("review-gear")], 8);
  // Filmed from the press of «اعتماد المظهر» through the refusal to the end of the danger hub; the clip follows the gear
  // frame by frame (the message that appears moves the sheet under it). 08: the whole journey from the press; 08b: every
  // frame across the refusal (the 100 ms recoil, the 240 ms return, the hub turning danger), timed from the refusal;
  // 08c: the gear's column of the sheet at the same moments (the row is out of sight while the sheet grows for the message).
  const gearRoot = '[data-testid="review-gear"]';
  const refusal = await record({ box: reviewGear, follow: gearRoot, probes: gearProbes(gearRoot), trigger: () => button("اعتماد المظهر").click(), duration: 2600 });
  const refusedAt = refusal.toNode(await page.evaluate(() => window.__iconSaveRefusedAt));
  assert.ok(Number.isFinite(refusedAt), "the write was refused while filming");
  await cut(refusal, name("08-review-gear-refused"), { from: 0, span: refusedAt - refusal.fired + 1700, every: 160, describe: describeGear });
  const refusalFrames = await cut(refusal, name("08b-review-gear-refusal-frames"), { at: refusedAt, from: 0, span: reduced ? 400 : 560, every: reduced ? 100 : 35, perRow: 9,
    beforeAt: refusedAt, describe: describeGear });
  // The gear's column of the sheet over the same moments: where the row is while the message comes in.
  const column = { x: refusal.area.x, y: Math.max(0, reviewGear.y - 300), width: refusal.area.width, height: 0 };
  column.height = Math.min(view.height - column.y, 460);
  await cut(refusal, name("08c-review-sheet-column"), { at: refusedAt, from: 0, span: reduced ? 300 : 240, every: reduced ? 100 : 40, beforeAt: refusedAt, frame: column });
  report.gearRefusalHiddenFrames = refusalFrames.filter((f) => f.found && f.found !== "in the frame").map((f) => f.label);
  {
    // The recoil and the danger hub, from the page's own frames (the strip shows them; these numbers prove them).
    const after = refusal.samples.filter((s) => s.t >= refusedAt && s.p?.turn != null);
    const rest = sampleAt(refusal, refusedAt).p.turn;
    const deepest = Math.min(...after.map((s) => s.p.turn - rest));
    const alarm = Math.max(...after.map((s) => s.p.alarm ?? 0));
    const back = after.find((s) => s.t > refusedAt + 120 && Math.abs(s.p.turn - rest) < 0.3);
    report.gearRefusal = { recoilDegrees: Math.round(deepest * 10) / 10, alarmPeak: alarm, backAtMs: back ? Math.round(back.t - refusedAt) : null };
    if (reduced) assert.ok(Math.abs(deepest) < 0.3 && alarm > 0.95, `reduced motion: no recoil, the danger hub shown still (${JSON.stringify(report.gearRefusal)})`);
    else assert.ok(deepest <= -10 && alarm > 0.95 && back && back.t - refusedAt < 700, `the gear recoils about 12° and comes back, its hub turns danger (${JSON.stringify(report.gearRefusal)})`);
  }
  const failure = "تعذّر حفظ المظهر لحسابك، وبقي المظهر السابق كما هو. أعيدي المحاولة.";
  await page.getByText(failure, { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(300);
  await shot(name("09-save-failed"));
  const retry = button("إعادة محاولة الحفظ").last();
  await retry.waitFor();
  assert.ok(await button("اعتماد المظهر").isEnabled(), "the apply button stays as a second way to retry");
  await savePlan("ok", 700);
  const reviewGearNow = await union([testId("review-gear")], 8);
  // The spinner while the write runs; on success the sheet closes at once (navigation never waits for the check), so the
  // check is seen on the header gear back home (12-home-recalled-check).
  // The toast is watched for from the start: the frames take longer than it stays.
  const toastSeen = page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ timeout: 15000 })
    .then(() => page.screenshot({ path: path.join(out, name("11-save-success") + ".png") }));
  const saving = await record({ box: reviewGearNow, follow: gearRoot, probes: gearProbes(gearRoot), trigger: () => retry.click(), duration: 1100 });
  await cut(saving, name("10-review-gear-saving"), { from: 0, span: 1000, every: reduced ? 120 : 60, perRow: 9, describe: describeGear });
  await toastSeen;
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await savePlan("ok", 0);
  mark("save: a refused write keeps classic with an account-worded message and «إعادة محاولة الحفظ»; the retry waits for the real write, then confirms");
  if (cardsOnly) { await finish(); return; }

  // 5) Home within a few seconds of the save: the gear shows the check it did not see, once; then a press.
  await toastGone();
  await tab("الرئيسية").click();
  await testId("brand-icon-settings").waitFor();
  const animatedHeader = await headerBox();
  await strip(name("12-home-recalled-check"), animatedHeader, { count: reduced ? 3 : 16, every: 80 });
  await page.waitForTimeout(1200);
  await clip(name("13-animated-header-rest"), animatedHeader);
  assert.equal(await bellBadge().innerText(), "2");
  // Gold marks a state only: at rest the gear's hub, the bell's clapper and the bag's leaf wear their own ink's tint.
  report.restingGold = {};
  for (const part of ["settings", "bell", "bag"]) {
    const weight = await restingGold(page, `[data-testid="brand-icon-${part}"]`);
    report.restingGold[part] = weight;
    assert.ok(weight !== null && weight <= 0.01, `no gold at rest on the header ${part} (${weight})`);
  }
  mark("gold marks a state only: none at rest on the header gear, bell or bag");
  // Finger up: each header icon goes back with a timed 170 ms strong ease-out (iconTiming.release). A tap opens its
  // screen at once and the header icon leaves with the home screen, so the release is filmed on a press she slides off:
  // down on the icon, held in its pressed pose, moved onto the title and lifted there (no tap: nothing opens). Frames
  // from the pointer-up, 40 ms apart; the page's own frames prove the timing.
  const title = await page.getByRole("heading", { name: "NatureCare", exact: true }).boundingBox();
  const releases = {};
  const releaseOf = async (n, target, probes, key, { pose, rest, describe }) => {
    const b = await target.boundingBox();
    const box = await union([target], 8);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2, { steps: 4 });
    await page.waitForTimeout(150);
    const rec = await record({ box, probes, trigger: () => page.mouse.up(), duration: 450 });
    const up = rec.events.find((e) => e.type === "pointerup")?.t ?? rec.fired;
    await cut(rec, n, { at: up, from: 0, span: 240, every: 40, beforeAt: up, describe });
    const held = sampleAt(rec, up).p[key];
    const target0 = rest(held);
    const after = rec.samples.filter((s) => s.t >= up && typeof s.p?.[key] === "number");
    // The timed release lies between the last frame still in the pressed pose and the first frame at rest (the page's
    // frames can be 16–50 ms apart while it is busy, so both bounds are frames, not guesses).
    const started = after.find((s) => Math.abs(s.p[key] - held) > 0.001);
    const lastHeld = started ? [...after].reverse().find((s) => s.t < started.t) : null;
    const atRest = started ? after.find((s) => s.t > started.t && Math.abs(s.p[key] - target0) <= 0.001) : null;
    const beyond = Math.max(0, ...after.map((s) => (s.p[key] - target0) * Math.sign(target0 - held)));
    releases[key] = { held, rest: target0, startsMs: started ? Math.round(started.t - up) : null,
      durationMs: lastHeld && atRest ? Math.round(atRest.t - lastHeld.t) : null, overshoot: Math.round(beyond * 100) / 100 };
    if (reduced) assert.ok(Math.abs(held - target0) < 0.3 && !started, `${n}: reduced motion keeps the icon still under the finger (${JSON.stringify(releases[key])})`);
    else {
      assert.ok(Math.abs(held - pose(held)) < 0.5, `${n}: held in its pressed pose before the finger lifts (${JSON.stringify(releases[key])})`);
      assert.ok(started && started.t - up <= 100, `${n}: the release starts as the finger lifts (${JSON.stringify(releases[key])})`);
      assert.ok(releases[key].durationMs >= 130 && releases[key].durationMs <= 210 && beyond < 0.05, `${n}: a timed 170 ms ease-out to rest, no overshoot (${JSON.stringify(releases[key])})`);
    }
    await heading("أهلاً ليلى").waitFor(); // nothing opened
  };
  const gearRest = (held) => held - iconPress.gear + 45; // the next tooth: it looks the same, so it never turns back
  await releaseOf(name("13c-gear-release"), gearButton(), gearProbes('[data-testid="brand-icon-settings"]'), "turn",
    { pose: (held) => Math.round((held - iconPress.gear) / 45) * 45 + iconPress.gear, rest: reduced ? (held) => held : gearRest, describe: describeGear });
  await releaseOf(name("13d-bell-release"), bellButton(), bellProbes('[data-testid="brand-icon-bell"]'), "dome",
    { pose: () => iconPress.bell, rest: () => 0, describe: describeBell });
  await releaseOf(name("13e-bag-release"), cartButton(), bagProbes('[data-testid="brand-icon-bag"]'), "handle",
    { pose: () => iconPress.bag, rest: () => 0, describe: (p) => `handle ${deg(p.handle ?? 0)}` });
  report.release = releases;
  const gearBox = await gearButton().boundingBox();
  await page.mouse.move(gearBox.x + gearBox.width / 2, gearBox.y + gearBox.height / 2);
  await strip(name("13b-gear-pressed"), await union([gearButton()], 8), { count: reduced ? 2 : 5, every: 40, trigger: () => page.mouse.down() });
  await page.mouse.up();
  await tab("حسابي").waitFor();
  await tab("الرئيسية").click();
  await testId("brand-icon-settings").waitFor();
  mark(`back home after the save: the gear shows the check of the save it did not see, once; a press squeezes and catches; finger up: ${JSON.stringify(releases)}`);

  // 6) Restored at launch without the classic icons flashing first; the launch entrance plays once.
  await page.addInitScript(() => {
    window.__classicFlash = false;
    const watch = () => {
      const observer = new MutationObserver(() => {
        const gear = document.querySelector('[aria-label="الإعدادات"]');
        if (gear && !gear.querySelector('[data-testid="brand-icon-settings"]')) window.__classicFlash = true;
        if (gear && gear.querySelector('[data-testid="brand-icon-settings"]')) observer.disconnect();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.documentElement) watch(); else document.addEventListener("DOMContentLoaded", watch);
  });
  // Filmed from the reload: the page records every frame from its first script (an init script), the screenshots run
  // across the navigation. 14: the header from its first paint (the frame before it is the «before»); 14b: the bell alone
  // from the moment its ring starts, with the dome's angle and the clapper's offset from it under each frame.
  const launchBox = await headerBox();
  const launchBell = await union([bellButton()], 6);
  const launchProbes = [["gear", sel.gear, "exists"], ...gearProbes(sel.gear), ...bellProbes(sel.bell), ...bagProbes(sel.bag),
    ...badgeProbes("brand-badge-bell", "bellBadge"), ...badgeProbes("brand-badge-bag", "bagBadge")];
  await page.addInitScript(filmSampler);
  await page.addInitScript((probes) => window.__film.start(null, probes), launchProbes);
  let appeared, committed;
  const headerDrawn = new Promise((ok) => { appeared = ok; });
  const navigated = new Promise((ok) => { committed = ok; });
  const launch = await record({ box: launchBox, boot: true, until: headerDrawn, after: 2200, timeout: 15000, resume: navigated,
    trigger: async () => { await page.reload({ waitUntil: "commit" }); committed(); await testId("brand-icon-settings").waitFor(); appeared(Date.now()); } });
  const firstPaint = launch.samples.find((s) => s.p?.gear === 1)?.t;
  assert.ok(firstPaint, "the launch was filmed from the first paint of the header");
  // The gear's angle from where it comes to rest (its last frame): the entrance starts a tooth back (−45°, which looks the same).
  const gearRestTurn = [...launch.samples].reverse().find((s) => typeof s.p?.turn === "number")?.p.turn ?? 0;
  const describeHeader = (p) => `gear ${deg((p.turn ?? gearRestTurn) - gearRestTurn)} · bell ${deg(p.dome ?? 0)} · bag ↕${Math.round((p.lift ?? 0) * 10) / 10}`;
  await cut(launch, name("14-launch-entrance"), { at: firstPaint, from: 0, span: reduced ? 600 : 1400, every: reduced ? 150 : 40, perRow: 8, beforeAt: firstPaint, describe: describeHeader });
  {
    const ring = moving(launch, "dome");
    const span = (keys) => keys.map((key) => moving(launch, key)).filter(Boolean).reduce((all, m) => (all ? { start: Math.min(all.start, m.start), end: Math.max(all.end, m.end), settled: Math.max(all.settled, m.settled) } : m), null);
    const gear = span(["turn", "hub"]), bag = span(["lift", "opening", "handle", "squash"]);
    const domes = launch.samples.filter((s) => typeof s.p?.dome === "number");
    const domeMin = Math.min(0, ...domes.map((s) => s.p.dome));
    const clapperOffset = Math.max(0, ...domes.map((s) => Math.abs((s.p.clapper ?? s.p.dome) - s.p.dome)));
    const unreadAt = launch.samples.find((s) => s.p?.bellBadgeText === "2")?.t;
    // The bell's badge appears once: once it shows, its opacity never drops back before it is fully in (no double pop).
    const ops = launch.samples.map((s) => s.p?.bellBadgeOp).filter((v) => typeof v === "number");
    let seen = false, full = false, badgeDip = false;
    for (const v of ops) { if (v > 0.05) seen = true; if (v >= 0.98) full = true; if (seen && !full && v < 0.05) badgeDip = true; }
    const rel = (t) => (t == null ? null : Math.round(t - firstPaint));
    report.launch = {
      reloadToFirstPaintMs: Math.round(firstPaint - launch.fired),
      noticesShownMs: rel(unreadAt),
      gear: gear && { startMs: rel(gear.start), durationMs: Math.round(gear.end - gear.start), settledMs: rel(gear.settled) },
      bag: bag && { startMs: rel(bag.start), durationMs: Math.round(bag.end - bag.start), settledMs: rel(bag.settled) },
      bellRing: ring && { startMs: rel(ring.start), durationMs: Math.round(ring.end - ring.start), settledMs: rel(ring.settled), domeMin, badgeAtStart: sampleAt(launch, ring.start).p.bellBadgeText },
      clapperMaxOffsetFromDome: Math.round(clapperOffset * 100) / 100,
      bellBadgeDoublePop: badgeDip,
    };
    if (ring) await cut(launch, name("14b-launch-bell-ring"), { at: ring.start, from: -40, span: 560, every: 35, perRow: 9, beforeAt: ring.start - 40, frame: launchBell, describe: describeBell });
    if (reduced) assert.ok(!ring && !gear && !bag, `reduced motion: the header comes up in its end state, nothing turns, rings or lifts (${JSON.stringify(report.launch)})`);
    else {
      assert.ok(ring && domeMin <= -(iconRing - 3), `the bell rings at launch for the 2 waiting (its dome tips past the greeting's 9°) (${JSON.stringify(report.launch)})`);
      assert.equal(report.launch.bellRing.badgeAtStart, "2", "the ring plays with the 2 unread on the badge");
      assert.ok(clapperOffset <= 4.05, `the clapper never leaves the mouth (offset ≤ 4°) (${JSON.stringify(report.launch)})`);
      assert.ok(gear && gear.end - gear.start <= 600 && bag && bag.end - bag.start <= 600, `each icon's entrance takes at most 600 ms (${JSON.stringify(report.launch)})`);
      assert.ok(bag.start - gear.start >= 40, `the header enters as a wave: the bag after the gear (${JSON.stringify(report.launch)})`);
      assert.ok(!badgeDip, `the bell's badge appears once, with the ring (${JSON.stringify(report.launch)})`);
    }
    mark(`launch: ${JSON.stringify(report.launch)}`);
  }
  assert.equal(await page.evaluate(() => window.__classicFlash), false, "the saved animated style is the first one drawn after a restart");
  await storageSwitch();
  mark("restart: the animated style is restored per account and drawn first (no classic flash); the launch entrance plays once");

  // 7) A refresh with nothing new moves nothing.
  await page.waitForTimeout(1200);
  await received();
  await page.waitForTimeout(700);
  const still = await headerBox();
  const a = await page.screenshot({ clip: still });
  await page.waitForTimeout(90);
  const b = await page.screenshot({ clip: still });
  assert.equal(await differing(a, b), 0, "a refresh with nothing new moves nothing");
  mark("a refresh with nothing new: the header stays still (no replay)");

  // 8) The bell, every strip started before its event.
  let dangerInk = "#c0392b";
  const bellBox = await union([bellButton()], 14);
  await strip(name("15-bell-arrival"), bellBox, { count: reduced ? 3 : 12, every: 40, trigger: async () => { fixture.add(1); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 3 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(5200); // a new burst after the 5 s window of the last ring
  // Three arrivals 140 ms apart: one ring and exactly one badge pulse for the whole burst (the arrival's), counted from the
  // page's frames over 2 s, past the +681 ms where round 2 pulsed a second time.
  const burst = await record({ box: bellBox, probes: [...bellProbes(sel.bell), ...badgeProbes("brand-badge-bell", "badge")], duration: 2000, trigger: async () => {
    fixture.add(1); await received(); fixture.add(1); await page.waitForTimeout(140); await received(); fixture.add(1); await page.waitForTimeout(140); await received();
  } });
  await cut(burst, name("16-bell-burst"), { from: 0, span: 1100, every: reduced ? 150 : 50, perRow: 12, describe: (p) => `${deg(p.dome ?? 0)} · ×${(p.badgeScale ?? 0).toFixed(2)} · ${p.badgeText ?? ""}` });
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "6", "a burst is counted once, with every arrival");
  {
    const pulses = episodes(burst, (p) => p.badgeScale > 1.04, 100);
    const rings = episodes(burst, (p) => Math.abs(p.dome ?? 0) > 1, 200);
    const counts = burst.samples.map((s) => s.p?.badgeText).filter((v, i, all) => v && v !== all[i - 1]);
    const rel = (t) => Math.round(t - burst.fired);
    report.burst = { pulses: pulses.map((e) => ({ startMs: rel(e.start), endMs: rel(e.end) })), rings: rings.map((e) => ({ startMs: rel(e.start), endMs: rel(e.end) })), counts,
      filmedMs: rel(burst.samples[burst.samples.length - 1].t) };
    assert.equal(pulses.length, reduced ? 0 : 1, `exactly ${reduced ? "no" : "one"} badge pulse across the whole burst (${JSON.stringify(report.burst)})`);
    assert.equal(rings.length, reduced ? 0 : 1, `one ring for the burst (${JSON.stringify(report.burst)})`);
    assert.equal(counts[counts.length - 1], "6", "the badge ends on the count of every arrival");
    dangerInk = await bellBadge().evaluate((el) => getComputedStyle(el).backgroundColor); // the palette's danger, for the send button check
    mark(`burst: ${JSON.stringify(report.burst)}`);
  }
  fixture.extraUnread = 120;
  await received();
  await page.getByRole("button", { name: `الإشعارات، ${fixture.unread()} غير مقروء`, exact: true }).waitFor();
  assert.equal(await bellBadge().innerText(), "99+");
  await page.waitForTimeout(600);
  await clip(name("17-bell-99plus"), bellBox);
  fixture.extraUnread = 0;
  await received();
  await page.getByRole("button", { name: "الإشعارات، 6 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(400);
  await strip(name("18-bell-read-one"), bellBox, { count: reduced ? 3 : 8, every: 40, trigger: async () => { fixture.readFirst(); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 5 غير مقروء", exact: true }).waitFor();
  // Reading one from the centre (the app's own path) updates the count too.
  await bellButton().click();
  await heading("الإشعارات").waitFor();
  // A general notice reads its state first and its action last («غير مقروء، …، تحديد كمقروء»).
  await page.getByRole("button", { name: /^غير مقروء، .*تحديد كمقروء$/ }).first().click();
  await page.getByText("4 غير مقروء", { exact: true }).waitFor();
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "الإشعارات، 4 غير مقروء", exact: true }).waitFor();
  await page.waitForTimeout(400);
  await strip(name("19-bell-read-all"), bellBox, { count: reduced ? 3 : 10, every: 40, trigger: async () => { fixture.readAll(); await received(); } });
  await bellBadge().waitFor({ state: "detached" });
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  await strip(name("20-bell-muted"), bellBox, { count: reduced ? 3 : 8, every: 50, trigger: () => pushState({ configured: true, bound: false, permission: "granted" }) });
  await page.getByRole("button", { name: "الإشعارات، تنبيهات التطبيق متوقفة", exact: true }).waitFor();
  // Muted: an arrival does not ring; the badge alone answers.
  await strip(name("21-bell-muted-arrival"), bellBox, { count: reduced ? 3 : 10, every: 40, trigger: async () => { fixture.add(1); await received(); } });
  await page.getByRole("button", { name: "الإشعارات، 1 غير مقروء، تنبيهات التطبيق متوقفة", exact: true }).waitFor();
  await strip(name("22-bell-muted-to-denied"), bellBox, { count: reduced ? 3 : 12, every: 50, trigger: () => pushState({ configured: true, bound: true, permission: "denied" }) });
  // The web build names the browser's settings in the bell's label (BellIcon bellLabel); the phones keep «الهاتف». The
  // centre's line below follows the state this review stands in for (the phone's, no browser state): the centre reads it
  // again as it opens and keeps it.
  await page.getByRole("button", { name: "الإشعارات، 1 غير مقروء، إذن الإشعارات مرفوض في إعدادات المتصفح", exact: true }).waitFor();
  await bellButton().click();
  await testId("bell-mode-note").getByText(/إذن الإشعارات مرفوض في إعدادات الهاتف/).waitFor();
  await shot(name("23-centre-denied-note"));
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await pushState({ configured: false, bound: false, permission: "unavailable" });
  // Back to the build's own answer (a build without web push answers the same plain state).
  await page.evaluate(() => { delete window.__naturecarePushReview; });
  fixture.readAll();
  await received();
  await page.getByRole("button", { name: "الإشعارات", exact: true }).waitFor();
  mark("bell: arrival, burst counted once (one ring), 99+, read one, read all, muted (slash, arrivals only pulse) and refused (warning after the slash leaves)");

  // 9) The bag: a product flies in and lands, a quick add, the three cart shapes, opening, quantities, removal, undo.
  await tab("المنتجات").click();
  await openAllProducts(page);
  await button("كريم مرطّب").click();
  const add = button("أضيفي إلى السلة");
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  const bagArea = await union([cartButton()], 16);
  await strip(name("24-bag-flight-and-landing"), { x: 0, y: 0, width: view.width, height: Math.min(view.height, 420) }, { count: reduced ? 3 : 12, every: 40, trigger: () => add.click() });
  await page.getByRole("button", { name: "السلة، 1 قطعة", exact: true }).waitFor();
  await bagBadge().getByText("1", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await clip(name("25-bag-one"), bagArea);
  await button("رجوع").click();
  await button("إضافة سريعة: سيروم فيتامين سي").click();
  await add.waitFor();
  await add.click();
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  await button("إغلاق").first().click();
  await page.waitForTimeout(500);
  for (const [label, file] of [["صندوق", "box"], ["سلة", "basket"], ["حقيبة", "bag"]]) {
    await tab("حسابي").click();
    await button("تفضيلات العرض").click();
    await heading("تفضيلات العرض").waitFor();
    await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
    await page.getByRole("radio", { name: label, exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد التفضيلات").click();
    await heading("تفضيلات العرض").waitFor({ state: "hidden" });
    await tab("المنتجات").click();
    await toastGone();
    await page.waitForTimeout(300);
    await clip(name(`26-shape-${file}`), await union([cartButton()], 12));
  }
  mark("bag: flight then landing (badge changes on landing), quick add, the chosen cart shape kept (bag, basket, box)");
  // Opening: the press leads to the cart, where the bag beside the count opens (the bag's place in the header).
  const opening = { ...bagArea, x: Math.max(0, bagArea.x - 20), width: Math.min(view.width, bagArea.width + 60) };
  await strip(name("27-cart-open"), opening, { count: reduced ? 3 : 10, every: 40, trigger: () => cartButton().click() });
  await testId("cart-state").waitFor();
  const cartMark = await union([testId("cart-state")], 12);
  await strip(name("28-cart-increase"), cartMark, { count: reduced ? 3 : 8, every: 40, trigger: () => button("زيادة كريم مرطّب").click() });
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await strip(name("29-cart-remove"), cartMark, { count: reduced ? 3 : 10, every: 40, trigger: () => button("إزالة سيروم فيتامين سي من السلة").click() });
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await strip(name("30-cart-undo"), cartMark, { count: reduced ? 3 : 8, every: 40, trigger: () => button("تراجع").click() });
  await testId("cart-state").getByText("3", { exact: true }).waitFor();
  await button("إزالة سيروم فيتامين سي من السلة").click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  await strip(name("31-cart-emptied"), cartMark, { count: reduced ? 3 : 10, every: 40, trigger: () => button("إزالة كريم مرطّب من السلة").click() });
  await testId("cart-state").getByText("0", { exact: true }).waitFor();
  await button("تراجع").click();
  await testId("cart-state").getByText("2", { exact: true }).waitFor();
  mark("cart: opening, more of a product, removal, undo with the real count, the last removal back to the light posture");

  // 10) The checkout: the bag waits inside the send button; the answer is lost (twice: the app retries once), the bag
  //     objects and keeps its warning mark beside the reason; no success.
  await button("إتمام الطلب").click();
  await heading("إتمام الطلب").waitFor();
  await page.fill('input[aria-label="اسم الزبون"]', "هدى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000222");
  await page.click('[aria-label="التالي"]');
  // One place sheet «أين يصل الطلب؟» (#144): search the area, pick it with its governorate.
  await page.getByRole("button", { name: "اختاري المحافظة", exact: true }).click();
  await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
  await page.getByRole("radio", { name: "المزة، دمشق", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الحديقة");
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  const send = page.getByRole("button", { name: /^تأكيد (وإرسال الطلب|الإرسال والتحقق)$/ });
  await send.scrollIntoViewIfNeeded();
  await testId("brand-order-ready").waitFor();
  // The n-th send request's event, at node's time (the app retries a lost answer once: the second loss is the failure).
  const sendEvent = (event, n) => new Promise((done) => { let seen = 0; const on = (request) => { if (request.url().includes("commerce_submit_order") && ++seen === n) { page.off(event, on); done(Date.now()); } }; page.on(event, on); });
  const secondSent = sendEvent("request", 2), secondLost = sendEvent("requestfailed", 2);
  const sendReady = await send.boundingBox();
  await send.click();
  await testId("brand-order-sending").waitFor();
  await page.waitForTimeout(300);
  const sendWaiting = await send.boundingBox();
  await strip(name("32-send-waiting"), { x: 0, y: Math.max(0, sendWaiting.y - 8), width: view.width, height: sendWaiting.height + 16 }, { count: reduced ? 2 : 5, every: 120, follow: send });
  // Filmed while the retry is still waiting and timed from its lost answer: sending → failed and the bag's objection.
  await secondSent;
  // A band the button's height that follows the button (the reason appearing above it moves it down); the button changes
  // shape (round while waiting, full again after), so it is followed by its reported box, not by its picture.
  const sendNow = await send.boundingBox();
  const sendBox = { x: 0, y: Math.max(0, sendNow.y - 8), width: view.width, height: Math.max(sendNow.height, sendReady.height) + 16 };
  const orderBag = '[data-testid^="brand-order-"]';
  const sendButton = '[role="button"][aria-label="تأكيد الإرسال والتحقق"], [role="button"][aria-label="تأكيد وإرسال الطلب"]';
  const lostFilm = await record({ box: sendBox, follow: sendButton, reach: { x: 0, y: 200 }, until: secondLost, after: 900, timeout: 8000,
    probes: [["sending", '[data-testid="brand-order-sending"]', "exists"], ["failed", '[data-testid="brand-order-failed"]', "exists"], ["shake", part(orderBag, 1), "tx"]] });
  assert.ok(lostFilm.event, "the second send was lost while filming");
  await cut(lostFilm, name("33-send-lost-answer"), { at: lostFilm.event, from: -80, span: 640, every: reduced ? 120 : 40, perRow: 4, beforeAt: lostFilm.event - 120, match: false,
    describe: (p) => (p.failed ? `failed · ↔ ${Math.round((p.shake ?? 0) * 10) / 10} px` : p.sending ? "sending" : "") });
  await testId("brand-order-failed").waitFor();
  {
    const rel = (t) => (t == null ? null : Math.round(t - lostFilm.event));
    const sendingBefore = lostFilm.samples.some((s) => s.t < lostFilm.event && s.p?.sending === 1);
    const failedAt = lostFilm.samples.find((s) => s.p?.failed === 1)?.t;
    const nudges = episodes(lostFilm, (p) => p.failed === 1 && Math.abs(p.shake ?? 0) > 0.2, 120);
    report.sendFailure = { sendingBeforeTheLoss: sendingBefore, failedShownMs: rel(failedAt), nudges: nudges.map((e) => ({ startMs: rel(e.start), endMs: rel(e.end) })) };
    assert.ok(sendingBefore && failedAt && failedAt >= lostFilm.event - 5 && failedAt - lostFilm.event < 300, `the film holds sending → failed at the lost answer (${JSON.stringify(report.sendFailure)})`);
    assert.equal(nudges.length, reduced ? 0 : 1, `${reduced ? "no" : "one"} objection of the bag when the send fails (${JSON.stringify(report.sendFailure)})`);
    if (!reduced) assert.ok(nudges[0].end - nudges[0].start <= 400, `the objection is short (${JSON.stringify(report.sendFailure)})`);
  }
  await page.waitForTimeout(600);
  await shot(name("33b-send-failed-screen"));
  assert.equal(await testId("brand-order-sent").count(), 0, "no success after a failure");
  assert.ok(await testId("brand-order-failed").isVisible(), "the family's bag with its warning stays on the button");
  {
    // In the button: the family's bag, its «!» in the button's own ink, no paper plane, no red (danger) paint on the green.
    const look = await page.evaluate((danger) => {
      const norm = (c) => { const g = document.createElement("canvas").getContext("2d"); g.fillStyle = "#000"; g.fillStyle = c; return g.fillStyle; };
      const host = [...document.querySelectorAll('[role="button"]')].find((b) => /^تأكيد (وإرسال الطلب|الإرسال والتحقق)$/.test(b.getAttribute("aria-label") || ""));
      const bag = host.querySelector('[data-testid="brand-order-failed"]');
      const label = [...host.querySelectorAll("*")].find((el) => !el.children.length && el.textContent.trim().length > 3);
      const ink = norm(getComputedStyle(label).color);
      const paints = bag ? [...bag.querySelectorAll("path, circle")].map((el) => ({ tag: el.tagName.toLowerCase(), stroke: el.getAttribute("stroke") && norm(el.getAttribute("stroke")),
        fill: el.getAttribute("fill") && el.getAttribute("fill") !== "none" ? norm(el.getAttribute("fill")) : null, width: el.getAttribute("stroke-width"), r: el.getAttribute("r") })) : [];
      return { bag: !!bag, planes: [...host.querySelectorAll("svg")].filter((svg) => !bag || !bag.contains(svg)).length, ink, danger: norm(danger), paints };
    }, dangerInk);
    const warning = look.paints.filter((p) => (p.tag === "path" && p.stroke === look.ink && p.width === "2") || (p.tag === "circle" && p.r === "1" && p.fill === look.ink));
    const red = look.paints.filter((p) => p.stroke === look.danger || p.fill === look.danger);
    // And in the pixels: nothing of the danger colour inside the button.
    const buttonPixels = await sharp(await page.screenshot({ clip: await send.boundingBox() })).raw().toBuffer({ resolveWithObject: true });
    const [dr, dg, db] = [1, 3, 5].map((i) => parseInt(look.danger.slice(i, i + 2), 16));
    let reddish = 0;
    for (let i = 0; i < buttonPixels.data.length; i += buttonPixels.info.channels) {
      if (Math.abs(buttonPixels.data[i] - dr) + Math.abs(buttonPixels.data[i + 1] - dg) + Math.abs(buttonPixels.data[i + 2] - db) < 60) reddish += 1;
    }
    report.sendFailure.button = { familyBag: look.bag, otherIcons: look.planes, warningMarkInInk: warning.length, dangerPaints: red.length, dangerPixels: reddish, ink: look.ink, danger: look.danger };
    assert.ok(look.bag, "the family's bag is in the send button");
    assert.equal(look.planes, 0, "no paper plane (no other icon) in the send button");
    assert.equal(warning.length, 2, `the «!» (bar and dot) is drawn in the button's ink ${look.ink} (${JSON.stringify(look.paints)})`);
    assert.equal(red.length + reddish, 0, `no red stroke on the green button (${JSON.stringify(report.sendFailure.button)})`);
  }
  mark(`checkout: the bag waits while the server answers; a lost answer shows the bag objecting with a warning mark in the button's ink, no success: ${JSON.stringify(report.sendFailure)}`);

  // 11) A refused add: the order is pending, so a new product cannot be added; the header bag objects, nothing is added.
  await button("رجوع").click();
  await tab("المنتجات").click();
  await button("سيروم فيتامين سي").click();
  await add.waitFor();
  await add.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await strip(name("34-bag-refused-add"), await union([cartButton()], 16), { count: reduced ? 8 : 12, every: 40, trigger: () => add.click() });
  await page.getByText("أكملي التحقق من الطلب السابق أولاً.", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.getByRole("button", { name: "السلة، 2 قطعة", exact: true }).waitFor();
  mark("refused add: the bag objects (no success, the count stays), the reason is on the screen");

  // 12) The check succeeds: the order exists, then the bag's check.
  await button("رجوع").click();
  fixture.allowSend = true;
  await button("تحقق الآن").click();
  await send.scrollIntoViewIfNeeded();
  await send.click();
  await page.getByText("استلم النظام طلبك", { exact: false }).first().waitFor({ timeout: 12000 });
  await testId("brand-order-sent").waitFor();
  await strip(name("35-send-success"), await union([button("أُرسل الطلب")], 6), { count: reduced ? 2 : 6, every: 60 });
  await shot(name("35b-order-sent"));
  mark("checkout: the check appears only once the server created the order");

  // 13) Hidden amounts stay hidden while the style changes; then the full round trip back to classic must be identical.
  await button("العودة إلى طلباتي").click();
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await tab("الرئيسية").click();
  await heading("أهلاً ليلى").waitFor();
  const money = /\d[\d,٬]*\s*ل\.س/;
  const homeText = () => page.locator("body").innerText();
  assert.ok(!money.test(await homeText()), "home shows no amount once hidden");
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply();
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await tab("الرئيسية").click();
  for (let i = 0; i < 4; i++) { assert.ok(!money.test(await homeText()), "no amount appears while the icons switch"); await page.waitForTimeout(120); }
  assert.equal(await brandCount(), 0, "back to classic everywhere");
  // The same state as the baseline: no sheet or toast over the header, 2 unread, an empty cart, settled.
  await toastGone();
  fixture.baseline();
  await received();
  await page.getByRole("button", { name: "الإشعارات، 2 غير مقروء", exact: true }).waitFor();
  await page.getByRole("button", { name: "السلة فارغة", exact: true }).waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "no sheet is open");
  await settledHeader();
  const roundTrip = await clip(name("36-classic-header-after-round-trip"), await headerBox());
  const headerDiff = await differing(classicHeader, roundTrip);
  assert.equal(headerDiff, 0, `classic header after classic → animated → classic identical to its baseline (${headerDiff} pixels differ)`);
  // The rows' baseline was taken with the amounts shown. Hidden, the summary above them is shorter (at «أكبر» it moves
  // them 26 px up the page, enough to change the anti-aliasing of their edges), so the amounts are shown again first.
  await tab("حسابي").click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true }).click();
  await page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true, checked: false }).waitFor();
  await settledRows();
  const rowsAgain = await clip(name("37-classic-account-rows-after-round-trip"), await rowsOf());
  const rowsDiff = await differing(classicRows, rowsAgain);
  assert.equal(rowsDiff, 0, `account rows identical to the classic baseline (${rowsDiff} pixels differ)`);
  report.classicRoundTrip = { header: headerDiff, rows: rowsDiff };
  mark("hidden amounts never shown; after the full round trip the classic header and rows are identical to the baseline (0 pixels differ)");
  await finish();
}

module.exports = { createIconsFixture, runIconsReview };
