-- The customers' own cart thresholds (docs/customer-app-plan.ar.md, ق5 and ق17; phase 3: «عروض العتبة الخاصة بالزبون
-- وشريط الهدف»). Owner, 14 and 15 December 2026: thresholds for the customer app are separate from the company's
-- threshold; neither combines with any other offer; a product that carries any offer (NatureCare's or the seller's)
-- does not count toward it, and the rest of the cart does; it is measured on what the customer pays for the products,
-- without the delivery and the gifts.
--
-- * Kept in a table of their own, not in product_offers: the offers engine's many readers (seller orders, monthly
--   activities, the design studio, reports) never see them, so the sellers' orders stay exactly as they are.
-- * Applied in the customer app's quote only (customer_channel()), as the last step: after NatureCare's line offers and
--   the seller's own offers are marked on the lines. The best reached threshold wins (largest benefit); the next one is
--   named with what is missing.
-- * The order keeps the threshold as orders.offer with scope 'customer' and the products that counted, so an edit
--   re-measures those lines alone; the discount is NatureCare's, as the company threshold's is.

create table public.customer_thresholds (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 60 and title = pg_catalog.btrim(title)),
  min_total numeric not null check (min_total > 0 and min_total <= 1000000000),
  discount_type text check (discount_type in ('percent', 'amount')),
  discount_value numeric,
  free_delivery boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Every branch is true or false, never null (a null check passes): at least one benefit, and a fair one.
  constraint customer_thresholds_benefit check (coalesce(
    (discount_type is null and discount_value is null and free_delivery)
    or (discount_type is not distinct from 'percent' and discount_value is not null and discount_value between 1 and 90)
    or (discount_type is not distinct from 'amount' and discount_value is not null and discount_value > 0 and discount_value < min_total),
    false)),
  constraint customer_thresholds_window check (ends_at is null or ends_at > starts_at)
);
alter table public.customer_thresholds enable row level security;
revoke all on public.customer_thresholds from public, anon, authenticated;
-- Like every business table: closed while the subscription is not current or the owner's runtime is off.
create policy subscription_required on public.customer_thresholds as restrictive for all to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.customer_thresholds as restrictive for all to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));

create function naturecare_private.customer_threshold_json(t public.customer_thresholds) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id', t.id, 'title', t.title, 'min_total', t.min_total, 'discount_type', t.discount_type,
    'discount_value', t.discount_value, 'free_delivery', t.free_delivery, 'starts_at', t.starts_at, 'ends_at', t.ends_at,
    'active', t.active, 'live', t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now()),
    'created_at', t.created_at, 'updated_at', t.updated_at)
$$;

create function public.admin_customer_thresholds() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.console_can_access('catalogue', false) is not true then raise exception 'تحتاج إلى صلاحية الكتالوج'; end if;
  return coalesce((select pg_catalog.jsonb_agg(naturecare_private.customer_threshold_json(t) order by t.active desc, t.min_total, t.created_at)
    from public.customer_thresholds t), '[]'::jsonb);
end $$;

