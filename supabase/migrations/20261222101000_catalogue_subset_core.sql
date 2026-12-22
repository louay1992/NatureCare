-- Change-only catalogue sync, stage 3 (spec §5.3, §6.5, §6.7, owner correction §20.4): the seller catalogue chain can
-- run for a subset of families, so that a delta recomputes only the changed families instead of the whole catalogue.
--
-- Three transaction-local settings, read through private helpers. Clients cannot set them: PostgREST exposes no
-- set_config, the same reasoning that already protects naturecare.offer_audience and naturecare.team_view. Only the
-- sync (a later migration) sets them, inside its own call, after running the real gate.
-- - naturecare.catalogue_fams: a uuid[] of families (coalesce(family_id, id)). Unset or empty: the old path, every
--   layer runs exactly as before and every old RPC answers byte for byte as before.
-- - naturecare.catalogue_top: 'on' builds the top-level keys (categories, collections, provinces, areas, rankings,
--   basket and order tiers, daily deals, combos, price guidance, team) in subset mode.
-- - naturecare.catalogue_viewer: '<bind>|<member>|<team>|<kind>', the gate's answer memoised for this transaction. It is
--   read only when <bind> equals catalogue_viewer_bind() (the caller's uid, session and session user), else ignored.
--
-- Subset mode, per layer:
-- - commerce_catalog_before_club reads by primary key only the families asked for, plus the families of their
--   relation targets (and of collection items when the top is built), with the same visibility predicates. It emits the
--   asked families' products and, under `_vis`, the visible SKUs of the other families (id, family, option, order key),
--   so with_options maps relation and collection ids to the same card ids as the full catalogue.
-- - commerce_catalog_before_options drops from `_vis` what the discount drop rule drops (seller_dropped).
-- - with_options builds the id → card map from the cards and `_vis`, then strips `_vis`.
-- - offer_map is asked only for the subset's products (lazy offer_used, by primary key: 20261221120500).
-- - the top-level keys are built only with catalogue_top on.
-- The gates stay: commerce_catalog still checks member_id() and supervisor_storefront_catalog still calls
-- supervisor_sale_team(), so their errors are unchanged.
--
-- New private helpers for the sync: offer_cover_fams (an offer's coverage as families), seller_dropped (the drop rule's
-- ids), catalogue_card_order (the full card order without building cards) and catalogue_gkey (a card's group key).
-- No grant, policy or public signature changes: replaced functions keep their ACL and attributes (create or replace),
-- new functions are revoked from public, anon and authenticated.

-- Every replaced body is the one this migration was written against; a later change to any of them must be merged
-- here by hand rather than silently overwritten.
do $guard$
declare
  want constant jsonb := '{
    "commerce_catalog()": "b1998ba786febca10aba1c9bfa5bbc64",
    "supervisor_storefront_catalog()": "a8f3fbf96665728deb7b48011a904a1a",
    "commerce_catalog_before_club()": "fc7ee715dbc4829915fe6bab1d198350",
    "commerce_catalog_before_rankings()": "b29f4c258c574e69d8361d7aca291d3b",
    "commerce_catalog_before_offers()": "4965494db817c2612e317a280bba605b",
    "commerce_catalog_before_options()": "195319a57a2d63b6759add6fc45e4c28",
    "commerce_catalog_before_basket()": "24123acfa11ea60715e5f0b720e7fdb9",
    "naturecare_private.with_options(jsonb)": "4f50e81d1123522b6797af2791afa7c1",
    "naturecare_private.with_deal_offers(jsonb,text)": "fc9b52ff807e90f813a2fb7bf1a0830a",
    "naturecare_private.seller_catalog()": "ff0e83987431aafcc0a097d9a012afc0",
    "naturecare_private.catalogue_audience()": "805c752ebf1900e47b1290befbde8b60",
    "naturecare_private.with_rankings(jsonb)": "70b853f953c155e37310bc9bcc87a2a8"
  }';
  f text; got text;
begin
  for f in select jsonb_object_keys(want) loop
    select md5(p.prosrc) into got from pg_proc p
      where p.oid = (case when f like '%.%' then f else 'public.' || f end)::regprocedure;
    if got is distinct from want ->> f then
      raise exception 'catalogue subset core: % changed since this migration was written (md5 %)', f, got;
    end if;
  end loop;
end $guard$;

-- The settings.
create function naturecare_private.catalogue_fams() returns uuid[]
language sql stable set search_path = '' as $$
  select nullif(pg_catalog.current_setting('naturecare.catalogue_fams', true), '')::uuid[]
$$;

create function naturecare_private.catalogue_top() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.current_setting('naturecare.catalogue_top', true) = 'on', false)
$$;

