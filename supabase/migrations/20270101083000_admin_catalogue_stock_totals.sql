-- Do not overwrite another catalogue change or undo a newer definition.
do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='public.admin_catalogue_before_rankings()'::regprocedure)
      is distinct from 'f0cbba52ec57973d014bcef1669943d5' then
    raise exception 'Unexpected admin catalogue revision';
  end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.admin_catalogue_before_rankings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'products', coalesce((with uses as (
      select url,count(distinct product_id) as n from public.product_media group by url
    ), photos as (
      select m.product_id,jsonb_agg(to_jsonb(m) || jsonb_build_object('shared',coalesce(u.n-1,0))
        order by m.position,m.id) media
      from public.product_media m left join uses u on u.url=m.url group by m.product_id
    ) select jsonb_agg(x order by x->>'name', x->>'id') from (
      select to_jsonb(p) || jsonb_build_object(
        'category', pc.name,
        'issues', to_jsonb(q.issues),
        'status', case when p.archived_at is not null then 'archived' when not p.active then 'stopped'
          when p.app_published and cardinality(q.issues) = 0 then 'published'
          when p.app_published then 'published_issues' else 'draft' end,
        'media', coalesce(v.media,'[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', coalesce(stock_totals.qty,0),
          'reserved', coalesce(held_totals.qty,0))) x
      from public.products p left join photos v on v.product_id=p.id
        left join public.product_categories pc on pc.id=p.category_id
        left join (select product_id, sum(qty) qty from public.stock group by product_id) stock_totals on stock_totals.product_id=p.id
        left join (select product_id, sum(qty) qty from public.stock_reservations group by product_id) held_totals on held_totals.product_id=p.id
        cross join lateral (select naturecare_private.product_issues(p) issues offset 0) q offset 0) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $function$;
