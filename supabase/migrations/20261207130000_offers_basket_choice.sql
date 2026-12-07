-- Louay, 2026-12-07 (docs/offers-free-pieces.ar.md): the basket gift is her choice.
-- The owner's rules:
--  * a basket tier lists one gift or several (up to 12), in the order the administration sets;
--  * once the counted lines reach a tier the order offers the gifts of every tier it reaches («قيمة السلة مؤهلة للحصول على
--    هدية مجانية مميزة»), each gift from the highest tier that lists it; she picks one, or none;
--  * only the gift she picks joins the order, at price zero, and binds the counted lines to the tier it came from; without
--    a pick there is no gift, and the counted lines stay normal lines (in a personal order the balance tiers then apply);
--  * the pick travels with the items of every channel as an item {"basket_gift": "<product id>"}; a gift no reached tier
--    offers is dropped and the quote says so (basket.dropped), never an error, since the order is still valid.
begin;
set local lock_timeout = '5s';

-- 1) The gifts of a tier -----------------------------------------------------------------------------------------------
-- product_offers.gift_product_id stays the first gift (the constraint on the basket kind and older readers keep it).
create table public.product_offer_gifts (
  offer_id uuid not null references public.product_offers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  position integer not null check (position between 0 and 11),
  primary key (offer_id, product_id)
);
create index product_offer_gifts_product on public.product_offer_gifts (product_id);
alter table public.product_offer_gifts enable row level security;
revoke all on public.product_offer_gifts from public, anon, authenticated;
create policy subscription_required on public.product_offer_gifts as restrictive for all to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.product_offer_gifts as restrictive for all to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));
create trigger commerce_audit after insert or update or delete on public.product_offer_gifts
  for each row execute function naturecare_private.audit_commerce_change();

insert into public.product_offer_gifts (offer_id, product_id, position)
select id, gift_product_id, 0 from public.product_offers where kind = 'basket' and gift_product_id is not null;

-- The gifts of an offer in order. An offer saved before its rows existed falls back on its single gift.
create function naturecare_private.basket_gift_list(p_offer uuid, p_first uuid)
returns table (product_id uuid, pos integer)
language sql stable security definer set search_path = '' as $$
  select k.product_id, k.position from public.product_offer_gifts k where k.offer_id = p_offer
  union all
  select p_first, 0 where p_first is not null and not exists(select 1 from public.product_offer_gifts k where k.offer_id = p_offer)
$$;

-- The gifts an administration form names: gift_product_ids (one to 12, each once, in order) or the older gift_product_id.
create function naturecare_private.basket_gift_ids(p jsonb) returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[];
begin
  begin
    if jsonb_typeof(p -> 'gift_product_ids') = 'array' then
      select coalesce(array_agg(x.id order by x.n), '{}') into ids from (
        select (e #>> '{}')::uuid id, min(n) n from jsonb_array_elements(p -> 'gift_product_ids') with ordinality y(e, n) group by 1) x;
    else
      ids := array_remove(array[nullif(p ->> 'gift_product_id', '')::uuid], null);
    end if;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if cardinality(ids) > 12 then raise exception 'اختر من هدية إلى 12 هدية لكل حد'; end if;
  if cardinality(ids) = 0 or exists(select 1 from unnest(ids) i
      where not exists(select 1 from public.products g where g.id = i and g.active and g.archived_at is null)) then
    raise exception 'اختر منتج الهدية من المنتجات المتاحة';
  end if;
  return ids;
end $$;

create function naturecare_private.basket_gifts_save(f public.product_offers, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.product_offer_gifts where offer_id = f.id;
  if f.kind = 'basket' then
    insert into public.product_offer_gifts (offer_id, product_id, position)
    select f.id, x.i, x.n::int - 1 from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n);
  end if;
end $$;

-- 2) The administration's tools ------------------------------------------------------------------------------------------
create or replace function naturecare_private.offer_parse(p jsonb, p_id uuid default null) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; total numeric; got numeric; ids uuid[];
begin
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', '') <> 'basket' then
    return naturecare_private.offer_parse_before_basket(p, p_id);
  end if;
  f := naturecare_private.offer_parse_before_basket((p - 'max_per_order')
    || '{"kind":"discount","scope":"all","discount_type":"percent","discount_value":1}'::jsonb, p_id);
  begin
    total := (p ->> 'min_total')::numeric; got := (p ->> 'get_qty')::numeric;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if total is null or total <= 0 or total > 1000000000 or total <> round(total, 2) then
    raise exception 'حد قيمة السلة مبلغ موجب بأسعار اللوحة';
  end if;
  if got is null or got <> trunc(got) or got not between 1 and 100 then raise exception 'عدد قطع الهدية من 1 إلى 100'; end if;
  ids := naturecare_private.basket_gift_ids(p);
  f.kind := 'basket'; f.discount_type := null; f.discount_value := null; f.buy_qty := null; f.max_per_order := null;
  f.get_qty := got; f.gift_product_id := ids[1]; f.min_total := total;
  return f;
end $$;

create function naturecare_private.choice_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'basket choice: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'basket choice: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

select naturecare_private.choice_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$  return naturecare_private.offer_json(f);$x$,
$x$  perform naturecare_private.basket_gifts_save(f, p);
  return naturecare_private.offer_json(f);$x$);
