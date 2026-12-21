/* The test-side client of the change-only catalogue sync (catalogue-delta spec §6.6–§6.8, §10.1 and the owner's
   correction §20.1). It mirrors the merge rules the marketer app's merge.ts (PR B) implements, so that the server tests
   can assemble a viewer's catalogue from sync answers alone and compare it with a fresh full read:
   - a complete set replaces every card; a delta replaces the returned cards and deletes the removed group keys;
   - field patches come in blocks `{f: [fields], r: [rows]}`; a row `[group key, card id | null, value per field…,
     [option rows]]` sets each field of the block on the card under that key (deleting it when the value is "~"), and
     each option row `[id, value per field…]` on that option; values `{"$": hash}` come from the answer's `dict`. A row
     that does not fit the held card (unknown key, another card id, other options) asks for that card (`cards:` page);
   - lanes: `remaining` sets the remaining count of every offer object with that id, `stock` sets options' `available`,
     `labels` keeps the availability labels map (§7);
   - order: a complete set takes `order`; a delta inserts returned cards after their `after` predecessor; an
     `order_hash` mismatch or a card without a place asks for the order (`order` page);
   - `top` replaces the non-product keys.
   Only the sync RPCs are called; every count and byte of what they sent is kept for the tests' budgets. */
const crypto=require('node:crypto');

const CONTENT=new Set(['id','name','tags','unit','media','usage','summary','warnings','category_id','description','ingredients',
 'max_order_qty','family','options','option_value','option_swatch']);
const SUPERVISORS=new Set(['sup','supB','supC','deputy','manager']);
const gkey=card=>card.family?'f:'+card.family.id:'s:'+card.id;
const orderHash=order=>crypto.createHash('sha256').update(order.join(','),'utf8').digest('hex').slice(0,16);
const rpcOf=role=>SUPERVISORS.has(role)?'supervisor_catalogue_sync':'catalogue_sync';
const fullOf=role=>SUPERVISORS.has(role)?'supervisor_storefront_catalog':'commerce_catalog';
const empty=()=>({byKey:new Map(),order:[],top:{},cursor:null,labels:{products:{},multi_provinces:[]}});

// The labels lane (§7): `all` replaces the map, otherwise `set` (product → dictionary key) and `del` change it;
// `multi_provinces` comes only with every label (`all`, a geography change); a subset lane keeps the list held.
function mergeLabels(held,lane){
 const products=lane.all?{}:{...held.products};
 for(const id of lane.del||[])delete products[id];
 for(const [id,k] of Object.entries(lane.set||{}))products[id]=lane.dict[k];
 return {products,multi_provinces:lane.multi_provinces??held.multi_provinces};
}
const assembleLabels=state=>({products:state.labels.products,multi_provinces:state.labels.multi_provinces});

const resolve=(v,dict)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===1&&typeof v.$==='string'?dict[v.$]:v;
// One field patch row `[group key, card id | null, value per field…, [option rows]]` of a block with fields `fields`:
// each field of the block is set, or deleted when its value is "~"; every other field is kept. Returns the patched copy,
// or null when the row does not fit the card (another card id, other options).
function setFields(target,values,fields,dict){
 for(const [i,f] of fields.entries()){if(values[i]==='~')delete target[f];else target[f]=resolve(values[i],dict);}
}
function patchOne(card,row,fields,dict){
 const id=row[1]===null?row[0].slice(2):row[1];
 if(!card||card.id!==id)return null;
 const out={...card};
 setFields(out,row.slice(2,2+fields.length),fields,dict);
 const opts=row.length>2+fields.length?row[2+fields.length]:null;
 if(opts||card.options){
  if(!opts||!card.options||opts.length!==card.options.length)return null;
  const options=[];
  for(const [i,o] of card.options.entries()){
   if(o.id!==opts[i][0])return null;
   const x={...o};setFields(x,opts[i].slice(1),fields,dict);options.push(x);
  }
  out.options=options;
 }
 return out;
}
// The remaining lane and the stock lane on one card; the same object when nothing applies.
function lanes(card,remaining,stock){
 let changed=false;
 const offer=o=>{
  if(o&&typeof o==='object'&&o.id in remaining&&o.remaining!==remaining[o.id]){changed=true;return {...o,remaining:remaining[o.id]};}
  return o;
 };
 const one=x=>{
  const y={...x};
  for(const k of ['offer','free_offer','deal_offer'])if(k in y)y[k]=offer(y[k]);
  if('available' in y&&y.id in stock&&y.available!==stock[y.id]){changed=true;y.available=stock[y.id];}
  return y;
 };
 const out=one(card);
 if(card.options)out.options=card.options.map(one);
 return changed?out:card;
}

