// Shared by tests/safeupdate-three.test.cjs (PGlite) and tests/safeupdate-three-concurrency.cjs (PostgreSQL 17).
// Supabase loads pg-safeupdate for the role every API request connects with (authenticator): an UPDATE or a DELETE
// without a WHERE raises 21000 there, also inside a security definer function. Neither PGlite nor a plain PostgreSQL
// loads it, so this file holds two stand-ins: a reader of function bodies, and a trigger that refuses at run time.
const fs=require('node:fs');
const path=require('node:path');
const {seedAccount,userId,claims,id}=require('./database-fixture.cjs');

const root=path.join(__dirname,'..');
const MIGRATION='20261222140000_safeupdate_three_functions.sql';
const migration=()=>fs.readFileSync(path.join(root,'supabase/migrations',MIGRATION),'utf8');
const rollback=()=>fs.readFileSync(path.join(root,'docs/verification/safeupdate-three-rollback.sql'),'utf8');
const THREE={
 'public.express_admin(text,jsonb)':'naturecare_private.express_pause',
 'public.nature_ai_control(text,jsonb,jsonb)':'naturecare_private.nature_ai_lab',
 'naturecare_private.rebuild_custody_before_invest()':'naturecare_private.custody_entries',
};

const blank=s=>s.replace(/[^\n]/g,' ');
// Comments and quoted text say nothing about a statement; a dynamic statement (execute '…') is checked as its own text.
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,blank).replace(/--[^\n]*/g,blank);
// Every UPDATE … SET and DELETE FROM of a body whose own level (outside brackets) has no WHERE.
// tests/catalogue-safeupdate.test.cjs reads the whole database with it.
function unguarded(body){
 const text=strip(body),bad=[];
 for(const m of text.matchAll(/\b(?:update\s+(?:only\s+)?[a-z_][\w.]*(?:\s+(?:as\s+)?(?!set\b)[a-z_]\w*)?\s+set\b|delete\s+from\s+[a-z_][\w.]*)/gi)){
  // INSERT … ON CONFLICT DO UPDATE SET, SELECT … FOR UPDATE and trigger events are not UPDATE statements.
  if(/\bdo\s*$/i.test(text.slice(0,m.index)))continue;
  let depth=0,own='',i=m.index;
  for(;i<text.length;i++){
   const c=text[i];
   if(c==='('){depth++;own+=' ';}else if(c===')'){if(depth===0)break;depth--;own+=' ';}else if(c===';'&&depth===0)break;else if(depth===0)own+=c;
  }
  if(!/\bwhere\b/i.test(own))bad.push(text.slice(m.index,i).replace(/\s+/g,' ').trim().slice(0,140));
 }
 return bad;
}

// Refuses, while the function runs, the statement that pg-safeupdate refuses, on the three tables of this work. A
// statement a function runs is in the context stack with its text; a statement typed by the test itself is not.
const refuseUnguarded=`
create function public.fixture_refuse_unguarded() returns trigger language plpgsql set search_path='' as $f$
declare stack text; statement text;
begin
 get diagnostics stack=pg_context;
 statement:=substring(stack from 'SQL statement "(.*?)"\\nPL/pgSQL');
 if statement is not null and statement !~* '\\mwhere\\M' then
  raise exception '% requires a WHERE clause',tg_op using errcode='21000';
 end if;
 return null;
end $f$;
${Object.values(THREE).map((t,i)=>`create trigger fixture_refuse_${i} before update or delete on ${t} for each statement execute function public.fixture_refuse_unguarded();`).join('\n')}`;

// One hash per table of the business schemas, so that a test can name every table a call changed and miss none.
const digestFunction=`
create function public.fixture_digest() returns jsonb language plpgsql set search_path='' as $f$
declare t regclass; h text; r jsonb:='{}';
begin
 for t in select c.oid::regclass from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where c.relkind='r' and n.nspname in ('public','naturecare_private','auth','net') loop
  execute format('select md5(coalesce(string_agg(x::text,chr(10) order by x::text),'''')) from %s x',t) into h;
  r:=r||jsonb_build_object(t::text,h);
 end loop;
 return r;
end $f$;
revoke all on function public.fixture_digest() from public;`;

