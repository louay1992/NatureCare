const {id,seedAccount}=require('./database-fixture.cjs');
const assert=require('node:assert/strict');

// Synthetic accounts only. Shared by the isolated migration test and the PostgreSQL 17 race.
async function transferFixture(db){
 const one=async(q,a=[])=>Object.values((await db.query(q,a)).rows[0]??{})[0];
 const owner=id(881001),lead=id(881002),province=id(881003),team=id(881004),other=id(881005),run=id(881006);
 await seedAccount(db,'transfer-owner@example.test',owner);
 await seedAccount(db,'transfer-lead@example.test',lead);
 await db.query('insert into subscription_owners(user_id) values($1)',[owner]);
 await db.query("insert into delivery_provinces(id,name) values($1,'Transfer fixture')",[province]);
 await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'supervisor','Fixture','0936600001')",[lead,id(881007),owner]);
 await db.query("insert into naturecare_private.transfer_people(supervisor_key,user_id,phone,name,actor) values(90001,$1,'0936600001','Fixture',$2)",[lead,owner]);
 await db.query("insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,active) values($1,'Fixture','TRM111',$2,5,true),($3,'Other','TRM222',null,5,true)",[team,lead,other]);
 await db.query("insert into naturecare_private.transfer_teams(source_id,team_id,supervisor_key,name,original_code) values(80001,$1,90001,'Fixture','old')",[team]);
 await db.query("insert into naturecare_private.marketer_transfer_runs(id,actor,started_at,captured_at,approved_at,source_count,source_high,fingerprint) values($1,$2,now(),now(),now(),30,30,repeat('c',64))",[run,owner]);
 const issue=async(first,count)=>{
   const ticket=first.toString(16).padStart(64,'0');
   const batch=await one(`insert into naturecare_private.marketer_transfer_batches(run_id,ticket_hash,deadline,expected)
     values($1,encode(sha256(convert_to($2,'UTF8')),'hex'),now()+interval '10 minutes',$3) returning id`,[run,ticket,count]);
   await db.query(`insert into naturecare_private.marketer_transfer_rows(run_id,source_id,source_team,team_id,province_id,fingerprint,name,phone,decision,batch_id,request_id)
    select $1,n,80001,$2,$3,repeat('a',64),'Test '||n,'093670'||lpad(n::text,4,'0'),'issued',$4,gen_random_uuid()
    from generate_series($5::int,$6::int) n`,[run,team,province,batch,first,first+count-1]);
   return {ticket,batch};
 };
 const claim=t=>one('select claim_staff_transfer($1)',[t]);
 const login=(row,user)=>[`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
   values($1,$2,now(),$3,$4)`,[user,row.phone+'@sales.naturecare.local',{name:row.name},{nc_transfer:row.request,sales_role:'marketer'}]];
 const fill=n=>db.query(`insert into marketer_memberships(team_id,name,phone,province_id,status)
   select $1,'Seed '||i,'093680'||lpad(i::text,4,'0'),$2,'approved' from generate_series(1,$3::int) i`,[team,province,n]);
 const size=()=>one("select count(*)::int from marketer_memberships where team_id=$1 and status='approved'",[team]);
 const plain=["insert into marketer_memberships(team_id,name,phone,province_id,status) values($1,'Other','0936999999',$2,'approved')",[team,province]];
 return {run,team,other,owner,province,issue,claim,one,login,fill,size,plain};
}

async function race(main,a,b){
 for(const db of [main,a,b]){
  await db.query('reset role');
  await db.query("select set_config('request.jwt.claims','{}',false)");
 }
 await main.query('update commerce_settings set team_capacity=100,team_capacity_warn=95');
 const f=await transferFixture(main);
 await f.fill(99);
 const {ticket}=await f.issue(1,2);
 const claim=client=>client.query('select claim_staff_transfer($1) as members',[ticket]).then(r=>r.rows[0].members);
 const both=await Promise.all([claim(a),claim(b)]);
 assert.deepEqual(both.map(rows=>rows.length).sort(),[0,2]);
 const [first,second]=both.flat();
 // The first import holds the same team lock as ordinary approvals.
 await a.query('begin');
 try {
  await a.query(...f.login(first,id(880031)));
  const blocked=assert.rejects(b.query(...f.plain),/الفريق مكتمل/);
  await a.query('commit');
  await blocked;
 }catch(error){await a.query('rollback');throw error;}
 assert.equal(await f.size(),100);
 const again=await Promise.allSettled([a.query(...f.login(second,id(880032))),b.query(...f.login(second,id(880033)))]);
 assert.equal(again.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(await f.size(),101);
 await assert.rejects(b.query(...f.plain),/الفريق مكتمل/);
}
module.exports={transferFixture,race};
