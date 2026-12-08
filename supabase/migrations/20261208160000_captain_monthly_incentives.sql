-- Monthly delivery incentives for captains (owner, 8 December 2026; reference 2.62, «حوافز التوصيل الشهرية»).
--
-- * The administration sets, per captain, the ceiling of the incentive per order (the platinum amount), its currency and
--   the month it applies from. A captain's first ceiling starts with the month he is activated; a later change applies
--   from the next month (preview policy). Every change keeps the old and new values, the actor and the date.
-- * The month is the Damascus calendar month. Each delivery order of the captain is classified once for the month:
--   delivered, counted cancellation, late open order, open on time, excluded with a documented reason, or needs review.
--   Shipping orders (orders.fulfillment_type = 'shipping') are outside every number, list and alert of the incentive.
-- * Ratio = delivered ÷ (delivered + counted cancellations + late open orders), compared before rounding. The final tier
--   (bronze 80%, silver 85%, gold 90%, platinum 95%) pays 40/60/80/100% of the ceiling for every delivered order.
-- * Reaching a first tier or a higher one records one celebration per captain, Damascus month and tier, and one
--   notification. The app claims the celebration, shows it, then acknowledges it, so it shows once across devices.
-- * After the month, the administration prepares a statement, reviews the cases, and approves it. Approval writes one
--   separate incentive entry in the captain's incentive ledger (outside custody and the basic delivery wage). Documented
--   payouts settle it; the statement reads «مدفوع» only when they cover the whole amount.
begin;

-- 1) Configuration, tiers and the month ------------------------------------------------------------------------------
create table naturecare_private.incentive_config (
  id boolean primary key default true check (id),
  -- The delivery time an assigned order has before it counts as late, when no customer appointment says otherwise.
  sla_hours integer not null default 48 check (sla_hours between 0 and 720)
);
insert into naturecare_private.incentive_config default values;
alter table naturecare_private.incentive_config enable row level security;
revoke all on naturecare_private.incentive_config from public, anon, authenticated;

create function naturecare_private.incentive_month(p_at timestamptz) returns date
language sql stable set search_path = '' as $$ select date_trunc('month', p_at at time zone 'Asia/Damascus')::date $$;

create function naturecare_private.incentive_tiers() returns jsonb
language sql immutable set search_path = '' as $$
  select '[{"key":"bronze","name":"البرونزية","rank":1,"min":0.80,"factor":0.40},
           {"key":"silver","name":"الفضية","rank":2,"min":0.85,"factor":0.60},
           {"key":"gold","name":"الذهبية","rank":3,"min":0.90,"factor":0.80},
           {"key":"platinum","name":"البلاتينية","rank":4,"min":0.95,"factor":1.00}]'::jsonb
$$;

create function naturecare_private.incentive_tier(p_ratio numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select t from jsonb_array_elements(naturecare_private.incentive_tiers()) t
  where p_ratio is not null and p_ratio >= (t->>'min')::numeric order by (t->>'rank')::int desc limit 1
$$;

create function naturecare_private.incentive_tier_by_key(p_key text) returns jsonb
language sql immutable set search_path = '' as $$
  select t from jsonb_array_elements(naturecare_private.incentive_tiers()) t where t->>'key' = p_key
$$;

-- The display floors to one decimal, so a ratio just under a threshold never reads as the next tier.
create function naturecare_private.incentive_percent(p_part integer, p_whole integer) returns numeric
language sql immutable set search_path = '' as $$
  select case when coalesce(p_whole, 0) = 0 then null else floor(p_part::numeric * 1000 / p_whole) / 10 end
$$;

-- 2) Per-captain settings ---------------------------------------------------------------------------------------------
create table naturecare_private.captain_incentive_settings (
  id uuid primary key default gen_random_uuid(),
  captain_id uuid not null references public.captains(id) on delete cascade,
  effective_month date not null check (extract(day from effective_month) = 1),
  enabled boolean not null,
  cap_amount numeric(12,2) not null check (cap_amount between 0 and 9999999999.99),
  currency text not null check (char_length(btrim(currency)) between 1 and 12),
  table_version text not null default '2026-12-80-85-90-95',
  note text check (note is null or char_length(note) <= 300),
  updated_by uuid, updated_by_email text,
  updated_at timestamptz not null default now(),
  unique (captain_id, effective_month)
);
create table naturecare_private.captain_incentive_setting_log (
  id bigserial primary key,
  captain_id uuid not null references public.captains(id) on delete cascade,
  effective_month date not null,
  before_data jsonb, after_data jsonb not null,
  actor_id uuid, actor_email text,
  at timestamptz not null default now()
);

