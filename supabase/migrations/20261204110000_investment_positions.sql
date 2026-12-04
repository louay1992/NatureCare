-- Investment section («استثماري»), second half: what the money in «محفظة استثماراتي» is put to work on.
--
--   1. Product terms in versions. A participation copies its cost, profit, currency, team policy and warehouses at
--      confirmation, so a later version never changes it.
--   2. Participations: «استثماري المختار» (pieces of one product), baskets (2-3 products, all or nothing) and
--      collective campaigns (shares of one batch). One pool per product: a sold piece is funded by one path only.
--   3. The sales engine. It reads orders from a scheduled job (no trigger on orders), keeps who sold each line as it
--      was at order time, links lines to the oldest eligible participation and records why a path was skipped.
--   4. Settlement: each link is paid once. Selected: cost + fixed profit per collected piece. Collective: cumulative
--      share of the batch, rounded down; closing pays the rounding remainder once.
--
-- Open financial decisions keep their most conservative behaviour (docs/investment/open-decisions.ar.md): no debt is
-- ever created, nothing is paid while settlement_enabled is false, early close needs early_close_enabled.
-- Lock order, always: engine (61382) -> product (61381) -> person (61372, inside invest_add).

-- ---------------------------------------------------------------------------------------------------------------
-- Product terms (versions)
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_terms(
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  version integer not null,
  enabled boolean not null,
  paused boolean not null default false,
  unit_cost numeric(12,2) not null check (unit_cost > 0),
  unit_profit numeric(12,2) not null check (unit_profit >= 0),
  currency text not null,
  min_pieces integer not null check (min_pieces >= 1),
  max_pieces integer not null,
  eligible_qty integer not null check (eligible_qty >= 0),
  reserve_qty integer not null default 0 check (reserve_qty >= 0),
  warehouse_ids uuid[] check (warehouse_ids is null or cardinality(warehouse_ids) > 0),
  team_policy text not null default 'inherit' check (team_policy in ('inherit','exclude','count')),
  effective_at timestamptz not null,
  note text check (note is null or length(note) <= 600),
  created_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (product_id, version),
  check (max_pieces >= min_pieces)
);
revoke all on naturecare_private.invest_terms from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Collective campaigns and baskets
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_campaigns(
  id uuid primary key,
  campaign_no bigint generated always as identity unique,
  title text not null check (length(btrim(title)) between 1 and 120),
  note text check (note is null or length(note) <= 600),
  status text not null default 'draft' check (status in ('draft','open','active','closed','cancelled')),
  product_id uuid not null references public.products(id),
  batch_qty integer not null check (batch_qty > 0),
  shares_total integer not null check (shares_total > 0),
  share_price numeric(12,2) not null check (share_price > 0),
  unit_cost numeric(12,2) not null check (unit_cost > 0),
  unit_profit numeric(12,2) not null check (unit_profit >= 0),
  currency text not null,
  min_shares integer not null default 1 check (min_shares >= 1),
  max_shares integer not null,
  opens_at timestamptz,
  closes_at timestamptz,
  warehouse_ids uuid[] check (warehouse_ids is null or cardinality(warehouse_ids) > 0),
  activated_at timestamptz,
  closed_at timestamptz,
  settled_units integer not null default 0,
  revision integer not null default 1,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The price of a share is exact, so the shares of a batch always add up to its cost.
  check (share_price * shares_total = batch_qty * unit_cost),
  check (max_shares between min_shares and shares_total),
  check (settled_units between 0 and batch_qty),
  check ((status in ('active','closed')) = (activated_at is not null) or status = 'cancelled')
);
create index invest_campaigns_product on naturecare_private.invest_campaigns(product_id) where status in ('open','active');
revoke all on naturecare_private.invest_campaigns from public, anon, authenticated;

