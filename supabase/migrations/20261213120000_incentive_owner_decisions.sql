-- The owner's decisions on the monthly delivery incentives (12 December 2026), after the first preview:
-- * an order returned after delivery is not a delivery: it leaves the delivered count and the ratio.
-- * a captain's cancellation counts at once; the administration can still exclude it with a documented reason.
-- * each captain has his own delivery time, set in the console with the ceiling.
-- * the incentive starts with the month it is switched on in the console, never earlier.
begin;
set local lock_timeout = '5s';

-- Each captain's own delivery time, in hours, with the ceiling it was set with. Without one, the shared default applies.
alter table naturecare_private.captain_incentive_settings
  add column sla_hours integer check (sla_hours is null or sla_hours between 0 and 720);

create function naturecare_private.incentive_sla_default() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.sla_hours from naturecare_private.incentive_config c where c.id), 48)
$$;

create or replace function naturecare_private.incentive_setting_json(s naturecare_private.captain_incentive_settings) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object('id', s.id, 'effective_month', s.effective_month::text,
    'enabled', s.enabled, 'cap_amount', s.cap_amount, 'currency', s.currency, 'table_version', s.table_version, 'note', s.note,
    'sla_hours', coalesce(s.sla_hours, naturecare_private.incentive_sla_default()), 'sla_default', s.sla_hours is null,
    'updated_by', s.updated_by_email, 'updated_at', s.updated_at) end
$$;

create or replace function naturecare_private.incentive_classify(p_captain uuid, p_month date, p_at timestamptz)
returns table(order_id uuid, order_no bigint, class text, reason text, auto_class text, section text, ref_at timestamptz,
  due_at timestamptz, area text, status text, last_status text, last_note text, last_at timestamptz, reviewed boolean,
  objection text)
