-- Same reservations, queue, box and transfer rules. Do not let the SQL
-- planner re-evaluate the stock snapshot for every field or served area.
create index if not exists catalogue_positive_stock on public.stock(product_id) where qty > 0;
create index if not exists catalogue_pack_source on public.products(pack_of) where pack_of is not null;

create or replace function naturecare_private.stock_position(p_warehouse uuid, p_product uuid,
  p_before_created timestamptz default null, p_before_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pos as materialized (
    select naturecare_private.stock_position_before_packs(p_warehouse,p_product,p_before_created,p_before_id) x,
      naturecare_private.openable_units(p_warehouse,p_product) o
  )
  select x || jsonb_build_object('on_hand',(x->>'on_hand')::bigint+o,'openable',o) from pos
$$;

create or replace function naturecare_private.warehouse_net(p_warehouse uuid, p_product uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  with snapshot as materialized (
    select naturecare_private.stock_position(w.id,p_product) pos from public.warehouses w where w.id=p_warehouse
  )
  select (pos->>'on_hand')::bigint - (pos->>'reserved')::bigint - (pos->>'pending')::bigint
    - naturecare_private.claims_uncovered(p_warehouse,p_product)
    - naturecare_private.promised_packs(p_warehouse,p_product)
  from snapshot
$$;

create or replace function naturecare_private.availability_auto_scope(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with main as materialized (select naturecare_private.main_warehouse() id),
  areas as materialized (select * from naturecare_private.served_areas()),
  nets as materialized (select w.warehouse_id, naturecare_private.warehouse_net(w.warehouse_id, p_product) net
    from (select warehouse_id from areas union select id from main where id is not null) w),
  marked as (select a.*, n.net > 0 covered from areas a join nets n using (warehouse_id)),
  by_province as (select m.province_id, count(*) total, count(*) filter (where m.covered) covered,
      count(distinct m.warehouse_id) warehouses,
      jsonb_agg(jsonb_build_object('id', m.area_id, 'name', m.area_name) order by m.area_name) filter (where m.covered) covered_areas
    from marked m group by m.province_id)
  select jsonb_build_object(
    'provinces', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.province_id, 'name', p.name,
        'coverage', case when b.covered = b.total then 'full' else 'partial' end,
        'areas', case when b.covered < b.total and b.warehouses > 1 then b.covered_areas end)) order by p.name)
      from by_province b join public.delivery_provinces p on p.id = b.province_id where b.covered > 0), '[]'::jsonb),
    'served', (select count(*) from by_province),
    'full', (select count(*) from by_province where covered = total),
    'main_net', coalesce((select net from nets join main on main.id = nets.warehouse_id), 0))
$$;

create or replace function naturecare_private.availability_label(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.product_availability; scope jsonb; result jsonb;
begin
  select * into a from public.product_availability where product_id = p_product;
  if a.product_id is null or a.mode = 'auto' then
    -- For a SKU with no positive stock anywhere and no box to open, deductions
    -- cannot make it available. Keep the usual soon/ETA decorations below.
    if not exists (select 1 from public.stock where product_id = p_product and qty > 0)
      and not exists (select 1 from public.products where id = p_product and pack_of is not null) then
      scope := '{"provinces":[],"served":0,"full":0,"main_net":0}'::jsonb;
    else
      scope := naturecare_private.availability_auto_scope(p_product);
    end if;
    result := case
      when (scope ->> 'served')::int > 0 and (scope ->> 'full')::int = (scope ->> 'served')::int then jsonb_build_object('state', 'available')
      when jsonb_array_length(scope -> 'provinces') > 0 then jsonb_build_object('state', 'provinces', 'provinces', scope -> 'provinces')
      else jsonb_build_object('state', 'out', 'on_request', (scope ->> 'main_net')::bigint > 0) end
      || jsonb_build_object('mode', 'auto');
  else
    result := jsonb_build_object('mode', 'manual', 'state', a.state, 'blocked', a.state in ('out', 'unavailable'),
      'visibility', case when a.state in ('out', 'unavailable') then a.blocked_visibility else 'show' end,
      'label', nullif(btrim(a.label_text), ''),
      'provinces', case when a.state = 'provinces' then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
          'areas', (select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name)
            from public.product_availability_areas x join public.delivery_areas d on d.id = x.area_id
            where x.product_id = p_product and d.province_id = p.id)) order by p.name)
        from public.product_availability_provinces pp join public.delivery_provinces p on p.id = pp.province_id
        where pp.product_id = p_product), '[]'::jsonb) end);
  end if;
  if a.product_id is not null then
    result := result || jsonb_build_object('soon', a.state = 'soon' or a.soon_line,
      'eta_date', a.eta_date, 'eta_source', case when a.eta_date is not null then a.eta_source end);
  end if;
  return jsonb_strip_nulls(result);
