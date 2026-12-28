const {test,describe,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {consolePeople,id,at}=require('./support/console-people.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');

// The preview of an account's access says what its sections read of the customers and of the cost, and what they record in
// the money. The server decides that, so each sentence is held here against its rules: a migration that opens or closes
// one of them for a section fails this file until the sentence follows (COST_SECTIONS and MONEY in console-access-sets.js).
const NAME='سرالاسم',PHONE='0999123977',ADDRESS='سرالعنوان',COST=7331.5,PRICE=9444.25,SHARE=61.25;
// What the company keeps of one piece, and of a piece sold to an investor: both are seen nowhere else.
const PROFIT=PRICE-COST;
// What a sentence of the preview claims, as the marks it means.
const said=facts=>{
 const all=facts.map(([yes,text])=>yes?text:'').join(' | ');
 return {name:/أسماء/.test(all),phone:/أرقام/.test(all.replace('دون أرقامهم','')),address:/عناوينهم/.test(all),cost:/تكلفة المنتجات/.test(all),profit:/ربح الشركة/.test(all)};
};

describe('the preview of an account says what the server lets it do',()=>{
 let people,web,sections,access,functions;
 const has=(section,level)=>new Map([[section,level]]);
 before(async()=>{
  web=await import('../console-access-sets.js');people=await consolePeople();
  const {raw,order,db}=people;
  sections=(await raw('select naturecare_private.console_sections() list'))[0].list;
  access=await raw('select section,rpc,write_required "write" from naturecare_private.console_rpc_access');
  functions=new Map();
  for(const f of await raw(`select n.nspname schema,p.proname name,regexp_replace(p.prosrc,'--[^\\n]*','','g') source,p.pronargs-p.pronargdefaults need,
    coalesce(p.proargnames,'{}') names,array(select format_type(t,null) from unnest(p.proargtypes) with ordinality x(t,n) order by n) types,p.proretset many
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private','owner_private') and p.prokind='f'`))
   functions.set(f.name,[...functions.get(f.name)||[],f]);
  // One product with a cost that is seen nowhere else, and one customer in every kind of record a section shows.
  const customer=n=>({customer_name:NAME+n,customer_phone:PHONE,customer_address:ADDRESS+n});
  await raw("insert into shipping_companies(id,name) values($1,'شركة الشحن')",[id(73)]);
  const postponed=await order(1,customer(1)),asked=await order(2,customer(2)),waiting=await order(3,{...customer(3),status:'assigned'});
  const sold=await order(4,{...customer(4),status:'delivered',delivered_at:at(-2)}),sent=await order(5,{...customer(5),fulfillment_type:'shipping',shipping_company_id:id(73),shipping_stage:'awaiting_handoff',captain_id:null,status:'new'});
  await people.postpone(postponed);
  await db.exec(`reset role;set session_replication_role=replica;
   insert into products(id,name,price,cost) values('${id(71)}','عسل',${PRICE},${COST});
   insert into order_items(order_id,product_id,qty,unit_price,list_price) select o,'${id(71)}',1,${PRICE},${PRICE} from unnest(array['${waiting}','${sold}','${sent}','${postponed}','${asked}']::uuid[]) o;
   update orders set items_total=${PRICE},total=${PRICE}+delivery_fee;
   insert into order_item_capital(item_id,capital,cost) select id,${PRICE},${COST} from order_items;
   insert into public.order_stock_holds(order_id,product_id,warehouse_id,needed,short,state,eta,eta_basis) values('${waiting}','${id(71)}','${id(11)}',1,1,'out',now(),'lead');
   insert into naturecare_private.invest_terms(product_id,version,enabled,unit_cost,unit_profit,currency,min_pieces,max_pieces,eligible_qty,effective_at)
    values('${id(71)}',1,true,${COST},${SHARE},'SYP',1,10,20,now()-interval '1 day');
   insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note) values('${id(72)}','${asked}','${id(21)}','address','سؤال');
   insert into naturecare_private.peer_transfers(id,kind,sender_name,receiver_name,status,revision,amount,currency) values
    ('${id(74)}','stock','سامي','نور','pending',1,null,null),('${id(75)}','cash','سامي','نور','pending',1,50,'SYP');
   set session_replication_role=origin;`);
 });
 after(()=>people?.db.close());

 // An account with these sections only, each at its level.
 const account=async(...grants)=>{
  const email=grants.join('-')+'@test',perms=[];
  for(let i=0;i<grants.length;i+=2)perms.push('console:'+grants[i]+':'+grants[i+1]);
  await people.db.exec('reset role');await seedAccount(people.db,email);
  await people.raw('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[email,userId(email),grants[0],perms]);
  return email;
 };
 // The functions a section reads with: those the access table lists for it, and those that ask for it by themselves.
 const answers=section=>{
  const own=[...functions].filter(([,list])=>list.some(f=>f.schema==='public'&&f.source.includes(`console_can_access('${section}'`))).map(([name])=>name);
  return [...new Set([...access.filter(a=>a.section===section&&!a.write).map(a=>a.rpc),...own])];
 };
 // The profit is sent as a figure of its own, or as the price and the cost of a product side by side, which the page subtracts.
 const profit=value=>value!==null&&typeof value==='object'&&(Object.values(value).some(profit)||Number(value.cost)===COST&&Number(value.price)===PRICE)
  ||typeof value!=='object'&&value!==''&&[PROFIT,SHARE].includes(Math.abs(Number(value)));
 test('what each section reads of the customers, the cost and the profit',async()=>{
  const {db}=people,ids={order:id(104),captain:id(21),product:id(71),warehouse:id(11),team:id(31),member:id(41)};
  const value=(name,type)=>type==='uuid'?ids[Object.keys(ids).find(k=>name.includes(k))]||id(101):/^jsonb?$/.test(type)?'{}':/^(?:big|small)?int(?:eger)?\[\]$/.test(type)?[1,2,3]:/int|numeric/.test(type)?(/offset/.test(name)?0:50):
   type==='text'?(/phone/.test(name)?PHONE:'all'):type==='boolean'?false:null;
  for(const section of sections){
   const email=await account(section,'read'),seen={name:false,phone:false,address:false,cost:false,profit:false};
   for(const name of answers(section))for(const f of functions.get(name)||[]){
    const args=f.types.slice(0,f.need).map((type,i)=>value(f.names[i]||'',type));
    await db.exec('begin');
    try{
     await db.query("select set_config('request.jwt.claims',$1,true),set_config('request.path',$2,true),set_config('request.method','POST',true)",[claims(email),'/rpc/'+name]);
     await db.exec('set local role authenticated');
     const call=name+'('+args.map((_,i)=>'$'+(i+1)+'::'+f.types[i]).join(',')+')';
     const answer=(await db.query(f.many?`select jsonb_agg(to_jsonb(x)) a from ${call} x`:`select ${call} a`,args)).rows[0].a,text=JSON.stringify(answer)||'';
     seen.name||=text.includes(NAME);seen.phone||=text.includes(PHONE);seen.address||=text.includes(ADDRESS);seen.cost||=text.includes(String(COST));seen.profit||=profit(JSON.parse(text||'null'));
    }catch{/* Refused, or asked for a record there is not: it says nothing. */}finally{await db.exec('rollback');}
   }
   assert.deepEqual(said(web.facts(has(section,'read'))),seen,section);
  }
 });
 // The tables where money, a balance or the points a customer spends are written.
 const MONEY=/^(ledger_entries|captain_payments|custody_entries|withdrawals|payment_requests|invest_entries|invest_deposits|profitability_expenses|marketer_point_adjustments)$/;
 const moves=start=>{
  const seen=new Set(),go=name=>{
   if(seen.has(name))return false;
   seen.add(name);
   return (functions.get(name)||[]).some(({source})=>[...source.matchAll(/(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:\w+\.)?(\w+)/gi)].some(([,table])=>MONEY.test(table))
    ||[...source.matchAll(/(\w+)\s*\(/g)].some(([,called])=>functions.has(called)&&go(called)));
  };
  return go(start);
 };
 // A question asked as that account, of a function the API does not show.
 const ask=async(email,sql)=>{
  await people.db.exec('reset role');
  await people.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','',false)",[claims(email)]);
  return Object.values((await people.db.query(sql)).rows[0])[0];
 };
 const records=levels=>web.facts(levels).some(([kind])=>kind==='wallet');
 test('what each section records in the money',async()=>{
  for(const section of sections){
   const writers=[...new Set([...access.filter(a=>a.section===section&&a.write).map(a=>a.rpc),
    ...[...functions].filter(([,list])=>list.some(f=>f.source.replace(/\s/g,'').includes(`console_can_access('${section}',true)`))).map(([name])=>name)])].filter(moves);
   // These two are answered by a function of their own; the third has only the half of it that moves goods. See below.
   if(!['ad-funding','incentives','peer-stock'].includes(section))assert.equal(records(has(section,'write')),writers.length>0,section+': '+writers);
   assert.equal(records(has(section,'read')),false,section+' for reading only records nothing');
  }
  const ads=await account('ad-funding','write'),goods=await account('peer-stock','write'),cash=await account('peer-cash','write');
  assert.equal(await ask(ads,'select naturecare_private.ads_can_finance()'),records(has('ad-funding','write')));
  // An incentive is paid by whoever may write both, and by nobody else.
  for(const grants of [['incentives','write'],['incentives','write','finance','read'],['incentives','write','finance','write']]){
   const levels=new Map();for(let i=0;i<grants.length;i+=2)levels.set(grants[i],grants[i+1]);
   assert.equal(await ask(await account(...grants),'select naturecare_private.incentives_pay_access()'),web.facts(levels).some(([,text])=>text.includes('حوافز التوصيل')),grants.join(' '));
  }
  // The two kinds of transfer between captains share their functions, and each section is held to its own kind.
  const guard=n=>`select naturecare_private.console_peer_guard('${id(n)}',true)`;
  await ask(goods,guard(74));await assert.rejects(ask(goods,guard(75)),{code:'PT403'});
  await ask(cash,guard(75));await assert.rejects(ask(cash,guard(74)),{code:'PT403'});
  assert.deepEqual([records(has('peer-stock','write')),records(has('peer-cash','write'))],[false,true]);
 });
 test('every section for writing is not full access, and no access but the owner’s reaches the accounts of the console',async()=>{
  const every=await account(...sections.flatMap(section=>[section,'write'])),full='cp-full@test',refused=/يلزم حساب الإدارة الكامل/;
  const express="select public.express_admin('read','{}')",approve=`select naturecare_private.decide_marketer_membership('${id(41)}',true,true,'${id(31)}')`;
  for(const sql of [express,approve]){
   await assert.rejects(ask(every,sql),refused);
   await ask(full,sql).catch(error=>assert.doesNotMatch(error.message,refused));
  }
  for(const who of [every,full]){
   await assert.rejects(ask(who,'select public.owner_admin_invites()'),/غير مسموح/);
   assert.equal(web.facts(web.setLevels('full')).at(-1)[1],'لا يدعو مستخدمين للوحة ولا يغيّر صلاحياتهم');
  }
 });
 test('the ready sets hold sections of the server, and say of themselves what these give together',()=>{
  const texts=id=>web.facts(web.setLevels(id)).map(([,text])=>text);
  for(const [set] of web.SETS)for(const section of web.setLevels(set).keys())assert.ok(sections.includes(section),set+': '+section);
  assert.deepEqual([...web.setLevels('full').keys()].sort(),[...sections].sort());
  assert.equal(texts('orders')[0],'يرى أسماء الزبائن وأرقامهم وعناوينهم');
  assert.deepEqual(texts('stock'),['يرى أسماء زبائن الطلبات المنتظرة، دون أرقامهم','لا يرى التكلفة ولا الربح','لا يسجّل قبضًا ولا دفعًا']);
  assert.deepEqual(texts('money').slice(0,2),['لا يرى بيانات الزبائن','لا يرى التكلفة ولا الربح']);
  assert.equal(texts('full').at(-2),'يسجّل كل العمليات المالية');
 });
});

test('a choice is told from a ready set, and against what the account has',async()=>{
 const {setLevels,setOf,edits,changes,customNote,accessPreview,grantedRoutes}=await import('../console-access-sets.js');
 for(const set of ['orders','stock','money'])assert.equal(setOf(setLevels(set)),set);
 const mine=setLevels('stock');mine.set('invoices','read');mine.delete('transfers');mine.set('orders','read');
 assert.equal(setOf(mine),'');assert.equal(edits(setLevels('stock'),mine),3);
 assert.deepEqual(changes(setLevels('stock'),mine),{lost:['transfers'],less:['invoices'],gained:['orders']});
 assert.deepEqual([customNote('stock',0),customNote('stock',1),customNote('stock',2),customNote('account',3)],['بدأت من «المستودع»','بدأت من «المستودع» مع تعديل واحد','بدأت من «المستودع» مع تعديلين','بدأت من صلاحياته الحالية مع 3 تعديلات']);
 const view=(levels,before)=>accessPreview({levels,before,routes:grantedRoutes(levels)}).replace(/<svg.*?<\/svg>/gs,'');
 assert.match(view(mine,mine),/لا تغيير عن صلاحياته الحالية/);
 // The name of a person is written, never run.
 assert.doesNotMatch(accessPreview({levels:mine,routes:grantedRoutes(mine),name:'<img src=x>'}),/<img/);
});

test('the bar of a phone holds the first four sections an account has, and the one it opens is among them',async()=>{
 const [{tabRoutes},{firstRoute},{setLevels,grantedRoutes}]=await Promise.all([import('../console-shell.js'),import('../console-daily-nav.js'),import('../console-access-sets.js')]);
 const {ROUTES}=await import('../console-model.js');
 const bar=set=>tabRoutes(grantedRoutes(setLevels(set))).map(([id])=>id);
 assert.deepEqual(tabRoutes(ROUTES).map(([id])=>id),['home','orders','followups','finance']);
 assert.deepEqual(bar('stock'),['stock','invoices','transfers','peer-stock']);
 for(const set of ['orders','stock','money','full']){
  const routes=grantedRoutes(setLevels(set));
  assert.equal(bar(set).length,4,set);assert.ok(bar(set).includes(firstRoute(routes)),set);
 }
 assert.deepEqual(tabRoutes(grantedRoutes(new Map([['rounds','read']]))),[]);
});

test('no two sections of a phone’s bar have the same icon',async()=>{
 const {tabRoutes}=await import('../console-shell.js'),{ROUTES}=await import('../console-model.js');
 const own=ROUTES.filter(route=>tabRoutes([route,ROUTES.find(([id])=>id===(route[0]==='home'?'orders':'home'))]).some(([id])=>id===route[0]));
 assert.ok(own.length>10);
 for(const a of own)for(const b of own)for(const c of own)for(const d of own){
  const icons=tabRoutes(own.filter(x=>[a,b,c,d].includes(x))).map(([,,symbol])=>symbol);
  if(new Set(icons).size!==icons.length)assert.fail([a,b,c,d].map(([id])=>id)+': '+icons);
 }
});

test('the change between full access and every section one by one is said, both ways, and counted as the menu counts',async()=>{
 const {setLevels,accessPreview,accessSaid,grantedRoutes}=await import('../console-access-sets.js'),{permissionLabel}=await import('../console-permissions.js');
 const every=setLevels('full'),limited=grantedRoutes(every),all=[...limited,['downloads','صفحة التحميل','leaf','النظام']];
 const text=choice=>accessPreview(choice).replace(/<svg.*?<\/svg>/gs,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 const down={levels:every,routes:limited,full:false,before:every,beforeRoutes:all,beforeFull:true},up={levels:every,routes:all,full:true,before:every,beforeRoutes:limited,beforeFull:false};
 assert.match(text(down),/لن يبقى حسابًا كامل الصلاحيات، ومما يغيب عنه: [^:]*المسوّقات.*سيفقد الوصول إلى: صفحة التحميل/);assert.doesNotMatch(text(down),/لا تغيير/);
 assert.match(text(up),/سيصبح حسابًا كامل الصلاحيات، ومما يُضاف له: .*سيُضاف: صفحة التحميل/);assert.doesNotMatch(text(up),/لا تغيير/);
 for(const same of [{...down,full:true,routes:all},{...up,full:false,routes:limited}]){assert.match(text(same),/لا تغيير عن صلاحياته الحالية/);assert.match(accessSaid(same),/لا تغيير/);}
 assert.equal(accessSaid(down),`${limited.length} قسمًا في قائمته. لن يبقى حسابًا كامل الصلاحيات. المفقود: قسم واحد.`);
 // One section read today and written tomorrow is no new section.
 const orders=new Map([['orders','read']]);
 assert.ok(text({...up,before:orders,beforeRoutes:grantedRoutes(orders)}).includes(`سيُضاف: تعديل الطلبات، ${all.length-1} قسمًا في قائمته أدناه`));
 assert.ok(text({...up,before:new Map([...every.keys()].map(id=>[id,'read'])),beforeRoutes:limited}).includes(`سيُضاف: التعديل في ${limited.length} قسمًا من أقسامه الآن، صفحة التحميل`));
 // «طلبات انتظار المنتجات» opens with the stock and leaves with it, in the menu, in the changes and in the counts.
 const stock=setLevels('stock');
 assert.match(text({levels:orders,routes:grantedRoutes(orders),before:stock}),/سيفقد الوصول إلى: المستودعات والمخزون، طلبات انتظار المنتجات/);
 assert.match(text({levels:stock,routes:grantedRoutes(stock)}),/5 أقسام/);assert.equal(permissionLabel([...stock].map(([id,level])=>`console:${id}:${level}`)),'5 قراءة وتعديل');
});
