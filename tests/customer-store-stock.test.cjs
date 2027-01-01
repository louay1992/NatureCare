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

test("customer store stock | a company and seller giving the same SKU draw both gifts from one balance", async t => {
  const { c, codes, customer, call } = await shop(t, undefined, {availability:true});
  const rose = id(1), oil = id(4);
  // A profitable offer that stays active even at one remaining gift.
  await c.raw("update products set price=100000 where id=$1", [rose]);
  await c.raw("update products set price=18181.82 where id=$1", [oil]);
  await c.call("Sara", "select marketer_save_profit($1,$2)", [rose,15000]);
  await c.call("Sara", "select marketer_save_profit($1,$2)", [oil,1000]);
  const open = () => c.call("Sara", "select showcase_open()");
  const draft = await open();
  const own = {id:"rose-gift", product_id:rose, ends_at:null, kind:"gift", buy_qty:2, gift_product_id:oil};
  await c.call("Sara", "select showcase_save($1::jsonb,$2)", [
    JSON.stringify({...draft.draft,offers:[own]}), draft.draft_revision
  ]);
  await c.call("Sara", "select showcase_publish($1)", [(await open()).draft_revision]);
  const signed = await customer("0944500104", "منى");
  await call(signed, "select customer_link($1,false)", [codes.sara]);
  const save = (offer, changes) => c.call("admin", "select admin_save_offer($1,$2::jsonb)", [offer,JSON.stringify({
    title:"ورد وزيت", kind:"gift", scope:"products", product_ids:[rose], gift_product_id:oil,
    buy_qty:2, get_qty:1, starts_at:new Date(Date.now()-86400000).toISOString(), active:true, ...changes
  })]);
  const promo = await save(null, {});
  const stock = qty => c.raw("update stock set qty=$2 where product_id=$1", [oil,qty]);
  const check = () => call(signed, "select customer_store_stock($1,$2)", [codes.sara,c.area]);
  const quote = qty => call(signed, "select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)", [
    codes.sara,c.province,c.area,JSON.stringify([{product_id:rose,qty}]),"{}"
  ]);
  for (const [balance, limit] of [[0,1],[1,1],[2,3],[3,3],[4,5]]) {
    await stock(balance);
    const result = await check();
    assert.equal(result.limits[rose], limit, "shared gift balance " + balance);
    assert.equal(result.terms[rose].gift.pieces, Math.floor(limit / 2));
  }
  await stock(2);
  const q = await quote(2);
  assert.equal(q.status, "ok");
  assert.deepEqual(q.lines.filter(l => l.free).map(l => [l.product_id,l.qty]), [[oil,1],[oil,1]]);
  // The first read reserves nothing. Confirmation rechecks actual inventory.
  await stock(1);
  const rejected = await call(signed, "select customer_submit_order($1,$2,$3::jsonb)", [
    id(810),q.quote.id,JSON.stringify({recipient:{name:"منى",phone:"0944500104"},address:"المزة، شارع الجلاء"})
  ]);
  assert.equal(rejected.status, "unavailable");
  assert.equal(rejected.availability.find(l => l.product_id===oil).short, 1);

  // Apply each threshold and the company cap before adding both free quantities.
  await save(promo.id, {buy_qty:3,get_qty:2,max_per_order:3});
  for (const balance of [1,2,3,4,5,6,7,8]) {
    await stock(balance);
    const need = qty => Math.floor(qty/2) + Math.min(3, 2*Math.floor(qty/3));
    const max = (await check()).limits[rose];
    assert.ok(need(max) <= balance && need(max+1) > balance, "different thresholds, stock " + balance);
  }

  // Two distinct gifts, each with one unit, still cover the first pair.
  const sample = id(5);
  await c.raw(`insert into products(id,name,price,cost,category_id,app_published,published_at)
    select $1,'Mini',10,1,category_id,true,now() from products where id=$2`, [sample,oil]);
  await c.raw("insert into stock(warehouse_id,product_id,qty) values($1,$2,1)", [id(3),sample]);
  await save(promo.id, {gift_product_id:sample});
  await stock(1);
  assert.equal((await check()).limits[rose], 3);
  const gifts = (await quote(2)).lines.filter(l => l.free).map(l => l.product_id);
  assert.deepEqual(gifts.sort(), [oil,sample].sort());
});