-- The top-level keys are built in the old path, or in subset mode with catalogue_top on.
create function naturecare_private.catalogue_with_top() returns boolean
language sql stable set search_path = '' as $$
  select naturecare_private.catalogue_fams() is null or naturecare_private.catalogue_top()
$$;

-- Every SKU of the asked families, by primary key and the family index; null in the old path. A key that is a member of
-- another family (not a family itself) adds nothing: its family must be asked for.
create function naturecare_private.catalogue_subset_ids() returns uuid[]
language sql stable set search_path = '' as $$
  select case when f.fams is not null then coalesce((select pg_catalog.array_agg(s.id) from (
      select p.id from public.products p where p.id = any(f.fams) and p.family_id is null
      union all
      select p.id from public.products p where p.family_id = any(f.fams) and p.family_id is not null) s), '{}'::uuid[]) end
  from (select naturecare_private.catalogue_fams() fams) f
$$;

-- The gate memo.
create function naturecare_private.catalogue_viewer_bind() returns text
language sql stable set search_path = '' as $$
  select pg_catalog.md5(coalesce(auth.uid()::text, '') || '|' || coalesce(auth.jwt() ->> 'session_id', '') || '|' || session_user)
$$;

create function naturecare_private.catalogue_member() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare m text[] := pg_catalog.string_to_array(pg_catalog.current_setting('naturecare.catalogue_viewer', true), '|');
begin
  if pg_catalog.array_length(m, 1) = 4 and m[1] = naturecare_private.catalogue_viewer_bind() then
    return nullif(m[2], '')::uuid;
  end if;
  return naturecare_private.member_id();
end $$;

create function naturecare_private.catalogue_sale_team_id() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare m text[] := pg_catalog.string_to_array(pg_catalog.current_setting('naturecare.catalogue_viewer', true), '|');
begin
  if pg_catalog.array_length(m, 1) = 4 and m[4] = 's' and m[1] = naturecare_private.catalogue_viewer_bind() then
    return nullif(m[3], '')::uuid;
  end if;
  return (naturecare_private.supervisor_sale_team()).id;
end $$;

create or replace function naturecare_private.catalogue_audience() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.team_id from public.marketer_memberships m where m.id = naturecare_private.catalogue_member()),
    '00000000-0000-4000-8000-00000000000b'::uuid)
$$;

-- Layer 1: the base projection. The old path is the previous body; the subset path reads only the candidate families.
create or replace function public.commerce_catalog_before_club()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.catalogue_member(); team uuid;
  top boolean := naturecare_private.catalogue_top(); own uuid[] := naturecare_private.catalogue_subset_ids(); cand uuid[];
