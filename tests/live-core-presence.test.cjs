/* Presence in the shared client core (live-core.js, spec 1.5 with rev 4 N3 and F13): the key is a role label, never an
   account id; the payload is fixed {v:1, online, typing}; receivers read only the two booleans and ignore an entry under
   their own role key; typing sends exactly two events per burst (on at the first keystroke, off after 5 s without one, on
   send, blur or background) and the receiver clears the dots after a 25 s safety timeout or that sender's message. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {room}=require('./live-core-harness.cjs');

const ROOM='team:'+'a'.repeat(32);
const SECOND=1000;

async function chat(key='marketer'){
 const h=room({presence:{key}});
 h.live.start(ROOM);await h.clock.flush();
 h.status('SUBSCRIBED');await h.clock.flush();
 return h;
}

test('the join carries the role label as the Presence key, and SUBSCRIBED tracks the fixed payload',async()=>{
 const h=await chat();
 assert.deepEqual({...h.joined().options.presence},{key:'marketer'});
 assert.deepEqual(h.transport.tracks.map(t=>t.meta),[{v:1,online:true,typing:false}]);
});

test('a key that is not a short role label is refused (never an account id, S10)',()=>{
 for(const key of ['0b7c4a8e-7a1d-4e0e-9a59-6f1c2f0a9b11','Marketer','supervisor 1','',null])
  assert.throws(()=>room({presence:{key}}),/role label/,String(key));
});

test('a room without Presence never tracks',async()=>{
 const h=room();
 h.live.start(ROOM);await h.clock.flush();h.status('SUBSCRIBED');await h.clock.flush();
 h.live.typing(true);
 assert.equal(h.joined().options.presence,undefined);
 assert.deepEqual(h.transport.tracks,[]);
});

test('peers: only the other role keys, only the two booleans, whatever else a modified client puts in',async()=>{
 const h=await chat();
 h.sync({
  marketer:[{v:1,online:true,typing:true}],
  supervisor:[{v:1,online:true,typing:false,name:'free text',phone:'0999'},{v:1,online:true,typing:'yes'}],
 });
 assert.deepEqual(h.peers.at(-1),[{key:'supervisor',online:true,typing:false}],'own key ignored (F13), extra fields dropped');
 h.sync({supervisor:[{v:1,online:true,typing:true}]});
 assert.deepEqual(h.peers.at(-1),[{key:'supervisor',online:true,typing:true}]);
 h.sync({});
 assert.deepEqual(h.peers.at(-1),[],'Presence leave clears the peer');
 assert.equal(h.live.status().peers.length,0);
});

test('typing: two events per burst, however long the burst',async()=>{
 const h=await chat();
 for(let i=0;i<30;i++){h.live.typing(true);await h.clock.advance(SECOND);}
 assert.deepEqual(h.transport.tracks.slice(1).map(t=>t.meta.typing),[true],'one on at the first keystroke, no refresh');
 await h.clock.advance(4*SECOND-1);
 assert.equal(h.transport.tracks.length,2);
 await h.clock.advance(1);
 assert.deepEqual(h.transport.tracks.slice(1).map(t=>t.meta),[{v:1,online:true,typing:true},{v:1,online:true,typing:false}],
  'off after 5 s without a keystroke');
});

test('typing off at once on send or blur, and on the way to the background',async()=>{
 const h=await chat();
 h.live.typing(true);h.live.typing(false);
 h.live.typing(false);
 assert.deepEqual(h.transport.tracks.slice(1).map(t=>t.meta.typing),[true,false],'an off with nothing on sends nothing');
 h.live.typing(true);
 h.live.foreground(false);
 assert.deepEqual(h.transport.tracks.slice(1).map(t=>t.meta.typing),[true,false,true,false]);
 await h.clock.advance(10*SECOND);
 assert.equal(h.transport.tracks.length,5,'no late off after the idle timer');
});

test('no typing event while the room is not live',async()=>{
 const h=room({presence:{key:'marketer'}});
 h.live.start(ROOM);await h.clock.flush();
 h.live.typing(true);
 assert.deepEqual(h.transport.tracks,[]);
});

test('the receiver hides the dots after 25 s without an off, or when that sender writes',async()=>{
 const h=await chat('supervisor');
 h.sync({marketer:[{v:1,online:true,typing:true}]});
 await h.clock.advance(25*SECOND-1);
 assert.equal(h.peers.at(-1)[0].typing,true);
 await h.clock.advance(1);
 assert.deepEqual(h.peers.at(-1),[{key:'marketer',online:true,typing:false}],'a crashed sender clears within 25 s');
 h.sync({marketer:[{v:1,online:true,typing:true}]});
 assert.equal(h.peers.at(-1)[0].typing,false,'still cleared: the sync repeats the old state');
 h.sync({marketer:[{v:1,online:true,typing:false}]});
 h.sync({marketer:[{v:1,online:true,typing:true}]});
 assert.equal(h.peers.at(-1)[0].typing,true,'a new burst shows again');
 h.live.peerSpoke('marketer');
 assert.deepEqual(h.peers.at(-1),[{key:'marketer',online:true,typing:false}],"that sender's message hides the dots");
});

test('leaving the room clears the peers',async()=>{
 const h=await chat();
 h.sync({supervisor:[{v:1,online:true,typing:true}]});
 h.live.foreground(false);await h.clock.advance(15*SECOND);
 assert.deepEqual(h.peers.at(-1),[]);
 assert.deepEqual(h.clock.pending(),[],'no typing safety timer left behind');
});
