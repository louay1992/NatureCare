#!/usr/bin/env node
// An isolated server for the customer store, for local and CI browser tests and previews: the real migration chain in
// an in-memory PostgreSQL (PGlite, through tests/goals-fixture.cjs), synthetic people and products only, and a small
// HTTP front that answers the two calls the store makes as a guest (the customer_store read and photo signing) and
// serves the exported web app with its deep links. It never talks to a hosted server: no key, no production data.
//
//   node scripts/customer-store-local.cjs [--port 8787] [--dist apps/customer/dist]
//
// Prints one JSON line when ready: {"ready":true,"url":...,"stores":{...}} with the codes of the synthetic stores.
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
  // Hala: published, then paused.
  await c.call("Hala", "select marketer_save_profit($1,$2)", [OIL, 4]);
  await save("Hala", (d) => ({ ...d, identity: { ...d.identity, display_name: "معرض هالة" } }));
  await publish("Hala");
  const hala = (await open("Hala")).store.code;
  await c.call("Hala", "select showcase_set_status($1)", ["paused"]).catch(() => {});
  return { c, stores: { sara: (await open("Sara")).store.code, hala } };
}

function serveFile(res, file) {
  const type = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".json": "application/json" }[path.extname(file)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

async function main() {
  const { c, stores } = await seed();
  // One guest call at a time: PGlite is a single connection, and the role switch must not interleave.
  let queue = Promise.resolve();
  const guest = (code) => (queue = queue.then(async () => {
    await c.db.exec("reset role; set role anon");
    try { return (await c.db.query("select customer_store($1) r", [code])).rows[0].r; } finally { await c.db.exec("reset role"); }
  }));
  const delay = Number(process.env.STORE_DELAY_MS || 0);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, BASE);
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    if (url.pathname === "/rest/v1/rpc/customer_store" && req.method === "POST") {
      let body = ""; for await (const chunk of req) body += chunk;
      try {
        const { p_code } = JSON.parse(body || "{}");
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const read = await guest(p_code ?? null);
        res.writeHead(200, { ...cors, "Content-Type": "application/json" }); return res.end(JSON.stringify(read).split(FIXTURES).join(`${BASE}/fixtures/`));
      } catch (error) { res.writeHead(500, cors); return res.end(String(error?.message ?? error)); }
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
  server.listen(PORT, "127.0.0.1", () => console.log(JSON.stringify({ ready: true, url: BASE, stores })));
}

main().catch((error) => { console.error(error); process.exit(1); });