const emails={admin:'su-admin@test',cap1:'su-cap1@test',cap2:'su-cap2@test'};
const cap1=id(2),cap2=id(6),area=id(31);
// Two captains with a history: collections, a payment, a return and a correction; the lab as its migration leaves it.
async function seed(db){
 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
  insert into delivery_provinces(id,name) values('${id(30)}','Province');
  insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${cap1}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',1000),
   ('${cap2}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',1000);
  insert into delivery_areas(id,province_id,name,captain_id,delivery_fee) values('${area}','${id(30)}','Area','${cap1}',10);
  alter table orders disable trigger captain_sale_transition;`);
 for(const [n,cap,status,amount] of [[601,cap1,'delivered',500],[602,cap1,'delivered',300],[603,cap2,'delivered',200],[604,cap2,'in_delivery',70]])
  await db.exec(`insert into orders(id,customer_name,customer_phone,customer_address,captain_id,status,items_total,list_total,total,owed_amount,delivery_fee,order_source,delivered_at)
   values('${id(n)}','Customer ${n}','0999000${n}','Street','${cap}','${status}',${amount},${amount},${amount},${status==='delivered'?amount:'null'},10,'captain_sale',${status==='delivered'?'now()':'null'})`);
 await db.exec(`insert into captain_payments(captain_id,amount,note) values('${cap1}',150,'office');
  update orders set status='returned' where id='${id(602)}';
  update orders set owed_amount=450 where id='${id(601)}';`);
}
// One document of each kind that a ledger entry refers to, for the races with a rebuild. The transfer between captains,
// the investor deposits and the telecom services are written by the real functions; the prize, the exchange and the
// incentive are plain rows (their own functions have suites of their own), posted by one rebuild at the end.
const documents={peer:id(620),deposit:id(621),pending:id(622)};
const referenced={
 'public.captains':{column:'id',value:cap1},
 'naturecare_private.peer_transfers':{column:'id',value:documents.peer},
 'naturecare_private.invest_deposits':{column:'id',value:documents.deposit},
 'naturecare_private.marketer_reward_claims':{column:'id',value:id(630)},
 'naturecare_private.exchange_receipts':{column:'exchange_id',value:id(631)},
 'naturecare_private.captain_incentive_ledger':{column:'id',value:id(632)},
};
async function seedCustodyWriters(db,{one,uid,version,provider}){
 const as=async email=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);await db.exec('set role authenticated');};
 await db.exec(`update delivery_provinces set active=true where id='${id(30)}';update warehouses set province_id='${id(30)}' where id in ('${id(3)}','${id(5)}');
  update naturecare_private.peer_settings set cash_enabled=true where id;
  insert into orders(id,customer_name,customer_phone,customer_address,captain_id,status,items_total,list_total,total,delivery_fee,order_source)
   values('${id(605)}','Customer 605','0999000605','Street','${cap1}','in_delivery',70,70,70,10,'captain_sale')`);
 const peer=(action,revision,data)=>db.query('select peer_transfer_action($1,$2,$3,$4,$5)',[documents.peer,id(640+revision),revision,action,data]);
 await as(emails.cap1);await peer('send',0,{kind:'cash',receiver_id:cap2,amount:50,currency:'ل.س'});
 await as(emails.cap2);await peer('accept',1,{});
 await db.exec('reset role');
 const deposit=(key,amount)=>db.query(`insert into naturecare_private.invest_deposits(id,user_id,role,channel,status,amount,currency,area_id,captain_id,contact_name,contact_phone)
   values($1,$2,'marketer','captain_cash','pending',$3,'ل.س',$4,$5,'Investor','0911000080')`,[key,uid('marketer'),amount,area,cap1]);
 // One open cash request for each investor: the first is confirmed before the second is asked for.
 await deposit(documents.deposit,40);
 await as(emails.cap1);await db.query('select captain_confirm_invest_deposit($1,1,40,null)',[documents.deposit]);
 await db.exec('reset role');await deposit(documents.pending,30);
 for(const [n,name] of ['telecom','telecom2'].entries()){
  await as(emails.cap1);await one("select captain_telecom_reserve($1,'mtn',1000,$2,$3,$4)",[id(650+n),'099900011'+n,version,userId(emails.cap1)]);
  await db.exec('reset role');
  documents[name]=await one('select id from naturecare_private.telecom_transfers where request_id=$1',[id(650+n)]);
  await one("select telecom_settle($1,$2,'accept',$3)",[documents[name],provider,'EXT-'+n]);
 }
 referenced['naturecare_private.telecom_transfers']={column:'id',value:documents.telecom2};
 await db.query("select set_config('request.jwt.claims','',false)");
 await db.exec(`set session_replication_role=replica;
  insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state) values('${id(630)}','${id(633)}','${id(634)}','Prize','product',1,'fulfilled');
  insert into naturecare_private.reward_delivery_payments(claim_id,captain_id,amount,currency) values('${id(630)}','${cap1}',4,'ل.س');
  insert into naturecare_private.exchange_receipts(exchange_id,request_no,order_id,item_id,qty,captain_id,currency,customer_delta,fee,marketer_fee,new_total,new_profit,terms)
   values('${id(631)}',1,'${id(603)}','${id(635)}',1,'${cap2}','ل.س',25,5,0,200,0,'{}');
  insert into naturecare_private.captain_incentive_statements(id,captain_id,status,approved_at,summary,orders,fingerprint,amount,currency,cycle_id)
   values('${id(636)}','${cap1}','approved',now(),'{}','[]','race',6,'ل.س','${id(637)}');
  insert into naturecare_private.captain_incentive_ledger(id,captain_id,month,statement_id,kind,method,amount,currency,dedupe_key)
   values('${id(632)}','${cap1}',current_date,'${id(636)}','payout','custody',6,'ل.س','race');
  set session_replication_role=origin;
  select naturecare_private.rebuild_custody();`);
}
const lab=(role='owner')=>({environment:'lab',accountId:id(900),role,teamId:'lab',storeId:'lab'});
const adminClaims=()=>claims(emails.admin,userId(emails.admin));

module.exports={THREE,MIGRATION,migration,rollback,unguarded,refuseUnguarded,digestFunction,seed,seedCustodyWriters,documents,referenced,emails,cap1,cap2,area,lab,adminClaims};