create table naturecare_private.invest_baskets(
  id uuid primary key,
  basket_no bigint generated always as identity unique,
  title text not null check (length(btrim(title)) between 1 and 120),
  note text check (note is null or length(note) <= 600),
  status text not null default 'preview' check (status in ('preview','enabled','disabled')),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on naturecare_private.invest_baskets from public, anon, authenticated;

create table naturecare_private.invest_basket_items(
  basket_id uuid not null references naturecare_private.invest_baskets(id) on delete cascade,
  seq smallint not null,
  product_id uuid not null references public.products(id),
  pieces integer not null check (pieces > 0),
  primary key (basket_id, seq),
  unique (basket_id, product_id)
);
revoke all on naturecare_private.invest_basket_items from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Participations. The checks at the bottom are the conservation rules: principal is never returned twice.
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_positions(
  id uuid primary key,
  position_no bigint generated always as identity unique,
  user_id uuid not null,
  role text not null,
  model text not null check (model in ('selected','collective','basket')),
  status text not null check (status in ('held','active','completed','closed','cancelled')),
  product_id uuid not null references public.products(id),
  terms_id uuid references naturecare_private.invest_terms(id),
  terms_version integer,
  unit_cost numeric(12,2) not null check (unit_cost > 0),
  unit_profit numeric(12,2) not null check (unit_profit >= 0),
  currency text not null,
  pieces integer check (pieces > 0),
  shares integer check (shares > 0),
  principal numeric(14,2) not null check (principal > 0),
  team_policy text not null check (team_policy in ('exclude','count')),
  warehouse_ids uuid[],
  campaign_id uuid references naturecare_private.invest_campaigns(id),
  basket_id uuid references naturecare_private.invest_baskets(id),
  basket_buy uuid,
  confirmed_at timestamptz not null,
  settled_pieces integer not null default 0,
  recovered_principal numeric(14,2) not null default 0,
  realized_profit numeric(14,2) not null default 0,
  returned_principal numeric(14,2) not null default 0,
  revision integer not null default 1,
  closed_at timestamptz,
  close_reason text check (close_reason is null or length(close_reason) <= 300),
  check (model = 'collective' and campaign_id is not null and shares is not null and pieces is null and terms_id is null
      or model <> 'collective' and campaign_id is null and shares is null and pieces is not null and terms_id is not null),
  check ((model = 'basket') = (basket_id is not null) and (model = 'basket') = (basket_buy is not null)),
  check (status <> 'held' or model = 'collective'),
  check (model = 'collective' or (principal = pieces * unit_cost and settled_pieces between 0 and pieces
      and recovered_principal = settled_pieces * unit_cost and realized_profit = settled_pieces * unit_profit)),
  check (recovered_principal >= 0 and realized_profit >= 0 and returned_principal >= 0
      and recovered_principal + returned_principal <= principal),
  check (status <> 'completed' or recovered_principal = principal),
  check (status <> 'cancelled' or returned_principal = principal),
  check (status <> 'closed' or recovered_principal + returned_principal = principal)
);
create index invest_positions_user on naturecare_private.invest_positions(user_id, position_no desc);
create index invest_positions_product on naturecare_private.invest_positions(product_id) where status = 'active';
create index invest_positions_campaign on naturecare_private.invest_positions(campaign_id) where campaign_id is not null;
create index invest_positions_basket_buy on naturecare_private.invest_positions(basket_buy) where basket_buy is not null;
-- One live subscription per person in a campaign; she cancels it to change her shares while subscription is open.
create unique index invest_positions_one_subscription on naturecare_private.invest_positions(campaign_id, user_id)
  where campaign_id is not null and status <> 'cancelled';
revoke all on naturecare_private.invest_positions from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Sales as the engine sees them. No foreign key to orders or order lines: editing an order must never be blocked
-- by this section, and a removed line stays here as "void".
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_sale_items(
  item_id uuid primary key,
  order_id uuid not null,
  order_no bigint not null,
  product_id uuid not null,
  qty integer not null check (qty > 0),
  -- Pieces offered to every path and taken by none: a free company sale. They are not offered again.
  free_qty integer not null default 0 check (free_qty >= 0),
  source text not null,
  order_created_at timestamptz not null,
  state text not null default 'open' check (state in ('open','eligible','void')),
  eligible_at timestamptz,
  attribution text not null check (attribution in ('seller','company','review','personal')),
  attribution_version integer not null default 1,
  attribution_source text not null default 'order' check (attribution_source in ('order','admin')),
  seller_id uuid,
  seller_role text,
  supervisor_id uuid,
  team_id uuid,
  membership_id uuid,
  warehouse_id uuid,
  -- Why a void sale is void: order_cancelled, or written_off (a shipped order the carrier's money was given up on).
  void_reason text,
  first_seen_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (free_qty <= qty),
  check (attribution <> 'seller' or seller_id is not null)
);
create index invest_sale_items_order on naturecare_private.invest_sale_items(order_id);
create index invest_sale_items_open on naturecare_private.invest_sale_items(item_id) where state = 'open';
create index invest_sale_items_written_off on naturecare_private.invest_sale_items(item_id) where void_reason = 'written_off';
create index invest_sale_items_review on naturecare_private.invest_sale_items(item_id) where attribution = 'review' and state <> 'void';
revoke all on naturecare_private.invest_sale_items from public, anon, authenticated;

-- Who a sale belongs to, in versions. A correction adds a version; earlier ones are never rewritten.
create table naturecare_private.invest_sale_attributions(
  item_id uuid not null references naturecare_private.invest_sale_items(item_id),
  version integer not null,
  attribution text not null check (attribution in ('seller','company','review','personal')),
  seller_id uuid,
  seller_role text,
  supervisor_id uuid,
  team_id uuid,
  membership_id uuid,
  source text not null check (source in ('order','admin')),
  note text check (note is null or length(note) <= 600),
  -- The order recorded no team for this seller, so the team and supervisor are hers at the time of the correction.
  team_at_correction boolean not null default false,
  actor uuid,
  at timestamptz not null default clock_timestamp(),
  primary key (item_id, version)
);
revoke all on naturecare_private.invest_sale_attributions from public, anon, authenticated;

create table naturecare_private.invest_runs(
  id uuid primary key default gen_random_uuid(),
  run_no bigint generated always as identity unique,
  mode text not null check (mode in ('closed_days','now')),
  cutoff timestamptz not null,
  at timestamptz not null default clock_timestamp(),
  by uuid,
  links integer not null default 0,
  pieces integer not null default 0,
  principal numeric(14,2) not null default 0,
  profit numeric(14,2) not null default 0,
  positions integer not null default 0
);
revoke all on naturecare_private.invest_runs from public, anon, authenticated;

-- A link gives pieces of one sale line to one path: a participation (selected, basket) or a campaign batch.
create table naturecare_private.invest_links(
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references naturecare_private.invest_sale_items(item_id),
  position_id uuid references naturecare_private.invest_positions(id),
  campaign_id uuid references naturecare_private.invest_campaigns(id),
  product_id uuid not null,
  qty integer not null check (qty > 0),
  status text not null default 'reserved' check (status in ('reserved','eligible','settled','released','disputed')),
  created_at timestamptz not null default clock_timestamp(),
  eligible_at timestamptz,
  settled_at timestamptz,
  run_id uuid references naturecare_private.invest_runs(id),
  closed_at timestamptz,
  reason text,
  check (num_nonnulls(position_id, campaign_id) = 1),
  check ((status in ('settled','disputed')) = (run_id is not null)),
  check (status <> 'eligible' or eligible_at is not null)
);
create index invest_links_item on naturecare_private.invest_links(item_id);
create index invest_links_position on naturecare_private.invest_links(position_id, status) where position_id is not null;
create index invest_links_campaign on naturecare_private.invest_links(campaign_id, status) where campaign_id is not null;
create index invest_links_due on naturecare_private.invest_links(eligible_at) where status = 'eligible';
create index invest_links_run on naturecare_private.invest_links(run_id) where run_id is not null;
-- One live link per line and path, so the same piece is never linked twice to the same participation.
create unique index invest_links_one_live on naturecare_private.invest_links(item_id, (coalesce(position_id, campaign_id)))
  where status in ('reserved','eligible');
revoke all on naturecare_private.invest_links from public, anon, authenticated;

-- Why a path with waiting pieces did not take a sale, under one attribution version.
create table naturecare_private.invest_link_skips(
  item_id uuid not null references naturecare_private.invest_sale_items(item_id),
  version integer not null,
  position_id uuid references naturecare_private.invest_positions(id),
  campaign_id uuid references naturecare_private.invest_campaigns(id),
  reason text not null check (reason in ('self','team','earlier_order','warehouse','review','personal')),
  at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(position_id, campaign_id) = 1)
);
create index invest_link_skips_item on naturecare_private.invest_link_skips(item_id, version);
revoke all on naturecare_private.invest_link_skips from public, anon, authenticated;

-- What one run paid to one participation.
create table naturecare_private.invest_payouts(
  run_id uuid not null references naturecare_private.invest_runs(id),
  position_id uuid not null references naturecare_private.invest_positions(id),
  pieces integer not null check (pieces > 0),
  principal numeric(14,2) not null check (principal >= 0),
  profit numeric(14,2) not null check (profit >= 0),
  at timestamptz not null default clock_timestamp(),
  primary key (run_id, position_id)
);
create index invest_payouts_position on naturecare_private.invest_payouts(position_id);
revoke all on naturecare_private.invest_payouts from public, anon, authenticated;

create function naturecare_private.invest_history_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'سجلات الاستثمار التاريخية لا تُعدَّل ولا تُحذف'; end $$;
create trigger nc_invest_attributions_immutable before update or delete on naturecare_private.invest_sale_attributions
  for each row execute function naturecare_private.invest_history_immutable();
create trigger nc_invest_payouts_immutable before update or delete on naturecare_private.invest_payouts
  for each row execute function naturecare_private.invest_history_immutable();

-- When the engine last read the orders.
create table naturecare_private.invest_engine_state(
  id boolean primary key default true check (id),
  ingested_until timestamptz
);
insert into naturecare_private.invest_engine_state default values;
revoke all on naturecare_private.invest_engine_state from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Shared pieces
-- ---------------------------------------------------------------------------------------------------------------
-- Funding, linking and closing of one product run one at a time. Several products are locked in one fixed order.
create function naturecare_private.invest_lock_products(p_products uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare k integer;
begin
  for k in select distinct hashtext(p::text) from unnest(p_products) p where p is not null order by 1 loop
    perform pg_advisory_xact_lock(61381, k);
  end loop;
end $$;
revoke all on function naturecare_private.invest_lock_products(uuid[]) from public, anon, authenticated;

create function naturecare_private.invest_warehouse_names(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p_ids is not null then
    coalesce((select jsonb_agg(w.name order by w.name, w.id) from public.warehouses w where w.id = any(p_ids)), '[]'::jsonb) end
$$;
revoke all on function naturecare_private.invest_warehouse_names(uuid[]) from public, anon, authenticated;

create function naturecare_private.invest_product_json(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'image', (select v.url from public.product_media v
    where v.product_id = p.id and v.kind = 'image' order by v.position, v.id limit 1))
  from public.products p where p.id = p_product
$$;
revoke all on function naturecare_private.invest_product_json(uuid) from public, anon, authenticated;

-- Arabic title of a logged action: the timeline of a participation and the console log read it.
create function naturecare_private.invest_action_label(p_entity text, p_action text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(case p_entity
    when 'position' then case p_action when 'confirmed' then 'تأكدت المشاركة' when 'subscribed' then 'تم الاكتتاب'
      when 'activated' then 'تفعّلت الفرصة' when 'settled' then 'صُرفت تسوية' when 'completed' then 'اكتملت المشاركة'
      when 'refunded' then 'أُلغي الاكتتاب ورُدّ المبلغ' when 'closed' then 'أُقفلت المشاركة' end
    when 'campaign' then case p_action when 'created' then 'أُنشئت الفرصة' when 'saved' then 'عُدّلت الفرصة'
      when 'opened' then 'فُتح الاكتتاب' when 'activated' then 'فُعّلت الفرصة' when 'cancelled' then 'أُلغيت الفرصة'
      when 'closed' then 'أُقفلت الفرصة' end
    when 'basket' then case p_action when 'created' then 'أُنشئت السلة' when 'saved' then 'عُدّلت السلة'
      when 'confirmed' then 'مشاركة ضمن السلة' end
    when 'terms' then case p_action when 'saved' then 'نسخة شروط جديدة للمنتج' end
    when 'sale' then case p_action when 'attributed' then 'صحّحت الإدارة إسناد البيع' when 'reattributed' then 'تغيّرت صاحبة البيع في الطلب'
      when 'disputed' then 'مرتجع بعد صرف التسوية' when 'written_off' then 'شُطب تحصيل الطلب: تحرّرت قطعه' end
    when 'settlement' then case p_action when 'run' then 'نُفّذت تسوية' when 'failed' then 'تعذّر صرف تسوية' end
    when 'settings' then case p_action when 'saved' then 'حُفظت إعدادات الاستثمار' end
    when 'transfer' then case p_action when 'completed' then 'تحويل داخلي' end
    when 'adjust' then case p_action when 'credited' then 'تصحيح بالإضافة' when 'debited' then 'تصحيح بالخصم' end
  end, p_action)
$$;
revoke all on function naturecare_private.invest_action_label(text, text) from public, anon, authenticated;

-- The version in force now: the newest one whose time has come. A newer save always wins over an older scheduled one.
-- The clock is read at the moment of the call, so a caller that waited for the product lock sees a version saved
-- while it waited.
create function naturecare_private.invest_terms_current(p_product uuid) returns naturecare_private.invest_terms
language sql stable security definer set search_path = '' as $$
  select t from naturecare_private.invest_terms t where t.product_id = p_product and t.effective_at <= clock_timestamp()
  order by t.version desc limit 1
$$;
revoke all on function naturecare_private.invest_terms_current(uuid) from public, anon, authenticated;

-- The terms a new participation would get: in force, switched on, on a product that is still sold. Null otherwise.
create function naturecare_private.invest_offer(p_product uuid) returns naturecare_private.invest_terms
language sql stable security definer set search_path = '' as $$
  select t from naturecare_private.invest_terms t join public.products p on p.id = t.product_id
  where t.id = (naturecare_private.invest_terms_current(p_product)).id and t.enabled and p.active and p.archived_at is null
$$;
revoke all on function naturecare_private.invest_offer(uuid) from public, anon, authenticated;

create function naturecare_private.invest_terms_policy(t naturecare_private.invest_terms) returns text
language sql stable security definer set search_path = '' as $$
  select case when t.team_policy = 'inherit' then (select team_sales_policy from naturecare_private.invest_settings where id)
    else t.team_policy end
$$;
revoke all on function naturecare_private.invest_terms_policy(naturecare_private.invest_terms) from public, anon, authenticated;

create function naturecare_private.invest_terms_json(t naturecare_private.invest_terms) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'product_id', t.product_id, 'version', t.version, 'enabled', t.enabled, 'paused', t.paused,
    'unit_cost', t.unit_cost, 'unit_profit', t.unit_profit, 'currency', t.currency, 'min_pieces', t.min_pieces,
    'max_pieces', t.max_pieces, 'eligible_qty', t.eligible_qty, 'reserve_qty', t.reserve_qty, 'warehouse_ids', t.warehouse_ids,
    'warehouses', naturecare_private.invest_warehouse_names(t.warehouse_ids), 'team_policy', t.team_policy,
    'effective_team_policy', naturecare_private.invest_terms_policy(t), 'effective_at', t.effective_at, 'created_at', t.created_at,
    'created_by', case when t.created_by is not null then naturecare_private.person_name(t.created_by) end, 'note', t.note)
$$;
revoke all on function naturecare_private.invest_terms_json(naturecare_private.invest_terms) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- One pool per product. Selected, basket and collective funding all draw on it, so a piece is funded once.
--   funded_open    pieces funded and not settled yet (selected, baskets, and campaign batches from "open" on)
--   need           funded pieces that still need a unit from free stock: neither delivered nor already holding a
--                  stock reservation through their order
--   stock_in_scope units on hand in the warehouses in scope;  order_reserved: reservations there
--   uncovered      funded pieces with no free unit behind them (shown to the administration; nothing automatic)
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_pool(p_product uuid, p_warehouses uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('funded_open', f.open, 'need', greatest(f.open - l.covered, 0), 'stock_in_scope', s.qty,
    'order_reserved', r.qty, 'uncovered', greatest(greatest(f.open - l.covered, 0) - greatest(s.qty - r.qty, 0), 0))
  from (select coalesce((select sum(pieces - settled_pieces) from naturecare_private.invest_positions
        where product_id = p_product and status = 'active' and model <> 'collective'), 0)
      + coalesce((select sum(batch_qty - settled_units) from naturecare_private.invest_campaigns
        where product_id = p_product and status in ('open','active')), 0) open) f,
    (select coalesce(sum(k.qty) filter (where k.status = 'eligible' or exists (select 1 from public.stock_reservations sr
        join naturecare_private.invest_sale_items si on si.order_id = sr.order_id
        where si.item_id = k.item_id and sr.product_id = p_product)), 0) covered
      from naturecare_private.invest_links k where k.product_id = p_product and k.status in ('reserved','eligible')) l,
    (select coalesce(sum(qty), 0) qty from public.stock
      where product_id = p_product and (p_warehouses is null or warehouse_id = any(p_warehouses))) s,
    (select coalesce(sum(qty), 0) qty from public.stock_reservations
      where product_id = p_product and (p_warehouses is null or warehouse_id = any(p_warehouses))) r
$$;
revoke all on function naturecare_private.invest_pool(uuid, uuid[]) from public, anon, authenticated;

-- Free units in scope that no funded piece is waiting for, after the company's reserve. Negative when short.
create function naturecare_private.invest_stock_room(p_product uuid, p_warehouses uuid[]) returns integer
language sql stable security definer set search_path = '' as $$
  select ((x.p ->> 'stock_in_scope')::integer - (x.p ->> 'order_reserved')::integer - (x.p ->> 'need')::integer
    - coalesce((naturecare_private.invest_terms_current(p_product)).reserve_qty, 0))
  from (select naturecare_private.invest_pool(p_product, p_warehouses) p) x
$$;
revoke all on function naturecare_private.invest_stock_room(uuid, uuid[]) from public, anon, authenticated;

-- Pieces that can still be funded under these terms now: the quantity opened for investment and the stock behind it.
create function naturecare_private.invest_fundable(t naturecare_private.invest_terms) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(least(t.eligible_qty - (x.p ->> 'funded_open')::integer,
    (x.p ->> 'stock_in_scope')::integer - (x.p ->> 'order_reserved')::integer - (x.p ->> 'need')::integer - t.reserve_qty), 0)
  from (select naturecare_private.invest_pool(t.product_id, t.warehouse_ids) p) x
$$;
revoke all on function naturecare_private.invest_fundable(naturecare_private.invest_terms) from public, anon, authenticated;

-- The cap counts every piece of hers that is not settled yet, across selected and basket participations, so it
-- cannot be passed by splitting.
create function naturecare_private.invest_open_pieces(p_user uuid, p_product uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(pieces - settled_pieces), 0)::integer from naturecare_private.invest_positions
  where user_id = p_user and product_id = p_product and status = 'active' and model <> 'collective'
$$;
revoke all on function naturecare_private.invest_open_pieces(uuid, uuid) from public, anon, authenticated;

-- Why these pieces cannot be funded now (null = they can), with the figures the screens show. The gallery, the
-- preview, the confirmation and the baskets share it, so they never disagree. The wallet is checked by the caller.
create function naturecare_private.invest_piece_check(p_user uuid, t naturecare_private.invest_terms, p_pieces integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mine integer := case when p_user is null then 0 else naturecare_private.invest_open_pieces(p_user, t.product_id) end;
  room integer := naturecare_private.invest_fundable(t); why text;
begin
  why := case
    when t.paused then 'المشاركة في هذا المنتج متوقفة مؤقتاً'
    when t.currency <> naturecare_private.currency_label() then 'شروط هذا المنتج بعملة غير عملة النظام الحالية'
    when p_pieces > 1000000 then 'عدد القطع غير صالح'
    when t.max_pieces - mine < t.min_pieces then 'بلغت قطعك المفتوحة في هذا المنتج الحد الأعلى (' || t.max_pieces || ')'
    when p_pieces is null or p_pieces < 1 then 'عدد القطع غير صالح'
    when p_pieces < t.min_pieces then 'الحد الأدنى للمشاركة ' || t.min_pieces || ' قطعة'
    when p_pieces > t.max_pieces - mine then 'المتاح لك ضمن الحد الأعلى ' || (t.max_pieces - mine) || ' قطعة'
    when room < t.min_pieces then 'لا توجد كمية متاحة للتمويل الآن'
    when p_pieces > room then 'الكمية المتاحة للتمويل الآن ' || room || ' قطعة'
  end;
  return jsonb_build_object('reason', why, 'my_open', mine, 'fundable', room);
end $$;
revoke all on function naturecare_private.invest_piece_check(uuid, naturecare_private.invest_terms, integer) from public, anon, authenticated;

-- Starting something new needs the section on, an eligible account and the model switched on. Reading and finishing what already
-- exists never passes through here, so switching a model off drops no right.
create function naturecare_private.invest_new_guard(p_user uuid, p_model text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.invest_settings;
begin
  select * into s from naturecare_private.invest_settings where id;
  if not s.enabled then raise exception using errcode = 'NC403', message = 'قسم الاستثمار غير مفعّل حالياً'; end if;
  if naturecare_private.invest_role(p_user) is null then
    raise exception using errcode = 'NC403', message = 'الاستثمار متاح للمسوّقات والمشرفات المفعّلات فقط';
  end if;
  if not (case p_model when 'selected' then s.selected_enabled when 'collective' then s.collective_enabled else s.baskets_enabled end) then
    raise exception using errcode = 'NC403', message = case p_model when 'selected' then '«استثماري المختار» غير مفعّل حالياً'
      when 'collective' then 'الفرص الجماعية غير مفعّلة حالياً' else 'السلال غير مفعّلة حالياً' end;
  end if;
end $$;
revoke all on function naturecare_private.invest_new_guard(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Participation and campaign JSON
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_position_json(p naturecare_private.invest_positions, p_detail boolean default true) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'position_no', p.position_no, 'reference', 'NC-INV-' || p.position_no, 'model', p.model,
      'status', p.status, 'status_label', case p.status when 'held' then 'بانتظار تفعيل الفرصة' when 'active' then 'نشطة'
        when 'completed' then 'مكتملة' when 'closed' then 'مقفلة' else 'ملغاة' end,
      'product', naturecare_private.invest_product_json(p.product_id), 'currency', p.currency, 'unit_cost', p.unit_cost,
      'unit_profit', p.unit_profit, 'pieces', p.pieces, 'shares', p.shares, 'shares_total', c.shares_total,
      'principal', p.principal, 'terms_version', p.terms_version, 'team_policy', p.team_policy, 'confirmed_at', p.confirmed_at,
      'revision', p.revision,
      'progress', case when p.model = 'collective' then jsonb_build_object(
          'waiting', case when c.status = 'active' then c.batch_qty - c.settled_units - k.reserved - k.awaiting else 0 end,
          'reserved', k.reserved, 'awaiting_settlement', k.awaiting, 'settled', c.settled_units)
        else jsonb_build_object(
          'waiting', case when p.status = 'active' then p.pieces - p.settled_pieces - k.reserved - k.awaiting else 0 end,
          'reserved', k.reserved, 'awaiting_settlement', k.awaiting, 'settled', p.settled_pieces) end,
      'recovered_principal', p.recovered_principal, 'realized_profit', p.realized_profit,
      'remaining_principal', p.principal - p.recovered_principal - p.returned_principal,
      'campaign', case when c.id is not null then
        jsonb_build_object('id', c.id, 'title', c.title, 'reference', 'NC-CMP-' || c.campaign_no) end,
      'basket', case when b.id is not null then
        jsonb_build_object('id', b.id, 'title', b.title, 'reference', 'NC-BSK-' || b.basket_no) end,
      'can', jsonb_build_object('cancel', p.status = 'held' and coalesce(c.status = 'open', false)))
    || case when p_detail then jsonb_build_object(
      'settlements', coalesce((select jsonb_agg(jsonb_build_object('at', r.at, 'day', (r.at at time zone 'Asia/Damascus')::date,
          'pieces', y.pieces, 'principal', y.principal, 'profit', y.profit, 'reference', 'NC-SET-' || r.run_no) order by r.run_no)
        from naturecare_private.invest_payouts y join naturecare_private.invest_runs r on r.id = y.run_id
        where y.position_id = p.id), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.action,
          'label', naturecare_private.invest_action_label('position', e.action), 'note', e.note) order by e.id)
        from naturecare_private.invest_events e where e.entity = 'position' and e.entity_id = p.id), '[]'::jsonb))
      else '{}'::jsonb end
  from (select 1) one
    left join naturecare_private.invest_campaigns c on c.id = p.campaign_id
    left join naturecare_private.invest_baskets b on b.id = p.basket_id
    cross join lateral (select coalesce(sum(l.qty) filter (where l.status = 'reserved'), 0) reserved,
        coalesce(sum(l.qty) filter (where l.status = 'eligible'), 0) awaiting
      from naturecare_private.invest_links l where l.status in ('reserved','eligible')
        and (l.position_id = p.id or (p.campaign_id is not null and l.campaign_id = p.campaign_id))) k
$$;
revoke all on function naturecare_private.invest_position_json(naturecare_private.invest_positions, boolean) from public, anon, authenticated;

-- The three stubs of the first half, now real.
create or replace function naturecare_private.invest_position_figures(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('held', f.held, 'active_principal', f.working, 'recovered_principal', f.recovered,
    'realized_profit', f.profit, 'active', f.active, 'completed', f.completed,
    'pieces_waiting', f.open_pieces - k.reserved - k.awaiting, 'pieces_reserved', k.reserved,
    'pieces_awaiting_settlement', k.awaiting, 'pieces_settled', f.settled)
  from (select coalesce(sum(principal) filter (where status = 'held'), 0) held,
      coalesce(sum(principal - recovered_principal) filter (where status = 'active'), 0) working,
      coalesce(sum(recovered_principal), 0) recovered, coalesce(sum(realized_profit), 0) profit,
      count(*) filter (where status in ('held','active')) active, count(*) filter (where status = 'completed') completed,
      coalesce(sum(pieces - settled_pieces) filter (where status = 'active'), 0) open_pieces,
      coalesce(sum(settled_pieces) filter (where model <> 'collective'), 0) settled
    from naturecare_private.invest_positions where user_id = p_user) f,
    (select coalesce(sum(l.qty) filter (where l.status = 'reserved'), 0) reserved,
      coalesce(sum(l.qty) filter (where l.status = 'eligible'), 0) awaiting
    from naturecare_private.invest_links l join naturecare_private.invest_positions p on p.id = l.position_id
    where p.user_id = p_user and l.status in ('reserved','eligible')) k
$$;
revoke all on function naturecare_private.invest_position_figures(uuid) from public, anon, authenticated;

-- Every participation entry points at its participation (ref_type "position"); the other two types are kept for
-- entries that carry the participation in link_id.
create or replace function naturecare_private.invest_position_receipt(p_ref_type text, p_ref uuid, p_link uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.invest_position_json(p) from naturecare_private.invest_positions p
  where p.id = case when p_ref_type = 'position' then p_ref else p_link end
$$;
revoke all on function naturecare_private.invest_position_receipt(text, uuid, uuid) from public, anon, authenticated;

create or replace function naturecare_private.invest_position_reference(p_ref_type text, p_ref uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_ref_type
    when 'position' then (select 'NC-INV-' || position_no from naturecare_private.invest_positions where id = p_ref)
    when 'campaign' then (select 'NC-CMP-' || campaign_no from naturecare_private.invest_campaigns where id = p_ref)
    when 'settlement' then (select 'NC-SET-' || run_no from naturecare_private.invest_runs where id = p_ref) end
$$;
revoke all on function naturecare_private.invest_position_reference(text, uuid) from public, anon, authenticated;

create function naturecare_private.invest_campaign_json(c naturecare_private.invest_campaigns, p_user uuid, p_admin boolean default false)
  returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'campaign_no', c.campaign_no, 'reference', 'NC-CMP-' || c.campaign_no, 'title', c.title,
      'note', c.note, 'status', c.status, 'status_label', case c.status when 'draft' then 'مسودة' when 'open' then 'الاكتتاب مفتوح'
        when 'active' then 'نشطة' when 'closed' then 'مقفلة' else 'ملغاة' end,
      'product', naturecare_private.invest_product_json(c.product_id), 'currency', c.currency, 'batch_qty', c.batch_qty,
      'shares_total', c.shares_total, 'share_price', c.share_price, 'unit_cost', c.unit_cost, 'unit_profit', c.unit_profit,
      'min_shares', c.min_shares, 'max_shares', c.max_shares, 'subscribed_shares', s.taken,
      'remaining_shares', c.shares_total - s.taken, 'my_shares', s.mine, 'opens_at', c.opens_at, 'closes_at', c.closes_at,
      'activated_at', c.activated_at, 'closed_at', c.closed_at, 'sold_units', c.settled_units + k.live,
      'settled_units', c.settled_units, 'revision', c.revision)
    || case when p_admin then jsonb_build_object('warehouse_ids', c.warehouse_ids,
        'warehouses', naturecare_private.invest_warehouse_names(c.warehouse_ids),
        'can', jsonb_build_object('open', c.status = 'draft', 'activate', c.status = 'open' and s.taken = c.shares_total,
          'cancel', c.status in ('draft','open'),
          'close', c.status = 'active' and k.live = 0 and (c.settled_units = c.batch_qty
            or (select early_close_enabled from naturecare_private.invest_settings where id))))
      else '{}'::jsonb end
  from (select coalesce(sum(shares), 0) taken, coalesce(sum(shares) filter (where user_id = p_user), 0) mine
      from naturecare_private.invest_positions where campaign_id = c.id and status <> 'cancelled') s,
    (select coalesce(sum(qty), 0) live from naturecare_private.invest_links
      where campaign_id = c.id and status in ('reserved','eligible')) k
$$;
revoke all on function naturecare_private.invest_campaign_json(naturecare_private.invest_campaigns, uuid, boolean) from public, anon, authenticated;

-- A basket as one person would buy it now: every component under its product's current terms, cap and pool.
create function naturecare_private.invest_basket_json(b naturecare_private.invest_baskets, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'title', b.title, 'note', b.note, 'revision', b.revision, 'status', b.status,
    'items', coalesce(jsonb_agg(jsonb_build_object('product', naturecare_private.invest_product_json(x.product_id), 'pieces', x.pieces,
      'terms_id', (x.t).id, 'terms_version', (x.t).version, 'unit_cost', (x.t).unit_cost, 'unit_profit', (x.t).unit_profit,
      'team_policy', case when (x.t).id is not null then naturecare_private.invest_terms_policy(x.t) end,
      'fundable', coalesce((x.chk ->> 'fundable')::integer, 0), 'allowed', x.why is null, 'reason', x.why) order by x.seq), '[]'::jsonb),
    'principal', coalesce(sum(x.pieces * (x.t).unit_cost), 0), 'profit_at_completion', coalesce(sum(x.pieces * (x.t).unit_profit), 0),
    'available', b.status = 'enabled' and count(*) between 2 and 3 and coalesce(bool_and(x.why is null), false),
    'reason', case when b.status <> 'enabled' then 'السلة غير مفعّلة' when count(*) not between 2 and 3 then 'مكوّنات السلة غير مكتملة'
      else (array_agg(x.why order by x.seq) filter (where x.why is not null))[1] end)
  from (select i.seq, i.product_id, i.pieces, o.t, c.chk,
      case when (o.t).id is null then 'أحد منتجات السلة غير متاح للاستثمار حالياً' else c.chk ->> 'reason' end why
    from naturecare_private.invest_basket_items i
      cross join lateral (select naturecare_private.invest_offer(i.product_id) t) o
      left join lateral (select naturecare_private.invest_piece_check(p_user, o.t, i.pieces) chk where (o.t).id is not null) c on true
    where i.basket_id = b.id) x
$$;
revoke all on function naturecare_private.invest_basket_json(naturecare_private.invest_baskets, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- «استثماري المختار»: pick a product, fund pieces
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_products() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
begin
  perform naturecare_private.invest_new_guard(a.user_id, 'selected');
  return jsonb_build_object('currency', naturecare_private.currency_label(), 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name,
        'image', naturecare_private.invest_product_json(p.id) -> 'image', 'category', g.name,
        'terms_id', (o.t).id, 'terms_version', (o.t).version, 'unit_cost', (o.t).unit_cost, 'unit_profit', (o.t).unit_profit,
        'min_pieces', (o.t).min_pieces, 'max_pieces', (o.t).max_pieces, 'my_open_pieces', (c.chk ->> 'my_open')::integer,
        'cap_remaining', greatest((o.t).max_pieces - (c.chk ->> 'my_open')::integer, 0),
        'fundable', (c.chk ->> 'fundable')::integer, 'can_invest', c.chk ->> 'reason' is null, 'reason', c.chk ->> 'reason',
        'team_policy', naturecare_private.invest_terms_policy(o.t),
        'warehouses', naturecare_private.invest_warehouse_names((o.t).warehouse_ids)) order by p.name, p.id)
    from (select distinct product_id from naturecare_private.invest_terms) d
      join public.products p on p.id = d.product_id
      left join public.product_categories g on g.id = p.category_id
      cross join lateral (select naturecare_private.invest_offer(p.id) t) o
      cross join lateral (select naturecare_private.invest_piece_check(a.user_id, o.t, (o.t).min_pieces) chk
        where (o.t).id is not null) c), '[]'::jsonb));
end $$;
revoke all on function public.invest_products() from public, anon;
grant execute on function public.invest_products() to authenticated;

create function public.invest_selected_preview(p_product uuid, p_pieces integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); t naturecare_private.invest_terms;
  chk jsonb; bal numeric; n integer := coalesce(p_pieces, 0); cost numeric; policy text; why text;
begin
  perform naturecare_private.invest_new_guard(a.user_id, 'selected');
  t := naturecare_private.invest_offer(p_product);
  if t.id is null then raise exception 'هذا المنتج غير متاح للاستثمار حالياً'; end if;
  chk := naturecare_private.invest_piece_check(a.user_id, t, p_pieces);
  bal := naturecare_private.invest_balance(a.user_id); cost := n * t.unit_cost;
  policy := naturecare_private.invest_terms_policy(t);
  why := coalesce(chk ->> 'reason', case when cost > bal then 'المتاح في محفظة استثماراتي لا يكفي' end);
  return jsonb_build_object('product', naturecare_private.invest_product_json(t.product_id),
    'terms', jsonb_build_object('id', t.id, 'version', t.version, 'unit_cost', t.unit_cost, 'unit_profit', t.unit_profit,
      'min_pieces', t.min_pieces, 'max_pieces', t.max_pieces, 'team_policy', policy,
      'warehouses', naturecare_private.invest_warehouse_names(t.warehouse_ids), 'effective_at', t.effective_at),
    'pieces', n, 'principal', cost, 'profit_at_completion', n * t.unit_profit, 'total_at_completion', cost + n * t.unit_profit,
    'currency', t.currency, 'wallet', jsonb_build_object('before', bal, 'after', bal - cost),
    'cap', jsonb_build_object('max', t.max_pieces, 'my_open', (chk ->> 'my_open')::integer, 'after', (chk ->> 'my_open')::bigint + n),
    'fundable', (chk ->> 'fundable')::integer,
    'exclusions', jsonb_build_object('self', true, 'team', policy = 'exclude', 'applies_team', a.role = 'supervisor'),
    'allocation', (select allocation_policy from naturecare_private.invest_settings where id),
    'allowed', why is null, 'reason', why, 'shortfall', greatest(cost - bal, 0));
end $$;
revoke all on function public.invest_selected_preview(uuid, integer) from public, anon;
grant execute on function public.invest_selected_preview(uuid, integer) to authenticated;

-- One participation in pieces (selected, or one component of a basket): the row and its wallet entry together.
-- The caller holds the product lock, so the cap, the pool and the confirmation time are settled before any sale
-- can be linked.
create function naturecare_private.invest_fund_pieces(p_id uuid, a naturecare_private.staff_accounts, t naturecare_private.invest_terms,
  p_pieces integer, p_basket uuid, p_buy uuid) returns naturecare_private.invest_positions
language plpgsql security definer set search_path = '' as $$
declare chk jsonb := naturecare_private.invest_piece_check(a.user_id, t, p_pieces); p naturecare_private.invest_positions;
begin
  if chk ->> 'reason' is not null then raise exception '%', chk ->> 'reason'; end if;
  insert into naturecare_private.invest_positions(id, user_id, role, model, status, product_id, terms_id, terms_version, unit_cost,
    unit_profit, currency, pieces, principal, team_policy, warehouse_ids, basket_id, basket_buy, confirmed_at)
  values (p_id, a.user_id, a.role, case when p_basket is null then 'selected' else 'basket' end, 'active', t.product_id, t.id,
    t.version, t.unit_cost, t.unit_profit, t.currency, p_pieces, p_pieces * t.unit_cost,
    naturecare_private.invest_terms_policy(t), t.warehouse_ids, p_basket, p_buy, clock_timestamp())
  returning * into p;
  if naturecare_private.invest_add(a.user_id, case when p_basket is null then 'selected_fund' else 'basket_fund' end, -p.principal,
      'position', p.id, left('مشاركة NC-INV-' || p.position_no || ' · ' || p_pieces || ' قطعة · '
        || (select name from public.products where id = t.product_id), 300), 'invest:fund:' || p.id) is null then
    raise exception 'تعذّر قيد تمويل المشاركة';
  end if;
  perform naturecare_private.invest_log('investor', 'position', p.id, 'confirmed', null,
    jsonb_build_object('pieces', p_pieces, 'principal', p.principal, 'terms_version', t.version, 'team_policy', p.team_policy));
  return p;
end $$;
revoke all on function naturecare_private.invest_fund_pieces(uuid, naturecare_private.staff_accounts, naturecare_private.invest_terms, integer, uuid, uuid) from public, anon, authenticated;

create function public.invest_selected_confirm(p_id uuid, p_product uuid, p_pieces integer, p_terms uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); t naturecare_private.invest_terms;
  p naturecare_private.invest_positions;
begin
  if p_id is null or p_product is null then raise exception 'بيانات المشاركة ناقصة'; end if;
  perform naturecare_private.invest_lock_products(array[p_product]);
  select * into p from naturecare_private.invest_positions where id = p_id;
  if found then
    if p.user_id <> a.user_id or p.model <> 'selected' or p.product_id <> p_product or p.pieces is distinct from p_pieces then
      raise exception 'طلب مكرر ببيانات مختلفة';
    end if;
    return naturecare_private.invest_position_json(p);
  end if;
  perform naturecare_private.invest_new_guard(a.user_id, 'selected');
  t := naturecare_private.invest_offer(p_product);
  if t.id is null then raise exception 'هذا المنتج غير متاح للاستثمار حالياً'; end if;
  if t.id is distinct from p_terms then
    raise exception using errcode = 'NC409', message = 'تغيّرت شروط المنتج. راجع الشروط الجديدة ثم أكّد من جديد.';
  end if;
  p := naturecare_private.invest_fund_pieces(p_id, a, t, p_pieces, null, null);
  return naturecare_private.invest_position_json(p);
end $$;
revoke all on function public.invest_selected_confirm(uuid, uuid, integer, uuid) from public, anon;
grant execute on function public.invest_selected_confirm(uuid, uuid, integer, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Participations of the caller
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_positions(p_state text default 'active', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
  live boolean := coalesce(p_state, 'active') <> 'done'; off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if p_state is not null and p_state not in ('active','done') then raise exception 'حالة غير صالحة'; end if;
  with m as (select p from naturecare_private.invest_positions p where p.user_id = a.user_id)
  select jsonb_build_object('counts', jsonb_build_object('active', (select count(*) from m where (m.p).status in ('held','active')),
      'done', (select count(*) from m where (m.p).status not in ('held','active'))),
    'total', (select count(*) from m where ((m.p).status in ('held','active')) = live), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_position_json(x.p, false) order by (x.p).position_no desc)
      from (select m.p from m where ((m.p).status in ('held','active')) = live
        order by (m.p).position_no desc offset off limit 30) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_positions(text, integer) from public, anon;
grant execute on function public.invest_positions(text, integer) to authenticated;

create function public.invest_position(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); p naturecare_private.invest_positions;
begin
  select * into p from naturecare_private.invest_positions where id = p_id and user_id = a.user_id;
  if not found then raise exception 'المشاركة غير موجودة'; end if;
  return naturecare_private.invest_position_json(p);
end $$;
revoke all on function public.invest_position(uuid) from public, anon;
grant execute on function public.invest_position(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Collective opportunities
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_campaigns() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
  offered boolean := naturecare_private.invest_role(a.user_id) is not null
    and (select enabled and collective_enabled from naturecare_private.invest_settings where id);
begin
  -- Campaigns she is in stay visible whatever the switch says.
  return jsonb_build_object('currency', naturecare_private.currency_label(), 'rows', coalesce((
    select jsonb_agg(naturecare_private.invest_campaign_json(c, a.user_id)
      order by case c.status when 'open' then 0 when 'active' then 1 else 2 end, c.campaign_no desc)
    from naturecare_private.invest_campaigns c
    where c.status <> 'draft' and ((offered and c.status in ('open','active')) or exists (select 1
      from naturecare_private.invest_positions p where p.campaign_id = c.id and p.user_id = a.user_id))), '[]'::jsonb));
end $$;
revoke all on function public.invest_campaigns() from public, anon;
grant execute on function public.invest_campaigns() to authenticated;

create function public.invest_campaign(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); c naturecare_private.invest_campaigns;
  p naturecare_private.invest_positions;
begin
  select * into c from naturecare_private.invest_campaigns where id = p_id and status <> 'draft';
  select * into p from naturecare_private.invest_positions where campaign_id = p_id and user_id = a.user_id
    order by position_no desc limit 1;
  if c.id is null or (p.id is null and not (c.status in ('open','active') and naturecare_private.invest_role(a.user_id) is not null
      and (select enabled and collective_enabled from naturecare_private.invest_settings where id))) then
    raise exception 'الفرصة غير موجودة';
  end if;
  return naturecare_private.invest_campaign_json(c, a.user_id)
    || jsonb_build_object('my_position', case when p.id is not null then naturecare_private.invest_position_json(p) end);
end $$;
revoke all on function public.invest_campaign(uuid) from public, anon;
grant execute on function public.invest_campaign(uuid) to authenticated;

-- Why this person cannot subscribe to these shares now (null = she can). The wallet is checked by the caller.
create function naturecare_private.invest_share_check(p_user uuid, c naturecare_private.invest_campaigns, p_shares integer) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.status <> 'open' then 'الاكتتاب في هذه الفرصة غير متاح'
    when c.opens_at > clock_timestamp() then 'لم يبدأ الاكتتاب في هذه الفرصة بعد'
    when c.closes_at <= clock_timestamp() then 'انتهى موعد الاكتتاب في هذه الفرصة'
    when c.currency <> naturecare_private.currency_label() then 'هذه الفرصة بعملة غير عملة النظام الحالية'
    when s.mine > 0 then 'لديك اكتتاب في هذه الفرصة. ألغِه أولاً لتغيير عدد الحصص.'
    when p_shares is null or p_shares < 1 or p_shares > 1000000000 then 'عدد الحصص غير صالح'
    when p_shares < c.min_shares then 'الحد الأدنى للاكتتاب ' || c.min_shares || ' حصة'
    when p_shares > c.max_shares then 'الحد الأعلى للاكتتاب ' || c.max_shares || ' حصة'
    when s.taken >= c.shares_total then 'اكتمل الاكتتاب في هذه الفرصة'
    when p_shares > c.shares_total - s.taken then 'الحصص المتبقية ' || (c.shares_total - s.taken)
  end
  from (select coalesce(sum(shares), 0) taken, coalesce(sum(shares) filter (where user_id = p_user), 0) mine
    from naturecare_private.invest_positions where campaign_id = c.id and status <> 'cancelled') s
$$;
revoke all on function naturecare_private.invest_share_check(uuid, naturecare_private.invest_campaigns, integer) from public, anon, authenticated;

create function public.invest_collective_preview(p_campaign uuid, p_shares integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); c naturecare_private.invest_campaigns;
  bal numeric; n integer := coalesce(p_shares, 0); cost numeric; why text;
begin
  perform naturecare_private.invest_new_guard(a.user_id, 'collective');
  select * into c from naturecare_private.invest_campaigns where id = p_campaign and status <> 'draft';
  if not found then raise exception 'الفرصة غير موجودة'; end if;
  bal := naturecare_private.invest_balance(a.user_id); cost := n * c.share_price;
  why := coalesce(naturecare_private.invest_share_check(a.user_id, c, p_shares),
    case when cost > bal then 'المتاح في محفظة استثماراتي لا يكفي' end);
  return jsonb_build_object('campaign', naturecare_private.invest_campaign_json(c, a.user_id), 'shares', n, 'amount', cost,
    'share_of_batch', round(n::numeric / c.shares_total, 6),
    'profit_at_completion', trunc(n::numeric * c.batch_qty * c.unit_profit / c.shares_total, 2),
    'wallet', jsonb_build_object('before', bal, 'after', bal - cost), 'allowed', why is null, 'reason', why,
    'shortfall', greatest(cost - bal, 0));
end $$;
revoke all on function public.invest_collective_preview(uuid, integer) from public, anon;
grant execute on function public.invest_collective_preview(uuid, integer) to authenticated;

-- The amount leaves the available balance and is held; nothing is active before the campaign is activated.
create function public.invest_collective_subscribe(p_id uuid, p_campaign uuid, p_shares integer, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); c naturecare_private.invest_campaigns;
  p naturecare_private.invest_positions; why text;
begin
  if p_id is null then raise exception 'بيانات الاكتتاب ناقصة'; end if;
  select * into c from naturecare_private.invest_campaigns where id = p_campaign and status <> 'draft';
  if not found then raise exception 'الفرصة غير موجودة'; end if;
  perform naturecare_private.invest_lock_products(array[c.product_id]);
  select * into p from naturecare_private.invest_positions where id = p_id;
  if found then
    if p.user_id <> a.user_id or p.campaign_id is distinct from p_campaign or p.shares is distinct from p_shares then
      raise exception 'طلب مكرر ببيانات مختلفة';
    end if;
    return naturecare_private.invest_position_json(p);
  end if;
  perform naturecare_private.invest_new_guard(a.user_id, 'collective');
  select * into c from naturecare_private.invest_campaigns where id = p_campaign for update;
  if c.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت الفرصة منذ عرضها. راجعها ثم اكتتب من جديد.';
  end if;
  why := naturecare_private.invest_share_check(a.user_id, c, p_shares);
  if why is not null then raise exception '%', why; end if;
  insert into naturecare_private.invest_positions(id, user_id, role, model, status, product_id, unit_cost, unit_profit, currency,
    shares, principal, team_policy, warehouse_ids, campaign_id, confirmed_at)
  -- The self and team filter is not part of the collective formula, so team sales count here.
  values (p_id, a.user_id, a.role, 'collective', 'held', c.product_id, c.unit_cost, c.unit_profit, c.currency, p_shares,
    p_shares * c.share_price, 'count', c.warehouse_ids, c.id, clock_timestamp())
  returning * into p;
  if naturecare_private.invest_add(a.user_id, 'collective_fund', -p.principal, 'position', p.id,
      'اكتتاب NC-INV-' || p.position_no || ' · ' || p_shares || ' حصة في الفرصة NC-CMP-' || c.campaign_no, 'invest:fund:' || p.id) is null then
    raise exception 'تعذّر قيد الاكتتاب';
  end if;
  perform naturecare_private.invest_log('investor', 'position', p.id, 'subscribed', null,
    jsonb_build_object('campaign_id', c.id, 'shares', p_shares, 'amount', p.principal));
  return naturecare_private.invest_position_json(p);
end $$;
revoke all on function public.invest_collective_subscribe(uuid, uuid, integer, integer) from public, anon;
grant execute on function public.invest_collective_subscribe(uuid, uuid, integer, integer) to authenticated;

-- Gives a held subscription back, once: the refund key belongs to the participation, not to the call.
create function naturecare_private.invest_refund(p naturecare_private.invest_positions, p_actor_kind text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p.status <> 'held' then raise exception 'لا يُردّ اكتتاب بعد تفعيل الفرصة'; end if;
  if naturecare_private.invest_add(p.user_id, 'collective_refund', p.principal, 'position', p.id,
      'ردّ اكتتاب NC-INV-' || p.position_no, 'invest:refund:' || p.id) is null then
    raise exception 'رُدّ هذا الاكتتاب من قبل';
  end if;
  update naturecare_private.invest_positions set status = 'cancelled', returned_principal = principal, closed_at = clock_timestamp(),
    close_reason = left(nullif(btrim(coalesce(p_note, '')), ''), 300), revision = revision + 1 where id = p.id;
  perform naturecare_private.invest_log(p_actor_kind, 'position', p.id, 'refunded', left(p_note, 600), jsonb_build_object('amount', p.principal));
end $$;
revoke all on function naturecare_private.invest_refund(naturecare_private.invest_positions, text, text) from public, anon, authenticated;

create function public.invest_collective_cancel(p_position uuid, p_request uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); p naturecare_private.invest_positions;
  c naturecare_private.invest_campaigns; seen jsonb;
begin
  seen := naturecare_private.invest_request_seen(p_request, 'collective_cancel', jsonb_build_array(a.user_id, p_position)::text);
  if seen is not null then return seen; end if;
  select * into p from naturecare_private.invest_positions where id = p_position and user_id = a.user_id and model = 'collective';
  if not found then raise exception 'المشاركة غير موجودة'; end if;
  perform naturecare_private.invest_lock_products(array[p.product_id]);
  select * into c from naturecare_private.invest_campaigns where id = p.campaign_id for update;
  select * into p from naturecare_private.invest_positions where id = p_position for update;
  if p.status <> 'held' or c.status <> 'open' then raise exception 'لا يُلغى الاكتتاب بعد تفعيل الفرصة أو إغلاقها'; end if;
  perform naturecare_private.invest_refund(p, 'investor', p_reason);
  select * into p from naturecare_private.invest_positions where id = p_position;
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_position_json(p));
end $$;
revoke all on function public.invest_collective_cancel(uuid, uuid, text) from public, anon;
grant execute on function public.invest_collective_cancel(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Baskets (off by default): 2-3 products bought together, all components or nothing
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_baskets() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
  on_now boolean := (select enabled and baskets_enabled from naturecare_private.invest_settings where id);
begin
  return jsonb_build_object('enabled', on_now, 'rows', case when on_now and naturecare_private.invest_role(a.user_id) is not null
    then coalesce((select jsonb_agg(naturecare_private.invest_basket_json(b, a.user_id) order by b.basket_no)
      from naturecare_private.invest_baskets b where b.status = 'enabled'), '[]'::jsonb) else '[]'::jsonb end);
end $$;
revoke all on function public.invest_baskets() from public, anon;
grant execute on function public.invest_baskets() to authenticated;

create function public.invest_basket_preview(p_basket uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); b naturecare_private.invest_baskets;
  j jsonb; bal numeric; cost numeric; why text;
begin
  perform naturecare_private.invest_new_guard(a.user_id, 'baskets');
  select * into b from naturecare_private.invest_baskets where id = p_basket and status = 'enabled';
  if not found then raise exception 'السلة غير متاحة'; end if;
  j := naturecare_private.invest_basket_json(b, a.user_id);
  bal := naturecare_private.invest_balance(a.user_id); cost := (j ->> 'principal')::numeric;
  why := coalesce(j ->> 'reason', case when cost > bal then 'المتاح في محفظة استثماراتي لا يكفي' end);
  return jsonb_build_object('basket', j, 'wallet', jsonb_build_object('before', bal, 'after', bal - cost),
    'allowed', why is null, 'reason', why, 'shortfall', greatest(cost - bal, 0));
end $$;
revoke all on function public.invest_basket_preview(uuid) from public, anon;
grant execute on function public.invest_basket_preview(uuid) to authenticated;

-- Every component is one participation under its own product's terms, cap and pool. Any refusal (terms changed,
-- cap, quantity, balance) raises, so the whole purchase is undone: no substitution and no partial acceptance.
create function public.invest_basket_confirm(p_id uuid, p_basket uuid, p_revision integer, p_terms uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); b naturecare_private.invest_baskets;
  it naturecare_private.invest_basket_items; t naturecare_private.invest_terms; n integer := 0;
begin
  if p_id is null then raise exception 'بيانات المشاركة ناقصة'; end if;
  -- The basket row is held first so its components cannot change between locking their products and reading them.
  select * into b from naturecare_private.invest_baskets where id = p_basket for share;
  if not found then raise exception 'السلة غير موجودة'; end if;
  perform naturecare_private.invest_lock_products(array(select product_id from naturecare_private.invest_basket_items where basket_id = b.id));
  if not exists (select 1 from naturecare_private.invest_positions where basket_buy = p_id) then
    perform naturecare_private.invest_new_guard(a.user_id, 'baskets');
    if b.status <> 'enabled' then raise exception 'السلة غير متاحة'; end if;
    if b.revision is distinct from p_revision then
      raise exception using errcode = 'NC409', message = 'تغيّرت السلة منذ عرضها. راجعها ثم أكّد من جديد.';
    end if;
    for it in select * from naturecare_private.invest_basket_items where basket_id = b.id order by seq loop
      n := n + 1;
      t := naturecare_private.invest_offer(it.product_id);
      if t.id is null then raise exception 'أحد منتجات السلة غير متاح للاستثمار حالياً'; end if;
      if p_terms is null or t.id is distinct from p_terms[n] then
        raise exception using errcode = 'NC409', message = 'تغيّرت شروط أحد منتجات السلة. راجعها ثم أكّد من جديد.';
      end if;
      perform naturecare_private.invest_fund_pieces(gen_random_uuid(), a, t, it.pieces, b.id, p_id);
    end loop;
    if n not between 2 and 3 then raise exception 'مكوّنات السلة غير مكتملة'; end if;
    if n <> cardinality(p_terms) then
      raise exception using errcode = 'NC409', message = 'تغيّرت السلة منذ عرضها. راجعها ثم أكّد من جديد.';
    end if;
    perform naturecare_private.invest_log('investor', 'basket', b.id, 'confirmed', null, jsonb_build_object('buy', p_id, 'user_id', a.user_id));
  elsif exists (select 1 from naturecare_private.invest_positions
      where basket_buy = p_id and (user_id <> a.user_id or basket_id <> p_basket)) then
    raise exception 'طلب مكرر ببيانات مختلفة';
  end if;
  return jsonb_build_object('basket', jsonb_build_object('id', b.id, 'title', b.title, 'reference', 'NC-BSK-' || b.basket_no),
    'positions', (select jsonb_agg(naturecare_private.invest_position_json(p) order by p.position_no)
      from naturecare_private.invest_positions p where p.basket_buy = p_id));
end $$;
revoke all on function public.invest_basket_confirm(uuid, uuid, integer, uuid[]) from public, anon;
grant execute on function public.invest_basket_confirm(uuid, uuid, integer, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- The sales engine. Called by the scheduled job and by the administration's calls, always under the engine lock.
-- ---------------------------------------------------------------------------------------------------------------
-- When the money of an order is in: the events that credit sales earnings today (delivery; for an order sent with
-- a shipping company, the company's payment). Null while it is not.
-- A shipped order whose money was written off will never be collected. Whether such a sale should pay is not
-- decided, so it is treated like a cancelled one: its pieces go back to waiting and nothing is paid.
create function naturecare_private.invest_order_collected_at(o public.orders) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when o.status is distinct from 'delivered' then null
    when o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivered_at, o.status_at)
    when o.cod_state = 'settled' then coalesce((select max(s.created_at) from public.carrier_settlement_items i
      join public.carrier_settlements s on s.id = i.settlement_id where i.order_id = o.id), o.status_at, o.delivered_at) end
$$;
revoke all on function naturecare_private.invest_order_collected_at(public.orders) from public, anon, authenticated;

-- One order line as the orders say it is now. No row when the line was removed.
--   personal wallet purchase -> personal (never linked);  captain's own sale -> company;
--   marketer-app order (also entered by the administration for a member) -> its seller, with the team and the
--   supervisor the order recorded;  anything else -> review, with the order's marketer as a hint for the reviewer.
create function naturecare_private.invest_item_view(p_item uuid)
  returns table(order_id uuid, order_no bigint, product_id uuid, qty integer, source text, order_created_at timestamptz, alive boolean,
    eligible_at timestamptz, warehouse_id uuid, attribution text, seller_id uuid, supervisor_id uuid, team_id uuid, membership_id uuid,
    void_reason text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.order_no, i.product_id, i.qty, o.order_source, o.created_at, g.why is null,
    naturecare_private.invest_order_collected_at(o), coalesce(o.fulfillment_warehouse_id, o.ship_warehouse, c.warehouse_id), k.attribution,
    case k.attribution when 'seller' then sm.auth_user_id when 'personal' then po.buyer_id
      when 'review' then coalesce(sm.auth_user_id, om.auth_user_id) end,
    case when k.attribution = 'seller' then s.supervisor_auth_id end,
    case k.attribution when 'seller' then s.team_id when 'personal' then po.team_id end,
    case when k.attribution = 'seller' then s.membership_id end, g.why
  from public.order_items i join public.orders o on o.id = i.order_id
    left join public.captains c on c.id = o.captain_id
    left join public.order_price_snapshots s on s.item_id = i.id
    left join public.marketer_memberships sm on sm.id = s.membership_id
    left join public.marketer_memberships om on om.marketer_id = o.marketer_id
    left join naturecare_private.personal_orders po on po.order_id = o.id
    cross join lateral (select case when o.order_source = 'personal_wallet' then 'personal' when o.order_source = 'captain_sale' then 'company'
      when o.order_source = 'marketer_app' and sm.auth_user_id is not null then 'seller' else 'review' end attribution) k
    cross join lateral (select case when o.status in ('cancelled','returned') then 'order_cancelled'
      when o.status = 'delivered' and o.fulfillment_type = 'shipping' and o.cod_state = 'written_off' then 'written_off' end why) g
  where i.id = p_item
$$;
revoke all on function naturecare_private.invest_item_view(uuid) from public, anon, authenticated;

-- Why a path may not take this sale (null = it may). A campaign passes no person: the self and team filter belongs
-- to «استثماري المختار» only. Only the seller and the supervisor recorded on the sale are looked at, so an account
-- that merely earns a manager's or deputy's share never causes an exclusion.
create function naturecare_private.invest_skip_reason(s naturecare_private.invest_sale_items, p_started timestamptz, p_user uuid,
  p_policy text, p_warehouses uuid[]) returns text
language sql immutable set search_path = '' as $$
  select case when s.attribution = 'review' then 'review'
    when s.attribution = 'personal' then 'personal'
    when s.order_created_at < p_started then 'earlier_order'
    when s.attribution = 'seller' and s.seller_id = p_user then 'self'
    when s.attribution = 'seller' and p_policy = 'exclude' and s.supervisor_id = p_user then 'team'
    when p_warehouses is not null and (s.warehouse_id is null or s.warehouse_id <> all (p_warehouses)) then 'warehouse'
  end
$$;
revoke all on function naturecare_private.invest_skip_reason(naturecare_private.invest_sale_items, timestamptz, uuid, text, uuid[]) from public, anon, authenticated;

create function naturecare_private.invest_skip(p_item uuid, p_version integer, p_position uuid, p_campaign uuid, p_reason text) returns void
language sql security definer set search_path = '' as $$
  with gone as (delete from naturecare_private.invest_link_skips where item_id = p_item and version = p_version
    and position_id is not distinct from p_position and campaign_id is not distinct from p_campaign)
  insert into naturecare_private.invest_link_skips(item_id, version, position_id, campaign_id, reason)
  values (p_item, p_version, p_position, p_campaign, p_reason)
$$;
revoke all on function naturecare_private.invest_skip(uuid, integer, uuid, uuid, text) from public, anon, authenticated;

-- A new attribution version. Earlier versions stay; pieces that were left as a free sale are offered again.
create function naturecare_private.invest_set_attribution(p_item uuid, p_attribution text, p_seller uuid, p_supervisor uuid, p_team uuid,
  p_membership uuid, p_source text, p_note text, p_team_now boolean default false) returns void
language sql security definer set search_path = '' as $$
  with s as (update naturecare_private.invest_sale_items set attribution = p_attribution, attribution_version = attribution_version + 1,
      attribution_source = p_source, seller_id = p_seller,
      seller_role = (select role from naturecare_private.staff_accounts where user_id = p_seller), supervisor_id = p_supervisor,
      team_id = p_team, membership_id = p_membership, free_qty = 0, updated_at = clock_timestamp()
    where item_id = p_item returning *)
  insert into naturecare_private.invest_sale_attributions(item_id, version, attribution, seller_id, seller_role, supervisor_id, team_id,
    membership_id, source, note, team_at_correction, actor)
  select item_id, attribution_version, attribution, seller_id, seller_role, supervisor_id, team_id, membership_id, p_source,
    nullif(btrim(coalesce(p_note, '')), ''), coalesce(p_team_now, false), public.current_business_auth_id() from s
$$;
revoke all on function naturecare_private.invest_set_attribution(uuid, text, uuid, uuid, uuid, uuid, text, text, boolean) from public, anon, authenticated;

-- Gives the unlinked pieces of one sale to the oldest path that may take them (allocation_policy = oldest_eligible).
-- A piece offered to every path and taken by none is a free company sale and is not offered again; a sale waiting
-- for review keeps waiting.
create function naturecare_private.invest_allocate(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_sale_items; r record; why text; pending integer; take integer;
begin
  select * into s from naturecare_private.invest_sale_items where item_id = p_item;
  if s.state = 'void' then return; end if;
  -- Links the sale may no longer keep (its attribution or warehouse changed): the pieces go back to waiting.
  for r in select l.id, l.position_id, l.campaign_id, coalesce(p.confirmed_at, c.activated_at) started, p.user_id, p.team_policy,
      coalesce(p.warehouse_ids, c.warehouse_ids) warehouses
    from naturecare_private.invest_links l left join naturecare_private.invest_positions p on p.id = l.position_id
      left join naturecare_private.invest_campaigns c on c.id = l.campaign_id
    where l.item_id = p_item and l.status in ('reserved','eligible') loop
    why := naturecare_private.invest_skip_reason(s, r.started, r.user_id, r.team_policy, r.warehouses);
    if why is not null then
      update naturecare_private.invest_links set status = 'released', closed_at = clock_timestamp(), reason = why where id = r.id;
      perform naturecare_private.invest_skip(p_item, s.attribution_version, r.position_id, r.campaign_id, why);
    end if;
  end loop;
  -- The line shrank below what is linked: release what is not settled and offer what remains again.
  if (select coalesce(sum(qty), 0) from naturecare_private.invest_links
      where item_id = p_item and status in ('reserved','eligible','settled')) > s.qty then
    update naturecare_private.invest_links set status = 'released', closed_at = clock_timestamp(), reason = 'quantity'
    where item_id = p_item and status in ('reserved','eligible');
  end if;
  pending := s.qty - s.free_qty - (select coalesce(sum(qty), 0) from naturecare_private.invest_links
    where item_id = p_item and status in ('reserved','eligible','settled'));
  if pending <= 0 then return; end if;
  for r in select x.* from (
      select p.id position_id, null::uuid campaign_id, p.confirmed_at started, p.position_no path_no, p.user_id, p.team_policy,
        p.warehouse_ids warehouses, p.pieces - p.settled_pieces - coalesce((select sum(l.qty) from naturecare_private.invest_links l
          where l.position_id = p.id and l.status in ('reserved','eligible')), 0) room
      from naturecare_private.invest_positions p
      where p.product_id = s.product_id and p.status = 'active' and p.model <> 'collective'
      union all
      select null, c.id, c.activated_at, c.campaign_no, null, null, c.warehouse_ids,
        c.batch_qty - c.settled_units - coalesce((select sum(l.qty) from naturecare_private.invest_links l
          where l.campaign_id = c.id and l.status in ('reserved','eligible')), 0)
      from naturecare_private.invest_campaigns c where c.product_id = s.product_id and c.status = 'active') x
    where x.room > 0 order by x.started, (x.campaign_id is not null), x.path_no loop
    why := naturecare_private.invest_skip_reason(s, r.started, r.user_id, r.team_policy, r.warehouses);
    if why is not null then
      perform naturecare_private.invest_skip(p_item, s.attribution_version, r.position_id, r.campaign_id, why);
      continue;
    end if;
    take := least(pending, r.room);
    insert into naturecare_private.invest_links(item_id, position_id, campaign_id, product_id, qty, status, eligible_at)
    values (p_item, r.position_id, r.campaign_id, s.product_id, take, case when s.state = 'eligible' then 'eligible' else 'reserved' end,
      case when s.state = 'eligible' then s.eligible_at end)
    on conflict (item_id, (coalesce(position_id, campaign_id))) where status in ('reserved','eligible')
      do update set qty = naturecare_private.invest_links.qty + excluded.qty;
    delete from naturecare_private.invest_link_skips where item_id = p_item and version = s.attribution_version
      and position_id is not distinct from r.position_id and campaign_id is not distinct from r.campaign_id;
    pending := pending - take;
    exit when pending = 0;
  end loop;
  if pending > 0 and s.attribution <> 'review' then
    update naturecare_private.invest_sale_items set free_qty = free_qty + pending where item_id = p_item;
  end if;
end $$;
revoke all on function naturecare_private.invest_allocate(uuid) from public, anon, authenticated;

-- Brings one order line up to date: first sight, cancelled or returned, restored, edited, collected, another seller
-- on the order. The caller holds the engine lock and the product lock.
create function naturecare_private.invest_sync_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_sale_items; v record; l naturecare_private.invest_links; alive boolean; gone text; moved boolean;
begin
  select * into s from naturecare_private.invest_sale_items where item_id = p_item for update;
  select * into v from naturecare_private.invest_item_view(p_item);
  alive := coalesce(v.alive and (s.item_id is null or v.product_id = s.product_id), false);
  if s.item_id is null then
    if not alive then return; end if;
    insert into naturecare_private.invest_sale_items(item_id, order_id, order_no, product_id, qty, source, order_created_at, attribution,
      seller_id, seller_role, supervisor_id, team_id, membership_id, warehouse_id)
    values (p_item, v.order_id, v.order_no, v.product_id, v.qty, v.source, v.order_created_at, v.attribution, v.seller_id,
      (select role from naturecare_private.staff_accounts where user_id = v.seller_id), v.supervisor_id, v.team_id, v.membership_id,
      v.warehouse_id)
    returning * into s;
    insert into naturecare_private.invest_sale_attributions(item_id, version, attribution, seller_id, seller_role, supervisor_id, team_id,
      membership_id, source)
    values (p_item, 1, s.attribution, s.seller_id, s.seller_role, s.supervisor_id, s.team_id, s.membership_id, 'order');
  elsif not alive then
    gone := coalesce(v.void_reason, 'order_cancelled');
    if s.state <> 'void' then
      -- Before settlement the pieces simply go back to waiting. After it nothing is taken back and no debt is
      -- made: the link is marked for the owner's decision.
      update naturecare_private.invest_links set status = 'released', closed_at = clock_timestamp(), reason = gone
      where item_id = p_item and status in ('reserved','eligible');
      for l in update naturecare_private.invest_links set status = 'disputed', closed_at = clock_timestamp(),
          reason = case gone when 'written_off' then 'written_off_after_settlement' else 'returned_after_settlement' end
          where item_id = p_item and status = 'settled' returning * loop
        perform naturecare_private.invest_log('system', 'sale', p_item, 'disputed', null, jsonb_build_object('link_id', l.id,
          'position_id', l.position_id, 'campaign_id', l.campaign_id, 'qty', l.qty, 'run_id', l.run_id, 'order_no', s.order_no));
      end loop;
      update naturecare_private.invest_sale_items set state = 'void', void_reason = gone, free_qty = 0, updated_at = clock_timestamp()
      where item_id = p_item;
      if gone = 'written_off' then
        perform naturecare_private.invest_log('system', 'sale', p_item, 'written_off', null, jsonb_build_object('order_no', s.order_no));
      end if;
    elsif s.void_reason is distinct from gone then
      update naturecare_private.invest_sale_items set void_reason = gone, updated_at = clock_timestamp() where item_id = p_item;
    end if;
    return;
  end if;
  -- The order names another seller before the sale was collected (the administration moved it): a new version.
  if s.attribution_source = 'order' and s.state <> 'eligible'
    and (v.attribution, v.seller_id, v.supervisor_id, v.team_id, v.membership_id)
      is distinct from (s.attribution, s.seller_id, s.supervisor_id, s.team_id, s.membership_id) then
    perform naturecare_private.invest_set_attribution(p_item, v.attribution, v.seller_id, v.supervisor_id, v.team_id, v.membership_id,
      'order', null);
    perform naturecare_private.invest_log('system', 'sale', p_item, 'reattributed', null,
      jsonb_build_object('order_no', s.order_no, 'attribution', v.attribution, 'seller_id', v.seller_id));
  end if;
  -- The warehouse of an open sale became known or changed: a link made before that may belong to another path
  -- now, so the waiting links are released and the sale is offered again, oldest path first.
  moved := s.state = 'open' and s.warehouse_id is distinct from v.warehouse_id;
  if moved then
    update naturecare_private.invest_links set status = 'released', closed_at = clock_timestamp(), reason = 'warehouse'
    where item_id = p_item and status = 'reserved';
  end if;
  update naturecare_private.invest_sale_items set order_no = v.order_no, qty = v.qty, warehouse_id = v.warehouse_id, void_reason = null,
    -- Restored, edited or served from another warehouse: what was left free is offered again.
    free_qty = case when state = 'void' or qty <> v.qty or warehouse_id is distinct from v.warehouse_id then 0 else free_qty end,
    state = case when v.eligible_at is null then 'open' else 'eligible' end,
    eligible_at = case when v.eligible_at is null then null when state = 'eligible' then eligible_at else v.eligible_at end,
    updated_at = clock_timestamp()
  where item_id = p_item returning * into s;
  if s.state = 'eligible' then
    update naturecare_private.invest_links set status = 'eligible', eligible_at = s.eligible_at where item_id = p_item and status = 'reserved';
  else
    update naturecare_private.invest_links set status = 'reserved', eligible_at = null where item_id = p_item and status = 'eligible';
  end if;
  perform naturecare_private.invest_allocate(p_item);
end $$;
revoke all on function naturecare_private.invest_sync_item(uuid) from public, anon, authenticated;

-- One pass over what changed since the last one. Orders are read here, never through a trigger on them:
--   new lines of products that have an active path (orders created lately, still open, or delivered lately);
--   open lines whose order moved;  lines of an order cancelled or returned lately;
--   lines awaiting settlement whose order is no longer collected.
-- The oldest sale is handled first, so it takes the oldest path. Returns the number of lines handled.
create function naturecare_private.invest_engine(p_also uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare t0 timestamptz := clock_timestamp(); last_pass timestamptz; first_start timestamptz; products uuid[]; since timestamptz;
  todo uuid[]; touched uuid[]; it uuid;
begin
  select ingested_until into last_pass from naturecare_private.invest_engine_state where id;
  select min(x.started), array_agg(distinct x.product_id) into first_start, products
  from (select confirmed_at started, product_id from naturecare_private.invest_positions where status = 'active' and model <> 'collective'
    union all select activated_at, product_id from naturecare_private.invest_campaigns where status = 'active') x;
  -- An hour of overlap covers an order whose transaction was still open during the last pass.
  since := coalesce(last_pass, first_start) - interval '1 hour';
  select array_agg(q.item_id order by q.created_at, q.order_no, q.item_id), array_agg(distinct q.product_id) into todo, touched
  from (select distinct on (u.item_id) u.* from (
      select i.id item_id, i.product_id, o.created_at, o.order_no
      from public.orders o join public.order_items i on i.order_id = o.id
        left join naturecare_private.invest_sale_items s on s.item_id = i.id
      where products is not null and i.product_id = any (products) and o.created_at >= first_start
        and (o.created_at >= since or o.status in ('new','assigned','in_delivery','no_answer','closed','other')
          or (o.status = 'delivered' and o.delivered_at >= since))
        and o.status not in ('cancelled','returned') and (s.item_id is null or s.state = 'void')
        and not (o.status = 'delivered' and o.fulfillment_type is not distinct from 'shipping' and o.cod_state is not distinct from 'written_off')
      union all
      -- a written-off order that is collectable again
      select s.item_id, s.product_id, s.order_created_at, s.order_no
      from naturecare_private.invest_sale_items s join public.orders o on o.id = s.order_id
      where s.void_reason = 'written_off' and s.state = 'void' and o.status not in ('cancelled','returned')
        and not (o.status = 'delivered' and o.fulfillment_type is not distinct from 'shipping' and o.cod_state is not distinct from 'written_off')
      union all
      select s.item_id, s.product_id, s.order_created_at, s.order_no
      from naturecare_private.invest_sale_items s left join lateral naturecare_private.invest_item_view(s.item_id) v on true
      where s.state = 'open' and (v.order_id is null or not v.alive or v.eligible_at is not null or v.qty <> s.qty
        or v.product_id <> s.product_id or v.warehouse_id is distinct from s.warehouse_id
        or (s.attribution_source = 'order' and (v.attribution, v.seller_id, v.supervisor_id, v.team_id, v.membership_id)
          is distinct from (s.attribution, s.seller_id, s.supervisor_id, s.team_id, s.membership_id)))
      union all
      select s.item_id, s.product_id, s.order_created_at, s.order_no
      from public.orders o join naturecare_private.invest_sale_items s on s.order_id = o.id
      where o.status in ('cancelled','returned') and o.status_at >= coalesce(last_pass, t0) - interval '1 hour' and s.state <> 'void'
      union all
      select s.item_id, s.product_id, s.order_created_at, s.order_no
      from naturecare_private.invest_links l join naturecare_private.invest_sale_items s on s.item_id = l.item_id
        left join public.orders o on o.id = s.order_id
      where l.status = 'eligible' and naturecare_private.invest_order_collected_at(o) is null) u
    order by u.item_id) q;
  -- p_also: products the caller works on next, locked here so that all product locks are taken in one fixed order.
  if todo is not null or p_also is not null then
    perform naturecare_private.invest_lock_products(coalesce(touched, '{}'::uuid[]) || coalesce(p_also, '{}'::uuid[]));
  end if;
  if todo is not null then
    foreach it in array todo loop
      perform naturecare_private.invest_sync_item(it);
    end loop;
  end if;
  update naturecare_private.invest_engine_state set ingested_until = t0 where id;
  return coalesce(cardinality(todo), 0);
end $$;
revoke all on function naturecare_private.invest_engine(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Settlement
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_cutoff(p_mode text) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_mode = 'now' then return clock_timestamp(); end if;
  if p_mode = 'closed_days' then return naturecare_private.day_start(naturecare_private.today()); end if;
  raise exception 'نطاق التسوية غير صالح';
end $$;
revoke all on function naturecare_private.invest_cutoff(text) from public, anon, authenticated;

-- What a run with this cutoff owes, one row per participation. The preview and the run both read it.
--   selected, basket: n collected pieces return n x cost and pay n x profit;
--   collective: the cumulative share of the batch (q/N x s x cost, q/N x s x profit) rounded down to the cent,
--   minus what was already paid.
create function naturecare_private.invest_due(p_cutoff timestamptz)
  returns table(path uuid, collective boolean, path_no bigint, position_id uuid, position_no bigint, pieces integer, links integer,
    principal numeric, profit numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, false, p.position_no, p.id, p.position_no, d.n, d.k, d.n * p.unit_cost, d.n * p.unit_profit
  from (select l.position_id, sum(l.qty)::integer n, count(*)::integer k from naturecare_private.invest_links l
      where l.status = 'eligible' and l.eligible_at < p_cutoff and l.position_id is not null group by l.position_id) d
    join naturecare_private.invest_positions p on p.id = d.position_id
  union all
  select c.id, true, c.campaign_no, p.id, p.position_no, d.n, d.k,
    round(div(p.shares::numeric * (c.settled_units + d.n) * (c.unit_cost * 100), c.shares_total) / 100, 2) - p.recovered_principal,
    round(div(p.shares::numeric * (c.settled_units + d.n) * (c.unit_profit * 100), c.shares_total) / 100, 2) - p.realized_profit
  from (select l.campaign_id, sum(l.qty)::integer n, count(*)::integer k from naturecare_private.invest_links l
      where l.status = 'eligible' and l.eligible_at < p_cutoff and l.campaign_id is not null group by l.campaign_id) d
    join naturecare_private.invest_campaigns c on c.id = d.campaign_id
    join naturecare_private.invest_positions p on p.campaign_id = c.id and p.status = 'active'
$$;
revoke all on function naturecare_private.invest_due(timestamptz) from public, anon, authenticated;

create function naturecare_private.invest_run_json(r naturecare_private.invest_runs) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'run_no', r.run_no, 'reference', 'NC-SET-' || r.run_no, 'mode', r.mode, 'cutoff', r.cutoff,
    'at', r.at, 'by', case when r.by is not null then naturecare_private.person_name(r.by) end, 'links', r.links, 'pieces', r.pieces,
    'principal', r.principal, 'profit', r.profit, 'positions', r.positions)
$$;
revoke all on function naturecare_private.invest_run_json(naturecare_private.invest_runs) from public, anon, authenticated;

-- One settlement run. The caller holds the engine lock and has checked settlement_enabled. A link is paid once:
-- it leaves "eligible" in the same step that writes its entries, and the entries carry a key of the run and the
-- participation. Each path is paid in its own block, so one that cannot be paid now is logged and waits for the
-- next run without holding the others back. Returns the run id, or null when nothing was due and p_always is false.
create function naturecare_private.invest_settle(p_mode text, p_by uuid, p_always boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cutoff timestamptz := naturecare_private.invest_cutoff(p_mode); run naturecare_private.invest_runs; d record; x record; u record;
  p naturecare_private.invest_positions; marked integer; tag text; cur text := naturecare_private.currency_label();
begin
  if not p_always and not exists (select 1 from naturecare_private.invest_links where status = 'eligible' and eligible_at < cutoff) then
    return null;
  end if;
  insert into naturecare_private.invest_runs(mode, cutoff, by) values (p_mode, cutoff, p_by) returning * into run;
  tag := 'NC-SET-' || run.run_no;
  for d in select y.path, y.collective, min(y.pieces) pieces, jsonb_agg(jsonb_build_object('position_id', y.position_id,
        'principal', y.principal, 'profit', y.profit) order by y.position_no) dues
      from naturecare_private.invest_due(cutoff) y group by y.path, y.collective, y.path_no order by y.collective, y.path_no loop
    begin
      -- The links are marked first: what is paid below is exactly what was marked.
      with m as (update naturecare_private.invest_links set status = 'settled', settled_at = clock_timestamp(), run_id = run.id
        where status = 'eligible' and eligible_at < cutoff and coalesce(campaign_id, position_id) = d.path returning qty)
      select coalesce(sum(qty), 0) into marked from m;
      if marked <> d.pieces then raise exception 'تغيّرت الروابط أثناء التسوية'; end if;
      if d.collective then
        update naturecare_private.invest_campaigns set settled_units = settled_units + marked, updated_at = clock_timestamp()
        where id = d.path and status = 'active';
        if not found then raise exception 'الفرصة ليست نشطة'; end if;
      end if;
      for x in select * from jsonb_to_recordset(d.dues) as t(position_id uuid, principal numeric, profit numeric) loop
        select * into p from naturecare_private.invest_positions where id = x.position_id for update;
        if p.status <> 'active' then raise exception 'المشاركة ليست نشطة'; end if;
        if p.currency <> cur then raise exception 'عملة المشاركة غير عملة النظام الحالية'; end if;
        if x.principal < 0 or x.profit < 0 then raise exception 'صُرف لهذه المشاركة أكثر من استحقاقها'; end if;
        continue when x.principal = 0 and x.profit = 0;
        if x.principal > 0 and naturecare_private.invest_add(p.user_id, 'principal_return', x.principal, 'position', p.id,
            'أصل مسترد · ' || tag || ' · NC-INV-' || p.position_no, 'invest:settle:' || run.id || ':' || p.id || ':principal', run.id) is null then
          raise exception 'صُرفت هذه التسوية من قبل';
        end if;
        if x.profit > 0 and naturecare_private.invest_add(p.user_id, 'profit', x.profit, 'position', p.id,
            'ربح محقق · ' || tag || ' · NC-INV-' || p.position_no, 'invest:settle:' || run.id || ':' || p.id || ':profit', run.id) is null then
          raise exception 'صُرفت هذه التسوية من قبل';
        end if;
        update naturecare_private.invest_positions set
          settled_pieces = settled_pieces + case when model = 'collective' then 0 else marked end,
          recovered_principal = recovered_principal + x.principal, realized_profit = realized_profit + x.profit,
          status = case when model <> 'collective' and settled_pieces + marked = pieces then 'completed' else status end,
          closed_at = case when model <> 'collective' and settled_pieces + marked = pieces then clock_timestamp() end,
          revision = revision + 1
        where id = p.id returning * into p;
        insert into naturecare_private.invest_payouts(run_id, position_id, pieces, principal, profit)
        values (run.id, p.id, marked, x.principal, x.profit);
        perform naturecare_private.invest_log('system', 'position', p.id, 'settled', null,
          jsonb_build_object('run_id', run.id, 'pieces', marked, 'principal', x.principal, 'profit', x.profit));
        if p.status = 'completed' then
          perform naturecare_private.invest_log('system', 'position', p.id, 'completed', null, null);
        end if;
      end loop;
    exception when others then
      -- The same path failing again is logged once a Damascus day, not on every pass of the job.
      if not exists (select 1 from naturecare_private.invest_events e where e.entity = 'settlement' and e.action = 'failed'
          and e.data ->> 'path' = d.path::text and e.at >= naturecare_private.day_start(naturecare_private.today())) then
        perform naturecare_private.invest_log('system', 'settlement', run.id, 'failed', left(sqlerrm, 600),
          jsonb_build_object('path', d.path, 'collective', d.collective));
      end if;
    end;
  end loop;
  update naturecare_private.invest_runs set
    (links, pieces) = (select count(*), coalesce(sum(qty), 0) from naturecare_private.invest_links where run_id = run.id),
    (positions, principal, profit) = (select count(*), coalesce(sum(principal), 0), coalesce(sum(profit), 0)
      from naturecare_private.invest_payouts where run_id = run.id)
  where id = run.id returning * into run;
  -- A scheduled run that paid nothing (every due path failed) leaves no run behind; the failure is in the log.
  if p_by is null and run.links = 0 then
    delete from naturecare_private.invest_runs where id = run.id;
    return null;
  end if;
  perform naturecare_private.invest_log(case when p_by is null then 'system' else 'admin' end, 'settlement', run.id, 'run', null,
    jsonb_build_object('mode', p_mode, 'links', run.links, 'pieces', run.pieces, 'principal', run.principal, 'profit', run.profit));
  -- One notice per investor per run, then one per participation that this run completed.
  for u in select q.user_id, sum(y.principal) principal, sum(y.profit) profit
      from naturecare_private.invest_payouts y join naturecare_private.invest_positions q on q.id = y.position_id
      where y.run_id = run.id group by q.user_id loop
    perform naturecare_private.invest_notify(u.user_id, 'invset' || run.run_no, 'صُرفت تسوية استثماراتك',
      'أُضيف إلى محفظة استثماراتك: أصل مسترد ' || naturecare_private.invest_money(u.principal) || '، وربح محقق '
        || naturecare_private.invest_money(u.profit) || '. المرجع ' || tag || '.');
  end loop;
  for u in select q.user_id, q.position_no from naturecare_private.invest_payouts y
      join naturecare_private.invest_positions q on q.id = y.position_id where y.run_id = run.id and q.status = 'completed' loop
    perform naturecare_private.invest_notify(u.user_id, 'invpos' || u.position_no, 'اكتملت مشاركتك',
      'استُرد أصل المشاركة NC-INV-' || u.position_no || ' كاملاً مع ربحها.');
  end loop;
  return run.id;
end $$;
revoke all on function naturecare_private.invest_settle(text, uuid, boolean) from public, anon, authenticated;

-- The scheduled job: bring the links up to date, then pay the closed Damascus days when settlement is switched
-- on. Cheap when nothing moved, and a second caller leaves at once. The master switch is not read here: it stops
-- new money only, and participations that already exist keep their links and settlements.
create function naturecare_private.invest_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_settings;
begin
  select * into s from naturecare_private.invest_settings where id;
  if not pg_try_advisory_xact_lock(61382, 0) then return; end if;
  perform naturecare_private.invest_engine();
  if s.settlement_enabled then perform naturecare_private.invest_settle('closed_days', null, false); end if;
end $$;
revoke all on function naturecare_private.invest_tick() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Administration. Lists return 50 rows a page.
-- ---------------------------------------------------------------------------------------------------------------
-- Reads of a form's JSON that give null (or an Arabic message) for a wrong value instead of a cast error.
create function naturecare_private.invest_json_number(p_data jsonb, p_key text, p_scale integer) returns numeric
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_data -> p_key) = 'number' then
    (select case when x.n = round(x.n, p_scale) and abs(x.n) <= case when p_scale = 0 then 1000000000 else 9999999999.99 end then x.n end
      from (select (p_data ->> p_key)::numeric n) x) end
$$;
revoke all on function naturecare_private.invest_json_number(jsonb, text, integer) from public, anon, authenticated;

create function naturecare_private.invest_json_time(p_data jsonb, p_key text) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare at timestamptz;
begin
  begin
    at := nullif(p_data ->> p_key, '')::timestamptz;
  exception when others then
    raise exception 'تاريخ غير صالح';
  end;
  if not isfinite(at) then raise exception 'تاريخ غير صالح'; end if;
  return at;
end $$;
revoke all on function naturecare_private.invest_json_time(jsonb, text) from public, anon, authenticated;

-- One id or a list of ids, sorted and without repeats. Null for nothing (a null warehouse list = every warehouse).
create function naturecare_private.invest_json_uuids(p_value jsonb) returns uuid[]
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  if jsonb_typeof(p_value) <> 'array' then p_value := jsonb_build_array(p_value); end if;
  return (select array_agg(distinct x::uuid) from jsonb_array_elements_text(p_value) x);
exception when others then
  raise exception 'معرّف غير صالح';
end $$;
revoke all on function naturecare_private.invest_json_uuids(jsonb) from public, anon, authenticated;

create function naturecare_private.invest_product_stats(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (x.pool - 'need') || jsonb_build_object(
    'fundable', case when (x.t).id is not null then naturecare_private.invest_fundable(x.t) else 0 end,
    'positions_active', k.n, 'investors', k.people)
  from (select y.t, naturecare_private.invest_pool(p_product, (y.t).warehouse_ids) pool
      from (select naturecare_private.invest_terms_current(p_product) t) y) x,
    (select count(*) n, count(distinct user_id) people from naturecare_private.invest_positions
      where product_id = p_product and status in ('held','active')) k
$$;
revoke all on function naturecare_private.invest_product_stats(uuid) from public, anon, authenticated;

create function public.invest_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select jsonb_build_object('settings', naturecare_private.invest_settings_json(), 'currency', naturecare_private.currency_label(),
    'totals', jsonb_build_object(
      'wallets', (select count(*) from (select user_id from naturecare_private.invest_entries
        union select user_id from naturecare_private.invest_deposits) w),
      'available', (select coalesce(sum(amount), 0) from naturecare_private.invest_entries),
      'held', p.held, 'active_principal', p.working, 'recovered_principal', p.recovered, 'realized_profit', p.profit,
      'pending_deposits', d.total, 'pending_deposit_count', d.n),
    'attention', jsonb_build_object('shamcash_review', d.review, 'cash_pending', d.cash,
      'sales_review', (select count(*) from naturecare_private.invest_sale_items where attribution = 'review' and state <> 'void'),
      'uncovered_products', (select count(*) from (select product_id from naturecare_private.invest_positions
          where status = 'active' and model <> 'collective'
          union select product_id from naturecare_private.invest_campaigns where status in ('open','active')) f
        where (naturecare_private.invest_product_stats(f.product_id) ->> 'uncovered')::integer > 0),
      'disputed_links', (select count(*) from naturecare_private.invest_links where status = 'disputed')),
    'job', jsonb_build_object('scheduled', naturecare_private.invest_job_scheduled(),
      'awaiting_links', (select count(*) from naturecare_private.invest_links where status = 'eligible'),
      'last_run', (select naturecare_private.invest_run_json(r) from naturecare_private.invest_runs r order by r.run_no desc limit 1)),
    'as_of', now()) into result
  from (select coalesce(sum(principal) filter (where status = 'held'), 0) held,
      coalesce(sum(principal - recovered_principal) filter (where status = 'active'), 0) working,
      coalesce(sum(recovered_principal), 0) recovered, coalesce(sum(realized_profit), 0) profit
    from naturecare_private.invest_positions) p,
    (select coalesce(sum(amount) filter (where status in ('pending','awaiting_transfer','pending_review','needs_info')), 0) total,
      count(*) filter (where status in ('pending','awaiting_transfer','pending_review','needs_info')) n,
      count(*) filter (where channel = 'shamcash' and status = 'pending_review') review,
      count(*) filter (where channel = 'captain_cash' and status = 'pending') cash
    from naturecare_private.invest_deposits) d;
  return result;
end $$;
revoke all on function public.invest_admin_overview() from public, anon;
grant execute on function public.invest_admin_overview() to authenticated;

-- ---- product terms ------------------------------------------------------------------------------------------------
create function naturecare_private.invest_admin_product_json(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('product', naturecare_private.invest_product_json(p.id)
      || jsonb_build_object('active', p.active and p.archived_at is null),
    'current', case when (c.t).id is not null then naturecare_private.invest_terms_json(c.t) end,
    'pending', (select naturecare_private.invest_terms_json(t) from naturecare_private.invest_terms t
      where t.product_id = p.id and t.effective_at > clock_timestamp() and t.version > coalesce((c.t).version, 0)
      order by t.version desc limit 1),
    'versions', coalesce((select jsonb_agg(naturecare_private.invest_terms_json(t) order by t.version desc)
      from naturecare_private.invest_terms t where t.product_id = p.id), '[]'::jsonb),
    'stats', naturecare_private.invest_product_stats(p.id),
    'warehouses', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) order by w.name, w.id)
      from public.warehouses w), '[]'::jsonb),
    'general_team_policy', (select team_sales_policy from naturecare_private.invest_settings where id))
  from public.products p cross join lateral (select naturecare_private.invest_terms_current(p.id) t) c
  where p.id = p_product
$$;
revoke all on function naturecare_private.invest_admin_product_json(uuid) from public, anon, authenticated;

-- Products that have investment terms. A row is the product card without its versions:
-- { product, current, pending, stats }. p_filters: { "q", "status": "enabled" | "paused" | "disabled" }.
create function public.invest_admin_products(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); st text := nullif(f ->> 'status', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select p.id, p.name from public.products p cross join lateral (select naturecare_private.invest_terms_current(p.id) t) c
    where exists (select 1 from naturecare_private.invest_terms x where x.product_id = p.id)
      and (q = '' or strpos(lower(p.name), q) > 0)
      and (st is null or st = case when (c.t).id is null or not (c.t).enabled then 'disabled' when (c.t).paused then 'paused'
        else 'enabled' end))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_admin_product_json(x.id) - 'versions' - 'warehouses'
        - 'general_team_policy' order by x.name, x.id)
      from (select * from m order by name, id offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_products(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_products(jsonb, integer) to authenticated;

create function public.invest_admin_product(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  result := naturecare_private.invest_admin_product_json(p_product);
  if result is null then raise exception 'المنتج غير موجود'; end if;
  return result;
end $$;
revoke all on function public.invest_admin_product(uuid) from public, anon;
grant execute on function public.invest_admin_product(uuid) to authenticated;

-- A save is always a new version: participations already confirmed keep the version they were made under.
-- Returns the new terms JSON.
create function public.invest_admin_save_product_terms(p_request uuid, p_product uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb := coalesce(p_data, '{}'::jsonb); seen jsonb; t naturecare_private.invest_terms;
  cost numeric := naturecare_private.invest_json_number(d, 'unit_cost', 2); profit numeric := naturecare_private.invest_json_number(d, 'unit_profit', 2);
  lo numeric := naturecare_private.invest_json_number(d, 'min_pieces', 0); hi numeric := naturecare_private.invest_json_number(d, 'max_pieces', 0);
  qty numeric := naturecare_private.invest_json_number(d, 'eligible_qty', 0);
  spare numeric := case when d -> 'reserve_qty' is null or jsonb_typeof(d -> 'reserve_qty') = 'null' then 0
    else naturecare_private.invest_json_number(d, 'reserve_qty', 0) end;
  policy text := coalesce(nullif(d ->> 'team_policy', ''), 'inherit'); memo text := nullif(btrim(coalesce(d ->> 'note', '')), '');
  places uuid[]; starts timestamptz;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'terms', jsonb_build_array(p_product, d)::text);
  if seen is not null then return seen; end if;
  if not exists (select 1 from public.products where id = p_product) then raise exception 'المنتج غير موجود'; end if;
  if jsonb_typeof(d -> 'enabled') is distinct from 'boolean' then raise exception 'حدّد إن كان الاستثمار بهذا المنتج مفعّلاً'; end if;
  if d ? 'paused' and jsonb_typeof(d -> 'paused') not in ('boolean','null') then raise exception 'قيمة الإيقاف المؤقت غير صالحة'; end if;
  if cost is null or cost <= 0 then raise exception 'كلفة استثمار القطعة مبلغ أكبر من صفر'; end if;
  if profit is null or profit < 0 then raise exception 'اكتب الربح الثابت للقطعة: صفر أو أكثر'; end if;
  if lo is null or lo < 1 then raise exception 'الحد الأدنى عدد قطع صحيح أكبر من صفر'; end if;
  if hi is null or hi < lo then raise exception 'الحد الأعلى عدد قطع صحيح لا يقل عن الحد الأدنى'; end if;
  if qty is null or qty < 0 then raise exception 'الكمية المتاحة للاستثمار عدد صحيح: صفر أو أكثر'; end if;
  if spare is null or spare < 0 then raise exception 'احتياطي الشركة عدد صحيح: صفر أو أكثر'; end if;
  if hi * cost > 9999999999.99 then raise exception 'أصل المشاركة عند الحد الأعلى أكبر من المسموح للقيد الواحد'; end if;
  if policy not in ('inherit','exclude','count') then raise exception 'سياسة مبيعات الفريق غير صالحة'; end if;
  if length(coalesce(memo, '')) > 600 then raise exception 'الملاحظة أطول من المسموح'; end if;
  places := naturecare_private.invest_json_uuids(d -> 'warehouse_ids');
  if places is not null and (select count(*) from public.warehouses where id = any (places)) <> cardinality(places) then
    raise exception 'مستودع غير موجود';
  end if;
  starts := naturecare_private.invest_json_time(d, 'effective_at');
  -- Under the product lock a confirmation sees either the version it previewed or this one, never half of each.
  perform naturecare_private.invest_lock_products(array[p_product]);
  insert into naturecare_private.invest_terms(product_id, version, enabled, paused, unit_cost, unit_profit, currency, min_pieces, max_pieces,
    eligible_qty, reserve_qty, warehouse_ids, team_policy, effective_at, note, created_by)
  values (p_product, coalesce((select max(version) from naturecare_private.invest_terms where product_id = p_product), 0) + 1,
    (d ->> 'enabled')::boolean, coalesce((d ->> 'paused')::boolean, false), cost, profit, naturecare_private.currency_label(), lo, hi, qty,
    spare, places, policy, greatest(coalesce(starts, clock_timestamp()), clock_timestamp()), memo, public.current_business_auth_id())
  returning * into t;
  perform naturecare_private.invest_log('admin', 'terms', t.id, 'saved', memo, jsonb_build_object('product_id', p_product, 'version', t.version));
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_terms_json(t));
end $$;
revoke all on function public.invest_admin_save_product_terms(uuid, uuid, jsonb) from public, anon;
grant execute on function public.invest_admin_save_product_terms(uuid, uuid, jsonb) to authenticated;

-- ---- participations -----------------------------------------------------------------------------------------------
create function naturecare_private.invest_admin_position_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select j.body || jsonb_build_object('user_id', p.user_id, 'user_name', a.name, 'user_phone', a.phone,
    'links', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'order_no', s.order_no, 'qty', l.qty, 'status', l.status,
        'at', coalesce(l.closed_at, l.settled_at, l.eligible_at, l.created_at)) order by l.created_at, l.id)
      from naturecare_private.invest_links l join naturecare_private.invest_sale_items s on s.item_id = l.item_id
      where l.position_id = p.id or (p.campaign_id is not null and l.campaign_id = p.campaign_id)), '[]'::jsonb),
    'can', (j.body -> 'can') || jsonb_build_object('close', p.status = 'active' and p.model <> 'collective'
      and (select early_close_enabled from naturecare_private.invest_settings where id)
      and not exists (select 1 from naturecare_private.invest_links l where l.position_id = p.id and l.status in ('reserved','eligible'))))
  from naturecare_private.invest_positions p left join naturecare_private.staff_accounts a on a.user_id = p.user_id
    cross join lateral (select naturecare_private.invest_position_json(p) body) j
  where p.id = p_id
$$;
revoke all on function naturecare_private.invest_admin_position_json(uuid) from public, anon, authenticated;

create function public.invest_admin_positions(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); kind text := nullif(f ->> 'model', ''); st text := nullif(f ->> 'status', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select p, a.name, a.phone from naturecare_private.invest_positions p
      left join naturecare_private.staff_accounts a on a.user_id = p.user_id
      left join public.products g on g.id = p.product_id
    where (kind is null or p.model = kind)
      and (st is null or p.status = st or (st in ('open','done') and (p.status in ('held','active')) = (st = 'open')))
      and (q = '' or p.position_no::text = ltrim(q, '#') or lower('NC-INV-' || p.position_no) = q
        or strpos(lower(coalesce(a.name, '')), q) > 0 or strpos(coalesce(a.phone, ''), q) > 0 or strpos(lower(coalesce(g.name, '')), q) > 0))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_position_json(x.p, false)
        || jsonb_build_object('user_id', (x.p).user_id, 'user_name', x.name, 'user_phone', x.phone) order by (x.p).position_no desc)
      from (select * from m order by (m.p).position_no desc offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_positions(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_positions(jsonb, integer) to authenticated;

create function public.invest_admin_position(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  result := naturecare_private.invest_admin_position_json(p_id);
  if result is null then raise exception 'المشاركة غير موجودة'; end if;
  return result;
end $$;
revoke all on function public.invest_admin_position(uuid) from public, anon;
grant execute on function public.invest_admin_position(uuid) to authenticated;

-- Early close of pieces (selected, basket): an open decision, so it is refused while early_close_enabled is off.
-- When on: the principal of the pieces that were never sold comes back once, with no profit, and only when no
-- piece of the participation is linked to an order on its way.
create function public.invest_admin_close_position(p_id uuid, p_request uuid, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p naturecare_private.invest_positions; seen jsonb; why text := nullif(btrim(coalesce(p_reason, '')), ''); back numeric;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'close_position', jsonb_build_array(p_id, p_revision, why)::text);
  if seen is not null then return seen; end if;
  if why is null or length(why) > 300 then raise exception 'اكتب سبب الإقفال (حتى 300 حرف)'; end if;
  -- The engine lock: no sale is linked and nothing is settled while the participation is being closed.
  perform pg_advisory_xact_lock(61382, 0);
  select * into p from naturecare_private.invest_positions where id = p_id;
  if not found then raise exception 'المشاركة غير موجودة'; end if;
  -- Orders made since the last pass are read first, so a piece sold a moment ago is seen as linked below.
  perform naturecare_private.invest_engine(array[p.product_id]);
  select * into p from naturecare_private.invest_positions where id = p_id for update;
  if p.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت المشاركة منذ فتحها. راجعها ثم أعد المحاولة.';
  end if;
  if p.model = 'collective' then raise exception 'مشاركة الفرصة الجماعية تُقفل بإقفال الفرصة نفسها'; end if;
  if p.status <> 'active' then raise exception 'تُقفل المشاركة النشطة فقط'; end if;
  if not (select early_close_enabled from naturecare_private.invest_settings where id) then
    raise exception using errcode = 'NC403', message = 'الإقفال المبكر غير مفعّل: ينتظر قرار سياسة نهاية العقد';
  end if;
  if exists (select 1 from naturecare_private.invest_links where position_id = p.id and status in ('reserved','eligible')) then
    raise exception 'في المشاركة قطع مرتبطة بطلبات لم تُسوَّ بعد. تُقفل بعد تسويتها أو تحرّرها.';
  end if;
  if p.currency <> naturecare_private.currency_label() then raise exception 'عملة المشاركة غير عملة النظام الحالية'; end if;
  back := (p.pieces - p.settled_pieces) * p.unit_cost;
  if naturecare_private.invest_add(p.user_id, 'close_return', back, 'position', p.id,
      'أصل مردود عند إقفال المشاركة NC-INV-' || p.position_no, 'invest:close:' || p.id || ':return') is null then
    raise exception 'أُقفلت هذه المشاركة من قبل';
  end if;
  update naturecare_private.invest_positions set status = 'closed', returned_principal = back, closed_at = clock_timestamp(),
    close_reason = why, revision = revision + 1 where id = p.id;
  perform naturecare_private.invest_log('admin', 'position', p.id, 'closed', why,
    jsonb_build_object('pieces', p.pieces - p.settled_pieces, 'returned', back));
  perform naturecare_private.invest_notify(p.user_id, 'invpos' || p.position_no, 'أُقفلت مشاركتك',
    'أقفلت الإدارة المشاركة NC-INV-' || p.position_no || ' وأعادت إلى محفظتك ' || naturecare_private.invest_money(back)
      || ' أصل القطع غير المباعة.');
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_admin_position_json(p_id));
end $$;
revoke all on function public.invest_admin_close_position(uuid, uuid, integer, text) from public, anon;
grant execute on function public.invest_admin_close_position(uuid, uuid, integer, text) to authenticated;

-- ---- campaigns ----------------------------------------------------------------------------------------------------
create function naturecare_private.invest_admin_campaign_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.invest_campaign_json(c, null, true) || jsonb_build_object('subscribers', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'user_name', naturecare_private.person_name(p.user_id), 'shares', p.shares,
      'amount', p.principal, 'position_id', p.id, 'status', p.status) order by p.position_no)
    from naturecare_private.invest_positions p where p.campaign_id = c.id), '[]'::jsonb))
  from naturecare_private.invest_campaigns c where c.id = p_id
$$;
revoke all on function naturecare_private.invest_admin_campaign_json(uuid) from public, anon, authenticated;

create function public.invest_admin_campaigns(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); st text := nullif(f ->> 'status', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select c from naturecare_private.invest_campaigns c left join public.products g on g.id = c.product_id
    where (st is null or c.status = st)
      and (q = '' or c.campaign_no::text = ltrim(q, '#') or lower('NC-CMP-' || c.campaign_no) = q
        or strpos(lower(c.title), q) > 0 or strpos(lower(coalesce(g.name, '')), q) > 0))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_campaign_json(x.c, null, true) order by (x.c).campaign_no desc)
      from (select * from m order by (m.c).campaign_no desc offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_campaigns(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_campaigns(jsonb, integer) to authenticated;

create function public.invest_admin_campaign(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  result := naturecare_private.invest_admin_campaign_json(p_id);
  if result is null then raise exception 'الفرصة غير موجودة'; end if;
  return result;
end $$;
revoke all on function public.invest_admin_campaign(uuid) from public, anon;
grant execute on function public.invest_admin_campaign(uuid) to authenticated;

-- Create (revision 0, p_id made by the console) or edit. A draft is edited freely; once subscription is open only
-- the title, the note and the closing time change, so an unfilled campaign can be given more time.
create function public.invest_admin_campaign_save(p_id uuid, p_revision integer, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb := coalesce(p_data, '{}'::jsonb); c naturecare_private.invest_campaigns; n naturecare_private.invest_campaigns;
  price numeric; same boolean;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_id is null then raise exception 'بيانات الفرصة ناقصة'; end if;
  n.title := btrim(coalesce(d ->> 'title', '')); n.note := nullif(btrim(coalesce(d ->> 'note', '')), '');
  n.product_id := (naturecare_private.invest_json_uuids(d -> 'product_id'))[1];
  n.batch_qty := naturecare_private.invest_json_number(d, 'batch_qty', 0);
  n.shares_total := naturecare_private.invest_json_number(d, 'shares_total', 0);
  n.unit_cost := naturecare_private.invest_json_number(d, 'unit_cost', 2);
  n.unit_profit := naturecare_private.invest_json_number(d, 'unit_profit', 2);
  n.min_shares := case when d -> 'min_shares' is null or jsonb_typeof(d -> 'min_shares') = 'null' then 1
    else naturecare_private.invest_json_number(d, 'min_shares', 0) end;
  n.max_shares := naturecare_private.invest_json_number(d, 'max_shares', 0);
  n.opens_at := naturecare_private.invest_json_time(d, 'opens_at'); n.closes_at := naturecare_private.invest_json_time(d, 'closes_at');
  n.warehouse_ids := naturecare_private.invest_json_uuids(d -> 'warehouse_ids');
  if length(n.title) not between 1 and 120 then raise exception 'اكتب عنوان الفرصة (حتى 120 حرفاً)'; end if;
  if length(coalesce(n.note, '')) > 600 then raise exception 'الملاحظة أطول من المسموح'; end if;
  if n.product_id is null or not exists (select 1 from public.products where id = n.product_id and active and archived_at is null) then
    raise exception 'اختر منتج الدفعة من المنتجات الفعالة';
  end if;
  if n.batch_qty is null or n.batch_qty < 1 then raise exception 'قطع الدفعة عدد صحيح أكبر من صفر'; end if;
  if n.shares_total is null or n.shares_total < 1 then raise exception 'عدد الحصص عدد صحيح أكبر من صفر'; end if;
  if n.unit_cost is null or n.unit_cost <= 0 then raise exception 'كلفة القطعة مبلغ أكبر من صفر'; end if;
  if n.unit_profit is null or n.unit_profit < 0 then raise exception 'اكتب الربح الثابت للقطعة: صفر أو أكثر'; end if;
  if n.min_shares is null or n.min_shares < 1 then raise exception 'أدنى حصص للمكتتبة عدد صحيح أكبر من صفر'; end if;
  if n.max_shares is null or n.max_shares < n.min_shares or n.max_shares > n.shares_total then
    raise exception 'أقصى حصص للمكتتبة بين الأدنى وعدد الحصص';
  end if;
  if n.closes_at is null then raise exception 'حدّد موعد إغلاق الاكتتاب'; end if;
  if n.opens_at is not null and n.closes_at <= n.opens_at then raise exception 'موعد الإغلاق يجب أن يكون بعد موعد الفتح'; end if;
  price := round(n.batch_qty * n.unit_cost / n.shares_total, 2);
  if price * n.shares_total <> n.batch_qty * n.unit_cost then
    raise exception 'سعر الحصة لا يخرج بكسر من منزلتين: غيّر عدد الحصص أو كلفة القطعة';
  end if;
  if price * n.max_shares > 9999999999.99 then raise exception 'مبلغ أقصى اكتتاب أكبر من المسموح للقيد الواحد'; end if;
  if n.warehouse_ids is not null
    and (select count(*) from public.warehouses where id = any (n.warehouse_ids)) <> cardinality(n.warehouse_ids) then
    raise exception 'مستودع غير موجود';
  end if;
  if coalesce(p_revision, 0) = 0 then
    insert into naturecare_private.invest_campaigns(id, title, note, product_id, batch_qty, shares_total, share_price, unit_cost, unit_profit,
      currency, min_shares, max_shares, opens_at, closes_at, warehouse_ids, created_by)
    values (p_id, n.title, n.note, n.product_id, n.batch_qty, n.shares_total, price, n.unit_cost, n.unit_profit,
      naturecare_private.currency_label(), n.min_shares, n.max_shares, n.opens_at, n.closes_at, n.warehouse_ids,
      public.current_business_auth_id())
    on conflict (id) do nothing;
    if found then
      perform naturecare_private.invest_log('admin', 'campaign', p_id, 'created', null, d);
      return naturecare_private.invest_admin_campaign_json(p_id);
    end if;
  end if;
  select * into c from naturecare_private.invest_campaigns where id = p_id for update;
  if not found then raise exception 'الفرصة غير موجودة'; end if;
  same := (c.product_id, c.batch_qty, c.shares_total, c.unit_cost, c.unit_profit, c.min_shares, c.max_shares, c.warehouse_ids)
    is not distinct from (n.product_id, n.batch_qty, n.shares_total, n.unit_cost, n.unit_profit, n.min_shares, n.max_shares, n.warehouse_ids);
  if coalesce(p_revision, 0) = 0 then
    -- The same create sent again after a lost reply.
    if c.revision = 1 and c.status = 'draft' then
      if same and (c.title, c.note, c.opens_at, c.closes_at) is not distinct from (n.title, n.note, n.opens_at, n.closes_at) then
        return naturecare_private.invest_admin_campaign_json(p_id);
      end if;
      raise exception 'طلب مكرر ببيانات مختلفة';
    end if;
    raise exception using errcode = 'NC409', message = 'تغيّرت الفرصة منذ فتحها. راجعها ثم أعد المحاولة.';
  end if;
  if c.revision <> p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت الفرصة منذ فتحها. راجعها ثم أعد المحاولة.';
  end if;
  if c.status = 'draft' then
    update naturecare_private.invest_campaigns set title = n.title, note = n.note, product_id = n.product_id, batch_qty = n.batch_qty,
      shares_total = n.shares_total, share_price = price, unit_cost = n.unit_cost, unit_profit = n.unit_profit,
      currency = naturecare_private.currency_label(), min_shares = n.min_shares, max_shares = n.max_shares, opens_at = n.opens_at,
      closes_at = n.closes_at, warehouse_ids = n.warehouse_ids, revision = revision + 1, updated_at = clock_timestamp()
    where id = p_id;
  elsif c.status = 'open' then
    if not same then raise exception 'بعد فتح الاكتتاب يُعدَّل العنوان والملاحظة وموعد الإغلاق فقط'; end if;
    if n.closes_at <= clock_timestamp() then raise exception 'موعد الإغلاق يجب أن يكون في المستقبل'; end if;
    update naturecare_private.invest_campaigns set title = n.title, note = n.note, closes_at = n.closes_at, revision = revision + 1,
      updated_at = clock_timestamp() where id = p_id;
  else
    raise exception 'لا تُعدَّل الفرصة بعد تفعيلها أو إغلاقها';
  end if;
  perform naturecare_private.invest_log('admin', 'campaign', p_id, 'saved', null, d);
  return naturecare_private.invest_admin_campaign_json(p_id);
end $$;
revoke all on function public.invest_admin_campaign_save(uuid, integer, jsonb) from public, anon;
grant execute on function public.invest_admin_campaign_save(uuid, integer, jsonb) to authenticated;

-- open:     draft -> subscription. The batch must fit the free stock in scope, like any other funding.
-- activate: every share subscribed; N and the batch are fixed from this moment and only later orders count.
-- cancel:   before activation; every held subscription is refunded once.
-- close:    after the whole batch is settled (with unsold units only when early_close_enabled). Pays what the
--           rounding held back, by largest remainder (ties: oldest participation), never an amount twice.
create function public.invest_admin_campaign_action(p_id uuid, p_request uuid, p_revision integer, p_action text,
  p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.invest_campaigns; p naturecare_private.invest_positions; r record; seen jsonb;
  why text := nullif(btrim(coalesce(p_payload ->> 'reason', '')), ''); taken integer; tag text; due_cost numeric; due_gain numeric; back numeric;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_action is null or p_action not in ('open','activate','cancel','close') then raise exception 'إجراء غير صالح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'campaign:' || p_action, jsonb_build_array(p_id, p_revision, coalesce(p_payload, '{}'::jsonb))::text);
  if seen is not null then return seen; end if;
  if length(coalesce(why, '')) > 300 then raise exception 'السبب أطول من المسموح'; end if;
  -- Close and cancel write to several wallets, like a settlement run: the engine lock first keeps one order of
  -- locks (engine, product, person) everywhere.
  if p_action in ('close','cancel') then perform pg_advisory_xact_lock(61382, 0); end if;
  select * into c from naturecare_private.invest_campaigns where id = p_id;
  if not found then raise exception 'الفرصة غير موجودة'; end if;
  if p_action = 'close' then
    -- Orders made since the last pass are read first, so a unit sold a moment ago is seen as linked below.
    perform naturecare_private.invest_engine(array[c.product_id]);
  else
    perform naturecare_private.invest_lock_products(array[c.product_id]);
  end if;
  select * into c from naturecare_private.invest_campaigns where id = p_id for update;
  if c.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت الفرصة منذ فتحها. راجعها ثم أعد المحاولة.';
  end if;
  tag := 'NC-CMP-' || c.campaign_no;
  if p_action <> 'cancel' and c.currency <> naturecare_private.currency_label() then
    raise exception 'عملة الفرصة غير عملة النظام الحالية';
  end if;
  if p_action = 'open' then
    if c.status <> 'draft' then raise exception 'يُفتح الاكتتاب لمسودة فقط'; end if;
    if not exists (select 1 from public.products where id = c.product_id and active and archived_at is null) then
      raise exception 'منتج الدفعة غير فعال';
    end if;
    if c.closes_at is null or c.closes_at <= clock_timestamp() then raise exception 'موعد إغلاق الاكتتاب يجب أن يكون في المستقبل'; end if;
    if naturecare_private.invest_stock_room(c.product_id, c.warehouse_ids) < c.batch_qty then
      raise exception 'المخزون الحر في نطاق المستودعات لا يغطي قطع الدفعة';
    end if;
    update naturecare_private.invest_campaigns set status = 'open', opens_at = coalesce(opens_at, clock_timestamp()),
      revision = revision + 1, updated_at = clock_timestamp() where id = c.id;
    perform naturecare_private.invest_log('admin', 'campaign', c.id, 'opened', null, null);
  elsif p_action = 'activate' then
    if c.status <> 'open' then raise exception 'تُفعَّل الفرصة وهي في مرحلة الاكتتاب فقط'; end if;
    select coalesce(sum(shares), 0) into taken from naturecare_private.invest_positions where campaign_id = c.id and status = 'held';
    if taken <> c.shares_total then
      raise exception 'التفعيل يشترط اكتتاب كل الحصص: باقٍ % حصة', c.shares_total - taken;
    end if;
    -- The batch is already counted in the pool since subscription opened; it must still be covered.
    if naturecare_private.invest_stock_room(c.product_id, c.warehouse_ids) < 0 then
      raise exception 'المخزون الحر في نطاق المستودعات لا يغطي قطع الدفعة';
    end if;
    update naturecare_private.invest_campaigns set status = 'active', activated_at = clock_timestamp(), revision = revision + 1,
      updated_at = clock_timestamp() where id = c.id;
    for p in update naturecare_private.invest_positions set status = 'active', revision = revision + 1
        where campaign_id = c.id and status = 'held' returning * loop
      perform naturecare_private.invest_log('admin', 'position', p.id, 'activated', null, jsonb_build_object('campaign_id', c.id));
      perform naturecare_private.invest_notify(p.user_id, 'invcmp' || c.campaign_no, 'تفعّلت الفرصة الجماعية',
        'اكتملت حصص «' || c.title || '» وفُعّلت. تُحسب لحصصك مبيعات الدفعة من الآن. المرجع ' || tag || '.');
    end loop;
    perform naturecare_private.invest_log('admin', 'campaign', c.id, 'activated', null, jsonb_build_object('shares', taken));
  elsif p_action = 'cancel' then
    if c.status not in ('draft','open') then raise exception 'تُلغى الفرصة قبل تفعيلها فقط'; end if;
    if why is null then raise exception 'اكتب سبب الإلغاء'; end if;
    for p in select * from naturecare_private.invest_positions where campaign_id = c.id and status = 'held' order by position_no for update loop
      perform naturecare_private.invest_refund(p, 'admin', why);
      perform naturecare_private.invest_notify(p.user_id, 'invcmp' || c.campaign_no, 'أُلغيت الفرصة الجماعية',
        'أُلغيت «' || c.title || '» وأُعيد اكتتابك ' || naturecare_private.invest_money(p.principal) || ' إلى محفظة استثماراتك.');
    end loop;
    update naturecare_private.invest_campaigns set status = 'cancelled', closed_at = clock_timestamp(), revision = revision + 1,
      updated_at = clock_timestamp() where id = c.id;
    perform naturecare_private.invest_log('admin', 'campaign', c.id, 'cancelled', why, null);
  else
    if c.status <> 'active' then raise exception 'تُقفل الفرصة النشطة فقط'; end if;
    if why is null then raise exception 'اكتب سبب الإقفال'; end if;
    if exists (select 1 from naturecare_private.invest_links where campaign_id = c.id and status in ('reserved','eligible')) then
      raise exception 'في الدفعة قطع مرتبطة بطلبات لم تُسوَّ بعد. تُقفل بعد تسويتها أو تحرّرها.';
    end if;
    if c.settled_units < c.batch_qty and not (select early_close_enabled from naturecare_private.invest_settings where id) then
      raise exception using errcode = 'NC403', message = 'إقفال دفعة فيها قطع غير مباعة ينتظر قرار سياسة نهاية العقد';
    end if;
    if (select coalesce(sum(shares), 0) from naturecare_private.invest_positions where campaign_id = c.id and status = 'active')
        <> c.shares_total then
      raise exception 'حصص المشاركات النشطة لا تساوي حصص الفرصة';
    end if;
    -- Final entitlement of each participation in cents: the floor of its share, plus one cent for the largest
    -- remainders until the pool of the settled units is exactly distributed.
    for r in with x as (select q.id, q.position_no, q.user_id, q.principal, q.recovered_principal, q.realized_profit,
          div(q.shares::numeric * c.settled_units * (c.unit_cost * 100), c.shares_total) cost_floor,
          mod(q.shares::numeric * c.settled_units * (c.unit_cost * 100), c.shares_total) cost_rest,
          div(q.shares::numeric * c.settled_units * (c.unit_profit * 100), c.shares_total) gain_floor,
          mod(q.shares::numeric * c.settled_units * (c.unit_profit * 100), c.shares_total) gain_rest
        from naturecare_private.invest_positions q where q.campaign_id = c.id and q.status = 'active'),
      y as (select x.*, row_number() over (order by x.cost_rest desc, x.position_no) cost_rank,
          row_number() over (order by x.gain_rest desc, x.position_no) gain_rank,
          c.settled_units * c.unit_cost * 100 - sum(x.cost_floor) over () cost_left,
          c.settled_units * c.unit_profit * 100 - sum(x.gain_floor) over () gain_left from x)
      select y.id, y.position_no, y.user_id, y.principal, y.recovered_principal, y.realized_profit,
        round((y.cost_floor + case when y.cost_rank <= y.cost_left then 1 else 0 end) / 100, 2) final_cost,
        round((y.gain_floor + case when y.gain_rank <= y.gain_left then 1 else 0 end) / 100, 2) final_gain
      from y order by y.position_no loop
      due_cost := r.final_cost - r.recovered_principal; due_gain := r.final_gain - r.realized_profit;
      back := r.principal - r.final_cost;
      if due_cost < 0 or due_gain < 0 or back < 0 then raise exception 'صُرف لمشاركة أكثر من استحقاقها'; end if;
      if (due_cost > 0 or due_gain > 0) and not (select settlement_enabled from naturecare_private.invest_settings where id) then
        raise exception using errcode = 'NC403', message = 'في الدفعة مبالغ تسوية لم تُصرف، وصرف التسويات متوقف. تُقفل بعد تفعيله.';
      end if;
      if due_cost > 0 and naturecare_private.invest_add(r.user_id, 'principal_return', due_cost, 'position', r.id,
          'أصل مسترد عند إقفال الفرصة ' || tag, 'invest:close:' || r.id || ':principal') is null then
        raise exception 'أُقفلت هذه الفرصة من قبل';
      end if;
      if due_gain > 0 and naturecare_private.invest_add(r.user_id, 'profit', due_gain, 'position', r.id,
          'ربح محقق عند إقفال الفرصة ' || tag, 'invest:close:' || r.id || ':profit') is null then
        raise exception 'أُقفلت هذه الفرصة من قبل';
      end if;
      if back > 0 and naturecare_private.invest_add(r.user_id, 'close_return', back, 'position', r.id,
          'أصل مردود عند إقفال الفرصة ' || tag, 'invest:close:' || r.id || ':return') is null then
        raise exception 'أُقفلت هذه الفرصة من قبل';
      end if;
      update naturecare_private.invest_positions set recovered_principal = r.final_cost, realized_profit = r.final_gain,
        returned_principal = back, status = case when back = 0 then 'completed' else 'closed' end, closed_at = clock_timestamp(),
        close_reason = why, revision = revision + 1 where id = r.id;
      perform naturecare_private.invest_log('admin', 'position', r.id, case when back = 0 then 'completed' else 'closed' end, why,
        jsonb_build_object('principal', due_cost, 'profit', due_gain, 'returned', back));
      perform naturecare_private.invest_notify(r.user_id, 'invpos' || r.position_no,
        case when back = 0 then 'اكتملت مشاركتك' else 'أُقفلت مشاركتك' end,
        'أُقفلت الفرصة «' || c.title || '». المرجع NC-INV-' || r.position_no || '.');
    end loop;
    update naturecare_private.invest_campaigns set status = 'closed', closed_at = clock_timestamp(), revision = revision + 1,
      updated_at = clock_timestamp() where id = c.id;
    perform naturecare_private.invest_log('admin', 'campaign', c.id, 'closed', why, jsonb_build_object('settled_units', c.settled_units));
  end if;
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_admin_campaign_json(p_id));
end $$;
revoke all on function public.invest_admin_campaign_action(uuid, uuid, integer, text, jsonb) from public, anon;
grant execute on function public.invest_admin_campaign_action(uuid, uuid, integer, text, jsonb) to authenticated;

-- ---- baskets ------------------------------------------------------------------------------------------------------
create function public.invest_admin_baskets() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('enabled', (select baskets_enabled from naturecare_private.invest_settings where id),
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_basket_json(b, null) order by b.basket_no desc)
      from naturecare_private.invest_baskets b), '[]'::jsonb));
end $$;
revoke all on function public.invest_admin_baskets() from public, anon;
grant execute on function public.invest_admin_baskets() to authenticated;

-- A basket only names products and pieces; cost, profit and limits come from each product's terms when it is funded.
create function public.invest_admin_basket_save(p_id uuid, p_revision integer, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb := coalesce(p_data, '{}'::jsonb); b naturecare_private.invest_baskets; label text := btrim(coalesce(d ->> 'title', ''));
  memo text := nullif(btrim(coalesce(d ->> 'note', '')), ''); st text := coalesce(nullif(d ->> 'status', ''), 'preview');
  items jsonb := case when jsonb_typeof(d -> 'items') = 'array' then d -> 'items' else '[]'::jsonb end;
  goods uuid[]; counts integer[]; fresh boolean := false;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_id is null then raise exception 'بيانات السلة ناقصة'; end if;
  if length(label) not between 1 and 120 then raise exception 'اكتب اسم السلة (حتى 120 حرفاً)'; end if;
  if length(coalesce(memo, '')) > 600 then raise exception 'الملاحظة أطول من المسموح'; end if;
  if st not in ('preview','enabled','disabled') then raise exception 'حالة السلة غير صالحة'; end if;
  if jsonb_array_length(items) not between 2 and 3 then raise exception 'السلة تحتاج منتجين على الأقل، وثلاثة على الأكثر'; end if;
  select array_agg((naturecare_private.invest_json_uuids(o.item -> 'product_id'))[1] order by o.seq),
    array_agg(naturecare_private.invest_json_number(o.item, 'pieces', 0)::integer order by o.seq) into goods, counts
  from jsonb_array_elements(items) with ordinality o(item, seq);
  if array_position(goods, null) is not null or exists (select 1 from unnest(counts) n where n is null or n < 1 or n > 1000000) then
    raise exception 'كل مكوّن يحتاج منتجاً وعدد قطع صحيحاً أكبر من صفر (حتى مليون)';
  end if;
  if (select count(distinct g) from unnest(goods) g) <> cardinality(goods) then raise exception 'كل مكوّن يجب أن يكون منتجاً مختلفاً'; end if;
  if (select count(*) from public.products where id = any (goods)) <> cardinality(goods) then raise exception 'منتج غير موجود'; end if;
  if coalesce(p_revision, 0) = 0 then
    insert into naturecare_private.invest_baskets(id, title, note, status) values (p_id, label, memo, st) on conflict (id) do nothing;
    fresh := found;
  end if;
  select * into b from naturecare_private.invest_baskets where id = p_id for update;
  if not found then raise exception 'السلة غير موجودة'; end if;
  if not fresh then
    if coalesce(p_revision, 0) = 0 then
      -- The same create sent again after a lost reply.
      if b.revision = 1 then
        if (b.title, b.note, b.status) is not distinct from (label, memo, st) and (select array_agg(product_id order by seq) = goods
            and array_agg(pieces order by seq) = counts from naturecare_private.invest_basket_items where basket_id = p_id) then
          return naturecare_private.invest_basket_json(b, null);
        end if;
        raise exception 'طلب مكرر ببيانات مختلفة';
      end if;
      raise exception using errcode = 'NC409', message = 'تغيّرت السلة منذ فتحها. راجعها ثم أعد المحاولة.';
    end if;
    if b.revision <> p_revision then
      raise exception using errcode = 'NC409', message = 'تغيّرت السلة منذ فتحها. راجعها ثم أعد المحاولة.';
    end if;
    update naturecare_private.invest_baskets set title = label, note = memo, status = st, revision = revision + 1,
      updated_at = clock_timestamp() where id = p_id returning * into b;
    delete from naturecare_private.invest_basket_items where basket_id = p_id;
  end if;
  insert into naturecare_private.invest_basket_items(basket_id, seq, product_id, pieces)
  select p_id, o.seq, o.product, o.pieces from unnest(goods, counts) with ordinality o(product, pieces, seq);
  perform naturecare_private.invest_log('admin', 'basket', p_id, case when fresh then 'created' else 'saved' end, null, d);
  return naturecare_private.invest_basket_json(b, null);
end $$;
revoke all on function public.invest_admin_basket_save(uuid, integer, jsonb) from public, anon;
grant execute on function public.invest_admin_basket_save(uuid, integer, jsonb) to authenticated;

-- ---- sales as the engine sees them --------------------------------------------------------------------------------
create function naturecare_private.invest_sale_json(p_item uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('order_item_id', s.item_id, 'order_id', s.order_id, 'order_no', s.order_no,
    'product', jsonb_build_object('id', s.product_id, 'name', (select name from public.products where id = s.product_id)),
    'qty', s.qty, 'source', s.source,
    'seller_name', case when s.seller_id is not null then naturecare_private.person_name(s.seller_id) end, 'seller_role', s.seller_role,
    'supervisor_name', case when s.supervisor_id is not null then naturecare_private.person_name(s.supervisor_id) end,
    'attribution', s.attribution, 'attribution_version', s.attribution_version, 'state', s.state,
    'void_reason', s.void_reason,
    'team_at_correction', coalesce((select a.team_at_correction from naturecare_private.invest_sale_attributions a
      where a.item_id = s.item_id and a.version = s.attribution_version), false),
    'order_created_at', s.order_created_at, 'eligible_at', s.eligible_at, 'linked', k.linked, 'unlinked', greatest(s.qty - k.linked, 0),
    'links', k.rows,
    'skipped', coalesce((select jsonb_agg(jsonb_build_object('reference', coalesce('NC-INV-' || p.position_no, 'NC-CMP-' || c.campaign_no),
        'user_name', case when p.id is not null then naturecare_private.person_name(p.user_id) end, 'reason', x.reason)
        order by coalesce(p.confirmed_at, c.activated_at), x.at)
      from naturecare_private.invest_link_skips x left join naturecare_private.invest_positions p on p.id = x.position_id
        left join naturecare_private.invest_campaigns c on c.id = x.campaign_id
      where x.item_id = s.item_id and x.version = s.attribution_version), '[]'::jsonb))
  from naturecare_private.invest_sale_items s
    cross join lateral (select coalesce(sum(l.qty) filter (where l.status in ('reserved','eligible','settled')), 0) linked,
        coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'model', coalesce(p.model, 'collective'),
          'reference', coalesce('NC-INV-' || p.position_no, 'NC-CMP-' || c.campaign_no),
          'user_name', case when p.id is not null then naturecare_private.person_name(p.user_id) end, 'qty', l.qty, 'status', l.status, 'reason', l.reason)
          order by l.created_at, l.id) filter (where l.id is not null), '[]'::jsonb) rows
      from naturecare_private.invest_links l left join naturecare_private.invest_positions p on p.id = l.position_id
        left join naturecare_private.invest_campaigns c on c.id = l.campaign_id where l.item_id = s.item_id) k
  where s.item_id = p_item
$$;
revoke all on function naturecare_private.invest_sale_json(uuid) from public, anon, authenticated;

create function public.invest_admin_sales(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); who text := nullif(f ->> 'attribution', ''); st text := nullif(f ->> 'state', '');
  ls text := nullif(f ->> 'link_status', ''); q text := lower(btrim(coalesce(f ->> 'q', '')));
  off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select s.item_id, s.order_created_at from naturecare_private.invest_sale_items s
      left join public.products g on g.id = s.product_id left join naturecare_private.staff_accounts a on a.user_id = s.seller_id
    where (who is null or s.attribution = who) and (st is null or s.state = st)
      and (ls is null or exists (select 1 from naturecare_private.invest_links l where l.item_id = s.item_id and l.status = ls))
      and (q = '' or s.order_no::text = ltrim(q, '#') or strpos(lower(coalesce(g.name, '')), q) > 0
        or strpos(lower(coalesce(a.name, '')), q) > 0))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_sale_json(x.item_id) order by x.order_created_at desc, x.item_id)
      from (select * from m order by order_created_at desc, item_id offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_sales(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_sales(jsonb, integer) to authenticated;

-- A correction is a new attribution version; the earlier ones stay. The sale is then offered again under the new
-- version: links it may no longer keep are released, settled links are never touched. A personal wallet purchase
-- cannot be turned into an eligible sale (open decision). p_seller null with "seller" keeps the seller on the row.
create function public.invest_admin_sale_attribution(p_item uuid, p_request uuid, p_attribution text, p_seller uuid, p_note text)
  returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_sale_items; seen jsonb; memo text := nullif(btrim(coalesce(p_note, '')), '');
  seller uuid; boss uuid; team uuid; member uuid; team_now boolean := false;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_attribution is null or p_attribution not in ('seller','company','personal','review') then raise exception 'نسبة البيع غير صالحة'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'sale_attribution', jsonb_build_array(p_item, p_attribution, p_seller, memo)::text);
  if seen is not null then return seen; end if;
  if memo is null or length(memo) > 600 then raise exception 'اكتب سبب التصحيح (حتى 600 حرف)'; end if;
  perform pg_advisory_xact_lock(61382, 0);
  select * into s from naturecare_private.invest_sale_items where item_id = p_item;
  if not found then raise exception 'بند البيع غير موجود'; end if;
  perform naturecare_private.invest_lock_products(array[s.product_id]);
  select * into s from naturecare_private.invest_sale_items where item_id = p_item for update;
  if s.source = 'personal_wallet' then raise exception 'الشراء الشخصي من الرصيد لا يدخل الاستثمار: قراره مفتوح'; end if;
  if s.state = 'void' then raise exception 'هذا البيع ملغى أو مرتجع'; end if;
  if p_attribution = 'seller' then
    seller := coalesce(p_seller, s.seller_id);
    if seller is null then raise exception 'اختر صاحبة البيع'; end if;
    if not exists (select 1 from naturecare_private.staff_accounts where user_id = seller and role in ('marketer','supervisor')) then
      raise exception 'صاحبة البيع يجب أن تكون مسوّقة أو مشرفة';
    end if;
    -- Team and supervisor as the order recorded them when it names this seller; otherwise her team today.
    select x.supervisor_auth_id, x.team_id, x.membership_id into boss, team, member
    from public.order_price_snapshots x join public.marketer_memberships m on m.id = x.membership_id
    where x.item_id = p_item and m.auth_user_id = seller;
    if not found then
      team_now := true;
      select t.supervisor_auth_id, m.team_id, m.id into boss, team, member
      from public.marketer_memberships m left join public.sales_teams t on t.id = m.team_id where m.auth_user_id = seller;
    end if;
  elsif p_attribution = 'personal' then
    seller := coalesce(p_seller, s.seller_id);
  end if;
  if (s.attribution, s.seller_id) is not distinct from (p_attribution, seller) then raise exception 'النسبة لم تتغير'; end if;
  perform naturecare_private.invest_set_attribution(p_item, p_attribution, seller, boss, team, member, 'admin', memo, team_now);
  perform naturecare_private.invest_log('admin', 'sale', p_item, 'attributed', memo,
    jsonb_build_object('order_no', s.order_no, 'from', s.attribution, 'to', p_attribution, 'seller_id', seller,
      'team_at_correction', team_now, 'team_id', team, 'supervisor_id', boss));
  perform naturecare_private.invest_sync_item(p_item);
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_sale_json(p_item));
end $$;
revoke all on function public.invest_admin_sale_attribution(uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.invest_admin_sale_attribution(uuid, uuid, text, uuid, text) to authenticated;

-- Funded pieces against the stock behind them, per product. A report only: nothing is done automatically.
create function public.invest_admin_coverage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'rows', coalesce(jsonb_agg(jsonb_build_object(
      'product_id', g.id, 'name', g.name, 'image', naturecare_private.invest_product_json(g.id) -> 'image',
      'enabled', coalesce((x.t).enabled, false), 'paused', coalesce((x.t).paused, false), 'funded_open', x.s -> 'funded_open',
      'stock_in_scope', x.s -> 'stock_in_scope', 'order_reserved', x.s -> 'order_reserved', 'fundable', x.s -> 'fundable',
      'uncovered', x.s -> 'uncovered') order by (x.s ->> 'uncovered')::integer desc, g.name, g.id), '[]'::jsonb)) into result
  from (select product_id from naturecare_private.invest_terms
      union select product_id from naturecare_private.invest_positions where status in ('held','active')
      union select product_id from naturecare_private.invest_campaigns where status in ('open','active')) d
    join public.products g on g.id = d.product_id
    cross join lateral (select naturecare_private.invest_terms_current(g.id) t, naturecare_private.invest_product_stats(g.id) s) x;
  return result;
