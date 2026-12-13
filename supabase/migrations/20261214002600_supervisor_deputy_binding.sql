-- «نائبة المشرفة»: each decision is bound to what she reviewed (review round of PR #355,
-- tests/supervisor-deputy-binding.test.cjs).
-- * NC355-83: the promotion carries the team its preview named. Under the member's row and the team's lock (a transfer
--   takes them in the same order), a member who has left that team since is refused with a call for a new preview, so a
--   stale confirmation leaves no term, notice or split on the team she joined.
-- * NC355-84: the same operation sent again answers its saved term as it is now, a cancelled one included, with its team,
--   state and time; the app reads them before saying anything was saved.
-- * NC355-60: the removal carries the term she saw ending. Sent again once that term is closed, it changes nothing: a later
--   appointment, its notices and the first reason stay as they are.
-- The app sends only these bound forms; the earlier signatures stay for the server tests that drive the money flow.

create or replace function public.supervisor_deputy_promote(p_key uuid, p_member uuid, p_rate numeric, p_team uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; m public.marketer_memberships; prior naturecare_private.team_deputy_terms;
begin
  if p_key is null then raise exception 'معرّف العملية مطلوب'; end if;
  if p_team is null then raise exception 'اعرضي المعاينة أولاً'; end if;
  t := naturecare_private.my_team(p_team);
  select * into m from public.marketer_memberships where id = p_member for share;
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into prior from naturecare_private.team_deputy_terms where request_key = p_key;
  if prior.id is not null then
    if prior.kind <> 'promote' or prior.member_id is distinct from p_member or prior.rate is distinct from p_rate
       or prior.team_id is distinct from t.id then
      raise exception 'معرّف العملية استُخدم لعملية أخرى';
    end if;
    return naturecare_private.deputy_term_json(prior);
  end if;
  if m.id is null then raise exception 'رفّعي مسوّقة مفعّلة من فريقكِ'; end if;
  if m.team_id is distinct from t.id then
    raise exception 'انتقلت هذه المسوّقة إلى فريق آخر منذ المعاينة؛ حدّثي ملفها واعرضي المعاينة من جديد';
  end if;
  return public.supervisor_deputy_promote(p_key, p_member, p_rate);
end $$;

create or replace function public.supervisor_deputy_remove(p_team uuid, p_reason text, p_term uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; term naturecare_private.team_deputy_terms;
begin
  if p_term is null then raise exception 'حدّثي الملف ثم أعيدي المحاولة'; end if;
  t := naturecare_private.my_team(p_team);
  if char_length(btrim(coalesce(p_reason, ''))) > 300 then raise exception 'السبب أطول من 300 حرف'; end if;
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into term from naturecare_private.team_deputy_terms where id = p_term and team_id = t.id;
  if term.id is null then raise exception 'لا نائبة في الفريق'; end if;
  if term.cancelled_at is null and term.ended_at is null then
    perform naturecare_private.end_team_deputy(t.id, term.member_id, 'removed', naturecare_private.sales_actor(), p_reason);
  end if;
  return public.supervisor_deputy_state(t.id);
end $$;

revoke all on function public.supervisor_deputy_promote(uuid, uuid, numeric, uuid), public.supervisor_deputy_remove(uuid, text, uuid)
  from public, anon;
grant execute on function public.supervisor_deputy_promote(uuid, uuid, numeric, uuid), public.supervisor_deputy_remove(uuid, text, uuid)
  to authenticated;
notify pgrst, 'reload schema';
