// Seasonal ambience on the NatureCare Plus membership card (supabase/migrations/20261206160000_seasonal_ambience.sql):
// fifteen scenes managed from the console («الكتالوج ← واجهة التطبيقات ← الأجواء الموسمية»), chosen and timed by the
// server for each marketer. Asia/Damascus wall time, start included and end excluded; the global pause beats everything;
// then a timed manual activation, a public occasion (in the order the administration sets), the member's own join
// anniversary, and the weather. Drafts never reach the app. Reading needs the catalogue section; writing needs it with
// edit rights, checked by the server, and every change is recorded with who made it.
// The console's simulation (console-ambience-core.js) must pick exactly what the server picks: the last test compares
// both on the same states and instants.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount}=require('./database-fixture.cjs');

const SCENES=['snow','rain','ramadan','eid_fitr','eid_adha','mawlid','christmas','new_year','mothers_day','hijri_new_year',
 'liberation_day','easter','spring','founding','membership'];
// Damascus is UTC+3 all year since 2022.
const at=local=>new Date(local+':00+03:00').toISOString();
const email=n=>'ambience'+n+'@example.test';
const people={owner:1,reader:2,writer:3,outsider:4,sara:5,huda:6};

/** A database on the real migration chain with an owner, three scoped administrators and two approved marketers. */
async function ambienceDatabase(){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db);
 for(const n of Object.values(people))await seedAccount(db,email(n),id(n));
 await db.query('insert into public.subscription_owners(user_id) values($1)',[id(people.owner)]);
 await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3),($4,$5,$6),($7,$8,$9)',[
  email(people.reader),id(people.reader),['console:catalogue:read'],email(people.writer),id(people.writer),['console:catalogue:write'],
  email(people.outsider),id(people.outsider),['console:orders:write']]);
 await db.exec(`insert into delivery_provinces(id,name) values('${id(50)}','دمشق');
  insert into sales_teams(id,name,join_code,default_margin) values('${id(51)}','فريق الياسمين','JASMINE26',10);
  insert into marketers(id,name,phone) values('${id(52)}','سارة الأحمد','0933000001'),('${id(53)}','هدى','0933000002');`);
 await db.query(`insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,requested_at,decided_at)
  values($1,$2,$3,'سارة الأحمد','0933000001',$4,'approved',$5,$6,$7),($8,$9,$3,'هدى','0933000002',$4,'approved',$10,$11,$12)`,[
  id(60),id(people.sara),id(51),id(50),id(52),at('2025-12-01T10:00'),at('2025-12-06T14:30'),
  id(61),id(people.huda),id(53),at('2026-03-01T09:00'),at('2026-03-02T09:00')]);
 const as=async n=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email(n),id(n))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 return {db,as,one,members:{sara:id(60),huda:id(61)}};
}