create function public.admin_save_customer_threshold(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.customer_thresholds; kind text := nullif(p ->> 'discount_type', '');
begin
  if public.console_can_access('catalogue', true) is not true then raise exception 'تحتاج إلى صلاحية تعديل الكتالوج'; end if;
  if pg_catalog.jsonb_typeof(p) is distinct from 'object' then raise exception 'THRESHOLD: راجع بيانات العتبة'; end if;
  if p_id is not null then
    select * into t from public.customer_thresholds where id = p_id for update;
    if t.id is null then raise exception 'THRESHOLD: العتبة غير موجودة'; end if;
  end if;
  t.title := pg_catalog.btrim(coalesce(p ->> 'title', ''));
  t.min_total := (p ->> 'min_total')::numeric;
  t.discount_type := kind;
  t.discount_value := case when kind is null then null else (p ->> 'discount_value')::numeric end;
  t.free_delivery := coalesce((p ->> 'free_delivery')::boolean, false);
  t.starts_at := coalesce(nullif(p ->> 'starts_at', '')::timestamptz, t.starts_at, now());
  t.ends_at := nullif(p ->> 'ends_at', '')::timestamptz;
  t.active := coalesce((p ->> 'active')::boolean, t.active, true);
  begin
    if p_id is null then
      insert into public.customer_thresholds(title, min_total, discount_type, discount_value, free_delivery, starts_at, ends_at, active, created_by)
      values (t.title, t.min_total, t.discount_type, t.discount_value, t.free_delivery, t.starts_at, t.ends_at, t.active,
        public.current_business_auth_id())
      returning * into t;
    else
      update public.customer_thresholds set title = t.title, min_total = t.min_total, discount_type = t.discount_type,
        discount_value = t.discount_value, free_delivery = t.free_delivery, starts_at = t.starts_at, ends_at = t.ends_at,
        active = t.active, updated_at = now()
      where id = p_id returning * into t;
    end if;
  exception when check_violation or not_null_violation then
    raise exception 'THRESHOLD: العتبة تحتاج اسماً وحداً أدنى وفائدة واحدة على الأقل: خصم بنسبة من 1 إلى 90%%، أو مبلغ أقل من الحد، أو توصيل مجاني';
  end;
  return naturecare_private.customer_threshold_json(t);
end $$;

-- Pause, resume or delete. An order keeps its own copy of the threshold it reached (orders.offer), so deleting one
-- never changes an order.
create function public.admin_customer_threshold_action(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.customer_thresholds;
begin
  if public.console_can_access('catalogue', true) is not true then raise exception 'تحتاج إلى صلاحية تعديل الكتالوج'; end if;
  select * into t from public.customer_thresholds where id = p_id for update;
  if t.id is null then raise exception 'THRESHOLD: العتبة غير موجودة'; end if;
  if p_action = 'delete' then
    delete from public.customer_thresholds where id = p_id;
    return pg_catalog.jsonb_build_object('id', p_id, 'deleted', true);
  elsif p_action in ('pause', 'resume') then
    update public.customer_thresholds set active = (p_action = 'resume'), updated_at = now() where id = p_id returning * into t;
    return naturecare_private.customer_threshold_json(t);
  end if;
  raise exception 'THRESHOLD: إجراء غير معروف';
end $$;

-- What a cart reaches. counted is what she pays for the lines with no offer at all: no NatureCare offer on the line, no
-- offer of her seller's, not a free piece.
create function naturecare_private.customer_threshold_counted(q jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric - coalesce((e ->> 'reward_discount')::numeric, 0)), 0)
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(q -> 'items') = 'array' then q -> 'items' else '[]'::jsonb end) e
  where pg_catalog.jsonb_typeof(e -> 'offer') is distinct from 'object' and pg_catalog.jsonb_typeof(e -> 'seller_offer') is distinct from 'object'
    and (e ->> 'unit_price')::numeric > 0
$$;

