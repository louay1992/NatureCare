const {test} = require('node:test');
const assert = require('node:assert/strict');
const {company} = require('./goals-fixture.cjs');

test('the balance cart and a personal sale start on the same primary team, independent of alphabetical order', async () => {
  const c = await company('bal');
  try {
    const sup = c.who('sup').uid;
    const context = role => c.call(role, 'select supervisor_personal_order_context()');
    await assert.rejects(context('manager'));
    await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2', [sup,c.teams.B]);
    await c.raw('insert into naturecare_private.supervisor_profiles(user_id,primary_team_id) values ($1,$2) on conflict (user_id) do update set primary_team_id=excluded.primary_team_id', [sup,c.teams.B]);
    const current = await context('sup');
    assert.equal(current.team_id, c.teams.B);
    assert.equal(current.role, 'supervisor');
    assert.equal(current.teams.length, 2);
    assert.equal(current.team_id, (await c.call('sup','select supervisor_storefront_catalog()')).team_id);
    await assert.rejects(context('supB'));
    await c.raw('update sales_teams set active=false where id=$1', [c.teams.B]);
    assert.equal((await context('sup')).team_id, c.teams.A);
    await c.raw('update sales_teams set active=false where id=$1', [c.teams.A]);
    await assert.rejects(context('sup'));
  } finally { await c.db.close(); }
});
