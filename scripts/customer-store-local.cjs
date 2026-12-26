#!/usr/bin/env node
// An isolated server for the customer store, for local and CI browser tests and previews: the real migration chain in
// an in-memory PostgreSQL (PGlite, through tests/goals-fixture.cjs), synthetic people and products only, and a small
// HTTP front that answers the calls the store makes (the guest read and photo signing; and, for a signed-in customer,
// the customer-auth Edge Function, Auth's verify and logout, and the customer_* functions as her, push's state and key
// included, with its switch at /__local/push-available; the customer chat, switched on here, and the seller's side of it,
// seller_chat_*, as Sara with the session token in the ready line), and serves the exported web app with its deep links, its
// worker and its manifest. Sign-in uses the database's own one-time codes ('fixed' provider: the code comes back as
// demo_code, as in a preview). It never talks to a hosted server: no key, no production data.
//
//   node scripts/customer-store-local.cjs [--port 8787] [--dist apps/customer/dist]
//
// Prints one JSON line when ready: {"ready":true,"url":...,"stores":{...},"customer":{...},"reorder":{...},"seller":{...}}: the
// codes of the synthetic stores, Layla's orders (her list), Muna's order to reorder (Rana's store changed since), and Sara's
// signed-in session for the seller's side of the chat (`token`: send it as `Authorization: Bearer`). PGlite has no
// Realtime: the chat answers live:false here, and both apps read on their timers instead, as they do when Realtime is down.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { company, id } = require("../tests/goals-fixture.cjs");

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const PORT = Number(arg("--port", 8787));
const DIST = path.resolve(arg("--dist", path.join(__dirname, "../apps/customer/dist")));
const BASE = `http://127.0.0.1:${PORT}`;
const ROSE = id(1), OIL = id(4);
// The catalogue takes https links only; the synthetic pictures are stored under this address and the front below rewrites
// it to its own /fixtures/ in what it returns (the browser then loads them from here).
const FIXTURES = "https://fixtures.naturecare.test/";

