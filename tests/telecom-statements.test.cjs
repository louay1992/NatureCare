const {test}=require('node:test');
const assert=require('node:assert/strict');
const Excel=require('exceljs');
const {company,id}=require('./goals-fixture.cjs');

// All four tariffs are local fixtures on the full migration chain. No worker or external request.
test('telecom statements reconcile holds, releases, posted debits and linked refunds in all three statements and both exports',async t=>{
 const c=await company('tcstat');
 t.after(()=>c.db.close());
 await require("./telecom-ledger-fixture.cjs").walletFixture(c.db);
 await c.marketer('member',id(61),id(71),'سارة','0933000071',c.teams.A,'sup');
 const provider=id(251),services=['mtn','syriatel','syriatel_cash','mtn_cash'];
 await c.raw("insert into naturecare_private.telecom_providers(id,name,mode,enabled) values($1,'اختبار','credit',true)",[provider]);
 await c.raw("insert into naturecare_private.telecom_connectors(provider_id,alias,live) values($1,'STATEMENT',true)",[provider]);
 await c.raw("select telecom_catalog('STATEMENT',$1::jsonb)",[JSON.stringify(Object.fromEntries(services.map(s=>[s,{name:s,price:105,min:1,max:2000}])))]);
 for(const service of services) {
  await c.raw(`insert into naturecare_private.telecom_contracts(provider_id,service,amount,cost,quantity,unit_price,product_name,valid_until)
   values($1,$2,100000,105000,1000,105,$2,now()+interval '1 hour')`,[provider,service]);
  await c.raw(`insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at)
   values($1,100000,$2,105000,500,1000,true,now()+interval '1 hour')`,[service,provider]);
 }
 const owner=r=>c.who(r).uid;
 for(const r of ['sup','member']) await c.raw("select naturecare_private.ledger_add($1,$2,'admin_reward',500000,null,null,'اختبار',null,$3)",
  [owner(r),r==='sup'?'supervisor':'marketer','init:'+r]);
 const reserve=async(r,n)=>{
  const service=services[n];
  const version=(await c.call(r,'select telecom_home()')).tariffs.find(x=>x.service===service).version;
  return c.call(r,'select telecom_reserve($1,$2,100000,$3,$4,$5)',[id(901+n),service,'0933001245',version,owner(r)]);
 };
 const settle=async(o,status)=>{
  for(let i=0;i<2;i++) await c.raw('select telecom_settle(id,provider_id,$2,$3) from naturecare_private.telecom_transfers where transfer_no=$1',
   [o.transfer_no,status,'test-'+o.transfer_no]);
 };
 const wallet=r=>c.call(r,'select earnings_my_statement()');
 const team=flow=>c.call('sup','select supervisor_statement_page($1)',[flow]);
 const report=(r,flow=null)=>c.call('admin',"select admin_financial_statement_export($1,'user','wallet',null,null,$2,'telecom')",[owner(r),flow]);
 const review=async(r,expected)=>{
  const w=await wallet(r),a=await report(r),b=a.summaries.find(s=>s.book==='wallet');
  assert.deepEqual([b.total_in,b.total_out,b.reservation_delta,b.closing],expected);
  assert.equal(b.closing,b.opening+b.total_in-b.total_out+b.reservation_delta);
  assert.equal(w.balance,b.closing);assert.equal(w.telecom_available,true);
  const entries=w.entries.filter(e=>e.telecom);
  assert.deepEqual(entries.map(e=>[e.telecom,e.balance_before,e.balance_after,e.amount,e.at]),
    a.rows.map(e=>[e.detail,e.before,e.balance_after,e.amount,e.at]));
  if(r==='sup'){
   const s=await team('telecom');
   assert.equal(s.balance,b.closing);assert.equal(s.has_telecom,true);
   assert.deepEqual(s.entries.map(e=>[e.telecom,e.balance_before,e.balance_after,e.direction]),
     a.rows.map(e=>[e.detail,e.before,e.balance_after,e.flow]));
   assert.equal(s.held.telecom,w.telecom_held);
  }
  assert.doesNotMatch(JSON.stringify([entries,a]),/0933001245|"cost"|"bps"|"provider_id"|"profit"/);
  return {w,a};
 };
 const m=await reserve('member',0);
 let {w,a}=await review('member',[500000,0,-110000,390000]);
 assert.equal(w.telecom_held,110000);
 assert.equal(a.rows[0].detail.ref,'#'+m.transfer_no);
 assert.equal(a.rows[0].detail.phone,'09••••1245');
 assert.equal(a.rows[0].detail.state,'معلّقة');
 assert.equal((await report('member','out')).total,0);
 await settle(m,'accept');
 ({w,a}=await review('member',[500000,110000,0,390000]));
 assert.equal(w.telecom_held,0);assert.equal(a.rows.length,1);
 assert.equal(a.rows[0].detail.state,'ناجحة');
 assert.equal((await report('member','out')).total,1);
 assert.equal((await team('all')).has_telecom,false);
 const rejected=await reserve('sup',1);
 await review('sup',[500000,0,-110000,390000]);
 await settle(rejected,'reject');
 ({a}=await review('sup',[500000,0,0,500000]));
 assert.deepEqual(a.rows.map(e=>e.detail.movement),['فك الحجز','حجز']);
 assert.equal((await report('sup','reservation')).total,2);
 assert.equal((await team('in')).entries.length,1);
 assert.equal((await team('out')).entries.length,0);
 const refunded=await reserve('sup',2);
 await settle(refunded,'accept');
 for(let i=0;i<2;i++) await c.raw('select naturecare_private.telecom_reverse(id,$2,false) from naturecare_private.telecom_transfers where transfer_no=$1',
  [refunded.transfer_no,owner('admin')]);
 await reserve('sup',3);
 ({a}=await review('sup',[610000,110000,-110000,390000]));
 assert.deepEqual(a.rows.map(e=>e.detail.movement),['حجز','استرداد','خصم','فك الحجز','حجز']);
 assert.deepEqual(a.rows.slice(1,3).map(e=>e.detail.ref),Array(2).fill('#'+refunded.transfer_no));
 assert.deepEqual(a.rows.slice(1,3).map(e=>e.detail.state),['مستردّة','مستردّة']);
 assert.equal((await team('in')).entries.length,2);
 assert.equal((await team('out')).entries.length,1);
 assert.equal((await c.call('supB',"select supervisor_statement_page('telecom')")).entries.length,0);
 await assert.rejects(c.call('member',"select admin_financial_statement_export($1,'user')",[owner('sup')]),{code:'PT403'});
 await assert.rejects(c.call('member','select naturecare_private.telecom_held($1)',[owner('sup')]),{code:'42501'});

 const {financialPdfHtml,buildFinancialWorkbook}=await import('../console-financial-export.js');
 const labels={books:{wallet:'الرصيد المالي'},kinds:{telecom:'خدمات الاتصالات'},roles:{supervisor:'مشرفة'},statuses:{}};
 const html=financialPdfHtml(a,labels);
 for(const phrase of ['تعبئة MTN Cash','تعبئة سيريتل كاش','شحن رصيد سيريتل','مستردّة','مرفوضة','09••••1245','#'+refunded.transfer_no]) assert.ok(html.includes(phrase),phrase);
 assert.ok(!html.includes('0933001245'));
 const book=new Excel.Workbook();await book.xlsx.load(await buildFinancialWorkbook(Excel,a,labels));
 const sheet=book.worksheets[0];
 assert.deepEqual([8,9,10,11,12].map(n=>[sheet.getCell('G'+n).value,sheet.getCell('H'+n).value]),
  [[0,0],[110000,0],[0,110000],[0,0],[0,0]]);
 assert.equal(sheet.getCell('F9').value,'#'+refunded.transfer_no);
 assert.equal(sheet.getCell('F10').value,sheet.getCell('F9').value);
 assert.equal(book.worksheets[1].getCell('G8').value,-110000);

 // Even a full recent wallet window without a telecom row must expose the older filter.
 await c.raw(`insert into naturecare_private.ledger_entries(user_id,role,kind,amount,dedupe_key)
  select $1,'marketer','admin_reward',1,'tcstat-later:'||n from generate_series(1,301) n`,[owner('member')]);
 const recent=await wallet('member');
 assert.ok(recent.telecom_cursor);
 assert.equal(recent.entries.length,300);
 assert.ok(!recent.entries.some(e=>e.telecom));
 const older=(r,cursor)=>c.call(r,'select earnings_my_telecom_page($1,$2)',[cursor.at,cursor.id]);
 const page=await older('member',recent.telecom_cursor);
 assert.deepEqual(page.entries.map(e=>[e.telecom.ref,e.balance_before,e.balance_after]),[['#'+m.transfer_no,500000,390000]]);
 assert.equal(page.telecom_cursor,null);
 assert.deepEqual((await older('supB',recent.telecom_cursor)).entries,[]);
 await assert.rejects(older('member',{at:null,id:1}),{code:'PT400'});
 assert.equal(await c.one("select has_function_privilege('anon','public.earnings_my_telecom_page(timestamptz,bigint)','execute')"),false);
});
