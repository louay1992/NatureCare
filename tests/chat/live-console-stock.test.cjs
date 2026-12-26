/* The second part of the console on Realtime (docs/console-realtime.ar.md): captain invoices, transfers, stock and the
   home page's counters.
   - Who may receive each topic: the accounts that may read that section, and the full administration alone for the home.
   - Signals: {kind,id,revision} only, from the calls the apps make, never a name, a product or a quantity. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {consoleCompany,exec,signals,heard,receives,topic,id}=require('./console-live-fixture.cjs');

const SECTIONS=['invoices','transfers','stock','home'];
const STAFF={stock:['console:stock:read'],invoices:['console:invoices:write'],transfers:['console:transfers:read'],
 orders:['console:orders:write','console:followups:read','console:captain-requests:read'],
 every:['console:stock:write','console:invoices:write','console:transfers:write','console:orders:write','console:followups:write',
  'console:decisions:write','console:captain-requests:write','console:finance:write','console:home:write']};

const W1=id(3),W2=id(5),ROSE=id(1),OIL=id(4);

let shared;
const live=async()=>{
 shared??=(async()=>{
  const c=await consoleCompany('lcs',STAFF);
  // The main warehouse, which the transfers leave.
  await exec(c,`update warehouses set is_main=false where is_main;
   insert into warehouses(id,name,province_id,is_main) values('${W2}','W2','${c.province}',true);
   insert into stock(warehouse_id,product_id,qty) values('${W2}','${ROSE}',100)`);
  return c;
 })();
 return shared;
};
after(async()=>{if(shared)await (await shared).db.close();});
const json=JSON.stringify;
let next=700;
const fresh=()=>id(++next);
// A numeric revision is a time in milliseconds and may contain 0933 or 0944 by chance; anything else is checked.
const untimed=(key,value)=>key==='revision'&&typeof value==='number'?0:value;
const silent=(sent,label)=>assert.doesNotMatch(json(sent,untimed),/Rose|Oil|Sami|Lina|Adel|0933|0944|W1|W2/,label);

test('each section is received by the accounts that may read it, the home by the full administration alone; nobody sends',async()=>{
 const c=await live();
 const got=person=>receives(c,person,SECTIONS);
 assert.deepEqual(await got(c.who('admin')),SECTIONS,'a full administration account');
 assert.deepEqual(await got(c.staff.stock),['stock']);
 assert.deepEqual(await got(c.staff.invoices),['invoices']);
 assert.deepEqual(await got(c.staff.transfers),['transfers']);
 assert.deepEqual(await got(c.staff.orders),[]);
 // The home counts the whole company, whatever sections a person holds, the grant of the home itself among them.
 assert.deepEqual(await got(c.staff.every),['invoices','transfers','stock']);
 for(const role of ['cap1','m1','sup','manager','deputy'])assert.deepEqual(await got(c.who(role)),[],role);
 for(const role of ['customer','telecom'])assert.deepEqual(await got(c.staff[role]),[],role);
 assert.deepEqual(await got(null),[],'anon');
});

test('a captain invoice signals its section when it is sent and when it is decided, with its id only',async()=>{
 const c=await live();
 const invoice=fresh();
 const sent=await signals(c,()=>c.call('cap1',"select inventory_submit_invoice($1,$2,$3,'المورد',current_date,'',$4::jsonb)",
  [invoice,W1,'INV-1',json([{product_id:ROSE,qty:7}])]));
 assert.deepEqual(heard(sent,'invoices','invoice'),[invoice]);silent(sent,'sent');
 assert.equal(sent.length,1,'a pending invoice adds no stock');
 const refused=await signals(c,()=>c.call('admin','select admin_decide_inventory_invoice($1,false,$2,null)',[invoice,'المرجع غير مطابق']));
 assert.deepEqual(heard(refused,'invoices','invoice'),[invoice]);
 assert.equal(refused.length,1);
});

test('a transfer signals its section at every step, with its id only',async()=>{
 const c=await live();
 const t=fresh(),lines={items:[{product_id:ROSE,qty:5}]};
 const step=async(role,revision,action,payload={})=>{
  const sent=await signals(c,()=>c.call(role,'select stock_transfer_action($1,$2,$3,$4,$5::jsonb)',[t,fresh(),revision,action,json(payload)]));
  assert.deepEqual(heard(sent,'transfers','transfer'),[t],action);silent(sent,action);
 };
 await step('admin',0,'create',{source_id:W2,captain_id:id(2),...lines});
 await step('admin',1,'prepare',lines);
 await step('admin',2,'reopen');
 await step('admin',3,'prepare',lines);
 await step('admin',4,'dispatch',{reference:'SHIP-1'});
 await step('cap1',5,'receive',{items:[{product_id:ROSE,received:5,damaged:0,missing:0,excess:0}]});
});

test('stock signals the warehouse that changed: by an order, a count, an invoice or a transfer, never the product or its quantity',async()=>{
 const c=await live();
 const at=async(fn,warehouses,label)=>{
  const sent=await signals(c,fn);
  assert.deepEqual(heard(sent,'stock','stock').sort(),[...warehouses].sort(),label);silent(sent,label);
 };
 let o;
 await at(async()=>{o=await c.place('m1',fresh(),[{product_id:ROSE,qty:1,profit:2}]);},[],'a new order holds no stock yet');
 await at(()=>c.call('cap1','select set_order_status($1,$2,null)',[o,'in_delivery']),[W1],'out for delivery: reserved');
 await at(()=>c.call('cap1','select deliver_order($1,null)',[o]),[W1],'delivered');
 await at(()=>c.giveBack(o),[W1],'an order is returned');
 await at(()=>c.call('admin','select adjust_stock($1,$2,$3,$4)',[W1,OIL,55,'جرد']),[W1],'a count');
 await at(()=>c.call('admin','select transfer_stock($1,$2,$3,2,$4)',[W1,W2,ROSE,'نقل']),[W1,W2],'a direct move changes both');
 const invoice=fresh();
 await c.call('cap1',"select inventory_submit_invoice($1,$2,$3,'المورد',current_date,'',$4::jsonb)",[invoice,W1,'INV-3',json([{product_id:ROSE,qty:7}])]);
 const have=(await c.raw('select qty from stock where warehouse_id=$1 and product_id=$2',[W1,ROSE]))[0].qty;
 await at(()=>c.call('admin','select admin_decide_inventory_invoice($1,true,$2,$3::jsonb)',[invoice,'',json({[ROSE]:have})]),[W1],'an approved invoice');
 const t=fresh(),lines={items:[{product_id:ROSE,qty:5}]};
 const step=(role,revision,action,payload,warehouses)=>at(()=>c.call(role,'select stock_transfer_action($1,$2,$3,$4,$5::jsonb)',[t,fresh(),revision,action,json(payload)]),warehouses,action);
 await step('admin',0,'create',{source_id:W2,captain_id:id(2),...lines},[]);
 await step('admin',1,'prepare',lines,[W2]);
 await step('admin',2,'reopen',{},[W2]);
 await step('admin',3,'prepare',lines,[W2]);
 await step('admin',4,'dispatch',{reference:'SHIP-2'},[W2]);
 await step('cap1',5,'receive',{items:[{product_id:ROSE,received:5,damaged:0,missing:0,excess:0}]},[W1]);
 await at(()=>c.raw('delete from stock where warehouse_id=$1 and product_id=$2',[W1,OIL]),[W1],'a removed row');
 await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,60)',[W1,OIL]);
 await at(()=>c.raw('update stock set qty=qty+1 where false'),[],'a statement that touches nothing');
});

test('a supply request and an order that waits for stock signal the supply panel, once and without an id',async()=>{
 const c=await live();
 const request=fresh();
 const asked=await signals(c,()=>c.call('cap1','select captain_supply_request($1,$2::jsonb,$3)',[request,json([{product_id:OIL,qty:4}]),null]));
 assert.deepEqual(heard(asked,'stock','supply'),[null]);silent(asked,'asked');
 assert.deepEqual(heard(await signals(c,()=>c.call('admin','select admin_supply_request_action($1,$2)',[request,'seen'])),'stock','supply'),[null]);
 // The stock is counted down under what the order needs: the order waits, then it is covered again.
 await c.call('admin','select adjust_stock($1,$2,$3,$4)',[W1,OIL,0,'جرد']);
 let o;
 const waits=await signals(c,async()=>{o=await c.place('m1',fresh(),[{product_id:OIL,qty:2,profit:2}]);});
 assert.equal(await c.count('select count(*) n from order_stock_holds where order_id=$1 and resolved_at is null',[o]),1);
 assert.deepEqual(heard(waits,'stock','supply'),[null],'an order waits');
 const covered=await signals(c,()=>c.call('admin','select adjust_stock($1,$2,$3,$4)',[W1,OIL,50,'وصلت']));
 assert.equal(await c.count('select count(*) n from order_stock_holds where order_id=$1 and resolved_at is null',[o]),0);
 assert.deepEqual(heard(covered,'stock','supply'),[null],'it is covered');
 // Every stock movement looks at the holds. One that changes none of them says nothing about supply.
 const plain=await signals(c,()=>c.call('admin','select adjust_stock($1,$2,$3,$4)',[W1,ROSE,1900,'جرد']));
 assert.deepEqual([heard(plain,'stock','supply'),heard(plain,'stock','stock')],[[],[W1]]);
});

test('a transaction sends three ids at most for each kind of a section, and one kind never silences another',async()=>{
 const c=await live();
 const many=Array.from({length:5},fresh);
 await exec(c,`insert into warehouses(id,name) values ${many.map((w,i)=>`('${w}','X${i}')`).join(',')};
  begin;set local naturecare.realtime='off';insert into stock(warehouse_id,product_id,qty) values ${many.map(w=>`('${w}','${ROSE}',5)`).join(',')};commit;`);
 const touch=list=>list.map(w=>`update stock set qty=qty+1 where warehouse_id='${w}';`).join('');
 const run=sql=>signals(c,()=>exec(c,sql));
 const stock=async sql=>heard(await run(sql),'stock','stock').sort();
 assert.deepEqual(await stock('begin;'+touch(many.slice(0,3))+'commit;'),many.slice(0,3).sort());
 assert.deepEqual(await stock('begin;'+touch(many)+'commit;'),[null],'a loop over five warehouses');
 assert.deepEqual(await stock(`update stock set qty=qty+1 where product_id='${ROSE}'`),[null],'one statement over all of them');
 assert.deepEqual(await stock('begin;'+touch([many[0]]).repeat(9)+'commit;'),[many[0]]);
 assert.deepEqual(await run("begin;set local naturecare.realtime='off';"+touch(many.slice(0,2))+'commit;'),[]);
 // The supply panel has one signal for all of it; the warehouse of the same transaction is still heard after it.
 const request=()=>`insert into supply_requests(id,captain_id,warehouse_id,captain_name,warehouse_name,items,fingerprint)
  values('${fresh()}','${id(2)}','${W1}','x','x','[]','\\x01');`;
 for(const sql of [request()+touch([many[0]]),touch([many[0]])+request()]){
  const sent=await run('begin;'+sql+'commit;');
  assert.deepEqual([heard(sent,'stock','supply'),heard(sent,'stock','stock')],[[null],[many[0]]]);
 }
});

test('each counter of the home page signals its own kind, once and without an id',async()=>{
 const c=await live();
 const member=c.members.m1;
 const counter=async(kinds,label,sql,args)=>{
  const sent=await signals(c,()=>c.raw(sql,args));
  assert.deepEqual(sent.filter(([t])=>t===topic('home')).map(([,p])=>[p.kind,p.id]),[kinds].flat().map(kind=>[kind,null]),label);silent(sent,label);
 };
 const rami=fresh();
 await exec(c,`insert into captains(id,name,phone,warehouse_id,active) values('${rami}','Rami','0944000009','${W2}',true);
  update naturecare_private.peer_settings set cash_enabled=true where id`);
 const peer=fresh(),round=fresh(),inquiry=fresh(),w=fresh(),edit=fresh(),escalation=fresh();
 await counter('peer','a peer transfer',`insert into naturecare_private.peer_transfers(id,kind,sender_id,receiver_id,sender_name,receiver_name,status,revision,amount,currency)
  values($1,'cash',$2,$3,'Sami','Rami','pending',1,2000,'x')`,[peer,id(2),rami]);
 await counter('peer','its answer',"update naturecare_private.peer_transfers set status='rejected' where id=$1",[peer]);
 await counter('rounds','a round',`insert into naturecare_private.captain_rounds(id,captain_id,period_from,period_to,snapshot)
  values($1,$2,now()-interval '1 day',now(),'{}')`,[round,id(2)]);
 await counter('rounds','a round received',"update naturecare_private.captain_rounds set status='acknowledged' where id=$1",[round]);
 await counter('inquiries','an inquiry','insert into availability_inquiries(id,member_id,product_id,province_id) values($1,$2,$3,$4)',[inquiry,member,OIL,c.province]);
 await counter('inquiries','its answer',"update availability_inquiries set status='answered',answer_kind='available' where id=$1",[inquiry]);
 await counter('attention','a withdrawal','insert into naturecare_private.withdrawals(id,user_id,amount) values($1,$2,2000)',[w,c.who('m1').uid]);
 await counter('attention','its amount, which the home page adds up','update naturecare_private.withdrawals set amount=2500 where id=$1',[w]);
 await counter('attention','its answer',"update naturecare_private.withdrawals set status='rejected',decided_at=now() where id=$1",[w]);
 // The members of a team are also counted among the leadership's numbers, for a team that is complete.
 await counter(['attention','leadership'],'a membership waits',"update marketer_memberships set status='pending' where id=$1",[member]);
 await counter(['attention','leadership'],'a membership is accepted',"update marketer_memberships set status='approved' where id=$1",[member]);
 const o=await c.place('m1',fresh(),[{product_id:ROSE,qty:1,profit:2}]);
 await counter('attention','products added to an order',`insert into naturecare_private.order_edit_requests(id,order_id,captain_id,membership_id,items)
  values($1,$2,$3,$4,'[{"name":"x","qty":1}]')`,[edit,o,id(2),member]);
 await counter('attention','their withdrawal',"update naturecare_private.order_edit_requests set status='withdrawn',decided_at=now() where id=$1",[edit]);
 await counter('leadership','an escalation',`insert into naturecare_private.supervisor_escalations(id,supervisor_auth_id,team_id,kind,ref_id,order_id,note)
  values($1,$2,$3,'late_order',$4,$4,'تأخر الطلب')`,[escalation,c.who('sup').uid,c.teams.A,o]);
 await counter('leadership','its end',"update naturecare_private.supervisor_escalations set closed_at=now(),close_note='تم الحل' where id=$1",[escalation]);
 // Signed terms stand behind these two, so their triggers are fired by a statement of no row.
 for(const table of ['supervisor_applications','team_requests'])
  await counter('leadership',table,`update naturecare_private.${table} set status=status where false`);
 // What is not counted moves nothing: a member's name, a withdrawal's note.
 for(const sql of [`update marketer_memberships set name=name where id='${member}'`,`update naturecare_private.withdrawals set note='x' where id='${w}'`])
  assert.deepEqual((await signals(c,()=>c.raw(sql))).filter(([t])=>t===topic('home')),[],sql);
});

test('with the console switched off no section can be received and none of its writes sends anything',async()=>{
 const c=await live();
 const writes=person=>signals(c,async()=>{
  await c.call('admin','select adjust_stock($1,$2,$3,$4)',[W1,ROSE,1800+next,'جرد']);
  await c.call('cap1',"select inventory_submit_invoice($1,$2,$3,'المورد',current_date,'',$4::jsonb)",[fresh(),W1,'INV-'+next,json([{product_id:ROSE,qty:3}])]);
  await c.call('admin','select stock_transfer_action($1,$2,0,$3,$4::jsonb)',[fresh(),fresh(),'create',json({source_id:W2,captain_id:id(2),items:[{product_id:ROSE,qty:1}]})]);
  await exec(c,`insert into supply_requests(id,captain_id,warehouse_id,captain_name,warehouse_name,items,fingerprint) values('${fresh()}','${id(2)}','${W1}','x','x','[]','\\x01')`);
  await c.raw('insert into naturecare_private.withdrawals(id,user_id,amount) values(gen_random_uuid(),$1,2000)',[c.who(person).uid]);
 });
 await c.raw('update naturecare_private.live_switches set console=false where id');
 try{
  assert.deepEqual(await receives(c,c.who('admin'),SECTIONS),[]);
  assert.deepEqual(await writes('sup'),[]);
 }finally{await c.raw('update naturecare_private.live_switches set console=true where id');}
 const sent=await writes('m1');
 assert.deepEqual([['stock','stock'],['invoices','invoice'],['transfers','transfer'],['stock','supply'],['home','attention']].map(([s,k])=>heard(sent,s,k).length),[1,1,1,1,1],'the same writes, switched on');
});

test('with every section full the console sends all of its own after the other families, inside sixty sends',async()=>{
 const c=await live();
 const queue=(t,k,n)=>`select naturecare_private.live_enqueue('${t}','${k}','${id(n)}',1);`;
 const ids=['orders','followups','decisions','captain-requests','express','invoices','transfers','stock']
  .map(s=>[1,2,3].map(n=>queue('console:'+s,'record',n)).join('')).join('');
 const counters=queue('console:stock','supply',1)+['peer','rounds','inquiries','attention','leadership'].map(k=>queue('console:home',k,1)).join('');
 const others=Array.from({length:22},(_,i)=>queue('seller:'+id(9000+i),'express',i+1)).join('');
 const sent=(await signals(c,()=>exec(c,`begin;${ids}${counters}${others}commit;`),null)).map(([t])=>t.split(':')[0]);
 assert.deepEqual([sent.filter(t=>t==='seller').length,sent.filter(t=>t==='console').length],[20,30],'three ids of eight sections and six counters');
 assert.ok(sent.slice(0,20).every(t=>t==='seller'),'the others first');
 const access=Array.from({length:55},(_,i)=>queue('seller:'+id(9100+i),'access',i+1)).join('');
 const full=(await signals(c,()=>exec(c,`begin;${ids}${access}${others}commit;`),null)).map(([t])=>t.split(':')[0]);
 assert.deepEqual([full.length,full.includes('console')],[60,false]);
});
