// The heading of a column sorts its list (20261231035800_list_sorts.sql): the orders, the teams, the people, the transfers and the
// invoices, both ways, over all the pages. A list asked without a sort comes as before, and the way back leaves what there was.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');
const {id,uid,at}=require('./support/console-people.cjs');

const MIGRATION='20261231035800_list_sorts.sql';
const definitions=`select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) body,p.proacl::text grants from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('public','naturecare_private') and p.prokind='f' order by 1`;
// How to go back, as the migration says.
const undo=()=>{
 const text=fs.readFileSync(path.join(__dirname,'../supabase/migrations',MIGRATION),'utf8'),patch=text.match(/do \$migration\$[\s\S]*?end \$migration\$;/)[0];
 const turned=patch.replace('x(target, old, new, n)','x(target, new, old, n)');assert.notEqual(turned,patch);
 return text.match(/-- To go back: (drop function [\s\S]*?;)/)[1].replace(/^--/gm,'')+turned+text.match(/drop function naturecare_private\.list_column[^;]*;/)[0];
};
const ORDER=['new','assigned','in_delivery','no_answer','closed','other','delivered','returned','cancelled'];
// Lower first, and the empty ones last whichever way the list goes.
const compare=(a,b,down)=>a===b?0:a==null?1:b==null?-1:(a<b?-1:1)*(down?-1:1);