create function naturecare_private.customer_threshold_apply(q jsonb, p_area uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare counted numeric; fee numeric; b public.customer_thresholds; n public.customer_thresholds; d numeric := 0; dd numeric := 0;
  o jsonb; nx jsonb;
begin
  if pg_catalog.jsonb_typeof(q -> 'items') is distinct from 'array' or pg_catalog.jsonb_typeof(q -> 'offer') = 'object' then return q; end if;
  counted := naturecare_private.customer_threshold_counted(q);
  fee := case when naturecare_private.area_ships(p_area) then 0 else coalesce((q ->> 'delivery_fee')::numeric, 0) end;
  select t.* into b from public.customer_thresholds t
    cross join lateral (select naturecare_private.tier_discount(t.discount_type, t.discount_value, counted)
      + case when t.free_delivery then fee else 0 end benefit) x
  where t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now()) and t.min_total <= counted and x.benefit > 0
  order by x.benefit desc, t.min_total desc, t.created_at, t.id limit 1;
  if b.id is not null then
    d := naturecare_private.tier_discount(b.discount_type, b.discount_value, counted);
    dd := case when b.free_delivery then fee else 0 end;
  end if;
  -- The next threshold worth reaching: the nearest one above that gives more than what she has now.
  select t.* into n from public.customer_thresholds t
  where t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now()) and t.min_total > counted
    and naturecare_private.tier_discount(t.discount_type, t.discount_value, t.min_total) + case when t.free_delivery then fee else 0 end > d + dd
  order by t.min_total, t.created_at, t.id limit 1;
  if n.id is not null then
    nx := pg_catalog.jsonb_build_object('id', n.id, 'title', n.title, 'min', n.min_total, 'missing', n.min_total - counted,
      'kind', coalesce(n.discount_type, 'none'), 'value', coalesce(n.discount_value, 0), 'free_delivery', n.free_delivery and fee > 0,
      'counted', counted);
  end if;
  if b.id is null then
    return case when nx is null then q else q || pg_catalog.jsonb_build_object('offer_next', nx) end;
  end if;
  o := pg_catalog.jsonb_build_object('id', b.id, 'title', b.title, 'label', b.title, 'scope', 'customer', 'min', b.min_total,
    'kind', coalesce(b.discount_type, 'none'), 'value', coalesce(b.discount_value, 0), 'free_delivery', b.free_delivery,
    'counted', counted, 'discount', d, 'delivery_discount', dd,
    'products', coalesce((select pg_catalog.jsonb_agg(distinct e -> 'product_id') from pg_catalog.jsonb_array_elements(q -> 'items') e
      where pg_catalog.jsonb_typeof(e -> 'offer') is distinct from 'object' and pg_catalog.jsonb_typeof(e -> 'seller_offer') is distinct from 'object'
        and (e ->> 'unit_price')::numeric > 0), '[]'::jsonb));
  return q || pg_catalog.jsonb_build_object('discount', coalesce((q ->> 'discount')::numeric, 0) + d,
    'delivery_discount', coalesce((q ->> 'delivery_discount')::numeric, 0) + dd, 'offer', o, 'offer_next', nx,
    'offers_applied', pg_catalog.jsonb_build_array(o), 'total', (q ->> 'total')::numeric - d - dd);
end $$;

-- The customer app's quote: the seller's offers are on the lines by now; the threshold is the last step.
alter function naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb) rename to quote_order_v2_before_threshold;
create function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.quote_order_v2_before_threshold(p_member, p_province, p_area, p_items, p_options);
begin
  if not naturecare_private.customer_channel() then return q; end if;
  return naturecare_private.customer_threshold_apply(q, p_area);
end $$;

-- What she is shown: the reached threshold.
alter function naturecare_private.customer_quote_public(jsonb) rename to customer_quote_public_before_threshold;
create function naturecare_private.customer_quote_public(q jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select naturecare_private.customer_quote_public_before_threshold(q) || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'offer', case when q -> 'offer' ->> 'scope' = 'customer' then pg_catalog.jsonb_build_object('title', q -> 'offer' -> 'title',
      'min', (q -> 'offer' ->> 'min')::numeric, 'kind', q -> 'offer' -> 'kind', 'value', (q -> 'offer' ->> 'value')::numeric,
      'free_delivery', (q -> 'offer' ->> 'free_delivery')::boolean, 'counted', (q -> 'offer' ->> 'counted')::numeric,
      'discount', (q -> 'offer' ->> 'discount')::numeric, 'delivery_discount', (q -> 'offer' ->> 'delivery_discount')::numeric) end,
    -- The next threshold, with what is still missing (only the customer's own; the company's never reaches her quote).
    'offer_next', case when pg_catalog.jsonb_typeof(q -> 'offer_next') = 'object' and q -> 'offer_next' ? 'missing' and q -> 'offer_next' ? 'min'
      then pg_catalog.jsonb_build_object('title', q -> 'offer_next' -> 'title', 'min', (q -> 'offer_next' ->> 'min')::numeric,
        'missing', (q -> 'offer_next' ->> 'missing')::numeric, 'kind', q -> 'offer_next' -> 'kind',
        'value', (q -> 'offer_next' ->> 'value')::numeric, 'free_delivery', (q -> 'offer_next' ->> 'free_delivery')::boolean,
        'counted', (q -> 'offer_next' ->> 'counted')::numeric) end))
