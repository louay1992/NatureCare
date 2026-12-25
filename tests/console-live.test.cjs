/* The console's live sections (console-live.js, docs/console-realtime.ar.md): what a quiet read does to a list the staff
   member is reading. A row that changed is updated where it stands, a new one is counted and never inserted, one that
   left the view stays and is marked, and a page's own read always wins over a quiet one. Everything runs on an injected
   clock and in-memory rows; the markup and the motion are driven in tests/console-live-browser.cjs. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-live.js');

test('the counted arrivals read as Arabic says them, for new rows and for rows that entered or left the view',async()=>{
 const {liveLabel}=await load();
 const said=(kind,...n)=>n.map(x=>liveLabel('orders',kind,x));
 assert.deepEqual(said('new',1,2,3,10,11,99,100,103),['وصل طلب جديد','وصل طلبان جديدان','3 طلبات جديدة','10 طلبات جديدة','11 طلبًا جديدًا','99 طلبًا جديدًا','100 طلب جديد','103 طلبات جديدة']);
 assert.deepEqual(said('entered',1,2,5,12),['طلب دخل القائمة','طلبان دخلا القائمة','5 طلبات دخلت القائمة','12 طلبًا دخل القائمة']);
 assert.deepEqual(said('left',1,2,5,12),['طلب خرج من القائمة','طلبان خرجا من القائمة','5 طلبات خرجت من القائمة','12 طلبًا خرج من القائمة']);
 assert.equal(liveLabel('followups','new',2),'وصلت متابعتان جديدتان');
 assert.equal(liveLabel('followups','new',1),'وصلت متابعة جديدة');
 assert.equal(liveLabel('decisions','new',4),'4 طلبات قرار جديدة');
 assert.equal(liveLabel('captain-requests','new',11),'11 طلبًا جديدًا');
});

test('invoices, transfers, products, movements and warehouses are counted with their own words',async()=>{
 const {liveLabel}=await load();
 const said=(section,kind,...n)=>n.map(x=>liveLabel(section,kind,x));
 assert.deepEqual(said('invoices','new',1,2,3,12,100),['وصلت فاتورة جديدة','وصلت فاتورتان جديدتان','3 فواتير جديدة','12 فاتورة جديدة','100 فاتورة جديدة']);
 assert.deepEqual(said('invoices','left',1,2,4),['فاتورة خرجت من القائمة','فاتورتان خرجتا من القائمة','4 فواتير خرجت من القائمة']);
 assert.deepEqual(said('transfers','entered',1,2,5),['مناقلة دخلت القائمة','مناقلتان دخلتا القائمة','5 مناقلات دخلت القائمة']);
 assert.deepEqual(said('stock','new',1,2,6,11),['أُضيف منتج جديد','أُضيف منتجان جديدان','6 منتجات جديدة','11 منتجًا جديدًا']);
 assert.deepEqual(said('movements','new',1,3),['سُجّلت حركة جديدة','3 حركات جديدة']);
 assert.deepEqual(said('warehouses','left',1,2),['مستودع خرج من القائمة','مستودعان خرجا من القائمة']);
 assert.equal(liveLabel('home','new',2),'وصل طلبان جديدان','the home page counts orders');
 const {needLabel}=await load();
 assert.deepEqual([1,2,3,11].map(n=>needLabel(n,'طلبات سحب')),['بند جديد يحتاج تدخلك: طلبات سحب','بندان جديدان يحتاجان تدخلك','3 بنود جديدة تحتاج تدخلك','11 بندًا جديدًا يحتاج تدخلك']);
});

test('a changed row is updated where it stands and a new one is only counted',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'a',v:0},{id:'b',v:0}],fresh:[{id:'x',v:0},{id:'a',v:0},{id:'b',v:7}],size:25,offset:0,heard:new Set(['x','b']),growth:1});
 assert.deepEqual(m.rows,[{id:'a',v:0},{id:'b',v:7}],'the rows on screen keep their places, with the values of this moment');
 assert.deepEqual([m.arrivals,m.count,m.gone],[['x'],1,[]]);
});

test('a row that left the view stays on screen and is named as gone',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'a'},{id:'b'}],fresh:[{id:'a'}],size:25,offset:0,heard:new Set(['b']),growth:-1});
 assert.deepEqual([m.rows,m.gone],[[{id:'a'},{id:'b'}],['b']]);
});

test('a row that a new one pushed to the next page is not said to have left',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'a'},{id:'b'}],fresh:[{id:'x'},{id:'a'}],size:2,offset:0,heard:new Set(['x']),growth:1});
 assert.deepEqual([m.arrivals,m.gone],[['x'],[]]);
});

test('a row pulled in from the next page by one that left is not new',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'a'},{id:'b'}],fresh:[{id:'b'},{id:'c'}],size:2,offset:0,heard:new Set(['a']),growth:-1});
 assert.deepEqual([m.arrivals,m.count,m.gone],[[],0,['a']]);
});

test('more arrivals than one page holds are counted by the total',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'a'},{id:'b'}],fresh:[{id:'x'},{id:'y'}],size:2,offset:0,heard:new Set(['x','y']),growth:9});
 assert.deepEqual([m.arrivals,m.count],[['x','y'],9]);
});

test('on a later page the rows only shift: new ones are counted by the total, and only a row a signal named has left',async()=>{
 const {mergeLive}=await load();
 const m=mergeLive({shown:[{id:'e'},{id:'f'},{id:'g'}],fresh:[{id:'d'},{id:'e'},{id:'g'}],size:3,offset:3,heard:new Set(['x','f']),growth:1});
 assert.deepEqual([m.arrivals,m.count,m.gone],[[],1,['f']]);
});

/* ---------- one list being read ---------- */
const page=(names,extra={})=>({rows:[...names].map(id=>({id,v:0})),total:names.length,offset:0,...extra});
const ids=result=>result.rows.map(r=>r.id).join('');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function clock(){
 let now=0,seq=0;const timers=new Map();
 return {now:()=>now,random:()=>0.5,setTimeout:(fn,ms)=>{timers.set(++seq,{at:now+ms,fn});return seq;},clearTimeout:id=>timers.delete(id),
  async advance(ms){const end=now+ms;await flush();for(;;){const due=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;timers.delete(due[0]);now=due[1].at;due[1].fn();await flush();}now=end;await flush();}};
}
// A list of three orders on screen; h.server is what the next read answers.
async function list(options={}){
 const {listView}=await load();
 const h={clock:clock(),slice:{result:page('abc'),loading:false},server:page('abc'),reads:0,busy:false,key:'all',painted:[],gate:null};
 h.view=listView({clock:h.clock,slice:()=>h.slice,size:()=>25,offset:()=>h.slice.result?.offset||0,key:()=>h.key,busy:()=>h.busy,total:r=>r.total,
  read:async()=>{h.reads++;const answer=structuredClone(h.server);if(h.gate)await h.gate;return answer;},
  paint:(before,after,info)=>h.painted.push({before,after,...info}),...options});
 h.view.sync();
 return h;
}

