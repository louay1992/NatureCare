-- «نائبة المشرفة»: each decision is bound to what she reviewed (review round of PR #355,
-- tests/supervisor-deputy-binding.test.cjs).
-- * NC355-83: the promotion carries the team its preview named. Under the member's row and the team's lock (a transfer
--   takes them in the same order), a member who has left that team since is refused with a call for a new preview, so a
--   stale confirmation leaves no term, notice or split on the team she joined.
-- * NC355-84: the same operation sent again answers its saved term as it is now, a cancelled one included, with its team,
--   state and time; the app reads them before saying anything was saved.
-- * NC355-60: the removal carries the term she saw ending. Sent again once that term is closed, it changes nothing: a later
--   appointment, its notices and the first reason stay as they are. A rate change carries the term in force its preview
--   was made on, and is refused once another deputy or another rate is in force.
-- * NC355-86: a removal opened on a waiting rate change that was cancelled since is asked again while her post still
--   earns; it is never taken as done.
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
  elsif term.kind = 'rate' and term.close_reason = 'cancelled' and exists (select 1 from naturecare_private.team_deputy_terms x
      where x.team_id = t.id and x.member_id = term.member_id and x.cancelled_at is null and x.ended_at is null) then
    -- NC355-86: only the waiting change she saw was cancelled since; the post itself still earns, so the decision is asked
    -- again on it rather than taken as done.
    raise exception 'أُلغي تغيير النسبة منذ فتحتِ التأكيد والنيابة ما زالت سارية؛ حدّثي الملف ثم أكّدي الإنهاء من جديد';
  end if;
  return public.supervisor_deputy_state(t.id);
end $$;

-- NC355-60 (a rate change): the preview names the term in force it was made on, and the change carries it. Under the
-- team's lock a different term in force (another deputy took over, or her rate changed) is refused with a call for a new
-- preview: no term, no notice and no change to anyone's split.
create or replace function public.supervisor_deputy_rate_preview(p_team uuid, p_rate numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); cur naturecare_private.team_deputy_terms; recent numeric;
  at timestamptz := clock_timestamp() + interval '24 hours';
begin
  perform naturecare_private.deputy_rate_ok(p_rate);
  cur := naturecare_private.team_deputy_at(t.id, clock_timestamp());
  if cur.id is null then raise exception 'لا نائبة سارية في الفريق'; end if;
  if cur.rate = p_rate then raise exception 'هذه هي النسبة السارية'; end if;
  recent := naturecare_private.team_supervision_30_days(t);
  return jsonb_build_object('team_id', t.id, 'team', t.name, 'term_id', cur.id, 'member_id', cur.member_id,
    'name', (select m.name from public.marketer_memberships m where m.id = cur.member_id),
    'rate', p_rate, 'current_rate', cur.rate, 'effective_at', at, 'per_1000', round(1000 * p_rate / 100, 2),
    'last_30_days', recent, 'last_30_days_share', round(recent * p_rate / 100, 2), 'last_30_days_current_share', round(recent * cur.rate / 100, 2),
    'message', 'النسبة الجديدة ' || p_rate || '% تسري من ' || to_char(at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
      || ' على الطلبات التي تُنشأ بعده. الطلبات قبله تبقى على ' || cur.rate || '%.');
end $$;

create or replace function public.supervisor_deputy_rate(p_key uuid, p_team uuid, p_rate numeric, p_term uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; prior naturecare_private.team_deputy_terms; cur naturecare_private.team_deputy_terms;
begin
  if p_key is null then raise exception 'معرّف العملية مطلوب'; end if;
  if p_term is null then raise exception 'اعرضي المعاينة أولاً'; end if;
  t := naturecare_private.my_team(p_team);
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into prior from naturecare_private.team_deputy_terms where request_key = p_key;
  if prior.id is not null then
    if prior.kind <> 'rate' or prior.team_id is distinct from t.id or prior.rate is distinct from p_rate then
      raise exception 'معرّف العملية استُخدم لعملية أخرى';
    end if;
    return naturecare_private.deputy_term_json(prior);
  end if;
  cur := naturecare_private.team_deputy_at(t.id, clock_timestamp());
  if cur.id is distinct from p_term then
    raise exception 'تغيّرت نائبة الفريق أو نسبتها منذ المعاينة؛ حدّثي الملف واعرضي المعاينة من جديد';
  end if;
  return public.supervisor_deputy_rate(p_key, p_team, p_rate);
end $$;

revoke all on function public.supervisor_deputy_promote(uuid, uuid, numeric, uuid), public.supervisor_deputy_remove(uuid, text, uuid),
  public.supervisor_deputy_rate(uuid, uuid, numeric, uuid) from public, anon;
grant execute on function public.supervisor_deputy_promote(uuid, uuid, numeric, uuid), public.supervisor_deputy_remove(uuid, text, uuid),
  public.supervisor_deputy_rate(uuid, uuid, numeric, uuid) to authenticated;
notify pgrst, 'reload schema';
