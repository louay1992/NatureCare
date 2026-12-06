const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

// A repeated order (owner, 6 December 2026): the same customer phone with the same products on two orders marks both
// with «طلب مكرر على النظام برقم …» for the delivery captain, the marketer and the console.
test('the same customer phone with the same products marks both orders as duplicates everywhere they are shown',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'dup-admin@test',supervisor:'dup-supervisor@test',first:'dup-first@test',second:'dup-second@test',other:'dup-other@test',captain:'dup-captain@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const rose=id(1),mint=id(4);
 const customer=(phone,note)=>({name:'Synthetic customer',phone,address:'Unit 9, test street',note});
 let province,area,first,second,other,key=100;
 // Each order has its own note, so the 15-second retry guard (same creator, name, phone and note) never refuses it.
 const submit=async(member,phone,items,note)=>{
  await as('admin');
  const lines=items.map(([product_id,qty])=>({product_id,qty,profit:10}));
  const quote=await one('select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[member,province,area,JSON.stringify(lines)]);
  return one('select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[id(key++),quote.revision,member,province,area,JSON.stringify(customer(phone,note)),JSON.stringify(lines)]);
 };
 const number=order=>one('select order_no from orders where id=$1',[order]).then(Number);
 // Rewrites rows directly (no triggers), to put an order in a state or a time that the flows would take days to reach.
 const rewrite=sql=>db.exec(`reset role;set session_replication_role=replica;${sql};set session_replication_role=origin;`);
 const captainView=async()=>{await as('captain');return Object.fromEntries((await one('select working_orders(200,$1)',[id(2)])).map(o=>[o.id,(o.duplicates||[]).map(d=>d.order_no)]));};
 const marketerView=async role=>{await as(role);return Object.fromEntries((await one('select marketer_order_history()')).map(o=>[o.id,(o.duplicates||[]).map(d=>d.order_no)]));};
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${rose}','Rose',100,40),('${mint}','Mint',80,30);
   insert into warehouses(id,name) values('${id(3)}','Source');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${userId(emails.captain)}',99);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${rose}',50),('${id(3)}','${mint}',50);`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Skincare'});
  await save('limits',null,{min:1,max:20});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  await save('team',null,{name:'Green team',join_code:'GREEN456',supervisor_email:emails.supervisor,default_margin:10});
  for(const product of [rose,mint])await save('product',product,{category_id:category,profit_cap:20,published:true,description:'Test',media:[{kind:'image',url:'https://images.example/p.png',alt:'Product'}]});
  for(const [role,name,phone] of [['first','First','0900000001'],['second','Second','0900000002'],['other','Other','0900000003']]){
   await as(role);const member=await one('select commerce_join_team($1,$2,$3,$4)',['GREEN456',name,phone,province]);
   await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);
   if(role==='first')first=member;else if(role==='second')second=member;else other=member;
  }

  // Two marketers enter the same customer (written two ways) with the same product, in different quantities.
  const a=await submit(first,'0933 111 222',[[rose,2]],'first entry');
  const b=await submit(second,'+963933111222',[[rose,1]],'second entry');
  // Same phone, another set of products; another phone, the same product.
  const c=await submit(first,'0933111222',[[rose,1],[mint,1]],'with mint');
  const d=await submit(other,'0944555666',[[rose,2]],'another customer');
  const [na,nb]=await Promise.all([a,b].map(number));

  await t.test('the captain sees each repeated order with the number of the other one',async()=>{
   const view=await captainView();
   assert.deepEqual(view[a],[nb]);assert.deepEqual(view[b],[na]);
   assert.deepEqual(view[c],[],'a different set of products is another order');
   assert.deepEqual(view[d],[],'a different customer is another order');
  });

  await t.test('each marketer sees the repeat on her own order, with the other marketer\'s order number only',async()=>{
   const mine=await marketerView('first');assert.deepEqual(mine[a],[nb]);assert.deepEqual(mine[c],[]);
   const hers=await marketerView('second');assert.deepEqual(hers[b],[na]);assert.equal(hers[a],undefined,'she never sees the other marketer\'s order itself');
  });

  await t.test('the console list shows the repeat with a link to the other order',async()=>{
   await as('admin');
   const page=await one('select admin_order_directory($1::jsonb,50,0)',['{}']);
   assert.deepEqual(page.rows.find(r=>r.id===a).duplicates,[{id:b,order_no:nb}]);
   assert.deepEqual(page.rows.find(r=>r.id===d).duplicates,[]);
  });

  await t.test('the console lists only the repeated orders when asked',async()=>{
   await as('admin');
   const repeated=await one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({duplicate:true})]);
   assert.deepEqual(repeated.rows.map(r=>r.id).sort(),[a,b].sort());
  });

  await t.test('asking about orders one cannot see reveals nothing about them',async()=>{
   const ask=async role=>{await as(role);return (await db.query('select order_id,duplicate_nos,trusted_customer from order_marks($1::uuid[])',[[a,b]])).rows.map(r=>[r.order_id,r.duplicate_nos.map(Number),r.trusted_customer]);};
   assert.deepEqual(await ask('other'),[]);
   assert.deepEqual(await ask('first'),[[a,[nb],false]]);
  });

  // The owner, 6 December 2026: the repeat alert is for two or more orders that are not delivered yet.
  await t.test('once one of the two orders is delivered, neither is a repeat any more',async()=>{
   await rewrite(`update orders set status='delivered',delivered_at=now() where id='${b}'`);
   const view=await captainView();
   assert.deepEqual(view[a],[]);assert.deepEqual(view[b],[]);
   await rewrite(`update orders set status='assigned',delivered_at=null where id='${b}'`);
  });

  // The owner, 6 December 2026: a customer whose other orders were delivered (two or more, any products) is marked
  // «زبون دائم وموثوق».
  await t.test('a customer who received two other orders is a regular, trusted customer on every view',async()=>{
   const trusted=async()=>{
    await as('admin');const console=Object.fromEntries((await one('select admin_order_directory($1::jsonb,50,0)',['{}'])).rows.map(r=>[r.id,r.trusted_customer]));
    await as('captain');const captain=Object.fromEntries((await one('select working_orders(200,$1)',[id(2)])).map(o=>[o.id,o.trusted_customer]));
    await as('second');const marketer=Object.fromEntries((await one('select marketer_order_history()')).map(o=>[o.id,o.trusted_customer]));
    return {console,captain,marketer};
   };
   await rewrite(`update orders set status='delivered',delivered_at=now() where id in ('${a}','${c}')`);
   let seen=await trusted();
   assert.equal(seen.console[b],true,'two other orders delivered, one of them with other products');
   assert.equal(seen.captain[b],true);assert.equal(seen.marketer[b],true);
   assert.equal(seen.console[a],false,'one other delivered order is not enough');
   assert.equal(seen.console[d],false,'another customer');
   await rewrite(`update orders set status='assigned',delivered_at=null where id='${c}'`);
   seen=await trusted();
   assert.equal(seen.console[b],false);assert.equal(seen.captain[b],false);assert.equal(seen.marketer[b],false);
   await rewrite(`update orders set status='assigned',delivered_at=null where id='${a}'`);
  });

  // The owner, 6 December 2026: the console lists the regular customers' orders on their own, and its mark tells the
  // administration how many orders the customer received. The captain and the marketer get the mark only.
  await t.test('the console lists the regular customers\' orders and counts what they received, for the administration only',async()=>{
   await rewrite(`update orders set status='delivered',delivered_at=now() where id in ('${a}','${c}')`);
   await as('admin');
   const regular=await one('select admin_order_directory($1::jsonb,50,0)',[JSON.stringify({trusted:true})]);
   assert.deepEqual(regular.rows.map(r=>r.id),[b]);
   assert.equal(regular.rows[0].delivered_count,2);
   const all=await one('select admin_order_directory($1::jsonb,50,0)',['{}']);
   assert.equal(all.rows.find(r=>r.id===a).delivered_count,1);
   assert.equal(all.rows.find(r=>r.id===d).delivered_count,0);
   assert.equal((await one('select admin_order_details($1)',[b])).delivered_count,2);
   await as('captain');assert.ok((await one('select working_orders(200,$1)',[id(2)])).every(o=>!('delivered_count' in o)));
   await as('second');assert.ok((await one('select marketer_order_history()')).every(o=>!('delivered_count' in o)));
   await rewrite(`update orders set status='assigned',delivered_at=null where id in ('${a}','${c}')`);
  });
 }finally{await db.close();}
});
