-- Two new styles of the discount offer (owner, 8 December 2026):
--   * the clearance («عروض تصفية»): a product at a clearance price for a limited number of pieces, with a counter
--     («باقي ١٢ قطعة»), and optionally the governorates where it is found. The owner chose «عرض فقط»: the governorates are
--     shown, the price applies everywhere.
--   * the 24-hour offer («عرض ٢٤ ساعة»): the administration adds offers to a queue and the system runs them one after
--     another, one a day from midnight to midnight in Damascus (owner's choice), with a countdown to its end. It skips a
--     product that is archived, unpublished or out of stock (it waits in the queue for stock), and when the administration
--     ends today's offer early, the next one starts at once.
-- Both are discount offers on one product, so they price, limit, report and return exactly as a discount does; the
-- lowest price still wins when several discounts reach a product.
begin;
set local lock_timeout = '5s';

create function naturecare_private.deal_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'deals: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'deals: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) The offer ---------------------------------------------------------------------------------------------------------
alter table public.product_offers
  add column style text not null default 'regular' constraint product_offers_style_check check (style in ('regular', 'daily', 'clearance')),
  add column province_ids uuid[] not null default '{}',
  add column queue_position integer;
alter table public.product_offers add constraint product_offers_style_terms check (style = 'regular'
  or (kind = 'discount' and scope = 'products' and cardinality(product_ids) = 1 and min_qty is null
    and (style <> 'clearance' or total_limit is not null) and (style <> 'daily' or queue_position is not null)));
alter table public.product_offers add constraint product_offers_provinces check (style = 'clearance' or cardinality(province_ids) = 0);
comment on column public.product_offers.style is 'regular, daily (the 24-hour offer queue) or clearance (limited pieces with a counter).';
comment on column public.product_offers.province_ids is 'The governorates where a clearance is found, shown to the apps only (owner, 8 December 2026).';
comment on column public.product_offers.queue_position is 'The place of a 24-hour offer in its queue; the system sets its day (Damascus midnight to midnight).';

alter function naturecare_private.offer_parse(jsonb, uuid) rename to offer_parse_before_styles;
create function naturecare_private.offer_parse(p jsonb, p_id uuid) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; st text; provinces uuid[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في العرض'; end if;
  st := coalesce(nullif(p ->> 'style', ''), 'regular');
  if st not in ('regular', 'daily', 'clearance') then raise exception 'نوع عرض الخصم غير صالح'; end if;
  begin
    provinces := coalesce((select array_agg(distinct value::uuid) from jsonb_array_elements_text(
      case when jsonb_typeof(p -> 'province_ids') = 'array' then p -> 'province_ids' else '[]'::jsonb end)), '{}');
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  f := naturecare_private.offer_parse_before_styles(p - 'style' - 'province_ids', p_id);
  f.style := st; f.province_ids := '{}'; f.queue_position := null;
  if st = 'regular' then return f; end if;
  if f.kind <> 'discount' then raise exception 'عرض اليوم والتصفية خصم على منتج'; end if;
  if f.scope <> 'products' or cardinality(f.product_ids) <> 1 then raise exception 'عرض اليوم والتصفية على منتج واحد: اختر منتجاً واحداً'; end if;
  if f.min_qty is not null then raise exception 'عرض اليوم والتصفية بلا حد أدنى للكمية'; end if;
  if st = 'clearance' then
    if f.total_limit is null then raise exception 'حدد عدد قطع التصفية: العدد المتاح بسعر التصفية'; end if;
    if exists(select 1 from unnest(provinces) x where not exists(select 1 from public.delivery_provinces d where d.id = x)) then
      raise exception 'اختر المحافظات من القائمة';
    end if;
    f.province_ids := provinces;
  else
    -- The system sets the day of a 24-hour offer; until then it waits in the queue.
    f.starts_at := 'infinity'; f.ends_at := null; f.queue_position := 0;
  end if;
  return f;
end $$;

-- 2) The 24-hour queue -------------------------------------------------------------------------------------------------
-- A queued offer runs only if its product sells and has free stock somewhere, and its pieces are not spent.
create function naturecare_private.daily_deal_ready(f public.product_offers) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.products p where p.id = f.product_ids[1] and p.active and p.archived_at is null and p.app_published)
    and coalesce((select sum(s.qty) from public.stock s where s.product_id = f.product_ids[1]), 0)
      - coalesce((select sum(r.qty) from public.stock_reservations r where r.product_id = f.product_ids[1]), 0) > 0
    and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
$$;

