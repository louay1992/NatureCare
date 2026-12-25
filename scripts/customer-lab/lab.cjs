#!/usr/bin/env node
// The lab's stack: official Supabase containers on this machine, the repository's real migrations, synthetic data only.
// See README.md. Every key and password here is a lab constant, every port is bound to 127.0.0.1, and the containers
// cannot reach the outside (no DNS, no masquerading), so a push or a scheduled call in the chain goes nowhere.
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const IMAGES = {
  db: "supabase/postgres:17.6.1.054",
  auth: "supabase/gotrue:v2.189.0",
  rest: "postgrest/postgrest:v14.1",
  // The version the Supabase CLI in package.json starts. Older ones (v2.34) do not speak the 2.0.0 socket protocol of the
  // apps' supabase-js.
  realtime: "supabase/realtime:v2.177.1",
  storage: "supabase/storage-api:v1.33.0",
};
const PORTS = { db: 54329, auth: 54331, realtime: 54332, storage: 54333, rest: 54334 };
const TENANT = "realtime-dev";
const PASSWORD = "nclab";
const JWT_SECRET = "nclab-only-jwt-secret-not-a-real-one-0123456789";
// The public key both apps are built with; the gateway turns it into the anon token, as the hosted gateway does.
const PUBLISHABLE = "sb_publishable_nclab_only_not_a_real_key";
const USER_PASSWORD = "lab-only-password";
const DB_URL = `postgres://postgres:${PASSWORD}@127.0.0.1:${PORTS.db}/postgres`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function sign(claims) {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`;
  return `${body}.${crypto.createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const roleKey = (role) => sign({ iss: "nclab", role, iat: 1700000000, exp: 4000000000 });

module.exports = { ROOT, PORTS, TENANT, PUBLISHABLE, USER_PASSWORD, DB_URL, roleKey };

// ---------------------------------------------------------------------------------------------------------------------
const NET = "nclab";
const CACHE = { chain: "nclab-db:chain", seeded: "nclab-db:seeded" };
const name = (service) => `nclab-${service}`;
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const quiet = (...args) => spawnSync("docker", args, { encoding: "utf8" });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const sha = (...parts) => { const h = crypto.createHash("sha256"); for (const p of parts) h.update(p).update("\0"); return h.digest("hex").slice(0, 24); };
const started = Date.now();
const log = (text) => console.error(`[lab ${((Date.now() - started) / 1000).toFixed(1)}s] ${text}`);

async function until(what, check, seconds = 90) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try { if (await check()) return; } catch (error) { last = error; }
    await sleep(200);
  }
  throw Error(`${what} did not become ready in ${seconds} s${last ? `: ${last.message}` : ""}`);
}
const get = (port, url, headers = {}) => new Promise((done, fail) => {
  const req = http.get({ host: "127.0.0.1", port, path: url, headers, timeout: 5000 }, (res) => {
    let body = ""; res.on("data", (c) => { body += c; }); res.on("end", () => done({ status: res.statusCode, body }));
  });
  req.on("error", fail); req.on("timeout", () => req.destroy(Error("timeout")));
});

async function ensureDocker() {
  if (quiet("info").status === 0) return;
  log("starting dockerd");
  const out = fs.openSync(path.join(os.tmpdir(), "nclab-dockerd.log"), "a");
  spawn("dockerd", [], { detached: true, stdio: ["ignore", out, out] }).unref();
  await until("dockerd", () => quiet("info").status === 0, 40);
}

function ensureImages() {
  for (const image of Object.values(IMAGES)) {
    if (quiet("image", "inspect", image).status === 0) continue;
    log(`pulling ${image}`);
    if (quiet("pull", "-q", image).status === 0) continue;
    docker("pull", "-q", `ghcr.io/${image}`); // Docker Hub's official mirror of the Supabase images.
    docker("tag", `ghcr.io/${image}`, image);
  }
}

const remove = (...services) => { for (const s of services) quiet("rm", "-f", "-v", name(s)); };
function run(service, image, env, { port, inner, args = [], command = [] }) {
  docker("run", "-d", "--name", name(service), "--network", NET, "--dns", "127.0.0.1", "-p", `127.0.0.1:${port}:${inner}`,
    ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), ...args, image, ...command);
}

const inDb = (user) => `postgres://${user}:${PASSWORD}@${name("db")}:5432/postgres`;

