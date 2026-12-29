const {test}=require('node:test');
const assert=require('node:assert/strict');
const {id}=require('./database-fixture.cjs');
const {investWorld}=require('./invest-fixture.cjs');
// «محفظة استثماراتي»: the investment account inside the shared ledger, its internal transfers and its deposit channels.
test('investment wallet: transfers, captain cash deposits and Sham Cash deposits',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const w=await investWorld(db),{one,as,raw,uid}=w;
  // The error a call is refused with, so a test can assert on its message and code.
  const refused=async call=>{try{await call;}catch(e){return e;}return {message:'(accepted)',code:null};};
  // Saves a settings patch as the administrator, on the revision she just read.
  const setting=async patch=>{
   await as('admin');const now=await one('select invest_admin_settings(null)');
   return one('select invest_admin_settings($1::jsonb)',[JSON.stringify({...patch,revision:now.revision})]);
  };
  await t.test('the section is switched off until the administration enables it',async()=>{
   await as('m1');
   const home=await one('select invest_home()');
   assert.equal(home.enabled,false);assert.equal(home.wallet,undefined);
  });
  await t.test('only an administrator reads the investment settings, and they start switched off',async()=>{
   await as('m1');await assert.rejects(one('select invest_admin_settings(null)'),/غير مسموح/);
   await as('admin');const settings=await one('select invest_admin_settings(null)');
   assert.deepEqual([settings.enabled,settings.settlement_enabled,settings.team_sales_policy],[false,false,'exclude']);
  });
  await t.test('an administrator switches the section on, and the revision moves forward',async()=>{
   await as('admin');const before=await one('select invest_admin_settings(null)');
   const saved=await one('select invest_admin_settings($1::jsonb)',[JSON.stringify({revision:before.revision,enabled:true})]);
   assert.deepEqual([saved.enabled,saved.revision],[true,before.revision+1]);
  });
  await t.test('a settings save based on an older revision is refused',async()=>{
   await as('admin');const now=await one('select invest_admin_settings(null)');
   await assert.rejects(one('select invest_admin_settings($1::jsonb)',[JSON.stringify({revision:now.revision-1,enabled:false})]),e=>e.code==='NC409');
   assert.equal((await one('select invest_admin_settings(null)')).enabled,true);
  });
  await t.test('a captain cannot confirm more cash than the request asked for',async()=>{
   await setting({cash_deposit_enabled:true,cash_deposit_min:10000});
   const deposit=id(901);
   await as('m1');await one('select invest_cash_deposit_submit($1,50000,$2,$3,$4,null)',[deposit,w.area,'Person m1','0911000080']);
   await as('captain');
   const error=await refused(one('select captain_confirm_invest_deposit($1,1,$2,$3)',[deposit,9000000,'خطأ إدخال']));
   assert.match(error.message,/أكبر من المطلوب/);
   assert.equal(await w.wallet('m1'),0);assert.equal(await w.custody('one'),0);
  });
  await t.test('the settlement receipt belongs to its original operator, action and mode',async()=>{
   await setting({settlement_enabled:true});
   const run=(mode='now')=>one('select invest_admin_run_settlement($1,$2)',[id(902),mode]);
   await as('admin');
   const receipt=await run();
   assert.deepEqual(await run(),receipt);
   await assert.rejects(run('closed_days'),/مختلفة/);
   await as('admin2');
   await assert.rejects(run(),/مختلفة/);
   await as('admin');
   assert.deepEqual(await run(),receipt);
  });
 }finally{await db.close();}
});
