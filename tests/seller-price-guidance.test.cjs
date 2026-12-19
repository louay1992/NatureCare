const {test} = require('node:test');
const assert = require('node:assert/strict');
const {company,id} = require('./goals-fixture.cjs');

test('advisory bands, opt-in open prices and seller-only comparisons',async t=>{
 const c=await company('grd');
 t.after(()=>c.db.close());
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const product=id(1), other=id(4);
 const get=async who=>c.call(who,'select '+(who==='sup'?'supervisor_storefront_catalog':'commerce_catalog')+'()');
 const evidence=who=>c.call(who,'select seller_price_evidence()');
 const settings=async()=> (await c.call('admin','select admin_catalogue()')).price_guidance;
 const save=(v,who='admin')=>c.call(who,'select admin_save_price_guidance($1::jsonb)',[JSON.stringify(v)]);
 const initial=await settings();
 assert.equal(initial.bands.length,7);
 assert.deepEqual((await get('sup')).price_guidance,initial);
 await assert.rejects(save(initial,'m1'),/صلاحية/);
 await assert.rejects(save(initial,'sup'),/صلاحية/);
 for (const bands of [[[null,50,20]],[[null,-1,1]],[[5,1,2],[5,1,2],[null,1,2]],[[1,1,2]],[[null,1.001,5]]])
  await assert.rejects(save({...initial,bands}));
 await assert.rejects(save({...initial,open:[product]}),/أكّد/);
 const prior=(await get('m1')).products.find(x=>x.id===product);
 const config={...initial,open:[product],confirm_open:true,skip:[other],categories:[prior.category_id],bands:[[500,30,50],[null,10,15]]};
 const saved=await save(config);
 assert.equal(saved.revision,2);
 await assert.rejects(save(config),/تغيّرت/);
 assert.deepEqual((await get('m1')).price_guidance,saved);
 for(const who of ['m1','sup']){
   const products=(await get(who)).products;
   const p=products.find(x=>x.id===product);
   const oil=products.find(x=>x.id===other);
   assert.ok(oil.max_profit<oil.price);
   assert.equal(p.max_profit,9999999999.99-p.price);
   await c.call(who,'select marketer_save_profit($1,$2)',[product,2*p.price]);
   assert.deepEqual((await evidence(who)).bases[product],[p.price,2*p.price]);
   const rows=[{id:product,price:p.price,cap:p.max_profit,previous:2*p.price,amount:p.price}];
   await c.call(who,'select marketer_save_profits_bulk($1,true)',[JSON.stringify(rows)]);
   assert.deepEqual((await evidence(who)).bases[product],[p.price,p.price]);
 }
 assert.deepEqual((await evidence('m1')).ranges,{});
 await c.call('m1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:product,qty:1,profit:220}])]);
 for (let i=2;i<=3;i++) await c.marketer('m'+i,id(60+i),id(70+i),'Seller '+i,'093300007'+i,c.teams.A,'sup');
 for(let i=0;i<9;i++) await c.sell('m'+(1+i%2),id(810+i));
 assert.deepEqual((await evidence('m1')).ranges,{});
 await c.sell('m2',id(820));
 assert.deepEqual((await evidence('m1')).ranges,{});
 await c.sell('m3',id(821));
 assert.deepEqual((await evidence('m1')).ranges[product],[prior.price,prior.price+2,prior.price+2,prior.price+2]);
 const personal=await c.call('m1','select seller_price_evidence(false)');
 assert.equal(personal.ranges,undefined);
 assert.deepEqual(personal.bases[product],[prior.price,prior.price]);
 await save({...saved,open:[],enabled:false});
 assert.equal((await get('m1')).products.find(x=>x.id===product).max_profit,prior.max_profit);
 await assert.rejects(c.call('m1','select marketer_save_profit($1,220)',[product]),/سقف/);
 await assert.rejects(c.call('m1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:product,qty:1,profit:220}])]));
});
