// What changed in one entry of the activity log (finding 50) on the real migration chain: the value before and after, the
// record it belongs to, and nothing the reader should not see. Entries come from the real triggers, not from hand-made rows.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('an activity entry says the old and the new value and opens its record',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='log-admin@test',desk='log-desk@test',orders='log-orders@test',captain='log-captain@test',seller='0933111222@sales.naturecare.local';
 const as=async email=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/rpc/admin_audit_changes',false),set_config('request.method','POST',false)",[claims(email)]);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const changes=ids=>one('select admin_audit_changes($1)',[ids]);
 // Runs a change as the administrator and returns the entries it wrote.
 const written=async(sql,args)=>{
  await db.exec('reset role');const last=await one('select coalesce(max(id),0)::int from commerce_audit_log');
  if(args)await db.query(sql,args);else await db.exec(sql);
  return (await db.query('select id::int id,entity_kind from commerce_audit_log where id>$1 order by id',[last])).rows;
 };
 const entry=async(ids)=>(await changes(ids)).rows;
 const field=(row,name)=>row.changes.find(c=>c.field===name);
 try{
  await bootstrap(db);
  for(const email of [admin,desk,orders,captain,seller])await seedAccount(db,email);
  const P=id(1),P2=id(2),T=id(3),T2=id(4),M=id(5),C=id(6),C2=id(7),O=id(8),PR=id(9),A=id(10),CAT=id(12),CAT2=id(13);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null),
    ('${desk}','${userId(desk)}',array['console:activity:read','console:catalogue:read']),('${orders}','${userId(orders)}',array['console:orders:read']);
   set session_replication_role=replica;
   insert into commerce_settings(id,supervisor_min,supervisor_max) values(true,0,0) on conflict do nothing;
   insert into delivery_provinces(id,name) values('${PR}','حلب');insert into delivery_areas(id,province_id,name,delivery_fee) values('${A}','${PR}','الجميلية',5);
   insert into product_categories(id,name) values('${CAT}','العناية'),('${CAT2}','الشعر');
   insert into products(id,name,price,active,cost,category_id) values('${P}','زيت الأرغان',10,true,4,'${CAT}'),('${P2}','بلسم',20,true,5,'${CAT}');
   insert into captains(id,name,email,auth_user_id) values('${C}','سامي','${captain}','${userId(captain)}'),('${C2}','نور','nour@test',null);
   insert into sales_teams(id,name,join_code,default_margin) values('${T}','فريق الورد','ROSE22',5),('${T2}','فريق الندى','DEWS22',5);
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status) values('${M}','${userId(seller)}','${T}','رنا','0933111222','${PR}','approved');
   insert into orders(id,customer_name,customer_phone,status,captain_id) values('${O}','ليان','0933000900','assigned','${C}');
   set session_replication_role=origin;delete from commerce_audit_log where true;`);
  const product=(await written(`update products set price=12,cost=6,category_id='${CAT2}',description='للاستفسار 0944123456 أو nc@mail.test',updated_at=now() where id='${P}'`))[0].id;

  await t.test('the old and the new value of each changed field, with names in place of ids',async()=>{
   await as(admin);
   const [row]=await entry([product]);
   assert.deepEqual([row.id,row.kind,row.action,row.entity_id,row.name],[product,'products','UPDATE',P,'زيت الأرغان']);
   assert.deepEqual(row.target,{route:'catalogue',page:'products',id:P});
   assert.deepEqual(field(row,'price'),{field:'price',type:'money',before:10,after:12});
   assert.deepEqual(field(row,'cost'),{field:'cost',type:'money',before:4,after:6});
   assert.deepEqual(field(row,'category_id'),{field:'category_id',type:'category',before:'العناية',after:'الشعر'});
   assert.deepEqual(row.changes.map(c=>c.field),['category_id','cost','description','price'],'only what changed, and not the time of the change');
   assert.equal(row.no_before,false);
  });

  await t.test('phone numbers, addresses, codes and sign-in ids never leave the server',async()=>{
   await as(admin);
   const [row]=await entry([product]);
   assert.equal(field(row,'description').after,'للاستفسار ••• أو •••');
   const ids=[
    ...await written(`update marketer_memberships set phone='0933222333',name='رنا علي',team_id='${T2}' where id='${M}'`),
    ...await written(`update sales_teams set join_code='NEWS22',supervisor_auth_id='${userId(seller)}' where id='${T}'`),
    ...await written(`update commerce_settings set shipping_shamcash_code='${'a'.repeat(32)}',shipping_shamcash_name='صاحب الحساب',withdrawal_min=50 where id`),
    ...await written(`update products set barcode='6210000000017' where id='${P2}'`)].map(r=>r.id);
   await as(admin);
   const [barcode,settings,team,member]=await entry(ids);
   assert.deepEqual(field(member,'phone'),{field:'phone',hidden:true},'named as changed, without a value');
   assert.deepEqual(field(member,'team_id'),{field:'team_id',type:'team',before:'فريق الورد',after:'فريق الندى'});
   assert.deepEqual([member.name,member.target],['رنا علي',{route:'staff',page:'marketer',id:M}]);
   assert.deepEqual(field(team,'join_code'),{field:'join_code',hidden:true});
   assert.deepEqual(field(team,'supervisor_auth_id'),{field:'supervisor_auth_id',type:'person',before:null,after:'مستخدم'},'an account without a name is stored under an address that holds its phone');
   assert.deepEqual(settings.changes.filter(c=>c.hidden).map(c=>c.field),['shipping_shamcash_code','shipping_shamcash_name']);
   assert.equal(field(settings,'withdrawal_min').after,50);
   assert.deepEqual(settings.target,{route:'settings'});
   assert.equal(field(barcode,'barcode').after,'6210000000017','a barcode is not a phone number');
   const all=JSON.stringify(await changes([product,...ids]));
   for(const secret of ['0933222333','0933111222','0944123456','@','NEWS22','aaaaaaaa','صاحب الحساب',userId(seller)])assert.ok(!all.includes(secret),secret);
  });

  // Red step, run against 9bf7526c before the fix: '0933.000.900', '0933/000/900', '(0933) 000-900' and '0933 000  900' came
  // back as they were, and '100 200 300 غ' came back as '••• غ'.
  await t.test('a phone number is covered however it is written, and any other number stays',async()=>{
   await db.exec('reset role');
   const shown=text=>one("select naturecare_private.audit_value('text',to_jsonb($1::text))",[text]);
   for(const phone of ['0933000900','0933 000 900','0933.000.900','0933/000/900','0933 000  900','0933 – 000 – 900','0933\u00a0000\u00a0900','٠٩٣٣ ٠٠٠ ٩٠٠','۰۹۳۳۰۰۰۹۰۰','+963 933 000 900','+963 (0) 933-000-900',
     '00963933000900','963 933 000 900','933000900','933 000 900','011 1234567','+90 532 123 45 67'])assert.equal(await shown(phone),'•••',phone);
   for(const [text,safe] of [['(0933) 000-900','(•••'],['للتواصل (0933000900)','للتواصل (•••)'],['1-0933000900','1-•••'],['0933000900 2 قطع','••• 2 قطع'],['اتصل على 0933.000.900 أو 0944/555/666 مساءً','اتصل على ••• أو ••• مساءً']])
    assert.equal(await shown(text),safe,text);
   // Copied from a message or a sheet: other spaces and dashes, marks of direction, and the signs people put between the groups of a mobile.
   for(const phone of ['0944_555_666','0944,555,666','0944،555،666','0944 ، 555 ، 666','0944 — 555 — 666','0944\n555\n666','0944\r\n555666','0944:555:666','0944*555*666','0944\t555\t666','0944\u202f555\u202f666','0944\u2009555\u2009666',
     '0944\u2011555\u2011666','0944\u2212555\u2212666','0944\u200f 555\u200f 666','0944\u200e-\u200e555\u200e-\u200e666','09\u200b44555666','+963\u202f944\u202f555\u202f666','+963 944,555,666','00963_944_555_666','٠٩٤٤،٥٥٥،٦٦٦','011\u2011123\u20114567'])
    assert.equal(await shown(phone),'•••',JSON.stringify(phone));
   assert.equal(await shown('\u202a0944 555 666\u202c، \u20660933000900\u2069'),'\u202a•••\u202c، \u2066•••\u2069');
   for(const text of ['من 09:30 27/12/2026 حتى 10:45 28/12/2026','المقاسات: 05، 10، 15، 20، 25','الأصناف 01,02,03,04,05,06','950,000,000 ل.س','0,500 كغ و 1,250,000 ل.س','رمز 0_12345678','موعد 09:00:00 — 12:00:00','05\n2026-12-27','باركود 0123:4567:8901'])
    assert.equal(await shown(text),text);
   for(const text of ['100 200 300 غ','من 9000 - 12000 ل.س','900000000 ل.س','1.500.000 ل.س','باركود 6210000000017','طلب #1234 بمبلغ 250000','حتى 2026-12-27 10:30','مؤجل إلى 05/01/2027 10 صباحًا'])
    assert.equal(await shown(text),text);
  });

  await t.test('a number somebody wrote in a name is covered in the title of an entry and where the record is named',async()=>{
   const N=id(25),renamed=await written(`insert into product_categories(id,name) values('${N}','هدايا 0944555666');update products set category_id='${N}' where id='${P}'`);
   await as(admin);const [moved,added]=await entry(renamed.map(r=>r.id));
   assert.deepEqual([added.name,field(added,'name').after,added.target.id],['هدايا •••','هدايا •••',N]);
   assert.equal(field(moved,'category_id').after,'هدايا •••');
   await written(`update products set category_id='${CAT2}' where id='${P}';delete from product_categories where id='${N}'`);
  });

  await t.test('an added or removed record lists what it had; a record that is gone has no link',async()=>{
   const N=id(20),ids=[...await written(`insert into product_categories(id,name,position,active) values('${N}','الهدايا',3,true)`),...await written(`insert into product_collections(id,name,kind) values('${id(21)}','الصيف','curated');insert into product_collection_items(collection_id,product_id,position) values('${id(21)}','${P}',1)`),
    ...await written(`delete from product_categories where id='${N}'`)].map(r=>r.id);
   await as(admin);
   const [removed,item,,added]=await entry(ids);
   assert.deepEqual([added.action,added.name,added.target],['INSERT','الهدايا',null]);
   assert.deepEqual(field(added,'name'),{field:'name',type:'text',after:'الهدايا'});
   assert.deepEqual(field(removed,'position'),{field:'position',type:'number',before:3});
   assert.ok(!added.changes.some(c=>c.hidden||c.field==='description'),'no empty fields');
   assert.deepEqual([item.name,item.target,field(item,'product_id').after],['الصيف',{route:'catalogue',page:'collections',id:id(21)},'زيت الأرغان']);
  });

  await t.test('order, account and access entries read the same way, and an entry without old values says so',async()=>{
   const as2=async rpc=>{await as(admin);await db.query("select set_config('request.path',$1,false)",['/rpc/'+rpc]);};
   const last=async()=>{await db.exec('reset role');return one('select max(id)::int from commerce_audit_log');};
   await as2('admin_user_update');await db.query("select admin_user_update('marketer',$1,'{\"name\":\"رنا سعيد\"}')",[M]);const user=await last();
   await db.exec(`insert into commerce_audit_log(actor_id,entity_kind,entity_id,action,before_data,after_data) values('${userId(admin)}','order_captain','${O}','UPDATE','{"captain_id":"${C}","status":"assigned"}','{"captain_id":"${C2}","reason":"بعيد، اتصل على 0933000900"}'),
     (null,'access_recovery','${id(30)}','UPDATE',null,'{"event":"issued","user_id":"${userId(captain)}","sessions_revoked":2}'),(null,'a_new_kind','x','UPDATE','{"token":"abc"}','{"token":"def"}')`);
   const top=await last();await as(admin);
   const [unknown,access,order,account]=await entry([top,top-1,top-2,user]);
   assert.deepEqual([account.kind,account.name,account.target.id],['user_marketer','رنا سعيد',M]);
   assert.deepEqual(account.changes,[{field:'name',type:'text',before:'رنا علي',after:'رنا سعيد'}],'a province that was not chosen did not change');
   assert.deepEqual([order.changes,order.reason],[[{field:'captain_id',type:'captain',before:'سامي',after:'نور'}],'بعيد، اتصل على •••']);
   assert.deepEqual(order.target,{route:'orders',id:O});assert.match(order.name,/^طلب #\d+$/);
   assert.equal(access.no_before,true);assert.deepEqual(field(access,'event'),{field:'event',type:'choice',before_missing:true,before:null,after:'issued'});
   assert.deepEqual([unknown.changes,unknown.target],[[{field:'token',hidden:true}],null],'a kind nobody listed shows no value');
  });

  await t.test('an account reads the entries of its own sections, and every listed field is a real one',async()=>{
   await db.exec('reset role');const every=(await db.query('select id::int id,entity_kind kind from commerce_audit_log order by id desc limit 100')).rows;
   await as(desk);
   const mine=await entry(every.map(e=>e.id));
   assert.ok(mine.length>3&&mine.length<every.length);
   assert.deepEqual([...new Set(mine.map(r=>r.kind))].sort(),['product_categories','product_collection_items','product_collections','products']);
   await assert.rejects(changes(Array.from({length:101},(_,i)=>i)),/حتى 100 سجل/);
   assert.deepEqual(await changes([]),{rows:[]});
   for(const email of [orders,captain]){await as(email);await assert.rejects(changes([product]),/لا صلاحية لقراءة سجل العمليات/);}
   await db.exec('reset role;set role anon');await assert.rejects(changes([product]),/permission denied/);
   await db.exec('reset role');
   const wrong=(await db.query(`select f.kind,f.field from naturecare_private.audit_fields() f where not (f.kind like 'user\\_%' or f.kind in ('order_marketer','order_captain','access_recovery') or (f.kind,f.field)=('delivery_areas','collection_tiers'))
    and not exists(select from pg_trigger g join pg_class c on c.oid=g.tgrelid join pg_attribute a on a.attrelid=c.oid where not g.tgisinternal and g.tgname='commerce_audit' and c.relname=f.kind and a.attname=f.field and not a.attisdropped)
    and not (f.kind='product_availability' and exists(select from pg_attribute a where a.attrelid='product_availability'::regclass and a.attname=f.field))`)).rows;
   assert.deepEqual(wrong,[]);
   assert.equal(await one("select count(*)::int from naturecare_private.audit_fields() where field ~ 'phone|email|token|secret|password|(^|_)code$|avatar'"),0);
  });
 }finally{await db.close();}
});
