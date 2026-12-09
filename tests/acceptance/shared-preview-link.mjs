// Live synthetic-account acceptance; no production backend, real customer or device token.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const c=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(c.API_URL,'https://hhlxiiflagorbnodmhed.supabase.co');
assert.equal(c.admin_email,'preview-admin@example.test');
const origin='https://naturecare-quick-preview.louay-darweesh.chatgpt.site';
const facts=[];const result={project:'hhlxiiflagorbnodmhed',at:new Date().toISOString(),transport:'live Auth, PostgREST, deployed Edge Functions',passed:false,physicalPhone:false,fcmDelivery:false,steps:facts};
async function request(path,{token,body,method='POST',requestOrigin=origin}={}){
 const r=await fetch(c.API_URL+path,{method,headers:{apikey:c.PUBLISHABLE_KEY,'content-type':'application/json',origin:requestOrigin,...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await r.json().catch(()=>null);return {status:r.status,data,origin:r.headers.get('access-control-allow-origin')};
}
async function login(email){const r=await request('/auth/v1/token?grant_type=password',{body:{email,password:c.password}});assert.equal(r.status,200,'synthetic login failed');
 // Sales-app accounts pass the second step (marketer-otp; the preview uses the fixed provider and its demo code).
 if(email.endsWith('@sales.naturecare.local')){
  const s=await request('/functions/v1/marketer-otp',{token:r.data.access_token,body:{action:'start',purpose:'login'}});assert.equal(s.status,200,'otp start failed');
  const v=await request('/functions/v1/marketer-otp',{token:r.data.access_token,body:{action:'verify',challenge:s.data.challenge,code:s.data.demo_code}});assert.equal(v.status,200,'otp verify failed');
 }
 return r.data;}
async function rpc(token,name,body={}){const r=await request('/rest/v1/rpc/'+name,{token,body});assert.ok(r.status>=200&&r.status<300,name+': '+(r.data?.message||r.status));return r.data;}
const record=(name,data)=>{facts.push({name,ok:true,...data});console.log('passed: '+name);};
try{
 const admin=await login(c.admin_email),marketer=await login('0933000222@sales.naturecare.local'),captain=await login('0955000001@captain.local');
 record('sign in to all three synthetic accounts',{accounts:3});
 const a=admin.access_token,m=marketer.access_token,k=captain.access_token;
 const cap=await rpc(k,'my_captain_id');
 const catalog=await rpc(m,'commerce_catalog');const product=catalog.products.find(x=>x.name==='كريم مرطب — معاينة');assert.ok(product);
 const adminData=await rpc(a,'commerce_admin_data');
 const area=adminData.areas.find(x=>x.name==='المزة — معاينة');assert.ok(area);
 const profit=10,items=[{product_id:product.id,qty:1,profit}];
 const quote=await rpc(m,'commerce_quote_order',{p_province:area.province_id,p_area:area.id,p_items:items});
 const packet={p_request:randomUUID(),p_revision:quote.revision,p_province:area.province_id,p_area:area.id,p_customer:{name:'اختبار الربط المشترك',phone:'0944000111',address:'عنوان معاينة اصطناعي — لا توصيل فعلي',note:'قبول واجهات المعاينة'},p_items:items};
 const walletBefore=await rpc(m,'earnings_my_statement');
 const existing=(await rpc(m,'commerce_my_orders')).find(x=>['assigned','in_delivery'].includes(x.status));
 const order=existing?.id||await rpc(m,'commerce_submit_order',packet);if(!existing)assert.equal(await rpc(m,'commerce_submit_order',packet),order);
 const marketerOrder=(await rpc(m,'commerce_my_orders')).find(x=>x.id===order);
 const consoleOrder=(await rpc(a,'working_orders',{p_history_limit:300})).find(x=>x.id===order);
 const captainOrder=(await rpc(k,'working_orders',{p_history_limit:300,p_captain:cap})).find(x=>x.id===order);
 assert.equal(marketerOrder.order_no,consoleOrder.order_no);assert.equal(consoleOrder.order_no,captainOrder.order_no);assert.ok(['assigned','in_delivery'].includes(captainOrder.status));
 record('one marketer order reaches console and assigned captain',{orderNo:marketerOrder.order_no,total:marketerOrder.total,idempotent:true});
 if(captainOrder.status!=='in_delivery')await rpc(k,'set_order_status',{p_order:order,p_status:'in_delivery',p_note:null});
 assert.equal((await rpc(m,'commerce_my_orders')).find(x=>x.id===order).status,'in_delivery');
 await rpc(k,'deliver_order',{p_order:order,p_note:null});
 assert.equal((await rpc(m,'commerce_my_orders')).find(x=>x.id===order).status,'delivered');
 const walletAfter=await rpc(m,'earnings_my_statement');assert.equal(Number(walletAfter.balance)-Number(walletBefore.balance),profit);
 record('captain delivery updates marketer order and credits saved profit',{profit,delivered:true});
 const beforePickup=await rpc(k,'captain_withdrawals');
 const pickupId=randomUUID();
 const pickup=await rpc(m,'marketer_submit_pickup',{p_id:pickupId,p_amount:20,p_area:area.id,p_fee:5,p_name:'مستلمة اختبار الربط',p_phone:'0933123456',p_note:'قبض اصطناعي — لا تسليم فعلي'});
 const row=pickup.withdrawals.find(x=>x.id===pickupId);
 assert.ok(row,'new pickup is returned');
 const consolePickup=(await rpc(a,'earnings_admin_pickups')).requests.find(x=>x.id===row.id);
 const capPickup=(await rpc(k,'captain_withdrawals')).open.find(x=>x.id===row.id);assert.ok(consolePickup);assert.ok(capPickup);assert.equal(Number(capPickup.net),15);
 await rpc(k,'captain_withdrawal_stage',{p_id:row.id,p_stage:'in_progress',p_note:null});
 const active=(await rpc(k,'captain_withdrawals')).open.find(x=>x.id===row.id);
 const receipt=await rpc(k,'captain_confirm_pickup',{p_id:row.id,p_expected_net:15,p_revision:active.revision});
 assert.equal(Number(receipt.custody_after),Number(beforePickup.custody)-20);
 const after=await rpc(m,'earnings_my_statement');assert.equal(Number(after.balance),Number(walletAfter.balance)-20);assert.equal(Number(after.held),0);
 record('payout reaches console and captain then settles all balances',{requestNo:row.request_no,amount:20,fee:5,net:15,held:0});
 const endpoint='/functions/v1/native-device';
 const device={installation_id:randomUUID(),secret:'a'.repeat(64),app_scope:'marketer',action:'bind',fcm_token:'synthetic-token-not-registered'};
 const probe=await request(endpoint,{token:m,body:device});
 assert.equal(probe.status,503);assert.match(probe.data.error,/Firebase/);
 record('missing Firebase server key is reported honestly without binding a fake token',{status:probe.status});
 for(const name of ['staff-create','marketer-register','native-device']){
  const ok=await request('/functions/v1/'+name,{method:'OPTIONS'});assert.ok(ok.status<300);assert.equal(ok.origin,origin);
  const denied=await request('/functions/v1/'+name,{method:'OPTIONS',requestOrigin:'https://dashboard.nature-care.net'});assert.equal(denied.status,403);
 }
 record('preview web origin works and production origin is rejected',{functions:3});
 const denied=await request('/rest/v1/rpc/earnings_admin_pickups',{token:m,body:{}});assert.ok(denied.status>=400);
 record('marketer cannot access administrative payout records',{denied:true});
 result.passed=true;
}finally{writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');}
