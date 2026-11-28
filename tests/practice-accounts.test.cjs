const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('training identities, one-time challenges and cross-account practice delivery',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const {handlePractice}=await import('../netlify/training/accounts.mjs');
 const call=async(action,params={},admin=false)=>db.transaction(tx=>handlePractice(tx,{action,...params},{admin}));
 const people={};let n=0;
 async function create(role,extra={}){
  const phone='000'+String(++n).padStart(7,'0');
  const {account}=await call('create',{name:role,role,phone,password:'Training-Only',...extra},true);
  people[role]=account;return account;
 }
 const login=user=>call('login',{phone:user.phone,password:'Training-Only'});
 async function enter(user){const {challenge}=await login(user);return (await call('verify',{challenge,code:'246810'})).session;}
 try{
  await db.exec(fs.readFileSync('netlify/database/migrations/20261128190500_training_accounts.sql','utf8'));
  await db.exec(fs.readFileSync('netlify/database/migrations/20261128195900_practice_teams.sql','utf8'));
  await db.exec(fs.readFileSync('netlify/database/migrations/20261128223500_practice_team_profile.sql','utf8'));
  await assert.rejects(call('users'),/الإدارة/);
  for(const role of ['manager','deputy','captain','supervisor','admin'])await create(role);
  const marketer=await create('marketer',{supervisor:people.supervisor.id,captain:people.captain.id});
  await assert.rejects(call('login',{phone:marketer.phone,password:'wrong'}),/صحيحة/);
  let {challenge}=await login(marketer);
  await assert.rejects(call('resend',{challenge}),/30/);
  for(let i=0;i<5;i++)assert.equal((await call('verify',{challenge,code:'000000'})).status,401);
  await assert.rejects(call('verify',{challenge,code:'246810'}),/انتهت/);
  ({challenge}=await login(marketer));
  await db.exec("update practice_challenges set issued_at=now()-interval '40 seconds'");
  const renewed=await call('resend',{challenge});
  await assert.rejects(call('verify',{challenge,code:'246810'}),/انتهت/);
  await db.exec("update practice_challenges set expires_at=now()-interval '1 second'");
  await assert.rejects(call('verify',{challenge:renewed.challenge,code:'246810'}),/انتهت/);
  const sessions={};for(const u of Object.values(people))sessions[u.role]=await enter(u);
  const firstTeam={id:crypto.randomUUID(),name:'فريق',join_code:'aaa123',supervisor_id:people.supervisor.id,manager_id:people.manager.id};
  const teamSave=params=>call('save-team',{...firstTeam,...params},true);
  await assert.rejects(call('team-directory'),/الإدارة/);
  await assert.rejects(teamSave({manager_id:people.captain.id}),/الدور/);
  await teamSave({});
  assert.equal((await call('team-directory',{},true)).teams[0].deputy_id,null);
  await teamSave({deputy_id:people.deputy.id});
  await assert.rejects(teamSave({id:crypto.randomUUID()}),/مستخدم/);
  await call('join-team',{session:sessions.marketer,join_code:'aaa123'});
  assert.equal((await call('view',{session:sessions.marketer})).user.team_id,firstTeam.id);
  assert.equal((await call('team-directory',{},true)).teams[0].deputy_id,people.deputy.id);
  const request=crypto.randomUUID(),order={session:sessions.marketer,request,quantity:2};
  await assert.rejects(call('order',order),/غير متاحة/);
  await assert.rejects(call('approve',{session:sessions.manager,id:marketer.id}),/غير متاحة/);
  await call('approve',{session:sessions.supervisor,id:marketer.id});
  const saved=await call('order',order);assert.deepEqual(await call('order',order),saved);
  await assert.rejects(call('order',{...order,quantity:3}),/تغيرت/);
  const {orders}=await call('view',{session:sessions.captain});assert.equal(orders.length,1);
  for(const to of ['in_delivery','delivered'])await call('advance',{session:sessions.captain,id:orders[0].id,to});
  assert.equal((await call('view',{session:sessions.marketer})).orders[0].status,'delivered');
  await call('toggle',{id:marketer.id,active:false},true);await assert.rejects(call('view',{session:sessions.marketer}),/انتهت/);
  const params={team_id:firstTeam.id,request_id:crypto.randomUUID(),captain:people.captain.id,province_name:'دمشق'};
  const added=await create('marketer',params);
  assert.equal((await call('view',{session:await enter(added)})).user.team_id,firstTeam.id);
  assert.equal(added.supervisor,firstTeam.supervisor_id);
  const takeover={team_id:firstTeam.id,request_id:crypto.randomUUID(),province_name:'دمشق',margin:4.5};
  await assert.rejects(create('supervisor',{...takeover,previous_supervisor:crypto.randomUUID()}),/تغيرت/);
  const next=await create('supervisor',{...takeover,previous_supervisor:firstTeam.supervisor_id});
  const view=await call('view',{session:await enter(next)});
  assert.equal(view.teams[0].id,firstTeam.id);assert.equal(Number(view.teams[0].default_margin),4.5);
  assert.ok(view.members.some(m=>m.id===added.id));
  assert.equal((await call('create',{...takeover,name:next.name,role:'supervisor',phone:next.phone,password:'Training-Only',previous_supervisor:firstTeam.supervisor_id},true)).account.id,next.id);
  await db.query('update practice_teams set active=false where id=$1',[firstTeam.id]);
  await assert.rejects(create('marketer',{...params,request_id:crypto.randomUUID()}),/غير متاح/);
  await assert.rejects(call('users',{session:sessions.admin}),/الإدارة/);
 }finally{await db.close();}
});