begin
 if member is null then
   perform naturecare_private.catalogue_sale_team_id();
 else
   select team_id into strict team from public.marketer_memberships where id=member;
 end if;
 if own is null then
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
 end if;

 -- Subset: the asked SKUs, plus every SKU of the families their relations point at, plus (with the top-level keys) every
 -- SKU of the families of collection items, each read by primary key or the family index.
 select coalesce(pg_catalog.array_agg(distinct x.id), '{}'::uuid[]) into cand from (
   select o.id from pg_catalog.unnest(own) o(id)
   union all
   select q.id from (
     select coalesce(t.family_id, t.id) fam from public.product_relations r join public.products t on t.id = r.related_id
     where r.product_id = any(own)
     union
     select coalesce(t.family_id, t.id) from public.product_collection_items i join public.products t on t.id = i.product_id
     where top) f
   cross join lateral (
     select p.id from public.products p where p.id = f.fam and p.family_id is null
     union all
     select p.id from public.products p where p.family_id = f.fam and p.family_id is not null) q) x;

 return (with visible as materialized (
   select p.*, case when member is null then p.price else naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin)) end team_price,
     p.id = any(own) mine
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   left join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.id = any(cand) and p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
     and (member is null or naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max))),
 links as (
   select r.product_id,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='complement') complements,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='alternative') alternatives
   from public.product_relations r join visible q on q.id=r.related_id
   where r.product_id = any(own)
   group by r.product_id
 ), photos as (
   select v.product_id,jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt,'role',v.role,'thumb',v.thumb_url,'gallery',case when v.gallery_cover is not null then coalesce(v.gallery_cover->>'url',v.thumb_url,v.url) end,'width',v.width,'height',v.height)
     order by (v.role='card') desc,v.position,v.id) media
   from public.product_media v join visible q on q.id=v.product_id and q.mine group by v.product_id
 ), contents as (
   select i.collection_id,jsonb_agg(i.product_id order by i.position) ids
   from public.product_collection_items i join visible q on q.id=i.product_id group by i.collection_id
 )
 select jsonb_build_object('schema',1,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
   'summary',p.summary,'usage',p.usage,'ingredients',p.ingredients,'warnings',p.warnings,'tags',to_jsonb(p.tags),
   'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
   'price',p.team_price,'profit_cap',p.marketer_profit_cap,'max_profit',naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id),
   'media',coalesce(v.media,'[]'::jsonb),
   'complements',coalesce(l.complements,'[]'::jsonb),
   'alternatives',coalesce(l.alternatives,'[]'::jsonb))
   order by p.name,p.id) from visible p left join photos v on v.product_id=p.id
     left join links l on l.product_id=p.id where p.mine),'[]'::jsonb),
 -- The other families' visible SKUs, for the card map only; with_options removes the key.
 '_vis',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'fam',coalesce(p.family_id,p.id),'option_value',p.option_value,
   'option_position',p.option_position,'ordkey',p.k)) from (select q.*, row_number() over (partition by coalesce(q.family_id,q.id) order by q.name,q.id) k
   from visible q where not q.mine) p),'[]'::jsonb))
 || case when top then jsonb_build_object('categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'kind',c.kind,'cover',c.cover_url,'ends_at',c.ends_at,
   'product_ids',items.ids) order by c.position,c.name)
   from public.product_collections c join contents items on items.collection_id=c.id
   where naturecare_private.collection_status(c)='active'),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',naturecare_private.area_customer_fee(a)) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)) else '{}'::jsonb end);
end $$;

-- Layer 2: club campaigns, with the memoised viewer.
create or replace function public.commerce_catalog_before_rankings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_club(); member uuid := naturecare_private.catalogue_member(); team uuid;
begin
  if member is null then
    team := naturecare_private.catalogue_sale_team_id();
  else
    select m.team_id into team from public.marketer_memberships m where m.id = member;
  end if;
  return doc || jsonb_build_object('products', coalesce((
    with camp as materialized (
      select x.product_id, jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'extra_points', c.extra_points,
          'ends_at', c.ends_at) order by c.id) j
      from public.marketer_point_campaigns c cross join lateral (
        select c.product_id where c.product_id is not null
        union
        select i.product_id from public.product_collection_items i where i.collection_id = c.collection_id) x
      where team is not null and c.active and c.starts_at <= now() and c.ends_at > now()
        and (c.team_id is null or c.team_id = team)
      group by x.product_id
    )
    select jsonb_agg(e.p || jsonb_build_object('point_campaigns', coalesce(camp.j, '[]'::jsonb)) order by e.ord)
    from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)
      left join camp on camp.product_id = (e.p ->> 'id')::uuid), '[]'));
end $$;