language sql stable security definer set search_path = '' as $$
with b as (
  select naturecare_private.day_start(p_month) s,
         naturecare_private.day_start((p_month + interval '1 month')::date) e,
         least(p_at, naturecare_private.day_start((p_month + interval '1 month')::date)) t,
         coalesce((naturecare_private.incentive_setting(p_captain, p_month)).sla_hours, naturecare_private.incentive_sla_default()) sla
),
base as (
  select o.id, o.order_no, o.status, o.created_at, o.delivered_at, o.status_at, o.cancelled_by, o.fulfillment, o.area_id,
    o.restored_at, b.s, b.e, b.t, b.sla,
    (o.status = 'delivered' and o.delivered_at >= b.s and o.delivered_at < b.e) as done_in_month,
    (o.status = 'returned' and o.delivered_at >= b.s and o.delivered_at < b.e) as returned_in_month,
    (o.status = 'cancelled' and o.status_at >= b.s and o.status_at < b.e) as cancelled_in_month
  from public.orders o cross join b
  where o.captain_id = p_captain and o.fulfillment_type = 'delivery' and o.order_source is distinct from 'captain_sale'
    and (
      (o.status in ('delivered','returned') and o.delivered_at >= b.s and o.delivered_at < b.e)
      or (o.status = 'cancelled' and o.status_at >= b.s and o.status_at < b.e)
      or (o.created_at < b.t and (
           o.status in ('assigned','in_delivery','no_answer','closed','other')
           or (o.status in ('delivered','returned') and o.delivered_at >= b.t)
           or (o.status = 'cancelled' and o.status_at >= b.t)))
    )
),
facts as (
  select x.*,
    greatest(x.created_at,
      (select max(ev.created_at) from public.order_events ev where ev.order_id = x.id and ev.status = 'assigned' and ev.created_at < x.t),
      (select max(h.decided_at) from naturecare_private.order_handoffs h where h.order_id = x.id and h.to_captain = p_captain
         and h.status = 'accepted' and h.decided_at < x.t),
      (select max(d.answered_at) from naturecare_private.order_decisions d where d.order_id = x.id and d.answered_at < x.t),
      case when x.restored_at < x.t then x.restored_at end) as responsible_since,
    exists (select 1 from naturecare_private.order_decisions d where d.order_id = x.id and d.created_at < x.t
      and (d.status = 'open' or d.answered_at >= x.t)) as waiting_admin,
    (select coalesce(f.deliver_to, f.due_at) from naturecare_private.order_followups f where f.order_id = x.id
      and f.kind = 'postpone' and f.confirmed and f.created_at < x.t and (f.status = 'open' or f.closed_at >= x.t)
      order by f.created_at desc limit 1) as appointment,
    (select min(f.due_at) from naturecare_private.order_followups f where f.order_id = x.id
      and (f.kind = 'call' or (f.kind = 'postpone' and f.confirmed is not true)) and f.created_at < x.t
      and (f.status = 'open' or f.closed_at >= x.t)) as followup_due
  from base x
),
dues as (
  select f.*,
    coalesce(f.appointment, f.responsible_since + make_interval(hours => f.sla)) as anchor,
    least(coalesce(f.appointment, f.responsible_since + make_interval(hours => f.sla)), f.followup_due) as effective_due
  from facts f
),
auto as (
  select d.*,
    case
      when d.fulfillment = 'shipping' then 'needs_review'
      when d.done_in_month then 'delivered'
      when d.returned_in_month then 'excluded'
      when d.cancelled_in_month then case when d.cancelled_by in ('admin','marketer','system') then 'excluded' else 'cancel_counted' end
      when d.waiting_admin then 'excluded'
      when d.appointment is not null and d.appointment > d.t then 'on_time'
      when d.effective_due > d.t then 'on_time'
      when d.effective_due < d.s and not coalesce((d.followup_due >= d.s and d.followup_due < d.t) or (d.anchor >= d.s and d.anchor < d.t), false) then 'needs_review'
      else 'late'
    end as a_class,
    case
      when d.fulfillment = 'shipping' then 'سجل التنفيذ القديم يقول شحن ونوع الطلب توصيل؛ يحتاج تحديداً'
      when d.done_in_month then 'تسليم معتمد خلال الشهر'
      when d.returned_in_month then 'مرتجع بعد التسليم؛ لا يُحتسب تسليماً'
      when d.cancelled_in_month then case d.cancelled_by when 'admin' then 'ألغته الإدارة' when 'marketer' then 'ألغته المسوّقة'
        when 'system' then 'إلغاء من النظام' else 'إلغاء من الكابتن؛ يُحتسب ما لم تستبعده الإدارة بسبب موثّق' end
      when d.waiting_admin then 'بانتظار قرار الإدارة'
      when d.appointment is not null and d.appointment > d.t then 'موعد متفق عليه مع الزبون'
      when d.effective_due > d.t then case when d.followup_due is not null and d.followup_due = d.effective_due then 'متابعة مجدولة'
        else 'ضمن مهلة التوصيل' end
      when d.effective_due < d.s and not coalesce((d.followup_due >= d.s and d.followup_due < d.t) or (d.anchor >= d.s and d.anchor < d.t), false)
        then 'مرحّل من شهر سابق بلا موعد صالح؛ حدّد الخطوة التالية'
      when d.followup_due is not null and d.followup_due = d.effective_due then 'فاتت متابعة مجدولة'
      when d.appointment is not null then 'فات الموعد المتفق عليه'
      else 'تجاوز مهلة التوصيل'
    end as a_reason
  from dues d
)
select a.id, a.order_no,
  coalesce(r.class, a.a_class) as class,
  coalesce(r.reason, a.a_reason) as reason,
  a.a_class as auto_class,
  case
    when coalesce(r.class, a.a_class) = 'late' then 'act'
    when coalesce(r.class, a.a_class) = 'needs_review' and not a.cancelled_in_month and a.fulfillment is distinct from 'shipping'
      and not a.done_in_month then 'act'
    when coalesce(r.class, a.a_class) = 'on_time' and a.effective_due < naturecare_private.day_start(((a.t at time zone 'Asia/Damascus')::date + 1))
      then 'today'
    when coalesce(r.class, a.a_class) = 'needs_review' or (coalesce(r.class, a.a_class) = 'excluded' and a.waiting_admin) then 'waiting'
  end as section,
  case when a.done_in_month or a.returned_in_month then a.delivered_at when a.cancelled_in_month then a.status_at else a.effective_due end as ref_at,
  case when not a.done_in_month and not a.returned_in_month and not a.cancelled_in_month then greatest(a.effective_due, a.appointment) end as due_at,
  (select ar.name from public.delivery_areas ar where ar.id = a.area_id) as area,
  a.status,
  le.status, le.note, le.created_at,
  r.class is not null as reviewed,
  (select ob.status from naturecare_private.captain_incentive_objections ob where ob.captain_id = p_captain and ob.month = p_month
     and ob.order_id = a.id order by ob.created_at desc limit 1) as objection
