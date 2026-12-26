#!/usr/bin/env node
// The lab's front door (started by lab.cjs), as the hosted gateway: one origin for the API, Auth, Realtime (websocket
// included), Storage and the Edge Functions, plus the exported web apps with their deep links and the synthetic pictures.
//   :8790  the customer app and the API      :8791  the seller's app and the API
//   :54321 the API again: the seller's local acceptance build accepts only that address
// The two sign-in functions are the repository's own handlers (supabase/functions/*/handler.ts), run by Node instead of
// Deno against the lab's Auth and API; the fixed provider hands the code back as demo_code. Other functions answer 404.
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { Pool } = require("../../node_modules/pg");
const { ROOT, PORTS, TENANT, PUBLISHABLE, USER_PASSWORD, DB_URL, roleKey } = require("./lab.cjs");
const { art, fixtures } = require("./seed.cjs");

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const PORT = Number(arg("--port", 8790)), SELLER_PORT = Number(arg("--seller-port", 8791)), ACCEPTANCE_PORT = 54321;
const CUSTOMER = arg("--customer", ""), SELLER = arg("--seller", "");
const ANON = roleKey("anon"), SERVICE = roleKey("service_role");
const FIXTURES = fixtures(), ART = art();
const db = new Pool({ connectionString: DB_URL, max: 2 });
db.on("error", () => {});

// --- the API behind it -------------------------------------------------------------------------------------------------
// path prefix → the service, its own prefix and the Host it expects (Realtime finds its tenant there).
const ROUTES = [
  ["/rest/v1/", PORTS.rest, "/"],
  ["/auth/v1/", PORTS.auth, "/"],
  ["/storage/v1/", PORTS.storage, "/"],
  ["/realtime/v1/api/", PORTS.realtime, "/api/", `${TENANT}.localhost`],
  ["/realtime/v1/", PORTS.realtime, "/socket/", `${TENANT}.localhost`],
];
const route = (url) => {
  const found = ROUTES.find(([prefix]) => url.startsWith(prefix));
  return found && { port: found[1], path: found[2] + url.slice(found[0].length), host: found[3] };
};
// The publishable key is not a token: the services get the anon one in its place, as on the hosted gateway.
function upstreamHeaders(req, to) {
  const headers = { ...req.headers, host: to.host ?? req.headers.host };
  const key = headers.apikey ?? new URL(req.url, "http://lab").searchParams.get("apikey");
  const bearer = (headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (headers.apikey === PUBLISHABLE) headers.apikey = ANON;
  if (bearer === PUBLISHABLE || (!bearer && key)) headers.authorization = `Bearer ${!bearer && key !== PUBLISHABLE ? key : ANON}`;
  return headers;
}
const CORS = (req) => ({ "access-control-allow-origin": req.headers.origin ?? "*", vary: "Origin",
  "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS", "access-control-expose-headers": "*", "access-control-max-age": "600" });

function proxy(req, res, to) {
  const upstream = http.request({ host: "127.0.0.1", port: to.port, method: req.method, path: to.path, headers: upstreamHeaders(req, to) }, (answer) => {
    const headers = Object.fromEntries(Object.entries(answer.headers).filter(([k]) => !k.startsWith("access-control-")));
    Object.assign(headers, CORS(req));
    // The catalogue takes https links only, so the synthetic pictures are stored under a fixed address and served here.
    const rewrite = to.port === PORTS.rest && /json/.test(headers["content-type"] ?? "") && !headers["content-encoding"];
    if (!rewrite) { res.writeHead(answer.statusCode, headers); return answer.pipe(res); }
    const chunks = [];
    answer.on("data", (c) => chunks.push(c));
    answer.on("end", () => {
      const body = Buffer.concat(chunks).toString().split(FIXTURES).join(`http://${req.headers.host}/fixtures/`);
      delete headers["transfer-encoding"];
      if (req.method !== "HEAD") headers["content-length"] = Buffer.byteLength(body);
      res.writeHead(answer.statusCode, headers); res.end(body);
    });
  });
  upstream.on("error", (error) => { if (!res.headersSent) res.writeHead(502, CORS(req)); res.end(String(error.message)); });
  res.on("close", () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
}

function upgrade(req, socket, head) {
  const to = route(req.url);
  if (!to) return socket.destroy();
  const upstream = net.connect(to.port, "127.0.0.1", () => {
    const headers = upstreamHeaders(req, to);
    upstream.write(`GET ${to.path.replace(encodeURIComponent(PUBLISHABLE), ANON)} HTTP/1.1\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("")}\r\n`);
    if (head.length) upstream.write(head);
    upstream.pipe(socket); socket.pipe(upstream);
  });
  for (const s of [socket, upstream]) { s.setNoDelay(true); s.on("error", () => {}); s.on("close", () => { socket.destroy(); upstream.destroy(); }); }
}

// --- the sign-in functions ---------------------------------------------------------------------------------------------
async function functions() {
  const load = (file) => import(path.join(ROOT, "supabase/functions", file));
  const call = async (port, url, body, token = SERVICE, method = "POST") => {
    const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, body: JSON.stringify(body),
      headers: { "content-type": "application/json", apikey: token, authorization: `Bearer ${token}` } });
    const text = await r.text();
    return { ok: r.ok, data: text ? JSON.parse(text) : null };
  };
  const rpc = async (name, params, token) => {
    const r = await call(PORTS.rest, `/rpc/${name}`, params ?? {}, token);
    if (!r.ok) throw Error(`${name}: ${r.data?.message}`);
    return r.data;
  };
  const { customerAuthHandler } = await load("customer-auth/handler.ts");
  const { marketerOtpHandler } = await load("marketer-otp/handler.ts");
  const { corsHeaders, passwordProblem } = await load("_shared/admin-set-password.ts");
  const { hashedClientKey } = await load("_shared/client-address.ts");
  const common = { rpc: (name, params) => rpc(name, params), send: null, allowedOrigin: (origin) => origin,
    clientKey: (request) => hashedClientKey(request, "nclab-client-key"), corsHeaders };
  const signInToken = async (email) => (await call(PORTS.auth, "/admin/generate_link", { type: "magiclink", email })).data?.hashed_token ?? null;
  return {
    call, signInToken,
    "customer-auth": customerAuthHandler({ ...common, signInToken,
      createUser: async (email, signup) => (await call(PORTS.auth, "/admin/users", { email, email_confirm: true, app_metadata: { nc_customer_signup: signup } })).ok }),
    "marketer-otp": marketerOtpHandler({ ...common, passwordProblem, delivery: () => rpc("sales_otp_delivery"),
      identify: async (bearer) => {
        const d = await rpc("marketer_otp_session", {}, bearer).catch(() => null);
        return d && typeof d.user_id === "string" && typeof d.session_id === "string" ? { user: d.user_id, session: d.session_id } : null;
      },
      setPassword: async (user, password) => (await call(PORTS.auth, `/admin/users/${user}`, { password }, SERVICE, "PUT")).ok }),
  };
}

