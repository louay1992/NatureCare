-- «مشرفة NatureCare», the supervisor's voucher (owner's brief, section 7.2; reference v3.60, «الحوافز»).
-- Builds on the cash reward (20261214000500: reward_member, the balance lock 61372) and the Plus prize vouchers
-- (20261211010000 and later: the order packet marker, reward_lock/reward_commit, reward_order_lines and the return net).
--
-- A fixed amount with a validity in days, an optional code and a message, for one marketer of her own team:
-- * reserved from the supervisor's available balance when she sends it (ledger kind supervisor_voucher_hold);
-- * used on the marketer's purchase from her balance or on her customer's order, never with product offers or a
--   Plus prize voucher; the discount is the supervisor's reservation, so the shares stay those before the discount
--   while the customer, the captain's collection and his custody carry the net;
-- * a cancelled order gives the whole discount back to the voucher; a full or partial return gives back the
--   returned pieces' part of it: to the voucher while it is valid, to the supervisor once it has ended;
-- * what is left when it ends is released to the supervisor once (supervisor_voucher_release);
-- * kept apart from the Plus prize vouchers: its own table, source 'supervisor', funded_by 'supervisor'.
-- Pending the owner's decision (brief, «حدود القرارات»), a voucher larger than the order's products is refused at the
-- quote: no partial use, no remainder kept, released or forfeited.

create table naturecare_private.supervisor_vouchers (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  member_id uuid not null references public.marketer_memberships(id),
  member_auth_id uuid not null references auth.users(id),
  member_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  remaining numeric(12, 2) not null check (remaining >= 0 and remaining <= amount),
  valid_days integer not null check (valid_days between 1 and 365),
  code text check (code ~ '^[A-Z0-9]{4,12}$'),
  message text check (message is null or char_length(message) between 1 and 150),
  balance_before numeric(14, 2) not null,
  balance_after numeric(14, 2) not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  released_at timestamptz,
  released_amount numeric(12, 2),
  check (expires_at > created_at)
);
alter table naturecare_private.supervisor_vouchers enable row level security;
revoke all on naturecare_private.supervisor_vouchers from public, anon, authenticated;
create unique index supervisor_voucher_code on naturecare_private.supervisor_vouchers(supervisor_auth_id, code) where code is not null;
create index supervisor_vouchers_supervisor on naturecare_private.supervisor_vouchers(supervisor_auth_id, created_at desc);
create index supervisor_vouchers_member on naturecare_private.supervisor_vouchers(member_id, created_at desc);
create index supervisor_vouchers_open on naturecare_private.supervisor_vouchers(expires_at) where released_at is null;

-- Every movement of a voucher, once each: the log, the receipts and the guard against a second credit.
create table naturecare_private.supervisor_voucher_events (
  id bigint generated always as identity primary key,
  voucher_id uuid not null references naturecare_private.supervisor_vouchers(id),
  kind text not null check (kind in ('sent', 'used', 'cancelled', 'returned', 'released', 'returned_after_end')),
  amount numeric(12, 2) not null check (amount >= 0),
  order_id uuid references public.orders(id),
  dedupe_key text not null unique,
  at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.supervisor_voucher_events enable row level security;
revoke all on naturecare_private.supervisor_voucher_events from public, anon, authenticated;
create index supervisor_voucher_events_voucher on naturecare_private.supervisor_voucher_events(voucher_id, at);

-- Two ledger kinds, added to whatever list the constraint holds when this runs.
do $$
declare d text; kinds text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint
  where conrelid = 'naturecare_private.ledger_entries'::regclass and conname = 'ledger_entries_kind_check';
  select string_agg(quote_literal(k), ', ' order by n) into kinds from (
    select k, min(n) n from (
      select m[1] k, n from regexp_matches(d, '''([a-z_]+)''', 'g') with ordinality x(m, n)
      union all values ('supervisor_voucher_hold', 100000), ('supervisor_voucher_release', 100001)
    ) a group by k
  ) s;
  alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
  execute 'alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check check (kind in (' || kinds || '))';
end $$;

create function naturecare_private.supervisor_voucher_state(v naturecare_private.supervisor_vouchers) returns text
language sql stable set search_path = '' as $$
  select case when v.released_at is not null then 'ended' when v.expires_at <= clock_timestamp() then 'expired'
    when v.remaining = 0 then 'used' else 'active' end
$$;

-- What the marketer reads: never the supervisor's balance.
create function naturecare_private.supervisor_voucher_public(v naturecare_private.supervisor_vouchers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'source', 'supervisor', 'amount', v.amount, 'remaining', v.remaining,
    'valid_days', v.valid_days, 'code', v.code, 'message', v.message, 'state', naturecare_private.supervisor_voucher_state(v),
    'expires_at', v.expires_at, 'at', v.created_at, 'supervisor', naturecare_private.person_name(v.supervisor_auth_id))
$$;

-- The supervisor's receipt: her balance before and after, what was used, returned and released.
create function naturecare_private.supervisor_voucher_receipt_json(v naturecare_private.supervisor_vouchers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.supervisor_voucher_public(v) - 'supervisor' || jsonb_build_object('member_id', v.member_id,
    'name', v.member_name, 'team_id', v.team_id, 'before', v.balance_before, 'after', v.balance_after,
    'released_at', v.released_at, 'released_amount', v.released_amount,
    'used', coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e where e.voucher_id = v.id and e.kind = 'used'), 0)
      - coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e where e.voucher_id = v.id
        and e.kind in ('cancelled', 'returned', 'returned_after_end')), 0),
    'orders', coalesce((select jsonb_agg(distinct e.order_id) from naturecare_private.supervisor_voucher_events e
      where e.voucher_id = v.id and e.kind = 'used'), '[]'::jsonb))
