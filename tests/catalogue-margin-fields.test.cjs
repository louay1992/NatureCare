// Cost lane (catalogue-delta notes §22.3): the first margin change of a team has no earlier wide patch to compare
// with, so every card is sent with its whole field group. A team's default margin moves the prices; it moves the
// relation lists and the «new» ranks only when it can hide or show a card (a team price that becomes invalid, or a
// discount dropped for it). When the change can hide or show nothing, the group is the price fields only, in the same
// patch format the apps already apply (schema 2): about half of the bytes of the first margin change at 5,200 SKUs.
// Every step is checked against a fresh full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {P}=require('./support/catalogue-delta-fixture.cjs');

const LISTS=['complements','alternatives','fresh','fresh_rank'];
const fieldsOf=st=>new Set(st.answers.flatMap(a=>(a.patches||[]).flatMap(b=>b.f)));

test('catalogue margin fields | a margin that hides nothing sends the price fields only',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','B1']});
 // Oil (P2), a complement of Rose (P1), costs 10.4: at a margin of 0 its team price rounds below its price, so it hides.
 await c.raw('update products set price=10.4 where id=$1',[P(2)]);
 await check('first download');
 const step=async(label,write)=>{await write();return check(label);};

 let s=await step('margin 13',()=>c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]));
 let f=fieldsOf(s.A1);
 assert.ok(f.has('price'),'the prices travel');
 for(const k of LISTS)assert.equal(f.has(k),false,`A1: ${k} cannot change when no card can hide`);
 assert.equal(s.B1.patches+s.B1.cards,0,'another team gets nothing');

 s=await step('margin 0 hides Oil',()=>c.raw('update sales_teams set default_margin=0 where id=$1',[c.teams.A]));
 f=fieldsOf(s.A1);
 assert.ok(s.A1.removed>=1,'Oil is removed');
 assert.ok(f.has('complements'),'Rose\'s complements travel when a card can hide');

 s=await step('margin 13 shows Oil again',()=>c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]));
 assert.ok(fieldsOf(s.A1).has('complements'),'and when a card can show again');
});

// The drop rule (catalogue_margin_moves_cards, its second branch): Drop999 costs 999 and a 15% discount brings its
// admin price to 849.15. At team A's margin 0 the discount's team price rounds below the offer price and the discount
// is dropped for A, while Drop999's own team price stays valid, so no team price turns valid or invalid. The card stays,
// but Rose's lists (Drop999 is her alternative) read the dropped discount: the change must be logged as one that can
// move cards (`ord`), and the whole margin group travel, or the other cards' alternatives and complements go stale.
test('catalogue margin fields | a discount dropped by the margin sends the whole margin group',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','B1']});
 await check('first download');
 await c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]);
 await check('margin 13');
 const valid=async m=>(await c.raw(`select count(*)::int n from products q cross join commerce_settings s
  where s.id and naturecare_private.team_price_valid(q.price,$1,null,s.supervisor_min,s.supervisor_max)`,[m]))[0].n;
 assert.equal(await valid(0),await valid(13),'precondition: no team price turns valid or invalid between 13 and 0');
 assert.equal((await c.raw('select naturecare_private.supervisor_unit_price(849.15,0) is null n'))[0].n,true,
  'precondition: at margin 0 the discount\'s team price is dropped');
 assert.equal((await c.raw('select naturecare_private.supervisor_unit_price(849.15,13) is null n'))[0].n,false,
  'precondition: at margin 13 it is not');

 await c.raw('update sales_teams set default_margin=0 where id=$1',[c.teams.A]);
 const row=(await c.raw("select ord from naturecare_private.catalogue_changes where kind='t' and aud=$1 order by xid desc limit 1",[c.teams.A]))[0];
 assert.equal(row.ord,true,'the margin change is logged as one that can move cards');
 const s=await check('margin 0 drops the discount');
 const f=fieldsOf(s.A1);
 assert.ok(f.has('price'),'the prices travel');
 assert.ok(f.has('alternatives')||f.has('complements'),`the relation lists travel: ${[...f].join(', ')}`);
 assert.equal(s.B1.patches+s.B1.cards,0,'another team gets nothing');
});

// The first branch of catalogue_margin_moves_cards alone (review finding of 2026-12-21, mutation m5): a team price that
// turns invalid with no discount dropped. In the first test the step to margin 0 also drops Drop999's discount (the
// second branch), so it masks this one. Here team A goes from 13 to 0.5: Oil (10.4) rounds to 10 at 0.5, below its
// price, and hides, while every discount's team price stays valid (849.15 rounds to 853). The change must be logged as
// one that can move cards, Oil removed and Rose's complements sent.
test('catalogue margin fields | a team price turning invalid alone sends the whole margin group',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','B1']});
 await c.raw('update products set price=10.4 where id=$1',[P(2)]);
 await check('first download');
 await c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]);
 await check('margin 13');
 const validAt=async m=>(await c.raw(`select naturecare_private.team_price_valid(10.4,$1,null,s.supervisor_min,s.supervisor_max) v
  from commerce_settings s where s.id`,[m]))[0].v;
 assert.equal(await validAt(13),true,'precondition: Oil\'s team price is valid at 13');
 assert.equal(await validAt(0.5),false,'precondition: and invalid at 0.5');
 // The second branch's own condition: a discount whose product's team price stays valid and whose team price turns null.
 const dropped=(await c.raw(`select count(*)::int n from naturecare_private.offer_map('customer',null,array['discount']) o
  join products q on q.id=o.product_id cross join commerce_settings s
  where s.id and o.discount is not null
   and naturecare_private.team_price_valid(q.price,13,null,s.supervisor_min,s.supervisor_max)
   and naturecare_private.team_price_valid(q.price,0.5,null,s.supervisor_min,s.supervisor_max)
   and (naturecare_private.supervisor_unit_price((o.discount->>'admin_price')::numeric,13) is null)
    <> (naturecare_private.supervisor_unit_price((o.discount->>'admin_price')::numeric,0.5) is null)`))[0].n;
 assert.equal(dropped,0,'precondition: no discount is dropped between 13 and 0.5 (the second branch cannot fire)');

 await c.raw('update sales_teams set default_margin=0.5 where id=$1',[c.teams.A]);
 const row=(await c.raw("select ord from naturecare_private.catalogue_changes where kind='t' and aud=$1 order by xid desc limit 1",[c.teams.A]))[0];
 assert.equal(row.ord,true,'the margin change is logged as one that can move cards');
 const s=await check('margin 0.5 hides Oil');
 assert.ok(s.A1.removed>=1,'Oil is removed');
 assert.ok(fieldsOf(s.A1).has('complements'),'Rose\'s complements travel');
 assert.equal(s.B1.patches+s.B1.cards,0,'another team gets nothing');
});
