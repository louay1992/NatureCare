// Response times of «ساعدني بالتسعير» for one seller on the synthetic catalogue (owner's brief, 25 December 2026): open,
// apply to all her products, apply again, undo, and one category. Each call is one RPC as PostgREST runs it, under the
// production statement timeout of 8 seconds. It refuses any host that is not a local socket directory.
//   PERF_PGHOST=<socket dir> PERF_PGPORT=55621 node scripts/perf/pricing-apply.cjs <db> [new]
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { Client } = require('pg');

const host = process.env.PERF_PGHOST || '/var/tmp/naturecare-perf-pg';
if (!path.isAbsolute(host)) throw new Error('PERF_PGHOST must be the socket directory of a private local cluster');
const u = (t) => crypto.createHash('md5').update(t).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');

(async () => {
  const db = new Client({ host, port: Number(process.env.PERF_PGPORT || 55621), user: 'postgres', database: process.argv[2] || 'perf' });
  await db.connect();
  // Each run starts from sellers without prices; the cluster is private and disposable.
  await db.query(`delete from naturecare_private.marketer_saved_profits where true; delete from naturecare_private.supervisor_saved_profits where true;
    delete from naturecare_private.seller_applied_plans where true; delete from naturecare_private.gallery_receipt where true`);
  const at = Math.floor(Date.now() / 1000) - 60;
  const run = async (who, label, sql, args = []) => {
    const claims = { email: who.email, sub: who.uid, role: 'authenticated', aal: 'aal2', iat: at, session_id: who.uid, amr: [{ method: 'password', timestamp: at }] };
    await db.query("begin; set local role authenticated; set local statement_timeout = '8s'");
    try {
      await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)]);
      const started = process.hrtime.bigint();
      const answer = Object.values((await db.query(sql, args)).rows[0])[0];
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      await db.query('commit');
      if (label) console.log(`${who.name} | ${label} | ${Math.round(ms)} ms | ${Math.round(zlib.gzipSync(JSON.stringify(answer ?? null)).length / 1024)} KB gz | ${answer?.status ?? ''} ${answer?.count ?? answer?.restored ?? ''}`);
      return answer;
    } catch (error) { await db.query('rollback'); throw error; }
  };
  const plan = (first, step = 0) => ({ limits: [20000, 40000, 80000, 120000, 160000], values: [first, 11 + step, 10 + step, 9 + step, 8 + step, 7 + step] });
  // `new` measures the pricing of new products alone.
  const only = process.argv[3];
  if (!only) for (const who of [{ name: 'marketer', uid: u('mu1'), email: 'm1@load.test' }, { name: 'supervisor', uid: u('supu2'), email: 'sup2@load.test' }]) {
    const catalog = await run(who, 'catalogue (as today)', who.name === 'marketer' ? 'select commerce_catalog()' : 'select supervisor_storefront_catalog()');
    const count = (p, prefs, scope) => {
      const out = { count: 0, products: 0, after: 0, before: 0, high: 0 };
      for (const card of catalog.products) {
        let any = false;
        for (const sku of card.options ?? [card]) {
          const [now = null, pinned = false, , base = null] = prefs[sku.id] ?? [];
          // A profit saved before the company's offer stays with the regular price.
          if (((card.offer || sku.offer) && prefs[sku.id] && base !== sku.price) || pinned || !(sku.price > 0) || sku.available === false || (scope && card.category_id !== scope)) continue;
          const rate = p.values[p.limits.filter((l) => sku.price > l).length];
          const gain = Math.min(Math.max(Math.round(Math.round(sku.price * 100) * (10000 + rate * 100) / 1e6) - sku.price, 0),
            Number.isInteger(sku.price) ? Math.floor(sku.max_profit) : sku.max_profit);
          if (gain === now) continue;
          const band = desk.guidance.bands.find((b) => b[0] === null || b[0] >= sku.price);
          if (desk.guidance.enabled && band && gain > sku.price * band[2] / 100) out.high += 1;
          any = true; out.count += 1; out.after += gain; out.before += now ?? 0;
        }
        if (any) out.products += 1;
      }
      out.after = Math.round(out.after * 100) / 100; out.before = Math.round(out.before * 100) / 100;
      return out;
    };
    let desk = await run(who, 'open the desk', 'select seller_pricing_desk()');
    const apply = async (label, first, { scope = null, step = 0 } = {}) => {
      const p = plan(first, step);
      desk = await run(who, label, 'select seller_apply_plan($1::jsonb)', [JSON.stringify({ op: crypto.randomUUID(), plan: p, slot: null, template: null, scope, expect: count(p, desk.prefs, scope) })]);
      if (desk.status !== 'ok') throw new Error(JSON.stringify({ status: desk.status, reason: desk.reason, found: desk.found, tiers: desk.tiers }));
    };
    await apply('apply to every product', 12);
    await apply('apply again, one tier changed', 13);
    desk = await run(who, 'undo', 'select seller_undo_pricing($1,$2)', [desk.ticket, crypto.randomUUID()]);
    // The seed puts whole categories under an offer: take one that has none.
    const product = catalog.products.find((x) => !x.offer && !catalog.products.some((y) => y.offer && y.category_id === x.category_id)) ?? catalog.products.find((x) => !x.offer);
    await apply('apply to one category', 14, { scope: product.category_id, step: 1 });
    if (who.name === 'marketer') {
      const open = await run(who, 'open her store', 'select showcase_open()');
      if (open.changes.count) await run(who, 'publish her store', 'select showcase_publish($1)', [open.draft_revision]);
      await apply('apply to every product, published store', 15, { step: 2 });
    }
  }
  if (!only) {
  // Her team's prices: one tap of six rates over the whole catalogue.
  const boss = { name: 'team', uid: u('supu2'), email: 'sup2@load.test' };
  const [{ id: team }] = (await db.query('select id from sales_teams where supervisor_auth_id=$1 limit 1', [boss.uid])).rows;
  const book = await run(boss, 'open the desk', 'select supervisor_pricing_desk($1)', [team]);
  const lowest = book.min, rule = { kind: 'bands', preset: 'custom', rates: [5, 4, 3, 2, 1, 0].map((x) => Math.min(book.max, lowest + x)) };
  const review = await run(boss, null, 'select supervisor_price_plan($1,$2::jsonb,$3)', [team, JSON.stringify({ ...rule, category: null }), book.revision]);
  await run(boss, 'apply to every product', 'select supervisor_apply_rates($1,$2::jsonb)', [team, JSON.stringify({ op: crypto.randomUUID(), rule, category: null,
    revision: book.revision, count: review.rows.filter((x) => !x.protected && x.after !== x.before).length })]);
  }

  // New products for every seller who turned the template on: 20 products, by the scheduled job.
  await db.query(`insert into naturecare_private.seller_auto_pricing(actor,active,template_id,activated_at)
      select distinct auth_user_id,true,gen_random_uuid(),now()-interval '1 hour' from marketer_memberships where status='approved' and auth_user_id is not null on conflict do nothing;
    insert into naturecare_private.seller_auto_plans(actor,from_at,template_version,limits,tier_values)
      select actor,now()-interval '1 hour',1,'[20000,40000,80000,120000,160000]','[12,11,10,9,8,7]' from naturecare_private.seller_auto_pricing on conflict do nothing;
    delete from naturecare_private.seller_auto_results where true; delete from naturecare_private.new_products where true;
    delete from naturecare_private.marketer_saved_profits where true;
    insert into naturecare_private.new_products(product_id,published_at,available_at)
      select id,now()-interval '20 minutes',now()-interval '20 minutes' from products where family_id is null and app_published and active and archived_at is null order by id limit 20`);
  const [{ n: sellers }] = (await db.query('select count(*)::int n from naturecare_private.seller_auto_pricing')).rows;
  await db.query('analyze naturecare_private.seller_auto_pricing, naturecare_private.new_products, naturecare_private.seller_auto_plans');
  let runs = 0, worst = 0; const begun = Date.now();
  for (; runs < 60; runs += 1) {
    if (!(await db.query('select 1 from naturecare_private.new_products where finished_at is null limit 1')).rows.length) break;
    const t0 = Date.now(); await db.query('call naturecare_private.seller_auto_tick()'); worst = Math.max(worst, Date.now() - t0);
  }
  const [{ n: rows }] = (await db.query('select count(*)::int n from naturecare_private.marketer_saved_profits')).rows;
  console.log(`new products | ${sellers} sellers x 20 products | ${Date.now() - begun} ms in ${runs} runs of the job, longest ${worst} ms | ${rows} prices`);
  const t1 = Date.now(); await db.query('call naturecare_private.seller_auto_tick()'); console.log(`new products | nothing new | ${Date.now() - t1} ms`);
  await db.end();
})().catch((error) => { console.error(error.message, error.where ?? ''); process.exit(1); });