from auto a
left join naturecare_private.captain_incentive_reviews r on r.captain_id = p_captain and r.month = p_month and r.order_id = a.id
left join lateral (select ev.status, ev.note, ev.created_at from public.order_events ev where ev.order_id = a.id
  order by ev.created_at desc limit 1) le on true
$$;

-- The console sets the delivery time with the ceiling. Left out, it keeps the hours already set for the captain.
drop function public.admin_incentive_set(uuid, boolean, numeric, text, date, text);
create function public.admin_incentive_set(p_captain uuid, p_enabled boolean, p_cap numeric, p_currency text, p_effective_month date,
  p_note text, p_sla_hours integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur date := naturecare_private.incentive_month(now()); prior naturecare_private.captain_incentive_settings; saved naturecare_private.captain_incentive_settings;
  v_cur text := btrim(coalesce(nullif(p_currency, ''), naturecare_private.currency_label())); actor text := auth.jwt()->>'email';
  v_note text := nullif(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), ''); v_sla integer;
begin
  perform naturecare_private.incentives_require(true);
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'الكابتن غير موجود'; end if;
  if p_enabled is null then raise exception 'حدّد تفعيل الحافز'; end if;
  if p_cap is null or p_cap < 0 or p_cap > 9999999999.99 or p_cap <> round(p_cap, 2) then raise exception 'المبلغ غير صالح'; end if;
  if p_enabled and p_cap = 0 then raise exception 'المبلغ الأعلى لحافز الطلب مطلوب للتفعيل'; end if;
  if char_length(v_cur) not between 1 and 12 then raise exception 'العملة غير صالحة'; end if;
  if p_sla_hours is not null and p_sla_hours not between 1 and 720 then
    raise exception 'مهلة التوصيل تكون بين ساعة واحدة و720 ساعة'; end if;
  if p_effective_month is null or extract(day from p_effective_month) <> 1 then raise exception 'تاريخ السريان يكون أول الشهر'; end if;
  if p_effective_month < cur then raise exception 'لا يُعدَّل حافز شهر مضى'; end if;
  -- The incentive starts with the month it is switched on; once on, any change waits for the next month.
  if p_effective_month = cur and coalesce((naturecare_private.incentive_setting(p_captain, cur)).enabled, false) then
    raise exception 'تعديل حافز الكابتن يسري من الشهر التالي';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'الملاحظة طويلة'; end if;
  select * into prior from naturecare_private.captain_incentive_settings where captain_id = p_captain and effective_month = p_effective_month;
  v_sla := coalesce(p_sla_hours, prior.sla_hours, (naturecare_private.incentive_setting(p_captain, p_effective_month - 1)).sla_hours);
  insert into naturecare_private.captain_incentive_settings(captain_id, effective_month, enabled, cap_amount, currency, note, sla_hours,
    updated_by, updated_by_email)
  values (p_captain, p_effective_month, p_enabled, p_cap, v_cur, v_note, v_sla, public.current_business_auth_id(), actor)
  on conflict (captain_id, effective_month) do update set enabled = excluded.enabled, cap_amount = excluded.cap_amount,
    currency = excluded.currency, note = excluded.note, sla_hours = excluded.sla_hours, updated_by = excluded.updated_by,
    updated_by_email = excluded.updated_by_email, updated_at = now()
  returning * into saved;
  insert into naturecare_private.captain_incentive_setting_log(captain_id, effective_month, before_data, after_data, actor_id, actor_email)
  values (p_captain, p_effective_month,
    coalesce(naturecare_private.incentive_setting_json(prior), naturecare_private.incentive_setting_json(naturecare_private.incentive_setting(p_captain, p_effective_month - 1))),
    naturecare_private.incentive_setting_json(saved), public.current_business_auth_id(), actor);
  return public.admin_incentive_settings(p_captain);
end $$;

