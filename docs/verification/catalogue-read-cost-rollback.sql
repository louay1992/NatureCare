-- Refuse to overwrite a changed function, including when rolling back out of order.
do $guard$
declare f text; expected text;
begin
  for f, expected in select * from (values
    ('naturecare_private.catalogue_label_multi()', '6600c1491550b04b60a18df77f8eacca'),
    ('public.marketer_availability_catalogue()', '354c7b002bcd941e424dd79a28c839c3'),
    ('naturecare_private.customer_store_before_threshold(text)', '1e3dc205d812a37b8f0751bb92eb3eaa')
  ) v(fn, body_hash) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid=f::regprocedure) is distinct from expected then
      raise exception 'Unexpected catalogue body for %', f;
    end if;
  end loop;
end $guard$;

create or replace function naturecare_private.catalogue_label_multi() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((with s as materialized (
      select distinct a.province_id from naturecare_private.served_areas() a)
    select pg_catalog.jsonb_agg(distinct s.province_id) from s
    where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb)
$$;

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
    'multi_provinces',coalesce((select jsonb_agg(distinct s.province_id) from naturecare_private.served_areas() s
      where naturecare_private.province_multi_warehouse(s.province_id)),'[]'::jsonb));
end $$;

do $patch$
declare
  source text := pg_catalog.pg_get_functiondef('naturecare_private.customer_store_before_threshold(text)'::regprocedure);
  needle constant text := $old$case when pg_catalog.jsonb_typeof(sc.prices) = 'object' then array(
    select p.id from pg_catalog.jsonb_object_keys(sc.prices) k(key)
      join public.products p on p.id::text = k.key)
    else array(select p.id from public.products p where sc.prices ? p.id::text) end$old$;
  replacement constant text := $new$array(select p.id from public.products p where sc.prices ? p.id::text)$new$;
begin
  if pg_catalog.strpos(source,needle) = 0 then raise exception 'Store price selector not found'; end if;
  execute pg_catalog.replace(source,needle,replacement);
end $patch$;
