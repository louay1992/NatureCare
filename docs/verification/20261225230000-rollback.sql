-- Rollback of 20261225230000_published_price_follow.sql. Run only on the owner's decision, through the normal md5-guarded path, newest
-- migration first (20261225233000, 232000, 231000, 230000). Tested by tests/pricing-showcase-rollback.test.cjs.
-- A store keeps the prices its customers see now. The earlier version knows neither a paused offer, a draft copy nor a SKU
-- waiting for its price: a paused offer and a copy leave both documents (it would show them), and a waiting SKU loses its key.
begin;
set local lock_timeout = '5s';

update public.seller_showcases sc set
  prices = (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(sc.prices) e where e.value <> 'null'::jsonb),
  draft = sc.draft || jsonb_build_object('offers', coalesce((select jsonb_agg(o order by n) from jsonb_array_elements(sc.draft -> 'offers') with ordinality x(o, n)
    where not (o ? 'paused' or o ? 'draft')), '[]'::jsonb)),
  published = case when sc.published is null then null else sc.published || jsonb_build_object('offers', coalesce((select jsonb_agg(o order by n)
    from jsonb_array_elements(sc.published -> 'offers') with ordinality x(o, n) where not (o ? 'paused' or o ? 'draft')), '[]'::jsonb)) end,
  draft_revision = sc.draft_revision + 1
where jsonb_path_exists(sc.prices, '$.* ? (@ == null)') or jsonb_path_exists(sc.draft, '$.offers[*] ? (exists(@.paused) || exists(@.draft))')
  or jsonb_path_exists(coalesce(sc.published, '{}'), '$.offers[*] ? (exists(@.paused) || exists(@.draft))');
drop trigger showcase_follow_insert on naturecare_private.marketer_saved_profits;
drop trigger showcase_follow_update on naturecare_private.marketer_saved_profits;
drop trigger showcase_follow_delete on naturecare_private.marketer_saved_profits;
drop trigger showcase_follow_insert on naturecare_private.supervisor_saved_profits;
drop trigger showcase_follow_update on naturecare_private.supervisor_saved_profits;
drop trigger showcase_follow_delete on naturecare_private.supervisor_saved_profits;

-- The definitions before it, verbatim.
CREATE OR REPLACE FUNCTION public.marketer_save_profit(p_product uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id(); me uuid; ceiling numeric; base numeric;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_amount is null then
    if me is not null then
      delete from naturecare_private.supervisor_saved_profits where user_id = me and product_id = p_product;
    else
      delete from naturecare_private.marketer_saved_profits where membership_id = member and product_id = p_product;
    end if;
    return;
  end if;
  select (sku ->> 'max_profit')::numeric, (sku ->> 'price')::numeric into ceiling, base
  from jsonb_array_elements(naturecare_private.seller_catalog_of(array[p_product]) -> 'products') card
  cross join lateral jsonb_array_elements(coalesce(card -> 'options', jsonb_build_array(card))) sku
  where sku ->> 'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  if me is not null then
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base)
    values (me, p_product, p_amount, base)
    on conflict (user_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  else
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base)
    values (member, p_product, p_amount, base)
    on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  end if;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_next_prices(p_lines jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(pg_catalog.jsonb_object_agg(s.id, s.profit), '{}'::jsonb) from (
    select sku ->> 'id' id, (sku ->> 'profit')::numeric profit
    from pg_catalog.jsonb_array_elements(p_lines) l
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0 then l -> 'skus'
      else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', l -> 'id', 'profit', l -> 'profit',
        'ok', l ->> 'status' = 'ready')) end) sku
    where l ->> 'status' <> 'hidden' and (sku ->> 'ok')::boolean) s
$function$;
revoke all on function naturecare_private.showcase_next_prices(jsonb) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.showcase_open()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.seller_stores;
begin
  -- Two statements: the stable state reads a snapshot taken after the store exists.
  s := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  return naturecare_private.showcase_state(s.id);
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_state(p_store uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION public.showcase_publish(p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_changes(s seller_stores, sc seller_showcases, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_offers(p jsonb, p_catalog jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_publishable(p_draft jsonb, p_checks jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select (p_draft - 'identity') || pg_catalog.jsonb_build_object('offers', coalesce((
    select pg_catalog.jsonb_agg(o order by n) from pg_catalog.jsonb_array_elements(coalesce(p_draft -> 'offers', '[]')) with ordinality x(o, n)
    where exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_checks, '[]')) c
      where c ->> 'id' = o ->> 'id' and c ->> 'status' in ('ok', 'needs_order_profit'))), '[]'::jsonb))
$function$;
revoke all on function naturecare_private.showcase_publishable(jsonb, jsonb) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
      -- Never below her profit on the paid pieces, a gift or a free piece of the same product.
      if profit * buy - free_cost < 0 then
        status := case when o ->> 'kind' = 'gift' then 'gift_over_profit' else 'free_over_profit' end;
      end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; end if;
    out := out || pg_catalog.jsonb_build_array(row_out || pg_catalog.jsonb_build_object('status', coalesce(status, 'ok')));
  end loop;
  return out;
end $function$;

drop function naturecare_private.showcase_follow_prices(uuid,jsonb);
drop function naturecare_private.showcase_follow_member();
drop function naturecare_private.showcase_follow_supervisor();
drop function naturecare_private.showcase_consented_prices(jsonb,jsonb);
drop function naturecare_private.showcase_gift_in_stock(uuid);
drop function naturecare_private.showcase_publishable(jsonb,jsonb,jsonb);
drop function naturecare_private.showcase_published_checks(public.seller_showcases,jsonb);
drop function naturecare_private.showcase_offers_settle();
drop function naturecare_private.showcase_offer_changed(jsonb,text,text);
drop function public.showcase_offer_action(text,text,integer);
drop table naturecare_private.showcase_offer_stops;
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261225230000';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