-- Paying by custody: at the month's end a console order pays the approved incentive by deducting it from the custody
-- the captain owes NatureCare. The payout entry in the incentive ledger and the custody entry are written together.
alter table naturecare_private.captain_incentive_ledger
  add column method text not null default 'cash' check (method in ('cash','custody'));
alter table naturecare_private.custody_entries
  add column incentive_entry_id uuid references naturecare_private.captain_incentive_ledger(id);
create unique index custody_incentive_offset_once on naturecare_private.custody_entries(incentive_entry_id)
  where kind = 'incentive_offset';
do $$declare r record; expr text; begin
  for r in select conname, pg_get_constraintdef(oid) def from pg_constraint
    where conrelid = 'naturecare_private.custody_entries'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' loop
    expr := regexp_replace(r.def, '^CHECK \((.*)\)$', '\1');
    execute format('alter table naturecare_private.custody_entries drop constraint %I', r.conname);
    execute format('alter table naturecare_private.custody_entries add constraint %I check ((%s) or kind = ''incentive_offset'')', r.conname, expr);
  end loop;
end $$;

-- The balance is built from its sources; the incentive deducted from custody is one of them.
create function public.captain_incentive_offsets(p_captain uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  -- SECURITY DEFINER changes current_user, so trust the caller's SQL role, never the function owner.
  select case when public.is_admin() or public.my_captain_id() = p_captain
    or current_setting('role', true) = 'service_role'
    or (session_user in ('postgres','supabase_admin') and current_setting('role', true) = 'none') then
    (select coalesce(sum(l.amount), 0) from naturecare_private.captain_incentive_ledger l
      where l.captain_id = p_captain and l.kind = 'payout' and l.method = 'custody')
  else 0 end
$$;
revoke all on function public.captain_incentive_offsets(uuid) from public, anon;
grant execute on function public.captain_incentive_offsets(uuid) to authenticated, service_role;
do $$
declare original text := pg_get_viewdef('public.captain_balances'::regclass, true); modified text;
begin
  modified := replace(original, ' AS balance', ' - public.captain_incentive_offsets(id) AS balance');
  if modified = original or strpos(modified, 'captain_incentive_offsets(id) AS balance') = 0 then
    raise exception 'captain_balances: expected balance projection missing';
  end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || modified;
end $$;

create function public.admin_incentive_settle(p_id uuid, p_statement uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; prior naturecare_private.captain_incentive_ledger;
  entitled numeric; paid numeric; actor text := auth.jwt()->>'email'; result jsonb;
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 300), '');
begin
  if not naturecare_private.incentives_pay_access() then
    raise sqlstate 'PT403' using message = 'الصرف يحتاج صلاحية الحوافز والتحصيل معاً'; end if;
  if p_id is null then raise exception 'مرجع الصرف مطلوب'; end if;
  select * into st from naturecare_private.captain_incentive_statements where id = p_statement for update;
  if not found then raise exception 'الكشف غير موجود'; end if;
  select * into prior from naturecare_private.captain_incentive_ledger where id = p_id;
  if found then
    if prior.statement_id <> p_statement or prior.kind <> 'payout' or prior.method <> 'custody' then
      raise exception 'مرجع الصرف مستخدم لدفعة أخرى'; end if;
    return naturecare_private.incentive_statement_json(st.id);
  end if;
  if st.status <> 'approved' then raise exception 'يُصرف الحافز بعد اعتماد الكشف'; end if;
  if st.currency <> naturecare_private.currency_label() then
    raise exception 'عملة الحافز (%) تختلف عن عملة العهدة (%)؛ لا يُخصم منها', st.currency, naturecare_private.currency_label(); end if;
  select coalesce(sum(amount) filter (where kind in ('accrual','adjustment')), 0), coalesce(sum(amount) filter (where kind = 'payout'), 0)
    into entitled, paid from naturecare_private.captain_incentive_ledger where statement_id = st.id;
  if entitled - paid <= 0 then raise exception 'صُرف حافز هذا الكشف كاملاً'; end if;
  insert into naturecare_private.captain_incentive_ledger(id, captain_id, month, statement_id, kind, method, amount, currency, dedupe_key,
    reference, paid_on, note, actor_id, actor_email)
  values (p_id, st.captain_id, st.month, st.id, 'payout', 'custody', entitled - paid, st.currency, 'incentive-payout:' || p_id,
    'خصم من العهدة', naturecare_private.today(), v_note, public.current_business_auth_id(), actor);
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, incentive_entry_id, note)
  values (st.captain_id, clock_timestamp(), 'incentive_offset', -(entitled - paid), st.currency, p_id,
    'حافز التوصيل الشهري · كشف #' || st.statement_no);
  result := naturecare_private.incentive_statement_json(st.id);
  perform public.notify('captain', st.captain_id, 'incentive_paid', 'success', 'صُرف حافز التوصيل الشهري',
    'خُصم من عهدتك. افتح «حوافز التوصيل» لتشاهد الكشف', null);
  return result;