// The remaining lane on the top-level keys (gap plan step 3c): every object there with an offer id of the lane and a
// `remaining` field takes the lane's count, never below 0 (as daily_deals shows it). The same object when nothing applies.
function topLane(top,remaining){
 const walk=x=>{
  if(Array.isArray(x)){let changed=false;const y=x.map(v=>{const w=walk(v);if(w!==v)changed=true;return w;});return changed?y:x;}
  if(!x||typeof x!=='object')return x;
  let y=x;
  for(const [k,v] of Object.entries(x)){const w=walk(v);if(w!==v){if(y===x)y={...x};y[k]=w;}}
  if(typeof x.id==='string'&&x.id in remaining&&'remaining' in x){
   const r=Math.max(0,Number(remaining[x.id]));
   if(x.remaining!==r){if(y===x)y={...x};y.remaining=r;}
  }
  return y;
 };
 return walk(top);
}

// Apply the pages of one sync (or one repair page). Returns the new state and what still has to be fetched.
function applyAnswers(state,answers){
 const first=answers[0],last=answers.at(-1);
 const complete=!!first.complete;
 const byKey=complete?new Map():new Map(state.byKey);
 const needCards=new Set();
 const returned=[],removed=new Set(),after={};
 const remaining={},stock={};
 let top=state.top,hash=null,order=null,labelState=state.labels||empty().labels;
 for(const a of answers){
  if(a.labels)labelState=mergeLabels(labelState,a.labels);
  const dict=a.dict||{};
  for(const card of a.cards||[]){const k=gkey(card);byKey.set(k,card);returned.push(k);removed.delete(k);}
  for(const block of a.patches||[])for(const row of block.r){
   const r=patchOne(byKey.get(row[0]),row,block.f,dict);
   if(r)byKey.set(row[0],r);else needCards.add(row[1]===null?row[0].slice(2):row[1]);
  }
  for(const k of a.removed||[]){byKey.delete(k);removed.add(k);}
  Object.assign(after,a.after||{});
  Object.assign(remaining,a.remaining||{});
  Object.assign(stock,a.stock||{});
  if(a.top)top=a.top;
  // Only the top-level keys that changed (gap plan step 3b): those keys replaced, the others kept.
  if(a.top_patch)top={...top,...a.top_patch};
  if(a.order_hash)hash=a.order_hash;
  if(a.order)order=a.order;
 }
 if(Object.keys(remaining).length||Object.keys(stock).length)for(const [k,card] of byKey)byKey.set(k,lanes(card,remaining,stock));
 if(Object.keys(remaining).length)top=topLane(top,remaining);
 let needsOrder=false;
 if(complete){
  order=order||[];
 }else{
  const moved=new Set([...returned.filter(k=>k in after),...removed]);
  order=state.order.filter(k=>!moved.has(k)&&byKey.has(k));
  const pending=returned.filter(k=>k in after);
  const placed=new Set(order);
  for(let progress=true;pending.length&&progress;){
   progress=false;
   for(let i=0;i<pending.length;i++){
    const k=pending[i],before=after[k];
    if(before!==null&&!placed.has(before))continue;
    order.splice(before===null?0:order.indexOf(before)+1,0,k);placed.add(k);pending.splice(i--,1);progress=true;
   }
  }
  if(pending.length)needsOrder=true;
  for(const k of returned)if(!placed.has(k))needsOrder=true;
 }
 if(order.length!==byKey.size||order.some(k=>!byKey.has(k)))needsOrder=true;
 if(hash&&orderHash(order)!==hash)needsOrder=true;
 return {state:{byKey,order,top,labels:labelState,cursor:last.cursor!==undefined?last.cursor:state.cursor},needCards:[...needCards],needsOrder};
}

