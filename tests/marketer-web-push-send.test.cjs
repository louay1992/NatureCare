// send-push's delivery loop over a marketer's browser subscriptions (supabase/functions/_shared/marketer-web-push.ts):
// one hour to live like her phone's messages, high urgency, expired subscriptions removed, the rest counted.
const assert=require('node:assert/strict');
const {test}=require('node:test');

const ORDER='0f1e2d3c-4b5a-4968-8776-655443322110';

test('delivery sends to each of her browsers for an hour, removes expired ones and counts the rest',async()=>{
 const {sendMarketerWebPush}=await import('../supabase/functions/_shared/marketer-web-push.ts');
 const targets=[
  {id:'a',binding_id:'b-a',endpoint:'https://web.push.apple.com/a',p256dh:'p',auth:'s'},
  {id:'b',binding_id:'b-b',endpoint:'https://fcm.googleapis.com/fcm/send/b',p256dh:'p',auth:'s'},
  {id:'c',binding_id:'b-c',endpoint:'https://fcm.googleapis.com/fcm/send/c',p256dh:'p',auth:'s'},
  {id:'d',binding_id:'b-d',endpoint:'https://evil.test/d',p256dh:'p',auth:'s'},
 ];
 const built=[],removed=[];
 const status={'https://web.push.apple.com/a':201,'https://fcm.googleapis.com/fcm/send/b':410,'https://fcm.googleapis.com/fcm/send/c':500};
 const result=await sendMarketerWebPush(targets,{title:'t',body:'b',order_id:ORDER},{
  build:(target,payload,options)=>{built.push({id:target.id,payload:JSON.parse(payload),options});return {headers:{},body:'x'};},
  http:async url=>new Response(null,{status:status[url]}),
  remove:async target=>{removed.push(target.id);return 1;},
 });
 assert.deepEqual(result,{sent:1,removed:1,web_unsupported:1,web_failed:1});
 assert.deepEqual(removed,['b']);
 assert.deepEqual(built.map(b=>[b.id,b.payload.binding_id,b.options.TTL,b.options.urgency]).sort(),[['a','b-a',3600,'high'],['b','b-b',3600,'high'],['c','b-c',3600,'high']]);
});
