-- Product availability by governorate (owner, 9 December 2026; docs/product-availability-plan.ar.md).
--
-- One vocabulary for three layers:
--  1. The console's published decision per product (product_availability): automatic by default, or a manual state
--     (available, out, soon, unavailable, provinces) with an optional "soon" line, a dated ETA with its source, an
--     internal note, and whether a product that cannot be ordered stays visible or is hidden.
--  2. The truth in the warehouses (admin_product_stock_scan): on hand, reserved, committed to earlier orders and net
--     per warehouse and per governorate, the main warehouse apart, transfers on the way apart, and the suggested scope
--     from the warehouse that really serves each area (area -> captain -> warehouse). Areas are listed only where more
--     than one warehouse serves a governorate.
--  3. The decision at the customer's destination (availability_line): immediate, on request from the main warehouse
--     with the marketer's consent, or unavailable. Every sales entry point re-runs it before an order, a reservation or
--     a balance hold exists; a replayed request returns its original order untouched.
-- A waiting order commits the main warehouse's pieces (order_supply_claims) under the stock lock, so the last piece
-- is counted once. "Notify me" keeps one wish per marketer, product and governorate and sends one notice when the
-- product becomes immediately available there; when it is unavailable, the wish also opens an availability inquiry
-- that the console answers with one of three replies.
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table public.product_availability (
  product_id uuid primary key references public.products(id) on delete cascade,
  mode text not null default 'auto' check (mode in ('auto', 'manual')),
  state text not null default 'available' check (state in ('available', 'out', 'soon', 'unavailable', 'provinces')),
  soon_line boolean not null default false,
  blocked_visibility text not null default 'show' check (blocked_visibility in ('show', 'hide')),
  label_text text check (char_length(label_text) <= 160),
  eta_date date,
  eta_source text check (char_length(eta_source) <= 160),
  internal_note text check (char_length(internal_note) <= 1000),
  revision integer not null default 0 check (revision >= 0),
  suggestion_hash text,
  suggestion_changed_at timestamptz,
  decided_by uuid,
  decided_at timestamptz,
  check (eta_date is null or nullif(btrim(eta_source), '') is not null)
);
create table public.product_availability_provinces (
  product_id uuid not null references public.products(id) on delete cascade,
  province_id uuid not null references public.delivery_provinces(id) on delete cascade,
  primary key (product_id, province_id)
);
create table public.product_availability_areas (
  product_id uuid not null references public.products(id) on delete cascade,
  area_id uuid not null references public.delivery_areas(id) on delete cascade,
  primary key (product_id, area_id)
);
create table public.product_availability_events (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  actor_id uuid,
  actor_label text,
  before_data jsonb,
  after_data jsonb not null,
  scan jsonb,
  created_at timestamptz not null default now()
);
create index product_availability_events_product on public.product_availability_events(product_id, created_at desc);

create table public.availability_watches (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  province_id uuid not null references public.delivery_provinces(id) on delete cascade,
  area_id uuid references public.delivery_areas(id) on delete set null,
  qty integer not null default 1 check (qty between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notified_at timestamptz,
  cancelled_at timestamptz
);
create unique index availability_watches_open on public.availability_watches(member_id, product_id, province_id)
  where notified_at is null and cancelled_at is null;
create index availability_watches_product on public.availability_watches(product_id) where notified_at is null and cancelled_at is null;

create table public.availability_inquiries (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  province_id uuid not null references public.delivery_provinces(id) on delete cascade,
  area_id uuid references public.delivery_areas(id) on delete set null,
  qty integer not null default 1 check (qty between 1 and 10000),
  status text not null default 'open' check (status in ('open', 'answered')),
  answer_kind text check (answer_kind in ('not_before', 'within', 'available')),
  answer_text text check (char_length(answer_text) <= 300),
  answered_by uuid,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'open') = (answer_kind is null))
);
create unique index availability_inquiries_open on public.availability_inquiries(member_id, product_id, province_id) where status = 'open';

-- Direct supply (owner, 9 December 2026): the main warehouse is in Damascus, whose seven captains collect from it (an
-- invoice of products) or take from one another (peer transfer); no shipment. Damascus and its countryside are one
-- governorate. Other governorates are supplied by shipped transfers.
alter table public.commerce_settings
  add column direct_supply_hours integer not null default 48 check (direct_supply_hours between 1 and 720),
  add column direct_supply_provinces uuid[] not null default '{}',
  -- The owner's switch for the server gate (on by default; an emergency stop that leaves labels and alerts running).
  add column availability_gate boolean not null default true;
update public.commerce_settings s set direct_supply_provinces = array[w.province_id]
  from public.warehouses w where s.id and w.is_main and w.province_id is not null;

create table public.order_supply_claims (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  source_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  route text not null check (route in ('shipping', 'direct_main', 'direct_peer')),
  qty integer not null check (qty > 0),
  province_id uuid references public.delivery_provinces(id) on delete set null,
  area_id uuid references public.delivery_areas(id) on delete set null,
  consent_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_reason text,
  closed_at timestamptz,
  primary key (order_id, product_id)
);
create index order_supply_claims_open on public.order_supply_claims(product_id, warehouse_id) where status = 'open';
create index order_supply_claims_source on public.order_supply_claims(product_id, source_warehouse_id) where status = 'open';

alter table public.product_availability enable row level security;
alter table public.product_availability_provinces enable row level security;
alter table public.product_availability_areas enable row level security;
alter table public.product_availability_events enable row level security;
alter table public.availability_watches enable row level security;
alter table public.availability_inquiries enable row level security;
alter table public.order_supply_claims enable row level security;
revoke all on public.product_availability, public.product_availability_provinces, public.product_availability_areas,
  public.product_availability_events, public.availability_watches, public.availability_inquiries, public.order_supply_claims
  from public, anon, authenticated;
-- Like every business table: stopped when the company's subscription lapses or the owner turns the runtime off.
do $$
declare t text;
begin
  foreach t in array array['product_availability', 'product_availability_provinces', 'product_availability_areas',
    'product_availability_events', 'availability_watches', 'availability_inquiries', 'order_supply_claims'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated '
      'using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated '
      'using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

create trigger audit_product_availability after insert or update or delete on public.product_availability
  for each row execute function naturecare_private.audit_commerce_change();

-- A product notice opens the product (and carries the governorate it was about).
-- The kinds are widened from the constraint as it stands, so a kind another migration added is kept.
do $$
declare original text;
begin
  select pg_get_expr(conbin, conrelid) into strict original from pg_constraint
    where conname = 'marketer_notices_kind_check' and conrelid = 'naturecare_private.marketer_notices'::regclass;
  execute format('alter table naturecare_private.marketer_notices drop constraint marketer_notices_kind_check, '
    'add constraint marketer_notices_kind_check check ((%s) or kind = %L)', original, 'product');
end $$;
alter table naturecare_private.marketer_notices
  add column product_id uuid references public.products(id) on delete cascade,
  add column province_id uuid references public.delivery_provinces(id) on delete set null;
alter table naturecare_private.marketer_notices add constraint marketer_notices_product_kind
  check ((kind = 'product') = (product_id is not null));

-- ---------------------------------------------------------------------------------------------------------------
-- Stock arithmetic
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.main_warehouse() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.warehouses where is_main limit 1
$$;

-- What transfers already bring to one destination for one product: prepared (reserved at the source) or on the way.
create function naturecare_private.transfer_cover(p_destination uuid, p_product uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(r.qty) from public.stock_reservations r join public.stock_transfers t on t.id = r.transfer_id
      where t.destination_id = p_destination and t.status = 'ready' and r.product_id = p_product), 0)
    + coalesce((select sum(i.remaining) from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      where t.destination_id = p_destination and t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0), 0)
$$;

-- Pieces of a source warehouse promised to waiting orders that no transfer covers yet (transfers leave only the main).
create function naturecare_private.claims_uncovered(p_source uuid, p_product uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(0, c.qty - case when c.route = 'shipping' then naturecare_private.transfer_cover(c.warehouse_id, p_product) else 0 end)), 0)
  from (select warehouse_id, route, sum(qty) qty from public.order_supply_claims
    where product_id = p_product and source_warehouse_id = p_source and status = 'open' group by warehouse_id, route) c
$$;

