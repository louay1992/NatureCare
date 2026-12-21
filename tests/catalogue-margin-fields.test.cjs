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
