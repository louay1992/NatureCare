-- Delivery incentive cycles and tier plans (owner, 13 December 2026).
-- * The console has one section to set everything and another to follow up.
-- * Every tier is set from the console: the delivered ratio it needs, the amount for every delivered order of the cycle
--   and a one-time bonus on reaching it. Below the first tier a captain is «غير مصنف». The four tiers keep their names.
-- * One plan serves every captain; a captain may have his own plan and his own delivery time.
-- * A cycle starts the moment the incentive is activated from the console and runs for one month from that moment
--   (Damascus calendar). The plan and the delivery time are fixed in the cycle when it starts. After its end it waits
--   for review and payout; a new cycle starts only when the console activates it again.
-- * Only the final tier pays: its amount for every delivered order plus its bonus (owner told: bonuses do not add up).
-- Reviews, objections, celebrations and statements follow the cycle instead of the calendar month. Production holds
-- no rows of them yet; the one captain switched on under the monthly settings gets his own plan and a running cycle.
begin;
set local lock_timeout = '5s';

do $guard$
begin
  if exists (select 1 from naturecare_private.captain_incentive_statements) or exists (select 1 from naturecare_private.captain_incentive_reviews)
     or exists (select 1 from naturecare_private.captain_incentive_objections) or exists (select 1 from naturecare_private.captain_incentive_celebrations)
     or exists (select 1 from naturecare_private.captain_incentive_ledger) then
    raise exception 'incentive cycles: month-keyed incentive rows exist; convert them before this migration';
  end if;
end
$guard$;

-- 1) Tiers and plans ----------------------------------------------------------------------------------------------------
create function naturecare_private.incentive_tier_names() returns jsonb
language sql immutable set search_path = '' as $$
  select '[{"key":"bronze","name":"البرونزية","rank":1},{"key":"silver","name":"الفضية","rank":2},
           {"key":"gold","name":"الذهبية","rank":3},{"key":"platinum","name":"البلاتينية","rank":4}]'::jsonb
$$;

-- A plan as the console sends it: the four tiers in order, each with its ratio in percent, its amount per delivered
-- order and its bonus. Returns the plan as stored, or explains what is wrong.
create function naturecare_private.incentive_plan_check(p_tiers jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare names jsonb := naturecare_private.incentive_tier_names(); result jsonb := '[]'::jsonb; t jsonb; i integer;
  mn numeric; po numeric; bo numeric; prev_min numeric := 0; prev_po numeric := 0; prev_bo numeric := 0;
begin
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) <> 4 then
    raise exception 'جدول الباقات يضم البرونزية والفضية والذهبية والبلاتينية بالترتيب'; end if;
  for i in 0..3 loop
    t := p_tiers->i;
    if jsonb_typeof(t) <> 'object' or t->>'key' is distinct from names->i->>'key' then
      raise exception 'جدول الباقات يضم البرونزية والفضية والذهبية والبلاتينية بالترتيب'; end if;
    begin mn := (t->>'min')::numeric; exception when others then mn := null; end;
    if mn is null or mn < 1 or mn > 100 or mn <> round(mn, 1) then
      raise exception 'نسبة الباقة تكون بين 1%% و100%%، بمنزلة عشرية واحدة على الأكثر'; end if;
    if mn <= prev_min then raise exception 'نسبة كل باقة أعلى من التي قبلها'; end if;
    begin po := coalesce((t->>'per_order')::numeric, 0); bo := coalesce((t->>'bonus')::numeric, 0);
    exception when others then po := -1; end;
    if po < 0 or bo < 0 or po <> round(po, 2) or bo <> round(bo, 2) or po > 9999999999.99 or bo > 9999999999.99 then
      raise exception 'المبالغ أرقام موجبة بمنزلتين عشريتين على الأكثر'; end if;
    if po < prev_po or bo < prev_bo then raise exception 'الباقة الأعلى لا تدفع أقل من التي قبلها'; end if;
    result := result || jsonb_build_array(jsonb_build_object('key', names->i->>'key', 'min', mn, 'per_order', po, 'bonus', bo));
    prev_min := mn; prev_po := po; prev_bo := bo;
  end loop;
  return result;
end $$;

-- The plan as the apps read it: names, ranks, the threshold as a fraction (compared before rounding) and in percent.
create function naturecare_private.incentive_plan_tiers(p_tiers jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', n->>'key', 'name', n->>'name', 'rank', (n->>'rank')::int,
      'min', round((t->>'min')::numeric / 100, 4), 'min_percent', (t->>'min')::numeric,
      'per_order', (t->>'per_order')::numeric, 'bonus', (t->>'bonus')::numeric) order by (n->>'rank')::int), '[]'::jsonb)
  from jsonb_array_elements(naturecare_private.incentive_tier_names()) n
  join jsonb_array_elements(coalesce(p_tiers, '[]'::jsonb)) t on t->>'key' = n->>'key'
$$;