-- Gives each active queued offer its day, in queue order, after the offer running now (or from today's midnight when
-- none runs). An offer that is not ready waits (no day) and the next one takes its place.
create function naturecare_private.daily_deals_schedule() returns void
language plpgsql security definer set search_path = '' as $$
declare tz constant text := 'Asia/Damascus'; live public.product_offers; f public.product_offers; slot timestamp;
begin
  perform pg_advisory_xact_lock(61381, 1);
  select * into live from public.product_offers
  where style = 'daily' and active and starts_at <= now() and ends_at > now() order by starts_at, id limit 1;
  slot := case when live.id is null then date_trunc('day', now() at time zone tz) else live.ends_at at time zone tz end;
  for f in select * from public.product_offers where style = 'daily' and active and starts_at > now()
      order by queue_position, created_at, id for update loop
    if naturecare_private.daily_deal_ready(f) then
      update public.product_offers set starts_at = slot at time zone tz, ends_at = (slot + interval '1 day') at time zone tz
      where id = f.id and (starts_at, ends_at) is distinct from (slot at time zone tz, (slot + interval '1 day') at time zone tz);
      slot := slot + interval '1 day';
    else
      update public.product_offers set starts_at = 'infinity', ends_at = null where id = f.id and starts_at <> 'infinity';
    end if;
  end loop;
end $$;

-- The 24-hour offer running now and the next one, for the apps (no administration price).
create function naturecare_private.daily_deals(p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with q as (
    select f.*, p.name, (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = p.id and v.kind = 'image'
        order by (v.role = 'card') desc, v.position, v.id limit 1) image
    from public.product_offers f join public.products p on p.id = f.product_ids[1]
    where f.style = 'daily' and f.active and p_channel = any(f.channels) and f.ends_at is not null and f.ends_at > now())
  select jsonb_build_object(
    'live', (select jsonb_build_object('id', q.id, 'title', q.title, 'description', q.description, 'product_id', q.product_ids[1],
        'name', q.name, 'image', q.image, 'discount_type', q.discount_type, 'discount_value', q.discount_value,
        'starts_at', q.starts_at, 'ends_at', q.ends_at, 'total_limit', q.total_limit,
        'remaining', case when q.total_limit is not null then greatest(q.total_limit - naturecare_private.offer_used(q.id), 0) end)
      from q where q.starts_at <= now() order by q.starts_at limit 1),
    'next', (select jsonb_build_object('id', q.id, 'title', q.title, 'product_id', q.product_ids[1], 'name', q.name, 'image', q.image,
        'starts_at', q.starts_at)
      from q where q.starts_at > now() order by q.starts_at limit 1))
$$;

-- 3) The engine and the catalogues -------------------------------------------------------------------------------------
select naturecare_private.deal_patch('naturecare_private.offer_for(uuid,text,integer)'::regprocedure,
$x$    'regular_admin_price', p.price, 'admin_price', x.price)$x$,
$x$    'style', f.style, 'total_limit', f.total_limit,
    'provinces', case when f.style = 'clearance' then coalesce((select jsonb_agg(d.name order by d.name) from public.delivery_provinces d
      where d.id = any(f.province_ids)), '[]'::jsonb) end,
    'regular_admin_price', p.price, 'admin_price', x.price)$x$);

create or replace function public.commerce_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.commerce_catalog_before_basket() || jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'))
$$;

create or replace function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offers(public.captain_catalog_before_free_offers(p_order))
    || jsonb_build_object('order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'))
$$;

-- 4) Administration ----------------------------------------------------------------------------------------------------
select naturecare_private.deal_patch('naturecare_private.offer_json(public.product_offers)'::regprocedure,
$x$  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f),$x$,
$x$  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f),
    'waiting', f.style = 'daily' and f.active and f.starts_at = 'infinity',
    'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name) from public.delivery_provinces d
      where d.id = any(f.province_ids)), '[]'::jsonb),$x$);

