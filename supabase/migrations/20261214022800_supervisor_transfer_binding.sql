-- The supervisor's move of a marketer is bound to the file she reviewed (review round of PR #355 at ff2fc270, NC355-91,
-- tests/supervisor-transfer-binding.test.cjs).
-- * The move carries the team the marketer was in, her appointment as deputy (or none) and the revision of her
--   membership (its latest event, as supervisor_member_profile returns it since 20261214002700).
-- * Under the member's row lock and the lock of the team she is in, the same move sent again once it is done is answered
--   as is. Any other one on another team, appointment or revision is refused with a call to review her file again: no
--   transfer, notice, end of an appointment or split change.
-- * NC355-93: the operation id answers only for the file its move was reviewed on. The revision she reviewed is kept with
--   the transfer, so the same id sent for a move reviewed later (after she was brought back) is refused, never answered
--   as done.
-- The app sends only the bound form; the earlier signature stays for the administration and the server tests.

alter table naturecare_private.membership_transfers add column reviewed_revision bigint;

create function public.marketer_transfer(p_key uuid, p_member uuid, p_team uuid, p_reason text, p_from uuid, p_term uuid,
  p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.marketer_memberships; done naturecare_private.membership_transfers; term_now uuid; revision_now bigint;
  result jsonb;
begin
  if p_key is null then raise exception 'معرّف النقل مطلوب'; end if;
  if p_from is null then raise exception 'حدّثي الملف ثم أعيدي المحاولة'; end if;
  perform naturecare_private.transfer_allowed(p_member, p_team);
  -- The membership row first, then the lock of the team she is in: the order of every decision on her file.
  select * into m from public.marketer_memberships where id = p_member for update;
  perform pg_advisory_xact_lock(61375, hashtext(m.team_id::text));
  select * into done from naturecare_private.membership_transfers where id = p_key;
  if done.id is not null then
    if done.member_id = p_member and done.to_team_id = p_team and done.from_team_id = p_from
       and done.reviewed_revision is not distinct from p_revision then
      return jsonb_build_object('status', 'transferred', 'team_id', p_team, 'from_team_id', done.from_team_id);
    end if;
    raise exception 'معرّف النقل استُخدم لعملية أخرى';
  end if;
  select x.id into term_now from naturecare_private.team_deputy_terms x where x.member_id = m.id and x.team_id = m.team_id
    and x.cancelled_at is null and x.ended_at is null order by x.created_at desc limit 1;
  select e.id into revision_now from naturecare_private.membership_events e where e.member_id = m.id order by e.at desc, e.id desc limit 1;
  if m.team_id is distinct from p_from or term_now is distinct from p_term or revision_now is distinct from p_revision then
    raise exception 'تغيّر ملفها منذ فتحتِ النقل؛ حدّثي الملف وراجعيه ثم أعيدي النقل';
  end if;
  result := public.marketer_transfer(p_key, p_member, p_team, p_reason);
  update naturecare_private.membership_transfers set reviewed_revision = p_revision where id = p_key;
  return result;
end $$;

revoke all on function public.marketer_transfer(uuid, uuid, uuid, text, uuid, uuid, bigint) from public, anon;
grant execute on function public.marketer_transfer(uuid, uuid, uuid, text, uuid, uuid, bigint) to authenticated;
notify pgrst, 'reload schema';
