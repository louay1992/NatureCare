// Console refresh after a write (PR 10 of the performance plan): a narrow read starts from the dashboard as the page
// holds it now, so what a section's own reads wrote on it after the last full read (a captain's balances, the leadership
// summary, the earnings) is never set back to the older values of that full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a narrow read keeps what the section reads wrote after the last full read, and takes the parts it read again',async()=>{
 const {narrowBoot}=await import('../console-model.js');
 const last={products:['p1'],captains:['c1'],balances:[{captain_id:'c1',due:100}],payments:[],leadership:{applications:1},earnings:{rows:[]},teams:['t1'],memberships:[]};
 // The page's copy: loaders wrote newer balances, payments, leadership and earnings on it, and refresh() added the
 // attention parts and the team directories, which are not part of the dashboard payload.
 const current={...last,balances:[{captain_id:'c1',due:40}],payments:[{id:'pay1'}],leadership:{applications:3},earnings:{rows:['e1']},
  stockAttention:{rows:[]},waitSupply:[],inquiriesOpen:2,teamDirectories:{live:{}},teamDirectoryErrors:{}};
 const parts={teams:['t1','t2'],memberships:[{id:'m1'}]};
 const merged=narrowBoot(last,current,parts);
 assert.deepEqual(merged,{products:['p1'],captains:['c1'],balances:[{captain_id:'c1',due:40}],payments:[{id:'pay1'}],leadership:{applications:3},
  earnings:{rows:['e1']},teams:['t1','t2'],memberships:[{id:'m1'}]});
 // Without a page copy (nothing loaded yet) the last full read is the base.
 assert.deepEqual(narrowBoot(last,null,parts),{...last,...parts});
 assert.notEqual(merged,current,'the page keeps working on its own copy');
});

test('a section change catches up on a stale dashboard once, never on the owner\'s backups or telecom pages',async()=>{
 const {catchUpOnArrival}=await import('../console-model.js');
 const stale={stale:true,loaded:true,isOwner:false};
 assert.equal(catchUpOnArrival('catalogue','home',stale),true);
 assert.equal(catchUpOnArrival('home','home',stale),false,'staying on the section');
 assert.equal(catchUpOnArrival('catalogue','home',{...stale,stale:false}),false,'nothing stale');
 assert.equal(catchUpOnArrival('catalogue','home',{...stale,loaded:false}),false,'nothing loaded yet');
 // The owner's backups and telecom pages read their own data and refresh() only reloads them, so the stale mark waits
 // for the next ordinary section.
 for(const route of ['backups','telecom']){
  assert.equal(catchUpOnArrival('catalogue',route,{...stale,isOwner:true}),false,route);
  assert.equal(catchUpOnArrival('catalogue',route,stale),true,route+' for a non-owner is an ordinary section');
 }
});