async function startDb(image, fast = false) {
  remove("db");
  run("db", image, { POSTGRES_PASSWORD: PASSWORD }, { port: PORTS.db, inner: 5432, 
    // --init: as process 1, PostgreSQL would take a killed `docker exec` command for one of its own and restart.
    args: ["--init", "--shm-size", "256m"],
    // Commit times let check.cjs measure from the commit; fsync is off only while a cached database is being built.
    command: ["postgres", "-D", "/etc/postgresql", "-c", "track_commit_timestamp=on", "-c", `fsync=${fast ? "off" : "on"}`] });
  await until("the database", () => withDb((db) => db.query("select 1"), "supabase_admin"));
}
async function withDb(fn, user = "postgres") {
  const { Client } = require(path.join(ROOT, "node_modules/pg"));
  const db = new Client({ connectionString: DB_URL.replace("//postgres:", `//${user}:`) });
  db.on("error", () => {});
  await db.connect();
  try { return await fn(db); } finally { await db.end().catch(() => {}); }
}

function startServices(only) {
  const services = {
    auth: () => run("auth", IMAGES.auth, {
      GOTRUE_API_HOST: "0.0.0.0", GOTRUE_API_PORT: 9999, API_EXTERNAL_URL: "http://127.0.0.1:8790/auth/v1", GOTRUE_SITE_URL: "http://127.0.0.1:8790",
      GOTRUE_DB_DRIVER: "postgres", GOTRUE_DB_DATABASE_URL: inDb("supabase_auth_admin"),
      GOTRUE_JWT_SECRET: JWT_SECRET, GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_JWT_AUD: "authenticated",
      GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated", GOTRUE_JWT_EXP: 3600, GOTRUE_EXTERNAL_EMAIL_ENABLED: true,
      GOTRUE_MFA_TOTP_ENROLL_ENABLED: true, GOTRUE_MFA_TOTP_VERIFY_ENABLED: true,
    }, { port: PORTS.auth, inner: 9999 }),
    storage: () => run("storage", IMAGES.storage, {
      ANON_KEY: roleKey("anon"), SERVICE_KEY: roleKey("service_role"), AUTH_JWT_SECRET: JWT_SECRET, PGRST_JWT_SECRET: JWT_SECRET,
      DATABASE_URL: inDb("supabase_storage_admin"), FILE_SIZE_LIMIT: 52428800, STORAGE_BACKEND: "file",
      FILE_STORAGE_BACKEND_PATH: "/var/lib/storage", TENANT_ID: "nclab", REGION: "local", GLOBAL_S3_BUCKET: "nclab",
      ENABLE_IMAGE_TRANSFORMATION: false,
    }, { port: PORTS.storage, inner: 5000 }),
    realtime: () => run("realtime", IMAGES.realtime, {
      PORT: 4000, DB_HOST: name("db"), DB_PORT: 5432, DB_USER: "supabase_admin", DB_PASSWORD: PASSWORD, DB_NAME: "postgres",
      DB_AFTER_CONNECT_QUERY: "SET search_path TO _realtime", DB_ENC_KEY: "nclab-not-secret", API_JWT_SECRET: JWT_SECRET,
      METRICS_JWT_SECRET: JWT_SECRET, SECRET_KEY_BASE: "nclab-only-key-base-not-a-real-one-".repeat(3), APP_NAME: "realtime",
      DNS_NODES: "''", RLIMIT_NOFILE: 10000, SEED_SELF_HOST: true, SELF_HOST_TENANT_NAME: TENANT, RUN_JANITOR: true,
      // A cloud sandbox's kernel may have no IPv6, which the image's own default needs.
      ERL_AFLAGS: "-proto_dist inet_tcp",
    }, { port: PORTS.realtime, inner: 4000 }),
    rest: () => run("rest", IMAGES.rest, {
      PGRST_DB_URI: inDb("authenticator"), PGRST_DB_SCHEMAS: "public,graphql_public", PGRST_DB_EXTRA_SEARCH_PATH: "public,extensions",
      PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: JWT_SECRET, PGRST_DB_MAX_ROWS: 1000, PGRST_ADMIN_SERVER_PORT: 3001,
    }, { port: PORTS.rest, inner: 3000 }),
  };
  for (const s of only) { remove(s); services[s](); }
}
const ready = {
  auth: async () => (await get(PORTS.auth, "/health")).status === 200,
  storage: async () => (await get(PORTS.storage, "/status")).status === 200,
  // The first health call of a tenant also runs Realtime's own migrations of the realtime schema.
  realtime: async () => JSON.parse((await get(PORTS.realtime, `/api/tenants/${TENANT}/health`,
    { Authorization: `Bearer ${roleKey("service_role")}` })).body).data?.healthy === true,
  rest: async () => (await get(PORTS.rest, "/rpc/is_customer_session", { Authorization: `Bearer ${roleKey("service_role")}` })).status < 500,
};
const waitFor = (services) => Promise.all(services.map((s) => until(s, ready[s]).catch((error) => {
  throw Error(`${error.message}\n${quiet("logs", "--tail", "15", name(s)).stderr}`);
})));

