const assert = require("node:assert/strict");
const test = require("node:test");
const { company, id } = require("./goals-fixture.cjs");
const { seedAccount } = require("./database-fixture.cjs");

test("Plus studio • private pilot, immutable editions, checkout parity and availability", async () => {
  const c = await company("studio"),
    { db, call, raw, who } = c;
  try {
    const pilot = await c.marketer("Mira", id(20), id(120), "Mira", "0900000401", c.teams.A, "sup");
    await c.marketer("Rana", id(21), id(121), "Rana", "0900000402", c.teams.A, "sup");
    await raw("insert into public.subscription_owners(user_id) values($1)", [who("admin").uid]);
    c.emails.editor = "studio-editor@test";
    await seedAccount(db, c.emails.editor, who("editor").uid);
    await raw("insert into admins(email,auth_user_id) values($1,$2)", [c.emails.editor, who("editor").uid]);
    const spec = { title: "عناية اليوم", layout: 0, theme: 1, font: 0, phrases: ["لروتينك اليومي"], gallery: true };
    const change = (role, action, key, serial, version, data = spec, members = [pilot]) =>
      call(role, "select admin_design_change($1,$2,$3,$4,$5::jsonb,$6::uuid[])", [
        action,
        key,
        serial,
        version,
        JSON.stringify(data),
        members,
      ]);
    const markers = (role = "Mira") => call(role, "select staff_my_profile()->'refs'");
    const before = await markers(), teammate = await markers("Rana"), supervisor = await markers("sup");
    assert.ok(before?.home && before?.studio && before?.places);
    assert.equal(before.team, c.teams.A);
    assert.equal(await markers("deputy"), null);
    await call("Mira", "select marketer_save_home_layout(array['orders'],27,false)");
    const afterSave = await markers();
    assert.notEqual(afterSave.home, before.home);
    assert.deepEqual(await markers("Rana"), teammate);
    await call("sup", "select marketer_save_home_layout(array['points'],21,true)");
    assert.notEqual((await markers("sup")).home, supervisor.home);
    assert.deepEqual(await markers(), afterSave);
    await assert.rejects(call("Mira", "select * from naturecare_private.reward_places_revision"));
    await assert.rejects(call("Mira", "select * from naturecare_private.design_windows(false)"));
    const list = (role = "Mira") => call(role, "select marketer_design_studio()");
    assert.deepEqual(await list(), []);
    await assert.rejects(change("Mira", "save", null, 0, null));
    await assert.rejects(change("editor", "save", null, 0, null, spec, []), /تجريبية/);
    const key = await change("editor", "save", null, 0, null);
    assert.deepEqual(await list(), []);
    await assert.rejects(change("editor", "publish", key, 1, 1), /مالك/);
    await change("admin", "publish", key, 1, 1);
    const published = await markers();
    assert.notEqual(published.studio, before.studio);
    assert.deepEqual(await markers("Rana"), teammate, "publication to a pilot is invisible outside her audience");
    assert.equal((await list())[0].spec.title, spec.title);
    assert.ok(!JSON.stringify(await list()).includes(pilot));
    assert.deepEqual(await list("Rana"), []);
    await assert.rejects(change("editor", "save", key, 1, null), /تغيّر/);
    await change("editor", "save", key, 2, null, { ...spec, title: "تعديل" });
    assert.equal((await list())[0].revision, 1);
    assert.deepEqual(await markers(), published, "a draft is invisible");
    const areaName = async () => (await call("Mira","select marketer_reward_delivery_context()")).areas[0].name;
    await raw("update delivery_areas set name='Mazza 2' where id=$1",[c.area]);
    assert.notEqual((await markers()).places, published.places);
    assert.equal(await areaName(), "Mazza 2");
    const places = (await markers()).places;
    await raw("update delivery_areas set delivery_fee=7 where id=$1",[c.area]);
    assert.equal((await markers()).places, places, "prices are separate from places");
    const read = (items, offer = null, role = "Mira", fee = null) =>
      call(role, "select marketer_design_quote($1,1,$2::jsonb,$3,$4)", [key, JSON.stringify(items), offer, fee]);
    const rose = (qty = 1) => ({ product_id: id(1), qty, profit: 2 });
    const compare = async (items, offer = null) => {
      const q = await call("Mira", "select commerce_quote_order($1,$2,$3::jsonb)", [c.province, c.area, JSON.stringify(items)]);
      const ad = await read(items, offer);
      assert.equal(ad.goods, q.items_total - (q.discount || 0));
      assert.equal(ad.amount, q.total);
      assert.equal(ad.included_delivery, ad.minimum_delivery);
      assert.equal(ad.minimum_delivery, q.delivery_fee - (q.delivery_discount || 0));
      assert.doesNotMatch(
        JSON.stringify(ad),
        /"(profit|price|cost|admin_price|area|province|profit_cap|delivery_fee|team_id|audience|editor)"/,
      );
      return ad;
    };
    await assert.rejects(read([rose()], null, "Rana"));
    assert.equal((await compare([rose()])).amount, 119);
    await c.as("admin");
    const cheaper = await c.save("area", null, { name: "other", province_id: c.province, delivery_fee: 3 });
    assert.equal((await read([rose()])).minimum_delivery, 7, "an unserved area is not a tariff");
    await call("admin", "select save_captain_areas($1,$2,$3)", [id(2), [cheaper], []]);
    assert.equal((await read([rose()])).minimum_delivery, 3);
    await raw("update delivery_areas set active=false where id=$1", [cheaper]);
    assert.equal((await read([rose()])).minimum_delivery, 7);
    const custom = await read([rose()], null, "Mira", 12);
    assert.deepEqual([custom.goods, custom.minimum_delivery, custom.included_delivery, custom.amount], [112, 7, 12, 124]);
    await assert.rejects(read([rose()], null, "Mira", 6.99), /الأدنى/);
    await assert.rejects(read([rose()], null, "Mira", 7.001), /صالحة/);
    await raw("update delivery_areas set delivery_fee=14 where id=$1", [c.area]);
    await assert.rejects(read([rose()], null, "Mira", 12), /الأدنى/);
    assert.equal((await compare([rose()])).amount, 126);
    await raw("update delivery_areas set delivery_fee=7 where id=$1", [c.area]);
    await assert.rejects(read([{ ...rose(), profit: 22.01 }]));
    const saveOffer = async (data, key = null) =>
      call("admin", "select admin_save_offer($1,$2::jsonb)", [
        key,
        JSON.stringify({
          active: true,
          starts_at: new Date(Date.now() - 86400000).toISOString(),
          ends_at: new Date(Date.now() + 86400000).toISOString(),
          ...data,
        }),
      ]);
    await saveOffer({ title: "توصيل مجاني", kind: "delivery", scope: "products", product_ids: [id(4)] });
    const oil = [{ product_id: id(4), qty: 1, profit: 2 }];
    const gift = await compare(oil);
    assert.equal(gift.free_delivery, true);
    assert.equal(gift.amount, gift.goods);
    await assert.rejects(read(oil, null, "Mira", 7), /مجاني/);
    await raw("update product_offers set active=false where kind='delivery'");
    let offer = null;
    for (const qty of [1, 2]) {
      await saveOffer({ title: "عبوة هدية", kind: "bundle", scope: "products", product_ids: [id(1)], buy_qty: qty, get_qty: 1 }, offer);
      offer = (await call("Mira", "select commerce_catalog()")).products.find((p) => p.id === id(1)).free_offer.id;
      const ad = await compare([rose(qty)], offer);
      assert.equal(ad.amount, 112 * qty + 7);
      assert.equal(
        ad.items.reduce((s, x) => s + x.qty, 0),
        qty + 1,
      );
      assert.ok(ad.expires);
    }
    await raw("update stock set qty=2 where product_id=$1", [id(1)]);
    await assert.rejects(read([rose(2)], offer), /متاحة/);
    await raw("update stock set qty=100 where product_id=$1", [id(1)]);
    await raw("update product_offers set active=false where id=$1", [offer]);
    await assert.rejects(read([rose(2)], offer), /العرض/);
    await saveOffer({
      title: "باقة العناية",
      kind: "combo",
      parts: [
        { product_id: id(1), qty: 1 },
        { product_id: id(4), qty: 2 },
      ],
      bundle_price: 160,
    });
    const combo = (await call("Mira", "select commerce_catalog()")).combos[0];
    const ad = await compare([rose(), { product_id: id(4), qty: 2, profit: 2 }], combo.id);
    assert.equal(ad.amount, 189); // 160 + team margin (16) + three profits (6) + delivery once (7).
    await change("admin", "publish", key, 3, 2);
    await assert.rejects(read([rose()]), /القالب/);
    await change("admin", "publish", key, 4, 1);
    assert.equal((await list())[0].revision, 1);
    await change("admin", "disable", key, 5, 1);
    assert.equal((await markers()).studio, before.studio);
    await assert.rejects(read([rose()]), /القالب/);
    assert.deepEqual(await list(), []);
    assert.equal((await call("admin", "select admin_design_studio()")).campaigns[0].versions.length, 2);
    assert.equal(await c.count("select count(*) n from orders"), 0);
    // This is the first actual checkout, inside the disposable test database only.
    // The advertised 12 was an allowance. The route still charges its real 7.
    await raw("update product_offers set active=false");
    const adjusted = [{ ...rose(), profit: 7 }];
    const actual = await c.place("Mira", id(1199), adjusted);
    const [order] = await raw("select total,delivery_fee from orders where id=$1", [actual]);
    assert.equal(Number(order.total), custom.amount);
    assert.equal(Number(order.delivery_fee), 7);
  } finally {
    await db.close();
  }
});

