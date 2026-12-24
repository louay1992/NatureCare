// The customer-push function's loop, bounded (the parent session's review, 24 December 2026): messages go out with at
// most 10 in flight at once, so a full batch finishes well inside the five-minute claim, and no new round is claimed
// after about a minute, so the function always reports before its claims lapse.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../supabase/functions/_shared/customer-push.ts');

const target=n=>({id:'s'+n,endpoint:'https://fcm.googleapis.com/fcm/send/'+n,p256dh:'k',auth:'a'});
const message=(id,claim='c1')=>({id,claim,kind:'missed',title:'NatureCare',body:'تحديث على طلبك',url:'/orders/o'+id,tag:'nc-abcdefabcdefabcd',targets:[target(id)]});

test('customer push delivery | at most 10 sends in flight',async()=>{
 const {drainCustomerPush}=await load();
 let now=0,peak=0;
 const batches=[Array.from({length:25},(_,i)=>message(i+1)),[]];
 const result=await drainCustomerPush({
  claim:async()=>batches.shift()??[],
  send:async()=>{now++;peak=Math.max(peak,now);await new Promise(r=>setTimeout(r,5));now--;return 'sent';},
  settle:async r=>({sent:r.results.length}),
 });
 assert.equal(result.sent,25);
 assert.ok(peak>1,'sends overlap');
 assert.ok(peak<=10,'never more than 10 in flight, saw '+peak);
});

test('customer push delivery | no new round after the time budget',async()=>{
 const {drainCustomerPush}=await load();
 let clock=0,claims=0;
 const result=await drainCustomerPush({
  claim:async()=>{claims++;return [message(claims,'c'+claims)];},
  send:async()=>{clock+=25_000;return 'sent';},
  settle:async()=>({sent:1}),
 },{now:()=>clock});
 assert.equal(claims,3,'rounds start at 0 s, 25 s and 50 s; none after 60 s');
 assert.equal(result.rounds,3);
});