create function naturecare_private.incentive_tier_for(p_tiers jsonb, p_ratio numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select t from jsonb_array_elements(naturecare_private.incentive_plan_tiers(p_tiers)) t
  where p_ratio is not null and p_ratio >= (t->>'min')::numeric order by (t->>'rank')::int desc limit 1
$$;

-- The monthly settings paid 40, 60, 80 and 100% of a captain's ceiling at 80, 85, 90 and 95%: the same as a plan.
create function naturecare_private.incentive_cap_plan(p_cap numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_array(
    jsonb_build_object('key', 'bronze', 'min', 80, 'per_order', round(coalesce(p_cap, 0) * 0.4, 2), 'bonus', 0),
    jsonb_build_object('key', 'silver', 'min', 85, 'per_order', round(coalesce(p_cap, 0) * 0.6, 2), 'bonus', 0),
    jsonb_build_object('key', 'gold', 'min', 90, 'per_order', round(coalesce(p_cap, 0) * 0.8, 2), 'bonus', 0),
    jsonb_build_object('key', 'platinum', 'min', 95, 'per_order', round(coalesce(p_cap, 0), 2), 'bonus', 0))
$$;

create function naturecare_private.incentive_plan_pays(p_tiers jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(coalesce(p_tiers, '[]'::jsonb)) t
    where (t->>'per_order')::numeric > 0 or (t->>'bonus')::numeric > 0)
$$;

alter table naturecare_private.incentive_config
  add column tiers jsonb not null default naturecare_private.incentive_cap_plan(0),
  add column note text, add column updated_by uuid, add column updated_by_email text, add column updated_at timestamptz;

create table naturecare_private.captain_incentive_plans (
  captain_id uuid primary key references public.captains(id) on delete cascade,
  tiers jsonb,
  sla_hours integer check (sla_hours is null or sla_hours between 1 and 720),
  note text check (note is null or char_length(note) <= 300),
  updated_by uuid, updated_by_email text,
  updated_at timestamptz not null default now(),
  check (tiers is not null or sla_hours is not null)
);
create table naturecare_private.incentive_plan_log (
  id bigserial primary key,
  captain_id uuid references public.captains(id) on delete cascade,
  before_data jsonb, after_data jsonb,
  note text,
  actor_id uuid, actor_email text,
  at timestamptz not null default now()
);

-- 2) Cycles ------------------------------------------------------------------------------------------------------------
create table naturecare_private.captain_incentive_cycles (
  id uuid primary key default gen_random_uuid(),
  -- His own count: his first cycle is 1, whatever other captains have had.
  cycle_no integer not null check (cycle_no > 0),
  captain_id uuid not null references public.captains(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  tiers jsonb not null,
  plan_source text not null check (plan_source in ('global','captain')),
  sla_hours integer not null check (sla_hours between 0 and 720),
  currency text not null check (char_length(btrim(currency)) between 1 and 12),
  note text check (note is null or char_length(note) <= 300),
  activated_by uuid, activated_by_email text,
  created_at timestamptz not null default now(),
  unique (captain_id, starts_at),
  unique (captain_id, cycle_no)
);
create index captain_incentive_cycles_recent on naturecare_private.captain_incentive_cycles(captain_id, starts_at desc);

-- Numbered per captain on insert (activation holds the captain's row, so two never race for the same number).
create function naturecare_private.incentive_cycle_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cycle_no is null then
    select coalesce(max(c.cycle_no), 0) + 1 into new.cycle_no from naturecare_private.captain_incentive_cycles c where c.captain_id = new.captain_id;
  end if;
  return new;
end $$;
create trigger captain_incentive_cycles_number before insert on naturecare_private.captain_incentive_cycles
  for each row execute function naturecare_private.incentive_cycle_number();

create function naturecare_private.incentive_cycle_end(p_start timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select ((p_start at time zone 'Asia/Damascus') + interval '1 month') at time zone 'Asia/Damascus'
$$;

-- The one captain switched on under the monthly settings keeps his terms: his own plan, and a cycle from the moment
-- his incentive was first switched on this month.
do $convert$
declare r record; cur date := naturecare_private.incentive_month(now()); began timestamptz;
begin
  for r in
    select distinct on (s.captain_id) s.* from naturecare_private.captain_incentive_settings s
    where s.effective_month <= cur order by s.captain_id, s.effective_month desc
  loop
    if not r.enabled or r.cap_amount <= 0 then continue; end if;
    select min(l.at) into began from naturecare_private.captain_incentive_setting_log l
      where l.captain_id = r.captain_id and l.effective_month = r.effective_month;
    began := coalesce(began, r.updated_at);
    insert into naturecare_private.captain_incentive_plans(captain_id, tiers, sla_hours, note, updated_by, updated_by_email, updated_at)
    values (r.captain_id, naturecare_private.incentive_cap_plan(r.cap_amount), nullif(r.sla_hours, 0),
      'من ضبط الحافز الشهري السابق', r.updated_by, r.updated_by_email, r.updated_at);
    insert into naturecare_private.captain_incentive_cycles(captain_id, starts_at, ends_at, tiers, plan_source, sla_hours, currency,
      note, activated_by, activated_by_email)
    values (r.captain_id, began, naturecare_private.incentive_cycle_end(began), naturecare_private.incentive_cap_plan(r.cap_amount),
      'captain', coalesce(r.sla_hours, naturecare_private.incentive_sla_default()), r.currency,
      'من ضبط الحافز الشهري السابق', r.updated_by, r.updated_by_email);
  end loop;
end
$convert$;

-- 3) Reviews, objections, celebrations, statements and the ledger follow the cycle ---------------------------------------
alter table naturecare_private.captain_incentive_reviews drop column month,
  add column cycle_id uuid not null references naturecare_private.captain_incentive_cycles(id) on delete cascade;
alter table naturecare_private.captain_incentive_reviews add primary key (cycle_id, order_id);
alter table naturecare_private.captain_incentive_objections drop column month,
  add column cycle_id uuid not null references naturecare_private.captain_incentive_cycles(id) on delete cascade;
create unique index captain_incentive_objections_open_cycle on naturecare_private.captain_incentive_objections(cycle_id, order_id)
  where status = 'open';
alter table naturecare_private.captain_incentive_celebrations drop column month,
  add column cycle_id uuid not null references naturecare_private.captain_incentive_cycles(id) on delete cascade;
alter table naturecare_private.captain_incentive_celebrations add primary key (cycle_id, tier);
alter table naturecare_private.captain_incentive_statements drop column month, drop column setting_id,
  add column cycle_id uuid not null unique references naturecare_private.captain_incentive_cycles(id),
  add column bonus numeric(14,2) not null default 0;
alter table naturecare_private.captain_incentive_ledger
  add column cycle_id uuid references naturecare_private.captain_incentive_cycles(id);

do $rls$
declare t text;
begin
  foreach t in array array['captain_incentive_plans','incentive_plan_log','captain_incentive_cycles'] loop
    execute format('alter table naturecare_private.%I enable row level security', t);
    execute format('revoke all on naturecare_private.%I from public, anon, authenticated', t);
  end loop;
end
$rls$;

-- 4) The old monthly interface goes ------------------------------------------------------------------------------------
drop function public.captain_incentives(date);
drop function naturecare_private.captain_incentives_before_saved(date);
drop function public.captain_incentive_orders(date, text, integer, integer);
drop function public.captain_incentive_celebration(text);
drop function public.captain_incentive_celebration_seen(date, text, text);
drop function public.captain_incentive_objection(date, uuid, text, uuid);
drop function public.admin_incentive_settings(uuid);
drop function public.admin_incentive_set(uuid, boolean, numeric, text, date, text, integer);
drop function public.admin_incentive_board(date, uuid, text, text, integer, integer);
drop function public.admin_incentive_detail(uuid, date);
drop function public.admin_incentive_orders(uuid, date, text, integer, integer);
drop function public.admin_incentive_review(uuid, date, uuid, text, text);
drop function public.admin_incentive_prepare(uuid, date);
drop function naturecare_private.incentive_board_row(uuid, date);
drop function naturecare_private.incentive_items(uuid, date);
drop function naturecare_private.incentive_month_arg(date);
drop function naturecare_private.incentive_summary(uuid, date, timestamptz);
drop function naturecare_private.incentive_classify(uuid, date, timestamptz);
drop function naturecare_private.incentive_blocking(jsonb);
drop function naturecare_private.incentive_amounts(integer, integer, numeric, boolean);
drop function naturecare_private.incentive_preview(numeric);
drop function naturecare_private.incentive_setting_json(naturecare_private.captain_incentive_settings);
drop function naturecare_private.incentive_setting(uuid, date);
drop function naturecare_private.incentive_tier(numeric);
drop function naturecare_private.incentive_tier_by_key(text);
drop function naturecare_private.incentive_tiers();
drop function naturecare_private.incentive_saved_list(uuid, date);

-- 5) Classification within a cycle ---------------------------------------------------------------------------------------
-- Every delivery order of the captain for the cycle, once, with its class and reason, measured at p_at (now for a
-- running cycle, its end for an ended one). The rules are those of the monthly incentive, with the cycle's own window
-- and delivery time.
create function naturecare_private.incentive_classify(p_cycle uuid, p_at timestamptz)
returns table(order_id uuid, order_no bigint, class text, reason text, auto_class text, section text, ref_at timestamptz,
  due_at timestamptz, area text, status text, last_status text, last_note text, last_at timestamptz, reviewed boolean,
  objection text)
language sql stable security definer set search_path = '' as $$
with b as (
  select c.starts_at s, c.ends_at e, least(p_at, c.ends_at) t, c.sla_hours sla, c.captain_id cap
  from naturecare_private.captain_incentive_cycles c where c.id = p_cycle
),
base as (
  select o.id, o.order_no, o.status, o.created_at, o.delivered_at, o.status_at, o.cancelled_by, o.fulfillment, o.area_id,
    o.restored_at, b.s, b.e, b.t, b.sla, b.cap,
    (o.status = 'delivered' and o.delivered_at >= b.s and o.delivered_at < b.e) as done_in_month,
    (o.status = 'returned' and o.delivered_at >= b.s and o.delivered_at < b.e) as returned_in_month,
    (o.status = 'cancelled' and o.status_at >= b.s and o.status_at < b.e) as cancelled_in_month
  from public.orders o cross join b
  where o.captain_id = b.cap and o.fulfillment_type = 'delivery' and o.order_source is distinct from 'captain_sale'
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
      (select max(h.decided_at) from naturecare_private.order_handoffs h where h.order_id = x.id and h.to_captain = x.cap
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
      when d.done_in_month then 'تسليم معتمد خلال الدورة'
      when d.returned_in_month then 'مرتجع بعد التسليم؛ لا يُحتسب تسليماً'
      when d.cancelled_in_month then case d.cancelled_by when 'admin' then 'ألغته الإدارة' when 'marketer' then 'ألغته المسوّقة'
        when 'system' then 'إلغاء من النظام' else 'إلغاء من الكابتن؛ يُحتسب ما لم تستبعده الإدارة بسبب موثّق' end
      when d.waiting_admin then 'بانتظار قرار الإدارة'
      when d.appointment is not null and d.appointment > d.t then 'موعد متفق عليه مع الزبون'
      when d.effective_due > d.t then case when d.followup_due is not null and d.followup_due = d.effective_due then 'متابعة مجدولة'
        else 'ضمن مهلة التوصيل' end
      when d.effective_due < d.s and not coalesce((d.followup_due >= d.s and d.followup_due < d.t) or (d.anchor >= d.s and d.anchor < d.t), false)
        then 'مرحّل من قبل الدورة بلا موعد صالح؛ حدّد الخطوة التالية'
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
  (select ob.status from naturecare_private.captain_incentive_objections ob where ob.cycle_id = p_cycle
     and ob.order_id = a.id order by ob.created_at desc limit 1) as objection
from auto a
left join naturecare_private.captain_incentive_reviews r on r.cycle_id = p_cycle and r.order_id = a.id
left join lateral (select ev.status, ev.note, ev.created_at from public.order_events ev where ev.order_id = a.id
  order by ev.created_at desc limit 1) le on true
$$;

-- 6) The cycle's numbers -----------------------------------------------------------------------------------------------
create function naturecare_private.incentive_amounts(p_delivered integer, p_denominator integer, p_tiers jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r numeric; t jsonb; per numeric := 0; bonus numeric := 0;
begin
  r := case when coalesce(p_denominator, 0) = 0 then null else p_delivered::numeric / p_denominator end;
  t := naturecare_private.incentive_tier_for(p_tiers, r);
  if t is not null then per := (t->>'per_order')::numeric; bonus := (t->>'bonus')::numeric; end if;
  return jsonb_build_object('ratio', r, 'tier', t, 'per_order', per, 'bonus', bonus,
    'orders_amount', per * coalesce(p_delivered, 0), 'expected', per * coalesce(p_delivered, 0) + bonus);
end $$;

create function naturecare_private.incentive_cycle_json(c naturecare_private.captain_incentive_cycles) returns jsonb
language sql stable set search_path = '' as $$
  select case when c.id is null then null else jsonb_build_object('id', c.id, 'cycle_no', c.cycle_no, 'starts_at', c.starts_at,
    'ends_at', c.ends_at, 'sla_hours', c.sla_hours, 'plan_source', c.plan_source, 'currency', c.currency,
    'running', now() >= c.starts_at and now() < c.ends_at, 'activated_by', c.activated_by_email, 'note', c.note) end
$$;

create function naturecare_private.incentive_summary(p_cycle uuid, p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles;
  d integer := 0; cc integer := 0; l integer := 0; ot integer := 0; ex integer := 0; nr integer := 0; nr_delivered integer := 0;
  obj integer := 0; den integer; am jsonb; tiers jsonb; nxt jsonb; needed integer; fp text; t timestamptz;
begin
  select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle;
  if not found then return null; end if;
  t := least(p_at, cy.ends_at);
  select count(*) filter (where c.class = 'delivered'), count(*) filter (where c.class = 'cancel_counted'),
         count(*) filter (where c.class = 'late'), count(*) filter (where c.class = 'on_time'),
         count(*) filter (where c.class = 'excluded'), count(*) filter (where c.class = 'needs_review'),
         count(*) filter (where c.class = 'needs_review' and c.auto_class in ('needs_review') and c.status in ('delivered','returned')),
         count(*) filter (where c.objection = 'open'),
         md5(coalesce(string_agg(c.order_id::text || ':' || c.class, ',' order by c.order_id), ''))
    into d, cc, l, ot, ex, nr, nr_delivered, obj, fp
    from naturecare_private.incentive_classify(p_cycle, t) c;
  den := d + cc + l;
  am := naturecare_private.incentive_amounts(d, den, cy.tiers);
  tiers := naturecare_private.incentive_plan_tiers(cy.tiers);
  nxt := (select x from jsonb_array_elements(tiers) x
          where (x->>'rank')::int > coalesce((am->'tier'->>'rank')::int, 0) order by (x->>'rank')::int limit 1);
  if nxt is not null and den > 0 then needed := ceil((nxt->>'min')::numeric * den)::int - d; end if;
  return jsonb_build_object(
    'cycle_id', cy.id, 'cycle_no', cy.cycle_no, 'starts_at', cy.starts_at, 'ends_at', cy.ends_at,
    'measured_at', t, 'computed_at', now(), 'open', now() < cy.ends_at,
    'configured', true, 'enabled', true, 'currency', cy.currency, 'sla_hours', cy.sla_hours, 'plan_source', cy.plan_source,
    'delivered', d, 'cancelled', cc, 'late', l, 'denominator', den, 'on_time', ot, 'excluded', ex, 'needs_review', nr,
    'needs_review_delivered', nr_delivered, 'objections', obj,
    'state_reason', case when den = 0 then 'no_orders' when am->'tier' = 'null'::jsonb or am->'tier' is null then 'below_first'
      else 'qualified' end,
    'ratio', am->'ratio',
    'ratio_display', naturecare_private.incentive_percent(d, den),
    'cancel_ratio_display', naturecare_private.incentive_percent(cc, den),
    'late_ratio_display', naturecare_private.incentive_percent(l, den),
    'tier', am->'tier', 'next_tier', nxt,
    'per_order', am->'per_order', 'bonus', am->'bonus', 'orders_amount', am->'orders_amount', 'expected', am->'expected',
    'needed_next', needed, 'next_reachable', needed is not null and needed > 0 and needed <= l,
    'target_first', (tiers->0->>'min')::numeric,
    'fingerprint', md5(fp || ':' || cy.id::text || ':' || cy.tiers::text)
  );
end $$;

-- Cases still under review could change the tier or the amount: the worst case counts them against the captain, the
-- best case counts the delivered ones as deliveries.
create function naturecare_private.incentive_blocking(p_summary jsonb, p_tiers jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d int := (p_summary->>'delivered')::int; den int := (p_summary->>'denominator')::int; nr int := (p_summary->>'needs_review')::int;
  nd int := coalesce((p_summary->>'needs_review_delivered')::int, 0); base numeric; worst numeric; best numeric;
begin
  if coalesce((p_summary->>'objections')::int, 0) > 0 then return true; end if;
  if nr = 0 then return false; end if;
  base := (naturecare_private.incentive_amounts(d, den, p_tiers)->>'expected')::numeric;
  worst := (naturecare_private.incentive_amounts(d, den + nr, p_tiers)->>'expected')::numeric;
  best := (naturecare_private.incentive_amounts(d + nd, den + nd, p_tiers)->>'expected')::numeric;
  return worst <> base or best <> base;
end $$;

create function naturecare_private.incentive_running_cycle(p_captain uuid) returns naturecare_private.captain_incentive_cycles
language sql stable security definer set search_path = '' as $$
  select c.* from naturecare_private.captain_incentive_cycles c
  where c.captain_id = p_captain and c.starts_at <= now() and c.ends_at > now() order by c.starts_at desc limit 1
$$;

create function naturecare_private.incentive_latest_cycle(p_captain uuid) returns naturecare_private.captain_incentive_cycles
language sql stable security definer set search_path = '' as $$
  select c.* from naturecare_private.captain_incentive_cycles c
  where c.captain_id = p_captain and c.starts_at <= now() order by c.starts_at desc limit 1
$$;

-- 7) Celebrations ------------------------------------------------------------------------------------------------------
create or replace function naturecare_private.incentive_evaluate(p_captain uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; s jsonb; rk int; prev numeric; key text;
begin
  if p_captain is null then return; end if;
  cy := naturecare_private.incentive_running_cycle(p_captain);
  if cy.id is null then return; end if;
  perform pg_advisory_xact_lock(61373, hashtext(p_captain::text));
  s := naturecare_private.incentive_summary(cy.id, now());
  if s->'tier' is null or s->'tier' = 'null'::jsonb then return; end if;
  rk := (s->'tier'->>'rank')::int; key := s->'tier'->>'key';
  if exists (select 1 from naturecare_private.captain_incentive_celebrations c where c.cycle_id = cy.id and c.rank >= rk) then return; end if;
  select c.per_order into prev from naturecare_private.captain_incentive_celebrations c where c.cycle_id = cy.id order by c.rank desc limit 1;
  insert into naturecare_private.captain_incentive_celebrations(captain_id, cycle_id, tier, rank, ratio, delivered, denominator,
    per_order, previous_per_order, currency, notified_at)
  values (p_captain, cy.id, key, rk, (s->>'ratio')::numeric, (s->>'delivered')::int, (s->>'denominator')::int,
    (s->>'per_order')::numeric, prev, s->>'currency', now())
  on conflict do nothing;
  if found then
    -- The lock screen sees the tier, never the amount.
    perform public.notify('captain', p_captain, 'incentive_tier', 'success',
      'مبروك يا كابتن! وصلت للباقة ' || (s->'tier'->>'name'),
      'افتح «حوافز التوصيل» لتشاهد حافزك ومتابعاتك', null);
  end if;
end $$;

-- 8) Statements, items and states -----------------------------------------------------------------------------------------
create or replace function naturecare_private.incentive_statement_json(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; cy naturecare_private.captain_incentive_cycles;
  entitled numeric := 0; paid numeric := 0;
begin
  select * into st from naturecare_private.captain_incentive_statements where id = p_id;
  if not found then return null; end if;
  select * into cy from naturecare_private.captain_incentive_cycles where id = st.cycle_id;
  select coalesce(sum(amount) filter (where kind in ('accrual','adjustment')), 0), coalesce(sum(amount) filter (where kind = 'payout'), 0)
    into entitled, paid from naturecare_private.captain_incentive_ledger where statement_id = st.id;
  return jsonb_build_object('id', st.id, 'statement_no', st.statement_no, 'captain_id', st.captain_id,
    'cycle_id', cy.id, 'cycle_no', cy.cycle_no, 'starts_at', cy.starts_at, 'ends_at', cy.ends_at,
    'status', case when st.status = 'approved' and entitled > 0 and paid >= entitled then 'paid' else st.status end,
    'summary', st.summary, 'fingerprint', st.fingerprint, 'tier', st.tier, 'per_order', st.per_order, 'bonus', st.bonus,
    'amount', st.amount, 'currency', st.currency, 'prepared_at', st.prepared_at, 'approved_at', st.approved_at,
    'approved_by', st.approved_by_email,
    'blocking', st.status = 'review' and naturecare_private.incentive_blocking(st.summary, cy.tiers),
    'entitled', entitled, 'paid', paid, 'remaining', greatest(entitled - paid, 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'entry_no', l.entry_no, 'kind', l.kind, 'method', l.method,
        'amount', l.amount, 'currency', l.currency, 'reference', l.reference, 'paid_on', l.paid_on::text, 'note', l.note,
        'actor', l.actor_email, 'created_at', l.created_at) order by l.entry_no)
      from naturecare_private.captain_incentive_ledger l where l.statement_id = st.id), '[]'::jsonb));
end $$;

create function naturecare_private.incentive_items(p_cycle uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare snap jsonb;
begin
  select s.orders into snap from naturecare_private.captain_incentive_statements s where s.cycle_id = p_cycle and s.status = 'approved';
  if snap is not null then return snap; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('order_id', c.order_id, 'order_no', c.order_no, 'class', c.class,
      'reason', c.reason, 'auto_class', c.auto_class, 'section', c.section, 'ref_at', c.ref_at, 'due_at', c.due_at, 'area', c.area,
      'status', c.status, 'last_status', c.last_status, 'last_note', c.last_note, 'last_at', c.last_at, 'reviewed', c.reviewed,
      'objection', c.objection))
    from naturecare_private.incentive_classify(p_cycle, now()) c), '[]'::jsonb);