end $$;
revoke all on function public.invest_admin_coverage() from public, anon;
grant execute on function public.invest_admin_coverage() to authenticated;

-- ---- settlement ---------------------------------------------------------------------------------------------------
create function public.invest_admin_settlements(p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare off integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('total', (select count(*) from naturecare_private.invest_runs), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_run_json(r) order by r.run_no desc)
      from (select * from naturecare_private.invest_runs order by run_no desc offset off limit 50) r), '[]'::jsonb));
end $$;
revoke all on function public.invest_admin_settlements(integer) from public, anon;
grant execute on function public.invest_admin_settlements(integer) to authenticated;

-- What a run would pay from the links as they stand now. It writes nothing, so it does not read the orders first;
-- the run itself does.
create function public.invest_admin_settlement_preview(p_mode text default 'closed_days') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cutoff timestamptz; result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  cutoff := naturecare_private.invest_cutoff(coalesce(p_mode, 'closed_days'));
  select jsonb_build_object('mode', coalesce(p_mode, 'closed_days'), 'cutoff', cutoff,
    'enabled', (select settlement_enabled from naturecare_private.invest_settings where id),
    'currency', naturecare_private.currency_label(),
    'links', (select count(*) from naturecare_private.invest_links where status = 'eligible' and eligible_at < cutoff),
    'pieces', (select coalesce(sum(qty), 0) from naturecare_private.invest_links where status = 'eligible' and eligible_at < cutoff),
    'principal', coalesce(sum(y.principal), 0), 'profit', coalesce(sum(y.profit), 0), 'positions', count(*),
    'rows', coalesce(jsonb_agg(jsonb_build_object('position_id', p.id, 'reference', 'NC-INV-' || p.position_no,
      'user_name', naturecare_private.person_name(p.user_id), 'model', p.model, 'pieces', y.pieces, 'principal', y.principal,
      'profit', y.profit) order by p.position_no), '[]'::jsonb)) into result
  from naturecare_private.invest_due(cutoff) y join naturecare_private.invest_positions p on p.id = y.position_id
  where y.principal > 0 or y.profit > 0;
  return result;
