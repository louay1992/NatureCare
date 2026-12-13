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
