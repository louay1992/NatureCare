// The marketer's order history shows what came back from a delivered order: pieces per line, the value, and each
// receipt with her own reversed profit and points, never another beneficiary's share or the console's internal note.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

test('her order history carries returned pieces, the returned value and each receipt with her own share',async()=>{
 const c=await company('mkret');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const o=await c.place('Mira',id(31),[{product_id:id(1),qty:3,profit:2},{product_id:id(4),qty:2,profit:2}]);
  await c.deliver(o);
  const lines=await c.raw(`select i.id,i.product_id,i.unit_price::numeric price,s.marketer_profit::numeric profit,c.marketer_points::int points
    from order_items i join order_price_snapshots s on s.item_id=i.id join order_item_capital c on c.item_id=i.id
    where i.order_id=$1 order by i.product_id`,[o]);
  const [rose,oil]=lines;
  const history=async()=>(await c.call('Mira','select marketer_order_history(null,null)')).find(x=>x.id===o);
  const untouched=await history();
  assert.deepEqual(untouched.items.map(i=>i.returned_qty),[0,0]);
  assert.equal(Number(untouched.refunded_total),0);
  assert.deepEqual(untouched.returns,[]);

  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',
   [id(40),o,ctx.revision,JSON.stringify([{item_id:rose.id,qty:1}]),'ملاحظة داخلية للإدارة',true]);
  const ctx2=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',
   [id(41),o,ctx2.revision,JSON.stringify([{item_id:rose.id,qty:1},{item_id:oil.id,qty:1}]),'ملاحظة ثانية',true]);

  const h=await history();
  assert.equal(h.status,'delivered');
  const byProduct=Object.fromEntries(h.items.map(i=>[i.product_id,i]));
  assert.equal(byProduct[rose.product_id].qty,3,'the original quantity stays as invoiced');
  assert.equal(byProduct[rose.product_id].returned_qty,2);
  assert.equal(byProduct[oil.product_id].returned_qty,1);
  assert.equal(Number(h.refunded_total),2*Number(rose.price)+Number(oil.price));
  assert.equal(h.returns.length,2,'one entry per receipt, oldest first');
  const [first,second]=h.returns;
  assert.ok(first.at<=second.at);
  assert.equal(first.pieces,1);assert.equal(second.pieces,2);
  assert.deepEqual(second.items.map(i=>i.qty).sort(),[1,1]);
  assert.ok(second.items.every(i=>typeof i.name==='string'&&i.name.length>0));
  assert.equal(Number(first.profit),Number(rose.profit));
  assert.equal(Number(second.profit),Number(rose.profit)+Number(oil.profit));
  assert.equal(Number(first.points),rose.points);
  assert.equal(Number(second.points),rose.points+oil.points);
  for(const r of h.returns){
   assert.deepEqual(Object.keys(r).sort(),['at','id','items','pieces','points','profit'],'no note, no other shares');
  }
  assert.equal(h.status_at,untouched.status_at,'a partial return keeps the delivery as the last status');
  const events=await c.call('Mira','select commerce_my_order_events($1)',[o]);
  const partial=events.filter(e=>e.kind==='partial_return');
  assert.equal(partial.length,2,'each receipt is its own step, not a second delivery');
  assert.equal(events.filter(e=>e.status==='delivered'&&e.kind==='status').length,1);
  assert.ok(partial.every(e=>!('note' in e)),'the console note stays out of her timeline');
 }finally{await c.db.close();}
});