end $$;

-- open (running), ready (ended, no statement yet), review, approved, paid.
create function naturecare_private.incentive_cycle_state(p_cycle uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; st uuid;
begin
  select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle;
  if not found then return null; end if;
  if now() < cy.ends_at then return 'open'; end if;
  select id into st from naturecare_private.captain_incentive_statements where cycle_id = p_cycle;
  if st is null then return 'ready'; end if;
  return naturecare_private.incentive_statement_json(st)->>'status';
end $$;

-- The saved orders of a period, still delivered (a return takes one out, as it takes the delivery out).
create function naturecare_private.incentive_saved_list(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('count', count(*), 'orders', coalesce(jsonb_agg(jsonb_build_object(
      'order_id', o.id, 'order_no', o.order_no, 'delivered_at', o.delivered_at, 'stall', s.stall,
      'stall_label', naturecare_private.incentive_saved_label(s.stall)) order by o.delivered_at desc), '[]'::jsonb))
  from naturecare_private.incentive_saved_orders s join public.orders o on o.id = s.order_id
  where s.captain_id = p_captain and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to
$$;

-- A saved order belongs to a cycle: without a running incentive there is nothing to count it in.
create or replace function naturecare_private.incentive_saved_record() returns trigger
language plpgsql security definer set search_path = '' as $$
declare stall text; at timestamptz;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' and new.captain_id is not null
     and new.fulfillment_type = 'delivery' and new.order_source is distinct from 'captain_sale' then
    at := coalesce(new.delivered_at, now());
    if not exists (select 1 from naturecare_private.captain_incentive_cycles c
        where c.captain_id = new.captain_id and c.starts_at <= at and c.ends_at > at) then return null; end if;
    stall := naturecare_private.incentive_saved_reason(new.id, new.captain_id, at);
    if stall is not null then
      insert into naturecare_private.incentive_saved_orders(order_id, captain_id, stall)
      values (new.id, new.captain_id, stall) on conflict (order_id) do nothing;
    end if;
  end if;
  return null;
end $$;

-- 9) Captain reads and actions -------------------------------------------------------------------------------------------
create function public.captain_incentives(p_cycle uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); cy naturecare_private.captain_incentive_cycles;
  st naturecare_private.captain_incentive_statements; summ jsonb; sj jsonb; state text;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if p_cycle is null then cy := naturecare_private.incentive_latest_cycle(cap);
  else
    select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle and captain_id = cap;
    if not found then raise exception 'دورة الحوافز غير موجودة'; end if;
  end if;
  if cy.id is null then
    return jsonb_build_object('state', 'inactive', 'cycle', null, 'summary', null, 'statement', null, 'ledger', null,
      'tiers', '[]'::jsonb, 'history', '[]'::jsonb, 'objections', '[]'::jsonb, 'saved', null);
  end if;
  if now() < cy.ends_at then perform naturecare_private.incentive_evaluate(cap); end if;
  select * into st from naturecare_private.captain_incentive_statements where cycle_id = cy.id;
  if st.id is not null and st.status = 'approved' then summ := st.summary; else summ := naturecare_private.incentive_summary(cy.id, now()); end if;
  sj := case when st.id is null then null else naturecare_private.incentive_statement_json(st.id) end;
  state := case when now() < cy.ends_at then 'open' when sj is null then 'ready' else sj->>'status' end;
  -- The captain reads his cycle without the administration's side of it: who activated it and its note.
  return jsonb_build_object('cycle', naturecare_private.incentive_cycle_json(cy) - 'activated_by' - 'note', 'state', state,
    'summary', summ - 'fingerprint',
    'statement', case when sj is null then null else sj - 'summary' - 'entries' - 'fingerprint' - 'captain_id' end,
    'ledger', jsonb_build_object('entitled', coalesce((sj->>'entitled')::numeric, 0), 'paid', coalesce((sj->>'paid')::numeric, 0),
       'remaining', coalesce((sj->>'remaining')::numeric, 0),
       'payments', coalesce((select jsonb_agg(e - 'actor') from jsonb_array_elements(sj->'entries') e where e->>'kind' = 'payout'), '[]'::jsonb)),
    'tiers', naturecare_private.incentive_plan_tiers(cy.tiers),
    'history', coalesce((select jsonb_agg(h order by (h->>'starts_at')::timestamptz desc) from (
        select naturecare_private.incentive_cycle_json(c) - 'activated_by' - 'note' || jsonb_build_object('state', naturecare_private.incentive_cycle_state(c.id),
          'tier', s.tier, 'per_order', s.per_order, 'bonus', s.bonus, 'amount', s.amount, 'paid', (x->>'paid')::numeric,
          'ratio_display', s.summary->'ratio_display') h
        from naturecare_private.captain_incentive_cycles c
        left join naturecare_private.captain_incentive_statements s on s.cycle_id = c.id
        left join lateral (select naturecare_private.incentive_statement_json(s.id) x) j on s.id is not null
        where c.captain_id = cap and c.starts_at <= now() order by c.starts_at desc limit 12) q), '[]'::jsonb),
    'objections', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.order_id, 'status', o.status, 'note', o.note,
        'decision', o.decision, 'created_at', o.created_at) order by o.created_at desc)
      from naturecare_private.captain_incentive_objections o where o.cycle_id = cy.id), '[]'::jsonb),
    'saved', naturecare_private.incentive_saved_list(cap, cy.starts_at, cy.ends_at));
