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
