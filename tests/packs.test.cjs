// Packs that open (docs/offers-variants-plan.ar.md, phase 4) on the real migration chain. The owner's rules: a box of
// sachets sells whole or by the sachet, and the marketer may sell by the sachet; opened sachets return to a box when a
// whole box's worth is in one warehouse's stock; every opening and assembly is a stock movement. The sachet is its own
// product linked to its box, with its own price.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const BOX=id(30),SACHET=id(31),WH=id(3);

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 const category=(await c.raw('select category_id from products where id=$1',[id(1)]))[0].category_id;
 await c.raw("insert into products(id,name,price,cost) values($1,'Mask box',90,30),($2,'Mask sachet',10,3)",[BOX,SACHET]);
 await c.as('admin');
 for(const p of [BOX,SACHET])await c.save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
 await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,3)',[WH,BOX]);
 c.link=(sachet,data)=>c.call('admin','select admin_save_product_pack($1,$2::jsonb)',[sachet,JSON.stringify(data)]);
 c.qty=async pid=>Number((await c.raw('select coalesce(sum(qty),0) n from stock where warehouse_id=$1 and product_id=$2',[WH,pid]))[0].n);
 c.moves=pid=>c.raw('select kind,qty,qty_before,qty_after,order_id from stock_movements where product_id=$1 order by created_at,id',[pid]);
 return c;
}


test('an order of sachets opens a box when the warehouse lacks opened sachets, and each opening is a movement',async()=>{
 const c=await shop('pkopen');
 try{
  const link=await c.link(SACHET,{box_id:BOX,size:10});
  assert.deepEqual([link.box_id,link.size],[BOX,10]);
  const o=await c.place('Mira',id(601),[{product_id:SACHET,qty:4,profit:0}]);
  await c.as('cap1');await c.one('select set_order_status($1,$2,null)',[o,'in_delivery']);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,10],'one box opened into ten sachets');
  assert.equal(Number((await c.raw('select qty from stock_reservations where order_id=$1 and product_id=$2',[o,SACHET]))[0].qty),4);
  await c.one('select deliver_order($1,null)',[o]);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,6]);
  const box=await c.moves(BOX),sachet=await c.moves(SACHET);
  assert.deepEqual(box.map(m=>[m.kind,m.qty,m.qty_before,m.qty_after,m.order_id]),[['unpack',-1,3,2,o]]);
  assert.deepEqual(sachet.map(m=>[m.kind,m.qty,m.qty_before,m.qty_after]),[['unpack',10,0,10],['sale',-4,10,6]]);
  const o2=await c.place('Mira',id(602),[{product_id:SACHET,qty:5,profit:0}]);
  await c.as('cap1');await c.one('select set_order_status($1,$2,null)',[o2,'in_delivery']);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,6],'six opened sachets are enough: no box is opened');
 }finally{await c.db.close();}
});

test('the captain and the administration open and assemble by hand, and availability counts the boxes that can open',async()=>{
 const c=await shop('pkhand');
 try{
  await c.link(SACHET,{box_id:BOX,size:10});
  const check=await c.call('Mira','select marketer_stock_check($1,$2::jsonb)',[c.area,JSON.stringify([{product_id:SACHET,qty:25}])]);
  assert.deepEqual([check.items[0].available,check.items[0].short],[30,0],'three closed boxes are thirty sachets for the marketer');
  const cat=await c.call('cap1','select captain_catalog(null)');
  assert.equal(cat.products.find(p=>p.id===SACHET).available,30,'the captain can sell thirty sachets');
  const opened=await c.call('cap1','select captain_pack_action($1,$2,$3)',[BOX,'open',2]);
  assert.deepEqual([opened.box.on_hand,opened.sachet.on_hand,opened.can_assemble],[1,20,2]);
  assert.deepEqual((await c.moves(SACHET)).map(m=>[m.kind,m.qty]),[['unpack',20]]);
  const o=await c.place('Mira',id(611),[{product_id:SACHET,qty:12,profit:0}]);
  await c.as('cap1');await c.one('select set_order_status($1,$2,null)',[o,'in_delivery']);
  await assert.rejects(c.call('cap1','select captain_pack_action($1,$2,$3)',[SACHET,'assemble',1]),/الظروف المفتوحة المتاحة 8 فقط، والعلبة تحتاج 10 ظروف/,'reserved sachets never return to a box');
  await assert.rejects(c.call('cap1','select captain_pack_action($1,$2,$3)',[BOX,'open',2]),/العلب المغلقة المتاحة 1 فقط/);
  await assert.rejects(c.call('cap1','select captain_pack_action($1,$2,$3)',[id(1),'open',1]),/ليس علبة ظروف/);
  await c.call('cap1','select deliver_order($1,null)',[o]);
  await c.raw('update stock set qty=qty+2 where warehouse_id=$1 and product_id=$2',[WH,SACHET]);
  const packed=await c.call('admin','select admin_pack_action($1,$2,$3,$4)',[WH,SACHET,'assemble',1]);
  assert.deepEqual([packed.box.on_hand,packed.sachet.on_hand],[2,0],'ten free sachets become a box again');
  assert.deepEqual((await c.moves(BOX)).slice(-1).map(m=>[m.kind,m.qty,m.qty_before,m.qty_after]),[['pack',1,1,2]]);
  await assert.rejects(c.call('Mira','select admin_pack_action($1,$2,$3,$4)',[WH,SACHET,'open',1]),/للإدارة/);
  const page=await c.call('cap1','select captain_stock_page($1::jsonb,0)',['{}']);
  const boxRow=page.rows.find(r=>r.product_id===BOX);
  assert.deepEqual([boxRow.pack.role,boxRow.pack.size,boxRow.pack.sachet.id],['box',10,SACHET],'the stock list pairs a box with its sachets');
  const state=await c.call('cap1','select captain_pack_state($1)',[SACHET]);
  assert.deepEqual([state.can_open,state.can_assemble],[2,0]);
  const inventory=await c.call('admin','select admin_inventory_page($1)',[WH]);
  assert.equal(inventory.rows.find(r=>r.product_id===SACHET).pack.role,'sachet');
 }finally{await c.db.close();}
});

