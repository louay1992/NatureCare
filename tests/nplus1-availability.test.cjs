// Run the old checks and the new batch on the same snapshot and same sales account.
// No network or production data. The old definitions only exist in the test database.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {company,id} = require('./goals-fixture.cjs');

test('seller availability | single, batch, filter and stock-only checks',async t=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite();
  t.after(()=>db.close());
  const c=await company('batav',db,{availability:true,beforeMigration:async file=>{
    if(!file.endsWith('_availability_batches.sql'))return;
    await db.exec('create schema previous_checks; grant usage on schema previous_checks to authenticated');
    for(const name of ['marketer_availability_check','marketer_stock_check','marketer_province_availability']){
      const [{ddl}]=(await db.query("select pg_get_functiondef(oid) ddl from pg_proc where pronamespace='public'::regnamespace and proname=$1",[name])).rows;
      await db.exec(ddl.replace('FUNCTION public.','FUNCTION previous_checks.'));
    }
  }});
  const {raw,one,call,province,area}=c;
  const rose=id(1),oil=id(4),main=id(550),peer=id(551);
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  await raw('update warehouses set is_main=false where is_main');
  await raw("insert into warehouses(id,name,is_main) values ($1,'Main',true),($2,'Peer',false)",[main,peer]);
  await raw("insert into captains(id,name,warehouse_id,active) values($1,'Peer',$2,true)",[id(552),peer]);
  await raw('insert into stock(warehouse_id,product_id,qty) values ($1,$2,5),($1,$3,5),($4,$2,12)',[main,rose,oil,peer]);
  await raw('update commerce_settings set direct_supply_provinces=array[$1::uuid]',[province]);
  await c.as('admin');
  const other=await c.save('province',null,{name:'Homs'});
  const empty=await c.save('province',null,{name:'Aleppo'});
  const here=await c.save('area',null,{province_id:province,name:'Other area',delivery_fee:7});
  const there=await c.save('area',null,{province_id:other,name:'First area',delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(552),[here,there],[]]);
  const provinces=[other,province,empty,other];
  const batch='select marketer_availability_provinces($1,$2,$3)';
  const compare=async(role,qty)=>{
    await c.as(role);
    const carts=JSON.stringify([{product_id:oil,qty},{product_id:rose,qty},{product_id:oil,qty:1},{product_id:id(999),qty:1}]);
    for(const product of [rose,oil,id(999)]){
      const params=[product,qty,provinces];
      const want=await one(`select jsonb_agg(previous_checks.marketer_availability_check(p,null,
        jsonb_build_array(jsonb_build_object('product_id',$1::uuid,'qty',$2::int))) order by n)
        from unnest($3::uuid[]) with ordinality u(p,n)`,params);
      const got=await one(batch,params);
      assert.deepEqual(got,want);
      assert.doesNotMatch(JSON.stringify(got),/warehouse_id|captain_name|sources|in_scope/);
    }
    for(const target of [area,here,there,null]){
      for(const [fn,args] of [['marketer_availability_check',[province,target,carts]],['marketer_stock_check',[target,carts]]]){
        const sql=fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')';
        assert.deepEqual(await one('select '+sql,args),await one('select previous_checks.'+sql,args));
      }
    }
    for(const p of provinces)assert.deepEqual(await one('select marketer_province_availability($1)',[p]),
      await one('select previous_checks.marketer_province_availability($1)',[p]));
  };
  await t.test('access, size and quantity checks precede any results',async()=>{
    await assert.rejects(call('admin',batch,[rose,1,provinces]),/عضوية/);
    await assert.rejects(call('cap1',batch,[rose,1,provinces]),/عضوية/);
    for(const params of [[rose,1,[]],[rose,1,[null]],[rose,1,Array(101).fill(province)],[null,1,[province]],[rose,0,[province]],[rose,10001,[province]]])
      await assert.rejects(call('Mira',batch,params),/اختاري/);
    assert.deepEqual(await raw(`select proname from pg_proc where
      (proname in ('availability_items','availability_checks','availability_places','availability_positions') and
       (has_function_privilege('authenticated',oid,'execute') or has_function_privilege('anon',oid,'execute')))
      or (proname='marketer_availability_provinces' and has_function_privilege('anon',oid,'execute'))`),[]);
  });
  await t.test('parity for both seller roles, quantities, partial coverage, packs, commitments and manual decisions',async()=>{
    const order=await c.place('Mira',id(710),[{product_id:oil,qty:2,profit:1}]);
    await db.exec('reset role;begin');
    try{
      await compare('sup',2);
      await compare('Mira',9);
      // Combine partial shipment coverage, a reserved dispatch and a peer
      // reservation with still-uncovered demand on all three routes.
      await raw(`insert into stock_transfers(id,source_id,destination_id,source_name,destination_name,captain_name,note,
        status,revision,shipping_reference,dispatched_at,dispatched_by) values
        ($1,$3,$4,'Main','Local','C','','in_transit',1,'T1',now(),'test'),
        ($2,$3,$4,'Main','Local','C','','ready',1,null,null,null)`,[id(560),id(561),main,id(3)]);
      await raw(`insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped,received)
        values ($1,$3,'Rose',2,2,2,0),($2,$3,'Rose',1,1,0,0)`,[id(560),id(561),rose]);
      await raw('insert into stock_reservations(transfer_id,warehouse_id,product_id,qty) values($1,$2,$3,1)',[id(561),main,rose]);
      await raw('update naturecare_private.peer_settings set stock_enabled=true where id');
      await raw(`insert into naturecare_private.peer_transfers(id,kind,source_id,destination_id,sender_name,receiver_name,status,revision,sender_id,receiver_id)
        values($1,'stock',$2,$3,'Peer','Local','pending',1,$4,$5)`,[id(562),peer,id(3),id(552),id(2)]);
      await raw("insert into naturecare_private.peer_items(transfer_id,product_id,name,qty) values($1,$2,'Rose',2)",[id(562),rose]);
      await raw('insert into stock_reservations(peer_transfer_id,warehouse_id,product_id,qty) values($1,$2,$3,2)',[id(562),peer,rose]);
      await raw(`insert into orders(id,customer_name,customer_phone,captain_id,status) values($1,'Test','0944999902',$2,'assigned')`,[id(563),id(2)]);
      await raw(`insert into order_supply_claims(order_id,product_id,warehouse_id,source_warehouse_id,route,qty,status)
        values($1,$2,$3,$4,'shipping',5,'open'),($7,$2,$3,$5,'direct_peer',4,'open'),
        ($1,$6,$3,$4,'direct_main',3,'open')`,[order,rose,id(3),main,peer,oil,id(563)]);
      const positions=await raw(`select warehouse_id,product_id,incoming::int,reserved::int,net::int,
        dispatched_at is not null as dispatched from naturecare_private.availability_positions($1,$2)`,[[main,peer,id(3)],[rose,oil]]);
      const at=(w,p)=>positions.find(x=>x.warehouse_id===w&&x.product_id===p);
      assert.equal(at(id(3),rose).incoming,2);
      assert.equal(at(id(3),rose).dispatched,true);
      assert.equal(at(main,rose).reserved,1);
      assert.equal(at(main,rose).net,2);
      assert.equal(at(peer,rose).net,8);
      assert.equal(at(main,oil).net,2);
      await compare('Mira',3);
      await compare('sup',10);
      await raw('update products set pack_of=$1,pack_size=3 where id=$2',[rose,oil]);
      await compare('Mira',6);
      await raw("insert into product_availability(product_id,mode,state) values ($1,'manual','provinces'),($2,'manual','out')",[rose,oil]);
      await raw('insert into product_availability_provinces(product_id,province_id) values($1,$2)',[rose,province]);
      await raw('insert into product_availability_areas(product_id,area_id) values($1,$2)',[rose,here]);
      await compare('sup',1);
      await raw('update products set app_published=false where id=$1',[oil]);
      await compare('Mira',5);
    }finally{await db.exec('rollback');}
  });
  await t.test('one direct lookup for one product, one stock batch for 2, 10 and 100 products',async()=>{
    await db.exec("reset role;begin;set local track_functions='all'");
    try{
      await raw(`insert into products(name,price,cost,category_id,active,app_published)
        select 'Batch '||n,100,40,p.category_id,true,true from products p cross join generate_series(1,100)n where p.id=$1`,[rose]);
      const ids=(await raw("select id from products where name like 'Batch %' order by id")).map(x=>x.id);
      assert.equal(ids.length,100);
      const count=async()=>Object.fromEntries((await raw(`select funcname,sum(calls)::int n from pg_stat_xact_user_functions
        where funcname in ('availability_line','availability_positions','availability_checks') group by funcname`)).map(x=>[x.funcname,x.n]));
      for(const n of [1,2,10,100]){
        const args=[province,area,JSON.stringify(ids.slice(0,n).map(product_id=>({product_id,qty:1})))];
        const a=await count();
        const old=await call('Mira','select previous_checks.marketer_availability_check($1,$2,$3)',args);
        const b=await count();
        const now=await call('Mira','select marketer_availability_check($1,$2,$3)',args);
        const d=await count();
        assert.deepEqual(now,old);
        assert.equal(b.availability_line-(a.availability_line||0),n);
        assert.equal(d.availability_line-b.availability_line,n===1?1:0);
        assert.equal((d.availability_positions||0)-(b.availability_positions||0),n===1?0:1);
        if(process.env.NC_BATCH_TIMINGS==='1'){
          const times=[[],[]];
          for(let i=0;i<10;i++)for(const variant of (i%2?[0,1]:[1,0])){
            const begin=performance.now();
            const answer=await call('Mira',variant?'select marketer_availability_check($1,$2,$3)':
              'select previous_checks.marketer_availability_check($1,$2,$3)',args);
            times[variant].push(performance.now()-begin);
            assert.deepEqual(answer,old);
          }
          const median=a=>{a.sort((x,y)=>x-y);return ((a[4]+a[5])/2).toFixed(2)};
          t.diagnostic(n+' lines median ms before/after '+times.map(median).join('/'));
        }
        t.diagnostic(n===1?'Single product: one direct lookup before and after.':n+' cart lines: '+n+' availability_line calls before, 0 after, 1 batch of positions.');
      }
      if(process.env.NC_PROVINCE_BENCH==='1'){
        await db.exec('reset role');
        await raw(`insert into products(name,price,cost,category_id,active,app_published)
          select 'Batch '||n,100,40,p.category_id,true,true from products p cross join generate_series(101,5200)n where p.id=$1`,[rose]);
        await raw(`insert into stock(warehouse_id,product_id,qty)
          select $1,id,3 from products where name like 'Batch %' order by id limit 1000`,[id(3)]);
        const a=await count(),start=performance.now();
        const original=await call('Mira','select previous_checks.marketer_province_availability($1)',[province]);
        const priorMs=performance.now()-start,b=await count(),next=performance.now();
        const current=await call('Mira','select marketer_province_availability($1)',[province]);
        const nowMs=performance.now()-next,d=await count();
        assert.deepEqual(current,original);
        const oldCalls=b.availability_line-a.availability_line;
        assert.ok(oldCalls>=5200);
        assert.equal(d.availability_line-b.availability_line,0);
        assert.equal(d.availability_positions-b.availability_positions,1);
        t.diagnostic('Province filter: '+oldCalls+' line checks to one stock batch. Single run ms before/after '+
          priorMs.toFixed(2)+'/'+nowMs.toFixed(2));
      }
    }finally{await db.exec('rollback');}
  });
});