test('a signal reads the list once and updates it in place, with the counts of this moment',async()=>{
 const h=await list();
 h.server=page('xabc');h.server.rows[3].v=5;
 h.view.hear('x');h.view.hear('c');
 await h.view.refresh('signal');
 assert.equal(h.reads,1);assert.equal(ids(h.slice.result),'abc','nothing is inserted under the reader');
 assert.equal(h.slice.result.rows[2].v,5);assert.equal(h.slice.result.total,4);
 assert.deepEqual(h.view.status(),{count:1,arrivals:['x'],gone:[]});
 assert.equal(h.painted.length,1);
});

test('the press brings the counted rows in at once, without another read',async()=>{
 const h=await list();
 h.server=page('xabc');h.view.hear('x');await h.view.refresh('signal');
 assert.deepEqual(h.view.show(),{ids:['x']});
 assert.equal(ids(h.slice.result),'xabc');assert.equal(h.reads,1);
 assert.deepEqual(h.view.status(),{count:0,arrivals:[],gone:[]});
});

test('when every row of a later page is gone, the button leads to the first page and not to an empty one',async()=>{
 const h=await list({size:()=>3});
 h.slice.result=page('abc',{offset:3,total:6});h.view.sync();
 h.server=page('',{offset:3,total:3});
 for(const id of 'abc')h.view.hear(id);
 await h.view.refresh('signal');
 assert.deepEqual(h.view.status().gone,['a','b','c']);
 assert.deepEqual(h.view.show(),{first:true});
});

