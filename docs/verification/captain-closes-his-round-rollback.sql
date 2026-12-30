-- The way back from supabase/migrations/20261231105000_captain_closes_his_round.sql: a round that its captain closes waits for the
-- administration's review again, and its statement is the short one of before.
-- What is lost: the captains' counts of their cash. The rounds closed since then wait for a review. It can be run twice.
set local lock_timeout = '800ms';

alter table naturecare_private.captain_rounds drop constraint if exists captain_rounds_status_check;
update naturecare_private.captain_rounds set status = 'submitted' where status = 'closed';
alter table naturecare_private.captain_rounds alter column status set default 'submitted',
  add constraint captain_rounds_status_check check (status in ('submitted','acknowledged')),
  drop column if exists cash_count;

drop function if exists public.captain_close_round(uuid,bigint,jsonb,timestamptz);
create or replace function public.captain_close_round(p_request uuid, p_expected_last_seq bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); r naturecare_private.captain_rounds; t1 timestamptz; t2 timestamptz := now(); s jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرّف محاولة الإقفال مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('captain-close-round:'||p_request::text,0));
  select * into r from naturecare_private.captain_rounds where request_id = p_request;
  if found then
    if r.captain_id is distinct from me or r.last_seq is distinct from p_expected_last_seq
      then raise exception 'محاولة إقفال مختلفة، راجع الجولة'; end if;
    return to_jsonb(r) - 'request_id';
  end if;
  perform 1 from public.captains where id = me for update;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  s := naturecare_private.round_summary(me, t1, t2);
  if (s->>'last_seq')::bigint is distinct from p_expected_last_seq then
    raise exception using message = 'تغيّرت الحركات منذ فتح المراجعة؛ راجع الملخص المحدّث ثم أقفل',
      detail = jsonb_build_object('code', 'round_changed')::text;
  end if;
  insert into naturecare_private.captain_rounds(captain_id, period_from, period_to, last_seq, snapshot, request_id)
  values (me, t1, t2, (s->>'last_seq')::bigint, s, p_request) returning * into r;
  perform public.notify('admin', null, 'round_closed', 'info', 'إقفال جولة كابتن',
    format('%s أقفل جولته رقم %s للمراجعة.', s->>'captain', r.round_no), null);
  return to_jsonb(r) - 'request_id';
end $$;
revoke all on function public.captain_close_round(uuid,bigint) from public, anon, authenticated;
grant execute on function public.captain_close_round(uuid,bigint) to authenticated;
drop function if exists public.captain_round(uuid);
create or replace function public.captain_round_preview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); t1 timestamptz;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  return naturecare_private.round_summary(me, t1, now()) || jsonb_build_object('previous',
    (select jsonb_build_object('round_no', round_no, 'at', created_at, 'status', status) from naturecare_private.captain_rounds
      where captain_id = me order by period_to desc limit 1));
end $$;
create or replace function public.captain_rounds(p_offset integer default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'request_id' order by r.period_to desc), '[]'::jsonb)
  from (select * from naturecare_private.captain_rounds where captain_id = public.my_captain_id()
    order by period_to desc offset greatest(coalesce(p_offset, 0), 0) limit 30) r
$$;
create or replace function public.admin_rounds(p_captain uuid default null, p_status text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_oldest boolean := p_status is not distinct from 'submitted';
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg((to_jsonb(r) - 'request_id') || jsonb_build_object('captain', c.name,
      'paid_since', (select coalesce(-sum(amount), 0) from naturecare_private.custody_entries e where e.captain_id = r.captain_id
        and e.kind = 'admin_payment' and e.at >= r.period_to),
      'custody_now', naturecare_private.custody_balance(r.captain_id))
      order by case when v_oldest then r.created_at end, case when not v_oldest then r.created_at end desc, r.id)
    from (select * from naturecare_private.captain_rounds where (p_captain is null or captain_id = p_captain)
      and (p_status = 'all' or status = p_status)
      order by case when v_oldest then created_at end, case when not v_oldest then created_at end desc, id
      offset greatest(coalesce(p_offset, 0), 0) limit 50) r
    join public.captains c on c.id = r.captain_id), '[]'::jsonb),
    'oldest_first', v_oldest,
    'open', (select count(*) from naturecare_private.captain_rounds where status = 'submitted'));
end $$;
create or replace function public.admin_ack_round(p_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.captain_rounds;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  update naturecare_private.captain_rounds set status = 'acknowledged', admin_note = nullif(btrim(p_note), ''),
    acknowledged_by = public.current_business_auth_id(), acknowledged_at = now() where id = p_id returning * into r;
  if r.id is null then raise exception 'الجولة غير موجودة'; end if;
  perform public.notify('captain', r.captain_id, 'round_reviewed', 'success', 'راجعت الإدارة جولتك',
    format('الجولة رقم %s روجعت.%s', r.round_no, coalesce(' ' || r.admin_note, '')), null);
  return to_jsonb(r) - 'request_id';
end $$;

do $migration$
declare p text[]; src text;
begin
  if to_regprocedure('naturecare_private.round_summary_before_count(uuid,timestamptz,timestamptz)') is not null then
    drop function naturecare_private.round_summary(uuid,timestamptz,timestamptz);
    alter function naturecare_private.round_summary_before_count(uuid,timestamptz,timestamptz) rename to round_summary;
  end if;
  foreach p slice 1 in array array[
    array['naturecare_private.notice_kinds()', $q$('round_closed', 'rounds', null, false)$q$, $q$('round_closed', 'rounds', null, true)$q$],
    array['naturecare_private.notice_record(public.notifications)', $q$select r.id, false from naturecare_private.captain_rounds$q$,
      $q$select r.id, r.status = 'submitted' from naturecare_private.captain_rounds$q$],
    array['naturecare_private.notices_to_check()', $q$      select 'payment_request' kind, r.created_at$q$,
      $q$      select 'round_closed' kind, r.created_at from naturecare_private.captain_rounds r where r.status = 'submitted'
      union all select 'payment_request', r.created_at$q$],
    array['naturecare_private.notices_to_check()', $q$n.kind in ('payment_request',$q$, $q$n.kind in ('round_closed', 'payment_request',$q$],
    array['naturecare_private.console_push_kinds()', $q$('round_closed', 'round', true)$q$, $q$('round_closed', 'round', false)$q$]] loop
    src := pg_get_functiondef(p[1]::regprocedure);
    continue when position(p[3] in src) > 0;
    if length(src) - length(replace(src, p[2], '')) <> length(p[2]) then raise exception 'unexpected definition of %', p[1]; end if;
    execute replace(src, p[2], p[3]);
  end loop;
end $migration$;

drop function if exists naturecare_private.round_count(jsonb,jsonb);
drop function if exists naturecare_private.round_operations(uuid,timestamptz,timestamptz,numeric);
drop function if exists naturecare_private.round_wages(uuid,timestamptz,timestamptz);
drop function if exists naturecare_private.round_cash(uuid,timestamptz,timestamptz,numeric,numeric,numeric);
drop function if exists naturecare_private.round_wage(public.orders);
drop function if exists naturecare_private.round_sale_profit(public.orders);
drop function if exists naturecare_private.round_method(public.orders);

notify pgrst, 'reload schema';
