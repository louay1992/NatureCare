const test = require("node:test");
const assert = require("node:assert/strict");
const {PGlite} = require("@electric-sql/pglite");
const {bootstrap,id} = require("./database-fixture.cjs");
const {seedTelecom} = require("./telecom-ledger-fixture.cjs");
const {handler,catalog,transferReference} = require("../supabase/functions/telecom-worker/handler.js");

const product = {id:100000680,available:true,name:"MTN",product_type:"amount",price:"0.006988158411",
  qty_values:{min:"10",max:"5000"},params:["رقم الخط"]};
const key = "e".repeat(64);
const tick = () => new Request("https://local.invalid",{method:"POST",headers:{"x-telecom-key":key}});
const settings = {TELECOM_WORKER_SECRET:key,TELECOM_SEND_ENABLED:"1",MAHATAPLUS_API_TOKEN:"fixture"};
test("the catalog contains only verified product mappings, schemas and ranges",()=>{
  assert.deepEqual(Object.keys(catalog([product,{...product,id:100000679},
    {...product,id:100000683,params:["رقم سيريتل كاش"]},{...product,id:100000684,params:["رقم MTN كاش"]}])),
    ["syriatel","mtn","syriatel_cash","mtn_cash"]);
  for(const p of [{available:false},{params:["email"]},{price:null},{id:1},{qty_values:null},{product_type:"package"}])
    assert.deepEqual(catalog([{...product,...p}]),{});
  assert.deepEqual(catalog([product,product]),{});
});

test("private tick, stale prices, timeouts and authoritative reconciliation across the actual SQL chain",async t=>{
  const db = new PGlite({postgresqlconf:"shared_buffers=4MB"});
  t.after(()=>db.close());
  await bootstrap(db);
  const {one,as,reset,provider,reserve} = await seedTelecom(db,{live:true});
  const sql = s=>db.exec(s);
  await as("marketer");
  assert.deepEqual((await one("select telecom_home()")).tariffs,[]);
  await assert.rejects(()=>reserve());
  await assert.rejects(()=>one("select telecom_claim()"),/permission denied/);
  await reset();
  await db.query("insert into naturecare_private.telecom_connectors(provider_id,alias,live) values($1,'PRIMARY',true)",[provider]);
  await db.query("insert into naturecare_private.telecom_contracts values($1,'mtn',1000,105000,1000,$2,'MTN',now()+interval '2 hours')",[provider,product.price]);
  const rpc = (name,args)=>one('select public.'+name+'('+Object.keys(args).map((k,i)=>k+'=> $'+(i+1)).join(',')+')',
    Object.values(args).map(a=>a && typeof a==="object"?JSON.stringify(a):a));
  let sent = 0, checked=0, list=[product], orderId;
  const run = handler({env:k=>settings[k],rpc,request:async (url,opts)=>{
    assert.equal(url.origin,"https://api.mahataplus.com");
    assert.equal(opts.headers["api-token"],"fixture");
    assert.equal(opts.redirect,"error");
    if(url.pathname.endsWith("/products")) return Response.json(list);
    if(url.pathname.endsWith("/newOrder/100000680/params")){
      sent++;
      assert.equal(url.searchParams.get("qty"),"1000");
      assert.equal(url.searchParams.get("playerId"),"0999000111");
      orderId=url.searchParams.get("order_uuid");
      throw new Error("connection lost");
    }
    assert.equal(url.pathname,"/client/api/check");
    assert.equal(url.searchParams.get("uuid"),"1");
    assert.equal(url.searchParams.get("orders"),"["+orderId+"]");
    checked++;
    return Response.json({status:"OK",data:[{status:"accept",quantity:1000,price:"6.988158411",
      data:{playerId:checked===1?"0999000222":"0999000111"},product_name:"MTN",
      order_id:"ID_105",replay_api:{transaction_id:"TX_777"}}]});
  }});
  assert.equal((await run(new Request("https://local.invalid",{method:"POST"}))).status,403);
  const cycle = async ()=>{
    await sql("reset role; set role service_role");
    assert.equal((await run(tick())).status,204);
    await reset();
  };
  await cycle();
  await as("marketer");
  assert.equal((await one("select telecom_home()")).tariffs.length,1);
  await reserve();
  list=[{...product,price:"0.03"}];
  await cycle();
  assert.equal(sent,0);
  assert.equal(await one("select status from naturecare_private.telecom_transfers"),"reject");
  await sql("update naturecare_private.telecom_connectors set checked_at=null");
  list=[product];
  await cycle();
  await as("marketer");
  await reserve(id(900));
  await cycle();
  assert.equal(sent,1);
  const retry = async ()=>{
    await sql("update naturecare_private.telecom_dispatch set next_at=now() where next_at is not null");
    await cycle();
  };
  await retry();
  assert.equal(await one("select last_event from naturecare_private.telecom_dispatch where started_at is not null"),"mismatch");
  await retry();
  await retry();
  assert.equal(sent,1);
  assert.equal(checked,2);
  assert.equal(await one("select transfer_ref from naturecare_private.telecom_transfers where status='accept'"),"TX_777");
  assert.equal(Number(await one("select sum(amount) from naturecare_private.telecom_provider_entries")),105000);
  await as("marketer");
  assert.equal((await one("select telecom_home()")).available,90000);
});