test('a column’s heading sorts its list',async t=>{
 let before;
 const {PGlite}=await import('@electric-sql/pglite'),database=new PGlite();
 const {db,raw,call,order}=await orderWorld({db:database,beforeMigration:async file=>{if(file===MIGRATION)before=(await database.query(definitions)).rows;}});t.after(()=>db.close());
 // Reads every page of a sorted list, and says which rows are out of place by the column, then by the tie break.
 const check=async(page,column,key,tie,ids)=>{
  for(const down of [false,true]){
   const sort=column+(down?'_desc':'_asc'),rows=[];
   for(;;){const more=await page(sort,rows.length);rows.push(...more.rows);if(!more.rows.length||rows.length>=more.total)break;}
   assert.deepEqual(rows.map(r=>r.id).sort(),[...ids].sort(),sort+': every row once');
   for(let i=1;i<rows.length;i++){
    const [a,b]=[rows[i-1],rows[i]],by=compare(key(a),key(b),down);
    assert.ok(by<0||(by===0&&tie(a,b)<0),sort+': '+JSON.stringify([key(a),key(b)]));
   }
  }
 };

 await t.test('the orders: number, date, customer, area, captain, status and amount',async()=>{
  const names=['هبة','ريم','هبة','سلمى','ريم','هبة','لينا','نور','أمل'],ids=[];
  for(let n=1;n<=18;n++)ids.push(await order(n,{customer_name:names[n%9],status:ORDER[n%9],captain_id:[null,id(21),id(22),id(23)][n%4],area_id:n%5?id(61+n%2):null,
   total:[50,75,75,20][n%4],created_at:at(-Math.ceil(n/2)),status_at:at(-20+n%6)}));
  const facts=new Map((await raw(`select o.id,o.order_no,o.customer_name,a.name area,c.name captain,o.status,o.total,o.created_at,coalesce(o.status_at,o.created_at) moved
   from orders o left join delivery_areas a on a.id=o.area_id left join captains c on c.id=o.captain_id`)).map(o=>[o.id,o]));
  const page=async(sort,offset)=>{const r=await call('ordersRead','admin_order_directory',{p_filters:{sort},p_limit:5,p_offset:offset});return {rows:r.rows,total:Number(r.total)};};
  const fact=r=>facts.get(r.id),newest=(a,b)=>compare(+fact(a).created_at,+fact(b).created_at,true)||compare(a.id,b.id,true);
  const columns={number:r=>Number(fact(r).order_no),customer:r=>fact(r).customer_name,area:r=>fact(r).area,captain:r=>fact(r).captain,status:r=>ORDER.indexOf(fact(r).status),
   total:r=>Number(fact(r).total),updated:r=>+fact(r).moved};
  for(const [column,key] of Object.entries(columns))await check(page,column,key,newest,ids);
  // The date has its own two names, and no sort is the newest first.
  const dates=async filters=>(await call('ordersRead','admin_order_directory',{p_filters:filters,p_limit:50})).rows.map(r=>r.id);
  const newestFirst=[...ids].sort((a,b)=>newest({id:a},{id:b}));
  assert.deepEqual(await dates({}),newestFirst);assert.deepEqual(await dates({sort:'newest'}),newestFirst);
  assert.deepEqual((await dates({sort:'oldest'})).map(o=>+facts.get(o).created_at),newestFirst.map(o=>+facts.get(o).created_at).reverse());
  const updated=await dates({sort:'updated'});assert.deepEqual(updated,await dates({sort:'updated_desc'}));
  // With the filters and the search of the list, whose words must not meet the names of the joined tables.
  const some=await call('ordersRead','admin_order_directory',{p_filters:{sort:'captain_desc',search:'هبة',captain:id(21),area:id(62),stale:false,marketer:''},p_limit:50});
  assert.ok(some.rows.length>0&&some.rows.every(r=>fact(r).captain==='سامي'&&fact(r).customer_name==='هبة'));
  for(const sort of ['captain','name_asc','captain_up','total_asc; drop table orders','constructor_asc'])await assert.rejects(call('ordersRead','admin_order_directory',{p_filters:{sort}}),/ترتيب غير معروف/,sort);
 });

 await db.exec(`set session_replication_role=replica;
  insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,team_no,active) overriding system value
   select ('00000000-0000-4000-8000-'||lpad((800+n)::text,12,'0'))::uuid,'فريق '||chr(1575+n%5),'SORTTEAM'||n,case when n%2=0 then '${uid('supervisor')}'::uuid end,10,900+n,true from generate_series(1,8) n;
  insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status)
   select ('00000000-0000-4000-8000-'||lpad((820+n)::text,12,'0'))::uuid,gen_random_uuid(),('00000000-0000-4000-8000-'||lpad((800+1+n%3)::text,12,'0'))::uuid,'ربى '||n%4,'09110000'||lpad(n::text,2,'0'),
    '${id(51)}',(array['approved','pending','approved','rejected'])[1+n%4] from generate_series(1,12) n;
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
   select ('00000000-0000-4000-8000-'||lpad((840+n)::text,12,'0'))::uuid,gen_random_uuid(),gen_random_uuid(),'manager','مديرة '||n%3,'09220000'||lpad(n::text,2,'0'),case when n%2=0 then '${id(51)}'::uuid end from generate_series(1,5) n;
  update sales_teams set manager_id='${id(841)}' where team_no in (901,902,903);update sales_teams set manager_id='${id(842)}' where team_no=904;
  insert into warehouses(id,name) select ('00000000-0000-4000-8000-'||lpad((860+n)::text,12,'0'))::uuid,'مستودع '||n from generate_series(1,3) n;
  insert into stock_transfers(id,transfer_no,source_id,destination_id,captain_id,source_name,destination_name,captain_name,note,status,revision,shipping_reference,dispatched_by,dispatched_at,updated_at) overriding system value
   select ('00000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,5000+(n*7)%60,'${id(861)}','${id(11)}','${id(21)}','مستودع '||n%4,'W1','سامي '||n%3,'',(array['partial','in_transit','completed'])[1+n%3],1,'S-'||n,'full',now(),now()-make_interval(hours=>n%9)
   from generate_series(1,55) n;
  insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped,received,damaged,missing,excess,returned,written_off)
   select ('00000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,'${id(71)}','سيروم',9,9,9,n%4,n%2,0,0,0,0 from generate_series(1,50) n;
  insert into naturecare_private.inventory_invoices(id,warehouse_id,warehouse_name,reference,source,received_on,note,items,submitted_by,submitter_name,status,submitted_by_admin,invoice_no,created_at,decision_note,decided_at,decided_by) overriding system value
   select ('00000000-0000-4000-8000-'||lpad((1100+n)::text,12,'0'))::uuid,'${id(11)}','مستودع '||n%4,'R-'||n,'مورد',date '2026-01-01'+n%7,'',(select jsonb_agg(jsonb_build_object('product_id','${id(71)}','qty',1)) from generate_series(1,1+n%3)),
    '${uid('full')}','مُرسل '||n%3,(array['pending','approved','rejected'])[1+n%3],true,7000+(n*11)%60,now()-make_interval(hours=>n%8),'',case when n%3>0 then now() end,case when n%3>0 then '${uid('full')}'::uuid end from generate_series(1,53) n;
  set session_replication_role=origin;`);
 const text=(a,b)=>compare(a.name,b.name)||compare(a.id,b.id);

 await t.test('the teams: number, name, members, supervisor and requests',async()=>{
  const all=(await raw('select id from sales_teams')).map(x=>x.id);
  const page=async(sort,offset)=>{const r=await call('full','admin_team_directory',{p_filters:{sort},p_limit:4,p_offset:offset});return {rows:r.rows,total:Number(r.total)};};
  const byNumber=(a,b)=>a.team_no-b.team_no;
  for(const [column,key] of Object.entries({number:r=>Number(r.team_no),name:r=>r.name,marketers:r=>Number(r.marketers),supervisor:r=>r.supervisor,pending:r=>Number(r.pending)}))await check(page,column,key,byNumber,all);
  const plain=(await call('full','admin_team_directory',{p_filters:{},p_limit:50})).rows;
  assert.deepEqual(plain.map(r=>r.team_no),plain.map(r=>r.team_no).sort((a,b)=>a-b));assert.ok(plain.every(r=>!('n' in r)));
  await assert.rejects(call('full','admin_team_directory',{p_filters:{sort:'code_asc'}}),/ترتيب غير معروف/);
 });

 await t.test('the people: every column their tables show',async()=>{
  const balances=(await raw("select id,user_id from naturecare_private.marketer_rows() where user_id is not null order by id")).slice(0,6);
  await db.exec('set session_replication_role=replica');
  for(const [i,m] of balances.entries()){
   await db.query('insert into naturecare_private.ledger_entries(user_id,role,amount,kind,reason,dedupe_key) values($1,$2,$3,$4,$5,$6)',[m.user_id,'marketer',[5,20,20,-3,11,7][i],'admin_reward','x','sort-'+i]);
  }
  await raw("update delivery_areas set captain_id=$1 where id=$2",[id(23),id(62)]);
  await db.exec('set session_replication_role=origin');
  const status={captain:r=>!r.active?2:!r.linked?1:0,marketer:r=>['approved','pending','no_team','rejected'].indexOf(r.status),leader:r=>r.suspended?1:0};
  const lists={captain:{name:r=>r.name,warehouse:r=>r.warehouse,province:r=>r.province,areas:r=>Number(r.areas),due:r=>Number(r.due),delivered:r=>Number(r.delivered),status:status.captain},
   marketer:{name:r=>r.name,team:r=>r.team,supervisor:r=>r.supervisor,province:r=>r.province,status:status.marketer,balance:r=>Number(r.balance),held:r=>Number(r.held)},
   manager:{name:r=>r.name,teams:r=>Number(r.team_count),marketers:r=>Number(r.marketers),province:r=>r.province,status:status.leader,balance:r=>Number(r.balance),held:r=>Number(r.held)}};
  for(const [role,columns] of Object.entries(lists)){
   const plain=await call('full','admin_user_directory',{p_role:role,p_limit:100}),ids=plain.rows.map(r=>r.id);
   assert.ok(ids.length>=4,role);assert.deepEqual(ids,[...plain.rows].sort(text).map(r=>r.id));
   const page=async(sort,offset)=>{const r=await call('full','admin_user_directory',{p_role:role,p_search:null,p_limit:3,p_offset:offset,p_sort:sort});return {rows:r.rows,total:Number(r.total)};};
   for(const [column,key] of Object.entries(columns))await check(page,column,key,text,ids);
   // One row says the same whichever way the list is sorted.
   const sorted=await call('full','admin_user_directory',{p_role:role,p_search:null,p_limit:100,p_offset:0,p_sort:'status_desc'}),same=r=>JSON.stringify(r);
   assert.deepEqual(sorted.rows.map(same).sort(),plain.rows.map(same).sort());assert.deepEqual(sorted.counts,plain.counts);
   await assert.rejects(call('full','admin_user_directory',{p_role:role,p_search:null,p_limit:50,p_offset:0,p_sort:'phone_asc'}),/ترتيب غير معروف/);
  }
  // A search keeps its rows.
  const found=await call('full','admin_user_directory',{p_role:'marketer',p_search:'ربى 2',p_limit:50,p_offset:0,p_sort:'balance_desc'});assert.ok(found.rows.length>0&&found.rows.every(r=>r.name==='ربى 2'));
 });

 await t.test('the transfers and the invoices: the columns of the console, and the captain’s app as before',async()=>{
  const recent=k=>(a,b)=>compare(Date.parse(a[k]),Date.parse(b[k]),true)||compare(a.id,b.id,true);
  const transfers=async(sort,offset)=>{const r=await call('full','stock_transfer_page',{p_warehouse:null,p_status:'all',p_offset:offset,p_sort:sort});return {rows:r.rows,total:Number(r.total)};};
  const ids=(await raw('select id from stock_transfers')).map(x=>x.id),state=r=>['draft','ready','in_transit','partial','completed','cancelled'].indexOf(r.status);
  for(const [column,key] of Object.entries({number:r=>Number(r.transfer_no),source:r=>r.source_name,destination:r=>r.destination_name,captain:r=>r.captain_name,status:state,remaining:r=>Number(r.remaining),
   differences:r=>Number(r.differences),updated:r=>Date.parse(r.updated_at)}))await check(transfers,column,key,recent('updated_at'),ids);
  const invoices=async(sort,offset)=>{const r=await call('full','inventory_invoice_page',{p_warehouse:null,p_search:'',p_status:'all',p_offset:offset,p_sort:sort});return {rows:r.rows,total:Number(r.total)};};
  const bills=(await raw('select id from naturecare_private.inventory_invoices union all select id from stock_invoices')).map(x=>x.id);
  for(const [column,key] of Object.entries({number:r=>Number(r.invoice_no),warehouse:r=>r.warehouse_name,sender:r=>r.submitter_name,received:r=>Date.parse(r.received_on),lines:r=>Number(r.lines),
   status:r=>['pending','approved','rejected'].indexOf(r.status),created:r=>Date.parse(r.created_at)}))await check(invoices,column,key,recent('created_at'),bills);
  // The app asks with an offset alone; the order and the fields are those it knows.
  for(const [who,fn,key] of [['captain','stock_transfer_page','updated_at'],['captain','inventory_invoice_page','created_at'],['full','stock_transfer_page','updated_at'],['full','inventory_invoice_page','created_at']]){
   const page=await call(who,fn,{p_offset:0});
   assert.ok(page.rows.length>=50,who+' '+fn);assert.deepEqual(page.rows.map(r=>r.id),[...page.rows].sort(recent(key)).map(r=>r.id));
  }
  await assert.rejects(transfers('note_asc',0),/ترتيب غير معروف/);await assert.rejects(invoices('note_asc',0),/ترتيب غير معروف/);
  await assert.rejects(call('marketer','stock_transfer_page',{p_warehouse:null,p_status:'all',p_offset:0,p_sort:'number_asc'}),/غير مسموح/);
 });

 await t.test('a sort is for its own call: the next list of the same transaction has none',async()=>{
  const lists=[['admin_user_directory',{p_role:'marketer',p_search:null,p_limit:50,p_offset:0},'balance_desc'],['stock_transfer_page',{p_warehouse:null,p_status:'all',p_offset:0},'number_asc'],
   ['inventory_invoice_page',{p_warehouse:null,p_search:'',p_status:'all',p_offset:0},'number_asc']];
  for(const [fn,args,sort] of lists){
   const plain=(await call('full',fn,args)).rows.map(r=>r.id);
   assert.deepEqual((await call('full',fn,{...args,p_sort:null})).rows.map(r=>r.id),plain);
   await db.exec('begin');
   assert.notDeepEqual((await call('full',fn,{...args,p_sort:sort})).rows.map(r=>r.id),plain,fn);assert.deepEqual((await call('full',fn,args)).rows.map(r=>r.id),plain,fn);
   await db.exec('commit');
  }
 });

 await t.test('the way back leaves the definitions and the grants there were',async()=>{
  // Failed at f41dc913 (node --test tests/console-list-sorts.test.cjs: 5 pass, 1 subtest fails) with admin_audit_changes in the
  // actual list: a function of a later migration, which goes back first. So this runs on the chain as it ends at this migration;
  // console-speed-way-back.test.cjs takes the later ones back in order. The assertion is the same.
  const db=new PGlite();t.after(()=>db.close());
  await bootstrap(db,{migrationFiles:fs.readdirSync(path.join(__dirname,'../supabase/migrations')).sort().filter(f=>f<=MIGRATION)});
  await db.exec('reset role;'+undo());
  assert.deepEqual((await db.query(definitions)).rows,before);
 });
});
