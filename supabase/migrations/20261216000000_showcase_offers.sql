-- «معرض الزبائن», phase 3 of its rebuild (docs/customer-app-plan.ar.md §5.2.1, the owner's decisions ق16–ق20 of
-- 15 December 2026): her own offers, and NatureCare's offers in her showcase.
--
-- NatureCare's offers (product_offers, as her catalogue carries them in `offer` and `free_offer`) appear in her showcase
-- on their products, marked «من NatureCare». She may hide one from her showcase (its tag and its place in «العروض»);
-- the administration may mark an offer «تظهر عند الجميع» (`everywhere`) so that no seller hides it (ق18). Hiding changes
-- what her showcase shows, never a price: the administration's offer prices stay as the administration sets them.
--
-- Her own offers live in her draft and reach customers when she publishes, like the rest of it:
--   discount  a percent or an amount off one product, out of her profit only. It never takes a piece below her own price
--             (the company price after NatureCare's offer): an offer deeper than her profit on any option is «too_deep».
--   bundle    1+1, 2+1 or 3+1 of one product.
--   gift      a piece of another product (without options) free with 1–3 pieces of hers.
-- A free piece (bundle, gift) earns her nothing, and its company price comes out of her profit in the same order (ق16,
-- ق20). Its check says what a deal leaves her: when her profit on the paid pieces does not cover the free piece, the
-- offer still publishes («needs_order_profit») and the order that carries it needs that much profit from her other
-- products, or the order refuses the offer. The customer app's order (phase 2) applies that, the thresholds (ق17: a
-- product with any offer does not count towards a basket threshold) and the points (ق19: her offers do not touch hers).
--
-- Only an offer that holds when she publishes is published (ok or needs_order_profit); the review lists the others with
-- the reason, and an offer kept back is not a change waiting to be published.

-- 1. «تظهر عند الجميع».
alter table public.product_offers add column everywhere boolean not null default false;

create function public.admin_offer_everywhere(p_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  update public.product_offers set everywhere = coalesce(p_on, false), updated_at = now() where id = p_id returning * into f;
  if f.id is null then raise exception 'العرض غير موجود'; end if;
  return naturecare_private.offer_json(f);
end $$;

-- 2. Drafts and published arrangements made before this migration gain the new keys, so nothing reads as changed.
update public.seller_showcases set
  draft = draft || pg_catalog.jsonb_build_object('offers', coalesce(draft -> 'offers', '[]'::jsonb),
    'hidden_offers', coalesce(draft -> 'hidden_offers', '[]'::jsonb)),
  published = case when published is null then null
    else published || pg_catalog.jsonb_build_object('offers', coalesce(published -> 'offers', '[]'::jsonb),
      'hidden_offers', coalesce(published -> 'hidden_offers', '[]'::jsonb)) end;

create or replace function naturecare_private.showcase_default_draft(s public.seller_stores) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'identity', pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path),
    'picks', '[]'::jsonb, 'pins', '[]'::jsonb, 'hidden', '[]'::jsonb, 'collections', '[]'::jsonb, 'category_order', '[]'::jsonb,
    'sections', '["picks","collections","offers","categories"]'::jsonb, 'offers', '[]'::jsonb, 'hidden_offers', '[]'::jsonb)
$$;

-- 3. NatureCare's offers on her catalogue: each once, with its products, whether it is shown to everyone and whether she
-- hides it.
create function naturecare_private.showcase_company_offers(p_catalog jsonb, p_hidden jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with seen as (
    select o.value offer, (e ->> 'id') product_id
    from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) e
    cross join lateral (select e -> 'offer' value union all select e -> 'free_offer') o
    where pg_catalog.jsonb_typeof(o.value) = 'object' and o.value ->> 'id' is not null),
  grouped as (
    select offer ->> 'id' id, (pg_catalog.array_agg(offer))[1] offer,
      pg_catalog.jsonb_agg(distinct product_id) product_ids
    from seen group by offer ->> 'id')
  select coalesce(pg_catalog.jsonb_agg(g.offer || pg_catalog.jsonb_build_object('product_ids', g.product_ids,
      'everywhere', coalesce(f.everywhere, false),
      'hidden', not coalesce(f.everywhere, false) and coalesce(p_hidden, '[]'::jsonb) @> pg_catalog.jsonb_build_array(g.id))
    order by g.offer ->> 'title', g.id), '[]'::jsonb)
  from grouped g left join public.product_offers f on f.id::text = g.id
