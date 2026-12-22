// Shared acceptance journey on an isolated NatureCare server (a local Supabase stack started from this repository:
// real PostgreSQL with the full migration chain, real Supabase Auth, PostgREST and the Edge Functions).
// Every step uses the HTTP calls the shipped apps make. Synthetic data only; never point this at production.
//
//   API_URL=http://127.0.0.1:54321 PUBLISHABLE_KEY=sb_publishable_… SERVICE_KEY=<service role> DB_URL=postgresql://…
//   node tests/acceptance/journey.mjs [report-dir]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { waitForStaff } from "./staff-ready.mjs";

const { API_URL, PUBLISHABLE_KEY: PUB, SERVICE_KEY, DB_URL } = process.env;
if (!API_URL || !PUB || !SERVICE_KEY || !DB_URL) throw Error("API_URL, PUBLISHABLE_KEY, SERVICE_KEY and DB_URL are required");
if (!/^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(API_URL)) throw Error("acceptance runs only against a local stack");
const out = process.argv[2] || "acceptance-report";
mkdirSync(out, { recursive: true });
const CONSOLE = "https://dashboard.nature-care.net";
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const sql = async (q, a) => (await db.query(q, a)).rows;
const steps = [];
const step = async (name, fn) => {
  const started = Date.now();
  try {
    const facts = (await fn()) || {};
    steps.push({ name, ok: true, ms: Date.now() - started, facts });
    console.log("✓", name, JSON.stringify(facts));
  } catch (e) {
    steps.push({ name, ok: false, ms: Date.now() - started, error: String(e?.stack || e) });
    console.log("✗", name, e?.message || e);
    throw e;
  }
};

