// Execute the actual migration on a previous invoice, the existing percentage API,
// the supervisor's own sale and a marketer buying the same product for her team.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const {priorPrices,priceDatabase}=require('./supervisor-price-plan-fixture.cjs');
const rose=id(1),oil=id(4);

test('supervisor pricing | preview, apply and exact amounts across a family and the order lifecycle',async t=>{
 const db=await priceDatabase(t);
 const archived=priorPrices(db);
 const c=await company('price',db,{availability:true,beforeMigration:archived.beforeMigration});
 const {call,raw,teams}=c;
 const {suggestedRate,priceAt,ruleRate,savedBandRule}=await import('../apps/marketer/src/live/supervisor/pricing.ts');
 let n=33000;
 const key=()=>id(n++);
 const book=(team=teams.A,role='sup')=>call(role,'select supervisor_pricing_book($1)',[team]);
 const preview=(plan,revision,team=teams.A,role='sup')=>call(role,'select supervisor_price_plan($1,$2,$3)',[team,JSON.stringify(plan),revision]);
 const apply=(plan,revision,team=teams.A,role='sup')=>call(role,'select supervisor_price_apply($1,$2,$3)',[team,JSON.stringify(plan),revision]);
 const review=async plan=>preview(plan,(await book()).revision);
 const save=async plan=>apply(plan,(await review(plan)).revision);
 const prefer=async change=>call('sup','select supervisor_pricing_preference($1,$2,$3)',[teams.A,JSON.stringify(change),(await book()).revision]);
 const pin=(kind,id,locked)=>prefer({kind,id,locked});
 const item=(doc,id=rose)=>doc.products.find(x=>x.id===id);
 const change=(doc,id=rose)=>doc.rows.find(x=>x.id===id);
 const pct=(rate,category=null)=>({kind:'percent',rate,category});
 const strategy=(strategy,category=null)=>({kind:'strategy',strategy,category});
 const bands=(preset,rates,category=null)=>({kind:'bands',preset,rates,category});
 const amount=(amount,product=rose)=>({kind:'amount',product,amount});
 const inherit={kind:'inherit',product:rose};
 const limits=async(min,max)=>{await c.as('admin');await c.save('limits',null,{min,max});};
 const add=async(name,price,category,visible=true)=>{
  const pid=key();
  await raw(`insert into products(id,name,price,cost,category_id,active,app_published,marketer_profit_cap)
    values($1,$2,$3,0,$4,true,$5,20)`,[pid,name,price,category,visible]);
  return pid;
 };
 const snapshot=oid=>raw(`select to_jsonb(s) as line,i.unit_price::float8 as price,o.total::float8 as total
  from order_items i join orders o on o.id=i.order_id join order_price_snapshots s on s.item_id=i.id where o.id=$1`,[oid]);
 const quote=(role,cart)=>call(role,role==='sup'?'select supervisor_quote_sale($1,$2,$3)':'select commerce_quote_order($1,$2,$3)',
  [c.province,c.area,JSON.stringify(cart)]);
 await archived.assertPreserved();
 await c.marketer('Mira',key(),key(),'Mira','0900000401',teams.A,'sup');
 await c.marketer('Sara',key(),key(),'Sara','0900000402',teams.B,'supB');
 await raw('update products set price=case id when $1 then 600 else 300 end where id in($1,$2)',[rose,oil]);
 const care=item(await book()).category_id;
 await c.as('admin');
 const skin=await c.save('category',null,{name:'Skin'});
 const family=await call('admin','select admin_save_product_options($1,$2)',[rose,JSON.stringify({
  option_name:'اللون',options:[{id:rose,value:'أحمر'},{value:'وردي'}]})]);
 const pink=family.options[1].id;
 await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,80)',[id(3),pink]);
 const cart=[{product_id:pink,qty:2,profit:2}];
 const previous=await c.place('Mira',key(),cart), unchanged=await snapshot(previous);
 const personalQuote=await quote('sup',cart), memberQuote=await quote('Mira',cart);
 await call('sup','select marketer_save_profit($1,37.93)',[pink]);
 await call('Mira','select marketer_save_profit($1,2)',[pink]);
 const otherTeam=await book(teams.B,'supB');
 const initial=await book();

 await t.test('preview checks the exact team, actor and explicit scope and cannot write',async()=>{
  assert.equal(item(initial).family,true);
  assert.equal(item(initial,pink),undefined);
  const plan=amount(50);
  const accepted=await preview(plan,initial.revision);
  assert.equal(accepted.team_id,teams.A);
  assert.equal(accepted.rows.length,1);
  assert.deepEqual(change(accepted),{id:rose,before:660,after:650,margin:8.333333333333,protected:false});
  assert.equal((await book()).revision,initial.revision);
  for(const role of ['manager','deputy','cap1','Mira','supB','admin']){
   await assert.rejects(preview(plan,initial.revision,teams.A,role));
   await assert.rejects(apply(plan,accepted.revision,teams.A,role));
  }
  await assert.rejects(preview(plan,initial.revision,teams.B,'supB'));
  await assert.rejects(apply(plan,accepted.revision,teams.B,'supB'));
  await assert.rejects(apply(plan,initial.revision));
  await assert.rejects(apply(amount(50.01),accepted.revision));
  await assert.rejects(preview(plan,null));
  await assert.rejects(apply(plan,null));
  for(const invalid of [null,{},[],{kind:'percent',rate:10},pct(5.001),pct(4),pct(16),pct('8'),pct(7,''),
    {...pct(8),locked:false},strategy('other'),{...strategy('fast'),product:rose},amount(50,pink),amount(50,key()),
    {...pct(8),lowerOnly:false},{...amount(50),coreOnly:true},{...strategy('fast'),coreOnly:null},
    {...strategy('boost'),lowerOnly:1},{...strategy('balanced'),lowerOnly:'false'},strategy('margin'),{...strategy('boost'),coreOnly:[]},
    amount(50.001),amount(29.99),amount(90.01),amount('50'),{...amount(50),category:null},inherit]){
   await assert.rejects(preview(invalid,initial.revision),JSON.stringify(invalid));
  }
  assert.equal((await book()).revision,initial.revision);
  await c.as('Mira');
  await assert.rejects(c.one("select naturecare_private.supervisor_pricing_preview('{}','{}')"),/permission denied/);
  await db.exec('reset role;set role anon');
  for(const name of ['plan','apply'])await assert.rejects(c.one(`select supervisor_price_${name}($1,'{}',null)`,[teams.A]),/permission denied/);
 });

 let priced,cancelled;
 await t.test('50 on 600 stays exactly 50 in every option, quote, order and snapshot without touching personal profit',async()=>{
  const plan=amount(50);
  const reviewed=await review(plan);
  const doc=await apply(plan,reviewed.revision);
  assert.deepEqual([item(doc).before,item(doc).margin,item(doc).custom],[650,8.333333333333,true]);
  await assert.rejects(apply(plan,reviewed.revision),/المعاينة/);
  const stored=await raw('select product_id,margin::text from team_product_margins where team_id=$1 order by product_id',[teams.A]);
  assert.deepEqual(stored.map(x=>x.product_id).sort(),[rose,pink].sort());
  assert.equal(stored.every(x=>x.margin==='8.333333333333'),true);
  assert.equal((await book(teams.B,'supB')).revision,otherTeam.revision);
  assert.deepEqual(await quote('sup',cart),personalQuote);
  assert.deepEqual(await call('sup','select marketer_profit_preferences()'),{[pink]:37.93});
  assert.deepEqual(await call('Mira','select marketer_profit_preferences()'),{[pink]:2});
  assert.equal((await quote('Sara',cart)).items[0].price,660);
  const currentQuote=await quote('Mira',cart);
  assert.deepEqual([currentQuote.items[0].price,currentQuote.items[0].unit_price,currentQuote.total],[650,652,1311]);
  assert.deepEqual(item(await call('Mira','select commerce_catalog()')).options.map(x=>x.price),[650,650]);
  await assert.rejects(call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',
   [key(),memberQuote.revision,c.province,c.area,JSON.stringify({name:'Sam',phone:'0933111111',address:'Mazza test'}),JSON.stringify(cart)]),/تغيّر/);
  priced=await c.place('Mira',key(),cart);
  cancelled=await c.place('Mira',key(),cart);
  const [{line,price,total}]=await snapshot(priced);
  assert.deepEqual([line.admin_price,line.marketer_price,line.supervisor_margin,line.supervisor_net_share,price,total],
   [600,650,8.333333333333,50,652,1311]);
  assert.deepEqual(await snapshot(previous),unchanged);
 });

 await t.test('return to default removes both overrides while invoices, cancellation, delivery and returns keep the original price',async()=>{
  const saved=await snapshot(priced);
  const reverted=await save(inherit);
  assert.deepEqual([item(reverted).custom,item(reverted).before],[false,660]);
  assert.equal(await c.count('select count(*) n from team_product_margins where team_id=$1',[teams.A]),0);
  assert.deepEqual(await snapshot(priced),saved);
  const result=await call('Mira',"select marketer_cancel_order($1,$2,'assigned','تراجع الزبون')",[key(),cancelled]);
  assert.equal(result.status,'cancelled');
  await c.deliver(priced);
  const row=async(status,oid)=>(await call('sup','select supervisor_team_orders($1,$2)',[teams.A,status])).rows.find(x=>x.id===oid);
  assert.equal((await row('cancelled',cancelled)).credited,0);
  assert.equal((await row('delivered',priced)).credited,100);
  const ctx=await call('admin','select order_return_context($1)',[priced]);
  await call('admin','select order_return_submit($1,$2,$3,$4,$5,true)',
   [key(),priced,ctx.revision,JSON.stringify([{item_id:saved[0].line.item_id,qty:1}]),'إرجاع قطعة']);
  assert.equal((await row('delivered',priced)).credited,50);
  await c.giveBack(priced);
  assert.equal((await row('cancelled',priced)).credited,0);
  assert.deepEqual(await snapshot(previous),unchanged);
 });

 const samples=[200,333,650,999.99,1000,1750,2500,4250,6000,6543.21,1499.99,1500,2000,2000.01,3000,300.01,0.99,
  1000.01,3000.01,4000,4000.01,5000,5000.01];
 const products=[];
 for(const price of samples)products.push(await add('Skin '+price,price,skin));
 const first=products[0],odd=products[1];

 await t.test('all strategy anchors and interpolations agree with the shared app, for individual categories and all products',async()=>{
  const basis=await book();
  const targets={balanced:[12,11,10.4,10,9.6,9,8],boost:[10,9,8.4,8,7.6,7,6],
   fast:[8,7.25,6.8,6.5,6.2,5.75,5]};
  for(const category of [null,skin])for(const method of Object.keys(targets)){
   const rule=strategy(method,category);
   const previewed=await preview(rule,basis.revision);
   const candidates=basis.products.filter(x=>category===null||x.category_id===category);
   assert.deepEqual(previewed.rows.map(x=>x.id).sort(),candidates.map(x=>x.id).sort());
   for(const candidate of candidates){
    const row=change(previewed,candidate.id),rate=suggestedRate(candidate.base,method,basis);
    assert.deepEqual([row.margin,row.after,row.protected],[rate,priceAt(candidate.base,rate),false],method+' '+candidate.base);
   }
   assert.deepEqual([0,4,11,5,12,14,8].map(i=>change(previewed,products[i]).margin),targets[method]);
   assert.ok(change(previewed,first).margin>change(previewed,products[8]).margin);
  }
  assert.equal((await book()).revision,basis.revision);
  const applied=await save(strategy('balanced',skin));
  assert.deepEqual([applied.margin,item(applied).custom,item(applied,first).margin,item(applied,products[8]).margin],
   [10,false,12,8]);
  const all=await save(bands('high',basis.presets.high));
  assert.deepEqual([all.margin,item(all,oil).margin,item(all,products[8]).margin],[10,14,8]);
 });

 await t.test('the six right-inclusive price bands and all admin presets match the app and reject stale suggestions',async()=>{
  const b=await book(),custom=[14.25,12.25,11.25,10.25,9.25,8.25];
  assert.deepEqual(b.presets,{high:[14,12,11,10,9,8],balanced:[12,10,9,8,7,6],smart:[10,8,7,6.5,6,5]});
  for(const [preset,rates] of Object.entries({...b.presets,custom})){
   const plan=bands(preset,rates,skin);
   const proposal=await review(plan);
   assert.equal(proposal.rows.length,products.length);
   for(const [i,pid] of products.entries()){
    const r=change(proposal,pid),base=samples[i],rate=ruleRate(base,plan,b);
    assert.deepEqual([r.margin,r.after],[rate,priceAt(base,rate)]);
   }
   assert.deepEqual([16,4,17,12,13,14,18,19,20,21,22,9].map(i=>change(proposal,products[i]).margin),
    rates.flatMap(x=>[x,x]));
  }
  const rule=bands('custom',custom,skin);
  for(const invalid of [{...rule,preset:'high'},{...rule,coreOnly:null},{...rule,lowerOnly:'true'}, {...rule,product:rose},
   {...rule,preset:'nope'},...[[5,6,7,8,9],[5,6,7,8,9,10,11],[5,6,7,8,9,'10'],[5,6,7,8,9,10.333],
     [4,6,7,8,9,10],[5,6,7,8,9,16]].map(rates=>({...rule,rates}))])await assert.rejects(review(invalid));
  const {category,...saved}=bands('smart',b.presets.smart,skin);
  const templated=await prefer({kind:'save',name:'ثابت',category,rule:saved});
  const original=templated.templates.find(x=>x.name==='ثابت');
  const old=await review(rule);
  await c.as('admin');
  await c.save('limits',null,{min:5,max:15,supervisor_price_presets:{...b.presets,smart:[11,8,7,6.5,6,5]}});
  await assert.rejects(apply(rule,old.revision),/المعاينة/);
  await assert.rejects(review({...saved,category}),/الشرائح/);
  const refreshed=await book();
  assert.deepEqual(savedBandRule(original.rule,refreshed),{...saved,preset:'custom'});
  const changed=await save({...rule,coreOnly:true});
  assert.equal(item(changed,products[5]).margin,12.25);
  assert.equal(item(changed,first).margin,item(refreshed,first).margin);
  const cheaper=await save({...savedBandRule(original.rule,refreshed),category,lowerOnly:true,coreOnly:true});
  assert.equal(item(cheaper,products[5]).margin,8);
  assert.equal(item(cheaper,first).margin,item(refreshed,first).margin);
 });

 await t.test('optional bands include both boundaries, lower-only compares whole liras, and empty or fully protected plans cannot save',async()=>{
  const all=await save(pct(10,skin));
  const plan=strategy('balanced',skin);
  const core={...plan,coreOnly:true};
  const lower={...plan,lowerOnly:true};
  const both={...core,lowerOnly:true};
  const ids=p=>p.rows.map(x=>x.id).sort();
  const selected=await review(core);
  assert.deepEqual(ids(selected),[products[11],products[5],products[12]].sort());
  assert.deepEqual((await review({...plan,coreOnly:false,lowerOnly:false})).rows,(await review(plan)).rows);
  const cheaper=await review(lower);
  assert.deepEqual(ids(cheaper),products.filter((_,i)=>samples[i]>1750).sort());
  assert.equal(cheaper.rows.every(x=>x.after<x.before),true);
  assert.equal(change(await review({...strategy('fast',skin),lowerOnly:true}),products[16]),undefined,
   'a different percentage that rounds to the very same price must not replace the previous rate');
  const one=await review(both);
  assert.deepEqual(ids(one),[products[12]]);
  await assert.rejects(apply(core,one.revision),/المعاينة/);
  const after=await apply(both,one.revision);
  assert.equal(item(after,products[12]).margin,9.6);
  for(const row of all.products)if(row.id!==products[12])assert.deepEqual(item(after,row.id),row);
  for(const emptyPlan of [both,{...core,category:care}]){
   const empty=await review(emptyPlan);
   assert.deepEqual(empty.rows,[]);
   await assert.rejects(apply(emptyPlan,empty.revision),/لا توجد/);
  }
  await pin('category',skin,true);
  const reserved=await review(core);
  assert.equal(reserved.rows.length,3);
  assert.equal(reserved.rows.every(x=>x.protected&&x.before===x.after),true);
  await assert.rejects(apply(core,reserved.revision),/لا توجد/);
  await pin('category',skin,false);
  await limits(10.01,11.37);
  const limited=await review(plan);
  assert.deepEqual([change(limited,first).margin,change(limited,products[4]).margin,change(limited,products[8]).margin],[11.37,11,10.01]);
  assert.deepEqual((await review(lower)).rows,[],'invalid old prices have no comparison basis');
  await limits(5,15);
  await save(bands('high',(await book()).presets.high));
 });

 await t.test('product and category pins survive templates, bulk changes, new products and a tighter administration ceiling',async()=>{
  await save(amount(50));
  const lock=await pin('product',rose,true);
  const locked=await pin('category',skin,true);
  assert.equal(item(lock).locked,true);
  const imported=await add('Added after pin',2580,skin);
  for(const plan of [inherit,amount(51),amount(12,first)])await assert.rejects(review(plan),/تثبيت/);
  const plan=pct(11);
  const p=await review(plan);
  assert.deepEqual(change(p),{id:rose,margin:8.333333333333,before:650,after:650,protected:true});
  assert.equal(change(p,oil).protected,false);
  assert.equal(change(p,imported).protected,true);
  assert.equal(change(p,imported).after,2838);
  const changed=await apply(plan,p.revision);
  assert.deepEqual([changed.margin,item(changed,oil).custom,item(changed,oil).before,item(changed).before],[11,false,333,650]);
  assert.equal(item(changed,imported).before,2838);
  for(const pid of products)assert.equal(item(changed,pid).margin,item(locked,pid).margin);
  const future=await add('Future regular',400,care);
  assert.deepEqual([item(await book(),future).before,item(await book(),future).custom],[444,false]);
  const template=await prefer({kind:'save',name:'فريق البيع',category:care,rule:{kind:'strategy',strategy:'fast'}});
  const rule=template.templates.find(x=>x.category===care).rule;
  const adjustment=await save({...rule,category:care});
  assert.equal(item(adjustment).before,650);
  assert.equal(item(adjustment,oil).margin,8);
  assert.equal(item(adjustment,first).margin,14);
  await limits(10,12);
  const corrected=await review(pct(11.25));
  assert.deepEqual([change(corrected).protected,change(corrected).before,change(corrected).after],[true,null,null]);
  const after=await apply(pct(11.25),corrected.revision);
  assert.equal(item(after).before,null);
  assert.equal(item(after,oil).before,334);
  await limits(5,15);
  await pin('category',skin,false);
  await pin('product',rose,false);
  assert.equal(item(await book()).before,650);
 });

 await t.test('floor and cap are exact, even for an amount whose allowed percentage has a fractional cent',async()=>{
  await limits(7.5,12.5);
  for(const cash of [24.97,41.63])await assert.rejects(review(amount(cash,odd)),/حدود/);
  for(const cash of [24.98,33.33,41.62])await assert.rejects(review(amount(cash,odd)),/صحيحاً/);
  for(const cash of [25,33,41]){
   const applied=await save(amount(cash,odd));
   assert.equal(item(applied,odd).before,333+cash);
  }
  await assert.rejects(review(amount(100,products[3])),/صحيحاً/);
  assert.equal(item(await save(amount(100.01,products[3])),products[3]).before,1100);
  await limits(10,10);
  const fixed=await save(strategy('fast',skin));
  assert.deepEqual([item(fixed,first).margin,item(fixed,odd).before],[10,366]);
  await assert.rejects(review(inherit),/نسبة الفريق/);
  await limits(5,15);
 });

 await t.test('price refresh, permissions, a competing save, a new product or a pin invalidate stale confirmation',async()=>{
  const plan=pct(12.5,care);
  const pair=async()=>{const b=await book();return [b.revision,(await preview(plan,b.revision)).revision];};
  const stale=async run=>{
   const [before,confirmation]=await pair();
   await run();
   await assert.rejects(preview(plan,before),/تغيّرت/);
   await assert.rejects(apply(plan,confirmation),/المعاينة/);
  };
  await stale(()=>raw('update products set price=301 where id=$1',[oil]));
  await stale(()=>save(amount(52)));
  await stale(()=>add('New care',500,care));
  await stale(()=>pin('category',care,true));
  await stale(()=>pin('category',care,false));
  await stale(()=>limits(6,14));
  const [before,confirmation]=await pair();
  await raw('update sales_teams set active=false where id=$1',[teams.A]);
  await assert.rejects(preview(plan,before));
  await assert.rejects(apply(plan,confirmation));
  await raw('update sales_teams set active=true where id=$1',[teams.A]);
  await limits(5,15);
 });

 await t.test('the normal book is distinct from offers and a percentage reset leaves hidden and unrelated exceptions untouched',async()=>{
  const concealed=await add('Currently unpublished',210,care,false);
  await call('sup','select commerce_set_margins($1,$2,$3)',[teams.A,[concealed],13.75]);
  await save(amount(50));
  await call('admin','select admin_save_offer(null,$1)',[JSON.stringify({
    title:'خصم',scope:'products',product_ids:[rose],discount_type:'percent',discount_value:10,active:true})]);
  assert.equal(item(await book()).before,650);
  assert.equal((await quote('Mira',cart)).items[0].price,585);
  assert.equal((await quote('sup',cart)).items[0].price,540);
  const updated=await save(pct(11));
  assert.equal(item(updated).before,666);
  assert.equal(item(updated).custom,false);
  assert.equal(await c.count('select count(*) n from team_product_margins where team_id=$1 and product_id=$2 and margin=13.75',[teams.A,concealed]),1);
  await archived.assertPreserved();
  assert.deepEqual(await snapshot(previous),unchanged);
 });

 await t.test('no overflow at financial scale and no silent approximation for a free or too-large product',async()=>{
  const expensive=await add('Large',6000000000.01,skin);
  const max=await add('Ceiling',9999999999.99,skin);
  const free=await add('Free',0,skin);
  await assert.rejects(review(amount(1,free)));
  await assert.rejects(review(amount(550000000.01,max)),/يتجاوز/);
  await assert.rejects(review(pct(10)),/يتجاوز/);
  const large=await save(amount(500000000.99,expensive));
  assert.equal(item(large,expensive).before,6500000001);
 });
});
