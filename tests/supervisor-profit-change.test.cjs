// «لماذا تغيّر ربحي؟» on the real migration chain (PGlite): her net profit in the period against the period before it,
// split into the pieces sold, the supervision per piece, the deputy's share, returns and exchanges, adding up to the change.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const num=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Number(v)]));

test('the change from the period before splits into pieces, margin, the deputy and returns, adding up to it', async()=>{
 const c=await company('wpc');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.raw('update products set price=50000 where id=$1',[id(4)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const a=await c.place('m1',id(5001),[{product_id:id(1),qty:2,profit:20000}]);await c.deliver(a);
 await c.db.exec(`reset role;set session_replication_role=replica;
  update naturecare_private.ledger_entries set created_at=now()-interval '10 days' where order_id='${a}';
  set session_replication_role=origin`);
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const b=await c.place('m1',id(5002),[{product_id:id(1),qty:1,profit:20000},{product_id:id(4),qty:2,profit:10000}]);await c.deliver(b);
 const oil=(await c.raw('select i.id from order_items i where i.order_id=$1 and i.product_id=$2',[b,id(4)]))[0].id;
 const ctx=await c.call('admin','select order_return_context($1)',[b]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(41),b,ctx.revision,JSON.stringify([{item_id:oil,qty:1}]),'مرتجع',true]);

 const w=await c.call('sup','select supervisor_profit_change($1,$2)',[c.teams.A,7]);
 assert.deepEqual(num(w.current),{pieces:3,gross:20000,deputy:4000,returns:4000,exchanges:0,net:12000});
 assert.deepEqual(num(w.previous),{pieces:2,gross:20000,deputy:0,returns:0,exchanges:0,net:20000});
 assert.equal(Number(w.change),-8000);
 assert.deepEqual(w.reasons.map(r=>[r.kind,Number(r.amount)]),[['pieces',10000],['margin',-10000],['deputy',-4000],['returns',-4000]]);
 assert.equal(w.reasons.reduce((s,r)=>s+Number(r.amount),0),Number(w.change),'the reasons add up to the change');
 const ledger=await c.raw(`select coalesce(sum(amount),0)::numeric s from naturecare_private.ledger_entries e
  where e.user_id=(select supervisor_auth_id from sales_teams where id=$1) and e.role='supervisor' and e.created_at>=now()-interval '7 days'`,[c.teams.A]);
 assert.equal(Number(w.current.net),Number(ledger[0].s),'her net is what the ledger credited her in the period');
 await assert.rejects(c.call('supB','select supervisor_profit_change($1,$2)',[c.teams.A,7]),/غير مسموح/);
 await assert.rejects(c.call('m1','select supervisor_profit_change($1,$2)',[null,7]),/غير مسموح/);
});
