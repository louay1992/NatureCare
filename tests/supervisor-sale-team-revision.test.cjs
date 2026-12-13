// «مشرفة NatureCare», review NC355-34: a quote of her own sale is bound to the team it was priced on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('a quote on her primary team is refused once that team changes before the first submit, and a lost reply still returns the order', async()=>{
 const c=await company('tst');
 const sup=c.who('sup').uid;
 await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[sup,c.teams.B]);
 await c.raw('insert into naturecare_private.supervisor_profiles(user_id,primary_team_id) values ($1,$2) on conflict (user_id) do update set primary_team_id=excluded.primary_team_id',[sup,c.teams.A]);
 const items=JSON.stringify([{product_id:id(1),qty:1,profit:0}]);
 const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
 const quote=()=>c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
 const submit=(key,rev)=>c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,rev,c.province,c.area,customer,items]);
 const onA=await quote();
 assert.equal(onA.team_id,c.teams.A);
 const kept=await submit(id(5101),onA.revision);
 await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
 const onB=await quote();
 assert.equal(onB.team_id,c.teams.B);
 assert.notEqual(onB.revision,onA.revision,'the same prices on another team are another quote');
 await assert.rejects(submit(id(5102),onA.revision),/تغيّر/,'the old team quote is refused');
 assert.equal(await c.count('select count(*) n from orders where seller_auth_id=$1',[sup]),1,'nothing is recorded under the new team');
 assert.equal(await submit(id(5101),onA.revision),kept,'a lost reply of the earlier submit still returns its order');
 const o=await submit(id(5103),onB.revision);
 assert.equal((await c.raw('select origin_team_id from orders where id=$1',[o]))[0].origin_team_id,c.teams.B);
});
