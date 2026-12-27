const {test}=require('node:test');
const assert=require('node:assert/strict');
test('membership controls require full administration and respect approved, suspended and inactive-team states',async()=>{
 const {userSheet}=await import('../console-users.js');
 const member={id:'member',role:'marketer',name:'مسوّقة',user_id:'user',status:'approved',team:{id:'team',name:'الفريق',active:true}};
 const allowed={canApproveMembership:true};
 assert.match(userSheet(member,allowed),/data-action="user-suspend-membership"/);
 assert.doesNotMatch(userSheet(member),/data-action="user-(?:suspend|reactivate)-membership"/,'a scoped/read-only view gets no membership action');
 assert.match(userSheet({...member,status:'suspended'},allowed),/data-action="user-reactivate-membership"/);
 assert.doesNotMatch(userSheet({...member,status:'suspended'},allowed),/data-action="user-approve-membership"/,'reactivation retains the original membership');
 const disabledTeam={...member,team:{...member.team,active:false}};
 assert.match(userSheet(disabledTeam,allowed),/data-action="user-suspend-membership"/,'suspension is still available for an inactive team');
 assert.doesNotMatch(userSheet({...disabledTeam,status:'suspended'},allowed),/data-action="user-reactivate-membership"/);
 assert.match(userSheet({...disabledTeam,status:'suspended'},allowed),/يلزم تفعيل الفريق أولًا/);
 for(const status of ['pending','rejected','no_team'])assert.doesNotMatch(userSheet({...member,status},allowed),/data-action="user-(?:suspend|reactivate)-membership"/);
});
test('new console explains incomplete coverage and does not infer cash or membership approval',async()=>{
 const {blankData,attention,areaReady,orderState,searchResults}=await import('../console-model.js');
 const d=blankData();Object.assign(d,{settings:{supervisor_min:5,supervisor_max:15},provinces:[{id:'p',active:true,name:'محافظة اختبار'}],areas:[{id:'a',province_id:'p',captain_id:'c',active:true}],captains:[{id:'c',active:true,warehouse_id:'w'}],warehouses:[{id:'w',name:'مصدر'}],memberships:[{id:'m',name:'عضوية اختبار',status:'pending'}],operations:{waiting:[],waiting_count:201,reservations:[]}});
 assert.equal(areaReady(d.areas[0],d),true);
 assert.equal(attention(d).find(x=>x.id==='waiting').title,'201 طلب بلا كابتن','full waiting count, not truncated waiting rows');
 assert.equal(attention(d).find(x=>x.id==='pending').route,'teams');
 d.captains[0].active=false;
 assert.equal(areaReady(d.areas[0],d),false);assert.ok(attention(d).some(x=>x.id==='gaps'));
 assert.deepEqual(orderState({status:'new',order_source:'marketer_app'}),['بلا كابتن','amber']);
 assert.deepEqual(orderState({status:'delivered'}),['تم التسليم','green']);
 assert.equal(searchResults(d,'منتج غير موجود').length,0);
});
test('read errors fail the complete load; a missing finance response never becomes a zero ledger',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const client={rpc:async name=>({data:name==='commerce_admin_data'?{}:[],error:null}),from:table=>{const q={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:[],error:table==='captain_balances'?{message:'finance unavailable'}:null}),limit:async()=>({data:[],error:null})};return q;}};
 await assert.rejects(new ConsoleBackend(client).load(),{message:'تعذّرت قراءة البيانات. يمكن إعادة المحاولة.',original:'finance unavailable'});
});
test('captain payment summaries ignore late reads from replaced sessions and older refreshes',async t=>{
 const {blankCaptainRequests,captainRequestsController}=await import('../console-captain-requests.js');
 const document={addEventListener(){},querySelector(){return null;}};
 Object.defineProperty(globalThis,'document',{configurable:true,value:document});
 t.after(()=>{delete globalThis.document;});
 let session=1;
 const requests=[];
 const state={user:{id:'first'},route:'home',captainRequests:blankCaptainRequests()};
 const backend={rpc:()=>new Promise(resolve=>requests.push(resolve))};
 const controller=captainRequestsController({state,backend,session:()=>session});
 const response=count=>({rows:[],counts:{pending:count},pending_total:count*100,pending_by_captain:{captain:{count}}});

 const previousSession=controller.loadSummary();
 session++;
 state.user={id:'second'};
 state.captainRequests=blankCaptainRequests();
 requests[0](response(7));
 await previousSession;
 assert.equal(state.captainRequests.pendingBy,null);

 const previous=controller.loadSummary();
 const latest=controller.loadSummary();
 requests[2](response(2));
 await latest;
 requests[1](response(3));
 await previous;
 assert.deepEqual(state.captainRequests.summary,{count:2,total:200});
});
test('server supplied names and descriptions remain text, not markup',async()=>{
 const {blankData}=await import('../console-model.js'),{catalogue}=await import('../console-views.js');
 const d=blankData();d.products=[{id:'test',name:'<img src=x onerror=alert(1)>',price:11,app_published:false}];
 const html=catalogue({data:d,query:'',filters:{}});
 assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img src=x'));
});
test('product editor submits one complete catalogue record with a stable creation id',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const {editForm}=await import('../console-forms.js');
 const {blankData}=await import('../console-model.js');
 const form=editForm('new-product',null,blankData());
 for(const field of ['name','description','category_id','price','price_usd','max_order_qty','marketer_points','supervisor_points','cost','cost_usd'])
  assert.ok(form.includes('name="'+field+'"'),field);
 assert.ok(form.includes('media-add'));
 const calls=[],backend=new ConsoleBackend({rpc:async(name,args)=>{calls.push({name,args});return {data:args.p_id};}});
 const data={name:'Rose',media:[],price:'10',price_usd:'2',cost:'4',cost_usd:'1',marketer_points:'3',supervisor_points:'2',max_order_qty:'1'};
 await backend.saveProduct('same-id',true,data);
 await backend.saveProduct('same-id',true,data);
 assert.deepEqual(calls[0],calls[1]);
 assert.equal(calls[0].args.p_data,data);assert.equal(calls[0].name,'commerce_save_product');
});
test('standalone menu has one internal destination per section', async () => {
  const {ROUTES, blankData} = await import('../console-model.js');
  const {shell, renderPage} = await import('../console-views.js');
  const {blankStock,blankInvoices} = await import('../console-stock.js');
  const {blankTransfers} = await import('../console-transfers.js');
  const {blankShipping} = await import('../console-shipping.js');
  const state = {data:blankData(),route:'home',loaded:true,filters:{},query:'',stock:blankStock(),invoices:blankInvoices(),transfers:blankTransfers(),shipping:blankShipping()};
  const html = shell(state);
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
  const ids = ROUTES.map(([id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ROUTES.map(r => r[1])).size, ids.length);
  // Check the complete permission catalogue and the dashboard's visible reading order separately. Close sections share one
  // entry, which names them all: «orders» alone, «finance captain-requests custody-reconciliation» as tabs of one page.
  const entries = [...nav.matchAll(/href="\/console#([^"]+)" class="nav-item [^"]*" data-routes="([^"]+)"/g)].map(m => [m[1], m[2].split(' ')]);
  assert.deepEqual(entries.flatMap(([, behind]) => behind).sort(), [...ids].sort());
  assert.ok(entries.every(([first, behind]) => first === behind[0]), 'an entry leads to the first of its sections');
  assert.deepEqual(entries.map(([, behind]) => behind.join(' ')), [
    'home',
    'orders', 'coverage', 'shipping',
    'catalogue', 'stock', 'wait-supply', 'invoices', 'transfers peer-stock peer-cash',
    'teams leadership', 'staff training', 'followups decisions rounds versions', 'incentives incentive-settings',
    'finance captain-requests custody-reconciliation', 'financial-statements', 'rewards pickups', 'profitability',
    'goals my-goals', 'points', 'investments', 'ad-funding',
    'settings', 'activity', 'diagnostics'
  ]);
  const restricted = shell({...state,route:'orders',routes:ROUTES.filter(([id])=>['orders','shipping'].includes(id))});
  const allowed = restricted.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...allowed.matchAll(/href="\/console#([^"]+)"/g)].map(m=>m[1]), ['orders','shipping']);
  for (const route of ids) {
    const page = renderPage({...state, route});
    assert.doesNotMatch(page, /\/console\/work|href="\/admin|data-value="work-/);
  }
});

