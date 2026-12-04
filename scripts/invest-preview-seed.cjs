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

 // The administration opens three products for investment, one collective campaign and one basket.
 const J=JSON.stringify;
 const terms=(product,unit_cost,unit_profit)=>one('select invest_admin_save_product_terms($1,$2,$3::jsonb)',[id(),product,J({enabled:true,paused:false,
  unit_cost,unit_profit,min_pieces:1,max_pieces:10,eligible_qty:60,reserve_qty:5,warehouse_ids:null,team_policy:'inherit',effective_at:null,note:null})]);
 await as('admin');
 await terms(products[0],50000,5000);await terms(products[1],40000,4000);await terms(products[2],30000,3000);
 const campaign=id();
 await one('select invest_admin_campaign_save($1,0,$2::jsonb)',[campaign,J({title:'دفعة زيت الياسمين · كانون',note:'دفعة واحدة تُباع عبر الشبكة كلها.',product_id:products[1],
  batch_qty:20,shares_total:20,unit_cost:40000,unit_profit:4000,min_shares:1,max_shares:8,opens_at:null,closes_at:new Date(Date.now()+6*86400000).toISOString(),warehouse_ids:null})]);
 await one("select invest_admin_campaign_action($1,$2,1,'open','{}'::jsonb)",[campaign,id()]);
 await one('select invest_admin_basket_save($1,0,$2::jsonb)',[id(),J({title:'سلة العناية اليومية',note:'كريم الورد مع سيروم اللافندر.',status:'enabled',
  items:[{product_id:products[0],pieces:2},{product_id:products[2],pieces:3}]})]);
 // Participations: ريم funds five pieces, لمى (her supervisor) four; سلمى and ريم take shares in the campaign.
 const fund=async(role,product,pieces)=>{await as(role);const preview=await one('select invest_selected_preview($1,$2)',[product,pieces]);
  return one('select invest_selected_confirm($1,$2,$3,$4)',[id(),product,pieces,preview.terms.id]);};
 const subscribe=async(role,shares)=>{await as(role);const c=await one('select invest_campaign($1)',[campaign]);
  return one('select invest_collective_subscribe($1,$2,$3,$4)',[id(),campaign,shares,c.revision]);};
 await fund('m1',products[0],5);await fund('supA',products[0],4);
 await subscribe('m3',5);await subscribe('m1',4);
 // Sales after the participations: the other team sells three pieces (they count for ريم), ريم sells two herself
 // (never counted for her, and excluded for her supervisor by the default team rule), هدى has one still on the road.
 let phone=100;
 const order=async(role,product,qty)=>{
  await as(role);const items=J([{product_id:product,qty,profit:10}]);
  const quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',[w.province,w.area,items]);
  const made=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(),quote.revision,w.province,w.area,
   J({name:'زبونة المعاينة '+(++phone-100),phone:'09000'+String(phone).padStart(5,'0'),address:'المزة، شارع 5',note:''}),items]);
  return typeof made==='string'?made:(made.id||made.order_id||made.order?.id);
 };
 const deliver=async o=>{await as('captain');await one("select set_order_status($1,'in_delivery',null)",[o]);await one('select deliver_order($1,null)',[o]);};
 await deliver(await order('m3',products[0],3));
 await deliver(await order('m1',products[0],2));
 const road=await order('m2',products[0],1);await as('captain');await one("select set_order_status($1,'in_delivery',null)",[road]);
 await as('admin');await one("select invest_admin_run_settlement($1,'now')",[id()]);
 await raw();
}
module.exports={seed,NAMES,PRODUCTS};
