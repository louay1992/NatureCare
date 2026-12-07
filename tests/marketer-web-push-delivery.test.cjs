// send-push's marketer web delivery (supabase/functions/_shared/marketer-web-push.ts): the link a marketer's browser
// notification opens on web.nature-care.net, the payload its service worker reads, the delivery loop over her browser
// subscriptions, and the VAPID contact Apple's push service checks.
const assert=require('node:assert/strict');
const {test}=require('node:test');

const load=()=>import('../supabase/functions/_shared/marketer-web-push.ts');
const ORDER='0f1e2d3c-4b5a-4968-8776-655443322110';
const PICKUP='1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

test('the web link keeps the marketer destinations on the web app root, never a foreign address',async()=>{
 const {marketerWebUrl}=await load();
 assert.equal(marketerWebUrl({title:'t',body:'b',order_id:ORDER}),'/?order='+ORDER+'&notification=1');
 assert.equal(marketerWebUrl({title:'t',body:'b',pickup_id:PICKUP,url:'/marketer.html?pickup='+PICKUP}),'/?pickup='+PICKUP+'&notification=1');
 assert.equal(marketerWebUrl({title:'t',body:'b',url:'/marketer.html?club=goals&celebrate=2'}),'/?club=goals&celebrate=2&notification=1');
 assert.equal(marketerWebUrl({title:'t',body:'b',url:'/marketer.html?invest=1'}),'/?invest=1&notification=1');
 assert.equal(marketerWebUrl({title:'t',body:'b',url:'https://evil.test/marketer.html?order='+ORDER}),'/?notification=1');
 assert.equal(marketerWebUrl({title:'t',body:'b',url:'/captain.html?order='+ORDER}),'/?notification=1');
});
