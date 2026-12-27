// Free-piece offers (1+1 and the gift) in the console's offers tab: drives the real console from dist/ (npm run build)
// against a synthetic Supabase fixture whose admin_offers, admin_save_offer, admin_offer_action and admin_offer_preview
// follow migrations 20261207020000 and 20261207050000 (offer_parse's free checks and messages, the kind that never
// changes, the set preview) and 20261207060000 section 8 (basket tiers: min_total, the gift, the tier ladder preview,
// the order's counted and gift lines), 20261207130000 (up to 12 gifts per tier, in order, the marketer picks one; the
// preview counts the dearest), with an offer of a later kind that the editor opens to read only.
// Pass a directory to keep screenshots of each state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const SHOTS=process.argv[2]?path.resolve(process.argv[2]):null;
const NOW='2026-12-07T09:00:00Z';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null}),failure=message=>Promise.resolve({data:null,error:{message}});
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),HAIR=uuid(901),COL=uuid(950),DAY=864e5,now=()=>Date.now(),iso=t=>new Date(t).toISOString();
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',
  media:[{id:'m'+n,kind:'image',url:'https://cdn.example/'+n+'.webp',thumb_url:'https://cdn.example/'+n+'-t.webp',alt:'',role:'card',position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,...extra});
const products=[
 p(1,'ماء الورد الدمشقي',{price:12000,cost:5000,collections:[COL]}),
 p(2,'زيت الأرغان',{price:25000,cost:21000}),
 p(3,'صابون الغار الحلبي التقليدي المعطّر بزيت الزيتون البكر وزيت الغار الأصلي',{price:8000,cost:7500,category_id:HAIR,category:'العناية بالشعر'}),
 p(4,'كريم اليدين',{price:15000,cost:null}),
 p(5,'شامبو الأعشاب',{price:18000,cost:9000,category_id:HAIR,category:'العناية بالشعر',collections:[COL]}),
 p(6,'منتج مؤرشف',{archived_at:'2026-11-01T00:00:00Z',status:'archived',app_published:false})];
const M=(n,title,extra)=>({id:uuid(n),title,description:'',kind:'discount',scope:'products',product_ids:[],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,
  starts_at:iso(now()-3*DAY),ends_at:null,active:true,max_per_order:null,total_limit:null,position:0,created_at:iso(now()-10*DAY+n*1000),updated_at:iso(now()-DAY),
  usage:{orders:0,units:0,discount_total:0},used:false,...extra});
window.offers=window.__offers==='empty'?[]:[
 M(1,'خصم الشتاء على ماء الورد',{product_ids:[uuid(1),uuid(2)],discount_value:20,ends_at:iso(now()+5*DAY),total_limit:50,max_per_order:3,usage:{orders:3,units:7,discount_total:21600},used:true}),
 M(7,'اشترِ 2 وخذ 1 من ماء الورد',{kind:'bundle',product_ids:[uuid(1)],discount_type:null,discount_value:null,buy_qty:2,get_qty:1,max_per_order:4,ends_at:iso(now()+9*DAY),position:1,usage:{orders:2,units:3,discount_total:15000},used:true}),
 M(8,'هدية كريم اليدين مع منتجات الشعر',{kind:'gift',scope:'category',category_id:HAIR,discount_type:null,discount_value:null,buy_qty:2,get_qty:1,gift_product_id:uuid(4),starts_at:iso(now()+2*DAY),position:2}),
 M(9,'هدية سلة مئة ألف',{kind:'basket',scope:'all',discount_type:null,discount_value:null,min_total:100000,get_qty:1,gift_product_id:uuid(4),total_limit:40,position:3,usage:{orders:4,units:4,discount_total:60000},used:true}),
 M(10,'هدية سلة نصف مليون',{kind:'basket',scope:'all',discount_type:null,discount_value:null,min_total:500000,get_qty:2,gift_product_id:uuid(2),gift_ids:[uuid(2),uuid(5)],starts_at:iso(now()+DAY),position:4}),
 M(11,'عرض من نوع لاحق',{kind:'future_kind',scope:'all',discount_type:null,discount_value:null,active:false}),
 M(5,'مسودة للحذف',{product_ids:[uuid(4)],active:false,discount_value:15})];
