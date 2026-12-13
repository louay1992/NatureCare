// The same product, area, offer, alert, checkout and payment contracts on a real migration
// chain. Both women are on the same team. Only the marketer has a membership or a margin.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4), WH=id(3);
const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
const door={delivery_mode:'door',door_address:{street:'Mazza street',building:'12',floor:'3'},payment_method:'shamcash_prepaid'};

async function shop(prefix){
 const c=await company(prefix,null,{availability:true});
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.catalog=()=>c.call('sup','select supervisor_storefront_catalog()');
 c.marketerCatalog=()=>c.call('Mira','select commerce_catalog()');
 c.quote=(items,opts={})=>c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb,$4::jsonb)',
   [c.province,c.area,JSON.stringify(items),JSON.stringify(opts)]);
 c.submit=(key,q,items,opts={})=>c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
   [key,q.revision,c.province,c.area,customer,JSON.stringify(items),JSON.stringify(opts)]);
 c.offer=data=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify(data)]);
 return c;
}

test('supervisor storefront | full shared catalogue, option profits, checkout and owner-only payment',async t=>{
 const c=await shop('sfcata');
 try{
  const sup=c.who('sup').uid;
  await t.test('both catalogues use the same fields, media and geography with different price bases',async()=>{
   const [{category_id}]=await c.raw('select category_id from products where id=$1',[ROSE]);
   await c.as('admin');
   await c.save('product',ROSE,{category_id,profit_cap:20,published:true,description:'ماء الورد',
     media:[{kind:'image',url:'https://images.example/rose.png',alt:'Rose'}]});
   const {team_id,team,...cat}=await c.catalog(), other=await c.marketerCatalog();
   assert.deepEqual([team_id,team],[c.teams.A,'Team A']);
   const {products,...rest}=cat,{products:members,...memberRest}=other;
   assert.deepEqual(rest,memberRest);
   const normalize=({price,max_profit,...p})=>p;
   assert.deepEqual(products.map(normalize),members.map(normalize));
   const rose=products.find(x=>x.id===ROSE), sold=members.find(x=>x.id===ROSE);
   assert.equal(rose.media[0].url,'https://images.example/rose.png');
   assert.deepEqual([rose.price,rose.max_profit,sold.price,sold.max_profit],[100,20,110,22]);
   assert.deepEqual(rose.point_campaigns,[]);
   assert.equal(await c.count('select count(*) n from marketer_memberships where auth_user_id=$1',[sup]),0);
   await assert.rejects(c.call('sup','select commerce_catalog()'),/عضوية/);
   for(const role of ['Mira','manager','deputy','cap1','admin']){
    await assert.rejects(c.call(role,'select supervisor_storefront_catalog()'),/فريقاً معتمداً|غير مسموح/);
   }
   await assert.rejects(c.call('Mira','select commerce_catalog_before_club()'),/permission denied/);
   await assert.rejects(c.call('sup','select * from naturecare_private.supervisor_saved_profits'),/permission denied/);
   await c.db.exec('reset role; set role anon');
   await assert.rejects(c.one('select supervisor_storefront_catalog()'),/permission denied/);
  });

  const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
    JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]})]);
  const pink=family.options[1].id;
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,50)',[WH,pink]);
  await c.offer({title:'خصم',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,active:true});
  const cart=[{product_id:pink,qty:2,profit:3}];

  await t.test('each option has its own saved profit, bounded by the current discounted price',async()=>{
   const options=cat=>cat.products.find(p=>p.id===ROSE).options.map(p=>[p.id,p.regular_price,p.price,p.max_profit]);
   assert.deepEqual(options(await c.catalog()),[[ROSE,100,90,18],[pink,100,90,18]]);
   assert.deepEqual(options(await c.marketerCatalog()),[[ROSE,110,99,19.8],[pink,110,99,19.8]]);
   const save=(role,qty,sku=pink)=>c.call(role,'select marketer_save_profit($1,$2)',[sku,qty]);
   const prefs=role=>c.call(role,'select marketer_profit_preferences()');
   await save('Mira',19.8);
   await save('sup',0);
   assert.deepEqual(await prefs('sup'),{[pink]:0});
   await save('sup',null);
   assert.deepEqual(await prefs('sup'),{});
   await save('sup',18,ROSE);
   await save('sup',3);
   for(const invalid of [-1,0.001,18.01,'NaN'])await assert.rejects(save('sup',invalid),/سقف/);
   await assert.rejects(save('sup',1,id(123456)),/سقف/);
   assert.deepEqual(await prefs('sup'),{[pink]:3,[ROSE]:18});
   assert.deepEqual(await prefs('Mira'),{[pink]:19.8});
   assert.deepEqual(await prefs('supB'),{});
   await assert.rejects(save('manager',3),/عضوية/);
   await assert.rejects(c.quote([{product_id:pink,qty:1,profit:18.01}]),/السقف/);
  });

  await t.test('a discounted SKU sells once with her own profit and no supervision or deputy split',async()=>{
   const q=await c.quote(cart);
   assert.deepEqual([q.items[0].product_id,q.items[0].price,q.items[0].unit_price,q.items_total,q.team_id],
    [pink,90,93,186,c.teams.A]);
   const order=await c.submit(id(950),q,cart);
   assert.equal(await c.submit(id(950),q,cart),order);
   await assert.rejects(c.submit(id(950),q,[{...cart[0],profit:2}]),/لبيانات مختلفة/);
   const [line]=await c.raw(`select o.seller_role,o.seller_auth_id,o.origin_team_id,o.membership_id,
     s.admin_price,s.marketer_price,s.marketer_profit,s.supervisor_auth_id,s.team_deputy_share,s.manager_auth_id
     from orders o join order_items i on i.order_id=o.id join order_price_snapshots s on s.item_id=i.id where o.id=$1`,[order]);
   assert.deepEqual([line.seller_role,line.seller_auth_id,line.origin_team_id,line.membership_id],['supervisor',sup,c.teams.A,null]);
   assert.deepEqual([Number(line.admin_price),Number(line.marketer_price),Number(line.marketer_profit),line.supervisor_auth_id,
    Number(line.team_deputy_share),line.manager_auth_id],[90,90,3,null,0,c.who('manager').uid]);
   await c.deliver(order);
   const rows=await c.raw("select role,user_id,amount from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit'",[order]);
   assert.deepEqual(rows.filter(r=>r.user_id===sup).map(r=>[r.role,Number(r.amount)]),[['supervisor_sale',6]]);
   assert.equal(rows.some(r=>['supervisor','team_deputy','marketer'].includes(r.role)),false);
  });

  await t.test('door and prepaid options match, but neither a teammate nor a team supervisor sees someone else’s code',async()=>{
   await c.call('admin','select admin_save_checkout_settings(true,1500,true)');
   await c.call('admin','select admin_save_captain_payment_account($1,$2,$3)',[id(2),'SC-9988-77','Sami K']);
   const options=role=>c.call(role,'select commerce_checkout_options($1)',[c.area]);
   const saved=await options('sup');
   assert.deepEqual(saved,await options('Mira'));
   assert.equal(saved.prepaid_ready,true);
   const q=await c.quote(cart,door);
   assert.deepEqual([q.door_fee,q.delivery_fee,q.total],[1500,1507,1693]);
   const order=await c.submit(id(951),q,cart,door);
   const code=(role,oid)=>c.call(role,'select commerce_order_payment_code($1)',[oid]);
   assert.equal((await code('sup',order)).code,'SC-9988-77');
   for(const role of ['Mira','supB'])await assert.rejects(code(role,order),/غير موجود/);
   const args=[c.province,c.area,JSON.stringify(cart),JSON.stringify(door)];
   const mq=await c.call('Mira','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',args);
   const theirs=await c.call('Mira','select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
    [id(952),mq.revision,c.province,c.area,customer,args[2],args[3]]);
   assert.equal((await code('Mira',theirs)).code,'SC-9988-77');
   await assert.rejects(code('sup',theirs),/غير موجود/);
  });
 }finally{await c.db.close()}
});

