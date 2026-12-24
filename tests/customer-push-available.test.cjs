// Customer web push, the gate (20261224050500): until the owner turns it on (customer_push_settings.enabled with its
// function_url), customer_push_status says it is not available and a browser cannot be saved (PUSH_OFF), so the store
// promises nothing that nothing will send. Removing still works, for sign-out. The VAPID public key comes with the status
// only when it is available, and nothing else of push_config ever does. A null endpoint asks only whether it is
// available. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop}=require('./customer-fixture.cjs');

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/av1',p256dh:'BPk'+'1'.padStart(84,'0'),auth:'au'+'1'.padStart(20,'0')};
const URL='https://abcdefgh.supabase.co/functions/v1/customer-push';

test('customer push | available only once enabled with its function, the key only then, saving refused while off',async t=>{
 const {c,customer,call}=await shop(t);
 const huda=await customer('0944300501','هدى');
 const status=endpoint=>call(huda,'select customer_push_status($1)',[endpoint]);
 const save=()=>call(huda,'select customer_save_push_subscription($1,$2,$3,$4)',[sub.endpoint,sub.p256dh,sub.auth,'orders-v1']);
 const settings=(sql,args)=>c.raw('update naturecare_private.customer_push_settings set '+sql,args);
 await c.raw("insert into push_config(key,value) values('vapid_public','BKeyPublic'),('vapid_private','secret-private'),('push_secret','secret-shared') on conflict (key) do update set value=excluded.value");

 // Off by default: a null endpoint is allowed and answers only false values; nothing of push_config comes back.
 assert.deepEqual(await status(null),{available:false,subscribed:false});
 assert.deepEqual(await status(sub.endpoint),{available:false,subscribed:false,categories:{orders:true}});
 await assert.rejects(save(),/PUSH_OFF/);
 assert.equal((await c.raw('select count(*)::int n from naturecare_private.customer_push_subscriptions'))[0].n,0);

 // Enabled without its function: still not available.
 await settings('enabled=true');
 assert.deepEqual(await status(null),{available:false,subscribed:false});
 await assert.rejects(save(),/PUSH_OFF/);

 // Both: available, with the public key and nothing else.
 await settings('function_url=$1',[URL]);
 assert.deepEqual(await status(null),{available:true,subscribed:false,key:'BKeyPublic'});
 assert.deepEqual(await save(),{ok:true});
 const on=await status(sub.endpoint);
 assert.deepEqual(on,{available:true,subscribed:true,categories:{orders:true},key:'BKeyPublic'});
 assert.doesNotMatch(JSON.stringify(on),/secret/);

 // Turned off again: her saved browser reads as paused (subscribed, not available), and removing still works.
 await settings('enabled=false');
 assert.deepEqual(await status(sub.endpoint),{available:false,subscribed:true,categories:{orders:true}});
 await assert.rejects(save(),/PUSH_OFF/);
 assert.deepEqual(await call(huda,'select customer_remove_push_subscription($1)',[sub.endpoint]),{ok:true,removed:1});
 assert.deepEqual(await status(sub.endpoint),{available:false,subscribed:false,categories:{orders:true}});
});