-- Net sellable of one product in one warehouse: on hand (with openable sachets) less reserved, less pieces committed to
-- waiting orders, and for the main warehouse less what waiting orders committed there. May be negative.
create function naturecare_private.warehouse_net(p_warehouse uuid, p_product uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (x.pos ->> 'on_hand')::bigint - (x.pos ->> 'reserved')::bigint - (x.pos ->> 'pending')::bigint
    - naturecare_private.claims_uncovered(p_warehouse, p_product)
  from (select naturecare_private.stock_position(p_warehouse, p_product) pos) x
  join public.warehouses w on w.id = p_warehouse
$$;

-- Governorates supplied directly (no shipment): the console's list, else the main warehouse's governorate.
create function naturecare_private.direct_provinces() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(s.direct_supply_provinces, '{}') from public.commerce_settings s where s.id),
    (select array_remove(array[w.province_id], null) from public.warehouses w where w.is_main limit 1), '{}')
$$;

-- Active areas with the warehouse that serves each of them.
create function naturecare_private.served_areas() returns table(area_id uuid, area_name text, province_id uuid,
  warehouse_id uuid, captain_id uuid, captain_name text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.province_id, c.warehouse_id, c.id, c.name
  from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id and p.active
  join public.captains c on c.id = a.captain_id and c.active join public.warehouses w on w.id = c.warehouse_id
  where a.active
$$;

-- More than one warehouse serves the governorate: availability is shown by area there (owner, 9 December 2026).
create function naturecare_private.province_multi_warehouse(p_province uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(distinct s.warehouse_id) > 1 from naturecare_private.served_areas() s where s.province_id = p_province
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- The published label (no quantities): what a marketer sees on a card before an address exists
-- ---------------------------------------------------------------------------------------------------------------
-- Automatic scope from the stock: every served governorate with at least one covered area, and for a governorate
-- that several warehouses serve and only some cover, the covered areas.
create function naturecare_private.availability_auto_scope(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with areas as (select * from naturecare_private.served_areas()),
  nets as (select w.warehouse_id, naturecare_private.warehouse_net(w.warehouse_id, p_product) net
    from (select distinct warehouse_id from areas) w),
  marked as (select a.*, n.net > 0 covered from areas a join nets n using (warehouse_id)),
  by_province as (select m.province_id, count(*) total, count(*) filter (where m.covered) covered,
      count(distinct m.warehouse_id) warehouses,
      jsonb_agg(jsonb_build_object('id', m.area_id, 'name', m.area_name) order by m.area_name) filter (where m.covered) covered_areas
    from marked m group by m.province_id)
  select jsonb_build_object(
    'provinces', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.province_id, 'name', p.name,
        'coverage', case when b.covered = b.total then 'full' else 'partial' end,
        'areas', case when b.covered < b.total and b.warehouses > 1 then b.covered_areas end)) order by p.name)
      from by_province b join public.delivery_provinces p on p.id = b.province_id where b.covered > 0), '[]'::jsonb),
    'served', (select count(*) from by_province),
    'full', (select count(*) from by_province where covered = total),
    'main_net', coalesce(naturecare_private.warehouse_net(naturecare_private.main_warehouse(), p_product), 0))
$$;

create function naturecare_private.availability_label(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.product_availability; scope jsonb; result jsonb;
begin
  select * into a from public.product_availability where product_id = p_product;
  if a.product_id is null or a.mode = 'auto' then
    scope := naturecare_private.availability_auto_scope(p_product);
    result := case
      when (scope ->> 'served')::int > 0 and (scope ->> 'full')::int = (scope ->> 'served')::int then jsonb_build_object('state', 'available')
      when jsonb_array_length(scope -> 'provinces') > 0 then jsonb_build_object('state', 'provinces', 'provinces', scope -> 'provinces')
      else jsonb_build_object('state', 'out', 'on_request', (scope ->> 'main_net')::bigint > 0) end
      || jsonb_build_object('mode', 'auto');
  else
    result := jsonb_build_object('mode', 'manual', 'state', a.state, 'blocked', a.state in ('out', 'unavailable'),
      'visibility', case when a.state in ('out', 'unavailable') then a.blocked_visibility else 'show' end,
      'label', nullif(btrim(a.label_text), ''),
      'provinces', case when a.state = 'provinces' then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
          'areas', (select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name)
            from public.product_availability_areas x join public.delivery_areas d on d.id = x.area_id
            where x.product_id = p_product and d.province_id = p.id)) order by p.name)
        from public.product_availability_provinces pp join public.delivery_provinces p on p.id = pp.province_id
        where pp.product_id = p_product), '[]'::jsonb) end);
  end if;
  if a.product_id is not null then
    result := result || jsonb_build_object('soon', a.state = 'soon' or a.soon_line,
      'eta_date', a.eta_date, 'eta_source', case when a.eta_date is not null then a.eta_source end);
  end if;
  return jsonb_strip_nulls(result);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- The decision at a destination
