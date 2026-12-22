// Captain stock from the server and product barcodes on the real migration chain: the console saves an optional,
// unique, normalised barcode; the captain's stock page searches, filters, groups and pages his own warehouse only,
// finds a scanned code, and lists one product's movements with the order behind each.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain stock page, movements and product barcodes',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sp-admin@test',cap1:'sp-cap1@test',cap2:'sp-cap2@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role],userId(emails[role]))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const page=(filters={},offset=0)=>one('select captain_stock_page($1::jsonb,$2)',[JSON.stringify(filters),offset]);
 const moves=(product,offset=0)=>one('select captain_stock_movements($1,$2)',[product,offset]);
 const names=r=>r.rows.map(x=>x.name);
 let category;
 const product=(name,extra={})=>({name,price:'100',price_usd:'1',cost:'40',cost_usd:'0.4',max_order_qty:'5',marketer_points:'0',supervisor_points:'0',
  category_id:category,sales_unit:'قطعة',profit_cap:'20',published:false,media:[],...extra});
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);`);

  // The console saves the barcode: Arabic-Indic digits and spaces are normalised, a code belongs to one product.
  await as('admin');
  category=await one('select commerce_save($1,null,$2::jsonb)',['category',JSON.stringify({name:'Creams'})]);
  const save=(pid,create,data)=>one('select commerce_save_product($1,$2,$3::jsonb)',[pid,create,JSON.stringify(data)]);
  await save(id(11),true,product('Rose cream',{barcode:' ٦٢٩١ ٠٤١٥ ٠٠٢١٣ '}));
  await save(id(12),true,product('Argan oil',{barcode:''}));
  await save(id(13),true,product('Olive soap'));
  const barcodes=async()=>{
   await db.exec('reset role');
   const rows=(await db.query(`select name,barcode from products where id in ('${id(11)}','${id(12)}','${id(13)}') order by name`)).rows.map(r=>[r.name,r.barcode]);
   await as('admin');return rows;
  };
  assert.deepEqual(await barcodes(),[['Argan oil',null],['Olive soap',null],['Rose cream','6291041500213']]);
  await assert.rejects(save(id(12),false,product('Argan oil',{barcode:'6291041500213'})),/هذا الباركود مسجّل للمنتج «Rose cream»/);
  await assert.rejects(save(id(12),false,product('Argan oil',{barcode:'12'})),/من 4 إلى 64/);
  await assert.rejects(save(id(12),false,product('Argan oil',{barcode:'ABC<script>'})),/من 4 إلى 64/);
  await save(id(12),false,product('Argan oil',{barcode:'ARG-0042'}));
  await save(id(11),false,product('Rose cream'));
  assert.deepEqual(await barcodes(),[['Argan oil','ARG-0042'],['Olive soap',null],['Rose cream','6291041500213']],'a save without the field keeps the barcode');
  await db.exec('reset role');
  await assert.rejects(db.query(`update products set barcode='bad code' where id='${id(13)}'`),/products_barcode_format|check constraint/);
  await as('admin');
  assert.equal((await one('select admin_catalogue()')).products.find(p=>p.id===id(11)).barcode,'6291041500213');

  // 55 more products so the stock page has a second page; Olive soap has no category.
  await db.exec(`reset role;
   update products set category_id=null where id='${id(13)}';
   insert into products(id,name,price,cost) select ('00000000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,'Filler '||lpad(n::text,2,'0'),10,1 from generate_series(1,55) n;
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(11)}',10),('${id(3)}','${id(12)}',2),('${id(3)}','${id(13)}',0),('${id(5)}','${id(11)}',99);
   insert into stock(warehouse_id,product_id,qty) select '${id(3)}',('00000000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,20 from generate_series(1,55) n;
   insert into stock_movements(warehouse_id,product_id,qty,kind,note) values('${id(3)}','${id(11)}',4,'adjust','جرد'),('${id(5)}','${id(11)}',99,'adjust','other warehouse');`);

  await as('cap1');
  const first=await page();
  assert.equal(first.total,58);assert.equal(first.rows.length,50);assert.equal(first.page_size,50);assert.equal(first.low,3);
  assert.deepEqual(first.counts,{all:58,low:1,out:1,reserved:0});
  assert.deepEqual(names(first).slice(0,2),['Olive soap','Argan oil'],'out of stock first, then low, then by name');
  assert.deepEqual(first.categories.map(c=>[c.name,c.total]),[['Creams',2],[null,56]]);
  assert.equal(first.groups,null);
  const second=await page({},50);
  assert.equal(second.rows.length,8);assert.equal(second.offset,50);
  assert.equal(new Set([...names(first),...names(second)]).size,58,'pages do not overlap');
  const rose=[...first.rows,...second.rows].find(r=>r.name==='Rose cream');
  assert.deepEqual([rose.on_hand,rose.reserved,rose.available,rose.state,rose.category,rose.barcode],[10,0,10,'ok','Creams','6291041500213']);

  // Search by name or by a typed code; scan by exact barcode; filters by state and category; grouping.
  assert.deepEqual(names(await page({search:'ROSE'})),['Rose cream']);
  assert.deepEqual(names(await page({search:'٦٢٩١٠٤'})),['Rose cream'],'a typed partial code finds the product');
  const scanned=await page({barcode:'6291041500213'});
  assert.deepEqual([names(scanned),scanned.match.name],[['Rose cream'],'Rose cream']);
  assert.deepEqual(await page({barcode:'0000000000'}).then(r=>[r.total,r.match]),[0,null],'an unknown code finds nothing');
  assert.deepEqual(names(await page({state:'low'})),['Argan oil']);
  assert.deepEqual(names(await page({state:'out'})),['Olive soap']);
  assert.deepEqual(names(await page({category:category})),['Argan oil','Rose cream']);
  const none=await page({category:'none',search:'soap'});
  assert.deepEqual([names(none),none.counts.all],[['Olive soap'],1],'counts follow the search and the category');
  const grouped=await page({grouped:true,search:'o'});
  assert.deepEqual(grouped.groups.map(g=>[g.name,g.total,g.attention]),[['Creams',2,1],[null,1,1]]);
  assert.deepEqual(names(grouped),['Argan oil','Rose cream','Olive soap'],'grouped pages follow the category order');
  await assert.rejects(page({state:'lost'}),/حالة المخزون/);
  assert.equal((await page({category:"x' or 1=1"})).total,58,'an unknown category filters nothing');

  // A reservation and a delivery: reserved state, then a sale movement linked to its order number.
  const sale=await one('select captain_sale_submit($1,$2::jsonb,null)',[id(80),JSON.stringify([{product_id:id(11),qty:3,profit:0}])]);
  const held=(await page({state:'reserved'})).rows;
  assert.deepEqual(held.map(r=>[r.name,r.reserved,r.available]),[['Rose cream',3,7]]);
  await one('select deliver_order($1,null)',[sale.order_id]);
  const orderNo=await one('select order_no from orders where id=$1',[sale.order_id]);
  const log=await moves(id(11));
  assert.equal(log.total,2);assert.equal(log.on_hand,7);
  assert.deepEqual(log.rows.map(r=>[r.kind,r.qty,r.qty_before,r.qty_after]),[['sale',-3,10,7],['adjust',4,6,10]]);
  assert.equal(log.rows[0].order_no,orderNo);
  assert.equal(log.rows[1].note,'جرد');
  assert.deepEqual((await moves(id(11),30)).rows,[]);

  const history=(f={})=>one('select captain_product_history($1,$2::jsonb,0)',[id(11), JSON.stringify(f)]);
  assert.deepEqual((await history({aspect:"out"})).rows.map(x=>x.qty),[-3]);
  assert.equal((await history({reference:"جرد"})).total,1);
  assert.equal((await history({from:"2000-01-01",to:"2000-01-05"})).total,0);
  await assert.rejects(history({from:"2026-03-08",to:"2026-02-01"}),/راجع/);
  // Each captain reads his own warehouse only; nobody else reads these functions.
  await as('cap2');
  assert.deepEqual(names(await page()),['Rose cream']);
  assert.deepEqual((await moves(id(11))).rows.map(r=>r.note),['other warehouse']);
  assert.equal((await moves(id(12))).total,0);
  assert.deepEqual((await history({warehouse_id:id(3)})).rows.map(x=>x.qty),[99]);
  await as('admin');
  await assert.rejects(page(),/غير مسموح/);
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query(`select captain_stock_page('{}'::jsonb,0)`),/permission denied/);
  await assert.rejects(db.query(`select captain_stock_movements('${id(11)}',0)`),/permission denied/);
  await assert.rejects(history(),/permission denied/);
  // The offline snapshot and the invoice gallery carry the barcode too.
  await as('cap1');
  assert.equal((await one('select captain_stock()')).rows.find(r=>r.name==='Rose cream').barcode,'6291041500213');
  assert.equal((await one('select captain_catalog()')).products.find(r=>r.name==='Argan oil').barcode,'ARG-0042');
 }finally{await db.close();}
});
