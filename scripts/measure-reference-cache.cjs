// Isolated PGlite only. Reinstall the previous reader under a different name,
// so each pair sees the same store and transaction history. No network or data export.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { shop, id } = require('../tests/customer-fixture.cjs');

async function measure(t) {
  const { c, codes } = await shop(t);
  const { db } = c;
  const source = readFileSync(join(__dirname,'../supabase/migrations/20261227102000_customer_store_light.sql'),'utf8');
  const baseline = source.slice(source.indexOf('create function public.customer_store_light('),
    source.indexOf('create function public.customer_product(')).replace('public.customer_store_light(', 'public.original_light(');
  await db.exec(`reset role;
    create sequence public.build_count;
    alter function public.customer_store(text) rename to measured_customer_store;
    create function public.customer_store(p_code text) returns jsonb language plpgsql volatile security definer set search_path='' as $$
    begin perform nextval('public.build_count');return public.measured_customer_store(p_code);end $$;
    ${baseline}`);
  const query = async (sql, params) => (await db.query(sql,params)).rows[0].r;
  const bytes = v => Buffer.byteLength(JSON.stringify(v));
  if (process.argv.includes('--fifty')) {
    // The same published product with distinct ids and names, loaded in one batch.
    await db.query(`with added as (
      insert into public.products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
      select gen_random_uuid(),'منتج تجريبي '||i,price,cost,category_id,marketer_profit_cap,true,now(),repeat('وصف ',60)
      from public.products cross join generate_series(1,49) i where id=$1::uuid returning id
    ) update public.seller_showcases sc
      set prices=sc.prices || (select jsonb_object_agg(a.id,sc.prices->($1::uuid)::text) from added a)
      from public.seller_stores s where s.id=sc.store_id and s.code=$2`,[id(1),codes.sara]);
  }
  const results = [];
  for (const name of ['original_light','customer_store_light']) {
    const read = (hash=null) => query(`select public.${name}($1,$2) r`,[codes.sara,hash]);
    const first = await read();
    assert.equal(first.status,'open');
    assert.equal(first.products.length,process.argv.includes('--fifty')?50:1);
    results.push({ name, read, first, times: [], builds: 0, firstFive: 0 });
  }
  const count = async () => Number(await query('select last_value r from build_count'));
  let n = await count();
  for (let i=0;i<55;i++) {
    for (const row of i%2 ? [...results].reverse() : results) {
      const start = performance.now();
      const same = await row.read(row.first.hash);
      const duration = performance.now()-start;
      assert.deepEqual(same,{status:'same',hash:row.first.hash});
      if (i>=5) row.times.push(duration);
      row.repeatBytes = bytes(same);
      const current = await count();
      if (i<5) row.firstFive += current-n;
      row.builds += current-n;
      n = current;
    }
  }
  await db.query("update public.products set warnings='تنبيه جديد' where id=$1",[id(1)]);
  for (const row of results) {
    const after = await row.read(row.first.hash);
    const sorted = row.times.sort((a,b)=>a-b);
    console.log(JSON.stringify({ reader:row.name, products:row.first.products.length, firstBytes:bytes(row.first),
      sameBytes:row.repeatBytes, buildsOfFirst5:row.firstFive, buildsOf55:row.builds, afterWarning:after.status,
      samples:sorted.length, p50_ms:sorted[24], p95_ms:sorted[47] }));
  }
  // Apply the actual rollback to this disposable DB, including the other three migrations.
  await db.exec(readFileSync(join(__dirname,'../docs/verification/reference-cache-rollback.sql'),'utf8'));
  const restored = await results[1].read();
  assert.equal(restored.status,'open');
  assert.equal(restored.products[0].dv,undefined);
  assert.deepEqual(restored, await results[0].read());
  console.log('rollback and parity OK');
}

let close;
measure({ after: callback => { close = callback; } })
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => close?.());
