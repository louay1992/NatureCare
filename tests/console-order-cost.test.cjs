// The cost of the products and what the company keeps of an order (20261231045800_order_cost_access.sql): a full
// administrator reads them as before, and so does an account that may read the catalogue or the profitability report. Any
// other account gets the same answers with those figures null, on every path that carries them. The orders below are made
// by the functions the apps and the console call, with costs that no other figure here can be mistaken for.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');

test('two sections open the cost, and nothing else does',async()=>{
 const c=await company('costw',null,{availability:true});
 try{
  await seedAccount(c.db,'costw-reader@test');
  await c.db.query("insert into admins(email,auth_user_id,name,perms) values('costw-reader@test',$1,'reader','{}')",[userId('costw-reader@test')]);
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const sees=async mail=>{
   await c.raw("select set_config('request.jwt.claims',$1,false)",[mail?claims(mail,c.who('Mira').email===mail?c.who('Mira').uid:undefined):'{}']);
   return (await c.raw('select naturecare_private.console_sees_cost() s'))[0].s;
  };
  const holds=async perms=>{await c.raw("update admins set perms=$1 where name='reader'",[perms]);return sees('costw-reader@test');};
  const open=[];
  for(const {s} of await c.raw('select unnest(naturecare_private.console_sections()) s'))for(const level of ['read','write'])if(await holds([`console:${s}:${level}`]))open.push(s+':'+level);
  assert.deepEqual(open.sort(),['catalogue:read','catalogue:write','profitability:read','profitability:write']);
  assert.deepEqual([await holds(null),await holds(['stock']),await holds([])],[true,false,false],'a full administrator, an older permission, none');
  for(const mail of [c.who('Mira').email,c.emails.cap1,c.emails.sup,null])assert.equal(await sees(mail),false,mail);
  // Nobody calls the helpers from outside.
  assert.deepEqual(await c.raw(`select p.proname,r.rolname from pg_proc p cross join pg_roles r where p.pronamespace='naturecare_private'::regnamespace
   and p.proname in ('console_sees_cost','without_cost','console_cost_view','direct_quote_view') and r.rolname in ('anon','authenticated') and has_function_privilege(r.oid,p.oid,'execute')`),[]);
 }finally{await c.db.close();}
});
