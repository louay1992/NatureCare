// What the console shows of another place keeps that place's own words: the button of a marketer's card, the message a
// customer receives, the name of the service that sends it. The console's neutral wording stops at such a quotation.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('a preview and a sample say what the app and the server say',()=>{
 const button=/<i>([^<]+)<\/i><\/div>\s*<div class="stage-footer"/.exec(read('console-home-cards.js'))?.[1];
 assert.ok(button&&read('apps/marketer/src/live/storefront/HomeStage.tsx').includes(`"${button}"`),'the card preview shows «'+button+'», which the marketer never sees');
 const sample=/مثال للرسالة · ([^<]+)</.exec(read('console-express-settings.js'))[1],asked=sample.slice(sample.indexOf('التوصيل.')+8).trim();
 assert.ok(read('supabase/migrations/20261216190000_express_delivery.sql').includes(asked),'the server never sends «'+asked+'»');
 assert.match(read('console-otp-window.js'),/id="otp-heading">راسل /,'the card names its provider');
});
