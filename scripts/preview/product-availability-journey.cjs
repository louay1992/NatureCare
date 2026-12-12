// Preview of «إدارة توفّر المنتج» from the admin's decision to the marketer's notice, recorded on video, against the
// real migration chain (PGlite) and nothing else: no production or preview project is called. The browser's Supabase
// requests are answered by the actual SQL functions of supabase/migrations/ for the signed-in user of each window
// (the console's admin, the marketer Mira); every other host is refused, and the realtime socket is closed.
//
// The shampoo scenario of docs/product-availability-plan.ar.md: the main warehouse in Damascus (3), two Damascus captains
// with shampoo (4 and 2) and one without, Homs (5), and Aleppo with none.
//   1. the marketer looks at شامبو الأعشاب in Aleppo: on request from the main warehouse; once its last pieces go to
//      earlier orders, «غير متوفر حاليًا في حلب، ولا يُتوقع توفّره قريبًا»; she asks «نبّهيني عند التوفّر»;
//   2. the admin opens «إدارة توفّر المنتج»: the warehouses' scan, the suggestion «متوفر فقط في دمشق وحمص», the marketers
//      waiting by governorate (one in Aleppo) and her inquiry; the admin approves the suggestion and saves;
//   3. a stock invoice reaches the Aleppo warehouse (the captain's own entry, written here in SQL): the manual decision
//      stays as published and the administration is alerted that the suggestion changed; the admin approves the new
//      suggestion and saves;
//   4. the marketer gets «عاد شامبو الأعشاب للطلب»; the notice opens the product, checked again in Aleppo: orderable.
//
//   node scripts/build-web.cjs                                   (the console, into dist/)
//   (cd apps/marketer && npx expo export --platform web --output-dir dist)
//   node scripts/preview/product-availability-journey.cjs <evidence directory>
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { bootstrap, id, claims, seedAccount, seedSession, userId } = require("../../tests/database-fixture.cjs");

const root = path.resolve(__dirname, "../..");
const out = path.resolve(process.argv[2] || path.join(root, "docs/verification/product-availability/journey"));
const SUPABASE = "https://kppfaheorfkpifihjcpw.supabase.co";
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html; charset=utf-8", ".css": "text/css", ".png": "image/png",
  ".svg": "image/svg+xml", ".json": "application/json", ".ttf": "font/ttf", ".woff2": "font/woff2", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

