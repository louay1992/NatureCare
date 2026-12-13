const test=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('availability | wallet, FIFO, cancellation alerts and a multi-line partial receipt',async()=>{
 const c=await company('avcheck',null,{availability:true});
 try {
  const {raw,call,province,area}=c;
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const sku=id(4),wh=id(3),main=id(811);
  const items=[{product_id:sku,qty:1}],customer=JSON.stringify({name:'Mira',phone:'0933111111',address:'Mazza street 1'});
  await call('admin','select earnings_save_settings($1)',[JSON.stringify({personal_orders_enabled:true})]);
  await call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),c.who('Mira').uid]);
  await raw('update stock set qty=1 where product_id=$1',[sku]);
  const wallet=async(n,wait)=>{
   const q=await call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,area,JSON.stringify(items)]);
   return call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[id(n),q.revision,c.teams.A,area,customer,JSON.stringify([{...items[0],wait}])]);
  };
  const o=await wallet(711);
  assert.equal(await c.balance('Mira'),938);
  await assert.rejects(wallet(712),e=>e.hint==='availability');
  await assert.rejects(c.place('Mira',id(713),[{...items[0],profit:0}]),e=>e.hint==='availability');
  assert.equal(await c.balance('Mira'),938);
  const watch=await call('Mira','select marketer_watch_availability($1,$2,$3,1)',[sku,province,area]);
  await call('Mira','select personal_order_cancel($1)',[o]);
  assert.ok((await raw('select notified_at from availability_watches where id=$1',[watch.watch_id]))[0].notified_at);
  assert.equal(await c.balance('Mira'),1000);
  await raw('update warehouses set is_main=false where is_main');
  await raw("insert into warehouses(id,name,is_main) values($1,'Main',true)",[main]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,2)',[main,sku]);
  const wait={province_id:province,area_id:area,qty:3,short:2,hours:72};
  const place=w=>c.place('Mira',id(715),[{product_id:id(1),qty:1,profit:2},{product_id:sku,qty:3,profit:0,wait:w}]);
  for(const w of [null,true,{...wait,qty:2},{...wait,short:1},{...wait,hours:1},{...wait,area_id:id(90)}])
   await assert.rejects(place(w),e=>e.hint==='availability');
  const order=await place(wait);
  const remaining=async()=>raw('select qty,consent_qty,status from order_supply_claims where order_id=$1',[order]);
  assert.deepEqual(await remaining(),[{qty:2,consent_qty:2,status:'open'}]);
  await assert.rejects(c.deliver(order));
  await raw('update stock set qty=2 where warehouse_id=$1 and product_id=$2',[wh,sku]);
  assert.deepEqual(await remaining(),[{qty:1,consent_qty:2,status:'open'}]);
  assert.equal((await call('admin','select admin_wait_supply_drafts()'))[0].items[0].qty,1);
  await raw('update stock set qty=3 where warehouse_id=$1 and product_id=$2',[wh,sku]);
  assert.equal((await remaining())[0].status,'closed');
  await c.deliver(order);
  assert.equal((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[wh,sku]))[0].qty,0);
  const before=await c.balance('Mira');
  await assert.rejects(wallet(718),e=>e.hint==='availability');
  const placed=await wallet(718,{province_id:province,area_id:area,qty:1});
  assert.equal(await c.balance('Mira'),before-62);
  await call('Mira','select personal_order_cancel($1)',[placed]);
  assert.equal(await c.balance('Mira'),before);
  assert.equal(await c.count("select count(*) n from order_supply_claims where status='open'"),0);
 }finally{await c.db.close()}
});