-- 3) Reviews, objections, statements, ledger, celebrations -------------------------------------------------------------
create table naturecare_private.captain_incentive_reviews (
  captain_id uuid not null references public.captains(id) on delete cascade,
  month date not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  class text not null check (class in ('delivered','cancel_counted','late','on_time','excluded')),
  reason text not null check (char_length(reason) between 3 and 300),
  actor_id uuid, actor_email text,
  at timestamptz not null default now(),
  primary key (captain_id, month, order_id)
);
create table naturecare_private.captain_incentive_objections (
  id uuid primary key,
  captain_id uuid not null references public.captains(id) on delete cascade,
  month date not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  note text not null check (char_length(note) between 3 and 500),
  status text not null default 'open' check (status in ('open','decided')),
  decision text, decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index captain_incentive_objections_open on naturecare_private.captain_incentive_objections(captain_id, month, order_id)
  where status = 'open';

create table naturecare_private.captain_incentive_statements (
  id uuid primary key default gen_random_uuid(),
  statement_no bigint generated always as identity,
  captain_id uuid not null references public.captains(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  status text not null check (status in ('review','approved')),
  summary jsonb not null,
  orders jsonb not null,
  fingerprint text not null,
  setting_id uuid,
  tier text,
  per_order numeric(12,2) not null default 0,
  amount numeric(14,2) not null default 0,
  currency text not null,
  prepared_by uuid, prepared_at timestamptz not null default now(),
  approved_by uuid, approved_by_email text, approved_at timestamptz,
  unique (captain_id, month),
  check ((status = 'approved') = (approved_at is not null))
);

create table naturecare_private.captain_incentive_ledger (
  id uuid primary key,
  entry_no bigint generated always as identity,
  captain_id uuid not null references public.captains(id) on delete cascade,
  month date not null,
  statement_id uuid not null references naturecare_private.captain_incentive_statements(id),
  kind text not null check (kind in ('accrual','payout','adjustment')),
  amount numeric(14,2) not null check (amount <> 0 and (kind = 'adjustment' or amount > 0)),
  currency text not null,
  dedupe_key text not null unique,
  reference text, paid_on date, note text,
  actor_id uuid, actor_email text,
  created_at timestamptz not null default now()
);
create index captain_incentive_ledger_statement on naturecare_private.captain_incentive_ledger(statement_id, kind);

create function naturecare_private.trg_incentive_ledger_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'قيود الحافز لا يُعدّل عليها؛ التصحيح يكون بقيد تسوية'; end $$;
create trigger nc_incentive_ledger_immutable before update or delete on naturecare_private.captain_incentive_ledger
  for each row execute function naturecare_private.trg_incentive_ledger_immutable();

create table naturecare_private.captain_incentive_celebrations (
  captain_id uuid not null references public.captains(id) on delete cascade,
  month date not null,
  tier text not null check (tier in ('bronze','silver','gold','platinum')),
  rank integer not null check (rank between 1 and 4),
  reached_at timestamptz not null default now(),
  ratio numeric, delivered integer, denominator integer,
  per_order numeric(12,2), previous_per_order numeric(12,2), currency text,
  notified_at timestamptz,
  claimed_at timestamptz, claimed_device text,
  shown_at timestamptz, shown_device text, handled_with text,
  primary key (captain_id, month, tier)
);

do $rls$
declare t text;
begin
  foreach t in array array['captain_incentive_settings','captain_incentive_setting_log','captain_incentive_reviews',
    'captain_incentive_objections','captain_incentive_statements','captain_incentive_ledger','captain_incentive_celebrations'] loop
    execute format('alter table naturecare_private.%I enable row level security', t);
    execute format('revoke all on naturecare_private.%I from public, anon, authenticated', t);
  end loop;
end
$rls$;

-- 4) The console section ----------------------------------------------------------------------------------------------
-- Rides on the console section-access release (20261206060000); a database rehearsed without it keeps full admins only.
do $section$
begin
 if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
 execute $sql$
  create or replace function naturecare_private.console_sections() returns text[]
  language sql immutable set search_path = '' as $f$
   select array[
    'home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
    'finance','captain-requests','incentives','peer-cash','pickups','followups','decisions','rounds','versions','rewards','profitability',
    'goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training'
   ]
  $f$ $sql$;
end
$section$;

create function naturecare_private.incentives_access(p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
 if to_regprocedure('public.console_can_access(text,boolean)') is null then return public.is_admin(); end if;
 return public.console_can_access('incentives', p_write);
end $$;

-- Paying moves money: it needs the incentives section and the finance section, both with write access.
create function naturecare_private.incentives_pay_access() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
 if to_regprocedure('public.console_can_access(text,boolean)') is null then return public.is_admin(); end if;
 return public.console_can_access('incentives', true) and public.console_can_access('finance', true);
end $$;

create function naturecare_private.incentives_require(p_write boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
 if not naturecare_private.incentives_access(p_write) then
   raise sqlstate 'PT403' using message = case when p_write then 'لا صلاحية لتعديل حوافز التوصيل' else 'لا صلاحية لقراءة حوافز التوصيل' end;
 end if;
end $$;

-- 5) Settings for a month ---------------------------------------------------------------------------------------------
create function naturecare_private.incentive_setting(p_captain uuid, p_month date) returns naturecare_private.captain_incentive_settings
language sql stable security definer set search_path = '' as $$
  select s.* from naturecare_private.captain_incentive_settings s
  where s.captain_id = p_captain and s.effective_month <= p_month order by s.effective_month desc limit 1
$$;

create function naturecare_private.incentive_setting_json(s naturecare_private.captain_incentive_settings) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object('id', s.id, 'effective_month', s.effective_month::text,
    'enabled', s.enabled, 'cap_amount', s.cap_amount, 'currency', s.currency, 'table_version', s.table_version, 'note', s.note,
    'updated_by', s.updated_by_email, 'updated_at', s.updated_at) end
$$;

-- What each tier would pay for a ceiling, as the console previews it before saving.
create function naturecare_private.incentive_preview(p_cap numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(t || jsonb_build_object('per_order', round(coalesce(p_cap, 0) * (t->>'factor')::numeric, 2))
    order by (t->>'rank')::int), '[]'::jsonb) from jsonb_array_elements(naturecare_private.incentive_tiers()) t
$$;

-- 6) Classification ---------------------------------------------------------------------------------------------------
-- Every delivery order of the captain for the month, once, with its class and reason, measured at p_at (now for the
-- open month, the month's end for a closed one). section groups the work list: act (the captain's action is due),
-- today (scheduled for today), waiting (the administration holds it).
create function naturecare_private.incentive_classify(p_captain uuid, p_month date, p_at timestamptz)
returns table(order_id uuid, order_no bigint, class text, reason text, auto_class text, section text, ref_at timestamptz,
  due_at timestamptz, area text, status text, last_status text, last_note text, last_at timestamptz, reviewed boolean,
  objection text)
language sql stable security definer set search_path = '' as $$
with b as (
  select naturecare_private.day_start(p_month) s,
         naturecare_private.day_start((p_month + interval '1 month')::date) e,
         least(p_at, naturecare_private.day_start((p_month + interval '1 month')::date)) t,
         coalesce((select c.sla_hours from naturecare_private.incentive_config c where c.id), 48) sla
),
base as (
  select o.id, o.order_no, o.status, o.created_at, o.delivered_at, o.status_at, o.cancelled_by, o.fulfillment, o.area_id,
    o.restored_at, b.s, b.e, b.t, b.sla,
    (o.status in ('delivered','returned') and o.delivered_at >= b.s and o.delivered_at < b.e) as done_in_month,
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
      when d.cancelled_in_month then case when d.cancelled_by in ('admin','marketer','system') then 'excluded' else 'needs_review' end
      when d.waiting_admin then 'excluded'
      when d.appointment is not null and d.appointment > d.t then 'on_time'
      when d.effective_due > d.t then 'on_time'
      when d.effective_due < d.s and not coalesce((d.followup_due >= d.s and d.followup_due < d.t) or (d.anchor >= d.s and d.anchor < d.t), false) then 'needs_review'
      else 'late'
    end as a_class,
    case
      when d.fulfillment = 'shipping' then 'سجل التنفيذ القديم يقول شحن ونوع الطلب توصيل؛ يحتاج تحديداً'
      when d.done_in_month then 'تسليم معتمد خلال الشهر'
      when d.cancelled_in_month then case d.cancelled_by when 'admin' then 'ألغته الإدارة' when 'marketer' then 'ألغته المسوّقة'
        when 'system' then 'إلغاء من النظام' else 'إلغاء من الكابتن؛ يحتاج سبباً معتمداً لتحديد المسؤولية' end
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
  case when a.done_in_month then a.delivered_at when a.cancelled_in_month then a.status_at else a.effective_due end as ref_at,
  case when not a.done_in_month and not a.cancelled_in_month then greatest(a.effective_due, a.appointment) end as due_at,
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

-- 7) The month's numbers -----------------------------------------------------------------------------------------------
create function naturecare_private.incentive_amounts(p_delivered integer, p_denominator integer, p_cap numeric, p_enabled boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r numeric; t jsonb; per numeric(12,2) := 0;
begin
  r := case when coalesce(p_denominator, 0) = 0 then null else p_delivered::numeric / p_denominator end;
  t := naturecare_private.incentive_tier(r);
  if t is not null and coalesce(p_enabled, false) then per := round(coalesce(p_cap, 0) * (t->>'factor')::numeric, 2); end if;
  return jsonb_build_object('ratio', r, 'tier', t, 'per_order', per, 'expected', per * coalesce(p_delivered, 0));
end $$;

create function naturecare_private.incentive_summary(p_captain uuid, p_month date, p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  st naturecare_private.captain_incentive_settings;
  d integer := 0; cc integer := 0; l integer := 0; ot integer := 0; ex integer := 0; nr integer := 0; nr_delivered integer := 0;
  obj integer := 0; den integer; am jsonb; nxt jsonb; needed integer; fp text; t timestamptz;
  configured boolean; enabled boolean;
begin
  t := least(p_at, naturecare_private.day_start((p_month + interval '1 month')::date));
  st := naturecare_private.incentive_setting(p_captain, p_month);
  configured := st.id is not null;
  enabled := configured and st.enabled and st.cap_amount > 0;
  select count(*) filter (where c.class = 'delivered'), count(*) filter (where c.class = 'cancel_counted'),
         count(*) filter (where c.class = 'late'), count(*) filter (where c.class = 'on_time'),
         count(*) filter (where c.class = 'excluded'), count(*) filter (where c.class = 'needs_review'),
         count(*) filter (where c.class = 'needs_review' and c.auto_class in ('needs_review') and c.status in ('delivered','returned')),
         count(*) filter (where c.objection = 'open'),
         md5(coalesce(string_agg(c.order_id::text || ':' || c.class, ',' order by c.order_id), ''))
    into d, cc, l, ot, ex, nr, nr_delivered, obj, fp
    from naturecare_private.incentive_classify(p_captain, p_month, t) c;
  den := d + cc + l;
  am := naturecare_private.incentive_amounts(d, den, st.cap_amount, enabled);
  nxt := (select x from jsonb_array_elements(naturecare_private.incentive_tiers()) x
          where (x->>'rank')::int > coalesce((am->'tier'->>'rank')::int, 0) order by (x->>'rank')::int limit 1);
  if nxt is not null and den > 0 then needed := ceil((nxt->>'min')::numeric * den)::int - d; end if;
  return jsonb_build_object(
    'month', p_month::text, 'measured_at', t, 'computed_at', now(),
    'open', now() < naturecare_private.day_start((p_month + interval '1 month')::date),
    'configured', configured, 'enabled', enabled, 'cap', coalesce(st.cap_amount, 0), 'currency', coalesce(st.currency, naturecare_private.currency_label()),
    'setting_id', st.id, 'setting_from', st.effective_month::text,
    'delivered', d, 'cancelled', cc, 'late', l, 'denominator', den, 'on_time', ot, 'excluded', ex, 'needs_review', nr,
    'needs_review_delivered', nr_delivered, 'objections', obj,
    'state_reason', case when den = 0 then 'no_orders' when not configured then 'not_configured' when not enabled then 'disabled'
      when am->'tier' = 'null'::jsonb or am->'tier' is null then 'below_first' else 'qualified' end,
    'ratio', am->'ratio',
    'ratio_display', naturecare_private.incentive_percent(d, den),
    'cancel_ratio_display', naturecare_private.incentive_percent(cc, den),
    'late_ratio_display', naturecare_private.incentive_percent(l, den),
    'tier', am->'tier', 'next_tier', nxt,
    'per_order', am->'per_order', 'expected', am->'expected',
    'needed_next', needed, 'next_reachable', needed is not null and needed > 0 and needed <= l,
    'target_first', 0.80,
    'fingerprint', md5(fp || ':' || coalesce(st.id::text, '-') || ':' || coalesce(st.cap_amount::text, '-') || ':' || coalesce(st.enabled::text, '-'))
  );
end $$;

-- Cases still under review could change the tier or the amount: the worst case counts them against the captain, the
-- best case counts the delivered ones as deliveries.
create function naturecare_private.incentive_blocking(p_summary jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d int := (p_summary->>'delivered')::int; den int := (p_summary->>'denominator')::int; nr int := (p_summary->>'needs_review')::int;
  nd int := coalesce((p_summary->>'needs_review_delivered')::int, 0); base numeric; worst numeric; best numeric;
  cap numeric := (p_summary->>'cap')::numeric; en boolean := (p_summary->>'enabled')::boolean;
begin
  if coalesce((p_summary->>'objections')::int, 0) > 0 then return true; end if;
  if nr = 0 then return false; end if;
  base := (naturecare_private.incentive_amounts(d, den, cap, en)->>'expected')::numeric;
  worst := (naturecare_private.incentive_amounts(d, den + nr, cap, en)->>'expected')::numeric;
  best := (naturecare_private.incentive_amounts(d + nd, den + nd, cap, en)->>'expected')::numeric;
  return worst <> base or best <> base;
end $$;

-- 8) Celebrations -----------------------------------------------------------------------------------------------------
create function naturecare_private.incentive_evaluate(p_captain uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m date := naturecare_private.incentive_month(now()); s jsonb; rk int; prev numeric; key text;
begin
  if p_captain is null then return; end if;
  if not exists (select 1 from naturecare_private.captain_incentive_settings x where x.captain_id = p_captain and x.effective_month <= m) then return; end if;
  perform pg_advisory_xact_lock(61373, hashtext(p_captain::text));
  s := naturecare_private.incentive_summary(p_captain, m, now());
  if not (s->>'enabled')::boolean or s->'tier' is null or s->'tier' = 'null'::jsonb then return; end if;
  rk := (s->'tier'->>'rank')::int; key := s->'tier'->>'key';
  if exists (select 1 from naturecare_private.captain_incentive_celebrations c where c.captain_id = p_captain and c.month = m and c.rank >= rk) then return; end if;
  select c.per_order into prev from naturecare_private.captain_incentive_celebrations c where c.captain_id = p_captain and c.month = m order by c.rank desc limit 1;
  insert into naturecare_private.captain_incentive_celebrations(captain_id, month, tier, rank, ratio, delivered, denominator,
    per_order, previous_per_order, currency, notified_at)
  values (p_captain, m, key, rk, (s->>'ratio')::numeric, (s->>'delivered')::int, (s->>'denominator')::int,
    (s->>'per_order')::numeric, prev, s->>'currency', now())
  on conflict do nothing;
  if found then
    -- The lock screen sees the tier, never the amount.
    perform public.notify('captain', p_captain, 'incentive_tier', 'success',
      'مبروك يا كابتن! وصلت للباقة ' || (s->'tier'->>'name'),
      'افتح «حوافز التوصيل» لتشاهد حافزك ومتابعاتك', null);
  end if;
end $$;

-- A delivery may lift the captain into a tier. A failure here never blocks the delivery itself.
create function naturecare_private.trg_incentive_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.captain_id is not null and new.fulfillment_type = 'delivery' and new.status = 'delivered'
     and old.status is distinct from 'delivered' then
    begin
      perform naturecare_private.incentive_evaluate(new.captain_id);
    exception when others then
      raise warning 'incentive evaluation skipped for %: %', new.id, sqlerrm;
    end;
  end if;
  return null;
end $$;
create trigger nc_incentive_order after update of status on public.orders
  for each row execute function naturecare_private.trg_incentive_order();

-- 9) Statements and the ledger -----------------------------------------------------------------------------------------
create function naturecare_private.incentive_statement_json(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; entitled numeric := 0; paid numeric := 0;
begin
  select * into st from naturecare_private.captain_incentive_statements where id = p_id;
  if not found then return null; end if;
  select coalesce(sum(amount) filter (where kind in ('accrual','adjustment')), 0), coalesce(sum(amount) filter (where kind = 'payout'), 0)
    into entitled, paid from naturecare_private.captain_incentive_ledger where statement_id = st.id;
  return jsonb_build_object('id', st.id, 'statement_no', st.statement_no, 'captain_id', st.captain_id, 'month', st.month::text,
    'status', case when st.status = 'approved' and entitled > 0 and paid >= entitled then 'paid' else st.status end,
    'summary', st.summary, 'fingerprint', st.fingerprint, 'tier', st.tier, 'per_order', st.per_order, 'amount', st.amount,
    'currency', st.currency, 'prepared_at', st.prepared_at, 'approved_at', st.approved_at, 'approved_by', st.approved_by_email,
    'blocking', st.status = 'review' and naturecare_private.incentive_blocking(st.summary),
    'entitled', entitled, 'paid', paid, 'remaining', greatest(entitled - paid, 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'entry_no', l.entry_no, 'kind', l.kind, 'amount', l.amount,
        'currency', l.currency, 'reference', l.reference, 'paid_on', l.paid_on::text, 'note', l.note, 'actor', l.actor_email,
        'created_at', l.created_at) order by l.entry_no)
      from naturecare_private.captain_incentive_ledger l where l.statement_id = st.id), '[]'::jsonb));
end $$;

-- The month's items as one array: the approved snapshot for an approved month, the live classification otherwise.
create function naturecare_private.incentive_items(p_captain uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare snap jsonb;
begin
  select s.orders into snap from naturecare_private.captain_incentive_statements s
    where s.captain_id = p_captain and s.month = p_month and s.status = 'approved';
  if snap is not null then return snap; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('order_id', c.order_id, 'order_no', c.order_no, 'class', c.class,
      'reason', c.reason, 'auto_class', c.auto_class, 'section', c.section, 'ref_at', c.ref_at, 'due_at', c.due_at, 'area', c.area,
      'status', c.status, 'last_status', c.last_status, 'last_note', c.last_note, 'last_at', c.last_at, 'reviewed', c.reviewed,
      'objection', c.objection))
    from naturecare_private.incentive_classify(p_captain, p_month, now()) c), '[]'::jsonb);
