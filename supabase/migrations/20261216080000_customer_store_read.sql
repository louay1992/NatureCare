-- The customer's store (docs/customer-app-plan.ar.md, phase 2): a guest who opens a seller's link
-- (https://shop.nature-care.net/s/<code>) reads her published showcase, without an account. customer_store(code) returns:
--   {status: not_found}               no such store, a malformed code, or a showcase never published
--   {status: closed}                  the seller can no longer sell (membership, team or account no longer active)
--   {status: paused, store}           she stopped her showcase; only its code and name
--   {status: open, store, ...}        her published arrangement, products and offers
-- Only what customers see is returned, by name: the identity she published, her visible products and options at the
-- price customers pay (her catalogue price today, with its current discount, and the profit frozen by her last
-- publish), and her offers that hold now. Never a cost, profit, ceiling, points, draft, phone or account.
--
-- Prices come from her own catalogue (naturecare_private.storefront_catalog) read as her, inside this call only. The
-- seller behind the read is named in naturecare_private.store_views under the transaction's own id: no client can
-- write that table, a transaction cannot borrow another's id, and the row is removed before the call returns (and with
-- the transaction if it fails). member_id() and supervisor_storefront_user() honour it, before anything else.

-- 1. The seller a guest read is about, for this transaction only.
create table naturecare_private.store_views (
  xact xid8 primary key,
  member uuid references public.marketer_memberships(id) on delete cascade,
  supervisor uuid,
  check (num_nonnulls(member, supervisor) = 1)
);
alter table naturecare_private.store_views enable row level security;
revoke all on naturecare_private.store_views from public, anon, authenticated;

create or replace function naturecare_private.member_id() returns uuid language sql stable security definer set search_path='' as $$
 select coalesce(
  (select m.id from naturecare_private.store_views v join public.marketer_memberships m on m.id = v.member
     join public.sales_teams t on t.id = m.team_id and t.active join public.marketers mk on mk.id = m.marketer_id and mk.active
   where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and m.status = 'approved'
     and public.subscription_is_current() and public.owner_runtime_available()),
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id and t.active
     join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.id=nullif(pg_catalog.current_setting('naturecare.team_view',true),'')::uuid and m.status='approved'
     and t.supervisor_auth_id=naturecare_private.sales_actor()
     and public.subscription_is_current() and public.owner_runtime_available()),
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.auth_user_id=naturecare_private.sales_actor() and m.status='approved' and t.active
   and public.subscription_is_current() and public.owner_runtime_available()))
$$;

create or replace function naturecare_private.supervisor_storefront_user() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select v.supervisor from naturecare_private.store_views v
      where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and naturecare_private.supervisor_storefront_enabled(v.supervisor)),
    (select me from (select naturecare_private.sales_actor() me) s where naturecare_private.supervisor_storefront_enabled(me)))
$$;

-- 2. Who sells through a store now: her approved membership, or a supervisor whose storefront is on.
create function naturecare_private.store_seller(p_auth uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select pg_catalog.jsonb_build_object('member', m.id) from public.marketer_memberships m
       join public.sales_teams t on t.id = m.team_id and t.active join public.marketers mk on mk.id = m.marketer_id and mk.active
     where m.auth_user_id = p_auth and m.status = 'approved' and public.subscription_is_current() and public.owner_runtime_available()
     limit 1),
    (select pg_catalog.jsonb_build_object('supervisor', p_auth) where naturecare_private.supervisor_storefront_enabled(p_auth)))
$$;