select naturecare_private.choice_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$    returning * into copy;$x$,
$x$    returning * into copy;
    insert into public.product_offer_gifts (offer_id, product_id, position)
    select copy.id, k.product_id, k.position from public.product_offer_gifts k where k.offer_id = f.id;$x$);

-- An offer as the console reads it: a basket tier lists its gifts in order, each with its console price.
create or replace function naturecare_private.offer_json(f public.product_offers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f), 'usage', naturecare_private.offer_usage(f.id),
    'used', exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price) order by p.name, p.id)
      from public.products p where p.id = any(f.product_ids)), '[]'::jsonb),
    'gift', (select jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price) from public.products g where g.id = f.gift_product_id),
    'gifts', case when f.kind = 'basket' then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price)
        order by k.pos, k.product_id)
      from naturecare_private.basket_gift_list(f.id, f.gift_product_id) k join public.products g on g.id = k.product_id), '[]'::jsonb)
      else '[]'::jsonb end)
$$;

-- What a basket tier costs before it is saved, counted on its dearest gift (the worst case): the console value and the
-- cost of its pieces, each as a share of the threshold; every gift with its own value and cost; the other tiers, each with
-- its first gift and how many gifts it offers.
create or replace function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; gifts jsonb; top public.products;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', '') <> 'basket' then
    return public.admin_offer_preview_before_basket(p);
  end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'value', f.get_qty * g.price, 'cost', f.get_qty * g.cost) order by x.n)
    into gifts from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n) join public.products g on g.id = x.i;
  select g.* into top from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n) join public.products g on g.id = x.i
    order by g.price desc, g.cost desc, x.n limit 1;
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', '[]'::jsonb, 'basket', jsonb_build_object(
    'min_total', f.min_total, 'get_qty', f.get_qty,
    'gift', jsonb_build_object('id', top.id, 'name', top.name, 'price', top.price, 'cost', top.cost),
    'gifts', gifts,
    'gift_value', (select max((e ->> 'value')::numeric) from jsonb_array_elements(gifts) e),
    'gift_cost', (select max((e ->> 'cost')::numeric) from jsonb_array_elements(gifts) e),
    'value_rate', round((select max((e ->> 'value')::numeric) from jsonb_array_elements(gifts) e) * 100 / f.min_total, 2),
    'cost_rate', round((select max((e ->> 'cost')::numeric) from jsonb_array_elements(gifts) e) * 100 / f.min_total, 2),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'status', naturecare_private.offer_status(o),
        'min_total', o.min_total, 'get_qty', o.get_qty, 'gift_name', x.name,
        'gift_count', (select count(*) from naturecare_private.basket_gift_list(o.id, o.gift_product_id))) order by o.min_total, o.position, o.created_at)
      from public.product_offers o join public.products x on x.id = o.gift_product_id
      where o.kind = 'basket' and o.id <> f.id and naturecare_private.offer_status(o) in ('active', 'scheduled')), '[]'::jsonb)));
end $$;

-- 3) The engine ------------------------------------------------------------------------------------------------------
-- The live tiers keep their first gift (gift_product_id, gift_name, gift_image) and list every gift on sale. A tier with
-- no gift on sale leaves the ladder.
create or replace function naturecare_private.basket_tiers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.e order by x.min_total, x.position, x.created_at, x.id), '[]'::jsonb) from (
    select f.min_total, f.position, f.created_at, f.id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
      'description', f.description, 'min_total', f.min_total, 'get_qty', least(f.get_qty, coalesce(f.total_limit - u.used, f.get_qty)),
      'gift_product_id', gl.gifts -> 0 -> 'product_id', 'gift_name', gl.gifts -> 0 -> 'name', 'gift_image', gl.gifts -> 0 -> 'image',
      'gifts', gl.gifts, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
      'remaining', case when f.total_limit is not null then f.total_limit - u.used end) e
    from public.product_offers f
      cross join lateral (select jsonb_agg(jsonb_build_object('product_id', g.id, 'name', g.name,
          'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = g.id and v.kind = 'image'
            order by (v.role = 'card') desc, v.position, v.id limit 1)) order by k.pos, k.product_id) gifts
        from naturecare_private.basket_gift_list(f.id, f.gift_product_id) k
          join public.products g on g.id = k.product_id and g.active and g.archived_at is null) gl
      cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
    where f.kind = 'basket' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and gl.gifts is not null and (f.total_limit is null or u.used < f.total_limit)) x
