// One disposable, initially empty PostgreSQL database per job. The app RPCs
// run on distinct authenticated sessions, with a third connection observing
// real lock contention and the committed ledger.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('pg');
const { claims } = require('./database-fixture.cjs');
const { company, id } = require('./goals-fixture.cjs');

(async () => {
  if (!process.env.PG_TEST_URL) throw Error('PG_TEST_URL must identify an empty disposable database');
  const clients = Array.from({ length: 3 }, () => new Client({
    connectionString: process.env.PG_TEST_URL, statement_timeout: 30000,
  }));
  const [main, a, b] = clients;
  try {
    await main.connect();
    assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n), 0,
      'Refuse a nonempty database');
    const c = await company('cgvc', { exec: q => main.query(q), query: (q, args) => main.query(q, args) });
    await c.marketer('m', id(41), id(42), 'Mira', '0933000042', c.teams.A, 'sup');
    await c.sell('m', id(501), 2);
    const list = JSON.stringify([{ product_id: id(1), qty: 2, profit: 3 }]);
    const q = await c.call('sup', 'select supervisor_quote_sale($1,$2,$3::jsonb)', [c.province, c.area, list]);
    const order = await c.call('sup', 'select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)', [
      id(502), q.revision, c.province, c.area, { name: 'Customer', phone: '0933333344', address: 'Mazza street 1' }, list,
    ]);
    await c.deliver(order);
    await Promise.all([a.connect(), b.connect()]);

    const login = async (client, role) => {
      const w = c.who(role);
      await client.query('reset role; set role authenticated');
      await client.query("select set_config('request.jwt.claims',$1,false)", [claims(w.email, w.uid)]);
    };
    const race = async (left, right, sql, args=[]) => {
      await Promise.all([login(a, left), login(b, right)]);
      await a.query('begin');
      let pending;
      try {
        const first = await a.query(sql, args);
        // Keep the first write uncommitted. The second connection must wait
        // for its outcome, never grant itself a second seat or second payout.
        pending = b.query(sql, args).then(value => ({ value }), error => ({ error }));
        let blocked = false;
        for (let n=0; n<200; n++) {
          const [{ waiting }] = await c.raw('select $1::integer=any(pg_blocking_pids($2::integer)) waiting',
            [a.processID, b.processID]);
          if (waiting) { blocked = true; break; }
          await delay(20);
        }
        assert.equal(blocked, true, 'the second seller must wait for the first transaction');
        await a.query('commit');
        const second = await pending;
        if (second.error) throw second.error;
        return [first.rows[0].doc, second.value.rows[0].doc];
      } catch (error) {
        await a.query('rollback');
        await pending;
        throw error;
      }
    };
    const goal = async n => c.raw(`insert into marketer_sales_goals(
      id,title,reward,target,starts_at,ends_at,active,metric,voucher_kind,voucher_value,voucher_days,max_winners)
      values ($1,'منافسة','قسيمة',1,now()-interval '1 day',now()+interval '1 day',true,'orders','fixed',100,7,1)`, [id(n)]);
    let award;
    for (const [n, first, second] of [[601,'sup','m'], [602,'m','sup']]) {
      await goal(n);
      const [winner, loser] = await race(first, second, 'select marketer_club_refresh() doc');
      const v = winner.vouchers.find(x => x.goal_id === id(n));
      assert.ok(v);
      assert.equal(loser.vouchers.some(x => x.goal_id === id(n)), false);
      assert.deepEqual(await c.raw('select member_id,supervisor_auth_id from naturecare_private.marketer_goal_vouchers where goal_id=$1', [id(n)]),
        [first === 'sup' ? { member_id: null, supervisor_auth_id: c.who('sup').uid }
          : { member_id: c.members.m, supervisor_auth_id: null }]);
      if (first === 'sup') award = v;
    }
    const before = await c.balance('sup');
    const receipts = await race('sup', 'sup', 'select marketer_receive_goal_prize($1,$2,null) doc', [award.goal_id,award.id]);
    const received = receipts.map(doc => doc.vouchers.find(v => v.id === award.id));
    assert.ok(received[0].received_at);
    assert.equal(received[0].received_at,received[1].received_at);
    assert.ok(received.every(v => v.status === 'active'));
    assert.equal(await c.balance('sup'),before);
    const replies = await race('sup', 'sup', 'select marketer_redeem_goal_voucher($1,null) doc', [award.id]);
    assert.ok(replies.every(doc => doc.vouchers.find(v => v.id === award.id).status === 'used'));
    assert.equal(await c.balance('sup'), before+100);
    assert.equal(await c.count('select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1',
      ['goal-voucher:' + award.id]), 1);
    await c.raw(`insert into marketer_rewards(id,name,kind,points,quantity,cash,active)
      values ($1,'هدية','gift',99,10,0,true)`,[id(603)]);
    await c.raw('update marketer_sales_goals set reward_id=$1 where id=$2',[id(603),award.goal_id]);
    const gifts = await race('sup', 'sup', 'select marketer_receive_goal_prize($1,null,$2) doc',[award.goal_id,id(603)]);
    const cards = gifts.map(doc => doc.goals.find(g => g.id === award.goal_id));
    assert.ok(cards[0].prize_received_at);
    assert.equal(cards[0].prize_received_at,cards[1].prize_received_at);
    assert.ok(cards.every(g => g.claim_id === null && g.prize.quantity === 10));
    assert.equal(await c.count('select count(*) n from naturecare_private.goal_prize_receipts'),1);
    console.log('Both last-winner races, concurrent gift and voucher receipt and concurrent redemption passed.');
  } finally {
    await Promise.allSettled(clients.map(client => client.end()));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
