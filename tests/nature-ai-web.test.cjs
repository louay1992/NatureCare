const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedAccount}=require('./database-fixture.cjs');
const {createNatureAiHandler}=require('../supabase/functions/nature-ai/handler.ts');
const {signMarket}=require('../supabase/functions/nature-ai/marketProof.ts');
const origin='https://dashboard.nature-care.net',sellerOrigin='https://web.nature-care.net';

test('web release | live membership without a public store, role plans, consent, stop and tenant isolation',async t=>{
  const c=await company('aiweb');
  t.after(()=>c.db.close());
  const owner=id(932),email='web-owner@example.test';
  await seedAccount(c.db,email,owner);
  await c.raw('insert into subscription_owners(user_id) values ($1)',[owner]);
  await c.marketer('seller',id(933),id(934),'بائعة','0900000791',c.teams.A,'sup');
  const scope={role:'marketer',platform:'web',appVersion:'1.9.3'};
  const supervisor={...scope,role:'supervisor'};
  const identify=async(token,selector)=>{
    if(token==='owner'||token==='weak'){
      await c.db.exec('reset role;set role authenticated');
      await c.one("select set_config('request.jwt.claims',$1,false)",[claims(email,owner,token==='weak'?{aal:'aal1'}:{})]);
      return c.one('select nature_ai_identity($1,$2)',[owner,selector]);
    }
    return c.call(token,'select nature_ai_identity($1,$2)',[c.who(token).uid,selector]);
  };
  const errors=[];
  let calls=0;
  const conversation={approved:account=>[c.who("seller").uid,c.who("sup").uid].includes(account),model:"test",pricing:{input:100000,output:200000,account:20000,daily:200000,monthly:1000000,total:10000000},
    authorized:seat=>seat.account===c.who("seller").uid && ["AE","FR"].includes(seat.country),respond:async()=>{calls++;return {cost:40,direction:{intent:"discover",keywords:"سيروم",pick:0,copy:""}}}};
  const keys=await crypto.subtle.generateKey("Ed25519",true,["sign","verify"]);
  const privateKey=Buffer.from(await crypto.subtle.exportKey("pkcs8",keys.privateKey)).toString("base64");
  const marketPublicKey=Buffer.from(await crypto.subtle.exportKey("spki",keys.publicKey)).toString("base64");
  const handler=createNatureAiHandler({enabled:true,webRelease:true,origin,sellerOrigin,conversation,marketPublicKey,
    seats:[],countries:[],identify,probe(){throw Error('external provider');},
    async rpc(name,args){
      assert.ok(['nature_ai_order_review','nature_ai_control','nature_ai_ledger','nature_ai_expand','nature_ai_followup'].includes(name));
      await c.db.exec('reset role;set role service_role');
      try{
        const params=name==="nature_ai_order_review"?[args.p_scope,args.p_data]:[args.p_action,args.p_scope,...(name==='nature_ai_ledger'?[args.p_operation_id]:[]),args.p_data];
        return await c.one('select '+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+')',params);
      }catch(e){errors.push(e.message);throw e;}
    }});
  async function send(token,action,selector,extra={},site=selector?sellerOrigin:origin,country="AE"){
    const raw=JSON.stringify({action,scope:selector,...extra});
    const headers={origin:site,authorization:'Bearer '+token,'content-type':'application/json'};
    if(country) headers["x-nature-ai-market"]=await signMarket(privateKey,country,token,raw)??"";
    const res=await handler(new Request(site,{method:'POST',headers,body:raw}));
    assert.deepEqual(errors,[]);
    return res.json();
  }
  assert.equal(await identify('seller',scope),null);
  await c.db.exec('reset role; select naturecare_private.launch_nature_ai_web()');
  const m=await send('seller','workspace',scope),s=await send('sup','workspace',supervisor);
  assert.equal(m.privateAccess,true);
  assert.equal(s.privateAccess,true);
  const approved=conversation.approved;
  for(const allow of [undefined,()=>false]){
    conversation.approved=allow;
    for(const [who,selector] of [['seller',scope],['sup',supervisor]]){
      const ctx={...selector,teamId:c.teams.A,storeId:c.who(who).uid};
      for(const [action,extra] of [['workspace',{}],['eligibility',{}],['desk',{}],['consent',{purpose:"assistant"}],['expand',{tool:"plans",params:{}}],['orderReview',{days:7}]]){
        const result=await send(who,action,action==='workspace'?selector:ctx,extra);
        assert.equal(result.ok,false,action);
        assert.equal(result.teamId,undefined);
      }
    }
  }
  conversation.approved=approved;
  assert.equal(m.plan,'zahra');assert.equal(s.plan,'warda');
  assert.equal(m.teamId,c.teams.A);assert.notEqual(m.storeId,s.storeId);
  assert.equal((await send('seller','workspace',supervisor)).ok,false);
  assert.equal((await send('seller','workspace',{...scope,teamId:c.teams.B})).ok,false);
  assert.equal((await send('seller','workspace',{...scope,platform:'android'})).ok,false);
  assert.equal((await send('seller','workspace',scope,{},origin)).ok,false);
  assert.equal((await send('seller','workspace',scope,{},'https://unknown.example')).ok,false);
  assert.equal((await send('weak','overview')).ok,false);
  assert.equal((await send('seller','overview')).ok,false);
  assert.equal((await send('owner','overview',undefined,{},sellerOrigin)).ok,false);
  const a={...scope,teamId:m.teamId,storeId:m.storeId},b={...supervisor,teamId:s.teamId,storeId:s.storeId};
  assert.equal((await send('seller','eligibility',{...a,storeId:s.storeId})).ok,false);
  assert.equal((await send('seller','overview',a)).ok,false);
  const review=(who,sel,days=30)=>send(who,'orderReview',sel,{days});
  assert.equal((await review("seller",a)).ok,false);
  const priority=(who,sel,action='settings',options={})=>
    c.call(who,'select nature_ai_initiative($1,$2,$3)',[sel,action,options]);
  for(const [who,sel,units] of [['seller',a,20],['sup',b,600]]){
    const eligibility=await send(who,'eligibility',sel);
    assert.equal(eligibility.sales,true);assert.equal(eligibility.consent,false);
    const operationId=crypto.randomUUID();
    const op={operationId,task:{skill:'sale.prepare',version:1,input:{draftId:operationId}}};
    assert.equal((await send(who,'run',sel,op)).code,'consent_required');
    assert.equal((await send(who,'consent',sel,{purpose:'assistant'})).consent,true);
    await assert.rejects(priority(who,sel),/consent_required/);
    assert.equal((await send(who,'consent',sel,{purpose:'reminder'})).reminder,true);
    assert.equal((await priority(who,sel)).revision,0);
    await priority(who,sel,'configure',{level:'balanced',night:true,revision:0});
    assert.equal((await priority(who,sel,'desk')).level,'balanced');
    await assert.rejects(priority(who,{...sel,platform:'android'}),/forbidden/);
    await assert.rejects(priority(who,{...sel,storeId:who==='seller'?s.storeId:m.storeId}),/forbidden/);
    await send(who,'revoke',sel,{purpose:'reminder'});
    await assert.rejects(priority(who,sel),/consent_required/);
    assert.equal((await send(who,'consent',sel,{purpose:'reminder'})).reminder,true);
    const message={operationId:crypto.randomUUID(),accept:"assisted-text-v1",question:{text:"شو عنا سيرومات؟",context:"start",previous:""}};
    assert.equal((await send(who,"conversation",sel,{...message,accept:false})).ok,false);
    assert.equal((await send(who,"eligibility",sel,{},sellerOrigin,null)).conversation,undefined);
    assert.equal((await send(who,"conversation",sel,message,sellerOrigin,null)).code,"market_blocked");
    assert.equal((await send(who,"conversation",sel,message,sellerOrigin,"SY")).code,"market_blocked");
    const result=await send(who,"conversation",sel,message);
    if(who==="seller"){
      assert.equal(result.direction?.keywords,"سيروم");
      assert.equal((await send(who,"conversation",sel,message,sellerOrigin,"FR")).local,true);
      assert.equal((await send(who,"eligibility",sel,{},sellerOrigin,"FR")).conversation,true);
    }else assert.equal(result.ok,false);
    assert.equal(calls,1);
    assert.equal((await send(who,"balance",sel)).remaining,units);
    assert.equal((await send(who,'balance',sel)).allowance,units);
    assert.equal((await send(who,'run',sel,op)).state,'succeeded');
    assert.equal((await send(who,'run',sel,op)).replayed,true);
    assert.equal((await send(who,'balance',sel)).remaining,units-2);
    assert.equal((await send(who,'desk',sel)).ok,true);
    assert.equal((await send(who,'expand',sel,{tool:'plans',params:{}})).ok,true);
    assert.equal((await send(who,'expand',sel,{tool:'billing',params:{}})).ok,false);
    assert.deepEqual(await c.call(who,'select nature_ai_orders($1)',[sel]),[]);
    assert.equal((await send(who,'run',sel,{operationId,task:{skill:'lab.simulate',version:1,input:{caseId:1}}})).ok,false);
  }
  assert.equal((await review('seller',b)).ok,false);
  assert.equal((await review('seller',a,60)).code,'invalid_period');
  assert.equal((await send('seller','orderReview',a,{days:7},sellerOrigin,null)).ok,false);
  await assert.rejects(c.call('seller','select nature_ai_order_review($1,$2)',[a,{}]),/permission denied/);
  // A previous permission cannot reopen the assistant after removal.
  conversation.approved=()=>false;
  assert.equal((await send("seller","eligibility",a)).ok,false);
  assert.equal((await send("seller","workspace",scope)).ok,false);
  assert.equal((await send("seller","desk",a)).ok,false);
  assert.equal((await review("seller",a)).ok,false);
  assert.equal((await send("seller","export",a)).ok,true);
  conversation.approved=approved;
  const mine=await c.sell('seller',id(987));
  const {report}=await review('seller',a);
  assert.equal(report.total,1);
  assert.equal(report.counts.delivered,1);
  assert.equal(report.highlights[0].id,mine);
  assert.doesNotMatch(JSON.stringify(report),/Adel|Mazza|0933111111|address|customer/);
  assert.equal((await review('sup',b)).ok,false);
  conversation.authorized=()=>true;
  assert.equal((await review('sup',b)).report.total,0);
  await assert.rejects(priority('seller',b),/forbidden/);
  assert.equal((await send('seller','expand',a,{tool:'team',params:{period:7}})).ok,false);
  const admin=await send('owner','overview');
  assert.equal(admin.webRelease,true);assert.equal(admin.config.enabled,true);
  const revision=admin.config.revision;
  assert.equal((await send('owner','configure',undefined,{revision,patch:{roles:['supervisor']}})).ok,true);
  assert.equal((await send('owner','configure',undefined,{revision,patch:{roles:['marketer']}})).ok,false);
  assert.equal((await send('seller','eligibility',a)).sales,false);
  assert.equal((await send('sup','eligibility',b)).sales,true);
  await assert.rejects(c.call('seller','select nature_ai_orders($1)',[a]),/forbidden/);
  await assert.rejects(priority('seller',a),/forbidden/);
  assert.equal((await review('seller',a)).ok,false);
  assert.equal((await priority('sup',b)).revision,0);
  assert.equal((await send('owner','stop',undefined,{revision:revision+1})).ok,true);
  assert.equal((await send('sup','eligibility',b)).sales,false);
  assert.equal((await send('sup','revoke',b,{purpose:'assistant'})).consent,false);
  assert.equal((await send('owner','configure',undefined,{revision:revision+2,patch:{roles:['marketer','supervisor']}})).ok,true);
  await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.seller]);
  assert.equal((await send('seller','eligibility',a)).ok,false);
  await c.db.exec('reset role;set role authenticated');
  await assert.rejects(c.one('select naturecare_private.launch_nature_ai_web()'),/permission denied/);
});
