// «مشرفة NatureCare», the supervisor's voucher (owner's brief, section 7.2) on the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

async function team(prefix){
 const c=await company(prefix);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.sell('m1',id(5001),2);
 return c;
}

test('sending a voucher reserves its amount from her available balance', async()=>{
 const c=await team('sva');
 const before=await c.balance('sup');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 assert.equal(await c.balance('sup'),before-12);
});

test('the voucher takes its amount off her customer order', async()=>{
 const c=await team('svb');
 await c.call('sup','select supervisor_voucher_send($1,$2,12,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 assert.equal(Number(q.discount),12);
});
