const assert = require('node:assert/strict');
const test = require('node:test');
const { company, id } = require('./goals-fixture.cjs');

const pricing = { enabled: true, fee_rate: '0.2', tax_rate: '0', fx_rate: '10000', provider_currency: 'USD',
  min_daily_budget: '1', quote_minutes: 30, simulation: true, objectives: ['messages', 'traffic', 'reach', 'engagement'] };
const daily = { budget_type: 'daily', provider_budget: '5', duration_days: 7 };
const evidence = 'طابقتُ الهوية في Meta';

// One company per test: Mira and Rana market for the first team, the administration owns the subscription and
// publishes instant pricing with the simulated provider on. Every helper goes through the RPCs the apps call.
async function instant(prefix, settings = pricing) {
  const c = await company(prefix);
  const { call, raw, who } = c;
  let n = 5200;
  const key = () => id(n++);
  const member = (action, entity, data = {}, request = key(), role = 'Mira') =>
    call(role, 'select ads_member_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const admin = (action, entity, data = {}, request = key()) =>
    call('admin', 'select ads_admin_action($1,$2,$3::jsonb,$4)', [action, entity, JSON.stringify(data), request]);
  const price = (data, role = 'Mira') => call(role, 'select ads_member_price($1::jsonb)', [JSON.stringify(data)]);
  const workspace = (role = 'Mira') => call(role, 'select ads_member_workspace()');
  const campaign = (doc, cid) => doc.campaigns.find(x => x.id === cid);
  const holds = cid => c.count("select count(*) n from naturecare_private.ledger_entries where kind='ad_campaign_hold' and ref_id=$1", [cid]);
  const draft = (pageId, extra = {}) => ({ page_id: pageId, title: 'ترويج عبوة الورد', creative_type: 'post',
    creative_url: '', post: null, objective: 'reach', destination: '', region: 'سوريا', mode: 'quick', placements: [], ...daily, ...extra });
  const fund = (role, amount) => call('admin', "select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')", [key(), who(role).uid, amount]);
  const deduct = (role, amount) => call('admin', "select earnings_admin_adjust($1,$2,'deduction',$3,'حسم للاختبار')", [key(), who(role).uid, amount]);
  const connect = (role, platform, scenario) => member('simulate_connect', null, { platform, scenario }, key(), role);
  const firstPost = async (role, pageId) => (await call(role, 'select ads_member_posts($1,0,3)', [pageId])).posts[0].meta_post_id;
  const approval = async (terms, role = 'Mira') => {
    const quote = await price(terms, role);
    return { approved_total: quote.total, pricing_version: quote.pricing_version };
  };
  await c.marketer('Mira', id(20), id(120), 'Mira', '0900000401', c.teams.A, 'sup');
  await c.marketer('Rana', id(21), id(121), 'Rana', '0900000402', c.teams.A, 'sup');
  await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
  await raw('update public.commerce_settings set withdrawals_enabled = true where id');
  await admin('update_settings', null, settings);
  return { ...c, key, member, admin, price, workspace, campaign, holds, draft, fund, deduct, connect, firstPost, approval };
}

test('the simulated provider connects known scenarios only and seeds posts that only the owner can page through', async () => {
  const t = await instant('simulate');
  try {
    await assert.rejects(t.connect('Mira', 'facebook', 'bogus'), /حالة المحاكاة غير معروفة/);
    const none = await t.connect('Mira', 'facebook', 'no_assets');
    assert.equal(none.simulation_result, 'no_assets');
    assert.deepEqual(none.pages, []);

    const ready = await t.connect('Mira', 'facebook', 'ready');
    assert.equal(ready.simulation_result, 'ready');
    assert.equal(ready.pages.length, 1);
    const page = ready.pages[0];
    assert.equal(page.id, ready.selected_id);
    assert.deepEqual([page.platform, page.status, page.simulated], ['facebook', 'verified', true]);
    assert.match(page.meta_page_id, /^99[0-9]{12}$/);

    const first = await t.call('Mira', 'select ads_member_posts($1,0,4)', [page.id]);
    assert.equal(first.posts.length, 4);
    assert.equal(first.next_offset, 4);
    assert.ok(first.posts.every(p => p.eligible && p.reason === null && p.simulated));
    const second = await t.call('Mira', 'select ads_member_posts($1,4,4)', [page.id]);
    assert.equal(second.next_offset, 8);
    assert.deepEqual(second.posts.map(p => [p.eligible, p.reason]), [
      [false, 'منشور غير عام: لا يمكن ترويجه'], [false, 'يحتوي موسيقى غير مرخّصة للإعلان'], [true, null], [true, null]]);
    const last = await t.call('Mira', 'select ads_member_posts($1,8,4)', [page.id]);
    assert.equal(last.posts.length, 1);
    assert.equal(last.next_offset, null);
    assert.equal(new Set([...first.posts, ...second.posts, ...last.posts].map(p => p.meta_post_id)).size, 9);

    await assert.rejects(t.call('Rana', 'select ads_member_posts($1,0,4)', [page.id]), /الصفحة غير موجودة/);
  } finally { await t.db.close(); }
});

test('simulate_connect is refused once the administration turns simulation off', async () => {
  const t = await instant('simoff');
  try {
    await t.admin('update_settings', null, { simulation: false });
    await assert.rejects(t.connect('Mira', 'facebook', 'ready'), /المحاكاة غير مفعّلة في هذه البيئة/);
    assert.equal((await t.workspace()).pages.length, 0);
  } finally { await t.db.close(); }
});

test('ads_member_price rounds the converted media up and the fee and tax half up, and reports the shortfall', async () => {
  const t = await instant('price', { ...pricing, fee_rate: '0.79', tax_rate: '0.18', fx_rate: '14250.123456' });
  try {
    await t.fund('Mira', 1100000);
    const card = await t.price(daily);
    assert.deepEqual([card.available, card.provider_budget, card.media_budget, card.fee, card.tax, card.total,
      card.balance, card.after_hold, card.shortfall], [true, 35, 498754.33, 394015.92, 160698.65, 1053468.9, 1100000, 46531.1, 0]);
    assert.equal(card.pricing_version, (await t.workspace()).settings.pricing.version);
    const lifetime = await t.price({ budget_type: 'lifetime', provider_budget: '12.34', duration_days: 3 });
    assert.deepEqual([lifetime.provider_budget, lifetime.media_budget, lifetime.fee, lifetime.tax, lifetime.total],
      [12.34, 175846.53, 138918.76, 56657.75, 371423.04]);
    const empty = await t.price(daily, 'Rana');
    assert.deepEqual([empty.balance, empty.after_hold, empty.shortfall], [0, -1053468.9, 1053468.9]);
  } finally { await t.db.close(); }
});

test('ads_member_price refuses a budget below the daily minimum, per day for a lifetime budget too', async () => {
  const t = await instant('minimum');
  try {
    await assert.rejects(t.price({ ...daily, provider_budget: '0.99' }), /الحد الأدنى 1\.00 USD يوميًا/);
    await assert.rejects(t.price({ budget_type: 'lifetime', provider_budget: '2.99', duration_days: 3 }), /الحد الأدنى 1\.00 USD يوميًا/);
    assert.equal((await t.price({ ...daily, provider_budget: '1' })).media_budget, 70000);
    assert.equal((await t.price({ budget_type: 'lifetime', provider_budget: '3', duration_days: 3 })).media_budget, 30000);
  } finally { await t.db.close(); }
});

test('without an exchange rate instant pricing is unavailable and says why', async () => {
  const t = await instant('nofx', { ...pricing, fx_rate: null });
  try {
    await assert.rejects(t.price(daily), /التسعير غير متاح حاليًا: لم تحدد الإدارة سعر الصرف بعد/);
    const offer = (await t.workspace()).settings.pricing;
    assert.deepEqual([offer.available, offer.reason, offer.fx_rate], [false, 'لم تحدد الإدارة سعر الصرف بعد', null]);
  } finally { await t.db.close(); }
});

test('a submit without an approval keeps the manual path: submitted, waiting for the administration quote, nothing held', async () => {
  const t = await instant('manual', { ...pricing, fx_rate: null });
  try {
    const pageId = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await t.fund('Mira', 500000);
    const ad = id(5101);
    const post = { meta_post_id: await t.firstPost('Mira', pageId) };
    await t.member('save_draft', null, t.draft(pageId, { budget: '350000', post }), ad);
    const sent = t.campaign(await t.member('submit', ad), ad);
    assert.deepEqual([sent.status, sent.hold_pending, sent.approval, sent.quote], ['submitted', false, null, null]);
    assert.equal(sent.events[0].kind, 'submitted');
    assert.equal(await t.holds(ad), 0);
    assert.equal(await t.balance('Mira'), 500000);
  } finally { await t.db.close(); }
});

test('save_draft promotes only a post of the chosen identity, not one of her other identity nor of another member', async () => {
  const t = await instant('postscope');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    const otherIdentity = await t.firstPost('Mira', (await t.connect('Mira', 'instagram', 'ready')).selected_id);
    const otherMember = await t.firstPost('Rana', (await t.connect('Rana', 'facebook', 'ready')).selected_id);
    await assert.rejects(t.member('save_draft', null, t.draft(page, { post: { meta_post_id: otherIdentity } })),
      /المنشور غير متاح للترويج من هذه الهوية/);
    await assert.rejects(t.member('save_draft', null, t.draft(page, { post: { meta_post_id: otherMember } })),
      /المنشور غير متاح للترويج من هذه الهوية/);
    assert.deepEqual((await t.workspace()).campaigns, []);
  } finally { await t.db.close(); }
});

