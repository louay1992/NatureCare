// Supervisor redemption guards (review round 7674340365 on #355): a return debt is settled once against the lot that
// pays it (NC355-121); a confirmation binds to the offer she reviewed (NC355-122); only an active supervisor redeems
// (NC355-123); a recipient number in Arabic digits is the same number (NC355-124). On the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
async function shop(prefix){
 const c=await company(prefix);
 c.sale=async(key,qty)=>{
  const items=JSON.stringify([{product_id:id(1),qty,profit:10}]);
  const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
  const o=await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,customer,items]);
  await c.deliver(o);return o;
 };
 c.points=()=>c.call('sup','select supervisor_points()');
 c.left=async()=>{const p=await c.points();return [Number(p.available),Number(p.used),Number(p.debt)];};
 c.reward=async(n,kind,points,extra={})=>{
  await c.raw(`insert into public.marketer_rewards(id,name,kind,points,cash,product_id,quantity,active)
   values($1,$2,$3,$4,$5,$6,$7,true)`,[id(n),'جائزة '+n,kind,points,extra.cash??0,extra.product??null,extra.quantity??5]);
  return id(n);
 };
 c.revision=async(reward)=>(await c.points()).rewards.find(r=>r.id===reward)?.revision;
 c.redeem=async(claim,reward,points,recipient={})=>c.call('sup','select supervisor_club_redeem($1,$2,$3,$4::jsonb)',
  [claim,reward,points,JSON.stringify({expected_revision:await c.revision(reward),...recipient})]);
 c.recipient=()=>({name:'هدى',phone:'0911000081',address:'Mazza, building 4',province_id:c.province,area_id:c.area});
 c.give=async(o,qty,key)=>{
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[key,o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty}]),'رد قطعة',true]);
 };
 return c;
}

test('a return debt is paid once by the next lot, and stays paid when that lot expires (NC355-121)', async()=>{
 const c=await shop('sgd');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  const o1=await c.sale(id(5001),3);
  const gift=await c.reward(903,'gift',200,{quantity:9}),big=await c.reward(904,'gift',500,{quantity:9});
  await c.redeem(id(7001),big,500,c.recipient());
  await c.give(o1,1,id(901));
  assert.deepEqual(await c.left(),[0,500,100],'a piece of a redeemed sale came back: 100 owed');
  const o2=await c.sale(id(5002),1);
  const p=await c.points();
  assert.deepEqual([Number(p.available),Number(p.used),Number(p.debt)],[100,500,0],'her next 200 paid the 100 owed, once');
  assert.deepEqual(await c.raw('select order_id,points::int from naturecare_private.supervisor_point_uses where claim_id=$1 order by points desc',[id(7001)]),
   [{order_id:o1,points:400},{order_id:o2,points:100}],'the payment is recorded on the lot that paid it');
  await c.raw("update naturecare_private.supervisor_point_terms set expires_at=now()-interval '1 day' where order_id=$1",[o2]);
  assert.deepEqual(await c.left(),[0,500,0],'the paying lot ended: nothing is owed again');
  await c.sale(id(5003),1);
  assert.deepEqual(await c.left(),[200,500,0],'a fresh lot is hers whole');
  await c.redeem(id(7002),gift,200,c.recipient());
  assert.deepEqual(await c.left(),[0,700,0]);
 }finally{await c.db.close()}
});

test('a confirmation of an offer whose product or name changed since she reviewed it takes nothing (NC355-122)', async()=>{
 const c=await shop('sgr');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.sale(id(5001),3);
  const product=await c.reward(902,'product',250,{product:id(4),quantity:2});
  const seen=await c.revision(product);
  await c.raw("update public.marketer_rewards set product_id=$2,name='جائزة أخرى' where id=$1",[product,id(1)]);
  await assert.rejects(c.call('sup','select supervisor_club_redeem($1,$2,$3,$4::jsonb)',[id(7001),product,250,JSON.stringify({expected_revision:seen,...c.recipient()})]),
   /تغيّر العرض/,'the offer she reviewed is gone: she is asked to review it again');
  assert.equal(await c.count('select count(*) n from naturecare_private.marketer_reward_claims where leader_auth_id is not null'),0,'no claim');
  assert.equal(await c.count('select count(*) n from stock_reservations where club_claim_id is not null'),0,'no piece held');
  assert.deepEqual(await c.left(),[600,0,0],'and every point is hers');
 }finally{await c.db.close()}
});

test('a confirmation that names no revision is refused (NC355-122)', async()=>{
 const c=await shop('sgn');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.sale(id(5001),3);
  const product=await c.reward(902,'product',250,{product:id(4),quantity:2});
  await assert.rejects(c.call('sup','select supervisor_club_redeem($1,$2,$3,$4::jsonb)',[id(7002),product,250,JSON.stringify(c.recipient())]),
   /تغيّر العرض/,'without the revision she reviewed there is no confirmation');
  assert.equal(await c.count('select quantity n from public.marketer_rewards where id=$1',[product]),2,'the stock is untouched');
  assert.deepEqual(await c.left(),[600,0,0]);
 }finally{await c.db.close()}
});