test('a read that finds nothing changed paints nothing',async()=>{
 const h=await list();
 await h.view.refresh('safety');
 assert.equal(h.painted.length,0);
});

test('a quiet read is dropped when the page read its own list meanwhile',async()=>{
 const h=await list();let open;
 h.gate=new Promise(r=>{open=r;});h.server=page('xabc');
 const read=h.view.refresh('signal');await flush();
 h.slice.result=page('qrs');h.view.sync();open();await read;
 assert.equal(ids(h.slice.result),'qrs','the newer page stays');
});

test('signals one after another read the list at most once every three seconds',async()=>{
 const h=await list();
 h.view.hear('a');await h.view.refresh('signal');
 h.view.hear('b');const second=h.view.refresh('signal');
 await h.clock.advance(2900);assert.equal(h.reads,1);
 await h.clock.advance(200);await second;assert.equal(h.reads,2);
});

test('a section whose read is heavier waits longer between two reads of a busy minute',async()=>{
 const h=await list({gapMs:10000});
 h.view.hear('a');await h.view.refresh('signal');assert.equal(h.reads,1,'the first one is read at once');
 h.view.hear('b');const second=h.view.refresh('signal');
 await h.clock.advance(9900);assert.equal(h.reads,1);
 await h.clock.advance(200);await second;assert.equal(h.reads,2);
});

test('a quiet read waits until the staff member’s own write has landed',async()=>{
 const h=await list();
 h.busy=true;const read=h.view.refresh('signal');
 await h.clock.advance(1000);assert.equal(h.reads,0);
 h.busy=false;await h.clock.advance(300);await read;assert.equal(h.reads,1);
});

test('a change the page read by itself after the signal is not read again',async()=>{
 const h=await list();
 h.view.hear('x');h.slice.result=page('xabc');h.view.sync();
 await h.view.refresh('signal');
 assert.equal(h.reads,0);
});

test('a filter that changed and is about to be read stops the quiet read',async()=>{
 const h=await list();h.key='waiting';
 await h.view.refresh('safety');
 assert.equal(h.reads,0);
});

test('an empty list has nothing to keep in place, so its first rows come in at once',async()=>{
 const h=await list();h.slice.result=page('');h.view.sync();
 h.server=page('x');h.view.hear('x');
 await h.view.refresh('signal');
 assert.equal(ids(h.slice.result),'x');
 assert.deepEqual([h.painted[0].whole,h.painted[0].fresh,h.view.status().count],[true,['x'],0]);
});

test('on a later page the press asks for the first page, where the new rows are',async()=>{
 const h=await list({size:()=>3});h.slice.result=page('def',{total:9,offset:3});h.view.sync();
 h.server=page('cde',{total:10,offset:3});h.view.hear('x');
 await h.view.refresh('signal');
 assert.equal(h.view.status().count,1);
 assert.deepEqual(h.view.show(),{first:true});
});

test('without anything waiting the press changes nothing',async()=>{
 const h=await list();
 assert.deepEqual(h.view.show(),{ids:[]});
 assert.equal(ids(h.slice.result),'abc');
});

test('a signal still waiting for its read when the button is pressed is read all the same',async()=>{
 const h=await list();
 h.server=page('xabc');h.view.hear('x');await h.view.refresh('signal');
 h.view.hear('y');const read=h.view.refresh('signal');
 h.view.show();
 await h.clock.advance(3000);await read;
 assert.equal(h.reads,2);
});

test('a press while a quiet read is on its way does not lose what that read brings',async()=>{
 const h=await list();
 h.server=page('xabc');h.view.hear('x');await h.view.refresh('signal');await h.clock.advance(3000);
 let open;h.gate=new Promise(r=>{open=r;});h.server=page('yxabc');h.view.hear('y');
 const read=h.view.refresh('signal');await flush();
 h.view.show();open();await read;
 assert.equal(ids(h.slice.result),'xabc');assert.deepEqual(h.view.status().arrivals,['y']);
});

