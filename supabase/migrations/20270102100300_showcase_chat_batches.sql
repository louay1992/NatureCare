-- Batch the records behind the supervisor's team list and the replies in a chat
-- page. Keep the existing single-record signatures and all access checks.
begin;

-- The same decision as showcase_gift_in_stock for every distinct gift SKU.
-- A pack can cover its sachet. Do not mix the stock of the two.
create function naturecare_private.showcase_gift_map(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  with asked as (select distinct unnest(p_ids) id),
  components as materialized (
    select a.id, u.sku from asked a join public.products p on p.id = a.id
    cross join lateral (values (p.id),(p.pack_of)) u(sku) where u.sku is not null
  ), skus as (select distinct sku from components),
  available as (
    select s.product_id sku, sum(s.qty) qty from public.stock s join skus k on k.sku = s.product_id group by s.product_id
  ), reserved as (
    select r.product_id sku, sum(r.qty) qty from public.stock_reservations r join skus k on k.sku = r.product_id group by r.product_id
  ), covered as (
    select distinct c.id from components c join available s using(sku) left join reserved r using(sku)
    where s.qty > coalesce(r.qty,0)
  )
  select coalesce(jsonb_object_agg(a.id,true),'{}'::jsonb) from asked a
    left join covered c using(id)
    left join public.product_availability x on x.product_id = a.id
  where a.id is not null and (x.mode = 'manual' and x.state in ('out','unavailable')) is not true
    and (coalesce((select not availability_gate from public.commerce_settings where id),true) or c.id is not null)
$$;

-- The grading and publishing rules are unchanged. Only the source of the
-- stock decision changes: a JSON lookup instead of a SELECT for each gift.
create function naturecare_private.showcase_offer_results(p_offers jsonb, p_lines jsonb, p_gifts jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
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
        if not coalesce(p_gifts ? ((o ->> 'gift_product_id')::uuid)::text,false) then reason := 'gift_out'; end if;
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

create or replace function naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select naturecare_private.showcase_offer_results(p_offers,p_lines,
    case when cardinality(g.ids) = 0 then '{}'::jsonb else naturecare_private.showcase_gift_map(g.ids) end)
  from (select array(select (o->>'gift_product_id')::uuid from jsonb_array_elements(p_offers) o where o->>'kind' = 'gift') ids) g
$$;

create function naturecare_private.showcase_changes_from_stock(s public.seller_stores,
  sc public.seller_showcases, p_lines jsonb, p_gifts jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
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
  checks := naturecare_private.showcase_offer_results(sc.draft -> 'offers', p_lines, p_gifts);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'status', c -> 'status')), '[]') into blocked
  from pg_catalog.jsonb_array_elements(checks) c where c ->> 'status' not in ('ok', 'needs_order_profit') and coalesce(c ->> 'reason', '') not in ('paused', 'draft');
  arrangement := naturecare_private.showcase_publishable(sc.draft, checks, sc.published) is distinct from sc.published;
  pending := naturecare_private.showcase_consented_prices(p_lines, sc.prices) is distinct from sc.prices;
  n := pg_catalog.jsonb_array_length(fields) + pg_catalog.jsonb_array_length(published) + pg_catalog.jsonb_array_length(prices)
    + pg_catalog.jsonb_array_length(withdrawn) + case when arrangement then 1 else 0 end;
  if n = 0 and pending then n := 1; end if;
  return pg_catalog.jsonb_build_object('identity', fields, 'published', published, 'prices', prices, 'withdrawn', withdrawn,
    'arrangement', arrangement, 'unpublished', unpublished, 'offers_blocked', blocked, 'count', n);
end $$;

