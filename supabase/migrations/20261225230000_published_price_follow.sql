-- One source for a customer's price: the profit the seller saves in her product gallery (owner's brief, 25 December 2026).
--
-- 1. seller_showcases.prices keeps its meaning as her consent to sell a SKU in her store: a key is a SKU she published.
--    Its value now follows her saved profit at once, in the same transaction, whoever saves it (this version, an older
--    app, a batch, an undo). A SKU she never published gets no key: a price is never a permission to appear. A profit she
--    takes back leaves the key with null: the SKU is off her store until it has a price again.
--    Nothing changes for a store at the upgrade itself: values move only with her next save.
-- 2. Publishing her content writes the prices saved now, so an older draft never brings an older price back.
-- 3. Her offers: `draft` (a copy she is still preparing) and `paused` (she stopped it). Pausing, resuming and deleting act
--    on her store at once, and publish nothing else. A gift must be in her store and in stock. An offer her profit no
--    longer covers was already withheld at every read; now she hears of it once, and it stays set up.
-- Rollback: docs/verification/20261225230000-rollback.sql.
set local lock_timeout = '5s';

create function naturecare_private.showcase_follow_prices(p_store uuid, p_saved jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare was jsonb; now_prices jsonb;
begin
  -- The store before its showcase, as showcase_publish locks them: this save may then stop an offer, whose row refers to the store.
  perform 1 from public.seller_stores where id = p_store for key share;
  select prices || '{}'::jsonb into was from public.seller_showcases where store_id = p_store for update;
  if was is null or was = '{}'::jsonb then return; end if;
  select pg_catalog.jsonb_object_agg(e.key, case when p_saved ? e.key then p_saved -> e.key else e.value end) into now_prices
  from pg_catalog.jsonb_each(was) e;
  if now_prices is distinct from was then
    update public.seller_showcases set prices = now_prices, updated_at = now() where store_id = p_store;
  end if;
end $$;

-- One statement, one update of each store it touches, however many rows it saved. On an update only a changed amount
-- moves: holding or freeing a price writes the same row, and changes nothing for her customers.
create function naturecare_private.showcase_follow_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'UPDATE' then
    for r in select s.id store, pg_catalog.jsonb_object_agg(x.product_id, x.amount) saved
      from moved x join was o on o.membership_id = x.membership_id and o.product_id = x.product_id and o.amount is distinct from x.amount
      join public.marketer_memberships m on m.id = x.membership_id and m.status = 'approved'
      join public.seller_stores s on s.seller_auth_id = m.auth_user_id and s.published_revision > 0 group by s.id order by s.id loop
      perform naturecare_private.showcase_follow_prices(r.store, r.saved);
    end loop;
    return null;
  end if;
  for r in select s.id store, pg_catalog.jsonb_object_agg(x.product_id, case when tg_op = 'DELETE' then null else x.amount end) saved
    from moved x join public.marketer_memberships m on m.id = x.membership_id and m.status = 'approved'
    join public.seller_stores s on s.seller_auth_id = m.auth_user_id and s.published_revision > 0 group by s.id order by s.id loop
    perform naturecare_private.showcase_follow_prices(r.store, r.saved);
  end loop;
  return null;
end $$;
create function naturecare_private.showcase_follow_supervisor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'UPDATE' then
    for r in select s.id store, pg_catalog.jsonb_object_agg(x.product_id, x.amount) saved
      from moved x join was o on o.user_id = x.user_id and o.product_id = x.product_id and o.amount is distinct from x.amount
      join public.seller_stores s on s.seller_auth_id = x.user_id and s.published_revision > 0 group by s.id order by s.id loop
      perform naturecare_private.showcase_follow_prices(r.store, r.saved);
    end loop;
    return null;
  end if;
  for r in select s.id store, pg_catalog.jsonb_object_agg(x.product_id, case when tg_op = 'DELETE' then null else x.amount end) saved
    from moved x join public.seller_stores s on s.seller_auth_id = x.user_id and s.published_revision > 0 group by s.id order by s.id loop
    perform naturecare_private.showcase_follow_prices(r.store, r.saved);
  end loop;
  return null;
end $$;
revoke all on function naturecare_private.showcase_follow_prices(uuid, jsonb), naturecare_private.showcase_follow_member(),
  naturecare_private.showcase_follow_supervisor() from public, anon, authenticated;

create trigger showcase_follow_insert after insert on naturecare_private.marketer_saved_profits
  referencing new table as moved for each statement execute function naturecare_private.showcase_follow_member();
create trigger showcase_follow_update after update on naturecare_private.marketer_saved_profits
  referencing old table as was new table as moved for each statement execute function naturecare_private.showcase_follow_member();
create trigger showcase_follow_delete after delete on naturecare_private.marketer_saved_profits
  referencing old table as moved for each statement execute function naturecare_private.showcase_follow_member();
create trigger showcase_follow_insert after insert on naturecare_private.supervisor_saved_profits
  referencing new table as moved for each statement execute function naturecare_private.showcase_follow_supervisor();
create trigger showcase_follow_update after update on naturecare_private.supervisor_saved_profits
  referencing old table as was new table as moved for each statement execute function naturecare_private.showcase_follow_supervisor();
create trigger showcase_follow_delete after delete on naturecare_private.supervisor_saved_profits
  referencing old table as moved for each statement execute function naturecare_private.showcase_follow_supervisor();

-- What a publish writes: every SKU she sells now, and those she had published that wait for a price, at the profit saved now.
create function naturecare_private.showcase_consented_prices(p_lines jsonb, p_prices jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare was jsonb := coalesce(p_prices, '{}'::jsonb) || '{}'::jsonb; r jsonb;
begin
  select coalesce(pg_catalog.jsonb_object_agg(s.sku ->> 'id', s.sku -> 'profit'), '{}'::jsonb) into r from (
    select sku from pg_catalog.jsonb_array_elements(p_lines) l
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0 then l -> 'skus'
      else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', l -> 'id', 'profit', l -> 'profit',
        'ok', l ->> 'status' = 'ready')) end) sku
    where l ->> 'status' <> 'hidden' and ((sku ->> 'ok')::boolean or was ? (sku ->> 'id'))) s;
  return r;
