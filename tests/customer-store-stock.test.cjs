const { test } = require("node:test");
const assert = require("node:assert/strict");
const { shop, id } = require("./customer-fixture.cjs");

test("customer store stock | later release, absent from historical production journals", () => {
  const { productionMigrationPlan, sourceMigrationFiles } = require("../scripts/production-ads-plan.cjs");
  const file = sourceMigrationFiles.find(name => name.endsWith("_customer_store_stock.sql"));
  assert.ok(file);
  const previous = productionMigrationPlan(sourceMigrationFiles.filter(name => name !== file));
  const current = productionMigrationPlan(sourceMigrationFiles);
  assert.deepEqual(current.sourceJournal, previous.sourceJournal);
  assert.deepEqual(current.laterConsoleFiles.filter(name => name !== file), previous.laterConsoleFiles);
  assert.equal(current.laterConsoleFiles.filter(name => name === file).length, 1);
  const at = current.laterConsoleFiles.indexOf(file);
  assert.ok(current.laterConsoleFiles.slice(0, at).every(name => name < file));
  assert.ok(current.laterConsoleFiles.slice(at + 1).every(name => name > file));
});

test("customer store stock | paid quantities only, after free pieces, isolated to the active public store", async t => {
  const { c, codes, customer, call } = await shop(t);
  const rose = id(1), oil = id(4);
  const check = async (code = codes.sara, area = c.area) => {
    await c.db.exec("reset role");
    await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
    await c.db.exec("set role anon");
    try { return (await c.db.query("select customer_store_stock($1,$2) r", [code, area])).rows[0].r; }
    finally { await c.db.exec("reset role"); }
  };
  const answer = await check();
  assert.deepEqual(Object.keys(answer).sort(), ["area", "limits", "revision", "status"]);
  assert.equal(answer.status, "ok");
  assert.equal(answer.area, c.area);
  assert.deepEqual(Object.keys(answer.limits), [rose]);
  assert.ok(answer.limits[rose] > 0 && answer.limits[rose] <= 20);
  assert.equal(answer.limits[oil], undefined);
  const signed = await customer("0944500003", "منى");
  assert.deepEqual(await call(signed, "select customer_store_stock($1,$2)", [codes.sara, c.area]), answer);
  assert.deepEqual(await check(codes.sara, id(9999)), {status:"no_coverage"});
  await c.raw("update stock set qty=3 where product_id=$1", [rose]);
  assert.deepEqual((await check()).limits, {[rose]:3});
  await c.call("admin", "select admin_save_offer(null,$1::jsonb)", [JSON.stringify({
    title:"1+1 الورد", kind:"bundle", scope:"products", product_ids:[rose], buy_qty:1, get_qty:1,
    starts_at:new Date(Date.now()-86400000).toISOString(), active:true
  })]);
  assert.deepEqual((await check()).limits, {[rose]:1});
  await c.raw("update stock set qty=1 where product_id=$1", [rose]);
  assert.deepEqual((await check()).limits, {[rose]:0});
  await c.call("Sara", "select showcase_set_status('paused')");
  for (const code of [codes.sara, "ZZZZZ9", "bad"]) await assert.rejects(() => check(code), e => e.code === "55000");
});

test("customer store stock | quantity discount is the same final piece as the customer's server quote", async t => {
  const { c, codes, customer, call } = await shop(t);
  const rose = id(1);
  const signed = await customer("0944500103", "منى");
  await call(signed, "select customer_link($1,false)", [codes.sara]);
  const promo = await c.call("admin", "select admin_save_offer(null,$1::jsonb)", [JSON.stringify({
    title:"الثالثة بنصف السعر", kind:"multibuy", scope:"products", product_ids:[rose],
    buy_qty:2, get_qty:1, discount_value:50, starts_at:new Date(Date.now()-86400000).toISOString(), active:true
  })]);
  const result = await call(signed, "select customer_store_stock($1,$2)", [codes.sara, c.area]);
  const q = await call(signed, "select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)", [
    codes.sara,c.province,c.area,JSON.stringify([{product_id:rose,qty:3}]),"{}"
  ]);
  const {ordinary,reduced} = result.terms[rose].multibuy;
  assert.equal(ordinary*2+reduced,q.items_total);
  assert.ok(reduced > 0 && reduced < ordinary && reduced !== ordinary / 2);
  assert.deepEqual(result.terms[rose].multibuy, {id:promo.id,ordinary,reduced,pieces:Math.floor(result.limits[rose]/3)});
});
