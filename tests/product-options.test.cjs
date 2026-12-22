// Product options (docs/offers-variants-plan.ar.md, phase 3) on the real migration chain. The owner's rules: one price
// for every option of a product, without exception; each option has its own stock, image and barcode; a sold-out option
// shows disabled. Technically each option is its own product linked to the family's first product, so stock, transfers,
// invoices, returns and collection keep working per product, and its name carries the option everywhere.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.options=(product,data)=>c.call('admin','select admin_save_product_options($1,$2::jsonb)',[product,JSON.stringify(data)]);
 c.catalog=async()=>c.call('Mira','select commerce_catalog()');
 c.product=async pid=>(await c.raw('select * from products where id=$1',[pid]))[0];
 return c;
}


test('options make one family at one price: each option is a product named with its option, the catalogue shows one card',async()=>{
 const c=await shop('opfam');
 try{
  const fam=await c.options(ROSE,{option_name:'الحجم',options:[{id:ROSE,value:'50 مل'},{value:'100 مل',swatch:'#c9a26b',barcode:'ROSE100'}]});
  assert.equal(fam.option_name,'الحجم');
  assert.deepEqual(fam.options.map(o=>o.value),['50 مل','100 مل']);
  const big=fam.options[1].id;
  assert.notEqual(big,ROSE);
  const [rose,other]=[await c.product(ROSE),await c.product(big)];
  assert.deepEqual([rose.name,other.name],['Rose · 50 مل','Rose · 100 مل'],'the option is part of the name everywhere');
  assert.equal(other.family_id,ROSE);
  assert.deepEqual([Number(other.price),Number(other.cost),other.marketer_points,other.category_id,other.app_published],
   [Number(rose.price),Number(rose.cost),rose.marketer_points,rose.category_id,rose.app_published],'the new option takes the family terms');
  assert.equal(other.barcode,'ROSE100');
  await c.raw("update products set price=120 where id=$1",[ROSE]);
  assert.equal(Number((await c.product(big)).price),120,'a new price reaches every option');
  await c.raw("update products set price=999 where id=$1",[big]);
  assert.equal(Number((await c.product(big)).price),120,'an option never takes a price of its own');
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,5)',[id(3),big]);
  const cat=await c.catalog(),cards=cat.products.filter(p=>p.id===ROSE||p.id===big);
  assert.equal(cards.length,1,'one card for the family');
  assert.equal(cards[0].family.name,'Rose');assert.equal(cards[0].family.option_name,'الحجم');
  assert.deepEqual(cards[0].options.map(o=>[o.id,o.option_value]),[[ROSE,'50 مل'],[big,'100 مل']]);
  assert.ok(cards[0].options.every(o=>Number(o.price)===Number(cards[0].price)),'one price for every option');
  assert.equal(cards[0].options[1].option_swatch,'#c9a26b');
  assert.ok(cat.products.some(p=>p.id===OIL&&!p.options),'a product without options is unchanged');
 }finally{await c.db.close();}
});


test('an option sells like its family: the team margin, the quote, an offer on the product and the best-seller rank all follow it',async()=>{
 const c=await shop('opsell');
 try{
  const fam=await c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]}),pink=fam.options[1].id;
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,50)',[id(3),pink]);
  await c.call('sup','select commerce_set_margins($1,$2,$3)',[c.teams.A,[pink],12]);
  const margins=await c.raw('select product_id,margin from team_product_margins where team_id=$1 order by product_id',[c.teams.A]);
  assert.deepEqual(margins.map(m=>[m.product_id,Number(m.margin)]).sort(),[[ROSE,12],[pink,12]].sort(),'a margin set on one option is the family margin');
  const q=await c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:pink,qty:1,profit:0},{product_id:ROSE,qty:1,profit:0}])]);
  assert.deepEqual(q.items.map(i=>Number(i.unit_price)),[112,112],'both options at the family price with the 12% margin');
  await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,active:true})]);
  const card=(await c.catalog()).products.find(p=>p.id===ROSE);
  assert.ok(card.options.every(o=>o.offer&&Number(o.price)===Number(card.options[0].price)),'an offer on the product reaches every option at one price');
  await c.sell('Mira',id(501),3,pink);await c.sell('Mira',id(502),2,ROSE);await c.sell('Mira',id(503),4,OIL);
  // The app's ranks come from the nightly snapshot (20261222100000_catalogue_rank_snapshot.sql): run the night.
  await c.raw('select naturecare_private.refresh_catalogue_ranks()');
  const ranked=(await c.catalog()).products;
  assert.equal(ranked.find(p=>p.id===ROSE).popular_rank,1,'the family counts its options together (5 pieces) ahead of Oil (4)');
  assert.equal(ranked.find(p=>p.id===OIL).popular_rank,2);
 }finally{await c.db.close();}
});


