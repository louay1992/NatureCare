// Redeeming «نقاطي» for club rewards in «مشرفة NatureCare» (owner's decision, 13 December 2026: she may redeem her
// points). The same rewards, costs, stock, delivery and admin decisions as a marketer's, from points that stay outside
// the club lots: what she redeems is recorded against her own sales, a cancelled request gives it back, and a return
// after redeeming leaves a debt her next points pay first. On the real migration chain (PGlite).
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
  await c.raw(`insert into public.marketer_rewards(id,name,kind,points,cash,product_id,quantity,active,voucher_kind,voucher_value,voucher_terms)
   values($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10)`,[id(n),'جائزة '+n,kind,points,extra.cash??0,extra.product??null,extra.quantity??5,
   extra.voucher_kind??null,extra.voucher_value??null,extra.voucher_terms??{}]);
  return id(n);
 };
 c.revision=async(reward)=>(await c.points()).rewards.find(r=>r.id===reward)?.revision;
 c.redeem=async(claim,reward,points,recipient={})=>c.call('sup','select supervisor_club_redeem($1,$2,$3,$4::jsonb)',
  [claim,reward,points,JSON.stringify({expected_revision:await c.revision(reward),...recipient})]);
 c.recipient=()=>({name:'هدى',phone:'0911000081',address:'Mazza, building 4',province_id:c.province,area_id:c.area});
 return c;
}

test('she redeems cash, a product and a gift by the club rules, from her own points only, and the admin sees her requests', async()=>{
 const c=await shop('spr');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  const lot=await c.sell('m1',id(5050),1);
  await c.sale(id(5001),3);
  const cash=await c.reward(901,'cash',250,{cash:5000}),product=await c.reward(902,'product',300,{product:id(4),quantity:2}),
   gift=await c.reward(903,'gift',100),voucher=await c.reward(904,'voucher',10,{voucher_kind:'invoice_percent',voucher_value:10,voucher_terms:{version:1,channels:['customer'],valid_days:30,max_invoice:1000}});
  const p=await c.points();
  assert.equal(p.redeem,true,'her account may redeem');
  assert.deepEqual(p.rewards.map(r=>[r.id,r.eligible]),[[cash,true],[product,true],[gift,true],[voucher,false]],'the club rewards in the order the admin set, store vouchers marked not for her');
  assert.ok(p.rewards.every(r=>!('company_cost' in r)),'never the company cost');
  const before=await c.balance('sup');
  const lookup=(user,price=250)=>c.call(user,'select supervisor_redemption_result($1,$2,$3,$4)',[id(7001),cash,price,{}]);
  assert.equal(await lookup('sup'),null);
  assert.equal(await c.balance('sup'),before);
  assert.equal(await c.count('select count(*) n from naturecare_private.marketer_reward_claims where id=$1',[id(7001)]),0);
  await c.redeem(id(7001),cash,250);
  assert.equal((await lookup('sup')).claims[0].id,id(7001));
  assert.equal(await lookup('supB'),null);
  await assert.rejects(lookup('m1'),{code:'42501'});
  await assert.rejects(lookup('sup',260),{code:'22023'});
  await c.redeem(id(7001),cash,250);
  assert.equal(await c.balance('sup')-before,5000,'the cash reaches her balance once, however often she retries');
  assert.deepEqual(await c.left(),[350,250,0]);
  await assert.rejects(c.redeem(id(7002),voucher,10),/القسيمة|غير متاحة/,'store vouchers are not for her account');
  await assert.rejects(c.redeem(id(7003),gift,99),/تغيّرت تكلفة العرض/,'the cost she saw is the cost');
  await c.redeem(id(7004),product,300,c.recipient());
  await c.redeem(id(7004),product,300,c.recipient());
  await assert.rejects(c.redeem(id(7004),product,301,c.recipient()),{code:'22023'});
  await assert.rejects(c.redeem(id(7004),product,300,{...c.recipient(),address:'تغيّرت الوجهة'}),{code:'22023'});
  assert.deepEqual(await c.left(),[50,550,0]);
  const owner=c.who('sup').uid;
  const receipt=(role,claims,who=owner)=>c.call(role,'select supervisor_redemption_results($1,$2)',[who,JSON.stringify(claims)]);
  const a={id:id(7001),reward:cash,cost:250,recipient:{}}, b={id:id(7004),reward:product,cost:300,recipient:c.recipient()};
  const checked=[a,{...a,cost:251},{...a,reward:product},{...b,recipient:{...b.recipient,phone:'000'}},
    {...b,recipient:{...b.recipient,area_id:'bad'}},{...a,id:id(7077)},{...a,id:'bad'},
    {...a,recipient:{expected_cash:'bad'}},b];
  const result=await receipt('sup',checked);
  assert.deepEqual(result.matched,[a.id,null,null,null,null,null,null,null,b.id]);
  assert.equal(result.owner,owner);
  assert.deepEqual(result.points,await c.points());
  assert.deepEqual(result.points.claims.map(x=>[x.id,x.cost,x.reward_id]),[[b.id,b.cost,b.reward],[a.id,a.cost,a.reward]]);
  const [{allowed}]=await c.raw("select has_function_privilege('anon','public.supervisor_redemption_results(uuid,jsonb)','EXECUTE') allowed");
  assert.equal(allowed,false);
  assert.deepEqual(await receipt('supB',[a,b],c.who('supB').uid),{owner:c.who('supB').uid,matched:[null,null],points:null});
  await assert.rejects(receipt('supB',[a]),{code:'42501'});
  await assert.rejects(receipt('m1',[a],c.who('m1').uid),{code:'42501'});
  await assert.rejects(receipt('sup',Array(101).fill(a)),{code:'22023'});
  assert.equal(await c.balance('sup')-before,5000);
  assert.deepEqual(await c.left(),[50,550,0]);
  const [f]=await c.raw('select stage,captain_id,recipient_name,product_id from naturecare_private.marketer_reward_fulfilment where claim_id=$1',[id(7004)]);
  assert.deepEqual([f.stage,f.captain_id,f.recipient_name,f.product_id],['with_captain',id(2),'هدى',id(4)],'the product goes to the captain of her area');
  assert.equal(await c.count('select qty n from stock_reservations where club_claim_id=$1',[id(7004)]),1,'and its piece is held');
  await assert.rejects(c.redeem(id(7005),gift,100,c.recipient()),/النقاط المتاحة لا تكفي/);
  const mine=(await c.points()).claims;
  assert.deepEqual(mine.map(x=>[x.id,x.state,x.stage]),[[id(7004),'pending','with_captain'],[id(7001),'fulfilled','fulfilled']],'her requests, newest first');
  const [held]=await c.raw('select revision from naturecare_private.marketer_reward_fulfilment where claim_id=$1',[id(7004)]);
  await c.call('cap1','select club_reward_action($1,$2,$3)',[id(7004),held.revision,'deliver']);
  assert.equal((await c.points()).claims[0].state,'fulfilled','the captain hands it over');
  assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and kind='club_reward'",[c.who('sup').uid]),3,
   'she hears of each request and of the hand-over');
  const admin=await c.call('admin','select admin_marketer_programme()');
  const hers=admin.claims.filter(x=>[id(7001),id(7004)].includes(x.id));
  assert.equal(hers.length,2,'the admin sees her requests with the others');
  assert.ok(hers.every(x=>/هدى المشرفة/.test(x.marketer)&&x.leader===true),'named as the supervisor');
  assert.equal(await c.count('select remaining n from naturecare_private.marketer_point_lots where order_id=$1',[lot]),200,'the marketer keeps every point');
  assert.equal(await c.count('select count(*) n from naturecare_private.marketer_point_uses'),0,'and no club lot was used');
  await assert.rejects(c.call('m1','select supervisor_club_redeem($1,$2,$3,$4::jsonb)',[id(7009),gift,100,'{}']),/غير مسموح/,'for a supervisor only');
 }finally{await c.db.close()}
});

