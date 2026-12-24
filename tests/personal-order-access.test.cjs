// personal_order_access (20261224012000): what the app's shell reads at every opening. It is the balance purchase context
// without its products and areas (1.7 MB for the whole catalogue): every other key, and every refusal, stays the same.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('the light balance context equals the full one without its products and areas',async t=>{
 const c=await company('acc');
 try{
  const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
  const offer=data=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({starts_at:iso(-day),active:true,...data})]);
  await c.marketer('mary',id(301),id(302),'ماري','0911000301',c.teams.A,'sup');
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,personal_orders_enabled:true})]);
  const roles=['mary','sup','supB','manager','deputy','admin','cap1'];
  const ask=(role,sql)=>c.call(role,sql).then(value=>({value}),error=>({error:error.message}));
  const without=({value,error})=>{if(error)return {error};const {products,areas,...rest}=value;return {value:rest,hadProducts:Array.isArray(products)&&Array.isArray(areas)};};
  const same=async label=>{
   for(const role of roles)for(const [full,light] of [['personal_order_context()','personal_order_access()'],['personal_order_context()','personal_order_access(false)'],['personal_order_context()','personal_order_access(null)'],
    ['supervisor_personal_order_context()','personal_order_access(true)']]){
    const was=without(await ask(role,`select ${full}`)),is=await ask(role,`select ${light}`);
    assert.deepEqual(is.value,was.value,`${label}: ${role} ${light}`);assert.equal(is.error,was.error,`${label}: ${role} ${light}`);
    if(was.value)assert.ok(was.hadProducts);
   }
  };
  await t.test('it exists, for signed-in accounts only',async()=>{
   assert.equal((await ask('mary','select personal_order_access()')).value?.enabled,true);
   await c.db.exec('reset role;set role anon');await assert.rejects(c.one('select personal_order_access()'),/permission denied/);
  });
  await t.test('with no offer',()=>same('no offer'));
  await t.test('with basket tiers, quantity discounts, an ended one and one for customers',async()=>{
   await offer({title:'حد',kind:'basket',min_total:200,discount_type:'amount',discount_value:10,channels:['personal']});
   await offer({title:'توصيل',kind:'basket',min_total:900,free_delivery:true,channels:['personal']});
   await offer({title:'هدية',kind:'basket',min_total:300,gift_product_id:id(4),get_qty:1,channels:['personal']});
   await offer({title:'كمية',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'amount',discount_value:5,min_qty:3,channels:['personal']});
   await offer({title:'كمية أكبر',kind:'discount',scope:'products',product_ids:[id(1),id(4)],discount_type:'percent',discount_value:10,min_qty:5,channels:['personal']});
   await offer({title:'زبائن',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,channels:['customer']});
   await same('offers');
   const mary=(await ask('mary','select personal_order_access()')).value;
   assert.ok(mary.offers.length>=4&&mary.basket_offers.length===1,JSON.stringify(mary));
   assert.ok(!('products' in mary)&&!('areas' in mary));
   await c.raw("update product_offers set ends_at=now()-interval '1 minute' where title='كمية أكبر'");await same('one ended');
  });
  await t.test('a price outside the limits, a margin of her team, a hidden product, a balance and a held purchase',async()=>{
   await c.raw('insert into team_product_margins(team_id,product_id,margin) values($1,$2,12)',[c.teams.A,id(1)]);await same('margin');
   await c.raw('update products set app_published=false where id=$1',[id(4)]);await same('hidden product');
   await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'اختبار')",[id(303),c.who('mary').uid]);await same('balance');
   const items=JSON.stringify([{product_id:id(1),qty:1}]);
   const q=await c.call('mary','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,items]);
   await c.one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(304),q.revision,c.teams.A,c.area,JSON.stringify({name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي',note:''}),items]);
   await same('held');assert.ok(Number((await ask('mary','select personal_order_access()')).value.held)>0);
  });
  await t.test('switched off, two teams, a closed team, a suspended member, the project in maintenance',async()=>{
   await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,personal_orders_enabled:false})]);await same('off');
   await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);await same('two teams');
   await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);await same('closed team');
   await c.raw('update sales_teams set active=true where id=$1',[c.teams.A]);
   await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.mary]);await same('suspended');
   await c.raw('update owner_private.runtime_state set maintenance=true where id');await same('maintenance');
  });
 }finally{await c.db.close();}
});