test('save_draft takes only an objective the administration enabled', async () => {
  const t = await instant('objective');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await assert.rejects(t.member('save_draft', null, t.draft(page, { objective: 'leads' })), /الهدف غير متاح لحسابكِ حاليًا/);
    assert.deepEqual((await t.workspace()).campaigns, []);
  } finally { await t.db.close(); }
});

test('save_draft refuses a post of her identity that is not eligible for promotion', async () => {
  const t = await instant('ineligible');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    const { posts } = await t.call('Mira', 'select ads_member_posts($1,0,9)', [page]);
    const hidden = posts.find(p => !p.eligible);
    await assert.rejects(t.member('save_draft', null, t.draft(page, { post: { meta_post_id: hidden.meta_post_id } })),
      /المنشور غير متاح للترويج من هذه الهوية/);
    assert.deepEqual((await t.workspace()).campaigns, []);
  } finally { await t.db.close(); }
});

test('a chosen post decides the creative: the draft becomes a post ad at its permalink and keeps the post', async () => {
  const t = await instant('poststored');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    const { posts } = await t.call('Mira', 'select ads_member_posts($1,0,9)', [page]);
    const own = posts.find(p => p.eligible);
    const ad = id(5101);
    const saved = t.campaign(await t.member('save_draft', null,
      t.draft(page, { creative_type: 'image', post: { meta_post_id: own.meta_post_id } }), ad), ad);
    assert.deepEqual([saved.status, saved.creative_type, saved.creative_url], ['draft', 'post', own.permalink]);
    const { meta_post_id, permalink, caption, thumbnail_url, media_type, posted_at, simulated } = own;
    assert.deepEqual(saved.post, { meta_post_id, permalink, caption, thumbnail_url, media_type, posted_at, simulated });
  } finally { await t.db.close(); }
});