test('availability | actual split dispatches, loss, re-supply and captain handoff',async()=>{
 const c=await company('avship',null,{availability:true});
 try {
  const {call,raw,province,area}=c;
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const sku=id(4),main=id(811),wh=id(3);
  await raw('update stock set qty=0 where product_id=$1',[sku]);
  await raw('update warehouses set is_main=false where is_main');
  await raw("insert into warehouses(id,name,is_main) values($1,'Main',true),($2,'Other',false)",[main,id(812)]);
  await raw("insert into captains(id,name,warehouse_id,active) values($1,'Neighbor',$2,true),($3,'Colleague',$4,true)",[id(813),id(812),id(814),wh]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,4)',[main,sku]);
  const wait={province_id:province,area_id:area,qty:4,short:4,hours:72};
  const items=[{product_id:sku,qty:4,profit:0,wait}];
  const q=await call('admin','select commerce_admin_quote_order($1,$2,$3,$4)',[c.members.Mira,province,area,JSON.stringify(items)]);
  await assert.rejects(call('admin','select commerce_admin_submit_order($1,$2,$3,$4,$5,$6,$7)',
    [id(901),q.revision,c.members.Mira,province,area,JSON.stringify({name:'Mira',phone:'0933111111',address:'Mazza street 1'}),JSON.stringify(items)]),/المسوّقة/);
  const order=await c.place('Mira',id(902),items);
  const open=()=>c.count("select coalesce(sum(qty),0) n from order_supply_claims where order_id=$1 and status='open'",[order]);
  const assign=cap=>call('admin','select admin_order_reassign($1,$2,$3)',[order,id(cap),'تغيير الكابتن']);
  await assert.rejects(assign(813),/مستودع/);
  await assign(814);await assign(2);
  assert.equal(await open(),4);
  await assert.rejects(call('admin','select adjust_stock($1,$2,3,null)',[main,sku]),/محجوز/);
  await assert.rejects(call('admin','select transfer_stock($1,$2,$3,1,null)',[main,id(812),sku]),/محجوز/);
  await assert.rejects(call('admin','select create_stock_invoice($1,$2,$3,true)',
    [id(812),'فاتورة لمستودع آخر',JSON.stringify([{product_id:sku,qty:1}])]),/محجوز/);
  let key=920;
  const action=(n,r,name,data)=>call(name==='receive'?'cap1':'admin','select stock_transfer_action($1,$2,$3,$4,$5)',
    [id(n),id(key++),r,name,JSON.stringify(data)]);
  const draft=async()=>{
   const line=(await call('admin','select admin_wait_supply_drafts()'))[0].items[0];
   return [line.waiting,line.covered,line.qty];
  };
  for(const n of [910,911]){
   const batch=[{product_id:sku,qty:2}];
   await action(n,0,'create',{source_id:main,captain_id:id(2),items:batch});
   await action(n,1,'prepare',{items:batch});
   assert.deepEqual(await draft(),n===910?[4,2,2]:[4,4,0]);
   await action(n,2,'dispatch',{reference:'TRACK-'+n});
  }
  const receive=(n,received,damaged,missing)=>action(n,3,'receive',{items:[{product_id:sku,received,damaged,missing,excess:0}],note:'مطابقة كميات الشحنة'});
  await receive(910,1,1,0);
  assert.deepEqual(await draft(),[3,2,1]);
  await receive(911,1,0,1);
  assert.deepEqual(await draft(),[2,0,2]);
  assert.equal((await call('cap1','select captain_wait_supply()'))[0].items[0].qty,2);
  await assert.rejects(c.deliver(order));
  await call('admin','select adjust_stock($1,$2,4,null)',[wh,sku]);
  assert.equal(await open(),0);
  await c.deliver(order);
  assert.equal(await c.count('select qty n from stock where warehouse_id=$1 and product_id=$2',[wh,sku]),0);
 }finally{await c.db.close()}
});