$$;

-- Where a basket stands, and now the gifts it may pick: those of every tier it reaches, each from the highest tier that
-- lists it, the highest tier first.
create or replace function naturecare_private.basket_progress(p_total numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  with v as (
    select jsonb_build_object('id', e -> 'id', 'title', e -> 'title', 'min_total', e -> 'min_total', 'get_qty', e -> 'get_qty',
      'gift_product_id', e -> 'gift_product_id', 'gift_name', e -> 'gift_name') t, e -> 'gifts' gifts, (e ->> 'min_total')::numeric m, n
    from jsonb_array_elements(naturecare_private.basket_tiers()) with ordinality x(e, n)),
  g as (
    select distinct on (gi ->> 'product_id') jsonb_build_object('tier_id', v.t -> 'id', 'title', v.t -> 'title',
      'min_total', v.t -> 'min_total', 'get_qty', v.t -> 'get_qty', 'product_id', gi -> 'product_id', 'name', gi -> 'name',
      'image', gi -> 'image') e, v.m, v.n, k
    from v cross join lateral jsonb_array_elements(v.gifts) with ordinality y(gi, k)
    where v.m <= p_total
    order by gi ->> 'product_id', v.m desc, v.n, k)
  select case when exists(select 1 from v) then jsonb_build_object('counted_total', p_total,
    'reached', (select t from v where m <= p_total order by m desc, n limit 1),
    'next', (select t || jsonb_build_object('missing', m - p_total) from v where m > p_total order by n limit 1),
    'gifts', coalesce((select jsonb_agg(e order by m desc, n, k) from g), '[]'::jsonb)) end
$$;

-- The pick inside the items: the first {"basket_gift": "<product id>"} item; the items without it.
create function naturecare_private.basket_choice(p_items jsonb) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v text;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then return null; end if;
  select e ->> 'basket_gift' into v from jsonb_array_elements(p_items) with ordinality x(e, n)
  where jsonb_typeof(e) = 'object' and (e -> 'basket_gift') is not null order by n limit 1;
  return nullif(v, '')::uuid;
exception when invalid_text_representation then raise exception 'هدية السلة غير صالحة';
end $$;

create function naturecare_private.basket_strip(p_items jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_items) = 'array' then coalesce((select jsonb_agg(e order by n)
    from jsonb_array_elements(p_items) with ordinality x(e, n)
    where not (jsonb_typeof(e) = 'object' and (e -> 'basket_gift') is not null)), '[]'::jsonb) else p_items end
$$;

-- The tier a pick binds the order to, shaped for basket_stamp(): the tier of the picked gift with that gift. Null when no
-- reached tier offers it.
create function naturecare_private.basket_pick(p_progress jsonb, p_choice uuid) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', g -> 'tier_id', 'title', g -> 'title', 'min_total', g -> 'min_total', 'get_qty', g -> 'get_qty',
      'gift_product_id', g -> 'product_id', 'gift_name', g -> 'name')
  from jsonb_array_elements(case when jsonb_typeof(p_progress -> 'gifts') = 'array' then p_progress -> 'gifts' else '[]'::jsonb end) g
  where p_choice is not null and g ->> 'product_id' = p_choice::text
  limit 1
$$;

-- The basket on a quote of any channel. The counted lines are stamped and the gift follows them only when she picked a gift
-- a reached tier offers; `basket` also says which gift was picked (chosen) and whether a pick was dropped.
drop function naturecare_private.basket_apply(jsonb, boolean);
create function naturecare_private.basket_apply(q jsonb, p_personal boolean default false, p_choice uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare total numeric; prog jsonb; pick jsonb; lines jsonb := '[]'; ln jsonb; g public.products; first jsonb := q -> 'items' -> 0;
begin
  if jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  select coalesce(sum(p.price * (e ->> 'qty')::numeric), 0) into total
  from jsonb_array_elements(q -> 'items') e join public.products p on p.id = (e ->> 'product_id')::uuid
  where jsonb_typeof(e -> 'offer') is distinct from 'object';
  prog := naturecare_private.basket_progress(total);
  if prog is null then return q; end if;
  pick := naturecare_private.basket_pick(prog, p_choice);
  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null);
  if pick is null then return q || jsonb_build_object('basket', prog); end if;
  select * into g from public.products where id = (pick ->> 'gift_product_id')::uuid;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    if jsonb_typeof(ln -> 'offer') is distinct from 'object' then
      ln := ln || jsonb_build_object('offer', naturecare_private.basket_stamp(pick, 'basket',
        (select p.price from public.products p where p.id = (ln ->> 'product_id')::uuid), (ln ->> 'unit_price')::numeric));
    end if;
    lines := lines || jsonb_build_array(ln);
  end loop;
  lines := lines || jsonb_build_array(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', (pick ->> 'get_qty')::int,
      'unit_price', 0, 'admin_price', 0, 'cost', g.cost, 'offer', naturecare_private.basket_stamp(pick, 'free', g.price, 0))
    || case when p_personal then jsonb_build_object('shares', '[]'::jsonb) else jsonb_build_object('profit', 0, 'price', 0,
      'supervisor_margin', 0, 'profit_cap', 0, 'team_id', first -> 'team_id', 'supervisor_auth_id', first -> 'supervisor_auth_id') end);
  return q || jsonb_build_object('items', lines, 'basket', prog);
