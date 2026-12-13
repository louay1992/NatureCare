// «نائبة المشرفة»: a decision is bound to what she reviewed (review round of PR #355, NC355-83/84/60). A promotion
// carries the team its preview named and is refused once the marketer has left it; a removal carries the term she saw
// ending and leaves any later appointment alone when it is sent again.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a promotion confirmed after a transfer is refused: no term, notice or split on the team she joined', async()=>{
 const c=await company('sda');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m3',id(63),id(73),'Huda','0933000073',c.teams.B,'sup');
 const preview=await c.call('sup','select supervisor_deputy_preview($1,$2)',[c.members.m1,20]);
 assert.equal(preview.team_id,c.teams.A);
 await c.call('sup','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.m1,c.teams.B,'قرب السكن']);
 await assert.rejects(c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,preview.team_id]),
  e=>/انتقلت هذه المسوّقة إلى فريق آخر منذ المعاينة/.test(e.message));
 assert.equal(await c.count('select count(*) n from naturecare_private.team_deputy_terms'),0);
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title like 'ترفيع%'",[c.members.m1]),0);
 const o=await c.place('m3',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o);
 assert.equal(await c.count("select count(*) n from naturecare_private.ledger_entries where role='team_deputy'"),0,'no deputy share on B');
 const fresh=await c.call('sup','select supervisor_deputy_preview($1,$2)',[c.members.m1,20]);
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(902),c.members.m1,20,fresh.team_id]);
 assert.deepEqual([term.team_id,term.state],[c.teams.B,'pending'],'a new preview on her new team can be confirmed');
});

test('the same promotion sent again answers its term as it is now: still waiting, or cancelled by a transfer since', async()=>{
 const c=await company('sdb');
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const send=()=>c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.A]);
 const saved=await send();
 const again=await send();
 assert.deepEqual([again.id,again.team_id,again.state,again.effective_at],[saved.id,c.teams.A,'pending',saved.effective_at],
  'an unchanged retry reuses the term that is still valid');
 await c.call('sup','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.m1,c.teams.B,'قرب السكن']);
 const late=await send();
 assert.deepEqual([late.id,late.team_id,late.state,late.close_reason],[saved.id,c.teams.A,'cancelled','transferred']);
 assert.equal(await c.count('select count(*) n from naturecare_private.team_deputy_terms where cancelled_at is null and ended_at is null'),0);
 await assert.rejects(c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.B]),
  /استُخدم لعملية أخرى/,'the same key on another team is another operation');
});

test('a removal sent again after a replacement is appointed leaves her post, her notices and the first reason alone', async()=>{
 const c=await company('sdc');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const first=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.A]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[first.id]);
 const remove=(term,reason)=>c.call('sup','select supervisor_deputy_remove($1,$2,$3)',[c.teams.A,reason,term]);
 const ended=await remove(first.id,'تنظيم الفريق');
 assert.equal(ended.history[0].state,'ended');
 const next=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(902),c.members.m2,25,c.teams.A]);
 const ending="select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='انتهاء منصب نائبة المشرفة'";
 const before=await c.count('select count(*) n from naturecare_private.leader_notices where user_id=$1',[c.who('sup').uid]);
 const replay=await remove(first.id,'سبب آخر');
 assert.deepEqual([replay.pending?.id,replay.pending?.state],[next.id,'pending'],'the replacement keeps her post');
 assert.equal(await c.count(ending,[c.members.m2]),0,'and is told nothing');
 assert.equal(await c.count(ending,[c.members.m1]),1,'the first deputy was told once');
 assert.equal(await c.count('select count(*) n from naturecare_private.leader_notices where user_id=$1',[c.who('sup').uid]),before);
 assert.equal((await c.raw('select close_note from naturecare_private.team_deputy_terms where id=$1',[first.id]))[0].close_note,'تنظيم الفريق');
 await assert.rejects(c.call('supB','select supervisor_deputy_remove($1,$2,$3)',[c.teams.A,'',next.id]),/غير مسموح/);
 await assert.rejects(c.call('sup','select supervisor_deputy_remove($1,$2,$3)',[c.teams.A,'',id(999)]),/لا نائبة في الفريق/);
});