-- 3. A product as a guest sees it: its public description and its visible options at the price customers pay.
create function naturecare_private.store_card(p_card jsonb, p_line jsonb, p_hidden_offers jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with skus as (
    select o, n from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_card -> 'options') = 'array'
      and pg_catalog.jsonb_array_length(p_card -> 'options') > 0 then p_card -> 'options' else pg_catalog.jsonb_build_array(p_card) end)
      with ordinality x(o, n)),
  live as (
    select s.o, s.n, (l ->> 'live_price')::numeric price from skus s
    join pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(p_line -> 'skus') > 0 then p_line -> 'skus'
      else pg_catalog.jsonb_build_array(p_line) end) l on l ->> 'id' = s.o ->> 'id'
    where (l ->> 'live')::boolean and (l ->> 'live_price') is not null),
  offer as (
    select case when pg_catalog.jsonb_typeof(p_card -> 'offer') = 'object'
      and not coalesce(p_hidden_offers, '[]'::jsonb) @> pg_catalog.jsonb_build_array(p_card -> 'offer' -> 'id') then p_card -> 'offer' end v)
  select pg_catalog.jsonb_build_object('id', p_card -> 'id', 'name', coalesce(p_card -> 'family' -> 'name', p_card -> 'name'),
    'category_id', p_card -> 'category_id', 'unit', p_card -> 'unit', 'media', coalesce(p_card -> 'media', '[]'::jsonb),
    'summary', p_card -> 'summary', 'description', p_card -> 'description', 'usage', p_card -> 'usage',
    'ingredients', p_card -> 'ingredients', 'warnings', p_card -> 'warnings', 'tags', coalesce(p_card -> 'tags', '[]'::jsonb),
    'fresh', p_card -> 'fresh', 'popular_rank', p_card -> 'popular_rank', 'max_order_qty', p_card -> 'max_order_qty',
    'option_name', p_card -> 'family' -> 'option_name',
    'price', (select min(price) from live),
    'regular_price', case when (select v from offer) is not null then p_card -> 'regular_price' end,
    'available', (select bool_or(coalesce((o ->> 'available')::boolean, true)) from live),
    'offer', (select case when v is null then null else pg_catalog.jsonb_build_object('id', v -> 'id', 'title', v -> 'title',
        'discount_type', v -> 'discount_type', 'discount_value', v -> 'discount_value', 'ends_at', v -> 'ends_at') end from offer),
    'options', case when pg_catalog.jsonb_typeof(p_card -> 'options') = 'array' and pg_catalog.jsonb_array_length(p_card -> 'options') > 0
      then (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o -> 'id',
          'value', coalesce(o -> 'option_value', o -> 'name'), 'swatch', o -> 'option_swatch', 'price', price,
          'available', coalesce((o ->> 'available')::boolean, true), 'media', coalesce(o -> 'media', '[]'::jsonb)) order by n), '[]'::jsonb)
        from live)
      else '[]'::jsonb end)
$$;