create or replace function naturecare_private.showcase_changes(s public.seller_stores,
  sc public.seller_showcases, p_lines jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select naturecare_private.showcase_changes_from_stock(s,sc,p_lines,naturecare_private.showcase_gift_map(
    array(select (o->>'gift_product_id')::uuid from jsonb_array_elements(sc.draft->'offers') o where o->>'kind' = 'gift')))
$$;

create function naturecare_private.showcase_numbers_from_batch(s public.seller_stores,
  sc public.seller_showcases, p_catalog jsonb, p_saved jsonb, p_gifts jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare lines jsonb := naturecare_private.showcase_lines(p_catalog, p_saved,
  sc.prices, sc.draft -> 'hidden', sc.published -> 'hidden', s.published_revision > 0);
begin
  return pg_catalog.jsonb_build_object(
    'counts', (select pg_catalog.jsonb_build_object(
      'live', count(*) filter (where (l ->> 'live')::boolean),
      'ready', count(*) filter (where l ->> 'status' = 'ready'),
      'partial', count(*) filter (where l ->> 'status' = 'partial'),
      'no_profit', count(*) filter (where l ->> 'status' = 'no_profit'),
      'over_ceiling', count(*) filter (where l ->> 'status' = 'over_ceiling'),
      'hidden', count(*) filter (where l ->> 'status' = 'hidden')) from pg_catalog.jsonb_array_elements(lines) l),
    'changes', (naturecare_private.showcase_changes_from_stock(s, sc, lines, p_gifts) ->> 'count')::integer);
end $$;

-- Only approved members with a showcase need pricing information. Suspended
-- memberships retain the old metadata and customer count but never the prices.
create or replace function public.supervisor_team_showcases(p_team uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); first uuid; catalog jsonb; rows jsonb;
begin
  select id into first from public.marketer_memberships where team_id = t.id and status = 'approved' order by id limit 1;
  if first is not null then
    perform naturecare_private.team_view_begin(first);
    catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
  end if;
  with members as materialized (
    select m.id, m.name, m.status, s.id store_id, s store, sc showcase,
      (m.status = 'approved' and catalog is not null and sc.store_id is not null) priced
    from public.marketer_memberships m
      left join public.seller_stores s on s.seller_auth_id = m.auth_user_id
      left join public.seller_showcases sc on sc.store_id = s.id
    where m.team_id = t.id and m.status in ('approved','suspended')
  ), customers as (
    select l.store_id, count(*) n from public.customer_links l
    join members m on m.store_id = l.store_id
    where l.ended_at is null group by l.store_id
  ), profits as (
    select p.membership_id, jsonb_object_agg(p.product_id,p.amount) saved
    from naturecare_private.marketer_saved_profits p join members m on m.id = p.membership_id and m.priced
    group by p.membership_id
  ), gifts as materialized (
    select naturecare_private.showcase_gift_map(array(
      select distinct (o->>'gift_product_id')::uuid from members m
      cross join lateral jsonb_array_elements((m.showcase).draft->'offers') o
      where m.priced and o->>'kind' = 'gift'
    )) available
  ), summary as materialized (
    select m.id, m.name, m.status, naturecare_private.team_store(m.store) store, (m.showcase).updated_at updated_at,
      coalesce(c.n,0) customers, case when m.priced then naturecare_private.showcase_numbers_from_batch(
        m.store,m.showcase,catalog,coalesce(p.saved,'{}'::jsonb),g.available) end numbers
    from members m left join customers c using(store_id) left join profits p on p.membership_id = m.id cross join gifts g
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'status',s.status,'store',s.store,
    'updated_at',s.updated_at,'counts',s.numbers->'counts','changes',(s.numbers->>'changes')::integer,
    'customers',s.customers) order by s.name,s.id),'[]'::jsonb) into rows from summary s;
  return jsonb_build_object('team',jsonb_build_object('id',t.id,'name',t.name),'members',rows);
end $$;