end $$;

create function public.captain_incentive_orders(p_cycle uuid, p_group text, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id();
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if not exists (select 1 from naturecare_private.captain_incentive_cycles where id = p_cycle and captain_id = cap) then
    raise exception 'دورة الحوافز غير موجودة'; end if;
  return naturecare_private.incentive_page(naturecare_private.incentive_items(p_cycle), p_group, p_limit, p_offset)
    || jsonb_build_object('cycle_id', p_cycle);
end $$;

-- The celebration to show now, if any: the highest tier reached in the running cycle and still deserved, not shown
-- yet. Claiming it holds it for this device for two minutes, so two phones of the same captain do not both show it.
create function public.captain_incentive_celebration(p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); cy naturecare_private.captain_incentive_cycles; s jsonb;
  c naturecare_private.captain_incentive_celebrations; dev text := left(coalesce(nullif(btrim(p_device), ''), 'device'), 80);
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  perform naturecare_private.incentive_evaluate(cap);
  cy := naturecare_private.incentive_running_cycle(cap);
  if cy.id is null then return null; end if;
  s := naturecare_private.incentive_summary(cy.id, now());
  if s->'tier' is null or s->'tier' = 'null'::jsonb then return null; end if;
  select * into c from naturecare_private.captain_incentive_celebrations x
    where x.cycle_id = cy.id and x.shown_at is null and x.rank <= (s->'tier'->>'rank')::int
      and (x.claimed_at is null or x.claimed_at < now() - interval '2 minutes' or x.claimed_device = dev)
    order by x.rank desc limit 1 for update skip locked;
  if not found then return null; end if;
  -- Another device holding a higher pending celebration also holds the lower ones.
  if exists (select 1 from naturecare_private.captain_incentive_celebrations x where x.cycle_id = cy.id
      and x.shown_at is null and x.rank > c.rank and x.claimed_at >= now() - interval '2 minutes' and x.claimed_device <> dev) then
    return null; end if;
  update naturecare_private.captain_incentive_celebrations set claimed_at = now(), claimed_device = dev
    where cycle_id = cy.id and tier = c.tier;
  return jsonb_build_object('cycle_id', cy.id,
    'tier', (select t from jsonb_array_elements(naturecare_private.incentive_plan_tiers(cy.tiers)) t where t->>'key' = c.tier),
    'first', not exists (select 1 from naturecare_private.captain_incentive_celebrations x where x.cycle_id = cy.id and x.rank < c.rank),
    'ratio_display', s->'ratio_display', 'delivered', s->'delivered', 'denominator', s->'denominator',
    'per_order', s->'per_order', 'bonus', s->'bonus', 'previous_per_order', c.previous_per_order,
    'expected', s->'expected', 'currency', s->'currency', 'ends_at', cy.ends_at);
end $$;

create function public.captain_incentive_celebration_seen(p_cycle uuid, p_tier text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); rk int; n int;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  select rank into rk from naturecare_private.captain_incentive_celebrations where captain_id = cap and cycle_id = p_cycle and tier = p_tier;
  if rk is null then raise exception 'لا توجد تهنئة بهذه الباقة'; end if;
  update naturecare_private.captain_incentive_celebrations set shown_at = now(), shown_device = left(coalesce(p_device, 'device'), 80)
    where cycle_id = p_cycle and tier = p_tier and shown_at is null;
  get diagnostics n = row_count;
  update naturecare_private.captain_incentive_celebrations set shown_at = now(), handled_with = p_tier
    where cycle_id = p_cycle and rank < rk and shown_at is null;
  return jsonb_build_object('cycle_id', p_cycle, 'tier', p_tier, 'already', n = 0);
end $$;

-- An objection keeps the classification until the administration decides it.
create function public.captain_incentive_objection(p_cycle uuid, p_order uuid, p_note text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); o naturecare_private.captain_incentive_objections; cls text;
  v_note text := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if p_request is null then raise exception 'مرجع الطلب مطلوب'; end if;
  select * into o from naturecare_private.captain_incentive_objections where id = p_request;
  if found then
    if o.captain_id <> cap or o.order_id <> p_order or o.note <> v_note then raise exception 'مرجع الطلب مستخدم لطلب آخر'; end if;
    return jsonb_build_object('id', o.id, 'order_id', o.order_id, 'status', o.status, 'note', o.note);
  end if;
  if not exists (select 1 from naturecare_private.captain_incentive_cycles where id = p_cycle and captain_id = cap) then
    raise exception 'دورة الحوافز غير موجودة'; end if;
  if length(v_note) not between 3 and 500 then raise exception 'اكتب سبب طلب المراجعة (3 أحرف على الأقل)'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_statements where cycle_id = p_cycle and status = 'approved') then
    raise exception 'كشف هذه الدورة معتمد؛ راسل الإدارة لتسوية لاحقة'; end if;
  select c.class into cls from naturecare_private.incentive_classify(p_cycle, now()) c where c.order_id = p_order;
  if cls is null then raise exception 'الطلب ليس ضمن حوافز هذه الدورة'; end if;
  if cls not in ('cancel_counted','late','needs_review') then raise exception 'هذا الطلب لا يُحتسب عليك'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_objections where cycle_id = p_cycle and order_id = p_order and status = 'open') then
    raise exception 'طلب المراجعة مفتوح لهذا الطلب'; end if;
  insert into naturecare_private.captain_incentive_objections(id, captain_id, cycle_id, order_id, note)
  values (p_request, cap, p_cycle, p_order, v_note) returning * into o;
  return jsonb_build_object('id', o.id, 'order_id', o.order_id, 'status', o.status, 'note', o.note);
