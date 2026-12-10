-- The base catalogue used to calculate sales per product, even though the ranking wrapper overwrote that value.
-- Keep the net-of-returns count in the wrapper and join it alongside rank data in one pass.
begin;
set local lock_timeout = '5s';

create or replace function public.admin_catalogue_before_rankings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'products', coalesce((select jsonb_agg(x order by x->>'name') from (
      select to_jsonb(p) || jsonb_build_object(
        'category', (select name from public.product_categories where id = p.category_id),
        'issues', to_jsonb(naturecare_private.product_issues(p)), 'status', naturecare_private.product_status(p),
        'media', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('shared', (select count(distinct o.product_id) from public.product_media o
            where o.url = m.url and o.product_id <> m.product_id)) order by m.position, m.id) from public.product_media m where m.product_id = p.id), '[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
          'reserved', (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id))) x
      from public.products p) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $$;

create or replace function public.admin_catalogue_before_offers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.admin_catalogue_before_rankings();
begin
  return doc || jsonb_build_object('rankings', naturecare_private.ranking_settings(), 'products', (
    with products as materialized (
      select e.product, e.position, (e.product ->> 'id')::uuid as id
      from jsonb_array_elements(doc -> 'products') with ordinality e(product, position)
    ), ranked as materialized (
      select (r ->> 'id')::uuid as id, (r ->> 'popular_rank')::int as popular_rank,
        (r ->> 'fresh')::boolean as fresh
      from jsonb_array_elements(naturecare_private.with_rankings((
        select jsonb_agg(p.product order by p.position)
        from products p join public.products pr on pr.id = p.id
        where pr.active and pr.app_published and pr.archived_at is null
      ))) r
    ), sales as materialized (
      select product_id, sold from naturecare_private.product_sales(30)
    )
    select coalesce(jsonb_agg(p.product || jsonb_build_object(
      'popular_rank', r.popular_rank, 'fresh', coalesce(r.fresh, false), 'sold_30d', coalesce(s.sold, 0)
    ) order by p.position), '[]'::jsonb)
    from products p
    left join ranked r on r.id = p.id
    left join sales s on s.product_id = p.id
  ));
end $$;

commit;
