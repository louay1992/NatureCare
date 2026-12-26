// The lab's synthetic company: the one scripts/customer-store-local.cjs builds (its own seed(), run here against the
// lab's PostgreSQL instead of PGlite), then what real sign-in needs on top of it. No real person, phone or product.
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { ROOT, DB_URL, USER_PASSWORD } = require("./lab.cjs");

// The local store script keeps its seed to itself (it runs a server when loaded), so its source is loaded with its last
// line, main(), replaced by exports, and with the fixture's company() bound to `db`. If that script changes shape this
// fails loudly.
function localStore(db) {
  const file = path.join(ROOT, "scripts/customer-store-local.cjs");
  const source = fs.readFileSync(file, "utf8");
  const parts = source.split(/^main\(\)\.catch\(.*$/m);
  if (parts.length !== 2) throw Error("scripts/customer-store-local.cjs no longer ends with main().catch(…)");
  const fixture = require(path.join(ROOT, "tests/goals-fixture.cjs"));
  const module = new Module(file);
  module.filename = file;
  module.paths = Module._nodeModulePaths(path.dirname(file));
  const load = module.require.bind(module);
  module.require = (request) => request.endsWith("goals-fixture.cjs")
    ? { ...fixture, company: (prefix) => fixture.company(prefix, db, { migrationFiles: [] }) } : load(request);
  module._compile(`${parts[0]}\nmodule.exports = { seed, signUp, ART, FIXTURES };\n${parts[1]}`, file);
  return module.exports;
}

const NOUR = { phone: "0944300011", name: "نور التجريبية" };

async function seed() {
  const { Client } = require(path.join(ROOT, "node_modules/pg"));
  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  // The fixture's shim of Supabase (roles, auth, pg_net) is the real thing here; everything else runs as written.
  const db = { query: (sql, args) => client.query(sql, args),
    exec: (sql) => sql.startsWith("create role anon;") ? undefined : client.query(sql), close: async () => {} };
  try {
    await client.query(`
      set naturecare.realtime = 'off';
      update public.push_config set value = 'http://nclab.invalid/functions/v1/send-push' where key = 'fn_url'`);
    // The fixture's sessions are second-factor ones (its auth.sessions defaults to aal2).
    await admin((a) => a.query("alter table auth.sessions alter column aal set default 'aal2'"));
    const local = localStore(db);
    const { c, stores, customer, reorder } = await local.seed();
    await admin((a) => a.query("alter table auth.sessions alter column aal drop default"));

    const nour = await local.signUp(c, NOUR, "local-seed-client-03");
    await nour("select customer_link($1,false)", [stores.sara]);
    await c.db.exec("reset role; select set_config('request.jwt.claims','',false)");

    // What the staff apps sign in with: <phone>@sales.naturecare.local. The fixture's supervisors have plain addresses.
    await c.raw(`update auth.users u set email = a.phone || '@sales.naturecare.local' from naturecare_private.staff_accounts a
      where a.user_id = u.id and a.role = 'supervisor' and u.email not like '%@sales.naturecare.local'`);
    // Rows as Auth writes them (it reads its token columns as text, never null), one lab password for the staff.
    await c.raw(`update auth.users set instance_id = '00000000-0000-0000-0000-000000000000', aud = 'authenticated', role = 'authenticated',
      encrypted_password = case when email like '%@customer.naturecare.local' then '' else extensions.crypt($1, extensions.gen_salt('bf', 6)) end,
      email_confirmed_at = coalesce(email_confirmed_at, now()), created_at = coalesce(created_at, now()), updated_at = now(),
      confirmation_token = '', recovery_token = '', email_change = '', email_change_token_new = '', email_change_token_current = '',
      phone_change = '', phone_change_token = '', reauthentication_token = '', raw_user_meta_data = coalesce(raw_user_meta_data, '{}')`, [USER_PASSWORD]);
    await c.raw(`insert into auth.identities(provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      select id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true), 'email', now(), now(), now() from auth.users
      on conflict do nothing`);

    // The customer chat's owner switch (docs/customer-chat-contract.md) is off by default; the lab is where it is tried.
    const chat = (await c.raw("select to_regclass('naturecare_private.customer_chat_settings') is not null ok"))[0].ok;
    if (chat) await c.raw("update naturecare_private.customer_chat_settings set enabled = true");

    const staff = await c.raw(`select a.user_id id, a.name, a.phone, a.role from naturecare_private.staff_accounts a where a.role in ('marketer', 'supervisor') order by a.phone`);
    const find = (phone) => staff.find((s) => s.phone === phone);
    const customers = await c.raw("select user_id id, name, phone from public.customer_accounts order by phone");
    const person = (phone, store) => ({ ...customers.find((p) => p.phone === phone), store });
    const state = {
      stores, products: { rose: c.id(1), oil: c.id(4) }, province: c.province, area: c.area, team: c.teams.A, chat, customer, reorder, code: "123456", password: USER_PASSWORD,
      customers: { layla: person(customer.phone, stores.sara), muna: person(reorder.phone, stores.rana), nour: person(NOUR.phone, stores.sara) },
      sellers: { sara: { ...find("0900000801"), store: stores.sara, member: c.members.Sara }, rana: { ...find("0900000803"), store: stores.rana, member: c.members.Rana },
        hala: { ...find("0900000802"), store: stores.hala, member: c.members.Hala } },
      supervisors: { huda: find("0911000081"), salma: find("0911000084") },
    };
    await c.raw(`create schema nclab; create table nclab.state(data jsonb not null); revoke all on schema nclab from public`);
    await c.raw("insert into nclab.state values ($1::jsonb)", [JSON.stringify(state)]);
  } finally { await client.end(); }
}

async function admin(fn) {
  const { Client } = require(path.join(ROOT, "node_modules/pg"));
  const client = new Client({ connectionString: DB_URL.replace("//postgres:", "//supabase_admin:") });
  await client.connect();
  try { await fn(client); } finally { await client.end(); }
}

module.exports = { seed, art: () => localStore(null).ART, fixtures: () => localStore(null).FIXTURES };