end $$;
revoke all on function naturecare_private.showcase_consented_prices(jsonb, jsonb) from public, anon, authenticated;

-- Is there a piece of it to give? Its own decision first, then the pieces of every warehouse, as the options of a card count
-- them; a sachet is also in the boxes an order would open. An area that runs short is still refused with its reason at the
-- order (check_priced_lines).
create function naturecare_private.showcase_gift_in_stock(p_product uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.product_availability a where a.product_id = p_product and a.mode = 'manual'
      and a.state in ('out', 'unavailable'))
    and (coalesce((select not availability_gate from public.commerce_settings where id), true)
      or exists (select 1 from public.products p cross join lateral (values (p.id), (p.pack_of)) u(id)
        where p.id = p_product and u.id is not null
          and (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = u.id)
            - (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = u.id) > 0))
$$;
revoke all on function naturecare_private.showcase_gift_in_stock(uuid) from public, anon, authenticated;

create or replace function naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare out jsonb := '[]'; o jsonb; l jsonb; g jsonb; sku jsonb; price numeric; profit numeric; cut numeric; row_out jsonb;
  status text; reason text; buy integer; free_cost numeric;
begin
  for o in select value from pg_catalog.jsonb_array_elements(coalesce(p_offers, '[]')) loop
    l := null; g := null;
    select e into l from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'product_id';
    price := (l ->> 'customer_price')::numeric;
    profit := (l ->> 'profit')::numeric;
    row_out := pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind', 'product_id', o -> 'product_id',
      'customer_price', price, 'profit', profit);
    status := null; reason := null;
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
      if o ->> 'kind' = 'gift' then
        select e into g from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'gift_product_id';
      end if;
      free_cost := case when o ->> 'kind' = 'gift' then (g ->> 'price')::numeric else (l ->> 'price')::numeric end;
      row_out := row_out || pg_catalog.jsonb_build_object('pieces', buy + 1, 'offer_price', price * buy, 'free_cost', free_cost,
        'profit_after', profit * buy - free_cost);
      if o ->> 'kind' = 'gift' then
        -- Her store names and shows the gift, so its customers must see it there; and there must be a piece to give.
        if coalesce(g ->> 'status', '') not in ('ready', 'partial') then reason := 'gift_not_visible'; end if;
        if not naturecare_private.showcase_gift_in_stock((o ->> 'gift_product_id')::uuid) then reason := 'gift_out'; end if;
      end if;
      -- Never below her profit on the paid pieces, a gift or a free piece of the same product.
      if profit * buy - free_cost < 0 then
        status := case when o ->> 'kind' = 'gift' then 'gift_over_profit' else 'free_over_profit' end; reason := null;
      end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; reason := null; end if;
    -- What she decided comes before what the numbers say; an end that passed comes before a pause.
    if o -> 'paused' = 'true'::jsonb then reason := 'paused'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; reason := null; end if;
    if o -> 'draft' = 'true'::jsonb then reason := 'draft'; end if;
    -- `reason` is newer than the installed apps, which read any status they do not know as «ready»: with a reason, `status`
    -- says what they understand, that her customers do not see the offer.
    out := out || pg_catalog.jsonb_build_array(row_out || case when reason is null
      then pg_catalog.jsonb_build_object('status', coalesce(status, 'ok'))
      else pg_catalog.jsonb_build_object('status', 'not_visible', 'reason', reason) end);
  end loop;
  return out;