end $$;

-- One page of a group, in the order of the work list: the most overdue first, then what is due today, then what waits.
create function naturecare_private.incentive_page(p_items jsonb, p_group text, p_limit integer, p_offset integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare lim int := least(greatest(coalesce(p_limit, 50), 1), 200); off int := greatest(coalesce(p_offset, 0), 0); filtered jsonb;
begin
  if p_group not in ('affecting','delivered','cancel_counted','late','on_time','excluded','needs_review','all') then
    raise exception 'مجموعة غير معروفة'; end if;
  select coalesce(jsonb_agg(i order by
      case i->>'section' when 'act' then 0 when 'today' then 1 when 'waiting' then 2 else 3 end,
      (i->>'due_at')::timestamptz nulls last, (i->>'ref_at')::timestamptz desc nulls last, (i->>'order_no')::bigint), '[]'::jsonb)
    into filtered
    from jsonb_array_elements(p_items) i
    where case p_group when 'all' then true when 'affecting' then i->>'section' is not null else i->>'class' = p_group end;
  return jsonb_build_object('group', p_group, 'total', jsonb_array_length(filtered), 'offset', off, 'limit', lim,
    'items', coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(filtered) with ordinality x(e, n)
      where n > off and n <= off + lim), '[]'::jsonb));
