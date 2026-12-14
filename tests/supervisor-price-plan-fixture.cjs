// Seed the original numeric(7,2) columns immediately before the price-plan
// migration. The physical relation and all stored row text must remain intact.
const assert=require('node:assert/strict');
const {id}=require('./database-fixture.cjs');
const team=id(32101),product=id(32102),province=id(32104),member=id(32105);

// By default each test builds its own PGlite database. For release checks the
// very same tests can be run on a new, empty native PostgreSQL instance.
async function priceDatabase(t){
 if(process.env.NC_PRICE_NATIVE==='1'){
  if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
  const {Client}=require('pg');
  const client=new Client({connectionString:process.env.PG_TEST_URL,statement_timeout:30000});
  await client.connect();
  t.after(()=>client.end());
  assert.equal((await client.query("select count(*)::integer n from pg_tables where schemaname='public'")).rows[0].n,0,
   'Refuse a nonempty database');
  return {exec:sql=>client.query(sql),query:(sql,args)=>client.query(sql,args)};
 }
 const db=new (await import('@electric-sql/pglite')).PGlite();
 t.after(()=>db.close());
 return db;
}

function priorPrices(db, invoices=1){
 let previous;
 const snapshot=async()=>{
  await db.exec('reset role');
  return (await db.query(`select
    pg_relation_filenode('public.order_price_snapshots')::text as invoice_file,
    pg_relation_filenode('public.team_product_margins')::text as margin_file,
    (select to_jsonb(m)::text from team_product_margins m where m.team_id=$1) margin,
    count(*)::integer n,md5(string_agg(to_jsonb(s)::text,'|' order by s.item_id)) invoices
    from order_price_snapshots s where s.team_id=$1`,[team])).rows[0];
 };
 return {
  beforeMigration:async file=>{
   if(!file.endsWith('_supervisor_price_plan.sql'))return;
   await db.exec(`
    insert into products(id,name,price,cost,active) values('${product}','Old item',100,30,false);
    insert into sales_teams(id,name,join_code,default_margin,active) values('${team}','Old team','993882',7,false);
    insert into team_product_margins(team_id,product_id,margin) values('${team}','${product}',7.25);
    insert into delivery_provinces(id,name,active) values('${province}','Old province',false);
    insert into marketer_memberships(id,name,phone,team_id,province_id,status)
     values('${member}','Old account','0933990001','${team}','${province}','suspended');
   `);
   await db.query(`with prior as (
     insert into orders(customer_name,customer_phone)
      select 'Old buyer '||n,'0933990002' from generate_series(1,$1::integer) n returning id
    ) insert into order_items(order_id,product_id,qty,unit_price,list_price)
      select id,$2,1,109.25,109.25 from prior`,[invoices,product]);
   await db.query(`insert into order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,
      marketer_profit,profit_cap,cost,team_id,supervisor_auth_id,membership_id)
    select id,'Old item',100,7.25,107.25,2,20,30,$1,$2,$3 from order_items where product_id=$4`,
    [team,id(32107),member,product]);
   previous=await snapshot();
  },
  assertPreserved:async()=>{
   assert.equal(previous?.n,invoices);
   assert.deepEqual(await snapshot(),previous,'historical rows, scale and physical tables are preserved');
  }
 };
}
module.exports={priorPrices,priceDatabase};