function serve(dir, fallback) {
  return new Promise((resolve) => {
    const server = http.createServer((q, r) => {
      const pathname = decodeURIComponent(new URL(q.url, "http://local").pathname);
      let file = path.join(dir, pathname === "/console" ? "/console.html" : pathname);
      if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, fallback);
      r.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(r);
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function scenario(db) {
  const emails = { admin: "pa-admin@test", sup: "pa-sup@test" };
  for (const k of ["c1", "c2", "c3", "c4", "c5"]) emails[k] = "pa-" + k + "@test";
  const users = { admin: { email: emails.admin, uid: userId(emails.admin) }, sup: { email: emails.sup, uid: userId(emails.sup) } };
  const as = async (who) => { await db.exec("reset role;set role authenticated"); await db.query("select set_config('request.jwt.claims',$1,false)", [claims(who.email, who.uid)]); };
  const one = async (q, a) => Object.values((await db.query(q, a)).rows[0])[0];
  const save = (kind, key, data) => one("select commerce_save($1,$2,$3::jsonb)", [kind, key, JSON.stringify(data)]);
  const S = { SHAMPOO: id(1), CREAM: id(2), MAIN: id(10), WD1: id(11), WD2: id(12), WD3: id(13), WH: id(14), WA: id(15) };
  await bootstrap(db, { availability: true });
  for (const e of Object.values(emails)) await seedAccount(db, e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${users.admin.uid}');
   update warehouses set is_main=false where is_main;
   insert into products(id,name,price,cost) values('${S.SHAMPOO}','شامبو الأعشاب',45000,20000),('${S.CREAM}','كريم الترطيب العميق',38000,15000);
   insert into warehouses(id,name,is_main) values('${S.MAIN}','المستودع الرئيسي',true),('${S.WD1}','مستودع سامي',false),('${S.WD2}','مستودع رامي',false),
    ('${S.WD3}','مستودع فادي',false),('${S.WH}','مستودع هادي',false),('${S.WA}','مستودع نور',false);
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(21)}','سامي','0944000001','${emails.c1}','${S.WD1}','${userId(emails.c1)}',0),
    ('${id(22)}','رامي','0944000002','${emails.c2}','${S.WD2}','${userId(emails.c2)}',0),
    ('${id(23)}','فادي','0944000003','${emails.c3}','${S.WD3}','${userId(emails.c3)}',0),
    ('${id(24)}','هادي','0944000004','${emails.c4}','${S.WH}','${userId(emails.c4)}',0),
    ('${id(25)}','نور','0944000005','${emails.c5}','${S.WA}','${userId(emails.c5)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${S.WD1}','${S.SHAMPOO}',4),('${S.WD2}','${S.SHAMPOO}',2),('${S.WD3}','${S.SHAMPOO}',0),
    ('${S.WH}','${S.SHAMPOO}',5),('${S.MAIN}','${S.SHAMPOO}',3),
    ('${S.WD1}','${S.CREAM}',50),('${S.WD2}','${S.CREAM}',50),('${S.WD3}','${S.CREAM}',50),('${S.WH}','${S.CREAM}',50),('${S.WA}','${S.CREAM}',50);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${users.sup.uid}','${id(81)}','${users.admin.uid}','supervisor','سلمى','0911000081');`);
  await as(users.admin);
  const damascus = await save("province", null, { name: "دمشق" }), homs = await save("province", null, { name: "حمص" }), aleppo = await save("province", null, { name: "حلب" });
  await db.exec(`reset role;update warehouses set province_id='${damascus}' where id='${S.MAIN}';
   update commerce_settings set direct_supply_provinces=array['${damascus}'::uuid] where id`);
  await as(users.admin);
  const category = await save("category", null, { name: "العناية بالشعر" });
  await save("limits", null, { min: 5, max: 15 });
  const area = (name, province) => save("area", null, { name, province_id: province, delivery_fee: 7000 });
  const areas = { mazza: await area("المزة", damascus), malki: await area("المالكي", damascus), midan: await area("الميدان", damascus),
    inshaat: await area("الإنشاءات", homs), aziziyeh: await area("العزيزية", aleppo) };
  for (const [cap, a] of [[21, areas.mazza], [22, areas.malki], [23, areas.midan], [24, areas.inshaat], [25, areas.aziziyeh]]) await one("select save_captain_areas($1,$2,$3)", [id(cap), [a], []]);
  await save("team", null, { name: "فريق دمشق", join_code: "TEAMPA2026", supervisor_email: emails.sup, default_margin: 10 });
  for (const p of [S.SHAMPOO, S.CREAM]) await save("product", p, { category_id: category, profit_cap: 20, published: true, description: "منتج طبيعي من NatureCare.", media: [] });
  const team = (await db.query("reset role")) && (await db.query("select id from sales_teams limit 1")).rows[0].id;
  await as(users.admin);
  const prepared = await one("select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)", [id(30), "marketer", "ميرا", "0912345678", damascus, team, null, [], null, null, null, null, null, null]);
  await db.exec("reset role");
  await db.query("insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)", [id(130), prepared.email, { nc_staff_request: id(30), sales_role: "marketer" }]);
  await seedSession(db, id(130));
  users.marketer = { email: prepared.email, uid: id(130) };
  const member = await one("select id from marketer_memberships where auth_user_id=$1", [id(130)]);
  await as(users.sup);
  await one("select commerce_decide_member($1,true)", [member]);
  await db.exec("reset role");
  return { users, S, damascus, homs, aleppo, areas };
}

// One PostgREST call, as the given user, on the real function (its argument types read from the catalogue).
function bridge(db) {
  let queue = Promise.resolve();
  const signature = new Map();
  async function procOf(name, keys) {
    if (!signature.has(name)) {
      const rows = (await db.query(`select p.proretset retset, p.prorettype::regtype::text rt, coalesce(p.proargnames,'{}') names, p.proargmodes::text[] modes,
        p.pronargs nargs, p.pronargdefaults ndefaults, array(select format_type(t,null) from unnest(p.proargtypes::oid[]) t) types
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1`, [name])).rows;
      signature.set(name, rows.map((r) => {
        const inputs = r.modes ? r.names.filter((_, i) => ["i", "b", "v"].includes(r.modes[i])) : r.names.slice(0, r.nargs);
        return { ...r, inputs, required: inputs.slice(0, r.nargs - r.ndefaults) };
      }));
    }
    return signature.get(name).find((p) => keys.every((k) => p.inputs.includes(k)) && p.required.every((k) => keys.includes(k)));
  }
  function argument(key, type) {
    const v = `($1::jsonb->'${key}')`;
    if (type === "jsonb") return v;
    if (type === "json") return v + "::json";
    if (type.endsWith("[]")) return `(select array_agg(x) from jsonb_array_elements_text(${v}) x)::${type}`;
    return `(${v}#>>'{}')::${type}`;
  }
  return (user, name, args) => {
    const run = async () => {
      const keys = Object.keys(args || {});
      const proc = await procOf(name, keys);
      if (!proc) return { status: 404, body: { code: "PGRST202", message: `Could not find the function public.${name}`, details: null, hint: null } };
      const list = keys.map((k) => `${k}=>${argument(k, proc.types[proc.inputs.indexOf(k)])}`).join(",");
      const sql = proc.retset ? `select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) v from public.${name}(${list}) r`
        : proc.rt === "void" ? `select public.${name}(${list}) is null v` : `select to_jsonb(public.${name}(${list})) v`;
      try {
        await db.exec("reset role;set role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,false)", [claims(user.email, user.uid)]);
        const v = (await db.query(sql, keys.length ? [JSON.stringify(args)] : [])).rows[0].v;
        return { status: 200, body: proc.rt === "void" ? null : v };
      } catch (e) {
        return { status: 400, body: { code: e.code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null } };
      } finally { await db.exec("reset role"); }
    };
    const result = queue.then(run, run);
    queue = result.catch(() => {});
    return result;
  };
}

async function window(browser, { user, rpc, origin, viewport, isMobile }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: "ar", isMobile, hasTouch: isMobile });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ sub: user.uid, email: user.email, role: "authenticated", aud: "authenticated", exp, session_id: user.uid })).toString("base64url") + ".s";
  const account = { id: user.uid, aud: "authenticated", role: "authenticated", email: user.email, app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
  await ctx.routeWebSocket(/.*/, (ws) => ws.close());
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin === origin) return r.continue();
    if (u.origin !== SUPABASE) return r.abort();
    const j = (body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*", "content-range": "0-0/0" } });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (u.pathname.startsWith("/auth/v1/token")) return j({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: account });
    if (u.pathname.startsWith("/auth/v1/user")) return j(account);
    if (u.pathname.startsWith("/auth/v1/")) return j({});
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const name = u.pathname.slice("/rest/v1/rpc/".length);
      const args = r.request().method() === "GET" ? Object.fromEntries(u.searchParams) : JSON.parse(r.request().postData() || "{}");
      const { status, body } = await rpc(user, name, args);
      return j(body, status);
    }
    if (u.pathname.startsWith("/rest/v1/")) return j([]);
    if (u.pathname.startsWith("/functions/v1/")) return j({});
    return j({}, 404);
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  return { ctx, page, problems };
}