// --- the migration chain ---------------------------------------------------------------------------------------------
function chain() {
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()
    .map((file) => ({ file, sql: fs.readFileSync(path.join(MIGRATIONS, file), "utf8") }));
  files.key = (n) => sha(Object.values(IMAGES).join(), ...files.slice(0, n).flatMap((f) => [f.file, f.sql]));
  // Files already on main never change, so the cached chain stops there; newer ones are applied on top each time.
  const tree = spawnSync("git", ["ls-tree", "-r", "origin/main", "--", "supabase/migrations"], { cwd: ROOT, encoding: "utf8" });
  const onMain = new Map((tree.stdout || "").split("\n").filter(Boolean).map((l) => { const [, , rest] = l.split(" "); const [blob, file] = rest.split("\t"); return [path.basename(file), blob]; }));
  const blob = (sql) => crypto.createHash("sha1").update(`blob ${Buffer.byteLength(sql)}\0`).update(sql).digest("hex");
  if (!onMain.size) { files.stable = files.length; return files; } // no origin/main here: the whole chain is cached
  files.stable = 0;
  while (files.stable < files.length && onMain.get(files[files.stable].file) === blob(files[files.stable].sql)) files.stable++;
  return files;
}
const label = (image, key) => { const r = quiet("image", "inspect", image, "--format", `{{index .Config.Labels "${key}"}}`); return r.status === 0 ? r.stdout.trim() : null; };
function snapshot(image, labels) {
  docker("stop", "-t", "60", name("db")); // a clean shutdown, so the cached copy starts without recovery
  const old = quiet("image", "inspect", image, "--format", "{{.Id}}").stdout.trim();
  docker("commit", ...Object.entries(labels).flatMap(([k, v]) => ["--change", `LABEL ${k}=${v}`]), name("db"), image);
  if (old) quiet("rmi", old);
}

async function apply(files, from, to) {
  await withDb(async (db) => {
    for (const { file, sql } of files.slice(from, to)) {
      const [, version, title] = file.match(/^(\d+)_(.*)\.sql$/);
      try { await db.query(sql); }
      catch (error) { throw Error(`migration ${file}: ${error.message}${error.where ? `\n${error.where}` : ""}`); }
      await db.query("insert into supabase_migrations.schema_migrations(version, name, statements) values ($1, $2, array[$3])", [version, title, sql]);
    }
  });
}

// What a hosted project has before its first migration: the service passwords, the auth, storage and realtime schemas
// (built by the services themselves) and the migration history table.
async function platform() {
  log("building the platform schemas (auth, storage, realtime)");
  await startDb(IMAGES.db, true);
  await withDb((db) => db.query(`${["authenticator", "supabase_auth_admin", "supabase_storage_admin", "postgres"]
    .map((r) => `alter role ${r} password '${PASSWORD}';`).join("")} create schema if not exists _realtime;`), "supabase_admin");
  startServices(["auth", "storage", "realtime"]);
  await waitFor(["auth", "storage", "realtime"]);
  await until("realtime.send", () => withDb(async (db) => (await db.query(
    "select to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null and to_regclass('storage.objects') is not null and to_regclass('auth.sessions') is not null ok")).rows[0].ok));
  remove("auth", "storage", "realtime");
  await withDb((db) => db.query(`create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);`));
}