/* ---------- a page of counters ---------- */
// Three numbers with their own sources: orders feed the open count and the slow list of what needs attention, invoices
// only their own. h.read lists what was read, in order.
async function numbers(options={}){
 const {counters}=await load();
 const h={clock:clock(),read:[],painted:[],busy:false,fail:null};
 const source=(name,gapMs,restMs)=>({gapMs,restMs,read:async()=>{h.read.push(name);if(h.fail===name)throw Error('no answer');}});
 h.page=counters({clock:h.clock,busy:()=>h.busy,painted:name=>h.painted.push(name),
  sources:{open:source('open',15000,60000),attention:source('attention',60000,300000),invoices:source('invoices',15000,30000)},
  feeds:{orders:{order:['open','attention']},invoices:{invoice:['invoices']}},...options});
 h.names=()=>h.read.splice(0).join(' ');
 return h;
}

test('a signal reads the counters its section feeds and no other, once for changes that come together',async()=>{
 const h=await numbers();
 h.page.enter();await h.clock.advance(5000);h.names();await h.clock.advance(60000);
 h.page.hear('orders','order');h.page.hear('orders','order');h.page.hear('orders','order');
 await h.clock.advance(1000);
 assert.equal(h.names(),'open attention');
 h.page.hear('invoices','invoice');h.page.hear('invoices','unknown');
 await h.clock.advance(1000);
 assert.equal(h.names(),'invoices');
});

test('a counter that keeps changing is read at once, then at its own pace, and the last change is never lost',async()=>{
 const h=await numbers();
 h.page.enter();await h.clock.advance(120000);h.names();
 for(let i=0;i<60;i++){h.page.hear('orders','order');await h.clock.advance(1000);}
 const read=h.names().split(' ');
 assert.deepEqual([read.filter(n=>n==='open').length,read.filter(n=>n==='attention').length],[4,1]);
 await h.clock.advance(60000);
 assert.equal(h.names(),'attention open','each is read once more, for the changes after its last read');
 await h.clock.advance(4*60000);assert.equal(h.names(),'','then nothing');
});

test('without the live line each counter is read when it is old enough, and a live quiet page only every five minutes',async()=>{
 const h=await numbers();
 h.page.enter();await h.clock.advance(5000);h.names();
 const tick=async reason=>{h.page.read('orders',reason);h.page.read('invoices',reason);await h.clock.advance(1000);};
 for(let i=0;i<10;i++){await h.clock.advance(29000);await tick('fallback');}
 const read=h.names().split(' '),of=name=>read.filter(n=>n===name).length;
 assert.deepEqual([of('invoices'),of('open'),of('attention')],[10,5,1]);
 h.page.read('orders','signal');await h.clock.advance(1000);assert.equal(h.names(),'','its signals were heard already');
 await tick('safety');assert.equal(h.names(),'');
 await h.clock.advance(5*60000);await tick('safety');
 assert.equal(h.names(),'open attention invoices');
});

test('the page’s own read answers its entrance, and what changed while it ran is read once more',async()=>{
 const h=await numbers();
 h.busy=true;h.page.enter();h.page.hear('invoices','invoice');
 await h.clock.advance(3000);assert.equal(h.names(),'','nothing is read beside the page’s own read');
 h.busy=false;h.page.loaded();
 await h.clock.advance(1000);assert.equal(h.names(),'','the page holds every number of this moment');
 await h.clock.advance(15000);assert.equal(h.names(),'invoices');
 await h.clock.advance(5*60000);assert.equal(h.names(),'');
});

test('a page that was left reads nothing, and coming back to it reads each counter once',async()=>{
 const h=await numbers();
 h.page.enter();await h.clock.advance(120000);h.names();
 h.page.hear('orders','order');h.page.leave();h.page.hear('invoices','invoice');
 await h.clock.advance(120000);assert.equal(h.names(),'');
 h.page.enter();for(const topic of ['orders','invoices'])h.page.read(topic,'subscribed');
 await h.clock.advance(5000);
 assert.deepEqual(h.names().split(' ').sort(),['attention','invoices','open'],'the rooms that join on the way in ask for the same read');
});

test('a counter that does not answer leaves its number as it was and holds no other back',async()=>{
 const h=await numbers();
 h.page.enter();await h.clock.advance(120000);h.names();h.painted.length=0;
 h.fail='open';h.page.hear('orders','order');await h.clock.advance(1000);
 assert.deepEqual([h.names(),h.painted],['open attention',['attention']]);
 h.fail=null;h.page.hear('orders','order');await h.clock.advance(15000);
 assert.deepEqual([h.names(),h.painted],['open',['attention','open']]);
});

