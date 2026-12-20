const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bootstrap, id, claims, userId, seedAccount } = require("./database-fixture.cjs");
const origin = "https://example.supabase.co/storage/v1/object/public/catalogue-media/";
const url = (n) => origin + id(n) + ".jpg";
const original = { v: 1, mode: "original", scale: 100, x: 0, y: 0, tolerance: 20, state: "original" };
const waiting = { ...original, mode: "auto", state: "review" };
const saved = { ...original, mode: "manual", state: "ready", url: origin + id(800) + ".webp" };
const result = { card: id(801) + ".webp", master: id(802) + ".webp", hash: "a".repeat(64), issues: [] };
test("AI covers: migration, service leases, uncertain packaging, manual changes, retries and source integrity", async (t) => {
  const { PGlite } = await import("@electric-sql/pglite"),
    db = new PGlite();
  t.after(() => db.close());
  const first = async (q, a) => Object.values((await db.query(q, a)).rows[0])[0];
  const read = (n) => first("select gallery_cover from product_media where product_id=$1 and position=0", [id(n)]);
  const claim = () => first("select catalogue_cutout_claim()");
  const finish = (job, r = result) =>
    first("select catalogue_cutout_finish($1,$2)", [job.ticket, JSON.stringify(r)]);
  const make = (n) =>
    db.query(
      "insert into public.products(id,name,price,active,app_published,category_id) values($1,$2,100,true,true,$3)",
      [id(n), "Test " + n, id(300)],
    );
  const photo = (n, v = null, p = 0, src = url(n)) =>
    db.query("insert into product_media(product_id,kind,url,gallery_cover,position) values($1,'image',$2,$3,$4)", [
      id(n),
      src,
      v ? JSON.stringify(v) : null,
      p,
    ]);
  await bootstrap(db, {
    beforeMigration: async (file) => {
      if (!file.endsWith("_catalogue_ai_cutouts.sql")) return;
      await db.query("insert into product_categories(id,name) values($1,'Category')", [id(300)]);
      for (let n = 1; n <= 6; n++) await make(n);
      await photo(1);
      await photo(1, null, 1, url(77));
      await photo(2, saved);
      await photo(3, original);
      await photo(4, waiting);
      await photo(5, null, 0, "https://external.example/image.png");
      await photo(6, { ...saved, mode: "auto" });
    },
  });
  assert.equal(await first("select count(*)::int from naturecare_private.catalogue_cutouts"), 2);
  assert.deepEqual(await read(2), saved);
  const check = async (role, fn) => {
    await db.exec("set role " + role);
    try {
      await fn();
    } finally {
      await db.exec("reset role");
    }
  };
  for (const role of ["anon", "authenticated"])
    await check(role, async () => {
      await assert.rejects(claim(), /permission denied/);
      await assert.rejects(finish({ ticket: id(1) }), /permission denied/);
      await assert.rejects(first("select admin_catalogue_cutout($1)", [id(1)]), /permission denied|صلاحية/);
    });
  let a, b;
  await check("service_role", async () => {
    a = await claim();
    b = await claim();
    assert.equal(await claim(), null);
  });
  if (a.source === url(4)) [a, b] = [b, a];
  assert.equal(a.source, url(1));
  assert.equal(b.source, url(4));
  assert.notEqual(a.ticket, b.ticket);
  for (const bad of [
    { master: "other.webp" },
    { issues: null },
    { hash: "x" },
    { card: result.master },
    { issues: ["guess"] },
  ]) {
    await assert.rejects(finish(a, { ...result, ...bad }), /invalid cutout/);
  }
  await check("service_role", async () => {
    assert.equal(await finish(a), "review");
    assert.equal(await finish(a), "stale");
    assert.equal(await finish(b, { ...result, issues: ["detail"] }), "review");
  });
  assert.equal(await read(1), null);
  await make(9);
  await photo(9);
  const fresh = await claim();
  assert.equal(fresh.source, url(9));
  assert.equal(await finish(fresh), "applied");
  assert.deepEqual(await read(9), { ...waiting, state: "ready", url: origin + result.card });
  assert.equal(await claim(), null);
  await make(10);
  await photo(10, waiting);
  assert.equal(await finish(await claim(), { ...result, issues: ["edge"] }), "review");
  assert.deepEqual(await read(10), waiting);
  await db.query("update product_media set gallery_cover=$1 where product_id=$2 and position=0", [
    JSON.stringify({ ...saved, url: origin + result.card }),
    id(1),
  ]);
  assert.equal(await first("select url from product_media where product_id=$1 and position=0", [id(1)]), url(1));
  assert.deepEqual(await read(4), waiting);
  assert.deepEqual(await read(3), original);
  const email = "cutout@example.test";
  await seedAccount(db, email);
  await db.query("insert into admins(email,auth_user_id) values($1,$2)", [email, userId(email)]);
  const admin = async (n, retry = false) => first("select admin_catalogue_cutout($1,$2)", [id(n), retry]);
  await check("authenticated", async () => {
    await db.query("select set_config('request.jwt.claims',$1,false)", [claims(email)]);
    assert.equal((await admin(4)).master, origin + result.master);
    assert.equal((await admin(1)).state, "applied");
    assert.equal(await admin(2), null);
  });
  await make(7);
  await photo(7);
  const old = await claim();
  assert.equal(old.source, url(7));
  await db.query("update product_media set url=$1 where product_id=$2", [url(177), id(7)]);
  assert.equal(await finish(old), "stale");
  const newer = await claim();
  assert.equal(newer.source, url(177));
  await db.query("update product_media set gallery_cover=$1 where product_id=$2 and position=0", [
    JSON.stringify(saved),
    id(7),
  ]);
  assert.equal(await finish(newer), "stale");
  assert.deepEqual(await read(7), saved);
  await make(8);
  // A save may insert thumbnails and a chosen secondary photo before restoring settings.
  await db.exec("begin");
  await photo(8);
  await photo(8, waiting, 1, url(188));
  await db.exec("commit");
  const expired = await claim();
  assert.equal(expired.source, url(188));
  const expire = () =>
    db.query("update naturecare_private.catalogue_cutouts set due=now()-interval '1 hour' where product_id=$1", [
      id(8),
    ]);
  await expire();
  const retry = await claim();
  assert.equal(await finish(expired), "stale");
  assert.equal(await finish(retry, { error: "processing" }), "queued");
  assert.equal(await claim(), null);
  await expire();
  assert.equal(await finish(await claim(), { error: "storage" }), "failed");
  assert.equal(await claim(), null);
  assert.equal((await admin(8, true)).state, "queued");
  assert.equal((await claim()).source, url(188));
  await db.query("delete from product_media where product_id=$1", [id(8)]);
  assert.equal(await admin(8), null);
  assert.equal(await claim(), null);
});