// The video: the browser's own screencast of whichever window the journey is in, at 15 frames a second, each stretch of
// one window framed on one 1280×860 canvas and joined in order (Playwright's recorder needs its own ffmpeg build).
function recorder(file) {
  const frames = { }, focus = [];
  const ffmpeg = process.env.FFMPEG || ["/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((f) => fs.existsSync(f));
  return {
    async watch(name, page) {
      frames[name] = [];
      const cdp = await page.context().newCDPSession(page);
      cdp.on("Page.screencastFrame", (f) => {
        frames[name].push({ at: Date.now(), data: Buffer.from(f.data, "base64") });
        cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
      });
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, maxWidth: 1280, maxHeight: 860 });
    },
    focus(name) { focus.push({ name, at: Date.now() }); },
    async save() {
      if (!ffmpeg) { console.log("no ffmpeg: the video is skipped (the screenshots stand)"); return null; }
      const { spawnSync } = require("node:child_process");
      const end = Date.now(), parts = [], dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "journey-"));
      focus.forEach((f, i) => {
        const until = focus[i + 1]?.at ?? end, list = frames[f.name];
        const stream = [];
        for (let t = f.at; t < until; t += 1000 / 15) {
          const frame = [...list].reverse().find((x) => x.at <= t) ?? list.find((x) => x.at > t);
          if (frame) stream.push(frame.data);
        }
        if (process.env.JOURNEY_DEBUG) console.log(f.name, Math.round((until - f.at) / 1000) + 's', list.length + ' frames', stream.length + ' out');
        if (!stream.length) return;
        const part = path.join(dir, `part-${String(i).padStart(2, "0")}.webm`);
        const run = spawnSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "15", "-i", "pipe:0",
          "-vf", "scale=1280:860:force_original_aspect_ratio=decrease,pad=1280:860:(ow-iw)/2:(oh-ih)/2:color=0x0E3B2E,format=yuv420p",
          "-c:v", "libvpx", "-b:v", "1500k", "-deadline", "good", part], { input: Buffer.concat(stream), maxBuffer: 1 << 30 });
        if (run.status !== 0) throw Error("ffmpeg: " + run.stderr);
        parts.push(part);
      });
      fs.writeFileSync(path.join(dir, "list.txt"), parts.map((p) => `file '${p}'`).join("\n"));
      const joined = spawnSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-c", "copy", file]);
      if (joined.status !== 0) throw Error("ffmpeg: " + joined.stderr);
      fs.rmSync(dir, { recursive: true, force: true });
      return file;
    },
  };
}

