const { test } = require('node:test');
const assert = require('node:assert/strict');
const row = {key:'secret-id',transfer_ref:'012345',transfer_no:828282,service:'mtn_cash',status:'accept',amount:100000,cost:105000,price:110000,profit:5000,balance_before:200000,balance_after:90000,full_name:'<script>private</script>',phone:'0911116789'};
const data = {providers:[{name:'الوسيط',id:'secret-provider',mode:'credit'}],provider_id:'secret-provider',orders:[row],entries:[{kind:'payment',id:'secret-pay',note:'secret-note',reversed:true}],summary:{due:120000,charges:200000,credits:0,payments:80000,pending_credit:0}};

test('broker views and modal never embed owner fields, IDs, notes, or unmasked numbers',async()=>{
 const v=await import('../console-telecom-views.js');
 const content=v.frame(data,'orders',{},true)+v.results(data,'orders',true,0,30)+v.detail(row,data,true)+v.results(data,'entries',true,0,30);
 assert.match(content,/012345/);assert.match(content,/••••••6789/);assert.match(content,/MTN Cash/);
 assert.doesNotMatch(content,/091111|private|secret|110,000|90,000|828282|الفرق|المقتطع|data-tc="(payment|reveal|export)"/);
 for(const tab of ['audit','tariffs','members'])assert.equal(v.results(data,tab,true,0,30),'');
 assert.match(v.detail(row,{...data,allow_phone:true},true),/data-tc="reveal"/);
 assert.match(v.frame({...data,allow_payments:true},'entries',{},true),/data-tc="payment"/);
 assert.equal(v.reference({}),'بانتظار المرجع');
});
test('owner table escapes content, accounts for unmatched refunds and hides reversed payments',async()=>{
 const v=await import('../console-telecom-views.js');
 const html=v.results(data,'orders',false,0,30);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|091111/);
 assert.doesNotMatch(v.results(data,'entries',false,0,30),/data-tc="reverse_payment"/);
 const profit=r=>v.cells({...row,status:'refunded',...r},'orders',false)[v.columns('orders',false).indexOf('الفرق')];
 assert.equal(profit({}),-105000);
 assert.equal(profit({vendor_refunded:true,profit:0}),0);
 assert.deepEqual(v.previewPrice(105000,500,1000),{price:110000,profit:5000,raw:110250});
 assert.equal(v.previewPrice(105000,500,1).price,110250);
 assert.equal(v.previewPrice(1,0,1000),null);
});
test('commands scope invitation, preserve revisions and reject overpayment and blank reversal',async()=>{
 const {command}=await import('../console-telecom.js');
 const member={id:'member',revision:5};
 assert.deepEqual(command('permissions',{allow_phone:'on'},member,data),{...member,allow_payments:false,allow_phone:true});
 assert.deepEqual(command('invite',{name:'المراجع',email:'a@example.test'},null,data),{name:'المراجع',telecom_email:'a@example.test',can_pay:false,can_reveal:false,provider_id:data.provider_id});
 assert.deepEqual(command('payment',{amount:'500'},null,data,'nonce'),{amount:500,note:null,request_id:'nonce'});
 for(const amount of [120001,-1,1.5])assert.throws(()=>command('payment',{amount},null,data,'nonce'));
 for(const action of ['match_credit','refund','reverse_payment'])assert.throws(()=>command(action,{},row,data));
 const t=command('tariff',{expires:'2034-05-19T11:45',rate:'2.55',cost:'1000',step:'10',provider_id:'p2'},{service:'mtn',version:'v2',amount:1000},data);
 assert.equal(t.bps,255);assert.equal(t.version,'v2');assert.equal(t.provider_id,'p2');assert.equal(t.expires_at,'2034-05-19T11:45:00+03:00');
});
test('FX preview uses exact decimal strings, rounds the cost first, and never applies FX twice',async()=>{
 const {autoPrice}=await import('../console-telecom-pricing.js');
 const r={service:'syriatel',product:{price:'0.007',min:10,max:5000}};
 const fields={fx:'١٥٠٠٠',rate:'٥٫٠٠',step:'۱۰۰۰',quantities:'١٠٠٠، ٥٠٠'};
 const {payload,rows}=autoPrice(fields,r);
 assert.deepEqual(payload,{service:r.service,fx:'15000',bps:500,step:1000,quantities:[500,1000],enabled:true,version:null,expected_price:'0.007',currency:null,face_per_unit:null});
 assert.deepEqual(rows[1],{quantity:1000,cost:105000,price:110000,raw:110250,profit:5000,amount:null});
 const direct=autoPrice({...fields,quantities:'1000',step:'1'},{...r,currency:'SYP',face:100,product:{...r.product,price:'0.010500000000'}});
 assert.equal(direct.payload.fx,'1');
 assert.equal(direct.rows[0].cost,11);
 assert.equal(direct.rows[0].price,12);
 assert.equal(direct.rows[0].amount,100000);
 const precise=autoPrice({...fields,fx:'10.000001',rate:'1.15',quantities:'100',step:'1'},r);
 assert.equal(precise.payload.bps,115);
 for(const change of [{fx:'0'},{fx:'1e3'},{fx:'10000000.000001'},{rate:'3.101'},{quantities:'10,10'},{quantities:'1'},{quantities:'5001'},{quantities:'1e2'},{quantities:'10',step:'1000',rate:'0'}]){
  assert.throws(()=>autoPrice({...fields,...change},r));
 }
});
