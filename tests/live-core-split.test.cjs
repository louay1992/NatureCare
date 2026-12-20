/* live-core.js is split from the captain's captain-live.js (spec 1.4): the shared pieces (refusal test, back-off, the
   signal debounce, the missing-function test) live in the root core and the captain controller uses them, so the captain
   and the marketer apps cannot drift apart. The captain's behaviour is pinned by its own tests (tests/captain-live*). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {core}=require('./live-core-harness.cjs');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('the core exposes the shared pieces and the room controller',()=>{
 for(const name of ['createRoom','backoff','debounceDelay','isRefused','isSocketRefused','isMissing','reconnectAfterMs'])
  assert.equal(typeof core[name],'function',name);
 assert.equal(core.DEBOUNCE_MS,250);
 assert.equal(core.MAX_WAIT_MS,1000);
 assert.equal(core.REFUSED_BACKOFF_MS,5*60_000);
});

test('the debounce waits 250 ms after the last signal, never more than 1 s after the first',()=>{
 assert.equal(core.debounceDelay(0,0),250);
 assert.equal(core.debounceDelay(0,800),200);
 assert.equal(core.debounceDelay(0,1200),0);
});

test('a missing function is PGRST202 or a 404, optionally naming the function',()=>{
 assert.equal(core.isMissing({code:'PGRST202'}),true);
 assert.equal(core.isMissing({status:404}),true);
 assert.equal(core.isMissing({message:'Could not find the function public.captain_live_digest'},'captain_live_digest'),true);
 assert.equal(core.isMissing({message:'Could not find the function public.team_chat'},'captain_live_digest'),false);
 assert.equal(core.isMissing({code:'57014'}),false);
 assert.equal(core.isMissing(null),false);
});

test('the captain controller is built on the core, in the browser and in the apps',()=>{
 const captain=read('captain-live.js');
 assert.match(captain,/require\('\.\/live-core\.js'\)/,'the apps (Metro) and node load the core next to it');
 assert.match(captain,/root\.NatureCareLive/,'the browser loads it as a global first');
 for(const piece of ['isRefused','backoff','debounceDelay','isMissing'])assert.match(captain,new RegExp('core\\.'+piece+'\\('),piece);
 assert.doesNotMatch(captain,/const REFUSED=/,'the refusal test lives in the core only');
 // The captain loads the same way in a browser context: core first, then the controller.
 const context=vm.createContext({});
 vm.runInContext(read('live-core.js'),context);
 vm.runInContext(read('captain-live.js'),context);
 assert.equal(typeof context.NatureCareLive.createRoom,'function');
 assert.equal(typeof context.CaptainLive.createController,'function');
});

test('the web captain page loads the core before the controller, and the web build ships it',()=>{
 const html=read('captain.html');
 const core=html.indexOf('<script src="/live-core.js"></script>'),captain=html.indexOf('<script src="/captain-live.js"></script>');
 assert.ok(core>0&&captain>core,'live-core.js before captain-live.js');
 const build=read('scripts/build-web.cjs');
 assert.match(build,/'live-core\.js', 'captain-live\.js'/);
});

test('the core runs on what it is given: no timers, network or Supabase of its own',()=>{
 const source=read('live-core.js');
 assert.doesNotMatch(source,/(^|[^.\w])(setTimeout|clearTimeout|setInterval|fetch|navigator|window|document)\s*\(/m);
 assert.doesNotMatch(source,/supabase/i);
 assert.doesNotMatch(source,/Math\.random\(\)/,'randomness comes from the injected clock');
 const types=read('live-core.d.ts');
 for(const name of ['createRoom','RoomOptions','Room','backoff','reconnectAfterMs','LiveState'])assert.match(types,new RegExp('\\b'+name+'\\b'),name);
});
