// A phone that rings, for the browser journeys: it stands where CaptainRing (modules/captain-installer/…/ring) stands on Android, says the
// same words and passes through the same stages. page.addInitScript(phone), then window.ringPhone drives it: offer(), net, end(), ready.
module.exports = function phone() {
  const listeners = new Set(), calls = [];
  const ready = { notices: "on", page: true, free: true, volume: 0.9, hush: false, start: false };
  let choices = { tone: "bloom", loud: true, shake: true, tried: 0 }, r = null, soon = 0, timers = [];
  const MINUTE = 60000;
  const page = {
    taken: ["صار الطلب معك", "انطلق به قبل 6:40 م"], left: ["اعتذرت عنه", "انتقل الآن إلى كابتن آخر، وجولتك كما هي."],
    over: ["انتهى وقت القبول", "لم يعد الطلب بانتظارك، وجولتك كما هي."], gone: ["سُحب هذا الطلب", "لم يعد متاحاً، ولا شيء عليك."],
    held: ["توقف هذا الطلب", "اعترض الزبون عليه، ولا شيء عليك الآن."], offline: ["لا يوجد اتصال", "لم يُرسل جوابك. أعد المحاولة حين تعود الشبكة."],
    unknown: ["النتيجة غير مؤكدة", "انقطع الردّ بعد الإرسال. قد يكون جوابك وصل، فلا تكرره."],
  };
  const words = (hide) => {
    if (r.ask) return r.ask === "accept" ? ["تقبل هذا الطلب؟", "تنطلق به قبل 6:40 م."] : ["تعتذر عن هذا الطلب؟", "ينتقل فوراً إلى غيرك، ولا يمكنك التراجع."];
    if (r.trial && r.stage === "taken") return ["وصلك الرنين", "هكذا تقبل الطلب السريع."];
    if (r.trial && r.stage === "left") return ["وصلك الرنين", "هكذا تعتذر عن الطلب السريع."];
    if (r.stage === "failed") return [r.answer === "decline" ? "لم يصل اعتذارك" : "لم يصل قبولك", "لم يُسجَّل شيء. أعد المحاولة قبل انتهاء الوقت."];
    if (r.stage === "unknown" && r.missed) return [page.unknown[0], "لم يصل ردّ بعد. حاول مرة أخرى."];
    if (page[r.stage]) return page[r.stage];
    const title = r.trial ? "تجربة الرنين" : `طلب سريع في ${r.area}`;
    return r.trial ? [title, "هكذا يرن هاتفك. أقفله لترى الصفحة كاملة."] : [title, hide ? "بضعف أجرتك المعتادة" : "أجرتك 30,000 ل.س، بدل 15,000"];
  };
  const state = () => {
    if (!r) return soon ? { soon: true } : null;
    const say = (hide) => { const [title, text] = words(hide); return { title, text }; };
    const { until, ...rest } = r;
    return { ...rest, left: until - performance.now(), plain: say(true), full: say(false) };
  };
  const tell = () => listeners.forEach((heard) => heard({ ring: state() }));
  const later = (ms, work) => timers.push(setTimeout(work, ms));
  const move = (change) => { if (!r) return; r = { ...r, ...change }; tell(); if (["left"].includes(r.stage)) later(2600, () => leave(r?.key)); else if (["gone", "held", "over", "refused"].includes(r.stage)) later(7000, () => leave(r?.key)); else if (r.stage === "taken") later(9000, () => leave(r?.key)); };
  const leave = (key) => { if (r && r.key === key) { r = null; tell(); } };
  const api = window.ringPhone = {
    calls, ready, net: "ok", wait: 500, silent: false, inside: null,
    get state() { return state(); },
    offer({ order = "offer-1", area = "المزة", number = "3055", minutes = 5, rings = MINUTE, trial = false } = {}) {
      timers.forEach(clearTimeout); timers = [];
      r = { key: `${order}@${Date.now()}`, order, trial, area, number, stage: "rings", ask: null, answer: null, checks: false, span: minutes * MINUTE, until: performance.now() + minutes * MINUTE };
      tell();
      later(rings, () => { if (r?.stage === "rings") move({ stage: "waits" }); });
      later(minutes * MINUTE, () => { if (r && !page[r.stage]) move({ stage: "over", ask: null }); });
    },
    end: (stage) => move({ stage, ask: null }),
  };
  const send = (answer) => {
    if (api.net === "offline") return move({ stage: "offline", ask: null, answer });
    move({ stage: "sends", ask: null, answer });
    later(api.wait, () => move(api.net === "lost" ? { stage: "unknown" } : api.net === "failed" ? { stage: "failed" } : { stage: answer === "accept" ? "taken" : "left" }));
  };
  const method = (name, work) => async (...args) => { calls.push([name, ...args]); return work(...args); };
  window.captainRing = Object.fromEntries(Object.entries({
    watch: state, inside: (open, shows) => { api.inside = open && shows ? "shows" : open; }, carry: (order, begins) => { api.silent = begins; },
    ask: (key, answer) => { if (r?.key === key) move({ ask: answer }); },
    answer: (key, answer) => { if (r?.key === key && r.stage !== "sends") send(answer); },
    check: (key) => { if (r?.key === key) { move({ checks: true, missed: false }); later(api.wait, () => move(api.net === "lost" ? { checks: false, missed: true } : { checks: false, stage: r?.answer === "decline" ? "left" : "taken" })); } },
    dismiss: (key) => { if (r && page[r.stage]) leave(key); },
    settle: (order, how) => { api.silent = false; if (r?.order === order) move({ stage: how === "accepted" ? "taken" : "left", ask: null }); },
    choices: () => choices, choose: (change) => (choices = { ...choices, ...change }), look: () => {}, hear: () => {}, quiet: () => {},
    tryOut: (delay) => {
      if (ready.notices !== "on" || (r && !page[r.stage])) return false;
      r = null; soon = setTimeout(() => { soon = 0; choices = { ...choices, tried: Date.now() }; api.offer({ order: "trial", trial: true, area: "", number: "", minutes: 10 }); }, delay);
      tell(); return true;
    },
    stopTrial: () => { clearTimeout(soon); soon = 0; if (r?.trial) r = null; tell(); },
    ready: () => ({ ...ready }), fix: (what) => { if (what === "volume") ready.volume = 0.86; return !api.noPages; },
  }).map(([name, work]) => [name, method(name, work)]));
  window.captainRing.addListener = (event, heard) => { listeners.add(heard); return { remove: () => listeners.delete(heard) }; };
};