test('seasonal ambience: one scene at a time, timed by the server in Damascus time, managed from the console',async t=>{
 const {db,as,one,members}=await ambienceDatabase();
 const {owner,reader,writer,outsider,sara}=people;
 const admin=()=>one('select admin_ambience()');
 const save=(scene,action,config,until,version)=>one('select admin_ambience_save($1,$2,$3::jsonb,$4,$5)',
  [scene,action,config==null?null:JSON.stringify(config),until??null,version??null]);
 const sceneOf=async scene=>(await admin()).scenes.find(s=>s.scene===scene);
 const versionOf=async scene=>(await sceneOf(scene)).version;
 const settingsVersion=async()=>(await admin()).settings.version;
 // The decision for a member at a given instant (superuser: the RPC itself always uses now()).
 const decide=async(member,when)=>{await db.exec('reset role');return one('select naturecare_private.ambience_for($1,$2)',[member,when]);};
 try{
  await t.test('the feature starts paused with all fifteen scenes off, and the app sees the basic card',async()=>{
   await as(owner);
   const state=await admin();
   assert.equal(state.settings.paused,true);
   assert.deepEqual(state.scenes.map(s=>s.scene).sort(),[...SCENES].sort());
   assert.ok(state.scenes.every(s=>s.enabled===false&&s.manual_until===null&&s.draft===null));
   assert.equal(state.can_edit,true);
   await as(sara);
   const mine=await one('select marketer_ambience()');
   assert.deepEqual([mine.v,mine.scene,mine.reason],[1,null,'paused']);
  });

  await t.test('reading needs the catalogue section; saving needs edit rights, checked by the server',async()=>{
   await as(reader);
   const state=await admin();
   assert.equal(state.can_edit,false);
   await assert.rejects(save('snow','schedule',{intensity:2},null,1),{code:'PT403'});
   await assert.rejects(one('select admin_ambience_pause(false,1)'),{code:'PT403'});
   await assert.rejects(one('select admin_ambience_setup(null,null,1)'),{code:'PT403'});
   await as(outsider);
   await assert.rejects(admin(),{code:'PT403'});
   await as(sara);
   await assert.rejects(admin(),{code:'PT403'});
   await assert.rejects(save('snow','schedule',{intensity:2},null,1),{code:'PT403'});
   await as(writer);
   assert.equal((await admin()).can_edit,true);
  });

  await t.test('a draft stays in the console; scheduling publishes it; the pause beats everything',async()=>{
   await as(writer);
   const draft=await save('rain','draft',{intensity:3},null,await versionOf('rain'));
   assert.deepEqual(draft.scene.draft,{intensity:3});
   assert.equal(draft.scene.enabled,false);
   await as(owner);
   await one('select admin_ambience_pause(false,$1)',[await settingsVersion()]);
   assert.equal((await decide(members.sara,at('2026-11-20T12:00'))).scene,null,'a draft never reaches the app');
   await as(writer);
   const scheduled=await save('rain','schedule',null,null,await versionOf('rain'));
   assert.equal(scheduled.scene.enabled,true);
   assert.equal(scheduled.scene.draft,null,'scheduling publishes the draft');
   assert.deepEqual(scheduled.scene.config,{intensity:3});
   const rain=await decide(members.sara,at('2026-11-20T12:00'));
   assert.equal(rain.scene,'rain');assert.equal(rain.layer,'weather');assert.equal(rain.intensity,3);
   assert.equal(rain.until,null,'weather without a window lasts until stopped');
   await as(owner);
   await one('select admin_ambience_pause(true,$1)',[await settingsVersion()]);
   const paused=await decide(members.sara,at('2026-11-20T12:00'));
   assert.equal(paused.scene,null);assert.equal(paused.reason,'paused');
   await one('select admin_ambience_pause(false,$1)',[await settingsVersion()]);
   assert.equal((await decide(members.sara,at('2026-11-20T12:00'))).scene,'rain','resumed as it was');
  });

  await t.test('stopping the rain while the app is open removes it at the next read',async()=>{
   await as(sara);
   assert.equal((await one('select marketer_ambience()')).scene,'rain');
   await as(writer);
   await save('rain','stop',null,null,await versionOf('rain'));
   await as(sara);
   assert.equal((await one('select marketer_ambience()')).scene,null);
   const rain=await sceneOf('rain').catch(()=>null);
   assert.equal(rain,null,'a marketer cannot read the console state');
   await as(writer);
   const stopped=await sceneOf('rain');
   assert.equal(stopped.enabled,false);assert.deepEqual(stopped.config,{intensity:3},'stopping keeps the settings');
  });

  await t.test('Liberation Day runs from the start of 8 December to the start of 9 December in Damascus, every year',async()=>{
   await as(writer);
   await save('liberation_day','schedule',{windows:[{start:'2026-12-08T00:00',end:'2026-12-09T00:00',yearly:true}]},null,await versionOf('liberation_day'));
   assert.equal((await decide(members.sara,'2026-12-07T20:59:59Z')).scene,null,'23:59:59 on 7 December in Damascus');
   const open=await decide(members.sara,'2026-12-07T21:00:00Z');
   assert.equal(open.scene,'liberation_day');assert.equal(open.layer,'occasion');
   assert.equal(Date.parse(open.until),Date.parse('2026-12-08T21:00:00Z'));
   assert.equal(open.cycle,'liberation_day@2026-12-08T00:00');
   assert.equal((await decide(members.sara,'2026-12-08T20:59:59Z')).scene,'liberation_day');
   assert.equal((await decide(members.sara,'2026-12-08T21:00:00Z')).scene,null,'the end is excluded');
   const next=await decide(members.sara,at('2027-12-08T09:00'));
   assert.equal(next.scene,'liberation_day');assert.equal(next.cycle,'liberation_day@2027-12-08T00:00');
   const before=await decide(members.sara,at('2026-12-07T18:00'));
   assert.equal(Date.parse(before.next_check),Date.parse('2026-12-07T21:00:00Z'),'the app asks again when the day starts');
  });

  await t.test('snow against Liberation Day: the occasion wins, unless the snow is activated by hand for a time',async()=>{
   await as(writer);
   await save('snow','schedule',{intensity:2},null,await versionOf('snow'));
   assert.equal((await decide(members.sara,at('2026-12-07T12:00'))).scene,'snow');
   assert.equal((await decide(members.sara,at('2026-12-08T12:00'))).scene,'liberation_day');
   assert.equal((await decide(members.sara,at('2026-12-09T00:00'))).scene,'snow','the snow comes back after the day');
   const until=new Date(Date.now()+2*3600_000).toISOString();
   await save('snow','activate',null,until,await versionOf('snow'));
   const manual=await decide(members.sara,new Date(Date.now()+3600_000).toISOString());
   assert.equal(manual.scene,'snow');assert.equal(manual.layer,'manual');assert.equal(Date.parse(manual.until),Date.parse(until));
   await assert.rejects(save('snow','activate',null,new Date(Date.now()+40*86400_000).toISOString(),await versionOf('snow')),/30/);
   await assert.rejects(save('snow','activate',null,new Date(Date.now()-60_000).toISOString(),await versionOf('snow')),{code:'PT400'});
   await save('snow','stop',null,null,await versionOf('snow'));
   const stopped=await sceneOf('snow');
   assert.equal(stopped.manual_until,null);assert.equal(stopped.enabled,false);
  });

  await t.test('from Ramadan to Eid al-Fitr: the decision moves at the boundary and the app is told when',async()=>{
   await as(writer);
   await save('ramadan','schedule',{windows:[{start:'2027-02-08T00:00',end:'2027-03-10T00:00'}]},null,await versionOf('ramadan'));
   await save('eid_fitr','schedule',{windows:[{start:'2027-03-10T00:00',end:'2027-03-13T00:00'}]},null,await versionOf('eid_fitr'));
   const ramadan=await decide(members.sara,at('2027-03-09T23:00'));
   assert.equal(ramadan.scene,'ramadan');
   assert.equal(Date.parse(ramadan.until),Date.parse(at('2027-03-10T00:00')));
   assert.equal(Date.parse(ramadan.next_check),Date.parse(at('2027-03-10T00:00')));
   const fitr=await decide(members.sara,at('2027-03-10T00:00'));
   assert.equal(fitr.scene,'eid_fitr');assert.equal(fitr.first_name,'سارة');
  });

  await t.test('overlapping public occasions follow the order the administration sets',async()=>{
   await as(writer);
   await save('mothers_day','schedule',{windows:[{start:'2027-03-09T00:00',end:'2027-03-12T00:00'}]},null,await versionOf('mothers_day'));
   assert.equal((await decide(members.sara,at('2027-03-11T10:00'))).scene,'eid_fitr','Eid comes first by default');
   const occasions=(await admin()).scenes.filter(s=>s.kind==='occasion').sort((a,b)=>a.rank-b.rank).map(s=>s.scene);
   const order=['mothers_day',...occasions.filter(s=>s!=='mothers_day')];
   await one('select admin_ambience_setup(null,$1,$2)',[order,await settingsVersion()]);
   assert.equal((await decide(members.sara,at('2027-03-11T10:00'))).scene,'mothers_day');
   await assert.rejects(one('select admin_ambience_setup(null,$1,$2)',[['snow','ramadan'],await settingsVersion()]),{code:'PT400'});
   await assert.rejects(one('select admin_ambience_setup(null,$1,$2)',[[...order.slice(1),order[1]],await settingsVersion()]),{code:'PT400'});
  });

  await t.test('the join anniversary shows to its own account only, after a full year, between the occasions and the weather',async()=>{
   await as(writer);
   await save('membership','schedule',{days:3},null,await versionOf('membership'));
   const day=at('2026-12-06T09:00');
   const mine=await decide(members.sara,day);
   assert.equal(mine.scene,'membership');assert.equal(mine.layer,'membership');assert.equal(mine.years,1);
   assert.equal(mine.cycle,'membership@2026');
   assert.equal(Date.parse(mine.until),Date.parse(at('2026-12-09T00:00')));
   assert.equal((await decide(members.huda,day)).scene,null,'Huda joined in March 2026: no anniversary yet');
   assert.equal((await decide(members.sara,at('2026-12-05T23:59'))).scene,null);
   assert.equal((await decide(members.sara,at('2026-12-08T09:00'))).scene,'liberation_day','a public occasion comes first');
   await save('snow','schedule',{intensity:1},null,await versionOf('snow'));
   assert.equal((await decide(members.sara,at('2026-12-07T09:00'))).scene,'membership','the anniversary comes before the weather');
   assert.equal((await decide(members.huda,at('2026-12-07T09:00'))).scene,'snow');
   assert.equal((await decide(members.huda,at('2027-03-02T12:00'))).scene,'ramadan','Huda\'s first anniversary falls in Ramadan 2027');
   assert.equal((await decide(members.huda,at('2028-03-02T12:00'))).years,2,'her second, in March 2028');
   await save('snow','stop',null,null,await versionOf('snow'));
  });

  await t.test('New Year shows the year of its own schedule, the Hijri year comes from its schedule, Easter can have two windows',async()=>{
   await as(writer);
   await save('new_year','schedule',{windows:[{start:'2026-12-31T18:00',end:'2027-01-02T00:00',yearly:true}]},null,await versionOf('new_year'));
   assert.equal((await decide(members.sara,at('2026-12-31T20:00'))).year,2027);
   assert.equal((await decide(members.sara,at('2028-01-01T10:00'))).year,2028);
   await assert.rejects(save('hijri_new_year','schedule',{windows:[{start:'2027-06-06T00:00',end:'2027-06-08T00:00'}]},null,await versionOf('hijri_new_year')),/الهجرية/);
   await save('hijri_new_year','schedule',{windows:[{start:'2027-06-06T00:00',end:'2027-06-08T00:00',year:1449}]},null,await versionOf('hijri_new_year'));
   assert.equal((await decide(members.sara,at('2027-06-07T10:00'))).year,1449);
   await save('easter','schedule',{windows:[{start:'2027-03-28T00:00',end:'2027-03-29T00:00',label:'الفصح الغربي'},
    {start:'2027-05-02T00:00',end:'2027-05-03T00:00',label:'الفصح الشرقي'}]},null,await versionOf('easter'));
   const west=await decide(members.sara,at('2027-03-28T10:00')),east=await decide(members.sara,at('2027-05-02T10:00'));
   assert.equal(west.scene,'easter');assert.equal(west.label,'الفصح الغربي');
   assert.equal(east.scene,'easter');assert.equal(east.label,'الفصح الشرقي');
   assert.equal((await decide(members.sara,at('2027-04-10T10:00'))).scene,null);
  });

  await t.test('the founding anniversary comes from the trusted founding date and counts the years',async()=>{
   await as(writer);
   await assert.rejects(save('founding','schedule',{},null,await versionOf('founding')),/التأسيس/);
   await assert.rejects(one('select admin_ambience_setup($1::date,null,$2)',['2099-01-01',await settingsVersion()]),{code:'PT400'});
   await one('select admin_ambience_setup($1::date,null,$2)',['2024-04-15',await settingsVersion()]);
   await save('founding','schedule',{story:[{title:'البذرة',body:'بدأنا من دمشق',image_url:'https://cdn.example/seed.png'}]},null,await versionOf('founding'));
   const day=await decide(members.sara,at('2027-04-15T08:00'));
   assert.equal(day.scene,'founding');assert.equal(day.years,3);assert.equal(day.story[0].title,'البذرة');
   assert.equal((await decide(members.sara,at('2027-04-16T00:00'))).scene,null);
   await assert.rejects(save('founding','draft',{story:[{title:'x',body:'y',image_url:'http://cdn.example/a.png'}]},null,await versionOf('founding')),{code:'PT400'});
  });

  await t.test('stored values are checked: windows, texts, intensity and versions',async()=>{
   await as(writer);
   const v=await versionOf('christmas');
   for(const bad of [{windows:[{start:'2026-12-25',end:'2026-12-26'}]},{windows:[{start:'2026-12-26T00:00',end:'2026-12-25T00:00'}]},
    {windows:[{start:'2026-12-01T00:00',end:'2027-03-01T00:00'}]},{windows:[{start:'2026-02-30T00:00',end:'2026-03-01T00:00'}]},
    {title:'x'.repeat(41)},{intensity:2},{unknown:true},{greeting:'سطر\u0007'}])
    await assert.rejects(save('christmas','draft',bad,null,v),{code:'PT400'},JSON.stringify(bad));
   await assert.rejects(save('snow','draft',{intensity:4},null,await versionOf('snow')),{code:'PT400'});
   await assert.rejects(save('christmas','schedule',{},null,v),/موعداً/);
   await save('christmas','draft',{title:'ميلاد مجيد',windows:[{start:'2026-12-24T18:00',end:'2026-12-26T00:00',yearly:true}]},null,v);
   await assert.rejects(save('christmas','draft',{title:'ميلاد'},null,v),{code:'PT409'},'a stale version is refused');
   await assert.rejects(save('nowruz','draft',{},null,1),{code:'PT404'});
   await assert.rejects(save('christmas','publish',{},null,v+1),{code:'PT400'});
  });

  await t.test('every change is recorded with who made it and when',async()=>{
   await as(owner);
   const audit=(await admin()).audit;
   assert.ok(audit.length>=10);
   const last=audit[0];
   assert.equal(last.action,'draft');assert.equal(last.scene,'christmas');assert.equal(last.actor,email(writer));
   assert.ok(Date.parse(last.at)<=Date.now());
   assert.ok(audit.some(a=>a.action==='resume'&&a.actor===email(owner)));
   assert.ok(audit.some(a=>a.action==='pause'&&a.actor===email(owner)));
   assert.ok(audit.some(a=>a.action==='setup'&&a.after.founded_on==='2024-04-15'));
   assert.equal((await sceneOf('christmas')).updated_by,email(writer));
  });

  await t.test('the console simulation picks exactly what the server picks',async()=>{
   const core=await import('../console-ambience-core.js');
   assert.deepEqual(core.SCENES.map(s=>s.id).sort(),[...SCENES].sort());
   const states=[
    {paused:false,founded_on:'2024-04-15',scenes:{
     snow:{enabled:true,rank:10,config:{intensity:3}},rain:{enabled:true,rank:20,config:{windows:[{start:'2027-01-10T06:00',end:'2027-01-12T06:00'}]}},
     liberation_day:{enabled:true,rank:30,config:{windows:[{start:'2026-12-08T00:00',end:'2026-12-09T00:00',yearly:true}]}},
     new_year:{enabled:true,rank:90,config:{windows:[{start:'2026-12-31T18:00',end:'2027-01-02T00:00',yearly:true}]}},
     ramadan:{enabled:true,rank:40,config:{windows:[{start:'2027-02-08T00:00',end:'2027-03-10T00:00'}]}},
     eid_fitr:{enabled:true,rank:10,config:{windows:[{start:'2027-03-10T00:00',end:'2027-03-13T00:00'}]}},
     mothers_day:{enabled:true,rank:5,config:{windows:[{start:'2027-03-21T00:00',end:'2027-03-22T00:00',yearly:true}]}},
     hijri_new_year:{enabled:true,rank:80,config:{windows:[{start:'2027-06-06T00:00',end:'2027-06-08T00:00',year:1449}]}},
     easter:{enabled:true,rank:70,config:{windows:[{start:'2027-03-28T00:00',end:'2027-03-29T00:00',label:'الفصح الغربي'},{start:'2027-05-02T00:00',end:'2027-05-03T00:00',label:'الفصح الشرقي'}]}},
     founding:{enabled:true,rank:110,config:{}},membership:{enabled:true,rank:0,config:{days:3}},
     christmas:{enabled:false,rank:60,config:{windows:[{start:'2026-12-24T18:00',end:'2026-12-26T00:00',yearly:true}]},manual_since:at('2026-12-07T10:00'),manual_until:at('2026-12-07T14:00')},
    }},
    {paused:true,founded_on:null,scenes:{snow:{enabled:true,rank:10,config:{}}}},
    {paused:false,founded_on:null,scenes:{rain:{enabled:true,rank:20,config:{}},spring:{enabled:false,rank:120,config:{}},
     membership:{enabled:false,rank:0,config:{},manual_since:at('2027-03-20T00:00'),manual_until:at('2027-03-25T00:00')},
     new_year:{enabled:false,rank:90,config:{},manual_since:at('2028-12-31T20:00'),manual_until:at('2029-01-01T03:00')}}},
   ];
   const members=[null,{joined_at:at('2025-12-06T14:30'),first_name:'سارة'},{joined_at:at('2024-02-29T08:00'),first_name:'هدى'},{joined_at:at('2026-12-30T08:00'),first_name:''}];
   const instants=['2026-12-06T09:00','2026-12-07T11:00','2026-12-07T23:59','2026-12-08T00:00','2026-12-31T19:00','2027-01-01T23:59',
    '2027-01-11T08:00','2027-02-28T10:00','2027-03-01T00:00','2027-03-09T23:59','2027-03-10T00:00','2027-03-21T12:00','2027-03-22T09:00',
    '2027-04-15T00:00','2027-05-02T23:59','2027-06-07T12:00','2027-12-08T12:00','2028-02-28T12:00','2028-02-29T12:00','2028-12-31T23:00'].map(at);
   const pick=d=>({scene:d.scene,layer:d.layer??null,reason:d.reason??null,cycle:d.cycle??null,year:d.year??null,years:d.years??null,label:d.label??null,
    until:d.until?Date.parse(d.until):null,next_check:d.next_check?Date.parse(d.next_check):null});
   await db.exec('reset role');
   let compared=0;
   for(const state of states)for(const member of members)for(const instant of instants){
    const sql=await one('select naturecare_private.ambience_decide($1::jsonb,$2,$3::jsonb)',[JSON.stringify(core.serverState(state)),instant,member&&JSON.stringify(member)]);
    const js=core.decide(state,new Date(instant),member);
    assert.deepEqual(pick(js),pick(sql),JSON.stringify({instant,member,paused:state.paused}));
    compared++;
   }
   assert.equal(compared,states.length*members.length*instants.length);
  });
 }finally{await db.close();}
});
