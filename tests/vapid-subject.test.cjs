// The VAPID contact send-push signs every browser push with (the JWT `sub` claim). Apple's push service refuses a
// placeholder contact (BadJwtToken), so it is a real address on the project's domain unless a valid one is configured.
const assert=require('node:assert/strict');
const {test}=require('node:test');

test('the VAPID contact is a real address on the project domain unless one is configured',async()=>{
 const {vapidSubject}=await import('../supabase/functions/_shared/marketer-web-push.ts');
 assert.equal(vapidSubject(undefined),'https://nature-care.net');
 assert.equal(vapidSubject('mailto:admin@example.com'),'https://nature-care.net','never the placeholder');
 assert.equal(vapidSubject('not a contact'),'https://nature-care.net');
 assert.equal(vapidSubject(' mailto:push@nature-care.net '),'mailto:push@nature-care.net');
 assert.equal(vapidSubject('https://web.nature-care.net'),'https://web.nature-care.net');
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../supabase/functions/send-push/index.ts'),'utf8');
 assert.doesNotMatch(source,/example\.com/,'send-push no longer signs with the placeholder');
});