test('a submit with the member approval funds the request with an automatic quote and holds the server cap once, even when replayed', async () => {
  const t = await instant('hold');
  try {
    const pageId = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    const postId = await t.firstPost('Mira', pageId);
    await t.fund('Mira', 500000);
    const ad = id(5101);
    await t.member('save_draft', null, t.draft(pageId, { post: { meta_post_id: postId } }), ad);
    const above = { ...(await t.approval(daily)), approved_total: 425000 };
    const request = t.key();
    const first = await t.member('submit', ad, above, request);
    const sent = t.campaign(first, ad);
    assert.equal(sent.status, 'funded');
    assert.deepEqual([sent.quote.auto, sent.quote.approved_total, sent.quote.total, sent.budget, sent.post.meta_post_id],
      [true, 425000, 420000, 350000, postId]);
    assert.equal(sent.quote.approved_at, sent.submitted_at);
    assert.deepEqual(await t.member('submit', ad, above, request), first);
    await assert.rejects(t.member('submit', ad, above), /الحملة غير قابلة للإرسال/);
    assert.equal(await t.holds(ad), 1);
    assert.equal(await t.balance('Mira'), 80000);
    assert.equal((await t.workspace()).wallet.reserved, 420000);
  } finally { await t.db.close(); }
});

test('an approval taken before the pricing changed is refused, even when it covers the new cap', async () => {
  const t = await instant('stale');
  try {
    const pageId = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await t.fund('Mira', 500000);
    const ad = id(5101);
    await t.member('save_draft', null, t.draft(pageId, { post: { meta_post_id: await t.firstPost('Mira', pageId) } }), ad);
    const stale = await t.approval(daily);
    await t.admin('update_settings', null, { fee_rate: '0.25' });
    await assert.rejects(t.member('submit', ad, { ...stale, approved_total: 437500 }), /تغيّر التسعير/);
    const left = t.campaign(await t.workspace(), ad);
    assert.deepEqual([left.status, left.quote, await t.holds(ad)], ['draft', null, 0]);
  } finally { await t.db.close(); }
});

