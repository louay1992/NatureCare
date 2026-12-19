// Isolated manual load check: node tests/catalogue-scale.cjs. No network or production data.
const { PGlite } = require("@electric-sql/pglite");
const { bootstrap, id, claims, seedAccount, userId } = require("./database-fixture.cjs");
const assert = require("node:assert/strict");
const db = new PGlite();
const q = async (s, a) => (await db.query(s, a)).rows;
const val = async (s, a) => Object.values((await q(s, a))[0])[0];
const exec = (s) => db.exec(s);
(async () => {
  let mig;
  try {
    await bootstrap(db, { availability: true, beforeMigration: (f) => (mig = f) });
  } catch (e) {
    console.log(mig);
    throw e;
  }
  console.log("migrated", mig);
  const email = "load-test@example.test";
  await seedAccount(db, email);
  await exec(`insert into admins(email,auth_user_id) values('${email}','${userId(email)}');
   update warehouses set is_main=false where is_main;
   insert into warehouses(id,name,is_main) values('${id(10)}','Main',true);
   insert into captains(id,name,phone,email,warehouse_id,delivery_fee) values('${id(21)}','Captain','0944000001','cap@example.test','${id(10)}',0)`);
  await db.query("select set_config('request.jwt.claims',$1,false)", [claims(email)]);
  const save = (kind, data) => val("select commerce_save($1,null,$2::jsonb)", [kind, JSON.stringify(data)]);
  let region = await save("province", { name: "R1" }),
    cat = await save("category", { name: "Care" });
  let areas = [];
  for (let i = 1; i <= 3; i++)
    areas.push(await save("area", { name: "Area " + i, province_id: region, delivery_fee: 7 }));
  for (let i = 1; i <= 2; i++) {
    await db.query("insert into warehouses(id,name) values($1,$2)", [id(10 + i), "Warehouse " + i]);
    await db.query("insert into captains(id,name,phone,email,warehouse_id,delivery_fee) values($1,$2,$3,$4,$5,0)", [
      id(21 + i),
      "Captain " + i,
      "094400000" + (i + 1),
      "cap" + i + "@example.test",
      id(10 + i),
    ]);
  }
  for (let i = 0; i < 3; i++) await val("select save_captain_areas($1,$2,$3)", [id(21 + i), [areas[i]], []]);
  await exec(`insert into products(name,price,cost,category_id,active,app_published,marketer_profit_cap,summary) select 'Item '||s,100,40,'${cat}',true,true,20,repeat('وصف تجريبي ',10) from generate_series(1,5200)s;
insert into stock(warehouse_id,product_id,qty) select w.id,p.id,3 from products p cross join warehouses w where w.id in ('${id(10)}','${id(11)}','${id(12)}');
insert into product_media(product_id,kind,role,url,position)
select id,'image','card','https://img.example/'||id||'.webp',0 from products;
insert into product_relations(product_id,related_id,kind,position)
select id,other,'alternative',0 from (select id,lead(id) over(order by id) other from products) links where other is not null;
analyze;`);
  console.log(await q("select count(*) served from naturecare_private.served_areas()"));

  const { seedSession } = require("./database-fixture.cjs");
  const emails = { admin: email, sup: "ss@test" };
  const managed = {};
  const one = val;
  const province = region;
  const who = (role) => managed[role] || { email: emails[role], uid: userId(emails[role]) };
  const as = async (role) => {
    const w = who(role);
    await db.exec("reset role;set role authenticated");
    await db.query("select set_config('request.jwt.claims',$1,false)", [claims(w.email, w.uid)]);
  };
  await seedAccount(db, emails.sup);
  await exec(
    `insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${userId(emails.sup)}','${id(81)}','${userId(email)}','supervisor','Sup','0911000081');`,
  );
  await as("admin");
  await save("limits", { min: 5, max: 15 });
  const team = await save("team", {
    name: "Team",
    join_code: "RANKTEAM26",
    supervisor_email: emails.sup,
    default_margin: 10,
  });
  const prepared = await one("select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)", [
    id(20),
    "marketer",
    "Mira",
    "0900000301",
    province,
    team,
    null,
    [],
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  await db.exec("reset role");
  await db.query("insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)", [
    id(120),
    prepared.email,
    { nc_staff_request: id(20), sales_role: "marketer" },
  ]);
  await seedSession(db, id(120));
  managed.marketer = { email: prepared.email, uid: id(120) };
  const member = await one("select id from marketer_memberships where auth_user_id=$1", [id(120)]);
  await as("sup");
  await one("select commerce_decide_member($1,true)", [member]);
  await exec("reset role");

  assert.equal(await val("select count(distinct warehouse_id)::int from naturecare_private.served_areas()"), 3);
  const size = 5200;
  let published;
  for (const [fn, role] of [
    ["marketer_availability_catalogue", "marketer"],
    ["admin_availability_overview", "admin"],
    ["commerce_catalog", "marketer"],
    ["admin_catalogue", "admin"],
  ]) {
    await as(role);
    const started = performance.now();
    const res = await val("select " + fn + "()");
    const data = res.products || res;
    console.log(
      fn,
      Math.round(performance.now() - started) + " ms",
      Object.keys(data).length,
      Buffer.byteLength(JSON.stringify(res)) + " bytes",
    );
    assert.equal(Object.keys(data).length, size);
    if (Array.isArray(data)) {
      assert.equal(data.filter((p) => p.fresh).length, 20);
      assert.equal(new Set(data.map((p) => p.id)).size, size);
      if (role === "marketer") {
        assert.equal(data.filter((p) => p.media.length).length, size);
        assert.equal(data.filter((p) => p.alternatives.length).length, size - 1);
      }
    } else {
      assert.ok(Object.values(data).every((p) => p.state === "available"));
      if (role === "marketer") published = data;
      else
        for (const [key, { demand, ...label }] of Object.entries(data)) {
          assert.ok(demand);
          assert.deepEqual(label, published[key]);
        }
    }
  }
  await exec("reset role");
  // Alternate full, partial and zero stock. Compare with the real per-SKU
  // rule, independently of the bulk grouping and of the administration.
  await exec(`with sample as (select id, row_number() over(order by id)%3 cohort from products)
    update stock s set qty=0 from sample p where p.id=s.product_id
    and (p.cohort=2 or (p.cohort=1 and s.warehouse_id='${id(11)}'))`);
  const sample = await q(
    "select id,naturecare_private.availability_label(id) label from (select id from products order by id limit 24) p",
  );
  assert.deepEqual(new Set(sample.map((p) => p.label.state)), new Set(["provinces", "out", "available"]));
  await as("marketer");
  const started = performance.now();
  const mixed = (await val("select marketer_availability_catalogue()")).products;
  console.log("Mixed coverage", Math.round(performance.now() - started), "ms", Object.keys(mixed).length);
  assert.equal(Object.keys(mixed).length, size);
  for (const p of sample) assert.deepEqual(mixed[p.id], p.label);
  console.log("Full and partial coverage verified.");
})()
  .catch((error) => {
    console.error(error.message, error.where || "", error.stack?.slice(0, 320));
    process.exitCode = 1;
  })
  .finally(() => db.close());
