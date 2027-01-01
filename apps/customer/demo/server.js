/* The demo server of the customer store's phone preview (scripts/customer-demo.cjs): answers the app's own calls inside
 * the page, with a made-up catalogue, people and prices, and sends nothing over the network. What a visitor does stays in
 * their own browser. It shows the journeys on a phone; it proves nothing about the real server, which scripts/customer-lab
 * runs whole (database, sign-in and live messages). The seller's answers here are written in advance and say so. */
(function () {
  "use strict";
  let ORIGIN = "https://demo.naturecare.invalid", KEY = "naturecare.demo.v1", FULL = "DEMQ23", BARE = "DEMB22";
  let real = window.fetch ? window.fetch.bind(window) : null;
  let uid = function (kind, n) { return "00000000-0000-4000-8" + kind + "-" + String(n).padStart(12, "0"); };
  let now = function () { return new Date().toISOString(); };

  // ---- The catalogue ----
  let CATS = [["الوقاية من الشمس", "tube", "#f2b84b", "#c9781b"], ["العناية بالبشرة", "jar", "#9c4a5c", "#5a1f2e"], ["العناية بالشعر", "bottle", "#c99a4a", "#7a5212"],
    ["تنظيف البشرة", "pump", "#6fa58a", "#2f6b4c"], ["العناية بالجسم", "pump", "#b58a6a", "#6d4630"], ["العطور", "spray", "#a48ac0", "#57407a"]];
  let NAMES = [
    ["واقي شمس بالشاي الأخضر SPF50 50 مل", "واقي شمس ملوّن للبشرة الدهنية SPF50", "واقي شمس للأطفال SPF30 100 مل", "ستيك واقي شمس شفاف 20 غ", "بخاخ واقي شمس للجسم 150 مل", "مرطّب بعد الشمس بالألوفيرا 200 مل", "واقي شمس للشفاه بزبدة الشيا"],
    ["كريم الورد المرطّب 50 مل", "سيروم فيتامين سي 30 مل", "كريم الليل بزيت الأرغان", "جل الألوفيرا المهدّئ 250 مل", "كريم العين بالكافيين 15 مل", "قناع الطين الأخضر 100 غ", "سيروم حمض الهيالورونيك 30 مل", "زيت الورد للوجه 20 مل"],
    ["زيت الأرغان النقي 100 مل", "شامبو بزيت الزيتون 400 مل", "بلسم جوز الهند 300 مل", "قناع الشعر بالحنّاء 250 غ", "سيروم أطراف الشعر 50 مل", "بخاخ ماء إكليل الجبل 200 مل", "صابون الغار الحلبي 200 غ"],
    ["غسول رغوي بالشاي الأخضر 150 مل", "ماء ميسيلار بماء الورد 250 مل", "تونر بماء الزهر 200 مل", "مقشّر القهوة اللطيف 120 غ", "زيت منظّف للمكياج 150 مل", "صابونة الفحم للبشرة الدهنية"],
    ["لوشن الجسم باللافندر 300 مل", "زبدة الشيا الخام 200 غ", "كريم اليدين بالعسل 75 مل", "كريم تشققات القدم 100 مل", "ملح الاستحمام بالنعناع 500 غ", "زيت التدليك بالياسمين 150 مل"],
    ["عطر الياسمين الدمشقي 50 مل", "ماء كولونيا بالليمون 100 مل", "مسك أبيض دون كحول 12 مل", "بخاخ منزل برائحة الخشب 200 مل"]];
  let SHAPE = {
    tube: '<path d="M150 110h100l14 200a14 14 0 0 1-14 14H150a14 14 0 0 1-14-14z" fill="url(#g)"/><rect x="146" y="324" width="108" height="30" rx="8" fill="#d4aa5c"/>',
    jar: '<rect x="110" y="190" width="180" height="140" rx="28" fill="url(#g)"/><rect x="120" y="156" width="160" height="42" rx="12" fill="#d4aa5c"/>',
    bottle: '<rect x="168" y="70" width="64" height="50" rx="10" fill="#d4aa5c"/><path d="M140 120h120l20 40v160a20 20 0 0 1-20 20H140a20 20 0 0 1-20-20V160z" fill="url(#g)"/>',
    pump: '<path d="M196 60h60v16h-44v34h-16z" fill="#d4aa5c"/><rect x="166" y="104" width="68" height="30" rx="8" fill="#d4aa5c"/><rect x="128" y="134" width="144" height="206" rx="26" fill="url(#g)"/>',
    spray: '<rect x="172" y="84" width="56" height="46" rx="8" fill="#d4aa5c"/><rect x="118" y="130" width="164" height="190" rx="18" fill="url(#g)"/><rect x="118" y="130" width="164" height="60" rx="18" fill="#fff" opacity=".16"/>',
  };
  let pictures = {};
  function picture(c, i, back) {
    let id = c + "." + i + (back ? "b" : ""), cat = CATS[c], turn = (i * 23) % 60 - 30;
    return pictures[id] || (pictures[id] = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + cat[2]
      + '"/><stop offset="1" stop-color="' + cat[3] + '"/></linearGradient></defs><rect width="400" height="400" fill="' + (back ? "#ecf0e5" : "#f7f5ee") + '"/><circle cx="' + (200 + turn) + '" cy="' + (210 + (i * 17) % 30) + '" r="' + (138 + (i * 11) % 26)
      + '" fill="' + (back ? "#f7f5ee" : "#ecf0e5") + '"/><g style="filter:hue-rotate(' + turn + 'deg)">' + SHAPE[back ? "jar" : cat[1]] + '</g><rect x="156" y="222" width="88" height="46" rx="8" fill="#fffaf0" opacity=".94"/><path d="M200 230c14 8 14 22 0 30c-14-8-14-22 0-30z" fill="#0f4a2b"/></svg>'));
  }
  let media = function (c, i, name, back) { return { kind: "image", url: picture(c, i, back), alt: name, role: "", thumb: null, width: 400, height: 400, frames: [], gallery: null }; };
  let products = [], n = 0;
  NAMES.forEach(function (list, c) {
    list.forEach(function (name, i) {
      n += 1;
      let price = Math.round((38 + ((n * 37) % 190)) * 1000 / 500) * 500, id = uid("001", n);
      let options = c === 0 && i === 1 ? [["فاتح", "#ecd2b4"], ["متوسط", "#d0a27a"], ["غامق", "#8a5a3a"]] : c === 1 && i === 0 ? [["وردي", "#f5a3b5"], ["أحمر", "#c0392b"]] : c === 5 && i === 0 ? [["50 مل", null], ["100 مل", null]] : [];
      products.push({ id: id, name: name, tags: [], unit: "قطعة", deals: [], fresh: n % 6 === 1, media: [media(c, i, name)], offer: null, price: price, option_name: options.length ? (c === 5 ? "الحجم" : "اللون") : null,
        options: options.map(function (o, k) { return { id: uid("002", n * 10 + k), media: [], price: price + (c === 5 && k ? 40000 : 0), value: o[0], swatch: o[1], available: !(c === 0 && k === 2) }; }),
        summary: ["للاستعمال اليومي", "خفيف وسريع الامتصاص", "رائحة هادئة", "يناسب البشرة الحساسة"][n % 4], available: !(c === 3 && i === 5), category_id: uid("003", c + 1), media_count: 2,
        popular_rank: n % 4 === 2 ? n : null, max_order_qty: null, regular_price: null, _c: c, _i: i });
    });
  });
  if (window.ncPreviewCollection) window.ncPreviewCollection(products, CATS, uid);
  let byId = {}; products.forEach(function (p) { byId[p.id] = p; });
  let argan = products[15], sun = products[0], serum = products[8];
  let OFFERS = [argan, products[24], products[2]].map(function (p, k) { let cut = [10, 15, 20][k]; return { id: "off" + k, kind: "discount", product_id: p.id, offer_price: Math.round(p.price * (100 - cut) / 100 / 500) * 500, discount_type: "percent", discount_value: cut }; });
  if (window.ncPreviewCollection) {
    const sample = art => products.find(p => p._art === art);
    const example = (art, kind, days, details) => ({
      id: uid("008", art), product_id: sample(art).id, kind, ...details,
      ...(days ? { ends_at: new Date(Date.now() + days * 86400000).toISOString() } : {}),
    });
    OFFERS = [
      example(71, "discount", 7, { discount_type: "percent", discount_value: 20 }),
      example(15, "discount", 14, { discount_type: "amount", discount_value: Math.min(300, sample(15).price / 2) }),
      example(163, "gift", 20, { buy_qty: 1, gift_product_id: sample(23).id, gift_qty: 1 }),
      example(155, "bundle", 31, { buy_qty: 1 }),
      example(35, "bundle", 60, { buy_qty: 2 }),
      example(23, "bundle", 0, { buy_qty: 3 }),
    ];
  }
  let THRESHOLD = { min: 400000, kind: "percent", title: "خصم السلة", value: 10, free_delivery: false };
  let AREAS = [["دمشق", [["المزة", 15000], ["المالكي", 15000], ["كفرسوسة", 15000], ["باب توما", 18000], ["برزة", 20000]]], ["ريف دمشق", [["جرمانا", 22000], ["صحنايا", 25000], ["التل", 28000]]]];
  let PLACES = { door_fee: 5000, provinces: AREAS.map(function (p, i) { return { id: uid("004", i + 1), name: p[0], areas: p[1].map(function (a, k) { return { id: uid("005", (i + 1) * 10 + k), name: a[0], fee: a[1], door: true, served: a[0] !== "التل", fulfillment: "delivery" }; }) }; }) };
  let STORES = {};
  STORES[FULL] = { bio: "أختار لك منتجات طبيعية أستعملها بنفسي.", name: "معرض تجريبي", welcome: "أهلاً بك في المعرض التجريبي" };
  STORES[BARE] = { bio: "", name: "معرض جديد تجريبي", welcome: "" };
  let line = function (code) { return { code: code, status: "open", display_name: STORES[code].name }; };
  let hours = { from: "10:00", to: "22:00" };
  function store(code, light) {
    let s = STORES[code], bare = code === BARE, list = bare ? [argan, sun] : products;
    return { hash: "demo-" + code, status: "open", pins: bare ? [] : [{ id: products[29].id, note: "" }], picks: bare ? [] : [products[7].id, argan.id, products[21].id, sun.id],
      store: { bio: s.bio, chat: true, code: code, cover: "leaf", photo: null, welcome: s.welcome, revision: 1, cover_photo: null, reply_hours: bare ? null : hours, display_name: s.name, published_at: "2026-12-01T10:00:00Z" },
      offers: bare ? [] : OFFERS, products: list.map(function (p) { return seen(p, !light); }),
      routines: bare ? [] : [{ id: "day", name: "روتين الصباح", note: "ثلاث خطوات قبل الخروج.", steps: [{ label: "غسول", product_id: products[22].id }, { label: "سيروم", product_id: serum.id }, { label: "واقي شمس", product_id: sun.id }] }],
      sections: ["picks", "routines", "collections", "offers", "categories"], category_order: [], thresholds: bare ? [] : [THRESHOLD],
      categories: CATS.map(function (c, i) { return { id: uid("003", i + 1), name: c[0], image_url: null }; }).filter(function (c) { return !bare || list.some(function (p) { return p.category_id === c.id; }); }),
      collections: bare ? [] : [{ id: "summer", name: "حقيبة الصيف", product_ids: [sun.id, products[5].id, products[4].id, products[25].id] }] };
  }
  function seen(p, whole) {
    let out = {}; Object.keys(p).forEach(function (k) { if (k[0] !== "_") out[k] = p[k]; });
    if (p._v3) { if (whole && p._media) out.media = p._media; return out; }
    if (whole) { out.media = [media(p._c, p._i, p.name), media(p._c, p._i, "عبوة " + p.name, true)]; out.description = "منتج تجريبي للمعاينة: " + p.summary + ". تركيبة بمكوّنات نباتية، ولا يُباع فعلاً."; out.usage = "يوضع على بشرة نظيفة، صباحاً ومساءً."; out.ingredients = "ماء، زيوت نباتية، غليسرين نباتي."; out.warnings = "للاستعمال الخارجي فقط."; }
    return out;
  }

  // ---- What the visitor did, kept in their own browser ----
  let state = { me: null, link: null, cart: { items: [], revision: 0 }, orders: [], messages: [], read: 0, peer: 0, tries: {} };
  try { state = Object.assign(state, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* A fresh one. */ }
  let keep = function () { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* This visit only. */ } };
  let quotes = {}, codes = {}, tokens = {};
  // Offline examples expose the same bounded, SKU-specific shape as the live RPC.
  // They have no warehouse connection. Their availability belongs to this fixture.
  function demoStock(b) {
    if (!STORES[b.p_code] || !PLACES.provinces.some(p => p.areas.some(a => a.id === b.p_area && a.served)))
      return { status: "no_coverage" };
    const shop = store(b.p_code, true), limits = {};
    for (const p of shop.products) for (const sku of p.options.length ? p.options : [p]) {
      limits[sku.id] = p.available && sku.available ? Math.min(99, p.max_order_qty || 20) : 0;
    }
    return { status: "ok", area: b.p_area, revision: shop.store.revision, limits };
  }
  const liveOffer = f => !f.ends_at || Date.parse(f.ends_at) > Date.now();
  let priceOf = function (code, p, option) {
    let o = option && p.options.filter(function (x) { return x.id === option; })[0], base = o ? o.price : p.price, off = code === FULL && OFFERS.filter(function (f) { return f.product_id === p.id && liveOffer(f); })[0];
    const cut = off && off.kind === "discount" ? (off.discount_type === "amount" ? off.discount_value : Math.round(base * off.discount_value) / 100) : 0;
    return { now: base - cut, regular: base, off: cut ? off : null, option: o };
  };
  function quote(b) {
    let area = null; PLACES.provinces.forEach(function (p) { p.areas.forEach(function (a) { if (a.id === b.p_area) area = a; }); });
    const check = demoStock(b);
    let gone = (b.p_items || []).filter(i => {
      const p = byId[i.product_id];
      return !p || !check.limits || !Number.isSafeInteger(i.qty) || i.qty < 1 ||
        (p.options.length ? !p.options.some(o => o.id === i.option_id) : !!i.option_id) ||
        i.qty > (check.limits[i.option_id || p.id] || 0);
    });
    if (gone.length) return { status: "unavailable", lines: gone.map(function (i) { return { product_id: i.product_id, option_id: i.option_id || null }; }) };
    let lines = b.p_items.map(function (i) {
      let p = byId[i.product_id], x = priceOf(b.p_code, p, i.option_id), l = { qty: i.qty, free: false, name: p.name + (x.option ? " · " + x.option.value : ""), line_total: x.now * i.qty, product_id: p.id, unit_price: x.now };
      if (x.option) l.option_id = x.option.id;
      if (x.off) { l.regular_unit_price = x.regular; l.offer = { id: x.off.id, kind: "seller_discount", title: "عرض " + STORES[b.p_code].name }; }
      return l;
    });
    if (b.p_code === FULL) for (const deal of OFFERS) {
      if (deal.kind === "discount" || !liveOffer(deal)) continue;
      const gift = byId[deal.gift_product_id || deal.product_id];
      for (const paid of b.p_items.filter(i => i.product_id === deal.product_id)) {
        const qty = Math.floor(paid.qty / deal.buy_qty) * (deal.gift_qty || 1);
        if (!qty || !gift?.available) continue;
        const option = deal.kind === "bundle" && gift.options.find(o => o.id === paid.option_id);
        lines.push({ qty, free: true, name: gift.name + (option ? " · " + option.value : ""), product_id: gift.id,
          ...(option ? { option_id: option.id } : {}), unit_price: 0, line_total: 0 });
      }
    }
    let sum = lines.reduce(function (s, l) { return s + l.line_total; }, 0), door = b.p_options && b.p_options.delivery_mode === "door" ? PLACES.door_fee : 0;
    const counted = lines.reduce((total, line) => total + (line.free || OFFERS.some(f => f.product_id === line.product_id && liveOffer(f)) ? 0 : line.line_total), 0);
    let cut = b.p_code === FULL && counted >= THRESHOLD.min ? Math.round(counted * THRESHOLD.value / 100) : 0;
    let out = { status: "ok", lines: lines, items_total: sum, discount: cut, total: sum - cut + area.fee + door, payment_method: "cash",
      delivery: { fee: area.fee + door, mode: door ? "door" : "street", area_fee: area.fee, door_fee: door, discount: 0, fulfillment: "delivery", officer_fee: 0, collection_fee: 0 },
      quote: { id: newId(), version: "demo", issued_at: now(), expires_at: new Date(Date.now() + 9e5).toISOString() },
      availability: lines.map(function (l) { return { qty: l.qty, name: l.name, state: "immediate", product_id: l.product_id }; }) };
    if (cut) out.threshold = { title: THRESHOLD.title }; else if (b.p_code === FULL) out.offer_next = Object.assign({ counted, missing: THRESHOLD.min - counted }, THRESHOLD);
    quotes[out.quote.id] = { answer: out, code: b.p_code, items: b.p_items, area: area };
    return out;
  }
  function newId() { return crypto.randomUUID ? crypto.randomUUID() : uid("009", Date.now() % 1e12); }
  // An order moves by itself so its states and notices can be seen: a proposed hour, the road, then delivered (minutes of age).
  let LABELS = { preparing: "جاري التحضير. انتظر مكالمة من كابتن التوصيل لتحديد الموعد", scheduled: "تمت جدولة طلبك", on_the_way: "طلبك قيد التوصيل", delivered: "تم التسليم" };
  let MOVES = [[0.4, "scheduled", "appointment"], [1.2, "on_the_way", "on_the_way"], [4, "delivered", "delivered"]];
  let CAPTAIN = { name: "كابتن تجريبي", phone: null };
  let stageOf = function (o) { let age = (Date.now() - Date.parse(o.at)) / 6e4, stage = "preparing"; MOVES.forEach(function (m) { if (age >= m[0]) stage = m[1]; }); return stage; };
  let windowOf = function (o) { let d = new Date(Date.parse(o.at) + 864e5); d.setUTCHours(13, 0, 0, 0); return { kind: "confirmed", from: d.toISOString(), to: new Date(d.getTime() + 72e5).toISOString() }; };
  let tabOf = function (o) { return stageOf(o) === "delivered" ? "completed" : "active"; };
  let short = function (o) { let stage = stageOf(o); return { id: o.id, net: o.total, tab: tabOf(o), stage: stage, total: o.total, returns: "none", order_no: o.order_no, revision: 1 + Object.keys(LABELS).indexOf(stage), created_at: o.at, updated_at: o.at, appointment: stage === "scheduled" ? windowOf(o) : null, partly_returned: false,
    stage_label: LABELS[stage], images: o.lines.map(function (l) { return byId[l.product_id].media[0].url; }), summary: { lines: o.lines.length, names: o.lines.map(function (l) { return l.name; }), pieces: o.lines.reduce(function (s, l) { return s + l.qty; }, 0) } }; };
  // Two orders of the days before, and what they told her, so neither page starts empty: a small one, and one of many
  // products, whose card stands as tall as the small one's.
  function past() {
    if (!state.me || !state.link || state.past) return;
    let area = PLACES.provinces[0].areas[0], many = products.filter(function (p) { return p.available; }).slice(0, 14).map(function (p, i) { return [p, 1 + i % 3]; });
    state.past = true;
    [[1000, 3, [[serum, 1], [argan, 2]]], [999, 9, many]].forEach(function (one) {
      let items = one[2].map(function (x) { let i = { product_id: x[0].id, qty: x[1] }; if (x[0].options.length) i.option_id = x[0].options[0].id; return i; });
      let q = quote({ p_items: items, p_code: state.link, p_area: area.id, p_options: {} });
      if (q.status === "ok") state.orders.push({ id: newId(), order_no: one[0], total: q.total, at: new Date(Date.now() - one[1] * 864e5).toISOString(), lines: q.lines, delivery: q.delivery, items_total: q.items_total, discount: q.discount, contact: { address: "عنوان تجريبي" }, code: state.link, area: area.id });
    });
    keep();
  }
  function notices() {
    past();
    let read = state.seen || (state.seen = {}), out = [];
    state.orders.forEach(function (o) {
      MOVES.forEach(function (m) {
        let at = Date.parse(o.at) + m[0] * 6e4; if (at > Date.now()) return;
        let id = o.id.slice(0, 24) + (m[2] + "000000000000").replace(/[^0-9a-f]/g, "a").slice(0, 12);
        out.push({ id: id, event: m[2], created_at: new Date(at).toISOString(), read_at: read[id] || (o.order_no < 1000 || (o.order_no === 1000 && m[1] !== "delivered") ? o.at : null), detail: m[2] === "appointment" ? windowOf(o) : null, order_id: o.id, order_no: o.order_no, code: null, store: null });
      });
    });
    let last = state.messages.filter(function (m) { return !m.mine; }).pop();
    if (last && state.link) out.push({ id: last.id, event: "message", created_at: last.at, read_at: last.seq <= state.read ? last.at : null, detail: null, order_id: null, order_no: null, code: state.link, store: STORES[state.link].name });
    return out.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
  }
  let waiting = function (list) { return list.filter(function (n) { return !n.read_at; }).length; };
  function submit(b) {
    let done = state.tries[b.p_request];
    if (done) return { status: "ok", replayed: true, order: done };
    let q = quotes[b.p_quote]; if (!q) return { status: "conflict" };
    let o = { id: newId(), order_no: 1001 + state.orders.filter(function (x) { return x.order_no > 1000; }).length, total: q.answer.total, at: now(), lines: q.answer.lines, delivery: q.answer.delivery, items_total: q.answer.items_total, discount: q.answer.discount, contact: b.p_contact || {}, code: q.code, area: q.area.id };
    state.orders.unshift(o); state.tries[b.p_request] = { id: o.id, order_no: o.order_no, total: o.total }; state.cart = { items: [], revision: state.cart.revision + 1 }; keep();
    return { status: "ok", replayed: false, order: state.tries[b.p_request] };
  }
  function view(id) {
    let o = state.orders.filter(function (x) { return x.id === id; })[0]; if (!o) return { status: "gone" };
    let who = o.contact.recipient || {}, door = o.contact.door;
    return { status: "ok", order: Object.assign(short(o), { lines: o.lines.map(function (l) { return Object.assign({ image: byId[l.product_id].media[0].url, returned_qty: 0 }, l); }),
      money: { net: o.total, total: o.total, area_fee: o.delivery.area_fee, discount: o.discount, door_fee: o.delivery.door_fee, returned: 0, items_total: o.items_total, collection_fee: 0, delivery_discount: 0 },
      seller: { name: STORES[o.code].name }, courier: tabOf(o) === "active" && stageOf(o) !== "preparing" ? CAPTAIN : null, payment: { method: "cash", method_label: "نقداً عند الاستلام" }, available: null, public_note: null, delivered_at: stageOf(o) === "delivered" ? new Date(Date.parse(o.at) + 24e4).toISOString() : null,
      delivery: { kind: "delivery", mode: o.delivery.mode, address: o.contact.address || "", door_address: door || null, shipping_stage: null }, timeline: [{ at: o.at, label: "استلمنا طلبك", stage: "placed" }].concat(MOVES.filter(function (m) { return Date.parse(o.at) + m[0] * 6e4 <= Date.now(); }).map(function (m) { return { at: new Date(Date.parse(o.at) + m[0] * 6e4).toISOString(), label: LABELS[m[1]], stage: m[1] }; })),
      recipient: { name: who.name || state.me.name, phone: who.phone || state.me.phone, contact_phone: state.me.phone } }) };
  }

  // ---- The conversation: her messages, and an answer written in advance ----
  let ROOM = uid("006", 1);
  let room = function () { return { id: ROOM, seq: state.messages.length, why: null, unread: state.messages.filter(function (m) { return !m.mine && m.seq > state.read; }).length, my_read: state.read, can_send: true, peer_read: state.peer }; };
  function card(code, ref) {
    let p = ref && byId[ref.product_id]; if (!p) return null;
    let x = priceOf(code, p, ref.option_id);
    return { product_id: p.id, option_id: x.option ? x.option.id : null, name: p.name, option: x.option ? x.option.value : null, image: p.media[0].url, price: x.now, from: false, now: { price: x.now, state: p.available && (!x.option || x.option.available) ? "available" : "sold_out" } };
  }
  function add(m) { m.id = newId(); m.seq = state.messages.length + 1; m.at = now(); state.messages.push(m); keep(); return m; }
  // The live channel's stand-in: it answers the joins and the heartbeats, and tells the app that something changed.
  let TOPIC = "chat:" + uid("006", 2) + ":1", sockets = [], Real = window.WebSocket;
  function Socket(url) {
    if (String(url).indexOf("demo.naturecare.invalid") < 0) return new Real(url);
    let me = this, frame = function (d, event, payload) { return d.list ? [d.join, d.ref, d.topic, event, payload] : { topic: d.topic, event: event, payload: payload, ref: d.ref, join_ref: d.join }; };
    me.url = String(url); me.readyState = 0; me.binaryType = "arraybuffer"; me.heard = {}; me.joined = {}; sockets.push(me);
    me.tell = function (type, e) { if (me["on" + type]) me["on" + type](e); (me.heard[type] || []).forEach(function (f) { f(e); }); };
    me.addEventListener = function (type, f) { (me.heard[type] = me.heard[type] || []).push(f); }; me.removeEventListener = function (type, f) { me.heard[type] = (me.heard[type] || []).filter(function (x) { return x !== f; }); };
    me.close = function () { if (me.readyState > 1) return; me.readyState = 3; sockets = sockets.filter(function (x) { return x !== me; }); setTimeout(function () { me.tell("close", { code: 1000, reason: "", wasClean: true }); }, 0); };
    me.send = function (text) {
      let m = JSON.parse(text), d = Array.isArray(m) ? { list: true, join: m[0], ref: m[1], topic: m[2], event: m[3] } : { join: m.join_ref, ref: m.ref, topic: m.topic, event: m.event };
      if (d.event === "phx_join") me.joined[d.topic] = d;
      setTimeout(function () { me.tell("message", { data: JSON.stringify(frame(d, "phx_reply", { status: "ok", response: { postgres_changes: [] } })) }); }, 40);
    };
    me.signal = function (payload) { Object.keys(me.joined).forEach(function (t) { let d = me.joined[t]; me.tell("message", { data: JSON.stringify(frame({ list: d.list, join: null, ref: null, topic: t }, "broadcast", { type: "broadcast", event: "changed", payload: payload })) }); }); };
    setTimeout(function () { me.readyState = 1; me.tell("open", {}); }, 40);
  }
  Socket.CONNECTING = 0; Socket.OPEN = 1; Socket.CLOSING = 2; Socket.CLOSED = 3;
  window.WebSocket = Socket;
  function readAgain() { state.turn = (state.turn || 0) + 1; keep(); sockets.forEach(function (x) { x.signal({ kind: "chat", revision: state.turn }); }); }
  function answerLater(code, q) {
    setTimeout(function () { state.peer = Math.max(state.peer, q.seq); readAgain(); }, 1500);
    setTimeout(function () {
      add({ mine: false, body: q.product ? (q.product.now.state === "available" ? "نعم متوفر. وهذا بديل يناسبك أيضاً. (رد تجريبي مكتوب مسبقاً)" : "هذا الخيار نفد الآن، وهذا بديل قريب منه. (رد تجريبي مكتوب مسبقاً)") : "أهلاً بك، كيف أساعدك؟ (رد تجريبي مكتوب مسبقاً)",
        reply: { id: q.id, body: q.body, mine: true, product: q.product ? q.product.name : null }, product: q.product ? card(code, { product_id: q.product.product_id === argan.id ? serum.id : argan.id }) : null });
      readAgain();
      if (!/\/chat$/.test(location.pathname)) notice("لديك رسالة جديدة", "/s/" + code + "/chat", "chat");
    }, 2600);
  }
  let linked = function (code) { return state.link === code; };

  let RPC = {
    customer_store_stock: demoStock,
    customer_store_light: function (b) { return !STORES[b.p_code] ? { status: "missing" } : b.p_known === "demo-" + b.p_code ? { status: "same", hash: b.p_known } : store(b.p_code, true); },
    customer_store: function (b) { return STORES[b.p_code] ? store(b.p_code, false) : { status: "missing" }; },
    customer_product: function (b) { return byId[b.p_product] ? { status: "open", product: seen(byId[b.p_product], true) } : { status: "missing" }; },
    customer_address_book: function (b) {
      if (!state.me) return refuse("CUSTOMER_REQUIRED");
      let id = state.me.phone;
      state.books = state.books || {};
      let current = state.books[id] || { revision: 0, entries: [] };
      if (!b.p_entries) return current;
      if (current.revision !== b.p_revision) return refuse("ADDRESS_REVISION");
      state.books[id] = { revision: current.revision + 1, entries: b.p_entries };
      keep();
      return state.books[id];
    },
    customer_store_places: function () { return PLACES; }, customer_places: function () { return PLACES; },
    customer_session: function (b) { return { me: { name: state.me.name, phone: state.me.phone, created_at: state.me.at, province_id: null }, cart: state.cart, link: state.link ? line(state.link) : null, points: { balance: 50, entries: [{ kind: "welcome", test: true, points: 50, created_at: state.me.at }] },
      relation: !b.p_code ? null : !state.link ? "none" : linked(b.p_code) ? "linked" : "other", requested: b.p_code ? line(b.p_code) : null }; },
    customer_link: function (b) { if (state.link && !linked(b.p_code) && !b.p_switch) return { ok: false, link: line(state.link) }; state.link = b.p_code; keep(); return { ok: true, link: line(b.p_code) }; },
    customer_cart_save: function (b) { if (b.p_revision !== state.cart.revision) return refuse("CART_REVISION"); state.cart = { items: b.p_items, revision: state.cart.revision + 1 }; keep(); return state.cart; },
    customer_push_status: function (b) { let s = b.p_endpoint && subs[b.p_endpoint]; return { available: true, key: KEY_65, subscribed: !!s, categories: s || { orders: true } }; },
    customer_save_push_subscription: function (b) { subs[b.p_endpoint] = subs[b.p_endpoint] || { orders: true }; keepSubs(); if (state.orders[0]) setTimeout(function () { notice("تحديث على طلبك", "/orders/" + state.orders[0].id, "orders"); }, 5000); return { ok: true }; },
    customer_remove_push_subscription: function (b) { delete subs[b.p_endpoint]; keepSubs(); return { ok: true }; },
    customer_push_categories: function (b) { let s = subs[b.p_endpoint]; if (!s) return { ok: false, code: "not_subscribed" }; subs[b.p_endpoint] = Object.assign({ orders: true, chat: false }, s, b.p_categories); keepSubs(); return { ok: true, categories: subs[b.p_endpoint] }; },
    customer_quote_order: quote, customer_submit_order: submit,
    customer_order_answer: function (b) { return state.tries[b.p_request] ? { status: "placed", order: state.tries[b.p_request] } : { status: b.p_close ? "closed" : "none" }; },
    customer_my_orders: function (b) { past(); return { tab: b.p_tab, next: null, orders: state.orders.map(short).filter(function (o) { return b.p_tab === "all" || o.tab === b.p_tab; }) }; },
    customer_notices: function (b) { let list = notices(), n = waiting(list), stamp = n + ":" + (list[0] ? list[0].id : ""); return b.p_stamp === stamp ? { same: true, stamp: stamp, unread: n } : { stamp: stamp, unread: n, notices: list.slice(0, 50) }; },
    customer_notices_older: function () { return []; },
    customer_read_notices: function (b) { notices().forEach(function (n) { if (!n.read_at && (n.id === b.p_notice || (b.p_order && n.order_id === b.p_order) || (b.p_until && n.created_at <= b.p_until))) { if (n.event === "message") state.read = state.messages.length; else state.seen[n.id] = now(); } }); keep(); return { ok: true, unread: waiting(notices()) }; },
    customer_reorder_preview: function (b) {
      let o = state.orders.filter(function (x) { return x.id === b.p_order; })[0]; if (!o) return { status: "not_found" };
      let place = null, wanted = b.p_options && b.p_options.area || o.area; PLACES.provinces.forEach(function (p) { p.areas.forEach(function (a) { if (a.id === wanted) place = { id: a.id, name: a.name, province_id: p.id, province: p.name }; }); });
      let items = o.lines.map(function (l) { let x = { product_id: l.product_id, qty: l.qty }; if (l.option_id) x.option_id = l.option_id; return x; }), q = quote({ p_items: items, p_code: o.code, p_area: place.id, p_options: {} });
      return { status: "ok", order: { order_no: o.order_no, created_at: o.at }, missing: [], quote: q, area: { then: place, now: place, changed: false }, store: { name: STORES[o.code].name, code: o.code, changed: false }, delivery: { then: "street", now: "street" },
        lines: q.lines.map(function (l, i) { return { product_id: l.product_id, option_id: l.option_id, name: l.name, image: byId[l.product_id].media[0].url, qty: l.qty, then_unit_price: o.lines[i].unit_price, then_line_total: o.lines[i].line_total, now_unit_price: l.unit_price, now_line_total: l.line_total, change: "same" }; }),
        totals: { then_total: o.total, now_total: q.total, then_items: o.items_total, now_items: q.items_total, then_delivery: o.delivery.fee, now_delivery: q.delivery.fee },
        request: { province: place.province_id, area: place.id, items: items, options: {} }, contact: { name: state.me.name, phone: state.me.phone, address: o.contact.address || "", contact_phone: state.me.phone } };
    },
    customer_order_view: function (b) { return view(b.p_order); },
    customer_chat_sync: function (b) {
      if (!linked(b.p_code)) return { ok: false, code: "not_linked" };
      let r = room(), s = STORES[b.p_code];
      return { ok: true, seq: state.turn || 0, live: true, topic: TOPIC, more: false, delta: b.p_room_after != null, unread: r.unread, room: r.seq ? r : null, store: { code: b.p_code, photo: null, reply_hours: hours, display_name: s.name },
        messages: b.p_room ? state.messages.filter(function (m) { return m.seq > (b.p_room_after || 0); }) : [] };
    },
    customer_chat_page: function () { return { ok: true, messages: [], more: false }; },
    customer_chat_read: function (b) { state.read = Math.max(state.read, b.p_upto); keep(); return { ok: true, seq: null, my_read: state.read }; },
    customer_chat_send: function (b) {
      if (!linked(b.p_code)) return { ok: false, code: "not_linked" };
      let m = state.messages.filter(function (x) { return x.key === b.p_key; })[0], to = b.p_reply && state.messages.filter(function (x) { return x.id === b.p_reply; })[0];
      if (!m) { m = add({ mine: true, key: b.p_key, body: b.p_body, product: card(b.p_code, b.p_product), reply: to ? { id: to.id, body: to.body, mine: to.mine, product: to.product ? to.product.name : null } : null }); state.read = m.seq; keep(); answerLater(b.p_code, m); }
      return { ok: true, room: room(), message: m, seq: null };
    },
  };
  function refuse(code) { return { __status: 400, code: "P0001", message: code, details: null, hint: null }; }
  let b64 = function (o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  function session() {
    let exp = Math.floor(Date.now() / 1000) + 86400 * 30, id = uid("007", 1);
    return { access_token: b64({ alg: "none", typ: "JWT" }) + "." + b64({ sub: id, role: "authenticated", aud: "authenticated", session_id: uid("008", 1), exp: exp }) + ".demo", token_type: "bearer", expires_in: 86400 * 30, expires_at: exp, refresh_token: "demo",
      user: { id: id, aud: "authenticated", role: "authenticated", email: "demo@demo.invalid", app_metadata: {}, user_metadata: {}, created_at: now() } };
  }
  function auth(b) {
    if (b.action === "start") { let c = newId(); codes[c] = b.phone; return { challenge: c, phone: b.phone, channel: "whatsapp", expires_in: 300, resend_in: 30, demo_code: "123456" }; }
    if (b.action === "resend") return { challenge: b.challenge, phone: codes[b.challenge], channel: "whatsapp", resend_in: 30, demo_code: "123456" };
    if (b.action === "verify") return b.code === "123456" ? { verified: true, ticket: b.challenge } : { __status: 400, code: "mismatch", left: 4, error: "الرمز غير صحيح. رمز المعاينة هو ١٢٣٤٥٦." };
    if (b.action === "session") {
      let phone = codes[b.ticket], known = state.me && state.me.phone === phone;
      if (!known && !(b.name && b.name.trim().length > 1)) return { __status: 422, code: "name", error: "اكتب اسمك (من حرفين إلى 80 حرفاً)." };
      if (!known) {
        // A shared phone must not carry messages, addresses or orders across simulated accounts.
        state = { me: { name: b.name.trim(), phone: phone, at: now() }, link: null, cart: { items: [], revision: 0 },
          orders: [], messages: [], read: 0, peer: 0, tries: {}, books: {} };
        quotes = {};
      }
      keep(); return { email: "demo@demo.invalid", token_hash: "demo", created: !known };
    }
    return { __status: 400, code: "invalid", error: "الطلب غير صالح." };
  }

  // «#lost»: the first confirmation reaches the server and its answer is lost on the way, once.
  let lose = location.hash === "#lost";
  function answer(path, b) {
    let name = path.replace("/rest/v1/rpc/", "");
    if (RPC[name]) return RPC[name](b);
    if (path === "/functions/v1/customer-auth") return auth(b);
    if (path === "/auth/v1/verify" || path === "/auth/v1/token") return session();
    if (path === "/auth/v1/user") return session().user;
    if (path === "/auth/v1/logout") return {};
    return { __status: 404, code: "PGRST202", message: "not in the demo" };
  }
  window.fetch = function (input, init) {
    let url = typeof input === "string" ? input : input.url || String(input);
    if (url.indexOf(ORIGIN) !== 0) return real ? real(input, init) : Promise.reject(new TypeError("offline"));
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (navigator.onLine === false) { reject(new TypeError("Failed to fetch")); return; }
        let path = new URL(url).pathname, body = {};
        try { body = JSON.parse((init && init.body) || "{}"); } catch (e) { /* No body. */ }
        let out = answer(path, body);
        if (lose && /customer_submit_order$/.test(path)) { lose = false; reject(new TypeError("Failed to fetch")); return; }
        let status = out && out.__status || 200; if (out && out.__status) { out = Object.assign({}, out); delete out.__status; }
        resolve(new Response(JSON.stringify(out), { status: status, headers: { "Content-Type": "application/json" } }));
      }, 140);
    });
  };

  // ---- Notifications: the page stands in for the phone. The browser's own parts are replaced, so nothing is asked of the
  // visitor's real browser and nothing is sent; what would reach the lock screen is drawn at the top, and says so. ----
  let PUSH = KEY + ".push", KEY_65 = "BA" + "A".repeat(85), held = null, subs = {};
  try { let old = JSON.parse(localStorage.getItem(PUSH) || "{}"); held = old.held || null; subs = old.subs || {}; } catch (e) { /* This visit only. */ }
  function keepSubs() { try { localStorage.setItem(PUSH, JSON.stringify({ held: held, subs: subs })); } catch (e) { /* This visit only. */ } }
  function subscription(end) {
    return end && { endpoint: end, expirationTime: null, options: { userVisibleOnly: true, applicationServerKey: Uint8Array.from([4].concat(Array(64).fill(0))).buffer },
      toJSON: function () { return { endpoint: end, expirationTime: null, keys: { p256dh: "demo", auth: "demo" } }; }, unsubscribe: function () { held = null; keepSubs(); return Promise.resolve(true); } };
  }
  function define(on, name, value) { try { Object.defineProperty(on, name, { configurable: true, value: value }); } catch (e) { /* The browser keeps its own. */ } }
  let worker = { active: {}, scope: "/", update: function () { return Promise.resolve(); }, addEventListener: function () {}, pushManager: {
    getSubscription: function () { return Promise.resolve(subscription(held)); }, subscribe: function () { held = "https://demo.invalid/" + newId(); keepSubs(); return Promise.resolve(subscription(held)); } } };
  define(navigator, "serviceWorker", { controller: null, ready: Promise.resolve(worker), register: function () { return Promise.resolve(worker); }, getRegistration: function () { return Promise.resolve(worker); },
    getRegistrations: function () { return Promise.resolve([worker]); }, addEventListener: function () {}, removeEventListener: function () {} });
  define(window, "PushManager", function PushManager() {});
  define(window, "Notification", { get permission() { return held ? "granted" : "default"; }, requestPermission: function () { return new Promise(function (r) { setTimeout(function () { r("granted"); }, 500); }); } });
  // Inside another app's web view, or Safari off the home screen, the store would only explain how to install it.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) define(navigator, "standalone", true);
  else if (/; wv\)/.test(navigator.userAgent)) define(navigator, "userAgent", navigator.userAgent.replace("; wv)", ")"));
  function notice(body, url, kind) {
    if (!held || !subs[held] || subs[held][kind] !== true) return;
    let old = document.getElementById("nc-demo-notice"); if (old) old.remove();
    let still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches, box = document.createElement("button");
    box.id = "nc-demo-notice"; box.type = "button"; box.dir = "rtl";
    box.style.cssText = "position:fixed;z-index:99999;top:calc(env(safe-area-inset-top,0px) + 10px);right:10px;left:10px;margin:0 auto;max-width:420px;padding:12px 16px;border:0;border-radius:20px;background:#fff;color:#1d2b22;text-align:right;font:inherit;font-family:inherit;box-shadow:0 10px 34px rgba(16,40,26,.24);cursor:pointer;transition:transform 320ms cubic-bezier(.23,1,.32,1),opacity 200ms;opacity:0;transform:" + (still ? "none" : "translateY(-120%)");
    [["NatureCare", "font-weight:700;font-size:14px"], [body, "font-size:15px;margin-top:2px"], ["معاينة: هكذا يصل التنبيه إلى شاشة الهاتف", "font-size:12px;margin-top:6px;color:#5b6a60"]].forEach(function (x) { let d = document.createElement("div"); d.textContent = x[0]; d.style.cssText = x[1]; box.appendChild(d); });
    let leave = function () { box.style.opacity = "0"; if (!still) box.style.transform = "translateY(-120%)"; setTimeout(function () { box.remove(); }, 340); };
    box.onclick = function () { leave(); history.pushState(null, "", url); dispatchEvent(new PopStateEvent("popstate", { state: null })); };
    document.body.appendChild(box); box.getBoundingClientRect(); box.style.opacity = "1"; box.style.transform = "none"; setTimeout(leave, 7000);
  }

  // ---- The keyboard: this preview is a page inside another app's page, and Android tells such a page nothing when the
  // keyboard covers it. Its height is estimated here, for the preview alone: the store at its own address reads the real
  // one from the browser. ----
  (function () {
    let real = window.visualViewport, over = 0, wait = 0, tall = innerHeight;
    if (!real || window.top === window || !/Android/.test(navigator.userAgent)) return;
    let types = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i;
    let writes = function () { let e = document.activeElement; return !!e && (e.tagName === "TEXTAREA" || (e.tagName === "INPUT" && !types.test(e.type))); };
    let shim = new EventTarget();
    Object.defineProperties(shim, { height: { get: function () { return real.height - over; } }, width: { get: function () { return real.width; } }, scale: { get: function () { return real.scale; } },
      offsetTop: { get: function () { return real.offsetTop; } }, offsetLeft: { get: function () { return real.offsetLeft; } }, pageTop: { get: function () { return real.pageTop; } }, pageLeft: { get: function () { return real.pageLeft; } } });
    let tell = function (e) { shim.dispatchEvent(new Event(e && e.type === "scroll" ? "scroll" : "resize")); };
    // Closing the keyboard with Android's own arrow leaves the field focused, and no event says so. The room kept for it
    // holds a panel the keyboard hides while it is open: once it is closed the panel shows, and one touch brings the page back.
    let panel = null;
    let set = function (to) {
      if (to === over) return;
      over = to; tell();
      if (!to) { if (panel) panel.remove(); panel = null; return; }
      panel = document.createElement("button"); panel.type = "button"; panel.id = "nc-demo-keyboard"; panel.dir = "rtl"; panel.tabIndex = -1;
      panel.style.cssText = "position:fixed;z-index:99998;left:0;right:0;bottom:0;height:" + to + "px;border:0;border-top:1px solid #dfe5d8;padding:28px 24px;display:flex;flex-direction:column;align-items:center;gap:6px;background:#f7f5ee;color:#1d2b22;font-family:inherit";
      [["أغلقت لوحة المفاتيح؟ المس هنا لتعود الصفحة", "font-weight:700;font-size:16px"], ["في هذه المعاينة فقط. في المتجر نفسه تعود الصفحة وحدها.", "font-size:13px;color:#4c5a51"]].forEach(function (t) { let d = document.createElement("div"); d.textContent = t[0]; d.style.cssText = t[1]; panel.appendChild(d); });
      document.body.appendChild(panel);
    };
    let lower = function () { let e = document.activeElement; if (over && e && e.blur) e.blur(); set(0); };
    // The page was told after all (its own height dropped): nothing is estimated on top of it.
    let told = function () { return tall - Math.min(innerHeight, real.height) > 120; };
    let check = function () { clearTimeout(wait); wait = setTimeout(function () { set(writes() && !told() ? Math.round(innerHeight * 0.46) : 0); }, writes() ? 260 : 80); };
    // Where the app around the page does make room for the keyboard, the page's foot leaves the screen and comes back with it.
    let foot = document.createElement("div"), gone = false;
    foot.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;pointer-events:none";
    let place = function () { document.body.appendChild(foot); };
    if (document.body) place(); else addEventListener("DOMContentLoaded", place);
    if (window.IntersectionObserver) new IntersectionObserver(function (seen) {
      let on = seen[seen.length - 1].isIntersecting;
      if (!on && writes()) gone = true; else if (on && gone) { gone = false; lower(); }
    }).observe(foot);
    let outer = window.outerHeight;
    real.addEventListener("resize", function (e) { if (innerHeight > tall) tall = innerHeight; if (told()) set(0); tell(e); });
    addEventListener("resize", function () { let was = outer; outer = window.outerHeight; if (outer - was > 120) lower(); });
    real.addEventListener("scroll", tell);
    addEventListener("orientationchange", function () { set(0); setTimeout(function () { tall = innerHeight; check(); }, 400); });
    document.addEventListener("focusin", check, true); document.addEventListener("focusout", check, true);
    // A touch on the panel, or on anything that is neither a field nor a button, leaves the field: the keyboard goes and the page returns.
    document.addEventListener("touchstart", function (e) {
      let t = e.target; if (!over || !t || !t.closest) return;
      if (t.closest("#nc-demo-keyboard")) { if (e.cancelable) e.preventDefault(); lower(); }
      else if (!t.closest("input,textarea,button,a,[role=button],[role=radio],[role=switch],[role=checkbox],[role=tab]")) lower();
    }, { capture: true, passive: false });
    define(window, "visualViewport", shim);
  })();

  // ---- Where a link opens: the page's own #name, turned into the app's address before the app reads it ----
  let at = { "": "/s/" + FULL, lost: "/s/" + FULL, product: "/s/" + FULL + "/p/" + argan.id, sections: "/s/" + FULL + "/sections", bare: "/s/" + BARE, guide: "/guide", chat: "/s/" + FULL + "/chat" };
  try { if (location.pathname === "/" || /^\/shop-v3\/?$/.test(location.pathname) || location.hash) history.replaceState(null, "", (at[location.hash.slice(1)] || at[""])); } catch (e) { window.ncDemoNoAddress = String(e); }
})();
