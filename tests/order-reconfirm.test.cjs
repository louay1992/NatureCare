// What the server verifies inside the transaction that saves an order (owner's acceptance request of 22 December 2026,
// section 2), for every way an order is sent: the marketer (with and without a delivery choice), the supervisor's own
// sale, an order paid from the balance, and the customer's store. Between the quote she reviewed and her confirmation
// one thing changes; the order must not be saved on the old terms, nothing may be half written, and a fresh quote
// confirmed under the very same request id must go through at the new terms.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const buyer={name:'Adel',phone:'0933111111',address:'Mazza street 1'};
const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};
const key=n=>'00000000-0000-4000-8000-00000000e'+String(n).padStart(3,'0');
const hours=n=>new Date(Date.now()+n*3600000).toISOString();

/** The shop with a customer linked to Sara's store, a balance for Sara, and one way to quote and submit per channel. */
async function world(t){
 const s=await shop(t),{c}=s;
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 await c.raw('update commerce_settings set personal_orders_enabled=true');
 await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',100000,'Synthetic balance')",[id(9900),c.who('Sara').uid]);
 const lines=(qty,profit)=>JSON.stringify([{product_id:id(1),qty,...(profit==null?{}:{profit})}]);
 const seller=(role,quoteSql,submitSql,options)=>({
  quote:(qty=2)=>c.call(role,quoteSql,[c.province,c.area,lines(qty,5),...(options?[options]:[])]),
  submit:(n,q,qty=2)=>c.call(role,submitSql,[key(n),q.revision,c.province,c.area,JSON.stringify(buyer),lines(qty,5),...(options?[options]:[])]),
  total:q=>Number(q.total)});
 const channels={
  marketer:seller('Sara','select commerce_quote_order($1,$2,$3::jsonb)','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)'),
  marketer_v2:seller('Sara','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)','select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
   JSON.stringify({delivery_mode:'street',payment_method:'cash'})),
  supervisor:seller('sup','select supervisor_quote_sale($1,$2,$3::jsonb,$4::jsonb)','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',
   JSON.stringify({delivery_mode:'street',payment_method:'cash'})),
  wallet:{
   quote:(qty=2)=>c.call('Sara','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,lines(qty)]),
   submit:(n,q,qty=2)=>c.call('Sara','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key(n),q.revision,c.teams.A,c.area,JSON.stringify(buyer),lines(qty)]),
   total:q=>Number(q.total)},
  customer:{
   quote:async(qty=2)=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,c.province,c.area,lines(qty),'{}']),
   // The customer's function answers a refusal instead of raising it; here both read as a refusal.
   submit:async(n,q)=>{
    const r=await s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[key(n),q.quote.id,JSON.stringify(contact)]);
    if(r.status!=='ok')throw Object.assign(Error(r.status),{reply:r});
    return r.order.id;},
   total:q=>Number(q.total)},
 };
 /** Everything an order writes: a refusal leaves every count where it was. */
 const written=async()=>(await c.raw(`select (select count(*) from orders)::int orders,(select count(*) from order_items)::int items,
  (select count(*) from order_submissions)::int submissions,(select count(*) from customer_order_submissions)::int customer_submissions,
  (select count(*) from order_supply_claims)::int claims,(select count(*) from naturecare_private.personal_orders)::int wallet,
  naturecare_private.ledger_balance('${c.who('Sara').uid}')::float8 balance`))[0];
 const total=async oid=>Number((await c.raw('select total from orders where id=$1',[oid]))[0].total);
 return {...s,ahmad,channels,written,total};
}
const discount=(c,extra={})=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الورد',description:'',kind:'discount',scope:'products',
 product_ids:[id(1)],discount_type:'percent',discount_value:20,starts_at:hours(-24),ends_at:hours(24),active:true,...extra})]);

