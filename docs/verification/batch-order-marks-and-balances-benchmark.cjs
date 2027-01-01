// node docs/verification/batch-order-marks-and-balances-benchmark.cjs > /tmp/marks.sql
// Execute the whole result in ONE connection on preview. No project rows are
// read. The fixture injects a synthetic full viewer into both versions of the
// actual SQL. See tests/batch-order-marks-and-balances.test.cjs for real grants,
// membership boundaries, wallet values, ordering and complete RPC parity.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.resolve(__dirname,'../../supabase/migrations',f+'.sql'),'utf8');
const candidate=read('20270101082000_batch_order_marks_and_balances');
const baseline=read('20261224010000_scale_reads');
const extract=(source,name)=>{
 const start=source.indexOf('function '+name+'(');
 const end=source.indexOf('$$;',start);
 assert.ok(start>=0&&end>start,name);
 return 'create '+source.slice(start,end+3)
  .replaceAll('public.','pg_temp.').replaceAll('naturecare_private.','pg_temp.')
  .replaceAll('security definer','security invoker');
};
const marks=(source,version)=>{
 const sql=extract(source,'public.order_marks')
  .replace('pg_temp.order_marks(', 'pg_temp.marks_'+version+'(')
  .replace(/select pg_temp\.is_admin\(\) admin,[\s\S]*?pg_temp\.current_business_auth_id\(\) auth_id/g,
   'select true admin, null::uuid captain, null::uuid member, false staff, null::uuid auth_id');
 assert.doesNotMatch(sql,/is_admin|member_id\(|has_perm|business_auth|my_captain/);
 return sql;
};
const trusted=read('20261206120000_trusted_customer_view');
const helpers=[extract(baseline,'public.norm_phone'),
 extract(read('20261224023000_order_export_pages'),'naturecare_private.order_product_set'),
 extract(read('20261206110000_open_duplicates_trusted_customer'),'naturecare_private.order_duplicates'),
 extract(read('20261224023000_order_export_pages'),'naturecare_private.order_delivered_count'),extract(trusted,'naturecare_private.order_trusted'),
 extract(read('20261129210000_earnings_ledger'),'naturecare_private.ledger_balance')];
const sql=`begin;
set local statement_timeout='55s';
set local search_path=pg_temp,pg_catalog;
create temp table orders(id uuid primary key,order_no bigint unique not null,customer_phone text not null,
 status text not null,captain_id uuid,membership_id uuid,created_by_auth_user_id uuid);
create temp table order_items(order_id uuid not null,product_id uuid not null);
create temp table ledger_entries(id bigint,user_id uuid,amount numeric(12,2));
${helpers.join('\n')}
${marks(baseline,'before')}
${marks(candidate,'after')}
insert into orders(id,order_no,customer_phone,status)
 select md5('orders'||n)::uuid,n,'09'||lpad((n%8000)::text,8,'0'),
  (array['delivered','delivered','delivered','cancelled','assigned','new','returned'])[1+n%7]
 from generate_series(1,30000)n;
insert into order_items
 select o.id,md5((o.order_no%20+k)::text)::uuid from orders o cross join generate_series(1,2)k;
create index orders_customer_phone_norm_idx on orders(pg_temp.norm_phone(customer_phone));
create index items_order_id on order_items(order_id);
create temp table people as select md5('person'||n)::uuid as user_id,'name '||n as name from generate_series(1,5000)n;
insert into ledger_entries select n,md5('person'||(n%4500+1))::uuid,(n%137-68)*0.25 from generate_series(1,30000)n;
create index ledger_entries_user_sequence on ledger_entries(user_id,id);
analyze orders;
analyze order_items;
analyze people;
analyze ledger_entries;

-- Isolate the wallet sort key (no search). Use the same tie breakers and
-- wallet arithmetic as the staff directory; no UI, auth or page enrichment.
create function pg_temp.balances_before() returns uuid[] language sql stable set search_path = '' as $$
 select array(select m.user_id from pg_temp.people m
   order by pg_temp.ledger_balance(m.user_id) desc, m.name, m.user_id limit 50)
$$;
create function pg_temp.balances_after() returns uuid[] language sql stable set search_path = '' as $$
 select array(select m.user_id from pg_temp.people m left join (
   select e.user_id, sum(e.amount) balance from pg_temp.ledger_entries e group by e.user_id
 ) totals on totals.user_id=m.user_id
 order by coalesce(totals.balance,0) desc, m.name, m.user_id limit 50)
$$;
create temp table results(scenario text,version text,run integer,ms numeric);
do $measure$
declare
 size integer; n integer; v text; ids uuid[]; started timestamptz;
 result jsonb; expected jsonb; label text;
begin
 foreach size in array array[1,8,100,300,0] loop
  label:=case when size=0 then 'wallet-sort-5000' else 'marks-'||size end;
  ids:=array(select id from pg_temp.orders order by order_no desc limit size);
  for n in 0..10 loop
   expected:=null;
   foreach v in array (case when n%2=0 then array['before','after'] else array['after','before'] end) loop
    started:=clock_timestamp();
    if size=0 then
     if v='before' then result:=to_jsonb(pg_temp.balances_before());
     else result:=to_jsonb(pg_temp.balances_after()); end if;
    elsif v='before' then
     select jsonb_agg(r order by r.order_id) into result from pg_temp.marks_before(ids) r;
    else
     select jsonb_agg(r order by r.order_id) into result from pg_temp.marks_after(ids) r;
    end if;
    insert into pg_temp.results values(label,v,n,extract(epoch from clock_timestamp()-started)*1000);
    if result is null or jsonb_array_length(result)<>(case when size=0 then 50 else size end)
       or (expected is not null and result is distinct from expected) then
      raise exception 'Unexpected result for %',label;
    end if;
    expected:=result;
   end loop;
  end loop;
 end loop;
end $measure$;
select scenario,version,count(*) trials,
 round((percentile_cont(.5) within group (order by ms))::numeric,3) median_ms,
 round((percentile_cont(.95) within group (order by ms))::numeric,3) p95_ms
 from pg_temp.results where run>0 group by scenario,version order by scenario,version;
rollback;`;
assert.doesNotMatch(sql,/public\.|naturecare_private\.|security definer/i);
process.stdout.write(sql+'\n');
