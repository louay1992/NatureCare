-- Her follow-ups and escalations after a change of hands or a lost reply (review of #355).
--
--  1. NC355-77: a follow-up she set for herself reaches only the supervisor who still leads the team. When the team passes
--     to another supervisor or stops, her follow-ups not yet due end at once ('obsolete'), and the worker checks again
--     before each notice, so none reaches a former supervisor.
--  2. NC355-78: a follow-up sent again with the same request key is the same follow-up only at the same time. A request
--     key that already saved another time is refused, so the app never confirms a time it did not save.
--  3. NC355-76: an escalation sent again with the same request key is the same escalation only with the same note. An
--     edited note is refused with the note that did arrive, as is a new escalation of an item already waiting for the
--     administration, so the app never claims a revised note was sent.

-- 1. Follow-ups of a supervisor who no longer leads the team.
alter table naturecare_private.supervisor_follow_ups drop constraint supervisor_follow_ups_cancel_reason_check;
alter table naturecare_private.supervisor_follow_ups add constraint supervisor_follow_ups_cancel_reason_check
  check (cancel_reason in ('replaced', 'cancelled', 'resolved', 'obsolete'));

create or replace function naturecare_private.follow_up_leads(f naturecare_private.supervisor_follow_ups) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sales_teams t
    where t.id = f.team_id and t.active and t.supervisor_auth_id = f.supervisor_auth_id)
$$;
revoke all on function naturecare_private.follow_up_leads(naturecare_private.supervisor_follow_ups) from public, anon, authenticated;

create or replace function naturecare_private.supervisor_follow_up_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.supervisor_follow_ups; item jsonb; n integer := 0;
begin
  for f in select * from naturecare_private.supervisor_follow_ups where fired_at is null and cancelled_at is null
      and due_at <= clock_timestamp() order by due_at limit 500 for update skip locked loop
    if not naturecare_private.follow_up_leads(f) then
      update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'obsolete' where id = f.id;
      continue;
    end if;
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

create or replace function naturecare_private.supervisor_follow_ups_team_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update naturecare_private.supervisor_follow_ups set cancelled_at = clock_timestamp(), cancel_reason = 'obsolete'
  where team_id = new.id and cancelled_at is null and fired_at is null
    and (not new.active or supervisor_auth_id is distinct from new.supervisor_auth_id);
  return null;
end $$;
revoke all on function naturecare_private.supervisor_follow_ups_team_changed() from public, anon, authenticated;
create trigger nc_supervisor_follow_ups_team_changed after update of supervisor_auth_id, active on public.sales_teams
  for each row when (old.supervisor_auth_id is distinct from new.supervisor_auth_id or old.active is distinct from new.active)
  execute function naturecare_private.supervisor_follow_ups_team_changed();

-- Follow-ups already left behind by a change of hands end now.
update naturecare_private.supervisor_follow_ups f set cancelled_at = clock_timestamp(), cancel_reason = 'obsolete'
where f.cancelled_at is null and f.fired_at is null and not naturecare_private.follow_up_leads(f);

-- 2. The same follow-up only at the same time.
alter function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) rename to supervisor_follow_up_before_guard;
alter function public.supervisor_follow_up_before_guard(uuid, uuid, text, uuid, timestamptz) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_follow_up_before_guard(uuid, uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
create function public.supervisor_follow_up(p_request uuid, p_team uuid, p_kind text, p_ref uuid, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.supervisor_follow_ups;
begin
  select * into f from naturecare_private.supervisor_follow_ups where id = p_request;
  if f.id is not null and f.kind = p_kind and f.ref_id = p_ref and p_at is not null
      and f.due_at is distinct from date_trunc('minute', p_at) then
    perform naturecare_private.my_team(p_team);
    if f.supervisor_auth_id = naturecare_private.sales_actor() then
      raise exception 'سُجّلت هذه المتابعة بموعد آخر (%)؛ حدّثي القائمة ثم اختاري الموعد من جديد',
        to_char(f.due_at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI');
    end if;
  end if;
  return naturecare_private.supervisor_follow_up_before_guard(p_request, p_team, p_kind, p_ref, p_at);
end $$;
revoke all on function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) from public, anon;
grant execute on function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) to authenticated;

-- 3. The same escalation only with the same note, and never a second one while the first waits.
alter function public.supervisor_escalate(uuid, uuid, text, uuid, text) rename to supervisor_escalate_before_guard;
alter function public.supervisor_escalate_before_guard(uuid, uuid, text, uuid, text) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_escalate_before_guard(uuid, uuid, text, uuid, text)
  from public, anon, authenticated;
create function public.supervisor_escalate(p_request uuid, p_team uuid, p_kind text, p_ref uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; e naturecare_private.supervisor_escalations;
  v_note text := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
begin
  if p_request is not null and p_ref is not null and p_kind in ('pricing', 'late_order') then
    t := naturecare_private.my_team(p_team);
    select * into e from naturecare_private.supervisor_escalations where id = p_request;
    if e.id is not null then
      if e.supervisor_auth_id = t.supervisor_auth_id and e.kind = p_kind and e.ref_id = p_ref and e.note is distinct from v_note then
        raise exception 'وصل تصعيدكِ بملاحظته الأولى «%»، ولا تُعدَّل بعد إرسالها؛ حدّثي القائمة', e.note;
      end if;
    else
      select * into e from naturecare_private.supervisor_escalations
      where kind = p_kind and ref_id = p_ref and closed_at is null;
      if e.id is not null and e.team_id = t.id then
        raise exception 'سبق تصعيد هذا البند وهو بانتظار ردّ الإدارة، بملاحظة «%»', e.note;
      end if;
    end if;
  end if;
  return naturecare_private.supervisor_escalate_before_guard(p_request, p_team, p_kind, p_ref, p_note);
end $$;
revoke all on function public.supervisor_escalate(uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.supervisor_escalate(uuid, uuid, text, uuid, text) to authenticated;
