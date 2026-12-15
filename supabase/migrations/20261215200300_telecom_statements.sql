begin;
set local lock_timeout = '5s';

-- A single allow-list for all wallet statements. Only the broker's dedicated
-- permission can expose the full destination. Never copy an entire transfer.
create function naturecare_private.telecom_statement_detail(t naturecare_private.telecom_transfers, p_kind text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'ref', '#' || t.transfer_no, 'phone', '09••••' || right(t.phone,4),
    'service', t.service, 'face', t.amount, 'price', t.price, 'status', t.status,
    'title', case t.service when 'syriatel' then 'شحن رصيد سيريتل' when 'mtn' then 'شحن رصيد MTN'
      when 'syriatel_cash' then 'تعبئة سيريتل كاش' when 'mtn_cash' then 'تعبئة MTN Cash' end,
    'state', case t.status when 'wait' then 'معلّقة' when 'accept' then 'ناجحة'
      when 'reject' then 'مرفوضة' when 'refunded' then 'مستردّة' end,
    'movement', case when p_kind = 'telecom_release' then 'فك الحجز'
      when p_kind = 'telecom_refund' then 'استرداد'
      when t.status in ('accept','refunded') then 'خصم' else 'حجز' end
  )
$$;
revoke all on function naturecare_private.telecom_statement_detail(naturecare_private.telecom_transfers,text)
  from public, anon, authenticated;

create function naturecare_private.telecom_held(p_user uuid)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(t.price),0) from naturecare_private.telecom_transfers t
  where t.user_id = p_user and t.status = 'wait'
$$;
revoke all on function naturecare_private.telecom_held(uuid) from public, anon, authenticated;