const statusOf=o=>o.ends_at&&Date.parse(o.ends_at)<=now()?'ended':!o.active?'draft':Date.parse(o.starts_at)>now()?'scheduled':'active';
const covers=(o,x)=>x.active&&!x.archived_at&&(o.scope==='all'||(o.scope==='products'&&o.product_ids.includes(x.id))||(o.scope==='category'&&x.category_id===o.category_id)||(o.scope==='collection'&&(x.collections||[]).includes(o.collection_id)));
const priceOf=(o,price)=>o.discount_type==='percent'?Math.round(price*(1-o.discount_value/100)*100)/100:price-o.discount_value;
const giftIds=o=>o.gift_ids||(o.gift_product_id?[o.gift_product_id]:[]);
const json=o=>{const g=products.find(x=>x.id===o.gift_product_id);return {...o,gifts:o.kind==='basket'?giftIds(o).map(id=>products.find(x=>x.id===id)).map(x=>({id:x.id,name:x.name,price:x.price})):[],status:statusOf(o),products:products.filter(x=>o.product_ids.includes(x.id)).map(x=>({id:x.id,name:x.name,price:x.price})),gift:g?{id:g.id,name:g.name,price:g.price}:null};};
// offer_parse's own checks and messages, in its order (20261207140000: channels, an optional gift, a tier's order discount
// and free delivery for the balance purchase, a discount from a quantity).
const channelsOf=c=>{if(c==null)return ['customer','personal'];if(!Array.isArray(c)||!c.length||c.some(x=>!['customer','personal'].includes(x)))throw 'اختر قناة العرض: طلبات الزبائن أو الشراء من الرصيد أو كلتيهما';return [...new Set(c)].sort();};
const personalOnly=c=>c.length===1&&c[0]==='personal';
function parse(v,id){
 const kind=v.kind||'discount',free=kind==='bundle'||kind==='gift',ch=channelsOf(v.channels);
 if(v.min_qty!=null&&kind!=='discount')throw 'الحد الأدنى للكمية لعروض الخصم فقط';
 if(kind==='basket'){
  const f=parse({...v,kind:'discount',scope:'all',discount_type:'percent',discount_value:1,max_per_order:null,min_qty:null,free_delivery:false},id);
  const t=v.min_total==null?null:Number(v.min_total);
  if(t==null||!(t>0)||t>1e9||Math.round(t*100)!==t*100)throw 'حد قيمة السلة مبلغ موجب';
  // basket_gift_ids: gift_product_ids (each once, in order, one to 12) or the older gift_product_id; none is a tier without a gift.
  const ids=Array.isArray(v.gift_product_ids)?[...new Set(v.gift_product_ids)]:v.gift_product_id?[v.gift_product_id]:[],gift=ids.length>0;
  if(gift&&(v.get_qty==null||!Number.isInteger(Number(v.get_qty))||v.get_qty<1||v.get_qty>100))throw 'عدد قطع الهدية من 1 إلى 100';
  if(ids.length>12)throw 'اختر من هدية إلى 12 هدية لكل حد';
  if(gift&&!ids.every(i=>products.some(q=>q.id===i&&q.active&&!q.archived_at)))throw 'اختر منتج الهدية من المنتجات المتاحة';
  const dt=v.discount_type||null,dv=dt?Number(v.discount_value):null;
  if(dt){
   if(v.discount_value==null||Math.round(dv*100)!==dv*100)throw 'راجع قيمة خصم السلة';
   if(dt==='percent'&&(dv<1||dv>90))throw 'نسبة خصم السلة بين 1 و90';
   if(dt==='amount'&&(dv<=0||dv>=t))throw 'مبلغ خصم السلة أكبر من صفر وأقل من حد السلة';
  }
  if(!gift&&!dt&&!v.free_delivery)throw 'حد السلة يعطي هدية أو خصماً أو توصيلاً مجانياً: اختر واحداً منها على الأقل';
  if(!gift&&v.total_limit!=null)throw 'الحد الكلي يعدّ قطع الهدية؛ حد السلة بلا هدية لا يأخذ حداً كلياً';
  return {...f,kind:'basket',discount_type:dt,discount_value:dv,buy_qty:null,max_per_order:null,get_qty:gift?Number(v.get_qty):null,gift_product_id:ids[0]||null,gift_ids:ids,min_total:t,channels:ch,min_qty:null,free_delivery:!!v.free_delivery};
 }
 if(v.free_delivery)throw 'التوصيل المجاني من مزايا حدود السلة';
 const f={id:id||uuid(700+window.offers.length+Math.floor(Math.random()*90)),title:String(v.title||'').trim(),description:String(v.description||'').trim(),kind,scope:v.scope||'products',
  product_ids:v.scope==='products'?[...new Set(v.product_ids||[])]:[],category_id:v.scope==='category'?v.category_id:null,collection_id:v.scope==='collection'?v.collection_id:null,
  discount_type:free?null:v.discount_type,discount_value:free?null:v.discount_value,buy_qty:null,get_qty:null,gift_product_id:null,
  starts_at:v.starts_at||iso(now()),ends_at:v.ends_at||null,active:!!v.active,max_per_order:v.max_per_order,total_limit:v.total_limit,position:v.position||0,channels:ch,min_qty:null,free_delivery:false};
 if(!['discount','bundle','gift','basket'].includes(kind))throw 'نوع العرض غير معروف';
 if(!f.title||f.title.length>80)throw 'العنوان مطلوب ولا يتجاوز 80 حرفاً';
 if(f.scope==='products'&&(!f.product_ids.length||f.product_ids.some(x=>!products.some(q=>q.id===x&&!q.archived_at))))throw 'اختر منتجاً واحداً على الأقل من المنتجات المتاحة';
 if(f.scope==='category'&&![SKIN,HAIR].includes(f.category_id))throw 'اختر صنف العرض';
 if(f.scope==='collection'&&f.collection_id!==COL)throw 'اختر مجموعة العرض';
 if(free){
  const whole=n=>n!=null&&Number.isInteger(Number(n))&&n>=1&&n<=100;
  if(!whole(v.buy_qty))throw 'عدد القطع المدفوعة من 1 إلى 100';
  if(!whole(v.get_qty))throw 'عدد القطع المجانية من 1 إلى 100';
  if(kind==='gift'&&!products.some(q=>q.id===v.gift_product_id&&q.active&&!q.archived_at))throw 'اختر المنتج المجاني من المنتجات المتاحة';
  f.buy_qty=Number(v.buy_qty);f.get_qty=Number(v.get_qty);f.gift_product_id=kind==='gift'?v.gift_product_id:null;
 }else{
  if(f.discount_value==null||Math.round(f.discount_value*100)!==f.discount_value*100)throw 'راجع قيمة الخصم';
  if(f.discount_type==='percent'&&(f.discount_value<1||f.discount_value>90))throw 'النسبة بين 1 و90';
  if(f.discount_type==='amount'){const low=Math.min(...products.filter(x=>covers(f,x)).map(x=>x.price));if(!isFinite(low))throw 'لا منتجات متاحة في نطاق العرض';if(f.discount_value<=0||f.discount_value>=low)throw 'مبلغ الخصم يجب أن يكون أقل من سعر كل منتج في العرض (أقل سعر '+low+')';}
 }
 if(f.ends_at&&Date.parse(f.ends_at)<=Date.parse(f.starts_at))throw 'تاريخ النهاية يجب أن يكون بعد البداية';
 if(v.min_qty!=null){
  const q=Number(v.min_qty);if(!Number.isInteger(q)||q<1||q>10000)throw 'الحد الأدنى للكمية من 1 إلى 10000 قطعة';
  if(q>1){if(f.scope!=='products')throw 'خصم الكمية على منتجات محددة: اختر نطاق «منتجات محددة»';if(!personalOnly(ch))throw 'خصم الكمية متاح الآن في الشراء من الرصيد فقط: اختر قناة «الشراء من الرصيد» وحدها';f.min_qty=q;}
 }
 return f;
}
const hold=key=>window['hold'+key]||Promise.resolve();
function catalogue(){
 const live=window.offers.filter(o=>statusOf(o)==='active'&&o.kind==='discount');
 return {rankings:{new_days:30,popular_days:30,popular_count:12},collections:[{id:COL,name:'اختيارات الإدارة',kind:'editorial',status:'active',product_ids:[uuid(1),uuid(5)],position:0}],tags:['ترطيب'],
  products:products.map(x=>{const best=live.filter(o=>covers(o,x)).map(o=>({o,price:priceOf(o,x.price)})).sort((a,b)=>a.price-b.price)[0];
   return {...clone(x),offer:best?{id:best.o.id,title:best.o.title,discount_type:best.o.discount_type,discount_value:best.o.discount_value,ends_at:best.o.ends_at,regular_admin_price:x.price,admin_price:best.price}:null};})};
}
const order={id:'o1',order_no:77,status:'delivered',order_source:'marketer_app',customer_name:'زبونة العروض',customer_phone:'0933333333',customer_address:'دمشق',captain_id:null,area_id:null,total:47200,delivery_fee:5000,items_total:42200,created_at:'2026-12-06T10:00:00Z'};
const rows={captains:[]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const error=table==='marketer_programme_settings'?{message:'no programme'}:null;
  const q={then:(ok,err)=>Promise.resolve({data:rows[table]||[],error}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer(window.__readOnly?{role:'staff',perms:['console:catalogue:read','console:orders:read']}:{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0},{id:HAIR,name:'العناية بالشعر',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer(catalogue());
  if(name==='admin_product_history')return answer([]);
  if(name==='working_orders')return answer([order]);
  if(name==='admin_order_directory')return answer({total:1,amount:order.total,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='admin_order_details')return answer({...order,items:[
    {id:'i1',product_id:uuid(1),name:'ماء الورد الدمشقي',qty:2,unit_price:10800,line_total:21600,admin_price:9600,supervisor_share:480,marketer_profit:720,manager_share:0,deputy_share:0,cost:5000,
     offer:{id:uuid(1),title:'خصم الشتاء على ماء الورد',role:'discount',regular_unit_price:13500,admin_price:9600,regular_admin_price:12000,discount_type:'percent',discount_value:20}},
    {id:'i2',product_id:uuid(5),name:'شامبو الأعشاب',qty:6,unit_price:20600,line_total:123600,admin_price:18000,supervisor_share:750,marketer_profit:4850,manager_share:0,deputy_share:0,cost:9000,
     offer:{id:uuid(9),kind:'basket',role:'basket',title:'هدية سلة مئة ألف',min_total:100000,regular_unit_price:20600,regular_admin_price:18000,admin_price:18000}},
    {id:'i3',product_id:uuid(4),name:'كريم اليدين',qty:1,unit_price:0,line_total:0,admin_price:0,supervisor_share:0,marketer_profit:0,manager_share:0,deputy_share:0,cost:null,
     offer:{id:uuid(9),kind:'basket',role:'free',title:'هدية سلة مئة ألف',min_total:100000,get_qty:1,gift_product_id:uuid(4),regular_unit_price:20600,regular_admin_price:15000,admin_price:0}}],
   breakdown:{product_value:34200,cost:15000,supervisor:1710,marketer:6290,manager:0,deputy:0,company_net:11200,offer_discount:4800},events:[]});
  if(name==='admin_offers')return hold('Offers').then(()=>window.failOffers?{data:null,error:{message:window.failOffers}}:{data:{offers:window.offers.map(json).sort((a,b)=>['active','scheduled','draft','ended'].indexOf(a.status)-['active','scheduled','draft','ended'].indexOf(b.status)||a.position-b.position||b.created_at.localeCompare(a.created_at))},error:null});
  if(name==='admin_save_offer')return hold('Save').then(()=>{
   if(window.failSave){const m=window.failSave;window.failSave=null;return {data:null,error:{message:m}};}
   try{const f=parse(args.p,args.p_id);const old=window.offers.find(o=>o.id===args.p_id);if(old&&old.kind!==f.kind)throw 'لا يتغير نوع العرض بعد إنشائه؛ أنشئ عرضاً جديداً';const row={...(old||{usage:{orders:0,units:0,discount_total:0},used:false,created_at:iso(now())}),...f,updated_at:iso(now())};
    window.offers=[row,...window.offers.filter(o=>o.id!==row.id)];return {data:json(row),error:null};}
   catch(m){return {data:null,error:{message:String(m)}};}
  });
  if(name==='admin_offer_action')return hold('Action').then(()=>{
   const f=window.offers.find(o=>o.id===args.p_id);if(!f)return {data:null,error:{message:'العرض غير موجود'}};
   const a=args.p_action;
   if(a==='activate'){if(f.ends_at&&Date.parse(f.ends_at)<=now())return {data:null,error:{message:'انتهى موعد العرض؛ عدّل تاريخ النهاية ثم فعّله'}};f.active=true;}
   else if(a==='pause')f.active=false;
   else if(a==='end'){if(!(f.ends_at&&Date.parse(f.ends_at)<=now())){f.starts_at=iso(Math.min(Date.parse(f.starts_at),now()-1000));f.ends_at=iso(now());}}
   else if(a==='duplicate'){const over=f.ends_at&&Date.parse(f.ends_at)<=now();const c={...clone(f),id:uuid(800+window.offers.length),title:f.title.slice(0,72)+' (نسخة)',active:false,usage:{orders:0,units:0,discount_total:0},used:false,created_at:iso(now()),
     starts_at:over?iso(now()):f.starts_at,ends_at:over?iso(now()+Date.parse(f.ends_at)-Date.parse(f.starts_at)):f.ends_at};window.offers.unshift(c);return {data:json(c),error:null};}
   else if(a==='delete'){if(f.used||window.refuseDelete)return {data:null,error:{message:'استُخدم العرض في طلبات؛ أنهِه بدل حذفه ليبقى أثره في الطلبات والتقارير'}};window.offers=window.offers.filter(o=>o.id!==f.id);return {data:{id:f.id,deleted:true},error:null};}
   return {data:json(f),error:null};
  });
  if(name==='admin_offer_preview')return hold('Preview').then(()=>{
   try{const f=parse(args.p,args.p.id||null);
    const others=x=>window.offers.filter(o=>o.id!==f.id&&['active','scheduled'].includes(statusOf(o))&&covers(o,x)).map(o=>({id:o.id,title:o.title,kind:o.kind,status:statusOf(o),price:o.kind==='discount'?priceOf(o,x.price):null}));
    if(f.kind==='basket'){
     // Every gift with its value and cost for get_qty pieces; the dearest leads (the worst case for the company).
     const list=f.gift_ids.map(id=>products.find(q=>q.id===id));
     const g=[...list].sort((a,b)=>b.price-a.price||(b.cost||0)-(a.cost||0))[0];
     const gifts=list.map(x=>({id:x.id,name:x.name,value:f.get_qty*x.price,cost:x.cost==null?null:f.get_qty*x.cost}));
     const value=gifts.length?Math.max(...gifts.map(x=>x.value)):null,costs=gifts.map(x=>x.cost).filter(x=>x!=null),cost=costs.length?Math.max(...costs):null;
     const chs=o=>o.channels||['customer','personal'];
     return {data:{status:statusOf(f),products:[],basket:{min_total:f.min_total,get_qty:f.get_qty,channels:f.channels,discount_type:f.discount_type,discount_value:f.discount_value,free_delivery:f.free_delivery,
      discount_at_min:f.discount_type==='percent'?Math.round(f.min_total*f.discount_value/100):f.discount_type==='amount'?Math.min(f.discount_value,f.min_total):0,
      gift:g?{id:g.id,name:g.name,price:g.price,cost:g.cost}:null,gifts,
      gift_value:value,gift_cost:cost,value_rate:value==null?null:Math.round(value*10000/f.min_total)/100,cost_rate:cost==null?null:Math.round(cost*10000/f.min_total)/100,
      tiers:window.offers.filter(o=>o.kind==='basket'&&o.id!==f.id&&['active','scheduled'].includes(statusOf(o))&&chs(o).some(c=>f.channels.includes(c))).sort((a,b)=>a.min_total-b.min_total)
       .map(o=>({id:o.id,title:o.title,status:statusOf(o),min_total:o.min_total,get_qty:o.get_qty,gift_name:products.find(q=>q.id===o.gift_product_id)?.name,gift_count:giftIds(o).length,
        channels:chs(o),discount_type:o.discount_type,discount_value:o.discount_value,free_delivery:!!o.free_delivery}))}},error:null};}
    const scope=products.filter(x=>covers(f,x)).sort((a,b)=>a.name.localeCompare(b.name));
    if(f.kind==='bundle'||f.kind==='gift')return {data:{status:statusOf(f),products:scope.map(x=>{const g=products.find(q=>q.id===(f.gift_product_id||x.id));
     const set_price=f.buy_qty*x.price,set_cost=f.buy_qty*(x.cost||0)+f.get_qty*(g.cost||0);
     return {product_id:x.id,name:x.name,regular_price:x.price,price:x.price,cost:x.cost,buy_qty:f.buy_qty,get_qty:f.get_qty,gift:{id:g.id,name:g.name,price:g.price,cost:g.cost},
      set_price,set_cost,margin:set_price-set_cost,below_cost:set_price<set_cost,other_offers:others(x)};})},error:null};
    return {data:{status:statusOf(f),products:scope.map(x=>{const price=priceOf(f,x.price);return {product_id:x.id,name:x.name,regular_price:x.price,price,cost:x.cost,
     margin:x.cost==null?null:price-x.cost,below_cost:x.cost!=null&&price<x.cost,invalid:price<=0,other_offers:others(x)};})},error:null};}
   catch(m){return {data:null,error:{message:String(m)}};}
  });
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin,passed=0,failed=0;const failures=[];
async function check(name,fn){
 try{await fn();passed++;console.log('✓ '+name);}
 catch(e){failed++;failures.push([name,e]);console.log('✗ '+name+'\n   '+String(e&&e.stack||e).split('\n').slice(0,4).join('\n   '));}
}
async function open({viewport={width:1280,height:900},readOnly=false,empty=false,reducedMotion='no-preference',hash='catalogue',large=false,setup}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760,isMobile:false});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 await context.addInitScript(({readOnly,empty})=>{if(readOnly)window.__readOnly=true;if(empty)window.__offers='empty';},{readOnly,empty});
 if(setup)await context.addInitScript(setup);
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#'+hash);
 if(large)await page.evaluate(()=>{document.documentElement.dataset.type='large';});
 return {page,context,errors,close:()=>context.close()};
}
const shot=(page,name,opts={})=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png'),...opts}):Promise.resolve();
async function offersTab(page){
 await page.locator('#page [data-action="cat-tab"][data-value="offers"]').click();
 await page.locator('#page .offer-list, #page .offer-empty, #page .offer-problem').first().waitFor();
}
const visibleRows=page=>page.locator('#page .offer-table tbody tr:visible, #page .offer-card:visible');
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,sheet:document.querySelector('#sheet[open]')?document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth:0}));assert.ok(w.doc<=w.view+1,`${label}: page scrolls sideways (${w.doc} > ${w.view})`);assert.ok(w.sheet<=1,`${label}: sheet scrolls sideways by ${w.sheet}px`);};
const settle=page=>page.waitForTimeout(450);