test('supervisor storefront | bundle prices, out-of-stock checks, isolated watches and answers',async t=>{
 const c=await shop('sfcatb');
 try{
  await t.test('the catalogue and quote agree on every part of a complete bundle',async()=>{
   await c.offer({title:'باقة العناية',kind:'combo',parts:[{product_id:ROSE,qty:1},{product_id:OIL,qty:2}],bundle_price:160,
    starts_at:new Date(Date.now()-86400000).toISOString(),active:true});
   const [bundle]=(await c.catalog()).combos;
   assert.deepEqual([bundle.price,bundle.regular_price,bundle.saving],[160,200,40]);
   assert.equal((await c.marketerCatalog()).combos[0].price,176);
   const q=await c.quote([{product_id:ROSE,qty:1,profit:3},{product_id:OIL,qty:2,profit:1}]);
   assert.deepEqual(q.items.map(i=>[i.product_id,i.qty,i.unit_price,i.offer.role]).sort(),[[ROSE,1,83,'combo'],[OIL,2,41,'combo']].sort());
   assert.equal(q.items_total,165);
  });
  const held=await c.place('Mira',id(953),[{product_id:OIL,qty:1,profit:1}]);
  await c.raw('update stock set qty=1 where product_id=$1',[OIL]);
  await t.test('a held last piece stays in the catalogue and fails the final destination check',async()=>{
   assert.ok(held);
   assert.ok((await c.catalog()).products.some(p=>p.id===OIL));
   const labels=await c.call('sup','select marketer_availability_catalogue()');
   assert.ok(labels.products[OIL]);
   const province=await c.call('sup','select marketer_province_availability($1)',[c.province]);
   assert.equal(province.products[OIL],undefined);
   assert.equal(province.products[ROSE].scope,'all');
   const items=[{product_id:OIL,qty:1,profit:0}];
   const check=await c.call('sup','select marketer_availability_check($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
   assert.equal(check.items[0].state,'unavailable');
   await c.raw("insert into product_relations(product_id,related_id,kind,position) values($1,$2,'alternative',0)",[OIL,ROSE]);
   const alternatives=await c.call('sup','select marketer_product_alternatives($1,$2,1)',[c.area,OIL]);
   assert.deepEqual(alternatives.items.map(x=>[x.role,x.product_id]),[['requested',OIL],['alternative',ROSE]]);
   const stock=await c.call('sup','select marketer_stock_check($1,$2)',[c.area,JSON.stringify(items)]);
   assert.equal(stock.any_short,true);
   const q=await c.quote(items);
   assert.equal(q.availability[0].state,check.items[0].state);
   await assert.rejects(c.submit(id(954),q,items),e=>/availability/.test(e.hint));
   assert.equal(await c.count('select count(*) n from orders where seller_auth_id=$1',[c.who('sup').uid]),0);
  });

  const watch=role=>c.call(role,'select marketer_watch_availability($1,$2,$3,1)',[OIL,c.province,c.area]);
  const list=role=>c.call(role,'select marketer_availability_watches()');
  const cancel=(role,w)=>c.call(role,'select marketer_unwatch_availability($1)',[w.watch_id]);
  await t.test('two supervisors and a marketer never see or dismiss another seller’s watches',async()=>{
   const mine=await watch('sup'),other=await watch('supB'),member=await watch('Mira');
   assert.ok(mine.inquiry_id);
   assert.equal((await watch('sup')).watch_id,mine.watch_id);
   assert.equal((await watch('sup')).inquiry_id,mine.inquiry_id);
   assert.equal(await cancel('sup',member),false);
   assert.equal(await cancel('Mira',mine),false);
   assert.equal(await cancel('supB',mine),false);
   assert.deepEqual((await list('sup')).map(w=>w.id),[mine.watch_id]);
   assert.deepEqual((await list('Mira')).map(w=>w.id),[member.watch_id]);
   const [{d}]=await c.raw('select naturecare_private.availability_demand($1) d',[OIL]);
   assert.deepEqual([d.watchers,d.watchers_by_province[0].marketers,d.open_inquiries],[3,3,3]);
   assert.equal(await cancel('supB',other),true);
   assert.equal(await cancel('supB',other),false);
   const asks=await c.call('admin',"select admin_availability_inquiries('open')");
   assert.equal(asks.find(x=>x.id===mine.inquiry_id).marketer,'المشرفة · هدى المشرفة');
   const reply=()=>c.call('admin',"select admin_answer_availability_inquiry($1,'within','يصل غداً')",[[mine.inquiry_id]]);
   assert.equal(await reply(),1);
   assert.equal(await reply(),0);
   assert.equal((await list('sup'))[0].inquiry.answer_text,'يصل غداً');
   assert.equal((await list('Mira'))[0].inquiry.status,'open');
   for(const qty of [60,61])await c.raw('update stock set qty=$1 where product_id=$2',[qty,OIL]);
   assert.ok((await list('sup'))[0].notified_at);
   assert.ok((await list('Mira'))[0].notified_at);
   const notices=await c.raw("select user_id,ref_id,province_id,dedupe_key from naturecare_private.leader_notices where kind='product' order by dedupe_key");
   assert.deepEqual(notices.map(n=>[n.user_id,n.ref_id,n.province_id,n.dedupe_key]),[
    [c.who('sup').uid,OIL,c.province,'product-answer:'+mine.inquiry_id],[c.who('sup').uid,OIL,c.province,'product-watch:'+mine.watch_id]]);
  });
  await t.test('an inactive assignment cannot read or submit as a supervisor',async()=>{
   const items=[{product_id:ROSE,qty:1,profit:0}];
   const q=await c.quote(items);
   await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
   await assert.rejects(c.catalog(),/فريقاً معتمداً|غير مسموح/);
   await assert.rejects(list('sup'),/عضوية/);
   await assert.rejects(c.submit(id(955),q,items),/فريقاً معتمداً|غير مسموح/);
   await assert.rejects(c.call('sup','select marketer_profit_preferences()'),/عضوية/);
   assert.deepEqual(await list('supB'),[]);
  });
 }finally{await c.db.close()}
});