-- 4. The guest read.
create function public.customer_store(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.seller_stores; sc public.seller_showcases; seller jsonb; catalog jsonb; lines jsonb; hidden jsonb;
  products jsonb; ids jsonb; arrangement jsonb; offers jsonb; checks jsonb; hidden_offers jsonb;
  not_found constant jsonb := '{"status":"not_found"}';
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then return not_found; end if;
  select * into s from public.seller_stores where code = p_code;
  if s.id is null or s.published_revision = 0 then return not_found; end if;
  select * into sc from public.seller_showcases where store_id = s.id;
  if sc.store_id is null or sc.published is null then return not_found; end if;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return '{"status":"closed"}'; end if;
  if s.status = 'paused' then
    return pg_catalog.jsonb_build_object('status', 'paused', 'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name));
  end if;
  if s.status <> 'active' then return not_found; end if;

  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), (seller ->> 'member')::uuid, (seller ->> 'supervisor')::uuid);
  catalog := naturecare_private.storefront_catalog();
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();

  arrangement := sc.published;
  hidden := coalesce(arrangement -> 'hidden', '[]'::jsonb);
  hidden_offers := coalesce(arrangement -> 'hidden_offers', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(catalog, sc.prices, sc.prices, hidden, hidden, true);
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.store_card(card, l, hidden_offers) order by n), '[]'::jsonb)
    into products
  from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'products', '[]'::jsonb)) with ordinality x(card, n)
  join pg_catalog.jsonb_array_elements(lines) l on l ->> 'id' = card ->> 'id'
  where (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(p -> 'id'), '[]'::jsonb) into ids from pg_catalog.jsonb_array_elements(products) p;

  -- Her offers that hold now on what customers see: the offer itself, never what it leaves her.
  checks := naturecare_private.showcase_offer_checks(arrangement -> 'offers', lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind',
      'product_id', o -> 'product_id', 'discount_type', o -> 'discount_type', 'discount_value', o -> 'discount_value',
      'buy_qty', o -> 'buy_qty', 'gift_product_id', o -> 'gift_product_id', 'gift_qty', o -> 'gift_qty', 'ends_at', o -> 'ends_at',
      'offer_price', c -> 'offer_price', 'pieces', c -> 'pieces')) order by n), '[]'::jsonb) into offers
  from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'offers', '[]'::jsonb)) with ordinality x(o, n)
  join pg_catalog.jsonb_array_elements(checks) c on c ->> 'id' = o ->> 'id'
  where c ->> 'status' in ('ok', 'needs_order_profit') and ids @> pg_catalog.jsonb_build_array(o -> 'product_id')
    and (o ->> 'gift_product_id' is null or ids @> pg_catalog.jsonb_build_array(o -> 'gift_product_id'));

  return pg_catalog.jsonb_build_object('status', 'open',
    'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path,
      'revision', s.published_revision, 'published_at', s.published_at),
    'sections', coalesce(arrangement -> 'sections', '[]'::jsonb),
    'pins', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p -> 'id', 'note', p -> 'note') order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'pins', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p -> 'id')), '[]'::jsonb),
    'picks', coalesce((select pg_catalog.jsonb_agg(p order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'picks', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p)), '[]'::jsonb),
    'collections', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', col -> 'id', 'name', col -> 'name',
        'product_ids', visible) order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'collections', '[]'::jsonb)) with ordinality x(col, n)
      cross join lateral (select pg_catalog.jsonb_agg(p order by k) visible
        from pg_catalog.jsonb_array_elements(col -> 'product_ids') with ordinality y(p, k) where ids @> pg_catalog.jsonb_build_array(p)) v
      where visible is not null), '[]'::jsonb),
    'routines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r -> 'id', 'name', r -> 'name',
        'note', r -> 'note', 'steps', steps) order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'routines', '[]'::jsonb)) with ordinality x(r, n)
      cross join lateral (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', st -> 'product_id', 'label', st -> 'label')
          order by k) steps
        from pg_catalog.jsonb_array_elements(r -> 'steps') with ordinality y(st, k)
        where ids @> pg_catalog.jsonb_build_array(st -> 'product_id')) v
      where pg_catalog.jsonb_array_length(coalesce(steps, '[]'::jsonb)) >= 2), '[]'::jsonb),
    'category_order', coalesce(arrangement -> 'category_order', '[]'::jsonb),
    'categories', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'name', c -> 'name',
        'image_url', c -> 'image_url') order by (c ->> 'position')::integer nulls last, c ->> 'name')
      from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'categories', '[]'::jsonb)) c
      where exists (select 1 from pg_catalog.jsonb_array_elements(products) p where p -> 'category_id' = c -> 'id')), '[]'::jsonb),
    'products', products,
    'offers', offers);
end $$;

-- 5. Her published photos, for a guest of an open store: only the two paths her store publishes now.
create function public.store_photo_visible(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seller_stores s
    where s.status = 'active' and s.published_revision > 0 and p_name in (s.photo_path, s.cover_path)
      and naturecare_private.store_seller(s.seller_auth_id) is not null)
$$;

do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $policy$create policy store_pictures_guest_read on storage.objects for select to anon, authenticated
      using (bucket_id = 'showcase-photos' and (select public.store_photo_visible(name)))$policy$;
  end if;
end $$;

revoke all on function naturecare_private.store_seller(uuid), naturecare_private.store_card(jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.customer_store(text), public.store_photo_visible(text) from public;
grant execute on function public.customer_store(text), public.store_photo_visible(text) to anon, authenticated;
