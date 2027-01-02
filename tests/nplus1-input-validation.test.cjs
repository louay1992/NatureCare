const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id}=require('./database-fixture.cjs');

test('batch validators preserve results, first errors, privileges and ordered input', async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 const names=['showcase_hidden_offers','combo_parts_parse','personal_offer_normalize','plus_validate_draw'];
 const routines=async()=> (await db.query(`select proname,proacl::text acl,prosecdef,provolatile,proconfig,
   pg_get_functiondef(oid) ddl from pg_proc where pronamespace='naturecare_private'::regnamespace
   and proname=any($1) order by proname`,[names])).rows;
 const privileges=rows=>rows.map(({ddl,...metadata})=>metadata);
 let original;
 await bootstrap(db,{beforeMigration:async file=>{
  if(file!=='20270102100800_batch_input_validation.sql')return;
  original=await routines();
  await db.exec('create schema previous_inputs');
  for(const {ddl} of original)await db.exec(ddl.replace('FUNCTION naturecare_private.','FUNCTION previous_inputs.'));
 }});
 const current=await routines();
 assert.equal(original.length,4);
 assert.deepEqual(privileges(current),privileges(original));
 for(const {proname,ddl} of current){
  assert.doesNotMatch(ddl.split(/\bloop\b/i)[1],/public\.(products|product_offers)\b/i,proname);
 }
 const rose='aaabbbcc-aaaa-4000-8000-000000000001',compact=rose.replaceAll('-','').toUpperCase();
 await db.exec(`insert into public.products(id,name,price,cost,active) values
   ('${rose}','Rose',100,40,true),('${id(4)}','Oil',50,20,true),('${id(5)}','Stopped',30,10,false);
   insert into public.product_offers(id,title,scope,discount_type,discount_value,everywhere) values
   ('${id(11)}','one','all','percent',20,false),('${id(12)}','everywhere','all','percent',20,true);`);
 const part={product_id:compact,qty:2},other={product_id:id(4)};
 const product={scope:'product',kind:'amount',value:1,min_qty:1,product_id:compact};
 const order={kind:'percent',min:100,value:20};
 const prize={name:'Gift',type:'product',count:1,productId:compact};
 const draws=(...prizes)=>({name:'D',rule:'order',min:100,start:'2026-01-01',end:'2026-01-02',
    close:'2026-01-02',draw:'2026-01-03',show:'2026-01-03',prizes});
 const cases={
  showcase_hidden_offers:{
   valid:[undefined,null,[],[id(11),id(12),id(11)]],
   invalid:[{},[id(31),'bad'],['bad'],[null],[rose.toUpperCase()],Array(101).fill(id(11))]},
  combo_parts_parse:{
   valid:[[part,other],[other,part]],
   invalid:[null,[],[part],[part,{product_id:rose}],[part,{product_id:id(5)}],[{}],
    [{...part,qty:0},{product_id:'bad'}],[part,{product_id:'bad'}]]},
  personal_offer_normalize:{
   valid:[undefined,[],[order],[product,order,{...product,product_id:id(5)}]],
   invalid:[null,[product,product],[{...product,value:100},{...product,product_id:'bad'}],
    [{...product,product_id:'bad'}],[{...product,product_id:null}],[{...product,product_id:id(31)}]]},
  plus_validate_draw:{
   valid:[draws(prize,prize),draws({...prize,type:'gift',productId:'bad'}),
    {...draws(prize),double:true,doubleProduct:rose,doubleStart:'2026-01-01',doubleEnd:'2026-01-02'}],
   invalid:[null,draws(),draws({...prize,productId:id(5)}),draws({...prize,productId:null}),
    draws({...prize,count:0},{...prize,productId:'bad'}),draws({...prize,productId:'bad'}),{...draws(prize),double:true}]}
 };
 for(const [name,groups] of Object.entries(cases)){
  for(const [group,inputs] of Object.entries(groups))for(const input of inputs){
   const run=async schema=>{
    try{
     return (await db.query('select '+schema+'.'+name+'($1::jsonb)::text output',
       [input===undefined?null:JSON.stringify(input)])).rows[0];
    }catch(error){return {code:error.code,message:error.message};}
   };
   const expected=await run('previous_inputs');
   const label=name+' '+JSON.stringify(input);
   assert.equal('output' in expected,group==='valid',label+' '+JSON.stringify(expected));
   assert.deepEqual(await run('naturecare_private'),expected,label);
  }
 }
});
