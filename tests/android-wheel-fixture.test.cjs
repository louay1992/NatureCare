const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { company, id } = require('./goals-fixture.cjs');

test('Android wheel fixture accepts an actual delivered sale on the production migration chain', async () => {
  const c = await company('aw');
  try {
    await c.marketer('Mira', id(20), id(120), 'Mira', '0900000301', c.teams.A, 'sup');
    await c.sell('Mira', id(800));
    const script = fs.readFileSync(path.join(__dirname, 'acceptance/android_journey.py'), 'utf8');
    const section = script.split('@step(WHEEL_STEP)')[1].split('\ndef box(')[0];
    const template = section.match(/psql\("""([\s\S]*?)""" % \(([^\n]+)\)\)/);
    assert.ok(template, 'The actual Android campaign fixture must be tested');
    const values = { campaign: id(701), cash: id(702), points: id(703), 'fx["deviceUser"]': c.who('Mira').uid };
    const args = template[2].split(',').map((value) => values[value.trim()]);
    assert.ok(args.every(Boolean), 'Every SQL fixture argument is known');
    let index = 0;
    const sql = template[1].replace(/%s/g, () => args[index++]);
    await c.db.exec('reset role');
    await c.db.exec(sql);
    const earlier = await c.call('Mira', 'select public.marketer_reward_wheel()');
    assert.deepEqual([earlier.progress, earlier.spins], [0, 0], 'sales before activation cannot unlock the Android fixture');
    // android_journey.py submits and delivers a fresh order after installing the campaign.
    await c.sell('Mira', id(704));
    const wheel = await c.call('Mira', 'select public.marketer_reward_wheel()');
    assert.equal(wheel.campaign, id(701));
    assert.equal(wheel.progress, 1);
    assert.equal(wheel.spins, 1);
    assert.deepEqual(wheel.prizes.map((prize) => prize.kind), ['cash', 'points']);
    const draw = await c.call('Mira', 'select public.marketer_spin_reward_wheel($1,$2)', [wheel.campaign, wheel.next_request]);
    assert.ok(draw.draw.id);
  } finally {
    await c.db.close();
  }
});
