// The payload send-push gives a marketer's browser (supabase/functions/_shared/marketer-web-push.ts), read by her
// service worker (apps/marketer/web/sw.js): lock-screen copy, the marketer scope, her binding, the web link, the icon.
const assert=require('node:assert/strict');
const {test}=require('node:test');

const ORDER='0f1e2d3c-4b5a-4968-8776-655443322110';

test('the payload names the marketer scope, her binding, the web link and the web app icon',async()=>{
 const {marketerWebPayload}=await import('../supabase/functions/_shared/marketer-web-push.ts');
 const payload=JSON.parse(marketerWebPayload({title:'تحديث طلبك رقم 12',body:'تم التسليم',tag:'m'+ORDER,order_id:ORDER},'binding-1'));
 assert.deepEqual(payload,{title:'تحديث طلبك رقم 12',body:'تم التسليم',tag:'m'+ORDER,app_scope:'marketer',binding_id:'binding-1',
  url:'/?order='+ORDER+'&notification=1',icon:'/marketer/icons/icon-192.png'});
 assert.equal(JSON.parse(marketerWebPayload({title:'t',body:'b'},'x')).tag,'','a message without a tag still has one');
});