$$;

-- 4. Saving: the NatureCare offers she hides (an offer shown to everyone is never kept among them) …
create function naturecare_private.showcase_hidden_offers(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb := '[]'; v jsonb; f public.product_offers;
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' or pg_catalog.jsonb_array_length(p) > 100 then
    raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
  end if;
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    if pg_catalog.jsonb_typeof(v) <> 'string' or v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
    end if;
    select * into f from public.product_offers where id = (v #>> '{}')::uuid;
    if f.id is null then raise exception 'عرض NatureCare غير موجود'; end if;
    if not f.everywhere and not out @> pg_catalog.jsonb_build_array(v) then out := out || pg_catalog.jsonb_build_array(v); end if;
  end loop;
  return out;
end $$;

-- … and her own offers, as she wrote them: one object per offer, with only the fields of its kind.
create function naturecare_private.showcase_offers(p jsonb, p_catalog jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare out jsonb := '[]'; v jsonb; kind text; item jsonb; card jsonb; oid text; amount numeric; buy integer; gift jsonb; ends timestamptz; seen_products text[] := '{}'; seen_ids text[] := '{}';
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' then raise exception 'عروضكِ: صيغة غير صحيحة'; end if;
  if pg_catalog.jsonb_array_length(p) > 12 then raise exception 'عروضكِ 12 عرضاً على الأكثر'; end if;
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    oid := case when pg_catalog.jsonb_typeof(v) = 'object' then v ->> 'id' end;
    if oid is null or oid !~ '^[a-z0-9-]{1,40}$' then raise exception 'عروضكِ: صيغة غير صحيحة'; end if;
    if oid = any(seen_ids) then raise exception 'لكل عرض منكِ رقم مختلف'; end if;
    seen_ids := seen_ids || oid;
    kind := v ->> 'kind';
    if kind is null or kind not in ('discount', 'bundle', 'gift') then raise exception 'نوع العرض غير معروف'; end if;
    select e into card from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) e where e ->> 'id' = v ->> 'product_id';
    if card is null then raise exception 'عروضكِ: منتج غير موجود في كتالوجكِ'; end if;
    if v ->> 'product_id' = any(seen_products) then raise exception 'عرض واحد منكِ لكل منتج'; end if;
    seen_products := seen_products || (v ->> 'product_id');
    if v -> 'ends_at' is null or v -> 'ends_at' = 'null'::jsonb then ends := null;
    else
      begin
        if pg_catalog.jsonb_typeof(v -> 'ends_at') <> 'string' or v ->> 'ends_at' !~ '^\d{4}-\d{2}-\d{2}T' then raise exception 'x'; end if;
        ends := (v ->> 'ends_at')::timestamptz;
      exception when others then raise exception 'موعد نهاية العرض غير صحيح';
      end;
    end if;
    -- A past end is kept (the offer then reads «ended» until she removes it); a far one is refused.
    if ends > now() + interval '90 days' then raise exception 'ينتهي العرض خلال 90 يوماً على الأكثر'; end if;
    item := pg_catalog.jsonb_build_object('id', v ->> 'id', 'kind', kind, 'product_id', v ->> 'product_id',
      'ends_at', case when ends is null then null else pg_catalog.to_jsonb(ends) end);
    if kind = 'discount' then
      if v ->> 'discount_type' is null or v ->> 'discount_type' not in ('percent', 'amount') then raise exception 'نوع الخصم: نسبة أو مبلغ'; end if;
      begin amount := (v ->> 'discount_value')::numeric; exception when others then amount := null; end;
      if v ->> 'discount_type' = 'percent' and (amount is null or amount < 1 or amount > 90 or amount <> trunc(amount)) then
        raise exception 'نسبة الخصم بين 1 و90';
      end if;
      if v ->> 'discount_type' = 'amount' and (amount is null or amount <= 0 or amount > 100000000 or amount <> round(amount, 2)) then
        raise exception 'مبلغ الخصم غير صحيح';
      end if;
      item := item || pg_catalog.jsonb_build_object('discount_type', v ->> 'discount_type', 'discount_value', amount);
    else
      begin buy := (v ->> 'buy_qty')::integer; exception when others then buy := null; end;
      if buy is null or buy not between 1 and 3 or (v ->> 'buy_qty')::numeric <> buy then
        raise exception 'العرض 1+1 أو 2+1 أو 3+1';
      end if;
      item := item || pg_catalog.jsonb_build_object('buy_qty', buy);
      if kind = 'gift' then
        if v ->> 'gift_product_id' = v ->> 'product_id' then raise exception 'الهدية منتج آخر؛ للمنتج نفسه اختاري 1+1'; end if;
        select e into gift from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) e
        where e ->> 'id' = v ->> 'gift_product_id';
        if gift is null then raise exception 'الهدية: منتج غير موجود في كتالوجكِ'; end if;
        item := item || pg_catalog.jsonb_build_object('gift_product_id', v ->> 'gift_product_id');
      end if;
    end if;
    out := out || pg_catalog.jsonb_build_array(item);
  end loop;
  return out;
end $$;

-- The draft as saved: the rules of 20261215210000, plus her offers and the NatureCare offers she hides.
create or replace function naturecare_private.showcase_clean(p jsonb, p_catalog jsonb, p_seller uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare products uuid[]; clean jsonb; idn jsonb;
begin
  clean := naturecare_private.showcase_clean(p, p_catalog);
  idn := p -> 'identity';
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into products from pg_catalog.jsonb_array_elements(p_catalog -> 'products') e;
  return clean || pg_catalog.jsonb_build_object(
    'pins', naturecare_private.showcase_pins(p -> 'pins', products),
    'offers', naturecare_private.showcase_offers(p -> 'offers', p_catalog),
    'hidden_offers', naturecare_private.showcase_hidden_offers(p -> 'hidden_offers'),
    'identity', (clean -> 'identity') || pg_catalog.jsonb_build_object(
      'photo', naturecare_private.showcase_photo(idn -> 'photo', p_seller, 'photo', 'الصورة'),
      'cover_photo', naturecare_private.showcase_photo(idn -> 'cover_photo', p_seller, 'cover', 'صورة الغلاف')));
end $$;

-- What a discount takes off one piece at this customer price: a percent of it, or the amount.
create function naturecare_private.showcase_cut(p_offer jsonb, p_price numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_offer ->> 'discount_type' = 'percent' then round(p_price * (p_offer ->> 'discount_value')::numeric / 100, 2)
    else (p_offer ->> 'discount_value')::numeric end
$$;

-- 5. What each of her offers does now, from her lines (her price, her profit, the customer price), one row per offer:
--   status       ok, or why it would not reach her customers
--   customer_price, profit   one piece of the product as her customers see it now, and her profit on it
--   offer_price  discount: one piece after it; bundle, gift: what the customer pays for the whole deal
--   free_cost    bundle, gift: the company price of the free piece, out of her profit
--   profit_after discount: her profit on a piece after it; bundle, gift: what the whole deal leaves her
--   pieces       bundle, gift: the pieces of one deal, the free one included
create function naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare out jsonb := '[]'; o jsonb; l jsonb; sku jsonb; price numeric; profit numeric; cut numeric; row_out jsonb;
  status text; buy integer; free_cost numeric;
begin
  for o in select value from pg_catalog.jsonb_array_elements(coalesce(p_offers, '[]')) loop
    select e into l from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'product_id';
    price := (l ->> 'customer_price')::numeric;
    profit := (l ->> 'profit')::numeric;
    row_out := pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind', 'product_id', o -> 'product_id',
      'customer_price', price, 'profit', profit);
    status := null;
    if o ->> 'kind' = 'discount' then
      cut := naturecare_private.showcase_cut(o, price);
      row_out := row_out || pg_catalog.jsonb_build_object('offer_price', price - cut, 'profit_after', profit - cut);
      -- Deeper than her profit on any option she sells: that option would sell below her own price.
      for sku in select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(coalesce(l -> 'skus', '[]')) > 0
          then l -> 'skus' else pg_catalog.jsonb_build_array(l) end) loop
        if (sku ->> 'customer_price') is not null
          and naturecare_private.showcase_cut(o, (sku ->> 'customer_price')::numeric) > (sku ->> 'profit')::numeric then
          status := 'too_deep';
        end if;
      end loop;
    else
      -- A free piece earns her nothing and costs her its company price out of her profit in the same order (ق16, ق20).
      buy := (o ->> 'buy_qty')::integer;
      -- 1+1 gives the same product; a gift gives another one, at its company price after NatureCare's own offer.
      free_cost := case when o ->> 'kind' = 'gift' then (select (e ->> 'price')::numeric from pg_catalog.jsonb_array_elements(p_lines) e
        where e ->> 'id' = o ->> 'gift_product_id') else (l ->> 'price')::numeric end;
      row_out := row_out || pg_catalog.jsonb_build_object('pieces', buy + 1, 'offer_price', price * buy, 'free_cost', free_cost,
        'profit_after', profit * buy - free_cost);
      if profit * buy - free_cost < 0 then status := 'needs_order_profit'; end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; end if;
    out := out || pg_catalog.jsonb_build_array(row_out || pg_catalog.jsonb_build_object('status', coalesce(status, 'ok')));
  end loop;
  return out;
end $$;

-- 6. What she publishes: her arrangement with only those of her offers that hold now; an offer kept back waits in the draft.
create function naturecare_private.showcase_publishable(p_draft jsonb, p_checks jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p_draft - 'identity') || pg_catalog.jsonb_build_object('offers', coalesce((
    select pg_catalog.jsonb_agg(o order by n) from pg_catalog.jsonb_array_elements(coalesce(p_draft -> 'offers', '[]')) with ordinality x(o, n)
    where exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_checks, '[]')) c
      where c ->> 'id' = o ->> 'id' and c ->> 'status' in ('ok', 'needs_order_profit'))), '[]'::jsonb))
