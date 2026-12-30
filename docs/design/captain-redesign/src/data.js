/* Fictional data for the prototype. Names, phones, addresses and amounts are invented. */
(() => {
const K = window.K, S = K.S; const min = 6e4, hr = 36e5;
K.P = { p1: ["سيروم فيتامين سي 30 مل", 92500, "serum", 14], p2: ["كريم مرطّب بالألوفيرا 50 مل", 50000, "cream", 9], p3: ["فرشاة شعر خشبية", 35000, "hair", 6], p4: ["شامبو إكليل الجبل 250 مل", 40000, "body", 11], p5: ["واقي شمس SPF 50", 35000, "sun", 3], p6: ["طقم العناية الليلية", 148120, "set", 4], p7: ["مرطّب شفاه بالعسل", 25000, "makeup", 18], p8: ["كولاجين بحري، 30 ظرفاً", 112000, "supplements", 7], p9: ["غسول رغوي للبشرة الدهنية", 39000, "cleanse", 12], p10: ["معجون أسنان بالفحم", 10000, "teeth", 26], p11: ["حزام تنحيف حراري", 120000, "slim", 2], p12: ["ماء زهر اللوتس", 27500, "private", 0], p13: ["فيتامين د 5000 وحدة", 47500, "health", 15], p14: ["زيت الورد الطبيعي 100 مل", 95000, "leaf", 5] };
for (const x of Object.values(K.P)) x[0] = x[0].replace(/(\d+) (مل|غ|وحدة|قطع)/, "$1\u00a0$2").replace(/SPF (\d+)/, "SPF\u00a0$1");

K.pct = (n) => "\u2066" + n + "%\u2069"; K.pn = (id) => { const n = K.P[id]?.[0] || id; return /[A-Za-z0-9]/.test(n) ? "\u2068" + n + "\u2069" : n; }; K.pimg = (id) => IMGS[K.P[id]?.[2] || "leaf"];
K.AREAS = ["المزة", "كفرسوسة", "المالكي", "أبو رمانة", "المهاجرين", "ركن الدين"];
K.CAPS = [["c1", "سامر الحلبي", "المزة، أبو رمانة", "0933111222", 4, 1], ["c2", "عمر الزعبي", "كفرسوسة، المهاجرين", "0944222333", 7], ["c3", "وائل درويش", "ركن الدين", "0955333444", 2], ["c4", "خالد المصري", "المالكي، أبو رمانة", "0966444555", 5, 1]]; /* the last field: he takes his goods from the same warehouse */
const mk = (no, name, ph, area, st, bl, fl, status, items, fee, x = {}) => ({ no: String(no), name, ph, area, st, bl, fl, status, items: items.map(([p, q, o = {}]) => ({ p, q, pr: o.gift ? 0 : K.P[p][1], ...o })), fee, pay: "cash", reply: "opened", wage: 15000, rev: 1, hist: [], att: [], ...x });
K.tot = (o) => o.items.reduce((n, i) => n + i.q * i.pr, 0) + o.fee - (o.disc || 0); K.qty = (o) => o.items.reduce((n, i) => n + i.q, 0);
K.reset = () => { S.seen = null;
  const n = K.base; K.t0 = Date.now(); K.skew = 0; const prefs = S.prefs || {};
  for (const k of Object.keys(S)) if (!["prefs", "rmTest"].includes(k)) delete S[k];
  Object.assign(S, { prefs: Object.assign({ theme: "cedar", hand: "right", dens: "compact", hold: "3", swipe: true, fast: true, motion: true, haptics: true, hide: false, hideN: true, askPlan: true, home: "home", nav: ["home", "stock", "orders", "account"], navPlus: true, navStyle: "classic", ts: 1, basket: "list", bcount: "kinds", reorder: "drag", showAddr: true, showNote: true, showCall: true, showItems: false, quick: "wa", profit: false, scanKey: false, sounds: false, autoDl: true, mode: "delivery" }, K.keepPrefs ? prefs : {}), ops: {}, net: "ok", dir: "A", auth: { in: true },
    me: { name: "محمد التجريبي", city: "دمشق", ph: "0999000111", sham: { code: "7d20 48c1 b9e6", name: "محمد التجريبي" } },
    lens: { new: { v: "area", s: "old" }, in_delivery: { v: "area", s: "plan" }, follow: { v: "single", s: "due" }, postponed: { v: "single", s: "soon" }, delivered: { v: "single", s: "new" }, cancelled: { v: "single", s: "new" }, returned: { v: "single", s: "new" } },
    areaOrder: ["المزة", "كفرسوسة", "المالكي", "أبو رمانة"], manual: {}, took: {}, sawIn: {}, gone: {}, tab: "in_delivery", folded: {}, phase: null, pin: null, waiting: [], notes: [], pick: {}, bags: {}, bagOk: {}, tender: {}, change: [], cus: { del: 182500, ship: 640000 }, led: [], doneToday: [], express: { on: false, areas: ["المزة", "كفرسوسة"], dur: "2", until: 0 }, handIn: [], wants: [] });
  S.orders = [
    mk(45, "سمر حمدان", "0944112233", "المزة", "فيلات غربية، شارع الفارابي", "بناء الياسمين 14", "3", "in_delivery", [["p14", 1], ["p2", 2]], 20000, { note: "الجرس معطّل، اتصل عند وصولك", reply: "confirmed", rev: 2, at: n - 5 * hr, go: n - 70 * min, chg: { from: 250000, to: 215000, at: n - 9 * min, by: "الإدارة", out: [["p3", 1]], in: [], why: "الزبون ألغى الفرشاة", seen: false } }),
    mk(46, "سمر حمدون", "0933445566", "المزة", "فيلات غربية، شارع الفارابي", "بناء الياسمين 14", "5", "in_delivery", [["p1", 1], ["p4", 1], ["p5", 1]], 20000, { src: "m", reply: "opened", at: n - 5 * hr, go: n - 70 * min }),
    mk(48, "رغد الأتاسي", "0955667788", "المزة", "أوتوستراد المزة، خلف مشفى الرازي", "بناء 7", "2", "in_delivery", [["p6", 1], ["p2", 1], ["p7", 1]], 20000, { reply: "confirmed", at: n - 4.6 * hr, go: n - 66 * min, plan: { note: "بعد العصر", eta: n + 35 * min }, home: { fee: 5000, ap: "4", by: "الجرس الثاني من الأعلى" } }),
    mk(50, "هالة درويش", "0966112244", "المزة", "المزة جبل، قرب جامع الأكرم", "بناء 22", "1", "in_delivery", [["p8", 1]], 20000, { pay: "admin", reply: "confirmed", at: n - 4 * hr, go: n - 66 * min }),
    mk(51, "نور الهدى كيوان", "0988776655", "المزة", "شيخ سعد، شارع المدارس", "بناء 3", "4", "in_delivery", [["p9", 2]], 20000, { src: "m", reply: "objection", replyWhy: "اعتراض على المبلغ", at: n - 4 * hr, go: n - 66 * min }),
    mk(3020, "أحمد محمد", "0944123456", "كفرسوسة", "تنظيم كفرسوسة، قرب الشام سيتي سنتر", "بناء 9", "2", "in_delivery", [["p13", 1], ["p10", 2]], 20000, { note: "يفضّل بعد الرابعة", reply: "confirmed", trust: 4, at: n - 3.5 * hr, go: n - 60 * min }),
    mk(3021, "ليلى حسن", "0933221100", "كفرسوسة", "اللوان، جانب المدرسة", "بناء 31", "أرضي", "new", [["p11", 1], ["p10", 1]], 20000, { at: n - 40 * min }),
    mk(52, "مرام القباني", "0955123987", "المالكي", "شارع عبد المنعم رياض", "بناء 18", "6", "new", [["p1", 2], ["p14", 1]], 25000, { at: n - 25 * min, pay: "admin_wait" }),
    mk(54, "عبد الرحمن أبو الشامات القدسي", "0944987123", "أبو رمانة", "الجسر الأبيض، نزلة الطلياني، الدخلة الثانية بعد صيدلية الشفاء مقابل فرن الشعلان القديم", "بناء البركة 6، الدرج الخلفي", "7", "new", [["p6", 3], ["p8", 2]], 30000, { src: "m", at: n - 12 * min, reply: "none" }),
    mk(53, "دينا قاسم", "0955889900", "المالكي", "قرب حديقة الجاحظ", "بناء 4", "3", "no_answer", [["p13", 2]], 20000, { at: n - 26 * hr, att: [{ k: "لم يتم الرد", at: n - 95 * min }, { k: "لم يتم الرد", at: n - 24 * hr }], rem: n - 4 * min, app: true, avail: { t: "حتى الخامسة مساءً", at: n - 6 * min } }),
    mk(44, "ماهر الجندي", "0991122334", "المهاجرين", "جادة الشطا، الدرج الثالث", "بناء 11", "2", "closed", [["p4", 2]], 20000, { at: n - 28 * hr, att: [{ k: "الهاتف مغلق", at: n - 3 * hr }] }),
    mk(47, "سلمى الخطيب", "0944556611", "المزة", "فيلات شرقية، مقابل بنك البركة", "بناء 5", "1", "in_delivery", [["p2", 1], ["p10", 2]], 20000, { at: n - 30 * hr, post: { from: n + 17 * hr, to: n + 19 * hr, call: n + 16 * hr, sure: true, why: "طلب الزبون" } }),
    mk(41, "ريما سعد", "0933000111", "المزة", "فيلات غربية", "بناء 2", "1", "delivered", [["p1", 1], ["p10", 1]], 20000, { at: n - 28 * hr, done: n - 3.2 * hr, got: 122500, cusAdd: 102500, cusWas: 35000, home: { fee: 5000, ap: "2" } }),
    mk(43, "جمانة عيسى", "0944000222", "المهاجرين", "المرابط", "بناء 8", "3", "delivered", [["p5", 1], ["p10", 1]], 20000, { at: n - 27 * hr, done: n - 2.6 * hr, got: 65000, cusAdd: 45000, cusWas: 137500 }),
    mk(39, "رامي صالح", "0955000333", "ركن الدين", "ساحة شمدين", "بناء 1", "2", "cancelled", [["p5", 1]], 20000, { at: n - 40 * hr, why: "طلب الزبون الإلغاء", done: n - 20 * hr }),
    mk(36, "لمى نصر", "0966000444", "المالكي", "حديقة تشرين", "بناء 12", "1", "returned", [["p9", 1]], 20000, { at: n - 60 * hr, done: n - 30 * hr }) ];
  for (const o of S.orders) o.hist = [["أُسند إليك", o.at || n - 5 * hr, "الإدارة"], ...(o.go ? [["بدأ التوصيل", o.go, "أنت"]] : []), ...o.att.map((a) => [a.k, a.at, "أنت"]), ...(o.reply === "confirmed" ? [["أكّد الزبون الطلب", (o.at || n) + 40 * min, "الزبون"]] : []), ...(o.reply === "objection" ? [["اعتراض على المبلغ", n - 50 * min, "الزبون"]] : []), ...(o.chg ? [["تعديل المنتجات والمبلغ", o.chg.at, o.chg.by]] : []), ...(o.done ? [[{ delivered: "سُلّم", cancelled: "أُلغي", returned: "أُرجع" }[o.status], o.done, "أنت"]] : [])].sort((a, b) => b[1] - a[1]);
  S.led = [["تحصيل الطلب 43", 45000, "del", n - 2.6 * hr, "collect"], ["تحصيل الطلب 41", 102500, "del", n - 3.2 * hr, "collect"]]; S.open0 = { del: 35000, ship: 640000 };
  S.handIn = [{ id: "h1", from: "سامر الحلبي", ph: "0933111222", o: mk(61, "وسيم الترك", "0944777888", "أبو رمانة", "شارع المهدي بن بركة", "بناء 20", "2", "new", [["p14", 1], ["p9", 1]], 20000, { at: n - 15 * min, reply: "none" }), note: "الزبون يفضّل الاتصال بعد الخامسة" }];
  S.notes = [{ id: "n1", i: "edit", t: "تعديل على الطلب 45", s: "المنتجات والمبلغ تغيّرا", amt: 215000, at: n - 9 * min, a: "go|order|45|info", nu: true }, { id: "n2", i: "msg", t: "الإدارة ردّت على كشف الأمس", s: "الكشف مطابق", at: n - 50 * min, a: "go|rounds", nu: true }, { id: "n3", i: "flag", t: "اعتراض على الطلب 51", s: "اتصل بالزبون وسجّل كيف حُلّ قبل التسليم", at: n - 50 * min, a: "go|order|51|info" }];
  for (const f of K.seed) f(S, n, mk);
};
K.seed = []; K.mk = mk;
/* ---------- rules ---------- */
K.o = (no) => S.orders.find((o) => o.no === String(no)); const O = K.o;
K.open_ = (o) => ["new", "in_delivery", "no_answer", "closed", "other"].includes(o.status);
K.group = (o) => (o.post && K.open_(o) ? "postponed" : ["no_answer", "closed", "other"].includes(o.status) ? "follow" : o.status);
K.ST = { new: ["جديد", "inbox", "n"], in_delivery: ["قيد التوصيل", "motorcycle", "n"], follow: ["للمتابعة", "replyWait", "w"], postponed: ["المؤجلة", "calendar", "w"], no_answer: ["لم يتم الرد", "phoneoff", "w"], address_closed: ["العنوان مغلق", "door", "w"], closed: ["الهاتف مغلق", "lock", "w"], other: ["ملاحظة", "note", "w"], delivered: ["سُلّم", "checkc", "g"], cancelled: ["ملغى", "xc", "d"], returned: ["مرتجع", "undo", "d"] };
K.stOf = (o) => K.ST[o.status === "no_answer" && o.addrClosed ? "address_closed" : o.status] || K.ST.new;
K.stopped = (o) => ["objection", "denial", "review"].includes(o.reply);
K.hold_ = (o) => (o.wait ? "wait" : o.stock ? "stock" : null);
/* invoice value and what to collect now are two different things; the reason is always said in words */
K.due = (o) => { const t = K.tot(o); if (o.ship) return { c: "free", n: 0, say: "لا تحصّل", why: "مرسل مع شركة الشحن", i: "truck" };
  if (o.reply === "objection") return { c: "stop", n: 0, say: "لا تسلّم", why: "اعتراض مفتوح", i: "unavailable" }; if (o.reply === "denial") return { c: "stop", n: 0, say: "لا تسلّم", why: "الزبون نفى الطلب، القرار للإدارة", i: "unavailable" }; if (o.reply === "review") return { c: "stop", n: 0, say: "لا تسلّم", why: "الطلب قيد المراجعة", i: "unavailable" };
  switch (o.pay) { case "admin": return { c: "free", n: 0, say: "لا تحصّل", why: "مدفوع للإدارة", i: "shield" }; case "wallet": return { c: "free", n: 0, say: "لا تحصّل", why: "مدفوع من رصيد الزبون", i: "wallet" }; case "prepaid": return { c: "free", n: 0, say: "لا تحصّل", why: "مدفوع مسبقاً بشام كاش", i: "checkc" }; case "admin_review": return { c: "wait", n: 0, say: "لا تحصّل", why: "حوالة الزبون قيد التحقق عند الإدارة", i: "hourglass" }; case "admin_wait": return { c: "wait", n: 0, say: "لا تحصّل", why: "الزبون يدفع للإدارة بشام كاش", i: "hourglass" }; case "prepaid_wait": return { c: "wait", n: 0, say: "لا تحصّل بعد", why: "بانتظار دفع الزبون المسبق", i: "hourglass" }; case "sham": return { c: "cash", n: t, say: "حصّل", why: "بشام كاش عند الاستلام", i: "walletin", sham: true }; }
  return { c: "cash", n: t, say: "حصّل", why: "نقداً", i: "handcash" }; };
/* what his eyes may be asked for: while the answer about a delivery is missing, no list, total or tile asks for its money again */
K.unkD = (o) => ["lost", "checking"].includes(K.opSt("dlv" + o.no));
K.dueNow = (o) => (K.unkD(o) ? { c: "wait", n: 0, say: "لا تحصّل الآن", why: "نتيجة التسليم غير مؤكدة", i: "hourglass" } : K.due(o));
K.PAY = { cash: "نقداً عند الاستلام", sham: "شام كاش عند الاستلام", admin: "مدفوع للإدارة", admin_wait: "شام كاش للإدارة، بانتظار الدفع", admin_review: "شام كاش للإدارة، قيد التحقق", prepaid: "مدفوع مسبقاً بشام كاش", prepaid_wait: "شام كاش مسبقاً، بانتظار الدفع", wallet: "رصيد الزبون" };
K.floor = (o) => (o.noaddr ? "بلا بناء ولا طابق" : (o.fl === "أرضي" ? "الطابق الأرضي" : `الطابق ${o.fl}`) + (o.home?.ap ? `، شقة ${o.home.ap}` : "")); K.place = (o) => `${o.area}، ${o.st}، ${o.bl}، ${K.floor(o)}`;
/* similar names or one building in the same round: the only time the app asks about the bag */
const norm = (s) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const dist = (a, b) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length]; };
K.round = () => S.orders.filter((o) => o.status === "in_delivery" && !o.post && !o.ship);
K.like = (o) => (o.status !== "in_delivery" ? [] : K.round().filter((x) => x !== o && dist(norm(x.name), norm(o.name)) <= 2));
K.same = (o) => K.round().filter((x) => x !== o && x.area === o.area && x.st === o.st && x.bl === o.bl);
/* the dots of a last ي hang far below the line in this face: such a name asks for a little more air under it */
K.dy = (s) => (/ي\s*$/.test(s || "") ? " dy" : "");
K.nm = (o) => { const [b] = K.like(o); if (!b) return K.H(o.name); const x = o.name, y = b.name; let i = 0, j = 0; while (i < x.length && x[i] === y[i]) i++; while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++; let end = Math.max(i + 1, x.length - j); while (end < x.length && x[end] !== " ") end++; return K.H(x.slice(0, i)) + `<mark>${K.H(x.slice(i, end))}</mark>` + K.H(x.slice(end)); };
/* the round's order: pinned, his own order, a close appointment, then the areas as he arranged them; a stopped order is never proposed */
/* what is left of the round is every order still in it, the stopped ones too: the number he reads is the number he can count in the list */
K.left = () => K.round().length; K.leftSay = () => { const n = K.left(), h = K.round().filter((o) => !K.ok(o)).length; return !n ? "" : h === n ? `بقي ${K.pl(n, "طلب متوقف", "طلبان متوقفان", "طلبات متوقفة", "طلباً متوقفاً")}` : `بقي ${K.ords(n)}${h ? `، منها ${K.pl(h, "واحد متوقف", "اثنان متوقفان", "متوقفة", "متوقفاً")}` : ""}`; };
K.ok = (o) => K.due(o).c !== "stop" && !K.hold_(o);
K.route = (raw) => { const mm = (o) => (!raw && (S.seDoor?.[o.no] || K.unkD(o)) ? 1 : 0); const ar = (a) => { const i = S.areaOrder.indexOf(a); return i < 0 ? 99 : i; }, man = S.manual.in_delivery || [], mi = (o) => { const i = man.indexOf(o.no); return i < 0 ? 500 : i; }, near = (o) => (o.plan?.eta && o.plan.eta - K.now() < 15 * min ? 0 : 1); return K.round().map((o, i) => [o, i]).sort(([a, i], [b, j]) => mm(a) - mm(b) || (a.no === S.pin ? -1 : 0) - (b.no === S.pin ? -1 : 0) || (K.ok(a) ? 0 : 1) - (K.ok(b) ? 0 : 1) || ar(a.area) - ar(b.area) || mi(a) - mi(b) || near(a) - near(b) || i - j).map(([o]) => o); };
K.stopsum = (list) => { const inn = list.filter((o) => K.dueNow(o).n > 0); return { n: inn.reduce((s, o) => s + K.dueNow(o).n, 0), inn, out: list.filter((o) => K.dueNow(o).n === 0) }; };
/* next notes a customer is likely to hand over: the amount itself, then the next round sums */
K.tend = (n) => { const r = [n]; for (const m of [5000, 10000, 50000, 100000]) { const v = Math.ceil((n + 1) / m) * m; if (!r.includes(v)) r.push(v); } return r.slice(0, 3); };
K.log = null; K.addHist = (o, t, by = "أنت") => o.hist.unshift([t, K.now(), by]);
K.note = (x) => { S.notes.unshift({ id: "n" + Math.random().toString(36).slice(2, 7), at: K.now(), nu: true, ...x }); };
/* kinds: collect walletfee (his wage when the company has the money) deposit payout pay peerin peerout exchange telecom gift adj ship */
K.cash = (label, amt, to = "del", kind = "collect") => { S.cus[to] += amt; S.led.unshift([label, amt, to, K.now(), kind]); };
})();
ICONS.bksp = "<path d='M9.2 5.4h9.6a2 2 0 012 2v9.2a2 2 0 01-2 2H9.2a2 2 0 01-1.5-.7L3 12l4.7-5.9a2 2 0 011.5-.7z'/><path d='M12 9.6l4.8 4.8m0-4.8L12 14.4'/>";
ICONS.qr = "<rect x='3.4' y='3.4' width='6.8' height='6.8' rx='1.7'/><rect x='13.8' y='3.4' width='6.8' height='6.8' rx='1.7'/><rect x='3.4' y='13.8' width='6.8' height='6.8' rx='1.7'/><path d='M14 14h2.4M20.4 14v2.2M14 17.6v2.8h2.6M17.4 17.3h.01M20.4 20.3h.01'/>";
ICONS.sun = "<circle cx='12' cy='12' r='4.2'/><path d='M12 2.8v2m0 14.4v2M2.8 12h2m14.4 0h2M5.5 5.5l1.4 1.4m10.2 10.2 1.4 1.4m0-13-1.4 1.4M6.9 17.1l-1.4 1.4'/>";
