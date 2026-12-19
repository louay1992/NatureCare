const test = require("node:test");
const assert = require("node:assert/strict");
const { company, id } = require("./goals-fixture.cjs");
test("personal pricing validates plans, prices, pins, snapshots, batch identity and undo for both sellers", async (t) => {
  const c = await company("guide");
  t.after(() => c.db.close());
  await c.marketer("m1", id(61), id(71), "Lina", "0933000071", c.teams.A, "sup");
  const read = (who) => c.call(who, "select seller_pricing_workspace()");
  const put = (who, body) => c.call(who, "select seller_commit_pricing($1::jsonb)", [JSON.stringify(body)]);
  await assert.rejects(read("cap1"));
  await assert.rejects(put("cap1", { op: "free", rows: [] }));
  for (const who of ["m1", "sup"]) {
    const catalog = await c.call(
      who,
      who === "sup" ? "select supervisor_storefront_catalog()" : "select commerce_catalog()",
    );
    const [x, y] = catalog.products.map((p) => ({
      id: p.id,
      price: p.price,
      cap: p.max_profit,
      previous: null,
      version: null,
      pinned: false,
    }));
    let d = await read(who);
    assert.deepEqual(d.prefs, {});
    const rules = { guidance: d.guidance.revision, revision: d.book.revision };
    const body = {
      ...rules,
      op: "plan",
      choice: { plan: d.book.percent[1], method: "percent", slot: 1 },
      rounding: 0,
      rows: [x, y].map((r) => ({ ...r, amount: Math.min(Math.round(r.price * 0.12), Math.floor(r.cap)) })),
    };
    for (const bad of [
      { revision: 99 },
      { guidance: 99 },
      { rounding: 13 },
      { rows: Array(2001).fill(x) },
      { rows: [x, x] },
      { choice: { ...body.choice, plan: d.book.percent[0] } },
      { rows: [body.rows[0], { ...body.rows[1], cap: 0 }] },
      { rows: [body.rows[0], { ...body.rows[1], amount: 9999 }] },
    ])
      await assert.rejects(put(who, { ...body, ...bad }));
    assert.deepEqual((await read(who)).prefs, {});
    d = await put(who, body);
    assert.equal(d.count, 2);
    assert.equal(d.prefs[x.id][1], false);
    assert.equal(d.last.slot, 1);
    await assert.rejects(put(who, body));
    const snap = (r) => ({ ...r, previous: d.prefs[r.id][0], pinned: d.prefs[r.id][1], version: d.prefs[r.id][2] });
    const x1 = snap(x);
    d = await put(who, { op: "pin", rows: [x1, snap(y)] });
    assert.equal(d.prefs[x.id][0], x1.previous);
    assert.equal(d.prefs[x.id][1], true);
    await assert.rejects(put(who, { ...rules, op: "direct", rows: [{ ...x1, amount: 0 }] }));
    await assert.rejects(put(who, { ...rules, op: "direct", rows: [{ ...snap(x), amount: 0 }] }));
    const once = { ...rules, op: "direct", rows: [{ ...snap(x), amount: 0, override: true }] };
    d = await put(who, once);
    assert.deepEqual(d.prefs[x.id].slice(0, 2), [0, true]);
    assert.equal(d.prefs[y.id][1], true);
    const ticket = d.undo.ticket;
    await assert.rejects(put(who === "sup" ? "m1" : "sup", { op: "undo", ticket }));
    d = await put(who, { op: "undo", ticket });
    assert.deepEqual(d.prefs[x.id].slice(0, 2), [x1.previous, true]);
    await assert.rejects(put(who, { op: "undo", ticket }));
    d = await put(who, { op: "free", rows: [snap(x), snap(y)] });
    assert.deepEqual(d.prefs[x.id].slice(0, 2), [x1.previous, false]);
    d = await put(who, { op: "undo", ticket: d.undo.ticket });
    assert.equal(d.prefs[y.id][1], true);
    d = await put(who, { op: "remove", rows: [snap(y)] });
    assert.equal(d.prefs[y.id], undefined);
    d = await put(who, { op: "undo", ticket: d.undo.ticket });
    assert.equal(d.prefs[y.id][1], true);
    await c.call(who, "select marketer_save_profit($1,0)", [x.id]);
    await assert.rejects(put(who, { op: "free", rows: [snap(x)] }));
    d = await read(who);
    assert.deepEqual(d.prefs[x.id].slice(0, 2), [0, true]);
    d = await put(who, { op: "free", rows: [snap(x)] });
    await c.call(who, "select marketer_save_profit($1,0)", [x.id]);
    await assert.rejects(put(who, { op: "undo", ticket: d.undo.ticket }));
    d = await read(who);
    const price = Math.min(Math.floor(x.cap), 7),
      rounded = Math.round((x.price + price) / 10) * 10 - x.price;
    d = await put(who, {
      ...body,
      choice: { method: "amount", plan: { name: "خاصة", limits: [x.price], values: [price, 80] } },
      rows: [{ ...snap(x), amount: rounded <= x.cap && rounded >= 0 ? rounded : price }],
      rounding: 10,
    });
    assert.equal(d.last.rounding, 10);
    await c.raw("update naturecare_private.gallery_receipt set written_at=now()-interval '11 minutes'");
    await assert.rejects(put(who, { op: "undo", ticket: d.undo.ticket }));
  }
});

test("the migration protects legacy rows including zero and makes only later inserts editable", async (t) => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  t.after(() => db.close());
  const sql = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "../supabase/migrations/20261219211000_guided_customer_pricing.sql"),
    "utf8",
  );
  const tables = ["marketer_saved_profits", "supervisor_saved_profits"];
  await db.exec("create schema naturecare_private");
  for (const tbl of tables) {
    await db.exec(`create table naturecare_private.${tbl}(amount int);
      insert into naturecare_private.${tbl} values(0),(120);`);
  }
  await db.exec(sql.slice(0, sql.indexOf("create table naturecare_private.gallery_recent")));
  for (const tbl of tables) {
    await db.exec(`insert into naturecare_private.${tbl}(amount) values(150)`);
    const result = await db.query(`select amount,pinned from naturecare_private.${tbl} order by amount`);
    assert.deepEqual(result.rows, [
      { amount: 0, pinned: true },
      { amount: 120, pinned: true },
      { amount: 150, pinned: false },
    ]);
  }
});
