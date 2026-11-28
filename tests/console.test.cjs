const {test}=require('node:test');
const assert=require('node:assert/strict');
test('new console explains incomplete coverage and does not infer cash or membership approval',async()=>{
 const {blankData,attention,areaReady,orderState,stockRows,searchResults}=await import('../console-model.js');
 const d=blankData();Object.assign(d,{settings:{supervisor_min:5,supervisor_max:15},provinces:[{id:'p',active:true,name:'محافظة اختبار'}],areas:[{id:'a',province_id:'p',captain_id:'c',active:true}],captains:[{id:'c',active:true,warehouse_id:'w'}],warehouses:[{id:'w',name:'مصدر'}],memberships:[{id:'m',name:'عضوية اختبار',status:'pending'}],operations:{waiting:[],waiting_count:201,reservations:[{warehouse_id:'w',product_id:'x',reserved:3,on_hand:8}]},stock:[{warehouse_id:'w',product_id:'x',qty:8}]});
 assert.equal(areaReady(d.areas[0],d),true);
 assert.equal(attention(d).find(x=>x.id==='waiting').title,'201 طلب بانتظار الإسناد','full waiting count, not truncated waiting rows');
 assert.equal(attention(d).find(x=>x.id==='pending').route,'teams');
 assert.equal(stockRows(d)[0].available,5);
 d.captains[0].active=false;
 assert.equal(areaReady(d.areas[0],d),false);assert.ok(attention(d).some(x=>x.id==='gaps'));
 assert.deepEqual(orderState({status:'new',order_source:'marketer_app'}),['بانتظار الإسناد','amber']);
 assert.deepEqual(orderState({status:'delivered'}),['تم التسليم','green']);
 assert.equal(searchResults(d,'منتج غير موجود').length,0);
});
test('read errors fail the complete load; a missing finance response never becomes a zero ledger',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const client={rpc:async name=>({data:name==='commerce_admin_data'?{}:[],error:null}),from:table=>{const q={select:()=>q,order:()=>q,range:async()=>({data:[],error:table==='captain_balances'?{message:'finance unavailable'}:null}),limit:async()=>({data:[],error:null})};return q;}};
 await assert.rejects(new ConsoleBackend(client).load(),/finance unavailable/);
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
  const state = {data:blankData(), route:'home', loaded:true, filters:{}, query:''};
  const html = shell(state);
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
  const ids = ROUTES.map(([id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ROUTES.map(r => r[1])).size, ids.length);
  assert.deepEqual([...nav.matchAll(/href="\/console#([^"]+)"/g)].map(m => m[1]), ids);
  for (const route of ids) {
    const page = renderPage({...state, route});
    assert.doesNotMatch(page, /\/console\/work|href="\/admin|data-value="work-/);
  }
});

test('area creation has three fields and captain settings show ownership',async()=>{
 const {editForm}=await import('../console-forms.js');
 const {blankData}=await import('../console-model.js');
 const data={...blankData(),provinces:[{id:'p',name:'دمشق'}],captains:[{id:'c',name:'كابتن'}],
  areas:[{id:'a',name:'مزة',province_id:'p',captain_id:'c'},{id:'b',name:'ميدان',province_id:'p',captain_id:'other'}]};
 assert.deepEqual(Array.from(editForm('area',null,data).matchAll(/name="([^"]+)"/g),m=>m[1]),['name','province_id','delivery_fee']);
 const editor=editForm('captain-areas','c',data);
 assert.match(editor,/value="a" checked/);
 assert.match(editor,/value="b" +disabled/);
});