test('the coverage editor has explicit execution types and captain settings only list local delivery',async()=>{
 const {editForm}=await import('../console-forms.js');
 const {coverageEditor}=await import('../console-coverage.js');
 const {blankData}=await import('../console-model.js');
 const data={...blankData(),provinces:[{id:'p',name:'دمشق',active:true}],captains:[{id:'c',name:'كابتن',active:true,warehouse_id:'w'}],
  warehouses:[{id:'w',name:'South'}],areas:[{id:'a',name:'مزة',province_id:'p',captain_id:'c'},
   {id:'b',name:'ميدان',province_id:'p',captain_id:'other'},{id:'s',name:'شحن',province_id:'p',captain_id:'c',fulfillment_mode:'shipping'}]};
 const creation=coverageEditor({options:{companies:[]},area:null,bulk:false,province:'p'},data);
 assert.match(creation,/name="fulfillment_mode" value="delivery"/);
 assert.match(creation,/name="fulfillment_mode" value="shipping"/);
 for(const field of ['captain_id','province_id','delivery_fee','shipping_company_id','officer_fee','shipping_fee']){
  assert.ok(creation.includes('name="'+field+'"'),field);
 }
 const editor=editForm('captain-areas','c',data);
 assert.match(editor,/value="a" checked/);
 assert.match(editor,/value="b" +disabled/);
 assert.doesNotMatch(editor,/value="s"/);
});
test('place names stay short enough to read whole in the apps: governorates up to 40 characters, areas up to 60',async()=>{
 const {editForm}=await import('../console-forms.js');
 const {coverageEditor}=await import('../console-coverage.js');
 const {blankData}=await import('../console-model.js');
 const data={...blankData(),provinces:[{id:'p',name:'دمشق',active:true}],areas:[]};
 assert.match(editForm('province',null,data),/name="name"[^>]*maxlength="40"/);
 assert.match(coverageEditor({options:{companies:[]},area:null,bulk:false},data),/name="name"[^>]*maxlength="60"/);
});
test('order actions follow the server transition rules and keep blocked settlement paths visible',async()=>{
 const {orderActions}=await import('../console-model.js');
 const kinds=o=>orderActions(o).run.map(a=>a.kind+(a.param?':'+a.param:''));
 const app=s=>({order_source:'marketer_app',status:s}),legacy=s=>({order_source:'admin',status:s});
 assert.deepEqual(kinds(app('assigned')),['status:in_delivery','status:no_answer','status:closed','status:other','deliver','cancel','note']);
 assert.ok(!kinds(app('in_delivery')).includes('status:in_delivery'),'the current status is not offered again');
 assert.deepEqual(kinds(app('new')),['cancel','note'],'an unassigned order can only be cancelled or annotated; assignment has its own button');
 assert.equal(orderActions(app('other')).run.find(a=>a.param==='other')?.note,undefined,'the note status is not offered while already in it');
 assert.equal(orderActions(app('assigned')).run.find(a=>a.param==='other').note,'required');
 // Cancelled marketer orders can be restored. Delivered ones still use the return path.
 const cancelled=orderActions(app('cancelled')),delivered=orderActions(app('delivered'));
 assert.deepEqual(cancelled.run.map(a=>a.kind),['restore','note']);assert.deepEqual(cancelled.blocked,[]);
 const transferred=orderActions({...app('cancelled'),restore_block:'الشحنة حُوّلت إلى طلب آخر'});
 assert.deepEqual(transferred.run.map(a=>a.kind),['note']);assert.match(transferred.blocked[0].reason,/حُوّلت إلى طلب آخر/);
 assert.deepEqual(delivered.run.map(a=>a.kind),['return','note']);assert.equal(delivered.run[0].note,'required');assert.equal(delivered.blocked.length,0);
 // Older (non marketer-app) orders keep restore and return.
 assert.ok(kinds(legacy('cancelled')).includes('restore'));assert.ok(kinds(legacy('delivered')).includes('return'));
 assert.deepEqual(orderActions(legacy('returned')).run.map(a=>a.kind),['note']);
 // A cancelled personal (wallet) order released its hold and is not restored; a delivered one opens the return dialog.
 const wallet=s=>({order_source:'personal_wallet',status:s}),walletCancelled=orderActions(wallet('cancelled'));
 assert.deepEqual(walletCancelled.run.map(a=>a.kind),['note']);assert.match(walletCancelled.blocked[0].reason,/الرصيد/);
 assert.ok(kinds(wallet('delivered')).includes('return'));
});
test('a button that changes the state of an order says that it records it, and only one button writes a note',async()=>{
 const {orderActions}=await import('../console-model.js');
 const run=orderActions({order_source:'marketer_app',status:'assigned'}).run,states=run.filter(a=>a.kind==='status');
 assert.deepEqual(states.map(a=>a.label),['سجّل: قيد التوصيل','سجّل: لم يرد','سجّل: مغلق','سجّل: ملاحظة أخرى']);
 assert.equal(run.find(a=>a.kind==='note').label,'كتابة ملاحظة');
 assert.equal(new Set(run.map(a=>a.icon)).size,run.length,'no two actions of one order share an icon');
});
test('order actions call the matching server function and never invent a transition',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const calls=[];const backend=new ConsoleBackend({rpc:async(name,args)=>{calls.push([name,args]);return {data:null,error:null};}});
 await backend.orderAction('o','status','no_answer','  لم يرد  ');
 await backend.orderAction('o','deliver','','');
 await backend.orderAction('o','cancel','','سبب');
 await backend.orderAction('o','restore','','');
 await backend.orderAction('o','return','','x',false);
 await backend.orderAction('o','note','','');
 assert.deepEqual(calls,[
  ['set_order_status',{p_order:'o',p_status:'no_answer',p_note:'لم يرد'}],
  ['deliver_order',{p_order:'o',p_note:null}],
  ['cancel_order',{p_order:'o',p_note:'سبب'}],
  ['restore_order',{p_order:'o',p_note:null}],
  ['return_order',{p_order:'o',p_restock:false,p_note:'x'}],
  ['set_order_note',{p_order:'o',p_note:null}]]);
 await assert.rejects(backend.orderAction('o','delete',''),/غير معروف/);
 const failing=new ConsoleBackend({rpc:async()=>({data:null,error:{message:'الطلب مغلق'}})});
 await assert.rejects(failing.orderAction('o','cancel',''),/الطلب مغلق/);
});
test('the order sheet renders actions as text-safe buttons with the order identity',async()=>{
 const {orderSheet}=await import('../console-forms.js'),{blankData}=await import('../console-model.js');
 const d=blankData();
 const html=orderSheet({id:'11111111-1111-1111-1111-111111111111',order_no:7,status:'assigned',order_source:'marketer_app',customer_name:'<b>x</b>',customer_phone:'0911111111',total:1,delivery_fee:0},d);
 assert.ok(html.includes('data-action="order-act" data-value="11111111-1111-1111-1111-111111111111:deliver:"'));
 assert.ok(html.includes('data-value="11111111-1111-1111-1111-111111111111:status:in_delivery"'));
 assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;')&&!html.includes('<b>x</b>'));
 const closed=orderSheet({id:'i',order_no:8,status:'delivered',order_source:'marketer_app',customer_name:'a',customer_phone:'1',total:1,delivery_fee:0},d);
 assert.ok(closed.includes('data-value="i:return:"'),'a delivered app order offers the return');
 const cancelledOrder={id:'j',order_no:9,status:'cancelled',order_source:'marketer_app',customer_name:'a',customer_phone:'1',total:1,delivery_fee:0};
 const cancelledSheet=orderSheet({...cancelledOrder,can_restore_reassign:true},d);
 assert.ok(cancelledSheet.includes('data-value="j:restore:"'));
 assert.ok(cancelledSheet.includes('data-value="order-restore-captain:j"'));
 const blocked=orderSheet({...cancelledOrder,restore_block:'الشحنة حُوّلت إلى طلب آخر'},d);
 assert.ok(!blocked.includes(':restore:')&&blocked.includes('غير متاح'));
});
test('order drafts validate early, send exactly what was quoted and never trust the browser for prices',async()=>{
 const {newOrderDraft,draftPayload,orderCreateSheet,quoteView}=await import('../console-order-create.js'),{blankData}=await import('../console-model.js');
 const d=blankData();
 Object.assign(d,{provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:null}],
  products:[{id:'x1',name:'<b>وردة</b>',price:100,active:true,app_published:true,marketer_profit_cap:20,max_order_qty:3},{id:'x2',name:'مخفي',price:5,active:true,app_published:false,marketer_profit_cap:null},{id:'x3',name:'موقوف',price:5,active:false}],
  memberships:[{id:'m1',name:'مسوّقة',status:'approved',team_id:'t1'},{id:'m2',name:'منتظرة',status:'pending',team_id:'t1'}],teams:[{id:'t1',name:'فريق'}]});
 const base=()=>({...newOrderDraft('req'),province:'p1',area:'a1',name:' زبون ',phone:'0941111111',address:'عنوان',lines:[{product:'x1',qty:'2',profit:'5'}]});
 // Direct orders send quantities only: the price comes from the server.
 let payload=draftPayload(base(),d);
 assert.deepEqual(payload,{mode:'direct',member:null,province:'p1',area:'a1',customer:{name:'زبون',phone:'0941111111',address:'عنوان',note:''},items:[{product_id:'x1',qty:2}]});
 // On behalf of a marketer the profit travels with each line.
 payload=draftPayload({...base(),mode:'member',member:'m1'},d);
 assert.deepEqual(payload.items,[{product_id:'x1',qty:2,profit:5}]);assert.equal(payload.member,'m1');
 const reject=(change,pattern)=>assert.match(draftPayload({...base(),...change},d).error,pattern);
 reject({mode:'member'},/المسوّقة/);reject({province:''},/المحافظة/);reject({area:''},/المنطقة/);reject({name:' '},/اسم الزبون/);
 reject({phone:'123'},/موبايل/);reject({phone:'0911111111'},/بادئة/);reject({address:'ab'},/عنوان/);
 reject({lines:[{product:'',qty:'1',profit:'0'}]},/اختيار المنتج/);
 reject({lines:[{product:'x1',qty:'1.5',profit:'0'}]},/عدد صحيح/);reject({lines:[{product:'x1',qty:'0',profit:'0'}]},/عدد صحيح/);
 reject({lines:[{product:'x1',qty:'1',profit:'0'},{product:'x1',qty:'2',profit:'0'}]},/مكرر/);
 reject({mode:'member',member:'m1',lines:[{product:'x1',qty:'4',profit:'0'}]},/الحد الأعلى/);
 reject({mode:'member',member:'m1',lines:[{product:'x1',qty:'1',profit:''}]},/ربح/);reject({mode:'member',member:'m1',lines:[{product:'x1',qty:'1',profit:'-1'}]},/ربح/);
 // The sheet offers only approved marketers, active provinces, and (for marketers) published capped products; names stay text.
 const direct=orderCreateSheet(d,base()),member=orderCreateSheet(d,{...base(),mode:'member',member:'m1'});
 assert.ok(direct.includes('&lt;b&gt;وردة&lt;/b&gt;')&&!direct.includes('<b>وردة</b>'));
 assert.ok(direct.includes('مخفي')&&!direct.includes('موقوف'),'direct orders list active products');
 assert.ok(!member.includes('مخفي')&&member.includes('name="profit"'),'marketer orders list only eligible products and ask for profit');
 assert.ok(member.includes('مسوّقة · فريق')&&!member.includes('منتظرة'));
 assert.ok(!direct.includes('name="profit"')&&direct.includes('type="submit"')&&/type="submit"[^>]*disabled/.test(direct),'no create button before a quote');
 // The quote view says whether a captain is ready.
 const quote={items:[{name:'وردة',qty:2,unit_price:100}],delivery_fee:7,total:207,revision:'r'};
 assert.match(quoteView(quote,d,'a1'),/بلا كابتن/);
 d.captains=[{id:'c1',active:true,warehouse_id:'w1'}];d.warehouses=[{id:'w1'}];d.areas[0].captain_id='c1';
 assert.match(quoteView(quote,d,'a1'),/كابتن المنطقة/);
 // The basket gift (owner, 7 December 2026): a suggestion once the basket reaches a tier, added only when picked, as one
 // {basket_gift} item after the lines; at 0, it never changes the total.
 assert.deepEqual(draftPayload({...base(),gift:'g1'},d).items,[{product_id:'x1',qty:2},{basket_gift:'g1'}],'the gift picked goes as one item after the lines');
 const gifts=[{tier_id:'t1',title:'هدية 300',min_total:300,get_qty:1,product_id:'g1',name:'زيت <الأرغان>',image:null},{tier_id:'t1',title:'هدية 300',min_total:300,get_qty:1,product_id:'g2',name:'مرطب الشفاه',image:null}];
 const below=quoteView({...quote,basket:{counted_total:200,reached:null,next:{id:'t1',title:'هدية 300',min_total:300,get_qty:1,missing:100},gifts:[],chosen:null,dropped:false}},d,'a1');
 assert.match(below,/بقي .*100.* للحصول على هدية مجانية مميزة/);assert.ok(!below.includes('order-gift'),'nothing to pick below the first tier');
 const offered=quoteView({...quote,basket:{counted_total:300,reached:{id:'t1',title:'هدية 300',min_total:300,get_qty:1},next:null,gifts,chosen:null,dropped:false}},d,'a1');
 assert.match(offered,/قيمة السلة مؤهلة للحصول على هدية مجانية مميزة/);
 assert.ok(offered.includes('data-action="order-gift" data-value="g1"')&&offered.includes('data-action="order-gift" data-value="g2"'),'each eligible gift can be picked');
 assert.ok(offered.includes('زيت &lt;الأرغان&gt;')&&!offered.includes('data-action="order-gift" data-value=""'),'names stay text; no removal before a pick');
 const picked=quoteView({...quote,items:[...quote.items,{name:'زيت الأرغان',qty:1,unit_price:0,offer:{kind:'basket',role:'free',title:'هدية 300'}}],basket:{counted_total:300,reached:{id:'t1'},next:null,gifts,chosen:'g1',dropped:false}},d,'a1');
 assert.match(picked,/aria-pressed="true"[^>]*data-value="g1"|data-value="g1"[^>]*aria-pressed="true"/);
 assert.ok(picked.includes('data-action="order-gift" data-value=""'),'a picked gift can be removed');
 assert.match(picked,/هدية<\/b>/,'the gift line carries «هدية» and 0');
 const dropped=quoteView({...quote,basket:{counted_total:300,reached:{id:'t1'},next:null,gifts,chosen:null,dropped:true}},d,'a1');
 assert.match(dropped,/لم تعد الهدية المختارة ضمن هدايا هذه السلة/);
});
test('a new order is kept on the device for the person who wrote it, for half a day, and never for another account',async()=>{
 const {newOrderDraft,orderDrafts}=await import('../console-order-create.js'),HOUR=36e5;
 const box=new Map(),store=()=>({getItem:k=>box.get(k)??null,setItem:(k,v)=>box.set(k,v),removeItem:k=>box.delete(k)});let time=1e12;
 const drafts=orderDrafts({store,now:()=>time});
 const written={...newOrderDraft('r1'),province:'p1',name:'سمر',phone:'0944',lines:[{product:'x1',qty:'3',profit:'0'}],quote:{total:5},quoted:'q',error:'خطأ'};
 drafts.keep('u1',newOrderDraft('r0'));assert.equal(box.size,0,'an empty form is no draft');
 drafts.keep('u1',written);time+=HOUR;
 const back=drafts.of('u1');
 assert.deepEqual([back.province,back.name,back.phone,back.lines],['p1','سمر','0944',[{product:'x1',qty:'3',profit:'0'}]]);
 assert.equal(back.quote,null,'the price is asked again');assert.equal(back.error,'');assert.equal(back.kept,1e12,'the form says since when');
 assert.ok(back.request&&back.request!=='r1','a draft that was never sent is a new request');
 // A lost reply: the same request id asks the server again, so the order is not made twice.
 drafts.keep('u1',{...written,sent:true});assert.deepEqual([drafts.of('u1').request,drafts.of('u1').sent],['r1',true]);
 // Emptied again, too old, damaged, or read by another account: nothing stays on the device.
 drafts.keep('u1',newOrderDraft('r1'));assert.equal(box.size,0,'a form emptied by hand');
 drafts.keep('u1',written);time+=13*HOUR;assert.equal(drafts.of('u1'),null);assert.equal(box.size,0,'half a day later');
 drafts.keep('u1',written);assert.equal(drafts.of('u2'),null);assert.equal(box.size,0,'another account erases it');
 drafts.keep('u1',written);drafts.sweep();assert.equal(box.size,1,'before anyone signs in only the age counts');time+=13*HOUR;drafts.sweep();assert.equal(box.size,0);
 for(const raw of ['{','null','{"user":"u1","at":'+time+'}','{"user":"u1","at":'+time+',"draft":{"lines":"x"}}']){for(const k of ['naturecare-new-order'])box.set(k,raw);assert.equal(drafts.of('u1'),null,raw);assert.equal(box.size,0);}
 drafts.keep('u1',written);drafts.forget();assert.equal(box.size,0);
 // A browser that keeps nothing (private mode, full storage) never breaks the form.
 const none=orderDrafts({store:()=>{throw Error('denied');}});none.keep('u1',written);none.sweep();none.forget();assert.equal(none.of('u1'),null);
});
test('administrator order creation calls the matching server function with the stored request id',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const calls=[];const backend=new ConsoleBackend({rpc:async(name,args)=>{calls.push([name,args]);return {data:name.includes('submit')?'order-id':{revision:'r'},error:null};}});
 const direct={mode:'direct',member:null,province:'p',area:'a',customer:{name:'n'},items:[{product_id:'x',qty:1}]};
 const member={...direct,mode:'member',member:'m',items:[{product_id:'x',qty:1,profit:3}]};
 await backend.quoteAdminOrder(direct);await backend.quoteAdminOrder(member);
 assert.equal(await backend.submitAdminOrder('req1','rev',direct),'order-id');await backend.submitAdminOrder('req2','rev',member);
 assert.deepEqual(calls,[
  ['commerce_admin_quote_direct_order',{p_province:'p',p_area:'a',p_items:direct.items}],
  ['commerce_admin_quote_order',{p_member:'m',p_province:'p',p_area:'a',p_items:member.items}],
  ['commerce_admin_submit_direct_order',{p_request:'req1',p_revision:'rev',p_province:'p',p_area:'a',p_customer:direct.customer,p_items:direct.items}],
  ['commerce_admin_submit_order',{p_request:'req2',p_revision:'rev',p_member:'m',p_province:'p',p_area:'a',p_customer:member.customer,p_items:member.items}]]);
});
test('pending price requests load with everything else, or the load fails; decisions follow the order source',async()=>{
 const {ConsoleBackend}=await import('../console-data.js'),{priceDecision,attention,blankData}=await import('../console-model.js');
 const make=failure=>({rpc:async name=>({data:name==='commerce_admin_data'?{}:[],error:null}),from:table=>{
  const q={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:[],error:null}),limit:async()=>({data:[],error:null}),
   then:(ok,err)=>Promise.resolve(table==='price_requests'?(failure?{data:null,error:{message:'requests unavailable'}}:{data:[{id:'r1',order_id:'o1',status:'pending'}],error:null}):{data:[],error:null}).then(ok,err)};
  return q;}});
 assert.deepEqual((await new ConsoleBackend(make(false)).load()).priceRequests,[{id:'r1',order_id:'o1',status:'pending'}]);
 await assert.rejects(new ConsoleBackend(make(true)).load(),{message:'تعذّر تحميل السجلات. يمكن إعادة المحاولة.',original:'requests unavailable'},'a failed read never looks like no requests');
 const pending={status:'pending',old_total:100,new_total:80};
 assert.deepEqual(priceDecision({order_source:'operations'},pending),{approve:true,reject:true,reason:''});
 assert.deepEqual(priceDecision({order_source:'operations'},{...pending,new_total:120}),{approve:true,reject:true,reason:''});
 const lower=priceDecision({order_source:'marketer_app'},pending);
 assert.equal(lower.approve,true);assert.equal(lower.reject,true);assert.match(lower.reason,/من ربح المسوّقة/);
 const higher=priceDecision({order_source:'marketer_app'},{...pending,new_total:120});
 assert.equal(higher.approve,false);assert.equal(higher.reject,true);assert.match(higher.reason,/زيادة السعر/);
 assert.equal(priceDecision({order_source:'operations'},{status:'approved'}),null);assert.equal(priceDecision({order_source:'operations'},undefined),null);
 const d=blankData();d.settings={};d.provinces=[{}];d.priceRequests=[{order_id:'o1'},{order_id:'o2'}];
 const item=attention(d).find(x=>x.id==='pricing');assert.equal(item.title,'طلبا تعديل سعر بانتظار القرار');assert.equal(item.filter,'pricing');
});
test('the order sheet shows a captain price request with decisions that match the order source',async()=>{
 const {orderSheet}=await import('../console-forms.js'),{blankData}=await import('../console-model.js');
 const d=blankData();d.priceRequests=[{id:'r1',order_id:'o1',status:'pending',old_total:100,new_total:80,reason:'<b>اتفقنا</b>'}];
 const order=source=>({id:'o1',order_no:5,status:'in_delivery',order_source:source,customer_name:'a',customer_phone:'1',total:100,delivery_fee:0});
 const direct=orderSheet(order('operations'),d),app=orderSheet(order('marketer_app'),d);
 assert.ok(direct.includes('data-value="r1:approve"')&&direct.includes('data-value="r1:reject"'));
 assert.ok(app.includes('data-value="r1:approve"')&&app.includes('من ربح المسوّقة'),'a lower total on a marketer order can be approved, from her profit');
 d.priceRequests[0].new_total=130;
 const raised=orderSheet(order('marketer_app'),d);
 assert.ok(!raised.includes('data-value="r1:approve"')&&raised.includes('data-value="r1:reject"')&&raised.includes('زيادة السعر'),'a higher total can only be rejected');
 d.priceRequests[0].new_total=80;
 assert.ok(direct.includes('&lt;b&gt;اتفقنا&lt;/b&gt;')&&!direct.includes('<b>اتفقنا</b>'));
 d.priceRequests=[];assert.ok(!orderSheet(order('operations'),d).includes('price-decide'));
});
test('the administration quote shows the basket tier it took and what still reaches the next one',async()=>{
 const {quoteView}=await import('../console-order-create.js'),{blankData}=await import('../console-model.js');
 const d={...blankData(),areas:[{id:'a1',active:true,province_id:'p1',delivery_fee:7}]};
 const quote={items:[{name:'وردة',qty:5,unit_price:110}],items_total:550,delivery_fee:7,discount:50,delivery_discount:7,total:500,revision:'r',
  offer:{id:'t1',title:'خصم <400>',label:'خصم <400>',kind:'percent',value:10,free_delivery:true},offer_next:{id:'t2',title:'خصم 600',min_total:600,missing:100,discount_type:'amount',discount_value:100,free_delivery:false}};
 const view=quoteView(quote,d,'a1');
 assert.match(view,/عرض الإدارة · خصم &lt;400&gt;[\s\S]*-50/);
 assert.match(view,/توصيل مجاني \(عرض الإدارة\)[\s\S]*-7/);
 assert.match(view,/بقي [\s\S]*100[\s\S]* للحصول على خصم [\s\S]*100/);
});