end $$;

create function naturecare_private.incentive_month_arg(p_month date) returns date
language plpgsql stable set search_path = '' as $$
begin
  if p_month is null then return naturecare_private.incentive_month(now()); end if;
  if extract(day from p_month) <> 1 then raise exception 'الشهر يُكتب بأول يوم منه'; end if;
  return p_month;
end $$;

-- 10) Captain reads and actions ----------------------------------------------------------------------------------------
create function public.captain_incentives(p_month date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); m date; cur date := naturecare_private.incentive_month(now());
  st naturecare_private.captain_incentive_statements; summ jsonb; sj jsonb; state text;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  m := naturecare_private.incentive_month_arg(p_month);
  if m > cur then raise exception 'لا حوافز لشهر لم يبدأ'; end if;
  if m = cur then perform naturecare_private.incentive_evaluate(cap); end if;
  select * into st from naturecare_private.captain_incentive_statements where captain_id = cap and month = m;
  if st.id is not null and st.status = 'approved' then summ := st.summary; else summ := naturecare_private.incentive_summary(cap, m, now()); end if;
  sj := case when st.id is null then null else naturecare_private.incentive_statement_json(st.id) end;
  state := case when m = cur then 'open' when sj is null then 'ready' else sj->>'status' end;
  return jsonb_build_object('month', m::text, 'current_month', cur::text, 'state', state,
    'summary', summ - 'setting_id' - 'fingerprint',
    'statement', case when sj is null then null else sj - 'summary' - 'entries' - 'fingerprint' - 'captain_id' end,
    'ledger', jsonb_build_object('entitled', coalesce((sj->>'entitled')::numeric, 0), 'paid', coalesce((sj->>'paid')::numeric, 0),
       'remaining', coalesce((sj->>'remaining')::numeric, 0),
       'payments', coalesce((select jsonb_agg(e - 'actor') from jsonb_array_elements(sj->'entries') e where e->>'kind' = 'payout'), '[]'::jsonb)),
    'tiers', naturecare_private.incentive_tiers(),
    'history', coalesce((select jsonb_agg(h order by h->>'month' desc) from (
        select jsonb_build_object('month', s.month::text, 'state', x->>'status', 'tier', s.tier, 'per_order', s.per_order,
          'amount', s.amount, 'currency', s.currency, 'paid', (x->>'paid')::numeric,
          'ratio_display', s.summary->'ratio_display') h
        from naturecare_private.captain_incentive_statements s
        cross join lateral (select naturecare_private.incentive_statement_json(s.id) x) j
        where s.captain_id = cap order by s.month desc limit 12) q), '[]'::jsonb),
    'objections', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.order_id, 'status', o.status, 'note', o.note,
        'decision', o.decision, 'created_at', o.created_at) order by o.created_at desc)
      from naturecare_private.captain_incentive_objections o where o.captain_id = cap and o.month = m), '[]'::jsonb));
