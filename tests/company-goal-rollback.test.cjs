// Exercise the three #665 migrations and the forward recovery script against a disposable database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { company, id } = require('./goals-fixture.cjs');

const directory = path.join(__dirname, '../supabase/migrations');
const changes = [
  '20261231110000_company_goal_receipts.sql',
  '20261231110500_team_challenge_schedule_review.sql',
  '20261231111000_team_challenge_switch.sql',
];

test('goals and challenges: restore old definitions and grants only with at most one live challenge per team', async t => {
  const migrationFiles = fs.readdirSync(directory).sort().filter(file => file < changes[0]);
  const c = await company('back', undefined, { migrationFiles });
  t.after(() => c.db.close());
  const functions = () => c.raw(`select p.oid::regprocedure::text as name, pg_get_functiondef(p.oid) as def,
      p.proacl::text as grants, p.proowner::regrole::text as owner, n.nspname as schema,
      has_function_privilege('authenticated',p.oid,'execute') as signed_in,
      has_function_privilege('anon',p.oid,'execute') as anonymous
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname in ('marketer_programme','marketer_receive_goal_prize',
      'team_challenge_save','team_challenge_check','team_challenge_publish','team_challenge_join','team_challenge_leave',
      'team_challenges','team_challenge_eligibility','team_challenge_publish_reviewed','team_challenge_switch'))
      or (n.nspname='naturecare_private' and p.proname in ('goal_voucher_restore_repair','challenge_blockers',
        'challenge_rules','challenge_eligibility','challenge_draft_revision','challenge_publish_checked')) order by 1`);
  const indexes = () => c.raw(`select indexdef from pg_indexes where schemaname='naturecare_private'
    and indexname in ('team_challenges_live','team_challenge_members_by_member') order by indexname`);
  const before = await functions(), originalIndexes = await indexes();
  assert.equal(before.length, 10);
  // Like the real runner, the caller owns the transaction and its lock budget.
  for (const file of changes) {
    await c.db.exec("begin; set local lock_timeout='3s'; savepoint runner");
    await c.db.exec(fs.readFileSync(path.join(directory, file), 'utf8'));
    assert.equal(await c.one('show lock_timeout'), '3s', file);
    await c.db.exec('release savepoint runner; commit');
  }
  const applied = await functions(), newIndexes = await indexes();
  assert.equal(applied.length, 17);
  assert.equal(newIndexes.length, 2);
  for (const fn of applied) {
    const original = before.find(prior => prior.name === fn.name);
    if (original) {
      assert.equal(fn.grants, original.grants, fn.name);
    } else {
      assert.equal(fn.signed_in, fn.schema === 'public', fn.name);
      assert.equal(fn.anonymous, false, fn.name);
    }
  }
  const rollback = fs.readFileSync(path.join(__dirname, '../docs/verification/goals-and-challenges-rollback.sql'), 'utf8');
  const restore = async () => {
    await c.db.exec("reset role; begin; set local lock_timeout='3s'");
    try {
      await c.db.exec(rollback);
      await c.db.exec('commit');
    } catch (error) {
      await c.db.exec('rollback');
      throw error;
    }
  };

  const rules = applied.find(fn => fn.name === 'naturecare_private.challenge_rules()');
  await c.raw(`create or replace function naturecare_private.challenge_rules() returns jsonb
    language sql immutable set search_path='' as $$select '[]'::jsonb$$`);
  await assert.rejects(restore(), /Unexpected or missing #665 function/);
  assert.deepEqual(await indexes(), newIndexes);
  await c.raw(rules.def);
  const sup = c.who('sup').uid;
  await c.raw(`insert into naturecare_private.team_challenges
    (id,sponsor_id,team_id,title,metric,target,prize,join_closes_at,starts_at,ends_at,state,published_at)
    select key,$1,$2,'مبيعات الفريق','orders',10,500,now(),now(),now()+interval '1 day',state,now()
    from (values ($3::uuid,'open'),($4::uuid,'reached')) as pair(key,state)`, [sup,c.teams.A,id(901),id(902)]);
  await assert.rejects(restore(), /multiple live challenges/);
  assert.deepEqual(await functions(), applied);
  assert.deepEqual(await indexes(), newIndexes);
  await c.raw("update naturecare_private.team_challenges set state='settled' where id=$1", [id(902)]);
  await c.raw("insert into marketer_rewards(id,name,kind,points,quantity,cash,active) values($1,'هدية','gift',99,10,0,true)",[id(201)]);
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,reward_id)
    values ($1,'هدف جديد','هدية',1,now()-interval '1 day',now()+interval '1 day',true,'orders',$2)`,[id(202),id(201)]);
  await c.raw(`insert into naturecare_private.goal_prize_receipts(goal_id,reward_id,supervisor_auth_id)
    values ($1,$2,$3)`,[id(202),id(201),sup]);
  await c.raw(`insert into naturecare_private.marketer_goal_vouchers(code,goal_id,supervisor_auth_id,title,kind,value,expires_at,received_at)
    values ('NC-KEEP',$1,$2,'قسيمة','fixed',5,now()+interval '1 day',now())`,[id(202),sup]);
  const receipts = () => c.raw(`select r.id, r.received_at as gift, v.received_at as voucher
    from naturecare_private.goal_prize_receipts r join naturecare_private.marketer_goal_vouchers v using(goal_id,supervisor_auth_id)`);
  const saved = await receipts();
  assert.equal(saved.length, 1);
  await restore();
  assert.deepEqual(await functions(), before);
  assert.deepEqual(await indexes(), originalIndexes);
  assert.deepEqual(await receipts(), saved);
  assert.deepEqual(await c.raw('select state from naturecare_private.team_challenges order by id'), [{state:'open'},{state:'settled'}]);
});