create or replace function public.admin_save_offer(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; previous public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if p_id is not null then
    select * into previous from public.product_offers where id = p_id for update;
    if previous.id is null then raise exception 'العرض غير موجود'; end if;
  end if;
  f := naturecare_private.offer_parse(p, p_id);
  if previous.id is not null and previous.kind <> f.kind then raise exception 'لا يتغير نوع العرض بعد إنشائه؛ أنشئ عرضاً جديداً'; end if;
  if previous.id is not null and previous.style <> f.style then raise exception 'لا يتغير نوع عرض الخصم بعد إنشائه؛ أنشئ عرضاً جديداً'; end if;
  if f.style = 'daily' then
    f.queue_position := coalesce(previous.queue_position,
      (select coalesce(max(queue_position), 0) + 1 from public.product_offers where style = 'daily'));
    -- Today's offer keeps its day while it runs; any other waits for the queue to give it one.
    if previous.id is not null and previous.starts_at <= now() then f.starts_at := previous.starts_at; f.ends_at := previous.ends_at; end if;
  end if;
  if previous.id is null then
    insert into public.product_offers(id, title, description, kind, scope, product_ids, category_id, collection_id, discount_type, discount_value, buy_qty, get_qty, gift_product_id, min_total, channels, min_qty, free_delivery,
      style, province_ids, queue_position, starts_at, ends_at, active, max_per_order, total_limit, position, created_by)
    values (f.id, f.title, f.description, f.kind, f.scope, f.product_ids, f.category_id, f.collection_id, f.discount_type, f.discount_value, f.buy_qty, f.get_qty, f.gift_product_id, f.min_total, f.channels, f.min_qty, f.free_delivery,
      f.style, f.province_ids, f.queue_position, f.starts_at, f.ends_at, f.active, f.max_per_order, f.total_limit, f.position, public.current_business_auth_id())
    returning * into f;
  else
    update public.product_offers set title = f.title, description = f.description, scope = f.scope, product_ids = f.product_ids,
      category_id = f.category_id, collection_id = f.collection_id, discount_type = f.discount_type, discount_value = f.discount_value,
      buy_qty = f.buy_qty, get_qty = f.get_qty, gift_product_id = f.gift_product_id, min_total = f.min_total,
      channels = f.channels, min_qty = f.min_qty, free_delivery = f.free_delivery, province_ids = f.province_ids, queue_position = f.queue_position,
      starts_at = f.starts_at, ends_at = f.ends_at, active = f.active, max_per_order = f.max_per_order, total_limit = f.total_limit,
      position = f.position, updated_at = now()
    where id = p_id returning * into f;
  end if;
  perform naturecare_private.basket_gifts_save(f, p);
  if f.style = 'daily' then
    perform naturecare_private.daily_deals_schedule();
    select * into f from public.product_offers where id = f.id;
  end if;
  return naturecare_private.offer_json(f);
end $$;

-- A 24-hour offer that is activated again waits for its day; ending today's offer starts the next one; a copy keeps the
-- style, the governorates and joins the end of the queue.
select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$    update public.product_offers set active = true, updated_at = now() where id = p_id returning * into f;$x$,
$x$    update public.product_offers set active = true, updated_at = now(),
      starts_at = case when style = 'daily' and not (starts_at <= now() and ends_at > now()) then 'infinity' else starts_at end,
      ends_at = case when style = 'daily' and not (starts_at <= now() and ends_at > now()) then null else ends_at end
    where id = p_id returning * into f;$x$);
select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$    insert into public.product_offer_gifts (offer_id, product_id, position)
    select copy.id, k.product_id, k.position from public.product_offer_gifts k where k.offer_id = f.id;$x$,
$x$    insert into public.product_offer_gifts (offer_id, product_id, position)
    select copy.id, k.product_id, k.position from public.product_offer_gifts k where k.offer_id = f.id;
    update public.product_offers set style = f.style, province_ids = f.province_ids,
      queue_position = case when f.style = 'daily' then (select coalesce(max(queue_position), 0) + 1 from public.product_offers where style = 'daily') end,
      starts_at = case when f.style = 'daily' then 'infinity' else starts_at end, ends_at = case when f.style = 'daily' then null else ends_at end
    where id = copy.id returning * into copy;$x$);
select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$    raise exception 'إجراء غير معروف على العرض';
  end case;$x$,
$x$    raise exception 'إجراء غير معروف على العرض';
  end case;
  if f.style = 'daily' then
    perform naturecare_private.daily_deals_schedule();
    select * into f from public.product_offers where id = f.id;
  end if;$x$);

-- The administration orders the queue: the ids in their new order.
create function public.admin_daily_queue(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  update public.product_offers f set queue_position = x.n, updated_at = now()
  from unnest(coalesce(p_ids, '{}')) with ordinality x(id, n) where f.id = x.id and f.style = 'daily';
  perform naturecare_private.daily_deals_schedule();
  return public.admin_offers();
end $$;

-- The list shows each 24-hour offer with its day; the queue moves at midnight on its own where pg_cron runs.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('naturecare-daily-deals', '*/5 * * * *', 'select naturecare_private.daily_deals_schedule()');
  end if;
exception when others then raise notice 'pg_cron unavailable: the 24-hour queue moves when the administration opens the offers';
end $$;

create or replace function public.admin_offers() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  perform naturecare_private.daily_deals_schedule();
  return jsonb_build_object('offers', coalesce((select jsonb_agg(naturecare_private.offer_json(f)
    order by array_position(array['active', 'scheduled', 'draft', 'ended'], naturecare_private.offer_status(f)),
      f.style = 'daily' desc, f.queue_position, f.position, f.created_at desc, f.id)
    from public.product_offers f), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.daily_deal_ready(public.product_offers), naturecare_private.daily_deals_schedule(),
  naturecare_private.daily_deals(text), naturecare_private.offer_parse(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.admin_daily_queue(uuid[]) from public, anon;
grant execute on function public.admin_daily_queue(uuid[]) to authenticated;

drop function naturecare_private.deal_patch(regprocedure, text, text);
commit;