const lastCall=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).at(-1)?.[1],name);
const previewIdle=page=>page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading'));
async function newOffer(page,kindLabel){
 await page.locator('#page [data-action="offer-new"]:visible').first().click();
 const form=page.locator('#offer-form');await form.waitFor();
 if(kindLabel)await form.locator('.offer-kind-section .offer-seg-opt',{hasText:kindLabel}).click();
 return form;
}

(async()=>{
 if(SHOTS)await fs.mkdir(SHOTS,{recursive:true});
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':file.endsWith('.ttf')?'font/ttf':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
 try{
  await check('desktop list: 2+1 and gift read in their rows with their terms; free pieces in the usage; the basket offer is listed',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const row=t=>page.locator('#page .offer-table tbody tr',{hasText:t});
    const bundle=await row('اشترِ 2 وخذ 1 من ماء الورد').innerText();
    assert.match(bundle,/2\+1/);assert.match(bundle,/اشترِ 2 وخذ 1 مجانًا من المنتج نفسه|اشترِ قطعتين وخذ قطعة واحدة مجانًا من المنتج نفسه/);
    assert.match(bundle,/3 قطع مجانًا/,'free pieces in the usage');
    const gift=await row('هدية كريم اليدين').innerText();
    assert.match(gift,/هدية/);assert.match(gift,/كريم اليدين/);
    const basket=await row('هدية سلة مئة ألف').innerText();
    assert.match(basket,/هدية السلة/);assert.match(basket,/قطعة واحدة من «كريم اليدين» لكل طلب تبلغ سلته 100,000/);
    assert.match(basket,/السلة كلها/);assert.match(basket,/4 قطع هدية/);assert.match(basket,/40 قطعة هدية للدرجة كلها/);
    assert.match(await row('عرض من نوع لاحق').innerText(),/عرض/);
    await settle(page);
    await shot(page,'c01-desktop-1280-offers-list-kinds');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a new 1+1 offer — kind once, quick chips, Arabic digits, waiting preview, set preview with margin, below cost and other offers, validation, save body, toast',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page);
    assert.equal(await form.locator('.offer-kind-section [name=kind]:checked').inputValue(),'discount','a new offer starts as a discount');
    assert.equal(await form.locator('[data-kind-panel="free"]').isVisible(),false);
    await form.locator('.offer-kind-section .offer-seg-opt',{hasText:'1+1'}).click();
    assert.equal(await form.locator('[data-kind-panel="discount"]').isVisible(),false,'the discount section steps aside');
    assert.equal(await form.locator('[data-kind-panel="free"]').isVisible(),true);
    assert.equal(await form.locator('.offer-gift').isVisible(),false,'no gift product for a 1+1');
    assert.match((await form.locator('[data-offer-kind-help]').innerText()).replace(/\p{Cf}/gu,''),/1\+1 أو 2\+1/);
    assert.match(await form.locator('[data-limit-label="max"]').textContent(),/قطع مجانية/);
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/يلزم اختيار منتج/);
    await form.locator('[name=title]').fill('اشترِ واحدة وخذ الثانية');
    await form.locator('.offer-pick',{hasText:'زيت الأرغان'}).click();
    await form.locator('.offer-pick',{hasText:'ماء الورد الدمشقي'}).click();
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/كم قطعة تُشترى/,'the preview waits for the counts');
    await form.getByRole('button',{name:'2+1'}).click();
    assert.equal(await form.locator('[name=buy_qty]').inputValue(),'2');assert.equal(await form.locator('[name=get_qty]').inputValue(),'1');
    assert.equal(await form.getByRole('button',{name:'2+1'}).getAttribute('aria-pressed'),'true');
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/قطعتين.*قطعة واحدة/);
    await page.locator('#sheet .opr').first().waitFor();await previewIdle(page);
    const preview=page.locator('#sheet [data-offer-preview]');
    const argan=preview.locator('.opr').filter({has:page.locator('.opr-name',{hasText:'زيت الأرغان'})});
    assert.match(await argan.innerText(),/تحت التكلفة/,'2 × 25,000 against 3 × 21,000 is under cost');
    const rose=preview.locator('.opr').filter({has:page.locator('.opr-name',{hasText:'ماء الورد الدمشقي'})});
    assert.match(await rose.innerText(),/24,000|٢٤٬٠٠٠|24٬000/,'set price 2 × 12,000');
    assert.match(await rose.innerText(),/هامش الشركة على المجموعة/);
    assert.match(await rose.innerText(),/خصم الشتاء على ماء الورد/,'another live offer reaches it');
    assert.match(await rose.innerText(),/حلّ هذا العرض محل الخصم/);
    assert.match(await rose.innerText(),/اشترِ 2 وخذ 1 من ماء الورد/);
    assert.match(await rose.innerText(),/لا تُجمع/);
    assert.match(await rose.innerText(),/هدية السلة لا تحسب في حدها منتجًا عليه عرض/,'the basket tier reaching every product is explained');
    assert.match(await page.locator('#sheet [data-offer-impact]').innerText(),/تحت التكلفة/);
    await page.waitForTimeout(400);
    await shot(page,'c02-desktop-1280-bundle-preview');
    // Arabic-Indic digits typed into the counts become Latin.
    await form.locator('[name=get_qty]').fill('');
    await form.locator('[name=get_qty]').type('٢');
    assert.equal(await form.locator('[name=get_qty]').inputValue(),'2');
    // Client validation in the server's words.
    await form.locator('[name=get_qty]').fill('0');
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-get_qty-error').innerText(),/عدد القطع المجانية من 1 إلى 100/);
    assert.equal(await page.evaluate(()=>document.activeElement?.name),'get_qty');
    await shot(page,'c03-desktop-1280-bundle-error');
    await form.locator('[name=get_qty]').fill('1');
    // A server refusal lands on its field.
    await page.evaluate(()=>{window.failSave='عدد القطع المدفوعة من 1 إلى 100';});
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#sheet #of-buy_qty-error',{hasText:'القطع المدفوعة'}).waitFor();
    await form.locator('.offer-toggle:has([name=active])').click();
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#toast.visible',{hasText:'تُضاف القطع المجانية تلقائيًا'}).waitFor();
    const body=await lastCall(page,'admin_save_offer');
    assert.equal(body.p.kind,'bundle');assert.equal(body.p.buy_qty,2);assert.equal(body.p.get_qty,1);assert.equal(body.p.gift_product_id,null);
    assert.ok(!('discount_value' in body.p)&&!('discount_type' in body.p),'a free offer sends no discount');
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    const saved=page.locator('#page .offer-table tbody tr',{hasText:'اشترِ واحدة وخذ الثانية'});
    assert.match(await saved.innerText(),/2\+1/);
    await page.waitForTimeout(300);
    await shot(page,'c04-desktop-1280-bundle-saved');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a new gift offer — its own product search, the chosen chip, waiting for the gift, the missing gift error, the set cost with the gift, save',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'هدية مع منتج');
    assert.equal(await form.locator('.offer-gift').isVisible(),true);
    assert.equal(await form.locator('[data-free-quick]').isVisible(),false,'the 1+1 shortcuts are for the same product only');
    await form.locator('[name=title]').fill('كريم اليدين هدية مع الشامبو');
    await form.locator('.offer-pick',{hasText:'شامبو الأعشاب'}).first().click();
    await form.locator('[name=buy_qty]').fill('1');await form.locator('[name=get_qty]').fill('1');
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/اختيار المنتج المجاني/);
    assert.match(await form.locator('[data-gift-chosen]').innerText(),/لم تختر المنتج المجاني/);
    // Searching the gift list leaves the products list as it is.
    await form.locator('[data-offer-gift-search]').fill('كريم');
    assert.equal(await form.locator('#of-gift-list .offer-gift-pick:visible').count(),1);
    assert.ok(await form.locator('#of-pick-list .offer-pick:visible').count()>1,'the products list is not filtered by the gift search');
    await form.locator('[data-offer-gift-search]').fill('لا يوجد');
    assert.equal(await form.locator('#of-gift-list .offer-pick-none').isVisible(),true);
    await form.locator('[data-offer-gift-search]').fill('');
    // Save without a gift: the error sits by the gift search.
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-gift_product_id-error').innerText(),/اختيار المنتج المجاني/);
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-offer-gift-search]')),true);
    await shot(page,'c05-desktop-1280-gift-missing');
    await form.locator('#of-gift-list .offer-gift-pick',{hasText:'كريم اليدين'}).click();
    assert.match(await form.locator('[data-gift-chosen]').innerText(),/كريم اليدين/);
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/«كريم اليدين»/);
    await page.locator('#sheet .opr').first().waitFor();await previewIdle(page);
    const opr=await page.locator('#sheet .opr').first().innerText();
    assert.match(opr,/من «كريم اليدين»/);assert.match(opr,/لا تكلفة مسجلة لها/,'the gift has no recorded cost');
    assert.match(opr,/كلفة المجموعة 9,000|كلفة المجموعة ٩٬٠٠٠|9٬000/);
    assert.match(opr,/هدية كريم اليدين مع منتجات الشعر/,'the scheduled gift on the same category reaches it');
    await page.waitForTimeout(400);
    await shot(page,'c06-desktop-1280-gift-preview');
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#toast.visible',{hasText:'مسودة'}).waitFor();
    const body=await lastCall(page,'admin_save_offer');
    assert.equal(body.p.kind,'gift');assert.equal(body.p.gift_product_id,'00000000-0000-4000-8000-000000000004');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: an existing 1+1 opens with its kind fixed and its terms; a kind refusal shows in the form; duplicate copies the terms',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    await page.locator('#page .offer-table tbody tr',{hasText:'اشترِ 2 وخذ 1 من ماء الورد'}).locator('.record-link').click();
    const form=page.locator('#offer-form');await form.waitFor();
    assert.equal(await form.locator('.offer-kind-section').count(),0,'no kind choice once created');
    assert.match(await form.locator('.offer-kind-fixed').innerText(),/لا يتغير بعد إنشائه/);
    assert.equal(await form.locator('[name=buy_qty]').inputValue(),'2');assert.equal(await form.locator('[name=get_qty]').inputValue(),'1');
    assert.match(await page.locator('#sheet .offer-head-note').innerText(),/مجانًا · قيمتها/);
    await page.locator('#sheet .opr').first().waitFor();await previewIdle(page);
    await page.waitForTimeout(300);
    await shot(page,'c07-desktop-1280-bundle-existing');
    await form.locator('[name=get_qty]').fill('2');
    await page.evaluate(()=>{window.failSave='لا يتغير نوع العرض بعد إنشائه؛ أنشئ عرضاً جديداً';});
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#sheet [data-offer-error]',{hasText:'لا يتغير نوع العرض'}).waitFor();
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#toast.visible',{hasText:'تُضاف القطع المجانية'}).waitFor();
    const body=await lastCall(page,'admin_save_offer');
    assert.equal(body.p.kind,'bundle','the kind the offer was created with is sent back');assert.equal(body.p.get_qty,2);
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    // Duplicate from the row menu.
    const row=page.locator('#page .offer-table tbody tr',{hasText:'اشترِ 2 وخذ 1 من ماء الورد'}).first();
    await row.locator('.offer-menu > summary').click();
    await row.locator('.offer-menu .popover-panel').getByRole('button',{name:/نسخ/}).click();
    const copy=page.locator('#page .offer-table tbody tr',{hasText:'(نسخة)'});
    await copy.waitFor();
    assert.match(await copy.innerText(),/2\+2/,'the copy keeps the terms');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('an offer of a later kind (one this editor does not write) opens to read with its note and no save',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    await page.locator('#page .offer-table tbody tr',{hasText:'عرض من نوع لاحق'}).locator('.record-link').click();
    const form=page.locator('#offer-form');await form.waitFor();
    assert.equal(await form.locator('.offer-fields').evaluate(f=>f.disabled),true);
    assert.equal(await form.locator('[type=submit]').count(),0);
    assert.match(await form.innerText(),/لا يُعدّل من هنا بعد/);
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/غير متاحة هنا بعد/);
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_offer_preview'&&c[1].p.kind==='future_kind').length),0,'no preview asked for it');
    await settle(page);
    await shot(page,'c08-desktop-1280-later-kind-read');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a new basket tier — the threshold, the gift count, its gifts, the ladder with this tier in place, equal thresholds, validation, save body, toast',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'حد السلة');
    assert.equal(await form.locator('[aria-labelledby="of-h-scope"]').isVisible(),false,'a tier always covers the whole basket');
    assert.equal(await form.locator('[name=min_total]').isVisible(),true);
    assert.equal(await form.locator('[name=buy_qty]').isVisible(),false);
    assert.equal(await form.locator('.offer-gift').isVisible(),true);
    assert.equal(await form.locator('[name=max_per_order]').evaluate(i=>!!i.closest('[hidden]')),true,'no per-order limit for a tier');
    assert.match(await form.locator('[data-free-title]').innerText(),/حد السلة/);
    assert.match(await form.locator('#of-gift-label').innerText(),/هدايا السلة \(اختياري\)/);
    // 20261207140000: a tier gives a gift, an order discount or free delivery; the channel starts on both.
    assert.equal(await form.locator('[name=channel][value=both]').isChecked(),true);
    assert.equal(await form.locator('.offer-perks').isVisible(),true,'the balance benefits sit under the gifts');
    assert.equal(await form.locator('[name=get_qty]').isVisible(),false,'the gift count waits for a gift');
    assert.equal(await form.locator('#of-gift-list').getAttribute('role'),'group','a tier ticks several gifts');
    assert.equal(await form.locator('#of-gift-list [name=gift_product_id]').first().getAttribute('type'),'checkbox');
    assert.match(await form.locator('.offer-basket-scope').innerText(),/السلة كلها/);
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/يلزم كتابة حد قيمة السلة/);
    await form.locator('[name=title]').fill('هدية سلة ثلاثمئة ألف');
    await form.locator('[name=min_total]').type('٣٠٠٠٠٠');
    assert.equal(await form.locator('[name=min_total]').inputValue(),'300000');
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/يلزم اختيار ما يأخذه الطلب: هدية أو خصم أو توصيل مجاني/);
    // Saving with nothing to give: the error under the benefits, in the server's words.
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-benefits-error').innerText(),/حد السلة يعطي هدية أو خصمًا أو توصيلًا مجانيًا: يلزم اختيار واحد/);
    await form.locator('#of-gift-list .offer-gift-pick',{hasText:'زيت الأرغان'}).click();
    assert.equal(await form.locator('[name=get_qty]').isVisible(),true,'the first gift brings its count');
    assert.equal(await form.locator('[name=get_qty]').inputValue(),'1','starting at one piece');
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/300,000/);
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/من «زيت الأرغان»/);
    await page.locator('#sheet .offer-basket-steps .obt').first().waitFor();await previewIdle(page);
    const preview=page.locator('#sheet [data-offer-preview]');
    assert.equal(await preview.locator('.offer-basket-gifts').count(),0,'one gift reads as one');
    // The other tier offers two gifts: the ladder says so.
    assert.match(await preview.locator('.obt',{hasText:'500,000'}).innerText(),/من هدية تُختار من هديتين/);
    const sum=await preview.locator('.offer-preview-sum').innerText();
    assert.match(sum,/300,000/);assert.match(sum,/25,000/);assert.match(sum,/8\.33%/);assert.match(sum,/21,000/);assert.match(sum,/7%/);
    const steps=await preview.locator('.obt .obt-total').allInnerTexts();
    assert.deepEqual(steps.map(t=>t.replace(/[^\d,]/g,'')),['100,000','300,000','500,000'],'the ladder in order, this tier in its place');
    assert.match(await preview.locator('.obt.self').innerText(),/هذه الدرجة/);
    assert.match(await page.locator('#sheet [data-offer-impact]').innerText(),/هدية 25,000/);
    // A second gift: the marketer picks one of the two; the preview lists both and counts the dearest.
    await form.locator('#of-gift-list .offer-gift-pick',{hasText:'ماء الورد'}).click();
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/من هدية تختارها المسوّقة من هديتين/);
    assert.deepEqual(await form.locator('[data-gift-chosen] .offer-chip').allInnerTexts().then(t=>t.map(x=>x.trim())),['زيت الأرغان','ماء الورد الدمشقي']);
    await preview.locator('.offer-basket-gifts').waitFor();await previewIdle(page);
    assert.match(await preview.locator('.offer-preview-sum').innerText(),/أعلى قيمة هدية/);
    assert.deepEqual(await preview.locator('.offer-basket-gift-list li b').allInnerTexts(),['زيت الأرغان','ماء الورد الدمشقي']);
    assert.match(await preview.locator('.offer-basket-gifts').innerText(),/هديتان تختار المسوّقة واحدة/);
    assert.match(await preview.locator('.offer-basket-gifts').innerText(),/أغلى هدية، «زيت الأرغان»/);
    await page.waitForTimeout(400);
    await shot(page,'c15-desktop-1280-basket-preview');
    // A chip's own button takes its gift away again.
    await form.locator('[data-gift-chosen] .offer-chip',{hasText:'ماء الورد'}).locator('.offer-chip-x').click();
    assert.equal(await form.locator('#of-gift-list .offer-gift-pick',{hasText:'ماء الورد'}).locator('input').isChecked(),false);
    await form.locator('#of-gift-list .offer-gift-pick',{hasText:'ماء الورد'}).click();
    // An equal threshold is pointed out.
    await form.locator('[name=min_total]').fill('100000');
    await page.waitForFunction(()=>/حدّها مساوٍ/.test(document.querySelector('#sheet [data-offer-preview]')?.innerText||''));
    await form.locator('[name=min_total]').fill('0');
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-min_total-error').innerText(),/حد قيمة السلة مبلغ موجب/);
    assert.equal(await page.evaluate(()=>document.activeElement?.name),'min_total');
    await shot(page,'c16-desktop-1280-basket-error');
    await form.locator('[name=min_total]').fill('300000');
    await form.locator('.offer-toggle:has([name=active])').click();
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#toast.visible',{hasText:'تُقترح الهدية على كل طلب يبلغ الحد'}).waitFor();
    const body=await lastCall(page,'admin_save_offer');
    assert.equal(body.p.kind,'basket');assert.equal(body.p.scope,'all');assert.equal(body.p.min_total,300000);assert.equal(body.p.get_qty,1);
    assert.equal(body.p.gift_product_id,'00000000-0000-4000-8000-000000000002');
    assert.deepEqual(body.p.gift_product_ids,['00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001'],'every gift, in the order ticked within the list');assert.equal(body.p.max_per_order,null);assert.deepEqual(body.p.product_ids,[]);
    assert.equal(body.p.discount_type,null);assert.equal(body.p.discount_value,null);assert.equal(body.p.free_delivery,false);assert.ok(!('buy_qty' in body.p));
    assert.deepEqual(body.p.channels,['customer','personal'],'a gift tier keeps both channels');
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    assert.match(await page.locator('#page .offer-table tbody tr',{hasText:'هدية سلة ثلاثمئة ألف'}).innerText(),/هدية السلة/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a basket tier without a gift — a discount and free delivery in customer orders and the balance purchase, the preview, validation, save body, row',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'حد السلة');
    await form.locator('[name=title]').fill('خصم سلة مئتي ألف');
    await form.locator('[name=min_total]').fill('200000');
    assert.equal(await form.locator('[data-bk-field]').isVisible(),false,'no discount value until a kind of discount is chosen');
    assert.match(await form.locator('#of-perks-label').innerText(),/خصم الطلب والتوصيل المجاني/);
    await form.locator('.offer-perk .offer-seg-opt',{hasText:'نسبة'}).click();
    assert.equal(await form.locator('[data-bk-field]').isVisible(),true);
    // Since stage C2 the discount and free delivery reach customer orders too: the channel stays as chosen, none waits.
    assert.equal(await form.locator('[name=channel][value=both]').isChecked(),true);
    assert.equal(await form.locator('[name=channel][value=customer]').isDisabled(),false);
    assert.doesNotMatch(await form.locator('[data-offer-channel-help]').innerText(),/فصارت قناته/);
    assert.match(await form.locator('#of-total-help').innerText(),/بسعر كل قناة/);
    assert.match(await form.locator('[data-basket-count]').innerText(),/بسعره في اللوحة في طلبات الزبائن/);
    await form.locator('[name=bk_value]').type('١٠');
    assert.equal(await form.locator('[name=bk_value]').inputValue(),'10','Arabic digits turn Latin as typed');
    const preview=page.locator('#sheet [data-offer-preview]');
    await preview.locator('.offer-basket-perk').first().waitFor();await previewIdle(page);
    const sum=await preview.locator('.offer-preview-sum').innerText();
    assert.match(sum,/الخصم عند الحد/);assert.match(sum,/20,000/);assert.match(sum,/10%/);
    assert.equal(await preview.locator('.offer-basket-gift, .offer-basket-gifts').count(),0,'no gift lines without a gift');
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/يأخذ خصمًا 10%/);
    // Free delivery joins it: the captain's delivery, never a shipping company's fee.
    await form.locator('.offer-perk-toggle').click();
    await page.waitForFunction(()=>/توصيل مجاني/.test(document.querySelector('#sheet [data-offer-impact]')?.innerText||''));
    assert.match(await form.locator('[data-offer-free-line]').innerText(),/وتوصيلًا مجانيًا/);
    assert.match(await form.locator('#of-fd-help').innerText(),/شركة الشحن/);
    await page.waitForTimeout(400);
    await shot(page,'c21-desktop-1280-basket-order-preview');
    // An amount over the threshold: the server's words under the value.
    await form.locator('.offer-perk .offer-seg-opt',{hasText:'مبلغ'}).click();
    await form.locator('[name=bk_value]').fill('250000');
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-bk_value-error').innerText(),/مبلغ خصم السلة أكبر من صفر وأقل من حد السلة/);
    assert.equal(await page.evaluate(()=>document.activeElement?.name),'bk_value');
    // A tier for customer orders alone.
    await form.locator('.offer-perk .offer-seg-opt',{hasText:'نسبة'}).click();
    await form.locator('[name=bk_value]').fill('10');
    await form.locator('.offer-channel-section .offer-seg-opt',{hasText:'طلبات الزبائن'}).click();
    assert.match(await form.locator('#of-total-help').innerText(),/بأسعار اللوحة/);
    await form.locator('.offer-toggle:has([name=active])').click();
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#toast.visible',{hasText:'تسري مزايا الدرجة على كل طلب يبلغ الحد في طلبات الزبائن'}).waitFor();
    const body=await lastCall(page,'admin_save_offer');
    assert.deepEqual(body.p.channels,['customer']);assert.equal(body.p.discount_type,'percent');assert.equal(body.p.discount_value,10);assert.equal(body.p.free_delivery,true);
    assert.deepEqual(body.p.gift_product_ids,[]);assert.equal(body.p.get_qty,null);assert.equal(body.p.total_limit,null);
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    const row=await page.locator('#page .offer-table tbody tr',{hasText:'خصم سلة مئتي ألف'}).innerText();
    assert.match(row,/-10%/);assert.match(row,/توصيل مجاني/);assert.match(row,/لكل طلب تبلغ سلته 200,000/);assert.match(row,/طلبات الزبائن فقط/);
    await settle(page);
    await shot(page,'c22-desktop-1280-basket-order-row');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: a quantity discount — the quantity moves the channel to the balance purchase, chosen products only, the preview says from how many, save body, row',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page,'خصم');
    await form.locator('[name=title]').fill('خصم كمية على ماء الورد');
    await form.locator('.offer-pick',{hasText:'ماء الورد الدمشقي'}).click();
    await form.locator('[data-action="offer-quick-value"][data-value="10"]').click();
    await form.locator('[name=min_qty]').type('٣');
    assert.equal(await form.locator('[name=min_qty]').inputValue(),'3');
    assert.equal(await form.locator('[name=channel][value=personal]').isChecked(),true,'a quantity discount is for the balance purchase for now');
    assert.match(await form.locator('[data-offer-channel-help]').innerText(),/خصم الكمية في الشراء من الرصيد فقط الآن/);
    const preview=page.locator('#sheet [data-offer-preview]');
    await preview.locator('.offer-basket-perk').waitFor();await previewIdle(page);
    assert.match(await preview.locator('.offer-basket-perk').innerText(),/3 قطع فأكثر/);
    await page.waitForTimeout(300);
    await shot(page,'c23-desktop-1280-quantity-discount');
    // A whole category cannot take a quantity discount: the server's words under the quantity.
    await form.locator('[aria-labelledby="of-h-scope"] .offer-seg-opt',{hasText:'صنف'}).click();
    await form.locator('[name=category_id]').selectOption({index:1});
    await page.locator('#sheet [type=submit]').click();
    assert.match(await page.locator('#sheet #of-min_qty-error').innerText(),/خصم الكمية على منتجات محددة/);
    await form.locator('[aria-labelledby="of-h-scope"] .offer-seg-opt',{hasText:'منتجات محددة'}).click();
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    const body=await lastCall(page,'admin_save_offer');
    assert.deepEqual(body.p.channels,['personal']);assert.equal(body.p.min_qty,3);assert.equal(body.p.discount_value,10);
    const row=await page.locator('#page .offer-table tbody tr',{hasText:'خصم كمية على ماء الورد'}).innerText();
    assert.match(row,/من 3 قطع فأكثر من المنتج في الطلب/);assert.match(row,/الشراء من الرصيد فقط/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('desktop: an existing basket tier opens with its kind fixed, its threshold and gift; a gift without a cost says so',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    await page.locator('#page .offer-table tbody tr',{hasText:'هدية سلة مئة ألف'}).locator('.record-link').click();
    const form=page.locator('#offer-form');await form.waitFor();
    assert.equal(await form.locator('.offer-kind-section').count(),0);
    assert.match(await form.locator('.offer-kind-fixed').innerText(),/هدية أو خصم عند بلوغ قيمة السلة/);
    assert.equal(await form.locator('[name=min_total]').inputValue(),'100000');
    assert.match(await form.locator('[data-gift-chosen]').innerText(),/كريم اليدين/);
    assert.match(await page.locator('#sheet .offer-head-note').innerText(),/قطع هدية · قيمتها/);
    await page.locator('#sheet .obt').first().waitFor();await previewIdle(page);
    assert.match(await page.locator('#sheet [data-offer-preview]').innerText(),/لا تكلفة مسجلة لمنتج الهدية/);
    await page.waitForTimeout(300);
    await shot(page,'c17-desktop-1280-basket-existing');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('order details: the counted line carries a light «محسوب في هدية السلة», the gift line «هدية» with its tier',async()=>{
   const o=await open({hash:'orders'});
   try{
    await o.page.locator('[data-action="order"][data-value="o1"]').first().click();
    const counted=o.page.locator('#sheet .order-lines tr',{hasText:'شامبو الأعشاب'});
    // The offers of the lines are with their prices and shares, folded at the end of the order.
    await o.page.locator('#sheet .order-shares > summary').click();
    await counted.waitFor();
    assert.match(await counted.locator('.offer-tag.soft').innerText(),/محسوب في هدية السلة/);
    assert.equal(await counted.evaluate(r=>r.classList.contains('offer-line')),false,'a counted line keeps its plain row');
    const gift=o.page.locator('#sheet .order-lines tr',{hasText:'كريم اليدين'});
    assert.match(await gift.locator('.offer-tag').innerText(),/هدية سلة مئة ألف/);assert.match(await gift.locator('.offer-tag').innerText(),/هدية السلة/);
    // Every free piece starts with the same «هدية» word as the apps' tag (owner, 7 December 2026).
    assert.equal((await gift.locator('.offer-tag [data-free-tag]').innerText()).trim(),'هدية');
    await gift.scrollIntoViewIfNeeded();await settle(o.page);
    await shot(o.page,'c18-desktop-1280-order-basket-lines');
    assert.deepEqual(o.errors,[]);
   }finally{await o.close();}
  });

  await check('keyboard: arrows move through the kinds, the quick chips answer Enter, and focus never leaves the sheet',async()=>{
   const {page,errors,close}=await open();
   try{
    await offersTab(page);
    const form=await newOffer(page);
    await form.locator('.offer-kind-section [name=kind][value=discount]').focus();
    await page.keyboard.press('ArrowLeft');
    const k1=await form.locator('[name=kind]:checked').inputValue();
    assert.notEqual(k1,'discount','an arrow key moves the kind');
    if(k1!=='bundle'){await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');}
    await form.locator('[name=kind]:checked').evaluate(i=>i.value).then(v=>v==='bundle'||null);
    if(await form.locator('[name=kind]:checked').inputValue()!=='bundle')await form.locator('[name=kind][value=bundle]').check();
    await form.locator('[data-action="offer-free-quick"][data-value="3:1"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await form.locator('[name=buy_qty]').inputValue(),'3');
    assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('#sheet')),true);
    await page.keyboard.press('Escape');
    await page.locator('#confirm[open], dialog[open]').first().waitFor({timeout:2000}).catch(()=>{});
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('read-only staff: a free offer opens to read with its preview, no kind choice, no save, no writes',async()=>{
   for(const viewport of [{width:1280,height:900},{width:375,height:812}]){
    const {page,errors,close}=await open({readOnly:true,viewport});
    try{
     await offersTab(page);
     const target=viewport.width>760?page.locator('#page .offer-table tbody tr',{hasText:'اشترِ 2 وخذ 1'}).locator('.record-link'):page.locator('#page .offer-card',{hasText:'اشترِ 2 وخذ 1'}).locator('.offer-card-link');
     await target.click();
     await page.locator('#offer-form').waitFor();
     assert.equal(await page.locator('#offer-form .offer-fields').evaluate(f=>f.disabled),true);
     assert.equal(await page.locator('#offer-form [type=submit]').count(),0);
     await page.locator('#offer-form .opr').first().waitFor();
     await settle(page);
     await shot(page,`c09-readonly-${viewport.width}-bundle`);
     assert.equal(await page.evaluate(()=>window.calls.filter(c=>/admin_save_offer|admin_offer_action/.test(c[0])).length),0);
     assert.deepEqual(errors,[]);
    }finally{await close();}
   }
  });

  for(const viewport of [{width:375,height:812},{width:320,height:568}]){
   await check(`phone ${viewport.width}: the kinds as rows, the counts side by side, the gift list, the preview, nothing sideways, the save in thumb reach`,async()=>{
    const {page,errors,close}=await open({viewport});
    try{
     await offersTab(page);
     await settle(page);
     await shot(page,`c10-phone-${viewport.width}-list`);
     await noOverflow(page,'phone list');
     const form=await newOffer(page);
     await settle(page);
     const opts=await form.locator('.offer-kind-section .offer-seg-opt').evaluateAll(l=>l.map(e=>e.getBoundingClientRect().top));
     assert.ok(opts[1]>opts[0]&&opts[2]>opts[1],'the kinds stack as rows on a phone');
     await shot(page,`c11-phone-${viewport.width}-editor-kind`);
     await form.locator('.offer-kind-section .offer-seg-opt',{hasText:'هدية مع منتج'}).click();
     await form.locator('[name=title]').fill('هدية على الهاتف مع عنوان عربي طويل يختبر الالتفاف في الحقول');
     await form.locator('#of-pick-list .offer-pick',{hasText:'ماء الورد الدمشقي'}).click();
     await form.locator('[name=buy_qty]').fill('3');await form.locator('[name=get_qty]').fill('1');
     await form.locator('#of-gift-list .offer-gift-pick',{hasText:'صابون الغار'}).click();
     await form.locator('.offer-free-grid').scrollIntoViewIfNeeded();
     await settle(page);
     await noOverflow(page,'phone gift editor');
     await shot(page,`c12-phone-${viewport.width}-editor-gift`);
     await page.locator('#sheet .opr').first().waitFor();await previewIdle(page);
     await form.locator('[data-offer-preview]').scrollIntoViewIfNeeded();
     await page.waitForTimeout(400);
     await shot(page,`c13-phone-${viewport.width}-editor-gift-preview`);
     const save=await page.locator('#sheet [type=submit]').boundingBox();
     assert.ok(save.y+save.height<=viewport.height+1&&save.y>viewport.height-160,'the save sits on the bottom edge');
     await page.locator('#sheet [type=submit]').click();
     await page.locator('#toast.visible',{hasText:'مسودة'}).waitFor();
     await page.waitForFunction(()=>!document.querySelector('#sheet').open);
     // A basket tier on the phone: the threshold and count side by side, the ladder in the preview.
     const tier=await newOffer(page,'حد السلة');
     await tier.locator('[name=title]').fill('هدية سلة على الهاتف');
     await tier.locator('[name=min_total]').fill('250000');
     await tier.locator('#of-gift-list .offer-gift-pick',{hasText:'ماء الورد'}).click();
     await tier.locator('[name=get_qty]').fill('2');
     await tier.locator('.offer-free-grid').scrollIntoViewIfNeeded();
     await settle(page);await noOverflow(page,'phone basket editor');
     // The balance benefits on the phone: the discount kinds side by side, the value full width, the switch in reach.
     // The sticky footer covers the sheet's bottom edge, where scrolling into view leaves the option: centre it first.
     const percent=tier.locator('.offer-perk .offer-seg-opt',{hasText:'نسبة'});
     await percent.evaluate(e=>e.scrollIntoView({block:'center'}));await settle(page);
     await percent.click();
     // The value field shows once «نسبة» is chosen; if it does not, say what the form held, with a screenshot.
     try{await tier.locator('[data-bk-field]').waitFor({state:'visible',timeout:8000});}catch(e){
      const seen=await page.evaluate(()=>{const f=document.querySelector('#offer-form'),o=f?.querySelector('.offer-perk .offer-seg-opt:nth-child(2)'),r=o?.getBoundingClientRect(),hit=r?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;
       return {kind:f?.querySelector('[name=kind]:checked')?.value,bk:f?.querySelector('[name=bk_discount]:checked')?.value,fieldHidden:f?.querySelector('[data-bk-field]')?.hidden,perksHidden:f?.querySelector('.offer-perks')?.hidden,
        option:r&&{x:r.x,y:r.y,w:r.width,h:r.height},hit:hit?.outerHTML?.slice(0,160),scroll:document.querySelector('#sheet .sheet-body,#sheet')?.scrollTop,active:document.activeElement?.outerHTML?.slice(0,120)};});
      await fs.mkdir('test-results/console-free-offers',{recursive:true});await page.screenshot({path:'test-results/console-free-offers/bk-field-hidden.png'});
      throw new Error('the «نسبة» choice did not show its value field: '+JSON.stringify(seen),{cause:e});}
     await tier.locator('[name=bk_value]').fill('5');
     await tier.locator('.offer-perks').scrollIntoViewIfNeeded();
     await settle(page);await noOverflow(page,'phone basket benefits');
     await shot(page,`c24-phone-${viewport.width}-basket-benefits`);
     await tier.locator('.offer-channel-section').scrollIntoViewIfNeeded();
     await settle(page);
     await shot(page,`c25-phone-${viewport.width}-channel-held`);
     await tier.locator('.offer-perk .offer-seg-opt',{hasText:'بلا خصم'}).click();
     await tier.locator('.offer-free-grid').scrollIntoViewIfNeeded();
     await settle(page);await noOverflow(page,'phone basket editor');
     await shot(page,`c19-phone-${viewport.width}-basket-editor`);
     await page.locator('#sheet .obt').first().waitFor();await previewIdle(page);
     await tier.locator('[data-offer-preview]').scrollIntoViewIfNeeded();await page.waitForTimeout(400);
     await noOverflow(page,'phone basket preview');
     await shot(page,`c20-phone-${viewport.width}-basket-preview`);
     assert.deepEqual(errors,[]);
    }finally{await close();}
   });
  }

  await check('200% zoom and large type: the counts stack, nothing scrolls sideways',async()=>{
   for(const [viewport,large,label] of [[{width:640,height:450},false,'zoom200-640'],[{width:375,height:812},true,'large-375'],[{width:1600,height:1000},false,'desktop-1600']]){
    const {page,errors,close}=await open({viewport,large});
    try{
     await offersTab(page);
     const form=await newOffer(page,'1+1');
     await form.locator('[name=buy_qty]').fill('1');
     await form.locator('.offer-free-grid').scrollIntoViewIfNeeded();
     await settle(page);
     await shot(page,`c14-${label}-bundle-editor`);
     await noOverflow(page,label);
     if(large){const [a,b]=await form.locator('.offer-free-grid .field').evaluateAll(l=>l.map(e=>e.getBoundingClientRect().top));assert.ok(b>a,'the counts stack with large type');}
     assert.deepEqual(errors,[]);
    }finally{await close();}
   }
  });

  await check('reduced motion: the kind panel appears without movement',async()=>{
   const {page,errors,close}=await open({reducedMotion:'reduce'});
   try{
    await offersTab(page);
    const form=await newOffer(page,'1+1');
    assert.equal(await form.locator('[data-kind-panel="free"]').evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });
 }finally{
  await browser.close();server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
 }
})();
