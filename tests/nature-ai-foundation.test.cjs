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
      if(!['seller','admin','sup'].includes(token))return null;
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
      if(name==='nature_ai_expand'){
        await c.db.exec('reset role;set role service_role');
        try{return await c.one('select nature_ai_expand($1,$2,$3)',[args.p_action,args.p_scope,args.p_data])}
        catch(error){errors.push(error.message);throw error}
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
    await assert.rejects(c.one("select nature_ai_expand('billing','{}','{}')"),/permission denied/);
    for(const table of ['nature_ai_initiatives','nature_ai_outputs','nature_ai_work','nature_ai_trial_receipts','nature_ai_trial_accounts','nature_ai_lab','nature_ai_permissions','nature_ai_measures','nature_ai_changes']){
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
    const pulse=(action,data={},s=scope)=>c.call('seller','select nature_ai_initiative($1,$2,$3)',[s,action,data]);
    await seller({action:'revoke',purpose:'reminder'});
    await assert.rejects(pulse('home'),/consent_required/);
    await seller({action:'consent',purpose:'reminder'});
    assert.equal((await pulse('settings')).revision,0);
    await assert.rejects(pulse('desk'),/initiative_disabled/);
    const prefs={level:'balanced',night:false,revision:0};
    await pulse('configure',prefs);
    await assert.rejects(pulse('configure',prefs),/stale_revision/);
    await assert.rejects(pulse('desk',{}, {...scope,teamId:c.teams.B}),/forbidden/);
    await c.call('admin','select admin_goal_settings_save($1)',[{personal_goals_enabled:true}]);
    const day=async d=>(await c.raw("select ((now() at time zone 'Asia/Damascus')::date+$1::int)::text d",[d]))[0].d;
    await c.call('seller','select goal_save($1,$2)',[id(615),{title:'هدفي',icon:'bag',metric:'orders',target:10,starts_on:await day(0),ends_on:await day(6)}]);
    await c.call('seller','select marketer_save_profit($1,2)',[id(1)]);
    await c.raw('update naturecare_private.marketer_saved_profits set saved_base=saved_base+1,pinned=true where product_id=$1',[id(1)]);
    const board=await pulse('home',{scan:true});
    const card=board.events.find(e=>e.kind==='order');
    assert.equal(card.id,order);
    const goal=board.events.find(e=>e.kind==='goal');
    assert.equal(goal.confirmed,0);
    assert.ok(!board.events.some(e=>e.kind==='price')); // skip the catalogue while a callback takes priority
    const focused=await pulse('home',{scan:true,focus:id(1)});
    assert.equal(focused.events.find(e=>e.kind==='price').locked,true);
    const start=(await pulse('report')).report;
    assert.equal(start.waiting,1);
    assert.doesNotMatch(JSON.stringify(board),/customer|address|phone|note|private|description/);
    const reference={tag:card.tag,revision:board.revision};
    assert.deepEqual((await pulse('verify',reference)).events,[card]);
    const capacity=(s=scope)=>c.call('seller','select nature_ai_ad_capacity($1,$2,$3)',[s,id(1),c.area]);
    assert.equal(await capacity(),'unknown');
    await assert.rejects(capacity({...scope,storeId:c.teams.B}),/forbidden/);
    const handoff=await pulse('contact',reference);
    assert.deepEqual(Object.keys(handoff),['destination']);
    assert.ok(handoff.destination);
    await assert.rejects(pulse('contact',{...reference,tag:goal.tag}),/event_changed/);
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
    await assert.rejects(pulse('verify',reference),/event_changed/);
    await assert.rejects(pulse('contact',reference),/event_changed/);
    const after=await pulse('home');
    assert.ok(!after.events.some(x=>x.kind==='order'));
    const end=(await pulse('report')).report;
    assert.equal(end.waiting,0);
    assert.equal(end.confirmed,start.confirmed+1);
    assert.equal(end.delivered,start.delivered+1);
    const updated=after.events.find(x=>x.kind==='goal');
    assert.equal(updated.before,0);
    assert.equal(updated.confirmed,1);
    assert.notEqual(updated.tag,goal.tag);
    const skip={tag:updated.tag,revision:after.revision};
    await pulse('later',skip);
    await assert.rejects(pulse('verify',skip),/event_changed/);
    await pulse('configure',{...prefs,level:'manual',revision:after.revision});
    assert.deepEqual((await pulse('home')).events,[]);
    await seller({action:'revoke',purpose:'reminder'});
    await assert.rejects(pulse('desk'),/consent_required/);
    assert.equal(await c.count('select count(*) n from naturecare_private.nature_ai_initiatives'),0);
    assert.equal(result[0].items[0].qty,1);
    assert.doesNotMatch(JSON.stringify(result),/customer|address|phone|note|code|profit/);
    assert.equal(priorities(result,[],[task],{}).length,0);
  });

  await t.test('expansion | exact role, draft conflicts, reversible trial and scoped reports',async()=>{
    const tool=(tool,params={})=>seller({action:'expand',tool,params});
    const plan={key:id(710),lines:[{id:id(1),qty:2}],area:c.area,province:c.province,version:0,step:1,reason:'stock'};
    const savedPlan=member.plan;
    member.plan='zahra';
    assert.equal((await tool('sync',plan)).ok,false);
    member.plan='warda';
    const success=async (name,data)=>{
      const r=await tool(name,data);
      assert.equal(r.ok,true,JSON.stringify([name,r,errors.at(-1)]));return r;
    };
    assert.equal((await tool('team',{period:7})).ok,false);
    assert.equal((await tool('sync',{...plan,phone:'private'})).ok,false);
    assert.equal((await tool('sync',{...plan,lines:[{id:id(1),qty:3,price:1}]})).ok,false);
    assert.equal((await success('sync',plan)).rows[0].version,1);
    const conflict=await success('sync',{...plan,step:2});
    assert.ok(conflict.conflict); assert.equal(conflict.remote.step,1);
    assert.equal((await success('sync',{...plan,step:2,version:1})).rows[0].version,2);
    assert.equal((await tool('drop',{key:plan.key,version:1})).ok,false);
    const job={key:id(711),product:id(1),job:'campaign',style:1,notify:true};
    await success('queue',job);
    const done=await success('finish',{key:job.key});
    assert.equal(done.rows[0].state,'done');
    assert.deepEqual((await success('finish',{key:job.key})).rows,done.rows);
    const preview=await success('previewMonth');
    const ticket={key:preview.ticket,auto:false};
    const active=await success('activate',ticket);
    assert.equal(active.balance,preview.balance-preview.price);assert.equal(active.auto,false);
    assert.deepEqual((await success('activate',ticket)).receipts,active.receipts);
    assert.equal((await success('renewal',{receipt:active.latest,auto:true})).auto,true);
    for(let i=0;i<2;i++){
      const result=await success('refund',{receipt:active.latest});
      assert.equal(result.balance,preview.balance);assert.equal(result.active,false);assert.equal(result.receipts.length,2);
    }
    // Stale quote, explicit auto opt-in, retry and insufficient balance all run in the sandbox ledger.
    const changed=await success('previewMonth');
    await c.raw('update naturecare_private.nature_ai_trial_accounts set quote=101 where actor=$1',[uid]);
    assert.equal((await tool('activate',{key:changed.ticket,auto:false})).code,'quote_expired');
    const again=await success('previewMonth');
    await success('activate',{key:again.ticket,auto:true});
    await c.raw("update naturecare_private.nature_ai_trial_accounts set until_at=now()-interval '1 hour' where actor=$1",[uid]);
    const renewed=await success('billing');
    assert.equal(renewed.balance,100);assert.equal(renewed.active,true);
    assert.equal((await success('billing')).balance,100);
    await c.raw("update naturecare_private.nature_ai_trial_accounts set until_at=now()-interval '1 hour',balance=2 where actor=$1",[uid]);
    const expired=await success('billing');
    assert.equal(expired.active,false);assert.equal(expired.auto,false);assert.equal(expired.balance,2);
    const orders=await success('care');
    const key=orders.rows[0].id;
    assert.equal((await success('profit',{key})).detail.id,key);
    assert.equal((await success('performance',{period:7})).rows.length,2);
    const reportKey=id(744);
    const tasks=await success('scheduleReport',{key:reportKey,period:7});
    assert.equal(tasks.rows[0].state,'waiting');
    assert.equal((await success('resumeReport',{key:reportKey})).rows[0].end,tasks.rows[0].end);
    assert.equal((await success('reports')).rows[0].state,'done');
    await success('scheduleReport',{key:id(745),period:30});
    await success('cancelReport',{key:id(745)});
    assert.equal((await tool('resumeReport',{key:id(745)})).ok,false);
    await success('campaign');
    await success('adReview',{area:c.area,product:id(1)});
    await success('attribute',{key,arm:'manual',operation:null});
    assert.equal((await tool('attribute',{key,arm:'assistant',operation:id(999)})).ok,false);
    assert.equal((await tool('queue',{...job,style:0})).ok,false);
    assert.equal((await tool('profit',{key:id(990)})).ok,false);
    assert.ok((await success('complaint',{key})).rows[0].consent.complaint);
    assert.equal((await tool('satisfied',{key})).ok,false);
    assert.equal((await tool('remind',{key,day:'2026-12-21'})).ok,false);
    for(const toolName of require('../supabase/functions/nature-ai/expansion.ts').reviews){
      assert.equal((await tool(toolName)).ok,false);
      const r=await send({action:'expand',tool:toolName,params:{}});
      assert.ok(r.ok,JSON.stringify([toolName,r,errors.at(-1)]));
      assert.doesNotMatch(JSON.stringify(r),/customer_phone|customer_name|auth_user|\btoken\b|address/);
    }
    member.plan='zahra';
    assert.equal((await success('plans')).rows.length,1);
    await seller({action:'revoke',purpose:'assistant'});
    assert.equal((await tool('plans')).ok,false);
    await seller({action:'consent',purpose:'assistant'});
    assert.deepEqual((await success('plans')).rows,[]);
    member.plan=savedPlan;
  });
  await t.test('supervisor | team threshold, aggregation and personal mode are independent',async()=>{
    const opened=await c.call('sup','select showcase_open()');
    await c.call('sup','select showcase_publish($1)',[opened.draft_revision]);
    const other={...scope,role:'supervisor',storeId:opened.store.id};
    seats.push({...member,plan:'warda',account:c.who('sup').uid,role:other.role,store:other.storeId});
    assert.ok((await change('configure',{patch:{...patch,skills:member.skills}})).ok);
    const supervisor=body=>send({...body,scope:other},'sup');
    assert.ok((await supervisor({action:'consent',purpose:'assistant'})).ok);
    const team=()=>supervisor({action:'expand',tool:'team',params:{period:7}});
    assert.equal((await team()).suppressed,true);
    for(let i=0;i<4;i++)await c.marketer('new'+i,id(801+i),id(811+i),'تجربة '+i,'090000079'+i,c.teams.A,'sup');
    const r=await team();
    assert.ok(r.summary.members>=5);assert.doesNotMatch(JSON.stringify(r),/phone|profit|customer|تجربة/);
    assert.equal(r.teamId,c.teams.A);
    assert.equal(r.period,7);
    assert.equal(r.previous,null); // Members who joined today cannot establish last week's cohort.
    await c.raw("update naturecare_private.membership_periods set started_at=now()-interval '25 days' where team_id=$1 and ended_at is null",[c.teams.A]);
    await c.raw("update orders set created_at=$1::timestamptz-interval '8 days' where membership_id=$2",[r.end,c.members.seller]);
    const compared=await team();
    assert.equal(compared.previous.end,compared.start);
    assert.equal(Date.parse(compared.end)-Date.parse(compared.previous.start),14*86400000);
    assert.equal(compared.previous.orders,1);
    assert.equal(compared.previous.active,1);
    assert.equal(compared.summary.orders,0);
    assert.doesNotMatch(JSON.stringify(compared.previous),/name|phone|item|profit|customer|تجربة/);
    await c.raw("update orders set created_at=$1::timestamptz where membership_id=$2",[compared.start,c.members.seller]);
    const boundary=await team();
    assert.equal(boundary.summary.orders,1);
    assert.equal(boundary.previous.orders,0);
    const month=await supervisor({action:'expand',tool:'team',params:{period:30}});
    assert.equal(month.previous,null);
    assert.equal(month.summary.orders,1);

    assert.equal((await supervisor({action:'expand',tool:'plans',params:{}})).rows.length,0);
    assert.equal((await send({action:'expand',scope:{...other,teamId:c.teams.B},tool:'team',params:{period:7}},'sup')).ok,false);
    seats.pop();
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
