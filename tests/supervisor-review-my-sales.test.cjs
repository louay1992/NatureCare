// Finding NC355-15 of the review on pull request #355 (real migration chain, PGlite): «مبيعاتي» pages on (time, id), so
// two of her sales saved at the same moment across a page boundary both show. Observed before the fix: paging one sale
// at a time by time alone returned 2 of 3 sales when two shared their created_at.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('her own sales page to the end with a tie on the boundary, each sale once', async()=>{
 const c=await company('rms');
 const items=JSON.stringify([{product_id:id(1),qty:1,profit:2}]);
 const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
 const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
 const sale=key=>c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,customer,items]);
 const first=await sale(id(5301)),second=await sale(id(5302)),twin=await sale(id(5303));
 await c.raw('update orders set created_at=(select created_at from orders where id=$1) where id=$2',[second,twin]);
 const rows=[];
 let page=await c.call('sup','select supervisor_my_sales(null,null,1)');
 while(page.length){
  rows.push(...page);
  const last=page.at(-1);
  page=await c.call('sup','select supervisor_my_sales($1,$2,1)',[last.created_at,last.id]);
 }
 assert.deepEqual(rows.map(r=>r.id).sort(),[first,second,twin].sort(),'every sale once');
 assert.equal(rows.at(-1).id,first,'newest first, the oldest last');
 // The first page with the default size still answers, and another seller's call is refused.
 assert.equal((await c.call('sup','select supervisor_my_sales()')).length,3);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await assert.rejects(c.call('m1','select supervisor_my_sales()'),/غير مسموح/);
});