end $$;

-- What a publish puts in her store: the offers that hold, and those already there exactly as she has them now, which only
-- wait (a profit that fell, a gift that ran out, her own pause): every read withholds them until they hold again. Without
-- the second part, a price saved in the gallery would read as an unpublished change, and a new cover would drop the offer.
create function naturecare_private.showcase_publishable(p_draft jsonb, p_checks jsonb, p_published jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p_draft - 'identity') || pg_catalog.jsonb_build_object('offers', coalesce((
    select pg_catalog.jsonb_agg(o order by n) from pg_catalog.jsonb_array_elements(coalesce(p_draft -> 'offers', '[]')) with ordinality x(o, n)
    where o -> 'draft' is distinct from 'true'::jsonb
      and (exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_checks, '[]')) c
          where c ->> 'id' = o ->> 'id' and c ->> 'status' in ('ok', 'needs_order_profit'))
        or exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_published -> 'offers', '[]')) w where w = o))), '[]'::jsonb))
$$;
revoke all on function naturecare_private.showcase_publishable(jsonb, jsonb, jsonb) from public, anon, authenticated;

-- Her published offers against what her store sells now, from a catalogue that holds at least their products and gifts.
create function naturecare_private.showcase_published_checks(sc public.seller_showcases, p_catalog jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare offers jsonb := coalesce(sc.published -> 'offers', '[]'); hidden jsonb := coalesce(sc.published -> 'hidden', '[]'); ids text[]; part jsonb;
begin
  if offers = '[]'::jsonb then return offers; end if;
  select array_agg(distinct i) into ids from pg_catalog.jsonb_array_elements(offers) o
    cross join lateral (values (o ->> 'product_id'), (o ->> 'gift_product_id')) v(i) where i is not null;
  select pg_catalog.jsonb_build_object('products', coalesce(pg_catalog.jsonb_agg(card), '[]')) into part
  from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) card where card ->> 'id' = any(ids);
  return naturecare_private.showcase_offer_checks(offers, naturecare_private.showcase_lines(part, sc.prices, sc.prices, hidden, hidden, true));
end $$;
revoke all on function naturecare_private.showcase_published_checks(public.seller_showcases, jsonb) from public, anon, authenticated;