test('the captain\'s sale, an edit of a reserved order and a direct delivery open boxes too, and links follow their rules',async()=>{
 const c=await shop('pkpaths');
 try{
  await c.link(SACHET,{box_id:BOX,size:10});
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,$3)',[id(621),JSON.stringify([{product_id:SACHET,qty:3,profit:0}]),null]);
  assert.ok(sale);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,10],'the private sale opened one box');
  const o=await c.place('Mira',id(622),[{product_id:SACHET,qty:5,profit:0}]);
  await c.as('cap1');await c.one('select set_order_status($1,$2,null)',[o,'in_delivery']);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,10],'seven free sachets cover five');
  const item=(await c.raw('select id from order_items where order_id=$1',[o]))[0].id;
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify([{id:item,product_id:SACHET,qty:12}]),'الزبون طلب المزيد']);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[1,20],'raising the reserved order to twelve opened another box');
  await assert.rejects(c.call('cap1','select deliver_order($1,null)',[o]),/تغيّر الطلب/);
  const revised=(await c.call('cap1','select working_orders(200,$1)',[id(2)])).find(row=>row.id===o);
  await c.call('cap1','select captain_deliver_order($1,$2,null)',[o,revised.content_revision]);
  await c.as('admin');
  const items=[{product_id:SACHET,qty:15}];
  const quote=await c.one('select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
  const direct=await c.one('select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(623),quote.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111112',address:'Mazza street 2'}),JSON.stringify(items)]);
  await c.one('select deliver_order($1,null)',[direct]);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[0,3],'the eight left and one more box cover a direct order of fifteen');
  assert.equal((await c.moves(BOX)).slice(-1)[0].order_id,direct);
  await assert.rejects(c.link(SACHET,{box_id:SACHET,size:10}),/منتجان مختلفان/);
  await assert.rejects(c.link(SACHET,{box_id:BOX,size:1}),/من 2 إلى 1000/);
  await assert.rejects(c.link(BOX,{box_id:id(1),size:5}),/علبة لظروف أخرى/);
  await assert.rejects(c.link(id(4),{box_id:BOX,size:5}),/مربوطة بظرف آخر/);
  await assert.rejects(c.link(id(4),{box_id:SACHET,size:5}),/ظرف من علبة أخرى/);
  await assert.rejects(c.call('Mira','select admin_save_product_pack($1,$2::jsonb)',[SACHET,JSON.stringify({box_id:BOX,size:10})]),/للإدارة/);
  const free=await c.link(SACHET,{box_id:null});
  assert.equal(free.box_id,null);
  assert.equal((await c.raw('select pack_of from products where id=$1',[SACHET]))[0].pack_of,null,'an empty box removes the link');
 }finally{await c.db.close();}
});

test('the captain\'s order lines say which product is a sachet and how many its box holds',async()=>{
 const c=await shop('pkline');
 try{
  await c.link(SACHET,{box_id:BOX,size:10});
  const o=await c.place('Mira',id(631),[{product_id:SACHET,qty:2,profit:0},{product_id:BOX,qty:1,profit:0}]);
  // The captain app reads its orders as orders?select=*,order_items(…,products(name,pack_of,pack_size)).
  await c.as('cap1');
  const lines=(await c.db.query('select p.name,p.pack_of,p.pack_size from order_items i join products p on p.id=i.product_id where i.order_id=$1 order by p.name',[o])).rows;
  assert.deepEqual(lines.map(l=>[l.name,l.pack_of,l.pack_size]),[['Mask box',null,null],['Mask sachet',BOX,10]]);
  // Its order list comes from working_orders, with the same two fields on each line's product.
  const listed=(await c.one('select working_orders(50,$1)',[id(2)])).find(x=>x.id===o);
  assert.deepEqual(listed.order_items.map(i=>[i.products.name,i.products.pack_of,i.products.pack_size]).sort(),[['Mask box',null,null],['Mask sachet',BOX,10]]);
 }finally{await c.db.close();}
});

test('availability | boxes promised as boxes cannot be opened, and sachets protect their box',async()=>{
 const c=await shop('avpack');
 try{
  await c.link(SACHET,{box_id:BOX,size:10});
  await c.raw('update commerce_settings set availability_gate=true where id');
  const box={product_id:BOX,qty:3,profit:0},sachet={product_id:SACHET,qty:2,profit:0};
  await assert.rejects(c.place('Mira',id(715),[box,sachet]),/تتشارك/);
  const a=await c.place('Mira',id(716),[box]);
  await assert.rejects(c.call('cap1','select captain_pack_action($1,$2,1)',[BOX,'open']),/محجوز/);
  await c.call('Mira',"select marketer_cancel_order($1,$2,'assigned','تغيير كمية الطلب')",[id(717),a]);
  const b=await c.place('Mira',id(718),[sachet]);
  await assert.rejects(c.place('Mira',id(719),[box]),e=>e.hint==='availability');
  await c.deliver(b);
  assert.deepEqual([await c.qty(BOX),await c.qty(SACHET)],[2,8]);
 }finally{await c.db.close()}
});