end $$;

create function public.captain_incentive_orders(p_month date, p_group text, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); m date;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  m := naturecare_private.incentive_month_arg(p_month);
  return naturecare_private.incentive_page(naturecare_private.incentive_items(cap, m), p_group, p_limit, p_offset)
    || jsonb_build_object('month', m::text);
end $$;

-- The celebration to show now, if any: the highest tier reached this month and still deserved, not shown yet. Claiming
-- it holds it for this device for two minutes, so two phones of the same captain do not both show it; a phone that
-- fails before showing it lets it come back after that.
create function public.captain_incentive_celebration(p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); m date := naturecare_private.incentive_month(now()); s jsonb; c naturecare_private.captain_incentive_celebrations;
  dev text := left(coalesce(nullif(btrim(p_device), ''), 'device'), 80);
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  perform naturecare_private.incentive_evaluate(cap);
  s := naturecare_private.incentive_summary(cap, m, now());
  if s->'tier' is null or s->'tier' = 'null'::jsonb then return null; end if;
  select * into c from naturecare_private.captain_incentive_celebrations x
    where x.captain_id = cap and x.month = m and x.shown_at is null and x.rank <= (s->'tier'->>'rank')::int
      and (x.claimed_at is null or x.claimed_at < now() - interval '2 minutes' or x.claimed_device = dev)
    order by x.rank desc limit 1 for update skip locked;
  if not found then return null; end if;
  -- Another device holding a higher pending celebration also holds the lower ones.
  if exists (select 1 from naturecare_private.captain_incentive_celebrations x where x.captain_id = cap and x.month = m
      and x.shown_at is null and x.rank > c.rank and x.claimed_at >= now() - interval '2 minutes' and x.claimed_device <> dev) then
    return null; end if;
  update naturecare_private.captain_incentive_celebrations set claimed_at = now(), claimed_device = dev
    where captain_id = cap and month = m and tier = c.tier;
  return jsonb_build_object('month', m::text, 'tier', naturecare_private.incentive_tier_by_key(c.tier),
    'first', not exists (select 1 from naturecare_private.captain_incentive_celebrations x where x.captain_id = cap and x.month = m and x.rank < c.rank),
    'ratio_display', s->'ratio_display', 'delivered', s->'delivered', 'denominator', s->'denominator',
    'per_order', naturecare_private.incentive_amounts((s->>'delivered')::int, (s->>'denominator')::int, (s->>'cap')::numeric,
      (s->>'enabled')::boolean)->'per_order',
    'previous_per_order', c.previous_per_order,
    'expected', s->'expected', 'currency', s->'currency');
end $$;

create function public.captain_incentive_celebration_seen(p_month date, p_tier text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); rk int; n int;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  select rank into rk from naturecare_private.captain_incentive_celebrations where captain_id = cap and month = p_month and tier = p_tier;
  if rk is null then raise exception 'لا توجد تهنئة بهذه الباقة'; end if;
  update naturecare_private.captain_incentive_celebrations set shown_at = now(), shown_device = left(coalesce(p_device, 'device'), 80)
    where captain_id = cap and month = p_month and tier = p_tier and shown_at is null;
  get diagnostics n = row_count;
  update naturecare_private.captain_incentive_celebrations set shown_at = now(), handled_with = p_tier
    where captain_id = cap and month = p_month and rank < rk and shown_at is null;
  return jsonb_build_object('month', p_month::text, 'tier', p_tier, 'already', n = 0);
end $$;

-- An objection keeps the classification until the administration decides it.
create function public.captain_incentive_objection(p_month date, p_order uuid, p_note text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); m date; o naturecare_private.captain_incentive_objections; cls text;
  v_note text := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if p_request is null then raise exception 'مرجع الطلب مطلوب'; end if;
  m := naturecare_private.incentive_month_arg(p_month);
  select * into o from naturecare_private.captain_incentive_objections where id = p_request;
  if found then
    if o.captain_id <> cap or o.order_id <> p_order or o.note <> v_note then raise exception 'مرجع الطلب مستخدم لطلب آخر'; end if;
    return jsonb_build_object('id', o.id, 'order_id', o.order_id, 'status', o.status, 'note', o.note);
  end if;
  if length(v_note) not between 3 and 500 then raise exception 'اكتب سبب طلب المراجعة (3 أحرف على الأقل)'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_statements where captain_id = cap and month = m and status = 'approved') then
    raise exception 'كشف هذا الشهر معتمد؛ راسل الإدارة لتسوية لاحقة'; end if;
  select c.class into cls from naturecare_private.incentive_classify(cap, m, now()) c where c.order_id = p_order;
  if cls is null then raise exception 'الطلب ليس ضمن حوافز هذا الشهر'; end if;
  if cls not in ('cancel_counted','late','needs_review') then raise exception 'هذا الطلب لا يُحتسب عليك'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_objections where captain_id = cap and month = m and order_id = p_order and status = 'open') then
    raise exception 'طلب المراجعة مفتوح لهذا الطلب'; end if;
  insert into naturecare_private.captain_incentive_objections(id, captain_id, month, order_id, note)
  values (p_request, cap, m, p_order, v_note) returning * into o;
  return jsonb_build_object('id', o.id, 'order_id', o.order_id, 'status', o.status, 'note', o.note);