test('an approval below the server cap is refused by a smallest unit and holds nothing', async () => {
  const t = await instant('belowcap');
  try {
    const pageId = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await t.fund('Mira', 500000);
    const ad = id(5101);
    await t.member('save_draft', null, t.draft(pageId, { post: { meta_post_id: await t.firstPost('Mira', pageId) } }), ad);
    const fresh = await t.approval(daily);
    assert.equal(fresh.approved_total, 420000);
    await assert.rejects(t.member('submit', ad, { ...fresh, approved_total: 419999.99 }), /ارتفع سقف الخصم عن الموافقة/);
    const left = t.campaign(await t.workspace(), ad);
    assert.deepEqual([left.status, left.budget, left.quote, await t.holds(ad)], ['draft', 0, null, 0]);
  } finally { await t.db.close(); }
});

test('a submit whose cap the balance does not cover is refused with the shortfall and leaves a draft with nothing held', async () => {
  const t = await instant('shortfall');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await t.fund('Mira', 400000);
    const ad = id(5101);
    await t.member('save_draft', null, t.draft(page, { post: { meta_post_id: await t.firstPost('Mira', page) } }), ad);
    await assert.rejects(t.member('submit', ad, await t.approval(daily)), /الرصيد المتاح لا يكفي للحجز\. ينقصكِ 20000(\.0+)? د\.أ$/);
    const doc = await t.workspace();
    const left = t.campaign(doc, ad);
    assert.deepEqual([left.status, left.hold_pending, left.approval, left.submitted_at], ['draft', false, null, null]);
    assert.equal(await t.holds(ad), 0);
    assert.deepEqual(doc.wallet, { reserved: 0, available: 400000 });
  } finally { await t.db.close(); }
});

