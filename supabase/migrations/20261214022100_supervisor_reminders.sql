-- «تذكير» on the supervisor's inbox (brief §8, reference «يحتاج تصرّفكِ»): a pending price and a late order wait on the
-- seller marketer, so the supervisor may
--  * remind the seller: one notice in her app and a push, at most once every two hours for the same item;
--  * set a follow-up for herself at a time she chooses (within seven days): a notice in «إشعاراتي» when it is due.
-- Both end once the item no longer waits («ألغ التذكير عند زوال السبب»): the seller's reminders are marked read and
-- a follow-up not yet due is cancelled. Nobody's decision moves: the price stays the seller's (or the administration's
-- on her behalf), and escalation (20261214002000) stays the way to the administration.

begin;
set local lock_timeout = '5s';

create table naturecare_private.supervisor_reminders (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  kind text not null check (kind in ('pricing', 'late_order')),
  ref_id uuid not null,
  order_id uuid references public.orders(id) on delete cascade,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  notice_id uuid references naturecare_private.marketer_notices(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index supervisor_reminders_item on naturecare_private.supervisor_reminders(kind, ref_id, created_at desc);

create table naturecare_private.supervisor_follow_ups (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  kind text not null check (kind in ('pricing', 'late_order')),
  ref_id uuid not null,
  order_id uuid references public.orders(id) on delete cascade,
  due_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  fired_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason in ('replaced', 'cancelled', 'resolved')),
  check ((cancelled_at is null) = (cancel_reason is null))
);
-- One follow-up in force per item: a new time replaces the one before it.
create unique index supervisor_follow_ups_one on naturecare_private.supervisor_follow_ups(supervisor_auth_id, kind, ref_id)
  where cancelled_at is null;
create index supervisor_follow_ups_due on naturecare_private.supervisor_follow_ups(due_at) where fired_at is null and cancelled_at is null;
create index supervisor_follow_ups_item on naturecare_private.supervisor_follow_ups(kind, ref_id) where cancelled_at is null;

alter table naturecare_private.supervisor_reminders enable row level security;
alter table naturecare_private.supervisor_follow_ups enable row level security;
revoke all on naturecare_private.supervisor_reminders, naturecare_private.supervisor_follow_ups from public, anon, authenticated;

-- The kinds her inbox lists that are not hers to remind about, with the same words as escalation.
create or replace function naturecare_private.reminder_kind_problem(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('join_request', 'deputy_waiting') then 'هذا البند قرارُكِ أنتِ؛ افتحيه وقرّري'
    when p_kind = 'team_request' then 'الفريق الإضافي بانتظار الإدارة نفسها؛ تابعيه فقط'
    when p_kind is null or p_kind not in ('pricing', 'late_order') then 'نوع البند غير معروف'
  end
$$;

create or replace function naturecare_private.reminder_json(p_kind text, p_ref uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when count(*) = 0 then null else jsonb_build_object('kind', p_kind, 'ref_id', p_ref, 'count', count(*),
      'at', max(r.created_at), 'next_at', max(r.created_at) + interval '2 hours') end
  from naturecare_private.supervisor_reminders r where r.kind = p_kind and r.ref_id = p_ref
$$;

create or replace function naturecare_private.follow_up_json(f naturecare_private.supervisor_follow_ups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when f.id is null then null else jsonb_build_object('id', f.id, 'kind', f.kind, 'ref_id', f.ref_id,
    'due_at', f.due_at, 'created_at', f.created_at, 'fired_at', f.fired_at,
    'state', case when f.fired_at is null then 'waiting' else 'due' end) end
$$;

-- 1. Remind the seller.
create or replace function public.supervisor_remind(p_request uuid, p_team uuid, p_kind text, p_ref uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id;
  r naturecare_private.supervisor_reminders; item jsonb; problem text := naturecare_private.reminder_kind_problem(p_kind);
  member public.marketer_memberships; last timestamptz; notice uuid; body text;
begin
  if p_request is null or p_ref is null then raise exception 'طلب غير صالح'; end if;
  select * into r from naturecare_private.supervisor_reminders where id = p_request;
  if r.id is not null then
    -- The same reminder sent again (a lost reply) returns what is known.
    if r.supervisor_auth_id = me and r.kind = p_kind and r.ref_id = p_ref then
      return naturecare_private.reminder_json(r.kind, r.ref_id) || jsonb_build_object('id', r.id);
    end if;
    raise exception 'طلب غير صالح';
  end if;
  if problem is not null then raise exception '%', problem; end if;
  perform pg_advisory_xact_lock(61391, hashtext(p_kind || ':' || p_ref));
  item := naturecare_private.escalation_item(t.id, p_kind, p_ref);
  if item is null then raise exception 'البند لم يعد ينتظر؛ حدّثي القائمة'; end if;
  select max(created_at) into last from naturecare_private.supervisor_reminders where kind = p_kind and ref_id = p_ref;
  if last > clock_timestamp() - interval '2 hours' then
    raise exception 'ذكّرتِها قبل قليل؛ يمكنكِ التذكير مجدداً بعد %',
      to_char((last + interval '2 hours') at time zone 'Asia/Damascus', 'HH24:MI');
  end if;
  select m.* into member from public.marketer_memberships m where m.id = case p_kind
    when 'pricing' then (select q.membership_id from naturecare_private.order_edit_requests q where q.id = p_ref)
    else (select o.membership_id from public.orders o where o.id = p_ref) end;
  if member.status is distinct from 'approved' then raise exception 'المسوّقة غير مفعّلة الآن؛ صعّدي البند للإدارة'; end if;
  body := case p_kind
    when 'pricing' then 'الطلب #' || (item ->> 'order_no') || ' ينتظر تسعيركِ للمنتجات التي أضافها الكابتن.'
    else 'الطلب #' || (item ->> 'order_no') || ' لم يُسلَّم بعد؛ تابعيه مع الزبون والكابتن.' end;
  insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
  values (member.id, 'order', (item ->> 'order_id')::uuid, 'تذكير من مشرفتكِ', body) returning id into notice;
  insert into naturecare_private.supervisor_reminders(id, supervisor_auth_id, team_id, kind, ref_id, order_id, member_id, notice_id)
  values (p_request, me, t.id, p_kind, p_ref, (item ->> 'order_id')::uuid, member.id, notice) returning * into r;
  perform naturecare_private.push_marketer_order((item ->> 'order_id')::uuid, 'تذكير من مشرفتكِ: ' || body);
  return naturecare_private.reminder_json(r.kind, r.ref_id) || jsonb_build_object('id', r.id);
end $$;

-- 2. A follow-up for herself at a time she chooses.
create or replace function public.supervisor_follow_up(p_request uuid, p_team uuid, p_kind text, p_ref uuid, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id;
  f naturecare_private.supervisor_follow_ups; item jsonb; problem text := naturecare_private.reminder_kind_problem(p_kind);
begin
  if p_request is null or p_ref is null then raise exception 'طلب غير صالح'; end if;
  select * into f from naturecare_private.supervisor_follow_ups where id = p_request;
  if f.id is not null then
    if f.supervisor_auth_id = me and f.kind = p_kind and f.ref_id = p_ref then return naturecare_private.follow_up_json(f); end if;
    raise exception 'طلب غير صالح';
  end if;
  if problem is not null then raise exception '%', problem; end if;
  if p_at is null or p_at < clock_timestamp() + interval '1 minute' then raise exception 'اختاري موعداً قادماً'; end if;
  if p_at > clock_timestamp() + interval '7 days' then raise exception 'اختاري موعداً خلال سبعة أيام على الأكثر'; end if;
  perform pg_advisory_xact_lock(61391, hashtext(p_kind || ':' || p_ref));
  item := naturecare_private.escalation_item(t.id, p_kind, p_ref);
  if item is null then raise exception 'البند لم يعد ينتظر؛ حدّثي القائمة'; end if;
  update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'replaced'
  where supervisor_auth_id = me and kind = p_kind and ref_id = p_ref and cancelled_at is null;
  insert into naturecare_private.supervisor_follow_ups(id, supervisor_auth_id, team_id, kind, ref_id, order_id, due_at)
  values (p_request, me, t.id, p_kind, p_ref, (item ->> 'order_id')::uuid, date_trunc('minute', p_at)) returning * into f;
  return naturecare_private.follow_up_json(f);
end $$;

create or replace function public.supervisor_follow_up_cancel(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.supervisor_follow_ups;
begin
  select * into f from naturecare_private.supervisor_follow_ups where id = p_id;
  if f.id is null then raise exception 'المتابعة غير موجودة'; end if;
  perform naturecare_private.my_team(f.team_id);
  if f.supervisor_auth_id is distinct from naturecare_private.sales_actor() then raise exception 'غير مسموح'; end if;
  if f.cancelled_at is null then
    update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'cancelled'
    where id = p_id returning * into f;
  end if;
  return naturecare_private.follow_up_json(f);
end $$;

-- 3. Due follow-ups: a notice when the item still waits, otherwise the follow-up ends without one.
create or replace function naturecare_private.supervisor_follow_up_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.supervisor_follow_ups; item jsonb; n integer := 0;
begin
  for f in select * from naturecare_private.supervisor_follow_ups where fired_at is null and cancelled_at is null
      and due_at <= clock_timestamp() order by due_at limit 500 for update skip locked loop
    item := naturecare_private.escalation_item(f.team_id, f.kind, f.ref_id);
    if item is null then
      update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'resolved' where id = f.id;
      continue;
    end if;
    perform naturecare_private.leader_notify(f.supervisor_auth_id, 'follow_up', 'حان موعد متابعة الطلب #' || (item ->> 'order_no'),
      case f.kind when 'pricing' then 'تسعير المنتجات المضافة ما زال بانتظار ' || (item ->> 'name') || '.'
        else 'الطلب ما زال دون تسليم لدى ' || (item ->> 'name') || '.' end,
      f.team_id, f.ref_id, f.order_id, 'follow-up:' || f.id);
    update naturecare_private.supervisor_follow_ups set fired_at = clock_timestamp() where id = f.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 4. When the item stops waiting, the seller's reminders are read and the follow-ups not yet due end.
create or replace function naturecare_private.supervisor_reminders_resolve(p_kind text, p_ref uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update naturecare_private.marketer_notices n set read_at = clock_timestamp()
  from naturecare_private.supervisor_reminders r
  where r.kind = p_kind and r.ref_id = p_ref and n.id = r.notice_id and n.read_at is null;
  update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'resolved'
  where kind = p_kind and ref_id = p_ref and cancelled_at is null and fired_at is null;
end $$;

create or replace function naturecare_private.supervisor_reminders_pricing_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.supervisor_reminders_resolve('pricing', new.id);
  return null;
end $$;
create trigger nc_supervisor_reminders_pricing_done after update of status on naturecare_private.order_edit_requests
  for each row when (old.status = 'pending' and new.status <> 'pending')
  execute function naturecare_private.supervisor_reminders_pricing_done();

-- The statuses of a late order are those of her inbox (20261214000400).
create or replace function naturecare_private.supervisor_reminders_order_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.supervisor_reminders_resolve('late_order', new.id);
  return null;
end $$;
create trigger nc_supervisor_reminders_order_done after update of status on public.orders
  for each row when (old.status is distinct from new.status
    and old.status in ('new', 'assigned', 'no_answer', 'closed', 'other')
    and new.status not in ('new', 'assigned', 'no_answer', 'closed', 'other'))
  execute function naturecare_private.supervisor_reminders_order_done();

-- 5. Her inbox items that wait on the seller carry the latest reminder and the follow-up in force.
alter function public.supervisor_home(uuid, integer) rename to supervisor_home_before_reminders;
alter function public.supervisor_home_before_reminders(uuid, integer) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_home_before_reminders(uuid, integer) from public, anon, authenticated;
create function public.supervisor_home(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.supervisor_home_before_reminders(p_team, p_days); me uuid := naturecare_private.sales_actor();
begin
  return jsonb_set(base, '{inbox}', coalesce((select jsonb_agg(case when x.item ->> 'kind' in ('pricing', 'late_order')
      then x.item || jsonb_build_object(
        'reminder', naturecare_private.reminder_json(x.item ->> 'kind', x.ref),
        'follow_up', (select naturecare_private.follow_up_json(f) from naturecare_private.supervisor_follow_ups f
          where f.supervisor_auth_id = me and f.kind = x.item ->> 'kind' and f.ref_id = x.ref and f.cancelled_at is null))
      else x.item end order by x.o)
    from (select y.item, y.o, (case y.item ->> 'kind' when 'pricing' then y.item ->> 'id' else y.item ->> 'order_id' end)::uuid ref
      from jsonb_array_elements(base -> 'inbox') with ordinality y(item, o)) x), '[]'::jsonb));
end $$;

do $$ begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('naturecare-supervisor-follow-ups', '*/5 * * * *', 'select naturecare_private.supervisor_follow_up_tick()');
  end if;
end $$;

revoke all on function naturecare_private.reminder_kind_problem(text), naturecare_private.reminder_json(text, uuid),
  naturecare_private.follow_up_json(naturecare_private.supervisor_follow_ups), naturecare_private.supervisor_follow_up_tick(),
  naturecare_private.supervisor_reminders_resolve(text, uuid), naturecare_private.supervisor_reminders_pricing_done(),
  naturecare_private.supervisor_reminders_order_done() from public, anon, authenticated;
revoke all on function public.supervisor_remind(uuid, uuid, text, uuid), public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz),
  public.supervisor_follow_up_cancel(uuid), public.supervisor_home(uuid, integer) from public, anon;
grant execute on function public.supervisor_remind(uuid, uuid, text, uuid), public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz),
  public.supervisor_follow_up_cancel(uuid), public.supervisor_home(uuid, integer) to authenticated;

commit;