test('once she confirms the changed offer, she gets the product it now names (NC355-122)', async()=>{
 const c=await shop('sgc');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.sale(id(5001),3);
  const product=await c.reward(902,'product',250,{product:id(4),quantity:2});
  const seen=await c.revision(product);
  await c.raw("update public.marketer_rewards set product_id=$2,name='جائزة أخرى' where id=$1",[product,id(1)]);
  assert.notEqual(await c.revision(product),seen,'a new product or name is a new revision');
  await c.redeem(id(7003),product,250,c.recipient());
  const [f]=await c.raw('select product_id from naturecare_private.marketer_reward_fulfilment where claim_id=$1',[id(7003)]);
  assert.equal(f.product_id,id(1),'the offer she confirmed is the one she gets');
 }finally{await c.db.close()}
});

test('when her last active team stops, she cannot redeem and her balance and requests are kept (NC355-123)', async()=>{
 const c=await shop('sga');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.sale(id(5001),3);
  const cash=await c.reward(901,'cash',100,{cash:1000,quantity:9});
  await c.redeem(id(7001),cash,100);
  await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
  assert.notEqual((await c.call('sup','select supervisor_session()')).state,'active','her only team is inactive');
  const before=await c.balance('sup');
  await assert.rejects(c.redeem(id(7002),cash,100),/فريق فعّال/,'no new request without an active team');
  assert.equal(await c.balance('sup'),before,'and nothing reaches her balance');
  const p=await c.points();
  assert.equal(p.redeem,false,'the screen is told redemption is closed for her now');
  assert.deepEqual([Number(p.available),Number(p.used),p.claims.map(x=>x.id)],[500,100,[id(7001)]],'her balance and her requests are kept');
 }finally{await c.db.close()}
});

test('a recipient number written in Arabic digits is stored as the same number, for a gift and a product (NC355-124)', async()=>{
 const c=await shop('sgp');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.sale(id(5001),3);
  const gift=await c.reward(903,'gift',100,{quantity:9}),product=await c.reward(902,'product',100,{product:id(4),quantity:9});
  const phones=['٠٩١١٠٠٠٠٨١','۰۹۱۱۰۰۰۰۸۱','09١١٠٠٠۰81'];
  for(const [i,phone] of phones.entries())await c.redeem(id(7001+i),gift,100,{...c.recipient(),phone});
  await c.redeem(id(7009),product,100,{...c.recipient(),phone:'٠٩١١٠٠٠٠٨١'});
  const rows=await c.raw("select f.phone from naturecare_private.marketer_reward_fulfilment f join naturecare_private.marketer_reward_claims c on c.id=f.claim_id where c.leader_auth_id is not null order by f.phone");
  assert.deepEqual(rows.map(r=>r.phone),Array(4).fill('0911000081'),'stored in Latin digits, for the gift and the product alike');
 }finally{await c.db.close()}
});

test('a return of the lot that paid a debt moves the debt to her next live points (NC355-121)', async()=>{
 const c=await shop('sgx');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  const o1=await c.sale(id(5001),3);
  const big=await c.reward(904,'gift',500,{quantity:9});
  await c.redeem(id(7001),big,500,c.recipient());
  await c.give(o1,1,id(901));
  const o2=await c.sale(id(5002),1);
  assert.deepEqual(await c.left(),[100,500,0]);
  await c.give(o2,1,id(902));
  assert.deepEqual(await c.left(),[0,500,100],'the paying sale came back whole: 100 owed again');
  await c.sale(id(5003),2);
  assert.deepEqual(await c.left(),[300,500,0],'paid by the next sale');
 }finally{await c.db.close()}
});

test('points a refusal gives back pay a debt at once, before they can end unused (NC355-121)', async()=>{
 const c=await shop('sgz');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  const o1=await c.sale(id(5001),1);
  const gift=await c.reward(903,'gift',200,{quantity:9}),cash=await c.reward(901,'cash',200,{cash:1000,quantity:9});
  await c.redeem(id(7001),gift,200,c.recipient());
  const o2=await c.sale(id(5002),1);
  await c.redeem(id(7002),cash,200);
  await c.give(o2,1,id(901));
  assert.deepEqual(await c.left(),[0,400,200],'the cash sale came back: 200 owed, nothing live to pay it');
  await c.call('admin','select admin_marketer_reward_decision($1,false,$2)',[id(7001),'نفد']);
  const p=await c.points();
  assert.deepEqual([Number(p.available),Number(p.used),Number(p.debt),Number(p.expiring)],[0,200,0,0],'the gift points came back and paid the debt at once');
  await c.raw("update naturecare_private.supervisor_point_terms set expires_at=now()-interval '1 day' where order_id=$1",[o1]);
  assert.deepEqual(await c.left(),[0,200,0],'their end changes nothing: nothing is owed');
  await c.sale(id(5003),1);
  assert.deepEqual(await c.left(),[200,200,0],'a fresh 200 is hers whole');
  await c.redeem(id(7003),gift,200,c.recipient());
 }finally{await c.db.close()}
});
