// The account check of the console when the network fails (console-access.js): «no answer» is told apart from a refusal, nothing
// is sent on grants that could not be checked, and the check is asked again by itself.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const supabase=vm.runInThisContext('(function(){'+fs.readFileSync(path.join(__dirname,'../vendor/supabase.js'),'utf8')+';return supabase})()');

test('no answer is a lost connection, a gateway or a database that could not work; a refusal never is',async()=>{
 const {noAnswer,arabicFailure,arabicFetch}=await import('../console-errors.js');
 const rpc=async send=>(await supabase.createClient('https://project.example','anon',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:arabicFetch(send)}}).rpc('my_access')).error;
 // As the database client gives them, after the console's own translation.
 for(const [say,send] of [
  ['the connection is lost',async()=>{throw new TypeError('Failed to fetch');}],
  ['the request took too long',async()=>{throw Object.assign(new TypeError('Network request failed'),{code:'ABORT_ERR'});}],
  ['a gateway answers with its own page',async()=>new Response('<html><title>502 Bad Gateway</title></html>',{status:502})],
  ['the database is not reached',async()=>Response.json({code:'PGRST002',message:'Could not query the database for the schema cache. Retrying.'},{status:503})],
  ['the database ran out of time',async()=>Response.json({code:'57014',message:'canceling statement due to statement timeout'},{status:500})],
  ['too many connections',async()=>Response.json({code:'53300',message:'sorry, too many clients already'},{status:503})],
  ['too many requests',async()=>Response.json({message:'Too Many Requests'},{status:429})],
 ])assert.equal(noAnswer(arabicFailure(await rpc(send))),true,say);
 for(const [say,send] of [
  ['the account is refused',async()=>Response.json({code:'P0001',message:'غير مسموح'},{status:400})],
  ['no right to the function',async()=>Response.json({code:'42501',message:'permission denied for function my_access'},{status:401})],
  ['the session has ended',async()=>Response.json({code:'PGRST303',message:'JWT expired'},{status:401})],
  ['the function is gone',async()=>Response.json({code:'PGRST202',message:'Could not find the function'},{status:404})],
  ['something unknown',async()=>Response.json({code:'XYZ',message:'odd'},{status:400})],
 ])assert.equal(noAnswer(arabicFailure(await rpc(send))),false,say);
 assert.equal(noAnswer(Error('هذا الحساب غير مخوّل بالدخول إلى لوحة الإدارة.')),false,'the console’s own refusal');
 assert.equal(noAnswer(Object.assign(Error('{}'),{name:'AuthRetryableFetchError'})),true,'the session could not be renewed');
});

// A clock and a server this test decides. `server.answer` is what the account check finds: 'ok', 'silent' or 'refused'.
async function watch(){
 const {createAccessWatch}=await import('../console-access.js');
 const server={answer:'ok',checks:0,strip:[],sent:[],timers:[]};
 const access=createAccessWatch({changed:known=>server.strip.push(known),
  timers:{set:(run,ms)=>server.timers.push({run,ms})&&server.timers.at(-1),clear:timer=>{server.timers=server.timers.filter(t=>t!==timer);}},
  async recheck(){server.checks++;await null;if(server.answer==='ok'){access.heard();return true;}if(server.answer==='silent')access.lost();else access.reset();return false;}});
 const send=access.gate(async url=>{server.sent.push(url.split('/v1/')[1]);if(server.answer==='silent')throw new TypeError('Failed to fetch');return Response.json({});});
 const ask=name=>send('https://project.example/rest/v1/'+name,{method:'POST',body:'{}'});
 return {server,access,ask,send};
}

test('while the account could not be checked nothing is sent, and what waits goes out only after a fresh check',async()=>{
 const {server,access,ask,send}=await watch();
 await ask('rpc/admin_order_directory');assert.deepEqual([server.sent.length,server.checks],[1,0],'a checked account works as always');
 server.answer='silent';access.lost();server.sent=[];
 await assert.rejects(ask('rpc/set_order_note'),error=>/لم يُرسل/.test(error.name+error.message));
 assert.deepEqual([server.sent,server.checks],[[],1],'the write asked for a check, and did not leave');
 for(const own of ['rest/v1/rpc/my_access','rest/v1/rpc/subscription_access','auth/v1/token?grant_type=refresh_token'])await send('https://project.example/'+own).catch(()=>{});
 assert.equal(server.sent.length,3,'the check itself and the session pass');
 server.answer='ok';server.sent=[];
 await Promise.all([ask('rpc/set_order_note'),ask('orders?select=id')]);
 assert.deepEqual([server.sent,server.checks,server.strip],[['rpc/set_order_note','orders?select=id'],2,[false,true]],'one check for both, then both');
});

test('a refusal after the connection returns lets nothing out',async()=>{
 const {server,access,ask}=await watch();
 server.answer='silent';access.lost();server.answer='refused';
 const waiting=[ask('rpc/set_order_note'),ask('orders?select=id')];
 for(const request of waiting)await assert.rejects(request);
 assert.deepEqual([server.sent,server.checks,server.timers],[[],1,[]],'and no check is left waiting');
});

test('the check is asked again by itself with growing pauses, and at once when the connection returns',async()=>{
 const {server,access,ask}=await watch(),tick=async()=>{server.timers.shift().run();for(let i=0;i<8;i++)await null;},pauses=[];
 server.answer='silent';
 // An ordinary request that found no server is the first to say so.
 await assert.rejects(ask('rpc/admin_order_directory'));for(let i=0;i<8;i++)await null;
 assert.deepEqual([server.checks,server.strip],[1,[false]]);
 for(let i=0;i<7;i++){assert.equal(server.timers.length,1,'one check waits at a time');pauses.push(server.timers[0].ms/1000);await tick();}
 assert.deepEqual(pauses,[3,6,12,24,48,60,60]);
 server.answer='ok';await access.back();
 assert.deepEqual([server.strip,server.timers],[[false,true],[]],'it answered: nothing waits');
 server.answer='silent';access.lost();assert.equal(server.timers[0].ms,3000,'the next drop starts again from the short pause');
 for(let i=0;i<5;i++)await assert.rejects(ask('rpc/admin_order_directory'));
 assert.deepEqual(server.timers.map(t=>t.ms),[3000],'what other requests find in between does not put it off');
});
