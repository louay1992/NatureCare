// Optional scale check: node tests/plus-goal-pages-perf.cjs. Synthetic PGlite data only.
// Keep wall-clock timings diagnostic: the number of returned rows is the invariant.
const { company } = require('./goals-fixture.cjs');
const assert = require('node:assert/strict');

(async () => {
  const c = await company('perfpg');
  try {
    const n = 20000;
    await c.raw(`insert into sales_teams(name,join_code,default_margin,active)
      select 'فريق '||i,(120000+i)::text,5,true from generate_series(1,800) i`);
    await c.raw(`insert into marketer_memberships(team_id,name,phone,province_id,status)
      select t.id,'حساب '||(i%67),'0931'||lpad(i::text,6,'0'),$2,'approved'
      from generate_series(1,$1::int) i join sales_teams t on t.join_code=(120001+(i-1)/25)::text`, [n,c.province]);
    await c.raw(`insert into marketer_sales_goals(title,reward,target,starts_at,ends_at,active,metric)
      select 'هدف '||i,'هدية',2,now()-interval '2 days',now()+interval '1 day',true,'orders'
      from generate_series(1,5) i`);
    await c.raw('analyze marketer_memberships');
    for (const offset of [null,50000,100000,0,null]) {
      const started = performance.now();
      const data = offset === null ? await c.call('admin','select admin_marketer_programme()')
        : await c.call('admin','select admin_club_goal_page($1)',[offset]);
      const {total,limit,offset:current} = data.goal_page ?? data;
      const rows = data.goal_results ?? data.rows;
      console.log({offset,ms:Math.round(performance.now()-started),total,limit,current,rows:rows.length,bytes:Buffer.byteLength(JSON.stringify(data))});
      assert.equal(total,(n+2)*5);
      assert.equal(current,offset ?? 0);
      assert.equal(limit,25);
      assert.equal(rows.length,Math.min(total-current,25));
    }
  } finally {
    await c.db.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
