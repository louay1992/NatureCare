-- «مشرفة NatureCare», the cash reward (owner's brief, section 7.1).
-- Builds on 20261129210000_earnings_ledger.sql (earnings_team_reward) and the supervisor's teams (20261214000100).
--
-- The supervisor rewards a marketer of her own team from her available balance, in one operation:
-- * a fixed receipt kept under the operation id the app made before sending, readable again after a lost answer;
-- * the same id with different data is refused, never applied a second time;
-- * the duplicate and the available balance are checked again after her balance lock;
-- * an optional message of at most 150 characters, and the fixed reason «مكافأة من مشرفتكِ» on the marketer's side;
-- * her balance before and after on the receipt, and a notice to the marketer.

create table naturecare_private.team_reward_receipts (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  member_id uuid not null references public.marketer_memberships(id),
  member_auth_id uuid not null references auth.users(id),
  member_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  message text check (message is null or char_length(message) between 1 and 150),
  balance_before numeric(14, 2) not null,
  balance_after numeric(14, 2) not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.team_reward_receipts enable row level security;
create index team_reward_receipts_supervisor on naturecare_private.team_reward_receipts(supervisor_auth_id, created_at desc);
create index team_reward_receipts_member on naturecare_private.team_reward_receipts(member_id, created_at desc);

create function naturecare_private.team_reward_json(r naturecare_private.team_reward_receipts) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'member_id', r.member_id, 'name', r.member_name, 'team_id', r.team_id,
    'amount', r.amount, 'message', r.message, 'reason', 'مكافأة من مشرفتكِ',
    'before', r.balance_before, 'after', r.balance_after, 'at', r.created_at)
$$;

-- Her own approved marketer, on an active team she supervises.
create function naturecare_private.reward_member(p_supervisor uuid, p_member uuid) returns public.marketer_memberships
language sql stable security definer set search_path = '' as $$
  select mm.* from public.marketer_memberships mm join public.sales_teams t on t.id = mm.team_id
  where mm.id = p_member and mm.status = 'approved' and t.active and t.supervisor_auth_id = p_supervisor
$$;

create or replace function public.earnings_team_reward(p_id uuid, p_member uuid, p_amount numeric, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); m public.marketer_memberships;
  note text := nullif(btrim(coalesce(p_reason, '')), ''); r naturecare_private.team_reward_receipts; bal numeric;
begin
  if p_id is null or p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتبي مبلغاً صحيحاً'; end if;
  if char_length(note) > 150 then raise exception 'الرسالة 150 حرفاً على الأكثر'; end if;
  m := naturecare_private.reward_member(me, p_member);
  if me is null or m.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  -- After the lock: the same operation again answers with its receipt; another reward under that id is refused.
  select * into r from naturecare_private.team_reward_receipts where id = p_id;
  if r.id is not null then
    if r.supervisor_auth_id <> me or r.member_id <> p_member or r.amount <> p_amount or r.message is distinct from note then
      raise exception 'رقم العملية مستعمل لمكافأة أخرى'; end if;
    return naturecare_private.team_reward_json(r);
  end if;
  if exists (select 1 from naturecare_private.ledger_entries where dedupe_key = 'teamreward:' || p_id || ':out') then
    raise exception 'رقم العملية مستعمل لمكافأة أخرى'; end if;
  bal := naturecare_private.ledger_balance(me);
  if p_amount > bal then raise exception 'المكافأة أكبر من رصيدك المتاح'; end if;
  perform naturecare_private.ledger_add(me, 'supervisor', 'team_reward_out', -p_amount, null, p_id,
    'مكافأة إلى ' || m.name || coalesce(' — ' || note, ''), me, 'teamreward:' || p_id || ':out');
  perform naturecare_private.ledger_add(m.auth_user_id, 'marketer', 'team_reward_in', p_amount, null, p_id,
    'مكافأة من مشرفتكِ', me, 'teamreward:' || p_id || ':in');
  insert into naturecare_private.team_reward_receipts(id, supervisor_auth_id, team_id, member_id, member_auth_id, member_name,
    amount, message, balance_before, balance_after)
  values (p_id, me, m.team_id, m.id, m.auth_user_id, m.name, p_amount, note, bal, naturecare_private.ledger_balance(me))
  returning * into r;
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
  values (m.id, 'system', 'مكافأة من مشرفتكِ', left(to_char(p_amount, 'FM999999990.00') || ' ل.س' || coalesce(' — ' || note, ''), 600));
  return naturecare_private.team_reward_json(r);
end $$;

-- After a lost answer the app asks for the receipt of its operation id: null when it never reached the server.
create function public.supervisor_reward_receipt(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.team_reward_json(r) from naturecare_private.team_reward_receipts r
  where r.id = p_id and r.supervisor_auth_id = public.current_business_auth_id()
$$;

-- Before the slide: her available balance before and after, the marketer's last order and her last rewards to her.
create function public.supervisor_reward_quote(p_member uuid, p_amount numeric) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); m public.marketer_memberships; bal numeric;
begin
  m := naturecare_private.reward_member(me, p_member);
  if me is null or m.id is null then raise exception 'غير مسموح'; end if;
  bal := naturecare_private.ledger_balance(me);
  return jsonb_build_object('member_id', m.id, 'name', m.name, 'available', bal,
    'after', bal - greatest(coalesce(p_amount, 0), 0), 'enough', coalesce(p_amount, 0) <= bal,
    'last_order_at', (select max(o.created_at) from public.orders o where o.membership_id = m.id),
    'recent', coalesce((select jsonb_agg(naturecare_private.team_reward_json(x) order by x.created_at desc)
      from (select * from naturecare_private.team_reward_receipts r where r.member_id = m.id and r.supervisor_auth_id = me
        order by r.created_at desc limit 5) x), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.team_reward_json(naturecare_private.team_reward_receipts),
  naturecare_private.reward_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.supervisor_reward_receipt(uuid), public.supervisor_reward_quote(uuid, numeric) from public, anon;
grant execute on function public.supervisor_reward_receipt(uuid), public.supervisor_reward_quote(uuid, numeric) to authenticated;