$$;

-- What a publish would change now: an offer kept back waits in the draft and is not a change by itself.
create or replace function naturecare_private.showcase_changes(s public.seller_stores, sc public.seller_showcases, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare idn jsonb := sc.draft -> 'identity'; fields jsonb := '[]'; f text; published jsonb; prices jsonb; withdrawn jsonb;
  unpublished integer; arrangement boolean; pending boolean; n integer; checks jsonb; blocked jsonb;
  live jsonb := pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
    'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path);
begin
  foreach f in array array['display_name', 'bio', 'welcome', 'cover', 'reply_hours', 'photo', 'cover_photo'] loop
    if coalesce(idn -> f, 'null'::jsonb) is distinct from coalesce(live -> f, 'null'::jsonb) then
      fields := fields || pg_catalog.to_jsonb(f);
    end if;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'price', l -> 'customer_price')), '[]')
    into published
  from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('ready', 'partial') and not (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'from', l -> 'live_price', 'to', l -> 'customer_price')), '[]')
    into prices from pg_catalog.jsonb_array_elements(p_lines) l
  where l ->> 'status' in ('ready', 'partial') and (l ->> 'live')::boolean and l -> 'live_price' is distinct from l -> 'customer_price';
  select coalesce(pg_catalog.jsonb_agg(l -> 'id'), '[]') into withdrawn from pg_catalog.jsonb_array_elements(p_lines) l
  where (l ->> 'live')::boolean and l ->> 'status' not in ('ready', 'partial');
  select count(*) into unpublished from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('no_profit', 'over_ceiling');
  checks := naturecare_private.showcase_offer_checks(sc.draft -> 'offers', p_lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'status', c -> 'status')), '[]') into blocked
  from pg_catalog.jsonb_array_elements(checks) c where c ->> 'status' not in ('ok', 'needs_order_profit');
  arrangement := naturecare_private.showcase_publishable(sc.draft, checks) is distinct from sc.published;
  pending := naturecare_private.showcase_next_prices(p_lines) is distinct from sc.prices;
  n := pg_catalog.jsonb_array_length(fields) + pg_catalog.jsonb_array_length(published) + pg_catalog.jsonb_array_length(prices)
    + pg_catalog.jsonb_array_length(withdrawn) + case when arrangement then 1 else 0 end;
  if n = 0 and pending then n := 1; end if;
  return pg_catalog.jsonb_build_object('identity', fields, 'published', published, 'prices', prices, 'withdrawn', withdrawn,
    'arrangement', arrangement, 'unpublished', unpublished, 'offers_blocked', blocked, 'count', n);