// Each change lands between the review and the confirmation; `before` runs before the review (an offer that later ends).
const reprices={
 'the price rose':{change:c=>c.raw('update products set price=price+10 where id=$1',[id(1)])},
 'the price fell':{change:c=>c.raw('update products set price=price-10 where id=$1',[id(1)])},
 'an offer started':{change:c=>discount(c)},
 'an offer ended by its time':{before:c=>discount(c),change:c=>c.raw("update product_offers set ends_at=now()-interval '1 second'")},
 'an offer was cancelled':{before:c=>discount(c),change:c=>c.raw('update product_offers set active=false')},
 'the delivery fee changed':{change:c=>c.raw('update delivery_areas set delivery_fee=9 where id=$1',[c.area])},
 // Her own sale carries no team margin, so a margin change is not a change of the supervisor's price.
 'the team margin changed':{change:c=>c.raw('update sales_teams set default_margin=12 where id=$1',[c.teams.A]),not:['supervisor']},
};
for(const [what,{before,change,not=[]}] of Object.entries(reprices))test(`reconfirm | ${what} after the review: no order on the old terms, and the new terms go through under the same request`,async t=>{
 const {c,channels,written,total}=await world(t);
 await before?.(c);
 const reviewed={};
 for(const name of Object.keys(channels))reviewed[name]=await channels[name].quote();
 await change(c);
 let n=100;
 for(const [name,channel] of Object.entries(channels)){
  n++;
  if(not.includes(name)){assert.equal(channel.total(await channel.quote()),channel.total(reviewed[name]),`${name}: her price did not move`);continue;}
  const held=await written();
  await assert.rejects(channel.submit(n,reviewed[name]),name==='customer'?/^Error: changed$/:/تغيّر السعر/,name);
  assert.deepEqual(await written(),held,`${name}: the refusal wrote nothing`);
  const fresh=await channel.quote();
  assert.notEqual(channel.total(fresh),channel.total(reviewed[name]),`${name}: the new quote names the new price`);
  const oid=await channel.submit(n,fresh);
  assert.equal(await total(oid),channel.total(fresh),`${name}: the order is saved at the price she confirmed`);
 }
});

// Terms no quote can offer any more: the send is refused, nothing is written, and once they are back the same review
// may be confirmed again.
const refusals={
 'the product was hidden':{change:c=>c.raw('update products set app_published=false where id=$1',[id(1)]),back:c=>c.raw('update products set app_published=true where id=$1',[id(1)])},
 'its category was closed':{change:c=>c.raw('update product_categories set active=false'),back:c=>c.raw('update product_categories set active=true')},
 'the area stopped being served':{change:c=>c.raw('update delivery_areas set active=false where id=$1',[c.area]),back:c=>c.raw('update delivery_areas set active=true where id=$1',[c.area])},
 'the per-order limit fell below her quantity':{change:c=>c.raw('update products set max_order_qty=1 where id=$1',[id(1)]),back:c=>c.raw('update products set max_order_qty=null where id=$1',[id(1)])},
 'the profit ceiling fell below her profit':{change:c=>c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":null,"rate":1}]' where revision=1`),back:c=>c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":null,"rate":20}]' where revision=1`),not:['wallet']},
 'the stock ran out':{before:c=>c.raw('update commerce_settings set availability_gate=true'),change:c=>c.raw('update stock set qty=1 where product_id=$1',[id(1)]),
  back:c=>c.raw('update stock set qty=2000 where product_id=$1',[id(1)])},
};
for(const [what,{before,change,back,not=[]}] of Object.entries(refusals))test(`reconfirm | ${what} after the review: refused with nothing written, and possible again once it is back`,async t=>{
 const {c,channels,written}=await world(t);
 await before?.(c);
 const reviewed={};
 for(const name of Object.keys(channels))reviewed[name]=await channels[name].quote();
 const held=await written();
 await change(c);
 let n=200;
 for(const [name,channel] of Object.entries(channels)){
  n++;if(not.includes(name))continue;
  await assert.rejects(channel.submit(n,reviewed[name]),undefined,name);
  assert.deepEqual(await written(),held,`${name}: the refusal wrote nothing`);
 }
 await back(c);
 n=200;
 for(const [name,channel] of Object.entries(channels)){n++;assert.ok(await channel.submit(n,await channel.quote()),name);}
});