end $$;

-- «أنقذت طلباً اليوم» counts the saved orders of the cycle.
create or replace function public.captain_saved_order(p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); dev text := left(coalesce(nullif(btrim(p_device), ''), 'device'), 80);
  since timestamptz := naturecare_private.day_start(naturecare_private.today()); rows jsonb; n integer;
  cy naturecare_private.captain_incentive_cycles;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if exists (select 1 from naturecare_private.incentive_saved_orders s where s.captain_id = cap and s.saved_at >= since
      and s.shown_at is null and s.claimed_at >= now() - interval '2 minutes' and s.claimed_device <> dev) then
    return null; end if;
  update naturecare_private.incentive_saved_orders s set claimed_at = now(), claimed_device = dev
    from public.orders o
    where o.id = s.order_id and o.status = 'delivered' and s.captain_id = cap and s.saved_at >= since and s.shown_at is null;
  select count(*), jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'stall', s.stall,
      'stall_label', naturecare_private.incentive_saved_label(s.stall), 'delivered_at', o.delivered_at) order by s.saved_at)
    into n, rows
    from naturecare_private.incentive_saved_orders s join public.orders o on o.id = s.order_id
    where s.captain_id = cap and s.saved_at >= since and s.shown_at is null and s.claimed_device = dev and o.status = 'delivered';
  if n = 0 then return null; end if;
  cy := naturecare_private.incentive_latest_cycle(cap);
  return jsonb_build_object('count', n, 'orders', rows,
    'title', case when n = 1 then 'أنقذت طلباً اليوم' when n = 2 then 'أنقذت طلبين اليوم'
      when n <= 10 then 'أنقذت ' || n || ' طلبات اليوم' else 'أنقذت ' || n || ' طلباً اليوم' end,
    'body', case when n = 1 then 'تعثّر الطلب #' || (rows->0->>'order_no') || ' (' || (rows->0->>'stall_label') || ')، فتابعته حتى سلّمته.'
      else 'تعثّرت هذه الطلبات، فتابعتها حتى سلّمتها.' end
      || ' يُحتسب كل طلب تسليماً واحداً في حافز دورتك.',
    'cycle_count', case when cy.id is null then n
      else (naturecare_private.incentive_saved_list(cap, cy.starts_at, cy.ends_at)->>'count')::integer end);
