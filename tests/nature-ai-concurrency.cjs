// Run via bash scripts/ci/postgres-17.sh nature_ai_concurrency node tests/nature-ai-concurrency.cjs
// The repo runner creates and removes a fresh PostgreSQL 17 cluster per suite.
const assert = require('node:assert/strict');
const { Client } = require('pg');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const connectionString = process.env.PG_TEST_URL;
  if (!connectionString || !/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/nature_ai_concurrency$/.test(connectionString)) {
    throw Error('Use the isolated scripts/ci/postgres-17.sh nature_ai_concurrency runner');
  }
  const clients = Array.from({length:16}, () => new Client({connectionString}));
  const [main] = clients;
  try {
    await Promise.all(clients.map(client=>client.connect()));
    const {rows} = await main.query(`select count(*)::int as n from pg_tables
      where schemaname not in ('pg_catalog','information_schema')`);
    assert.equal(rows[0].n,0,'Refuse a nonempty database');
    await main.query('create role anon; create role authenticated; create role service_role; create schema naturecare_private;');
    const dir = path.join(__dirname,'../supabase/migrations');
    const file = fs.readdirSync(dir).find(name=>name.endsWith('_nature_ai_ledger.sql'));
    await main.query(fs.readFileSync(path.join(dir,file),'utf8'));

    for(const scenario of ['units','duplicate','company','concurrency']) {
      await main.query('reset role; truncate naturecare_private.nature_ai_operations,naturecare_private.nature_ai_experiment');
      await Promise.all(clients.map(c=>c.query('set role service_role')));
      const call = async (client,i,action='reserve') => {
        const sameAccount = scenario==='units' || scenario==='duplicate';
        const scope = {accountId:sameAccount?'actor':'actor-'+i,role:'supervisor',mode:'personal',
          teamId:'team',storeId:'store',environment:'lab'};
        const id = scenario==='duplicate'?'same':'op-'+i;
        const task = {plan:'zahra',provider:'simulation',kind:'text',version:'1',skill:'lab.simulate',
          fingerprint:'a'.repeat(64),units:1,maxCost:7,ttlSeconds:60,
          limits:{units:1,companyDaily:scenario==='company'?7:500,companyMonthly:500,
            accountDaily:500,accountMonthly:500,experiment:500,kindDaily:500,
            companyConcurrent:scenario==='concurrency'?1:50,accountConcurrent:50}};
        const args = [action,scope,id,action==='reserve'?task:{actualCost:4}];
        return (await client.query('select public.nature_ai_ledger($1,$2,$3,$4) as result',args)).rows[0].result;
      };
      const replies = await Promise.all(clients.map((c,i)=>call(c,i)));
      const winners = replies.filter(r=>r.ok && !r.replayed);
      assert.equal(winners.length,1,scenario);
      if (scenario==='duplicate') {
        assert.equal(replies.filter(r=>r.ok && r.replayed).length,15);
        const receipts = await Promise.all(clients.map((c,i)=>call(c,i,'settle')));
        assert.ok(receipts.every(r=>r.ok && r.receiptId && r.state==='succeeded'));
        assert.equal(new Set(receipts.map(r=>r.receiptId)).size,1);
        assert.equal(receipts.filter(r=>!r.replayed).length,1);
      } else {
        const reason = {units:'insufficient_units',company:'budget_limit',concurrency:'concurrency_limit'}[scenario];
        assert.equal(replies.filter(r=>r.code===reason).length,15);
      }
      await main.query('reset role');
      const {rows:[budget]} = await main.query('select committed from naturecare_private.nature_ai_experiment');
      assert.equal(Number(budget.committed),scenario==='duplicate'?4:7);
      console.log('16 parallel PostgreSQL clients passed:', scenario);
    }
  } finally {
    await Promise.all(clients.map(client=>client.end()));
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