/** Express in the shop's area (fee doubled, a captain on shift) and one way to review and send per seller and payer: the
 *  terms she reviewed are the area's policy and the price together, and her app sends the amount she confirmed. */
async function express(t){
 const s=await world(t),{c}=s,options=JSON.stringify({delivery_mode:'street',payment_method:'cash'});
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await c.raw('insert into naturecare_private.express_policy(area,enabled,factor,capacity) values($1,true,2,20)',[c.area]);
 await c.raw("insert into naturecare_private.express_shift values($1,array[$2::uuid],now()+interval '8 hours')",[id(2),c.area]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:10}]),channels={};
 for(const [name,role,payer] of [['marketer regular','Sara','regular'],['marketer customer','Sara','customer'],['marketer profit','Sara','profit'],
  ['supervisor regular','sup','regular'],['supervisor customer','sup','customer'],['supervisor profit','sup','profit']]){
  const own=role==='sup';
  channels[name]={payer,
   review:async()=>{
    const policy=(await c.call(role,'select express_areas()',[]))[c.area];
    const q=await c.call(role,own?'select supervisor_quote_sale($1,$2,$3::jsonb,$4::jsonb)':'select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,items,options]);
    const extra=payer==='regular'||!policy?0:Math.ceil(Number(q.delivery_fee)*(policy.factor-1));
    return {q,policy,extra,total:Number(q.total)+(payer==='customer'?extra:0)};},
   submit:(n,r)=>c.call(role,'select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9::jsonb)',[key(n),r.q.revision,c.province,c.area,JSON.stringify(buyer),items,
    JSON.stringify({payer,updated:r.policy.updated,method:'seller',total:r.total,extra:r.extra}),own,options])};
 }
 const written=async()=>({...await s.written(),contracts:(await c.raw('select count(*)::int n from naturecare_private.express_contract'))[0].n});
 return {...s,channels,written};
}
// Each change lands after the review; `kept` payers are those whose reviewed terms still stand.
const policies={
 'the Express factor changed':{change:c=>c.raw('update naturecare_private.express_policy set factor=3,updated=clock_timestamp()'),reason:/تغيّرت خيارات المنطقة/},
 'the policy was saved again unchanged':{change:c=>c.raw('update naturecare_private.express_policy set updated=clock_timestamp()'),reason:/تغيّرت خيارات المنطقة/,same:true},
 'the price of the product rose':{change:c=>c.raw('update products set price=price+10 where id=$1',[id(1)]),reason:/تغيّر السعر/},
 'the delivery fee changed':{change:c=>c.raw('update delivery_areas set delivery_fee=9 where id=$1',[c.area]),reason:/تغيّر السعر/},
};
for(const [what,{change,reason,same}] of Object.entries(policies))test(`reconfirm | Express, ${what} after the review: refused with nothing written, whoever pays it, and the fresh terms go through under the same request`,async t=>{
 const {c,channels,written,total}=await express(t),reviewed={};
 for(const name of Object.keys(channels))reviewed[name]=await channels[name].review();
 await change(c);
 let n=800;
 for(const [name,channel] of Object.entries(channels)){
  n++;const held=await written(),was=reviewed[name];
  await assert.rejects(channel.submit(n,was),reason,name);
  assert.deepEqual(await written(),held,`${name}: the refusal wrote nothing`);
  const now=await channel.review();
  if(same)assert.deepEqual([now.total,now.extra],[was.total,was.extra],`${name}: the same amounts`);
  else if(channel.payer!=='regular'||what!=='the Express factor changed')assert.notDeepEqual([now.total,now.extra],[was.total,was.extra],`${name}: the review names the new amounts`);
  // The price alone read again is not enough: the area's terms are part of what she confirms.
  if(/خيارات/.test(reason.source))await assert.rejects(channel.submit(n,{...now,policy:was.policy}),reason,`${name}: still refused with the old policy`);
  const oid=await channel.submit(n,now);
  assert.equal(await total(oid),now.total,`${name}: saved at the amount she confirmed`);
  const [x]=await c.raw('select payer,extra::float8 extra from naturecare_private.express_contract where id=$1',[oid]);
  assert.deepEqual(x,{payer:channel.payer,extra:now.extra},name);
  assert.equal(await channel.submit(n,now),oid,`${name}: a send repeated is the same order`);
 }
});

