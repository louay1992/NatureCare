const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  bootstrap,
  id,
  claims,
  seedAccount,
  seedSession,
  userId,
} = require("./database-fixture.cjs");

test("Express delivery contracts", async () => {
  const { PGlite } = await import("@electric-sql/pglite"),
    db = new PGlite();
  const emails = {
    admin: "dp-admin@test",
    sup: "dp-sup@test",
    cap1: "dp-cap1@test",
    cap2: "dp-cap2@test",
  };
  const managed = {};
  const who = (role) =>
    managed[role] || { email: emails[role], uid: userId(emails[role]) };
  const as = async (role) => {
    const w = who(role);
    await db.exec("reset role;set role authenticated");
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      claims(w.email, w.uid),
    ]);
  };
  const one = async (q, a) => Object.values((await db.query(q, a)).rows[0])[0];
  const raw = async (q, a) => {
    await db.exec("reset role");
    return (await db.query(q, a)).rows;
  };
  const save = (kind, key, data) =>
    one("select commerce_save($1,$2,$3::jsonb)", [
      kind,
      key,
      JSON.stringify(data),
    ]);
  const customer = {
    name: "Adel",
    phone: "0933111111",
    address: "Mazza street 1",
    note: "",
  };
  const door = {
    street: "Mazza, Villat street",
    building: "12",
    floor: "3",
    apartment: "5",
    landmark: "near the bakery",
  };
  let province, area, area2;
  const items = [{ product_id: id(1), qty: 2, profit: 10 }];
  const quote = async (options, where = area, list = items) => {
    await as("Mira");
    return one("select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)", [
      province,
      where,
      JSON.stringify(list),
      JSON.stringify(options),
    ]);
  };
  const order = async (o) =>
    (await raw("select * from orders where id=$1", [o]))[0];
  const deliver = async (o, role = "cap1") => {
    await as(role);
    await one("select set_order_status($1,$2,null)", [o, "in_delivery"]);
    await as(role);
    await one(
      "select captain_deliver_order($1,(select content_revision from orders where id=$1),null)",
      [o],
    );
  };
  try {
    await bootstrap(db);
    for (const e of Object.values(emails)) await seedAccount(db, e);
    await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Rami','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100),('${id(5)}','${id(1)}',100);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
    await as("admin");
    province = await save("province", null, { name: "Damascus" });
    const category = await save("category", null, { name: "Care" });
    await save("limits", null, { min: 5, max: 15 });
    area = await save("area", null, {
      name: "Mazza",
      province_id: province,
      delivery_fee: 7,
    });
    area2 = await save("area", null, {
      name: "Dummar",
      province_id: province,
      delivery_fee: 9,
    });
    await one("select save_captain_areas($1,$2,$3)", [id(2), [area], []]);
    await one("select save_captain_areas($1,$2,$3)", [id(6), [area2], []]);
    const team = await save("team", null, {
      name: "Team A",
      join_code: "TEAMA2026",
      supervisor_email: emails.sup,
      default_margin: 10,
    });
    await save("product", id(1), {
      category_id: category,
      profit_cap: 20,
      published: true,
      description: "x",
      media: [
        { kind: "image", url: "https://images.example/rose.png", role: "card" },
      ],
    });
    for (const [n, name, phone, uid] of [
      [20, "Mira", "0900000201", 120],
      [21, "Huda", "0900000202", 121],
    ]) {
      await as("admin");
      const prepared = await one(
        "select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
        [
          id(n),
          "marketer",
          name,
          phone,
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
        ],
      );
      await db.exec("reset role");
      await db.query(
        "insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)",
        [
          id(uid),
          prepared.email,
          { nc_staff_request: id(n), sales_role: "marketer" },
        ],
      );
      await seedSession(db, id(uid));
      managed[name] = { email: prepared.email, uid: id(uid) };
      const m = await one(
        "select id from marketer_memberships where auth_user_id=$1",
        [id(uid)],
      );
      await as("sup");
      await one("select commerce_decide_member($1,true)", [m]);
    }

    await as("admin");
    const admin = (action, data) =>
      one("select express_admin($1,$2)", [action, data]);
    const setup = {
      area,
      enabled: true,
      starts: 0,
      closes: 1440,
      duration: 3,
      travel: 1,
      reply: 1,
      depart: 2,
      customer_wait: 1,
      backups: [id(6)],
    };
    // Isolate time of day in this disposable database, including runs near midnight.
    await raw(
      "create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$",
    );
    await raw("update commerce_settings set availability_gate=true");
    await as("admin");
    await admin("save", setup);
    const captain = (action, data = {}) =>
      one("select express_captain($1,$2)", [action, data]);
    await as("cap1");
    await assert.rejects(admin("read", {}), /الإدارة/);
    await assert.rejects(
      captain("shift", { areas: [area2], minutes: 60 }),
      /المناطق/,
    );
    await captain("shift", { areas: [area], minutes: 60 });
    await as("Mira");
    const policy = (await one("select express_areas()"))[area];
    assert.ok(policy.available);
    assert.equal((await one("select express_areas()"))[area2], undefined);
    await as("admin");
    await admin("pause", {});
    assert.equal((await one("select express_areas()"))[area].available, false);
    await admin("resume", {});
    await as("sup");
    const sq = await one("select supervisor_quote_sale($1,$2,$3)", [
      province,
      area,
      items,
    ]);
    const supervisorSale = await one(
      "select express_submit($1,$2,$3,$4,$5,$6,$7,true,$8)",
      [
        id(608),
        sq.revision,
        province,
        area,
        { ...customer, phone: "0933110608" },
        items,
        {
          payer: "profit",
          extra: 7,
          total: sq.total,
          method: "seller",
          updated: policy.updated,
        },
        {},
      ],
    );
    await as("cap1");
    await raw(
      "update naturecare_private.express_contract set required=true where id=$1",
      [supervisorSale],
    );
    await as("cap1");
    await captain("accept", { order: supervisorSale });
    await deliver(supervisorSale);
    assert.equal(
      +(
        await raw(
          "select amount from naturecare_private.ledger_entries where order_id=$1 and role='supervisor_sale'",
          [supervisorSale],
        )
      )[0].amount,
      13,
    );
    const create = async (n, payer = "profit", extra = 7, options = {}) => {
      const q = await quote(options);
      const service = {
        payer,
        extra,
        method: "seller",
        updated: policy.updated,
        total: q.total + (payer === "customer" ? extra : 0),
      };
      return one("select express_submit($1,$2,$3,$4,$5,$6,$7,false,$8)", [
        id(n),
        q.revision,
        province,
        area,
        { ...customer, phone: "0933" + String(n).padStart(6, "0") },
        items,
        service,
        options,
      ]);
    };
    const x = await create(601);
    assert.equal(x, await create(601));
    assert.equal(+(await order(x)).delivery_fee, 14);
    await as("cap1");
    await assert.rejects(
      one("select set_order_status($1,'in_delivery',null)", [x]),
      /يُقبل/,
    );
    await captain("accept", { order: x });
    await deliver(x);
    assert.equal(
      +(await order(x)).owed_amount,
      (await order(x)).items_total - 7,
    );
    assert.equal(
      (
        await raw(
          "select amount from naturecare_private.ledger_entries where order_id=$1 and role='marketer'",
          [x],
        )
      )[0].amount,
      "13.00",
    );
    const track = (
      token,
      action = "read",
      revision = 1,
      rating = null,
      review = null,
    ) =>
      one("select express_track($1,$2,$3,$4,$5)", [
        token,
        action,
        revision,
        rating,
        review,
      ]);
    const approve = async (token, revision = 1) =>
      track(token, "confirmed", revision, null, {
        shown: (await track(token)).amount,
        products_confirmed: true,
        amount_confirmed: true,
      });
    const token = async (oid) =>
      (
        await raw(
          "select token from naturecare_private.express_contract where id=$1",
          [oid],
        )
      )[0].token;
    const link = await token(x);
    await db.exec("set role anon");
    assert.equal(
      (await track(link, "rate", 1, { captain: 4, products: 5, seller: 4 }))
        .rated,
      true,
    );
    await assert.rejects(
      track(link, "rate", 1, { captain: 5, products: 5, seller: 5 }),
      /تغيّرت/,
    );
    await assert.rejects(
      one("select express_worker('next')"),
      /permission denied/,
    );
    const item = (
      await raw("select id from order_items where order_id=$1", [x])
    )[0];
    for (const [iteration, expected] of [
      [1, 3],
      [2, 0],
    ]) {
      await as("admin");
      const ctx = await one("select order_return_context($1)", [x]);
      const receipt = await one(
        "select order_return_submit($1,$2,$3,$4,$5,true)",
        [
          id(610 + iteration),
          x,
          ctx.revision,
          [{ item_id: item.id, qty: 1 }],
          "إرجاع قطعة من الطلب",
        ],
      );
      assert.equal(receipt.all_returned, iteration === 2);
      await as("Mira");
      assert.equal(
        (await one("select express_my_order($1)", [x])).profit,
        expected,
      );
      await as("Huda");
      assert.equal(await one("select express_my_order($1)", [x]), null);
    }
    const replies = (captain = false) =>
      one("select express_replies($1)", [captain]);
    const linkFor = (id, mode, rev = 1, consent = false) =>
      one("select express_order_link($1,$2,$3,$4)", [id, rev, mode, consent]);
    const watch = (t) => one("select express_watch($1)", [t]);
    const y = await create(602, "customer");
    await assert.rejects(create(603, "customer"), /كابتن جاهز/);
    const ty = await token(y);
    await as("cap2");
    await assert.rejects(linkFor(y, "whatsapp", 1, true), /متاح/);
    await assert.rejects(linkFor(y, "captain"), /متاح/);
    assert.ok(!(await replies(true))[y]);
    await as("Mira");
    const sy = (await linkFor(y, "seller")).ticket;
    await assert.rejects(linkFor(y, "seller_whatsapp"), /موافقة/);
    await assert.rejects(linkFor(y, "seller_whatsapp", 2, true), /تغيّر/);
    const sellerDraft = await linkFor(y, "seller_whatsapp", 1, true);
    const receipt = await one("select express_my_order($1)", [y]);
    assert.ok(
      sellerDraft.message.includes("تم إنشاء طلبك رقم " + receipt.number),
    );
    assert.match(sellerDraft.message, /إجمالي الفاتورة.*شامل التوصيل/);
    assert.match(sellerDraft.message, /التأكيد اختياري/);
    assert.doesNotMatch(sellerDraft.message, /كابتن|ربح|أجرة|فرق|×/);
    assert.deepEqual(sellerDraft, await linkFor(y, "seller_whatsapp", 1, true));
    const fromSeller = sellerDraft.message.split("#")[1];
    assert.equal(sellerDraft.phone, "963933000602");
    assert.ok(!JSON.stringify(receipt).includes(fromSeller));
    assert.equal(receipt.response.can_share, true);
    await assert.rejects(linkFor(y, "whatsapp", 1, true), /متاح/);
    assert.equal((await replies())[y].first_opened, null);
    await as("Huda");
    assert.ok(!(await replies())[y]);
    await assert.rejects(linkFor(y, "seller"), /متاح/);
    await assert.rejects(linkFor(y, "seller_whatsapp", 1, true), /متاح/);
    await as("cap1");
    await assert.rejects(linkFor(y, "seller_whatsapp", 1, true), /متاح/);
    const cy = (await linkFor(y, "captain")).ticket;
    assert.notEqual(sy, cy);
    assert.ok((await replies(true))[y].can_share);
    await assert.rejects(linkFor(y, "whatsapp", 1), /موافقة/);
    await assert.rejects(linkFor(y, "whatsapp", 2, true), /تغيّر/);
    await assert.rejects(linkFor(y, "whatsapp", 1, true), /سبقت متابعة/);
    const draft = await one(
      "select express_order_link($1,1,'whatsapp',true,'بناء على طلب الزبون')",
      [y],
    );
    assert.deepEqual(await linkFor(y, "whatsapp", 1, true), draft);
    assert.equal(draft.phone, "963933000602");
    assert.match(draft.message, /إجمالي الفاتورة.*شامل التوصيل/);
    assert.doesNotMatch(draft.message, /ربح|أجرة|فرق|×/);
    const viaWa = draft.message.split("https://order.nature-care.net/#")[1];
    assert.match(viaWa, /^[a-f0-9-]{36}$/);
    assert.notEqual(viaWa, ty);
    assert.notEqual(fromSeller, viaWa);
    assert.notEqual(fromSeller, ty);
    assert.equal((await track(fromSeller)).amount, receipt.total);
    assert.ok(!JSON.stringify(await replies(true)).includes(viaWa));
    await db.exec("set role anon");
    await assert.rejects(linkFor(y, "whatsapp", 1, true), /permission denied/);
    await assert.rejects(replies(true), /permission denied/);
    for (const ticket of [sy, cy]) {
      const view = await watch(ticket);
      assert.equal(view.readonly, true);
      assert.equal(view.first_opened, null);
      assert.equal(view.products[0].name, "Rose");
      for (const field of [
        "token",
        "share_token",
        "seller_token",
        "seller",
        "phone",
        "captain",
        "consent",
        "profit",
        "dispute",
      ])
        assert.ok(!(field in view));
      for (const action of [
        "read",
        "opened",
        "unknown",
        "confirmed",
        "dispute",
        "rate",
      ])
        await assert.rejects(track(ticket, action), /الرابط/);
    }
    await assert.rejects(watch(viaWa), /المتابعة/);
    assert.equal((await track(viaWa)).amount, (await track(ty)).amount);
    assert.equal((await watch(cy)).first_opened, null);
    await track(fromSeller, "opened");
    const opened = await watch(sy);
    assert.ok(opened.first_opened && opened.last_opened);
    assert.equal(opened.approval, "pending");
    assert.equal((await watch(cy)).first_opened, opened.first_opened);
    await db.exec("set role anon");
    assert.equal((await track(ty)).approval, "pending");
    await assert.rejects(track(ty, "confirmed", 2), /تغير/);
    const data = await track(ty);
    assert.equal(data.products.length, 1);
    assert.equal(data.products[0].name, "Rose");
    assert.equal(data.products[0].qty, 2);
    assert.equal(data.products[0].image, "https://images.example/rose.png");
    assert.deepEqual(Object.keys(data.products[0]).sort(), [
      "gift",
      "image",
      "line",
      "name",
      "qty",
      "thumb",
    ]);
    await assert.rejects(track(ty, "confirmed"), /راجع/);
    for (const partial of [
      { products_confirmed: true },
      { amount_confirmed: true },
      { amount_confirmed: true, products_confirmed: "true" },
    ]) {
      await assert.rejects(
        track(ty, "confirmed", 1, null, { shown: data.amount, ...partial }),
        /معاً/,
      );
    }
    await assert.rejects(
      track(ty, "confirmed", 1, null, {
        shown: data.amount + 1,
        products_confirmed: true,
        amount_confirmed: true,
      }),
      /راجع/,
    );
    const view = await approve(viaWa);
    assert.equal((await watch(sy)).approval, "confirmed");
    assert.equal((await watch(cy)).approval, "confirmed");
    await as("cap1");
    assert.equal((await replies(true))[y].approval, "confirmed");
    await assert.rejects(linkFor(y, "whatsapp", 1, true), /الحالة/);
    await as("Mira");
    assert.equal((await replies())[y].approval, "confirmed");
    assert.equal(view.approval, "confirmed");
    assert.equal(view.amount, +(await order(y)).total);
    assert.ok(!("payer" in view) && !("profit" in view));
    await as("cap2");
    await captain("shift", { areas: [area], minutes: 60 });
    await as("cap1");
    await captain("decline", { order: y });
    assert.equal((await order(y)).captain_id, id(6));
    await db.exec("set role anon");
    await assert.rejects(track(viaWa), /الرابط/);
    assert.equal((await track(fromSeller)).approval, "confirmed");
    await assert.rejects(watch(cy), /المتابعة/);
    assert.equal((await watch(sy)).approval, "confirmed");
    await as("cap1");
    await assert.rejects(captain("accept", { order: y }), /إسناد/);
    await as("cap2");
    await captain("accept", { order: y });
    await one("select set_order_status($1,'in_delivery',null)", [y]);
    await captain("arrive", { order: y });
    const old = await order(y);
    assert.equal(
      +(
        await raw(
          "select extract(epoch from (due-departed)) secs from naturecare_private.express_contract where id=$1",
          [y],
        )
      )[0].secs,
      60,
    );
    await raw(
      "update naturecare_private.express_contract set due=now()-interval '1 minute' where id=$1",
      [y],
    );
    await as("cap2");
    await assert.rejects(
      one(
        "select captain_deliver_order($1,(select content_revision from orders where id=$1),null)",
        [y],
      ),
      /التحصيل/,
    );
    await captain("refresh", { order: y });
    assert.equal(+(await order(y)).total, +old.total - 7);
    assert.ok((await order(y)).content_revision > old.content_revision);
    await db.exec("set role anon");
    const reduced = await track(ty);
    assert.equal(reduced.approval, "pending");
    await assert.rejects(approve(ty), /تغير/);
    await approve(ty, reduced.revision);
    await as("cap2");
    await assert.rejects(
      one("select captain_deliver_order($1,$2,null)", [
        y,
        old.content_revision,
      ]),
    );
    await as("cap2");
    await one(
      "select captain_deliver_order($1,(select content_revision from orders where id=$1),null)",
      [y],
    );
    // A captain changes the content in transit. No link visit, accepted
    // notification, staff confirmation or new customer action is required.
    const editedInTransit = await create(890, "regular", 0);
    await as("cap1");
    await one("select set_order_status($1,'in_delivery',null)", [
      editedInTransit,
    ]);
    await as("cap1");
    await one("select captain_edit_order($1,$2::jsonb,null)", [
      editedInTransit,
      JSON.stringify([{ product_id: id(1), qty: 1 }]),
    ]);
    await raw(
      "update naturecare_private.express_contract set expires=now()-interval '1 minute' where id=$1",
      [editedInTransit],
    );
    await as("cap1");
    const passive = (await replies(true))[editedInTransit];
    assert.equal(passive.first_opened, null);
    assert.equal(passive.approval, "pending");
    assert.equal(passive.required, false);
    assert.equal(passive.can_share, false);
    await one(
      "select captain_deliver_order($1,(select content_revision from orders where id=$1),null)",
      [editedInTransit],
    );
    assert.equal((await order(editedInTransit)).status, "delivered");
    const byCall = await create(636, "regular", 0);
    await raw("update order_items set qty=1 where order_id=$1", [byCall]);
    const callPrice = await track(await token(byCall));
    await as("admin");
    await admin("phone", {
      order: byCall,
      revision: callPrice.revision,
      amount: callPrice.amount,
      products_confirmed: true,
      amount_confirmed: true,
    });
    await as("cap1");
    const documented = (await replies(true))[byCall];
    assert.ok(documented.decision_at);
    assert.equal(documented.first_opened, null);
    assert.equal(documented.can_share, false);
    await assert.rejects(
      linkFor(byCall, "whatsapp", callPrice.revision, true),
      /الحالة/,
    );
    await raw("insert into naturecare_private.express_transport values(true)");
    await as("admin");
    policy.updated = (
      await admin("save", { ...setup, messages: true })
    ).policies[area].updated;
    const z = await create(604, "regular", 0);
    await db.exec("reset role;set role service_role");
    const msg = await one("select express_worker('next')");
    assert.equal(msg.event, "registered");
    assert.equal(await one("select express_worker('next')"), null);
    await one("select express_worker('finish',$1)", [
      { id: msg.id, state: "accepted" },
    ]);
    const tz = await token(z);
    await as("cap1");
    const cz = (await linkFor(z, "captain")).ticket;
    await assert.rejects(linkFor(z, "whatsapp", 1, true), /سبقت متابعة/);
    const wz = (
      await one(
        "select express_order_link($1,1,'whatsapp',true,'طلب تواصل مباشر')",
        [z],
      )
    ).message.split("#")[1];
    assert.equal((await replies(true))[z].can_share, true);
    await db.exec("set role anon");
    const seen = await track(tz),
      shown = seen.amount,
      line = seen.products[0].line;
    const dispute = (fields) =>
      track(wz, "dispute", 1, null, { shown, ...fields });
    await assert.rejects(dispute({}), /حدّد/);
    for (const agreed of [-7, 1.001, 1e11, "200", null])
      await assert.rejects(dispute({ agreed }), /صحيحاً/);
    await assert.rejects(dispute({ agreed: shown }), /يطابق/);
    await assert.rejects(
      dispute({ agreed: shown - 7, note: "a".repeat(241) }),
      /ملاحظة/,
    );
    await assert.rejects(
      dispute({ issues: [{ line: "not-in-order", reason: "wrong" }] }),
      /المنتجات/,
    );
    await assert.rejects(
      dispute({ issues: [{ line, reason: "other" }] }),
      /المنتجات/,
    );
    const claim = await dispute({
      agreed: shown - 7,
      issues: [{ line, reason: "wrong", name: "fake" }],
      note: "اتفقنا على منتج آخر",
      difference: 49,
    });
    assert.equal((await watch(cz)).issue, "both");
    assert.equal((await watch(cz)).approval, "dispute");
    assert.equal(claim.dispute.difference, 7);
    assert.equal(claim.dispute.issues[0].name, "Rose");
    assert.equal(claim.dispute.note, undefined);
    assert.equal(claim.amount, shown);
    await assert.rejects(dispute({ agreed: shown + 7 }), /تغيّرت/);
    await assert.rejects(approve(tz), /تغيّرت/);
    await as("Mira");
    const mine = await one("select express_my_order($1)", [z]);
    assert.equal(mine.dispute.agreed, shown - 7);
    await assert.rejects(linkFor(z, "seller_whatsapp", 1, true), /الحالة/);
    assert.equal(mine.dispute.note, "اتفقنا على منتج آخر");
    assert.equal(mine.total, shown);
    await as("Huda");
    assert.equal(await one("select express_my_order($1)", [z]), null);
    await as("cap1");
    assert.ok(!(await captain("read")).jobs.find((j) => j.id === z).dispute);
    await as("cap1");
    await assert.rejects(
      one("select set_order_status($1,'in_delivery',null)", [z]),
      /الاعتراض/,
    );
    await as("admin");
    assert.deepEqual(
      (await admin("read", {})).orders.find((o) => o.id === z).dispute,
      mine.dispute,
    );
    await admin("reconfirm", { order: z });
    await assert.rejects(watch(cz), /المتابعة/);
    await assert.rejects(track(wz), /الرابط/);
    assert.deepEqual(
      (await admin("read", {})).orders.find((o) => o.id === z).dispute,
      mine.dispute,
    );
    assert.equal(
      (await admin("history", { order: z })).events.filter(
        (e) => e.event === "dispute",
      ).length,
      1,
    );
    await assert.rejects(track(tz), /الرابط/);
    await approve(await token(z), 2);
    await deliver(z);
    const settle = (sale, total, rev = 1, extra = {}) =>
      one("select express_staff($1,$2,'settle',$3)", [
        sale,
        rev,
        { total, contacted: true, reason: "clarified", ...extra },
      ]);
    const u = await create(630, "regular", 0);
    const tu = await token(u);
    await db.exec("set role anon");
    const review = await track(tu);
    const reported = await track(tu, "dispute", 1, null, {
      shown: review.amount,
      issues: [{ line: review.products[0].line, reason: "unrequested" }],
    });
    assert.equal(reported.dispute.issues[0].reason, "unrequested");
    assert.ok(!("agreed" in reported.dispute));
    await as("cap2");
    await assert.rejects(settle(u, review.amount));
    await as("Huda");
    await assert.rejects(settle(u, review.amount));
    await as("cap1");
    assert.equal((await replies(true))[u].issue, "items");
    await assert.rejects(settle(u, review.amount + 1), /المبلغ/);
    await assert.rejects(
      settle(u, review.amount, 1, { contacted: false }),
      /التواصل/,
    );
    await assert.rejects(
      settle(u, review.amount, 1, { reason: "invalid" }),
      /سبب/,
    );
    await settle(u, review.amount);
    assert.equal((await replies(true))[u].approval, "resolved");
    await as("Mira");
    await assert.rejects(settle(u, review.amount), /تغيّرت/);
    assert.equal((await replies())[u].approval, "resolved");
    await as("admin");
    const resolutionLog = (await admin("history", { order: u })).events;
    assert.equal(resolutionLog.filter((e) => e.event === "resolved").length, 1);
    assert.equal(
      resolutionLog.find((e) => e.event === "resolved").detail.role,
      "captain",
    );
    assert.equal(
      resolutionLog.find((e) => e.event === "resolved").actor,
      who("cap1").uid,
    );
    assert.ok(resolutionLog.some((e) => e.event === "dispute"));
    assert.ok(!resolutionLog.some((e) => e.event === "confirmed"));
    await deliver(u);
    assert.equal(+(await order(u)).total, review.amount);
    const v = await create(631, "regular", 0);
    const tv = await token(v);
    await db.exec("set role anon");
    const vQuote = await track(tv);
    assert.equal(
      (
        await track(tv, "dispute", 1, null, {
          shown: vQuote.amount,
          agreed: vQuote.amount + 4,
        })
      ).dispute.difference,
      -4,
    );
    await as("Mira");
    await settle(v, vQuote.amount);
    await deliver(v);
    for (const [seq, role] of [
      [891, "sup"],
      [892, "admin"],
    ]) {
      const row = await create(seq, "regular", 0);
      const key = await token(row);
      const amount = (await track(key)).amount;
      await track(key, "dispute", 1, null, {
        shown: amount,
        agreed: amount - 3,
      });
      await as(role);
      if (role === "sup") {
        const detail = await one("select supervisor_order_detail($1,$2)", [
          team,
          row,
        ]);
        assert.equal(detail.objection.issue, "price");
        assert.ok(detail.objection.can_settle);
      }
      await settle(row, amount);
      await deliver(row);
    }
    const discount = await create(893, "regular", 0);
    const dkey = await token(discount);
    const dquote = await track(dkey);
    await track(dkey, "dispute", 1, null, {
      shown: dquote.amount,
      agreed: dquote.amount - 4,
    });
    const requestDiscount = (amount) =>
      one("select express_staff($1,1,'request_discount',$2)", [
        discount,
        {
          total: dquote.amount,
          amount,
          note: "تصحيح الإجمالي",
        },
      ]);
    await as("Mira");
    await assert.rejects(
      requestDiscount(dquote.amount - 4),
      /التعديل غير متاح/,
    );
    await as("cap1");
    await assert.rejects(requestDiscount(dquote.amount + 4), /المخفّض/);
    const reduction = await requestDiscount(dquote.amount - 4);
    await assert.rejects(settle(discount, dquote.amount), /الموافقة/);
    await as("admin");
    await one("select decide_price_request($1,true,null)", [reduction.request]);
    assert.equal(+(await order(discount)).total, dquote.amount - 4);
    await as("cap1");
    const adjusted = (await replies(true))[discount];
    assert.equal(adjusted.approval, "dispute");
    await settle(discount, dquote.amount - 4, adjusted.revision, {
      reason: "price",
    });
    const solved = (await replies(true))[discount];
    assert.equal(solved.decision_at, null);
    assert.ok(solved.resolved_at);
    await deliver(discount);
    const swapped = await create(632, "regular", 0);
    const oldLink = await token(swapped);
    await as("Mira");
    const previousMessage = (
      await linkFor(swapped, "seller_whatsapp", 1, true)
    ).message.split("#")[1];
    await db.exec("set role anon");
    const before = await approve(previousMessage);
    await as("Mira");
    await assert.rejects(
      linkFor(swapped, "seller_whatsapp", 1, true),
      /الحالة/,
    );
    const oldTicket = (await linkFor(swapped, "seller")).ticket;
    // Simulate a change in contents with no simultaneous order-total change.
    await raw("update order_items set qty=1 where order_id=$1", [swapped]);
    const freshLink = await token(swapped);
    assert.notEqual(freshLink, oldLink);
    await db.exec("set role anon");
    await assert.rejects(track(oldLink), /الرابط/);
    await assert.rejects(track(previousMessage), /الرابط/);
    await assert.rejects(watch(oldTicket), /المتابعة/);
    const after = await track(freshLink);
    await as("cap1");
    const changed = (await linkFor(swapped, "captain", after.revision)).ticket;
    assert.equal((await watch(changed)).first_opened, null);
    await raw(
      "update naturecare_private.express_views set until_at=now()-interval '1 second' where ticket=$1",
      [changed],
    );
    await db.exec("set role anon");
    await assert.rejects(watch(changed), /المتابعة/);
    assert.equal(before.amount, after.amount);
    assert.equal(after.products[0].qty, 1);
    assert.equal(after.approval, "pending");
    await as("cap1");
    assert.equal((await replies(true))[swapped].required, false);
    await as("admin");
    await assert.rejects(
      admin("phone", {
        order: swapped,
        revision: after.revision,
        amount: after.amount,
        products_confirmed: true,
        amount_confirmed: true,
      }),
      /يلزم تأكيد/,
    );
    await deliver(swapped);
    const denied = await create(635, "regular", 0);
    await as("cap1");
    const deniedLink = (
      await linkFor(denied, "whatsapp", 1, true)
    ).message.split("#")[1];
    await db.exec("set role anon");
    await track(deniedLink, "unknown");
    await as("cap1");
    assert.equal((await replies(true))[denied].approval, "unknown");
    await assert.rejects(settle(denied, shown), /تغيّرت/);
    await assert.rejects(deliver(denied), /الإدارة/);
    await assert.rejects(linkFor(denied, "whatsapp", 1, true), /الحالة/);
    await as("Mira");
    assert.equal((await replies())[denied].approval, "unknown");
    await assert.rejects(linkFor(denied, "seller_whatsapp", 1, true), /الحالة/);
    await as("admin");
    await one("select admin_save_checkout_settings(true,25,false)");
    const opts = {
      delivery_mode: "door",
      door_address: door,
      payment_method: "cash",
    };
    await assert.rejects(create(605, "profit", 32, opts), /لا يكفي/);
    const w = await create(606, "customer", 32, opts);
    assert.equal(+(await order(w)).delivery_fee, 64);
    await raw(
      "update naturecare_private.express_contract set offered_until=now()-interval '10 minutes',start_by=now()-interval '1 minute' where id=$1",
      [w],
    );
    await db.exec("reset role;set role service_role");
    await one("select express_worker('tick')");
    await one("select express_worker('tick')");
    assert.equal(+(await order(w)).delivery_fee, 32);
    await as("admin");
    await admin("ordinary", { order: w });
    await as("cap1");
    assert.equal((await replies(true))[w].required, false);
    await deliver(w);

    await as("admin");
    await one("select admin_save_checkout_settings(true,25,true)");
    await one("select admin_save_captain_payment_account($1,$2,$3)", [
      id(2),
      "SC-9988-77",
      "Sami K",
    ]);
    const prepaid = await create(633, "regular", 0, {
      ...opts,
      payment_method: "shamcash_prepaid",
    });
    const paidLink = await token(prepaid);
    await db.exec("set role anon");
    const owing = await track(paidLink);
    assert.ok(owing.prepaid && !owing.paid);
    await as("cap1");
    await one("select captain_confirm_payment($1,$2)", [prepaid, id(634)]);
    await db.exec("set role anon");
    const paid = await track(paidLink);
    assert.ok(paid.paid && paid.amount > 0);
    assert.equal(paid.amount, owing.amount);
    assert.equal((await approve(paidLink)).approval, "confirmed");
    // A customer can update readiness and opt in to navigation. Staff read tickets never contain coordinates or a delivery code.
    const staff = (o, action, d = {}, rev = 1) =>
      one("select express_staff($1,$2,$3,$4)", [o, rev, action, d]);
    const report = (action = "read", d = {}) =>
      one("select express_report($1,$2)", [action, d]);
    const respond = (t, action, details, rev = 1) =>
      track(t, action, rev, null, details);
    await as("admin");
    policy.updated = (
      await admin("save", {
        ...setup,
        messages: true,
        upgrades: true,
        pin_required: true,
        events: ["nearby"],
      })
    ).policies[area].updated;
    const run = await create(720, "regular", 0);
    const secret = await token(run);
    await as("cap1");
    const shared = (await linkFor(run, "whatsapp", 1, true)).message.split(
      "#",
    )[1];
    const observer = (await linkFor(run, "captain")).ticket;
    await assert.rejects(report(), /الإدارة/);
    await db.exec("set role anon");
    await assert.rejects(
      respond(shared, "readiness", { choice: "now" }),
      /التأكيد/,
    );
    const offered = await approve(shared);
    assert.ok(offered.upgrade);
    await respond(shared, "readiness", { choice: "now" });
    await assert.rejects(
      respond(shared, "location", { consent: true, lat: 120, lng: 0 }),
      /موقع/,
    );
    await respond(shared, "location", {
      consent: true,
      lat: 33.492,
      lng: 36.231,
      landmark: "Bakery",
    });
    const safe = await watch(observer);
    assert.equal(safe.readiness, "now");
    assert.doesNotMatch(JSON.stringify(safe), /Bakery|33\.492/);
    await as("cap1");
    assert.equal(
      (await captain("read", { order: run })).jobs.find((j) => j.id === run)
        .destination.landmark,
      "Bakery",
    );
    await as("cap2");
    await assert.rejects(staff(run, "eta", { minutes: 10 }));
    await as("cap1");
    await one("select set_order_status($1,'in_delivery',null)", [run]);
    await assert.rejects(staff(run, "eta", { minutes: 13 }), /الوصول/);
    await staff(run, "eta", { minutes: 10 });
    assert.ok((await respond(shared, "readiness", { choice: "waiting" })).eta);
    await staff(run, "door");
    assert.equal((await track(shared)).pin, null);
    assert.equal((await watch(observer)).pin, undefined);
    assert.equal((await track(shared)).company_link_only, true);
    const pin = (await track(secret)).pin;
    assert.match(pin, /^\d{4}$/);
    const finish = () =>
      one(
        "select captain_deliver_order($1,(select content_revision from orders where id=$1),null)",
        [run],
      );
    await assert.rejects(finish(), /رمز/);
    assert.equal((await staff(run, "verify", { pin: "xxxx" })).remaining, 4);
    await staff(run, "verify", { pin });
    await finish();
    const bill = await track(secret);
    assert.equal(bill.pin, null);
    assert.equal(
      (
        await respond(secret, "receipt", {
          shown: bill.amount,
          choice: "different",
          amount: bill.amount + 15,
        })
      ).receipt,
      "different",
    );
    await assert.rejects(
      respond(secret, "receipt", { shown: bill.amount, choice: "correct" }),
    );
    await as("admin");
    await admin("resolve", { order: run, note: "تم التدقيق" });
    policy.updated = (
      await admin("save", {
        ...setup,
        messages: true,
        pin_required: false,
        upgrades: true,
      })
    ).policies[area].updated;
    const upgradeOrder = await create(721, "regular", 0);
    const ukey = await token(upgradeOrder);
    const promo = await approve(ukey);
    await respond(ukey, "readiness", { choice: "call" });
    await as("cap1");
    await staff(upgradeOrder, "ack", { choice: "call", at: null });
    assert.ok((await track(ukey)).ready_seen);
    await assert.rejects(
      staff(upgradeOrder, "ack", { choice: "call", at: null }),
    );
    const upgrade = { confirm: true, quote: promo.upgrade };
    await assert.rejects(
      respond(ukey, "upgrade", {
        ...upgrade,
        quote: { ...upgrade.quote, total: 1 },
      }),
      /عرض/,
    );
    await as("admin");
    await admin("pause", {});
    await assert.rejects(respond(ukey, "upgrade", upgrade), /عرض/);
    await admin("resume", {});
    const upgraded = await respond(ukey, "upgrade", upgrade);
    assert.equal(upgraded.phase, "offered");
    assert.equal(upgraded.amount, upgrade.quote.total);
    assert.equal(upgraded.revision, 2);
    await assert.rejects(respond(ukey, "upgrade", upgrade), /تغير/);
    await as("cap1");
    await captain("accept", { order: upgradeOrder });
    await deliver(upgradeOrder);
    const covered = await create(722, "regular", 0);
    const keyCover = await token(covered),
      original = (await track(keyCover)).amount;
    await respond(keyCover, "dispute", {
      shown: original,
      agreed: original - 8,
    });
    await as("Mira");
    await staff(covered, "supervisor");
    const cover = { total: original, difference: 8, profit: 20 };
    await assert.rejects(
      staff(covered, "cover", { ...cover, difference: 30 }),
      /الفرق/,
    );
    await staff(covered, "cover", cover);
    await assert.rejects(staff(covered, "cover", cover), /تغيّرت/);
    await assert.rejects(track(keyCover), /الرابط/);
    assert.equal((await approve(await token(covered), 2)).amount, original - 8);
    await deliver(covered);
    assert.equal(
      +(
        await raw(
          "select amount from naturecare_private.ledger_entries where order_id=$1 and role='marketer'",
          [covered],
        )
      )[0].amount,
      12,
    );
    await as("admin");
    const previewReturn = async (id) =>
      (
        await raw(
          "select naturecare_private.order_return_compute(o,jsonb_build_array(jsonb_build_object('item_id',i.id,'qty',1))) result from public.orders o join public.order_items i on o.id=i.order_id where o.id=$1",
          [id],
        )
      )[0].result;
    const partial = await previewReturn(covered);
    assert.equal(partial.shares.find((s) => s.role === "marketer").amount, 6);
    const contested = await create(723, "customer", 7);
    const ckey = await token(contested),
      cview = await track(ckey);
    await respond(ckey, "dispute", {
      shown: cview.amount,
      issues: [{ line: cview.products[0].line, reason: "wrong" }],
    });
    await as("Mira");
    await staff(contested, "release");
    assert.equal(+(await order(contested)).total, cview.amount - 7);
    assert.equal((await track(ckey)).approval, "dispute");
    await as("cap1");
    const disputed = (await replies(true))[contested];
    assert.ok(disputed.can_correct);
    await staff(
      contested,
      "correct_items",
      {
        total: cview.amount - 7,
        items: [{ product_id: id(1), qty: 1 }],
      },
      disputed.revision,
    );
    await assert.rejects(track(ckey), /الرابط/);
    await as("cap1");
    const edited = (await replies(true))[contested];
    const revisedAmount = +(await order(contested)).total;
    assert.ok(revisedAmount < cview.amount - 7);
    await as("cap1");
    assert.equal(edited.approval, "dispute");
    await assert.rejects(deliver(contested), /الاعتراض/);
    await assert.rejects(
      settle(contested, revisedAmount, edited.revision - 1),
      /تغيّرت/,
    );
    await settle(contested, revisedAmount, edited.revision, {
      reason: "items",
    });
    await deliver(contested);
    await as("admin");
    const tiers = [
      { min: 40, rate: 5 },
      { min: 60, rate: 10 },
      { min: 80, rate: 15 },
    ];
    const metrics = await report("plan", { enabled: true, tiers });
    assert.ok(
      metrics.rows[0].prices > 0 &&
        metrics.rows[0].products > 0 &&
        metrics.rows[0].rescued > 0 &&
        metrics.rows[0].demand > 0,
    );
    await assert.rejects(
      report("approve", { day: metrics.today, captain: id(2), amount: 1 }),
      /إغلاق/,
    );
    // Move just the closed sale to a previous, isolated business day.
    await raw(
      "update naturecare_private.day_reward_rules set effective=$1::date-2",
      [metrics.today],
    );
    await raw(
      "update naturecare_private.express_contract set created=created-interval '1 day' where id=$1",
      [covered],
    );
    await raw(
      "update orders set delivered_at=delivered_at-interval '1 day' where id=$1",
      [covered],
    );
    await as("admin");
    const results = await report(),
      day = results.day;
    const award = results.rewards.find((r) => r.captain === id(2)).score;
    assert.equal(award.rate, 15);
    assert.equal(award.amount, Math.round(award.fees * 15) / 100);
    const payment = {
      captain: id(2),
      day,
      amount: award.amount,
      reference: "test-only-430",
    };
    await report("approve", payment);
    await assert.rejects(report("approve", payment));
    await assert.rejects(
      raw(
        "insert into naturecare_private.captain_incentive_cycles(captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency) values($1,$2::date::timestamp at time zone 'Asia/Damascus',($2::date+1)::timestamp at time zone 'Asia/Damascus','[]','global',24,'SYP')",
        [id(2), day],
      ),
      /حافز معتمد/,
    );
    await as("admin");
    await report("paid", payment);
    await assert.rejects(report("paid", payment), /تغيّر/);
    await raw(
      "create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 23:59' $$",
    );
    await as("Mira");
    assert.equal((await one("select express_areas()"))[area].available, false);
  } finally {
    await db.close();
  }
});
