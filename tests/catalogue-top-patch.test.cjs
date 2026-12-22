// Per-key patches of the top-level keys (gap plan step 3b). The cursor carries a version of the top-level keys: the key
// names' hash and one hash per key. When the top-level keys change, a viewer whose cursor has the same key names gets
// `top_patch` with only the keys whose value changed (the client replaces those keys), never every key; a cursor of the
// older form (one 12-hex hash) or other key names gets `top` with every key. The assembled catalogue stays deep-equal
// to a fresh read either way.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assemble,fresh}=require('./support/catalogue-sync-client.cjs');

const topOf=doc=>{const x={...doc};delete x.products;return x;};
const changedKeys=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k])).sort();

test('catalogue top patch | a change to one top-level key sends that key only',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','B1','sup']});
 await check('first download');

 await t.test('a new basket tier: top_patch with the changed keys only',async()=>{
  const before={};
  for(const v of Object.keys(states))before[v]=topOf(assemble(states[v]));
  await c.raw(`insert into product_offers(title,kind,scope,min_total,discount_type,discount_value,active,channels,starts_at,position)
   values('Patch basket','basket','all',321,'percent',3,true,array['customer','personal'],now()-interval '1 hour',5)`);
  const s=await check('basket tier');
  for(const [v,x] of Object.entries(s)){
   const want=changedKeys(before[v],topOf(assemble(states[v])));
   assert.ok(want.length>0&&want.length<Object.keys(before[v]).length,`${v}: ${want.join(',')} of ${Object.keys(before[v]).length} keys changed`);
   assert.ok(!('top' in x.answers[0]),`${v}: not every top-level key`);
   assert.deepEqual(Object.keys(x.answers[0].top_patch||{}).sort(),want,`${v}: exactly the changed keys`);
  }
 });

 await t.test('a cursor with the older top hash gets every key',async()=>{
  const parts=states.A1.cursor.split('.');
  parts[2]='0123456789ab';
  await c.raw("update product_offers set min_total=432 where title='Patch basket'");
  const r=await sync(c,'A1',{...states.A1,cursor:parts.join('.')});
  assert.equal(r.stats.complete,false,'still a delta');
  assert.deepEqual(Object.keys(r.stats.answers[0].top||{}).sort(),Object.keys(topOf(await fresh(c,'A1'))).sort(),'every key');
  assert.ok(!('top_patch' in r.stats.answers[0]));
  assert.deepEqual(assemble(r.state),await fresh(c,'A1'));
  states.A1=r.state;
  await check('after the older cursor');
 });
});