test('reconfirm | Express switched off, its captain gone or the area out of it after the review: refused, and the regular way stays open',async t=>{
 const {c,channels,written,total}=await express(t),names=Object.keys(channels),options=JSON.stringify({delivery_mode:'street',payment_method:'cash'});
 const reviewed={};for(const name of names)reviewed[name]=await channels[name].review();
 const held=await written(),refused=async(from,list,reason)=>{
  for(const [i,name] of list.entries())await assert.rejects(channels[name].submit(from+i,reviewed[name]),reason,name);
  assert.deepEqual(await written(),held);
 };
 const fast=names.filter(n=>channels[n].payer!=='regular');
 // No captain on shift: the policy itself did not move, so only the fast sends are refused.
 await c.raw('delete from naturecare_private.express_shift where captain=$1',[id(2)]);
 await refused(841,fast,/لا يوجد كابتن جاهز/);
 assert.equal((await channels['marketer customer'].review()).policy.available,false,'her next read says so');
 // Switched off: every send of the old terms is refused; the fresh read is not available, and regular goes through.
 await c.raw('update naturecare_private.express_policy set enabled=false,updated=clock_timestamp()');
 await refused(851,names,/تغيّرت خيارات المنطقة/);
 for(const name of fast)await assert.rejects(channels[name].submit(861,await channels[name].review()),/غير متاح لهذا الطلب/,name);
 for(const [i,name] of names.filter(n=>!fast.includes(n)).entries())assert.ok(await channels[name].submit(871+i,await channels[name].review()),name);
 // The area out of it altogether: no policy to read, and the order goes the way it did before Express.
 const later=await written();
 await c.raw('delete from naturecare_private.express_policy where area=$1',[c.area]);
 for(const [i,name] of names.entries())await assert.rejects(channels[name].submit(881+i,reviewed[name]),/تغيّرت خيارات المنطقة/,name);
 assert.deepEqual(await written(),later);
 assert.equal((await channels['marketer regular'].review()).policy,undefined);
 const plain=await c.call('Sara','select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key(891),reviewed['marketer regular'].q.revision,c.province,c.area,
  JSON.stringify(buyer),JSON.stringify([{product_id:id(1),qty:2,profit:10}]),options]);
 assert.equal(await total(plain),reviewed['marketer regular'].total);
});

test('reconfirm | the right to sell ends after the review: no order for a marketer whose membership or team stopped',async t=>{
 const {c,channels,written}=await world(t);
 const names=['marketer','marketer_v2','customer'];
 const reviewed={};
 for(const name of names)reviewed[name]=await channels[name].quote();
 const held=await written();
 await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Sara]);
 for(const [i,name] of names.entries())await assert.rejects(channels[name].submit(301+i,reviewed[name]),undefined,name+' suspended');
 assert.deepEqual(await written(),held);
 await c.raw("update marketer_memberships set status='approved' where id=$1",[c.members.Sara]);
 await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
 for(const [i,name] of names.entries())await assert.rejects(channels[name].submit(311+i,reviewed[name]),undefined,name+' team stopped');
 await assert.rejects(channels.supervisor.submit(320,{revision:'none'}),undefined,'supervisor without an active team');
 assert.deepEqual(await written(),held);
});

