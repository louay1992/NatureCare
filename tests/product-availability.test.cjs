// Product availability by governorate (owner, 9 December 2026; docs/product-availability-plan.ar.md) on the real
// migration chain. Shampoo sits in two Damascus captains' warehouses (a third Damascus captain has none), in Homs, and
// not in Aleppo; the main warehouse is in Damascus, whose captains are supplied directly.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('product availability by governorate',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'pa-admin@test',sup:'pa-sup@test'};
 for(const k of ['c1','c2','c3','c4','c5'])emails[k]='pa-'+k+'@test';
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const SHAMPOO=id(1),CREAM=id(2),MAIN=id(10),WD1=id(11),WD2=id(12),WD3=id(13),WH=id(14),WA=id(15);
 let damascus,homs,aleppo,mazza,malki,midan,inshaat,aziziyeh;
 try{
  await bootstrap(db,{availability:true});for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   update warehouses set is_main=false where is_main;
   insert into products(id,name,price,cost) values('${SHAMPOO}','Shampoo',100,40),('${CREAM}','Cream',80,30);
   insert into warehouses(id,name,is_main) values('${MAIN}','Main',true),('${WD1}','WD1',false),('${WD2}','WD2',false),('${WD3}','WD3',false),('${WH}','WH',false),('${WA}','WA',false);
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(21)}','Sami','0944000001','${emails.c1}','${WD1}','${userId(emails.c1)}',0),
    ('${id(22)}','Rami','0944000002','${emails.c2}','${WD2}','${userId(emails.c2)}',0),
    ('${id(23)}','Fadi','0944000003','${emails.c3}','${WD3}','${userId(emails.c3)}',0),
    ('${id(24)}','Hadi','0944000004','${emails.c4}','${WH}','${userId(emails.c4)}',0),
    ('${id(25)}','Nour','0944000005','${emails.c5}','${WA}','${userId(emails.c5)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${WD1}','${SHAMPOO}',4),('${WD2}','${SHAMPOO}',2),('${WD3}','${SHAMPOO}',0),
    ('${WH}','${SHAMPOO}',5),('${MAIN}','${SHAMPOO}',3),
    ('${WD1}','${CREAM}',50),('${WD2}','${CREAM}',50),('${WD3}','${CREAM}',50),('${WH}','${CREAM}',50),('${WA}','${CREAM}',50);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  damascus=await save('province',null,{name:'Damascus'});homs=await save('province',null,{name:'Homs'});aleppo=await save('province',null,{name:'Aleppo'});
  await db.exec(`reset role;update warehouses set province_id='${damascus}' where id='${MAIN}';
   update commerce_settings set direct_supply_provinces=array['${damascus}'::uuid] where id`);
  await as('admin');
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  mazza=await save('area',null,{name:'Mazza',province_id:damascus,delivery_fee:7});
  malki=await save('area',null,{name:'Malki',province_id:damascus,delivery_fee:7});
  midan=await save('area',null,{name:'Midan',province_id:damascus,delivery_fee:7});
  inshaat=await save('area',null,{name:'Inshaat',province_id:homs,delivery_fee:7});
  aziziyeh=await save('area',null,{name:'Aziziyeh',province_id:aleppo,delivery_fee:7});
  for(const [cap,area] of [[21,mazza],[22,malki],[23,midan],[24,inshaat],[25,aziziyeh]])await one('select save_captain_areas($1,$2,$3)',[id(cap),[area],[]]);
  await save('team',null,{name:'Team A',join_code:'TEAMPA2026',supervisor_email:emails.sup,default_margin:10});
  for(const p of [SHAMPOO,CREAM])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  void [malki,midan,inshaat,aziziyeh,raw,seedSession];

  await t.test('scan: units per governorate and warehouse, the main apart, and the suggestion with Damascus areas',async()=>{
   await as('admin');const scan=await one('select admin_product_stock_scan($1)',[SHAMPOO]);
   assert.equal(scan.figures,true);
   const main=scan.warehouses.find(w=>w.id===MAIN);assert.equal(main.is_main,true);assert.equal(Number(main.net),3);
   assert.equal(scan.warehouses.find(w=>w.id===WA).record,'none','no stock row is not a zero');
   assert.equal(scan.warehouses.find(w=>w.id===WD3).record,'stock');
   const by=Object.fromEntries(scan.provinces.map(p=>[p.name,p]));
   assert.deepEqual([Number(by.Damascus.units),Number(by.Damascus.areas_covered),Number(by.Damascus.areas_total),by.Damascus.multi],[6,2,3,true]);
   assert.deepEqual([Number(by.Homs.units),by.Homs.multi],[5,false]);
   assert.equal(Number(by.Aleppo.units),0);
   assert.equal(scan.suggestion.state,'provinces');
   const sd=Object.fromEntries(scan.suggestion.provinces.map(p=>[p.name,p]));
   assert.deepEqual(Object.keys(sd).sort(),['Damascus','Homs']);
   assert.deepEqual(sd.Damascus.areas.map(a=>a.name),['Malki','Mazza'],'several warehouses: the covered areas');
   assert.equal(sd.Homs.areas,undefined,'one warehouse: the whole governorate');
   assert.match(scan.suggestion.text,/محافظة Damascus في المناطق: Malki، Mazza/);
  });

  await t.test('the card labels need an approved marketer',async()=>{
   await as('admin');await assert.rejects(one('select marketer_availability_catalogue()'),/عضوية/);
  });
 }finally{await db.close();}
});