end $$;
revoke all on function public.invest_admin_settlement_preview(text) from public, anon;
grant execute on function public.invest_admin_settlement_preview(text) to authenticated;

-- Run now. Waits for a pass of the scheduled job to finish, reads the orders, then pays. Money is written only
-- while settlement_enabled is on.
create function public.invest_admin_run_settlement(p_request uuid, p_mode text default 'closed_days') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_settings; seen jsonb; scope text := coalesce(p_mode, 'closed_days'); run naturecare_private.invest_runs;
  rid uuid;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if scope not in ('closed_days','now') then raise exception 'نطاق التسوية غير صالح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'run_settlement', scope);
  if seen is not null then return seen; end if;
  select * into s from naturecare_private.invest_settings where id;
  if not s.settlement_enabled then raise exception using errcode = 'NC403', message = 'صرف التسويات موقوف من الإعدادات'; end if;
  perform pg_advisory_xact_lock(61382, 0);
  perform naturecare_private.invest_engine();
  rid := naturecare_private.invest_settle(scope, public.current_business_auth_id(), true);
  select * into run from naturecare_private.invest_runs where id = rid;
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_run_json(run));
end $$;
revoke all on function public.invest_admin_run_settlement(uuid, text) from public, anon;
grant execute on function public.invest_admin_run_settlement(uuid, text) to authenticated;

