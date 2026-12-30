/* The last moment of an order under real concurrent transactions (owner's acceptance request of 22 December 2026,
   section 2), for the marketer, the supervisor, a balance order and the customer's store together: the same request sent
   twice at once, two buyers for the last piece and for the last piece of a limited offer, and a price or an offer that
   changes while a send is waiting. Runs the real functions on the real migration chain.
   Destructive only to an explicitly supplied EMPTY disposable database:
     bash scripts/ci/postgres-17.sh order_reconfirm node tests/order-reconfirm-concurrency.cjs */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims,userId}=require('./database-fixture.cjs');
const {shop,id}=require('./customer-fixture.cjs');

const key=n=>'00000000-0000-4000-8000-00000000f'+String(n).padStart(3,'0');
const buyer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
const contact=JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'});
const wrap=client=>({exec:async q=>{await client.query(q);},query:(q,a)=>client.query(q,a),close:async()=>{}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const conns=Array.from({length:10},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,admin,...sellers]=conns;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  await Promise.all([admin,...sellers].map(x=>x.connect()));
  for(const x of conns)await x.query("set statement_timeout='20s';set lock_timeout='15s'");
  const s=await shop({after:()=>{}},wrap(main)),{c}=s;
  const ahmad=await s.customer('0944300001','أحمد');
  await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
  await c.raw('update commerce_settings set personal_orders_enabled=true,availability_gate=true');
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',100000,'Synthetic balance')",[id(9900),c.who('Sara').uid]);
  await main.query('reset role');

  const accounts={admin:c.who('admin'),cap1:c.who('cap1'),Sara:c.who('Sara'),sup:c.who('sup'),ahmad:{email:ahmad,uid:userId(ahmad)}};
  // One committed call as one account on one connection, as PostgREST runs it.
  const call=async(client,who,sql,args,beforeCommit)=>{
   const a=accounts[who];
   await client.query('begin');
   try{
    await client.query("select set_config('request.jwt.claims',$1,true)",[claims(a.email,a.uid)]);
    await client.query('set local role authenticated');
    const value=Object.values((await client.query(sql,args)).rows[0])[0];
    if(beforeCommit)await beforeCommit();
    await client.query('commit');return value;
   }catch(e){await client.query('rollback');throw e;}
  };
  const one=JSON.stringify([{product_id:id(1),qty:1,profit:5}]),options=JSON.stringify({delivery_mode:'street',payment_method:'cash'});
  const channels={
   marketer:{who:'Sara',quote:x=>call(x,'Sara','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,one]),
    submit:(x,n,q)=>call(x,'Sara','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key(n),q.revision,c.province,c.area,buyer,one])},
   marketer_v2:{who:'Sara',quote:x=>call(x,'Sara','select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,one,options]),
    submit:(x,n,q)=>call(x,'Sara','select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key(n),q.revision,c.province,c.area,buyer,one,options])},
   supervisor:{who:'sup',quote:x=>call(x,'sup','select supervisor_quote_sale($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,one,options]),
    submit:(x,n,q)=>call(x,'sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)',[key(n),q.revision,c.province,c.area,buyer,one,options])},
   wallet:{who:'Sara',quote:x=>call(x,'Sara','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify([{product_id:id(1),qty:1}])]),
    submit:(x,n,q)=>call(x,'Sara','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key(n),q.revision,c.teams.A,c.area,buyer,JSON.stringify([{product_id:id(1),qty:1}])])},
   customer:{who:'ahmad',quote:x=>call(x,'ahmad','select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,c.province,c.area,one,'{}']),
    submit:async(x,n,q)=>{
     const r=await call(x,'ahmad','select customer_submit_order($1,$2,$3::jsonb)',[key(n),q.quote.id,contact]);
     if(r.status!=='ok')throw Error(r.status+(r.reason?' '+r.reason:''));return r.order.id;}},
  };
  const names=Object.keys(channels);
  const raw=async(q,a)=>(await main.query(q,a)).rows;
  const orders=async()=>Number((await raw('select count(*) n from orders'))[0].n);
  const balance=async()=>Number((await raw('select naturecare_private.ledger_balance($1) n',[accounts.Sara.uid]))[0].n);
  const notRace=e=>assert.ok(!['40P01','57014','55P03','25P02'].includes(e.code),`no deadlock or timeout: ${e.code} ${e.message}`);
  let n=0;

  // 1. The same request four times at once, in every channel: one order, one hold, and every answer is that order.
  for(const name of names){
   const channel=channels[name],q=await channel.quote(sellers[0]),before=await orders(),held=await balance();
   n++;const mine=n;
   const ids=await Promise.all(sellers.slice(0,4).map(x=>channel.submit(x,mine,q)));
   assert.equal(new Set(ids).size,1,`${name}: one order id`);
   assert.equal(await orders(),before+1,`${name}: one order`);
   assert.equal(held-await balance(),name==='wallet'?Number(q.total):0,`${name}: the balance is held once`);
   assert.equal(Number((await raw('select count(*) n from order_items where order_id=$1',[ids[0]]))[0].n),1);
  }
  console.log(`1. the same request four times at once: one order each in ${names.length} channels, the balance held once`);

  // 2. Every channel wants the last piece at once: one order, and the others are told so.
  for(let round=0;round<4;round++){
   // Exactly one piece is left for new orders, after what the earlier rounds promised.
   await raw('update stock set qty=qty+1-naturecare_private.warehouse_net(warehouse_id,product_id) where product_id=$1',[id(1)]);
   const quotes=[];for(const [i,name] of names.entries())quotes.push(await channels[name].quote(sellers[i]));
   const before=await orders(),base=n;n+=names.length;
   const results=await Promise.allSettled(names.map((name,i)=>channels[name].submit(sellers[i],base+1+i,quotes[i])));
   const lost=results.filter(r=>r.status==='rejected').map(r=>r.reason);lost.forEach(notRace);
   assert.equal(results.length-lost.length,1,`round ${round}: one buyer gets the last piece: ${lost.map(e=>e.message).join(' | ')}`);
   assert.equal(await orders(),before+1);
  }
  await raw('update stock set qty=5000 where product_id=$1',[id(1)]);
  console.log('2. five buyers for the last piece, four rounds: one order each round, no deadlock');

  // 3. The last piece of a limited offer: sold once at the offer's price; every other buyer has to confirm a new price.
  for(let round=0;round<4;round++){
   await raw('update product_offers set active=false');
   await raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,channels,total_limit)
    values(gen_random_uuid(),'Last piece','discount','products',array[$1::uuid],'percent',20,1,true,now()-interval '1 hour',array['customer','personal'],1)`,[id(1)]);
   const three=['marketer','supervisor','customer'],quotes=[];
   for(const [i,name] of three.entries())quotes.push(await channels[name].quote(sellers[i]));
   const before=await orders(),base=n;n+=three.length;
   const results=await Promise.allSettled(three.map((name,i)=>channels[name].submit(sellers[i],base+1+i,quotes[i])));
   const lost=results.filter(r=>r.status==='rejected').map(r=>r.reason);lost.forEach(notRace);
   assert.equal(lost.length,2,`round ${round}: ${lost.map(e=>e.message).join(' | ')}`);
   for(const e of lost)assert.match(e.message,/تغيّر السعر|changed/);
   assert.equal(await orders(),before+1);
   const sold=(await raw(`select count(*) n from order_items i join product_offers f on f.id::text=i.offer->>'id' where f.active and f.total_limit=1`))[0].n;
   assert.equal(Number(sold),1,'the offer sold one piece');
  }
  await raw('update product_offers set active=false');
  console.log('3. three buyers for the last piece of a limited offer, four rounds: sold once, the others asked to confirm');

  // 4. The administration saves a new price in an open transaction holding the commerce lock, as the console does: every
  //    send waits for it, then is refused, whichever channel it came from; a fresh quote goes through.
  {
   const quotes=[];for(const [i,name] of names.entries())quotes.push(await channels[name].quote(sellers[i]));
   const before=await orders(),base=n;n+=names.length;
   await admin.query('begin');await admin.query('select pg_advisory_xact_lock(61371,1)');
   await admin.query('update products set price=price+10 where id=$1',[id(1)]);
   const sends=names.map((name,i)=>channels[name].submit(sellers[i],base+1+i,quotes[i]).then(()=>null,e=>e));
   await sleep(300);await admin.query('commit');
   for(const [i,e] of (await Promise.all(sends)).entries()){assert.ok(e,names[i]+': refused');notRace(e);assert.match(e.message,/تغيّر السعر|changed/);}
   assert.equal(await orders(),before,'nothing was saved at the old price');
   for(const [i,name] of names.entries())assert.ok(await channels[name].submit(sellers[i],base+1+i,await channels[name].quote(sellers[i])));
   assert.equal(await orders(),before+names.length);
  }
  console.log('4. a price saved while five sends wait: all refused, then confirmed at the new price under the same requests');

  // 5. An offer cancelled while the sends wait behind another order: read after the lock, never the price before it.
  {
   await raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,channels)
    values(gen_random_uuid(),'Cancelled','discount','products',array[$1::uuid],'percent',20,1,true,now()-interval '1 hour',array['customer','personal'])`,[id(1)]);
   const quotes=[];for(const [i,name] of names.entries())quotes.push(await channels[name].quote(sellers[i]));
   const before=await orders(),base=n;n+=names.length;
   await admin.query('begin');await admin.query('select pg_advisory_xact_lock(61371,1)');
   const sends=names.map((name,i)=>channels[name].submit(sellers[i],base+1+i,quotes[i]).then(()=>null,e=>e));
   await sleep(300);
   await raw("update product_offers set active=false where title='Cancelled'");
   await admin.query('commit');
   for(const [i,e] of (await Promise.all(sends)).entries()){assert.ok(e,names[i]+': refused');notRace(e);assert.match(e.message,/تغيّر السعر|changed/);}
   assert.equal(await orders(),before);
  }
  console.log('5. an offer cancelled while five sends wait: all refused at the old price');

  // 6. An offer whose time runs out while the sends wait: a request that reached the server before the end keeps the price
  //    she confirmed (the order's own time is before the end too); one that reaches it after the end is refused.
  {
   const quotes=[];
   await raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,ends_at,channels)
    values(gen_random_uuid(),'Last seconds','discount','products',array[$1::uuid],'percent',20,1,true,now()-interval '1 hour',clock_timestamp()+interval '4 seconds',array['customer','personal'])`,[id(1)]);
   for(const [i,name] of names.entries())quotes.push(await channels[name].quote(sellers[i]));
   const before=await orders(),base=n;n+=names.length*2;
   await admin.query('begin');await admin.query('select pg_advisory_xact_lock(61371,1)');
   const sends=names.map((name,i)=>channels[name].submit(sellers[i],base+1+i,quotes[i]));
   await sleep(200);
   await raw("select pg_sleep(greatest(0,extract(epoch from ends_at-clock_timestamp()))+0.3) from product_offers where title='Last seconds'");
   await admin.query('commit');
   const ids=await Promise.all(sends);
   assert.equal(await orders(),before+names.length);
   for(const [i,name] of names.entries())assert.equal(Number((await raw('select total from orders where id=$1',[ids[i]]))[0].total),Number(quotes[i].total),name);
   assert.equal(Number((await raw("select count(*) n from orders o,product_offers f where f.title='Last seconds' and o.id=any($1::uuid[]) and o.created_at<f.ends_at",[ids]))[0].n),names.length);
   for(const [i,name] of names.entries())await assert.rejects(channels[name].submit(sellers[i],base+1+names.length+i,quotes[i]),/تغيّر السعر|changed/,name);
   assert.equal(await orders(),before+names.length);
  }
  console.log('6. an offer that runs out: kept for a request that arrived before its end, refused for one after it');

  // 7. The customer asks about a send whose answer was lost (20261223231000) while that send may still be running: the
  //    answer waits for it, and closing against it leaves one order or none, never an order of a closed attempt.
  {
   const ask=(x,request,close)=>call(x,'ahmad','select customer_order_answer($1,$2)',[key(request),close]);
   const send=(x,request,q)=>call(x,'ahmad','select customer_submit_order($1,$2,$3::jsonb)',[key(request),q.quote.id,contact]);
   for(const close of [false,true]){
    const q=await channels.customer.quote(sellers[0]),before=await orders();n++;const mine=n;
    await admin.query('begin');await admin.query('select pg_advisory_xact_lock(61371,1)');
    const going=send(sellers[0],mine,q);await sleep(200);
    let answered=false;const asked=ask(sellers[1],mine,close).then(r=>(answered=true,r));
    await sleep(300);assert.equal(answered,false,'no answer while the send is still running');
    await admin.query('commit');
    const [placed,answer]=await Promise.all([going,asked]);
    assert.equal(placed.status,'ok');assert.deepEqual(answer,{status:'placed',order:placed.order});
    assert.equal(await orders(),before+1);
   }
   const seen={closed:0,placed:0};
   for(let round=0;round<40;round++){
    const q=await channels.customer.quote(sellers[0]),before=await orders();n++;const mine=n,first=round%2;
    const calls=[()=>send(sellers[1],mine,q),()=>ask(sellers[2],mine,true)];
    const [a,b]=await Promise.all([calls[first](),calls[1-first]()]),[sent,closed]=first?[b,a]:[a,b];
    seen[closed.status]++;
    assert.equal(sent.status,closed.status==='closed'?'conflict':'ok',`round ${round}`);
    assert.equal(await orders(),before+(closed.status==='closed'?0:1),`round ${round}`);
    // Each round is another day: one customer closes twenty attempts a day at most.
    await raw("update customer_order_submissions set created_at=created_at-interval '1 day' where fingerprint=''::bytea");
   }
   // Eighteen closed today, then five closings at once: two of them are the last of the day.
   for(let i=0;i<18;i++)assert.equal((await ask(sellers[0],++n,true)).status,'closed');
   const last=await Promise.allSettled(sellers.slice(0,5).map(x=>ask(x,++n,true)));
   assert.equal(last.filter(r=>r.status==='fulfilled').length,2);
   for(const r of last)if(r.status==='rejected')assert.match(r.reason.message,/TOO_MANY/);
   console.log(`7. a lost answer asked for while its send runs: the answer waits for it; forty closings against a send: ${seen.closed} closed without an order, ${seen.placed} gave the order back`);
  }

  // 8. Hold the first RPC's actual write open. PostgreSQL must identify that session as
  //    the blocker of the second RPC before we let the first commit.
  {
   const [writer,reader]=sellers;
   async function overlap(who,first,second=first){
    let pending,finished=false;
    const answer=await call(writer,who,...first,async()=>{
     pending=Promise.allSettled([call(reader,who,...second)]).then(([r])=>{finished=true;return r;});
     const deadline=Date.now()+5000;
     while(!(await raw('select $1::int=any(pg_blocking_pids($2::int)) blocked',[writer.processID,reader.processID]))[0].blocked){
      assert.ok(!finished && Date.now()<deadline,second[0]+' did not wait for the uncommitted writer');
      await sleep(10);
     }
    });
    return [answer,await pending];
   }
   const q=await channels.wallet.quote(writer),before=await orders(),funds=await balance();
   const packet={p_request:key(++n),p_revision:q.revision,p_team:c.teams.A,p_area:c.area,
    p_customer:JSON.parse(buyer),p_items:[{product_id:id(1),qty:1}]};
   const [oid,lookup]=await overlap('Sara',
    ['select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[packet.p_request,q.revision,c.teams.A,c.area,buyer,JSON.stringify(packet.p_items)]],
    ['select seller_submission_result($1::jsonb,false)',[JSON.stringify(packet)]]);
   assert.deepEqual(lookup,{status:'fulfilled',value:oid});
   assert.equal(await orders(),before+1);
   assert.equal(funds-await balance(),Number(q.total));
   assert.equal((await raw("select count(*)::int n from naturecare_private.ledger_entries where order_id=$1 and kind='personal_order_hold'",[oid]))[0].n,1);

   const adjustment=key(++n),start=await balance();
   const reward=amount=>["select earnings_admin_adjust($1,$2,'reward',$3,'Synthetic reward')",[adjustment,accounts.Sara.uid,amount]];
   const [,changed]=await overlap('admin',reward(17),reward(23));
   assert.equal(changed.status,'rejected');
   assert.match(changed.reason.message,/مختلفة/);
   assert.equal(await balance()-start,17);
   assert.equal((await raw('select count(*)::int n from naturecare_private.ledger_entries where ref_id=$1',[adjustment]))[0].n,1);

   await c.sell('Sara',key(++n));await main.query('reset role');
   const preview=await call(writer,'cap1','select captain_round_preview()'),request=key(++n);
   assert.ok(preview.last_seq>0);
   const [closed,repeated]=await overlap('cap1',['select captain_close_round($1,$2)',[request,preview.last_seq]]);
   assert.deepEqual(repeated,{status:'fulfilled',value:closed});
   assert.equal((await raw('select count(*)::int n from naturecare_private.captain_rounds where request_id=$1',[request]))[0].n,1);
   assert.equal((await raw("select count(*)::int n from notifications where kind='round_closed'"))[0].n,1);
   assert.equal((await call(writer,'cap1','select captain_round_preview()')).last_seq,preview.last_seq);

   // The administration approves his payment after the closing began and before its turn came: he reads the new sum first, and no
   // statement holds that cash without its payment.
   const paid=key(++n);await call(writer,'cap1',"select captain_payment_request_submit($1,'transfer','cash',$2,$3)",[paid,1,'Handed to the office']);
   const shown=await call(writer,'cap1','select captain_round_preview()'),late=key(++n),kept=(await raw('select count(*)::int n from naturecare_private.captain_rounds'))[0].n;
   await admin.query('begin');await admin.query("select pg_advisory_xact_lock(hashtextextended('captain-close-round:'||$1,0))",[late]);
   const closing=Promise.allSettled([call(reader,'cap1','select captain_close_round($1,$2)',[late,shown.last_seq])]);
   while(!(await raw('select $1::int=any(pg_blocking_pids($2::int)) blocked',[admin.processID,reader.processID]))[0].blocked)await sleep(10);
   await call(writer,'admin','select admin_decide_captain_payment_request($1,true)',[paid]);
   await admin.query('commit');
   const [answer]=await closing;
   assert.equal(answer.status,'rejected');assert.equal(JSON.parse(answer.reason.detail).code,'round_changed');
   assert.equal((await raw('select count(*)::int n from naturecare_private.captain_rounds'))[0].n,kept);
   console.log('8. one wallet hold, one admin adjustment and one round closure under overlapping RPCs, and none over an approval');
  }
 }finally{await Promise.allSettled(conns.map(x=>x.end()));}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1);});