end $$;

-- One way to pay: the console's deduction from custody replaces the cash payment record.
drop function public.admin_incentive_pay(uuid, uuid, numeric, date, text, text);

-- The deduction is a custody posting like any other: titled, explained, rebuilt from its source and reconciled.
alter function naturecare_private.custody_title(text) rename to custody_title_before_incentive;
create function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case when p_kind = 'incentive_offset' then 'حافز التوصيل الشهري'
    else naturecare_private.custody_title_before_incentive(p_kind) end
$$;
alter function naturecare_private.rebuild_custody() rename to rebuild_custody_before_incentive;
create function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.rebuild_custody_before_incentive();
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, incentive_entry_id, note, source)
    select l.captain_id, l.created_at, 'incentive_offset', -l.amount, l.currency, l.id,
      'حافز التوصيل الشهري · كشف #' || s.statement_no, 'backfill'
    from naturecare_private.captain_incentive_ledger l
    join naturecare_private.captain_incentive_statements s on s.id = l.statement_id
    where l.kind = 'payout' and l.method = 'custody';
  return (select count(*)::integer from naturecare_private.custody_entries);
end $$;
revoke all on function naturecare_private.custody_title(text), naturecare_private.custody_title_before_incentive(text),
  naturecare_private.rebuild_custody(), naturecare_private.rebuild_custody_before_incentive() from public, anon, authenticated;

create function naturecare_private.incentive_report_patch(fn regprocedure, needle text, repl text)
returns void language plpgsql set search_path = '' as $$
declare src text := pg_get_functiondef(fn); upd text := replace(src, needle, repl);
begin
  if upd = src then raise exception 'missing incentive report anchor: % at %', fn, needle; end if;
  execute upd;
end $$;
do $change$
declare fn regprocedure;
begin
  fn := 'naturecare_private.custody_audit_snapshot()'::regprocedure;
  perform naturecare_private.incentive_report_patch(fn, $$),
expected as materialized($$, $$ union all
 select l.captain_id, 'incentive', l.id::text, l.currency, -l.amount, jsonb_build_object('month', l.month)
 from naturecare_private.captain_incentive_ledger l where l.kind = 'payout' and l.method = 'custody'
),
expected as materialized($$);
  perform naturecare_private.incentive_report_patch(fn, $$when kind='reward_delivery_fee' then 'reward'$$,
    $$when kind='reward_delivery_fee' then 'reward' when kind='incentive_offset' then 'incentive'$$);
  perform naturecare_private.incentive_report_patch(fn, $$when kind='reward_delivery_fee' then reward_claim_id::text$$,
    $$when kind='reward_delivery_fee' then reward_claim_id::text when kind='incentive_offset' then incentive_entry_id::text$$);
  fn := 'public.captain_custody_entry(bigint)'::regprocedure;
  perform naturecare_private.incentive_report_patch(fn, $$elsif result->>'kind'='reward_delivery_fee' then$$,
    $$elsif result->>'kind'='incentive_offset' then
   result := result || jsonb_build_object('why','انخفضت عهدتك بعد صرف حافز التوصيل الشهري خصماً منها، بأمر من الإدارة بعد اعتماد الكشف.');
    elsif result->>'kind'='reward_delivery_fee' then$$);
end $change$;
drop function naturecare_private.incentive_report_patch(regprocedure, text, text);

do $grants$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'naturecare_private' and p.proname like 'incentive%'
  loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'captain_incentive%' or p.proname like 'admin_incentive%')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

notify pgrst, 'reload schema';
commit;
