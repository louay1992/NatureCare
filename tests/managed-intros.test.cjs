const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  bootstrap,
  claims,
  id,
  seedAccount,
  userId,
} = require("./database-fixture.cjs");
const {
  installPeerStorageFixture,
} = require("./captain-peer-storage-fixture.cjs");
test("intro management isolates private uploads, schedules and targets on the real chain", async (t) => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  t.after(() => db.close());
  await bootstrap(db, {
    beforeMigration: async (file) => {
      if (file.endsWith("_peer_delivery_proofs.sql"))
        await installPeerStorageFixture(db);
    },
  });
  const owner = "owner@example.test",
    sales = "0933000111@sales.naturecare.local",
    other = "other@example.test";
  for (const who of [owner, sales, other]) await seedAccount(db, who);
  await db.query("insert into subscription_owners(user_id) values($1)", [
    userId(owner),
  ]);
  await db.exec(`insert into delivery_provinces(id,name) values('${id(701)}','دمشق');
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
  values('${userId(sales)}','${id(901)}','${userId(owner)}','marketer','اختبار','0933000111','${id(701)}')`);
  const one = async (s, v = []) =>
    Object.values((await db.query(s, v)).rows[0] || {})[0];
  const as = async (who, aal = "aal2") => {
    await db.exec("reset role; set role " + (who ? "authenticated" : "anon"));
    await one("select set_config('request.jwt.claims',$1,false)", [
      who ? claims(who, userId(who), { aal }) : "{}",
    ]);
  };
  const call = (op, input = {}) =>
    one("select owner_intros($1,$2::jsonb)", [op, JSON.stringify(input)]);
  const get = (app = "marketer") => one("select intro_manifest($1)", [app]);
  const upload = (h) =>
    one(
      "insert into storage.objects values('app-intros',$1,$2::jsonb) returning name",
      [h + ".mp4", '{"mimetype":"video/mp4","size":5000}'],
    );
  const files = () =>
    one(
      "select count(*)::int from storage.objects where bucket_id='app-intros'",
    );
  const hash = "a".repeat(64),
    next = "b".repeat(64);
  await as(other);
  await assert.rejects(call("read"));
  await assert.rejects(upload(hash));
  await as(owner, "aal1");
  await assert.rejects(call("read"));
  await assert.rejects(upload(hash));
  await as(owner);
  for (const digest of [hash, next]) {
    const file = {
      revision: 0,
      bytes: 5000,
      duration: 6800,
      digest,
      title: "الفجر",
    };
    await assert.rejects(call("register", file));
    await upload(digest);
    await call("register", file);
  }
  const cfg = {
    slot: "base",
    apps: ["marketer", "supervisor"],
    digest: hash,
    revision: 0,
    frequency: "daily",
    sound: true,
    skippable: true,
  };
  await as();
  assert.equal(await files(), 0);
  assert.deepEqual(await get(), {});
  await as(owner);
  await call("set", cfg);
  await assert.rejects(call("off", cfg), /intro_conflict/);
  await assert.rejects(call("set", { ...cfg, revision: 1, apps: ["x"] }));
  await as();
  assert.equal((await get()).digest, hash);
  assert.equal((await get("supervisor")).digest, hash);
  assert.deepEqual(await get("captain"), {});
  assert.equal(await files(), 1);
  await as(owner);
  await call("set", {
    ...cfg,
    revision: 1,
    slot: "trial",
    digest: next,
    apps: ["marketer"],
    phone: "0933000111",
  });
  await as(sales);
  assert.equal((await get()).digest, next);
  assert.equal(await files(), 2);
  await as(other);
  assert.equal((await get()).digest, hash);
  assert.equal(await files(), 1);
  await one("select intro_count('marketer',$1,$2,'download')", [hash, id(77)]);
  await one("select intro_count('marketer',$1,$2,'completed')", [next, id(77)]);
  await as(owner);
  const s = await call("read");
  assert.equal(s.metrics.length, 1);
  assert.equal(s.metrics[0].devices, 1);
  await call("set", {
    ...cfg,
    revision: 2,
    slot: "season",
    apps: ["supervisor"],
    digest: next,
    start: "2001-01-01T10:00",
    end: "2099-01-01T10:00",
  });
  assert.equal((await get("supervisor")).digest, next);
  await call("set", {
    ...cfg,
    revision: 3,
    slot: "season",
    apps: ["supervisor"],
    digest: next,
    start: "2001-01-01T10:00",
    end: "2002-01-01T10:00",
  });
  assert.equal((await get("supervisor")).digest, hash);
  await call("off", { ...cfg, apps: ["marketer"], revision: 4 });
  await as(sales);
  assert.deepEqual(await get(), {});
  assert.equal((await get("supervisor")).digest, hash);
  await as(owner);
  await call("undo", { ...cfg, apps: ["marketer"], revision: 5 });
  assert.equal((await get()).digest, hash);
  assert.equal((await get("supervisor")).digest, hash);
  await call("set", {
    ...cfg,
    apps: ["captain"],
    digest: next,
    revision: 6,
    frequency: "film",
  });
  assert.equal((await get("captain")).digest, next);
  assert.equal((await get("marketer")).digest, hash);
  await call("off", { ...cfg, apps: ["captain"], revision: 7 });
  assert.deepEqual(await get("captain"), {});
});