test('an answer older than the page’s own read is dropped, and the counter is asked for once more',async()=>{
 const h=await numbers({sources:{open:{gapMs:15000,restMs:60000,read:()=>new Promise(done=>{h.read.push('open');h.answer=done;})}},feeds:{orders:{order:['open']}},
  painted:(name,put)=>h.painted.push(put)});
 h.page.enter();await h.clock.advance(2000);
 h.page.loaded();h.answer('old');await h.clock.advance(100);
 assert.deepEqual(h.painted,[],'the page holds newer numbers');
 await h.clock.advance(15000);h.answer('new');await h.clock.advance(100);
 assert.deepEqual([h.names(),h.painted],['open open',['new']]);
});

/* ---------- the rooms ---------- */
function transport(){
 const joins=[];
 return {joins,join(topic,on){const h={topic,on,left:false};joins.push(h);return h;},leave(h){h.left=true;}};
}
const open=t=>t.joins.filter(j=>!j.left).map(j=>j.topic).join(' ');
// The rooms on a fake transport: what each section read, and why, and what it heard.
async function rooms(){
 require('../live-core.js');
 const {liveRooms}=await load();
 const h={clock:clock(),transport:transport(),reads:[],heard:[]};
 h.rooms=liveRooms({core:globalThis.NatureCareLive,clock:h.clock,transport:h.transport,
  read:async(section,reason)=>{h.reads.push(section+':'+reason);},hear:(section,signal)=>h.heard.push(section+':'+signal.id),state:()=>{}});
 return h;
}

test('a section is listened to only while it is in view',async()=>{
 const h=await rooms();
 h.rooms.follow(['orders']);assert.equal(open(h.transport),'console:orders');
 h.rooms.follow(['orders']);assert.equal(h.transport.joins.length,1,'asking again joins nothing new');
 h.rooms.follow(['orders','followups']);assert.equal(open(h.transport),'console:orders console:followups');
 h.rooms.follow(['followups']);assert.equal(open(h.transport),'console:followups');
 h.rooms.follow([]);assert.equal(open(h.transport),'');
});

test('the page reads its own first list, and the first subscription closes the gap with one read',async()=>{
 const h=await rooms();
 h.rooms.follow(['orders']);await flush();
 assert.deepEqual(h.reads,[]);
 h.transport.joins[0].on.status('SUBSCRIBED');await flush();
 assert.deepEqual(h.reads,['orders:subscribed']);
});

test('live and quiet, a section is checked every five minutes; without Realtime it is read every thirty seconds',async()=>{
 const h=await rooms();
 h.rooms.follow(['orders']);h.transport.joins[0].on.status('SUBSCRIBED');await flush();h.reads.length=0;
 await h.clock.advance(5*60000-1);assert.deepEqual(h.reads,[]);
 await h.clock.advance(1);assert.deepEqual(h.reads,['orders:safety']);h.reads.length=0;
 h.transport.joins[0].on.status('CHANNEL_ERROR',new Error('unauthorized'));
 await h.clock.advance(60000);assert.deepEqual(h.reads,['orders:fallback','orders:fallback']);
});

test('a hidden tab leaves its channels and reads nothing, and catches up when it is looked at again',async()=>{
 const h=await rooms();
 h.rooms.follow(['orders']);h.transport.joins[0].on.status('SUBSCRIBED');await flush();h.reads.length=0;
 h.rooms.visible(false);await h.clock.advance(10*60000);
 assert.equal(open(h.transport),'');assert.deepEqual(h.reads,[]);
 h.rooms.visible(true);await h.clock.advance(100);
 assert.equal(open(h.transport),'console:orders');assert.deepEqual(h.reads,['orders:resume']);
});

test('the page can ask what a section hears now, so its status is right the moment it opens',async()=>{
 const h=await rooms();
 h.rooms.follow(['orders']);assert.equal(h.rooms.state('orders'),'joining');
 h.transport.joins[0].on.status('SUBSCRIBED');assert.equal(h.rooms.state('orders'),'live');
 h.rooms.connected(false);assert.equal(h.rooms.state('orders'),'paused');
 assert.equal(h.rooms.state('followups'),'off');
});