end $$;

-- 4) The channels: each quote reads the pick and quotes the items without it --------------------------------------------
create or replace function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.quote_order_before_basket(p_member, p_province, p_area, naturecare_private.basket_strip(p_items));
begin
  if jsonb_typeof(p_items) is distinct from 'array' or exists(select 1 from jsonb_array_elements(p_items) e
      where jsonb_typeof(e) = 'object' and e -> 'free_offer' = 'false'::jsonb) then
    return q;
  end if;
  return naturecare_private.basket_apply(q, false, naturecare_private.basket_choice(p_items));
end $$;

create or replace function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.basket_apply(
    naturecare_private.quote_direct_order_before_basket(p_province, p_area, naturecare_private.basket_strip(p_items)),
    false, naturecare_private.basket_choice(p_items))
$$;

-- The personal balance order: the balance tiers leave the order only when she picks a basket gift (no stacking); without a
-- pick its lines stay normal and the balance tiers apply.
create or replace function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.basket_apply(
  naturecare_private.personal_quote_before_basket(p_team, p_area, naturecare_private.basket_strip(p_items)),
  true, naturecare_private.basket_choice(p_items));
begin
  if jsonb_typeof(q -> 'basket' -> 'chosen') = 'string' then
    q := q || jsonb_build_object('discount', 0, 'delivery_discount', 0, 'offer', null, 'offers_applied', '[]'::jsonb,
      'total', (q ->> 'items_total')::numeric + (q ->> 'delivery_fee')::numeric);
  end if;
  return q;
end $$;

-- The captain's private sale: the pick is read once the submission is fingerprinted (a replay with another gift is
-- another request), and the gift he picks joins the free pieces.
select naturecare_private.choice_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$fp public.products; bp jsonb; bt numeric;$x$,
$x$fp public.products; bp jsonb; bt numeric; bc uuid; bg jsonb;$x$);
select naturecare_private.choice_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ payload := sha256(convert_to(jsonb_build_object('kind','captain_sale','items',p_items,'note',n)::text,'UTF8'));$x$,
$x$ payload := sha256(convert_to(jsonb_build_object('kind','captain_sale','items',p_items,'note',n)::text,'UTF8'));
 bc := naturecare_private.basket_choice(p_items); p_items := naturecare_private.basket_strip(p_items);$x$);
select naturecare_private.choice_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ if jsonb_typeof(bp->'reached')='object' then
  update public.order_items i set offer=naturecare_private.basket_stamp(bp->'reached','basket',p.price,i.unit_price)
  from public.products p where p.id=i.product_id and i.order_id=oid and i.offer is null;
  frees := frees || jsonb_build_array(jsonb_build_object('offer', bp->'reached', 'qty', (bp->'reached'->>'get_qty')::int, 'basket', true));
 end if;$x$,
$x$ bg := naturecare_private.basket_pick(bp, bc);
 if bp is not null then bp := bp || jsonb_build_object('chosen', bg->'gift_product_id', 'dropped', bc is not null and bg is null); end if;
 if bg is not null then
  update public.order_items i set offer=naturecare_private.basket_stamp(bg,'basket',p.price,i.unit_price)
  from public.products p where p.id=i.product_id and i.order_id=oid and i.offer is null;
  frees := frees || jsonb_build_array(jsonb_build_object('offer', bg, 'qty', (bg->>'get_qty')::int, 'basket', true));
 end if;$x$);

drop function naturecare_private.choice_patch(regprocedure, text, text);

revoke all on function naturecare_private.basket_gift_list(uuid, uuid), naturecare_private.basket_gift_ids(jsonb),
  naturecare_private.basket_gifts_save(public.product_offers, jsonb), naturecare_private.basket_choice(jsonb),
  naturecare_private.basket_strip(jsonb), naturecare_private.basket_pick(jsonb, uuid),
  naturecare_private.basket_apply(jsonb, boolean, uuid)
  from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
