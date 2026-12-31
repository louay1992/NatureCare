// A switch must never expose an interval where a failed join has already removed the previous membership.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {company,id} = require("./goals-fixture.cjs");

const at = min => new Date(Date.now()+min*60000).toISOString();
test("only an approved member may switch, and both windows must still allow it", async () => {
  const c = await company("tsw");
  await c.marketer("Mira",id(20),id(120),"Mira","0900000301",c.teams.A,"sup");
  await c.marketer("Rana",id(21),id(121),"Rana","0900000302",c.teams.A,"sup");
  await c.marketer("Zeina",id(24),id(124),"Zeina","0900000305",c.teams.B,"supB");
  await c.call("admin","select admin_goal_settings_save($1::jsonb)",[JSON.stringify({team_challenges_enabled:true,challenge_funding_enabled:true,
    challenge_close_policy:"at_target",challenge_value_basis:"company_price",challenge_settle_hours:0})]);
  for (const [i, role] of ["sup","supB"].entries()) {
    await c.call("admin","select earnings_admin_adjust($1,$2,'reward',5000,'رصيد للاختبار')",[id(410+i),c.who(role).uid]);
  }
  const [a,b,x] = [id(900),id(901),id(902)];
  for (const key of [a,b,x]) {
    const role = key === x ? "supB":"sup";
    await c.call(role,"select team_challenge_save($1,$2::jsonb)",[key,JSON.stringify({title:"مبيعات الفريق",metric:"orders",
      target:5,prize:500,starts_at:at(60),join_closes_at:at(180),ends_at:at(1440)})]);
    await c.call(role,"select team_challenge_publish($1)",[key]);
  }
  const move = (actor,prev,next) => c.call(actor,"select team_challenge_switch($1,$2)",[prev,next]);
  const active = async () => (await c.raw("select challenge_id from naturecare_private.team_challenge_members where member_id=$1",[c.members.Mira])).map(r=>r.challenge_id);
  const window = (key,n) => c.raw("update naturecare_private.team_challenges set join_closes_at=$1 where id=$2",[at(n),key]);
  await c.call("Mira","select team_challenge_join($1)",[a]);
  assert.equal((await c.call("Mira","select team_challenges()")).switch_enabled,true);
  await assert.rejects(move("Mira",a,a),/تبديل/);
  await assert.rejects(move("sup",a,b));
  await assert.rejects(move("Rana",a,b),/تغيّرت/);
  await assert.rejects(move("Mira",a,x),/غير متاح/);
  await assert.rejects(c.call("Mira","select team_challenge_join($1)",[b]),/تحدٍّ آخر/);
  await window(b,-1);
  await assert.rejects(move("Mira",a,b),/الانضمام/);
  await window(b,180);
  await window(a,-1);
  await assert.rejects(move("Mira",a,b),/الانسحاب/);
  assert.deepEqual(await active(),[a]);
  await window(a,180);
  // A failure *after* leaving must roll back both the previous membership and its event.
  await c.raw(`create function public.reject_test_switch() returns trigger language plpgsql as $$
    begin raise exception 'test join unavailable'; end $$`);
  await c.raw("create trigger fail_insert before insert on naturecare_private.team_challenge_members for each row execute function public.reject_test_switch()");
  await assert.rejects(move("Mira",a,b),/test join unavailable/);
  assert.deepEqual(await active(),[a]);
  await c.raw("drop trigger fail_insert on naturecare_private.team_challenge_members");
  const receipt = await move("Mira",a,b);
  assert.deepEqual([receipt.previous.id,receipt.previous.joined,receipt.previous.can_join,receipt.next.id,receipt.next.joined],[a,false,false,b,true]);
  await move("Mira",a,b);
  assert.deepEqual(await active(),[b]);
  assert.equal(Number((await c.raw("select count(*) n from naturecare_private.team_challenge_events where kind='left' and challenge_id=$1",[a]))[0].n),1);
  await c.call("admin","select marketer_transfer($1,$2,$3,$4)",[id(800),c.members.Mira,c.teams.B,"قرب السكن"]);
  const transferred = await move("Mira",b,x);
  assert.deepEqual(transferred.previous,{id:b,joined:false},"a former team's names cannot leak");
  assert.deepEqual(await active(),[x]);
  assert.equal(await c.balance("sup"),4000);
  assert.equal(await c.balance("supB"),4500);
});
