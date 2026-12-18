const {test}=require('node:test');
const assert=require('node:assert/strict');

test('only the owner gets the controls, Arabic digits preserve leading zeros, no server secret enters HTML',async()=>{
 const {otpWindowCard,readWindow}=await import('../console-otp-window.js');
 const icon=()=>'';
 assert.equal(otpWindowCard({isOwner:false},icon),'');
 assert.equal(otpWindowCard({isOwner:true,scoped:true},icon),'');
 const form={elements:{device:{value:'ABCD 1234 EF00 0000 5555'},code:{value:'٠١٢٣۴۵'},minutes:{value:'15'}}};
 assert.deepEqual(readWindow(form),{p_minutes:15,p_device_tag:'abcd1234ef0000005555',p_pin:'012345'});
 form.elements.code.value='1234567';
 assert.equal(readWindow(form).field,'code');
 const data={ends_at:null,provider:'whatsapp',pin:'not-for-html'};
 const view=()=>otpWindowCard({isOwner:true,otpWindow:{data}},icon);
 assert.match(view(),/type="password"/);assert.doesNotMatch(view(),/not-for-html/);
 data.ends_at=new Date().toISOString();
 assert.match(view(),/otp-window-stop/);assert.doesNotMatch(view(),/not-for-html|name="code"/);
});

test('owner chooses one of four delivery policies independently from test codes',async()=>{
 const {otpWindowCard,otpWindowController}=await import('../console-otp-window.js');
 const data={provider:'whatsapp',delivery:'whatsapp_first',delivery_revision:2,revision:0,ends_at:null,checked_at:new Date().toISOString()};
 const state={isOwner:true,user:{},route:'settings',otpWindow:{data}};
 const html=otpWindowCard(state,()=>'');
 for(const mode of ['whatsapp_first','sms_first','sms_only','choice'])assert.match(html,new RegExp('value="'+mode+'"'));
 assert.doesNotMatch(otpWindowCard({...state,otpWindow:{data:{...data,provider:'fixed'}}},()=>''),/sales-otp-delivery/);
 const calls=[],button={disabled:false},form={elements:{delivery:{value:'choice'}},querySelector:()=>button};
 let mfa=false;
 const controller=otpWindowController({state,render:()=>{},confirm:async()=>true,verifyAccess:async()=>true,verifyOwner:async()=>mfa,
  backend:{rpc:async(...args)=>{calls.push(args);return {...data,delivery:'choice',delivery_revision:3};}}});
 await controller.delivery(form);assert.equal(calls.length,0);
 mfa=true;await controller.delivery(form);
 assert.deepEqual(calls,[['owner_set_sales_otp_delivery',{p_mode:'choice',p_revision:2}]]);
 assert.equal(state.otpWindow.data.delivery,'choice');
});