test('a rate change confirmed after another deputy took over is refused: no term, notice or split change for her', async()=>{
 const c=await company('sdd');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 await c.marketer('m3',id(63),id(73),'Huda','0933000073',c.teams.A,'sup');
 const promote=async(key,member)=>{
  const t=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[key,member,20,c.teams.A]);
  await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[t.id]);return t;};
 const first=await promote(id(901),c.members.m1);
 const preview=await c.call('sup','select supervisor_deputy_rate_preview($1,$2)',[c.teams.A,30]);
 assert.deepEqual([preview.term_id,preview.member_id],[first.id,c.members.m1]);
 await c.call('sup','select supervisor_deputy_remove($1,$2,$3)',[c.teams.A,'',first.id]);
 const next=await promote(id(902),c.members.m2);
 await assert.rejects(c.call('sup','select supervisor_deputy_rate($1,$2,$3,$4)',[id(903),c.teams.A,30,preview.term_id]),
  e=>/تغيّرت نائبة الفريق أو نسبتها منذ المعاينة/.test(e.message));
 assert.equal(await c.count("select count(*) n from naturecare_private.team_deputy_terms where kind='rate'"),0);
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title like 'تغيير نسبة%'",[c.members.m2]),0);
 const o=await c.place('m3',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o);
 const credit=await c.raw("select coalesce(sum(amount),0) s from naturecare_private.ledger_entries where role='team_deputy' and user_id=$1",[id(72)]);
 assert.equal(Number(credit[0].s),2000,'her 20% of the 10,000 supervision, unchanged');
 const fresh=await c.call('sup','select supervisor_deputy_rate_preview($1,$2)',[c.teams.A,30]);
 assert.equal(fresh.term_id,next.id);
 const saved=await c.call('sup','select supervisor_deputy_rate($1,$2,$3,$4)',[id(904),c.teams.A,30,fresh.term_id]);
 assert.deepEqual([saved.kind,saved.member_id,saved.state,Number(saved.rate)],['rate',c.members.m2,'pending',30]);
 const again=await c.call('sup','select supervisor_deputy_rate($1,$2,$3,$4)',[id(904),c.teams.A,30,fresh.term_id]);
 assert.equal(again.id,saved.id,'the same operation sent again answers its term');
});

test('a removal opened on a waiting rate change that was cancelled since asks again while the post still earns', async()=>{
 const c=await company('sde');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m3',id(63),id(73),'Huda','0933000073',c.teams.A,'sup');
 const post=await c.call('sup','select supervisor_deputy_promote($1,$2,$3,$4)',[id(901),c.members.m1,20,c.teams.A]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[post.id]);
 const change=await c.call('sup','select supervisor_deputy_rate($1,$2,$3,$4)',[id(902),c.teams.A,30,post.id]);
 const shown=(await c.call('sup','select supervisor_member_profile($1)',[c.members.m1])).deputy;
 assert.equal(shown.id,change.id,'her file shows the waiting change');
 await c.call('sup','select supervisor_deputy_cancel($1)',[change.id]);
 const remove=term=>c.call('sup','select supervisor_deputy_remove($1,$2,$3)',[c.teams.A,'',term]);
 await assert.rejects(remove(shown.id),e=>/أُلغي تغيير النسبة منذ فتحتِ التأكيد والنيابة ما زالت سارية/.test(e.message));
 const state=await c.call('sup','select supervisor_deputy_state($1)',[c.teams.A]);
 assert.deepEqual([state.current?.id,Number(state.current?.rate)],[post.id,20],'the post is untouched');
 const ended=await remove(post.id);
 assert.equal(ended.current,null,'confirmed again on the post in force, it ends');
 const o=await c.place('m3',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o);
 assert.equal(await c.count("select count(*) n from naturecare_private.ledger_entries where role='team_deputy'"),0,'nothing for her after it ended');
 assert.equal((await remove(shown.id)).current,null,'the cancelled change sent again once the post ended changes nothing');
});