// Synthetic product art: a bottle or a jar in NatureCare's greens and golds, drawn as SVG (no outside images).
function art(kind, from, to, label) {
  const shape = kind === "jar"
    ? `<rect x="110" y="170" width="180" height="150" rx="28" fill="url(#g)"/><rect x="120" y="140" width="160" height="40" rx="12" fill="#d4aa5c"/>`
    : `<rect x="150" y="90" width="100" height="40" rx="10" fill="#d4aa5c"/><path d="M140 130h120l20 40v150a20 20 0 0 1-20 20H140a20 20 0 0 1-20-20V170z" fill="url(#g)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
    + `<rect width="400" height="400" fill="#f6f1e4"/><circle cx="200" cy="215" r="150" fill="#ecf0e5"/>${shape}`
    + `<rect x="150" y="215" width="100" height="44" rx="8" fill="#fffaf0" opacity="0.92"/><text x="200" y="244" font-size="20" text-anchor="middle" fill="#0f4a2b" font-family="sans-serif">${label}</text></svg>`;
}
const ART = {
  "rose.svg": art("bottle", "#9c4a5c", "#5a1f2e", "ROSE"),
  "rose-red.svg": art("bottle", "#c0392b", "#7a1f16", "RED"),
  "rose-pink.svg": art("bottle", "#f5a3b5", "#c76b84", "PINK"),
  "rose-back.svg": art("jar", "#9c4a5c", "#5a1f2e", "ROSE"),
  "oil.svg": art("bottle", "#e8c77a", "#9a6b12", "ARGAN"),
  "oil-jar.svg": art("jar", "#e8c77a", "#9a6b12", "ARGAN"),
};

async function seed() {
  const c = await company("cshop");
  await c.marketer("Sara", id(30), id(130), "Sara", "0900000801", c.teams.A, "sup");
  await c.marketer("Hala", id(31), id(131), "Hala", "0900000802", c.teams.A, "sup");
  const [{ category_id }] = await c.raw("select category_id from products where id=$1", [ROSE]);
  await c.as("admin");
  const img = (name, alt) => ({ kind: "image", url: `${FIXTURES}${name}`, alt });
  await c.save("product", ROSE, { category_id, profit_cap: 20, published: true,
    description: "كريم خفيف بماء الورد الدمشقي وزبدة الشيا، يرطّب البشرة طوال اليوم دون لمعان.",
    media: [img("rose.svg", "كريم الورد"), img("rose-back.svg", "عبوة كريم الورد"),
      { kind: "video", url: `${FIXTURES}none.mp4`, thumb: `${FIXTURES}rose-back.svg`, alt: "فيديو" }] });
  await c.save("product", OIL, { category_id, profit_cap: 20, published: true,
    description: "زيت أرغان مغربي معصور على البارد للشعر والبشرة.", media: [img("oil.svg", "زيت الأرغان"), img("oil-jar.svg", "زيت الأرغان")] });
  // Arabic names (the fixture's are English); straight in the local database, which belongs to this script alone.
  await c.raw("update products set name = $2 where id = $1", [ROSE, "كريم الورد المرطّب"]);
  await c.raw("update products set name = $2 where id = $1", [OIL, "زيت الأرغان النقي"]);
  await c.raw("update product_categories set name = $2 where id = $1", [category_id, "العناية بالبشرة"]);
  const family = await c.call("admin", "select admin_save_product_options($1,$2::jsonb)", [ROSE,
    JSON.stringify({ option_name: "اللون", options: [{ id: ROSE, value: "أحمر", swatch: "#c0392b" }, { value: "وردي", swatch: "#f5a3b5" }] })]);
  const PINK = family.options[1].id;

  const open = (name) => c.call(name, "select showcase_open()");
  const save = async (name, change) => { const s = await open(name);
    return c.call(name, "select showcase_save($1::jsonb,$2)", [JSON.stringify(change(s.draft)), s.draft_revision]); };
  const publish = async (name) => { const s = await open(name); return c.call(name, "select showcase_publish($1)", [s.draft_revision]); };

  // Sara: two products, Oil under her offer, a routine of both, a pinned note. She publishes.
  for (const [p, v] of [[ROSE, 5], [PINK, 6], [OIL, 8]]) await c.call("Sara", "select marketer_save_profit($1,$2)", [p, v]);
  await save("Sara", (d) => ({ ...d,
    identity: { ...d.identity, display_name: "معرض سارة", bio: "أختار لكِ منتجات طبيعية أستعملها بنفسي.", welcome: "أهلاً بكِ في معرضي",
      reply_hours: { from: "10:00", to: "22:00" }, cover: "leaf" },
    pins: [{ id: ROSE, note: "أستعمله كل صباح" }], picks: [OIL, ROSE],
    collections: [{ id: "glow", name: "إشراقة البشرة", product_ids: [ROSE, OIL] }],
    routines: [{ id: "night", name: "روتين المساء", note: "خطوتان قبل النوم لبشرة مرتاحة.", steps: [{ product_id: OIL, label: "زيت" }, { product_id: ROSE, label: "مرطّب" }] }],
    offers: [{ id: "oil-off", kind: "discount", product_id: OIL, discount_type: "amount", discount_value: 5, ends_at: null }] }));
  await publish("Sara");
  // NatureCare's customer threshold (20261217130000), out of reach for the journeys' carts: the cart shows how far it is.
  await c.call("admin", "select admin_save_customer_threshold($1,$2::jsonb)", [null, JSON.stringify({ title: "خصم الزبائن", min_total: 1000,
    discount_type: "percent", discount_value: 10, active: true })]);
  // NatureCare's free delivery with the oil (20261217140000): named on its page; the rose's checkout stays as it was.
  await c.call("admin", "select admin_save_offer($1,$2::jsonb)", [null, JSON.stringify({ title: "توصيل مجاني مع الزيت", kind: "delivery",
    scope: "products", product_ids: [OIL], starts_at: new Date(Date.now() - 60000).toISOString(), active: true })]);
  // Hala: published, then paused.
  await c.call("Hala", "select marketer_save_profit($1,$2)", [OIL, 4]);
  await save("Hala", (d) => ({ ...d, identity: { ...d.identity, display_name: "معرض هالة" } }));
  await publish("Hala");
  const hala = (await open("Hala")).store.code;
  await c.call("Hala", "select showcase_set_status($1)", ["paused"]).catch(() => {});
  // Ordering, locally: the door option, a test welcome, and an area nobody serves.
  await c.raw("update commerce_settings set door_delivery_enabled = true, door_delivery_fee = 8");
  await c.raw("update customer_app_settings set welcome_points = 50, test_values = true");
  await c.call("admin", "select commerce_save($1,$2,$3::jsonb)", ["area", null, JSON.stringify({ name: "Kafarsouseh", province_id: c.province, delivery_fee: 9 })]);
  const sara = (await open("Sara")).store.code;
  const customer = await seedOrders(c, sara);
  // «أعد الطلب» (20261222200000): Rana's store and her customer Muna, seeded after Layla's orders so their numbers stay.
  await c.marketer("Rana", id(32), id(132), "Rana", "0900000803", c.teams.A, "sup");
  for (const [p, v] of [[ROSE, 5], [OIL, 8]]) await c.call("Rana", "select marketer_save_profit($1,$2)", [p, v]);
  await save("Rana", (d) => ({ ...d, identity: { ...d.identity, display_name: "معرض رنا", bio: "منتجات أطلبها لبيتي أولاً." } }));
  await publish("Rana");
  const rana = (await open("Rana")).store.code;
  const reorder = await seedReorder(c, rana, {
    // Since her order, Rana raised her profit on the rose and took the oil out of her store.
    change: async () => {
      await c.call("Rana", "select marketer_save_profit($1,$2)", [ROSE, 9]);
      await save("Rana", (d) => ({ ...d, hidden: [OIL] }));
      await publish("Rana");
    },
  });
  return { c, stores: { sara, hala, rana }, customer, reorder };
}

/** A customer signed up as customer-auth does it (a verified code, the sign-up, Auth's insert, a live session), and her
 *  calls as her. */
async function signUp(c, person, client) {
  await c.db.exec("reset role; set role service_role; select set_config('request.jwt.claims','',false)");
  const started = (await c.db.query("select customer_otp_start($1,$2) r", [person.phone, client])).rows[0].r;
  const ticket = (await c.db.query("select marketer_otp_verify($1,$2,null,null) r", [started.challenge, started.code])).rows[0].r.ticket;
  const opened = (await c.db.query("select customer_otp_session($1,$2) r", [ticket, person.name])).rows[0].r;
  await c.db.exec("reset role");
  const uid = (await c.raw("insert into auth.users(id,email,raw_app_meta_data) values(gen_random_uuid(),$1,jsonb_build_object('nc_customer_signup',$2::text)) returning id",
    [opened.email, opened.signup]))[0].id;
  await c.raw("insert into auth.sessions(id,user_id) values($1,$1)", [uid]);
  return async (sql, params) => {
    await c.db.exec("reset role");
    await c.db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: uid, email: opened.email, role: "authenticated", session_id: uid })]);
    await c.db.exec("set role authenticated");
    try { return Object.values((await c.db.query(sql, params)).rows[0])[0]; } finally { await c.db.exec("reset role"); }
  };
}

// «أعد الطلب»: Muna, a customer of Rana's, with one delivered order of two roses (red) and an oil, ten days ago. Then the
// store changes (`change`), so the comparison has a dearer line and a line no longer in the store.
const MUNA = { phone: "0944300010", name: "منى التجريبية" };
async function seedReorder(c, code, { change }) {
  const as = await signUp(c, MUNA, "local-seed-client-02");
  await as("select customer_link($1,false)", [code]);
  const q = await as("select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)",
    [code, c.province, c.area, JSON.stringify([{ product_id: ROSE, option_id: ROSE, qty: 2 }, { product_id: OIL, qty: 1 }]), "{}"]);
  const contact = { recipient: { name: MUNA.name, phone: MUNA.phone }, address: "المزة، أوتستراد المزة، بناء 12، الطابق الثالث" };
  const order = (await as("select customer_submit_order($1,$2,$3::jsonb)", ["00000000-0000-4000-8000-0000000d0001", q.quote.id, JSON.stringify(contact)])).order;
  await c.deliver(order.id);
  await c.raw(`update orders set created_at = created_at - interval '10 days', status_at = status_at - interval '10 days',
    delivered_at = delivered_at - interval '10 days', tracking_updated_at = tracking_updated_at - interval '10 days' where id = $1`, [order.id]);
  await c.raw("update order_events set created_at = created_at - interval '10 days' where order_id = $1", [order.id]);
  await change();
  return { phone: MUNA.phone, name: MUNA.name, order: order.id, order_no: order.order_no, total: Number(order.total) };
}

// «طلباتي» (20261222120000): Layla, a customer of Sara's, with orders in every state the list and the order screen show,
// placed through the customer's own functions and moved on as the captain and the administration move them. Older
// orders are moved back in time (their events with them) so the list reads as weeks of orders. A second page exists.
const LAYLA = { phone: "0944300009", name: "ليلى التجريبية" };
async function seedOrders(c, code) {
  const as = await signUp(c, LAYLA, "local-seed-client-01");
  await as("select customer_link($1,false)", [code]);
  const contact = { recipient: { name: LAYLA.name, phone: LAYLA.phone }, address: "المزة، شارع الجلاء، بناء 4، الطابق الثاني" };
  let n = 0;
  const place = async (items) => {
    n += 1;
    const q = await as("select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)", [code, c.province, c.area, JSON.stringify(items), "{}"]);
    const key = `00000000-0000-4000-8000-0000000c${String(n).padStart(4, "0")}`;
    return (await as("select customer_submit_order($1,$2,$3::jsonb)", [key, q.quote.id, JSON.stringify(contact)])).order.id;
  };
  // Every time of an order and its events, `days` earlier (the window of a postponement too).
  const back = async (order, days) => {
    const by = `${days} days`;
    await c.raw(`update orders set created_at = created_at - $2::interval, status_at = status_at - $2::interval,
      delivered_at = delivered_at - $2::interval, tracking_updated_at = tracking_updated_at - $2::interval where id = $1`, [order, by]);
    await c.raw("update order_events set created_at = created_at - $2::interval where order_id = $1", [order, by]);
  };
  const rose = (qty) => ({ product_id: ROSE, qty }), oil = (qty) => ({ product_id: OIL, qty });
  // Seven older delivered orders, beyond the first page of ten.
  for (let i = 0; i < 7; i++) {
    const o = await place([rose(1)]);
    await c.deliver(o);
    await back(o, 40 - i * 3);
  }
  // Delivered, one rose of two given back: paid − returned = net.
  const returned = await place([rose(2), oil(1)]);
  await c.deliver(returned);
  const ctx = await c.call("admin", "select order_return_context($1)", [returned]);
  const roseLine = ctx.items.find((i) => i.product_id === ROSE) ?? ctx.items[0];
  await c.call("admin", "select order_return_submit($1,$2,$3,$4::jsonb,$5,true)",
    [id(192), returned, ctx.revision, JSON.stringify([{ item_id: roseLine.item_id, qty: 1 }]), "أعادت قطعة"]);
  await back(returned, 6);
  // Cancelled at her request.
  const cancelled = await place([oil(1)]);
  await c.call("admin", "select cancel_order($1,$2)", [cancelled, "طلب الزبونة"]);
  await back(cancelled, 4);
  // Active, the captain proposed a window and has not confirmed it.
  const day = 86400000;
  const proposed = await place([rose(1)]);
  const at = (d, h) => { const t = new Date(Date.now() + d * day); t.setUTCHours(h, 0, 0, 0); return t.toISOString(); };
  await c.call("cap1", "select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,false,$8)",
    [proposed, "customer_request", null, null, at(3, 13), at(3, 16), at(2, 9), id(193)]);
  await back(proposed, 1);
  // Active, newest: a confirmed window and her captain.
  const scheduled = await place([rose(1), oil(2)]);
  await c.call("cap1", "select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,true,$8)",
    [scheduled, "customer_request", null, null, at(1, 14), at(1, 17), at(1, 10), id(194)]);
  return { phone: LAYLA.phone, name: LAYLA.name, orders: { scheduled, proposed, cancelled, returned } };
}

function serveFile(res, file) {
  const type = { ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".ttf": "font/ttf", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json",
    ".webmanifest": "application/manifest+json", ".png": "image/png" }[path.extname(file)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

async function main() {
  const { c, stores, customer, reorder } = await seed();
  // The customer chat (20261227100000), on in this local database only.
  await c.raw("update naturecare_private.customer_chat_settings set enabled = true");
  // One guest call at a time: PGlite is a single connection, and the role switch must not interleave.
  // A call that fails must not fail the ones queued after it (a signed-out read of her orders, then her sign-in).
  let queue = Promise.resolve();
  const serial = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
  const guest = (code, sync, known) => serial(async () => {
    await c.db.exec("reset role; set role anon");
    try {
      return (await (sync ? c.db.query("select customer_store_sync($1,$2) r", [code, known]) : c.db.query("select customer_store($1) r", [code]))).rows[0].r;
    } finally { await c.db.exec("reset role"); }
  });
  const delay = Number(process.env.STORE_DELAY_MS || 0);
  const one = async (sql, params) => Object.values((await c.db.query(sql, params)).rows[0] ?? {})[0];
  // The customer_* functions she may call, with their argument names and types, read from the database itself.
  const signatures = Object.fromEntries((await c.raw(`select p.proname, p.proargnames names,
      array(select format_type(t, null) from unnest(p.proargtypes) t) types
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'customer\\_%' or p.proname like 'seller\\_chat\\_%')
      and p.proname not in ('customer_store', 'customer_store_sync')`)).map((r) => [r.proname, r]));
  // Auth, locally: a verified sign-in leaves a one-time token; Auth's verify turns it into a session whose access token
  // names her user and session (unsigned: this server alone reads it).
  const tokens = new Map();
  // The VAPID public key customer_push_status hands out while push is available: this server's own, made at start (the
  // journeys' browsers fake the push service, so nothing is ever sent with it).
  await c.raw("insert into push_config(key, value) values ('vapid_public', $1) on conflict (key) do update set value = excluded.value",
    [require("node:crypto").createECDH("prime256v1").generateKeys().toString("base64url")]);
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const jwt = (claims) => `${b64({ alg: "none", typ: "JWT" })}.${b64(claims)}.local`;
  // Sara, signed in (the fixture's session and its passed OTP step): the second side of the chat, for a browser test that
  // holds both. Her calls go through the same route as the customer's, with her claims.
  const sara = c.who("Sara");
  const seller = { name: "Sara", store: stores.sara,
    token: jwt({ sub: sara.uid, email: sara.email, role: "authenticated", aud: "authenticated", session_id: sara.uid, aal: "aal2" }) };
  const claimsOf = (req) => {
    const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    try { const c2 = JSON.parse(Buffer.from(bearer.split(".")[1], "base64url").toString()); return c2.role === "authenticated" ? c2 : null; } catch { return null; }
  };
  const service = (fn) => serial(async () => {
    await c.db.exec("reset role; set role service_role; select set_config('request.jwt.claims','',false)");
    try { return await fn(); } finally { await c.db.exec("reset role"); }
  });
  const asCustomer = (claims, fn) => serial(async () => {
    await c.db.exec("reset role");
    await c.db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify(claims ?? { role: "anon" })]);
    await c.db.exec(claims ? "set role authenticated" : "set role anon");
    try { return await fn(); } finally { await c.db.exec("reset role"); }
  });
  const authErrors = { mismatch: 400, locked: 429, expired: 410, wait: 429, limit: 429, name: 422, suspended: 403, invalid: 400 };
  const customerAuth = async (body) => {
    if (body.action === "start") {
      const r = await service(() => one("select customer_otp_start($1,$2)", [String(body.phone ?? ""), "local-customer-client-01"]));
      if (!r.ok) return [authErrors[r.code] ?? 400, { code: r.code, error: r.error ?? "رقم غير صالح." }];
      return [200, { challenge: r.challenge, phone: r.phone ?? body.phone, channel: "whatsapp", expires_in: r.expires_in, resend_in: r.resend_in, demo_code: r.code }];
    }
    if (body.action === "resend") {
      const r = await service(() => one("select marketer_otp_resend($1,null,null)", [body.challenge]));
      if (!r.ok) return [authErrors[r.code] ?? 400, { code: r.code, error: "انتظر قليلاً قبل طلب رمز جديد.", resend_in: r.resend_in }];
      return [200, { challenge: r.challenge, phone: r.phone, channel: "whatsapp", resend_in: r.resend_in, demo_code: r.code }];
    }
    if (body.action === "verify") {
      const r = await service(() => one("select marketer_otp_verify($1,$2,null,null)", [body.challenge, String(body.code ?? "")]));
      if (!r.ok) return [authErrors[r.code] ?? 400, { code: r.code, left: r.left,
        error: r.code === "mismatch" ? `الرمز غير صحيح. بقيت لك ${r.left} محاولات.` : "الطلب غير صالح أو انتهت صلاحيته." }];
      return [200, { verified: true, ticket: r.ticket }];
    }
    if (body.action === "session") {
      const r = await service(() => one("select customer_otp_session($1,$2)", [body.ticket, body.name ?? null]));
      if (!r.ok) return [authErrors[r.code] ?? 400, { code: r.code, error: r.code === "name" ? "اكتب اسمك (من حرفين إلى 80 حرفاً)." : "تعذّر إكمال الدخول." }];
      let user = r.user_id;
      if (r.created) {
        user = (await c.raw("insert into auth.users(id,email,raw_app_meta_data) values(gen_random_uuid(),$1,jsonb_build_object('nc_customer_signup',$2::text)) returning id",
          [r.email, r.signup]))[0].id;
      }
      const token = require("node:crypto").randomBytes(24).toString("hex");
      tokens.set(token, { user, email: r.email });
      return [200, { email: r.email, token_hash: token, created: !!r.created }];
    }
    return [400, { code: "invalid", error: "الطلب غير صالح." }];
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, BASE);
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    // The guest read, and the conditional one (20261224001000). LEGACY_STORE=1: a server that does not have it yet, nor
    // the light read and the product read (20261227102000); LEGACY_STORE=light: a server with the conditional read only.
    // customer_store_light and customer_product are answered as the customer_* functions below are, as anon or as her.
    const sync = url.pathname === "/rest/v1/rpc/customer_store_sync";
    const light = url.pathname === "/rest/v1/rpc/customer_store_light" || url.pathname === "/rest/v1/rpc/customer_product";
    if ((sync && process.env.LEGACY_STORE === "1") || (light && ["1", "light"].includes(process.env.LEGACY_STORE))) {
      res.writeHead(404, { ...cors, "Content-Type": "application/json" }); return res.end(JSON.stringify({ code: "PGRST202", message: "Could not find the function" }));
    }
    if ((sync || url.pathname === "/rest/v1/rpc/customer_store") && req.method === "POST") {
      let body = ""; for await (const chunk of req) body += chunk;
      try {
        const { p_code, p_known } = JSON.parse(body || "{}");
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const read = await guest(p_code ?? null, sync, p_known ?? null);
        res.writeHead(200, { ...cors, "Content-Type": "application/json" }); return res.end(JSON.stringify(read).split(FIXTURES).join(`${BASE}/fixtures/`));
      } catch (error) { res.writeHead(500, cors); return res.end(String(error?.message ?? error)); }
    }
    const json = async () => { let body = ""; for await (const chunk of req) body += chunk; return JSON.parse(body || "{}"); };
    const reply = (status, value) => { res.writeHead(status, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(value)); };
    if (url.pathname === "/functions/v1/customer-auth" && req.method === "POST") {
      try { const [status, value] = await customerAuth(await json()); return reply(status, value); }
      catch (error) { return reply(503, { code: "unavailable", error: String(error?.message ?? error) }); }
    }
    if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
      const body = await json(), { token_hash } = body;
      // As GoTrue: a token_hash comes with its type only, never with an email or phone.
      if (token_hash && (body.email || body.phone)) return reply(400, { code: "validation_failed", msg: "Only the token_hash and type should be provided" });
      const found = tokens.get(token_hash);
      if (!found) return reply(403, { code: "otp_expired", msg: "expired" });
      tokens.delete(token_hash);
      const session = (await c.raw("insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1) returning id", [found.user]))[0].id;
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const user = { id: found.user, aud: "authenticated", role: "authenticated", email: found.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      return reply(200, { access_token: jwt({ sub: found.user, email: found.email, role: "authenticated", aud: "authenticated", session_id: session, exp }),
        token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: session, user });
    }
    if (url.pathname === "/auth/v1/logout") { res.writeHead(204, cors); return res.end(); }
    // The owner's switch for customer push (20261224050500), here only: on, customer_push_status says available and
    // hands out the key; off (as at start, and as in production until the owner turns it on), the store offers nothing.
    if (url.pathname === "/__local/push-available" && req.method === "POST") {
      const { on } = await json();
      await serial(async () => {
        await c.db.exec("reset role");
        await c.db.query("update naturecare_private.customer_push_settings set enabled = $1, function_url = case when $1 then $2 else null end",
          [!!on, "https://localpush.supabase.co/functions/v1/customer-push"]);
      });
      return reply(200, { ok: true, on: !!on });
    }
    // What the database holds of the customers' push subscriptions (20261224050000), for the journeys. Here only.
    if (url.pathname === "/__local/push" && req.method === "GET") {
      const rows = await serial(async () => {
        await c.db.exec("reset role");
        return (await c.db.query(`select s.endpoint, s.consent_version, a.phone from naturecare_private.customer_push_subscriptions s
          join public.customer_accounts a on a.id = s.account_id order by s.created_at`)).rows;
      });
      return reply(200, rows);
    }
    // The journeys' captain, here only (this server is local): takes one order on its way, as set_order_status does
    // when he leaves with it, so the order screen's refresh meets a newer revision.
    if (url.pathname === "/__local/on-the-way" && req.method === "POST") {
      const { order } = await json();
      try {
        await serial(() => c.call("cap1", "select set_order_status($1,'in_delivery',null)", [order]).finally(() => c.db.exec("reset role")));
        return reply(200, { ok: true });
      } catch (error) { return reply(400, { error: String(error?.message ?? error) }); }
    }
    // The journeys' captain, an attempt that missed her (captain_record_attempt: no_answer, closed, or no_answer with
    // address_closed) and, if given, the note she may read (captain_set_public_note). Here only (this server is local).
    if (url.pathname === "/__local/attempt" && req.method === "POST") {
      const { order, status, result, note } = await json();
      try {
        await serial(async () => {
          try {
            await c.call("cap1", "select captain_record_attempt($1,$2,null,$3)", [order, status, result ?? null]);
            if (note !== undefined) await c.call("cap1", "select captain_set_public_note($1,$2)", [order, note]);
          } finally { await c.db.exec("reset role"); }
        });
        return reply(200, { ok: true });
      } catch (error) { return reply(400, { error: String(error?.message ?? error) }); }
    }
    // The administration, for the journeys: a price or a product that changes while she is ordering, and what was saved.
    if (url.pathname === "/local/admin" && req.method === "POST") {
      const { product, price, published, serve } = await json();
      const row = await serial(async () => {
        await c.db.exec("reset role");
        if (product) await c.db.query("update products set price = coalesce($2, price), app_published = coalesce($3, app_published) where id = $1", [product, price ?? null, published ?? null]);
        // An area nobody served (by name) gets the captain of the areas that are.
        if (serve) await c.db.query("update delivery_areas set captain_id = (select captain_id from delivery_areas where captain_id is not null limit 1) where name = $1", [serve]);
        return (await c.db.query("select (select count(*) from orders)::int orders, (select total from orders order by created_at desc limit 1)::float8 latest, (select sum(qty) from order_items)::int pieces")).rows[0];
      });
      return reply(200, row);
    }
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(customer_[a-z_]+|seller_chat_[a-z_]+)$/);
    if (rpc && req.method === "POST" && signatures[rpc[1]]) {
      const sig = signatures[rpc[1]], body = await json();
      const args = (sig.names ?? []).map((name, i) => `${name} => $${i + 1}::${sig.types[i]}`).join(", ");
      const values = (sig.names ?? []).map((name, i) => {
        const v = body[name];
        return v === undefined || v === null ? null : sig.types[i] === "jsonb" ? JSON.stringify(v) : v;
      });
      try {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const value = await asCustomer(claimsOf(req), async () => (await c.db.query(`select public.${rpc[1]}(${args}) r`, values)).rows[0].r);
        // Her orders name the synthetic pictures too (customer_order_view's lines): served from here, as the store's.
        return reply(200, JSON.parse(JSON.stringify(value).split(FIXTURES).join(`${BASE}/fixtures/`)));
      } catch (error) {
        // As PostgREST: no right to the function is 401; a refusal the function raises with 42501 is 403.
        return reply(error?.message === "permission denied for function " + rpc[1] ? 401 : error?.code === "42501" ? 403 : 400,
          { code: error?.code ?? "P0001", message: error?.message ?? String(error), details: error?.detail ?? null, hint: null });
      }
    }
    if (url.pathname.startsWith("/storage/v1/object/sign/")) { res.writeHead(404, cors); return res.end("{}"); }
    if (url.pathname.startsWith("/fixtures/")) {
      const svg = ART[path.basename(url.pathname)];
      if (!svg) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { ...cors, "Content-Type": "image/svg+xml" }); return res.end(svg);
    }
    const file = path.join(DIST, decodeURIComponent(url.pathname));
    if (file.startsWith(DIST) && fs.existsSync(file) && fs.statSync(file).isFile()) return serveFile(res, file);
    if (fs.existsSync(path.join(DIST, "index.html"))) return serveFile(res, path.join(DIST, "index.html"));
    res.writeHead(404); res.end("no web export at " + DIST);
  });
  server.listen(PORT, "127.0.0.1", () => console.log(JSON.stringify({ ready: true, url: BASE, stores, customer, reorder, seller })));
}

main().catch((error) => { console.error(error); process.exit(1); });