test('availability | no captain permits an unassigned order but no wallet hold',async()=>{
 const c=await company('avarea',null,{availability:true});
 try {
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  await c.as('admin');
  c.area=await c.save('area',null,{name:'بلا كابتن',province_id:c.province,delivery_fee:7});
  const items=[{product_id:id(4),qty:1,profit:0}];
  const order=await c.place('Mira',id(771),items);
  const [unassigned]=await c.raw('select status,assignment_reason from orders where id=$1',[order]);
  assert.equal(unassigned.status,'new');assert.ok(unassigned.assignment_reason);
  await c.call('admin','select earnings_save_settings($1)',[JSON.stringify({personal_orders_enabled:true})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(772),c.who('Mira').uid]);
  const list=JSON.stringify([{product_id:id(4),qty:1}]);
  const q=await c.call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,list]);
  const customer=JSON.stringify({name:'Mira',phone:'0933111111',address:'Mazza street 1'});
  await assert.rejects(c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[id(773),q.revision,c.teams.A,c.area,customer,list]),e=>e.hint==='availability');
  assert.equal(await c.balance('Mira'),1000);
 }finally{await c.db.close()}
});

test('availability | last unit goes to the oldest of five waiting marketers, alerts do not reserve it',async()=>{
 const c=await company('avqueue',null,{availability:true});
 try {
  const {raw,call,province,area}=c;
  const sku=id(4),main=id(811),orders=[];
  const users=['A','B','C','D','E','F'];
  for(const [i,u] of users.entries())await c.marketer(u,id(501+i),id(701+i),'Mira '+u,'090000050'+i,c.teams.A,'sup');
  const line={product_id:sku,qty:1,profit:0};
  const check=async()=> (await call('B','select marketer_availability_check($1,$2,$3)',[province,area,JSON.stringify([line])])).items[0].state;
  await raw('update stock set qty=1 where product_id=$1',[sku]);
  await raw('update warehouses set is_main=false where is_main');
  await raw("insert into warehouses(id,name,is_main) values($1,'Main',true)",[main]);
  orders.push(await c.place('A',id(910),[line]));
  await call('cap1',"select set_order_status($1,'in_delivery',null)",[orders[0]]);
  assert.equal(await check(),'unavailable');
  for(const u of users.slice(1))await call(u,'select marketer_watch_availability($1,$2,$3,1)',[sku,province,area]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,5)',[main,sku]);
  assert.equal(await check(),'on_request');
  await assert.rejects(c.place('B',id(911),[line]),e=>e.hint==='availability');
  const wait={province_id:province,area_id:area,qty:1,short:1,hours:72};
  for(let i=1;i<users.length;i++)orders.push(await c.place(users[i],id(910+i),[{...line,wait}]));
  assert.equal(await check(),'unavailable');
  const count=sql=>c.count('select count(*) n from '+sql);
  assert.equal(await count('order_stock_holds where resolved_at is null'),5);
  for(const i of [1,2]){
   await call('cap1','select cancel_order($1,$2)',[orders[i-1],'الزبون ألغى']);
   const notices=await raw("select member_id,order_id from naturecare_private.marketer_notices where title='توفّر مخزون طلبك' order by created_at");
   assert.deepEqual(notices,users.slice(1,i+1).map((u,k)=>({member_id:c.members[u],order_id:orders[k+1]})));
   assert.equal(await count("notifications where kind='stock_ready'"),i);
   assert.equal(await count("order_supply_claims where status='open'"),5-i);
   assert.equal(await count('order_stock_holds where resolved_at is null'),5-i);
   assert.equal(await count('availability_watches where notified_at is not null'),0);
   await assert.rejects(c.deliver(orders[i+1]));
  }
  await c.deliver(orders[2]);
  assert.equal(await count("notifications where kind='stock_ready'"),2);
  // Three remaining orders take priority. A fourth, uncommitted unit alerts all five watchers.
  await raw('update stock set qty=3 where warehouse_id=$1 and product_id=$2',[id(3),sku]);
  assert.equal(await count('availability_watches where notified_at is not null'),0);
  await raw('update stock set qty=4 where warehouse_id=$1 and product_id=$2',[id(3),sku]);
  assert.equal(await count('availability_watches where notified_at is not null'),5);
  assert.equal(await check(),'immediate');
 }finally{await c.db.close()}
});
