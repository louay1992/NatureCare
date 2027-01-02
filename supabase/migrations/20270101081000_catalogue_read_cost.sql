-- Refuse to overwrite a changed function, including when rolling back out of order.
do $guard$
declare f text; expected text;
begin
  for f, expected in select * from (values
    ('naturecare_private.catalogue_label_multi()', '6dec9503aa536a6f437b26d4300c3624'),
    ('public.marketer_availability_catalogue()', '386fbb4f4ba178ec66bdd9d11d00ab5e'),
    ('naturecare_private.customer_store_before_threshold(text)', '823f19abec4c4f593ed1e5d3bb890b70')
  ) v(fn, body_hash) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid=f::regprocedure) is distinct from expected then
      raise exception 'Unexpected catalogue body for %', f;
    end if;
  end loop;
end $guard$;

-- Count distinct warehouses inside each group once, preserving the old DISTINCT UUID order.
create or replace function naturecare_private.catalogue_label_multi() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(g.province_id order by g.province_id), '[]'::jsonb)
  from (
    select s.province_id
    from naturecare_private.served_areas() s
    group by s.province_id
    having pg_catalog.count(distinct s.warehouse_id) > 1
  ) g
$$;

-- The legacy full read shares the same geography query as the incremental sync.
create or replace function public.marketer_availability_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  return jsonb_build_object('checked_at',now(),
    'products',coalesce((select jsonb_object_agg(p.id, coalesce(f.label,naturecare_private.availability_label(p.id)))
      from public.products p join public.product_categories c on c.id=p.category_id and c.active
      left join naturecare_private.uncommitted_catalogue_stock() f on f.product_id=p.id
      where p.active and p.app_published and p.archived_at is null),'{}'::jsonb),
    'multi_provinces',naturecare_private.catalogue_label_multi());
end $$;

-- Unpack the published price object once per visit. Keys are unique and text comparison
-- keeps malformed keys, stale IDs and noncanonical UUID spellings out of the result.
do $patch$
declare
  source text := pg_catalog.pg_get_functiondef('naturecare_private.customer_store_before_threshold(text)'::regprocedure);
  needle constant text := $old$array(select p.id from public.products p where sc.prices ? p.id::text)$old$;
  replacement constant text := $new$case when pg_catalog.jsonb_typeof(sc.prices) = 'object' then array(
    select p.id from pg_catalog.jsonb_object_keys(sc.prices) k(key)
      join public.products p on p.id::text = k.key)
    else array(select p.id from public.products p where sc.prices ? p.id::text) end$new$;
begin
  if pg_catalog.strpos(source,needle) = 0 then raise exception 'Store price selector not found'; end if;
  execute pg_catalog.replace(source,needle,replacement);
end $patch$;
