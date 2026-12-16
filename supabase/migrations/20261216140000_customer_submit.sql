-- The customer app, phase 3 step 3 (docs/customer-app-plan.ar.md, section 4.3; acceptance A05, A11–A13, A28).
--
-- customer_submit_order(request, quote, contact) turns the quote she agreed to into one order of her linked seller,
-- written as the seller's own order is: order_source 'marketer_app' with her membership (or, for a supervisor, the
-- seller context of her own sale), so profits, shares, stock, goals, returns, the captain and the reports work as they
-- do today. What is new on the order says where it came from: entry_channel 'customer' (every earlier order is
-- 'seller'), the customer account, and, when a seller prepares carts for customers later, the prepared cart. The
-- customer is the one who confirmed; the seller is the one who benefits commercially; nobody prepared the cart yet.
--
-- The request id is her attempt's stable key. With the same key and the same content she gets the order she already
-- placed, before anything else is checked (a lost reply, a double tap, a later change of price or a pause of intake),
-- and nothing is written twice. The same key with other content is a conflict.
--
-- Before a new order, the server prices the cart again, in the seller's context, exactly as the quote did. A different
-- version (a price, a fee, an offer, her seller's team) creates no order: she gets what she agreed to, what it is now,
-- and a new quote to agree to. Stock is checked on the priced lines last, under the same locks as every submitter; the
-- last piece goes to one order, and the other gets the reason and a fresh quote, before any payment.
--
-- The buyer is her account. The recipient (name and phone), the phone to reach her for this order and a backup phone are
-- kept apart and normalised; none of them gives anyone the account or its orders.

-- 1. Where an order came from. Older apps read these as extra fields.
alter table public.orders
  add column if not exists entry_channel text not null default 'seller',
  add column if not exists customer_account_id uuid references public.customer_accounts(id),
  add column if not exists prepared_cart_id uuid;
alter table public.orders drop constraint if exists orders_entry_channel_check;
alter table public.orders add constraint orders_entry_channel_check check (
  entry_channel in ('seller', 'customer') and ((entry_channel = 'customer') = (customer_account_id is not null)));
create index if not exists orders_customer_account on public.orders(customer_account_id, created_at desc) where customer_account_id is not null;

-- 2. Pausing new customer orders, for every area or for some: tracking, delivery, returns and settlement go on.
alter table public.customer_app_settings
  add column intake_paused boolean not null default false,
  add column paused_areas uuid[] not null default '{}';

-- 3. Her attempts, and who is who on her order.
create table public.customer_order_submissions (
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  request_id uuid not null,
  fingerprint bytea not null,
  quote_id uuid references public.customer_quotes(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (customer_id, request_id)
);

create table public.customer_order_contacts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  customer_id uuid not null references public.customer_accounts(id),
  recipient_name text not null,
  recipient_phone text not null check (recipient_phone ~ '^09[0-9]{8}$'),
  contact_phone text not null check (contact_phone ~ '^09[0-9]{8}$'),
  backup_phone text check (backup_phone ~ '^09[0-9]{8}$'),
  quote_id uuid references public.customer_quotes(id) on delete set null,
  quote_version text not null,
  confirmed_by text not null default 'customer' check (confirmed_by in ('customer')),
  prepared_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.customer_order_submissions enable row level security;
alter table public.customer_order_contacts enable row level security;
revoke all on public.customer_order_submissions, public.customer_order_contacts from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['customer_order_submissions', 'customer_order_contacts'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated '
      'using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated '
      'using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- 4. A quote's version: the seller's quote revision, her seller and her seller's team (as customer_quote_order).
create function naturecare_private.customer_quote_version(q jsonb, p_seller jsonb) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.md5((naturecare_private.present_quote(q) ->> 'revision') || ':'
    || coalesce(p_seller ->> 'member', p_seller ->> 'supervisor') || ':' || coalesce(p_seller ->> 'team', ''))
$$;

-- What her area's stock allows for each product of a priced quote, never how much stock there is.
create function naturecare_private.customer_availability(q jsonb, p_province uuid, p_area uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.availability_public(
      naturecare_private.availability_line(f.product_id, f.qty, coalesce((select d.province_id from public.delivery_areas d where d.id = p_area), p_province), p_area))
      - 'local_free' - 'area_id' - 'province_id' order by f.product_id), '[]'::jsonb)
  from (select x.product_id, sum(x.qty)::integer qty from pg_catalog.jsonb_to_recordset(q -> 'items') x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id) f
$$;

-- 5. Who is who: the recipient, the phone for this order (hers by default) and a backup phone, each a Syrian mobile.
create function naturecare_private.customer_order_contact(p_contact jsonb, p_phone text, p_shipping boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := coalesce(p_contact -> 'recipient', '{}'::jsonb); name text; address text; note text;
begin
  if p_contact is null or pg_catalog.jsonb_typeof(p_contact) <> 'object' or pg_catalog.jsonb_typeof(r) <> 'object' then
    raise exception 'CONTACT' using errcode = '22023', detail = 'أكمل اسم المستلم ورقمه والعنوان.';
  end if;
  name := pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(r ->> 'name', '')), '\s+', ' ', 'g');
  address := pg_catalog.btrim(coalesce(p_contact ->> 'address', ''));
  note := nullif(pg_catalog.btrim(coalesce(p_contact ->> 'note', '')), '');
  if char_length(name) not between 2 and 120 or (not p_shipping and char_length(address) not between 3 and 1000)
    or char_length(address) > 1000 or char_length(coalesce(note, '')) > 500 then
    raise exception 'CONTACT' using errcode = '22023', detail = 'أكمل اسم المستلم ورقمه والعنوان.';
  end if;
  return pg_catalog.jsonb_build_object('name', name, 'address', address, 'note', note,
    'recipient_phone', naturecare_private.require_syrian_mobile(r ->> 'phone'),
    'contact_phone', case when nullif(pg_catalog.btrim(coalesce(p_contact ->> 'contact_phone', '')), '') is null then p_phone
      else naturecare_private.require_syrian_mobile(p_contact ->> 'contact_phone') end,
    'backup_phone', case when nullif(pg_catalog.btrim(coalesce(p_contact ->> 'backup_phone', '')), '') is not null
      then naturecare_private.require_syrian_mobile(p_contact ->> 'backup_phone') end);
end $$;

-- 6. The order.
create function public.customer_submit_order(p_request uuid, p_quote uuid, p_contact jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  acc public.customer_accounts; quote public.customer_quotes; previous public.customer_order_submissions;
  cfg public.customer_app_settings; seller jsonb; priced jsonb; q jsonb; version text; answer jsonb; fresh public.customer_quotes;
  person jsonb; payload bytea; claims jsonb; member uuid; oid uuid; cap uuid; reason text; it jsonb; line uuid; extra text := '';
  choice jsonb; shown jsonb; area uuid; province uuid; options jsonb; o public.orders;
begin
  if p_request is null then raise exception 'REQUEST' using errcode = '22023', detail = 'معرّف الإرسال مطلوب.'; end if;
  select * into acc from public.customer_accounts where id = me;
  select * into quote from public.customer_quotes where id = p_quote and customer_id = me;
  if quote.id is null then raise exception 'QUOTE' using errcode = '22023', detail = 'راجع السلة واطلب تسعيرة جديدة.'; end if;
  payload := pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object('kind', 'customer_v1', 'customer', me,
    'store', quote.store_id, 'request', quote.request, 'contact', p_contact)::text, 'UTF8'));

  -- Her attempt: the order it already placed comes back before anything else is looked at.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('customer-submit:' || me::text || ':' || p_request::text, 0));
  select * into previous from public.customer_order_submissions where customer_id = me and request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then return '{"status":"conflict"}'::jsonb; end if;
    select * into o from public.orders where id = previous.order_id;
    if o.id is null then raise exception 'ORDER_GONE' using detail = 'لم يعد الطلب السابق متاحاً؛ تواصل مع الدعم.'; end if;
    return pg_catalog.jsonb_build_object('status', 'ok', 'replayed', true,
      'order', pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'total', o.total));
  end if;

  if quote.store_id is distinct from naturecare_private.customer_link_store(me) then
    raise exception 'NOT_LINKED' using errcode = '42501', detail = 'هذا المعرض غير معرضك.';
  end if;
  shown := naturecare_private.store_public(quote.store_id);
  if shown ->> 'status' <> 'open' then return pg_catalog.jsonb_build_object('status', shown ->> 'status'); end if;
  area := (quote.request ->> 'area')::uuid; province := (quote.request ->> 'province')::uuid;
  options := coalesce(quote.request -> 'options', '{}'::jsonb);
  select * into cfg from public.customer_app_settings where id;
  if cfg.intake_paused or area = any(cfg.paused_areas) then return '{"status":"intake_paused"}'::jsonb; end if;
  person := naturecare_private.customer_order_contact(p_contact, acc.phone,
    exists (select 1 from public.delivery_areas a where a.id = area and a.fulfillment_mode = 'shipping'));
  choice := naturecare_private.checkout_choice(options);

  -- The cart priced again, as the quote priced it, under the locks every submitter takes.
  perform pg_catalog.pg_advisory_xact_lock(61371, 1); perform pg_catalog.pg_advisory_xact_lock(61372, 1);
  seller := naturecare_private.customer_seller_begin(quote.store_id);
  member := (seller ->> 'member')::uuid;
  if member is null then perform 1 from public.sales_teams where supervisor_auth_id = (seller ->> 'supervisor')::uuid for share; end if;
  priced := naturecare_private.customer_quote_items(quote.store_id, quote.request -> 'items');
  if priced ? 'unavailable' then
    perform naturecare_private.customer_seller_end();
    return pg_catalog.jsonb_build_object('status', 'unavailable', 'lines', priced -> 'unavailable');
  end if;
  perform naturecare_private.reward_lock(priced -> 'items');
  q := naturecare_private.quote_order_v2(member, province, area, priced -> 'items', options);
  version := naturecare_private.customer_quote_version(q, seller);
  if version is distinct from quote.version then
    perform naturecare_private.customer_seller_end();
    answer := naturecare_private.customer_quote_public(q);
    insert into public.customer_quotes(customer_id, store_id, version, request, answer, expires_at)
    values (me, quote.store_id, version, quote.request, answer, pg_catalog.now() + pg_catalog.make_interval(mins => cfg.quote_minutes))
    returning * into fresh;
    return pg_catalog.jsonb_build_object('status', 'changed', 'before', quote.answer, 'after', answer,
      'quote', pg_catalog.jsonb_build_object('id', fresh.id, 'version', fresh.version, 'issued_at', fresh.created_at, 'expires_at', fresh.expires_at));
  end if;
  begin
    claims := naturecare_private.check_priced_lines(province, area, priced -> 'items', q -> 'items', 'sale');
  exception when raise_exception then
    -- The reason, and what her area's stock allows now line by line, so the screen says where the problem is.
    perform naturecare_private.customer_seller_end();
    return pg_catalog.jsonb_build_object('status', 'unavailable', 'reason', sqlerrm,
      'availability', naturecare_private.customer_availability(q, province, area));
  end;

  insert into public.customer_order_submissions(customer_id, request_id, fingerprint, quote_id) values (me, p_request, payload, quote.id);
  select c.id into cap from public.delivery_areas a join public.captains c on c.id = a.captain_id and c.active
    join public.warehouses w on w.id = c.warehouse_id where a.id = area for share of a, c;
  reason := case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
  insert into public.orders(customer_name, customer_phone, customer_address, note, marketer_id, governorate, captain_id, status, delivery_fee,
    order_source, membership_id, province_id, area_id, assignment_reason, delivery_mode, door_fee, door_address, payment_method, payment_status,
    entry_channel, customer_account_id)
  select person ->> 'name', person ->> 'recipient_phone', person ->> 'address', person ->> 'note',
    (select m.marketer_id from public.marketer_memberships m where m.id = member), p.name, cap,
    case when cap is null then 'new' else 'assigned' end, (q ->> 'delivery_fee')::numeric,
    'marketer_app', member, province, area, reason, q ->> 'delivery_mode', (q ->> 'door_fee')::numeric,
    nullif(choice -> 'door_address', 'null'::jsonb), q ->> 'payment_method', q ->> 'payment_status', 'customer', me
  from public.delivery_provinces p where p.id = province returning id into oid;
  for it in select value from pg_catalog.jsonb_array_elements(q -> 'items') loop
    insert into public.order_items(order_id, product_id, qty, unit_price, list_price)
      values (oid, (it ->> 'product_id')::uuid, (it ->> 'qty')::integer, (it ->> 'unit_price')::numeric, (it ->> 'unit_price')::numeric)
      returning id into line;
    perform naturecare_private.fix_line(line, member, it);
  end loop;
  update public.orders set items_total = (q ->> 'items_total')::numeric, list_total = (q ->> 'items_total')::numeric,
    total = (q ->> 'total')::numeric, discount = coalesce((q ->> 'discount')::numeric, 0),
    delivery_discount = coalesce((q ->> 'delivery_discount')::numeric, 0),
    offer = case when pg_catalog.jsonb_typeof(q -> 'offer') = 'object' then q -> 'offer' end where id = oid;
  if q ->> 'delivery_mode' = 'door' then extra := extra || '؛ توصيل لباب المنزل (+' || (q ->> 'door_fee') || ')'; end if;
  insert into public.order_events(order_id, status, note) values (oid, case when cap is null then 'new' else 'assigned' end,
    coalesce(reason, 'اعتماد تلقائي وإسناد حسب المنطقة') || '؛ أكّده الزبون من المعرض' || extra);
  insert into public.customer_order_contacts(order_id, customer_id, recipient_name, recipient_phone, contact_phone, backup_phone,
    quote_id, quote_version)
  values (oid, me, person ->> 'name', person ->> 'recipient_phone', person ->> 'contact_phone', person ->> 'backup_phone', quote.id, quote.version);
  update public.customer_order_submissions set order_id = oid where customer_id = me and request_id = p_request;
  -- What she ordered leaves her account's cart with the order; a line she kept aside (sold out, not ordered) stays.
  update public.customer_carts c set revision = c.revision + 1, updated_at = pg_catalog.now(),
    items = coalesce((select pg_catalog.jsonb_agg(l order by n) from pg_catalog.jsonb_array_elements(c.items) with ordinality x(l, n)
      where not exists (select 1 from pg_catalog.jsonb_array_elements(quote.request -> 'items') r
        where r ->> 'product_id' = l ->> 'product_id' and coalesce(r ->> 'option_id', '') = coalesce(l ->> 'option_id', ''))), '[]'::jsonb)
  where c.customer_id = me and c.store_id = quote.store_id;
  perform naturecare_private.reward_commit(oid, q);
  perform naturecare_private.record_supply_claims(oid, province, area, claims);
  perform naturecare_private.customer_seller_end();
  -- The seller hears of it once, with the order.
  select * into o from public.orders where id = oid;
  if member is not null then
    insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
    values (member, 'order', oid, 'طلب جديد من زبونكِ', acc.name || ' أكّد طلباً من معرضكِ بقيمة ' || o.total::text || ' ل.س');
  else
    insert into naturecare_private.leader_notices(user_id, kind, title, body, team_id, order_id, dedupe_key)
    values ((seller ->> 'supervisor')::uuid, 'customer_order', 'طلب جديد من زبونكِ',
      acc.name || ' أكّد طلباً من معرضكِ بقيمة ' || o.total::text || ' ل.س', (seller ->> 'team')::uuid, oid, 'customer-order:' || oid);
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'replayed', false,
    'order', pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'total', o.total));
end $$;

revoke all on function naturecare_private.customer_quote_version(jsonb, jsonb), naturecare_private.customer_availability(jsonb, uuid, uuid),
  naturecare_private.customer_order_contact(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.customer_submit_order(uuid, uuid, jsonb) from public, anon;
grant execute on function public.customer_submit_order(uuid, uuid, jsonb) to authenticated, service_role;