end $$;

-- 11) Console -------------------------------------------------------------------------------------------------------
create function public.admin_incentive_settings(p_captain uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cur date := naturecare_private.incentive_month(now()); now_s naturecare_private.captain_incentive_settings;
  next_s naturecare_private.captain_incentive_settings;
begin
  perform naturecare_private.incentives_require(false);
  if not exists (select 1 from public.captains where id = p_captain) then raise exception 'الكابتن غير موجود'; end if;
  now_s := naturecare_private.incentive_setting(p_captain, cur);
  select * into next_s from naturecare_private.captain_incentive_settings where captain_id = p_captain and effective_month > cur
    order by effective_month limit 1;
  return jsonb_build_object('captain_id', p_captain, 'current_month', cur::text,
    'current', naturecare_private.incentive_setting_json(now_s), 'next', naturecare_private.incentive_setting_json(next_s),
    'preview', naturecare_private.incentive_preview(coalesce(next_s.cap_amount, now_s.cap_amount, 0)),
    'current_preview', naturecare_private.incentive_preview(coalesce(now_s.cap_amount, 0)),
    'currency_default', naturecare_private.currency_label(),
    'can_edit', naturecare_private.incentives_access(true),
    'history', coalesce((select jsonb_agg(jsonb_build_object('effective_month', l.effective_month::text, 'before', l.before_data,
        'after', l.after_data, 'actor', l.actor_email, 'at', l.at) order by l.id desc)
      from (select * from naturecare_private.captain_incentive_setting_log where captain_id = p_captain order by id desc limit 30) l), '[]'::jsonb));
end $$;

create function public.admin_incentive_set(p_captain uuid, p_enabled boolean, p_cap numeric, p_currency text, p_effective_month date,
  p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur date := naturecare_private.incentive_month(now()); prior naturecare_private.captain_incentive_settings; saved naturecare_private.captain_incentive_settings;
  v_cur text := btrim(coalesce(nullif(p_currency, ''), naturecare_private.currency_label())); actor text := auth.jwt()->>'email';
  v_note text := nullif(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), '');
begin
  perform naturecare_private.incentives_require(true);
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'الكابتن غير موجود'; end if;
  if p_enabled is null then raise exception 'حدّد تفعيل الحافز'; end if;
  if p_cap is null or p_cap < 0 or p_cap > 9999999999.99 or p_cap <> round(p_cap, 2) then raise exception 'المبلغ غير صالح'; end if;
  if p_enabled and p_cap = 0 then raise exception 'المبلغ الأعلى لحافز الطلب مطلوب للتفعيل'; end if;
  if char_length(v_cur) not between 1 and 12 then raise exception 'العملة غير صالحة'; end if;
  if p_effective_month is null or extract(day from p_effective_month) <> 1 then raise exception 'تاريخ السريان يكون أول الشهر'; end if;
  if p_effective_month < cur then raise exception 'لا يُعدَّل حافز شهر مضى'; end if;
  if p_effective_month = cur and exists (select 1 from naturecare_private.captain_incentive_settings
      where captain_id = p_captain and effective_month <= cur) then
    raise exception 'تعديل حافز الكابتن يسري من الشهر التالي';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'الملاحظة طويلة'; end if;
  select * into prior from naturecare_private.captain_incentive_settings where captain_id = p_captain and effective_month = p_effective_month;
  insert into naturecare_private.captain_incentive_settings(captain_id, effective_month, enabled, cap_amount, currency, note, updated_by, updated_by_email)
  values (p_captain, p_effective_month, p_enabled, p_cap, v_cur, v_note, public.current_business_auth_id(), actor)
  on conflict (captain_id, effective_month) do update set enabled = excluded.enabled, cap_amount = excluded.cap_amount,
    currency = excluded.currency, note = excluded.note, updated_by = excluded.updated_by, updated_by_email = excluded.updated_by_email,
    updated_at = now()
  returning * into saved;
  insert into naturecare_private.captain_incentive_setting_log(captain_id, effective_month, before_data, after_data, actor_id, actor_email)
  values (p_captain, p_effective_month,
    coalesce(naturecare_private.incentive_setting_json(prior), naturecare_private.incentive_setting_json(naturecare_private.incentive_setting(p_captain, p_effective_month - 1))),
    naturecare_private.incentive_setting_json(saved), public.current_business_auth_id(), actor);
  return public.admin_incentive_settings(p_captain);
end $$;

create function naturecare_private.incentive_board_row(p_captain uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; s jsonb; sj jsonb; cur date := naturecare_private.incentive_month(now());
begin
  select * into st from naturecare_private.captain_incentive_statements where captain_id = p_captain and month = p_month;
  s := case when st.status = 'approved' then st.summary else naturecare_private.incentive_summary(p_captain, p_month, now()) end;
  sj := case when st.id is null then null else naturecare_private.incentive_statement_json(st.id) end;
  return (select jsonb_build_object('captain_id', c.id, 'name', c.name, 'active', c.active,
      'province_id', w.province_id, 'province', p.name,
      'state', case when p_month = cur then 'open' when sj is null then 'ready' else sj->>'status' end,
      'statement_id', st.id, 'entitled', coalesce((sj->>'entitled')::numeric, 0), 'paid', coalesce((sj->>'paid')::numeric, 0),
      'remaining', coalesce((sj->>'remaining')::numeric, 0)) || (s - 'setting_id' - 'fingerprint')
    from public.captains c left join public.warehouses w on w.id = c.warehouse_id
    left join public.delivery_provinces p on p.id = w.province_id where c.id = p_captain);
end $$;

create function public.admin_incentive_board(p_month date, p_province uuid default null, p_status text default null,
  p_query text default null, p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m date; rows jsonb; filtered jsonb; lim int := least(greatest(coalesce(p_limit, 50), 1), 200); off int := greatest(coalesce(p_offset, 0), 0);
  q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  perform naturecare_private.incentives_require(false);
  m := naturecare_private.incentive_month_arg(p_month);
  if p_status is not null and p_status not in ('open','ready','review','approved','paid','needs_review','unconfigured','qualified') then
    raise exception 'حالة غير معروفة'; end if;
  select coalesce(jsonb_agg(naturecare_private.incentive_board_row(c.id, m) order by c.name), '[]'::jsonb) into rows
    from public.captains c
    where (c.active or exists (select 1 from naturecare_private.captain_incentive_settings s where s.captain_id = c.id)
           or exists (select 1 from naturecare_private.captain_incentive_statements s where s.captain_id = c.id and s.month = m))
      and (q is null or c.name ilike '%' || q || '%' or c.phone like '%' || q || '%')
      and (p_province is null or exists (select 1 from public.warehouses w where w.id = c.warehouse_id and w.province_id = p_province));
  select coalesce(jsonb_agg(r), '[]'::jsonb) into filtered from jsonb_array_elements(rows) r
    where p_status is null or case p_status
      when 'needs_review' then (r->>'needs_review')::int > 0 or (r->>'objections')::int > 0
      when 'unconfigured' then not (r->>'configured')::boolean
      when 'qualified' then r->'tier' is not null and r->'tier' <> 'null'::jsonb
      else coalesce(r->>'state' = p_status, true) end;
  return jsonb_build_object('month', m::text, 'current_month', naturecare_private.incentive_month(now())::text,
    'total', jsonb_array_length(filtered), 'offset', off, 'limit', lim,
    'can_edit', naturecare_private.incentives_access(true), 'can_pay', naturecare_private.incentives_pay_access(),
    'rows', coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(filtered) with ordinality x(e, n) where n > off and n <= off + lim), '[]'::jsonb),
    'totals', jsonb_build_object(
      'expected', coalesce((select jsonb_object_agg(cur, amt) from (select r->>'currency' cur, sum((r->>'expected')::numeric) amt
          from jsonb_array_elements(filtered) r where (r->>'enabled')::boolean group by r->>'currency') t), '{}'::jsonb),
      'entitled', coalesce((select sum((r->>'entitled')::numeric) from jsonb_array_elements(filtered) r), 0),
      'paid', coalesce((select sum((r->>'paid')::numeric) from jsonb_array_elements(filtered) r), 0),
      'tiers', (select jsonb_build_object(
          'none', count(*) filter (where r->'tier' is null or r->'tier' = 'null'::jsonb),
          'bronze', count(*) filter (where r->'tier'->>'key' = 'bronze'), 'silver', count(*) filter (where r->'tier'->>'key' = 'silver'),
          'gold', count(*) filter (where r->'tier'->>'key' = 'gold'), 'platinum', count(*) filter (where r->'tier'->>'key' = 'platinum'))
        from jsonb_array_elements(filtered) r),
      'near_threshold', (select count(*) from jsonb_array_elements(filtered) r
        where (r->>'needed_next')::int between 1 and 2 and (r->>'next_reachable')::boolean),
      'needs_review', (select coalesce(sum((r->>'needs_review')::int), 0) from jsonb_array_elements(filtered) r),
      'objections', (select coalesce(sum((r->>'objections')::int), 0) from jsonb_array_elements(filtered) r)));
end $$;

create function public.admin_incentive_detail(p_captain uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m date; st uuid;
begin
  perform naturecare_private.incentives_require(false);
  m := naturecare_private.incentive_month_arg(p_month);
  select id into st from naturecare_private.captain_incentive_statements where captain_id = p_captain and month = m;
  return naturecare_private.incentive_board_row(p_captain, m) || jsonb_build_object(
    'month', m::text,
    'statement', case when st is null then null else naturecare_private.incentive_statement_json(st) - 'summary' end,
    'settings', public.admin_incentive_settings(p_captain),
    'objections', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_id', o.order_id,
        'order_no', (select order_no from public.orders where id = o.order_id), 'note', o.note, 'status', o.status,
        'decision', o.decision, 'created_at', o.created_at, 'decided_at', o.decided_at) order by o.created_at desc)
      from naturecare_private.captain_incentive_objections o where o.captain_id = p_captain and o.month = m), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('order_id', r.order_id, 'order_no', (select order_no from public.orders where id = r.order_id),
        'class', r.class, 'reason', r.reason, 'actor', r.actor_email, 'at', r.at) order by r.at desc)
      from naturecare_private.captain_incentive_reviews r where r.captain_id = p_captain and r.month = m), '[]'::jsonb),
    'can_edit', naturecare_private.incentives_access(true), 'can_pay', naturecare_private.incentives_pay_access());
