const {test}=require('node:test');const assert=require('node:assert/strict');const {company,id}=require('./goals-fixture.cjs');
test('six wheel awards: real issuance, quote, order, stock, return and funded delivery',async t=>{
 const c=await company('rv',null,{availability:true});const {raw,call,who}=c;let seq=2000;const key=()=>id(seq++);const vouchers={};
 const customer={name:'مستلمة الجائزة',phone:'0933111111',address:'المزة شارع الاختبار'};
 const items=(qty=1,product=id(1))=>[{product_id:product,qty,profit:2}];
 const tagged=(it,v)=>[...it,{reward_voucher:v}];
 const quote=(it,v)=>call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(tagged(it,v))]);
 const submit=(q,it,v,request=key())=>call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[request,q.revision,c.province,c.area,JSON.stringify(customer),JSON.stringify(tagged(it,v))]);
 const issue=async(kind,value,terms={})=>{
  const campaign=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:key(),title:kind,starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,prizes:[{kind,label:kind,value,quantity:10,terms:{valid_days:30,channels:kind==='product_delivery'||kind==='product_credit'?['personal']:['personal','customer'],...terms}}]})]);
  await call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'active']);
  // A distinct, zero-margin oil sale qualifies each campaign without changing the
  // marketer balance or depending on rose stock in the out-of-stock scenario.
  await c.deliver(await c.place('Mira',key(),[{product_id:id(4),qty:1,profit:0}]));
  const state=await call('Mira','select marketer_reward_wheel()');
  assert.deepEqual([state.progress,state.spins],[1,1]);
  const result=await call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,state.next_request]);
  const replay=await call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,state.next_request]);assert.deepEqual(replay.draw,result.draw);
  await call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'closed']);return result.draw.id;
 };
 try{
 await c.marketer('Mira',key(),key(),'Mira','0900000301',c.teams.A,'sup');
 await c.marketer('Rana',key(),key(),'Rana','0900000302',c.teams.A,'sup');
 await raw('insert into subscription_owners(user_id) values($1)',[who('admin').uid]);
 const before=await c.balance('Mira');
 await t.test('all six kinds issue immutable private rights without a cash credit',async()=>{
 vouchers.delivery=await issue('delivery_min',1,{min_products:100,provinces:[c.province]});
 vouchers.gift=await issue('gift_min',1,{min_products:100,product_id:id(1),units:1});
 vouchers.product=await issue('product_delivery',1,{product_id:id(4),units:2,provinces:[c.province]});
 vouchers.percent=await issue('invoice_percent',10,{max_invoice:150});
 vouchers.amount=await issue('product_amount',40,{min_unit:100});
 vouchers.credit=await issue('product_credit',200);
 const list=await call('Mira','select marketer_reward_vouchers()');assert.equal(list.length,6);assert.ok(list.every(v=>v.state==='active'&&v.terms.version===1));
 assert.equal(await c.balance('Mira'),before);assert.deepEqual(await call('Rana','select marketer_reward_vouchers()'),[]);
 await assert.rejects(call('Mira','select * from naturecare_private.reward_vouchers'),/permission denied/);
 await assert.rejects(call('Rana','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(tagged(items(),vouchers.credit))]),/حسابك/);
 await raw(`update naturecare_private.reward_wheel_prizes set terms=jsonb_set(terms,'{valid_days}','1') where kind='invoice_percent'`);
 assert.equal((await call('Mira','select marketer_reward_vouchers()')).find(v=>v.id===vouchers.percent).terms.valid_days,30);
 });
 await t.test('minimum uses products only, max invoice is inclusive, product threshold is one unit',async()=>{
 await assert.rejects(quote(items(1,id(4)),vouchers.delivery),/غير كافية/);const q=await quote(items(),vouchers.delivery);assert.equal(Number(q.delivery_discount),7);assert.equal(Number(q.total),112);
 await assert.rejects(quote(items(2),vouchers.percent),/الحد الأعلى/);
 const at=await quote([...items(),...items(1,id(4))],vouchers.percent);assert.equal(Number(at.reward_voucher.basis),150);assert.equal(Number(at.discount),15);
 await assert.rejects(quote(items(2,id(4)),vouchers.amount),/منتج منفرد/);
 const fixed=await quote(items(2),vouchers.amount);assert.equal(Number(fixed.discount),40);assert.equal(Number(fixed.reward_voucher.basis),200);
 await assert.rejects(quote(items(),vouchers.credit),/قناة/);
 await assert.rejects(quote([...items(),{reward_voucher:vouchers.percent}],vouchers.amount),/واحدة/);
 });
 await t.test('owner rule: every one of the six voucher types forbids product offers, also in a mixed basket and direct submit',async()=>{
 const offer=await call('admin','select admin_save_offer(null,$1)',[JSON.stringify({title:'عرض محظور مع القسيمة',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
 await raw('update commerce_settings set personal_orders_enabled=true where id');
 const mixed=[...items(),...items(1,id(4))];
 const ordinary=await call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(mixed)]);
 assert.ok(ordinary.items.some(i=>i.offer));
 for(const v of [vouchers.percent,vouchers.amount,vouchers.delivery,vouchers.gift]) {
  await assert.rejects(quote(mixed,v),/لا يمكن استخدام أي قسيمة جائزة/);
  await assert.rejects(submit(ordinary,mixed,v),/لا يمكن استخدام أي قسيمة جائزة/);
 }
 await assert.rejects(call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,JSON.stringify(tagged([{product_id:id(1),qty:1}],vouchers.credit))]),/لا يمكن استخدام أي قسيمة جائزة/);
 await assert.rejects(quote(mixed,vouchers.product),/قناة/);
 assert.ok((await call('Mira','select marketer_reward_vouchers()')).filter(v=>[vouchers.percent,vouchers.amount,vouchers.credit].includes(v.id)).every(v=>v.state==='active'));
 await raw('update product_offers set active=false where id=$1',[offer.id]);
 });
 await t.test('conditional same-product gift is separate, reserves at confirm, retries once and cancellation releases',async()=>{
 const q=await quote(items(),vouchers.gift);assert.equal(q.items.length,2);assert.equal(Number(q.items[1].unit_price),0);assert.equal(Number(q.items[1].profit),0);
 const request=key();const o=await submit(q,items(),vouchers.gift,request);assert.equal(await submit(q,items(),vouchers.gift,request),o);
 assert.equal(Number((await raw('select sum(qty) n from stock_reservations where reward_order_id=$1',[o]))[0].n),2);
 const [position]=await raw('select naturecare_private.stock_position($1,$2) pos',[id(3),id(1)]);assert.equal(position.pos.pending,0);assert.equal(position.pos.reserved,2);
 const snapshots=await raw('select s.* from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1 and i.unit_price=0',[o]);assert.equal(Number(snapshots[0].marketer_profit),0);assert.equal(Number(snapshots[0].manager_share),0);
 await assert.rejects(quote(items(),vouchers.gift),/استُخدمت/);
 await call('Mira',"select marketer_cancel_order($1,$2,'assigned','إلغاء قبل التوصيل')",[key(),o]);
 assert.equal(Number((await raw('select count(*) n from stock_reservations where reward_order_id=$1',[o]))[0].n),0);
 assert.equal((await call('Mira','select marketer_reward_vouchers()')).find(v=>v.id===vouchers.gift).state,'active');
 });
 await t.test('conditional gift delivery earns paid-line profit and points only, and the gift cannot be refunded separately',async()=>{
 const q=await quote(items(),vouchers.gift);const o=await submit(q,items(),vouchers.gift);
 const free=await raw('select c.marketer_points from order_item_capital c join order_items i on i.id=c.item_id where i.order_id=$1 and i.unit_price=0',[o]);
 assert.equal(Number(free[0].marketer_points),0,'gift earns no points');
 const before=await c.balance('Mira');await c.deliver(o);assert.equal(await c.balance('Mira'),before+2,'gift generates no commission');
 const ctx=await call('admin','select order_return_context($1)',[o]);
 const gift=ctx.items.find(i=>Number(i.unit_price)===0);
 await assert.rejects(call('admin','select order_return_preview($1,$2)',[o,JSON.stringify([{item_id:gift.item_id,qty:1}])]),/معاً كاملة/);
 const full=ctx.items.map(i=>({item_id:i.item_id,qty:i.qty}));
 const preview=await call('admin','select order_return_preview($1,$2)',[o,JSON.stringify(full)]);assert.equal(Number(preview.refund),Number(q.items_total));
 await call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[key(),o,ctx.revision,JSON.stringify(full),'إرجاع المنتجات مع هديتها',true]);
 });
 await t.test('free-delivery coupon preserves the captain wage and zero delivery collection, with one recorded use',async()=>{
 const q=await quote(items(),vouchers.delivery);const o=await submit(q,items(),vouchers.delivery);await c.deliver(o);
 const [order]=await raw('select total,items_total,delivery_fee,delivery_discount from orders where id=$1',[o]);
 assert.equal(Number(order.delivery_fee),7);assert.equal(Number(order.delivery_discount),7);assert.equal(Number(order.total),Number(order.items_total));
 assert.equal((await call('Mira','select marketer_reward_vouchers()')).find(v=>v.id===vouchers.delivery).state,'used');
 });
 await t.test('fixed product discount returns the discounted unit first; full refund never exceeds net paid',async()=>{
 const q=await quote(items(2),vouchers.amount);const o=await submit(q,items(2),vouchers.amount);await c.deliver(o);
 let ctx=await call('admin','select order_return_context($1)',[o]);const packet=[{item_id:ctx.items[0].item_id,qty:1}];
 let preview=await call('admin','select order_return_preview($1,$2)',[o,JSON.stringify(packet)]);assert.equal(Number(preview.refund),Number(q.items[0].unit_price)-40);
 await call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[key(),o,ctx.revision,JSON.stringify(packet),'مرتجع أول قطعة',true]);
 const number=(await raw('select order_no from orders where id=$1',[o]))[0].order_no;
 const profitability=await call('admin','select admin_profitability_report($1)',[JSON.stringify({search:String(number)})]);
 assert.equal(Number(profitability.totals.revenue),100,'the returned discounted unit releases its whole voucher allocation, leaving the full-price retained unit');
 assert.equal(Number(profitability.totals.order_discount),0,'no voucher discount remains on the retained unit');
 ctx=await call('admin','select order_return_context($1)',[o]);preview=await call('admin','select order_return_preview($1,$2)',[o,JSON.stringify(packet)]);assert.equal(Number(preview.refund),Number(q.items[0].unit_price));
 await call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[key(),o,ctx.revision,JSON.stringify(packet),'مرتجع باقي القطع',true]);
 const [order]=await raw('select wallet_refunded_total,owed_amount from orders where id=$1',[o]);assert.equal(Number(order.wallet_refunded_total),Number(q.items_total)-40);
 assert.equal((await call('Mira','select marketer_reward_vouchers()')).find(v=>v.id===vouchers.amount).state,'used');
 });
 await t.test('one-product credit reduces wallet hold only, and returns never convert its covered portion into cash',async()=>{
 await raw('update commerce_settings set personal_orders_enabled=true where id');
 await raw(`select naturecare_private.ledger_add($1,'marketer','admin_reward',1000,null,null,'fixture',null,'rv-seed')`,[who('Mira').uid]);
 const it=[{product_id:id(1),qty:2}];const packet=tagged(it,vouchers.credit);const q=await call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,JSON.stringify(packet)]);
 assert.equal(Number(q.discount),110);const b=await c.balance('Mira');const req=key();const o=await call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[req,q.revision,c.teams.A,c.area,JSON.stringify(customer),JSON.stringify(packet)]);
 assert.equal(await c.balance('Mira'),b-Number(q.total));await c.deliver(o);
 const ctx=await call('admin','select personal_return_context($1)',[o]);const result=await call('admin','select personal_return_submit($1,$2,$3,$4,$5,$6)',[key(),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:2}]),'مرتجع المنتج المقيد',true]);
 assert.equal(Number(result.amount),Number(q.items_total)-110);assert.equal(await c.balance('Mira'),b-7);
 });
 await t.test('profitability keeps a product voucher on its chosen product in a mixed invoice, including filtered views',async()=>{
 const v=await issue('product_amount',40,{min_unit:100});
 const it=[...items(2),...items(1,id(4))];const q=await quote(it,v);const o=await submit(q,it,v);await c.deliver(o);
 const number=(await raw('select order_no from orders where id=$1',[o]))[0].order_no;
 const report=filter=>call('admin','select admin_profitability_report($1)',[JSON.stringify({search:String(number),...filter})]);
 const r=await report({});assert.equal(Number(r.totals.revenue),210);
 const rose=r.rows.find(x=>x.id===id(1)),oil=r.rows.find(x=>x.id===id(4));
 assert.equal(Number(rose.revenue),160);assert.equal(Number(rose.order_discount),40);
 assert.equal(Number(oil.revenue),50);assert.equal(Number(oil.order_discount),0);
 assert.deepEqual((await report({product:id(1)})).rows[0],rose,'the allocation never changes under a product filter');
 });
 await t.test('expiration, out-of-stock preview and claim cancellation preserve rights without duplicate stock',async()=>{
 await raw(`update naturecare_private.reward_vouchers set expires_at=now()-interval '1 second' where id=$1`,[vouchers.percent]);
 await assert.rejects(quote(items(),vouchers.percent),/انتهت صلاحية/);
 const [stock]=await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
 await raw('update stock set qty=0 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
 const freshGift=await issue('gift_min',1,{min_products:100,product_id:id(1),units:1});
 await assert.rejects(quote(items(),freshGift),/مخزون/);
 await raw('update stock set qty=$3 where warehouse_id=$1 and product_id=$2',[id(3),id(1),stock.qty]);
 const v=await issue('product_delivery',1,{product_id:id(4),units:1,provinces:[c.province]});
 const recipient=JSON.stringify({...customer,province_id:c.province,area_id:c.area});
 const f=await call('Mira','select marketer_reward_product_claim($1,$2)',[v,recipient]);
 await call('admin',"select club_reward_action($1,$2,'returned',null,'تم استلام الهدية من الكابتن')",[f.claim_id,f.revision]);
 const f2=await call('Mira','select marketer_reward_product_claim($1,$2)',[v,recipient]);
 assert.notEqual(f2.claim_id,f.claim_id);
 assert.equal(Number((await raw('select count(*) n from stock_reservations where club_claim_id in($1,$2)',[f.claim_id,f2.claim_id]))[0].n),1);
 });
 await t.test('standalone product delivers two units and pays the captain once, no purchase or points deduction',async()=>{
 const result=await call('Mira','select marketer_reward_product_claim($1,$2)',[vouchers.product,JSON.stringify({...customer,province_id:c.province,area_id:c.area})]);
 assert.equal(Number(result.reward_units),2);assert.equal(result.stage,'with_captain');assert.equal(Number(result.delivery_fee),7);
 const retry=await call('Mira','select marketer_reward_product_claim($1,$2)',[vouchers.product,JSON.stringify({})]);assert.deepEqual(retry,result);
 const stock=Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(4)]))[0].qty);
 await call('cap1',"select club_reward_action($1,$2,'deliver',null,'')",[result.claim_id,result.revision]);
 await call('cap1',"select club_reward_action($1,$2,'deliver',null,'')",[result.claim_id,result.revision]);
 assert.equal(Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(4)]))[0].qty),stock-2);
 assert.equal(Number((await raw('select count(*) n from naturecare_private.reward_delivery_payments where claim_id=$1',[result.claim_id]))[0].n),1);
 });
 await t.test('a manual stop on a separate voucher gift leaves the right usable',async()=>{
  const v=await issue('gift_min',1,{min_products:100,product_id:id(4),units:1});
  const q=await quote(items(),v),request=key();
  await raw("insert into product_availability(product_id,mode,state) values($1,'manual','out')",[id(4)]);
  await assert.rejects(submit(q,items(),v,request),e=>e.hint==='availability_benefit');
  await raw('delete from product_availability where product_id=$1',[id(4)]);
  const o=await submit(q,items(),v,request);
  assert.equal(await submit(q,items(),v,request),o);
 });
 }finally{await c.db.close();}
});
