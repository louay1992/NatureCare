// Customer web push, phase 4.3a: her browser's subscription, saved with her consent, belongs to the last customer who
// signed in on it (saving an endpoint another customer had moves it, never leaves both), is removed on sign-out, and is
// hers alone to read. Staff and anonymous callers cannot use it. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop}=require('./customer-fixture.cjs');

const sub=(n)=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+n,p256dh:'BPk'+n.toString().padStart(84,'0'),auth:'au'+n.toString().padStart(20,'0')});

test('customer push | a subscription saved with consent belongs to the last customer, and goes on sign-out',async t=>{
 const {c,customer,call}=await shop(t);
 const huda=await customer('0944300201','هدى'),rami=await customer('0944300202','رامي');
 const save=(who,s,version='orders-v1')=>call(who,'select customer_save_push_subscription($1,$2,$3,$4)',[s.endpoint,s.p256dh,s.auth,version]);
 const status=(who,endpoint)=>call(who,'select customer_push_status($1)',[endpoint]);
 const rows=async()=>(await c.raw(`select a.phone,s.endpoint,s.consent_version,s.categories from naturecare_private.customer_push_subscriptions s
   join customer_accounts a on a.id=s.account_id order by s.endpoint`));

 // Saving needs the feature available (20261224050500, tests/customer-push-available.test.cjs).
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 assert.deepEqual(await status(huda,sub(1).endpoint),{available:true,subscribed:false,categories:{orders:true},key:null});
 assert.deepEqual(await save(huda,sub(1)),{ok:true});
 assert.deepEqual(await status(huda,sub(1).endpoint),{available:true,subscribed:true,categories:{orders:true},key:null});
 assert.deepEqual((await rows()).map(r=>[r.phone,r.endpoint,r.consent_version]),[['0944300201',sub(1).endpoint,'orders-v1']]);

 // The same browser, now signed in as Rami: the endpoint moves to him, Huda keeps nothing of it.
 assert.deepEqual(await save(rami,sub(1),'orders-v2'),{ok:true});
 assert.deepEqual((await rows()).map(r=>[r.phone,r.endpoint,r.consent_version]),[['0944300202',sub(1).endpoint,'orders-v2']]);
 assert.equal((await status(huda,sub(1).endpoint)).subscribed,false,'she no longer reads it');

 // Saving again refreshes the keys in place.
 await save(rami,{...sub(1),p256dh:sub(9).p256dh});
 assert.equal((await c.raw('select count(*)::int n from naturecare_private.customer_push_subscriptions'))[0].n,1);

 // Sign-out removes it; removing someone else's endpoint removes nothing.
 await save(huda,sub(2));
 assert.deepEqual(await call(huda,'select customer_remove_push_subscription($1)',[sub(1).endpoint]),{ok:true,removed:0});
 assert.deepEqual(await call(rami,'select customer_remove_push_subscription($1)',[sub(1).endpoint]),{ok:true,removed:1});
 assert.deepEqual((await rows()).map(r=>r.phone),['0944300201']);

 // Bad input is refused, with an Arabic detail.
 await assert.rejects(save(huda,{...sub(3),endpoint:'http://push.example.test/x'}),/PUSH_SUBSCRIPTION/);
 await assert.rejects(save(huda,{...sub(3),auth:''}),/PUSH_SUBSCRIPTION/);
 await assert.rejects(save(huda,sub(3),''),/PUSH_CONSENT/);

 // Not a customer: staff and anonymous callers are refused.
 await assert.rejects(c.call('sup','select customer_save_push_subscription($1,$2,$3,$4)',[sub(4).endpoint,sub(4).p256dh,sub(4).auth,'orders-v1']));
 await c.db.exec('reset role;set role anon');
 await assert.rejects(c.db.query('select customer_push_status($1)',[sub(2).endpoint]),/permission denied/);
 await c.db.exec('reset role');
 await c.db.exec('set role authenticated');
 await assert.rejects(c.db.query('select * from naturecare_private.customer_push_subscriptions'),/permission denied/);
 await c.db.exec('reset role');
});