test('a cancelled request gives her points back; a return after redeeming leaves a debt her next points pay first', async()=>{
 const c=await shop('sprd');
 try{
  await c.raw('update products set marketer_points=200 where id=$1',[id(1)]);
  const o=await c.sale(id(5001),3);
  const gift=await c.reward(903,'gift',500,{quantity:3});
  await c.redeem(id(7001),gift,500,c.recipient());
  assert.deepEqual(await c.left(),[100,500,0]);
  assert.equal(await c.count('select quantity n from public.marketer_rewards where id=$1',[gift]),2);
  await c.call('admin','select admin_marketer_reward_decision($1,false,$2)',[id(7001),'نفد التغليف']);
  assert.deepEqual(await c.left(),[600,0,0],'refused: every point back');
  assert.equal(await c.count('select quantity n from public.marketer_rewards where id=$1',[gift]),3,'and the piece back in stock');
  assert.equal((await c.points()).claims[0].state,'rejected');
  await c.redeem(id(7002),gift,500,c.recipient());
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[id(902),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
  assert.deepEqual(await c.left(),[0,500,100],'a piece of a redeemed sale came back: 100 owed');
  await c.sale(id(5002),1);
  assert.deepEqual(await c.left(),[100,500,0],'her next 200 paid the debt, once');
  await assert.rejects(c.redeem(id(7003),gift,500,c.recipient()),/النقاط المتاحة لا تكفي/);
 }finally{await c.db.close()}
});