-- Layer 3: ranks; the top-level rankings key only with the top.
create or replace function public.commerce_catalog_before_offers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_rankings();
begin
 return doc || case when naturecare_private.catalogue_with_top()
     then jsonb_build_object('rankings', naturecare_private.catalogue_rank_settings()) else '{}'::jsonb end
  || jsonb_build_object('products', naturecare_private.with_rankings(doc -> 'products'));
end $$;

-- The ranks of 20261221120000. In subset mode each card's family is read by primary key (the join lets the planner
-- scan and hash every product, which suits only the full catalogue). The settings test is a one-time filter.
create or replace function naturecare_private.with_rankings(p_products jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with k as materialized (
    select * from naturecare_private.catalogue_audience_ranks(naturecare_private.catalogue_audience())
  ),
  ps as materialized (
    select e.p, e.ord, coalesce(pr.family_id, (e.p->>'id')::uuid) fam
    from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p,ord)
    left join public.products pr on pr.id=(e.p->>'id')::uuid
    where naturecare_private.catalogue_fams() is null
    union all
    select e.p, e.ord, coalesce(pr.family_id, (e.p->>'id')::uuid) fam
    from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p,ord)
    left join lateral (select q.family_id from public.products q where q.id=(e.p->>'id')::uuid limit 1) pr on true
    where naturecare_private.catalogue_fams() is not null
  )
  select coalesce(jsonb_agg(ps.p || jsonb_build_object(
    'popular_rank',k.popular_rank,'fresh',k.fresh_rank is not null,'fresh_rank',k.fresh_rank
  ) order by ps.ord),'[]'::jsonb)
  from ps left join k on k.fam = ps.fam
$$;

