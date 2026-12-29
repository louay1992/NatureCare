// The searches the console sends to the server find what is there (20261231030000_console_search.sql): a phone in any
// written form, an order number with «#» or Arabic digits, and an Arabic name whatever its hamza, taa marbuta, alef maqsura,
// tatweel or diacritics. Every search is asked the same questions before and after: what matched before still matches.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
// The questions asked of the browser's own rule too (console-search.js, console-list-search.test.cjs).
const {FORMS,NUMBERS,TEXTS,PHONES}=require('./support/search-cases.cjs');

const MIGRATION='20261231030000_console_search.sql';
const migration=()=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',MIGRATION),'utf8');
// How to go back, as the migration says: the same block with old and new exchanged, then the helpers dropped.
const undo=()=>{
 const patch=migration().match(/do \$migration\$[\s\S]*?end \$migration\$;/)[0],turned=patch.replace('x(target, old, new, times)','x(target, new, old, times)');
 assert.notEqual(turned,patch);
 return turned+[...migration().matchAll(/^create function (naturecare_private\.\w+\([^)]*\))/gm)].map(m=>'drop function '+m[1].replace(/p_\w+ /g,'')+';').join('\n');
};
const definitions=`select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) body,p.proacl::text grants from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('public','naturecare_private') and p.prokind='f' order by 1`;
const SHIPPED={5:'WB-77',1250:'WB-90',1251:'WB-91'};
const OWNER='cs-owner@test',LEAD='cs-lead@test',CAPTAIN='cs-cap@test';

