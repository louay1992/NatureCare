// The customer's quote (docs/customer-app-plan.ar.md, section 4.3; phase 3): the server prices her cart in her linked
// seller's context, at the profit the seller last published.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer quote | her linked store prices her cart at its published price',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),option_id:null,qty:2}]),'{}']);
 // Team price 110 and Sara's published profit 5; the area's fee is 7.
 assert.deepEqual(q.lines.map(l=>[l.product_id,l.qty,l.unit_price,l.line_total]),[[id(1),2,115,230]]);
 assert.equal(q.total,237);
});

const keysOf=(v,out=new Set())=>{
 if(Array.isArray(v))v.forEach(x=>keysOf(x,out));
 else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){out.add(k);keysOf(x,out);}
 return out;
};
const PRIVATE=['cost','profit','profit_cap','max_profit','admin_price','supervisor_margin','team_id','supervisor_auth_id',
 'membership_id','member','seller_auth_id','price','published_profit','revision','coverage_revision'];

test('customer quote | the answer names what she pays, carries a version and a validity, and nothing private',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const quote=()=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const q=await quote();
 assert.equal(q.status,'ok');
 assert.deepEqual(PRIVATE.filter(k=>keysOf(q).has(k)),[]);
 assert.deepEqual(q.delivery,{mode:'street',fulfillment:'delivery',area_fee:7,door_fee:0,officer_fee:0,collection_fee:0,discount:0,fee:7});
 assert.match(q.quote.id,/^[0-9a-f-]{36}$/);
 assert.match(q.quote.version,/^[0-9a-f]{32}$/);
 assert.equal(Date.parse(q.quote.expires_at)-Date.parse(q.quote.issued_at),15*60*1000);
 // The same cart quoted again gets a new quote with the same version.
 const again=await quote();
 assert.notEqual(again.quote.id,q.quote.id);
 assert.equal(again.quote.version,q.quote.version);
 assert.equal(await c.count('select count(*) n from customer_quotes'),2);
 assert.equal(await c.count('select count(*) n from naturecare_private.store_views'),0);
});

test('customer quote | 185,000 of products with a 12,000 area fee: 197,000 to the street and 205,000 to the door',async t=>{
 const {c,codes,customer,call}=await shop(t);
 // Admin price 168,000 with the team's 10% is 184,800; Sara publishes a profit of 200, so the product is 185,000.
 await c.raw('update products set price=168000 where id=$1',[id(1)]);
 await c.raw('update delivery_areas set delivery_fee=12000 where id=$1',[c.area]);
 await c.raw('update commerce_settings set door_delivery_enabled=true, door_delivery_fee=8000');
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),200]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const quote=options=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),JSON.stringify(options)]);
 const street=await quote({delivery_mode:'street'});
 assert.deepEqual([street.items_total,street.delivery.area_fee,street.delivery.door_fee,street.delivery.fee,street.total],[185000,12000,0,12000,197000]);
 const door=await quote({delivery_mode:'door',door_address:{street:'شارع بغداد',building:'12',floor:'3'}});
 assert.deepEqual([door.items_total,door.delivery.area_fee,door.delivery.door_fee,door.delivery.fee,door.total],[185000,12000,8000,20000,205000]);
 assert.notEqual(door.quote.version,street.quote.version);
 await assert.rejects(quote({payment_method:'shamcash_prepaid'}),/PAYMENT_METHOD/);
});

test('customer quote | a profit saved in her draft changes nothing until she publishes, and then a new version',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const quote=()=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const before=await quote();
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),9]);
 const draft=await quote();
 assert.equal(draft.lines[0].unit_price,115);
 assert.equal(draft.quote.version,before.quote.version);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 const published=await quote();
 assert.equal(published.lines[0].unit_price,119);
 assert.notEqual(published.quote.version,before.quote.version);
});