-- naturecare_private.team_margin(p_team, p_product) for a product whose price the caller already holds (p_price, the
-- product's own price, as offer_map returns it in regular_admin_price): the same answer without reading the product
-- once more for each card.
create function naturecare_private.catalogue_team_margin(p_team uuid, p_product uuid, p_price numeric) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(m.margin, t.default_margin) from public.sales_teams t join public.commerce_settings s on s.id
    left join public.team_product_margins m on m.team_id = t.id and m.product_id = p_product
    where t.id = p_team and naturecare_private.team_price_valid(
      p_price, coalesce(m.margin, t.default_margin), m.pin_blocked, s.supervisor_min, s.supervisor_max)
$$;

-- attach_deal_offers (20261219140000_set_based_offers.sql:104) with the product's price it already reads handed to
-- catalogue_team_margin, so a card with a deal reads its product once, not twice.
create or replace function naturecare_private.attach_deal_offers(p jsonb, p_deal jsonb, p_delivery jsonb, p_team uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select p || case when deal.v is null then '{}'::jsonb else jsonb_build_object('deal_offer', deal.v) end
    || case when p_delivery is null then '{}'::jsonb else jsonb_build_object('delivery_offer', p_delivery) end
  from (select case when p_deal is null or p_team is null then p_deal else (
      select case when offered.price is not null then p_deal || jsonb_build_object('team_price', offered.price) end
      from (select (select naturecare_private.supervisor_unit_price(
          naturecare_private.offer_price('percent', (p_deal ->> 'discount_value')::numeric, product.price),
          naturecare_private.catalogue_team_margin(p_team, product.id, product.price))
        from public.products product where product.id = (p ->> 'id')::uuid) price) offered) end v) deal
$$;

-- Layer 4: discounts and the drop rule, for the subset's products; `_vis` loses what the drop rule drops.
create or replace function public.commerce_catalog_before_options()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; ids uuid[] := naturecare_private.catalogue_subset_ids();
  r jsonb; dropped uuid[];
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.catalogue_member();
  r := doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('customer', ids, array['discount']) o
    ), e as (
      select e.p, e.ord, m.discount o
      from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid
    ), priced as (
      -- team_margin(team, product) inline: the product's price is the offer's regular_admin_price (offer_map reads it
      -- from the same row), so the product is not read once more for each card (re-measure of 21 Dec, doc §21.7).
      select e.*, case when e.o is not null then case when team is null then (e.o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((e.o ->> 'admin_price')::numeric,
          naturecare_private.catalogue_team_margin(team, (e.p ->> 'id')::uuid, (e.o ->> 'regular_admin_price')::numeric)) end end b
      from e
    )
    select jsonb_agg(case when o is null then p else p || jsonb_build_object('price', b, 'regular_price', p -> 'price',
        'max_profit', naturecare_private.marketer_ceiling(b, (p ->> 'profit_cap')::numeric, (p ->> 'id')::uuid),
        'marketer_points', 0, 'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o)) end order by ord)
    from priced where o is null or b is not null), '[]'::jsonb));
  if doc ? '_vis' then
    dropped := array(select d from naturecare_private.seller_dropped(team,
      array(select (y ->> 'id')::uuid from jsonb_array_elements(doc -> '_vis') y)) d);
    r := r || jsonb_build_object('_vis', coalesce((select jsonb_agg(v.x order by v.k)
      from jsonb_array_elements(doc -> '_vis') with ordinality v(x, k) where not ((v.x ->> 'id')::uuid = any(dropped))), '[]'::jsonb));
  end if;
  return r;
end $$;

-- Layer 5: family cards. In subset mode the id → card map also holds `_vis` (the visible SKUs of the families outside
-- the subset), so a relation or a collection item outside the subset maps to the full catalogue's card id; `_vis` is
-- then removed. Each product is read by primary key there (the old join lets the planner scan and hash every product,
-- which suits only the full catalogue). The old path keeps the previous body verbatim, plan included.
create function naturecare_private.with_options_subset(p_doc jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with e as (
    select x.p, x.ord, coalesce(pr.id, (x.p ->> 'id')::uuid) pid, coalesce(pr.family_id, pr.id, (x.p ->> 'id')::uuid) fam, pr.option_value, pr.option_swatch, pr.option_position,
      pr.family_name, pr.option_name,
      case when pr.option_value is not null then (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = pr.id)
        - (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = pr.id) > 0 end available,
      false vis
    from jsonb_array_elements(coalesce(p_doc -> 'products', '[]'::jsonb)) with ordinality x(p, ord)
      left join lateral (select q.* from public.products q where q.id = (x.p ->> 'id')::uuid limit 1) pr on true
    union all
    select null::jsonb, (v ->> 'ordkey')::bigint, (v ->> 'id')::uuid, (v ->> 'fam')::uuid, v ->> 'option_value', null::text,
      (v ->> 'option_position')::integer, null::text, null::text, null::boolean, true
    from jsonb_array_elements(coalesce(p_doc -> '_vis', '[]'::jsonb)) v),
  m as materialized (
    select e.*, case when option_value is null then pid
      else first_value(pid) over (partition by fam, option_value is null order by (pid = fam) desc, option_position, ord) end card,
      min(ord) over (partition by fam, option_value is null) card_ord
    from e),
  ids as materialized (select pid::text pid, card from m),
  cards as materialized (
    -- The common non-variant case does not scan options. For a family, keep
    -- its original representative exactly once alongside all visible variants.
    select card_ord ord,pid,p doc from m where option_value is null and not vis
    union all
    select card_ord,card,
      (jsonb_agg(p || jsonb_build_object('name',family_name,
         'family',jsonb_build_object('id',fam,'name',family_name,'option_name',option_name)))
        filter (where pid=card) -> 0)
      || jsonb_build_object('options',jsonb_agg(
          p || jsonb_build_object('option_value',option_value,'option_swatch',option_swatch,'available',available)
          order by option_position,option_value))
    from m where option_value is not null and not vis group by card_ord,card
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
  select (p_doc - '_vis') || jsonb_build_object(
    'products', coalesce((select jsonb_agg(c.doc || jsonb_build_object(
      'complements', coalesce(l.complements,'[]'::jsonb),
      'alternatives', coalesce(l.alternatives,'[]'::jsonb)) order by c.ord)
      from cards c left join lists l on l.ord=c.ord), '[]'::jsonb))
    || case when p_doc ? 'collections' then jsonb_build_object(
    'collections', coalesce((select jsonb_agg(c.c || jsonb_build_object(
      'product_ids',coalesce(l.product_ids,'[]'::jsonb)) order by c.k)
      from collections c left join lists l on l.ord=c.k), '[]'::jsonb)) else '{}'::jsonb end
$$;

create or replace function naturecare_private.with_options(p_doc jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
begin
  if naturecare_private.catalogue_fams() is not null then return naturecare_private.with_options_subset(p_doc); end if;
  return (with e as (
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
      from collections c left join lists l on l.ord=c.k), '[]'::jsonb)));
end $fn$;

-- Layer 6: gifts and deals, for the subset's products.
create or replace function public.commerce_catalog_before_basket()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_free_pieces();
begin
  return doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.free f from naturecare_private.offer_map('customer', naturecare_private.catalogue_subset_ids(), array['free']) o
    )
    select jsonb_agg(case when m.f is null then e.p else e.p || jsonb_build_object('free_offer',
        (m.f - 'remaining') || jsonb_build_object('remaining', m.f -> 'remaining')) end
      || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options', (
        select coalesce(jsonb_agg(case when m2.f is null then y.o else y.o || jsonb_build_object('free_offer',
            (m2.f - 'remaining') || jsonb_build_object('remaining', m2.f -> 'remaining')) end order by y.k), '[]'::jsonb)
        from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k) left join m m2 on m2.product_id = (y.o ->> 'id')::uuid))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
      left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb));