-- The latest wallet entries already include each signed movement. Never append
-- another debit on acceptance. Compute the balances from all entries in ledger
-- order, including postings outside the 300-entry mobile snapshot.
alter function naturecare_private.statement_json(uuid) rename to statement_json_before_telecom;
create function naturecare_private.statement_json(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  boundary jsonb;
  result jsonb := naturecare_private.statement_json_before_telecom(p_user);
begin
  result := result || jsonb_build_object('telecom_available', naturecare_private.telecom_available(p_user),
    'telecom_held', naturecare_private.telecom_held(p_user));
  if jsonb_array_length(result->'entries') >= 300 then
    boundary := result->'entries'->-1;
    if exists(select 1 from naturecare_private.ledger_entries e where e.user_id = p_user
      and e.kind in ('telecom_hold','telecom_release','telecom_refund')
      and (e.created_at,e.id) < ((boundary->>'at')::timestamptz,(boundary->>'id')::bigint)) then
      result := result || jsonb_build_object('telecom_cursor',
        jsonb_build_object('at',boundary->>'at','id',boundary->>'id'));
    end if;
  end if;
  if not exists(select 1 from jsonb_array_elements(result->'entries') as e
    where e->>'kind' in ('telecom_hold','telecom_release','telecom_refund')) then return result; end if;
  return result || jsonb_build_object('entries', (
    with running as (
      select e.id,e.ref_id,e.kind,e.amount,sum(e.amount) over (order by e.id) balance_after
      from naturecare_private.ledger_entries e where e.user_id = p_user
    )
    select jsonb_agg(case when t.id is null then x.entry else
      (x.entry - 'reason') || jsonb_build_object('telecom',naturecare_private.telecom_statement_detail(t,l.kind),
        'balance_before',l.balance_after-l.amount,'balance_after',l.balance_after) end order by x.n)
    from jsonb_array_elements(result->'entries') with ordinality x(entry,n)
    left join running l on l.id = (x.entry->>'id')::bigint
      and l.kind in ('telecom_hold','telecom_release','telecom_refund')
    left join naturecare_private.telecom_transfers t on t.id = l.ref_id and t.user_id = p_user
  ));
end $$;
revoke all on function naturecare_private.statement_json(uuid), naturecare_private.statement_json_before_telecom(uuid)
  from public, anon, authenticated;

-- Continue the telecom filter past the existing wallet window, even when the
-- latest 300 entries contain no telecom movements. The cursor uses the wallet's
-- timestamp/id order while balances always use the authoritative posting id.
create function public.earnings_my_telecom_page(p_before_at timestamptz, p_before_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id();
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me)
    or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise sqlstate 'PT403' using message = 'يتطلب حساب فريق المبيعات';
  end if;
  if p_before_at is null or not isfinite(p_before_at) or p_before_id is null or p_before_id <= 0 then
    raise sqlstate 'PT400' using message = 'حدّثي كشف الحركات ثم حاولي مجدداً';
  end if;
  return (
    with running as (
      select e.id,e.created_at,e.ref_id,e.kind,e.amount,sum(e.amount) over (order by e.id) balance_after
      from naturecare_private.ledger_entries e where e.user_id = me
    ), matches as materialized (
      select l.*,naturecare_private.telecom_statement_detail(t,l.kind) telecom
      from running l join naturecare_private.telecom_transfers t on t.id = l.ref_id and t.user_id = me
      where l.kind in ('telecom_hold','telecom_release','telecom_refund')
        and (l.created_at,l.id) < (p_before_at,p_before_id)
      order by l.created_at desc,l.id desc limit 51
    ), page as (
      select * from matches order by created_at desc,id desc limit 50
    )
    select jsonb_build_object('entries',coalesce(jsonb_agg(jsonb_build_object(
        'id',p.id,'kind',p.kind,'amount',p.amount,'at',p.created_at,'telecom',p.telecom,
        'balance_before',p.balance_after-p.amount,'balance_after',p.balance_after
      ) order by p.created_at desc,p.id desc),'[]'::jsonb),
      'telecom_cursor',case when (select count(*) from matches)>50 then
        (select jsonb_build_object('at',created_at,'id',id::text) from page order by created_at,id limit 1) end)
    from page p
  );
end $$;
revoke all on function public.earnings_my_telecom_page(timestamptz,bigint) from public,anon;
grant execute on function public.earnings_my_telecom_page(timestamptz,bigint) to authenticated;

-- Include pending charges in the supervisor's breakdown, without subtracting
-- the held amount from her available balance a second time.
alter function naturecare_private.supervisor_holds(uuid) rename to supervisor_holds_before_telecom;
create function naturecare_private.supervisor_holds(p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select h || jsonb_build_object('telecom', n,'total',(h->>'total')::numeric + n)
  from (select naturecare_private.supervisor_holds_before_telecom(p_me) h, naturecare_private.telecom_held(p_me) n) x
$$;
revoke all on function naturecare_private.supervisor_holds(uuid), naturecare_private.supervisor_holds_before_telecom(uuid)
 from public,anon,authenticated;

-- Filter only after computing historical balances, and before the page limit.
create or replace function public.supervisor_statement_page(p_direction text, p_limit integer default 50, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid;
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  entries jsonb;
  next_before bigint;
begin
  select min(s.me::text)::uuid into me from naturecare_private.supervisor_scope(null) s;
  if p_direction is null or p_direction not in ('all','in','out','telecom') then
    raise exception 'اختاري الكل أو الإضافات أو الخصومات أو خدمات الاتصالات';
  end if;
  with running as (
    select e.*, sum(e.amount) over (order by e.id) balance_after,
      case when e.kind = 'telecom_release' or (e.kind = 'telecom_hold' and t.status in ('wait','reject'))
        then 'reservation' when e.amount > 0 then 'in' else 'out' end direction,
      case when t.id is not null then naturecare_private.telecom_statement_detail(t,e.kind) end telecom
    from naturecare_private.ledger_entries e
    left join naturecare_private.telecom_transfers t on t.id = e.ref_id and t.user_id = me
      and e.kind in ('telecom_hold','telecom_release','telecom_refund')
    where e.user_id = me and (p_before is null or e.id < p_before)
  ), matches as (
    select r.* from running r where p_direction = 'all' or r.direction = p_direction
      or (p_direction = 'telecom' and r.telecom is not null)
    order by r.id desc limit (lim + 1)
  ), page as (
    select * from matches order by id desc limit lim
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'at', p.created_at, 'kind', p.kind, 'role', p.role,
      'section', case when p.telecom is not null then 'telecom' else naturecare_private.statement_section(p.role, p.kind) end, 'direction', p.direction,
      'amount', p.amount, 'balance_before', p.balance_after - p.amount, 'balance_after', p.balance_after,
      'order_id', p.order_id, 'order_no', o.order_no, 'ref_id', p.ref_id,
      'reference', coalesce(p.telecom->>'ref', '#' || o.order_no::text, 'قسيمة إلى ' || v.member_name, 'تحدٍّ: ' || c.title),
      'reason', case when p.telecom is null then p.reason end) ||
      case when p.telecom is not null then jsonb_build_object('telecom',p.telecom) else '{}'::jsonb end order by p.id desc), '[]'::jsonb),
    case when (select count(*) from matches) > lim then min(p.id) end
    into entries, next_before
  from page p left join public.orders o on o.id = p.order_id
    left join naturecare_private.supervisor_vouchers v on v.id = p.ref_id and p.kind like 'supervisor_voucher%'
    left join naturecare_private.team_challenges c on c.id = p.ref_id and p.kind like 'challenge%';
  return jsonb_build_object('balance', naturecare_private.ledger_balance(me), 'held', naturecare_private.supervisor_holds(me),
    'entries', entries, 'next_before', next_before,
    'has_telecom', exists(select 1 from naturecare_private.telecom_transfers t where t.user_id = me),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status,
        'requested_at', w.requested_at, 'decided_at', w.decided_at) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals x where x.user_id = me order by x.requested_at desc limit 20) w), '[]'::jsonb));