end $$;

-- 10) Console: the settings section --------------------------------------------------------------------------------------
create function naturecare_private.incentive_plan_state(p_tiers jsonb, p_sla integer) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('tiers', naturecare_private.incentive_plan_tiers(p_tiers), 'sla_hours', p_sla)
$$;

create function public.admin_incentive_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cfg naturecare_private.incentive_config;
begin
  perform naturecare_private.incentives_require(false);
  select * into cfg from naturecare_private.incentive_config where id;
  return jsonb_build_object('tiers', naturecare_private.incentive_plan_tiers(cfg.tiers), 'sla_hours', cfg.sla_hours,
    'currency', naturecare_private.currency_label(), 'note', cfg.note, 'updated_by', cfg.updated_by_email, 'updated_at', cfg.updated_at,
    'pays', naturecare_private.incentive_plan_pays(cfg.tiers),
    'can_edit', naturecare_private.incentives_access(true),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('captain_id', c.id, 'name', c.name, 'phone', c.phone, 'active', c.active,
        'province', p.name, 'custom', cp.captain_id is not null,
        'tiers', case when cp.tiers is null then null else naturecare_private.incentive_plan_tiers(cp.tiers) end,
        'sla_hours', cp.sla_hours, 'note', cp.note, 'updated_by', cp.updated_by_email, 'updated_at', cp.updated_at,
        'cycle', case when cy.id is null then null
          else naturecare_private.incentive_cycle_json(cy) || jsonb_build_object('state', naturecare_private.incentive_cycle_state(cy.id)) end,
        'can_activate', c.active and (cy.id is null or cy.ends_at <= now())) order by c.name)
      from public.captains c
      left join public.warehouses w on w.id = c.warehouse_id
      left join public.delivery_provinces p on p.id = w.province_id
      left join naturecare_private.captain_incentive_plans cp on cp.captain_id = c.id
      left join lateral (select x.* from naturecare_private.captain_incentive_cycles x where x.captain_id = c.id
        order by x.starts_at desc limit 1) cy on true
      where c.active or cp.captain_id is not null or cy.id is not null), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'captain_id', l.captain_id,
        'captain', (select name from public.captains where id = l.captain_id), 'before', l.before_data, 'after', l.after_data,
        'note', l.note, 'actor', l.actor_email, 'at', l.at) order by l.id desc)
      from (select * from naturecare_private.incentive_plan_log order by id desc limit 40) l), '[]'::jsonb));
end $$;

create function public.admin_incentive_plan_set(p_tiers jsonb, p_sla_hours integer, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg naturecare_private.incentive_config; checked jsonb; actor text := auth.jwt()->>'email';
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 300), '');
begin
  perform naturecare_private.incentives_require(true);
  checked := naturecare_private.incentive_plan_check(p_tiers);
  if p_sla_hours is null or p_sla_hours not between 1 and 720 then raise exception 'مهلة التوصيل تكون بين ساعة واحدة و720 ساعة'; end if;
  select * into cfg from naturecare_private.incentive_config where id for update;
  update naturecare_private.incentive_config set tiers = checked, sla_hours = p_sla_hours, note = v_note,
    updated_by = public.current_business_auth_id(), updated_by_email = actor, updated_at = now() where id;
  insert into naturecare_private.incentive_plan_log(captain_id, before_data, after_data, note, actor_id, actor_email)
  values (null, naturecare_private.incentive_plan_state(cfg.tiers, cfg.sla_hours), naturecare_private.incentive_plan_state(checked, p_sla_hours),
    v_note, public.current_business_auth_id(), actor);
  return public.admin_incentive_plan();
end $$;

-- A captain's own plan, his own delivery time, or both. Both left out: he follows the shared plan again.
create function public.admin_incentive_captain_plan_set(p_captain uuid, p_tiers jsonb, p_sla_hours integer, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior naturecare_private.captain_incentive_plans; checked jsonb; actor text := auth.jwt()->>'email';
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 300), '');
begin
  perform naturecare_private.incentives_require(true);
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'الكابتن غير موجود'; end if;
  if p_tiers is not null and p_tiers <> 'null'::jsonb then checked := naturecare_private.incentive_plan_check(p_tiers); end if;
  if p_sla_hours is not null and p_sla_hours not between 1 and 720 then raise exception 'مهلة التوصيل تكون بين ساعة واحدة و720 ساعة'; end if;
  select * into prior from naturecare_private.captain_incentive_plans where captain_id = p_captain;
  if checked is null and p_sla_hours is null then
    delete from naturecare_private.captain_incentive_plans where captain_id = p_captain;
  else
    insert into naturecare_private.captain_incentive_plans(captain_id, tiers, sla_hours, note, updated_by, updated_by_email)
    values (p_captain, checked, p_sla_hours, v_note, public.current_business_auth_id(), actor)
    on conflict (captain_id) do update set tiers = excluded.tiers, sla_hours = excluded.sla_hours, note = excluded.note,
      updated_by = excluded.updated_by, updated_by_email = excluded.updated_by_email, updated_at = now();
  end if;
  insert into naturecare_private.incentive_plan_log(captain_id, before_data, after_data, note, actor_id, actor_email)
  values (p_captain,
    case when prior.captain_id is null then null else naturecare_private.incentive_plan_state(prior.tiers, prior.sla_hours) end,
    case when checked is null and p_sla_hours is null then null else naturecare_private.incentive_plan_state(checked, p_sla_hours) end,
    v_note, public.current_business_auth_id(), actor);
  return public.admin_incentive_plan();
end $$;