end $$;

create or replace function naturecare_private.with_deal_offers(p_doc jsonb, p_channel text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare team uuid;
begin
  if jsonb_typeof(p_doc -> 'products') is distinct from 'array' then return p_doc; end if;
  select m.team_id into team from public.marketer_memberships m where m.id = naturecare_private.catalogue_member();
  return p_doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.multibuy, o.delivery
      from naturecare_private.offer_map(p_channel, naturecare_private.catalogue_subset_ids(), array['multibuy', 'delivery']) o
    )
    select jsonb_agg(naturecare_private.attach_deal_offers(e.p, m.multibuy, m.delivery, team)
      || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options', (
        select coalesce(jsonb_agg(naturecare_private.attach_deal_offers(y.o, m2.multibuy, m2.delivery, team) order by y.k), '[]'::jsonb)
        from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k) left join m m2 on m2.product_id = (y.o ->> 'id')::uuid))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
      left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb));
end $$;

-- Layer 7: the top-level lists only with the top.
create or replace function naturecare_private.seller_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(public.commerce_catalog_before_basket(), 'customer')
    || case when naturecare_private.catalogue_with_top() then jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'),
    'combos', naturecare_private.combo_list((select m.team_id from public.marketer_memberships m where m.id = naturecare_private.catalogue_member())))
    else '{}'::jsonb end
$$;

create or replace function public.commerce_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
  return naturecare_private.seller_catalog() || case when naturecare_private.catalogue_with_top()
    then jsonb_build_object('price_guidance',naturecare_private.price_guidance()) else '{}'::jsonb end;
end $$;

create or replace function public.supervisor_storefront_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return naturecare_private.seller_catalog() || case when naturecare_private.catalogue_with_top()
    then jsonb_build_object('price_guidance',naturecare_private.price_guidance()) || jsonb_build_object('team_id', t.id, 'team', t.name)
    else '{}'::jsonb end;
end $$;

-- An offer's coverage as families: offer_covers_before_customer_app, family by family (all, the category's products,
-- the listed products' families, the collection items' families).
create function naturecare_private.offer_cover_fams(p public.product_offers) returns setof uuid
language sql stable set search_path = '' as $$
  select coalesce(x.family_id, x.id) from public.products x where p.scope = 'all'
  union
  select coalesce(x.family_id, x.id) from public.products x where p.scope = 'category' and x.category_id = p.category_id
  union
  select coalesce(x.family_id, x.id) from public.products x where p.scope = 'products' and x.id = any(p.product_ids)
  union
  select coalesce(x.family_id, x.id) from public.product_collection_items c join public.products x on x.id = c.product_id
  where p.scope = 'collection' and c.collection_id = p.collection_id