async function database({ rebuild }) {
  const files = chain();
  const inputs = ["scripts/customer-lab/seed.cjs", "scripts/customer-store-local.cjs", "tests/goals-fixture.cjs", "tests/database-fixture.cjs"];
  // Today's date is part of the key: the seeded orders are placed relative to now.
  const seedKey = sha(files.key(files.length), new Date().toISOString().slice(0, 10), ...inputs.map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")));
  if (!rebuild && label(CACHE.seeded, "nclab.key") === seedKey) {
    log(`database: cached (${files.length} migrations and the synthetic company)`);
    return startDb(CACHE.seeded);
  }
  const cached = Number(label(CACHE.chain, "nclab.count") || 0);
  let applied = 0;
  if (!rebuild && cached && cached <= files.length && label(CACHE.chain, "nclab.key") === files.key(cached)) {
    applied = cached;
    log(`database: ${cached} migrations cached`);
    await startDb(CACHE.chain, true);
  } else await platform();
  if (files.stable > applied) {
    log(`applying ${files.stable - applied} migrations of main`);
    await apply(files, applied, files.stable);
    applied = files.stable;
    snapshot(CACHE.chain, { "nclab.count": applied, "nclab.key": files.key(applied) });
    await startDb(CACHE.chain, true);
  }
  if (files.length > applied) {
    log(`applying ${files.length - applied} newer: ${files.slice(applied).map((f) => f.file).join(", ")}`);
    await apply(files, applied, files.length);
  }
  log("seeding the synthetic company");
  await require("./seed.cjs").seed();
  snapshot(CACHE.seeded, { "nclab.key": seedKey });
  await startDb(CACHE.seeded);
}

// --- commands ----------------------------------------------------------------------------------------------------------
const option = (key, fallback) => { const i = process.argv.indexOf(`--${key}`); return i > 0 ? process.argv[i + 1] : fallback; };
const flag = (key) => process.argv.includes(`--${key}`);

async function stopGateway(port) {
  try {
    const { pid, lab } = JSON.parse((await get(port, "/__lab/state")).body);
    if (lab === "nclab" && pid) { process.kill(pid); await until("the old gateway's end", () => get(port, "/__lab/state").then(() => false, () => true), 10); }
  } catch { /* none running */ }
}

/** One public join through the gateway: it also makes Realtime connect to its tenant before the first real client. */
const joins = (port) => new Promise((done) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/realtime/v1/websocket?apikey=${PUBLISHABLE}&vsn=2.0.0`);
  const end = (ok) => { socket.onerror = null; clearTimeout(timer); done(ok); socket.close(); };
  const timer = setTimeout(end, 3000, false);
  socket.onopen = () => socket.send(JSON.stringify(["1", "1", "realtime:nclab-ready", "phx_join", { config: { private: false } }]));
  socket.onmessage = (m) => end(JSON.parse(m.data)[4]?.status === "ok");
  socket.onerror = () => end(false);
});

async function up() {
  const port = Number(option("port", 8790)), sellerPort = Number(option("seller-port", 8791));
  const customer = path.resolve(option("customer", path.join(ROOT, "apps/customer/dist")));
  const seller = option("seller") ? path.resolve(option("seller")) : "";
  await ensureDocker();
  ensureImages();
  await stopGateway(port);
  remove(...Object.keys(IMAGES));
  if (quiet("network", "inspect", NET).status !== 0)
    docker("network", "create", "-o", "com.docker.network.bridge.enable_ip_masquerade=false", NET);
  await database({ rebuild: flag("rebuild") });
  const services = ["auth", "storage", "realtime", "rest"];
  log("starting auth, storage, realtime and the API");
  startServices(services);
  await waitFor(services);
  const logFile = path.join(option("logs", os.tmpdir()), "nclab-gateway.log");
  const out = fs.openSync(logFile, "w");
  spawn(process.execPath, [path.join(__dirname, "gateway.cjs"), "--port", port, "--seller-port", sellerPort, "--customer", customer, "--seller", seller].map(String),
    { detached: true, stdio: ["ignore", out, out] }).unref();
  await until("the gateway", async () => (await get(port, "/__lab/state")).status === 200, 20)
    .catch((error) => { throw Error(`${error.message}\n${fs.readFileSync(logFile, "utf8").slice(-2000)}`); });
  await until("a Realtime join", () => joins(port));
  await until("the broadcast replication", () => withDb(async (db) => (await db.query(
    "select from pg_replication_slots where active and slot_name like 'supabase_realtime_messages%'")).rowCount > 0));
  log("ready");
  console.log((await get(port, "/__lab/state")).body);
}

async function down() {
  await stopGateway(Number(option("port", 8790)));
  if (quiet("info").status !== 0) return;
  remove(...Object.keys(IMAGES));
  quiet("network", "rm", NET);
  if (flag("purge")) for (const image of Object.values(CACHE)) quiet("rmi", image);
  log("stopped");
}

if (require.main === module) {
  const command = { up, down }[process.argv[2]];
  if (!command) { console.error("usage: lab.cjs up|down"); process.exit(2); }
  command().then(() => process.exit(0), (error) => { console.error(error.message ?? error); process.exit(1); });
}