// --- lab helpers ---------------------------------------------------------------------------------------------------------
let state, edge;
const people = () => ({ ...state.customers, ...state.sellers, ...state.supervisors });
/** A real Auth session for a synthetic person by name: a customer's one-time link, a seller's password and passed code. */
async function session(who) {
  const person = people()[who];
  if (!person) return null;
  if (state.customers[who]) {
    const email = `${person.phone}@customer.naturecare.local`;
    return (await edge.call(PORTS.auth, "/verify", { type: "magiclink", token_hash: await edge.signInToken(email) }, ANON)).data;
  }
  const s = (await edge.call(PORTS.auth, "/token?grant_type=password", { email: `${person.phone}@sales.naturecare.local`, password: USER_PASSWORD }, ANON)).data;
  const { session_id, sub } = JSON.parse(Buffer.from(s.access_token.split(".")[1], "base64url"));
  await db.query("insert into naturecare_private.otp_verified_sessions(session_id, user_id) values ($1, $2) on conflict do nothing", [session_id, sub]);
  return s;
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".ttf": "font/ttf", ".woff2": "font/woff2",
  ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
function serveApp(res, dist, pathname) {
  // The seller's export is built to live under /marketer.
  for (const candidate of [pathname, pathname.replace(/^\/marketer(?=\/|$)/, "") || "/", "/index.html"]) {
    const file = dist && path.join(dist, candidate);
    if (!file || !file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    return fs.createReadStream(file).pipe(res);
  }
  res.writeHead(404); res.end("no web export here; see scripts/customer-lab/README.md");
}

const server = (dist) => {
  const app = http.createServer(async (req, res) => {
    const reply = (status, value) => { res.writeHead(status, { ...CORS(req), "content-type": "application/json" }); res.end(JSON.stringify(value)); };
    const read = async () => { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); };
    try {
      const { pathname } = new URL(req.url, "http://lab");
      if (req.method === "OPTIONS") { res.writeHead(204, CORS(req)); return res.end(); }
      const to = route(req.url);
      if (to) return proxy(req, res, to);
      if (pathname.startsWith("/functions/v1/")) {
        const handler = edge[pathname.slice("/functions/v1/".length)];
        const body = await read();
        if (typeof handler !== "function" || !/-(auth|otp)$/.test(pathname)) return reply(404, { code: "NOT_FOUND", message: "This function does not run in the lab" });
        const answer = await handler(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: body.length ? body : undefined }));
        res.writeHead(answer.status, { ...Object.fromEntries(answer.headers), ...CORS(req) });
        return res.end(Buffer.from(await answer.arrayBuffer()));
      }
      if (pathname.startsWith("/fixtures/")) {
        const svg = ART[path.basename(pathname)];
        res.writeHead(svg ? 200 : 404, { ...CORS(req), "content-type": "image/svg+xml" }); return res.end(svg);
      }
      if (pathname === "/__lab/state") return reply(200, state);
      if (pathname === "/__lab/session" && req.method === "POST") {
        const found = await session(JSON.parse((await read()).toString() || "{}").who);
        return found?.access_token ? reply(200, found) : reply(404, { error: "who is one of the names in /__lab/state" });
      }
      return serveApp(res, dist, decodeURIComponent(pathname));
    } catch (error) { if (!res.headersSent) reply(500, { error: String(error?.message ?? error) }); }
  });
  app.on("upgrade", upgrade);
  return app;
};

(async () => {
  edge = await functions();
  const { data } = (await db.query("select data from nclab.state")).rows[0];
  state = { ready: true, lab: "nclab", pid: process.pid, url: `http://127.0.0.1:${PORT}`, seller_url: `http://127.0.0.1:${SELLER_PORT}`,
    acceptance_url: `http://127.0.0.1:${ACCEPTANCE_PORT}`, key: PUBLISHABLE, db: DB_URL, session: "POST /__lab/session {\"who\":\"layla\"}", ...data };
  const listen = (dist, port) => new Promise((done, fail) => { const s = server(dist && path.resolve(dist)); s.on("error", fail); s.listen(port, "127.0.0.1", done); });
  // The main port last: it is the one the start waits for.
  await listen(SELLER, SELLER_PORT);
  await listen("", ACCEPTANCE_PORT);
  await listen(CUSTOMER, PORT);
  console.log(`lab gateway on ${state.url}`);
})().catch((error) => { console.error(error); process.exit(1); });