-- ---------------------------------------------------------------------------------------------------------------
-- States: hidden (not for sale), blocked (the console's out / unavailable), no_coverage (no captain and warehouse yet),
-- needs_area (areas of the governorate disagree), immediate, on_request (the main warehouse covers the shortage) and
-- unavailable (no near source covers it).
create function naturecare_private.availability_line(p_product uuid, p_qty integer, p_province uuid, p_area uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.products; a public.product_availability; s public.commerce_settings; base jsonb; wh uuid; main uuid;
  province uuid := p_province; allowed boolean; local_net bigint; local_free bigint; deficit bigint; main_net bigint;
  pos jsonb; incoming bigint; lines jsonb; states text[]; r record;
begin
  select * into p from public.products where id = p_product;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  base := jsonb_build_object('product_id', p_product, 'name', p.name, 'qty', p_qty, 'province_id', province, 'area_id', p_area);
  if p.id is null or not (p.active and p.app_published and p.archived_at is null) then return base || '{"state":"hidden"}'; end if;
  select * into a from public.product_availability where product_id = p_product;
  if a.mode = 'manual' and a.state in ('out', 'unavailable') then
    return base || jsonb_build_object('state', 'blocked', 'decision', a.state, 'soon', a.soon_line);
  end if;
  if p_area is null then
    lines := '[]'::jsonb;
    for r in select s2.area_id, s2.area_name from naturecare_private.served_areas() s2 where s2.province_id = province order by s2.area_name loop
      lines := lines || jsonb_build_array(naturecare_private.availability_line(p_product, p_qty, province, r.area_id)
        || jsonb_build_object('area_name', r.area_name));
    end loop;
    if jsonb_array_length(lines) = 0 then return base || '{"state":"no_coverage"}'; end if;
    select array_agg(distinct x ->> 'state') into states from jsonb_array_elements(lines) x;
    if cardinality(states) = 1 then return (lines -> 0) || jsonb_build_object('area_id', null); end if;
    return base || jsonb_build_object('state', 'needs_area', 'areas', (select jsonb_agg(jsonb_build_object('id', x ->> 'area_id',
      'name', x ->> 'area_name', 'state', x ->> 'state')) from jsonb_array_elements(lines) x));
  end if;
  wh := naturecare_private.area_warehouse(p_area);
  if wh is null then return base || '{"state":"no_coverage"}'; end if;
  select * into s from public.commerce_settings where id;
  allowed := a.product_id is null or a.mode = 'auto' or a.state <> 'provinces'
    or (exists (select 1 from public.product_availability_provinces x where x.product_id = p_product and x.province_id = province)
      and (not exists (select 1 from public.product_availability_areas x join public.delivery_areas d on d.id = x.area_id
             where x.product_id = p_product and d.province_id = province)
           or exists (select 1 from public.product_availability_areas x where x.product_id = p_product and x.area_id = p_area)));
  local_net := naturecare_private.warehouse_net(wh, p_product);
  local_free := case when allowed then greatest(local_net, 0) else 0 end;
  if local_free >= p_qty then return base || jsonb_build_object('state', 'immediate', 'warehouse_id', wh); end if;
  deficit := p_qty - local_free;
  main := naturecare_private.main_warehouse();
  base := base || jsonb_build_object('warehouse_id', wh, 'short', deficit, 'local_free', local_free, 'in_scope', allowed);
  if province = any(naturecare_private.direct_provinces()) then
    -- Direct supply: the main warehouse first, then the captains of the governorate with the largest net.
    if main is not null and main <> wh and naturecare_private.warehouse_net(main, p_product) >= deficit then
      return base || jsonb_build_object('state', 'on_request', 'route', 'direct_main', 'source_warehouse_id', main,
        'eta_basis', 'direct', 'direct_hours', s.direct_supply_hours, 'eta', now() + make_interval(hours => s.direct_supply_hours));
    end if;
    select jsonb_agg(jsonb_build_object('warehouse_id', x.warehouse_id, 'captain_id', x.captain_id, 'captain_name', x.captain_name, 'net', x.net)
        order by x.net desc, x.captain_name) into lines
      from (select distinct on (sa.warehouse_id) sa.warehouse_id, sa.captain_id, sa.captain_name, naturecare_private.warehouse_net(sa.warehouse_id, p_product) net
        from naturecare_private.served_areas() sa where sa.province_id = province and sa.warehouse_id <> wh and sa.warehouse_id is distinct from main
        order by sa.warehouse_id, sa.captain_name) x where x.net >= deficit;
    if lines is not null then
      return base || jsonb_build_object('state', 'on_request', 'route', 'direct_peer', 'source_warehouse_id', lines -> 0 ->> 'warehouse_id',
        'sources', lines, 'eta_basis', 'direct', 'direct_hours', s.direct_supply_hours, 'eta', now() + make_interval(hours => s.direct_supply_hours));
    end if;
    return base || '{"state":"unavailable"}';
  end if;
  if main is null or main = wh then return base || '{"state":"unavailable"}'; end if;
  main_net := naturecare_private.warehouse_net(main, p_product);
  if main_net < deficit then return base || '{"state":"unavailable"}'; end if;
  pos := naturecare_private.stock_position(wh, p_product);
  incoming := (pos ->> 'incoming')::bigint - (pos ->> 'held_short')::bigint;
  if incoming >= deficit and jsonb_typeof(pos -> 'transfer') = 'object' then
    return base || jsonb_build_object('state', 'on_request', 'route', 'shipping', 'source_warehouse_id', main, 'in_transit', true, 'eta_basis', 'transit', 'transit_hours', s.stock_transit_hours,
      'eta', greatest(now(), (pos -> 'transfer' ->> 'dispatched_at')::timestamptz + make_interval(hours => s.stock_transit_hours)));
  end if;
  return base || jsonb_build_object('state', 'on_request', 'route', 'shipping', 'source_warehouse_id', main, 'in_transit', false, 'eta_basis', 'lead', 'lead_days', s.stock_lead_days,
    'eta', now() + make_interval(days => s.stock_lead_days));
end $$;

-- The marketer sees the decision, never a warehouse figure except the pieces available now on a partial line.
create function naturecare_private.availability_public(p_line jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p_line - 'warehouse_id' - 'in_scope' - 'source_warehouse_id' - 'sources')
    || case when (p_line ->> 'local_free')::bigint > 0 then '{}'::jsonb else jsonb_build_object('local_free', 0) end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Marketer RPCs
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.marketer_visible_product(p_product uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.id = p_product and p.active and p.app_published and p.archived_at is null)
$$;

-- Labels for every product the catalogue can show, and which governorates are shown by area.
create function public.marketer_availability_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return jsonb_build_object('checked_at', now(),
    'products', coalesce((select jsonb_object_agg(p.id, naturecare_private.availability_label(p.id))
      from public.products p join public.product_categories c on c.id = p.category_id and c.active
      where p.active and p.app_published and p.archived_at is null), '{}'::jsonb),
    'multi_provinces', coalesce((select jsonb_agg(distinct s.province_id) from naturecare_private.served_areas() s
      where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb));
end $$;

-- The cart at a destination: each line decided with its quantity. The area may be missing while the marketer has
-- chosen only the governorate.
create function public.marketer_availability_check(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); s public.commerce_settings; result jsonb := '[]'::jsonb; it record; province uuid := p_province;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active; end if;
  if province is null then raise exception 'اختاري محافظة الزبون'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
  select * into s from public.commerce_settings where id;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    if it.qty is null or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    result := result || jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)));
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', province, 'area_id', p_area,
    'province_name', (select name from public.delivery_provinces where id = province),
    'area_name', (select name from public.delivery_areas where id = p_area),
    'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours, 'items', result);
end $$;

-- The category filter "available in governorate": products immediately available there, with the covered areas where
-- the governorate's areas disagree. No figures.
create function public.marketer_province_availability(p_province uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); line jsonb; result jsonb := '{}'::jsonb; p record;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if not exists (select 1 from public.delivery_provinces where id = p_province and active) then raise exception 'اختاري محافظة'; end if;
  for p in select x.id from public.products x join public.product_categories c on c.id = x.category_id and c.active
    where x.active and x.app_published and x.archived_at is null loop
    line := naturecare_private.availability_line(p.id, 1, p_province, null);
    if line ->> 'state' = 'immediate' then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'all'));
    elsif line ->> 'state' = 'needs_area' and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate') then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'areas',
        'areas', (select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'name', x ->> 'name')) from jsonb_array_elements(line -> 'areas') x
          where x ->> 'state' = 'immediate')));
    end if;
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', p_province,
    'province_name', (select name from public.delivery_provinces where id = p_province), 'products', result);
end $$;

-- "Notify me": one open wish per marketer, product and governorate. While the product is unavailable there it also
-- opens (or refreshes) one availability inquiry to the console.
create function public.marketer_watch_availability(p_product uuid, p_province uuid, p_area uuid default null, p_qty integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); province uuid := p_province; line jsonb; watch uuid; inquiry uuid;
  q integer := coalesce(p_qty, 1); pname text; prov_name text;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if q not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
  if p_area is not null then
    select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active;
    if province is null or (p_province is not null and province <> p_province) then raise exception 'المنطقة لا تتبع المحافظة المختارة'; end if;
  end if;
  if not exists (select 1 from public.delivery_provinces where id = province and active) then raise exception 'اختاري محافظة'; end if;
  if not naturecare_private.marketer_visible_product(p_product) then raise exception 'المنتج غير متاح في الكتالوج'; end if;
  perform pg_advisory_xact_lock(hashtextextended('availability-watch:' || member || ':' || p_product || ':' || province, 0));
  line := naturecare_private.availability_line(p_product, q, province, p_area);
  if line ->> 'state' = 'immediate' then
    return jsonb_build_object('state', 'immediate', 'line', naturecare_private.availability_public(line));
  end if;
  update public.availability_watches set area_id = p_area, qty = q, updated_at = now()
    where member_id = member and product_id = p_product and province_id = province and notified_at is null and cancelled_at is null
    returning id into watch;
  if watch is null then
    insert into public.availability_watches(member_id, product_id, province_id, area_id, qty) values (member, p_product, province, p_area, q)
      returning id into watch;
  end if;
  if line ->> 'state' in ('unavailable', 'blocked', 'no_coverage') then
    update public.availability_inquiries set area_id = p_area, qty = q, updated_at = now()
      where member_id = member and product_id = p_product and province_id = province and status = 'open' returning id into inquiry;
    if inquiry is null then
      insert into public.availability_inquiries(member_id, product_id, province_id, area_id, qty) values (member, p_product, province, p_area, q)
        returning id into inquiry;
      select name into pname from public.products where id = p_product;
      select name into prov_name from public.delivery_provinces where id = province;
      perform public.notify('admin', null, 'availability_inquiry', 'info', 'استعلام توفّر',
        pname || ' · ' || prov_name || ' · ' || q || ' قطعة', null);
    end if;
  end if;
  return jsonb_build_object('state', line ->> 'state', 'watch_id', watch, 'inquiry_id', inquiry,
    'line', naturecare_private.availability_public(line));
end $$;