$$;

-- The store read (guests too) carries the live thresholds, so the cart can show the bar before any quote. The quote
-- remains the measure: the bar is an estimate on the cart's lines without offers.
create function naturecare_private.customer_thresholds_live() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('title', t.title, 'min', t.min_total,
      'kind', coalesce(t.discount_type, 'none'), 'value', coalesce(t.discount_value, 0), 'free_delivery', t.free_delivery)
    order by t.min_total, t.created_at, t.id), '[]'::jsonb)
  from public.customer_thresholds t
  where t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now())
$$;
alter function public.customer_store(text) rename to customer_store_before_threshold;
alter function public.customer_store_before_threshold(text) set schema naturecare_private;
create function public.customer_store(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := naturecare_private.customer_store_before_threshold(p_code);
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  return r || pg_catalog.jsonb_build_object('thresholds', naturecare_private.customer_thresholds_live());
end $$;
revoke all on function public.customer_store(text) from public;
grant execute on function public.customer_store(text) to anon, authenticated;

-- After the order: an edit or a price change re-measures the threshold on the lines that counted when she confirmed it
-- (orders.offer.products), at the prices on the order. It stays while reached, lapses below, and is never added.
alter function naturecare_private.order_offer_now(uuid) rename to order_offer_now_before_customer;
create function naturecare_private.order_offer_now(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; f jsonb; counted numeric; d numeric; dd numeric;
begin
  select * into o from public.orders where id = p_order;
  f := o.offer;
  if pg_catalog.jsonb_typeof(f) is distinct from 'object' or f ->> 'scope' is distinct from 'customer' or o.reward_voucher is not null then
    return naturecare_private.order_offer_now_before_customer(p_order);
  end if;
  select coalesce(sum(i.unit_price * i.qty), 0) into counted from public.order_items i
  where i.order_id = p_order and i.unit_price > 0 and pg_catalog.jsonb_typeof(i.offer) is distinct from 'object'
    and coalesce(f -> 'products', '[]'::jsonb) ? i.product_id::text;
  if counted < (f ->> 'min')::numeric then return null; end if;
  d := naturecare_private.tier_discount(f ->> 'kind', (f ->> 'value')::numeric, counted);
  dd := case when (f ->> 'free_delivery')::boolean and o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivery_fee, 0) else 0 end;
  return f || pg_catalog.jsonb_build_object('counted', counted, 'discount', d, 'delivery_discount', dd);
end $$;

revoke all on table public.customer_thresholds from public, anon, authenticated;
revoke all on function naturecare_private.customer_threshold_json(public.customer_thresholds),
  naturecare_private.customer_threshold_counted(jsonb), naturecare_private.customer_threshold_apply(jsonb, uuid),
  naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.quote_order_v2_before_threshold(uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.customer_quote_public(jsonb), naturecare_private.customer_quote_public_before_threshold(jsonb),
  naturecare_private.order_offer_now(uuid), naturecare_private.order_offer_now_before_customer(uuid),
  naturecare_private.customer_thresholds_live(), naturecare_private.customer_store_before_threshold(text)
  from public, anon, authenticated;
revoke all on function public.admin_customer_thresholds(), public.admin_save_customer_threshold(uuid, jsonb),
  public.admin_customer_threshold_action(uuid, text) from public, anon;
grant execute on function public.admin_customer_thresholds(), public.admin_save_customer_threshold(uuid, jsonb),
  public.admin_customer_threshold_action(uuid, text) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required)
values ('admin_customer_thresholds', 'catalogue', false), ('admin_save_customer_threshold', 'catalogue', true),
  ('admin_customer_threshold_action', 'catalogue', true);

notify pgrst, 'reload schema';
