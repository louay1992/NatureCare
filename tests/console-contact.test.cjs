// A phone number of the console: read left to right, with a call, WhatsApp and a copy that name the person (console-contact.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-contact.js');

test('the number is written as it is dialled here, and WhatsApp gets the international form',async()=>{
 const {contactLine}=await load();
 for(const typed of ['0944000001','+963944000001','00963 944 000 001','963944000001','944000001','٠٩٤٤٠٠٠٠٠١']){
  const html=contactLine(typed,'الكابتن سامي');
  assert.ok(html.includes('<bdi class="contact-number" dir="ltr">0944000001</bdi>'),typed);
  assert.ok(html.includes('href="tel:+963944000001"')&&html.includes('href="https://wa.me/963944000001"'),typed);
 }
 // Another country's number keeps its own; a landline is called and copied, and has no WhatsApp.
 assert.ok(contactLine('+905321234567','').includes('https://wa.me/905321234567'));
 assert.ok(contactLine('0114455667','').includes('href="tel:0114455667"')&&!contactLine('0114455667','').includes('wa.me'));
});

test('each way says whom it reaches',async()=>{
 const {contactLine,contact}=await load(),names=html=>[...html.matchAll(/aria-label="([^"]*)"/g)].map(m=>m[1]);
 assert.deepEqual(names(contactLine('0944000001','الكابتن سامي')),['اتصال بالكابتن سامي','مراسلة الكابتن سامي على واتساب','نسخ رقم الكابتن سامي']);
 assert.deepEqual(names(contactLine('0944000001')),['اتصال بالرقم 0944000001','مراسلة الرقم 0944000001 على واتساب','نسخ الرقم 0944000001']);
 assert.deepEqual(names(contact('0944000001','الكابتن سامي')),['0944000001، التواصل مع الكابتن سامي']);
 assert.ok(!contactLine('0944000001','"><img src=x>').includes('<img'));
});

test('nothing stands where there is no number, and what is not a number is only text',async()=>{
 const {contact,contactLine}=await load(),text=html=>html.replace(/<[^>]*>/g,'').trim();
 for(const none of [null,undefined,'','  '])for(const show of [contact,contactLine])assert.equal(show(none,'الزبون'),'');
 // A number the server masks.
 for(const show of [contact,contactLine]){const html=show('09••••001','الزبون');assert.equal(text(html),'09••••001');assert.doesNotMatch(html,/<a |<button/);}
});
