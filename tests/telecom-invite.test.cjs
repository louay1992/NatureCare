const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

const provider=randomUUID(),invitation=randomUUID(),sendToken=randomUUID(),authId=randomUUID();
const email='representative@example.test';
const message={telecom_email:'  Representative@example.test ',name:' ندى أحمد العلي ',provider_id:provider};
async function attempt(opts={}){
 const {createOwnerInviteHandler}=await import('../supabase/functions/_shared/owner-invite-admin.ts');
 const calls=[];
 const roles={select:()=>roles,eq:()=>roles,maybeSingle:async()=>({data:opts.notOwner?null:{active:true}})};
 const service={
  auth:{getUser:async()=>({data:{user:{id:randomUUID()}}}),admin:{inviteUserByEmail:async(address,options)=>{
   calls.push(['invite',address,options]);
   if(opts.throwMail)throw Error('SMTP diagnostic');
   return {data:{user:{email:opts.changedEmail?'different@example.test':email,id:authId}},error:opts.race?{code:'email_exists'}:null};
  }}},
  from:name=>{assert.equal(name,'subscription_owners');return roles;},
  rpc:async(name,args)=>{
   calls.push([name,args]);
   if(opts.interrupted&&calls.filter(([n])=>n==='telecom_finish_invite').length===1)throw Error('transport');
   return {data:{ok:!opts.stale},error:null};
  }
 };
 const userClient=()=>({rpc:async(name,args)=>{
  if(name==='owner_has_strong_session')return {data:!opts.weak};
  calls.push([name,args]);
  return {data:{invitation_id:invitation,send_token:opts.invalid?'':sendToken,existing_user:!!opts.resend,auth_user_id:opts.resend?authId:null},
   error:opts.conflict?{code:'PT409',message:'private identity'}:null};
 }});
 const publicAuth={resetPasswordForEmail:async(address,options)=>{calls.push(['recovery',address,options]);return {error:null};}};
 const allowedOrigin='https://dashboard.nature-care.net';
 const handler=createOwnerInviteHandler({allowedOrigin,userClient,publicAuth,service});
 const result=await handler(new Request('https://edge.example.test',{method:'POST',headers:{authorization:'Bearer fixture-only',origin:opts.foreign?'https://foreign.example.test':allowedOrigin},body:JSON.stringify(opts.body??message)}));
 const body=await result.json();
 for(const secret of [authId,sendToken,invitation,'SMTP diagnostic','private identity','fixture-only'])assert.ok(!JSON.stringify(body).includes(secret));
 return {status:result.status,body,calls};
}
test('telecom broker invitations reserve a single provider under owner MFA, with read-only default',async()=>{
 const {status,calls}=await attempt();assert.equal(status,200);
 assert.deepEqual(calls,[['telecom_owner_reserve_invite',{p_email:email,p_name:'ندى أحمد العلي',p_provider:provider,p_allow_payments:false,p_allow_phone:false}],
 ['invite',email,{redirectTo:'https://dashboard.nature-care.net/account-setup.html'}],
 ['telecom_finish_invite',{p_invitation_id:invitation,p_token:sendToken,p_success:true,p_auth_user_id:authId}]]);
 for(const permissions of [{can_pay:true},{can_reveal:true},{can_pay:true,can_reveal:true}]){
  const r=await attempt({body:{...message,...permissions},resend:true});
  assert.equal(r.status,200);assert.equal(r.calls[0][1].p_allow_payments,!!permissions.can_pay);
  assert.equal(r.calls[0][1].p_allow_phone,!!permissions.can_reveal);assert.equal(r.calls[1][0],'recovery');
 }
});
test('telecom broker rejects ambiguous roles, weak sessions and non-boolean capabilities before reservation',async()=>{
 for(const opts of [{foreign:true},{notOwner:true},{weak:true}]){const r=await attempt(opts);assert.equal(r.status,403);assert.deepEqual(r.calls,[]);}
 for(const extra of [{mode:'full'},{console_email:email},{scoped_email:email},{email},{permissions:[]},{can_reveal:'false'},{can_pay:1},{provider_id:'invalid'},{name:''},{telecom_email:''}]){
  const r=await attempt({body:{...message,...extra}});assert.equal(r.status,400);assert.deepEqual(r.calls,[]);
 }
});
test('telecom broker fails closed during send, identity conflicts or stale finalization',async()=>{
 for(const opts of [{invalid:true},{conflict:true}]){const r=await attempt(opts);assert.equal(r.status,opts.invalid?503:409);assert.equal(r.calls.length,1);}
 for(const opts of [{race:true},{changedEmail:true},{throwMail:true}]){
  const r=await attempt(opts);assert.equal(r.status,502);assert.ok(!r.calls.some(([name])=>name==='recovery'));
  assert.deepEqual(r.calls.at(-1),['telecom_finish_invite',{p_invitation_id:invitation,p_token:sendToken,p_success:false,p_auth_user_id:null}]);
 }
 assert.equal((await attempt({stale:true})).status,503);
});

test('telecom finalization retry reuses the send token without a second email',async()=>{
 const r=await attempt({interrupted:true});
 assert.equal(r.status,200);
 assert.deepEqual(r.calls.map(c=>c[0]),['telecom_owner_reserve_invite','invite','telecom_finish_invite','telecom_finish_invite']);
 assert.deepEqual(r.calls[2],r.calls[3]);
});