create function public.marketer_unwatch_availability(p_watch uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  update public.availability_watches set cancelled_at = now(), updated_at = now()
    where id = p_watch and member_id = member and notified_at is null and cancelled_at is null;
  return found;
end $$;

create function public.marketer_availability_watches() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'product_id', w.product_id, 'product_name', p.name,
      'province_id', w.province_id, 'province_name', v.name, 'area_id', w.area_id, 'area_name', d.name, 'qty', w.qty,
      'created_at', w.created_at, 'notified_at', w.notified_at,
      'inquiry', (select jsonb_build_object('id', i.id, 'status', i.status, 'answer_kind', i.answer_kind, 'answer_text', i.answer_text,
          'answered_at', i.answered_at) from public.availability_inquiries i
        where i.member_id = w.member_id and i.product_id = w.product_id and i.province_id = w.province_id
        order by i.created_at desc limit 1))
      order by w.created_at desc)
    from public.availability_watches w join public.products p on p.id = w.product_id
    join public.delivery_provinces v on v.id = w.province_id left join public.delivery_areas d on d.id = w.area_id
    where w.member_id = member and w.cancelled_at is null and (w.notified_at is null or w.notified_at > now() - interval '30 days')), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Product notices (centre + push)
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.product_notice(p_member uuid, p_product uuid, p_province uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid; fn text; sec text;
begin
  insert into naturecare_private.marketer_notices(member_id, kind, product_id, province_id, title, body)
    values (p_member, 'product', p_product, p_province, p_title, p_body);
  select auth_user_id into u from public.marketer_memberships where id = p_member;
  if u is null or not naturecare_private.marketer_has_push_target(u) then return; end if;
  select value into fn from public.push_config where key = 'fn_url';
  select value into sec from public.push_config where key = 'push_secret';
  if fn is null or sec is null then return; end if;
  begin
    perform net.http_post(url := fn,
      body := jsonb_build_object('marketer_user', u, 'tag', 'p' || p_product, 'title', p_title, 'body', p_body,
        'url', '/marketer.html?product=' || p_product || coalesce('&province=' || p_province, '')),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
  exception when others then null;
  end;
end $$;

-- One notice per open wish once the product is immediately available at its destination; wishes elsewhere stay.
-- A manual decision whose stock suggestion moved tells the console (the published label stays the console's call).
create function naturecare_private.refresh_product_availability(p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w record; line jsonb; ok boolean; pname text; where_name text; a public.product_availability; hash text;
begin
  if p_product is null then return; end if;
  select name into pname from public.products where id = p_product;
  for w in select * from public.availability_watches where product_id = p_product and notified_at is null and cancelled_at is null
    order by created_at for update skip locked loop
    line := naturecare_private.availability_line(p_product, w.qty, w.province_id, w.area_id);
    ok := line ->> 'state' = 'immediate' or (line ->> 'state' = 'needs_area'
      and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate'));
    if ok then
      select coalesce(d.name || '، ', '') || v.name into where_name from public.delivery_provinces v
        left join public.delivery_areas d on d.id = w.area_id where v.id = w.province_id;
      perform naturecare_private.product_notice(w.member_id, p_product, w.province_id, 'عاد ' || pname || ' للطلب',
        case when line ->> 'state' = 'needs_area' then 'متاح الآن في بعض مناطق ' || where_name || '. افتحي المنتج للتحقق من منطقة الزبون.'
          else 'متاح الآن للطلب في ' || where_name || '.' end);
      update public.availability_watches set notified_at = now(), updated_at = now() where id = w.id;
    end if;
  end loop;
  select * into a from public.product_availability where product_id = p_product for update skip locked;
  if a.product_id is not null and a.mode = 'manual' then
    hash := md5(naturecare_private.availability_auto_scope(p_product)::text);
    if a.suggestion_hash is distinct from hash then
      update public.product_availability set suggestion_hash = hash, suggestion_changed_at = now() where product_id = p_product;
      if a.suggestion_hash is not null then
        perform public.notify('admin', null, 'availability_suggestion', 'info', 'تغيّر اقتراح التوفّر',
          pname || ': تغيّرت الكميات في المستودعات. راجعي إدارة التوفّر.', null);
      end if;
    end if;
  end if;
end $$;

create function naturecare_private.availability_on_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.refresh_product_availability(case when tg_op = 'DELETE' then old.product_id else new.product_id end);
  return null;
end $$;
create constraint trigger availability_on_stock after insert or update of qty on public.stock
  deferrable initially deferred for each row execute function naturecare_private.availability_on_stock();
create constraint trigger availability_on_reservation after delete on public.stock_reservations
  deferrable initially deferred for each row execute function naturecare_private.availability_on_stock();
create constraint trigger availability_on_decision after insert or update of mode, state, soon_line, blocked_visibility on public.product_availability
  deferrable initially deferred for each row execute function naturecare_private.availability_on_stock();

-- ---------------------------------------------------------------------------------------------------------------
-- Waiting orders: claims on the main warehouse, their closing, and the "on its way" notice
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.close_supply_claims_on_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('new', 'assigned') or new.captain_id is distinct from old.captain_id then
    update public.order_supply_claims set status = 'closed', closed_reason = case when new.status in ('new', 'assigned') then 'reassigned' else new.status end, closed_at = now()
      where order_id = new.id and status = 'open';
  end if;
  return null;
end $$;
create trigger close_supply_claims_on_order after update of status, captain_id on public.orders
  for each row when (old.status is distinct from new.status or old.captain_id is distinct from new.captain_id) execute function naturecare_private.close_supply_claims_on_order();

create function naturecare_private.supply_claim_on_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.order_supply_claims; pname text;
begin
  select * into c from public.order_supply_claims where order_id = new.order_id and product_id = new.product_id and status = 'open';
  if c.order_id is null then return null; end if;
  if new.resolved_at is not null and old.resolved_at is null then
    update public.order_supply_claims set status = 'closed', closed_reason = coalesce(new.resolution, 'covered'), closed_at = now()
      where order_id = new.order_id and product_id = new.product_id;
  elsif new.eta_basis = 'transit' and old.eta_basis is distinct from 'transit' then
    select name into pname from public.products where id = new.product_id;
    insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
      select o.membership_id, 'order', o.id, 'طلب الانتظار في الطريق',
        'أكّد مسؤول الشحن توريد ' || pname || '. يتوفر خلال ' || s.stock_transit_hours || ' ساعة تقريبًا.'
      from public.orders o, public.commerce_settings s where o.id = new.order_id and s.id and o.membership_id is not null;
    perform naturecare_private.push_marketer_order(new.order_id, 'تم تأكيد توريد ' || pname || ' وهو في الطريق.');
  end if;
  return null;
end $$;
create trigger supply_claim_on_hold after update on public.order_stock_holds
  for each row execute function naturecare_private.supply_claim_on_hold();

-- An order from her balance waits outside the stock-hold queue: its claim closes once its warehouse can serve it.
create function naturecare_private.close_ready_balance_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; free bigint;
begin
  free := naturecare_private.free_units(new.warehouse_id, new.product_id);
  for c in select k.* from public.order_supply_claims k join public.orders o on o.id = k.order_id
    where k.warehouse_id = new.warehouse_id and k.product_id = new.product_id and k.status = 'open' and o.order_source <> 'marketer_app'
    order by k.consent_at, k.order_id loop
    exit when free < c.qty;
    update public.order_supply_claims set status = 'closed', closed_reason = 'covered', closed_at = now()
      where order_id = c.order_id and product_id = c.product_id;
    free := free - c.qty;
  end loop;
  return null;
end $$;
create constraint trigger close_ready_balance_claims after insert or update of qty on public.stock
  deferrable initially deferred for each row execute function naturecare_private.close_ready_balance_claims();

-- ---------------------------------------------------------------------------------------------------------------
-- The server gate before every sale
-- ---------------------------------------------------------------------------------------------------------------
-- A line waits only with the marketer's consent for that product at this destination and quantity: items[].wait is
-- true, or {province_id, area_id, qty} that must match. Refusals carry one entry per line in the error's detail.
create function naturecare_private.availability_gate(p_province uuid, p_area uuid, p_items jsonb, p_channel text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare province uuid := p_province; wh uuid; main uuid := naturecare_private.main_warehouse(); ids uuid[]; it record; line jsonb;
  problems jsonb := '[]'::jsonb; claims jsonb := '[]'::jsonb; consent jsonb; ok boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then return claims; end if;
  if not coalesce((select availability_gate from public.commerce_settings where id), true) then return claims; end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  select array_agg(distinct x.product_id order by x.product_id) into ids from jsonb_to_recordset(p_items) x(product_id uuid) where x.product_id is not null;
  if ids is null then return claims; end if;
  wh := case when p_area is not null then naturecare_private.area_warehouse(p_area) end;
  -- The destination, the main warehouse and, in a direct-supply governorate, its other captains' warehouses.
  perform public.lock_stock(array_remove(array[wh, main], null) || coalesce((select array_agg(distinct sa.warehouse_id)
    from naturecare_private.served_areas() sa where sa.province_id = province and province = any(naturecare_private.direct_provinces())), '{}'), ids);
  for it in select x.product_id, sum(x.qty)::int qty,
      (array_agg(x.wait) filter (where x.wait is not null and x.wait <> 'false'::jsonb))[1] wait
    from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric, wait jsonb) where x.product_id is not null
    group by x.product_id order by x.product_id loop
    if p_channel = 'captain' then
      if exists (select 1 from public.product_availability a where a.product_id = it.product_id and a.mode = 'manual' and a.state in ('out', 'unavailable')) then
        problems := problems || jsonb_build_array(jsonb_build_object('product_id', it.product_id, 'state', 'blocked',
          'name', (select name from public.products where id = it.product_id)));
      end if;
      continue;
    end if;
    if province is null then continue; end if;
    line := naturecare_private.availability_line(it.product_id, coalesce(it.qty, 0), province, p_area);
    if line ->> 'state' in ('immediate', 'hidden', 'no_coverage') then continue; end if;
    if line ->> 'state' = 'on_request' then
      consent := it.wait;
      ok := consent is not null and (jsonb_typeof(consent) = 'boolean' or (
        (consent ->> 'province_id')::uuid is not distinct from province
        and (consent ->> 'area_id')::uuid is not distinct from p_area
        and (consent ->> 'qty')::int is not distinct from it.qty));
      if ok then
        claims := claims || jsonb_build_array(jsonb_build_object('product_id', it.product_id, 'warehouse_id', line ->> 'warehouse_id',
          'source_warehouse_id', line ->> 'source_warehouse_id', 'route', line ->> 'route', 'qty', (line ->> 'short')::int));
        continue;
      end if;
      problems := problems || jsonb_build_array(naturecare_private.availability_public(line)
        || jsonb_build_object('reason', case when consent is null then 'needs_consent' else 'consent_changed' end));
      continue;
    end if;
    problems := problems || jsonb_build_array(naturecare_private.availability_public(line));
  end loop;
  if jsonb_array_length(problems) > 0 then
    raise exception 'بعض المنتجات تحتاج مراجعة قبل الإرسال' using detail = problems::text, hint = 'availability';
  end if;
  return claims;
end $$;

create function naturecare_private.record_supply_claims(p_order uuid, p_province uuid, p_area uuid, p_claims jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.order_supply_claims(order_id, product_id, warehouse_id, source_warehouse_id, route, qty, province_id, area_id)
  select p_order, x.product_id, x.warehouse_id, x.source_warehouse_id, x.route, x.qty,
    coalesce(p_province, (select province_id from public.delivery_areas where id = p_area)), p_area
  from jsonb_to_recordset(coalesce(p_claims, '[]'::jsonb)) x(product_id uuid, warehouse_id uuid, source_warehouse_id uuid, route text, qty integer)
  where p_order is not null and x.qty > 0
  on conflict (order_id, product_id) do nothing
$$;

-- A request already accepted returns its original order without a new check.
create function naturecare_private.submission_seen(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_request is not null and exists (select 1 from public.order_submissions s where s.request_id = p_request
    and s.actor_id in (public.current_business_auth_id(), auth.uid()))
$$;

-- Wrappers: same signature and grants as before; the previous bodies move to naturecare_private.
alter function public.commerce_submit_order(uuid, text, uuid, uuid, jsonb, jsonb) rename to commerce_submit_order_before_availability;
alter function public.commerce_submit_order_before_availability(uuid, text, uuid, uuid, jsonb, jsonb) set schema naturecare_private;
create function public.commerce_submit_order(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare claims jsonb; oid uuid;
begin
  if naturecare_private.submission_seen(p_request) then
    return naturecare_private.commerce_submit_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
  end if;
  claims := naturecare_private.availability_gate(p_province, p_area, p_items, 'sale');
  oid := naturecare_private.commerce_submit_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;

alter function public.commerce_submit_order_v2(uuid, text, uuid, uuid, jsonb, jsonb, jsonb) rename to commerce_submit_order_v2_before_availability;
alter function public.commerce_submit_order_v2_before_availability(uuid, text, uuid, uuid, jsonb, jsonb, jsonb) set schema naturecare_private;
create function public.commerce_submit_order_v2(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb,
  p_items jsonb, p_options jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare claims jsonb; oid uuid;
begin
  if naturecare_private.submission_seen(p_request) then
    return naturecare_private.commerce_submit_order_v2_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items, p_options);
  end if;
  claims := naturecare_private.availability_gate(p_province, p_area, p_items, 'sale');
  oid := naturecare_private.commerce_submit_order_v2_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items, p_options);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;

alter function public.personal_order_submit(uuid, text, uuid, uuid, jsonb, jsonb) rename to personal_order_submit_before_availability;
alter function public.personal_order_submit_before_availability(uuid, text, uuid, uuid, jsonb, jsonb) set schema naturecare_private;
create function public.personal_order_submit(p_request uuid, p_revision text, p_team uuid, p_area uuid, p_customer jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare claims jsonb; oid uuid;
begin
  if naturecare_private.submission_seen(p_request) then
    return naturecare_private.personal_order_submit_before_availability(p_request, p_revision, p_team, p_area, p_customer, p_items);
  end if;
  claims := naturecare_private.availability_gate(null, p_area, p_items, 'sale');
  oid := naturecare_private.personal_order_submit_before_availability(p_request, p_revision, p_team, p_area, p_customer, p_items);
  perform naturecare_private.record_supply_claims(oid, null, p_area, claims);
  return oid;
end $$;

alter function public.commerce_admin_submit_order(uuid, text, uuid, uuid, uuid, jsonb, jsonb) rename to commerce_admin_submit_order_before_availability;
alter function public.commerce_admin_submit_order_before_availability(uuid, text, uuid, uuid, uuid, jsonb, jsonb) set schema naturecare_private;
create function public.commerce_admin_submit_order(p_request uuid, p_revision text, p_member uuid, p_province uuid, p_area uuid,
  p_customer jsonb, p_items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare claims jsonb; oid uuid;
begin
  if naturecare_private.submission_seen(p_request) then
    return naturecare_private.commerce_admin_submit_order_before_availability(p_request, p_revision, p_member, p_province, p_area, p_customer, p_items);
  end if;
  claims := naturecare_private.availability_gate(p_province, p_area, p_items, 'sale');
  oid := naturecare_private.commerce_admin_submit_order_before_availability(p_request, p_revision, p_member, p_province, p_area, p_customer, p_items);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;

alter function public.commerce_admin_submit_direct_order(uuid, text, uuid, uuid, jsonb, jsonb) rename to commerce_admin_submit_direct_order_before_availability;
alter function public.commerce_admin_submit_direct_order_before_availability(uuid, text, uuid, uuid, jsonb, jsonb) set schema naturecare_private;
create function public.commerce_admin_submit_direct_order(p_request uuid, p_revision text, p_province uuid, p_area uuid,
  p_customer jsonb, p_items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare claims jsonb; oid uuid;
begin
  if naturecare_private.submission_seen(p_request) then
    return naturecare_private.commerce_admin_submit_direct_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
  end if;
  claims := naturecare_private.availability_gate(p_province, p_area, p_items, 'sale');
  oid := naturecare_private.commerce_admin_submit_direct_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;

-- The captain sells from his own custody: only the console's explicit stop applies.
alter function public.captain_sale_submit(uuid, jsonb, text) rename to captain_sale_submit_before_availability;
alter function public.captain_sale_submit_before_availability(uuid, jsonb, text) set schema naturecare_private;
create function public.captain_sale_submit(p_request uuid, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.submission_seen(p_request) then
    perform naturecare_private.availability_gate(null, null, p_items, 'captain');
  end if;
  return naturecare_private.captain_sale_submit_before_availability(p_request, p_items, p_note);
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Console RPCs
-- ---------------------------------------------------------------------------------------------------------------
-- Where the pieces are, before the console declares a product out. Quantities need stock read; catalogue alone sees
-- the coverage and the suggestion.
create function public.admin_product_stock_scan(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare figures boolean; s public.commerce_settings; main uuid := naturecare_private.main_warehouse(); warehouses jsonb; provinces jsonb;
  transit jsonb; suggestion jsonb; scope jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists (select 1 from public.products where id = p_product) then raise exception 'المنتج غير موجود'; end if;
  figures := public.console_can_access('stock', false) or public.console_can_access('catalogue', true) and public.console_can_access('stock', false);
  select * into s from public.commerce_settings where id;
  with serve as (select * from naturecare_private.served_areas()),
  wh as (select w.id, w.name, w.is_main, w.province_id, naturecare_private.stock_position(w.id, p_product) pos,
      exists (select 1 from public.stock x where x.warehouse_id = w.id and x.product_id = p_product) has_row
    from public.warehouses w)
  select jsonb_agg(jsonb_build_object('id', wh.id, 'name', wh.name, 'is_main', wh.is_main,
      'province_id', wh.province_id, 'province_name', (select name from public.delivery_provinces where id = wh.province_id),
      'captains', (select jsonb_agg(distinct c.name) from public.captains c where c.warehouse_id = wh.id and c.active),
      'areas', (select jsonb_agg(jsonb_build_object('id', x.area_id, 'name', x.area_name, 'province_id', x.province_id) order by x.area_name)
        from serve x where x.warehouse_id = wh.id),
      'linked', exists (select 1 from serve x where x.warehouse_id = wh.id),
      'record', case when wh.has_row then 'stock' else 'none' end,
      'on_hand', (wh.pos ->> 'on_hand')::bigint, 'reserved', (wh.pos ->> 'reserved')::bigint,
      'committed', (wh.pos ->> 'pending')::bigint + naturecare_private.claims_uncovered(wh.id, p_product),
      'claims', naturecare_private.claims_uncovered(wh.id, p_product),
      'net', naturecare_private.warehouse_net(wh.id, p_product),
      'incoming', (wh.pos ->> 'incoming')::bigint)
    order by wh.is_main desc, wh.name) into warehouses from wh;
  with serve as (select * from naturecare_private.served_areas()),
  nets as (select w.warehouse_id, naturecare_private.warehouse_net(w.warehouse_id, p_product) net from (select distinct warehouse_id from serve) w)
  select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
      'areas_total', (select count(*) from serve x where x.province_id = p.id),
      'areas_covered', (select count(*) from serve x join nets n using (warehouse_id) where x.province_id = p.id and n.net > 0),
      'multi', naturecare_private.province_multi_warehouse(p.id),
      'units', (select coalesce(sum(greatest(n.net, 0)), 0) from nets n where n.warehouse_id in (select x.warehouse_id from serve x where x.province_id = p.id)),
      'warehouses', (select jsonb_agg(jsonb_build_object('id', n.warehouse_id, 'name', w.name, 'net', n.net,
          'captains', (select jsonb_agg(distinct x.captain_name) from serve x where x.warehouse_id = n.warehouse_id and x.province_id = p.id),
          'areas', (select jsonb_agg(jsonb_build_object('id', x.area_id, 'name', x.area_name) order by x.area_name) from serve x
            where x.warehouse_id = n.warehouse_id and x.province_id = p.id),
          'shared_with', (select jsonb_agg(distinct v.name) from serve x join public.delivery_provinces v on v.id = x.province_id
            where x.warehouse_id = n.warehouse_id and x.province_id <> p.id)) order by w.name)
        from nets n join public.warehouses w on w.id = n.warehouse_id
        where n.warehouse_id in (select x.warehouse_id from serve x where x.province_id = p.id)))
    order by p.name) into provinces
  from public.delivery_provinces p where p.active and exists (select 1 from serve x where x.province_id = p.id);
  select jsonb_agg(jsonb_build_object('transfer_id', t.id, 'transfer_no', t.transfer_no, 'destination', t.destination_name,
      'destination_id', t.destination_id, 'captain', t.captain_name, 'remaining', i.remaining, 'status', t.status,
      'dispatched_at', t.dispatched_at, 'eta', t.dispatched_at + make_interval(hours => s.stock_transit_hours)) order by t.dispatched_at)
    into transit from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
    where t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0;
  scope := naturecare_private.availability_auto_scope(p_product);
  suggestion := jsonb_build_object('state', case when (scope ->> 'served')::int > 0 and (scope ->> 'full') = (scope ->> 'served') then 'available'
      when jsonb_array_length(scope -> 'provinces') > 0 then 'provinces' else 'out' end,
    'provinces', scope -> 'provinces', 'on_request', (scope ->> 'main_net')::bigint > 0,
    'text', case when jsonb_array_length(scope -> 'provinces') > 0 then 'متوفر فقط في ' ||
      (select string_agg(case when x -> 'areas' is not null and jsonb_typeof(x -> 'areas') = 'array'
          then 'محافظة ' || (x ->> 'name') || ' في المناطق: ' || (select string_agg(y ->> 'name', '، ') from jsonb_array_elements(x -> 'areas') y)
          else x ->> 'name' end, ' و') from jsonb_array_elements(scope -> 'provinces') x) end);
  if not figures then
    warehouses := (select jsonb_agg(x - 'on_hand' - 'reserved' - 'committed' - 'claims' - 'net' - 'incoming') from jsonb_array_elements(warehouses) x);
    provinces := (select jsonb_agg((x - 'units') || jsonb_build_object('warehouses', (select jsonb_agg(y - 'net') from jsonb_array_elements(x -> 'warehouses') y)))
      from jsonb_array_elements(provinces) x);
    transit := (select jsonb_agg(x - 'remaining') from jsonb_array_elements(transit) x);
  end if;
  return jsonb_build_object('product_id', p_product, 'checked_at', now(), 'figures', figures, 'main_id', main,
    'transit_hours', s.stock_transit_hours, 'lead_days', s.stock_lead_days,
    'warehouses', coalesce(warehouses, '[]'::jsonb), 'provinces', coalesce(provinces, '[]'::jsonb), 'transit', coalesce(transit, '[]'::jsonb),
    'suggestion', suggestion, 'fingerprint', md5(scope::text || coalesce(warehouses::text, '')));
end $$;

create function naturecare_private.availability_decision(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select to_jsonb(a) - 'suggestion_hash' from public.product_availability a where a.product_id = p_product),
      jsonb_build_object('product_id', p_product, 'mode', 'auto', 'state', 'available', 'soon_line', false, 'blocked_visibility', 'show', 'revision', 0))
    || jsonb_build_object(
      'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
        from public.product_availability_provinces x join public.delivery_provinces p on p.id = x.province_id where x.product_id = p_product), '[]'::jsonb),
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'province_id', d.province_id) order by d.name)
        from public.product_availability_areas x join public.delivery_areas d on d.id = x.area_id where x.product_id = p_product), '[]'::jsonb))
$$;

-- Distinct marketers waiting for an alert, by governorate, apart from real orders waiting for supply.
create function naturecare_private.availability_demand(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'watchers', (select count(distinct w.member_id) from public.availability_watches w
      where w.product_id = p_product and w.notified_at is null and w.cancelled_at is null),
    'watchers_by_province', coalesce((select jsonb_agg(jsonb_build_object('province_id', x.province_id, 'name', p.name, 'marketers', x.n) order by x.n desc, p.name)
      from (select province_id, count(distinct member_id) n from public.availability_watches
        where product_id = p_product and notified_at is null and cancelled_at is null group by province_id) x
      join public.delivery_provinces p on p.id = x.province_id), '[]'::jsonb),
    'waiting_orders', (select count(distinct c.order_id) from public.order_supply_claims c where c.product_id = p_product and c.status = 'open'),
    'waiting_units', (select coalesce(sum(c.qty), 0) from public.order_supply_claims c where c.product_id = p_product and c.status = 'open'),
    'open_inquiries', (select count(*) from public.availability_inquiries i where i.product_id = p_product and i.status = 'open'))
$$;

create function public.admin_product_availability(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists (select 1 from public.products where id = p_product) then raise exception 'المنتج غير موجود'; end if;
  return jsonb_build_object('product_id', p_product, 'name', (select name from public.products where id = p_product),
    'decision', naturecare_private.availability_decision(p_product),
    'label', naturecare_private.availability_label(p_product),
    'demand', naturecare_private.availability_demand(p_product),
    'multi_provinces', coalesce((select jsonb_agg(distinct s.province_id) from naturecare_private.served_areas() s
      where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'actor', e.actor_label, 'at', e.created_at,
        'before', e.before_data, 'after', e.after_data) order by e.created_at desc)
      from (select * from public.product_availability_events where product_id = p_product order by created_at desc limit 20) e), '[]'::jsonb),
    'can_edit', public.console_can_access('catalogue', true));
end $$;

create function public.admin_save_product_availability(p_product uuid, p_revision integer, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare before jsonb; current_rev integer; v_mode text := coalesce(p_data ->> 'mode', 'auto'); v_state text := coalesce(p_data ->> 'state', 'available');
  provinces uuid[]; areas uuid[]; bad text; actor uuid := auth.uid(); actor_label text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'الإدارة');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists (select 1 from public.products where id = p_product) then raise exception 'المنتج غير موجود'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات التوفّر غير صالحة'; end if;
  perform pg_advisory_xact_lock(hashtextextended('product-availability:' || p_product, 0));
  select revision into current_rev from public.product_availability where product_id = p_product for update;
  if coalesce(current_rev, 0) <> coalesce(p_revision, -1) then raise exception 'حُفظ قرار أحدث لهذا المنتج. افتح أحدث نسخة'; end if;
  if v_mode not in ('auto', 'manual') or v_state not in ('available', 'out', 'soon', 'unavailable', 'provinces') then raise exception 'حالة التوفّر غير معروفة'; end if;
  select array_agg(distinct x::uuid) into provinces from jsonb_array_elements_text(coalesce(p_data -> 'provinces', '[]'::jsonb)) x;
  select array_agg(distinct x::uuid) into areas from jsonb_array_elements_text(coalesce(p_data -> 'areas', '[]'::jsonb)) x;
  if v_mode = 'manual' and v_state = 'provinces' and coalesce(cardinality(provinces), 0) = 0 then raise exception 'اختاري محافظة واحدة على الأقل'; end if;
  if v_state <> 'provinces' or v_mode = 'auto' then provinces := null; areas := null; end if;
  if cardinality(provinces) <> (select count(*) from public.delivery_provinces where id = any(provinces)) then raise exception 'محافظة غير معروفة'; end if;
  select d.name into bad from public.delivery_areas d where d.id = any(areas)
    and (d.province_id <> all(provinces) or not naturecare_private.province_multi_warehouse(d.province_id)) limit 1;
  if bad is not null or cardinality(areas) <> (select count(*) from public.delivery_areas where id = any(areas)) then
    raise exception 'اختيار المناطق متاح فقط داخل محافظة مختارة يخدمها أكثر من مستودع (%)', coalesce(bad, 'منطقة غير معروفة');
  end if;
  if (p_data ->> 'eta_date') is not null and nullif(btrim(p_data ->> 'eta_source'), '') is null then raise exception 'اذكري مصدر الموعد المتوقع'; end if;
  before := case when current_rev is not null then naturecare_private.availability_decision(p_product) end;
  insert into public.product_availability as a (product_id, mode, state, soon_line, blocked_visibility, label_text, eta_date, eta_source,
      internal_note, revision, suggestion_hash, decided_by, decided_at)
    values (p_product, v_mode, v_state, coalesce((p_data ->> 'soon_line')::boolean, false), coalesce(p_data ->> 'blocked_visibility', 'show'),
      nullif(btrim(p_data ->> 'label_text'), ''), (p_data ->> 'eta_date')::date, nullif(btrim(p_data ->> 'eta_source'), ''),
      nullif(btrim(p_data ->> 'internal_note'), ''), 1, md5(naturecare_private.availability_auto_scope(p_product)::text), actor, now())
  on conflict (product_id) do update set mode = excluded.mode, state = excluded.state, soon_line = excluded.soon_line,
    blocked_visibility = excluded.blocked_visibility, label_text = excluded.label_text, eta_date = excluded.eta_date,
    eta_source = excluded.eta_source, internal_note = excluded.internal_note, revision = a.revision + 1,
    suggestion_hash = excluded.suggestion_hash, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
  delete from public.product_availability_provinces where product_id = p_product;
  delete from public.product_availability_areas where product_id = p_product;
  insert into public.product_availability_provinces(product_id, province_id) select p_product, x from unnest(provinces) x;
  insert into public.product_availability_areas(product_id, area_id) select p_product, x from unnest(areas) x;
  insert into public.product_availability_events(product_id, actor_id, actor_label, before_data, after_data, scan)
    values (p_product, actor, actor_label, before, naturecare_private.availability_decision(p_product),
      case when jsonb_typeof(p_data -> 'scan') = 'object' then p_data -> 'scan' end);
  return public.admin_product_availability(p_product);
end $$;

-- One row per product for the catalogue list: the label, manual or not, and the demand.
create function public.admin_availability_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_object_agg(p.id, naturecare_private.availability_label(p.id) || jsonb_build_object('demand',
      naturecare_private.availability_demand(p.id)))
    from public.products p where p.archived_at is null), '{}'::jsonb);
