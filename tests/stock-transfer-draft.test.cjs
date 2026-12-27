// The proposed transfer of a captain's warehouse, by days (20261231045600_transfer_draft_days.sql), on the real migration
// chain: the numbers come from the rule of «ينفد قريبًا» and of no other, the products above the low limit that run out
// within a month come after the low ones, and a console released before it still gets the draft it knows.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const MIGRATION='20261231045600_transfer_draft_days.sql',migrations=path.join(__dirname,'../supabase/migrations');
// The function as it was, from the migration that made it: the way back, and what an older console still expects.
const was=fs.readFileSync(path.join(migrations,'20261202030100_console_home_insights.sql'),'utf8').match(/create function public\.admin_low_stock_draft\([\s\S]*?end \$\$;/)[0];
// What the console does with a line, as the contract says it: the cover in whole pieces, less what is there, what is on its
// way and what the warehouse's own boxes hold. Without a daily rate, just above the low limit.
const need=(item,cover,low)=>{
 const have=item.available+item.incoming+item.openable;
 const wanted=Math.max(0,(item.daily==null?low+1:Math.ceil(item.daily*cover-1e-9))-have),qty=Math.min(wanted,Math.max(0,item.source_available));
 return {wanted,qty};
};

test('the proposed transfer says how many days each product lasts, and why it is there',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='draft-admin@test',stock='draft-stock@test',transfers='draft-transfers@test',orders='draft-orders@test',stranger='draft-stranger@test';
 const as=async email=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/rpc/admin_low_stock_draft',false),set_config('request.method','POST',false)",[claims(email)]);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const draft=warehouse=>one('select admin_low_stock_draft($1)',[warehouse]);
 const runout=(warehouse,state='all',offset=0)=>one("select admin_stock_runout($1,'',null,$2,'urgent',$3,200)",[warehouse,state,offset]);
 const definition=()=>one("select pg_get_functiondef(p.oid)||p.proacl::text from pg_proc p where p.oid='public.admin_low_stock_draft(uuid)'::regprocedure");
 const names=rows=>rows.map(r=>r.name),refused=(code,words)=>e=>{assert.deepEqual([e.code,e.message],[code,words]);return true;};
 let before;
 try{
  await bootstrap(db,{beforeMigration:async file=>{if(file===MIGRATION)before=await definition();}});
  await db.exec(was.replace('admin_low_stock_draft','low_stock_draft_before'));
  for(const email of [admin,stock,transfers,orders,stranger])await seedAccount(db,email);
  const main=await one('select id from warehouses where is_main'),W1=id(3),W2=id(5),P=n=>id(20+n);
  let n=5000;
  const sale=(product,warehouse,qty,daysAgo)=>{const o=id(n++),i=id(n++);return `
   insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at,fulfillment_warehouse_id) values('${o}','ع','0933000900','delivered',
     now()-make_interval(days=>${daysAgo}),(((now() at time zone 'Asia/Damascus')::date-${daysAgo})::timestamp+interval '1 minute') at time zone 'Asia/Damascus','${warehouse}');
   insert into order_items(id,order_id,product_id,qty,unit_price,list_price) values('${i}','${o}','${product}',${qty},1,1);`;};
  // Sold for longer than the thirty days that count, so the rate is the pieces of these over thirty.
  const month=(product,warehouse,pieces)=>[[40,1],[20,Math.floor(pieces/3)],[10,Math.floor(pieces/3)],[5,pieces-2*Math.floor(pieces/3)]].map(([d,q])=>sale(product,warehouse,q,d)).join('');
  // The first six are the owner's picture: what stands in the warehouse, what a day sells and what the main one holds.
  const STOCK=[[1,'سيروم',0,52],[2,'زيت',3,140],[3,'شامبو',2,8],[4,'كولاجين',4,30],[5,'غسول',1,26],[6,'كريم',0,0],
   [7,'صابون',31,90],[8,'شهر تام',30,50],[9,'أقل من شهر',29,50],[10,'جديد',1,60],[11,'بلا بيع',0,60],[12,'راكد',9,60],[13,'موقوف',0,60],[14,'مؤرشف',0,60],[17,'علبة',5,4]];
  const held=id(n++);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null),('${stock}','${userId(stock)}',array['console:stock:read']),
    ('${transfers}','${userId(transfers)}',array['console:transfers:read']),('${orders}','${userId(orders)}',array['console:orders:write']);
   insert into warehouses(id,name,is_main) values('${W1}','مستودع حلب',false),('${W2}','مستودع نور',false);
   insert into captains(id,name,warehouse_id,active) values('${id(11)}','سامي','${W1}',true),('${id(12)}','رامي','${W1}',true),('${id(13)}','موقوف','${W1}',false);
   insert into products(id,name,price,active,archived_at) values ${STOCK.map(([p,name])=>`('${P(p)}','${name}',1,${p!==13},${p===14?'now()':'null'})`).join(',')},('${P(15)}','لم يصل',1,true,null);
   insert into products(id,name,price,active,pack_of,pack_size) values('${P(16)}','ظرف',1,true,'${P(17)}',10);
   insert into stock(warehouse_id,product_id,qty) values ${STOCK.flatMap(([p,,here,there])=>[`('${W1}','${P(p)}',${here+(p===2?4:0)})`,`('${main}','${P(p)}',${there+(p===3?5:0)})`]).join(',')},('${W1}','${P(16)}',2),('${main}','${P(15)}',9);
   set session_replication_role=replica;
   insert into orders(id,customer_name,customer_phone,status) values('${held}','ع','0933000901','assigned');
   insert into stock_reservations(order_id,warehouse_id,product_id,qty) values('${held}','${W1}','${P(2)}',4),('${held}','${main}','${P(3)}',5);
   ${[[1,36],[2,60],[3,45],[4,27],[6,33],[7,15],[8,30],[9,30],[16,15]].map(([p,pieces])=>month(P(p),W1,pieces)).join('')}
   ${[[5,20],[5,4],[10,10],[10,6],[10,3]].map(([p,d])=>sale(P(p),W1,p===10?2:1,d)).join('')}${month(P(7),W2,300)}${month(P(12),W2,300)}
   insert into stock_transfers(id,source_id,destination_id,source_name,destination_name,captain_name,note,revision,status,shipping_reference,dispatched_at,dispatched_by) values
    ('${id(4900)}','${main}','${W1}','المستودع الرئيسي','مستودع حلب','سامي','',1,'in_transit','س 1',now(),'م'),('${id(4901)}','${main}','${W2}','المستودع الرئيسي','مستودع نور','سامي','',1,'in_transit','س 2',now(),'م'),
    ('${id(4902)}','${main}','${W1}','المستودع الرئيسي','مستودع حلب','سامي','',1,'draft',null,null,null);
   insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped) values('${id(4900)}','${P(4)}','كولاجين',5,5,5),('${id(4901)}','${P(1)}','سيروم',9,9,9),('${id(4902)}','${P(1)}','سيروم',9,0,0);
   set session_replication_role=origin;`);
  const LOW=['سيروم','كريم','بلا بيع','زيت','شامبو','ظرف','جديد','غسول'],SOON=['كولاجين','أقل من شهر'];

  await t.test('the low products come first and then those that run out within a month, in the order of «ينفد قريبًا»',async()=>{
   await as(admin);
   const d=await draft(W1),list=await runout(W1);
   assert.deepEqual([names(d.items),names(d.more)],[LOW,SOON]);
   assert.deepEqual([d.total,d.threshold,d.max_cover],[LOW.length,3,30]);
   assert.deepEqual([...d.items,...d.more].map(i=>i.product_id),list.rows.filter(r=>['out','low'].includes(r.state)||(r.state==='ok'&&r.days_left!=null&&r.days_left<30)).map(r=>r.product_id));
   // No second rule: what the page of the same warehouse says of a product is what its line says.
   const by=new Map(list.rows.map(r=>[r.product_id,r])),same=r=>[r.name,r.state,r.available,r.incoming,r.openable,r.days_left,r.days_reason];
   for(const item of [...d.items,...d.more])assert.deepEqual(same(item),same(by.get(item.product_id)));
   assert.deepEqual([...d.items,...d.more].filter(i=>i.days_reason).map(i=>[i.name,i.days_reason]),[['بلا بيع','no_sales'],['جديد','new'],['غسول','few_orders']]);
  });

  await t.test('the daily rate gives back the days, and the quantities of the owner’s picture',async()=>{
   await as(admin);
   const d=await draft(W1),lines=[...d.items,...d.more],by=new Map(lines.map(i=>[i.name,i]));
   assert.deepEqual(['سيروم','زيت','شامبو','كولاجين','كريم','غسول','جديد','بلا بيع'].map(x=>by.get(x).daily),[1.2,2,1.5,.9,1.1,null,null,null],'a rate only where the days are known');
   for(const i of lines)assert.equal(i.daily==null?null:Math.floor(Math.max(0,i.available)/i.daily+1e-9),i.days_left,i.name);
   assert.deepEqual(['سيروم','زيت','شامبو','كولاجين','غسول','كريم'].map(x=>{const q=need(by.get(x),14,d.threshold);return [x,q.qty,q.wanted-q.qty];}),
    [['سيروم',17,0],['زيت',25,0],['شامبو',8,11],['كولاجين',4,0],['غسول',3,0],['كريم',0,16]]);
   assert.deepEqual([by.get('شامبو').source_available,by.get('كولاجين').incoming,by.get('سيروم').incoming],[8,5,0],'what is held is not to give, and only what was sent to this warehouse is on its way');
   // Every cover offered: a line that is sent whole lasts the days asked for, and one piece less does not.
   for(const cover of [7,14,30])for(const i of lines){
    const {wanted,qty}=need(i,cover,d.threshold);if(i.daily==null||!wanted||qty<wanted)continue;
    const lasts=q=>Math.floor((i.available+i.incoming+i.openable+q)/i.daily+1e-9);
    assert.ok(lasts(qty)>=cover&&lasts(qty-1)<cover,`${i.name} ${cover}`);
   }
  });

  await t.test('who may ask, and the words of each refusal',async()=>{
   for(const email of [stock,transfers]){await as(email);assert.equal((await draft(W1)).total,LOW.length,email);}
   for(const email of [orders,stranger]){await as(email);await assert.rejects(draft(W1),refused('PT403','غير مسموح'));}
   await as(admin);
   await assert.rejects(draft(id(99)),refused('PT400','المستودع غير موجود'));await assert.rejects(draft(null),refused('PT400','المستودع غير موجود'));
   await assert.rejects(draft(main),refused('PT400','المستودع الرئيسي هو مصدر المناقلات؛ اختر مستودع كابتن'));
   await db.exec('reset role;set role anon');await assert.rejects(draft(W1),/permission denied/);
  });
 }finally{await db.close();}
});
