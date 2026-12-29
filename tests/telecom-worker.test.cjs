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
const settings = {TELECOM_WORKER_SECRET:key,TELECOM_SEND_ENABLED:"1",MAHATAPLUS_API_TOKEN:"fixture",MAHATAPLUS_API_TOKEN_TEST_ONE:"fixture"};
test("the catalog contains only verified product mappings, schemas and ranges",()=>{
  assert.deepEqual(Object.keys(catalog([product,{...product,id:100000679},
    {...product,id:100000683,params:["رقم سيريتل كاش"]},{...product,id:100000684,params:["رقم MTN كاش"]}])),
    ["syriatel","mtn","syriatel_cash","mtn_cash"]);
  for(const p of [{available:false},{params:["email"]},{price:null},{id:1},{qty_values:null},{qty_values:{min:null,max:5000}},{price:[product.price]},{qty_values:{min:10,max:"1e3"}},{product_type:"package"}])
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
  await db.query("insert into naturecare_private.telecom_connectors(provider_id,alias,live) values($1,'TEST_ONE',true)",[provider]);
  await db.query("insert into naturecare_private.telecom_contracts(provider_id,service,amount,cost,quantity,unit_price,product_name,valid_until) values($1,'mtn',1000,105000,1000,$2,'MTN',now()+interval '2 hours')",[provider,product.price]);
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

test("the emergency stop never creates an order, but outstanding payments still reconcile",async()=>{
  const job = {id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY"};
  const events=[];
  let sent=false, calls=0;
  const run=handler({env:k=>k==="TELECOM_SEND_ENABLED"?"0":settings[k],rpc:async(name,args)=>{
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

test("without the emergency stop the console switch decides: the database gate is asked before any order",async()=>{
  const job = {id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY",sent:false};
  const calls=[],reads=[];
  const run=handler({env:k=>k==="TELECOM_SEND_ENABLED"?undefined:settings[k],rpc:async name=>{
    calls.push(name);
    if(name==="telecom_channels")return [];
    if(name==="telecom_claim")return [job];
    if(name==="telecom_begin_send")return false;
  },request:async url=>{reads.push(url.pathname);return Response.json([product]);}});
  assert.equal((await run(tick())).status,204);
  assert.deepEqual(calls,["telecom_claim","telecom_catalog","telecom_begin_send","telecom_channels"]);
  assert.deepEqual(reads,["/client/api/products"]);
});
test("the dispatcher key may be kept in Vault alone, and only a well-formed key is ever checked",async()=>{
  const asked=[];
  const env=k=>k==="TELECOM_WORKER_SECRET"?undefined:settings[k];
  const run=handler({env,rpc:async(name,args)=>{
    if(name==="telecom_worker_key"){asked.push(args.p_key);return args.p_key===key;}
    if(name==="telecom_claim"||name==="telecom_channels")return [];
  }});
  const call=k=>run(new Request("https://local.invalid",{method:"POST",headers:{"x-telecom-key":k}}));
  assert.equal((await call(key)).status,204);
  assert.equal((await call("f".repeat(64))).status,403);
  for(const bad of [key.toUpperCase(),"short","g".repeat(64)])assert.equal((await call(bad)).status,403);
  assert.deepEqual(asked,[key,"f".repeat(64)]);
  const failing=handler({env,rpc:async()=>{throw Error("database unavailable");}});
  assert.equal((await failing(tick())).status,403);
  const local=[];
  const pinned=handler({env:k=>settings[k],rpc:async name=>{local.push(name);return [];}});
  assert.equal((await pinned(tick())).status,204);
  assert.equal(local.includes("telecom_worker_key"),false,"a configured Edge secret is checked locally");
  const vaultOnly=handler({env:k=>k==="TELECOM_WORKER_SECRET"?"a".repeat(64):settings[k],rpc:async(name,args)=>{
    if(name==="telecom_worker_key")return args.p_key===key;
    return [];
  }});
  assert.equal((await vaultOnly(tick())).status,204,"an older Edge copy does not block the Vault key");
  assert.equal((await vaultOnly(new Request("https://local.invalid",{method:"POST",headers:{"x-telecom-key":"b".repeat(64)}}))).status,403);
});
test("a receipt is provisional, errors without definitive refusal never release a hold",async()=>{
  const job = {id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY",sent:false};
  for(const [body,expected,mayStore=false] of [
    [{status:"OK",data:{order_id:"A17",data:{playerId:job.phone},status:"accept"}},"uncertain",true],
    ...[{order_uuid:id(18)},{product_id:100000679},{quantity:10}].map(change=>
      [{status:"OK",data:{order_id:"A17",data:{playerId:job.phone},...change}},"uncertain"]),
    [{status:"ERROR",code:107},"reject"],[{status:"ERROR",code:500},"uncertain"],
    [{status:"ERROR",code:111},"uncertain"],[{status:"OK",data:{order_id:job.phone}},"uncertain"]
  ]){
    let event, marked=false, stored=false;
    const run=handler({env:k=>settings[k],rpc:async (name,args)=>{
      if(name==="telecom_channels")return [];
      if(name==="telecom_claim")return [job];
      if(name==="telecom_complete")event=args.p_event;
      if(name==="telecom_begin_send")return marked=true;
      if(name==="telecom_record_order")return stored=true;
    },request:async url=>{
      if(url.pathname.endsWith("/products"))return Response.json([product]);
      if(url.pathname.endsWith("/check"))throw Error("status timed out");
      assert.ok(marked);
      return Response.json(body);
    }});
    assert.equal((await run(tick())).status,204);
    assert.equal(event,expected);
    assert.equal(stored,mayStore);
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

const ownerOrigin = "https://dashboard.nature-care.net";
const refresh = {action:"catalog",provider_id:id(701)};
const catalogRequest = (body=refresh,headers={},method="POST")=>new Request("https://local.invalid",{
  method,headers:{"content-type":"application/json",...headers},
  body:method==="POST"?JSON.stringify(body):undefined
});
const userHeaders = {authorization:"Bearer user",origin:ownerOrigin};
test("owner refresh uses a scoped alias, no worker secret, no claims, no orders and no cost disclosure",async()=>{
  const writes=[],targets=[],reads=[];
  const run=handler({env:k=>k==="MAHATAPLUS_API_TOKEN_VENDOR"?"vendor-key":undefined,
    catalogTarget:async(jwt,provider)=>{targets.push([jwt,provider]);return "VENDOR";},
    rpc:async(name,args)=>writes.push([name,args]),
    request:async(url,opts)=>{
      reads.push([url.href,opts.headers["api-token"]]);
      return Response.json([{...product,arbitrary:"private"}]);
    }});
  const options = await run(catalogRequest(null,{origin:ownerOrigin},"OPTIONS"));
  assert.equal(options.status,204);
  assert.equal(options.headers.get("access-control-allow-origin"),ownerOrigin);
  assert.equal(options.headers.get("access-control-allow-headers").includes("x-telecom-key"),false);
  const result = await run(catalogRequest(refresh,userHeaders));
  assert.equal(result.status,200);
  assert.equal(result.headers.get("access-control-allow-origin"),ownerOrigin);
  assert.deepEqual(await result.json(),{ok:true});
  assert.deepEqual(targets,[["user",refresh.provider_id]]);
  assert.deepEqual(reads,[["https://api.mahataplus.com/client/api/products","vendor-key"]]);
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],"telecom_catalog");
  const {p_alias,p_started,p_catalog}=writes[0][1];
  assert.equal(p_alias,"VENDOR");
  assert.equal(new Date(p_started).toISOString(),p_started);
  assert.deepEqual(p_catalog,{mtn:{name:"MTN",price:product.price,min:10,max:5000}});
});
test("bad origins, invalid payloads, mixed credentials and denied sessions cannot select a key or invoke the queue",async()=>{
  let attempts=0,calls=0;
  const run=handler({env:k=>settings[k],catalogTarget:async jwt=>{
    attempts++;
    if(jwt==="user")throw new Error("unavailable token");
    return "../PRIMARY";
  },rpc:async()=>calls++,request:async()=>calls++});
  for(const [body,headers] of [
    [refresh,{}],[refresh,{...userHeaders,origin:"https://web.nature-care.net"}],
    [refresh,{...userHeaders,"x-telecom-key":key}],[{...refresh,alias:"PRIMARY"},userHeaders],
    [{...refresh,provider_id:"x".repeat(1024)},userHeaders],[{...refresh,provider_id:1},userHeaders],
    [{action:"catalog_tick",nonce:id(22)},userHeaders],[{action:"send",provider_id:id(1)},userHeaders]
  ]) assert.ok([400,403].includes((await run(catalogRequest(body,headers))).status));
  assert.equal(attempts,0);
  for(const jwt of ["user","invalid"]){
    const response = await run(catalogRequest(refresh,{authorization:"Bearer "+jwt}));
    assert.equal(response.status,403);
    assert.deepEqual(await response.json(),{ok:false});
  }
  assert.equal(attempts,2);
  assert.equal(calls,0);
});
test("an unavailable supplier invalidates the cached listing without returning upstream errors",async()=>{
  const writes=[];
  const run=handler({env:k=>settings[k],catalogTarget:async()=>"PRIMARY",
    rpc:async(name,args)=>writes.push([name,args.p_catalog]),
    request:async()=>{throw Error("sensitive information");}});
  const response=await run(catalogRequest(refresh,userHeaders));
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{ok:false});
  assert.deepEqual(writes,[["telecom_catalog",{}]]);
});
test("nonce refresh is single-use and never reaches the queue regardless of send switch",async()=>{
  for(const enabled of [undefined,"1"]){
    const body={action:"catalog_tick",nonce:id(72)},calls=[],reads=[];
    let valid=true;
    const run=handler({env:k=>k==="TELECOM_SEND_ENABLED"?enabled:settings[k],
      rpc:async(name,args)=>{
        calls.push(name);
        if(name==="telecom_consume_tick" && args.p_nonce===body.nonce && valid){
          valid=false;
          return ["PRIMARY"];
        }
        return null;
      },
      request:async url=>{reads.push(url.pathname);return Response.json([product]);}});
    assert.equal((await run(catalogRequest({...body,nonce:"invalid"}))).status,403);
    assert.equal((await run(catalogRequest(body))).status,204);
    assert.equal((await run(catalogRequest(body))).status,403);
    assert.deepEqual(calls,["telecom_consume_tick","telecom_catalog","telecom_consume_tick"]);
    assert.deepEqual(reads,["/client/api/products"]);
  }
});

test("short carrier rejections require a verified order and never expose free text",()=>{
  const {check}=require("../supabase/functions/telecom-worker/handler.js");
  for(const [service,carrier,productId] of [["syriatel","Syriatel",100000679],["mtn","MTN",100000680],
    ["syriatel_bill","Syriatel",100000681],["mtn_bill","MTN",100000682]]){
    const bill=service.endsWith("_bill");
    const name=carrier+(bill?" لاحق الدفع · لاحق الدفع (فاتورة)":" · مسبق الدفع (وحدات)");
    const job={id:id(70),service,name,quantity:100,phone:"0999000111",order:"ORDER_1"};
    const row={status:"reject",product_name:carrier,order_id:job.order,quantity:"100",data:{playerId:job.phone},replay_api:["تعذّر شحن الرصيد"]};
    const run=(change={},j=job)=>check(j,{status:"OK",data:[{...row,...change}]});
    assert.deepEqual(run(),["reject",job.order,null]);
    assert.deepEqual(run({replay_api:"sensitive secret 0999000111"}),["reject",job.order,null]);
    assert.equal(run({replay_api:[bill?"الخط مسبق الدفع":"الرقم فاتورة"]})[0],"reject_line");
    assert.equal(run({},{...job,order:null})[0],"mismatch");
    for(const delta of [{status:"accept",price:123},{status:"wait"},{order_uuid:id(71)},{product_id:productId+2},
      {order_id:"ORDER_2"},{data:{playerId:"0999000112"}},{quantity:99},{product_name:"other"},{product_id:[productId]}])
      assert.equal(run(delta)[0],"mismatch");
    assert.equal(run({status:"accept",price:"1.07",product_name:name,product_id:productId})[0],"accept");
    if(bill){
      const p={...product,name,id:productId};
      assert.equal(catalog([p])[service].min,carrier==="MTN"?100:10);
      assert.deepEqual(catalog([{...p,name:carrier}]),{});
      assert.deepEqual(catalog([{...p,params:["محفظة"]}]),{});
    }
  }
});

test("prepaid confirmations match a bare carrier only with the original order and a transfer reference",()=>{
  const {check}=require("../supabase/functions/telecom-worker/handler.js");
  for(const [service,carrier,productId] of [["syriatel","Syriatel",100000679],["mtn","MTN",100000680]]){
    const job={id:id(705),service,name:carrier+" · مسبق الدفع (وحدات)",quantity:50,unit:"1.07",phone:"0999000111",order:"ORDER_1"};
    const row={status:"accept",product_name:carrier,order_id:job.order,quantity:"50",price:"53.50",
      data:{playerId:job.phone},replay_api:["000123456"]};
    const run=(delta={},j=job)=>check(j,{status:"OK",data:[{...row,...delta}]});
    assert.deepEqual(run(),["accept",job.order,"000123456","53.50",null]);
    assert.deepEqual(run({product_id:String(productId),order_uuid:job.id,quantity:50,currency:"SYP",
      replay_api:[{transaction_id:"EXT_42"}]}),["accept",job.order,"EXT_42","53.50","SYP"]);
    for(const delta of [{order_id:"OTHER"},{order_uuid:id(706)},{product_id:productId+2},{product_id:[productId]},
      {quantity:51},{data:{playerId:"0999000112"}},{price:0},{price:"-1"},{currency:"EUR"},
      {product_name:carrier==="MTN"?"Syriatel":"MTN"},{product_name:carrier+" لاحق الدفع"},
      ...[null,[],["1234567","7654321"],job.phone,"free text",{transfer_id:job.order}].map(replay_api=>({replay_api}))])
      assert.equal(run(delta)[0],"mismatch");
    for(const delta of [{order:null},{name:job.name+" "},{service:service+"_cash"},
      {service:service+"_bill",name:carrier+" لاحق الدفع · لاحق الدفع (فاتورة)"}])
      assert.equal(run({},{...job,...delta})[0],"mismatch");
  }
});

test("postpaid confirmations: exact qualified alias, stored order and reference, never a carrier alone",()=>{
  const {check}=require("../supabase/functions/telecom-worker/handler.js");
  for(const [service,carrier] of [["syriatel_bill","Syriatel"],["mtn_bill","MTN"]]){
    const label=carrier+" لاحق الدفع";
    const job={id:id(701),service,name:label+" · لاحق الدفع (فاتورة)",quantity:100,phone:"0999000111",order:"ORDER_1"};
    const row={status:"accept",product_name:label,order_id:job.order,quantity:100,data:{playerId:job.phone},price:"107.00",replay_api:"000123456"};
    const run=(delta={},j=job)=>check(j,{status:"OK",data:[{...row,...delta}]});
    assert.deepEqual(run(),["accept",job.order,"000123456","107.00",null]);
    assert.equal(run({status:"wait",replay_api:null})[0],"wait");
    for(const delta of [{order_uuid:id(703)},{product_id:100000679},{quantity:101},{data:{playerId:"0999000112"}},
      {order_id:"OTHER"},{product_name:carrier},{product_name:carrier+" مسبق الدفع"},{replay_api:null},
      {replay_api:job.phone},{product_name:(carrier==="MTN"?"Syriatel":"MTN")+" لاحق الدفع"}])
      assert.equal(run(delta)[0],"mismatch");
    assert.equal(run({},{...job,order:null})[0],"mismatch");
    assert.equal(run({},{...job,service:"mtn_cash"})[0],"mismatch");
  }
});

test("immediate status checks stop at confirmation and never repeat a submission",async()=>{
  const job={id:id(7),lease:id(8),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,name:"MTN",alias:"PRIMARY",sent:false};
  for(const terminal of ["accept","wait","mismatch","reject"]){
    const events=[], pauses=[];let checks=0,sends=0,recorded=false;
    const run=handler({env:k=>settings[k],pause:async ms=>pauses.push(ms),rpc:async (name,args)=>{
      if(name==="telecom_channels")return [];
      if(name==="telecom_claim")return [job];
      if(name==="telecom_begin_send")return true;
      if(name==="telecom_record_order")return recorded=args.p_order==="EXT123";
      if(name==="telecom_complete")events.push(args.p_event);
      if(name==="telecom_confirm_cost")events.push("accept");
    },request:async url=>{
      if(url.pathname.endsWith("/products"))return Response.json([product]);
      if(url.pathname.includes("/newOrder/")){
        sends++;
        return Response.json({status:"OK",data:{order_id:"EXT123",data:{playerId:job.phone},status:"accept"}});
      }
      assert.equal(url.pathname,"/client/api/check");
      assert.ok(recorded);
      assert.equal(url.searchParams.get("orders"),"["+job.id+"]");
      assert.equal(url.searchParams.get("uuid"),"1");
      checks++;
      return Response.json({status:"OK",data:[{order_id:terminal==="mismatch"?"BAD":"EXT123",product_name:"MTN",
        quantity:job.quantity,data:{playerId:job.phone},price:"7.01",status:checks===1?"wait":terminal}]});
    }});
    assert.equal((await run(tick())).status,204);
    assert.deepEqual(events,[terminal]);
    assert.equal(sends,1);
    assert.deepEqual(pauses,terminal==="wait"?[1000,2000]:terminal==="mismatch"?[]:[1000]);
  }
});

test("private profile can only return a sanitized no-store reading, never process a queue",async()=>{
 const {profile}=require("../supabase/functions/telecom-worker/handler.js");
 for(const body of [null,{}, {status:"ERROR",balance:1},{balance:"-1"},{balance:"9e3"},{balance:true},
    {balance:"1 000"},{balance:"0",currency:"EUR"},{balance:[]},{balance:null}])assert.equal(profile(body),null);
 assert.deepEqual(profile({balance:0}),{balance:"0",currency:null});
 const run=handler({env:k=>settings[k],rpc:async()=>assert.fail("no worker rpc"),request:async(url,options)=>{
   assert.equal(url.href,"https://api.mahataplus.com/client/api/profile");
   assert.equal(options.cache,"no-store");
   return Response.json({balance:"101.01",email:"private",currency:"SYP"});
 }});
 const call=headers=>run(new Request("https://local.invalid",{method:"POST",headers:{"x-telecom-profile-key":key,"x-telecom-alias":"PRIMARY",...headers}}));
 for(const extra of [{"x-telecom-key":key},{"x-telecom-profile-key":"bad"},{origin:"https://bad.invalid"}])
   assert.equal((await call(extra)).status,403);
 assert.equal((await call({"x-telecom-alias":"../"})).status,503);
 const r=await call({});
 assert.equal(r.headers.get("cache-control"),"no-store");
 assert.deepEqual(await r.json(),{balance:"101.01",currency:"SYP"});
});

test("insufficient supplier credit releases only a definitive refusal, then rechecks without replay",async()=>{
 const events=[];
 const run=handler({env:k=>settings[k],rpc:async(name,args)=>{
  if(name==="telecom_claim")return [{id:id(705),lease:id(706),alias:"PRIMARY",service:"mtn",quantity:100,phone:"0999000111",unit:product.price,name:"MTN"}];
  if(name==="telecom_channels")return [];
  if(name==="telecom_begin_send")return true;
  if(name==="telecom_complete")events.push(args.p_event);
  if(name==="telecom_recheck_funds")events.push(args.p_alias);
 },request:async url=>{
   if(url.pathname.endsWith("/products"))return Response.json([product]);
   events.push("order");return Response.json({status:"ERROR",code:100});
 }});
 assert.equal((await run(tick())).status,204);
 assert.deepEqual(events,["order","reject_unavailable","PRIMARY"]);
});

test('the hosted HTTP extension is used only from the private profile helper', () => {
  const fs = require('node:fs');
  const folder = require('node:path').resolve(__dirname, '../supabase/migrations');
  const sql = fs.readFileSync(folder + '/' + fs.readdirSync(folder).find(name => name.endsWith('_telecom_funds.sql')), 'utf8');
  assert.match(sql, /create extension if not exists http with schema extensions;/);
  assert.doesNotMatch(sql, /telecom_http|grant .* on .*extensions\./i);
  const body = sql.split('create function naturecare_private.telecom_profile(p_alias text)')[1].split('end $$;')[0];
  assert.match(body, /extensions\.http\(\('POST'/);
  assert.match(body, /::extensions\.http_request/);
  assert.match(body, /endpoint\|\|'\/functions\/v1\/telecom-worker'/);
  assert.match(sql, /revoke all on function [^;]*naturecare_private\.telecom_profile\(text\)[^;]*from public,anon,authenticated,service_role;/);
});

test("lost newOrder reply: pin a shortened status only with explicit UUID and service, then recheck independently",async()=>{
  const job={id:id(700),lease:id(701),service:"mtn",phone:"0999000111",quantity:1000,unit:product.price,
    name:"MTN · مسبق الدفع (وحدات)",alias:"PRIMARY",sent:true,order:null};
  const good={order_uuid:job.id,order_id:"ORDER_700",status:"accept",quantity:1000,product_id:product.id,price:"6.988158411",
    data:{playerId:job.phone},product_name:"MTN",replay_api:[{transaction_id:"TX_777"}]};
  let row=good;
  const events=[],paths=[];
  const run=handler({env:k=>settings[k],rpc:async(name,args)=>{
    if(name==="telecom_channels")return [];
    if(name==="telecom_claim")return [{...job}];
    events.push([name,args]);
  },request:async url=>{
    paths.push(url.pathname);
    assert.equal(url.searchParams.get("orders"),"["+job.id+"]");
    return Response.json({status:"OK",data:[row]});
  }});
  for(const patch of [{order_uuid:undefined},{order_uuid:id(701)},{product_id:undefined},{product_id:100000682},
      {data:{playerId:"0999000333"}},{quantity:999},{status:"reject"},{replay_api:null},{replay_api:[{transaction_id:good.order_id}]}]){
    row={...good,...patch};
    assert.equal((await run(tick())).status,204);
    const [name,result]=events.pop();
    assert.deepEqual([name,result.p_event,result.p_order],["telecom_complete","mismatch",null]);
    assert.equal(events.length,0);
  }
  row=good;
  assert.equal((await run(tick())).status,204);
  assert.deepEqual(events.splice(0),[["telecom_complete",{p_id:job.id,p_lease:job.lease,p_event:"wait",p_order:good.order_id,p_ref:null}]]);
  job.order=good.order_id;job.lease=id(702);
  assert.equal((await run(tick())).status,204);
  assert.deepEqual(events.map(([name])=>name),["telecom_confirm_cost","telecom_recheck_funds"]);
  assert.equal(events[0][1].p_order,job.order);
  assert.equal(paths.every(path=>path==="/client/api/check"),true);
});
