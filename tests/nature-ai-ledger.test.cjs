// Exercise the shipped SQL, not a mock balance or a provider. No production identities.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('NatureCare AI — transactional lab holds, receipts and explicit review', async t => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite({ postgresqlconf: 'shared_buffers=4MB' });
  const source = fs.readdirSync(path.join(__dirname, '../supabase/migrations'))
    .find(name => name.endsWith('_nature_ai_ledger.sql'));
  const user = { environment:'lab', accountId:'supervisor-01', role:'supervisor', teamId:'team-01',
    storeId:'store-01', mode:'personal' };
  const other = { ...user, accountId:'supervisor-02' };
  const limits = { units:4, accountDaily:100, accountMonthly:150, companyDaily:200, companyMonthly:500,
    kindDaily:90, accountConcurrent:3, companyConcurrent:6, experiment:1000 };
  const task = { skill:'reply', version:'1', provider:'simulation', kind:'text', units:2, maxCost:10, plan:'zahra',
    limits, ttlSeconds:120, fingerprint:'a'.repeat(64) };
  const rpc = async (action, id, data={}, scope=user) =>
    (await db.query('select public.nature_ai_ledger($1,$2,$3,$4) as result', [action,scope,id,data])).rows[0].result;
  const reserve = (id, data={}, scope=user) => rpc('reserve',id,{...task,...data},scope);
  const balance = (plan='zahra',scope=user) => rpc('balance',null,{limits,plan},scope);
  const resolve = (id,actualCost=3) => rpc('settle',id,{actualCost,resultCode:'lab.success'});
  const admin = sql => db.exec('reset role;' + sql + ';set role service_role');
  const reset = () => admin('truncate naturecare_private.nature_ai_operations,naturecare_private.nature_ai_experiment');
  try {
    await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema naturecare_private;');
    await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations',source),'utf8'));
    await t.test('RPC is server-only and cannot accept a live environment or unexpected identity data', async () => {
      for (const role of ['anon','authenticated','service_role']) {
        await db.exec('reset role;set role '+role);
        await assert.rejects(db.query('select * from naturecare_private.nature_ai_operations'),/permission denied/);
        if (role!=='service_role') await assert.rejects(reserve('fake'),/permission denied/);
      }
      for (const scope of [{...user,environment:'production'}, {...user,phone:'private'}, {...user,storeId:null}]) {
        assert.equal((await reserve('no',{},scope)).code,'invalid');
      }
      for (const patch of [{limits:{}},{limits:{...limits,units:null}},{maxCost:-1},{units:1.5},
                           {ttlSeconds:0},{fingerprint:'private message'}]) {
        assert.equal((await reserve('no',patch)).code,'invalid');
      }
      assert.equal((await reserve('no',{limits:{...limits,units:0}})).code,'insufficient_units');
      assert.equal((await reserve('no',{limits:{...limits,experiment:0}})).code,'budget_limit');
      assert.equal((await rpc('status','no')).code,'not_found');
    });

    await t.test('one account allowance across sales and team, no replay outside the original scope', async () => {
      const held = await reserve('first');
      assert.equal(held.state,'reserved');
      assert.equal(held.remaining,2);
      assert.equal((await reserve('first')).replayed,true);
      for (const change of [{units:1},{version:'2'},{fingerprint:'b'.repeat(64)},{plan:'warda'}]) {
        assert.equal((await reserve('first',change)).code,'conflict');
      }
      for (const patch of [{role:'marketer'},{mode:'team'},{teamId:'team-02'},{storeId:'store-02'},{accountId:'other'}]) {
        assert.equal((await rpc('status','first',{}, {...user,...patch})).code,'not_found');
        assert.equal((await rpc('settle','first',{actualCost:0},{...user,...patch})).code,'not_found');
      }
      const team = {...user,mode:'team'};
      assert.equal((await balance('zahra',team)).remaining,2);
      // PGlite queues concurrent requests on one connection. The transaction in production
      // serializes the same check-and-hold across connections using the experiment row.
      const attempts = await Promise.all([reserve('last-a'),reserve('last-b',{},team)]);
      assert.equal(attempts.filter(x=>x.ok).length,1);
      assert.equal(attempts.find(x=>!x.ok).code,'insufficient_units');
      assert.equal((await balance()).remaining,0);
      assert.equal((await balance('zahra',other)).remaining,4);
      assert.equal((await resolve('first',11)).code,'cost_exceeds_hold');
      assert.equal((await rpc('settle','first',{actualCost:1,resultCode:'a private message'})).code,'invalid');
      const done = await resolve('first');
      assert.ok(done.receiptId);
      assert.equal(done.state,'succeeded');
      assert.equal((await rpc('status','first')).resultCode,'lab.success');
      assert.equal((await resolve('first')).receiptId,done.receiptId);
      assert.equal((await rpc('release','first',{actualCost:0})).state,'succeeded');
      assert.equal((await reserve('first')).receiptId,done.receiptId);
      assert.equal((await balance()).remaining,0);
    });

    await t.test('failed calls restore units but retain actual spend, including internal clarifications', async () => {
      await reset();
      const cap = {...limits,experiment:10};
      const first = await reserve('held',{limits:cap});
      assert.equal(first.budgetAlert,100);
      const failed = await rpc('release','held',{actualCost:3});
      assert.equal(failed.remaining,4);
      assert.equal(failed.state,'released');
      assert.equal((await rpc('release','held',{actualCost:3})).receiptId,failed.receiptId);
      assert.equal((await reserve('next',{limits:cap,maxCost:8},other)).dimension,'experiment');
      const followup = await reserve('clarify',{limits:cap,units:0,maxCost:4});
      assert.equal(followup.remaining,4);
      assert.equal(followup.budgetAlert,70);
      assert.equal((await reserve('next',{limits:cap,maxCost:2},other)).budgetAlert,90);
      assert.equal((await reserve('last',{limits:cap,maxCost:1})).budgetAlert,100);
      assert.equal((await reserve('more',{limits:cap,maxCost:1})).code,'budget_limit');
    });

    await t.test('all ceilings are independent, including media and administration', async () => {
      await reset();
      await reserve('company');
      for(const dimension of ['companyDaily','companyMonthly','accountDaily','accountMonthly','kindDaily',
         'kindMonthly','providerDaily','providerMonthly','planDaily','planMonthly','skillDaily','skillMonthly']) {
        const options={limits:{...limits,[dimension]:19}};
        assert.equal((await reserve('bounded',options)).dimension,dimension);
      }
      const separate = {limits:{...limits,kindDaily:10},units:0};
      for(const kind of ['admin','audio','image']) {
        assert.equal((await reserve(kind,{...separate,kind},kind==='admin'?{...other,role:'owner',mode:'admin'}:other)).ok,true);
        assert.equal((await reserve('more-'+kind,{...separate,kind})).dimension,'kindDaily');
      }
      assert.equal((await reserve('blocked',{limits:{...limits,accountConcurrent:1}})).code,'concurrency_limit');
      assert.equal((await reserve('blocked',{limits:{...limits,companyConcurrent:4}})).code,'concurrency_limit');
      assert.equal((await reserve('blocked',{limits:{...limits,companyMonthly:40,accountConcurrent:4}},other)).dimension,'companyMonthly');
    });

    await t.test('rapid new attempts are bounded, retries are free, history is scoped and redacted', async () => {
      await reset();
      const cap = {limits:{...limits,attemptsPerMinute:1}};
      await reserve('attempt',cap);
      await resolve('attempt');
      assert.equal((await reserve('attempt',cap)).replayed,true);
      assert.equal((await reserve('new-attempt',cap)).code,'rate_limit');
      assert.equal((await reserve('new-attempt',cap,other)).ok,true);
      const history = await rpc('history',null);
      assert.equal(history.items.length,1);
      assert.equal(history.items[0].state,'succeeded');
      assert.equal(history.items[0].units,2);
      assert.equal(history.items[0].actualCost,undefined);
      assert.equal(history.items[0].fingerprint,undefined);
      assert.deepEqual((await rpc('history',null,{}, {...user,mode:'team'})).items,[]);
    });

    await t.test('expired unsent work releases once, dispatched work stays held until reconciliation', async () => {
      await reset();
      await reserve('unsent');
      await reserve('sent');
      assert.equal((await rpc('dispatch','sent')).state,'dispatched');
      assert.equal((await rpc('dispatch','sent')).replayed,true);
      await admin("update naturecare_private.nature_ai_operations set expires_at=now()-interval '1 second'");
      assert.equal((await rpc('status','unsent')).state,'expired');
      assert.equal((await reserve('unsent')).state,'expired');
      assert.equal((await resolve('unsent')).state,'expired');
      assert.equal((await rpc('status','sent')).state,'unknown');
      assert.equal((await reserve('sent')).replayed,true);
      assert.equal((await balance()).remaining,2);
      assert.equal((await reserve('retry',{limits:{...limits,accountConcurrent:1}})).code,'concurrency_limit');
      assert.equal((await resolve('sent')).state,'succeeded');
      assert.equal((await balance()).remaining,2);
      assert.equal((await reserve('exact',{limits:{...limits,experiment:13}})).ok,true);
    });

    await t.test('settlement stays in the original Damascus cycle even across a renewal', async () => {
      await reset();
      await reserve('day');
      await reserve('month',{plan:'warda'});
      const date = async sql => (await db.query('select ('+sql+') as instant')).rows[0].instant.toISOString();
      const day = await date("((now() at time zone 'Asia/Damascus')::date+1)::timestamp at time zone 'Asia/Damascus'");
      const month = await date("(date_trunc('month', now() at time zone 'Asia/Damascus')+interval '1 month') at time zone 'Asia/Damascus'");
      assert.equal(new Date((await balance()).renewsAt).toISOString(),day);
      assert.equal(new Date((await balance('warda')).renewsAt).toISOString(),month);
      await admin("update naturecare_private.nature_ai_operations set cycle=cycle-interval '1 month',budget_day=budget_day-interval '1 month'");
      for(const op of ['day','month']) {
        assert.equal((await resolve(op)).remaining,2);
        assert.equal((await resolve(op)).replayed,true);
      }
      assert.equal((await balance()).remaining,4);
      assert.equal((await balance('warda')).remaining,4);
      assert.equal((await reserve('new',{limits:{...limits,companyMonthly:10,experiment:15}})).dimension,'experiment');
    });

    await t.test('approval binds action, target and quote version, one simulated transfer per draft', async () => {
      await reset();
      const review = {draftId:'draft-a',draftVersion:'2',quoteVersion:'3',destination:'my-cart',action:'add'};
      const current = {...review};
      const changed = {...review,quoteVersion:'4'};
      assert.equal((await reserve('stale',{review:{...review,raw:'content'}})).code,'invalid');
      await reserve('stale',{review,units:0});
      assert.equal((await rpc('confirm','stale',{review,current})).code,'not_ready');
      await resolve('stale');
      assert.equal((await rpc('confirm','stale',{review:changed,current})).code,'invalid_approval');
      assert.equal((await rpc('confirm','stale',{review,current:changed})).code,'review_changed');
      assert.equal((await rpc('confirm','stale',{review,current})).code,'review_changed');
      assert.equal((await rpc('status','stale')).reviewState,'changed');
      for(const op of ['cancel','approved','duplicate']){
        await reserve(op,{review,units:0});
        assert.equal((await resolve(op)).reviewState,'ready');
      }
      assert.equal((await rpc('cancel','cancel',{review})).reviewState,'cancelled');
      assert.equal((await rpc('confirm','cancel',{review,current})).reviewState,'cancelled');
      const once = await rpc('confirm','approved',{review,current});
      assert.equal(once.reviewState,'transferred');
      assert.equal((await rpc('confirm','approved',{review,current})).replayed,true);
      assert.equal((await rpc('confirm','duplicate',{review,current})).code,'already_transferred');
      assert.equal((await rpc('status','approved')).receiptId,once.receiptId);
    });
  } finally {
    await db.close();
  }
});