-- Starts a cycle now for each captain chosen, with the plan and the delivery time that apply to him at this moment.
-- A captain whose cycle has not ended yet keeps it; the answer says who started and who did not, and why.
create function public.admin_incentive_activate(p_captains uuid[], p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg naturecare_private.incentive_config; cid uuid; c public.captains; cp naturecare_private.captain_incentive_plans;
  running naturecare_private.captain_incentive_cycles; cy naturecare_private.captain_incentive_cycles; tiers jsonb;
  started jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; actor text := auth.jwt()->>'email';
  v_note text := nullif(left(regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g'), 300), '');
begin
  perform naturecare_private.incentives_require(true);
  if p_captains is null or cardinality(p_captains) = 0 then raise exception 'اختر كابتناً واحداً على الأقل'; end if;
  if cardinality(p_captains) > 500 then raise exception 'فعّل 500 كابتن على الأكثر في المرة الواحدة'; end if;
  select * into cfg from naturecare_private.incentive_config where id;
  for cid in select distinct x from unnest(p_captains) x where x is not null order by 1 loop
    select * into c from public.captains where id = cid for update;
    if not found then
      skipped := skipped || jsonb_build_array(jsonb_build_object('captain_id', cid, 'reason', 'missing', 'message', 'الكابتن غير موجود'));
      continue;
    end if;
    if not c.active then
      skipped := skipped || jsonb_build_array(jsonb_build_object('captain_id', cid, 'name', c.name, 'reason', 'inactive',
        'message', 'حساب الكابتن موقوف'));
      continue;
    end if;
    running := naturecare_private.incentive_running_cycle(cid);
    if running.id is not null then
      skipped := skipped || jsonb_build_array(jsonb_build_object('captain_id', cid, 'name', c.name, 'reason', 'running',
        'cycle_id', running.id, 'ends_at', running.ends_at, 'message', 'دورته الحالية لم تنتهِ بعد'));
      continue;
    end if;
    select * into cp from naturecare_private.captain_incentive_plans where captain_id = cid;
    tiers := coalesce(cp.tiers, cfg.tiers);
    if not naturecare_private.incentive_plan_pays(tiers) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('captain_id', cid, 'name', c.name, 'reason', 'no_amounts',
        'message', 'جدول الباقات بلا مبالغ؛ اضبطه قبل التفعيل'));
      continue;
    end if;
    insert into naturecare_private.captain_incentive_cycles(captain_id, starts_at, ends_at, tiers, plan_source, sla_hours, currency,
      note, activated_by, activated_by_email)
    values (cid, now(), naturecare_private.incentive_cycle_end(now()), tiers, case when cp.tiers is null then 'global' else 'captain' end,
      coalesce(cp.sla_hours, cfg.sla_hours), naturecare_private.currency_label(), v_note, public.current_business_auth_id(), actor)
    returning * into cy;
    started := started || jsonb_build_array(jsonb_build_object('captain_id', cid, 'name', c.name, 'cycle_id', cy.id,
      'cycle_no', cy.cycle_no, 'starts_at', cy.starts_at, 'ends_at', cy.ends_at));
    perform public.notify('captain', cid, 'incentive_cycle', 'success', 'بدأت دورة حوافز التوصيل',
      'تمتد شهراً من اليوم. افتح «حوافز التوصيل» لتعرف الباقات وما تحتاجه لبلوغها', null);
  end loop;
  return jsonb_build_object('started', started, 'skipped', skipped);
end $$;

-- 11) Console: the follow-up section -------------------------------------------------------------------------------------
create function naturecare_private.incentive_board_row(p_cycle uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; st naturecare_private.captain_incentive_statements; s jsonb; sj jsonb;
begin
  select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle;
  if not found then return null; end if;
  select * into st from naturecare_private.captain_incentive_statements where cycle_id = p_cycle;
  s := case when st.status = 'approved' then st.summary else naturecare_private.incentive_summary(p_cycle, now()) end;
  sj := case when st.id is null then null else naturecare_private.incentive_statement_json(st.id) end;
  return (select jsonb_build_object('captain_id', c.id, 'name', c.name, 'active', c.active,
      'province_id', w.province_id, 'province', p.name,
      'cycle', naturecare_private.incentive_cycle_json(cy),
      'state', case when now() < cy.ends_at then 'open' when sj is null then 'ready' else sj->>'status' end,
      'statement_id', st.id, 'entitled', coalesce((sj->>'entitled')::numeric, 0), 'paid', coalesce((sj->>'paid')::numeric, 0),
      'remaining', coalesce((sj->>'remaining')::numeric, 0)) || (s - 'fingerprint')
    from public.captains c left join public.warehouses w on w.id = c.warehouse_id
    left join public.delivery_provinces p on p.id = w.province_id where c.id = cy.captain_id);
end $$;

create function public.admin_incentive_board(p_status text default null, p_province uuid default null, p_query text default null,
  p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare rows jsonb; filtered jsonb; lim int := least(greatest(coalesce(p_limit, 50), 1), 200); off int := greatest(coalesce(p_offset, 0), 0);
  q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  perform naturecare_private.incentives_require(false);
  if p_status is not null and p_status not in ('open','ready','review','approved','paid','needs_review','qualified') then
    raise exception 'حالة غير معروفة'; end if;
  -- Each captain's latest cycle, and beside it any earlier one that ended and is not paid yet: a captain switched on again
  -- before his payout keeps that payout in sight.
  select coalesce(jsonb_agg(naturecare_private.incentive_board_row(cy.id) order by c.name, cy.starts_at desc), '[]'::jsonb) into rows
    from public.captains c
    join naturecare_private.captain_incentive_cycles cy on cy.captain_id = c.id and cy.starts_at <= now()
    where (cy.id = (select x.id from naturecare_private.captain_incentive_cycles x where x.captain_id = c.id and x.starts_at <= now()
        order by x.starts_at desc limit 1)
      or naturecare_private.incentive_cycle_state(cy.id) in ('ready','review','approved'))
      and (q is null or c.name ilike '%' || q || '%' or c.phone like '%' || q || '%')
      and (p_province is null or exists (select 1 from public.warehouses w where w.id = c.warehouse_id and w.province_id = p_province));
  select coalesce(jsonb_agg(r), '[]'::jsonb) into filtered from jsonb_array_elements(rows) r
    where p_status is null or case p_status
      when 'needs_review' then (r->>'needs_review')::int > 0 or (r->>'objections')::int > 0
      when 'qualified' then r->'tier' is not null and r->'tier' <> 'null'::jsonb
      else r->>'state' = p_status end;
  return jsonb_build_object('total', jsonb_array_length(filtered), 'offset', off, 'limit', lim,
    'can_edit', naturecare_private.incentives_access(true), 'can_pay', naturecare_private.incentives_pay_access(),
    'rows', coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(filtered) with ordinality x(e, n) where n > off and n <= off + lim), '[]'::jsonb),
    'totals', jsonb_build_object(
      'expected', coalesce((select jsonb_object_agg(cur, amt) from (select r->>'currency' cur, sum((r->>'expected')::numeric) amt
          from jsonb_array_elements(filtered) r where r->>'state' in ('open','ready','review') group by r->>'currency') t), '{}'::jsonb),
      'entitled', coalesce((select sum((r->>'entitled')::numeric) from jsonb_array_elements(filtered) r), 0),
      'paid', coalesce((select sum((r->>'paid')::numeric) from jsonb_array_elements(filtered) r), 0),
      'states', (select jsonb_build_object('open', count(*) filter (where r->>'state' = 'open'),
          'ready', count(*) filter (where r->>'state' = 'ready'), 'review', count(*) filter (where r->>'state' = 'review'),
          'approved', count(*) filter (where r->>'state' = 'approved'), 'paid', count(*) filter (where r->>'state' = 'paid'))
        from jsonb_array_elements(rows) r),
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

create function public.admin_incentive_detail(p_captain uuid, p_cycle uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; st uuid;
begin
  perform naturecare_private.incentives_require(false);
  if p_cycle is null then cy := naturecare_private.incentive_latest_cycle(p_captain);
  else select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle and captain_id = p_captain; end if;
  if cy.id is null then raise exception 'لا دورات حوافز لهذا الكابتن'; end if;
  select id into st from naturecare_private.captain_incentive_statements where cycle_id = cy.id;
  return naturecare_private.incentive_board_row(cy.id) || jsonb_build_object(
    'tiers', naturecare_private.incentive_plan_tiers(cy.tiers),
    'cycles', coalesce((select jsonb_agg(naturecare_private.incentive_cycle_json(x)
        || jsonb_build_object('state', naturecare_private.incentive_cycle_state(x.id)) order by x.starts_at desc)
      from naturecare_private.captain_incentive_cycles x where x.captain_id = p_captain and x.starts_at <= now()), '[]'::jsonb),
    'statement', case when st is null then null else naturecare_private.incentive_statement_json(st) - 'summary' end,
    'objections', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_id', o.order_id,
        'order_no', (select order_no from public.orders where id = o.order_id), 'note', o.note, 'status', o.status,
        'decision', o.decision, 'created_at', o.created_at, 'decided_at', o.decided_at) order by o.created_at desc)
      from naturecare_private.captain_incentive_objections o where o.cycle_id = cy.id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('order_id', r.order_id, 'order_no', (select order_no from public.orders where id = r.order_id),
        'class', r.class, 'reason', r.reason, 'actor', r.actor_email, 'at', r.at) order by r.at desc)
      from naturecare_private.captain_incentive_reviews r where r.cycle_id = cy.id), '[]'::jsonb),
    'can_edit', naturecare_private.incentives_access(true), 'can_pay', naturecare_private.incentives_pay_access());
end $$;

