// The console's paged tables read one page at a time from the server (docs/console-pagination.ar.md). Rows that tie on
// the chosen sort (orders created in the same instant, products with the same name) still fall in one fixed order,
// broken by their id, so walking the pages shows every row exactly once, in the same order on every request.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('paging orders and inventory with ties on the sort shows every row once, in a stable order',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='paging-admin@test';
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const as=async()=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(admin,userId(admin))]);};
 try{
  await bootstrap(db);await seedAccount(db,admin);
  await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
   insert into warehouses(id,name) values('${id(3)}','W1');`);
  const at='2026-12-01T08:00:00Z';
  for(let n=1;n<=30;n++)await db.query('insert into orders(id,customer_name,customer_phone,customer_address,created_at,status_at,total) values($1,$2,$3,$4,$5,$5,$6)',[id(1000+n),'Customer '+n,'09330000'+String(n).padStart(2,'0'),'Street',at,n%3?100:200]);
  for(let n=1;n<=25;n++){await db.query('insert into products(id,name,price,cost) values($1,$2,10,5)',[id(2000+n),'Same']);await db.query('insert into stock(warehouse_id,product_id,qty) values($1,$2,4)',[id(3),id(2000+n)]);}
  await as();
  const walk=async(read,size,total)=>{const seen=[];for(let offset=0;offset<total;offset+=size)seen.push(...await read(size,offset));return seen;};
  for(const sort of ['newest','oldest','updated','total_desc','total_asc']){
   const read=async(size,offset)=>(await one('select admin_order_directory($1::jsonb,$2,$3)',[JSON.stringify({sort}),size,offset])).rows.map(r=>r.id);
   const first=await walk(read,7,30),again=await walk(read,7,30);
   assert.equal(new Set(first).size,30,sort+': every order once');
   assert.deepEqual(again,first,sort+': the same order on every request');
   const page=await one('select admin_order_directory($1::jsonb,$2,$3)',[JSON.stringify({sort}),7,28]);
   assert.equal(page.total,30);assert.equal(page.rows.length,2,'the last page holds the rest');
  }
  for(const sort of ['name','quantity','recent']){
   const read=async(size,offset)=>(await one('select admin_inventory_page($1,$2,$3,$4,$5,$6,$7)',[id(3),'',null,'all',sort,offset,size])).rows.map(r=>r.product_id);
   const first=await walk(read,6,25),again=await walk(read,6,25);
   assert.equal(first.length,25);assert.equal(new Set(first).size,25,sort+': every product once');
   assert.deepEqual(again,first,sort+': the same order on every request');
  }
 }finally{await db.close();}
});
