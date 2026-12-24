// «closed» is the customer's phone off (owner, 23 December 2026), not a closed shop: the console assistant says so, and
// keeps the order open with the captain's next step, as it does for «no_answer».
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('the console assistant reads closed as the customer\'s phone off, with the captain\'s next step',async()=>{
 const {explainOrder}=await import('../supabase/functions/admin-ai/logic.js');
 const at='2026-12-24T09:15:00Z';
 const said=explainOrder({id:'o3',number:'1702',status:'closed',status_at:at,at,holds:[]});
 const titles=said.evidence.map(e=>e.title).join(' | ');
 assert.match(titles,/حالة الطلب · الهاتف مغلق/);
 assert.doesNotMatch(JSON.stringify(said),/المحل مغلق/);
});