test('a request approved on an identity still being verified holds the approved cap once when the identity is verified', async () => {
  const t = await instant('resume');
  try {
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    await t.fund('Mira', 100000);
    const terms = { budget_type: 'lifetime', provider_budget: '6', duration_days: 5 };
    const ad = id(5103);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    await t.member('submit', ad, await t.approval(terms));
    await t.admin('page_verify', page.id, { meta_page_id: '17841400000001', label: 'Mira IG', note: evidence });
    const funded = t.campaign(await t.workspace(), ad);
    assert.deepEqual([funded.status, funded.hold_pending], ['funded', false]);
    assert.equal(funded.events.filter(e => e.kind === 'funded_after_authorization').length, 1);
    assert.deepEqual([funded.quote.auto, funded.quote.approved_total, funded.quote.total], [true, 72000, 72000]);
    assert.equal(await t.holds(ad), 1);
    assert.equal(await t.balance('Mira'), 28000);
  } finally { await t.db.close(); }
});

test('a submit on an identity still being verified keeps the approval and holds nothing yet', async () => {
  const t = await instant('pending');
  try {
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    await t.fund('Mira', 100000);
    const terms = { budget_type: 'lifetime', provider_budget: '6', duration_days: 5 };
    const ad = id(5103);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    const approval = await t.approval(terms);
    const sent = t.campaign(await t.member('submit', ad, approval), ad);
    assert.deepEqual([sent.status, sent.hold_pending, sent.quote], ['submitted', true, null]);
    assert.deepEqual([sent.approval.approved_total, sent.approval.pricing_version], [72000, approval.pricing_version]);
    assert.equal(sent.events.filter(e => e.kind === 'submitted_awaiting_authorization').length, 1);
    assert.equal(await t.holds(ad), 0);
    assert.equal(await t.balance('Mira'), 100000);
  } finally { await t.db.close(); }
});