end $$;

create function public.admin_availability_inquiries(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'status', i.status, 'product_id', i.product_id, 'product_name', p.name,
      'province_id', i.province_id, 'province_name', v.name, 'area_name', d.name, 'qty', i.qty, 'marketer', mk.name,
      'created_at', i.created_at, 'updated_at', i.updated_at, 'answer_kind', i.answer_kind, 'answer_text', i.answer_text, 'answered_at', i.answered_at)
      order by i.created_at)
    from public.availability_inquiries i join public.products p on p.id = i.product_id join public.delivery_provinces v on v.id = i.province_id
    left join public.delivery_areas d on d.id = i.area_id join public.marketer_memberships m on m.id = i.member_id
    join public.marketers mk on mk.id = m.marketer_id
    where p_status = 'all' or i.status = p_status), '[]'::jsonb);
end $$;

-- Three replies: not before a period, within a period, or available now (which opens the product).
create function public.admin_answer_availability_inquiry(p_ids uuid[], p_kind text, p_text text) returns integer
language plpgsql security definer set search_path = '' as $$
declare i record; n integer := 0; txt text := btrim(coalesce(p_text, ''));
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_kind not in ('not_before', 'within', 'available') then raise exception 'اختاري نوع الرد'; end if;
  if length(txt) not between 2 and 300 then raise exception 'اكتبي نص الرد'; end if;
  for i in select q.*, p.name pname, v.name vname from public.availability_inquiries q join public.products p on p.id = q.product_id
    join public.delivery_provinces v on v.id = q.province_id where q.id = any(p_ids) and q.status = 'open' for update of q loop
    update public.availability_inquiries set status = 'answered', answer_kind = p_kind, answer_text = txt, answered_by = auth.uid(),
      answered_at = now(), updated_at = now() where id = i.id;
    perform naturecare_private.product_notice(i.member_id, i.product_id, i.province_id,
      case p_kind when 'available' then i.pname || ' متوفر، أرسلي طلبك' else 'رد على استعلام توفّر ' || i.pname end,
      txt || ' (' || i.vname || ')');
    n := n + 1;
  end loop;
  return n;