end $$;

-- Accumulate offers in order and convert once, instead of copying a growing JSON document for every SKU.
CREATE OR REPLACE FUNCTION public.commerce_catalog_before_options()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out_items jsonb[] := array[]::jsonb[];
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.member_id();
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      b := case when team is null then (o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team,(p ->> 'id')::uuid)) end;
      if b is null then continue; end if;
      mx := naturecare_private.marketer_ceiling(b,(p ->> 'profit_cap')::numeric,(p ->> 'id')::uuid);
      p := p || jsonb_build_object('price', b, 'regular_price', p -> 'price', 'max_profit', mx, 'marketer_points', 0,
        'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o));
    end if;
    out_items := array_append(out_items,p);
  end loop;
  return doc || jsonb_build_object('products', to_jsonb(out_items));
end $function$;

-- Freeze the initial catalogue through the 18 December launch (Damascus).
-- Later releases before this migration runs must still be eligible. Imported
-- drafts are included by the same revision marker as admin_catalogue_launch.
-- No rewrites of publication dates or products. An option inherits its family's rank.
create table naturecare_private.initial_catalogue (
  product_id uuid primary key references public.products(id) on delete cascade
);
alter table naturecare_private.initial_catalogue enable row level security;
revoke all on naturecare_private.initial_catalogue from public, anon, authenticated;
insert into naturecare_private.initial_catalogue(product_id)
select coalesce(p.family_id,p.id) from public.products p
  where p.published_at < timestamptz '2026-12-19 00:00:00+03'
union select m.product_id from naturecare_private.marketer_tier_products m join public.products p on p.id=m.product_id where m.revision=6
union select p.family_id from naturecare_private.marketer_tier_products m join public.products p on p.id=m.product_id
  where m.revision=6 and p.family_id is not null;

alter table public.commerce_settings add column new_count integer not null default 20 check (new_count between 1 and 100);

create or replace function naturecare_private.ranking_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('new_count', coalesce(max(s.new_count), 20), 'new_days', coalesce(max(s.new_days), 30), 'popular_days', coalesce(max(s.popular_days), 30),
  'popular_count', coalesce(max(s.popular_count), 12))
 from public.commerce_settings s where s.id
$$;

create or replace function public.admin_save_catalogue_rankings(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nc integer; nd integer; pd integer; pc integer;
begin
 if not public.is_admin() then raise exception 'غير مسموح: إعداد التصنيفات للإدارة'; end if;
 begin
  nc := (p ->> 'new_count')::integer;
  nd := (p ->> 'new_days')::integer; pd := (p ->> 'popular_days')::integer; pc := (p ->> 'popular_count')::integer;
 exception when others then raise exception 'قيمة غير صالحة في إعداد التصنيفات';
 end;
 if p ? 'new_count' and (nc is null or nc not between 1 and 100) then raise exception 'عدد المنتجات الجديدة بين 1 و100'; end if;
 if nd is null or nd not between 1 and 365 then raise exception 'أيام «وصل حديثاً» بين 1 و365'; end if;
 if pd is null or pd not between 1 and 365 then raise exception 'أيام «الأكثر طلباً» بين 1 و365'; end if;
 if pc is null or pc not between 2 and 50 then raise exception 'عدد منتجات «الأكثر طلباً» بين 2 و50'; end if;
 perform pg_catalog.pg_advisory_xact_lock(61371, 1);
 update public.commerce_settings set new_count = coalesce(nc, new_count), new_days = nd, popular_days = pd, popular_count = pc, updated_at = now() where id;
 if not found then raise exception 'احفظي حدود نسبة المشرفة أولاً'; end if;
 return naturecare_private.ranking_settings();
end $$;

-- One pass over families. Preserve normal catalogue order and do not send
-- publication times to sellers. Ties use the family id, including after reload.
create or replace function naturecare_private.with_rankings(p_products jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as materialized (select naturecare_private.ranking_settings() s),
  ps as materialized (
    select e.p, e.ord, coalesce(pr.family_id, (e.p->>'id')::uuid) fam
    from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p,ord)
    left join public.products pr on pr.id=(e.p->>'id')::uuid
  ), fs as materialized (select fam,min(ord) ord from ps group by fam),
  sales as (
    select coalesce(pr.family_id,pr.id) fam,sum(so.sold) sold
    from naturecare_private.product_sales((select (s->>'popular_days')::int from r)) so
    join public.products pr on pr.id=so.product_id group by 1
  ), ranked as (
    select fs.fam,row_number() over (order by sa.sold desc,fs.ord) rk
    from fs join sales sa on sa.fam=fs.fam
    order by sa.sold desc,fs.ord limit (select (s->>'popular_count')::int from r)
  ), recent as (
    select fs.fam,row_number() over (order by f.published_at desc,fs.fam) rk
    from fs join public.products f on f.id=fs.fam
    left join naturecare_private.initial_catalogue excluded on excluded.product_id=fs.fam
    where excluded.product_id is null and f.published_at > now()-make_interval(days=>(select (s->>'new_days')::int from r))
    order by f.published_at desc,fs.fam limit (select (s->>'new_count')::int from r)
  )
  select coalesce(jsonb_agg(ps.p || jsonb_build_object(
    'popular_rank',ranked.rk,'fresh',recent.rk is not null,'fresh_rank',recent.rk
  ) order by ps.ord),'[]'::jsonb)
  from ps left join ranked using(fam) left join recent using(fam)
$$;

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
        select jsonb_agg(jsonb_build_object('id',p.id) order by p.position)
        from products p join public.products pr on pr.id = p.id
        where pr.active and pr.app_published and pr.archived_at is null
      ))) r
    ), sales as materialized (
      select product_id, sold from naturecare_private.product_sales(30)
    )
    select coalesce(jsonb_agg(p.product || jsonb_build_object(
      'arrival_excluded', excluded.product_id is not null,
      'popular_rank', r.popular_rank, 'fresh', coalesce(r.fresh, false), 'sold_30d', coalesce(s.sold, 0)
    ) order by p.position), '[]'::jsonb)
    from products p
    left join ranked r on r.id = p.id
    left join sales s on s.product_id = p.id
    left join public.products pr on pr.id=p.id
    left join naturecare_private.initial_catalogue excluded on excluded.product_id=coalesce(pr.family_id,p.id)
  ));