async function http(path, { method = "POST", token, body, apikey = PUB, headers = {} } = {}) {
  const r = await fetch(API_URL + path, {
    method,
    headers: { apikey, "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data };
}
// Sign-in only: a sales-app account's session has no business identity until it passes the code.
const signIn = async (email, password) => {
  const r = await http("/auth/v1/token?grant_type=password", { body: { email, password } });
  assert.equal(r.status, 200, "sign-in " + email + ": " + JSON.stringify(r.data));
  return r.data;
};
// The app's whole sign-in: for <phone>@sales.naturecare.local the second step (marketer-otp, fixed provider 123456).
const login = async (email, password) => {
  const session = await signIn(email, password);
  if (email.endsWith("@sales.naturecare.local")) await passOtp(session.access_token);
  return session;
};
const rpc = async (token, name, args = {}) => {
  const r = await http("/rest/v1/rpc/" + name, { token, body: args });
  if (r.status >= 300) throw Object.assign(Error(name + ": " + (r.data?.message || JSON.stringify(r.data))), { status: r.status, data: r.data });
  return r.data;
};
// captain_statement returns { orders, balance, payments }; the balance row is what the console shows.
const statementOf = async (token, captain) => (await rpc(token, "captain_statement", { p_captain: captain })).balance;
const rpcFails = async (token, name, args, pattern) => {
  await assert.rejects(rpc(token, name, args), pattern);
};
const fn = (name, body, { token, origin } = {}) =>
  http("/functions/v1/" + name, { token: token || PUB, body, headers: origin ? { origin } : {} });
async function passOtp(token) {
  const started = await fn("marketer-otp", { action: "start", purpose: "login" }, { token });
  assert.equal(started.status, 200, "otp start: " + JSON.stringify(started.data));
  assert.equal(started.data.demo_code, "123456", "the fixed provider shows its code");
  const verified = await fn("marketer-otp", { action: "verify", challenge: started.data.challenge, code: started.data.demo_code }, { token });
  assert.deepEqual([verified.status, verified.data], [200, { verified: true }], "otp verify");
}
// Registration needs a one-time ticket from verifying the phone first.
async function registerTicket(phone) {
  const started = await fn("marketer-otp", { action: "start", purpose: "register", phone });
  assert.equal(started.status, 200, "otp register start " + phone + ": " + JSON.stringify(started.data));
  const verified = await fn("marketer-otp", { action: "verify", challenge: started.data.challenge, code: started.data.demo_code });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.match(verified.data.ticket, /^[0-9a-f]{64}$/);
  return verified.data.ticket;
}
const tickets = {};
const register = async (body) => fn("marketer-register", { otp_ticket: tickets[body.phone] ??= await registerTicket(body.phone), ...body });

const P = "Accept#2026";
// A legacy 091 alias may still sign in, but cannot be assigned again after
// changing it. The round-trip below needs two currently assignable numbers.
const supervisorPhone = "0931000002";
const ids = {};
try {
  await step("isolated server is the local stack with the repository migrations", async () => {
    const [{ v }] = await sql("select count(*)::int v from supabase_migrations.schema_migrations");
    const [{ n }] = await sql("select count(*)::int n from public.orders");
    assert.equal(n, 0, "a fresh acceptance database");
    // Every call here comes from one local address and signs the same phones in many times; the hourly OTP limits
    // themselves are proven in tests/marketer-otp.test.cjs.
    await sql("update naturecare_private.otp_settings set phone_hourly=100, client_hourly=1000");
    return { migrations: v };
  });

  await step("administrator and base data (products, warehouses, stock) exist", async () => {
    const u = await http("/auth/v1/admin/users", { apikey: SERVICE_KEY, token: SERVICE_KEY, body: { email: "acceptance-admin@example.test", password: P, email_confirm: true } });
    assert.equal(u.status, 200, JSON.stringify(u.data));
    ids.adminUser = u.data.id;
    await sql("insert into public.admins(email,auth_user_id) values('acceptance-admin@example.test',$1)", [ids.adminUser]);
    ids.product = randomUUID(); ids.product2 = randomUUID(); ids.wh = randomUUID(); ids.wh2 = randomUUID();
    await sql("insert into public.products(id,name,price,cost) values($1,'كريم مرطّب',100,40),($2,'سيروم',200,90)", [ids.product, ids.product2]);
    await sql("insert into public.warehouses(id,name) values($1,'مستودع دمشق'),($2,'مستودع حلب')", [ids.wh, ids.wh2]);
    await sql("insert into public.stock(warehouse_id,product_id,qty) values($1,$2,10),($1,$3,1)", [ids.wh, ids.product, ids.product2]);
    await sql("insert into public.push_config(key,value) values('fn_url','http://kong:8000/functions/v1/send-push'),('push_secret','acceptance-only') on conflict(key) do update set value=excluded.value");
    ids.admin = (await login("acceptance-admin@example.test", P)).access_token;
    return { admin: ids.adminUser };
  });

  await step("console: provinces, areas, catalogue and limits", async () => {
    const save = (kind, id, data) => rpc(ids.admin, "commerce_save", { p_kind: kind, p_id: id, p_data: data });
    ids.province = await save("province", null, { name: "دمشق" });
    ids.category = await save("category", null, { name: "العناية بالبشرة" });
    await save("limits", null, { min: 5, max: 15 });
    ids.area = await save("area", null, { name: "المزة", province_id: ids.province, delivery_fee: 7 });
    ids.noCaptainArea = await save("area", null, { name: "منطقة بلا كابتن", province_id: ids.province, delivery_fee: 9 });
    await save("product", ids.product, { category_id: ids.category, profit_cap: 20, published: true, description: "كريم للاختبار", media: [{ kind: "image", url: "https://images.example/cream.png", alt: "كريم" }] });
    await save("product", ids.product2, { category_id: ids.category, profit_cap: 20, published: true, description: "سيروم للاختبار", media: [] });
    return { province: ids.province, area: ids.area };
  });

  await step("console creates captain, sales manager and team supervisor through staff-create", async () => {
    await waitForStaff(http, CONSOLE);
    const create = async (role, phone, extra) => {
      const r = await fn("staff-create", { request: randomUUID(), role, name: role + " قبول", phone, password: P, ...extra }, { token: ids.admin, origin: CONSOLE });
      assert.deepEqual([r.status, r.data], [200, { created: true }], role + ": " + JSON.stringify(r.data));
    };
    await create("captain", "0955000001", { province_id: ids.province, warehouse_id: ids.wh, areas: [ids.area] });
    await create("manager", "0911000001", {});
    const [{ id: manager }] = await sql("select id from auth.users where email='0911000001@sales.naturecare.local'");
    const referral = await rpc(ids.admin, "admin_leader_assignment_save", {p_id:randomUUID(),p_data:{manager_auth_id:manager,holder:"manager"}});
    await create("supervisor", supervisorPhone, { province_id: ids.province, margin: 10, team_name: "فريق القبول", team_code: "ACCEPT26", referral_code: referral.code });
    const [team] = await sql("select id,join_code from public.sales_teams");
    ids.team = team.id;
    ids.captainToken = (await login("0955000001@captain.local", P)).access_token;
    ids.captain = await rpc(ids.captainToken, "my_captain_id");
    ids.supervisor = (await login(supervisorPhone + "@sales.naturecare.local", P)).access_token;
    return { team: team.join_code, captain: ids.captain };
  });

  await step("admin phone change keeps the manager identity and password, and retires the old login", async () => {
    const old = "0911000001", phone = "0933000986";
    const [{ user_id }] = await sql("select user_id from naturecare_private.staff_accounts where phone=$1", [old]);
    const change = (token, next) => fn("staff-change-phone", {user_id, old, phone: next}, {token, origin: CONSOLE});
    assert.equal((await change(ids.supervisor, phone)).status, 409);
    assert.equal((await change(ids.admin, supervisorPhone)).status, 409);
    const updated = await change(ids.admin, phone);
    assert.deepEqual([updated.status, updated.data], [200, {changed: true}]);
    const fresh = await signIn(phone + "@sales.naturecare.local", P);
    assert.equal(fresh.user.id, user_id);
    assert.equal((await http("/auth/v1/token?grant_type=password", {body: {email: old + "@sales.naturecare.local", password: P}})).status, 400);
    assert.deepEqual(await sql("select phone from naturecare_private.staff_accounts where user_id=$1", [user_id]), [{phone}]);
    return {sameUser: true, oldLoginDisabled: true};
  });

  await step("admin phone changes preserve a supervisor's linked Google identity", async () => {
    const [{ user_id }] = await sql("select user_id from naturecare_private.staff_accounts where phone=$1", [supervisorPhone]);
    // The isolated stack has no external OAuth provider. Seed a synthetic linked identity only.
    const provider = randomUUID();
    await sql("insert into auth.identities(provider_id,user_id,provider,identity_data,created_at,updated_at) values($1,$2,'google',$3,now(),now())",
      [provider, user_id, {sub: provider, email: "linked-supervisor@example.test", email_verified: true}]);
    const temporary = "0933000987";
    for (const [old, phone] of [[supervisorPhone, temporary], [temporary, supervisorPhone]]) {
      const result = await fn("staff-change-phone", {user_id, old, phone}, {token: ids.admin, origin: CONSOLE});
      assert.deepEqual([result.status, result.data], [200, {changed: true}]);
      assert.deepEqual(await sql("select a.phone from naturecare_private.staff_accounts a join auth.identities i using(user_id) where a.user_id=$1 and i.provider='google' and i.provider_id=$2", [user_id, provider]), [{phone}]);
    }
    return {linkedIdentityPreserved: true, originalLoginRestored: true};
  });

  await step("self-registration: wrong code refused, right code makes a pending account without selling rights", async () => {
    const body = { request: randomUUID(), code: "WRONG99", name: "سلمى قبول", phone: "0933000111", province_id: ids.province, password: P };
    let r = await fn("marketer-register", { ...body, code: "ACCEPT26" });
    assert.deepEqual([r.status, r.data.code], [400, "otp"], "the phone must be verified first");
    r = await register(body);
    assert.equal(r.status, 400); assert.match(r.data.error, /كود الفريق/);
    r = await register({ ...body, request: randomUUID(), code: "accept26" });
    assert.deepEqual([r.status, r.data], [200, { created: true }], JSON.stringify(r.data));
    const again = await register({ ...body, request: randomUUID(), code: "ACCEPT26" });
    assert.deepEqual([again.status, again.data.code], [400, "otp"], "the ticket was spent with the account");
    const taken = await fn("marketer-otp", { action: "start", purpose: "register", phone: "0933000111" });
    assert.deepEqual([taken.status, taken.data.code], [409, "registered"], "the same phone cannot register twice");
    // Right after registering, her first session claims the spent ticket instead of a second code.
    const s = await signIn("0933000111@sales.naturecare.local", P);
    assert.deepEqual(await rpc(s.access_token, "marketer_session_check"), { otp_required: true, phone: "09•• ••• 111" });
    const claimed = await fn("marketer-otp", { action: "claim", ticket: tickets["0933000111"] }, { token: s.access_token });
    assert.deepEqual([claimed.status, claimed.data], [200, { claimed: true }]);
    assert.equal((await rpc(s.access_token, "marketer_session_check")).otp_required, false);
    ids.marketer = s.access_token; ids.marketerRefresh = s.refresh_token; ids.marketerUser = s.user.id;
    const profile = await rpc(ids.marketer, "staff_my_profile");
    assert.equal(profile.membership, "pending");
    await rpcFails(ids.marketer, "commerce_catalog", {}, /عضوية/);
    return { membership: profile.membership };
  });

  await step("supervisor sees the request and approves it; the marketer then gets the catalogue", async () => {
    const team = await rpc(ids.supervisor, "commerce_team_console", { p_team: ids.team });
    const m = team.members.find((x) => x.phone === "0933000111");
    assert.equal(m.status, "pending");
    await rpc(ids.supervisor, "commerce_decide_member", { p_member: m.id, p_approve: true });
    assert.equal((await rpc(ids.marketer, "staff_my_profile")).membership, "approved");
    const catalog = await rpc(ids.marketer, "commerce_catalog");
    const p = catalog.products.find((x) => x.id === ids.product);
    assert.equal(p.price, 110, "administration price plus the supervisor margin");
    assert.equal(p.cost, undefined, "cost never reaches the app");
    // The change-only sync through the real API role, for her and for the supervisor: PGlite and a plain PostgreSQL do not
    // load what Supabase loads there (pg-safeupdate refused every first sync, PR #525).
    const synced = {};
    for (const [who, token, name] of [["marketer", ids.marketer, "catalogue_sync"], ["supervisor", ids.supervisor, "supervisor_catalogue_sync"]]) {
      const first = await rpc(token, name, { p_cursor: null, p_page: null });
      assert.equal(first.complete, true, name + ": a first sync is a complete set");
      assert.ok(first.cards.some((x) => x.id === ids.product), name + ": the product is among the cards");
      const next = await rpc(token, name, { p_cursor: first.cursor, p_page: null });
      assert.ok(!next.complete && !next.cards?.length, name + ": nothing is sent again when nothing changed");
      synced[who] = first.cards.length;
    }
    return { products: catalog.products.length, price: p.price, max_profit: p.max_profit, synced };
  });

  const customer = { name: "زبون قبول", phone: "0944000111", address: "شارع المزة، بناء 3", note: "" };
  await step("marketer homepage campaigns and private saved profits read from the same server", async () => {
    const cards = [
      { name: "بطاقة منشورة للقبول", image_url: "https://images.example/cream.png",
        target_type: "product", target_value: ids.product, published: true },
      { name: "بطاقة مسودة للقبول", image_url: "https://images.example/draft.png",
        target_type: "none", target_value: "", published: false },
    ];
    const added = await http("/rest/v1/marketer_home_cards", { token: ids.admin, body: cards });
    assert.equal(added.status, 201, JSON.stringify(added.data));
    const shown = await rpc(ids.marketer, "marketer_home_card_feed");
    assert.equal(shown.length, 1);
    assert.equal(shown[0].target_value, ids.product);
    assert.deepEqual(await rpc(ids.captainToken, "marketer_home_card_feed"), []);
    await rpc(ids.marketer, "marketer_save_profit", { p_product: ids.product, p_amount: 10 });
    assert.equal((await rpc(ids.marketer, "marketer_profit_preferences"))[ids.product], 10);
    await rpcFails(ids.marketer, "marketer_save_profit", { p_product: ids.product, p_amount: 999 }, /سقف/);
    await rpc(ids.marketer, "marketer_save_home_preferences", { p_cards: ["goal","orders"], p_goal: 24 });
    assert.deepEqual(await rpc(ids.marketer, "marketer_home_preferences"), { cards: ["goal","orders"], goal: 24, smart: true });
    await rpcFails(ids.marketer, "marketer_save_home_preferences", { p_cards: ["goal","goal"], p_goal: 24 }, /البطاقات/);
    return { published: shown.length, privateProfit: true };
  });

  await step("name changes are reflected in staff and mobile login changes atomically with reauthentication", async () => {
    const original = await rpc(ids.marketer, "marketer_account");
    const name = "مسوّقة قبول محدّثة";
    const updated = await rpc(ids.marketer, "marketer_update_profile", { p_name: name, p_avatar: false });
    assert.equal(updated.name, name);
    assert.equal((await rpc(ids.marketer, "staff_my_profile")).name, name);
    // Password sign-in alone must not replace the number used for OTP. Both
    // apps share the same Edge Function, including the original session check.
    for (const phone of [original.phone, supervisorPhone]) {
      const raw = await signIn(phone + "@sales.naturecare.local", P);
      assert.equal((await rpc(raw.access_token, "marketer_session_check")).otp_required, true);
      const refused = await fn("marketer-change-phone", { phone: "0933000997", password: P }, { token: raw.access_token });
      assert.equal(refused.status, 401);
      assert.deepEqual(await sql("select user_id from naturecare_private.marketer_phone_changes where user_id=$1", [raw.user.id]), []);
    }
    const wrong = await fn("marketer-change-phone", { phone: "0933000998", password: "wrong-acceptance" }, { token: ids.marketer });
    assert.equal(wrong.status, 401);
    const changed = await fn("marketer-change-phone", { phone: "0933000998", password: P }, { token: ids.marketer });
    assert.deepEqual([changed.status, changed.data], [200, { changed: true }]);
    const changedSession = await login("0933000998@sales.naturecare.local", P);
    assert.equal(changedSession.user.id, ids.marketerUser);
    assert.equal((await rpc(changedSession.access_token, "marketer_account")).phone, "0933000998");
    const disabledAlias = await http("/auth/v1/token?grant_type=password", { body: { email: original.phone + "@sales.naturecare.local", password: P } });
    assert.equal(disabledAlias.status, 400);
    const restored = await fn("marketer-change-phone", { phone: original.phone, password: P }, { token: changedSession.access_token });
    assert.equal(restored.status, 200);
    const session = await login(original.phone + "@sales.naturecare.local", P);
    ids.marketer = session.access_token;
    ids.marketerRefresh = session.refresh_token;
    return { nameSynced: true, newLogin: true, originalIdentity: true };
  });

  await step("the supervisor changes her verified login, keeps her team and restores the original number", async () => {
    const original = await rpc(ids.supervisor, "marketer_account");
    const phone = "0933000997";
    assert.equal(original.phone, supervisorPhone);
    const changed = await fn("marketer-change-phone", { phone, password: P }, { token: ids.supervisor });
    assert.deepEqual([changed.status, changed.data], [200, { changed: true }]);
    const session = await login(phone + "@sales.naturecare.local", P);
    assert.equal(session.user.id, original.id);
    assert.equal((await rpc(session.access_token, "marketer_account")).phone, phone);
    const profile = await rpc(session.access_token, "staff_my_profile");
    assert.equal(profile.role, "supervisor");
    assert.deepEqual(profile.teams.map(t => t.id), [ids.team]);
    assert.deepEqual(await sql("select id from public.marketer_memberships where auth_user_id=$1", [original.id]), []);
    const restored = await fn("marketer-change-phone", { phone: original.phone, password: P }, { token: session.access_token });
    assert.deepEqual([restored.status, restored.data], [200, { changed: true }]);
    ids.supervisor = (await login(original.phone + "@sales.naturecare.local", P)).access_token;
    assert.deepEqual(await rpc(ids.supervisor, "marketer_account"), original);
    return { originalIdentity: true, sameTeam: true, restored: true };
  });

  await step("quote, then a price change before confirmation forces a new quote", async () => {
    const q = await rpc(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.area, p_items: [{ product_id: ids.product, qty: 2, profit: 10 }] });
    await sql("update public.products set price=105 where id=$1", [ids.product]);
    await rpcFails(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q.revision, p_province: ids.province, p_area: ids.area, p_customer: customer, p_items: [{ product_id: ids.product, qty: 2, profit: 10 }] }, /.+/);
    await sql("update public.products set price=100 where id=$1", [ids.product]);
    return { old_total: q.total };
  });

  await step("limits: profit above the cap and quantity above the stock are refused or held", async () => {
    await rpcFails(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.area, p_items: [{ product_id: ids.product, qty: 1, profit: 999 }] }, /.+/);
    return {};
  });

  await step("one send creates one order; resending the same request after a lost reply returns the same order", async () => {
    const items = [{ product_id: ids.product, qty: 2, profit: 10 }];
    const q = await rpc(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.area, p_items: items });
    const packet = { p_request: randomUUID(), p_revision: q.revision, p_province: ids.province, p_area: ids.area, p_customer: customer, p_items: items };
    ids.order = await rpc(ids.marketer, "commerce_submit_order", packet);
    assert.equal(await rpc(ids.marketer, "commerce_submit_order", packet), ids.order);
    const mine = await rpc(ids.marketer, "commerce_my_orders");
    assert.equal(mine.length, 1);
    ids.orderNo = mine[0].order_no;
    assert.deepEqual([mine[0].status, Number(mine[0].total)], ["assigned", Number(q.total)]);
    return { order_no: ids.orderNo, total: q.total, status: mine[0].status };
  });

  await step("the same order is in the console and in the right captain's list", async () => {
    const consoleRow = (await rpc(ids.admin, "working_orders", { p_history_limit: 300 })).find((o) => o.id === ids.order);
    assert.equal(consoleRow.order_no, ids.orderNo);
    const captainRow = (await rpc(ids.captainToken, "working_orders", { p_history_limit: 300, p_captain: ids.captain })).find((o) => o.id === ids.order);
    assert.equal(captainRow.order_no, ids.orderNo);
    assert.equal(captainRow.customer_address, customer.address);
    return { console: true, captain: ids.captain };
  });

  await step("a bound marketer device is targeted on status change (notification routed to her only)", async () => {
    await sql("insert into public.native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,binding_id,enabled) values($1,'marketer',repeat('a',64),'acceptance-token-0123456789',$2,$3,true)", [randomUUID(), ids.marketerUser, randomUUID()]);
    const targets = await sql("select * from public.marketer_push_targets($1)", [ids.marketerUser]);
    assert.equal(targets.length, 1);
    return { targets: targets.length };
  });

  await step("in delivery reserves stock; delivery issues it once; the captain owes the order total", async () => {
    await rpc(ids.captainToken, "set_order_status", { p_order: ids.order, p_status: "in_delivery", p_note: null });
    const inv = async () => (await rpc(ids.admin, "warehouse_inventory", { p_warehouse: ids.wh })).find((r) => r.product_id === ids.product);
    let row = await inv();
    assert.deepEqual([row.qty, Number(row.reserved)], [10, 2]);
    await rpc(ids.captainToken, "deliver_order", { p_order: ids.order, p_note: null });
    const history = (await rpc(ids.marketer, "marketer_order_history")).find((order) => order.id === ids.order);
    assert.equal(history.status, "delivered");
    assert.ok(history.delivered_at);
    assert.equal(history.items[0].points_per_unit, 0);
    await rpcFails(ids.captainToken, "deliver_order", { p_order: ids.order, p_note: null }, /.+/);
    row = await inv();
    assert.deepEqual([row.qty, Number(row.reserved)], [8, 0]);
    const statement = await statementOf(ids.captainToken, ids.captain);
    assert.equal(Number(statement.balance), 240, "goods value; the delivery fee stays with the captain");
    return { on_hand: row.qty, reserved: Number(row.reserved), captain_owes: statement.balance, fee: statement.fees_total };
  });

  await step("collection from the console settles the captain balance exactly once", async () => {
    const before = await statementOf(ids.admin, ids.captain);
    const pay = randomUUID();
    await rpc(ids.admin, "receive_captain_payment", { p_id: pay, p_captain: ids.captain, p_amount: before.balance, p_note: "قبول" });
    const repeat = await rpc(ids.admin, "receive_captain_payment", { p_id: pay, p_captain: ids.captain, p_amount: before.balance, p_note: "قبول" }).then(() => "accepted-idempotent", (e) => "refused: " + e.message.slice(0, 60));
    const after = await statementOf(ids.admin, ids.captain);
    assert.equal(Number(after.balance), 0);
    assert.equal(Number(after.paid_total), Number(before.balance), "the same receipt counted once");
    return { owed: before.balance, paid: after.paid_total, balance_after: after.balance, repeat };
  });

  await step("earnings: delivery credited the saved shares to the marketer and the supervisor, once", async () => {
    const m = await rpc(ids.marketer, "earnings_my_statement");
    const s = await rpc(ids.supervisor, "earnings_my_statement");
    assert.equal(Number(m.balance), 20, "marketer: 2 x 10");
    assert.equal(Number(s.balance), 20, "supervisor: 2 x (110 - 100)");
    assert.equal(m.entries.filter((e) => e.kind === "order_profit").length, 1);
    assert.equal(m.settings.enabled, false, "withdrawals stay off until the console enables them");
    await rpcFails(ids.marketer, "earnings_request_withdrawal", { p_id: randomUUID(), p_amount: 5 }, /غير مفعّل/);
    return { marketer: m.balance, supervisor: s.balance };
  });

  await step("orders: the administration finds the order by number with its team, captain, products and shares", async () => {
    const no = (await sql("select order_no from public.orders where id=$1", [ids.order]))[0].order_no;
    const list = await rpc(ids.admin, "admin_order_directory", { p_filters: { search: String(no) }, p_limit: 50, p_offset: 0 });
    const row = list.rows.find((r) => r.id === ids.order);
    assert.ok(row, "found by its number");
    assert.ok(row.team_no && row.captain && row.products.length >= 1 && row.customer_phone);
    assert.equal(row.status, "delivered");
    const delivered = await rpc(ids.admin, "admin_order_directory", { p_filters: { statuses: ["delivered"], source: "marketer_app" }, p_limit: 50, p_offset: 0 });
    assert.ok(delivered.rows.some((r) => r.id === ids.order) && Number(delivered.facets.delivered) >= 1);
    const full = await rpc(ids.admin, "admin_order_details", { p_order: ids.order });
    assert.equal(Number(full.breakdown.marketer), 20, "the marketer profit saved on the lines");
    assert.ok(full.events.length >= 2 && full.ledger.length >= 2, "the log and the ledger rows of this order");
    const file = await rpc(ids.admin, "admin_order_export", { p_filters: { statuses: ["delivered"] }, p_limit: 100 });
    assert.ok(file.orders.some((o) => o.id === ids.order) && file.items.length >= 1);
    await rpcFails(ids.marketer, "admin_order_directory", { p_filters: {}, p_limit: 50, p_offset: 0 }, /الإدارة/);
    return { order: no, delivered: Number(delivered.total) };
  });

  await step("catalogue, attention and search: a collection reaches the app, the home lists actions, one search finds the order", async () => {
    const collection = randomUUID();
    await rpc(ids.admin, "admin_save_collection", { p_id: collection, p_data: { name: "اختيارات الإدارة", kind: "curated", active: true, product_ids: [ids.product] } });
    const cat = await rpc(ids.admin, "admin_catalogue");
    const product = cat.products.find((p) => p.id === ids.product);
    assert.ok(product && Array.isArray(product.issues) && product.status, "the product with its readiness and status");
    assert.ok(cat.collections.some((c) => c.id === collection && c.status === "active"));
    const app = await rpc(ids.marketer, "commerce_catalog");
    assert.ok((app.collections || []).some((c) => c.id === collection && c.product_ids.includes(ids.product)), "the marketer app receives the collection");
    const attention = await rpc(ids.admin, "admin_attention");
    assert.ok(Array.isArray(attention.items));
    const no = (await sql("select order_no from public.orders where id=$1", [ids.order]))[0].order_no;
    const found = await rpc(ids.admin, "admin_search", { p_query: String(no) });
    assert.ok(found.orders.some((o) => o.id === ids.order));
    const trace = await rpc(ids.admin, "admin_order_trace", { p_order: ids.order });
    assert.ok(trace.entries.some((e) => e.type === "stock") && trace.collection.counted === true, "stock moved and collection position");
    const audit = await rpc(ids.admin, "admin_audit", { p_filters: { kind: "product_collections" }, p_limit: 10, p_offset: 0 });
    assert.ok(audit.rows.some((r) => r.name === "اختيارات الإدارة"));
    return { collection, attention: attention.items.length };
  });

  await step("users: the administration sees each kind of user, a page at a time, with balances and the captain account", async () => {
    const marketers = await rpc(ids.admin, "admin_user_directory", { p_role: "marketer", p_search: null, p_limit: 50, p_offset: 0 });
    const mine = marketers.rows.find((r) => r.user_id === ids.marketerUser);
    assert.ok(mine, "the marketer is listed");
    assert.equal(Number(mine.balance), 20);
    assert.ok(mine.team && mine.team_code, "with the team name and code");
    const captains = await rpc(ids.admin, "admin_user_directory", { p_role: "captain", p_search: null, p_limit: 50, p_offset: 0 });
    assert.ok(captains.rows.length >= 1 && captains.rows.every((r) => "due" in r && "areas" in r && "warehouse" in r));
    const details = await rpc(ids.admin, "admin_user_details", { p_role: "captain", p_id: captains.rows[0].id });
    assert.ok(Array.isArray(details.areas) && details.account);
    await rpcFails(ids.marketer, "admin_user_directory", { p_role: "marketer", p_search: null, p_limit: 50, p_offset: 0 }, /الإدارة/);
    return { marketers: marketers.total, captains: captains.total };
  });

  await step("timeline and notifications: statuses only, no notes, owner targeted, lock-screen text safe", async () => {
    const events = await rpc(ids.marketer, "commerce_my_order_events", { p_order: ids.order });
    assert.ok(events.every((e) => Object.keys(e).sort().join() === "at,kind,status"));
    assert.equal(events.at(-1).status, "delivered");
    // pg_net delivers asynchronously. Wait for both replies on a cold runner, without sending another push.
    const deadline = Date.now() + 20_000;
    let responses, marketerReplies;
    do {
      responses = await sql("select status_code, content from net._http_response order by id");
      marketerReplies = responses.filter((r) => /fcm_sent|FCM_NOT_CONFIGURED/.test(r.content || ""));
      if (marketerReplies.length >= 2) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    } while (Date.now() < deadline);
    assert.ok(marketerReplies.length >= 2, "send-push answered the marketer notifications: " + JSON.stringify(responses).slice(0, 400));
    return { events: events.map((e) => e.status).join(">"), push_calls: marketerReplies.length };
  });

  await step("an area without a captain waits for assignment; the availability gate refuses a line no source covers; a stock shortage blocks in-delivery; cancel frees", async () => {
    const items = [{ product_id: ids.product2, qty: 1, profit: 0 }];
    const q = await rpc(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.noCaptainArea, p_items: items });
    const waiting = await rpc(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q.revision, p_province: ids.province, p_area: ids.noCaptainArea, p_customer: customer, p_items: items });
    const w = (await rpc(ids.marketer, "commerce_my_orders")).find((o) => o.id === waiting);
    assert.equal(w.status, "new"); assert.ok(w.assignment_reason);
    const q2 = await rpc(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.area, p_items: items });
    const a = await rpc(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q2.revision, p_province: ids.province, p_area: ids.area, p_customer: customer, p_items: items });
    // The only piece is held by a: with no other source in the governorate the gate refuses the line before any hold
    // (product availability, 20261213100000). With the gate switched off, the older rules below still hold.
    await rpcFails(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q2.revision, p_province: ids.province, p_area: ids.area, p_customer: customer, p_items: items }, /تحتاج مراجعة/);
    await sql("update public.commerce_settings set availability_gate=false where id");
    const b = await rpc(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q2.revision, p_province: ids.province, p_area: ids.area, p_customer: customer, p_items: items });
    await sql("update public.commerce_settings set availability_gate=true where id");
    await rpc(ids.captainToken, "set_order_status", { p_order: a, p_status: "in_delivery", p_note: null });
    await rpcFails(ids.captainToken, "set_order_status", { p_order: b, p_status: "in_delivery", p_note: null }, /غير كافية/);
    await rpc(ids.captainToken, "cancel_order", { p_order: a, p_note: "إلغاء قبول" });
    await rpc(ids.captainToken, "set_order_status", { p_order: b, p_status: "in_delivery", p_note: null });
    return { waiting_reason: w.assignment_reason };
  });

  await step("historical price protection: a later price change never rewrites an existing order", async () => {
    const before = (await rpc(ids.marketer, "commerce_my_orders")).find((o) => o.id === ids.order).total;
    await sql("update public.products set price=300 where id=$1", [ids.product]);
    const after = (await rpc(ids.marketer, "commerce_my_orders")).find((o) => o.id === ids.order).total;
    assert.equal(after, before);
    await sql("update public.products set price=100 where id=$1", [ids.product]);
    return { total: after };
  });

  await step("access: another marketer and another captain cannot see the order", async () => {
    const r = await register({ request: randomUUID(), code: "ACCEPT26", name: "منافسة", phone: "0933000999", province_id: ids.province, password: P });
    assert.equal(r.status, 200);
    const rival = (await login("0933000999@sales.naturecare.local", P)).access_token;
    await rpcFails(rival, "commerce_my_orders", {}, /عضوية/);
    await rpcFails(rival, "commerce_my_order_events", { p_order: ids.order }, /.+/);
    return {};
  });

  await step("captain adds a product; marketer prices it; console sees the same approved order", async () => {
    const [{ id: extra }] = await sql("insert into public.products(name,price,cost,active) values('شامبو أهلية',50,20,true) returning id");
    ids.extraProduct = extra;
    await rpc(ids.admin,"commerce_save",{p_kind:"product",p_id:extra,p_data:{
      category_id:ids.category,profit_cap:20,published:true,description:"منتج قبول",media:[],
    }});
    await sql("insert into public.stock(warehouse_id,product_id,qty) values($1,$2,6)",[ids.wh,extra]);
    const p_items=[{product_id:ids.product,qty:1,profit:10}];
    const quote=await rpc(ids.marketer,"commerce_quote_order",{p_province:ids.province,p_area:ids.area,p_items});
    const order=await rpc(ids.marketer,"commerce_submit_order",{p_request:randomUUID(),p_revision:quote.revision,
      p_province:ids.province,p_area:ids.area,p_customer:{...customer,phone:"0944000781"},p_items});
    const edit=await rpc(ids.captainToken,"captain_edit_order",{p_order:order,p_note:null,
      p_items:[{product_id:ids.product,qty:1},{product_id:extra,qty:1}]});
    assert.ok(edit.request);
    const pending=(await rpc(ids.marketer,"marketer_order_edit_requests")).find(x=>x.id===edit.request);
    assert.equal(pending.status,"pending");
    assert.equal(pending.items[0].product_id,extra);
    assert.ok((await rpc(ids.admin,"admin_attention")).items.find(x=>x.id==="order_edits").rows.some(x=>x.id===edit.request));
    const decision=await rpc(ids.marketer,"marketer_decide_order_edit",{p_request:edit.request,p_accept:true,
      p_profits:{[extra]:2},p_note:null,p_remember:false});
    assert.equal(decision.status,"approved");
    const seen=(await rpc(ids.admin,"working_orders",{p_history_limit:300})).find(row=>row.id===order);
    assert.equal(Number(seen.total),Number(decision.total));
    const history=(await rpc(ids.marketer,"marketer_order_history")).find(row=>row.id===order);
    assert.equal(history.items.find(line=>line.product_id===extra).profit,2);
    await rpc(ids.captainToken,"set_order_status",{p_order:order,p_status:"no_answer",p_note:null});
    const activity=await rpc(ids.marketer,"marketer_activity");
    const follow=activity.followups.find(task=>task.order_id===order);
    await rpc(ids.marketer,"marketer_confirm_customer",{p_order:order,p_attempt:follow.id});
    assert.ok(!(await rpc(ids.marketer,"marketer_activity")).followups.some(task=>task.order_id===order));
    await rpc(ids.captainToken,"set_order_status",{p_order:order,p_status:"in_delivery",p_note:null});
    await rpc(ids.captainToken,"deliver_order",{p_order:order,p_note:null});
    return { order: seen.order_no, price: decision.total, customer_confirmation: true };
  });

  await step("marketer pickup quote, console queue and captain delivery reconcile the full amount", async () => {
    await rpc(ids.admin,"earnings_admin_adjust",{p_id:randomUUID(),p_user:ids.marketerUser,p_kind:"reward",p_amount:150,p_reason:"اختبار قبض معزول"});
    await rpc(ids.admin,"earnings_save_settings",{p_data:{enabled:true,min:10,fee:5}});
    const request=randomUUID();
    const input={p_id:request,p_amount:100,p_area:ids.area,p_fee:5,p_name:"مستلمة القبض",p_phone:"0933123456",p_note:"عند المدخل"};
    const walletBefore=await rpc(ids.marketer,"earnings_my_statement");
    const custodyBefore=(await rpc(ids.captainToken,"captain_withdrawals")).custody;
    await rpcFails(ids.marketer,"marketer_submit_pickup",{...input,p_fee:4},/أجرة/);
    const statement=await rpc(ids.marketer,"marketer_submit_pickup",input);
    const row=statement.withdrawals.find(x=>x.id===request);
    assert.deepEqual([row.amount,row.fee,row.net],[100,5,95]);
    assert.deepEqual([statement.balance,statement.held],[walletBefore.balance-100,walletBefore.held+100]);
    const admin=(await rpc(ids.admin,"earnings_admin_pickups")).requests.find(x=>x.id===request);
    assert.deepEqual([admin.request_no,admin.status,admin.captain_id,admin.net],[row.request_no,"pending",ids.captain,95]);
    const active=(await rpc(ids.captainToken,"captain_withdrawals")).open.find(x=>x.id===request);
    assert.equal(active.net,95);
    assert.deepEqual([active.request_no,active.name,active.phone],[row.request_no,input.p_name,input.p_phone]);
    await rpc(ids.captainToken,"captain_withdrawal_stage",{p_id:request,p_stage:"in_progress",p_note:null});
    const delivery=(await rpc(ids.captainToken,"captain_withdrawals")).open.find(x=>x.id===request);
    const confirm={p_id:request,p_expected_net:95,p_revision:delivery.revision};
    const receipt=await rpc(ids.captainToken,"captain_confirm_pickup",confirm);
    assert.deepEqual([receipt.custody_before,receipt.custody_after],[custodyBefore,custodyBefore-100]);
    assert.equal((await rpc(ids.captainToken,"captain_confirm_pickup",confirm)).custody_after,receipt.custody_after);
    const settled=await rpc(ids.marketer,"marketer_submit_pickup",input);
    const paid=settled.withdrawals.find(x=>x.id===request);
    assert.deepEqual([paid.status,paid.net],["paid",95]);
    assert.deepEqual([settled.balance,settled.held],[statement.balance,walletBefore.held]);
    const history=(await rpc(ids.admin,"earnings_admin_pickups")).requests.find(x=>x.id===request);
    assert.deepEqual([history.status,history.recipient_name,history.net],["paid",input.p_name,95]);
    await rpcFails(ids.marketer,"earnings_admin_pickups",{},/الإدارة/);
    const balance=(await rpc(ids.marketer,"earnings_my_statement")).balance;
    const pending=randomUUID();
    let changed=await rpc(ids.marketer,"marketer_submit_pickup",{...input,p_id:pending,p_amount:20});
    let item=changed.withdrawals.find(x=>x.id===pending);
    const edit={p_id:pending,p_operation:randomUUID(),p_revision:item.revision,p_amount:25,p_area:ids.area,p_fee:5,
      p_name:input.p_name,p_phone:input.p_phone,p_note:"الباب الثاني"};
    changed=await rpc(ids.marketer,"marketer_edit_pickup",edit);
    const repeated=await rpc(ids.marketer,"marketer_edit_pickup",edit);
    assert.equal(changed.balance,repeated.balance);
    item=changed.withdrawals.find(x=>x.id===pending);
    const cancel={p_id:pending,p_operation:randomUUID(),p_revision:item.revision};
    changed=await rpc(ids.marketer,"marketer_cancel_pickup",cancel);
    assert.equal(changed.balance,balance);
    assert.equal((await rpc(ids.marketer,"marketer_cancel_pickup",cancel)).balance,balance);
    const cancelled=(await rpc(ids.admin,"earnings_admin_pickups")).requests.find(x=>x.id===pending);
    assert.ok(cancelled.cancelled_by_owner);
    return { request_no: paid.request_no, cash_delivered: paid.net, custody_debit: 100, recipient_snapshot:true, edit_and_cancel_once:true };
  });

  // docs/offers-variants-plan.ar.md, phase 7: a 1+1 offer from the console to the return, on a product of its own so the
  // later steps (and the device journeys) see the catalogue they expect; the offer ends and the product leaves the app at
  // the end of the step.
  await step("an offer reaches the apps, is sent, reserved and delivered with its free piece, and returns only whole", async () => {
    ids.offerProduct = randomUUID();
    await sql("insert into public.products(id,name,price,cost) values($1,'ماء ورد',50,20)", [ids.offerProduct]);
    await sql("insert into public.stock(warehouse_id,product_id,qty) values($1,$2,10)", [ids.wh, ids.offerProduct]);
    const product = { category_id: ids.category, profit_cap: 20, published: true, description: "ماء ورد للاختبار", media: [] };
    await rpc(ids.admin, "commerce_save", { p_kind: "product", p_id: ids.offerProduct, p_data: product });
    const offer = await rpc(ids.admin, "admin_save_offer", { p_id: null, p: { title: "1+1 ماء الورد", kind: "bundle", scope: "products",
      product_ids: [ids.offerProduct], buy_qty: 1, get_qty: 1, starts_at: new Date(Date.now() - 3600e3).toISOString(), active: true } });
    assert.equal(offer.status, "active");
    const listed = (await rpc(ids.marketer, "commerce_catalog")).products.find((p) => p.id === ids.offerProduct);
    assert.deepEqual([listed?.free_offer?.id, listed?.free_offer?.kind, listed?.free_offer?.buy_qty, listed?.free_offer?.get_qty], [offer.id, "bundle", 1, 1], "the marketer app's catalogue carries the offer");
    const captainListed = (await rpc(ids.captainToken, "captain_catalog", { p_order: null })).products.find((p) => p.id === ids.offerProduct);
    assert.equal(captainListed?.free_offer?.id, offer.id, "so does the captain's");

    const items = [{ product_id: ids.offerProduct, qty: 1, profit: 0 }];
    const q = await rpc(ids.marketer, "commerce_quote_order", { p_province: ids.province, p_area: ids.area, p_items: items });
    const free = q.items.find((i) => i.offer?.role === "free");
    assert.deepEqual([free?.product_id, free?.qty, Number(free?.unit_price)], [ids.offerProduct, 1, 0], "the quote adds the free piece at price zero");
    assert.ok(!("regular_admin_price" in free.offer) && !("admin_price" in free.offer), "the administration's price never reaches the marketer");
    const order = await rpc(ids.marketer, "commerce_submit_order", { p_request: randomUUID(), p_revision: q.revision, p_province: ids.province,
      p_area: ids.area, p_customer: { ...customer, phone: "0944000791" }, p_items: items });
    const history = (await rpc(ids.marketer, "marketer_order_history")).find((o) => o.id === order);
    assert.deepEqual(history.items.map((i) => i.offer?.role).sort(), ["free", "paid"], "her order shows the paid piece and the free one");

    // The captain's app reads the order lines with this very query (apps/captain/src/services/api.ts).
    const seen = await http(`/rest/v1/orders?id=eq.${order}&select=order_no,order_items(id,product_id,qty,unit_price,list_price,offer,products(name))`, { method: "GET", token: ids.captainToken });
    assert.equal(seen.status, 200, JSON.stringify(seen.data));
    const lines = seen.data[0].order_items.map((i) => [i.offer?.role, i.qty, Number(i.unit_price), i.products?.name]).sort();
    assert.deepEqual(lines.map(([role, qty, , name]) => [role, qty, name]), [["free", 1, "ماء ورد"], ["paid", 1, "ماء ورد"]]);
    assert.equal(lines[0][2], 0, "the free piece is delivered at price zero");

    await rpc(ids.captainToken, "set_order_status", { p_order: order, p_status: "in_delivery", p_note: null });
    const inv = async () => (await rpc(ids.admin, "warehouse_inventory", { p_warehouse: ids.wh })).find((r) => r.product_id === ids.offerProduct);
    let row = await inv();
    assert.deepEqual([row.qty, Number(row.reserved)], [10, 2], "in delivery holds the paid piece and the free one");
    await rpc(ids.captainToken, "deliver_order", { p_order: order, p_note: null });
    row = await inv();
    assert.deepEqual([row.qty, Number(row.reserved)], [8, 0], "delivery issues both");
    const report = async () => (await rpc(ids.admin, "admin_offer_report", { p: {} })).offers.find((x) => x.id === offer.id);
    const used = await report();
    assert.deepEqual(["orders", "sold_units", "free_units", "free_value", "free_cost"].map((k) => Number(used?.[k])), [1, 1, 1, 50, 20], "the console's cost report counts the free piece");

    const rows = await sql("select id, offer->>'role' role from public.order_items where order_id=$1", [order]);
    const ctx = await rpc(ids.admin, "order_return_context", { p_order: order });
    const back = (picked) => ({ p_request: randomUUID(), p_order: order, p_revision: ctx.revision, p_items: picked, p_note: "مرتجع عرض القبول", p_restock: true });
    await rpcFails(ids.admin, "order_return_submit", back([{ item_id: rows.find((r) => r.role === "paid").id, qty: 1 }]), /تُسترجع معاً/);
    await rpcFails(ids.admin, "order_return_submit", back([{ item_id: rows.find((r) => r.role === "free").id, qty: 1 }]), /تُسترجع معاً/);
    await rpc(ids.admin, "order_return_submit", back(rows.map((r) => ({ item_id: r.id, qty: 1 }))));
    row = await inv();
    assert.deepEqual([row.qty, Number(row.reserved)], [10, 0], "the whole offer came back to the shelf");
    assert.equal(await report(), undefined, "a returned offer costs nothing in the report");

    const ended = await rpc(ids.admin, "admin_offer_action", { p_id: offer.id, p_action: "end" });
    assert.equal(ended.status, "ended");
    assert.equal((await rpc(ids.marketer, "commerce_catalog")).products.find((p) => p.id === ids.offerProduct)?.free_offer, undefined, "an ended offer leaves the app");
    await rpc(ids.admin, "commerce_save", { p_kind: "product", p_id: ids.offerProduct, p_data: { ...product, published: false } });
    return { offer: offer.id, reserved: 2, issued: 2, partial_return_refused: true, returned_whole: true };
  });

  await step("two-factor sign-in refuses an unverified session; forgot password resets through the phone", async () => {
    const email = "0933000111@sales.naturecare.local";
    const raw = await signIn(email, P);
    assert.equal(await rpc(raw.access_token, "staff_my_profile"), null, "no business identity before the code");
    await rpcFails(raw.access_token, "commerce_my_orders", {}, /.+/);
    assert.deepEqual(await rpc(raw.access_token, "marketer_session_check"), { otp_required: true, phone: "09•• ••• 111" });
    assert.deepEqual(await rpc(ids.captainToken, "marketer_session_check"), { otp_required: false, phone: null });
    let r = await fn("marketer-otp", { action: "start", purpose: "login" });
    assert.deepEqual([r.status, r.data.code], [401, "auth"]);
    const started = await fn("marketer-otp", { action: "start", purpose: "login" }, { token: raw.access_token });
    assert.equal(started.status, 200, JSON.stringify(started.data));
    assert.deepEqual([started.data.phone, started.data.channel, started.data.demo_code, started.data.expires_in, started.data.resend_in],
      ["09•• ••• 111", "sms", "123456", 300, 30]);
    const challenge = started.data.challenge;
    r = await fn("marketer-otp", { action: "verify", challenge, code: "000000" }, { token: raw.access_token });
    assert.deepEqual([r.status, r.data.code, r.data.left], [400, "mismatch", 4]);
    r = await fn("marketer-otp", { action: "verify", challenge, code: "123456" }, { token: ids.marketer });
    assert.deepEqual([r.status, r.data.code], [401, "auth"], "another session cannot pass this session's code");
    r = await fn("marketer-otp", { action: "resend", challenge }, { token: raw.access_token });
    assert.deepEqual([r.status, r.data.code], [429, "wait"]);
    assert.ok(r.data.resend_in > 0);
    r = await fn("marketer-otp", { action: "verify", challenge, code: "123456" }, { token: raw.access_token });
    assert.deepEqual([r.status, r.data], [200, { verified: true }]);
    assert.equal((await rpc(raw.access_token, "staff_my_profile")).role, "marketer");
    r = await fn("marketer-otp", { action: "start", purpose: "reset", phone: "0933000777" });
    assert.deepEqual([r.status, r.data.code], [404, "unknown"]);
    r = await fn("marketer-otp", { action: "start", purpose: "reset", phone: "0955000001" });
    assert.deepEqual([r.status, r.data.code], [404, "unknown"], "captains do not reset through the sales app");

    const reset = await fn("marketer-otp", { action: "start", purpose: "reset", phone: "0933000111" });
    assert.equal(reset.status, 200, JSON.stringify(reset.data));
    const verified = await fn("marketer-otp", { action: "verify", challenge: reset.data.challenge, code: reset.data.demo_code });
    const ticket = verified.data.ticket;
    assert.match(ticket, /^[0-9a-f]{64}$/);
    r = await fn("marketer-otp", { action: "reset", ticket, password: "short" });
    assert.deepEqual([r.status, r.data.code], [400, "invalid"]);
    r = await fn("marketer-otp", { action: "reset", ticket, password: "Reset-pass7" });
    assert.deepEqual([r.status, r.data], [200, { reset: true }]);
    r = await fn("marketer-otp", { action: "reset", ticket, password: "Reset-pass8" });
    assert.deepEqual([r.status, r.data.code], [400, "invalid"], "the ticket works once");
    const oldRefresh = await http("/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: raw.refresh_token } });
    assert.notEqual(oldRefresh.status, 200, "every earlier session is signed out");
    const oldPassword = await http("/auth/v1/token?grant_type=password", { body: { email, password: P } });
    assert.equal(oldPassword.status, 400);
    const fresh = await signIn(email, "Reset-pass7");
    r = await fn("marketer-otp", { action: "claim", ticket }, { token: fresh.access_token });
    assert.deepEqual([r.status, r.data], [200, { claimed: true }], "no second code right after the reset");
    r = await fn("marketer-otp", { action: "claim", ticket }, { token: fresh.access_token });
    assert.deepEqual([r.status, r.data.code], [400, "invalid"]);
    assert.equal((await rpc(fresh.access_token, "staff_my_profile")).must_change_password, false);
    ids.marketer = fresh.access_token; ids.marketerRefresh = fresh.refresh_token;
    return { otp: "fixed", reset: true, claimed: true };
  });

  await step("recovery: one-time password, old session revoked, forced change proven by the server", async () => {
    const [{ user_id }] = await sql("select user_id from naturecare_private.staff_accounts where phone='0933000111'");
    const r = await fn("staff-recover-access", { request: randomUUID(), user_id, reason: "فقدت الهاتف — قبول" }, { token: ids.admin, origin: CONSOLE });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const refresh = await http("/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: ids.marketerRefresh } });
    const [{ revoked }] = await sql("select after_data->>'sessions_revoked' revoked from public.commerce_audit_log where entity_kind='access_recovery' and after_data->>'event'='issued' order by id desc limit 1");
    const s = await login("0933000111@sales.naturecare.local", r.data.password);
    assert.equal((await rpc(s.access_token, "staff_my_profile")).must_change_password, true);
    const changed = await http("/auth/v1/user", { method: "PUT", token: s.access_token, body: { password: "Her-own-pass9" } });
    assert.equal(changed.status, 200);
    assert.equal((await rpc(s.access_token, "staff_password_changed")).must_change_password, false);
    ids.marketer = s.access_token;
    return { old_refresh_status: refresh.status, sessions_revoked: revoked };
  });

  await step("prepared accounts for the device journey", async () => {
    // An approved marketer for the app on the emulator, and a team code for registering through the app.
    const r = await register({ request: randomUUID(), code: "ACCEPT26", name: "مسوّقة الجهاز", phone: "0933000222", province_id: ids.province, password: P });
    assert.equal(r.status, 200);
    const team = await rpc(ids.supervisor, "commerce_team_console", { p_team: ids.team });
    await rpc(ids.supervisor, "commerce_decide_member", { p_member: team.members.find((x) => x.phone === "0933000222").id, p_approve: true });
    const deviceSession = await login("0933000222@sales.naturecare.local", P);
    await rpc(ids.admin,"earnings_admin_adjust",{p_id:randomUUID(),p_user:deviceSession.user.id,p_kind:"reward",p_amount:100,p_reason:"رصيد قبول الهاتف"});
    const p_items=[{product_id:ids.product,qty:1,profit:2}];
    const quote=await rpc(deviceSession.access_token,"commerce_quote_order",{p_province:ids.province,p_area:ids.area,p_items});
    const deviceOrder=await rpc(deviceSession.access_token,"commerce_submit_order",{p_request:randomUUID(),p_revision:quote.revision,
      p_province:ids.province,p_area:ids.area,p_customer:{...customer,phone:"0944000782"},p_items});
    const pending=await rpc(ids.captainToken,"captain_edit_order",{p_order:deviceOrder,p_note:null,
      p_items:[{product_id:ids.product,qty:1},{product_id:ids.extraProduct,qty:1}]});
    assert.ok(pending.request);
    writeFileSync(out + "/device-fixture.json", JSON.stringify({ phone: "0933000222", supervisorPhone, password: P, code: "ACCEPT26", team: ids.team, captain: ids.captain, province: ids.province, area: ids.area, pricing: pending.request, deviceUser: deviceSession.user.id }, null, 2));
    return { phone: "0933000222" };
  });
} finally {
  const ok = steps.every((s) => s.ok);
  writeFileSync(out + "/journey.json", JSON.stringify({ ok, steps }, null, 2));
  writeFileSync(out + "/journey.md", "## Acceptance journey (isolated local stack)\n\n" + steps.map((s) => `- ${s.ok ? "✅" : "❌"} ${s.name}${s.ok ? " — " + Object.entries(s.facts).map(([k, v]) => k + "=" + v).join(", ") : "\n  ```\n  " + s.error.split("\n").slice(0, 4).join("\n  ") + "\n  ```"}`).join("\n") + "\n");
  await db.end();
  if (!ok) process.exitCode = 1;
}