-- An offer of hers that stopped by itself: one row while it is stopped, so she hears of it once.
create table naturecare_private.showcase_offer_stops (
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  offer_id text not null,
  reason text not null,
  stopped_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (store_id, offer_id)
);
alter table naturecare_private.showcase_offer_stops enable row level security;
revoke all on naturecare_private.showcase_offer_stops from public, anon, authenticated;

-- Compares her published offers with what holds now, as herself. Returns those that stopped since the last look.
create function naturecare_private.showcase_offers_settle() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare seller jsonb; s public.seller_stores; sc public.seller_showcases; r record; fresh jsonb := '[]'; n integer; title text; body text;
begin
  seller := naturecare_private.showcase_seller();
  select * into s from public.seller_stores where seller_auth_id = (seller ->> 'auth')::uuid and published_revision > 0;
  if s.id is null then return fresh; end if;
  select * into sc from public.seller_showcases where store_id = s.id;
  if coalesce(sc.published -> 'offers', '[]') = '[]'::jsonb then
    delete from naturecare_private.showcase_offer_stops where store_id = s.id;
    return fresh;
  end if;
  for r in select c ->> 'id' id, coalesce(c ->> 'reason', c ->> 'status') status, c ->> 'kind' kind, coalesce(p.family_name, p.name) product
    from pg_catalog.jsonb_array_elements(naturecare_private.showcase_published_checks(sc,
      naturecare_private.storefront_catalog_of(array(select distinct v::uuid from pg_catalog.jsonb_array_elements(sc.published -> 'offers') o
        cross join lateral (values (o ->> 'product_id'), (o ->> 'gift_product_id')) i(v) where v is not null)))) c
    left join public.products p on p.id = (c ->> 'product_id')::uuid order by 1 loop
    if r.status in ('ok', 'needs_order_profit', 'ended', 'paused', 'draft') then
      delete from naturecare_private.showcase_offer_stops where store_id = s.id and offer_id = r.id;
      continue;
    end if;
    insert into naturecare_private.showcase_offer_stops(store_id, offer_id, reason) values (s.id, r.id, r.status)
      on conflict (store_id, offer_id) do nothing;
    get diagnostics n = row_count;
    if n = 0 then
      update naturecare_private.showcase_offer_stops set reason = r.status where store_id = s.id and offer_id = r.id and reason <> r.status;
      continue;
    end if;
    fresh := fresh || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', r.id, 'reason', r.status, 'product', r.product));
    -- A notice's title holds 160 characters (leader_notices), and a product's name may be longer.
    title := left('توقّف عرضكِ على ' || coalesce(r.product, 'أحد منتجاتكِ'), 160);
    body := case r.status
      when 'too_deep' then 'الخصم أكبر من ربحكِ الحالي. خفّفي الخصم من «عروضي» أو حدّثي سعر المنتج من معرض المنتجات.'
      when 'gift_over_profit' then 'ربحكِ من القطع المدفوعة لا يغطي الهدية. اختاري هدية أخرى أو كمية أعلى من «عروضي».'
      when 'free_over_profit' then 'ربحكِ من القطع المدفوعة لا يغطي القطعة المجانية. اختاري كمية أعلى من «عروضي».'
      when 'gift_out' then 'نفدت الهدية. اختاري هدية متوفرة من «عروضي».'
      when 'gift_not_visible' then 'الهدية لم تعد ظاهرة في متجركِ. سعّريها أو اختاري غيرها من «عروضي».'
      else 'المنتج لم يعد ظاهراً في متجركِ. سعّريه من معرض المنتجات ليعود العرض.' end || ' المنتج نفسه لا يتأثر، وإعداد العرض محفوظ.';
    if seller ->> 'role' = 'marketer' then
      insert into naturecare_private.marketer_notices(member_id, kind, title, body, target)
      values ((seller ->> 'member')::uuid, 'system', title, body, 'showcase');
    else
      insert into naturecare_private.leader_notices(user_id, kind, title, body, ref_id, dedupe_key)
      values (s.seller_auth_id, 'showcase', title, body, s.id,
        'showcase-offer-stop:' || s.id || ':' || r.id || ':' || extract(epoch from pg_catalog.clock_timestamp())::text)
      on conflict (dedupe_key) do nothing;
    end if;
  end loop;
  delete from naturecare_private.showcase_offer_stops x where x.store_id = s.id
    and not exists (select 1 from pg_catalog.jsonb_array_elements(sc.published -> 'offers') o where o ->> 'id' = x.offer_id);
  return fresh;