-- ---- action log ---------------------------------------------------------------------------------------------------
create function naturecare_private.invest_event_json(e naturecare_private.invest_events) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'at', e.at, 'actor_kind', e.actor_kind,
    'actor_name', case when e.actor is not null then naturecare_private.person_name(e.actor) end, 'entity', e.entity,
    'entity_id', e.entity_id,
    'reference', case when e.entity in ('transfer','deposit','position','campaign','settlement')
        then naturecare_private.invest_reference(e.entity, e.entity_id)
      when e.entity = 'basket' then (select 'NC-BSK-' || b.basket_no from naturecare_private.invest_baskets b where b.id = e.entity_id) end,
    'action', e.action,
    'label', case when e.entity = 'deposit' then naturecare_private.invest_deposit_event_label(
        (select d.channel from naturecare_private.invest_deposits d where d.id = e.entity_id), e.action)
      else naturecare_private.invest_action_label(e.entity, e.action) end,
    'note', e.note)
$$;
revoke all on function naturecare_private.invest_event_json(naturecare_private.invest_events) from public, anon, authenticated;

create function public.invest_admin_log(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); ent text := nullif(f ->> 'entity', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select e.id from naturecare_private.invest_events e
    where (ent is null or e.entity = ent)
      and (q = '' or exists (select 1 from (select naturecare_private.invest_event_json(e) j) z
        where strpos(lower(coalesce(z.j ->> 'reference', '')), q) > 0 or strpos(lower(coalesce(z.j ->> 'actor_name', '')), q) > 0
          or strpos(lower(coalesce(z.j ->> 'note', '')), q) > 0 or strpos(lower(coalesce(z.j ->> 'label', '')), q) > 0)))
  select jsonb_build_object('total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_event_json(e) order by e.id desc)
      from naturecare_private.invest_events e where e.id in (select id from m order by id desc offset off limit 50)), '[]'::jsonb))
  into result;
  return result;
end $$;
revoke all on function public.invest_admin_log(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_log(jsonb, integer) to authenticated;

-- Private helpers are reached only through the public functions: no role executes them directly, including the
-- three this file redefined (a redefinition returns to the default grant).
do $$declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_catalog.pg_proc p
    where p.pronamespace = 'naturecare_private'::regnamespace and p.proname like 'invest\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
