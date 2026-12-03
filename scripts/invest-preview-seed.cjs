/* Synthetic content for the local investment preview (scripts/invest-preview.cjs). Every figure, name and phone
 * number here is made up. Money moves only through the same public functions the three clients call, signed in as
 * the synthetic person who would do it, so what the preview shows is what the server would really answer. */
const {randomUUID}=require('node:crypto');
const NAMES={m1:'ريم الحلبي',m2:'هدى سليمان',m3:'سلمى نصر',supA:'لمى درويش',supB:'نور الخطيب',manager:'رنا عيسى'};
const PRODUCTS=['كريم الورد الدمشقي','زيت الياسمين','سيروم اللافندر'];

async function seed(w,{illustrations}){
 const {db,one,as,raw,uid,P,CAPTAIN}=w,products=Object.values(P),id=randomUUID;
 await raw();
 for(const [role,name] of Object.entries(NAMES))await db.query('update naturecare_private.staff_accounts set name=$2 where user_id=$1',[uid(role),name]);
 for(const [n,p] of products.entries()){
  await db.query('update products set name=$2 where id=$1',[p,PRODUCTS[n]]);
  await db.query("insert into product_media(product_id,kind,url,position,role) values($1,'image',$2,0,'card')",[p,illustrations+n+'.svg']);
 }
 await db.query("update captains set name='سامي الأحمد',phone='0944000001' where id=$1",[CAPTAIN.one]);
 await db.query("update captains set name='باسل حداد',phone='0944000002' where id=$1",[CAPTAIN.two]);
 await db.exec("update warehouses set name='مستودع دمشق الرئيسي' where name='Main';update warehouses set name='مستودع كفرسوسة' where name='Second';"
  +"update delivery_areas set name='المزة' where name='Mazza';update delivery_areas set name='كفرسوسة' where name='Kafarsouseh';update delivery_provinces set name='دمشق' where name='Damascus';"
  +"update sales_teams set name='فريق الياسمين' where name='Team A';update sales_teams set name='فريق الورد' where name='Team B';"
  +"insert into settings(key,value) values('currency','ل.س') on conflict(key) do update set value=excluded.value;");
 await w.settings({enabled:true,selected_enabled:true,collective_enabled:true,baskets_enabled:true,transfers_enabled:true,
  cash_deposit_enabled:true,cash_deposit_min:10000,cash_deposit_max:2000000,
  shamcash_enabled:true,shamcash_code:'NC-778812',shamcash_name:'شركة NatureCare',shamcash_min:10000,
  shamcash_instructions:'حوّلي المبلغ إلى الحساب أعلاه من تطبيق شام كاش، ثم أدخلي رقم العملية وصورة الإيصال.',settlement_enabled:true});

 // ريم (m1): moved money in, a cash deposit already collected, one waiting for the captain's visit.
 await as('m1');
 await one("select invest_transfer($1,'to_invest',600000)",[id()]);
 await one("select invest_transfer($1,'to_wallet',50000)",[id()]);
 const collected=id();
 await one('select invest_cash_deposit_submit($1,150000,$2,$3,$4,$5)',[collected,w.area,NAMES.m1,'0911000080','بعد الخامسة مساءً']);
 await as('captain');
 await one('select captain_confirm_invest_deposit($1,1,150000)',[collected]);
 // لمى (supA, supervisor): a transfer, then a Sham Cash deposit waiting for the administration's check.
 await as('supA');
 await one("select invest_transfer($1,'to_invest',400000)",[id()]);
 const sham=id();
 await one('select invest_shamcash_start($1,250000)',[sham]);
 await one('select invest_shamcash_submit($1,1,$2,250000,null)',[sham,'TX-48213377']);
 // هدى (m2): a cash request the captain has not collected yet, so his list is not empty.
 await as('m2');
 await one('select invest_cash_deposit_submit($1,200000,$2,$3,$4,null)',[id(),w.area,NAMES.m2,'0911000081']);
 // سلمى (m3, the other team): a transfer only.
 await as('m3');
 await one("select invest_transfer($1,'to_invest',300000)",[id()]);
 await raw();
}
module.exports={seed,NAMES,PRODUCTS};
