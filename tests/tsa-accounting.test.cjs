// Local, empty-database rehearsal. All user operations use production RPCs.
// The only synthetic inputs are the accounts, stock and incoming provider rows.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');
const { seedAccount, userId, claims } = require('./database-fixture.cjs');
const { custody, balance, ledger } = require('./customer-return-wage-fixture.cjs');

const wallet = 'a8f3e2b1c9d04f5678901234abcdef01';
const sender = 'bb123456789012345678901234567890';
const cap = id(2);

test('incoming transfer accounting on the full migration chain', async t => {
  let existing;
  if (process.env.PG_TEST_URL) {
    const { Client } = require('pg');
    const pg = new Client({ connectionString: process.env.PG_TEST_URL });
    await pg.connect();
    t.after(() => pg.end());
    const check = await pg.query("select count(*) n from pg_tables where schemaname='public'");
    assert.equal(Number(check.rows[0].n), 0, 'Refuse a non-empty database');
    existing = { query: (sql, args) => pg.query(sql, args), exec: sql => pg.query(sql) };
  }
  const c = await company('tsa', existing);
  const { db, call, raw, count } = c;
  if (!existing) t.after(() => db.close());
  await c.marketer('Mira', id(20), id(120), 'Mira', '0900000201', c.teams.A, 'sup');
  await c.marketer('Huda', id(21), id(121), 'Huda', '0900000202', c.teams.B, 'supB');
  await db.exec('reset role');
  c.emails.cap2 = 'tsa-cap2@test';
  await seedAccount(db, c.emails.cap2);
  c.emails.owner = 'tsa-owner@test';
  await seedAccount(db, c.emails.owner);
  await raw('insert into subscription_owners(user_id) values($1)', [userId(c.emails.owner)]);
  await raw('insert into warehouses(id,name,province_id) values ($1,$2,$3)', [id(5), 'W2', c.province]);
  await raw(`insert into captains(id,name,email,phone,warehouse_id,auth_user_id,active)
    values ($1,'Rami',$2,'0944000002',$3,$4,true)`, [id(6), c.emails.cap2, id(5), userId(c.emails.cap2)]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,100)', [id(5), id(1)]);
  await call('admin', 'select admin_save_checkout_settings(true,1500,true)');
  const pay = (role, action, input) => call(role, 'select tsa_payment($1,$2::jsonb)', [action, JSON.stringify(input)]);
  const create = (role, kind, n, amount, extra = {}) => pay(role, 'create', { id: id(n), kind, amount, ...extra });
  const observe = async data => {
    await db.exec("reset role; set request.jwt.claims='{}'");
    return c.one('select naturecare_private.tsa_observe($1,$2::jsonb)', [wallet, JSON.stringify(data)]);
  };
  const transfer = (intent, tx, overrides = {}) => ({ tx: String(tx), sender, amount: intent.amount, currency: 'SYP',
    note: intent.code, at: new Date().toISOString(), ...overrides });
  const order = async oid => (await raw('select * from orders where id=$1', [oid]))[0];
  const submit = async (n, method, area = c.area) => {
    const items = JSON.stringify([{ product_id: id(1), qty: 2, profit: 10 }]);
    const options = JSON.stringify({ payment_method: method });
    const recipient = JSON.stringify({ name: 'Adel', phone: '0933111111', address: 'Mazza street 1' });
    const quote = await call('Mira', 'select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',
      [c.province, area, items, options]);
    return call('Mira', 'select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
      [id(n), quote.revision, c.province, area, recipient, items, options]);
  };
  const code = oid => call('Mira', 'select commerce_order_payment_code($1)', [oid]);
  const change = (oid, method) => call('cap1', 'select captain_change_payment_method($1,$2,null)', [oid, method]);
  const reject = request => call('owner', "select owner_tsa('reject',$1::jsonb)",
    [JSON.stringify({ id: request.id, reason: 'فحص عدم مطابقة الحوالة التجريبية' })]);
  const before = await submit(90, 'shamcash_cod');
  await raw(`update naturecare_private.tsa_settings set enabled=true,wallet=$1,
    last_ok=clock_timestamp(),auto_limit=1000000 where id`, [wallet]);

  await t.test('legacy orders retain their destination and the settlement writer is private', async () => {
    assert.equal((await order(before)).tsa_managed, false);
    await assert.rejects(create('cap1', 'sale', 200, 247, { order_id: before }), /غير متاح/);
    await assert.rejects(call('Mira', "select naturecare_private.tsa_settle(null,'300')"), /permission denied/);
    await assert.rejects(create('Mira', 'captain', 201, 1), /غير متاح/);
    await assert.rejects(create('cap1', 'deposit', 202, 1), /المسوّقة/);
    await assert.rejects(create('manager', 'deposit', 203, 1), /المسوّقة/);
  });

  await t.test('a deposit posts once to its owner and never as order profit', async () => {
    const request = await create('Mira', 'deposit', 210, 247);
    assert.deepEqual(await create('Mira', 'deposit', 210, 247), request);
    assert.equal(await pay('Huda', 'get', { id: request.id }), null);
    assert.equal(await c.balance('Mira'), 0);
    // Device B's create coalesces with A's in-flight deposit. B loses this reply.
    assert.deepEqual(await create('Mira', 'deposit', 2210, 247), request);
    const row = transfer(request, 300);
    assert.equal(await observe(row), 'paid');
    assert.equal(await observe(row), 'paid');
    assert.equal(await observe(transfer(request, 301)), 'unmatched');
    const receipt = await pay('Mira', 'get', { id: request.id });
    assert.equal(receipt.receipt.balance, 247);
    assert.deepEqual(await create('Mira', 'deposit', 210, 247), receipt);
    assert.deepEqual(await pay('Mira','get',{id:id(2210)}),{...receipt,request_id:id(2210)});
    assert.equal(await pay('Huda','get',{id:id(2210)}),null);
    await assert.rejects(create('Huda','deposit',2210,247),/السابق/);
    await assert.rejects(create('Mira','deposit',2210,248),/السابق/);
    assert.deepEqual(await create('Mira','deposit',2210,247),receipt);
    assert.equal(await count("select count(*) n from naturecare_private.tsa_intents where id=$1",[id(2210)]),0);
    await assert.rejects(call('Mira','select * from naturecare_private.tsa_request_aliases'),/permission denied/);
    assert.equal(await c.balance('Mira'), 247);
    assert.equal(await c.balance('Huda'), 0);
    assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind='shamcash_deposit' and ref_id=$1", [request.id]), 1);
  });

  await t.test('pending captain reservations count in the aggregate and the selected scope, settle once and release on cancellation', async () => {
    await c.deliver(before);
    assert.equal(await balance(c, cap), 240);
    await assert.rejects(create('cap1', 'captain', 222, 200), /محفظتك الشخصية/);
    await pay('cap1','link',{sender});
    const pendingLink = await call('owner', "select owner_tsa()");
    assert.equal(pendingLink.links[0].sender,sender);
    await assert.rejects(create('cap1', 'captain', 222, 200,{source:'other'}), /محفظتك الشخصية/);
    await call('owner', "select owner_tsa('verify_wallet',$1::jsonb)",[JSON.stringify({
      link:pendingLink.links[0].request_id,reason:'تحقّق مستقل من الملكية الشخصية',
    })]);
    await assert.rejects(call('cap1', "select captain_payment_request_submit($1,'transfer','shamcash',50,null,null,'delivery')",
      [id(219)]), /استخدم رمز الدفع/);
    await assert.rejects(create('cap1', 'captain', 220, 1, { scope: 'shipping' }), /المتاح/);
    await assert.rejects(create('cap1', 'captain', 221, 241), /المتاح/);
    const cancelled = await create('cap1', 'captain', 222, 200);
    const list = await call('cap1', 'select captain_payment_requests()');
    assert.equal(list.tsa_enabled, true);
    assert.equal(list.rows[0].tsa_managed, true);
    assert.deepEqual([list.balance.pending, list.balance.pending_delivery, list.balance.pending_shipping], [200, 200, 0]);
    await assert.rejects(call('cap1', 'select captain_payment_request_cancel($1)', [cancelled.id]), /المطابقة/);
    await assert.rejects(call('admin', 'select admin_decide_captain_payment_request($1,true)', [cancelled.id]), /المطابقة/);
    assert.equal(await balance(c, cap), 240);
    await pay('cap1', 'cancel', { id: cancelled.id });
    const request = await create('cap1', 'captain', 223, 120);
    assert.equal(request.code,'');
    assert.equal(request.source,'personal');
    assert.deepEqual(await create('cap1','captain',2223,120),request);
    await assert.rejects(pay('cap1','forgot',{id:request.id,tx:'302'}),/تلقائياً/);
    const row = transfer(request, 302, { amount: 100 });
    await raw("update naturecare_private.tsa_settings set lease=$1,lease_until=clock_timestamp()+interval '1 minute' where id",[id(2701)]);
    await raw('select tsa_finish($1,$2::jsonb)',[id(2701),JSON.stringify({wallet,rows:[row],lookups:[]})]);
    assert.equal((await pay('cap1','get',{id:request.id})).status,'paid');
    await raw("update naturecare_private.tsa_settings set previous_ids='{}' where id"); // next fixture starts a new provider history
    assert.equal(await observe(row), 'paid');
    assert.equal(await observe(row), 'paid');
    assert.equal(await balance(c, cap), 140);
    assert.equal(await ledger(c, cap), 140);
    const receipt = await pay('cap1', 'get', { id: request.id });
    assert.equal(receipt.receipt.scope_balance, 140);
    assert.deepEqual(await create('cap1','captain',2223,120),receipt);
    await assert.rejects(create('cap1','captain',2223,120,{source:'other'}),/السابق/);
    await assert.rejects(create('cap1','captain',2223,120,{scope:'shipping'}),/السابق/);
    assert.deepEqual([receipt.amount, receipt.receipt.requested_amount, receipt.receipt.amount], [120,120,100]);
    const posted = await call('cap1', 'select captain_payment_requests()');
    assert.equal(posted.balance.pending, 0);
    assert.equal(posted.rows[0].status, 'approved');
    assert.equal(posted.rows[0].amount, 100);
    assert.equal(posted.rows[0].payment_id, receipt.receipt.payment_id);
  });

  await t.test('prepaid sales leave custody and earnings intact until delivery, even on duplicate notifications', async () => {
    const oid = await submit(91, 'shamcash_prepaid');
    const info = await code(oid);
    assert.deepEqual([info.tsa_managed, info.payee, info.amount, info.code], [true, 'administration', 247, null]);
    await assert.rejects(create('Huda', 'sale', 230, 247, { order_id: oid }), /غير متاح/);
    await assert.rejects(create('Mira', 'sale', 231, 246, { order_id: oid }), /قيمة|قيمته/);
    const request = await create('Mira', 'sale', 232, 247, { order_id: oid });
    assert.equal(request.wallet, wallet);
    assert.deepEqual(await create('cap1', 'sale', 233, 247, { order_id: oid }), request);
    assert.equal(await pay('cap2', 'get', { order_id: oid }), null);
    const sent = await pay('Mira', 'sent', { id: request.id });
    assert.ok(sent.reported_at);
    assert.equal(sent.status, 'pending');
    assert.equal(sent.reported_elsewhere, false);
    assert.equal((await pay('cap1', 'get', { id: request.id })).reported_elsewhere, true);
    for (const action of ['cancel', 'forgot']) {
      await assert.rejects(pay('cap1', action, { id: request.id, tx: '302' }), /حساب آخر/);
    }
    assert.equal((await pay('Mira', 'get', { id: request.id })).reported_at, sent.reported_at);
    await assert.rejects(change(oid, 'cash'), /قيد التحقق/);
    await assert.rejects(call('cap1', 'select captain_confirm_payment($1,$2)', [oid, id(234)]), /بانتظار/);
    // The reference was consumed under a different key and path. Even an owner decision
    // must not turn either the deposit (300) or the captain's remittance (302) into a sale.
    for (const tx of ['300','302']) {
      await db.exec('reset role');
      await assert.rejects(c.one('select naturecare_private.tsa_match($1,$2,$3,$4)',
        [wallet, tx, request.id, 'اختبار مرجع مستعمل مسبقاً']),/اعتُمدت الحوالة لطلب آخر/);
      assert.equal((await pay('Mira','get',{id:request.id})).status,'pending');
      assert.equal(await count('select count(*) n from naturecare_private.tsa_incoming where wallet=$1 and tx=$2 and used_by=$3',
        [wallet, tx, tx==='300' ? id(210) : id(223)]),1);
    }
    const row = transfer(request, 303);
    const due = await balance(c, cap);
    const earnings = await c.balance('Mira');
    assert.equal(await observe(row), 'paid');
    assert.equal(await observe(row), 'paid');
    const o = await order(oid);
    const recovered = await pay('cap1','get',{id:id(233)});
    assert.deepEqual([recovered.request_id,recovered.id,recovered.receipt.tx],[id(233),request.id,'303']);
    assert.equal(await pay('Mira','get',{id:id(233)}),null,'only the submitter may follow this alternate ID');
    assert.deepEqual([o.status, o.payment_status, o.paid_by], ['assigned', 'paid', 'tsa']);
    assert.equal(await balance(c, cap), due);
    assert.equal(await c.balance('Mira'), earnings);
    await c.deliver(oid);
    assert.equal(await c.balance('Mira'), earnings + 20);
    assert.equal(await balance(c, cap), due - 7);
    assert.equal(await custody(c, oid), -7);
    const breakdown = await call('cap1', 'select captain_payment_breakdown(null,null)');
    const prepaid = breakdown.methods.find(m => m.method === 'shamcash_prepaid');
    assert.deepEqual([prepaid.received, prepaid.received_admin, prepaid.wages, prepaid.company], [0, 247, 7, -7]);
    await c.giveBack(oid);
    assert.equal(await balance(c, cap), due - 7);
    assert.equal(await custody(c, oid), -7);
    assert.equal(await ledger(c, cap), due - 7);
  });

  await t.test('a reassignment revokes the first captain before payment without changing the sale or its recipient', async () => {
    const oid = await submit(92, 'shamcash_cod');
    const request = await create('cap1', 'sale', 240, 247, { order_id: oid });
    await call('admin', 'select admin_order_reassign($1,$2,$3)', [oid, id(6), 'الكابتن الأول في إجازة']);
    assert.equal(await pay('cap1', 'get', { id: request.id }), null);
    assert.deepEqual(await pay('cap2', 'get', { order_id: oid }), request);
    assert.equal(await observe(transfer(request, 304)), 'paid');
    await call('cap2', "select set_order_status($1,'in_delivery',null)", [oid]);
    await call('cap2', 'select deliver_order($1,null)', [oid]);
    assert.equal(await balance(c, id(6)), -7);
    assert.equal(await custody(c, oid), -7);
  });

  await t.test('a prepaid parcel requires no legacy code and creates no captain or carrier receivable', async () => {
    const carrier = await call('admin', 'select admin_save_shipping_company(null,$1::jsonb)',
      [JSON.stringify({ name: 'Zajil', remit_days: 5 })]);
    const area = await c.save('area', null, { name: 'Qudsaya', province_id: c.province, delivery_fee: 15 });
    await c.one("select admin_set_fulfillment(null,$1,'shipping',$2,$3,15,3)", [[area], carrier, cap]);
    await call('cap1', 'select captain_save_shipping_fees($1,null,$2::jsonb)', [carrier, JSON.stringify([{ from: 0, to: null, fee: 5 }])]);
    await call('admin', 'select admin_save_payment_settings($1,$2,null,null)',
      [['cash', 'shamcash_prepaid', 'shamcash_cod'], ['cash', 'shamcash_prepaid']]);
    const ship = async (oid, n) => {
      await call('cap1', "select shipping_contact($1,'confirmed',null,true,true)", [oid]);
      await raw(`insert into naturecare_private.shipping_receipts
        (id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
        values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,
      [id(n), oid, c.who('cap1').uid, id(n + 10), oid + '/' + n]);
      await call('cap1', 'select shipping_handoff($1,$2,$3,null)', [oid, 'ZJ-' + n, id(n)]);
      await call('cap1', 'select shipping_deliver($1,null)', [oid]);
    };
    const oid = await submit(94, 'shamcash_prepaid', area);
    const listing = await call('admin', 'select admin_shipping_orders($1::jsonb)', [JSON.stringify({ company: carrier })]);
    const parcel = listing.rows.find(item => item.id === oid);
    assert.deepEqual([parcel.tsa_managed, parcel.tsa_review, parcel.payment_status], [true, false, 'awaiting']);
    const bill = await code(oid);
    assert.equal(bill.payee, 'administration');
    const request = await create('Mira', 'sale', 260, bill.total, { order_id: oid });
    assert.equal(await observe(transfer(request, 306)), 'paid');
    const due = await balance(c, cap);
    await ship(oid, 400);
    assert.equal(Number((await order(oid)).owed_amount), 0);
    assert.equal(await custody(c, oid), 0);
    assert.equal(await balance(c, cap), due);
    const cash = await submit(95, 'cash', area);
    await ship(cash, 401);
    const pending = await create('cap1', 'captain', 261, 150, { scope: 'shipping' });
    const part = await call('cap1', 'select captain_payment_requests()');
    assert.deepEqual([part.balance.pending_shipping, part.balance.pending_delivery], [150, 0]);
    assert.equal(await observe(transfer(pending, 307, { amount: 200 })), 'paid');
    const after = await call('cap1', 'select captain_payment_requests()');
    assert.deepEqual([after.balance.delivery, after.balance.shipping], [due, 40]);
    assert.equal(await ledger(c, cap), due + 40);
    const small = await create('cap1', 'captain', 762, 10, { scope: 'shipping' });
    await assert.rejects(create('cap1', 'captain', 763, 10, { scope: 'delivery' }), /بالقيمة نفسها/);
    await pay('cap1', 'cancel', { id: small.id });
    const large = await create('cap1', 'captain', 764, 10, { scope:'shipping',source:'other' });
    assert.equal(await observe(transfer(large, 3764, {amount:41})), 'review');
    await assert.rejects(call('owner', "select owner_tsa('approve',$1::jsonb)",
      [JSON.stringify({ id:large.id,tx:'3764',reason:'لا يمكن تجاوز عهدة الشحن' })]), /تعارضت/);
    assert.equal((await call('cap1', 'select captain_payment_requests()')).balance.pending_shipping, 10);
    await reject(large);
    const shipping = await create('cap1','captain',765,11,{scope:'shipping'});
    const delivery = await create('cap1','captain',766,14,{scope:'delivery'});
    assert.equal(await observe(transfer(shipping,3765,{amount:12})), 'review');
    for (const candidate of [shipping,delivery]) {
      assert.equal((await pay('cap1','get',{id:candidate.id})).status,'review');
      await reject(candidate);
    }
    assert.equal(await ledger(c,cap),due+40);
  });

  await t.test('two blank receipts in one personal remittance window require review, even if one amount matches', async () => {
    const before = await balance(c,cap);
    const i = await create('cap1','captain',767,12,{scope:'shipping'});
    const rows = [transfer(i,3767), transfer(i,3768,{amount:13})];
    await raw("update naturecare_private.tsa_settings set lease=$1,lease_until=clock_timestamp()+interval '1 minute' where id",[id(2702)]);
    await raw('select tsa_finish($1,$2::jsonb)',[id(2702),JSON.stringify({wallet,rows,lookups:[]})]);
    assert.equal((await pay('cap1','get',{id:i.id})).status,'review');
    assert.equal(await balance(c,cap),before);
    assert.equal(await ledger(c,cap),before);
    const item = (await call('owner','select owner_tsa()')).items.find(t=>t.id===i.id);
    assert.equal(item.reason,'ambiguous');
    assert.ok(rows.every(r=>item.matches.some(m=>m.tx===r.tx&&!m.used)));
    await reject(i);
    await raw("update naturecare_private.tsa_settings set previous_ids='{}' where id");
  });

  await t.test('COD never auto-confirms during review, the legacy checkout command cannot convert it to cash', async () => {
    const oid = await submit(93, 'cash');
    assert.equal((await change(oid, 'shamcash_cod')).tsa_managed, true);
    const request = await create('cap1', 'sale', 250, 247, { order_id: oid });
    assert.equal(await observe(transfer(request, 305, { amount: 248 })), 'review');
    assert.equal((await order(oid)).tsa_review, true);
    await assert.rejects(c.deliver(oid), /بانتظار|التحقق/);
    await assert.rejects(change(oid, 'cash'), /قيد التحقق/);
    assert.equal((await order(oid)).payment_status, 'due');
    assert.equal(await custody(c, oid), 0);
  });

  await t.test('reconciliation and a rebuilt custody ledger agree after sale, return and remittance', async () => {
    const snapshot = await c.one('select naturecare_private.custody_audit_snapshot()');
    assert.ok(snapshot.captains.every(item => item.state === 'matched'));
    await raw('select naturecare_private.rebuild_custody()');
    for (const captain of [cap, id(6)]) assert.equal(await balance(c, captain), await ledger(c, captain));
    const statement = await call('cap2', 'select captain_account_overview(null,null)');
    assert.equal(statement.orders.collected, 0, 'a direct payment never becomes a captain collection on restore');
  });

  await t.test('pending reservations never spend a later return and a wrong sender cannot settle a different scope', async () => {
    const sold = await c.sell('Mira', id(98), 2);
    const remittance = await create('cap1', 'captain', 265, 300);
    await c.giveBack(sold);
    const due = await balance(c, cap);
    assert.ok(due < remittance.amount);
    assert.equal(await observe(transfer(remittance, 320)), 'review');
    assert.equal(await balance(c, cap), due);
    assert.equal(await ledger(c, cap), due);
    const pending = await call('cap1', 'select captain_payment_requests()');
    assert.equal(pending.rows.find(row => row.id === remittance.id).tsa_review, true);
    // Declining after independent review releases exactly the original reservation.
    await reject(remittance);
    const second = await create('cap1', 'captain', 266, 10, { scope: 'shipping' });
    const other = 'ff123456789012345678901234567890';
    assert.equal(await observe(transfer(second, 321, { sender: other })), 'unmatched');
    await reject(second);
    assert.equal(await balance(c, cap), due);
    assert.equal((await call('cap1', 'select captain_payment_requests()')).balance.pending, 0);
    const delegated = 'ee123456789012345678901234567890';
    await assert.rejects(call('owner', "select owner_tsa('sender',$1::jsonb)", [JSON.stringify({
      id: second.id, sender: delegated, personal: false, reason: 'إذن مسبق بمحفظة بديلة للاختبار',
    })]),/لا تقبل/);
    const approved = await create('cap1', 'captain', 267, 10, { scope: 'shipping',source:'other' });
    assert.match(approved.code,/^NC-/);
    assert.equal(await observe(transfer(approved, 322, { sender: delegated })), 'paid');
    assert.equal(await balance(c, cap), due - 10);
  });

  await t.test('a wrong currency or time cannot be accepted by an owner or the automatic matcher', async () => {
    const opening = await c.balance('Huda');
    const variants = [{ currency: 'USD' }, { at: new Date(Date.now() - 3_600_000).toISOString() }];
    for (const [index, mismatch] of variants.entries()) {
      const request = await create('Huda', 'deposit', 290 + index, 102);
      const row = transfer(request, 330 + index, mismatch);
      assert.equal(await observe(row), 'review');
      const manual = { id: request.id, tx: row.tx, reason: 'اختبار عدم إمكان تجاوز المطابقة' };
      await assert.rejects(call('owner', "select owner_tsa('approve',$1::jsonb)", [JSON.stringify(manual)]), /تعارضت/);
      assert.equal(await c.balance('Huda'), opening);
      await reject(request);
    }
  });

  await t.test('a missing note needs a personal wallet verified before the deposit and one unambiguous claimant', async () => {
    const address = 'dd123456789012345678901234567890';
    const first = await create('Huda', 'deposit', 294, 103);
    await assert.rejects(pay('Huda', 'forgot', { id: first.id, tx: '' }), /رقم العملية/);
    await pay('Huda', 'forgot', { id: first.id, tx: '٣٣٤' });
    const noCode = transfer(first, 334, { note: '', sender: address });
    assert.equal(await observe(noCode), 'unmatched');
    await call('owner', "select owner_tsa('sender',$1::jsonb)", [JSON.stringify({
      id: first.id, sender: address, personal: true, reason: 'وثّقنا العنوان في هذه اللحظة للاختبار',
    })]);
    assert.equal(await observe(noCode), 'unmatched', 'new verification cannot be retroactive');
    await reject(first);
    const opening = await c.balance('Huda');
    const eligible = await create('Huda', 'deposit', 295, 105);
    await pay('Huda', 'forgot', { id: eligible.id, tx: '۳۳۵' });
    const row = transfer(eligible, 335, { note: '', sender: address, amount: 103 });
    assert.equal(await observe(row), 'paid');
    assert.equal(await observe(row), 'paid');
    assert.equal(await c.balance('Huda'), opening + 103);
    const second = await create('Huda', 'deposit', 296, 103);
    const other = await create('Mira', 'deposit', 297, 103);
    await pay('Huda', 'forgot', { id: second.id, tx: '336' });
    assert.equal(await observe(transfer(second, 336, { note: '', sender: address })), 'review');
    assert.equal(await c.balance('Huda'), opening + 103);
    await reject(second);
    await pay('Mira', 'cancel', { id: other.id });
  });

  await t.test('a sale lookup without a payment code requires independent review and cannot authorize cash collection', async () => {
    const oid = await submit(99, 'shamcash_prepaid');
    const request = await create('Mira', 'sale', 298, 247, { order_id: oid });
    await pay('Mira', 'forgot', { id: request.id, tx: '٣٣٧' });
    const row = transfer(request, 337, { note: '' });
    await raw("update naturecare_private.tsa_settings set lease=$1,lease_until=clock_timestamp()+interval '1 minute' where id", [id(299)]);
    await db.exec("set request.jwt.claims='{}'; set role service_role");
    const response = { wallet, rows: [], lookups: [{ tx: row.tx, row }] };
    assert.equal(await c.one('select tsa_finish($1,$2::jsonb)', [id(299), JSON.stringify(response)]), true);
    assert.equal((await pay('cap1', 'get', { order_id: oid })).status, 'review');
    assert.equal((await order(oid)).tsa_review, true);
    await assert.rejects(change(oid, 'cash'), /قيد التحقق/);
    const approval = { id: request.id, tx: row.tx, reason: 'دليل مستقل على تطابق الحوالة في الاختبار' };
    await call('owner', "select owner_tsa('approve',$1::jsonb)", [JSON.stringify(approval)]);
    const paid = await order(oid);
    assert.deepEqual([paid.payment_status, paid.tsa_review, paid.status], ['paid', false, 'assigned']);
    assert.equal(await custody(c, oid), 0);
  });

  await t.test('one courier request from either entry, stale edits, partial cash, replay and correction', async () => {
    await raw('update naturecare_private.invest_settings set enabled=true,cash_deposit_enabled=true,cash_deposit_min=1000 where id');
    const before = await c.balance('Mira');
    const due = await balance(c,cap);
    const submitCash = (n,value,rev=null) => call('Mira', "select financial_cash_deposit($1,$2,$3,'Mira','0900000201',null,$4)",
      [id(n),value,c.area,rev]);
    const d = await submitCash(787,20000);
    assert.equal(d.financial,true);
    assert.equal((await submitCash(787,20000)).id,d.id);
    assert.equal((await submitCash(788,20000)).id,d.id);
    assert.equal((await pay('Mira','list',{})).courier_open,true);
    await assert.rejects(submitCash(788,21000),/مفتوح/);
    await assert.rejects(call('cap2',"select captain_confirm_invest_deposit($1,1,20000,null)",[d.id]),/غير موجود/);
    const edited = await submitCash(787,16000,d.revision);
    assert.equal(edited.id,d.id);
    await assert.rejects(submitCash(787,18000,d.revision),/تغيّر/);
    assert.equal(await c.balance('Mira'),before);
    const accept = (rev) => call('cap1',"select captain_confirm_invest_deposit($1,$2,15000,'استلام جزئي')",[d.id,rev]);
    await assert.rejects(accept(d.revision),/تغيّر/);
    const receipt = await accept(edited.revision);
    assert.deepEqual(await accept(edited.revision),receipt);
    await assert.rejects(accept(d.revision),/تغيّر/);
    for (const [amount,reason] of [[10000,'استلام جزئي'],[15000,'تغيير السبب']]) {
      await assert.rejects(call('cap1',"select captain_confirm_invest_deposit($1,$2,$3,$4)",
        [d.id,edited.revision,amount,reason]),/تغيّر/);
    }
    // Retrying either entry after a later edit and confirmation must not dispatch a new courier.
    for (const n of [787,788]) {
      const same = await submitCash(n,20000);
      assert.deepEqual([same.id,same.status,same.confirmed_amount],[d.id,'confirmed',15000]);
      await assert.rejects(submitCash(n,16000),/تغيّر/);
    }
    assert.equal((await submitCash(787,16000,d.revision)).status,'confirmed');
    const reopened = await call('Mira','select invest_deposit($1)',[id(788)]);
    assert.deepEqual([reopened.id,reopened.status,reopened.confirmed_amount],[d.id,'confirmed',15000]);
    await assert.rejects(call('Huda','select invest_deposit($1)',[id(788)]),/غير موجود/);
    await assert.rejects(call('Mira',"select invest_cash_deposit_submit($1,20000,$2,'Mira','0900000201',null)",
      [id(788),c.area]),/مكرر/);
    await assert.rejects(call('Mira',"select * from naturecare_private.financial_cash_attempts"),/permission denied/);
    assert.equal((await pay('Mira','list',{})).courier_open,false);
    assert.equal(await c.balance('Mira'),before+15000);
    // The security-invoker balance intentionally hides courier cash from a marketer (even after reset role).
    assert.equal(Number(await call('Mira','select captain_invest_deposits_net($1)',[cap])),0);
    assert.equal(Number(await call('cap1','select captain_invest_deposits_net($1)',[cap])),15000);
    assert.equal(await balance(c,cap),due+15000);
    assert.equal(await ledger(c,cap),due+15000);
    assert.equal(await count('select count(*) n from naturecare_private.invest_entries where ref_id=$1',[d.id]),0);
    const reverse = () => call('admin',`select invest_admin_cash_deposit($1,$2,$3,'reverse','{"reason":"تصحيح تجريبي"}')`,
      [d.id,id(789),edited.revision+1]);
    await reverse(); await reverse();
    assert.equal(await c.balance('Mira'),before);
    assert.equal(await balance(c,cap),due);
    assert.equal(await ledger(c,cap),due);
  });

  if (existing) await t.test('two simultaneous courier entries return one pending request, never a second dispatch', async t => {
    const { Client } = require('pg');
    const actor = c.who('Mira');
    const jobs = await Promise.all([id(790),id(791)].map(async key => {
      const client = new Client({ connectionString: process.env.PG_TEST_URL });
      await client.connect(); t.after(() => client.end());
      await client.query("set statement_timeout='10s'; set role authenticated");
      await client.query("select set_config('request.jwt.claims',$1,false)", [claims(actor.email, actor.uid)]);
      return () => client.query("select financial_cash_deposit($1,18000,$2,'Mira','0900000201') d", [key,c.area]);
    }));
    const [one,two] = await Promise.all(jobs.map(run => run()));
    const d = one.rows[0].d;
    assert.equal(d.id,two.rows[0].d.id);
    const cancelled = await call('Mira',"select invest_deposit_cancel($1,'إلغاء طلب الاختبار')",[d.id]);
    assert.equal(cancelled.status,'cancelled');
    const reopened = await Promise.all(jobs.map(run => run()));
    for (const response of reopened) assert.deepEqual(response.rows[0].d, cancelled);
    await assert.rejects(call('cap1',"select captain_confirm_invest_deposit($1,1,18000,null)",[d.id]),/تغيّر/);
  });

  if (existing) await t.test('reopening waits for a concurrent alias binding and reads the original deposit', async t => {
    const { Client } = require('pg');
    const a = c.who('Mira');
    const [writer,reader] = await Promise.all([1,2].map(async () => {
      const client = new Client({ connectionString: process.env.PG_TEST_URL });
      await client.connect(); t.after(() => client.end());
      await client.query("set statement_timeout='15s'; set role authenticated");
      await client.query("select set_config('request.jwt.claims',$1,false)", [claims(a.email, a.uid)]);
      return client;
    }));
    const first = await create('Mira','deposit',2230,247);
    const alt = {id:id(2231),kind:'deposit',amount:247};
    await writer.query('begin');
    try {
      await writer.query("select tsa_payment('create',$1::jsonb)",[JSON.stringify(alt)]);
      const pending = reader.query("select tsa_payment('get',$1::jsonb) payment",[JSON.stringify({id:alt.id})]);
      const deadline = Date.now()+5000;
      while (!await c.one('select $1=any(pg_blocking_pids($2))',[writer.processID,reader.processID])) {
        assert.ok(Date.now()<deadline,'the lookup did not wait for the alias writer');
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      await writer.query('commit');
      assert.deepEqual((await pending).rows[0].payment,{...first,request_id:alt.id});
    } catch (error) {
      await writer.query('rollback');
      throw error;
    }
    const cancelled = await pay('Mira','cancel',{id:first.id});
    assert.deepEqual(await create('Mira','deposit',2231,247),cancelled);
  });

  for (const [winner,n] of [['deposit',3100],['captain',3200],['sale',3300]]) {
    await t.test('one reference across three paths pays only the coded '+winner, async t => {
      const oid = await submit(n, 'shamcash_prepaid');
      await c.sell('Mira',id(n+1),3);
      const intents = [
        ['cap1',await create('cap1','captain',n+2,247,{source:'other'})],
        ['Mira',await create('Mira','deposit',n+3,247)],
        ['Mira',await create('Mira','sale',n+4,247,{order_id:oid})],
      ];
      const target = intents.find(([,intent])=>intent.kind===winner)[1];
      const earnings = await c.balance('Mira');
      const due = await balance(c,cap);
      const row = transfer(target,n+5);
      const claimsToFile = intents.filter(([,intent])=>intent!==target).map(([role,intent],index)=>
        [role, {id:intent.id,tx:index ? row.tx : row.tx.replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d])}]);
      if (existing) {
        const { Client } = require('pg');
        const submitClaim = await Promise.all(claimsToFile.map(async ([role,input]) => {
          const client = new Client({ connectionString: process.env.PG_TEST_URL });
          await client.connect(); t.after(() => client.end());
          const actor = c.who(role);
          await client.query("set statement_timeout='10s'; set role authenticated");
          await client.query("select set_config('request.jwt.claims',$1,false)",[claims(actor.email,actor.uid)]);
          return () => client.query("select tsa_payment('forgot',$1::jsonb)",[JSON.stringify(input)]);
        }));
        const [result] = await Promise.all([observe(row), ...submitClaim.map(file=>file())]);
        assert.equal(result,'paid');
      } else {
        for (const [role,input] of claimsToFile) await pay(role,'forgot',input);
        assert.equal(await observe(row),'paid');
      }
      assert.equal(await observe(row),'paid');
      assert.equal(await c.balance('Mira'),earnings+(winner==='deposit'?247:0));
      assert.equal(await balance(c,cap),due-(winner==='captain'?247:0));
      assert.equal(await ledger(c,cap),await balance(c,cap));
      assert.equal((await order(oid)).payment_status==='paid',winner==='sale');
      assert.equal(await count("select count(*) n from naturecare_private.tsa_intents where wallet=$1 and tx=$2",[wallet,row.tx]),1);
      assert.equal(await count("select count(*) n from naturecare_private.tsa_audit where details->>'tx'=$1 and action in ('approve','match')",[row.tx]),1);
      for (const [role,intent] of intents) {
        const opened = await pay(role,'get',{id:intent.id});
        if (intent===target) {
          assert.equal(opened.status,'paid');
          assert.deepEqual([opened.receipt.id,opened.receipt.tx],[target.id,row.tx]);
        } else {
          assert.notEqual(opened.status,'paid');
          assert.equal(opened.receipt,null);
          await assert.rejects(raw("select naturecare_private.tsa_match($1,$2,$3,'دليل تجريبي مستقل')",
            [wallet,row.tx,intent.id]), /لطلب آخر/);
          await reject(intent);
        }
      }
    });
  }

  if (existing) await t.test('real PostgreSQL row locks serialize duplicate observations and an owner approval racing a poll', async t => {
    const { Client } = require('pg');
    const connections = await Promise.all(['owner', 'worker'].map(async () => {
      const client = new Client({ connectionString: process.env.PG_TEST_URL });
      await client.connect();
      t.after(() => client.end());
      await client.query("set statement_timeout='10s'");
      return client;
    }));
    const [owner, worker] = connections;
    const address = c.emails.owner;
    const before = await c.balance('Huda');
    const first = await create('Huda', 'deposit', 280, 100);
    const data = [wallet, JSON.stringify(transfer(first, 309))];
    const notifications = await Promise.all(connections.map(client =>
      client.query('select naturecare_private.tsa_observe($1,$2::jsonb) result', data)));
    assert.deepEqual(notifications.map(r => r.rows[0].result), ['paid', 'paid']);
    assert.equal(await c.balance('Huda'), before + 100);
    const next = await create('Huda', 'deposit', 281, 100);
    const row = transfer(next, 310);
    // Both paths start with identical evidence and a pending intent.
    await raw(`insert into naturecare_private.tsa_incoming(wallet,tx,sender,amount,currency,note,happened_at)
      values ($1,$2,$3,$4,$5,$6,$7)`, [wallet, row.tx, sender, 100, 'SYP', next.code, row.at]);
    await raw("update naturecare_private.tsa_settings set lease=$1,lease_until=clock_timestamp()+interval '1 minute' where id", [id(282)]);
    await owner.query('set role authenticated');
    await owner.query("select set_config('request.jwt.claims',$1,false)", [claims(address)]);
    await worker.query('set role service_role');
    const decision = { id: next.id, tx: row.tx, reason: 'فحص مطابق للحوالة التجريبية' };
    const poll = { wallet, rows: [row], lookups: [] };
    const [approval, ingestion] = await Promise.all([
      owner.query("select owner_tsa('approve',$1::jsonb) result", [JSON.stringify(decision)]),
      worker.query('select tsa_finish($1,$2::jsonb) result', [id(282), JSON.stringify(poll)]),
    ]);
    assert.equal(approval.rows[0].result.items.find(item => item.id === next.id).status, 'paid');
    assert.equal(ingestion.rows[0].result, true);
    assert.equal(await c.balance('Huda'), before + 200);
    assert.equal(await count('select count(*) n from naturecare_private.ledger_entries where ref_id=$1', [next.id]), 1);
    assert.equal(await count("select count(*) n from naturecare_private.tsa_audit where details->>'id'=$1 and action in ('approve','match')", [next.id]), 1);
  });

  await t.test('a supervisor with two teams deposits to her own financial balance once', async () => {
    await c.as('admin');
    await c.save('team',null,{name:'Team C',join_code:'TSAC2026',supervisor_email:c.emails.sup,default_margin:10});
    assert.equal((await call('sup','select invest_home()')).financial_deposit,true);
    const before = await c.balance('sup');
    const seller = await c.balance('Mira');
    const i = await create('sup','deposit',900,1000,{role:'marketer',subject:c.who('Mira').uid});
    assert.equal((await create('sup','deposit',900,1000)).id,i.id);
    assert.equal((await pay('sup','list',{})).items.some(r=>r.id===i.id),true);
    for (const other of ['Mira','supB']) {
      assert.equal(await pay(other,'get',{id:i.id}),null);
      await assert.rejects(pay(other,'forgot',{id:i.id,tx:'951'}));
    }
    const row = transfer(i,951);
    assert.equal(await observe(row),'paid');
    assert.equal(await observe(row),'paid');
    assert.equal((await pay('sup','get',{id:i.id})).receipt.balance,before+1000);
    assert.equal(await c.balance('sup'),before+1000);
    assert.equal(await c.balance('Mira'),seller);
    assert.equal(await count(`select count(*) n from naturecare_private.ledger_entries where ref_id=$1
      and role='supervisor' and user_id=$2 and kind='shamcash_deposit'`,[i.id,c.who('sup').uid]),1);
    assert.equal((await call('owner','select owner_tsa()')).items.find(r=>r.id===i.id).deposit_role,'supervisor');
  });

  await t.test('supervisor courier entries share a dispatch, custody, receipt and reversal', async () => {
    const before = await c.balance('sup');
    const due = await balance(c,cap);
    const cash = (role,n) => call(role,"select financial_cash_deposit($1,20000,$2,'Huda','0900000201')",[id(n),c.area]);
    const d = await cash('sup',901);
    assert.equal(d.financial,true);
    assert.equal((await cash('sup',902)).id,d.id);
    await assert.rejects(cash('supB',901));
    assert.equal((await pay('sup','list',{})).courier_open,true);
    assert.equal(await c.balance('sup'),before);
    const accept = () => call('cap1',"select captain_confirm_invest_deposit($1,$2,15000,'استلام جزئي')",[d.id,d.revision]);
    const receipt = await accept();
    assert.deepEqual(await accept(),receipt);
    assert.equal(await c.balance('sup'),before+15000);
    assert.equal(await balance(c,cap),due+15000);
    const reverse = () => call('admin',`select invest_admin_cash_deposit($1,$2,$3,'reverse','{"reason":"تصحيح تجريبي"}')`,
      [d.id,id(903),d.revision+1]);
    await reverse(); await reverse();
    assert.equal(await c.balance('sup'),before);
    assert.equal(await balance(c,cap),due);
    assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where dedupe_key in ('cash:deposit:'||$1,'cash:reverse:'||$1) and role='supervisor' and user_id=$2",
      [d.id,c.who('sup').uid]),2);
    assert.equal(await count('select count(*) n from naturecare_private.invest_entries where ref_id=$1',[d.id]),0);
  });

  await t.test('supervisor limits and eligibility are checked again at posting', async () => {
    await raw('update naturecare_private.tsa_settings set auto_limit=50000 where id');
    const before = await c.balance('supB');
    const exact = await create('supB','deposit',904,50000);
    assert.equal(await observe(transfer(exact,952)),'paid');
    const large = await create('supB','deposit',905,50001);
    assert.equal(await observe(transfer(large,953)),'review');
    await reject(large);
    const pending = await create('supB','deposit',906,1000);
    await raw("update auth.users set banned_until=now()+interval '1 day' where id=$1",[c.who('supB').uid]);
    assert.equal(await observe(transfer(pending,954)),'review');
    assert.equal(await c.balance('supB'),before+50000);
    await assert.rejects(create('supB','deposit',907,2000));
  });

  await t.test('deposits post the observed amount exactly once and keep the original intent on reopen', async () => {
    for (const [actor,n,requested,received] of [
      ['Huda',940,5000,2000], ['sup',941,5000,2000], ['sup',942,2000,5000.25], ['Huda',943,60000,50000],
    ]) {
      const before = await c.balance(actor);
      const daily = (await call('owner','select owner_tsa()')).paid;
      const i = await create(actor,'deposit',n,requested);
      const row = transfer(i,6000+n,{amount:received});
      assert.equal(await observe(row),'paid');
      assert.equal(await observe(row),'paid');
      assert.equal(await observe({...row,tx:String(7000+n)}),'unmatched');
      const reopened = await pay(actor,'get',{id:i.id});
      assert.deepEqual([reopened.amount,reopened.receipt.requested_amount,reopened.receipt.amount,reopened.receipt.balance],
        [requested,requested,received,before+received]);
      assert.equal(await c.balance(actor),before+received);
      assert.equal((await call('owner','select owner_tsa()')).paid,daily+received);
      assert.equal(await count('select count(*) n from naturecare_private.ledger_entries where ref_id=$1',[i.id]),1);
    }
    const before = await c.balance('sup');
    const over = await create('sup','deposit',944,2000);
    assert.equal(await observe(transfer(over,6944,{amount:50000.01})),'review');
    assert.equal(await c.balance('sup'),before);
    await call('owner',"select owner_tsa('approve',$1::jsonb)",
      [JSON.stringify({id:over.id,tx:'6944',reason:'تم التحقق من المبلغ المستلم في الاختبار'})]);
    assert.equal(await c.balance('sup'),before+50000.01);
  });

  await t.test('a mismatched deposit cannot be claimed by entering a number alone or a contradictory reference', async () => {
    const before = await c.balance('sup');
    for (const [n,tx,note] of [[946,'6946',''],[947,'6949',null]]) {
      const i = await create('sup','deposit',n,5000);
      await pay('sup','forgot',{id:i.id,tx:String(6000+n)});
      const row = transfer(i,tx,{amount:2000,note:note??i.code});
      assert.notEqual(await observe(row),'paid');
      await assert.rejects(call('owner',"select owner_tsa('approve',$1::jsonb)",
        [JSON.stringify({id:i.id,tx,reason:'اختبار تعارض رقم العملية مع التحويل'})]),/تعارضت/);
      assert.equal(await c.balance('sup'),before);
      await reject(i);
    }
  });

  await t.test('underpayment cannot close a sale, including with manual approval', async () => {
    const oid = await submit(109,'cash');
    await change(oid,'shamcash_cod');
    const i = await create('cap1','sale',945,247,{order_id:oid});
    assert.equal(await observe(transfer(i,6945,{amount:200})),'review');
    await assert.rejects(call('owner',"select owner_tsa('approve',$1::jsonb)",
      [JSON.stringify({id:i.id,tx:'6945',reason:'اختبار عدم تسديد فاتورة جزئية'})]),/تعارضت/);
    assert.equal((await order(oid)).payment_status,'due');
    assert.equal(await custody(c,oid),0);
  });
});