// A row with what the test cares about; every other required column gets a plain value.
async function put(db,table,values){
 const [schema,name]=table.includes('.')?table.split('.'):['public',table];
 const {rows}=await db.query(`select column_name c,udt_name t from information_schema.columns where table_schema=$1 and table_name=$2
  and is_nullable='NO' and column_default is null and is_identity='NO' and is_generated='NEVER'`,[schema,name]);
 const plain={uuid:()=>id(900000),text:()=>'x',bool:()=>false,jsonb:()=>'{}',timestamptz:()=>new Date().toISOString(),date:()=>'2026-12-01',_uuid:()=>'{}',_text:()=>'{}'};
 const all={...Object.fromEntries(rows.map(r=>[r.c,(plain[r.t]||(()=>1))()])),...values},keys=Object.keys(all);
 await db.query(`insert into ${schema}.${name}(${keys.map(k=>`"${k}"`).join(',')}) overriding system value values(${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(all));
}
async function seed(db){
 for(const e of [OWNER,LEAD,CAPTAIN])await seedAccount(db,e);
 await db.exec(`set session_replication_role=replica;
  insert into admins(email,auth_user_id) values('${OWNER}','${userId(OWNER)}');insert into subscription_owners(user_id) values('${userId(OWNER)}');
  insert into warehouses(id,name) values('${id(11)}','مستودع الشّام'),('${id(12)}','West');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${id(21)}','أحمد الشامي','0944000001','${CAPTAIN}','${id(11)}','${userId(CAPTAIN)}'),('${id(22)}','Nour','+963944000002',null,'${id(12)}',null);
  insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,team_no) overriding system value values('${id(31)}','فريق الوردة','ROSE2026','${userId(LEAD)}',10,701),('${id(32)}','Lilies','LILY2026',null,10,702);
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${userId(LEAD)}','${id(901)}','${id(902)}','supervisor','آلاء مؤمنة','0955000001');
  insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status) values('${id(41)}','${id(941)}','${id(31)}','رُبى عيسى','0966000001','${id(51)}','approved'),('${id(42)}','${id(942)}','${id(32)}','Rana','0966000002','${id(52)}','approved');
  insert into products(id,name,price,cost,barcode,active,app_published) values('${id(1)}','زيت الأرغان ٥٠ مل',100,40,'6210000000017',true,true),('${id(2)}','Rose oil',50,20,null,true,true);
  insert into shipping_companies(id,name) values('${id(71)}','Carrier');`);
 const orders=[
  [5,'هبة قاسم','0933000005','دمشق، شارع الثورة ١٢'],[1250,'مؤسسة الزهراء','+963 933 000 125','حلب'],[1251,'Basma','0933-000-126','Mazza 12-5'],
  [1252,'سـلـمى الحلبي','00963933000127','حمص، بناء 7'],[1253,'ليلى','٠٩٣٣٠٠٠١٢٨',null],[1254,'فَاطِمَة','0944333007','شقة ٥']];
 for(const [n,name,phone,address] of orders)await put(db,'orders',{id:id(100+n),order_no:n,customer_name:name,customer_phone:phone,customer_address:address,status:'assigned',captain_id:id(21),
  membership_id:id(41),order_source:'marketer_app',...(SHIPPED[n]?{fulfillment_type:'shipping',shipping_company_id:id(71),shipping_stage:'in_transit',waybill_no:SHIPPED[n],cod_amount:1}:{fulfillment_type:'delivery'}),cod_state:'not_due'});
 const invoice={warehouse_id:id(11),warehouse_name:'مستودع الشّام',submitted_by:userId(OWNER),submitter_name:'x',status:'pending',items:'[]',submitted_by_admin:true};
 await put(db,'naturecare_private.inventory_invoices',{...invoice,id:id(201),invoice_no:8,reference:'INV-2026-12',source:'شركة الإخلاص'});
 await put(db,'naturecare_private.inventory_invoices',{...invoice,id:id(202),invoice_no:88,reference:'B2',source:'Other',warehouse_name:'West'});
 await put(db,'naturecare_private.captain_payment_requests',{id:id(211),request_no:6,captain_id:id(21),kind:'transfer',method:'cash',scope:'delivery',amount:5,status:'pending',note:'دفعة أولى'});
 const peer={sender_id:id(21),receiver_id:id(22),sender_name:'أحمد الشامي',receiver_name:'Nour',province_id:id(51),currency:'ل.س',status:'pending'};
 await put(db,'naturecare_private.peer_transfers',{...peer,id:id(221),transfer_no:9,kind:'cash',amount:5});
 await put(db,'naturecare_private.peer_stock_requests',{id:id(231),request_no:4,requester_id:id(21),provider_id:id(22),requester_name:'أحمد الشامي',provider_name:'Nour',province_id:id(51),status:'requested'});
 await put(db,'naturecare_private.invest_terms',{id:id(241),product_id:id(1),version:1,max_pieces:5,team_policy:'inherit'});
 await put(db,'naturecare_private.invest_transfers',{id:id(242),transfer_no:3,user_id:userId(LEAD),role:'supervisor',direction:'to_invest',amount:5,financial_before:9,financial_after:4,investment_before:0,investment_after:5});
 await put(db,'naturecare_private.telecom_providers',{id:id(251),name:'P',mode:'credit',opening:0});
 await put(db,'naturecare_private.telecom_transfers',{id:id(252),transfer_no:2,provider_id:id(251),role:'supervisor',user_id:userId(LEAD),full_name:'آلاء مؤمنة',service:'syriatel',amount:1,phone:'0955001234',cost:100,bps:0,step:1,price:100,status:'wait',balance_before:200,balance_after:100,provider_order_id:'A-9'});
 await db.exec("insert into owner_private.backup_catalog(object_key,created_at,size_bytes,verified) values('night-7','2026-12-01 22:00Z',100,true)");
 await db.exec('set session_replication_role=origin');
}
const ids=(rows,key='id')=>(rows||[]).map(r=>r[key]);
// What each search is asked: how to call it, which rows it returns, and [typed, the row it must now find].
const ORDER=n=>id(100+n),orders=r=>ids(r.orders||r.rows);
const SEARCHES={
 'the order list':{sql:"admin_order_directory(jsonb_build_object('search',$1::text),200,0)",rows:orders,finds:[
  ['+963 933 000 005',ORDER(5)],['00963933000005',ORDER(5)],['963933000005',ORDER(5)],['٠٩٣٣٠٠٠٠٠٥',ORDER(5)],['۰۹۳۳۰۰۰۰۰۵',ORDER(5)],['0933.000.005',ORDER(5)],['(0933) 000-005',ORDER(5)],['933000005',ORDER(5)],['+963 0933 000 005',ORDER(5)],['0933-000',ORDER(5)],
  ['0933000125',ORDER(1250)],['0933000126',ORDER(1251)],['+963933000127',ORDER(1252)],['0933 000 128',ORDER(1253)],
  ['#5',ORDER(5)],['٥',ORDER(5)],['# ٥',ORDER(5)],['5',ORDER(5)],['#١٢٥٠',ORDER(1250)],['\u200f1250',ORDER(1250)],
  ['هبه قاسم',ORDER(5)],['هِبَة',ORDER(5)],['موسسه الزهرا',ORDER(1250)],['مؤسّسة',ORDER(1250)],['سلمي',ORDER(1252)],['ليلي',ORDER(1253)],['فاطمه',ORDER(1254)],['الثوره 12',ORDER(5)],['BASMA',ORDER(1251)],['mazza  12-5',ORDER(1251)]]},
 'the orders of a team':{sql:"admin_order_directory(jsonb_build_object('team',$1::text),200,0)",rows:orders,finds:[['٧٠١',ORDER(5)],['#701',ORDER(5)]]},
 'the orders of a marketer':{sql:"admin_order_directory(jsonb_build_object('marketer',$1::text),200,0)",rows:orders,finds:[['ربي عيسي',ORDER(5)],['+963 966 000 001',ORDER(5)]]},
 'the order counts':{sql:"admin_order_directory(jsonb_build_object('search',$1::text),1,0)",rows:r=>Array.from({length:r.total},(_,i)=>i),finds:[]},
 'quick search: orders':{sql:'admin_search($1)',rows:r=>ids(r.orders),finds:[['#5',ORDER(5)],['5',ORDER(5)],['٥',ORDER(5)],['+963 933 000 005',ORDER(5)],['0933000125',ORDER(1250)],['موسسه',ORDER(1250)]]},
 'quick search: products':{sql:'admin_search($1)',rows:r=>ids(r.products),finds:[['ارغان',id(1)],['50 مل',id(1)]]},
 'quick search: people':{sql:'admin_search($1)',rows:r=>ids(r.people),finds:[['احمد',id(21)],['0944000002',id(22)],['الاء مومنه',userId(LEAD)],['+963966000001',id(41)]]},
 'quick search: teams':{sql:'admin_search($1)',rows:r=>ids(r.teams),finds:[['الورده',id(31)],['#701',id(31)],['٧٠١',id(31)]]},
 captains:{sql:"admin_user_directory('captain',$1)",rows:r=>ids(r.rows),finds:[['احمد الشامى',id(21)],['+963944000001',id(21)],['0944000002',id(22)]]},
 marketers:{sql:"admin_user_directory('marketer',$1)",rows:r=>ids(r.rows),finds:[['ربى عيسي',id(41)],['٠٩٦٦٠٠٠٠٠١',id(41)],['الورده',id(41)]]},
 supervisors:{sql:"admin_user_directory('supervisor',$1)",rows:r=>ids(r.rows),finds:[['الاء',userId(LEAD)],['00963 955 000 001',userId(LEAD)]]},
 'marketers without a team':{sql:'admin_marketers_without_team($1)',rows:r=>ids(r.rows),finds:[]},
 teams:{sql:"admin_team_directory(jsonb_build_object('search',$1::text))",rows:r=>ids(r.rows),finds:[['الورده',id(31)],['#701',id(31)],['٧٠١',id(31)],['rose',id(31)]]},
 stock:{sql:`admin_inventory_page('${id(11)}',$1)`,rows:r=>ids(r.rows,'product_id'),finds:[['زيت الارغان',id(1)],['50',id(1)]]},
 invoices:{sql:'inventory_invoice_page(null,$1)',rows:r=>ids(r.rows),finds:[['الاخلاص',id(201)],['#8',id(201)],['٨',id(201)],['مستودع الشام',id(201)],['inv-٢٠٢٦',id(201)]]},
 'products of an invoice':{sql:'inventory_invoice_products($1)',rows:r=>ids(r),finds:[['الارغان ٥٠',id(1)]]},
 'shipping orders':{sql:"admin_shipping_orders(jsonb_build_object('search',$1::text))",rows:r=>ids(r.rows),finds:[['هبه',ORDER(5)],['+963933000005',ORDER(5)],['٥',ORDER(5)],['#5',ORDER(5)],['wb-٧٧',ORDER(5)],['0933000125',ORDER(1250)],['٠٩٣٣ ٠٠٠ ١٢٦',ORDER(1251)]]},
 'financial statements':{sql:'admin_financial_people($1)',rows:r=>ids(r.rows),finds:[['احمد',id(21)],['+963944000001',id(21)]]},
 'captain payment requests':{sql:"admin_captain_payment_requests(jsonb_build_object('q',$1::text))",rows:r=>ids(r.rows),finds:[['احمد',id(211)],['دفعه اولي',id(211)],['٦',id(211)],['#6',id(211)]]},
 'club members':{sql:'admin_club_members($1)',rows:r=>ids(r.rows),finds:[['ربي',id(41)],['الورده',id(41)],['+963 966 000 001',id(41)]]},
 'captain transfers':{sql:"peer_transfer_page(jsonb_build_object('search',$1::text),0)",rows:r=>ids(r.rows),finds:[['احمد',id(221)],['nc-cash-٩',id(221)],['#9',id(221)],['٩',id(221)]]},
 'captain stock requests':{sql:"peer_stock_request_page(jsonb_build_object('search',$1::text),0)",rows:r=>ids(r.rows),finds:[['احمد',id(231)],['nc-req-٤',id(231)],['#4',id(231)]]},
 // Searches with no row of their own here: they still have to answer.
 vouchers:{sql:'(select coalesce(jsonb_agg(v),\'[]\') from naturecare_private.club_voucher_scope($1,null) v)',rows:r=>ids(r),finds:[]},
 'custody people':{sql:'admin_custody_followup_assignees($1)',rows:r=>ids(r.rows),finds:[]},
 'custody follow-ups':{sql:'admin_custody_followup_list($1)',rows:r=>ids(r.rows),finds:[]},
 incentives:{sql:'admin_incentive_board(null,null,$1)',rows:r=>ids(r.rows),finds:[]},
 'the audit log':{sql:"admin_audit(jsonb_build_object('search',$1::text))",rows:r=>ids(r.rows),finds:[]},
 profitability:{sql:"admin_profitability_report(jsonb_build_object('search',$1::text))",rows:r=>ids(r.products),finds:[]},
 'advertising partners':{sql:"ads_partner_settlement_workspace(jsonb_build_object('q',$1::text))",rows:r=>ids(r.statements),finds:[]},
 diagnostics:{sql:"diagnostics_directory(jsonb_build_object('search',$1::text))",rows:r=>ids(r.rows),finds:[]},
 'products of an exchange':{sql:`(select naturecare_private.exchange_products(o,$1,0,true) from orders o where o.id='${ORDER(1250)}')`,rows:r=>ids(r),finds:[['زيت الارغان',id(1)],['٦٢١٠٠٠٠٠٠٠٠١٧',id(1)]]},
 ...Object.fromEntries(['campaigns','deposits','log','positions','products','sales','transfers','wallets'].map(k=>['investment '+k,{sql:`invest_admin_${k}(jsonb_build_object('q',$1::text))`,rows:r=>ids(k==='products'?r.rows.map(x=>x.product):r.rows),
  finds:{products:[['زيت الارغان',id(1)]],transfers:[['الاء',id(242)],['nc-trf-٣',id(242)],['#3',id(242)],['+963955000001',id(242)]]}[k]||[]}])),
 telecom:{sql:`telecom_panel('${id(251)}',jsonb_build_object('q',$1::text))`,rows:r=>ids(r.orders,'transfer_no'),finds:[['الاء',2],['١٢٣٤',2],['#2',2],['A-9',2]]},
 backups:{sql:"owner_backup_dashboard('files',0,'',$1)",rows:r=>ids(r.rows,'object_key'),finds:[['٢٠٢٦-١٢-٠٢','night-7'],['NIGHT-٧','night-7']]},
 'backup jobs':{sql:"owner_backup_dashboard('jobs',0,'',$1)",rows:r=>ids(r.rows),finds:[]},
};
// Whatever was typed before: names as they are written, parts of them, numbers, marks, signs that mean something in a pattern.
const TYPED=['5','12','1250','0933','0933000005','000126','+963 933','0933-000-126','00963933000127','٠٩٣٣','هبة','هبة قاسم','قاسم','مؤسسة','سـلـمى','فَاطِمَة','الزهراء','ثورة ١٢','شقة ٥','Basma','bas','12-5','mazza','أحمد','الشامي','نور','Nour',
 'رُبى','آلاء','الوردة','ROSE','rose2026','701','702','الأرغان','٥٠ مل','1234','A-9','night','oil','INV-2026','8','88','الإخلاص','الشّام','West','WB-77','wb-77','NC-CASH-9','nc-req-4','أولى','6210000000017','%','_','50%','(','[ا','a.b','\\','***','ـ','x','  ','النظام','0944000001','0966','+963944000002'];

test('the console searches find a phone, a number or a name however it is typed',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const ask=async(search,typed)=>search.rows(await one(`select ${search.sql} as answer`,[typed]));
 try{
  // Every definition before the migration, and just after it: later migrations change some of these functions again.
  let before,applied;
  await bootstrap(db,{beforeMigration:async file=>{
   if(file===MIGRATION)before=(await db.query(definitions)).rows;else if(before)applied??=(await db.query(definitions)).rows;
  }});
  applied??=(await db.query(definitions)).rows;
  assert.ok(before,'the migration is in the chain');
  await seed(db);
  // Private helpers are asked too, so the database role stays the owner of the functions; the account is a full administrator.
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(OWNER)]);

  await t.test('each search finds the row',async()=>{
   for(const [name,search] of Object.entries(SEARCHES))for(const [typed,row] of search.finds)
    assert.ok((await ask(search,typed)).includes(row),`${name}: «${typed}»`);
  });
  await t.test('a join code made of digits is a code, whatever phone it looks like',async()=>{
   for(const code of ['933123456','963933123456','00963933123','900000001','963912345678']){
    await db.query('update sales_teams set join_code=$1 where id=$2',[code,id(31)]);
    for(const typed of [code,code.replace(/\d/g,d=>String.fromCharCode(1632+ +d))])assert.equal((await ask(SEARCHES['the orders of a team'],typed)).length,6,typed);
   }
   await db.query("update sales_teams set join_code='ROSE2026' where id=$1",[id(31)]);
  });
  await t.test('and no more than was asked for',async()=>{
   const list=SEARCHES['the order list'];
   for(const typed of ['#5','5','٥'])assert.deepEqual((await ask(list,typed)).filter(x=>x!==ORDER(1254)),[ORDER(5)],typed);
   assert.deepEqual(await ask(list,'5'),[ORDER(5)]);
   assert.deepEqual(await ask(list,'+963 933 000 126'),[ORDER(1251)]);
   assert.deepEqual(await ask(list,'0933000199'),[]);assert.deepEqual(await ask(list,'قاسمي'),[]);
   for(const signs of ['.*','[ا-ي]','^','$','(?i)ه','***=ه','\\w'])assert.deepEqual(await ask(list,signs),[],signs);
   assert.deepEqual(await ask(SEARCHES.invoices,'#8'),[id(201)]);assert.deepEqual(await ask(SEARCHES.teams,'٧٠١'),[id(31)]);
  });
  await t.test('the helpers: one form for a text, one for a number',async()=>{
   const fold=v=>one('select naturecare_private.search_fold($1)',[v]),digits=v=>one('select naturecare_private.search_digits($1)',[v]);
   assert.equal(await fold('  أإآٱ ةىؤئ  مُؤَسَّـسَة '),'اااا هيوي موسسه');assert.equal(await fold('NC-INV-٥۶'),'nc-inv-56');assert.equal(await fold(' \u200f '),null);assert.equal(await fold(null),null);
   for(const typed of ['0933000005','+963933000005','00963 933 000 005','963933000005','0933-000-005','٠٩٣٣.٠٠٠.٠٠٥','933000005','(+963) 0933/000/005','0933–000–005'])assert.equal(await digits(typed),'0933000005',typed);
   assert.equal(await digits('#٥'),'5');assert.equal(await digits('1250'),'1250');assert.equal(await digits('+963 933'),null);
   for(const typed of ['12-5','NC-5','سارة 5','','#','1.5',null])assert.equal(await digits(typed),null,String(typed));
   for(const [typed,number] of NUMBERS)assert.equal(await digits(typed),number,String(typed));
   for(const [text,form] of FORMS)assert.equal(await fold(text),form,String(text));
   for(const [typed,text,found] of TEXTS)assert.equal(await one('select $2::text ~* naturecare_private.search_text($1)',[typed,text]),found,`«${typed}» in «${text}»`);
   for(const [typed,phone,found] of PHONES)assert.equal(await one('select $2::text like any(naturecare_private.search_phones($1))',[typed,phone]),found,`«${typed}» in ${phone}`);
   assert.equal(await one("select naturecare_private.search_text('  ')"),null);
  });
  await t.test('nobody but the server calls the helpers, and every search keeps its grants',async()=>{
   const now=new Map(applied.map(r=>[r.name,r]));
   for(const old of before)assert.equal(now.get(old.name)?.grants,old.grants,old.name);
   for(const [name,row] of now)if(!before.some(b=>b.name===name))assert.doesNotMatch(row.grants||'=X/','x'&&/(^\{|,)(=|anon=|authenticated=)/,name);
  });
  await t.test('what matched before still matches, and the way back restores every definition',async()=>{
   const answers={};
   for(const [name,search] of Object.entries(SEARCHES))for(const typed of TYPED)answers[name+'|'+typed]=await ask(search,typed);
   const changed=applied.filter(r=>before.some(b=>b.name===r.name&&b.body!==r.body)).map(r=>r.name);
   assert.ok(changed.length>=33,`${changed.length} searches changed`);
   // The later migrations that call these helpers go back first, the last one first; the transfer draft reads what the last of them drops.
   for(const note of ['transfer-draft-days-rollback.sql','console-waiting-work-rollback.sql','stock-low-rule-rollback.sql'])await db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification',note),'utf8'));
   const now=(await db.query(definitions)).rows;
   await db.exec(undo());
   // The way back leaves the definitions there were, except what later migrations changed, added or dropped themselves (a
   // function given one more argument is dropped under its old name).
   const later=new Set([...now.filter(r=>!applied.some(a=>a.name===r.name&&a.body===r.body)),...applied.filter(a=>!now.some(r=>r.name===a.name))].map(r=>r.name)),kept=rows=>rows.filter(r=>!later.has(r.name));
   const back=(await db.query(definitions)).rows;
   assert.deepEqual(kept(back),kept(before));
   for(const r of back)assert.doesNotMatch(r.body,/naturecare_private\.(order_)?search_/,r.name);
   let matched=0;
   for(const [name,search] of Object.entries(SEARCHES))for(const typed of TYPED){
    // «%» and «_» alone used to mean «anything» in these three; they are now the sign itself, as in every other search.
    if(['%','_'].includes(typed)&&['shipping orders','captain payment requests','incentives'].includes(name))continue;
    const old=await ask(search,typed);matched+=old.length>0;
    // A page of a list may hold other rows first, so only complete answers are compared; every list here fits its page.
    assert.deepEqual(old.filter(x=>!answers[name+'|'+typed].includes(x)),[],`${name}: «${typed}»`);
   }
   assert.ok(matched>170,`only ${matched} questions matched anything`);
   assert.ok(!(await ask(SEARCHES['the order list'],'هبه قاسم')).length,'the old search is the one compared');
  });
 }finally{await db.close();}
});

test('a random text that contained the typed part is still found',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create schema naturecare_private;'+
   [...migration().matchAll(/^create function naturecare_private\.search_[\s\S]*?\$fn\$;$/gm)].map(m=>m[0]).join('\n')+
   `create function naturecare_private.like_pattern(p_text text) returns text language sql immutable as $$select case when nullif(btrim(coalesce(p_text, '')), '') is null then null
    else '%' || replace(replace(replace(lower(btrim(p_text)), '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%' end$$;`);
  const letters=[...'اأإآٱبتثةهىيئؤوكکیگء ـًٌٍَُِّْٰ٠١٥٩۰۵0159abcXYZ   -_.%\\()[]{}*+?^$|#@/~`\'"&!:;<>=,،؟\u200f\u200e\u00a0\u0001'];
  let seed=7;const pick=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n;};
  const rows=[];
  for(let i=0;i<4000;i++){const s=Array.from({length:4+pick(16)},()=>letters[pick(letters.length)]).join(''),from=pick(s.length-1);rows.push([s,s.slice(from,from+1+pick(7))]);}
  const {rows:[r]}=await db.query(`select count(*) filter(where old) asked,count(*) filter(where old and new is not true) lost,min(s||' «'||q||'»') filter(where old and new is not true) sample from (
    select s,q,lower(s) like naturecare_private.like_pattern(q) old,s ~* naturecare_private.search_text(q) new from jsonb_to_recordset($1::jsonb) x(s text,q text)) y`,
   [JSON.stringify(rows.map(([s,q])=>({s,q})))]);
  assert.equal(Number(r.lost),0,r.sample);assert.ok(Number(r.asked)>3000);
 }finally{await db.close();}
});