end $$;

-- 7. Her state carries NatureCare's offers and the check of each of hers.
create or replace function naturecare_private.showcase_state(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.seller_stores; sc public.seller_showcases; lines jsonb; catalog jsonb := naturecare_private.storefront_catalog();
begin
  select * into strict s from public.seller_stores where id = p_store;
  select * into strict sc from public.seller_showcases where store_id = p_store;
  lines := naturecare_private.showcase_lines(catalog, public.marketer_profit_preferences(),
    sc.prices, sc.draft -> 'hidden', sc.published -> 'hidden', s.published_revision > 0);
  return pg_catalog.jsonb_build_object(
    'store', pg_catalog.jsonb_build_object('id', s.id, 'code', s.code, 'status', s.status, 'link', 'https://shop.nature-care.net/s/' || s.code,
      'published_revision', s.published_revision, 'published_at', s.published_at, 'display_name', s.display_name, 'bio', s.bio,
      'welcome', s.welcome, 'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path),
    'draft', sc.draft, 'draft_revision', sc.draft_revision, 'published', sc.published, 'products', lines,
    'company_offers', naturecare_private.showcase_company_offers(catalog, sc.draft -> 'hidden_offers'),
    'offer_checks', naturecare_private.showcase_offer_checks(sc.draft -> 'offers', lines),
    'counts', (select pg_catalog.jsonb_build_object(
      'live', count(*) filter (where (l ->> 'live')::boolean),
      'ready', count(*) filter (where l ->> 'status' = 'ready'),
      'partial', count(*) filter (where l ->> 'status' = 'partial'),
      'no_profit', count(*) filter (where l ->> 'status' = 'no_profit'),
      'over_ceiling', count(*) filter (where l ->> 'status' = 'over_ceiling'),
      'hidden', count(*) filter (where l ->> 'status' = 'hidden')) from pg_catalog.jsonb_array_elements(lines) l),
    'changes', naturecare_private.showcase_changes(s, sc, lines));
end $$;

-- 8. Publishing freezes the arrangement with her offers that hold now.
create or replace function public.showcase_publish(p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare seller jsonb := naturecare_private.showcase_seller(); s public.seller_stores; sc public.seller_showcases;
  state jsonb; changes jsonb; summary jsonb; revision integer; n integer; idn jsonb; body text;
begin
  s := naturecare_private.showcase_store(seller);
  select * into strict s from public.seller_stores where id = s.id for update;
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  state := naturecare_private.showcase_state(s.id);
  changes := state -> 'changes';
  if s.published_revision > 0 and (changes ->> 'count')::integer = 0 then raise exception 'لا تغييرات لنشرها'; end if;

  revision := s.published_revision + 1;
  idn := sc.draft -> 'identity';
  update public.seller_showcases set published = naturecare_private.showcase_publishable(sc.draft, state -> 'offer_checks'),
    prices = naturecare_private.showcase_next_prices(state -> 'products'), updated_at = now() where store_id = s.id;
  update public.seller_stores set display_name = idn ->> 'display_name', bio = idn ->> 'bio', welcome = idn ->> 'welcome',
    cover = idn ->> 'cover', reply_hours = idn -> 'reply_hours', photo_path = idn ->> 'photo', cover_path = idn ->> 'cover_photo',
    published_revision = revision, published_at = now(),
    status = case when status = 'draft' then 'active' else status end, updated_at = now()
  where id = s.id;
  summary := (changes - 'count') || pg_catalog.jsonb_build_object('revision', revision);
  insert into public.showcase_publications(store_id, revision, summary) values (s.id, revision, summary);

  n := (changes ->> 'unpublished')::integer;
  if n > 0 then
    body := case when n = 1 then '1 منتج' when n = 2 then 'منتجان' when n <= 10 then n || ' منتجات' else n || ' منتجاً' end
      || ' بلا ربح صالح لا يراه زبائنكِ. أضيفي ربحاً لنشره من «معرض الزبائن».';
    if seller ->> 'role' = 'marketer' then
      insert into naturecare_private.marketer_notices(member_id, kind, title, body, target)
      values ((seller ->> 'member')::uuid, 'system', 'منتجات لم تُنشر في معرضكِ', body, 'showcase');
    else
      insert into naturecare_private.leader_notices(user_id, kind, title, body, ref_id, dedupe_key)
      values (s.seller_auth_id, 'showcase', 'منتجات لم تُنشر في معرضكِ', body, s.id, 'showcase-unpublished:' || s.id || ':' || revision)
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('state', naturecare_private.showcase_state(s.id), 'summary', summary);
end $$;

revoke all on function naturecare_private.showcase_company_offers(jsonb, jsonb), naturecare_private.showcase_hidden_offers(jsonb),
  naturecare_private.showcase_offers(jsonb, jsonb), naturecare_private.showcase_offer_checks(jsonb, jsonb),
  naturecare_private.showcase_cut(jsonb, numeric), naturecare_private.showcase_publishable(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.admin_offer_everywhere(uuid, boolean) from public, anon;
grant execute on function public.admin_offer_everywhere(uuid, boolean) to authenticated;