$$;

create function public.supervisor_voucher_send(p_id uuid, p_member uuid, p_amount numeric, p_days integer, p_code text, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); m public.marketer_memberships;
  note text := nullif(btrim(coalesce(p_message, '')), '');
  v_code text := nullif(upper(btrim(translate(coalesce(p_code, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'))), '');
  v naturecare_private.supervisor_vouchers; bal numeric;
begin
  if p_id is null or p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتبي مبلغاً صحيحاً'; end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'صلاحية القسيمة من يوم إلى 365 يوماً'; end if;
  if v_code is not null and v_code !~ '^[A-Z0-9]{4,12}$' then raise exception 'الكود من 4 إلى 12 حرفاً لاتينياً أو رقماً'; end if;
  if char_length(note) > 150 then raise exception 'الرسالة 150 حرفاً على الأكثر'; end if;
  m := naturecare_private.reward_member(me, p_member);
  if me is null or m.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  -- After the lock: the same operation again answers with its receipt; another voucher under that id is refused.
  select * into v from naturecare_private.supervisor_vouchers where id = p_id;
  if v.id is not null then
    if v.supervisor_auth_id <> me or v.member_id <> p_member or v.amount <> p_amount or v.valid_days <> p_days
      or v.code is distinct from v_code or v.message is distinct from note then
      raise exception 'رقم العملية مستعمل لقسيمة أخرى'; end if;
    return naturecare_private.supervisor_voucher_receipt_json(v);
  end if;
  if v_code is not null and exists (select 1 from naturecare_private.supervisor_vouchers x where x.supervisor_auth_id = me and x.code = v_code) then
    raise exception 'استعملتِ هذا الكود في قسيمة سابقة'; end if;
  bal := naturecare_private.ledger_balance(me);
  if p_amount > bal then raise exception 'القسيمة أكبر من رصيدك المتاح'; end if;
  perform naturecare_private.ledger_add(me, 'supervisor', 'supervisor_voucher_hold', -p_amount, null, p_id,
    'حجز قسيمة لـ ' || m.name || coalesce(' — ' || note, ''), me, 'svoucher:' || p_id || ':hold');
  insert into naturecare_private.supervisor_vouchers(id, supervisor_auth_id, team_id, member_id, member_auth_id, member_name,
    amount, remaining, valid_days, code, message, balance_before, balance_after, created_at, expires_at)
  values (p_id, me, m.team_id, m.id, m.auth_user_id, m.name, p_amount, p_amount, p_days, v_code, note, bal,
    naturecare_private.ledger_balance(me), clock_timestamp(), clock_timestamp() + make_interval(days => p_days))
  returning * into v;
  insert into naturecare_private.supervisor_voucher_events(voucher_id, kind, amount, dedupe_key)
  values (v.id, 'sent', v.amount, 'svoucher:' || v.id || ':sent');
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
  values (m.id, 'system', 'قسيمة من مشرفتكِ', left(to_char(p_amount, 'FM999999990.00') || ' ل.س لطلبكِ من رصيدكِ أو لطلب زبونتكِ، صالحة '
    || p_days || ' يوماً، دون عروض المنتجات' || coalesce(' — ' || note, ''), 600));
  return naturecare_private.supervisor_voucher_receipt_json(v);
end $$;

-- After a lost answer the app asks for the receipt of its operation id: null when it never reached the server.
create function public.supervisor_voucher_receipt(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.supervisor_voucher_receipt_json(v) from naturecare_private.supervisor_vouchers v
  where v.id = p_id and v.supervisor_auth_id = public.current_business_auth_id()
$$;

-- Her log: value, count, highest and latest, then each voucher with its beneficiary, state, message and receipt.
create function public.supervisor_voucher_log(p_team uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select v.* from naturecare_private.supervisor_vouchers v
    where v.supervisor_auth_id = public.current_business_auth_id() and (p_team is null or v.team_id = p_team)
  )
  select jsonb_build_object(
    'value', coalesce((select sum(amount) from mine), 0), 'count', (select count(*) from mine),
    'highest', (select max(amount) from mine), 'latest', (select max(created_at) from mine),
    'active', coalesce((select sum(remaining) from mine where released_at is null and expires_at > clock_timestamp()), 0),
    'rows', coalesce((select jsonb_agg(naturecare_private.supervisor_voucher_receipt_json(x) order by x.created_at desc, x.id)
      from (select * from mine order by created_at desc, id limit 100) x), '[]'::jsonb))
$$;

-- The marketer's own vouchers from her supervisor, apart from her Plus prize vouchers.
create function public.marketer_supervisor_vouchers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(naturecare_private.supervisor_voucher_public(v) order by v.created_at desc, v.id), '[]'::jsonb)
  from naturecare_private.supervisor_vouchers v where v.member_id = naturecare_private.member_id()
$$;

revoke all on function naturecare_private.supervisor_voucher_state(naturecare_private.supervisor_vouchers),
  naturecare_private.supervisor_voucher_public(naturecare_private.supervisor_vouchers),
  naturecare_private.supervisor_voucher_receipt_json(naturecare_private.supervisor_vouchers) from public, anon, authenticated;
revoke all on function public.supervisor_voucher_send(uuid, uuid, numeric, integer, text, text), public.supervisor_voucher_receipt(uuid),
  public.supervisor_voucher_log(uuid), public.marketer_supervisor_vouchers() from public, anon;
grant execute on function public.supervisor_voucher_send(uuid, uuid, numeric, integer, text, text), public.supervisor_voucher_receipt(uuid),
  public.supervisor_voucher_log(uuid), public.marketer_supervisor_vouchers() to authenticated;

-- The order packet carries one opaque marker {"supervisor_voucher": id}, next to the Plus marker {"reward_voucher": id}.
-- Both stay inside the signed, idempotent item list; each layer strips its own marker before pricing the products.
create function naturecare_private.svoucher_selection(p jsonb) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'array' then return null; end if;
  if (select count(*) from jsonb_array_elements(p) e where jsonb_typeof(e) = 'object' and e ? 'supervisor_voucher') > 1 then
    raise exception 'قسيمة مشرفة واحدة لكل طلب'; end if;
  if exists (select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) = 'object' and e ? 'supervisor_voucher'
    and ((select count(*) from jsonb_object_keys(e)) <> 1 or nullif(e ->> 'supervisor_voucher', '') is null)) then
    raise exception 'مرجع قسيمة غير صالح'; end if;
  return (select (e ->> 'supervisor_voucher')::uuid from jsonb_array_elements(p) e
    where jsonb_typeof(e) = 'object' and e ? 'supervisor_voucher');
end $$;

create function naturecare_private.svoucher_strip(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'array' then coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(p) with ordinality x(e, n)
    where not (jsonb_typeof(e) = 'object' and e ? 'supervisor_voucher')), '[]'::jsonb) else p end
$$;

-- The whole remaining value comes off the paid products (never the delivery), spread over the lines by value with
-- cumulative rounding so it reconciles to the cent: that per-line split is also what a return gives back.
create function naturecare_private.svoucher_apply(q jsonb, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v naturecare_private.supervisor_vouchers; basis numeric; d numeric; cum numeric := 0; given numeric := 0; part numeric;
  item record; lines jsonb := '[]'::jsonb;
begin
  if p_id is null then return q; end if;
  select * into v from naturecare_private.supervisor_vouchers where id = p_id and member_id = naturecare_private.member_id();
  if v.id is null then raise exception 'القسيمة لا تتبع حسابك'; end if;
  if v.released_at is not null or v.expires_at <= clock_timestamp() then raise exception 'انتهت صلاحية قسيمة المشرفة'; end if;
  if v.remaining <= 0 then raise exception 'قسيمة المشرفة مستعملة في طلب آخر'; end if;
  if jsonb_typeof(q -> 'reward_voucher') = 'object' then raise exception 'قسيمة المشرفة لا تجتمع مع قسيمة جائزة في الطلب نفسه'; end if;
  if coalesce((q ->> 'discount')::numeric, 0) > 0 or coalesce((q ->> 'delivery_discount')::numeric, 0) > 0
    or exists (select 1 from jsonb_array_elements(q -> 'items') e where jsonb_typeof(e -> 'offer') = 'object') then
    raise exception 'لا يمكن استخدام قسيمة المشرفة في طلب يحتوي على عروض منتجات؛ تبقى القسيمة متاحة لطلب دون عروض'; end if;
  select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric) filter (where (e ->> 'unit_price')::numeric > 0), 0)
    into basis from jsonb_array_elements(q -> 'items') e;
  if basis <= 0 then raise exception 'أضيفي منتجات مدفوعة لاستخدام القسيمة'; end if;
  -- Pending the owner's decision on a voucher larger than the products: refused, with no financial effect.
  if v.remaining > basis then
    raise exception 'قيمة القسيمة % أكبر من منتجات الطلب %؛ أضيفي منتجات بالفرق أو استخدميها في طلب أكبر', v.remaining, basis; end if;
  d := v.remaining;
  for item in select e, n from jsonb_array_elements(q -> 'items') with ordinality x(e, n) loop
    part := 0;
    if (item.e ->> 'unit_price')::numeric > 0 then
      cum := cum + (item.e ->> 'unit_price')::numeric * (item.e ->> 'qty')::numeric;
      part := round(d * cum / basis, 2) - given; given := given + part;
    end if;
    lines := lines || jsonb_build_array(item.e || jsonb_build_object('reward_discount', part));
  end loop;
  return q || jsonb_build_object('items', lines, 'discount', d, 'delivery_discount', 0, 'total', (q ->> 'total')::numeric - d,
    'reward_voucher', jsonb_build_object('id', v.id, 'source', 'supervisor', 'kind', 'supervisor', 'title', 'قسيمة من مشرفتكِ',
      'value', v.amount, 'basis', basis, 'discount', d, 'delivery_discount', 0, 'funded_by', 'supervisor',
      'supervisor', naturecare_private.person_name(v.supervisor_auth_id), 'message', v.message, 'code', v.code,
      'expires_at', v.expires_at, 'terms', jsonb_build_object('version', 1, 'product_offers', 'forbidden',
        'combination', 'exclusive', 'larger_than_products', 'refused', 'cancel', 'back_to_voucher',
        'return', 'to_voucher_while_valid_else_supervisor')));
end $$;

-- After the Plus layer and the final fee; the voucher is applied once whatever path prices the order.
alter function naturecare_private.quote_order(uuid, uuid, uuid, jsonb) rename to quote_order_before_svoucher;
create function naturecare_private.quote_order(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.svoucher_apply(naturecare_private.quote_order_before_svoucher(p_member, p_province, p_area,
    naturecare_private.svoucher_strip(p_items)), naturecare_private.svoucher_selection(p_items))
$$;
alter function naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb) rename to quote_order_v2_before_svoucher;
create function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.svoucher_apply(naturecare_private.quote_order_v2_before_svoucher(p_member, p_province, p_area,
    naturecare_private.svoucher_strip(p_items), p_options), naturecare_private.svoucher_selection(p_items))
$$;
alter function naturecare_private.personal_quote(uuid, uuid, jsonb) rename to personal_quote_before_svoucher;
create function naturecare_private.personal_quote(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.svoucher_apply(naturecare_private.personal_quote_before_svoucher(p_team, p_area,
    naturecare_private.svoucher_strip(p_items)), naturecare_private.svoucher_selection(p_items))
$$;

-- Submitting: the four submit paths already call reward_lock before pricing and reward_commit once the order exists.
-- Both now also serve the supervisor's voucher; the Plus bodies stay exactly as they were.
alter table naturecare_private.reward_order_lines alter column voucher_id drop not null;
alter table naturecare_private.reward_order_lines add column supervisor_voucher_id uuid references naturecare_private.supervisor_vouchers(id);
alter table naturecare_private.reward_order_lines add constraint reward_order_line_source check (num_nonnulls(voucher_id, supervisor_voucher_id) = 1);
create index reward_order_lines_supervisor_voucher on naturecare_private.reward_order_lines(supervisor_voucher_id) where supervisor_voucher_id is not null;

-- In the submit transaction, after reward_lock took the voucher row: the whole remaining value goes onto this order,
-- its receipt is fixed on the order (guarded like a Plus receipt) and each line keeps its part for returns.
create function naturecare_private.svoucher_commit(p_order uuid, q jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb := q -> 'reward_voucher'; v naturecare_private.supervisor_vouchers; d numeric := (r ->> 'discount')::numeric;
  ln jsonb; it uuid;
begin
  select * into v from naturecare_private.supervisor_vouchers where id = (r ->> 'id')::uuid for update;
  if v.id is null or v.member_id is distinct from naturecare_private.member_id() or v.released_at is not null
    or v.expires_at <= clock_timestamp() or v.remaining <> d then
    raise exception 'القسيمة لم تعد متاحة؛ أعيدي مراجعة الطلب'; end if;
  update naturecare_private.supervisor_vouchers set remaining = remaining - d where id = v.id;
  perform set_config('naturecare.reward_commit', p_order::text, true);
  update public.orders set reward_voucher = r, offer = r || jsonb_build_object('free_delivery', false) where id = p_order;
  perform set_config('naturecare.reward_commit', '', true);
  update naturecare_private.personal_orders set reward_voucher = r where order_id = p_order;
  for ln in select e from jsonb_array_elements(q -> 'items') e loop
    select i.id into strict it from public.order_items i where i.order_id = p_order and i.product_id = (ln ->> 'product_id')::uuid
      and i.unit_price = (ln ->> 'unit_price')::numeric and i.qty = (ln ->> 'qty')::integer;
    insert into naturecare_private.reward_order_lines(item_id, supervisor_voucher_id, discount, qty)
    values (it, v.id, coalesce((ln ->> 'reward_discount')::numeric, 0), (ln ->> 'qty')::integer);
  end loop;
  insert into naturecare_private.supervisor_voucher_events(voucher_id, kind, amount, order_id, dedupe_key)
  values (v.id, 'used', d, p_order, 'svoucher:' || v.id || ':use:' || p_order);
  insert into public.order_events(order_id, status, note)
  select id, status, 'قسيمة من المشرفة · خصم منتجات ' || d || ' ممول من رصيدها' from public.orders where id = p_order;
end $$;

alter function naturecare_private.reward_lock(jsonb) rename to reward_lock_before_svoucher;
create function naturecare_private.reward_lock(p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid := naturecare_private.svoucher_selection(p_items);
begin
  perform naturecare_private.reward_lock_before_svoucher(p_items);
  if s is not null then perform 1 from naturecare_private.supervisor_vouchers where id = s for update; end if;
end $$;
alter function naturecare_private.reward_commit(uuid, jsonb) rename to reward_commit_before_svoucher;
create function naturecare_private.reward_commit(p_order uuid, q jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if q -> 'reward_voucher' ->> 'source' = 'supervisor' then perform naturecare_private.svoucher_commit(p_order, q); return; end if;
  perform naturecare_private.reward_commit_before_svoucher(p_order, q);
end $$;

-- What comes back from an order: to the voucher while it is valid, to the supervisor's balance once it has ended.
-- Each credit is recorded once under its key, so a replayed return or cancellation never pays twice. The voucher row
-- is locked before the supervisor's balance, as in the release below.
create function naturecare_private.svoucher_credit(p_voucher uuid, p_amount numeric, p_kind text, p_order uuid, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare v naturecare_private.supervisor_vouchers; v_amount numeric := round(coalesce(p_amount, 0), 2); n integer;
begin
  if p_voucher is null or v_amount <= 0 then return; end if;
  select * into v from naturecare_private.supervisor_vouchers where id = p_voucher for update;
  if v.released_at is null and v.expires_at > clock_timestamp() then
    insert into naturecare_private.supervisor_voucher_events(voucher_id, kind, amount, order_id, dedupe_key)
    values (v.id, p_kind, v_amount, p_order, p_key) on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count;
    if n = 0 then return; end if;
    update naturecare_private.supervisor_vouchers set remaining = least(amount, remaining + v_amount) where id = v.id;
  else
    insert into naturecare_private.supervisor_voucher_events(voucher_id, kind, amount, order_id, dedupe_key)
    values (v.id, 'returned_after_end', v_amount, p_order, p_key) on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count;
    if n = 0 then return; end if;
    perform naturecare_private.ledger_add(v.supervisor_auth_id, 'supervisor', 'supervisor_voucher_release', v_amount, p_order, v.id,
      'عادت حصة مرتجع من قسيمة ' || v.member_name || ' بعد انتهائها', null, p_key);
  end if;
end $$;

-- A returned piece gives back its part of its line's discount, on the same cursor as the customer's net refund
-- (reward_return_net: returned pieces plus completed exchanges).
create function naturecare_private.svoucher_item_return() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.reward_order_lines; ex integer; share numeric;
begin
  if new.wallet_returned_qty <= old.wallet_returned_qty then return null; end if;
  select * into r from naturecare_private.reward_order_lines where item_id = new.id and supervisor_voucher_id is not null;
  if r.item_id is null or r.discount = 0 then return null; end if;
  select coalesce(sum(e.qty), 0)::integer into ex from naturecare_private.exchanges e
  where e.item_id = new.id and e.parent_id is null and e.status in ('completed', 'closed');
  share := round(r.discount * least(new.wallet_returned_qty + ex, r.qty) / r.qty, 2)
    - round(r.discount * least(old.wallet_returned_qty + ex, r.qty) / r.qty, 2);
  perform naturecare_private.svoucher_credit(r.supervisor_voucher_id, share, 'returned', new.order_id,
    'svoucher:return:' || new.id || ':' || new.wallet_returned_qty);
  return null;
end $$;
create trigger svoucher_item_return after update of wallet_returned_qty on public.order_items
  for each row execute function naturecare_private.svoucher_item_return();

-- Cancelled before delivery: the whole discount goes back. A full return through return_order (no per-piece count)
-- gives back what its pieces had not given back yet; order_return_submit's full return already did it piece by piece.
create function naturecare_private.svoucher_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; ex integer;
begin
  if new.reward_voucher ->> 'source' is distinct from 'supervisor' then return null; end if;
  if new.status = 'cancelled' and old.status not in ('delivered', 'returned', 'cancelled') then
    perform naturecare_private.svoucher_credit((new.reward_voucher ->> 'id')::uuid, (new.reward_voucher ->> 'discount')::numeric,
      'cancelled', new.id, 'svoucher:cancel:' || new.id);
  elsif new.status = 'returned' and old.status = 'delivered' then
    for r in select l.item_id, l.supervisor_voucher_id, l.discount, l.qty, i.wallet_returned_qty
      from naturecare_private.reward_order_lines l join public.order_items i on i.id = l.item_id
      where i.order_id = new.id and l.supervisor_voucher_id is not null and l.discount > 0 loop
      select coalesce(sum(e.qty), 0)::integer into ex from naturecare_private.exchanges e
      where e.item_id = r.item_id and e.parent_id is null and e.status in ('completed', 'closed');
      perform naturecare_private.svoucher_credit(r.supervisor_voucher_id,
        r.discount - round(r.discount * least(r.wallet_returned_qty + ex, r.qty) / r.qty, 2), 'returned', new.id,
        'svoucher:return-all:' || r.item_id);
    end loop;
  end if;
  return null;
end $$;
create trigger svoucher_order_status after update of status on public.orders
  for each row execute function naturecare_private.svoucher_order_status();

-- When a voucher ends, what is left goes back to the supervisor's balance, once. An order still open keeps its
-- discount; what it gives back later goes straight to her balance (svoucher_credit). The voucher row is locked
-- before her balance, as in svoucher_credit, and a row another transaction holds is left for the next run.
create function naturecare_private.supervisor_vouchers_release(p_supervisor uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v naturecare_private.supervisor_vouchers; n integer := 0;
begin
  for v in select * from naturecare_private.supervisor_vouchers
    where released_at is null and expires_at <= clock_timestamp() and (p_supervisor is null or supervisor_auth_id = p_supervisor)
    order by expires_at, id for update skip locked loop
    perform naturecare_private.ledger_add(v.supervisor_auth_id, 'supervisor', 'supervisor_voucher_release', v.remaining, null, v.id,
      'تحرير غير المستعمل من قسيمة ' || v.member_name, null, 'svoucher:' || v.id || ':release');
    update naturecare_private.supervisor_vouchers set released_at = clock_timestamp(), released_amount = v.remaining, remaining = 0
    where id = v.id;
    insert into naturecare_private.supervisor_voucher_events(voucher_id, kind, amount, dedupe_key)
    values (v.id, 'released', v.remaining, 'svoucher:' || v.id || ':released') on conflict (dedupe_key) do nothing;
    if v.remaining > 0 then
      perform naturecare_private.leader_notify(v.supervisor_auth_id, 'voucher_released', 'عادت قيمة قسيمة إلى رصيدكِ',
        to_char(v.remaining, 'FM999999990.00') || ' ل.س غير مستعملة من قسيمة ' || v.member_name || ' بعد انتهاء صلاحيتها.',
        v.team_id, v.id, null, 'svoucher:' || v.id || ':released');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.supervisor_vouchers_tick() returns integer
language sql security definer set search_path = '' as $$ select naturecare_private.supervisor_vouchers_release() $$;

-- Every hour. An ended voucher cannot be used meanwhile: the quote, the submit and every credit check its end time.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('naturecare-supervisor-vouchers', '7 * * * *', 'select public.supervisor_vouchers_tick()');
  end if;
exception when others then raise notice 'pg_cron unavailable: ended vouchers wait for the next tick and cannot be used meanwhile';
end $$;

revoke all on function naturecare_private.svoucher_selection(jsonb), naturecare_private.svoucher_strip(jsonb),
  naturecare_private.svoucher_apply(jsonb, uuid), naturecare_private.svoucher_commit(uuid, jsonb),
  naturecare_private.svoucher_credit(uuid, numeric, text, uuid, text), naturecare_private.svoucher_item_return(),
  naturecare_private.svoucher_order_status(), naturecare_private.supervisor_vouchers_release(uuid),
  naturecare_private.quote_order_before_svoucher(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_order_v2_before_svoucher(uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.personal_quote_before_svoucher(uuid, uuid, jsonb),
  naturecare_private.quote_order(uuid, uuid, uuid, jsonb), naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.personal_quote(uuid, uuid, jsonb),
  naturecare_private.reward_lock(jsonb), naturecare_private.reward_lock_before_svoucher(jsonb),
  naturecare_private.reward_commit(uuid, jsonb), naturecare_private.reward_commit_before_svoucher(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.supervisor_vouchers_tick() from public, anon, authenticated;
grant execute on function public.supervisor_vouchers_tick() to service_role;

-- 7. The company's profitability. The supervisor paid her voucher from her own balance, so the company's revenue and
-- discount leave it out: the order's discount here is only what the company or a Plus prize funded. Everything else is
-- the view of 20261211030000 as it stands (kept under its later name, profitability_invoice_lines).
create or replace view naturecare_private.profitability_invoice_lines as
with original as (
 select o.id order_id,o.order_no,o.created_at,o.delivered_at,o.status,o.status_at,o.province_id,o.area_id,o.captain_id,
  coalesce(o.fulfillment_warehouse_id,o.ship_warehouse) warehouse_id,o.order_source,coalesce(o.fulfillment_type,'delivery') fulfillment_type,
  (coalesce(w.discount,o.discount)-coalesce((select sum(d.discount) from naturecare_private.reward_order_lines d join public.order_items j on j.id=d.item_id
    where j.order_id=o.id and d.supervisor_voucher_id is not null),0))::numeric(12,2) discount,coalesce(w.delivery_discount,o.delivery_discount) delivery_discount,
  rv.discount voucher_discount,rv.qty voucher_qty,
  case when w.order_id is not null then jsonb_build_object('id','personal-'||o.id,'title','عروض شراء من الرصيد','applied',w.offer) else o.offer end order_offer,i.id item_id,i.product_id,p.category_id,
  coalesce(pl.product_name,s.product_name,p.name) product_name,i.qty original_qty,
  case when o.status='returned' then i.qty else i.wallet_returned_qty end returned_qty,i.unit_price,i.offer,
  coalesce(pl.admin_price,s.admin_price,least(c.capital,i.unit_price)) admin_price,coalesce(pl.cost,c.cost) unit_cost,(pl.item_id is not null or c.item_id is not null) has_cost,(pl.item_id is not null or s.item_id is not null) has_price,
  case when pl.item_id is not null then coalesce((select sum((x->>'amount')::numeric) from jsonb_array_elements(pl.shares) x where x->>'role' in ('manager','deputy')),0) else coalesce(s.manager_share,0)+coalesce(s.deputy_share,0) end leadership_unit,
  coalesce(s.team_id,w.team_id) team_id,s.membership_id,s.supervisor_auth_id,s.manager_auth_id,s.deputy_auth_id,
  greatest(i.unit_price*i.qty,0) basis,
  case when w.order_id is not null then
    coalesce((select sum((x->>'discount')::numeric) from jsonb_array_elements(coalesce(w.offer,'[]'::jsonb)) x where x->>'scope'='product' and x->>'product_id'=i.product_id::text),0)
    +coalesce((select sum((x->>'discount')::numeric) from jsonb_array_elements(coalesce(w.offer,'[]'::jsonb)) x where x->>'scope'='order'),0)*i.unit_price*i.qty/nullif(o.items_total,0)
   when coalesce(i.offer->>'role','')='basket' and i.offer->>'id'=o.offer->>'id' then coalesce((i.offer->>'regular_admin_price')::numeric,s.admin_price,c.capital)*i.qty
   when i.offer is null or i.offer='{}'::jsonb then coalesce(s.admin_price,c.capital,i.unit_price)*i.qty else 0 end discount_basis,
  coalesce((select sum(x.qty) from naturecare_private.order_return_items x join naturecare_private.order_returns r on r.id=x.return_id where x.item_id=i.id and r.restock),0)
   +coalesce((select sum(x.qty) from naturecare_private.personal_return_items x join naturecare_private.personal_returns r on r.id=x.return_id where x.item_id=i.id and r.restock),0) restocked_qty
 from public.orders o join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id
 left join public.order_price_snapshots s on s.item_id=i.id left join public.order_item_capital c on c.item_id=i.id
 left join naturecare_private.reward_order_lines rv on rv.item_id=i.id and rv.supervisor_voucher_id is null
 left join naturecare_private.personal_orders w on w.order_id=o.id left join naturecare_private.personal_order_lines pl on pl.item_id=i.id
 where o.status in ('delivered','returned') and o.delivered_at is not null
), weights as (
 select x.*,sum(discount_basis) over(partition by order_id) discount_denominator,
  sum(discount_basis) over(partition by order_id order by item_id rows unbounded preceding) discount_running,
  sum(basis) over(partition by order_id) denominator,
  sum(basis) over(partition by order_id order by item_id rows unbounded preceding) running,
  row_number() over(partition by order_id order by item_id) ordinal
 from original x
), amounts as (
 select x.*,
  case when voucher_qty is not null then voucher_discount when discount_denominator>0 then round(discount*discount_running/discount_denominator,2)-round(discount*(discount_running-discount_basis)/discount_denominator,2) when denominator>0 then round(discount*running/denominator,2)-round(discount*(running-basis)/denominator,2) when ordinal=1 then discount else 0 end line_order_discount,
  case when denominator>0 then round(delivery_discount*running/denominator,2)-round(delivery_discount*(running-basis)/denominator,2) when ordinal=1 then delivery_discount else 0 end delivery_support
 from weights x
), retained as (
 select a.*,case when voucher_qty is not null then
   line_order_discount-round(line_order_discount*least(returned_qty,voucher_qty)/voucher_qty,2)
  else round(line_order_discount*(original_qty-returned_qty)/original_qty,2) end retained_discount
 from amounts a
)
select a.*,original_qty-returned_qty qty,
 retained_discount order_discount,
 admin_price*(original_qty-returned_qty)-retained_discount revenue,
 unit_cost*(original_qty-returned_qty) cost,
 unit_cost*greatest(returned_qty-restocked_qty,0) unrecovered_cost,
 leadership_unit*(original_qty-returned_qty) leadership,
 case when coalesce(offer->>'role','')='free' then original_qty-returned_qty else 0 end free_qty,
 case when coalesce(offer->>'role','')='free' then 0 else greatest(coalesce((offer->>'regular_admin_price')::numeric,admin_price)-admin_price,0)*(original_qty-returned_qty) end line_discount
from retained a;
revoke all on naturecare_private.profitability_invoice_lines from public, anon, authenticated;

-- 8. The order in the console. The offer layer (20261207150000) charges the whole order discount to the company's net;
-- a supervisor's voucher is her money, reserved from her balance at send: it comes back to the company's net and shows
-- apart, with who paid it. The cash the company receives (total, company_amount) stays as the customer paid it.
alter function public.admin_order_details(uuid) rename to admin_order_details_before_svoucher;
alter function public.admin_order_details_before_svoucher(uuid) set schema naturecare_private;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.admin_order_details_before_svoucher(p_order); v jsonb; d numeric; left_offer numeric;
begin
  if r is null then return r; end if;
  select o.reward_voucher into v from public.orders o where o.id = p_order;
  if coalesce(v ->> 'source', '') <> 'supervisor' then return r; end if;
  d := coalesce((v ->> 'discount')::numeric, 0);
  r := r || jsonb_build_object('supervisor_voucher', jsonb_build_object('id', v ->> 'id', 'discount', d, 'funded_by', 'supervisor',
    'supervisor', v ->> 'supervisor', 'message', v ->> 'message', 'code', v ->> 'code'));
  if r ? 'breakdown' and (r -> 'breakdown') ? 'offer_discount' then
    left_offer := greatest(coalesce((r -> 'breakdown' ->> 'offer_discount')::numeric, 0) - d, 0);
    r := r || jsonb_build_object('breakdown', (r -> 'breakdown') || jsonb_build_object('offer_discount', left_offer,
      'company_net', coalesce((r -> 'breakdown' ->> 'company_net')::numeric, 0) + d));
  end if;
  -- Product offers never travel with this voucher (svoucher_apply): what the offer layer showed was the voucher itself.
  if coalesce((r -> 'offer' ->> 'delivery_discount')::numeric, 0) = 0
     and coalesce((r -> 'offer' ->> 'discount')::numeric, 0) <= d then r := r - 'offer'; end if;
  return r;
end $$;
revoke all on function naturecare_private.admin_order_details_before_svoucher(uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_order_details(uuid) from public, anon;
grant execute on function public.admin_order_details(uuid) to authenticated;