// One sync of a viewer: every page, then the repairs. `stats` counts what the server sent.
async function sync(c,role,state){
 const rpc=rpcOf(role);
 const stats={calls:0,pages:0,bytes:0,cards:0,patches:0,removed:0,repairCards:0,orderCalls:0,complete:false,reason:null,answers:[]};
 const ask=async(cursor,page)=>{
  const a=await c.call(role,`select ${rpc}($1,$2)`,[cursor,page],rpc);
  stats.calls++;stats.bytes+=Buffer.byteLength(JSON.stringify(a));stats.answers.push(a);
  return a;
 };
 const answers=[];let page=null;
 do{const a=await ask(state.cursor,page);answers.push(a);page=a.page||null;stats.pages++;}while(page);
 stats.complete=!!answers[0].complete;stats.reason=answers[0].reason||null;
 for(const a of answers){stats.cards+=(a.cards||[]).length;stats.patches+=(a.patches||[]).reduce((n,b)=>n+b.r.length,0);stats.removed+=(a.removed||[]).length;}
 let r=applyAnswers(state,answers);
 for(let round=0;round<4&&(r.needCards.length||r.needsOrder);round++){
  if(r.needCards.length){
   const a=await ask(r.state.cursor,'cards:'+r.needCards.join(','));
   stats.repairCards+=(a.cards||[]).length;
   const x=applyAnswers(r.state,[a]);
   r={...x,needsOrder:r.needsOrder||x.needsOrder};
   continue;
  }
  const a=await ask(r.state.cursor,'order');stats.orderCalls++;
  const byKey=new Map([...r.state.byKey].filter(([k])=>a.order.includes(k)));
  const missing=a.order.filter(k=>!byKey.has(k));
  const st={...r.state,byKey,order:a.order};
  r={state:st,needCards:missing.map(k=>k.slice(2)),needsOrder:false};
  if(missing.length){
   const b=await ask(st.cursor,'cards:'+missing.map(k=>k.slice(2)).join(','));
   stats.repairCards+=(b.cards||[]).length;
   for(const card of b.cards||[])st.byKey.set(gkey(card),card);
   r={state:st,needCards:[],needsOrder:st.order.some(k=>!st.byKey.has(k))};
  }
 }
 if(r.needCards.length||r.needsOrder)throw new Error(`${role}: the sync could not be repaired`);
 return {state:r.state,stats};
}

const assemble=state=>({...state.top,products:state.order.map(k=>state.byKey.get(k))});
const fresh=(c,role)=>c.call(role,`select ${fullOf(role)}()`);

// The delta fixture on the whole chain, after the night (ranks built), with every viewer's catalogue downloaded once
// by the sync. `check(label)` syncs every viewer, asserts that the assembled catalogue equals a fresh full read, and
// returns each viewer's stats.
const VIEWERS=['A1','B1','sup','supB'];
async function syncFixture(t,{viewers=VIEWERS}={}){
 const {bootstrap}=require('../database-fixture.cjs');
 const {deltaCatalogue}=require('./catalogue-delta-fixture.cjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 const states=Object.fromEntries(viewers.map(v=>[v,empty()]));
 const check=async label=>{
  const out={};
  for(const v of viewers){
   const r=await sync(c,v,states[v]);
   states[v]=r.state;out[v]=r.stats;
   const assert=require('node:assert/strict');
   assert.deepEqual(assemble(r.state),await fresh(c,v),`${label} · ${v}`);
  }
  return out;
 };
 return {db,c,states,check,viewers};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

module.exports={gkey,orderHash,applyAnswers,sync,assemble,assembleLabels,mergeLabels,fresh,empty,rpcOf,fullOf,syncFixture,sleep,VIEWERS,SUPERVISORS,CONTENT};
