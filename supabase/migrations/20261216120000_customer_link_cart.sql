-- The customer app, phase 3 step 1 (docs/customer-app-plan.ar.md, sections 4.2 and 5.1; acceptance A01–A03).
-- A customer who signed in links herself to one seller's store, explicitly; the link never moves because she opened
-- another seller's link, only by her explicit switch. Her cart for her store lives on the server under her account, so
-- it comes back after she verifies on a new device and never shows on another person's account on a shared device. Her
-- first link gives one welcome entry in her points ledger, worth what the administration set (zero, and so no entry,
-- until the owner decides ق11; a preview may set a test value, marked as such on every entry it gives).
--
-- Nothing here reads orders: a phone that matches an old invoice gives her nothing (ق8).

-- 1. The customer app's settings: one row.
create table public.customer_app_settings (
  id boolean primary key default true check (id),
  welcome_points integer not null default 0 check (welcome_points between 0 and 100000),
  -- True on a preview whose values are test values; every entry they give says so.
  test_values boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.customer_app_settings(id) values (true);

-- 2. Her points ledger. Entries are never edited; a correction is a new entry. One welcome per customer, ever.
create table public.customer_points (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  kind text not null check (kind in ('welcome')),
  points integer not null,
  store_id uuid references public.seller_stores(id),
  test boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index customer_points_one_welcome on public.customer_points(customer_id) where kind = 'welcome';
create index customer_points_customer on public.customer_points(customer_id, created_at);

-- 3. Her cart, one per store she was linked to. Lines are what she chose and the price she saw; what an order costs is
-- the server's to say when she asks for a quote.
create table public.customer_carts (
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  items jsonb not null default '[]' check (pg_catalog.jsonb_typeof(items) = 'array'),
  revision integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (customer_id, store_id)
);

alter table public.customer_app_settings enable row level security;
alter table public.customer_points enable row level security;
alter table public.customer_carts enable row level security;
revoke all on public.customer_app_settings, public.customer_points, public.customer_carts from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['customer_app_settings', 'customer_points', 'customer_carts'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated '
      'using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated '
      'using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- 4. A store as a customer may know it: its code, the name it published, and whether it takes orders now.
--   open    published and active, and its seller can sell
--   paused  she stopped her showcase
--   closed  the seller can no longer sell (membership, team or account no longer active)
-- A store never published is not known at all (null).
create function naturecare_private.store_public(p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name,
    'status', case when naturecare_private.store_seller(s.seller_auth_id) is null then 'closed'
      when s.status = 'paused' then 'paused' when s.status = 'active' then 'open' else 'closed' end)
  from public.seller_stores s
  where s.id = p_store and s.published_revision > 0
    and exists (select 1 from public.seller_showcases sc where sc.store_id = s.id and sc.published is not null)
$$;

create function naturecare_private.store_by_code(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.seller_stores s
  where p_code ~ '^[A-Z0-9]{5,12}$' and s.code = p_code and naturecare_private.store_public(s.id) is not null
$$;

create function naturecare_private.customer_required() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_actor();
begin
  if me is null then raise exception 'CUSTOMER_REQUIRED' using errcode = '42501', detail = 'سجّل الدخول بحساب الزبون.'; end if;
  return me;
end $$;

create function naturecare_private.customer_link_store(p_customer uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select store_id from public.customer_links where customer_id = p_customer and ended_at is null
$$;

create function naturecare_private.customer_points_view(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('balance', coalesce(sum(p.points), 0),
    'entries', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', p.kind, 'points', p.points, 'test', p.test,
      'created_at', p.created_at) order by p.created_at, p.id) filter (where p.id is not null), '[]'::jsonb))
  from (select 1) one left join public.customer_points p on p.customer_id = p_customer
$$;

create function naturecare_private.customer_cart_view(p_customer uuid, p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select pg_catalog.jsonb_build_object('items', c.items, 'revision', c.revision)
    from public.customer_carts c where c.customer_id = p_customer and c.store_id = p_store),
    '{"items":[],"revision":0}'::jsonb)
$$;

-- 5. What the app reads when it opens: who she is, the store she is linked to, the store she opened (p_code, may be
-- another seller's or none), how the two relate, her cart for her own store, and her points.
--   relation: none (no link yet), linked (the opened store is hers, or none was opened), other (another seller's store)
create function public.customer_session(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  linked uuid := naturecare_private.customer_link_store(me);
  requested uuid := naturecare_private.store_by_code(p_code);
begin
  return pg_catalog.jsonb_build_object('me', naturecare_private.customer_profile(me),
    'link', naturecare_private.store_public(linked),
    'requested', naturecare_private.store_public(requested),
    'relation', case when linked is null then 'none' when requested is null or requested = linked then 'linked' else 'other' end,
    'cart', case when linked is not null and (requested is null or requested = linked)
      then naturecare_private.customer_cart_view(me, linked) else '{"items":[],"revision":0}'::jsonb end,
    'points', naturecare_private.customer_points_view(me));
end $$;

-- 6. Link herself to a store. The first link of her life gives her welcome entry. A link to another seller stays as it
-- is unless she asks to switch (p_switch): then the old link ends at her request, and each cart stays in its store.
create function public.customer_link(p_code text, p_switch boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  target uuid := naturecare_private.store_by_code(p_code);
  current_store uuid;
  shown jsonb := naturecare_private.store_public(target);
  cfg public.customer_app_settings;
begin
  if target is null then return '{"ok":false,"code":"not_found"}'::jsonb; end if;
  if shown ->> 'status' <> 'open' then return pg_catalog.jsonb_build_object('ok', false, 'code', shown ->> 'status'); end if;
  -- One decision at a time for one customer (two tabs, two taps).
  perform 1 from public.customer_accounts where id = me for update;
  current_store := naturecare_private.customer_link_store(me);
  if current_store = target then return pg_catalog.jsonb_build_object('ok', true, 'link', shown); end if;
  if current_store is not null then
    if not coalesce(p_switch, false) then
      return pg_catalog.jsonb_build_object('ok', false, 'code', 'linked_elsewhere', 'current', naturecare_private.store_public(current_store));
    end if;
    update public.customer_links set ended_at = pg_catalog.now(), end_reason = 'customer_request'
    where customer_id = me and ended_at is null;
  end if;
  insert into public.customer_links(customer_id, store_id) values (me, target);
  select * into cfg from public.customer_app_settings where id;
  if cfg.welcome_points > 0 then
    insert into public.customer_points(customer_id, kind, points, store_id, test)
    values (me, 'welcome', cfg.welcome_points, target, cfg.test_values)
    on conflict (customer_id) where kind = 'welcome' do nothing;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'link', shown);
end $$;

-- 7. Save her cart for her own store, on the revision she read (a second tab or device that saved since is refused, and
-- the app reads the newer cart). Lines: product, option or null, quantity 1–99, and the price she saw (optional).
create function naturecare_private.customer_cart_items(p_items jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare uuid_text constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'; l jsonb; out jsonb := '[]'; keys text[] := '{}'; k text;
begin
  if pg_catalog.jsonb_typeof(p_items) <> 'array' or pg_catalog.jsonb_array_length(p_items) > 40 then return null; end if;
  for l in select value from pg_catalog.jsonb_array_elements(p_items) loop
    if pg_catalog.jsonb_typeof(l) <> 'object' or coalesce(l ->> 'product_id', '') !~ uuid_text
      or (l ? 'option_id' and l -> 'option_id' <> 'null'::jsonb and coalesce(l ->> 'option_id', '') !~ uuid_text)
      or pg_catalog.jsonb_typeof(l -> 'qty') <> 'number' or (l ->> 'qty') !~ '^[0-9]{1,2}$' or (l ->> 'qty')::integer < 1
      or (l ? 'price' and (pg_catalog.jsonb_typeof(l -> 'price') <> 'number' or (l ->> 'price')::numeric < 0)) then
      return null;
    end if;
    k := (l ->> 'product_id') || ':' || coalesce(l ->> 'option_id', '');
    if k = any(keys) then return null; end if;
    keys := keys || k;
    out := out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('product_id', l -> 'product_id',
      'option_id', l -> 'option_id', 'qty', (l ->> 'qty')::integer, 'price', l -> 'price')));
  end loop;
  return out;
end $$;

create function public.customer_cart_save(p_code text, p_items jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  target uuid := naturecare_private.store_by_code(p_code);
  items jsonb := naturecare_private.customer_cart_items(p_items);
  saved integer;
begin
  if target is null or target is distinct from naturecare_private.customer_link_store(me) then
    raise exception 'NOT_LINKED' using errcode = '42501', detail = 'هذه السلة لمعرض غير معرضك.';
  end if;
  if naturecare_private.store_public(target) ->> 'status' <> 'open' then
    raise exception 'STORE_CLOSED' using errcode = '55000', detail = 'المعرض لا يستقبل طلبات الآن.';
  end if;
  if items is null then raise exception 'CART_ITEMS' using errcode = '22023', detail = 'السلة غير صالحة.'; end if;
  insert into public.customer_carts as c(customer_id, store_id, items, revision)
  values (me, target, items, 1)
  on conflict (customer_id, store_id) do update set items = excluded.items, revision = c.revision + 1, updated_at = pg_catalog.now()
    where c.revision = coalesce(p_revision, -1)
  returning revision into saved;
  if saved is null or (saved = 1 and coalesce(p_revision, -1) <> 0) then
    raise exception 'CART_REVISION' using errcode = '40001', detail = 'تغيّرت السلة من جهاز آخر. حدّث الصفحة.';
  end if;
  return pg_catalog.jsonb_build_object('items', items, 'revision', saved);
end $$;

revoke all on function naturecare_private.store_public(uuid), naturecare_private.store_by_code(text),
  naturecare_private.customer_required(), naturecare_private.customer_link_store(uuid),
  naturecare_private.customer_points_view(uuid), naturecare_private.customer_cart_view(uuid, uuid),
  naturecare_private.customer_cart_items(jsonb) from public, anon, authenticated;
revoke all on function public.customer_session(text), public.customer_link(text, boolean),
  public.customer_cart_save(text, jsonb, integer) from public, anon;
grant execute on function public.customer_session(text), public.customer_link(text, boolean),
  public.customer_cart_save(text, jsonb, integer) to authenticated, service_role;
