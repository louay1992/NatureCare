const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const {bootstrap,claims,id}=require('./database-fixture.cjs');
const {transferFixture}=require('./marketer-transfer-fixture.cjs');

test('transition switch, verified identity, help and actual entries are independent',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  await db.exec("insert into commerce_settings(supervisor_min,supervisor_max) values(0,10)");
  const f=await transferFixture(db),one=f.one;
  const {ticket}=await f.issue(1,1),[row]=await f.claim(ticket);
  const lead=await one('select supervisor_auth_id from public.sales_teams where id=$1',[f.team]);
  assert.ok(lead);
  const uid=id(882002),sid=id(882003);
  await db.query(...f.login(row,uid));
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid,uid]);
  const as=async(role,user=f.owner,aal='aal2')=>{
    await db.exec('reset role;set role '+role);
    await one("select set_config('request.jwt.claims',$1,false)",[claims('transfer-owner@example.test',user,{aal,session:user===uid?sid:user})]);
  };
  const secret=randomBytes(32).toString('hex'),tag=createHash('sha256').update(secret).digest('hex').slice(0,20);
  const mode=(channel='web',proof=null)=>one('select sales_login_mode($1,$2)',[channel,proof]);
  const save=(rev,op,details={})=>one('select owner_transition_change($1,$2,$3)',[rev,op,details]);
  const report=()=>one('select owner_transition_report()');
  const start=(phone=row.phone)=>one("select transition_start('web',null,$1,'transition-client-key')",[phone]);
  const verify=async c=>(await one('select marketer_otp_verify($1,$2,null,null)',[c.challenge,c.code])).ticket;
  const resolve=(t,help=false)=>one('select transition_route($1,$2)',[t,help]);
  await as('anon');
  assert.equal(await mode(),false);
  await assert.rejects(start(),/permission denied/);
  await assert.rejects(report(),/permission denied/);
  await as('authenticated',uid);
  await assert.rejects(report(),/OWNER_ONLY/);
  await as('authenticated',f.owner,'aal1');
  await assert.rejects(save(0,'preview',{tag}));
  await as('authenticated');
  await save(0,'preview',{tag});
  assert.equal(await mode('web',secret),true);
  assert.equal(await mode(),false);
  await assert.rejects(save(0,'stop'));
  await save(1,'configure',{channels:['web'],start:'2099-01-01T10:00:00+03:00'});
  assert.equal(await mode(),false);
  await save(2,'configure',{channels:['web','marketer']});
  assert.equal(await mode(),true);
  assert.equal(await mode('supervisor'),false);
  await as('service_role');
  const c=await start();
  assert.equal((await resolve('invalid')).code,'expired');
  const t=await verify(c);
  assert.equal((await resolve(t)).step,'activate');
  assert.equal((await resolve(t)).team,'Fixture');
  const leader=await verify(await start('0936600001'));
  // The shared fixture seeds a verified session. Compare to the same imported role before its first sign-in.
  assert.equal((await resolve(leader)).step,'password');
  await db.exec('reset role');
  await db.query('delete from naturecare_private.otp_verified_sessions where user_id=$1',[lead]);
  await as('service_role');
  const supervisor=await resolve(leader);
  assert.equal(supervisor.step,'activate');
  assert.equal(supervisor.role,'supervisor');
  assert.equal(supervisor.team,'Fixture');
  const unknown=await verify(await start('0936600032'));
  assert.equal((await resolve(unknown)).step,'new');
  assert.equal((await resolve(unknown,true)).step,'sent');
  assert.equal((await resolve(unknown)).code,'expired');
  await as('authenticated');
  await save(3,'stop');
  assert.equal((await report()).outstanding,1);
  await save(4,'resolve',{id:(await report()).requests[0].id});
  assert.equal((await report()).outstanding,0);
  assert.equal((await report()).entered,0);
  await as('service_role');
  assert.equal((await start()).code,'mode_off');
  assert.equal((await one("select marketer_otp_ticket_use($1,'reset',null)",[t])).ok,true);
  await one('select transition_password_set($1)',[uid]);
  await as('authenticated',uid);
  await one('select transition_entered()');
  await as('authenticated');
  assert.equal((await report()).entered,0);
  await save(4,'configure',{channels:['web']});
  await as('service_role');
  const again=await verify(await start());
  assert.equal((await resolve(again)).step,'password');
  const claim=(user)=>one('select transition_claim($1,$2,$3)',[again,user,sid]);
  assert.equal((await claim(lead)).ok,false);
  assert.equal((await claim(uid)).ok,true);
  assert.equal((await claim(uid)).ok,false);
  await as('authenticated',uid);
  await one('select transition_entered()');await one('select transition_entered()');
  await as('authenticated');
  const r=await report();
  assert.equal(r.total,2);assert.equal(r.entered,1);
  assert.equal(r.teams[0].entered,1);
 }finally{await db.close();}
});

test('transition dashboard limits owner access, finds Arabic team numbers and shows actual thresholds',async()=>{
 const {milestone,transitionLink,transitionPage,teamRows}=await import('../console-transition.js');
 for(const state of [{isOwner:false},{isOwner:true,scoped:true}]){
  assert.equal(transitionLink(state),'');assert.equal(transitionPage({...state,transition:{open:true}}),'');
 }
 for(const [entered,expected] of [[899,0],[900,90],[949,90],[950,95],[989,95],[990,99],[1000,99]])
   assert.equal(milestone({entered,total:1000}),expected);
 assert.equal(milestone({entered:0,total:0}),0);
 const teams=teamRows({teams:[{team_no:320,name:'<img>',entered:1,total:2},{team_no:423,name:'Other'}]},'٣٢٠');
 assert.match(teams,/320/);assert.match(teams,/&lt;img&gt;/);assert.doesNotMatch(teams,/Other|<img>/);
});