test('customer quote | a line the store no longer shows, another store, a stopped store and a seller or guest',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 const quote=(items,code=codes.sara)=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [code,c.province,c.area,JSON.stringify(items),'{}']);
 await assert.rejects(quote([{product_id:id(1),qty:1}]),/NOT_LINKED/);
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 // Oil has no published profit in Sara's store; an unknown product is not hers either.
 assert.deepEqual(await quote([{product_id:id(1),qty:1},{product_id:id(4),qty:1},{product_id:id(99),qty:1}]),
  {status:'unavailable',lines:[{product_id:id(4),option_id:null},{product_id:id(99),option_id:null}]});
 await assert.rejects(quote([]),/CART_ITEMS/);
 await c.call('Sara','select showcase_set_status($1)',['paused']);
 assert.deepEqual(await quote([{product_id:id(1),qty:1}]),{status:'paused'});
 await c.call('Sara','select showcase_set_status($1)',['active']);
 await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Sara]);
 assert.deepEqual(await quote([{product_id:id(1),qty:1}]),{status:'closed'});
 await assert.rejects(c.call('sup','select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']),/CUSTOMER_REQUIRED/);
 await c.db.exec('reset role');
 await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
 await c.db.exec('set role anon');
 await assert.rejects(c.db.query('select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,'[]','{}']),/permission denied/);
});

test('customer quote | a supervisor\'s store prices at the administration price with her profit, as her own sale',async t=>{
 const {c,customer,call}=await shop(t);
 await c.call('sup','select marketer_save_profit($1,$2)',[id(1),10]);
 const draft=await c.call('sup','select showcase_open()');
 await c.call('sup','select showcase_publish($1)',[draft.draft_revision]);
 const code=(await c.call('sup','select showcase_open()')).store.code;
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[code]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [code,c.province,c.area,JSON.stringify([{product_id:id(1),qty:3}]),'{}']);
 assert.equal(q.status,'ok');
 assert.deepEqual(q.lines.map(l=>[l.qty,l.unit_price]),[[3,110]]);
 assert.equal(q.total,337);
 assert.equal(await c.count('select count(*) n from naturecare_private.store_views'),0);
});

const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

test('customer quote | a NatureCare discount lowers her price and names the regular price it comes from',async t=>{
 const {c,codes,customer,call}=await shop(t);
 // 20% off Rose: the administration price of 100 is 80, 88 with the team's 10%, 93 with Sara's 5; regularly 115.
 await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الورد',description:'',kind:'discount',
  scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,starts_at:iso(-day),ends_at:iso(5*day),active:true})]);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const [line]=q.lines;
 assert.deepEqual([line.unit_price,line.regular_unit_price,line.line_total,line.offer.title,line.offer.kind],[93,115,186,'خصم الورد','discount']);
 // Her store shows the same price for the same product.
 const store=await call(ahmad,'select customer_store($1)',[codes.sara]);
 assert.equal(store.products.find(p=>p.id===id(1)).price,93);
});

test('customer quote | the company basket and order offers of the sellers\' orders do not reach a customer quote',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'حد 200',description:'',kind:'basket',min_total:200,
  discount_type:'amount',discount_value:10,channels:['customer'],starts_at:iso(-day),ends_at:iso(5*day),active:true})]);
 // Sara's own order of three roses reaches the basket and takes its 10 off.
 const own=await c.call('Sara','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',
  [c.province,c.area,JSON.stringify([{product_id:id(1),qty:3,profit:5}]),'{}']);
 assert.equal(Number(own.discount),10);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:3}]),'{}']);
 assert.deepEqual([q.items_total,q.discount,q.total],[345,0,352]);
 // Her own quote right after is unchanged: the customer channel ended with the customer's call.
 const after=await c.call('Sara','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',
  [c.province,c.area,JSON.stringify([{product_id:id(1),qty:3,profit:5}]),'{}']);
 assert.equal(Number(after.discount),10);
});

test('customer quote | each line says what her area\'s stock allows, never how much stock there is',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await c.raw('update commerce_settings set availability_gate=true');
 await c.raw('update stock set qty=1 where product_id=$1',[id(1)]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:3}]),'{}']);
 assert.deepEqual(q.availability,[{product_id:id(1),name:'Rose',qty:3,state:'unavailable',short:2}]);
});