end $$;

-- «طلبات انتظار المنتجات»: per destination captain, what waiting orders need. Shipping lines become a draft transfer
-- from the main warehouse for the shipping officer; direct lines become a pickup list for the captain (collect from the
-- main warehouse, or take from another captain). Kept apart from the captain's own supply requests.
create function naturecare_private.wait_supply_groups(p_captain uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(g order by g ->> 'route', g ->> 'province_name', g ->> 'captain_name'), '[]'::jsonb) from (
    select jsonb_build_object('route', case when c.route = 'shipping' then 'shipping' else 'direct' end,
      'warehouse_id', c.warehouse_id, 'warehouse_name', w.name, 'captain_id', cap.id, 'captain_name', cap.name, 'captain_phone', cap.phone,
      'source_id', naturecare_private.main_warehouse(), 'source_name', (select name from public.warehouses where is_main limit 1),
      'province_name', (select string_agg(distinct v.name, '، ') from public.order_supply_claims k join public.delivery_provinces v on v.id = k.province_id
        where k.warehouse_id = c.warehouse_id and k.status = 'open'),
      'areas', (select jsonb_agg(distinct a.name) from public.delivery_areas a where a.captain_id = cap.id and a.active),
      'oldest', min(c.consent_at),
      'items', jsonb_agg(jsonb_build_object('product_id', c.product_id, 'name', p.name, 'barcode', p.barcode, 'route', c.route,
        'source_warehouse_id', c.source_warehouse_id,
        'source_captain', (select jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.phone) from public.captains x
          where c.route = 'direct_peer' and x.warehouse_id = c.source_warehouse_id and x.active order by x.name limit 1),
        'waiting', c.qty,
        'covered', case when c.route = 'shipping' then naturecare_private.transfer_cover(c.warehouse_id, c.product_id) else 0 end,
        'qty', greatest(0, c.qty - case when c.route = 'shipping' then naturecare_private.transfer_cover(c.warehouse_id, c.product_id) else 0 end),
        'orders', c.orders) order by p.name)) g
    from (select k.warehouse_id, k.product_id, k.route, k.source_warehouse_id, sum(k.qty)::int qty, min(k.consent_at) consent_at,
        jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'qty', k.qty, 'since', k.consent_at,
          'marketer', (select mk.name from public.marketer_memberships m join public.marketers mk on mk.id = m.marketer_id where m.id = o.membership_id))
          order by k.consent_at) orders
      from public.order_supply_claims k join public.orders o on o.id = k.order_id
      where k.status = 'open' and (p_captain is null or o.captain_id = p_captain)
      group by k.warehouse_id, k.product_id, k.route, k.source_warehouse_id) c
    join public.warehouses w on w.id = c.warehouse_id join public.products p on p.id = c.product_id
    join lateral (select x.id, x.name, x.phone from public.captains x where x.warehouse_id = c.warehouse_id and x.active order by x.name limit 1) cap on true
    group by case when c.route = 'shipping' then 'shipping' else 'direct' end, c.warehouse_id, w.name, cap.id, cap.name, cap.phone) s