create function public.admin_incentive_orders(p_cycle uuid, p_group text, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cap uuid;
begin
  perform naturecare_private.incentives_require(false);
  select captain_id into cap from naturecare_private.captain_incentive_cycles where id = p_cycle;
  if cap is null then raise exception 'دورة الحوافز غير موجودة'; end if;
  return naturecare_private.incentive_page(naturecare_private.incentive_items(p_cycle), p_group, p_limit, p_offset)
    || jsonb_build_object('cycle_id', p_cycle, 'captain_id', cap);
end $$;

create function public.admin_incentive_review(p_cycle uuid, p_order uuid, p_class text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; v_reason text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
  actor text := auth.jwt()->>'email';
begin
  perform naturecare_private.incentives_require(true);
  select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle;
  if not found then raise exception 'دورة الحوافز غير موجودة'; end if;
  if p_class not in ('delivered','cancel_counted','late','on_time','excluded') then raise exception 'تصنيف غير معروف'; end if;
  if length(v_reason) not between 3 and 300 then raise exception 'اكتب سبب التصنيف (3 أحرف على الأقل)'; end if;
  if exists (select 1 from naturecare_private.captain_incentive_statements where cycle_id = p_cycle and status = 'approved') then
    raise exception 'الكشف معتمد؛ التصحيح يكون بقيد تسوية'; end if;
  if not exists (select 1 from naturecare_private.incentive_classify(p_cycle, now()) c where c.order_id = p_order) then
    raise exception 'الطلب ليس ضمن هذه الدورة'; end if;
  insert into naturecare_private.captain_incentive_reviews(captain_id, cycle_id, order_id, class, reason, actor_id, actor_email)
  values (cy.captain_id, p_cycle, p_order, p_class, v_reason, public.current_business_auth_id(), actor)
  on conflict (cycle_id, order_id) do update set class = excluded.class, reason = excluded.reason,
    actor_id = excluded.actor_id, actor_email = excluded.actor_email, at = now();
  update naturecare_private.captain_incentive_objections set status = 'decided', decision = v_reason, decided_at = now()
    where cycle_id = p_cycle and order_id = p_order and status = 'open';
  if now() < cy.ends_at then perform naturecare_private.incentive_evaluate(cy.captain_id); end if;
  return naturecare_private.incentive_summary(p_cycle, now());
end $$;

-- A statement for an ended cycle: prepared (or refreshed) for review, then approved once.
create function public.admin_incentive_prepare(p_cycle uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cy naturecare_private.captain_incentive_cycles; s jsonb; st naturecare_private.captain_incentive_statements;
begin
  perform naturecare_private.incentives_require(true);
  select * into cy from naturecare_private.captain_incentive_cycles where id = p_cycle for update;
  if not found then raise exception 'دورة الحوافز غير موجودة'; end if;
  if now() < cy.ends_at then raise exception 'يُعدّ الكشف بعد نهاية الدورة'; end if;
  select * into st from naturecare_private.captain_incentive_statements where cycle_id = p_cycle;
  if st.status = 'approved' then return naturecare_private.incentive_statement_json(st.id); end if;
  s := naturecare_private.incentive_summary(p_cycle, now());
  insert into naturecare_private.captain_incentive_statements(captain_id, cycle_id, status, summary, orders, fingerprint,
    tier, per_order, bonus, amount, currency, prepared_by)
  values (cy.captain_id, p_cycle, 'review', s, naturecare_private.incentive_items(p_cycle), s->>'fingerprint',
    s->'tier'->>'key', (s->>'per_order')::numeric, (s->>'bonus')::numeric, (s->>'expected')::numeric, s->>'currency',
    public.current_business_auth_id())
  on conflict (cycle_id) do update set summary = excluded.summary, orders = excluded.orders, fingerprint = excluded.fingerprint,
    tier = excluded.tier, per_order = excluded.per_order, bonus = excluded.bonus, amount = excluded.amount,
    currency = excluded.currency, prepared_by = excluded.prepared_by, prepared_at = now()
  returning * into st;
  return naturecare_private.incentive_statement_json(st.id);
end $$;

create or replace function public.admin_incentive_approve(p_statement uuid, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; cy naturecare_private.captain_incentive_cycles; live jsonb;
  actor text := auth.jwt()->>'email';
begin
  perform naturecare_private.incentives_require(true);
  select * into st from naturecare_private.captain_incentive_statements where id = p_statement for update;
  if not found then raise exception 'الكشف غير موجود'; end if;
  if st.status = 'approved' then return naturecare_private.incentive_statement_json(st.id); end if;
  select * into cy from naturecare_private.captain_incentive_cycles where id = st.cycle_id;
  live := naturecare_private.incentive_summary(st.cycle_id, now());
  if p_fingerprint is distinct from st.fingerprint or live->>'fingerprint' is distinct from st.fingerprint then
    raise exception 'تغيّرت بيانات الكشف بعد المعاينة؛ أعد المعاينة قبل الاعتماد' using errcode = 'P0409';
  end if;
  if naturecare_private.incentive_blocking(st.summary, cy.tiers) then
    raise exception 'حالات قيد المراجعة أو اعتراضات مفتوحة تغيّر الباقة أو المبلغ؛ احسمها قبل الاعتماد';
  end if;
  update naturecare_private.captain_incentive_statements set status = 'approved', approved_at = now(),
    approved_by = public.current_business_auth_id(), approved_by_email = actor where id = st.id;
  if st.amount > 0 then
    insert into naturecare_private.captain_incentive_ledger(id, captain_id, month, cycle_id, statement_id, kind, amount, currency,
      dedupe_key, note, actor_id, actor_email)
    values (gen_random_uuid(), st.captain_id, naturecare_private.incentive_month(cy.starts_at), cy.id, st.id, 'accrual', st.amount,
      st.currency, 'incentive-accrual:' || st.id, 'حافز التوصيل · كشف ' || st.statement_no, public.current_business_auth_id(), actor)
    on conflict (dedupe_key) do nothing;
  end if;
  perform public.notify('captain', st.captain_id, 'incentive_approved', 'success', 'اعتُمد حافز دورة التوصيل',
    'افتح «حوافز التوصيل» لتشاهد الكشف المعتمد', null);
  return naturecare_private.incentive_statement_json(st.id);
end $$;

create or replace function public.admin_incentive_settle(p_id uuid, p_statement uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st naturecare_private.captain_incentive_statements; cy naturecare_private.captain_incentive_cycles;
  prior naturecare_private.captain_incentive_ledger; entitled numeric; paid numeric; actor text := auth.jwt()->>'email'; result jsonb;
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
  select * into cy from naturecare_private.captain_incentive_cycles where id = st.cycle_id;
  insert into naturecare_private.captain_incentive_ledger(id, captain_id, month, cycle_id, statement_id, kind, method, amount, currency,
    dedupe_key, reference, paid_on, note, actor_id, actor_email)
  values (p_id, st.captain_id, naturecare_private.incentive_month(cy.starts_at), cy.id, st.id, 'payout', 'custody', entitled - paid,
    st.currency, 'incentive-payout:' || p_id, 'خصم من العهدة', naturecare_private.today(), v_note, public.current_business_auth_id(), actor);
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, incentive_entry_id, note)
  values (st.captain_id, clock_timestamp(), 'incentive_offset', -(entitled - paid), st.currency, p_id,
    'حافز التوصيل · كشف #' || st.statement_no);
  result := naturecare_private.incentive_statement_json(st.id);
  perform public.notify('captain', st.captain_id, 'incentive_paid', 'success', 'صُرف حافز دورة التوصيل',
    'خُصم من عهدتك. افتح «حوافز التوصيل» لتشاهد الكشف', null);
  return result;
end $$;

-- 12) Grants ---------------------------------------------------------------------------------------------------------------
do $grants$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'naturecare_private' and p.proname like 'incentive%'
  loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'captain_incentive%' or p.proname like 'admin_incentive%'
      or p.proname in ('captain_saved_order','captain_saved_order_seen'))
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function public.captain_incentive_offsets(uuid) from authenticated;
  grant execute on function public.captain_incentive_offsets(uuid) to authenticated, service_role;
end
$grants$;

notify pgrst, 'reload schema';
commit;
