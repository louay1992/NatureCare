// The console's order details and Excel export split each line's supervision into the team deputy's share and the
// supervisor's net, from the snapshot fixed when the order was created; team_deputy is the one role the deputy has.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const shares=l=>[Number(l.supervisor_share),Number(l.team_deputy_share),Number(l.supervisor_net_share),
 l.team_deputy_rate==null?null:Number(l.team_deputy_rate),l.team_deputy??null];

async function withDeputy(prefix){
 const c=await company(prefix);
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 return c;
}

test('order details split each line and the breakdown into the deputy share and the supervisor net', async()=>{
 const c=await withDeputy('ctd');
 const before=await c.place('m1',id(5000),[{product_id:id(1),qty:1,profit:20000}]);
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const o=await c.place('m1',id(5001),[{product_id:id(1),qty:2,profit:20000}]);
 const d=await c.call('admin','select admin_order_details($1)',[o]);
 assert.deepEqual(shares(d.items[0]),[10000,2000,8000,20,'Rana'],'per piece, as fixed on the line');
 assert.deepEqual([Number(d.breakdown.supervisor),Number(d.breakdown.team_deputy),Number(d.breakdown.supervisor_net)],
  [20000,4000,16000]);
 assert.deepEqual(d.team_deputy,{name:'Rana',phone:'0933000072'});
 const old=await c.call('admin','select admin_order_details($1)',[before]);
 assert.deepEqual(shares(old.items[0]),[10000,0,10000,null,null],'an order created before the post has no deputy share');
 assert.equal(old.team_deputy,null);
});

test('the export carries the same split on every line, and the ledger takes no other deputy role', async()=>{
 const c=await withDeputy('cte');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,25]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const o=await c.place('m1',id(5002),[{product_id:id(1),qty:3,profit:20000}]);
 const x=await c.call('admin','select admin_order_export($1,$2)',[{},100]);
 assert.equal(x.items.length,1);
 assert.deepEqual(shares(x.items[0]),[10000,2500,7500,25,'Rana']);
 await c.deliver(o);
 const roles=await c.raw(`select role,sum(amount)::numeric a from naturecare_private.ledger_entries
  where order_id=$1 and kind='order_profit' group by role order by role`,[o]);
 assert.deepEqual(roles.map(r=>[r.role,Number(r.a)]),[['marketer',60000],['supervisor',22500],['team_deputy',7500]]);
 await assert.rejects(c.raw(`insert into naturecare_private.ledger_entries(user_id,role,kind,amount,dedupe_key)
  select user_id,'deputy_supervisor','admin_reward',1,'old-role' from naturecare_private.ledger_entries limit 1`),
  /ledger_entries_role_check/);
});