$$;

-- The ids among p_ids that commerce_catalog_before_options drops for a viewer of p_team (null: a supervisor): a
-- discount whose team price (or admin price) is null.
create function naturecare_private.seller_dropped(p_team uuid, p_ids uuid[]) returns setof uuid
language sql stable set search_path = '' as $$
  select o.product_id from naturecare_private.offer_map('customer', p_ids, array['discount']) o
  where o.discount is not null and case when p_team is null then (o.discount ->> 'admin_price')::numeric
    else naturecare_private.supervisor_unit_price((o.discount ->> 'admin_price')::numeric,
      naturecare_private.catalogue_team_margin(p_team, o.product_id, (o.discount ->> 'regular_admin_price')::numeric)) end is null
$$;

-- The full card order of a viewer's catalogue (p_team null: a supervisor), without building cards: the same visible
-- filter, drop rule, card representative and card position as commerce_catalog_before_club, _before_options and
-- with_options. Cards of one family that share a position (two option-less members) keep their (name, id) order.
create function naturecare_private.catalogue_card_order(p_team uuid) returns table(pos integer, gkey text, card uuid)
language sql stable set search_path = '' as $$
  with visible as materialized (
    select p.id, p.name, coalesce(p.family_id, p.id) fam, p.option_value, p.option_position
    from public.products p join public.product_categories c on c.id = p.category_id and c.active
      left join public.sales_teams t on t.id = p_team join public.commerce_settings s on s.id
      left join public.team_product_margins m on m.team_id = p_team and m.product_id = p.id
    where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
      and (p_team is null or naturecare_private.team_price_valid(p.price, coalesce(m.margin, t.default_margin), m.pin_blocked,
        s.supervisor_min, s.supervisor_max))
  ), dropped as materialized (
    select d.id from naturecare_private.seller_dropped(p_team, (select array_agg(v.id) from visible v)) d(id)
  ), kept as materialized (
    select v.*, row_number() over (order by v.name, v.id) ord from visible v where not exists (select 1 from dropped d where d.id = v.id)
  ), m as (
    select k.*, case when k.option_value is null then k.id
        else first_value(k.id) over (partition by k.fam, k.option_value is null order by (k.id = k.fam) desc, k.option_position, k.ord) end card,
      min(k.ord) over (partition by k.fam, k.option_value is null) card_ord
    from kept k
  ), cards as (
    select distinct on (m.card) m.card, m.card_ord, m.ord, case when m.option_value is null then 's:' || m.card else 'f:' || m.fam end gkey
    from m order by m.card, m.ord
  )
  select (row_number() over (order by c.card_ord, c.ord))::integer, c.gkey, c.card from cards c order by 1
$$;

-- A card's group key: 'f:<family>' for a family card (it has options), 's:<id>' for a card without one.
create function naturecare_private.catalogue_gkey(card jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when card ? 'family' then 'f:' || (card -> 'family' ->> 'id') else 's:' || (card ->> 'id') end
$$;

revoke all on function naturecare_private.catalogue_fams(), naturecare_private.catalogue_top(),
  naturecare_private.catalogue_with_top(), naturecare_private.catalogue_subset_ids(), naturecare_private.catalogue_viewer_bind(),
  naturecare_private.catalogue_member(), naturecare_private.catalogue_sale_team_id(),
  naturecare_private.offer_cover_fams(public.product_offers), naturecare_private.seller_dropped(uuid, uuid[]),
  naturecare_private.catalogue_team_margin(uuid, uuid, numeric),
  naturecare_private.catalogue_card_order(uuid), naturecare_private.catalogue_gkey(jsonb),
  naturecare_private.with_options_subset(jsonb)
  from public, anon, authenticated;
