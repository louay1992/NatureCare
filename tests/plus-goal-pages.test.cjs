// The console used to price every goal/participant pair before even mounting the studio.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('Plus pages use the real audience and preserve roles, team scope, order and counts', async t => {
  const c = await company('gpg');
  t.after(() => c.db.close());
  const page = offset => c.call('admin', 'select admin_club_goal_page($1)', [offset]);
  const report = () => c.call('admin','select admin_marketer_programme()');
  assert.deepEqual(await page(0), { offset: 0, limit: 25, total: 0, rows: [] });
  await c.raw(`insert into marketer_memberships(team_id,name,phone,province_id,status)
    select case when i<=17 then $1::uuid else $2::uuid end,'اسم مشترك','0930'||lpad(i::text,6,'0'),$3,
      case when i=42 then 'suspended' else 'approved' end from generate_series(1,42) i`,
    [c.teams.A,c.teams.B,c.province]);
  await c.raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id)
    values ($1,'هدف الفريق','هدية',2,now()-interval '2 days',now()+interval '1 day',true,'orders',$3),
           ($2,'هدف عام','هدية',2,now()-interval '2 days',now()+interval '1 day',true,'units',null)`,
    [id(311),id(312),c.teams.A]);
  const expected = await c.raw(`select g.id goal_id,p.role,p.member_id,p.supervisor_auth_id,p.team_id
    from marketer_sales_goals g join naturecare_private.company_goal_audience(null) p
      on (g.team_id is null or g.team_id=p.team_id)
    where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days'
    order by g.starts_at desc,g.id,p.name,p.role,coalesce(p.member_id,p.supervisor_auth_id)`);
  assert.equal(expected.length, 61);
  const first = await report();
  assert.deepEqual(first.goal_page, { offset:0, total:61, limit:25 });
  assert.deepEqual(first.goal_results, (await page(0)).rows);
  const second = await page(25), third = await page(50);
  assert.deepEqual([first.goal_results.length,second.rows.length,third.rows.length], [25,25,11]);
  const results = [...first.goal_results, ...second.rows, ...third.rows];
  assert.deepEqual(results.map(({goal_id,role,member_id,supervisor_auth_id,team_id}) =>
    ({goal_id,role,member_id,supervisor_auth_id,team_id})), expected);
  assert.ok(results.every(row => row.progress === 0 && row.contribution === 0 && row.eligible));
  await c.raw('update marketer_sales_goals set active=false where id=$1', [id(312)]);
  const last = await page(50);
  assert.deepEqual([last.offset,last.total,last.rows.length],[0,18,18]);
  for (const offset of [-25, 1, null]) await assert.rejects(page(offset), {code:'22023'});
  await assert.rejects(c.call('sup','select admin_club_goal_page(0)'), {code:'42501'});
  await c.db.exec('reset role;set role anon');
  await assert.rejects(c.one('select admin_club_goal_page(0)'), {code:'42501'});
  await c.raw("update admins set perms=array['console:points:read'] where auth_user_id=$1",[c.who('admin').uid]);
  await c.as('admin');
  await c.one("select set_config('request.method','POST',false)");
  await c.one("select set_config('request.path','/rpc/admin_club_goal_page',false)");
  assert.equal((await c.one('select admin_club_goal_page(0)')).total,18);
  await c.one("select set_config('request.path','/rpc/admin_marketer_programme',false)");
  assert.equal((await c.one('select admin_marketer_programme()')).goal_page.total,18);
  await c.raw("update admins set perms=array['console:orders:read'] where auth_user_id=$1",[c.who('admin').uid]);
  await c.as('admin');
  await c.one("select set_config('request.path','/rpc/admin_club_goal_page',false)");
  await assert.rejects(c.one('select admin_club_goal_page(0)'), { code:'42501' });
});
