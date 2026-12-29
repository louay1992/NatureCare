// This is a result lookup, never a second submit. Exercise the actual RPC fingerprints and role checks.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('a seller can recover only her committed, matching packet without another hold or order',async t=>{
 const {c}=await shop(t);
 await c.raw('update commerce_settings set personal_orders_enabled=true');
 await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',100000,'Synthetic balance')",[id(9900),c.who('Sara').uid]);
 await c.call('admin','select admin_save_checkout_settings(true,1500,true)');
 await c.raw("update naturecare_private.tsa_settings set enabled=true,wallet='a8f3e2b1c9d04f5678901234abcdef01',last_ok=clock_timestamp() where id");
 const customer={name:'Adel',phone:'0933111111',address:'Mazza street 1'};
 const lookup=(role,packet,supervisor=role==='sup')=>c.call(role,'select seller_submission_result($1::jsonb,$2)',[JSON.stringify(packet),supervisor]);
 const effects=async()=> (await c.raw(`select (select count(*) from orders) orders, (select count(*) from order_items) items,
    (select count(*) from order_submissions) requests,(select count(*) from order_supply_claims) claims,
    (select count(*) from naturecare_private.ledger_entries) entries,
    (select sum(qty) from stock) stock, naturecare_private.ledger_balance($1) balance`,[c.who('Sara').uid]))[0];
 const [acl]=await c.raw("select has_function_privilege('anon','public.seller_submission_result(jsonb,boolean)','execute') guest");
 assert.equal(acl.guest,false);
 for(const [idx,mode] of ['wallet','prepaid','supervisor','standard'].entries()){
  const role=mode==='supervisor'?'sup':'Sara',wallet=mode==='wallet',standard=mode==='standard';
  const items=[{product_id:id(1),qty:1,...(wallet?{}:{profit:5})}];
  const options={delivery_mode:'street',payment_method:'shamcash_prepaid'};
  const place=wallet?c.teams.A:c.province;
  const args=[place,c.area,JSON.stringify(items),...(wallet||standard?[]:[JSON.stringify(options)])];
  const [quote,submit]=wallet?['personal_order_quote','personal_order_submit']:
    standard?['commerce_quote_order','commerce_submit_order']:
    mode==='supervisor'?['supervisor_quote_sale','supervisor_submit_sale']:['commerce_quote_order_v2','commerce_submit_order_v2'];
  const q=await c.call(role,`select ${quote}($1,$2,$3::jsonb${args.length===4?',$4::jsonb':''})`,args);
  const packet={p_request:id(9800+idx),p_revision:q.revision,p_customer:customer,p_area:c.area,p_items:items,
    ...(wallet?{p_team:place}:{p_province:place}),...(args.length===4?{p_options:options}:{})};
  const before=await effects();
  assert.equal(await lookup(role,packet),null);
  assert.deepEqual(await effects(),before,'no write on a miss');
  const oid=await c.call(role,`select ${submit}($1,$2,$3,$4,$5::jsonb,$6::jsonb${args.length===4?',$7::jsonb':''})`,
   [packet.p_request,q.revision,place,c.area,JSON.stringify(customer),...args.slice(2)]);
  const after=await effects();
  assert.equal(Number(after.orders)-Number(before.orders),1);
  assert.equal(Number(before.balance)-Number(after.balance),wallet?Number(q.total):0);
  assert.equal(await lookup(role,packet),oid,mode);
  assert.equal(await lookup(role,packet),oid);
  assert.equal(await lookup(role==='sup'?'Sara':'sup',packet),null,'no cross-account receipt');
  for(const diff of [{p_revision:'another'},{p_customer:{...customer,name:'Other'}},{p_items:[{...items[0],qty:2}]},
    {p_area:id(9400)},...(wallet?[{p_team:id(9401)}]:[{p_service:{payer:'regular'}},{p_options:{payment_method:'cash'}}])]){
   await assert.rejects(lookup(role,{...packet,...diff}),/مختلفة/);
  }
  assert.deepEqual(await effects(),after,'reading a receipt never resubmits');
 }
});