end $$;

create function public.admin_incentive_orders(p_captain uuid, p_month date, p_group text, p_limit integer default 50,
  p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m date;
begin
  perform naturecare_private.incentives_require(false);
  m := naturecare_private.incentive_month_arg(p_month);
  return naturecare_private.incentive_page(naturecare_private.incentive_items(p_captain, m), p_group, p_limit, p_offset)
    || jsonb_build_object('month', m::text, 'captain_id', p_captain);
end $$;

create function public.admin_incentive_review(p_captain uuid, p_month date, p_order uuid, p_class text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m date; v_reason text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g'); actor text := auth.jwt()->>'email';
begin
  perform naturecare_private.incentives_require(true);
  m := naturecare_private.incentive_month_arg(p_month);
  if p_class not in ('delivered','cancel_counted','late','on_time','excluded') then raise exception 'تصنيف غير معروف'; end if;
  if length(v_reason) not between 3 and 300 then raise exception 'اكتب سبب التصنيف (3 أحرف على الأقل)'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_statements where captain_id = p_captain and month = m and status = 'approved') then
    raise exception 'الكشف معتمد؛ التصحيح يكون بقيد تسوية'; end if;
  if not exists (select 1 from naturecare_private.incentive_classify(p_captain, m, now()) c where c.order_id = p_order) then
    raise exception 'الطلب ليس ضمن حوافز هذا الكابتن لهذا الشهر'; end if;
  insert into naturecare_private.captain_incentive_reviews(captain_id, month, order_id, class, reason, actor_id, actor_email)
  values (p_captain, m, p_order, p_class, v_reason, public.current_business_auth_id(), actor)
  on conflict (captain_id, month, order_id) do update set class = excluded.class, reason = excluded.reason,
    actor_id = excluded.actor_id, actor_email = excluded.actor_email, at = now();
  update naturecare_private.captain_incentive_objections set status = 'decided', decision = v_reason, decided_at = now()
    where captain_id = p_captain and month = m and order_id = p_order and status = 'open';
  if m = naturecare_private.incentive_month(now()) then perform naturecare_private.incentive_evaluate(p_captain); end if;
  return naturecare_private.incentive_summary(p_captain, m, now());
end $$;

-- A statement for a closed month: prepared (or refreshed) for review, then approved once.
create function public.admin_incentive_prepare(p_captain uuid, p_month date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m date; s jsonb; st naturecare_private.captain_incentive_statements;
begin
  perform naturecare_private.incentives_require(true);
  m := naturecare_private.incentive_month_arg(p_month);
  if m >= naturecare_private.incentive_month(now()) then raise exception 'يُعدّ الكشف بعد نهاية الشهر'; end if;
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'الكابتن غير موجود'; end if;
  select * into st from naturecare_private.captain_incentive_statements where captain_id = p_captain and month = m;
  if st.status = 'approved' then return naturecare_private.incentive_statement_json(st.id); end if;
  s := naturecare_private.incentive_summary(p_captain, m, now());
  insert into naturecare_private.captain_incentive_statements(captain_id, month, status, summary, orders, fingerprint, setting_id,
    tier, per_order, amount, currency, prepared_by)
  values (p_captain, m, 'review', s, naturecare_private.incentive_items(p_captain, m), s->>'fingerprint', (s->>'setting_id')::uuid,
    s->'tier'->>'key', (s->>'per_order')::numeric, (s->>'expected')::numeric, s->>'currency', public.current_business_auth_id())
  on conflict (captain_id, month) do update set summary = excluded.summary, orders = excluded.orders, fingerprint = excluded.fingerprint,
    setting_id = excluded.setting_id, tier = excluded.tier, per_order = excluded.per_order, amount = excluded.amount,
    currency = excluded.currency, prepared_by = excluded.prepared_by, prepared_at = now()
  returning * into st;
  return naturecare_private.incentive_statement_json(st.id);
end $$;

create function public.admin_incentive_approve(p_statement uuid, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; live jsonb; actor text := auth.jwt()->>'email';
begin
  perform naturecare_private.incentives_require(true);
  select * into st from naturecare_private.captain_incentive_statements where id = p_statement for update;
  if not found then raise exception 'الكشف غير موجود'; end if;
  if st.status = 'approved' then return naturecare_private.incentive_statement_json(st.id); end if;
  live := naturecare_private.incentive_summary(st.captain_id, st.month, now());
  if p_fingerprint is distinct from st.fingerprint or live->>'fingerprint' is distinct from st.fingerprint then
    raise exception 'تغيّرت بيانات الكشف بعد المعاينة؛ أعد المعاينة قبل الاعتماد' using errcode = 'P0409';
  end if;
  if naturecare_private.incentive_blocking(st.summary) then
    raise exception 'حالات قيد المراجعة أو اعتراضات مفتوحة تغيّر الباقة أو المبلغ؛ احسمها قبل الاعتماد';
  end if;
  update naturecare_private.captain_incentive_statements set status = 'approved', approved_at = now(),
    approved_by = public.current_business_auth_id(), approved_by_email = actor where id = st.id;
  if st.amount > 0 then
    insert into naturecare_private.captain_incentive_ledger(id, captain_id, month, statement_id, kind, amount, currency, dedupe_key,
      note, actor_id, actor_email)
    values (gen_random_uuid(), st.captain_id, st.month, st.id, 'accrual', st.amount, st.currency, 'incentive-accrual:' || st.id,
      'حافز التوصيل الشهري · كشف ' || st.statement_no, public.current_business_auth_id(), actor)
    on conflict (dedupe_key) do nothing;
  end if;
  perform public.notify('captain', st.captain_id, 'incentive_approved', 'success', 'اعتُمد حافز التوصيل الشهري',
    'افتح «حوافز التوصيل» لتشاهد الكشف المعتمد', null);
  return naturecare_private.incentive_statement_json(st.id);
end $$;

-- A documented payout of an approved statement. A retry with the same id is the same payout.
create function public.admin_incentive_pay(p_id uuid, p_statement uuid, p_amount numeric, p_paid_on date, p_reference text,
  p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; prior naturecare_private.captain_incentive_ledger; entitled numeric; paid numeric;
  v_ref text := btrim(coalesce(p_reference, '')); actor text := auth.jwt()->>'email'; result jsonb;
begin
  if not naturecare_private.incentives_pay_access() then
    raise sqlstate 'PT403' using message = 'الصرف يحتاج صلاحية الحوافز والتحصيل معاً'; end if;
  if p_id is null then raise exception 'مرجع الدفعة مطلوب'; end if;
  select * into st from naturecare_private.captain_incentive_statements where id = p_statement for update;
  if not found then raise exception 'الكشف غير موجود'; end if;
  select * into prior from naturecare_private.captain_incentive_ledger where id = p_id;
  if found then
    if prior.statement_id <> p_statement or prior.kind <> 'payout' or prior.amount <> p_amount or prior.reference is distinct from v_ref then
      raise exception 'مرجع الدفعة مستخدم لدفعة أخرى'; end if;
    return naturecare_private.incentive_statement_json(st.id);
  end if;
  if st.status <> 'approved' then raise exception 'يُصرف الحافز بعد اعتماد الكشف'; end if;
  if char_length(v_ref) not between 3 and 80 then raise exception 'اكتب مرجع الدفع (3 أحرف على الأقل)'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'المبلغ غير صالح'; end if;
  if p_paid_on is null or p_paid_on > naturecare_private.today() then raise exception 'تاريخ الدفع غير صالح'; end if;
  select coalesce(sum(amount) filter (where kind in ('accrual','adjustment')), 0), coalesce(sum(amount) filter (where kind = 'payout'), 0)
    into entitled, paid from naturecare_private.captain_incentive_ledger where statement_id = st.id;
  if p_amount > entitled - paid then raise exception 'المبلغ يتجاوز المتبقي من الحافز المعتمد'; end if;
  insert into naturecare_private.captain_incentive_ledger(id, captain_id, month, statement_id, kind, amount, currency, dedupe_key,
    reference, paid_on, note, actor_id, actor_email)
  values (p_id, st.captain_id, st.month, st.id, 'payout', p_amount, st.currency, 'incentive-payout:' || p_id, v_ref, p_paid_on,
    nullif(left(btrim(coalesce(p_note, '')), 300), ''), public.current_business_auth_id(), actor);
  result := naturecare_private.incentive_statement_json(st.id);
  if result->>'status' = 'paid' then
    perform public.notify('captain', st.captain_id, 'incentive_paid', 'success', 'صُرف حافز التوصيل الشهري',
      'افتح «حوافز التوصيل» لتشاهد توثيق الدفع', null);
  end if;
  return result;
end $$;

-- 12) Grants ---------------------------------------------------------------------------------------------------------
do $grants$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'naturecare_private' and (p.proname like 'incentive%' or p.proname in ('trg_incentive_order','trg_incentive_ledger_immutable'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'captain_incentive%' or p.proname like 'admin_incentive%')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

commit;
