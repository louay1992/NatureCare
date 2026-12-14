// Real HTTP acceptance for the single, isolated NatureCare Preview project.
// A private config (outside the checkout) supplies its publishable key and synthetic administrator.
// No service key, production endpoint, real customer, email, SMS or FCM transport fixture is used.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

const configPath=resolve(process.argv[2]||'');
const config=JSON.parse(readFileSync(configPath,'utf8'));
if(config.API_URL!=='https://hhlxiiflagorbnodmhed.supabase.co') throw Error('Only the authorized NatureCare Preview project is accepted');
if(!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(config.PUBLISHABLE_KEY)) throw Error('A publishable key is required');
if(config.admin_email!=='preview-admin@example.test') throw Error('Synthetic preview administrator only');
const statePath=join(dirname(configPath),'journey-state.json');
const state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{ids:{},completed:[],steps:[]};
const ids=state.ids;
const save=()=>writeFileSync(statePath,JSON.stringify(state,null,2),{mode:0o600});
const uid=key=>{if(!ids[key]){ids[key]=randomUUID();save();}return ids[key];};
const recordPath=resolve(process.argv[3]||join(dirname(configPath),'business-result.json'));
const report=()=>writeFileSync(recordPath,JSON.stringify({project_ref:'hhlxiiflagorbnodmhed',at:new Date().toISOString(),passed:state.passed===true,transport:'real Supabase Auth, PostgREST and deployed Edge Functions',steps:state.steps,physical_device:false,fcm_delivery:false,web_ui:false},null,2));
async function http(path,{token,method='POST',body,origin}={}){
 const r=await fetch(config.API_URL+path,{method,headers:{apikey:config.PUBLISHABLE_KEY,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...(origin?{origin}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();let data;try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
 return {status:r.status,data};
}
async function rpc(token,name,args={}){
 const r=await http('/rest/v1/rpc/'+name,{token,body:args});
 if(r.status>=300)throw Error(name+': '+JSON.stringify(r.data));return r.data;
}
async function rejected(token,name,args,pattern){await assert.rejects(rpc(token,name,args),pattern);}
// Sales-app accounts pass the second step (marketer-otp; the preview uses the fixed provider and its demo code).
async function passOtp(token){
 const s=await http('/functions/v1/marketer-otp',{token,body:{action:'start',purpose:'login'}});assert.equal(s.status,200,JSON.stringify(s.data));
 const v=await http('/functions/v1/marketer-otp',{token,body:{action:'verify',challenge:s.data.challenge,code:s.data.demo_code}});assert.deepEqual([v.status,v.data],[200,{verified:true}]);
}
async function registerTicket(phone){
 const s=await http('/functions/v1/marketer-otp',{body:{action:'start',purpose:'register',phone}});assert.equal(s.status,200,JSON.stringify(s.data));
 const v=await http('/functions/v1/marketer-otp',{body:{action:'verify',challenge:s.data.challenge,code:s.data.demo_code}});assert.equal(v.status,200,JSON.stringify(v.data));return v.data.ticket;
}
async function login(email){const r=await http('/auth/v1/token?grant_type=password',{body:{email,password:config.password}});assert.equal(r.status,200,JSON.stringify(r.data));
 if(email.endsWith('@sales.naturecare.local'))await passOtp(r.data.access_token);return r.data;}
async function step(name,fn){
 if(state.completed.includes(name)){console.log('already passed: '+name);return;}
 const start=Date.now();try{const facts=await fn();state.steps=state.steps.filter(x=>x.name!==name);state.steps.push({name,ok:true,ms:Date.now()-start,facts});state.completed.push(name);save();report();console.log('passed: '+name+' '+JSON.stringify(facts));}
 catch(e){state.steps=state.steps.filter(x=>x.name!==name);state.steps.push({name,ok:false,error:e.message});state.passed=false;save();report();throw e;}
}
try{
 await step('real administrator sign-in',async()=>{const s=await login(config.admin_email);ids.admin=s.access_token;ids.adminUser=s.user.id;return {confirmed:!!s.user.email_confirmed_at};});
 // Refresh existing sessions on a resumed run, without persisting them in the report.
 ids.admin=(await login(config.admin_email)).access_token;
 await step('console configures catalogue, province, delivery area and stock',async()=>{
  const saveConfig=(kind,id,data)=>rpc(ids.admin,'commerce_save',{p_kind:kind,p_id:id,p_data:data});
  await saveConfig('province',uid('province'),{name:'دمشق — معاينة'});
  await saveConfig('category',uid('category'),{name:'العناية — معاينة',description:'بيانات اصطناعية للقبول'});
  await saveConfig('limits',null,{min:5,max:15});
  await saveConfig('area',uid('area'),{name:'المزة — معاينة',province_id:ids.province,delivery_fee:7});
  uid('warehouse');
  const wh=await http('/rest/v1/warehouses?on_conflict=id',{token:ids.admin,body:[{id:ids.warehouse,name:'مستودع معاينة المسوّقة',province_id:ids.province}]});
  if(wh.status!==201&&wh.status!==409)throw Error('warehouse: '+JSON.stringify(wh));
  await rpc(ids.admin,'commerce_save_product',{p_id:uid('product'),p_create:true,p_data:{name:'كريم مرطب — معاينة',price:100,price_usd:1,cost:40,cost_usd:0.4,max_order_qty:10,marketer_points:10,supervisor_points:5,category_id:ids.category,profit_cap:20,published:true,description:'منتج اصطناعي لاختبار المسار',media:[]}});
  await rpc(ids.admin,'adjust_stock',{p_warehouse:ids.warehouse,p_product:ids.product,p_new_qty:20,p_note:'مخزون قبول اصطناعي'});
  return {products:1,stock:20,delivery_fee:7};
 });
 await step('Edge creates captain and supervisor with normal Auth accounts',async()=>{
  const create=async(key,role,phone,extra)=>{const r=await http('/functions/v1/staff-create',{token:ids.admin,body:{request:uid(key),role,phone,password:config.password,name:role==='captain'?'كابتن المعاينة':'مشرفة المعاينة',...extra}});assert.deepEqual([r.status,r.data],[200,{created:true}],JSON.stringify(r));};
  await create('captainRequest','captain','0955000001',{province_id:ids.province,warehouse_id:ids.warehouse,areas:[ids.area]});
  await create('managerRequest','manager','0911000001',{});
  const manager=(await login('0911000001@sales.naturecare.local')).user.id;
  const referral=await rpc(ids.admin,'admin_leader_assignment_save',{p_id:uid('assignment'),p_data:{manager_auth_id:manager,holder:'manager'}});
  await create('supervisorRequest','supervisor','0911000002',{province_id:ids.province,margin:10,team_name:'فريق معاينة NatureCare',team_code:'PREVIEW26',referral_code:referral.code});
  return {captain_created:true,manager_created:true,supervisor_created:true};
 });
 const captain=await login('0955000001@captain.local');ids.captainToken=captain.access_token;ids.captain=await rpc(ids.captainToken,'my_captain_id');
 ids.supervisor=(await login('0911000002@sales.naturecare.local')).access_token;
 const teams=await http('/rest/v1/sales_teams?select=id&join_code=eq.PREVIEW26',{method:'GET',token:ids.admin});assert.equal(teams.status,200);assert.equal(teams.data.length,1);ids.team=teams.data[0].id;save();
 await step('self-registration rejects invalid team and creates pending marketer',async()=>{
  const body={request:uid('registration'),code:'WRONG99',name:'مسوّقة المعاينة',phone:'0933000222',province_id:ids.province,password:config.password,otp_ticket:await registerTicket('0933000222')};
  const wrong=await http('/functions/v1/marketer-register',{body});assert.equal(wrong.status,400);assert.match(wrong.data.error,/كود الفريق/);
  const created=await http('/functions/v1/marketer-register',{body:{...body,code:'PREVIEW26'}});assert.deepEqual([created.status,created.data],[200,{created:true}],JSON.stringify(created));
  ids.marketer=(await login('0933000222@sales.naturecare.local')).access_token;
  assert.equal((await rpc(ids.marketer,'staff_my_profile')).membership,'pending');await rejected(ids.marketer,'commerce_catalog',{},/عضوية/);
  return {pending:true,invalid_code_rejected:true};
 });
 const marketer=await login('0933000222@sales.naturecare.local');ids.marketer=marketer.access_token;ids.marketerUser=marketer.user.id;
 await step('supervisor approval enables the correctly priced catalogue',async()=>{
  const team=await rpc(ids.supervisor,'commerce_team_console',{p_team:ids.team});const member=team.members.find(x=>x.phone==='0933000222');assert.ok(member);
  await rpc(ids.supervisor,'commerce_decide_member',{p_member:member.id,p_approve:true});
  const product=(await rpc(ids.marketer,'commerce_catalog')).products.find(x=>x.id===ids.product);assert.equal(Number(product.price),110);assert.equal(product.cost,undefined);
  return {price:product.price,profit_cap:product.max_profit,cost_hidden:true};
 });
 await step('one request creates one assigned order even when repeated',async()=>{
  const p_items=[{product_id:ids.product,qty:2,profit:10}];const q=await rpc(ids.marketer,'commerce_quote_order',{p_province:ids.province,p_area:ids.area,p_items});
  const packet={p_request:uid('orderRequest'),p_revision:q.revision,p_province:ids.province,p_area:ids.area,p_customer:{name:'زبون معاينة اصطناعي',phone:'0944000111',address:'عنوان قبول اصطناعي — لا توصيل فعلي',note:''},p_items};
  ids.order=await rpc(ids.marketer,'commerce_submit_order',packet);save();assert.equal(await rpc(ids.marketer,'commerce_submit_order',packet),ids.order);
  const row=(await rpc(ids.marketer,'commerce_my_orders')).find(x=>x.id===ids.order);assert.equal(row.status,'assigned');assert.equal(Number(row.total),247);ids.orderNo=row.order_no;
  return {order_no:row.order_no,total:row.total,status:row.status,idempotent:true};
 });
 await step('console and assigned captain read the same order',async()=>{
  const admin=(await rpc(ids.admin,'working_orders',{p_history_limit:300})).find(x=>x.id===ids.order);
  const cap=(await rpc(ids.captainToken,'working_orders',{p_history_limit:300,p_captain:ids.captain})).find(x=>x.id===ids.order);assert.equal(admin.order_no,ids.orderNo);assert.equal(cap.order_no,ids.orderNo);
  return {console:true,captain:true};
 });
 await step('in-delivery reserves stock and delivery issues it once',async()=>{
  const inventory=async()=>(await rpc(ids.admin,'warehouse_inventory',{p_warehouse:ids.warehouse})).find(x=>x.product_id===ids.product);
  await rpc(ids.captainToken,'set_order_status',{p_order:ids.order,p_status:'in_delivery',p_note:null});let row=await inventory();assert.deepEqual([row.qty,Number(row.reserved)],[20,2]);
  await rpc(ids.captainToken,'deliver_order',{p_order:ids.order,p_note:null});await rejected(ids.captainToken,'deliver_order',{p_order:ids.order,p_note:null},/.+/);
  row=await inventory();assert.deepEqual([row.qty,Number(row.reserved)],[18,0]);
  const cap=(await rpc(ids.captainToken,'captain_statement',{p_captain:ids.captain})).balance;assert.equal(Number(cap.balance),240);
  return {stock:18,reserved:0,captain_due:cap.balance,duplicate_delivery_rejected:true};
 });
 await step('delivery credits the saved marketer and supervisor profits',async()=>{
  const m=await rpc(ids.marketer,'earnings_my_statement');const s=await rpc(ids.supervisor,'earnings_my_statement');assert.equal(Number(m.balance),20);assert.equal(Number(s.balance),20);assert.equal(m.entries.filter(x=>x.kind==='order_profit').length,1);
  await rejected(ids.marketer,'earnings_request_withdrawal',{p_id:uid('disabledPickup'),p_amount:5},/غير مفعّل/);
  return {marketer:20,supervisor:20,profit_entries:1,withdrawal_off_enforced:true};
 });
 await step('pickup reserves full amount and reaches console and captain',async()=>{
  await rpc(ids.admin,'earnings_admin_adjust',{p_id:uid('reward'),p_user:ids.marketerUser,p_kind:'reward',p_amount:150,p_reason:'رصيد قبول معاينة اصطناعي'});
  await rpc(ids.admin,'earnings_save_settings',{p_data:{enabled:true,min:10,fee:5}});
  ids.pickupInput={p_id:uid('pickup'),p_amount:100,p_area:ids.area,p_fee:5,p_name:'مستلمة معاينة اصطناعية',p_phone:'0933123456',p_note:'لا تسليم فعلي'};
  await rejected(ids.marketer,'marketer_submit_pickup',{...ids.pickupInput,p_fee:4},/أجرة/);
  const before=await rpc(ids.marketer,'earnings_my_statement');ids.walletBefore=before.balance;
  const s=await rpc(ids.marketer,'marketer_submit_pickup',ids.pickupInput);const row=s.withdrawals.find(x=>x.id===ids.pickup);assert.deepEqual([row.amount,row.fee,row.net],[100,5,95]);assert.equal(s.balance,before.balance-100);assert.equal(s.held,before.held+100);
  const admin=(await rpc(ids.admin,'earnings_admin_pickups')).requests.find(x=>x.id===ids.pickup);assert.equal(admin.captain_id,ids.captain);
  const cap=(await rpc(ids.captainToken,'captain_withdrawals')).open.find(x=>x.id===ids.pickup);assert.equal(cap.net,95);ids.pickupNo=row.request_no;
  return {request_no:row.request_no,held:100,net:95,fee:5,console:true,captain:true};
 });
 await step('pickup delivery releases hold and debits captain custody exactly once',async()=>{
  const before=await rpc(ids.captainToken,'captain_withdrawals');await rpc(ids.captainToken,'captain_withdrawal_stage',{p_id:ids.pickup,p_stage:'in_progress',p_note:null});
  const row=(await rpc(ids.captainToken,'captain_withdrawals')).open.find(x=>x.id===ids.pickup);const input={p_id:ids.pickup,p_expected_net:95,p_revision:row.revision};
  const receipt=await rpc(ids.captainToken,'captain_confirm_pickup',input);assert.equal(receipt.custody_after,before.custody-100);assert.equal((await rpc(ids.captainToken,'captain_confirm_pickup',input)).custody_after,receipt.custody_after);
  const s=await rpc(ids.marketer,'marketer_submit_pickup',ids.pickupInput);assert.equal(s.held,0);assert.equal(s.balance,ids.walletBefore-100);assert.equal(s.withdrawals.find(x=>x.id===ids.pickup).status,'paid');
  const history=(await rpc(ids.admin,'earnings_admin_pickups')).requests.find(x=>x.id===ids.pickup);assert.equal(history.status,'paid');assert.equal(history.net,95);
  return {paid:true,custody_before:receipt.custody_before,custody_after:receipt.custody_after,held:0,duplicate_receipt_idempotent:true};
 });
 await step('pickup edit and cancellation restore the held balance once',async()=>{
  const before=await rpc(ids.marketer,'earnings_my_statement');const p_id=uid('cancelPickup');let s=await rpc(ids.marketer,'marketer_submit_pickup',{...ids.pickupInput,p_id,p_amount:20});let row=s.withdrawals.find(x=>x.id===p_id);
  const edit={p_id,p_operation:uid('editPickup'),p_revision:row.revision,p_amount:25,p_area:ids.area,p_fee:5,p_name:ids.pickupInput.p_name,p_phone:ids.pickupInput.p_phone,p_note:'تعديل قبول'};
  s=await rpc(ids.marketer,'marketer_edit_pickup',edit);assert.equal((await rpc(ids.marketer,'marketer_edit_pickup',edit)).balance,s.balance);row=s.withdrawals.find(x=>x.id===p_id);
  const cancel={p_id,p_operation:uid('cancelOperation'),p_revision:row.revision};s=await rpc(ids.marketer,'marketer_cancel_pickup',cancel);assert.equal(s.balance,before.balance);assert.equal((await rpc(ids.marketer,'marketer_cancel_pickup',cancel)).balance,before.balance);
  return {balance_restored:before.balance,edit_idempotent:true,cancel_idempotent:true};
 });
 await step('role separation and unauthenticated access are enforced',async()=>{
  await rejected(ids.marketer,'earnings_admin_pickups',{},/الإدارة/);await rejected(ids.marketer,'admin_user_directory',{p_role:'captain',p_search:null,p_limit:50,p_offset:0},/الإدارة/);
  const anonymous=await http('/rest/v1/products?select=id',{method:'GET'});assert.ok(anonymous.status>=400||anonymous.data.length===0);
  const forbidden=await http('/functions/v1/send-push',{body:{title:'unauthorized',body:'acceptance'}});assert.equal(forbidden.status,403);
  return {admin_rpc_denied:true,anonymous_business_data_denied:true,push_secret_required:true};
 });
 state.passed=true;save();report();console.log('PASS: '+state.completed.length+' real hosted acceptance steps');
}catch(e){console.error(e.message);process.exitCode=1;}