-- Reuse each member's profits for both calculations. Preserve the existing
-- rollback of the preview and do not write a real team price.
create or replace function public.supervisor_price_impact(p_team uuid, p_plan jsonb, p_revision text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  review jsonb := public.supervisor_price_plan(p_team, p_plan, p_revision);
  warn numeric := coalesce((select s.customer_rise_warn from public.commerce_settings s where s.id), 10);
  viewer uuid; before_catalog jsonb; after_catalog jsonb; pairs jsonb := '[]'; m record;
  live jsonb; hidden jsonb; published jsonb; draft jsonb;
  empty jsonb := '{"products":[],"summary":{"products":0,"members":0,"rising":0,"withdrawn":0,"withdrawn_members":0,"partial":0}}';
begin
  select id into viewer from public.marketer_memberships where team_id = p_team and status = 'approved' order by id limit 1;
  if viewer is null or not exists (select 1 from pg_catalog.jsonb_array_elements(review -> 'rows') r
      where not (r ->> 'protected')::boolean and (r ->> 'before') is distinct from (r ->> 'after')) then
    return pg_catalog.jsonb_build_object('warn', warn, 'draft', empty) || empty;
  end if;

  perform naturecare_private.team_view_begin(viewer);
  before_catalog := naturecare_private.storefront_catalog();
  perform naturecare_private.team_view_end();
  begin
    perform public.supervisor_price_apply(p_team, p_plan, review ->> 'revision');
    perform naturecare_private.team_view_begin(viewer);
    after_catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
    raise sqlstate 'NCDRY';
  exception when sqlstate 'NCDRY' then null;
  end;

  for m in
    with savings as (
      select p.membership_id, jsonb_object_agg(p.product_id,p.amount) saved
      from naturecare_private.marketer_saved_profits p
      join public.marketer_memberships a on a.id = p.membership_id and a.team_id = p_team and a.status = 'approved'
      group by p.membership_id
    )
    select mm.id, st.status, st.published_revision, sc.prices, sc.draft, sc.published, coalesce(v.saved,'{}'::jsonb) saved
    from public.marketer_memberships mm
    join public.seller_stores st on st.seller_auth_id = mm.auth_user_id
    join public.seller_showcases sc on sc.store_id = st.id
    left join savings v on v.membership_id = mm.id
    where mm.team_id = p_team and mm.status = 'approved' and st.status in ('draft', 'active') loop
    live := m.published -> 'hidden';
    if m.status = 'active' and m.published_revision > 0 then
      pairs := pairs || naturecare_private.showcase_impact_pairs('published', m.id,
        naturecare_private.showcase_lines(before_catalog, '{}', m.prices, live, live, true),
        naturecare_private.showcase_lines(after_catalog, '{}', m.prices, live, live, true));
    end if;
    hidden := m.draft -> 'hidden';
    pairs := pairs || naturecare_private.showcase_impact_pairs('draft', m.id,
      naturecare_private.showcase_lines(before_catalog, m.saved, m.prices, hidden, live,
        m.published_revision > 0),
      naturecare_private.showcase_lines(after_catalog, m.saved, m.prices, hidden, live,
        m.published_revision > 0));
  end loop;

  published := naturecare_private.showcase_impact_report(pairs, 'published', review -> 'rows', warn);
  draft := naturecare_private.showcase_impact_report(pairs, 'draft', review -> 'rows', warn);
  return pg_catalog.jsonb_build_object('warn', warn, 'draft', draft) || published;
end $$;

-- Both single sends and lists serialize the same whitelisted fields. Even a
-- corrupt reply pointer must never expose a different room.
create function naturecare_private.customer_chat_message_with_reply(
  p_m naturecare_private.customer_chat_messages, p_side text, p_products jsonb,
  r naturecare_private.customer_chat_messages) returns jsonb
language plpgsql stable set search_path = '' as $$
declare card jsonb; now_state jsonb; reply jsonb;
begin
  if r.id = p_m.reply_to and r.room_id = p_m.room_id then
      reply := pg_catalog.jsonb_build_object('id', r.id, 'mine', r.sender = p_side, 'body', pg_catalog.left(r.body, 120),
        'product', r.product ->> 'name');
  end if;
  if p_m.product is not null then
    card := naturecare_private.customer_chat_card(p_products, p_m.product ->> 'product_id', p_m.product ->> 'option_id');
    now_state := case when card is null or card ? 'option_missing' then '{"state":"hidden","price":null}'::jsonb
      else pg_catalog.jsonb_build_object('state', case when (card ->> 'available')::boolean then 'available' else 'sold_out' end,
        'price', card -> 'price') end;
  end if;
  return pg_catalog.jsonb_build_object('id', p_m.id, 'seq', p_m.seq, 'mine', p_m.sender = p_side, 'at', p_m.created_at,
      'body', p_m.body, 'reply', reply,
      'product', case when p_m.product is null then null else p_m.product || pg_catalog.jsonb_build_object('now', now_state) end)
    || case when p_m.sender = p_side then pg_catalog.jsonb_build_object('key', p_m.key) else '{}'::jsonb end;
end $$;

create or replace function naturecare_private.customer_chat_message_json(
  p_m naturecare_private.customer_chat_messages, p_side text, p_products jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_messages;
begin
  if p_m.reply_to is not null then
    select * into r from naturecare_private.customer_chat_messages where id = p_m.reply_to and room_id = p_m.room_id;
  end if;
  return naturecare_private.customer_chat_message_with_reply(p_m,p_side,p_products,r);
end $$;

create or replace function naturecare_private.customer_chat_list(p_room naturecare_private.customer_chat_rooms,
  p_side text, p_after bigint, p_before bigint, p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  top bigint := p_room.seq; delta boolean := false; rows naturecare_private.customer_chat_messages[]; products jsonb;
  out jsonb; more boolean;
begin
  if p_after is not null and p_after >= 0 and p_after <= top and top - p_after <= 200 then
    delta := true;
    select coalesce(array_agg(x order by x.seq), '{}') into rows from naturecare_private.customer_chat_messages x
      where x.room_id = p_room.id and x.seq > p_after and x.seq <= top;
    more := false;
  else
    select coalesce(array_agg(x order by x.seq), '{}') into rows from (select * from naturecare_private.customer_chat_messages y
        where y.room_id = p_room.id and y.seq <= top and (p_before is null or y.seq < p_before)
        order by y.seq desc limit n) x;
    more := exists (select 1 from naturecare_private.customer_chat_messages y where y.room_id = p_room.id
      and y.seq < coalesce((select min(r.seq) from unnest(rows) r), least(coalesce(p_before, top + 1), top + 1)));
  end if;
  if exists (select 1 from unnest(rows) r where r.product is not null) then
    products := naturecare_private.customer_chat_products(p_room.store_id,
      array(select distinct (r.product ->> 'product_id')::uuid from unnest(rows) r where r.product is not null));
  end if;
  select coalesce(jsonb_agg(naturecare_private.customer_chat_message_with_reply(m,p_side,products,r) order by m.seq),
    '[]'::jsonb) into out
  from unnest(rows) m left join naturecare_private.customer_chat_messages r
    on r.room_id = m.room_id and r.id = m.reply_to;
  return pg_catalog.jsonb_build_object('messages', out, 'delta', delta, 'more', more);
end $$;

revoke all on function naturecare_private.showcase_gift_map(uuid[]),
  naturecare_private.showcase_offer_results(jsonb,jsonb,jsonb),
  naturecare_private.showcase_changes_from_stock(public.seller_stores,public.seller_showcases,jsonb,jsonb),
  naturecare_private.showcase_numbers_from_batch(public.seller_stores,public.seller_showcases,jsonb,jsonb,jsonb),
  naturecare_private.customer_chat_message_with_reply(naturecare_private.customer_chat_messages,text,jsonb,naturecare_private.customer_chat_messages)
  from public, anon, authenticated;
commit;
