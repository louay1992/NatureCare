// The owner's new offers (8 December 2026) on the real migration chain:
//   * a clearance: a product at a clearance price for a limited number of pieces, with a counter («باقي ١٢ قطعة») and,
//     optionally, the governorates where it is found (shown only: the owner chose «عرض فقط»);
//   * the 24-hour offer: the administration queues offers, and the system runs them one a day, from midnight to midnight
//     in Damascus (owner's choice), skipping a product that is archived or out of stock, with a countdown to its end.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.catalog=async()=>c.call('Mira','select commerce_catalog()');
 c.quote=async items=>c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
 return c;
}
const product=(cat,pid)=>cat.products.find(p=>p.id===pid);

test('a clearance sells a limited number of pieces at its price, counts them down and names its governorates',async()=>{
 const c=await shop('dlclear');
 try{
  const clearance={title:'تصفية الزيت',kind:'discount',style:'clearance',scope:'products',product_ids:[OIL],discount_type:'amount',discount_value:20,
   province_ids:[c.province],starts_at:iso(-day),active:true};
  await assert.rejects(c.saveOffer(clearance),/عدد قطع التصفية/,'a clearance needs its number of pieces');
  const saved=await c.saveOffer({...clearance,total_limit:12});
  assert.deepEqual([saved.style,saved.total_limit,saved.province_ids],['clearance',12,[c.province]]);
  const oil=product(await c.catalog(),OIL);
  assert.deepEqual([oil.offer.style,oil.offer.remaining,oil.offer.total_limit,oil.offer.provinces],['clearance',12,12,['Damascus']]);
  await c.place('Mira',id(701),[{product_id:OIL,qty:3,profit:0}]);
  assert.equal(product(await c.catalog(),OIL).offer.remaining,9,'«باقي 9 قطع»');
 }finally{await c.db.close();}
});

test('the 24-hour queue runs one offer a day from Damascus midnight, skips a product out of stock, and starts the next when today ends',async()=>{
 const c=await shop('dldaily');
 try{
  const daily=(title,pid,extra={})=>c.saveOffer({title,kind:'discount',style:'daily',scope:'products',product_ids:[pid],discount_type:'percent',discount_value:20,active:true,...extra});
  const a=await daily('عرض اليوم: ماء الورد',ROSE);
  const b=await daily('عرض اليوم: الزيت',OIL);
  const cc=await daily('عرض اليوم: ماء الورد مجدداً',ROSE);
  const midnight=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date())+'T00:00:00+03:00');
  const list=async()=>Object.fromEntries((await c.call('admin','select admin_offers()')).offers.map(o=>[o.id,o]));
  let l=await list();
  assert.deepEqual([l[a.id].status,new Date(l[a.id].ends_at).getTime()-new Date(l[a.id].starts_at).getTime()],['active',day],'the first runs today for one whole day');
  assert.equal(new Date(l[a.id].starts_at).getTime(),midnight.getTime(),'from Damascus midnight');
  assert.deepEqual([l[b.id].status,l[b.id].starts_at],['scheduled',l[a.id].ends_at],'the second runs tomorrow');
  assert.equal(new Date(l[cc.id].starts_at).getTime(),new Date(l[a.id].starts_at).getTime()+2*day);
  const cat=await c.catalog();
  assert.deepEqual([cat.daily_deals.live.id,cat.daily_deals.live.name,cat.daily_deals.next.id],[a.id,'Rose',b.id]);
  assert.deepEqual([product(cat,ROSE).offer.style,product(cat,ROSE).offer.ends_at],['daily',l[a.id].ends_at],'the product carries the countdown');
  assert.equal(product(cat,OIL).offer??null,null,'tomorrow\'s offer is not on its product yet');
  await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
  l=await list();
  assert.deepEqual([l[b.id].waiting,l[cc.id].starts_at],[true,l[a.id].ends_at],'an offer out of stock waits and the next takes its day');
  await c.call('admin','select admin_offer_action($1,$2)',[a.id,'end']);
  l=await list();
  assert.deepEqual([l[a.id].status,l[cc.id].status],['ended','active'],'ending today\'s offer starts the next one at once');
  await c.raw('update stock set qty=60 where product_id=$1',[OIL]);
  const order=(await c.call('admin','select admin_daily_queue($1)',[[b.id,cc.id]])).offers.filter(o=>o.style==='daily'&&o.status!=='ended').map(o=>[o.id,o.status]);
  assert.deepEqual(order,[[cc.id,'active'],[b.id,'scheduled']],'today\'s offer keeps its day; the reordered queue follows');
 }finally{await c.db.close();}
});