$$;

create function public.admin_wait_supply_drafts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return naturecare_private.wait_supply_groups(null);
end $$;

-- The captain's own waiting orders: collect from the main warehouse, take from captain X, or hand the order to him.
create function public.captain_wait_supply() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return naturecare_private.wait_supply_groups(me);
end $$;

-- The wait settings in one place: what the marketer sees when she waits (days), the captain's receipt after the shipping
-- officer confirms (hours), the direct-supply hours and governorates, and the owner's switch for the gate.
create function public.admin_availability_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return (select jsonb_build_object('stock_lead_days', s.stock_lead_days, 'stock_transit_hours', s.stock_transit_hours,
      'direct_supply_hours', s.direct_supply_hours, 'availability_gate', s.availability_gate,
      'direct_supply_provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
        from public.delivery_provinces p where p.id = any(naturecare_private.direct_provinces())), '[]'::jsonb),
      'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
        from public.delivery_provinces p where p.active), '[]'::jsonb))
    from public.commerce_settings s where s.id);
end $$;

create function public.admin_save_availability_settings(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare provinces uuid[];
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'إعدادات غير صالحة'; end if;
  if p_data ? 'direct_supply_provinces' then
    select array_agg(distinct x::uuid) into provinces from jsonb_array_elements_text(p_data -> 'direct_supply_provinces') x;
    if coalesce(cardinality(provinces), 0) <> (select count(*) from public.delivery_provinces where id = any(provinces)) then raise exception 'محافظة غير معروفة'; end if;
  end if;
  if (p_data ->> 'stock_lead_days')::int not between 1 and 60 or (p_data ->> 'stock_transit_hours')::int not between 1 and 720
    or (p_data ->> 'direct_supply_hours')::int not between 1 and 720 then raise exception 'راجعي المدد: الأيام من 1 إلى 60 والساعات من 1 إلى 720'; end if;
  update public.commerce_settings set
    stock_lead_days = coalesce((p_data ->> 'stock_lead_days')::int, stock_lead_days),
    stock_transit_hours = coalesce((p_data ->> 'stock_transit_hours')::int, stock_transit_hours),
    direct_supply_hours = coalesce((p_data ->> 'direct_supply_hours')::int, direct_supply_hours),
    direct_supply_provinces = case when p_data ? 'direct_supply_provinces' then coalesce(provinces, '{}') else direct_supply_provinces end,
    availability_gate = coalesce((p_data ->> 'availability_gate')::boolean, availability_gate)
  where id;
  return public.admin_availability_settings();
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Grants and console access
-- ---------------------------------------------------------------------------------------------------------------
revoke all on function naturecare_private.main_warehouse(), naturecare_private.direct_provinces(), naturecare_private.transfer_cover(uuid, uuid),
  naturecare_private.claims_uncovered(uuid, uuid), naturecare_private.warehouse_net(uuid, uuid), naturecare_private.served_areas(),
  naturecare_private.province_multi_warehouse(uuid), naturecare_private.availability_auto_scope(uuid), naturecare_private.availability_label(uuid),
  naturecare_private.availability_line(uuid, integer, uuid, uuid), naturecare_private.availability_public(jsonb),
  naturecare_private.marketer_visible_product(uuid), naturecare_private.product_notice(uuid, uuid, uuid, text, text),
  naturecare_private.refresh_product_availability(uuid), naturecare_private.availability_gate(uuid, uuid, jsonb, text),
  naturecare_private.record_supply_claims(uuid, uuid, uuid, jsonb), naturecare_private.submission_seen(uuid),
  naturecare_private.availability_decision(uuid), naturecare_private.availability_demand(uuid), naturecare_private.wait_supply_groups(uuid),
  naturecare_private.commerce_submit_order_before_availability(uuid, text, uuid, uuid, jsonb, jsonb),
  naturecare_private.commerce_submit_order_v2_before_availability(uuid, text, uuid, uuid, jsonb, jsonb, jsonb),
  naturecare_private.personal_order_submit_before_availability(uuid, text, uuid, uuid, jsonb, jsonb),
  naturecare_private.commerce_admin_submit_order_before_availability(uuid, text, uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.commerce_admin_submit_direct_order_before_availability(uuid, text, uuid, uuid, jsonb, jsonb),
  naturecare_private.captain_sale_submit_before_availability(uuid, jsonb, text)
  from public, anon, authenticated;

revoke all on function public.commerce_submit_order(uuid, text, uuid, uuid, jsonb, jsonb),
  public.commerce_submit_order_v2(uuid, text, uuid, uuid, jsonb, jsonb, jsonb),
  public.personal_order_submit(uuid, text, uuid, uuid, jsonb, jsonb),
  public.commerce_admin_submit_order(uuid, text, uuid, uuid, uuid, jsonb, jsonb),
  public.commerce_admin_submit_direct_order(uuid, text, uuid, uuid, jsonb, jsonb),
  public.captain_sale_submit(uuid, jsonb, text),
  public.marketer_availability_catalogue(), public.marketer_availability_check(uuid, uuid, jsonb), public.marketer_province_availability(uuid),
  public.marketer_watch_availability(uuid, uuid, uuid, integer), public.marketer_unwatch_availability(uuid), public.marketer_availability_watches(),
  public.admin_product_stock_scan(uuid), public.admin_product_availability(uuid), public.admin_save_product_availability(uuid, integer, jsonb),
  public.admin_availability_overview(), public.admin_availability_inquiries(text), public.admin_answer_availability_inquiry(uuid[], text, text),
  public.admin_wait_supply_drafts(), public.captain_wait_supply(), public.admin_availability_settings(), public.admin_save_availability_settings(jsonb)
  from public, anon;
grant execute on function public.commerce_submit_order(uuid, text, uuid, uuid, jsonb, jsonb),
  public.commerce_submit_order_v2(uuid, text, uuid, uuid, jsonb, jsonb, jsonb),
  public.personal_order_submit(uuid, text, uuid, uuid, jsonb, jsonb),
  public.commerce_admin_submit_order(uuid, text, uuid, uuid, uuid, jsonb, jsonb),
  public.commerce_admin_submit_direct_order(uuid, text, uuid, uuid, jsonb, jsonb),
  public.captain_sale_submit(uuid, jsonb, text),
  public.marketer_availability_catalogue(), public.marketer_availability_check(uuid, uuid, jsonb), public.marketer_province_availability(uuid),
  public.marketer_watch_availability(uuid, uuid, uuid, integer), public.marketer_unwatch_availability(uuid), public.marketer_availability_watches(),
  public.admin_product_stock_scan(uuid), public.admin_product_availability(uuid), public.admin_save_product_availability(uuid, integer, jsonb),
  public.admin_availability_overview(), public.admin_availability_inquiries(text), public.admin_answer_availability_inquiry(uuid[], text, text),
  public.admin_wait_supply_drafts(), public.captain_wait_supply(), public.admin_availability_settings(), public.admin_save_availability_settings(jsonb)
  to authenticated;

insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
  ('admin_product_stock_scan', 'catalogue', false),
  ('admin_product_availability', 'catalogue', false),
  ('admin_save_product_availability', 'catalogue', true),
  ('admin_availability_overview', 'catalogue', false),
  ('admin_availability_inquiries', 'catalogue', false),
  ('admin_answer_availability_inquiry', 'catalogue', true),
  ('admin_wait_supply_drafts', 'stock', false),
  ('admin_availability_settings', 'stock', false),
  ('admin_save_availability_settings', 'stock', true)
on conflict do nothing;

commit;
