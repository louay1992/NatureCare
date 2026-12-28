/* Synthetic people, products, prices and stores of the pricing preview. Every name, number and price is made up, and the
 * money moves through the same functions the apps call. */
const {company,id}=require('../../tests/goals-fixture.cjs');
const {MEDIA}=require('./art.cjs');

const PASSWORD='preview-fixture';
const CARE=['كريم الورد المرطّب','زيت الأرغان النقي','سيروم اللافندر الليلي','صابون الغار الحلبي','ماء الورد الدمشقي','زبدة الشيا الخام','مقشّر القهوة','قناع الطين الأخضر','زيت حبة البركة','كريم الكاموميل لليدين',
 'بلسم الشفاه بالعسل','تونر البابونج','غسول الشاي الأخضر','زيت اللوز الحلو','كريم الأطفال بالكالندولا','مرطّب الألوفيرا'];
const HAIR=['شامبو إكليل الجبل','بلسم جوز الهند','زيت الخروع للشعر','قناع الشعر بالأفوكادو','سيروم الأرغان للأطراف','شامبو السدر','بخّاخ ماء الأرز','حنّاء طبيعية','زيت القرّاص','مشط خشب الزيتون','شامبو الزنجبيل'];
const HOME=['شاي الزعتر البري','عسل الجبل','زهورات شامية','شمعة الياسمين','زيت الزيتون البكر','كبسولات الكركم','شاي الكركديه','دبس الرمان','بخور العود الخفيف','مخدّة اللافندر','سكّر جوز الهند','خلّ التفاح الطبيعي'];
const PRICES=[320,1450,780,2650,540,3400,1180,4700,960,2150,6200,1750,410,3850,1320,2900,650,5600,2350];

async function seedPricing(db){
 const c=await company('demo',db,{});
 // The demo's two new products fall in different dashboard bands.
 await c.call('admin','select admin_save_marketer_tiers($1::jsonb)',[JSON.stringify({
  revision:1,enabled:true,scope:'all',bands:[{until:10000,rate:20},{until:null,rate:1}]
 })]);
 const own=id(1),oil=id(4);
 await c.raw("update sales_teams set name='فريق الياسمين' where name='Team A'");await c.raw("update sales_teams set name='فريق سلمى' where name='Team B'");
 await c.raw("update delivery_provinces set name='دمشق'");await c.raw("update delivery_areas set name='المزة'");
 await c.raw("insert into settings(key,value) values('currency','ل.س') on conflict(key) do update set value=excluded.value");
 await c.as('admin');
 c.teams.C=await c.save('team',null,{name:'فريق الغاردينيا والياسمين البلدي',join_code:'DEMOC2026',supervisor_email:c.emails.sup,default_margin:7});
 const [{category_id:care}]=await c.raw('select category_id from products where id=$1',[own]);
 await c.raw("update product_categories set name='العناية بالبشرة' where id=$1",[care]);
 await c.as('admin');
 const hair=await c.save('category',null,{name:'العناية بالشعر'}),home=await c.save('category',null,{name:'من الطبيعة إلى بيتك'});
 await c.save('limits',null,{min:3,max:15});
 let n=0;const products=[];
 for(const [names,category] of [[CARE,care],[HAIR,hair],[HOME,home]])for(const name of names){
  const p=n===0?own:n===1?oil:id(1000+n),price=PRICES[(n*7+3)%PRICES.length];
  if(n>1)await c.raw('insert into products(id,name,price,cost,marketer_points) values($1,$2,$3,$4,$5)',[p,name,price,Math.round(price*0.55),n%4]);
  else await c.raw('update products set name=$2,price=$3,cost=$4 where id=$1',[p,name,price,Math.round(price*0.55)]);
  if(n>1)await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,$3)',[id(3),p,40+n]);
  await c.as('admin');
  await c.save('product',p,{category_id:category,published:true,description:`${name}: مكوّنات طبيعية مختارة، يناسب الاستعمال اليومي.`,media:[{kind:'image',url:`${MEDIA}${n}.svg`,alt:name}]});
  products.push(p);n++;
 }
 // One product with options, and two under an offer of the administration.
 await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[own,JSON.stringify({option_name:'الحجم',options:[{id:own,value:'50 مل'},{value:'100 مل'},{value:'200 مل'}]})]);
 await c.raw('update products set price=round(price*1.7) where family_id=$1 and option_position=1',[own]);await c.raw('update products set price=round(price*2.8) where family_id=$1 and option_position=2',[own]);
 await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم الشتاء من NatureCare',description:'',kind:'discount',scope:'products',product_ids:[products[20],products[30]],
  discount_type:'percent',discount_value:15,starts_at:new Date(Date.now()-864e5).toISOString(),ends_at:new Date(Date.now()+80*864e5).toISOString(),active:true})]);
 // Lina and Rima sell in هدى's first team, Dana in her second; هدى sells to her own customers too.
 await c.marketer('m1',id(61),id(161),'لينا حداد','0911000080',c.teams.A,'sup');await c.marketer('m2',id(62),id(162),'ريما الشامي','0911000085',c.teams.A,'sup');
 await c.marketer('m3',id(63),id(163),'دانة العلي','0911000086',c.teams.C,'sup');
 await c.raw('update commerce_settings set door_delivery_enabled=true,door_delivery_fee=75');
 // Lina's store: four priced products, a collection, a routine, two offers and a pinned note, published.
 const mine=(sql,args)=>c.call('m1',sql,args),[a,b,d,e,f]=[products[2],products[1],products[4],products[9],products[16]];
 const cards=(await mine('select commerce_catalog()')).products;
 for(const [p,rate] of [[a,12],[b,18],[d,10],[e,14],[f,12]]){
  const x=cards.find(q=>q.id===p),profit=Math.min(Math.round(x.price*rate/100),Math.floor(x.max_profit));
  await mine('select marketer_save_profit($1,$2)',[p,profit]);
 }
 let s=await mine('select showcase_open()');
 s=await mine('select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,identity:{...s.draft.identity,display_name:'ركن لينا الطبيعي',bio:'أختار لكِ ما أستعمله بنفسي كل يوم.',welcome:'أهلاً بكِ في متجري',cover:'leaf'},
  picks:[a,b],collections:[{id:'glow',name:'إشراقة البشرة',product_ids:[a,b,d]}],routines:[{id:'night',name:'روتين المساء',note:'ثلاث خطوات قبل النوم.',steps:[{product_id:d,label:'تنظيف'},{product_id:a,label:'سيروم'},{product_id:b,label:'ترطيب'}]}],
  offers:[{id:'oil-off',kind:'discount',product_id:b,discount_type:'amount',discount_value:60,ends_at:new Date(Date.now()+45*864e5).toISOString()}]}),s.draft_revision]);
 await mine('select showcase_publish($1)',[s.draft_revision]);
 const store=(await mine('select showcase_open()')).store.code;
 await c.db.exec('reset role');
 const who=r=>({email:c.who(r).email,uid:c.who(r).uid});
 return {password:PASSWORD,store,fixture:{category:care,products},
  people:{admin:who('admin'),'0911000080':who('m1'),'0911000085':who('m2'),'0911000086':who('m3'),'0911000081':who('sup')}};
}
module.exports={seedPricing,PASSWORD};