test("disabled sending never creates an order, but outstanding payments still reconcile",async()=>{
  const job = {id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY"};
  const events=[];
  let sent=false, calls=0;
  const run=handler({env:k=>k==="TELECOM_SEND_ENABLED"?undefined:settings[k],rpc:async(name,args)=>{
    if(name==="telecom_channels")return [];
    if(name==="telecom_claim")return [{...job,sent}];
    if(name==="telecom_complete")events.push(args);
    if(name==="telecom_begin_send")throw Error("unexpected dispatch");
  },request:async url=>{
    calls++;
    assert.equal(url.pathname,"/client/api/check");
    return Response.json({status:"OK",data:[{status:"reject",order_id:"ID_17",quantity:"1000",price:"6.988158411",
      data:{playerId:job.phone},product_name:job.name,replay_api:"sensitive provider message"}]});
  }});
  assert.equal((await run(tick())).status,204);
  assert.equal(calls,0);
  assert.equal(events[0].p_event,"unsent");
  sent=true;
  await run(tick());
  assert.equal(calls,1);
  assert.equal(events[1].p_event,"reject");
  assert.equal(events[1].p_ref,null);
});

test("a receipt is provisional, errors without definitive refusal never release a hold",async()=>{
  const job = {id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY",sent:false};
  for(const [body,expected] of [
    [{status:"OK",data:{order_id:"A17",data:{playerId:job.phone},status:"accept"}},"wait"],
    [{status:"ERROR",code:107},"reject"],[{status:"ERROR",code:500},"uncertain"],
    [{status:"ERROR",code:111},"uncertain"],[{status:"OK",data:{order_id:job.phone}},"uncertain"]
  ]){
    let event, marked=false;
    const run=handler({env:k=>settings[k],rpc:async (name,args)=>{
      if(name==="telecom_channels")return [];
      if(name==="telecom_claim")return [job];
      if(name==="telecom_complete")event=args.p_event;
      if(name==="telecom_begin_send")return marked=true;
    },request:async url=>{
      if(url.pathname.endsWith("/products"))return Response.json([product]);
      assert.ok(marked);
      return Response.json(body);
    }});
    assert.equal((await run(tick())).status,204);
    assert.equal(event,expected);
  }
});

test("provider transfer numbers stay exact without leaking telephone or text",()=>{
  const ref = value=>transferReference(value,"0999000111");
  assert.equal(ref(["00001234"]),"00001234");
  assert.equal(ref("رقم العملية: 001234"),"001234");
  assert.equal(ref({transaction_id:"TX-00014"}),"TX-00014");
  for(const payload of [null, [], ["1234567","4321654"], "رمز 1234567", "123456", "0999000111",
    "+963999000111", {transfer_id:"T-0999000111"}, "error", 123456789123456789])
    assert.equal(ref(payload),null);
});
