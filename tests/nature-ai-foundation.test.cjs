const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');
const { claims, seedAccount } = require('./database-fixture.cjs');
const { createNatureAiHandler } = require('../supabase/functions/nature-ai/handler.ts');
const { modelProbe } = require('../supabase/functions/nature-ai/provider.ts');
const { createNatureAiClient } = require('../apps/marketer/src/live/natureAi/client.ts');
const origin = 'https://lab.example.test';
const post = (body, token, site=origin) => new Request(origin+'/functions/v1/nature-ai',{
  method:'POST',headers:{origin:site,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(body),
});
const operation = (caseId=1) => ({operationId:crypto.randomUUID(),task:{skill:'lab.simulate',version:1,input:{caseId}}});
const skills = ['lab.simulate','knowledge.read','provider.check'];

test('lab handler rejects requests before data access and never reflects secrets or private input',async()=>{
  const privateText = 'never-copy-this';
  let reads=0;
  const deps={enabled:true,origin,identify:async()=>{reads++;throw Error(privateText)}};
  const handler=createNatureAiHandler({...deps,sellerOrigin:'https://seller.example.test'});
  assert.equal((await handler(post({action:'overview'},'no','https://seller.example.test'))).status,403);
  assert.equal((await createNatureAiHandler({...deps,enabled:false})(post({},'no'))).status,403);
  assert.equal((await handler(post({},'no','https://untrusted.example'))).status,403);
  assert.equal((await handler(post({action:'overview'}))).status,401);
  assert.equal((await handler(post({action:'run',text:privateText},'no'))).status,400);
  assert.equal((await handler(post({action:'run',task:'a'.repeat(4097)},'no'))).status,413);
  assert.equal(reads,0);
  const res=await handler(post({action:'overview'},privateText));
  assert.equal(res.status,503);
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.equal((await res.text()).includes(privateText),false);
});

test('model health accepts only the pinned model, never follows redirects or returns provider errors',async()=>{
  const dummy='fixture-credential';
  for (const [status,reason] of [[200,'provider_ready'],[401,'provider_denied'],[403,'provider_denied'],
      [404,'model_unavailable'],[429,'provider_limited'],[500,'provider_unavailable']]){
    let calls=0;
    const probe=modelProbe(dummy,['fixture'],async(url,options)=>{
      calls++;
      assert.equal(url,'https://api.openai.com/v1/models/fixture');
      assert.equal(options.method,'GET');
      assert.equal(options.redirect,'error');
      assert.equal(options.body,undefined);
      assert.equal(options.headers.Authorization,'Bearer '+dummy);
      return new Response(dummy,{status});
    });
    assert.equal(await probe('../other'),'provider_unconfigured');
    assert.equal(await probe('fixture'),reason);
    assert.equal(calls,1);
  }
});

test('phase 1 | app → handler → signed scope, real lab migrations, atomic receipts and automatic stop',async t=>{
  const c=await company('ailab');
  t.after(()=>c.db.close());
  const uid=id(521), owner=id(522), email='owner-lab@example.test';
  await seedAccount(c.db,email,owner);
  await c.raw('insert into subscription_owners(user_id) values ($1)',[owner]);
  await c.marketer('seller',id(523),uid,'تجربة','0900000782',c.teams.A,'sup');
  const storefront=await c.call('seller','select showcase_open()');
  await c.call('seller','select showcase_publish($1)',[storefront.draft_revision]);
  const scope={role:'marketer',teamId:c.teams.A,storeId:storefront.store.id,platform:'android',appVersion:'1.0.0'};
  const adminSeat={account:owner,role:'owner',team:'lab',store:'lab',platform:'web',
    appVersion:'1.0.0',country:'XX',plan:'warda',units:10,skills};
  const member={account:uid,role:scope.role,team:scope.teamId,store:scope.storeId,
    platform:scope.platform,appVersion:scope.appVersion,country:'XX',plan:'zahra',units:3,skills};
  const seats=[adminSeat,member];
  const calls=[],errors=[];
  let intercept=null,probes=0;
  const handler=createNatureAiHandler({
    enabled:true,origin,seats,countries:['AE'],
    async identify(token,selector){
      if(token==='owner'){
        await c.db.exec('reset role;set role authenticated');
        await c.one("select set_config('request.jwt.claims',$1,false)",[claims(email,owner)]);
        return c.one('select nature_ai_identity($1,$2)',[owner,selector]);
      }
      if(!['seller','admin'].includes(token))return null;
      if(selector.role&&!selector.storeId&&selector.role===member.role){
        selector={...selector,storeId:member.store,teamId:selector.teamId||member.team};
      }
      return c.call(token,'select nature_ai_identity($1,$2)',[c.who(token).uid,selector]);
    },
    async rpc(name,args){
      calls.push(args.p_action);
      const ledger=name==='nature_ai_ledger';
      if(name==='nature_ai_sale_open'){
        await c.db.exec('reset role;set role service_role');
        return c.one('select nature_ai_sale_open($1)',[args.p_area]);
      }
      if(name==='nature_ai_handoff'){
        await c.db.exec('reset role;set role service_role');
        return c.one('select nature_ai_handoff($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [args.p_scope,args.p_revision,args.p_granted,args.p_operation,args.p_version,args.p_displayed,args.p_fresh,args.p_prepare,args.p_area]);
      }
      if(name==='nature_ai_followup'){
        await c.db.exec('reset role;set role service_role');
        try{return await c.one('select nature_ai_followup($1,$2,$3)',[args.p_action,args.p_scope,args.p_data])}
        catch(error){errors.push(error.message);throw error}
      }
      assert.ok(ledger||name==='nature_ai_control');
      await c.db.exec('reset role;set role service_role');
      const params=[args.p_action,args.p_scope,...(ledger?[args.p_operation_id]:[]),args.p_data];
      try{
        const value=await c.one(ledger?'select nature_ai_ledger($1,$2,$3,$4)':'select nature_ai_control($1,$2,$3)',params);
        if(intercept&&['reserve','metrics'].includes(args.p_action)){const run=intercept;intercept=null;await run()}
        return value;
      }catch(error){errors.push(error.message);throw error}
    },
    probe:async model=>{probes++;return model==='test-model'?'provider_ready':'provider_denied'},
  });
  const send=async (body,token='owner')=>{
    const res=await handler(post(body,token));
    assert.deepEqual(errors,[]);
    assert.notEqual(res.status,503);
    return res.json();
  };
  const seller=body=>send({...body,scope},'seller');
  const overview=()=>send({action:'overview'});
  const change=async(action,data={})=>send({action,revision:(await overview()).config.revision,...data});
  const patch={enabled:true,provider:'simulation',model:'simulation',providerEnabled:false,imagesEnabled:false,skills};
  const run=(op=operation())=>send({action:'run',...op});
  const startCount=await c.count('select count(*) n from orders');

  await t.test('closed until owner approval, exact payload, no implicit grants or elevation',async()=>{
    assert.equal((await overview()).config.enabled,false);
    assert.equal((await run()).code,'disabled');
    assert.equal((await send({action:'overview'},'admin')).code,'forbidden');
    assert.equal((await seller({action:'overview'})).code,'forbidden');
    assert.equal((await send({action:'configure',revision:0,patch:{...patch,accounts:['someone']}})).code,'invalid_config');
    assert.ok((await change('configure',{patch})).ok);
    assert.equal((await send({action:'configure',revision:0,patch})).code,'stale_revision');
    assert.equal((await seller({action:'run',...operation()})).code,'consent_required');
    assert.equal((await send({action:'eligibility',scope:{...scope,teamId:c.teams.B}},'seller')).code,'forbidden');
    assert.equal((await send({action:'eligibility',scope:{...scope,appVersion:'9.0.0'}},'seller')).code,'outside_sample');
    assert.equal((await change('compare',{fault:'amount'})).code,'checkpoint_required');
    await c.db.exec('reset role;set role authenticated');
    await assert.rejects(c.one("select nature_ai_control('read','{}')"), /permission denied/);
    for(const table of ['nature_ai_lab','nature_ai_permissions','nature_ai_measures','nature_ai_changes']){
      assert.equal(await c.one('select to_regclass($1)', ['public.'+table]), null);
      assert.equal(await c.one(`select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='naturecare_private' and c.relname=$1`,[table]),true);
      await assert.rejects(c.one('select * from naturecare_private.'+table), /permission denied/);
    }
  });

  await t.test('caller loses the response, restarts and gets one receipt from server status',async()=>{
    const workspace={accountId:uid,teamId:scope.teamId,storeId:scope.storeId,role:scope.role,view:'personal'};
    const cache=new Map();
    let drop=true;
    const open=()=>createNatureAiClient({workspace,platform:scope.platform,appVersion:scope.appVersion,origin,
      current:()=>workspace,online:()=>true,ephemeral:async()=>false,
      vault:{get:async k=>cache.get(k),set:async(k,v)=>cache.set(k,v),remove:async k=>cache.delete(k)},
      invoke:async body=>{
        const result=await send(body,'seller');
        if(drop&&body.action==='run'){drop=false;throw Error('network')}
        return result;
      }});
    const op=operation(), first=open();
    assert.equal((await first.permission('consent','assistant')).consent,true);
    assert.equal((await first.eligibility()).eligible,true);
    await assert.rejects(first.run(op),/network/);
    first.close();
    const second=open();
    await second.eligibility();
    const receipt=await second.run(op);
    assert.equal(receipt.state,'succeeded');
    assert.equal(receipt.remaining,2);
    assert.equal(calls.filter(x=>x==='reserve').length,1);
    assert.equal((await seller({action:'run',...op})).receiptId,receipt.receiptId);
    assert.equal((await seller({action:'run',...op,task:operation(2).task})).code,'conflict');
    assert.equal((await send({action:'status',operationId:op.operationId})).code,'not_found');
    assert.equal((await second.permission('consent','reminder')).reminder,true);
    assert.equal((await second.permission('revoke','reminder')).reminder,false);
    assert.ok((await second.exportPermissions()).permissions.assistant);
    const balance=await second.balance();
    assert.equal(balance.remaining,2);
    assert.deepEqual(balance.costs,{'lab.simulate':1,'knowledge.read':0});
    assert.equal((await second.usage()).items.length,1);
    seats.pop();
    assert.equal((await seller({action:'consent',purpose:'assistant'})).code,'outside_sample');
    await second.deletePermissions();
    assert.deepEqual((await second.exportPermissions()).permissions,{});
    seats.push(member);
    second.close();
  });

  await t.test('knowledge approval, isolation, withdrawal, result suppression during revocation',async()=>{
    const factId='sale.review';
    const knowledge=()=>run({operationId:crypto.randomUUID(),task:{skill:'knowledge.read',version:1,input:{factId}}});
    assert.equal((await knowledge()).result.kind,'missing');
    assert.ok((await change('approve',{factId})).ok);
    assert.equal((await knowledge()).result.source.version,1);
    intercept=()=>change('withdraw',{factId});
    assert.equal((await knowledge()).code,'access_changed');
    assert.equal((await knowledge()).result.kind,'missing');
    await seller({action:'consent',purpose:'assistant'});
    intercept=()=>seller({action:'revoke',purpose:'assistant'});
    assert.equal((await seller({action:'run',...operation()})).code,'access_changed');
    await seller({action:'consent',purpose:'assistant'});
    intercept=()=>c.raw('update sales_teams set active=false where id=$1',[scope.teamId]);
    const interrupted=await seller({action:'run',...operation()});
    assert.deepEqual(interrupted,{ok:false,code:'access_changed'});
    await c.raw('update sales_teams set active=true where id=$1',[scope.teamId]);
    assert.equal((await seller({action:'run',...operation()})).remaining,1);
  });

  await t.test('fixed reference, explicit checkpoint, automatic pause and recover without replay',async()=>{
    assert.equal((await change('checkpoint')).code,'comparison_required');
    assert.ok((await change('compare')).ok);
    const good=(await overview()).comparison;
    assert.equal(good.passed,true);
    assert.equal(good.correct,30);
    assert.ok((await change('checkpoint')).ok);
    assert.ok((await change('compare',{fault:'amount'})).ok);
    const paused=await overview();
    assert.deepEqual(paused.paused,['lab.simulate']);
    assert.equal(paused.comparison.decision,'pause');
    assert.equal((await run()).code,'skill_disabled');
    assert.equal((await change('configure',{patch})).code,'rollback_required');
    assert.ok((await change('rollback')).ok);
    assert.equal((await run()).state,'succeeded');
    assert.ok((await change('stop')).ok);
    assert.equal((await run()).code,'disabled');
  });

  await t.test('phase 2 | seller calculators consume actual stock and quotes for both personal roles',async()=>{
    const {checkStock,checkChoice,checkQuote,publicSummary,replyFor}=require('../apps/marketer/src/live/natureAi/review.ts');
    const {blankChoice,optionsPacket}=require('../apps/marketer/src/live/storefront/checkoutOptions.ts');
    await c.raw('update commerce_settings set availability_gate=true');
    const items=[{product_id:id(1),qty:1,profit:2},{product_id:id(4),qty:2,profit:2}];
    for(const [role,method] of [['seller','commerce_quote_order_v2'],['sup','supervisor_quote_sale']]){
      const options=await c.call(role,'select commerce_checkout_options($1)',[c.area]);
      const choice=blankChoice();
      checkChoice(choice,options);
      const params=[c.province,c.area,JSON.stringify(items),optionsPacket(choice)];
      const quote=await c.call(role,'select '+method+'($1,$2,$3::jsonb,$4::jsonb)',params);
      const quantities=checkQuote(quote,items,choice,options);
      const stock=await c.call(role,'select marketer_availability_check($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(quantities)]);
      checkStock(stock,{area:c.area,province:c.province},quantities);
      const external=publicSummary(quote);
      assert.equal(external.total,quote.total);
      assert.equal(external.fee,7);
      assert.doesNotMatch(replyFor(external),/profit|سعر الشركة|ربح/);
      const fresh=await c.call(role,'select '+method+'($1,$2,$3::jsonb,$4::jsonb)',params);
      assert.deepEqual(fresh,quote);
    }
    assert.equal(await c.count('select count(*) n from orders'),startCount);
  });

  await t.test('sale.prepare | scoped review, concurrent versions and interrupted handoff',async child=>{
    member.skills=[...skills,'sale.prepare'];
    member.units=12;
    const discovery={action:'workspace',scope:{role:member.role,platform:member.platform,appVersion:member.appVersion}};
    assert.deepEqual(await send(discovery,'seller'),{ok:true,role:member.role,teamId:member.team,storeId:member.store,plan:'zahra'});
    assert.equal((await send({...discovery,scope:{...discovery.scope,teamId:c.teams.B}},'seller')).code,'forbidden');
    assert.equal((await send({...discovery,action:'balance'},'seller')).code,'invalid_scope');
    assert.equal((await send({...discovery,scope:{...discovery.scope,role:'owner'}},'seller')).code,'invalid_scope');
    assert.ok((await change('configure',{patch:{...patch,skills:member.skills}})).ok);
    await seller({action:'consent',purpose:'assistant'});
    const eligible=await seller({action:'eligibility'});
    assert.equal(eligible.sales,true);
    await child.test('desk | field review, versioned trials, consent and scope',async()=>{
      assert.equal((await seller({action:'editor'})).ok,false);
      assert.equal((await send({action:'desk'})).ok,false);
      assert.equal((await seller({action:'desk'})).articles.length,0);
      assert.equal((await seller({action:'tone',tone:'warm',version:0})).ok,false);
      member.plan='warda';
      assert.equal((await seller({action:'tone',tone:'warm',version:0})).tone,'warm');
      assert.equal((await seller({action:'tone',tone:'short',version:0})).code,'stale_revision');
      assert.equal((await seller({action:'tone',tone:'private',version:1})).ok,false);
      await seller({action:'revoke',purpose:'assistant'});
      assert.equal((await seller({action:'desk'})).ok,false);
      await seller({action:'consent',purpose:'assistant'});
      assert.equal((await seller({action:'desk'})).tone,null);
      member.plan='zahra';
      const target='sales.pricing';
      assert.equal((await seller({action:'report',target,reason:'missing',text:'private'})).ok,false);
      assert.equal((await seller({action:'report',target,reason:'missing'})).ok,true);
      assert.equal((await send({action:'editor'})).topics.find(t=>t.topic===target).missing,1);
      assert.equal((await send({action:'publish',target,version:0})).ok,false);
      assert.equal((await send({action:'draft',target,version:0})).ok,true);
      assert.equal((await seller({action:'desk'})).articles.length,0);
      assert.equal((await send({action:'publish',target,version:1})).ok,true);
      assert.equal((await seller({action:'desk'})).articles[0].topic,target);
      await send({action:'withdrawTopic',target,version:2});
      assert.equal((await seller({action:'desk'})).articles.length,0);
      const policy={provider:'manual',model:'none',limit:1,timeout:6};
      const route=(action,version,p=policy)=>send({action,target:'sales',version,policy:p});
      assert.equal((await route('trial',0,{...policy,provider:'openai'})).ok,false);
      assert.equal((await route('adopt',0)).ok,false);
      const trial=await route('trial',0);
      const current=trial.routes.find(r=>r.task==='sales').policy;
      assert.equal(current.provider,'local');
      assert.equal((await route('adopt',1,{...policy,limit:2})).ok,false);
      assert.equal((await route('adopt',1)).ok,true);
      assert.deepEqual((await seller({action:'desk'})).routes.sales,policy);
      assert.equal((await route('undo',2,current)).ok,true);
      assert.deepEqual((await seller({action:'desk'})).routes.sales,current);
      const feed=(order=null,selector=scope)=>c.call('seller','select nature_ai_orders($1,$2)',[selector,order]);
      await assert.rejects(feed(null,{...scope,storeId:c.teams.B}),/forbidden/);
      assert.deepEqual(await feed(),[]);
      const watch=(product,qty,selector=scope)=>c.call('seller','select nature_ai_watch($1,$2,$3,$4,$5)',
        [product,c.province,c.area,qty,selector]);
      await assert.rejects(watch(id(4),1,{...scope,teamId:c.teams.B}),/forbidden/);
      assert.equal((await watch(id(4),1)).state,'immediate');
      const first=await watch(id(4),61);
      assert.equal(first.state,'watching');
      assert.equal((await watch(id(4),62)).state,'existing');
      assert.equal(await c.call('seller','select marketer_unwatch_availability($1)',[first.id]),true);
      const second=await watch(id(4),61);
      await c.raw("update availability_watches set assistant_until=now()-interval '1 minute' where id=$1",[second.id]);
      const active=await c.call('seller','select marketer_availability_watches()');
      assert.ok(!active.some(x=>x.id===second.id));
      await c.raw('select naturecare_private.refresh_product_availability($1)',[id(4)]);
      assert.equal(await c.count('select count(*) n from availability_watches where id=$1 and cancelled_at is not null and notified_at is null',[second.id]),1);
      const third=await watch(id(4),61);
      await c.raw('update stock set qty=61 where product_id=$1',[id(4)]);
      await c.raw('select naturecare_private.refresh_product_availability($1)',[id(4)]);
      const stamp=await c.raw('select notified_at from availability_watches where id=$1',[third.id]);
      assert.ok(stamp[0].notified_at);
      await c.raw('select naturecare_private.refresh_product_availability($1)',[id(4)]);
      assert.deepEqual(await c.raw('select notified_at from availability_watches where id=$1',[third.id]),stamp);
    });
    const before=await seller({action:'balance'});
    const operationId=crypto.randomUUID();
    const op={action:'run',operationId,task:{skill:'sale.prepare',version:1,input:{draftId:operationId}}};
    assert.equal((await seller({...op,operationId:crypto.randomUUID()})).code,'invalid_operation');
    assert.equal((await seller({...op,task:{...op.task,input:{...op.task.input,name:'private'}}})).code,'invalid_task');
    const prepared=await seller(op);
    assert.equal(prepared.resultCode,'sale_ready');
    assert.equal((await seller(op)).receiptId,prepared.receiptId);
    const areaId=id(534);
    assert.deepEqual(await seller({action:'intake',areaId}),{ok:true,accepting:true});
    const first={action:'review',areaId,operationId,version:1,displayed:'a'.repeat(64),fresh:'a'.repeat(64)};
    const next={...first,version:2,displayed:'b'.repeat(64),fresh:'b'.repeat(64)};
    assert.equal((await seller({...first,action:'handoff'})).code,'review_changed');
    assert.equal((await seller(first)).transferred,false);
    assert.equal((await seller({...next,version:1})).code,'review_changed');
    assert.equal((await seller(next)).transferred,false);
    assert.equal((await seller({...first,action:'handoff'})).code,'review_changed');
    assert.equal((await seller({...next,action:'handoff',fresh:first.fresh})).code,'invalid_review');
    await seller({action:'revoke',purpose:'assistant'});
    assert.equal((await seller({...next,action:'handoff'})).code,'forbidden');
    await seller({action:'consent',purpose:'assistant'});
    assert.equal((await seller({...next,areaId:id(535),action:'handoff'})).code,'review_changed');
    await c.raw('update customer_app_settings set paused_areas=array[$1::uuid]',[areaId]);
    assert.deepEqual(await seller({action:'intake',areaId}),{ok:true,accepting:false});
    assert.equal((await seller({...next,action:'handoff'})).code,'intake_paused');
    await c.raw("update customer_app_settings set paused_areas='{}'");
    assert.equal((await seller({...next,action:'handoff'})).transferred,true);
    assert.equal((await seller({action:'status',operationId})).transferred,true);
    assert.equal((await seller({...next,action:'handoff'})).code,'already_transferred');
    assert.equal((await seller({action:'balance'})).remaining,before.remaining-2);
    assert.equal(probes,0);
    assert.equal(await c.count('select count(*) n from orders'),startCount);
  });

  await t.test('order projection | the real callback must precede delivery, suggestions never confirm it',async()=>{
    const {priorities,afterContact}=require('../apps/marketer/src/live/natureAi/followup.ts');
    const order=await c.place('seller',id(621),[{product_id:id(1),qty:1,profit:2}]);
    const feed=(o=null)=>c.call('seller','select nature_ai_orders($1,$2)',[scope,o]);
    await c.raw("update orders set status='no_answer' where id=$1",[order]);
    const rows=await feed();
    assert.equal(rows[0].id,order);
    const task=rows[0].callback;
    assert.equal(priorities(rows,[],[task],{}).length,1);
    assert.deepEqual((await feed())[0].callback,task);
    assert.equal(afterContact(rows),0);
    await c.call('seller','select marketer_confirm_customer($1,$2)',[order,task.id]);
    assert.equal((await feed())[0].callback,null);
    await c.deliver(order);
    const result=await feed(order);
    assert.equal(afterContact(result),1);
    assert.equal(result[0].items[0].qty,1);
    assert.doesNotMatch(JSON.stringify(result),/customer|address|phone|note|code|profit/);
    assert.equal(priorities(result,[],[task],{}).length,0);
  });

  await t.test('provider check needs a verified market and server seat, never charges on retry',async()=>{
    const probe={operationId:crypto.randomUUID(),task:{skill:'provider.check',version:1,input:{}}};
    assert.ok((await change('configure',{patch:{...patch,provider:'openai',providerEnabled:true,model:'test-model'}})).ok);
    assert.equal((await run(probe)).code,'provider_unavailable');
    assert.equal(probes,0);
    adminSeat.country='AE';
    const health=await run(probe);
    assert.equal(health.resultCode,'provider_ready');
    assert.equal((await send({action:'editor'})).model,'test-model');
    assert.equal((await run(probe)).receiptId,health.receiptId);
    assert.equal(probes,1);
    intercept=()=>c.raw("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[owner]);
    assert.deepEqual(await overview(),{ok:false,code:'forbidden'});
    await c.raw('update auth.users set banned_until=null where id=$1',[owner]);
    const overviewResult=await overview();
    assert.ok(overviewResult.metrics.some(row=>row.skill==='provider.check'));
    assert.ok(!JSON.stringify(overviewResult).includes(uid));
    assert.equal(await c.count('select count(*) n from orders'),startCount+1);
    assert.equal(await c.count('select count(*) n from naturecare_private.nature_ai_measures where metric::text like $1',['%'+uid+'%']),0);
    assert.equal(await c.count('select count(*) n from naturecare_private.nature_ai_operations where state in (\'reserved\',\'dispatched\')'),0);
  });
});