end $$;

-- A regular automatic label only depends on the set of warehouses with
-- positive stock when there are no commitments, pack relationships or overrides.
-- Run the real label function once per such set in this snapshot. Everything
-- else uses the SKU itself. Never used to check out, reserve or move stock.
create function naturecare_private.uncommitted_catalogue_stock()
returns table(product_id uuid, label jsonb) language sql stable security definer set search_path = '' as $$
  with exceptions as materialized (
    select a.product_id from public.product_availability a
    union select r.product_id from public.stock_reservations r
    union select c.product_id from public.order_supply_claims c where c.status='open'
    union select i.product_id from public.order_items i join public.orders o on o.id=i.order_id where o.status in ('new','assigned')
    union select p.id from public.products p where p.pack_of is not null
    union select p.pack_of from public.products p where p.pack_of is not null
  ), coverage as materialized (
    select p.id, coalesce(array_agg(s.warehouse_id order by s.warehouse_id)
      filter (where s.warehouse_id is not null),'{}'::uuid[]) warehouses
    from public.products p
    left join public.stock s on s.product_id=p.id and s.qty>0
    where p.archived_at is null and not exists(select 1 from exceptions e where e.product_id=p.id)
    group by p.id
  ), representatives as materialized (
    select warehouses, min(id::text)::uuid id from coverage group by warehouses
  ), labels as materialized (
    select warehouses,naturecare_private.availability_label(id) value from representatives
  )
  select c.id,l.value from coverage c join labels l using (warehouses)
$$;
revoke all on function naturecare_private.uncommitted_catalogue_stock() from public,anon,authenticated;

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

create or replace function public.admin_availability_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_object_agg(p.id, (coalesce(f.label,naturecare_private.availability_label(p.id)))
      || jsonb_build_object('demand',naturecare_private.availability_demand(p.id)))
    from public.products p left join naturecare_private.uncommitted_catalogue_stock() f on f.product_id=p.id
    where p.archived_at is null),'{}'::jsonb);
end $$;

-- Compute relation lists once for the exact team-visible set, and group media once per SKU.
CREATE OR REPLACE FUNCTION public.commerce_catalog_before_club()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then
   perform naturecare_private.supervisor_sale_team();
 else
   select team_id into strict team from public.marketer_memberships where id=member;
 end if;
 return (with visible as materialized (
   select p.*, case when member is null then p.price else naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin)) end team_price
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   left join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
     and (member is null or naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max))),
 links as (
   select r.product_id,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='complement') complements,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='alternative') alternatives
   from public.product_relations r join visible q on q.id=r.related_id
   group by r.product_id
 ), photos as (
   select v.product_id,jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt,'role',v.role,'thumb',v.thumb_url,'gallery',case when v.gallery_cover is not null then coalesce(v.gallery_cover->>'url',v.thumb_url,v.url) end,'width',v.width,'height',v.height)
     order by (v.role='card') desc,v.position,v.id) media
   from public.product_media v join visible q on q.id=v.product_id group by v.product_id
 ), contents as (
   select i.collection_id,jsonb_agg(i.product_id order by i.position) ids
   from public.product_collection_items i join visible q on q.id=i.product_id group by i.collection_id
 )
 select jsonb_build_object('schema',1,'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
   'summary',p.summary,'usage',p.usage,'ingredients',p.ingredients,'warnings',p.warnings,'tags',to_jsonb(p.tags),
   'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
   'price',p.team_price,'profit_cap',p.marketer_profit_cap,'max_profit',naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id),
   'media',coalesce(v.media,'[]'::jsonb),
   'complements',coalesce(l.complements,'[]'::jsonb),
   'alternatives',coalesce(l.alternatives,'[]'::jsonb))
   order by p.name,p.id) from visible p left join photos v on v.product_id=p.id
     left join links l on l.product_id=p.id),'[]'::jsonb),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'kind',c.kind,'cover',c.cover_url,'ends_at',c.ends_at,
   'product_ids',items.ids) order by c.position,c.name)
   from public.product_collections c join contents items on items.collection_id=c.id
   where naturecare_private.collection_status(c)='active'),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',naturecare_private.area_customer_fee(a)) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)));