test('reconfirm | a send whose answer was lost returns the same order in every channel, whatever changed since',async t=>{
 const {c,channels,written}=await world(t);
 let n=400;
 for(const [name,channel] of Object.entries(channels)){
  n++;
  const q=await channel.quote(),first=await channel.submit(n,q),after=await written();
  await c.raw('update products set price=price+1 where id=$1',[id(1)]);
  await c.raw('update products set app_published=false where id=$1',[id(1)]);
  assert.equal(await channel.submit(n,q),first,`${name}: the same order`);
  assert.deepEqual(await written(),after,`${name}: nothing written twice`);
  await c.raw('update products set app_published=true where id=$1',[id(1)]);
 }
});

test('reconfirm | a limited offer: the last piece is sold once, and the next buyer is asked to confirm the regular price',async t=>{
 const {c,channels,written,total}=await world(t);
 await discount(c,{total_limit:1});
 const names=['marketer','supervisor','customer'];
 const reviewed={};
 for(const name of names)reviewed[name]=await channels[name].quote(1);
 const sold=await channels.marketer.submit(501,reviewed.marketer,1);
 assert.equal(await total(sold),channels.marketer.total(reviewed.marketer));
 const held=await written();
 for(const [i,name] of ['supervisor','customer'].entries()){
  await assert.rejects(channels[name].submit(502+i,reviewed[name],1),name==='customer'?/changed/:/تغيّر السعر/,name);
  assert.deepEqual(await written(),held,name);
  assert.ok(channels[name].total(await channels[name].quote(1))>channels[name].total(reviewed[name]),`${name}: the offer is gone from her new quote`);
 }
});

test('reconfirm | accounts stay apart: a request id, a quote and a revision mean nothing in another account',async t=>{
 const {c,channels,customer,call,codes,ahmad}=await world(t);
 await c.marketer('Rana',id(21),id(121),'Rana','0900000802',c.teams.B,'supB');
 const q=await channels.marketer.quote();
 const mine=await channels.marketer.submit(601,q);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:5}]);
 const hers=await c.call('Rana','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,items]);
 const send=revision=>c.call('Rana','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key(601),revision,c.province,c.area,JSON.stringify(buyer),items]);
 // Another marketer's revision is of another team's terms; her own quote under the same id is her own order.
 if(q.revision!==hers.revision)await assert.rejects(send(q.revision),/تغيّر السعر/);
 const other=await send(hers.revision);
 assert.notEqual(other,mine,'the same request id in two accounts is two orders');
 assert.deepEqual((await c.raw('select membership_id from orders where id=any($1::uuid[]) order by membership_id=$2 desc',[[mine,other],c.members.Sara])).map(o=>o.membership_id),
  [c.members.Sara,c.members.Rana]);
 // A customer's quote belongs to her alone.
 const reem=await customer('0944300002','ريم');
 await call(reem,'select customer_link($1,false)',[codes.sara]);
 const ahmads=await channels.customer.quote();
 await assert.rejects(call(reem,'select customer_submit_order($1,$2,$3::jsonb)',[key(602),ahmads.quote.id,JSON.stringify(contact)]),/QUOTE/);
 // The wallet of another marketer cannot be spent on a team she is not in.
 await assert.rejects(c.call('Rana','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify([{product_id:id(1),qty:1}])]));
 assert.ok(ahmad);
});

test('reconfirm | what a refusal and a new quote may say: no cost, administration price or team margin to any seller or customer',async t=>{
 const {c,channels}=await world(t);
 for(const [name,channel] of Object.entries(channels)){
  const text=JSON.stringify(await channel.quote());
  for(const secret of ['admin_price','supervisor_margin','"cost"','supervisor_auth_id'])assert.ok(!text.includes(secret),`${name}: ${secret}`);
  if(name==='customer')for(const secret of ['"profit"','profit_cap'])assert.ok(!text.includes(secret),`${name}: ${secret}`);
 }
 const {customer}=channels,q=await customer.quote();
 await c.raw('update products set price=price+10 where id=$1',[id(1)]);
 const refusal=await customer.submit(701,q).catch(e=>e.reply);
 assert.equal(refusal.status,'changed');
 for(const secret of ['admin_price','supervisor_margin','cost','profit','supervisor_auth_id'])assert.ok(!JSON.stringify(refusal).includes(secret),secret);
});
