-- The supervisor's stop and restart are bound to the file she reviewed (review round of PR #355 at 66b710d9,
-- tests/supervisor-member-binding.test.cjs).
-- * Her file carries `revision`, the latest change of the membership (its last event): a transfer, a stop, a restart or a
--   decision each make a new one.
-- * NC355-89/90: the stop and the restart carry the team, her appointment as deputy (or none) and the revision she saw.
--   Under the member's row lock and the team's lock, any other one is refused with a call to review her file again: no
--   event, notice or change to a post or a split. The same decision sent again once it is done is answered as is.
-- The app sends only the bound form; the earlier signature stays for the server tests.

alter function public.supervisor_member_profile(uuid) rename to supervisor_member_profile_before_revision;
alter function public.supervisor_member_profile_before_revision(uuid) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_member_profile_before_revision(uuid) from public, anon, authenticated;

create function public.supervisor_member_profile(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p jsonb := naturecare_private.supervisor_member_profile_before_revision(p_member);
begin
  return p || jsonb_build_object('revision', (select e.id from naturecare_private.membership_events e where e.member_id = p_member
    order by e.at desc, e.id desc limit 1));
end $$;

create or replace function public.supervisor_member_set_active(p_member uuid, p_active boolean, p_reason text, p_team uuid,
  p_term uuid, p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); m public.marketer_memberships; term_now uuid; revision_now bigint;
  target text;
begin
  if p_active is null then raise exception 'اختاري الإجراء'; end if;
  if p_team is null then raise exception 'حدّثي الملف ثم أعيدي المحاولة'; end if;
  target := case when p_active then 'approved' else 'suspended' end;
  select mm.* into m from public.marketer_memberships mm join public.sales_teams t on t.id = mm.team_id
  where mm.id = p_member and t.supervisor_auth_id = me and t.active for update of mm;
  if m.id is null then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61375, hashtext(m.team_id::text));
  -- Already as asked, on the team she saw: a retry after a lost reply is answered as is.
  if m.team_id = p_team and m.status = target then
    return jsonb_build_object('status', m.status);
  end if;
  select x.id into term_now from naturecare_private.team_deputy_terms x where x.member_id = m.id and x.team_id = m.team_id
    and x.cancelled_at is null and x.ended_at is null order by x.created_at desc limit 1;
  select e.id into revision_now from naturecare_private.membership_events e where e.member_id = m.id order by e.at desc, e.id desc limit 1;
  if m.team_id is distinct from p_team or term_now is distinct from p_term or revision_now is distinct from p_revision then
    raise exception 'تغيّر ملفها منذ فتحتِ القرار؛ حدّثي الملف وراجعيه ثم أعيدي القرار';
  end if;
  return public.supervisor_member_set_active(p_member, p_active, p_reason);
end $$;

revoke all on function public.supervisor_member_profile(uuid),
  public.supervisor_member_set_active(uuid, boolean, text, uuid, uuid, bigint) from public, anon;
grant execute on function public.supervisor_member_profile(uuid),
  public.supervisor_member_set_active(uuid, boolean, text, uuid, uuid, bigint) to authenticated;
notify pgrst, 'reload schema';