(async () => {
  const { PGlite } = await import(require.resolve("@electric-sql/pglite").replace(/index\.cjs$/, "index.js"));
  const db = new PGlite();
  const world = await scenario(db);
  const rpc = bridge(db);
  fs.mkdirSync(out, { recursive: true });
  const consoleServer = await serve(path.join(root, "dist"), "console.html");
  const appServer = await serve(path.join(root, "apps/marketer/dist"), "index.html");
  const consoleOrigin = "http://127.0.0.1:" + consoleServer.address().port, appOrigin = "http://127.0.0.1:" + appServer.address().port;
  // The browser this machine has (a CI image or the cloud session) when Playwright's own download is missing.
  const binary = process.env.BROWSER_BINARY || ["/opt/pw-browsers/chromium"].find((file) => fs.existsSync(file));
  // Slowed for the eye: each action waits a moment, and each screen stays a little over a second on the video.
  const browser = await chromium.launch({ ...(binary ? { executablePath: binary } : {}), slowMo: Number(process.env.SLOW_MO ?? 300) });
  const steps = [];
  const shot = async (page, name) => { await page.waitForTimeout(1200); await page.screenshot({ path: path.join(out, name + ".png") }); steps.push(name); };
  const phone = await window(browser, { user: world.users.marketer, rpc, origin: appOrigin, viewport: { width: 390, height: 844 }, isMobile: true });
  const admin = await window(browser, { user: world.users.admin, rpc, origin: consoleOrigin, viewport: { width: 1366, height: 860 }, isMobile: false });
  const film = recorder(path.join(out, "product-availability-journey.webm"));
  await film.watch("marketer", phone.page);
  await film.watch("console", admin.page);
  try {
    // 1. The marketer: the product in Aleppo, then «نبّهيني عند التوفّر».
    film.focus("marketer");
    const m = phone.page;
    await m.goto(appOrigin + "/");
    const mobile = m.getByRole("textbox", { name: "رقم الموبايل", exact: true });
    await mobile.waitFor({ timeout: 60000 });
    await mobile.fill("0912345678");
    await m.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await m.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await m.getByRole("button", { name: /الإشعارات/ }).first().waitFor({ timeout: 60000 });
    await shot(m, "01-marketer-home");
    await m.goto(appOrigin + "/?product=" + world.S.SHAMPOO);
    const productArea = m.getByTestId("product-availability");
    await productArea.waitFor({ timeout: 60000 });
    await shot(m, "02-product-label");
    await productArea.getByText("تحقّقي من التوفّر في محافظة…").click();
    await m.getByText("حلب", { exact: true }).last().click();
    await m.getByText("التحقق من التوفّر", { exact: true }).last().click();
    await productArea.getByText("متوفر في المستودع الرئيسي", { exact: false }).first().waitFor({ timeout: 30000 });
    await shot(m, "03-product-aleppo-on-request");
    // The main warehouse's last pieces go to earlier orders: Aleppo has nothing to wait for any more.
    await db.exec(`update stock set qty=0 where warehouse_id='${world.S.MAIN}' and product_id='${world.S.SHAMPOO}'`);
    const place = async (name) => {
      await productArea.getByText("تغيير", { exact: true }).click();
      await m.getByText(name, { exact: true }).last().click();
      await m.getByText("التحقق من التوفّر", { exact: true }).last().click();
    };
    // Homs has its own captain's stock: orderable at once.
    await place("حمص");
    await productArea.getByText("متاح للطلب في حمص", { exact: false }).first().waitFor({ timeout: 30000 });
    await shot(m, "03b-product-homs-immediate");
    await place("حلب");
    await productArea.getByText("لا يُتوقع توفّره قريبًا", { exact: false }).first().waitFor({ timeout: 30000 });
    await shot(m, "04-product-aleppo-unavailable");
    await m.getByTestId("product-notify").click();
    await m.getByTestId("notify-sheet").waitFor();
    await shot(m, "05-notify-sheet");
    await m.getByTestId("notify-save").click();
    await m.getByTestId("notify-done").waitFor({ timeout: 30000 });
    await shot(m, "06-notify-saved");
    await m.getByTestId("notify-done").getByText("تم", { exact: true }).click();

    // 2. The admin: scan, suggestion, demand and the inquiry; approve and save.
    film.focus("console");
    const a = admin.page;
    await a.goto(consoleOrigin + "/console");
    await a.locator('input[type="email"]').fill(world.users.admin.email);
    await a.locator('input[type="password"]').fill("good");
    await a.locator("#login-form button[type=submit], #login-form [type=submit]").first().click();
    await a.locator("#main, main").first().waitFor({ timeout: 60000 });
    await a.goto(consoleOrigin + "/console#catalogue");
    const open = a.locator(`[data-action="avail-open"][data-value="${world.S.SHAMPOO}"]`).first();
    await open.waitFor({ timeout: 60000 });
    await shot(a, "07-console-catalogue");
    await open.click();
    await a.locator("[data-av-form]").waitFor({ timeout: 30000 });
    await a.locator('input[name="av_state"][value="out"]').check({ force: true });
    await a.locator('[data-av-slot="scan"]').getByText("دمشق").first().waitFor({ timeout: 30000 });
    await shot(a, "08-console-scan");
    await a.locator('[data-action="avail-suggest"][data-value="apply"]').click();
    await shot(a, "09-console-suggestion-applied");
    await a.locator('[data-av-slot="demand"]').scrollIntoViewIfNeeded();
    await shot(a, "10-console-demand");
    await a.locator(".av-save").click();
    await a.locator(".av-saved").waitFor({ timeout: 30000 });
    await shot(a, "11-console-saved");
    const decision = (await db.query("select state, label_text from public.product_availability where product_id=$1", [world.S.SHAMPOO])).rows[0];
    assert.equal(decision.state, "provinces");

    // 3. Stock reaches the Aleppo captain's warehouse.
    await db.exec(`insert into stock(warehouse_id,product_id,qty) values('${world.S.WA}','${world.S.SHAMPOO}',6)`);
    const productNotices = async () => (await db.query("select title, body from naturecare_private.marketer_notices where kind='product' and product_id=$1", [world.S.SHAMPOO])).rows;
    // The published decision is the admin's: a manual «متوفر فقط في دمشق وحمص» keeps Aleppo outside until she
    // reviews it, and the changed suggestion alerts the administration.
    assert.equal((await productNotices()).length, 0, "no notice while the manual decision leaves Aleppo out");
    const alert = (await db.query("select title, body from public.notifications where kind='availability_suggestion' order by created_at desc limit 1")).rows[0];
    assert.ok(alert, "the administration is told the suggestion changed");
    await a.reload();
    const reopen = a.locator(`[data-action="avail-open"][data-value="${world.S.SHAMPOO}"]`).first();
    await reopen.waitFor({ timeout: 60000 });
    await reopen.click();
    await a.locator("[data-av-form]").waitFor({ timeout: 30000 });
    await a.locator('[data-action="avail-scan"]').first().click();
    await a.locator('[data-av-slot="scan"]').getByText("حلب").first().waitFor({ timeout: 30000 });
    await shot(a, "12-console-suggestion-changed");
    await a.locator('[data-action="avail-suggest"][data-value="apply"]').click();
    await a.locator(".av-save").click();
    await a.locator(".av-saved").waitFor({ timeout: 30000 });
    await shot(a, "13-console-saved-again");
    const notices = await productNotices();
    assert.equal(notices.length, 1, "one notice for her one watch");

    // 4. The marketer: the notice, and the product orderable in Aleppo.
    film.focus("marketer");
    await m.goto(appOrigin + "/");
    const bell = m.getByRole("button", { name: /الإشعارات/ }).first();
    await bell.waitFor({ timeout: 60000 });
    await shot(m, "14-marketer-bell");
    await bell.click();
    const notice = m.getByText(notices[0].title, { exact: false }).first();
    await notice.waitFor({ timeout: 30000 });
    await shot(m, "15-marketer-notice");
    await notice.click();
    await m.getByTestId("product-availability").getByText("متاح للطلب في حلب", { exact: false }).first().waitFor({ timeout: 30000 });
    await shot(m, "16-product-orderable-aleppo");
    await m.waitForTimeout(1500);
    const recorded = await film.save();
    fs.writeFileSync(path.join(out, "journey.json"), JSON.stringify({ steps, video: recorded && path.basename(recorded), decision, alert, notice: notices[0],
      problems: { marketer: phone.problems, console: admin.problems } }, null, 2) + "\n");
    console.log("product availability journey recorded:", steps.length, "screens in", out);
  } finally {
    await phone.ctx.close(); await admin.ctx.close();
    await browser.close(); consoleServer.close(); appServer.close(); await db.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