end $$;
revoke all on function naturecare_private.showcase_offers_settle() from public, anon, authenticated;

create or replace function public.showcase_open() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores;
begin
  -- Two statements: the stable state reads a snapshot taken after the store exists.
  s := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  -- An offer the administration's prices or the stock stopped is explained when she comes.
  if s.published_revision > 0 then perform naturecare_private.showcase_offers_settle(); end if;
  return naturecare_private.showcase_state(s.id);
end $$;

-- Pause, resume or delete one offer: in her draft and in her store at once, and nothing else of her draft is published.
create function public.showcase_offer_action(p_offer text, p_action text, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller()); sc public.seller_showcases; o jsonb;
begin
  if p_action is null or p_action not in ('pause', 'resume', 'delete') then raise exception 'راجعي الإجراء على العرض'; end if;
  -- The store before its showcase, as showcase_publish locks them.
  perform 1 from public.seller_stores where id = s.id for key share;
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  select value into o from pg_catalog.jsonb_array_elements(coalesce(sc.draft -> 'offers', '[]')) where value ->> 'id' = p_offer;
  if o is null then raise exception 'لم يعد هذا العرض موجوداً'; end if;
  if p_action = 'resume' and (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then
    raise exception 'انتهى موعد هذا العرض. اختاري موعداً جديداً ثم فعّليه.';
  end if;
  update public.seller_showcases set draft = naturecare_private.showcase_offer_changed(sc.draft, p_offer, p_action),
    published = case when sc.published is null then null else naturecare_private.showcase_offer_changed(sc.published, p_offer, p_action) end,
    draft_revision = draft_revision + 1, updated_at = now() where store_id = s.id;
  if s.published_revision > 0 then perform naturecare_private.showcase_offers_settle(); end if;
  return naturecare_private.showcase_state(s.id);
end $$;
create function naturecare_private.showcase_offer_changed(p_doc jsonb, p_offer text, p_action text) returns jsonb
language sql immutable set search_path = '' as $$
  select p_doc || pg_catalog.jsonb_build_object('offers', coalesce((
    select pg_catalog.jsonb_agg(case when o ->> 'id' <> p_offer then o when p_action = 'pause' then o || '{"paused":true}' else o - 'paused' end order by n)
    from pg_catalog.jsonb_array_elements(coalesce(p_doc -> 'offers', '[]')) with ordinality x(o, n)
    where not (p_action = 'delete' and o ->> 'id' = p_offer)), '[]'::jsonb))
$$;
revoke all on function naturecare_private.showcase_offer_changed(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.showcase_offer_action(text, text, integer) from public, anon;
grant execute on function public.showcase_offer_action(text, text, integer) to authenticated;

-- The definitions installed now, with the few words that change. Any other definition than the expected one stops here.
do $patch$
declare fn regprocedure; src text; marker text; replacement text; expected integer;
begin
  for fn, marker, replacement, expected in select * from (values
    ('naturecare_private.showcase_changes(public.seller_stores,public.seller_showcases,jsonb)'::regprocedure,
      $o$c ->> 'status' not in ('ok', 'needs_order_profit')$o$, $n$c ->> 'status' not in ('ok', 'needs_order_profit') and coalesce(c ->> 'reason', '') not in ('paused', 'draft')$n$, 1),
    ('naturecare_private.showcase_changes(public.seller_stores,public.seller_showcases,jsonb)'::regprocedure,
      $o$showcase_publishable(sc.draft, checks)$o$, $n$showcase_publishable(sc.draft, checks, sc.published)$n$, 1),
    ('naturecare_private.showcase_changes(public.seller_stores,public.seller_showcases,jsonb)'::regprocedure,
      $o$showcase_next_prices(p_lines)$o$, $n$showcase_consented_prices(p_lines, sc.prices)$n$, 1),
    ('public.showcase_publish(integer)'::regprocedure,
      $o$showcase_publishable(sc.draft, state -> 'offer_checks')$o$, $n$showcase_publishable(sc.draft, state -> 'offer_checks', sc.published)$n$, 1),
    ('public.showcase_publish(integer)'::regprocedure,
      $o$showcase_next_prices(state -> 'products')$o$, $n$showcase_consented_prices(state -> 'products', sc.prices)$n$, 1),
    ('public.showcase_publish(integer)'::regprocedure,
      $o$' بلا ربح صالح لا يراه زبائنكِ. أضيفي ربحاً لنشره من «معرض الزبائن».'$o$,
      $n$' بلا سعر صالح لا يراه زبائنكِ. سعّريه من «أسعار زبائني» في معرض المنتجات ثم انشريه.'$n$, 1),
    ('naturecare_private.showcase_state(uuid)'::regprocedure,
      $o$'changes', naturecare_private.showcase_changes(s, sc, lines));$o$,
      $n$'changes', naturecare_private.showcase_changes(s, sc, lines))
    -- Only a store with offers of its own hears of them: every other answer stays the very one the installed apps read.
    || case when coalesce(sc.published -> 'offers', '[]'::jsonb) = '[]'::jsonb then '{}'::jsonb
      else pg_catalog.jsonb_build_object('published_offer_checks', naturecare_private.showcase_published_checks(sc, catalog)) end;$n$, 1),
    ('naturecare_private.showcase_offers(jsonb,jsonb)'::regprocedure,
      $o$if v ->> 'product_id' = any(seen_products) then raise exception 'عرض واحد منكِ لكل منتج'; end if;
    seen_products := seen_products || (v ->> 'product_id');$o$,
      $n$-- A copy she is still preparing does not compete with the offer it came from.
    if v -> 'draft' is distinct from 'true'::jsonb then
      if v ->> 'product_id' = any(seen_products) then raise exception 'عرض واحد منكِ لكل منتج'; end if;
      seen_products := seen_products || (v ->> 'product_id');
    end if;$n$, 1),
    ('naturecare_private.showcase_offers(jsonb,jsonb)'::regprocedure,
      $o$'ends_at', case when ends is null then null else pg_catalog.to_jsonb(ends) end);$o$,
      $n$'ends_at', case when ends is null then null else pg_catalog.to_jsonb(ends) end)
      || case when v -> 'paused' = 'true'::jsonb then '{"paused":true}'::jsonb else '{}'::jsonb end
      || case when v -> 'draft' = 'true'::jsonb then '{"draft":true}'::jsonb else '{}'::jsonb end;$n$, 1),
    -- A single saved profit (order preparation, an older app) tells her too when it stops an offer.
    ('public.marketer_save_profit(uuid,numeric)'::regprocedure,
      $o$    return;
  end if;$o$, $n$    perform naturecare_private.showcase_offers_settle();
    return;
  end if;$n$, 1),
    ('public.marketer_save_profit(uuid,numeric)'::regprocedure,
      $o$on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  end if;$o$, $n$on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  end if;
  perform naturecare_private.showcase_offers_settle();$n$, 1)
  ) x loop
    src := pg_catalog.pg_get_functiondef(fn);
    if length(src) - length(replace(src, marker, '')) <> expected * length(marker) then
      raise exception 'Unexpected definition of %', fn;
    end if;
    execute replace(src, marker, replacement);
  end loop;
end $patch$;

drop function naturecare_private.showcase_publishable(jsonb, jsonb);
drop function naturecare_private.showcase_next_prices(jsonb);
notify pgrst, 'reload schema';