end $function$;

-- Count distinct owners of a shared URL once, excluding the current product.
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
        'category', (select name from public.product_categories where id = p.category_id),
        'issues', to_jsonb(naturecare_private.product_issues(p)), 'status', naturecare_private.product_status(p),
        'media', coalesce(v.media,'[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
          'reserved', (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id))) x
      from public.products p left join photos v on v.product_id=p.id offset 0) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $function$;

-- Normalize option links in one join. Preserve first occurrence, remove self links
-- and keep only ids already visible to this seller.
CREATE OR REPLACE FUNCTION naturecare_private.with_options(p_doc jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with e as (
    select x.p, x.ord, coalesce(pr.id, (x.p ->> 'id')::uuid) pid, coalesce(pr.family_id, pr.id, (x.p ->> 'id')::uuid) fam, pr.option_value, pr.option_swatch, pr.option_position,
      pr.family_name, pr.option_name,
      case when pr.option_value is not null then (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = pr.id)
        - (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = pr.id) > 0 end available
    from jsonb_array_elements(coalesce(p_doc -> 'products', '[]'::jsonb)) with ordinality x(p, ord)
      left join public.products pr on pr.id = (x.p ->> 'id')::uuid),
  m as materialized (
    select e.*, case when option_value is null then pid
      else first_value(pid) over (partition by fam, option_value is null order by (pid = fam) desc, option_position, ord) end card,
      min(ord) over (partition by fam, option_value is null) card_ord
    from e),
  ids as materialized (select pid::text pid, card from m),
  cards as materialized (
    -- The common non-variant case does not scan options. For a family, keep
    -- its original representative exactly once alongside all visible variants.
    select card_ord ord,pid,p doc from m where option_value is null
    union all
    select card_ord,card,
      (jsonb_agg(p || jsonb_build_object('name',family_name,
         'family',jsonb_build_object('id',fam,'name',family_name,'option_name',option_name)))
        filter (where pid=card) -> 0)
      || jsonb_build_object('options',jsonb_agg(
          p || jsonb_build_object('option_value',option_value,'option_swatch',option_swatch,'available',available)
          order by option_position,option_value))
    from m where option_value is not null group by card_ord,card
  ), collections as materialized (
    select c,k from jsonb_array_elements(coalesce(p_doc -> 'collections', '[]'::jsonb)) with ordinality q(c,k)
  ), refs as (
    select c.ord, c.pid, field.kind, r.v, r.n from cards c
    cross join (values ('complements'),('alternatives')) field(kind)
    cross join lateral jsonb_array_elements_text(coalesce(c.doc -> field.kind,'[]'::jsonb)) with ordinality r(v,n)
    union all
    select c.k,null::uuid,'collection',r.v,r.n from collections c
    cross join lateral jsonb_array_elements_text(coalesce(c.c -> 'product_ids','[]'::jsonb)) with ordinality r(v,n)
  ), mapped as (
    select r.ord,r.kind,i.card,min(r.n) first_seen
    from refs r join ids i on i.pid=r.v where i.card is distinct from r.pid group by r.ord,r.kind,i.card
  ), lists as materialized (
    select ord,
      jsonb_agg(card order by first_seen) filter (where kind='alternatives') alternatives,
      jsonb_agg(card order by first_seen) filter (where kind='complements') complements,
      jsonb_agg(card order by first_seen) filter (where kind='collection') product_ids
    from mapped group by ord
  )
  select p_doc || jsonb_build_object(
    'products', coalesce((select jsonb_agg(c.doc || jsonb_build_object(
      'complements', coalesce(l.complements,'[]'::jsonb),
      'alternatives', coalesce(l.alternatives,'[]'::jsonb)) order by c.ord)
      from cards c left join lists l on l.ord=c.ord), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(c.c || jsonb_build_object(
      'product_ids',coalesce(l.product_ids,'[]'::jsonb)) order by c.k)
      from collections c left join lists l on l.ord=c.k), '[]'::jsonb))
$function$;