end $$;


-- The interactive report and the existing snapshot export use the same RPC.
-- A reservation changes available funds only. On acceptance classify its
-- original posting as the sole expense. A refund remains a separate credit.
create or replace function public.admin_financial_statement(
 p_id uuid, p_person_type text, p_book text default null, p_from date default null, p_to date default null,
 p_flow text default null, p_kind text default null, p_cursor_at timestamptz default null, p_cursor_key text default null,
 p_limit integer default 40
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
 person naturecare_private.financial_people%rowtype;
 start_at timestamptz := naturecare_private.day_start(p_from);
 end_at timestamptz := naturecare_private.day_start(p_to + 1);
 page_size integer := least(greatest(coalesce(p_limit,40),1),100);
 currency_label text := naturecare_private.currency_label();
begin
 if not public.console_can_access('financial-statements',false) then
  raise sqlstate 'PT403' using message = 'يتطلب كشف الحساب صلاحية قراءة سجل الحركات المالية';
 end if;
 if (p_from is not null and not isfinite(p_from)) or (p_to is not null and not isfinite(p_to))
   or p_from > p_to or (p_cursor_at is null) <> (p_cursor_key is null)
   or (p_book is not null and p_book not in ('wallet','investment','custody','incentives','legacy'))
   or (p_flow is not null and p_flow not in ('in','out','event','reservation')) then
  raise sqlstate 'PT400' using message = 'فلاتر كشف الحساب غير صالحة';
 end if;
 select * into person from naturecare_private.financial_people p where p.id = p_id and p.person_type = p_person_type;
 if not found then raise sqlstate 'PT404' using message = 'الحساب المطلوب غير موجود'; end if;

 return (
  with raw as materialized (
   select r.book,r.entry_key,r.at,case when t.id is not null then 'telecom' else r.kind end kind,
     r.source_kind,r.amount,case when t.id is null then r.currency else 'ل.س' end currency,
     r.role,r.order_id,r.ref_id,case when t.id is null then r.reason end reason,r.actor,
     case when t.id is null then r.detail else naturecare_private.telecom_statement_detail(t,r.kind) end detail,
     r.recorded_balance,
     case when r.kind = 'telecom_release' or (r.kind = 'telecom_hold' and t.status in ('wait','reject'))
       then 'reservation' when r.amount > 0 then 'in' when r.amount < 0 then 'out' else 'event' end flow
   from naturecare_private.financial_rows(person.user_id,person.captain_id,person.legacy_id,currency_label) r
   left join naturecare_private.telecom_transfers t on t.id = r.ref_id and t.user_id = person.user_id
     and r.book = 'wallet' and r.kind in ('telecom_hold','telecom_release','telecom_refund')
  ),
  books as (
   select 'wallet'::text as book where person.captain_id is null and person.person_type <> 'legacy'
   union select 'custody' where person.captain_id is not null
   union select 'legacy' where person.legacy_id is not null
   union select r.book from raw r
  ),
  balances as (
   select r.*,coalesce(r.recorded_balance, sum(r.amount) over (
      partition by r.book order by r.at,r.entry_key rows unbounded preceding
    )) as balance_after
   from raw r where p_book is null or r.book = p_book
  ),
  period as (
   select b.* from balances b
   where (start_at is null or b.at >= start_at) and (end_at is null or b.at < end_at)
  ),
  selection as materialized (
   select p.* from period p
   where (p_kind is null or p.kind = p_kind)
     and (p_flow is null or p.flow = p_flow)
     and (p_cursor_at is null or (p.at,p.entry_key) < (p_cursor_at,p_cursor_key))
   order by p.at desc,p.entry_key desc limit page_size + 1
  ),
  page as (
   select * from selection order by at desc,entry_key desc limit page_size
  ),
  summaries as (
   select b.book, coalesce(min(r.currency),currency_label) as currency,
    count(distinct r.currency) > 1 as mixed_labels,
    coalesce(sum(r.amount) filter (where r.at < start_at),0) as opening,
    coalesce(sum(r.amount) filter (where end_at is null or r.at < end_at),0) as closing,
    coalesce(sum(r.amount) filter (where r.flow = 'in' and (start_at is null or r.at >= start_at)
      and (end_at is null or r.at < end_at)),0) as total_in,
    coalesce(-sum(r.amount) filter (where r.flow = 'out' and (start_at is null or r.at >= start_at)
      and (end_at is null or r.at < end_at)),0) as total_out,
    coalesce(sum(r.amount) filter (where r.flow = 'reservation' and (start_at is null or r.at >= start_at)
      and (end_at is null or r.at < end_at)),0) as reservation_delta
   from books b left join raw r on r.book = b.book
   group by b.book
  )
  select jsonb_build_object(
   'person',jsonb_build_object('id',person.id,'person_type',person.person_type,'name',person.name,'role',person.role,'team',person.team),
   'summaries',(select coalesce(jsonb_agg(to_jsonb(s) order by s.book),'[]'::jsonb) from summaries s),
   'kinds',(select coalesce(jsonb_agg(distinct r.kind order by r.kind),'[]'::jsonb)
            from raw r where p_book is null or r.book = p_book),
   'has_more',(select count(*) > page_size from selection),
   'next',(select jsonb_build_object('at',p.at,'key',p.entry_key) from page p order by p.at,p.entry_key limit 1),
   'rows',(select coalesce(jsonb_agg(
    (to_jsonb(p) - 'recorded_balance' - 'actor') || jsonb_build_object(
     'before',p.balance_after-p.amount,'order_no',o.order_no,
     'actor',case when p.actor is not null then naturecare_private.person_name(p.actor) end
    ) order by p.at desc,p.entry_key desc),'[]'::jsonb)
    from page p left join public.orders o on o.id = p.order_id)
  )
 );
end $$;

notify pgrst, 'reload schema';
commit;