test("studio library • reviewed audiences, role-bound prices, cover status and rollback", async () => {
  const c = await company("library");
  const { call, raw, who } = c;
  try {
    const member = await c.marketer("Mira", id(20), id(120), "Mira", "0900000401", c.teams.A, "sup");
    await raw("insert into public.subscription_owners(user_id) values($1)", [who("admin").uid]);
    const spec = { title: "مكتبة التصنيفات", layout: 0, theme: 1, font: 0, phrases: [], gallery: true, collection: "library" };
    const change = (action, key, serial, revision, data, members = []) =>
      call("admin", "select admin_design_change($1,$2,$3,$4,$5::jsonb,$6::uuid[])", [
        action,
        key,
        serial,
        revision,
        JSON.stringify(data),
        members,
      ]);
    const approved = (scope) => ({ reviewed_scope: scope, reviewed: true });
    const sellers = () => call("Mira", "select marketer_design_studio()");
    const supervisors = () => call("sup", "select supervisor_design_studio()");
    await assert.rejects(change("save", null, 0, null, { ...spec, scope: "anyone" }), /الجمهور/);
    await assert.rejects(change("save", null, 0, null, { ...spec, scope: "all" }, [member]), /الجمهور/);
    await assert.rejects(change("save", null, 0, null, spec, Array(201).fill(member)), /تجريبية/);
    const key = await change("save", null, 0, null, { ...spec, scope: "all" });
    const packet = JSON.stringify([{ product_id: id(1), qty: 1, profit: 2 }]);
    const quote = (role = "sup", revision = 1) =>
      call(role, "select supervisor_design_quote($1,$2,$3::jsonb)", [key, revision, packet]);
    assert.deepEqual(await supervisors(), []);
    await assert.rejects(change("publish", key, 1, 1, {}), /الجمهور/);
    await assert.rejects(change("publish", key, 1, 1, approved("supervisors")), /الجمهور/);
    await change("publish", key, 1, 1, approved("all"));
    assert.equal((await sellers())[0].spec.collection, "library");
    assert.equal((await supervisors())[0].revision, 1);
    assert.doesNotMatch(JSON.stringify(await sellers()), /scope|members|audience/);
    assert.deepEqual(await call("Mira", "select supervisor_design_studio()"), []);
    assert.deepEqual(await call("sup", "select marketer_design_studio()"), []);
    assert.deepEqual(await call("admin", "select supervisor_design_studio()"), []);
    await assert.rejects(quote("Mira"), /القالب/);
    const regular = await call("sup", "select supervisor_quote_sale($1,$2,$3::jsonb)", [c.province, c.area, packet]);
    const result = await quote();
    assert.equal(result.amount, regular.total);
    assert.doesNotMatch(JSON.stringify(result), /profit|team_id|area_id|supplier|scope/);
    const url = "https://example.supabase.co/storage/v1/object/public/catalogue-media/" + id(800) + ".webp";
    const settings = { v: 1, x: 0, y: 0, scale: 100, tolerance: 20, mode: "auto" };
    await raw(
      "insert into public.product_media(product_id,kind,url,position,gallery_cover) values($1,'image','https://example.org/test.png',0,$2::jsonb)",
      [id(1), JSON.stringify({ ...settings, state: "ready", url })],
    );
    assert.equal((await quote()).items[0].image, url);
    assert.equal((await quote()).items[0].cutout, true);
    await raw("update public.product_media set gallery_cover=$1::jsonb where product_id=$2", [
      JSON.stringify({ ...settings, state: "review" }),
      id(1),
    ]);
    const fallback = await quote();
    assert.equal(fallback.items[0].image, "https://example.org/test.png");
    assert.equal(fallback.items[0].cutout, false);
    await change("save", key, 2, null, { ...spec, scope: "marketers" });
    assert.equal((await supervisors())[0].revision, 1);
    await change("publish", key, 3, 2, approved("marketers"));
    assert.equal((await sellers())[0].revision, 2);
    assert.deepEqual(await supervisors(), []);
    await assert.rejects(quote(), /القالب/);
    await change("save", key, 4, null, { ...spec, scope: "supervisors" });
    await change("publish", key, 5, 3, approved("supervisors"));
    assert.deepEqual(await sellers(), []);
    assert.equal((await supervisors())[0].revision, 3);
    await change("publish", key, 6, 1, approved("all"));
    assert.equal((await supervisors())[0].revision, 1);
    await raw("update public.sales_teams set active=false where id=$1", [c.teams.A]);
    assert.deepEqual(await supervisors(), []);
    assert.deepEqual(await sellers(), []);
    await assert.rejects(quote(), /القالب/);
    await change("disable", key, 7, 1, {});
    assert.deepEqual(await call("supB", "select supervisor_design_studio()"), []);
  } finally {
    await c.db.close();
  }
});
