-- The console's three large lists, read again as changes only (docs/console-kept-lists.ar.md).
--
-- Opening the console, its refresh button and every product save read whole lists again: admin_products(),
-- commerce_admin_data() and admin_catalogue(). Each gets a companion that computes the very same answer now and leaves
-- out what the device already holds. The device says what it holds with the hashes the last answer gave it, so nothing
-- here decides what «may have changed»: anything that differs in the answer differs in a hash.
--
-- One companion for each read, never one function for all: public.is_admin() of a section's staff depends on the name of
-- the RPC they call (naturecare_private.console_rpc_access), so a shared name would open the other lists to them. The
-- companions are not in that table: section staff keep reading admin_catalogue() whole, as today.
begin;

-- One value of an answer against what the device holds of it.
--   {"same":true}                     the device holds exactly this
--   {"hash":h,"value":v}              the value whole
--   {"marks":[128],"value":[...]}     a long list whole, with the hash of each of its 128 parts
--   {"marks":{"5":h},"count":n,"rows":[[previous id,row],...]}   only the parts of a long list that changed
-- A row belongs to a part by the last two digits of its id. Its hash covers the row and the id of the row before it, so
-- a new, removed or moved row changes the parts of its neighbours too, and the device can put the order together again.
create function naturecare_private.console_value_sync(p_value jsonb, p_known jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare whole text; marks jsonb; changed int[]; listed bigint; plain boolean := false;
begin
  -- A short value, or a list whose rows cannot be told apart by an id, is compared whole.
  if pg_catalog.jsonb_typeof(p_value) = 'array' and pg_catalog.jsonb_array_length(p_value) >= 200 then
    with rows as materialized (
      select r.place, r.value ->> 'id' as id,
        pg_catalog.md5(coalesce(pg_catalog.lag(r.value ->> 'id') over (order by r.place), '') || r.value::text) as mark
      from pg_catalog.jsonb_array_elements(p_value) with ordinality r(value, place)
    ), parts as (
      select case when id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then ('x' || pg_catalog.right(id, 2))::bit(8)::int & 127 end as part,
        pg_catalog.left(pg_catalog.md5(pg_catalog.string_agg(mark, '' order by place)), 16) as mark
      from rows group by 1
    )
    select (select pg_catalog.count(*) from rows),
      not exists (select 1 from parts where part is null) and (select pg_catalog.count(*) from (select from rows group by id) one) = (select pg_catalog.count(*) from rows),
      (select pg_catalog.jsonb_agg(coalesce(p.mark, '') order by n) from pg_catalog.generate_series(0, 127) n left join parts p on p.part = n)
      into listed, plain, marks;
  end if;
  if not plain then
    whole := pg_catalog.md5(p_value::text);
    if p_known = pg_catalog.to_jsonb(whole) then return '{"same":true}'; end if;
    return '{"hash":"' || whole || '","value":' || p_value::text || '}';
  end if;

  if p_known = marks then return '{"same":true}'; end if;
  if pg_catalog.jsonb_typeof(p_known) = 'array' and pg_catalog.jsonb_array_length(p_known) = 128 then
    select pg_catalog.array_agg(n) into changed from pg_catalog.generate_series(0, 127) n where (p_known -> n) is distinct from (marks -> n);
  end if;
  -- Nothing held, or most of it changed: the list whole.
  if changed is null or pg_catalog.cardinality(changed) > 64 then
    return '{"marks":' || marks::text || ',"value":' || p_value::text || '}';
  end if;
  return pg_catalog.jsonb_build_object('count', listed,
    'marks', (select pg_catalog.jsonb_object_agg(n::text, marks -> n) from pg_catalog.unnest(changed) n),
    'rows', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(r.previous, r.value) order by r.place)
      from (select e.place, e.value, pg_catalog.lag(e.value ->> 'id') over (order by e.place) as previous
            from pg_catalog.jsonb_array_elements(p_value) with ordinality e(value, place)) r
      where ('x' || pg_catalog.right(r.value ->> 'id', 2))::bit(8)::int & 127 = any (changed)), '[]'::jsonb))::text;
end $$;

-- A whole answer: each of its values against what the device holds under the same name.
create function naturecare_private.console_answer_sync(p_answer jsonb, p_known jsonb) returns json
language sql immutable set search_path = '' as $$
  select ('{"schema":1,"parts":{' || coalesce(pg_catalog.string_agg(
    pg_catalog.to_json(a.key)::text || ':' || naturecare_private.console_value_sync(a.value, p_known -> a.key), ','), '') || '}}')::json
  from pg_catalog.jsonb_each(p_answer) a
$$;

create function public.admin_products_sync(p_known jsonb default null) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return naturecare_private.console_answer_sync(pg_catalog.jsonb_build_object('products', (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.name, p.id), '[]'::jsonb) from public.admin_products() p)), p_known);
end $$;

create function public.commerce_admin_data_sync(p_known jsonb default null) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return naturecare_private.console_answer_sync(public.commerce_admin_data(), p_known);
end $$;

create function public.admin_catalogue_sync(p_known jsonb default null) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return naturecare_private.console_answer_sync(public.admin_catalogue(), p_known);
end $$;

revoke all on function naturecare_private.console_value_sync(jsonb, jsonb), naturecare_private.console_answer_sync(jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.admin_products_sync(jsonb), public.commerce_admin_data_sync(jsonb), public.admin_catalogue_sync(jsonb)
  from public, anon;
grant execute on function public.admin_products_sync(jsonb), public.commerce_admin_data_sync(jsonb), public.admin_catalogue_sync(jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;
