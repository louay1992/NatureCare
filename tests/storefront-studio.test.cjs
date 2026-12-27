const { test } = require("node:test");
const assert = require("node:assert/strict");
const { company, id } = require("./goals-fixture.cjs");

test("studio uses the seller revision, validates destinations, and only exposes a published store", async (t) => {
  const c = await company("studio");
  t.after(() => c.db.close());
  await c.marketer("Mira", id(20), id(120), "Mira", "0900000401", c.teams.A, "sup");
  const mine = (sql, args) => c.call("Mira", sql, args);
  const rose = id(1),
    oil = id(4);
  await mine("select marketer_save_profit($1,20)", [rose]);
  await mine("select marketer_save_profit($1,5)", [oil]);
  const first = await mine("select showcase_open()");
  const save = (s, studio) => mine("select showcase_save($1::jsonb,$2)", [JSON.stringify({ ...s.draft, studio }), s.draft_revision]);
  const guest = async () => {
    await c.db.exec("reset role;set role anon");
    try {
      return (await c.db.query("select customer_store_light($1) r", [first.store.code])).rows[0].r;
    } finally {
      await c.db.exec("reset role");
    }
  };
  const ad = { id: "summer", type: "product", dest: rose, title: "ورد", image: "oil", profit: 9000, url: "test" };
  const layout = {
    ads: [ad, { ...ad, id: "later", start: "2099-01-02T03:04" }, { ...ad, id: "off", hide: true }],
    cats: [],
    sections: ["offers", "ads", "cats", "collections", "routines", "picks", "fresh"]
      .map((id) => ({ id, title: id, style: "grid" }))
      .concat([{ id: "two", title: "مجموعة", style: "rail", products: [rose, oil] }]),
    hidden: ["collections:h"],
  };
  first.draft.collections = [{ id: "h", name: "مخفية", product_ids: [rose] }];
  await assert.rejects(save(first, { ...layout, ads: [{ ...ad, dest: id(9000) }] }), /وجهة/);
  await assert.rejects(save(first, { ...layout, ads: [{ ...ad, image: "upload", path: id(100) + "/cover-0123456789ab.jpg" }] }), /الإعلان/);
  const saved = await save(first, layout);
  assert.equal(saved.draft.studio.ads[0].profit, undefined);
  assert.equal(saved.draft.studio.ads[0].url, undefined);
  await assert.rejects(save(first, layout), /جهاز آخر/);
  assert.equal((await guest()).status, "not_found");
  const { state } = await mine("select showcase_publish($1)", [saved.draft_revision]);
  const g = await guest();
  const store = g.store?.studio ? g.store : g;
  assert.deepEqual(
    store.studio.ads.map((a) => a.id),
    ["summer"],
  );
  assert.deepEqual(store.studio.sections.at(-1).products, [rose, oil]);
  assert.deepEqual(store.collections, []);
  const legacy = await save(state, undefined);
  assert.deepEqual(legacy.draft.studio, state.draft.studio);
  const newer = await save(legacy, { ...layout, ads: [] });
  assert.ok(newer.changes.arrangement);
  assert.deepEqual(await guest(), g);
  await mine("select marketer_save_profit($1,0)", [rose]);
  const after = await guest();
  assert.equal((after.store?.studio ?? after.studio).ads.length, 0);
  const sup = await c.call("sup", "select showcase_open()");
  assert.equal(sup.draft.studio, undefined);
  const result = await c.call("sup", "select showcase_save($1::jsonb,$2)", [
    JSON.stringify({ ...sup.draft, studio: layout }),
    sup.draft_revision,
  ]);
  assert.equal(result.draft.studio.sections[0].id, "offers");
});