test('options leave the family without losing history, the console renames and archives the family, and every rule is checked',async()=>{
 const c=await shop('opedit');
 try{
  const fam=await c.options(ROSE,{option_name:'النكهة',options:[{id:ROSE,value:'نعناع'},{value:'ليمون'},{value:'فانيلا'}]});
  const [lemon,vanilla]=[fam.options[1].id,fam.options[2].id];
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,9)',[id(3),lemon]);
  await c.sell('Mira',id(511),1,lemon);
  const kept=await c.options(ROSE,{option_name:'النكهة',options:[{id:ROSE,value:'نعناع'}, {id:vanilla,value:'فانيلا بالقرفة'}]});
  assert.deepEqual(kept.options.map(o=>o.value),['نعناع','فانيلا بالقرفة'],'a value can be renamed');
  const old=await c.product(lemon);
  assert.deepEqual([old.family_id,old.option_value,old.name,old.app_published,!!old.archived_at],[null,null,'Rose · ليمون',false,true],'a sold option stays as an archived product under its full name');
  await c.options(ROSE,{option_name:'النكهة',options:[{id:ROSE,value:'نعناع'},{value:'توت'}]});
  assert.equal(await c.product(vanilla),undefined,'an unused option without stock is deleted');
  await c.as('admin');
  await c.one('select commerce_save_product($1,false,$2::jsonb)',[ROSE,JSON.stringify({name:'ماء الورد · نعناع',price:100,cost:40,max_order_qty:5,marketer_points:5,supervisor_points:0,category_id:(await c.product(ROSE)).category_id,profit_cap:20,published:true,description:'x',media:[]})]);
  const names=(await c.raw('select name from products where id=$1 or family_id=$1 order by option_position',[ROSE])).map(r=>r.name);
  assert.deepEqual(names,['ماء الورد · نعناع','ماء الورد · توت'],'the family title comes from the product name, even when the full name is sent back');
  await assert.rejects(c.options(ROSE,{option_name:'',options:[{id:ROSE,value:'أ'},{value:'ب'}]}),/اسم الخيار مطلوب/);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر'}]}),/من خيارين إلى 30 خياراً/);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{value:'أحمر'},{value:'أزرق'}]}),/المنتج نفسه يبقى أحد خياراته/);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'أحمر '}]}),/لكل خيار قيمة مختلفة/);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر',swatch:'red'},{value:'أزرق'}]}),/لون الخيار «أحمر» غير صالح/);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{id:OIL,value:'أزرق'}]}),/ليس من هذا المنتج/);
  await c.raw("update products set barcode='OIL-0001' where id=$1",[OIL]);
  await assert.rejects(c.options(ROSE,{option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'أزرق',barcode:'OIL-0001'}]}),/مسجّل للمنتج «Oil»/);
  await assert.rejects(c.call('Mira','select admin_save_product_options($1,$2::jsonb)',[ROSE,JSON.stringify({option_name:'اللون',options:[]})]),/للإدارة/);
  const alone=await c.options(ROSE,{options:[]});
  assert.equal(alone.option_name,null);
  const rose=await c.product(ROSE);
  assert.deepEqual([rose.name,rose.option_value,rose.family_name],['ماء الورد',null,null],'an empty list makes the product stand alone again');
  const audit=await c.count("select count(*) n from commerce_audit_log where entity_kind='products' and action='INSERT'");
  assert.ok(audit>=3,'new options are audited like every product');
 }finally{await c.db.close();}
});
