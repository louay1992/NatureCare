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