test('a waiting request returns to the member without a hold when the balance no longer covers the approved cap at verification', async () => {
  const t = await instant('recheck');
  try {
    const terms = { budget_type: 'lifetime', provider_budget: '6', duration_days: 2 };
    await t.fund('Mira', 100000);
    const waiting = (await t.connect('Mira', 'facebook', 'needs_approval')).pages.find(p => p.status === 'awaiting_meta');
    const ad = id(5104);
    await t.member('save_draft', null, t.draft(waiting.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', waiting.id) } }), ad);
    await t.member('submit', ad, await t.approval(terms));
    await t.deduct('Mira', 50000);
    await t.admin('page_verify', waiting.id, { meta_page_id: '182837399', label: 'Mira Shop', note: evidence });
    const back = t.campaign(await t.workspace(), ad);
    assert.deepEqual([back.status, back.hold_pending], ['changes_needed', false]);
    const note = 'الرصيد المتاح لا يكفي للحجز بعد اكتمال التفويض. عدّلي الميزانية أو أضيفي رصيدًا';
    assert.equal(back.note, note);
    assert.deepEqual(back.events.filter(e => e.kind === 'approval_returned').map(e => e.note), [note]);
    assert.equal(await t.holds(ad), 0);
    assert.equal(await t.balance('Mira'), 50000);
  } finally { await t.db.close(); }
});

test('a waiting request returns to the member without a hold when the pricing changed after her approval', async () => {
  const t = await instant('repriced');
  try {
    const terms = { budget_type: 'lifetime', provider_budget: '2', duration_days: 2 };
    await t.fund('Mira', 100000);
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    const ad = id(5105);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    await t.member('submit', ad, await t.approval(terms));
    await t.admin('update_settings', null, { fee_rate: '0.3' });
    await t.admin('page_verify', page.id, { meta_page_id: '17841400000002', label: 'Mira IG', note: evidence });
    const back = t.campaign(await t.workspace(), ad);
    assert.deepEqual([back.status, back.hold_pending], ['changes_needed', false]);
    assert.equal(back.note, 'تغيّرت شروط التسعير بعد اكتمال التفويض. راجعي الطلب المحدّث ووافقي من جديد');
    assert.equal(await t.holds(ad), 0);
    assert.equal(await t.balance('Mira'), 100000);
  } finally { await t.db.close(); }
});

test('a waiting request returns to the member without a hold when the administration rejects its identity', async () => {
  const t = await instant('rejected');
  try {
    const terms = { budget_type: 'lifetime', provider_budget: '2', duration_days: 2 };
    await t.fund('Mira', 100000);
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    const ad = id(5106);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    await t.member('submit', ad, await t.approval(terms));
    await t.admin('page_reject', page.id, { note: 'الحساب المهني غير مرتبط بالصفحة' });
    const back = t.campaign(await t.workspace(), ad);
    assert.deepEqual([back.status, back.hold_pending], ['changes_needed', false]);
    assert.equal(back.note, 'تعذّر تفويض الهوية الإعلانية. اختاري هوية جاهزة ثم أرسلي الطلب من جديد');
    assert.equal(await t.holds(ad), 0);
  } finally { await t.db.close(); }
});

test('the administration cannot quote by hand a request that carries its marketer approval and waits for authorization', async () => {
  const t = await instant('guards');
  try {
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    await t.fund('Mira', 100000);
    const terms = { budget_type: 'lifetime', provider_budget: '6', duration_days: 5 };
    const ad = id(5301);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    const approval = await t.approval(terms);
    await t.member('submit', ad, approval);
    const expires = new Date(Date.now() + 86400000).toISOString();
    await assert.rejects(t.admin('quote', ad, { media_budget: '60000', fee: '12000', tax: '0', currency: 'USD',
      fx_rate: '10000', expires_at: expires }), /الطلب يحمل موافقة صاحبته وينتظر اكتمال التفويض/);
    const kept = t.campaign(await t.workspace(), ad);
    assert.deepEqual([kept.status, kept.hold_pending, kept.quote, await t.holds(ad)], ['submitted', true, null, 0]);
    assert.deepEqual([kept.approval.approved_total, kept.approval.pricing_version], [approval.approved_total, approval.pricing_version]);
  } finally { await t.db.close(); }
});

test('the administration cannot publish a service fee outside 0 to 1 with at most four decimals', async () => {
  const t = await instant('feerate');
  try {
    for (const fee_rate of ['1.5', '-0.1', '0.12345', 'نصف']) {
      await assert.rejects(t.admin('update_settings', null, { fee_rate }), /نسبة الرسوم بين 0 و1/, fee_rate);
    }
    assert.equal((await t.workspace()).settings.pricing.fee_rate, 0.2);
  } finally { await t.db.close(); }
});

test('the administration cannot publish an exchange rate that is not a positive number with at most six decimals', async () => {
  const t = await instant('fxrate');
  try {
    for (const fx_rate of ['0', '-5', '1.1234567', 'ألف']) {
      await assert.rejects(t.admin('update_settings', null, { fx_rate }), /سعر الصرف يجب أن يكون رقمًا موجبًا/, fx_rate);
    }
    assert.equal((await t.workspace()).settings.pricing.fx_rate, 10000);
  } finally { await t.db.close(); }
});

test('verifying an identity still succeeds when its waiting request cannot be held, and the request returns with the reason', async () => {
  const t = await instant('failedacct');
  try {
    const account = '123456789';
    await t.call('admin', "select ads_admin_account_action('add',$1,null)", [account]);
    await t.raw("select ads_store_account_verification($1,'NatureCare Ads','USD','Asia/Damascus',null)", [account]);
    await t.call('admin', "select ads_admin_account_action('set_primary',$1,null)", [account]);
    const page = (await t.connect('Mira', 'instagram', 'checking')).pages.find(p => p.status === 'verification');
    await t.fund('Mira', 100000);
    const terms = { budget_type: 'lifetime', provider_budget: '6', duration_days: 5 };
    const ad = id(5107);
    await t.member('save_draft', null, t.draft(page.id, { ...terms, post: { meta_post_id: await t.firstPost('Mira', page.id) } }), ad);
    await t.member('submit', ad, await t.approval(terms));
    await t.raw("select ads_store_account_verification($1,null,null,null,'انتهت صلاحية الرمز')", [account]);
    const verified = await t.admin('page_verify', page.id, { meta_page_id: '17841400000003', label: 'Mira IG', note: evidence });
    assert.ok(verified);
    assert.equal((await t.workspace()).pages.find(p => p.id === page.id).status, 'verified');
    const back = t.campaign(await t.workspace(), ad);
    assert.deepEqual([back.status, back.hold_pending], ['changes_needed', false]);
    assert.match(back.note, /^تحتاج الحملة مراجعة قبل الحجز: .*الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق/);
    assert.equal(await t.holds(ad), 0);
    assert.equal(await t.balance('Mira'), 100000);
  } finally { await t.db.close(); }
});

test('instant pricing is unavailable while the primary ad account needs verifying again, and says why', async () => {
  const t = await instant('acctpricing');
  try {
    const account = '123456789';
    await t.call('admin', "select ads_admin_account_action('add',$1,null)", [account]);
    await t.raw("select ads_store_account_verification($1,'NatureCare Ads','USD','Asia/Damascus',null)", [account]);
    await t.call('admin', "select ads_admin_account_action('set_primary',$1,null)", [account]);
    assert.equal((await t.price(daily)).total, 420000);
    await t.raw("select ads_store_account_verification($1,null,null,null,'انتهت صلاحية الرمز')", [account]);
    const reason = 'الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق';
    await assert.rejects(t.price(daily), new RegExp('التسعير غير متاح حاليًا: ' + reason));
    const offer = (await t.workspace()).settings.pricing;
    assert.deepEqual([offer.available, offer.reason], [false, reason]);
  } finally { await t.db.close(); }
});

test('a copy of an instant request keeps its Meta budget, objective details and promoted post, and can be sent with a new approval', async () => {
  const t = await instant('duplicate');
  try {
    const page = (await t.connect('Mira', 'facebook', 'ready')).selected_id;
    await t.fund('Mira', 1000000);
    const postId = await t.firstPost('Mira', page);
    const details = { message_destination: 'whatsapp', welcome_message: 'أهلاً، كيف فينا نساعدك؟' };
    const ad = id(5101);
    await t.member('save_draft', null, t.draft(page, { objective: 'messages', destination: '+963944000111',
      objective_details: details, post: { meta_post_id: postId } }), ad);
    await t.member('submit', ad, await t.approval(daily));
    const copyId = id(5150);
    const copy = t.campaign(await t.member('duplicate', ad, {}, copyId), copyId);
    assert.deepEqual([copy.status, copy.budget_type, copy.provider_budget, copy.duration_days], ['draft', 'daily', 5, 7]);
    assert.deepEqual(copy.objective_details, details);
    assert.equal(copy.post.meta_post_id, postId);
    const sent = t.campaign(await t.member('submit', copyId, await t.approval(daily)), copyId);
    assert.equal(sent.status, 'funded');
    assert.equal(await t.holds(copyId), 1);
  } finally { await t.db.close(); }
});

test('wallet-only campaign, paused link, owner approval, stable matching and one receipt', async () => {
  const t = await instant('walletads', { ...pricing, fx_rate:'50', provider_currency:'AED', fee_rate:'0' });
  try {
    const account='123456789', ad=id(5601);
    const dailyWallet={ budget_type:'daily', wallet_budget:50, duration_days:3 };
    const price=await t.price(dailyWallet);
    assert.equal(price.total,150);
    assert.equal(price.provider_currency,undefined);
    assert.equal((await t.price({...dailyWallet,budget_type:'lifetime',wallet_budget:150})).total,150);
    await assert.rejects(t.price({...dailyWallet,wallet_budget:49}),/اليومي/);
    await assert.rejects(t.price({...dailyWallet,wallet_budget:50.01}),/قابلة للتنفيذ/);
    await assert.rejects(t.price({...dailyWallet,provider_budget:2}),/التطبيق/);
    const page=(await t.connect('Mira','facebook','ready')).selected_id;
    await t.call('admin',"select ads_admin_account_action('add',$1,null)",[account]);
    await t.raw("select ads_store_account_verification($1,'NatureCare Ads','AED','Asia/Damascus',null)",[account]);
    await t.call('admin',"select ads_admin_account_action('set_primary',$1,null)",[account]);
    await t.fund('Mira',1000);
    const draft=t.draft(page,{ ...dailyWallet,post:{meta_post_id:await t.firstPost('Mira',page)} });
    delete draft.provider_budget;
    await t.member('save_draft',null,draft,ad);
    const c=t.campaign(await t.member('submit',ad,await t.approval(dailyWallet)),ad);
    assert.equal(c.status,'funded');
    assert.equal(c.wallet_budget,50);
    assert.equal(await t.balance('Mira'),850);
    const approve=(role='admin',stop=false)=>t.call(role,'select campaign_approve($1,$2,$3)',[ad,c.quote.id,stop]);
    await assert.rejects(approve('Mira'));
    await assert.rejects(approve(), /الحجز/);
    await assert.rejects(t.call('admin','select campaign_claim(true)'),/permission denied/);
    await t.raw('update naturecare_private.ads_pages set simulated=false where id=$1',[page]);
    await t.raw('update naturecare_private.ads_settings set simulation=false');
    await approve();
    await assert.rejects(approve(), /سابقة/);
    const claim=async()=> (await t.raw('select campaign_claim(true) j'))[0].j;
    let target=await claim();
    assert.equal(target.minor,300);
    assert.equal(await claim(),null);
    const campaign='22111111', ids={campaign,adset:'22111112',ad:'22111113',creative:'22111114',end:new Date(Date.now()+3*86400000).toISOString()};
    const record=async(step,data=ids)=> (await t.raw('select campaign_record($1,$2,$3,$4) ok',[ad,target.job.lease,step,JSON.stringify(data)]))[0].ok;
    assert.ok(await record('link'));
    assert.ok(await record('allow'));
    await record('launched');
    const report={campaign,currency:'AED',provider_spent:'1.20',impressions:310,clicks:20,messages:5,delivering:true,complete:true,paused:false};
    target=await claim();
    await assert.rejects(record('report',{...report,currency:'USD'}));
    await record('report',report);
    await assert.rejects(record('report',report));
    assert.equal(t.campaign(await t.workspace(),ad).status,'active');
    await approve('admin',true);
    target=await claim();
    assert.equal(target.stop,true);
    const stopped={...report,paused:true,delivering:false};
    await record('report',stopped);
    assert.equal(t.campaign(await t.workspace(),ad).status,'stopped');
    await assert.rejects(t.admin('settle',ad),/الآلية/);
    async function late(){
      await t.raw("update naturecare_private.campaign_runs set next_at=now(),stopped_at=now()-interval '4 days', unchanged_since=now()-interval '2 days'");
      target=await claim();
    }
    await late();
    await record('report',{...stopped,complete:false,provider_spent:'0'});
    assert.equal(await t.balance('Mira'),850);
    await late();
    await record('report',{...stopped,provider_spent:'1.30'});
    assert.equal(await t.balance('Mira'),850);
    await late();
    await record('report',{...stopped,provider_spent:'1.30'});
    assert.equal(await claim(),null);
    assert.equal(await t.holds(ad),1);
    assert.equal(await t.balance('Mira'),935);
    assert.equal(t.campaign(await t.workspace(),ad).status,'settled');
    assert.equal(await t.count('select count(*) n from naturecare_private.ads_receipts'),1);
  } finally { await t.db.close(); }
});
