-- The supervisor's cash reward and voucher are bound to the file she reviewed (review round of PR #355 at 107d290b,
-- NC355-94, tests/supervisor-reward-binding.test.cjs).
-- * The quote names the file it was made on: the team the marketer is in and the revision of her membership (its latest
--   event, as supervisor_member_profile returns it since 20261214002700).
-- * The reward and the voucher carry them. Under the member row lock (a transfer, a stop or a restart waits for it):
--   - a receipt kept under the same operation id answers as is when it was made on that team;
--   - any other send on another team or revision is refused with a call to review her file again: no debit, hold or
--     notice.
-- The app sends only the bound forms; the earlier signatures stay for the server tests.

alter function public.supervisor_reward_quote(uuid, numeric) rename to supervisor_reward_quote_before_file;
alter function public.supervisor_reward_quote_before_file(uuid, numeric) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_reward_quote_before_file(uuid, numeric) from public, anon, authenticated;

create function naturecare_private.member_revision(p_member uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select e.id from naturecare_private.membership_events e where e.member_id = p_member order by e.at desc, e.id desc limit 1
$$;

create function public.supervisor_reward_quote(p_member uuid, p_amount numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.supervisor_reward_quote_before_file(p_member, p_amount);
begin
  return q || jsonb_build_object('team_id', (select mm.team_id from public.marketer_memberships mm where mm.id = p_member),
    'revision', naturecare_private.member_revision(p_member));
end $$;

-- Her own approved marketer, her row locked until the operation ends; refused when it is not the file she reviewed.
create function naturecare_private.reviewed_member(p_member uuid, p_team uuid, p_revision bigint, p_receipt_team uuid,
  p_changed text) returns public.marketer_memberships
language plpgsql security definer set search_path = '' as $$
declare m public.marketer_memberships;
begin
  if p_team is null then raise exception 'حدّثي الملف ثم أعيدي المحاولة'; end if;
  m := naturecare_private.reward_member(public.current_business_auth_id(), p_member);
  if m.id is null then raise exception 'غير مسموح'; end if;
  select * into m from public.marketer_memberships where id = p_member for share;
  -- A committed operation is settled by its own receipt, made on the team it was reviewed on.
  if p_receipt_team is not null then return m; end if;
  if m.team_id is distinct from p_team or naturecare_private.member_revision(m.id) is distinct from p_revision then
    raise exception '%', p_changed;
  end if;
  return m;
end $$;

create function public.earnings_team_reward(p_id uuid, p_member uuid, p_amount numeric, p_reason text, p_team uuid,
  p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare kept uuid;
begin
  select r.team_id into kept from naturecare_private.team_reward_receipts r where r.id = p_id;
  if kept is not null and kept is distinct from p_team then raise exception 'رقم العملية مستعمل لمكافأة أخرى'; end if;
  perform naturecare_private.reviewed_member(p_member, p_team, p_revision, kept,
    'تغيّر ملفها منذ راجعتِ المكافأة؛ حدّثي الملف وراجعيها من جديد');
  return public.earnings_team_reward(p_id, p_member, p_amount, p_reason);
end $$;

create function public.supervisor_voucher_send(p_id uuid, p_member uuid, p_amount numeric, p_days integer, p_code text,
  p_message text, p_team uuid, p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare kept uuid;
begin
  select v.team_id into kept from naturecare_private.supervisor_vouchers v where v.id = p_id;
  if kept is not null and kept is distinct from p_team then raise exception 'رقم العملية مستعمل لقسيمة أخرى'; end if;
  perform naturecare_private.reviewed_member(p_member, p_team, p_revision, kept,
    'تغيّر ملفها منذ راجعتِ القسيمة؛ حدّثي الملف وراجعيها من جديد');
  return public.supervisor_voucher_send(p_id, p_member, p_amount, p_days, p_code, p_message);
end $$;

revoke all on function naturecare_private.member_revision(uuid),
  naturecare_private.reviewed_member(uuid, uuid, bigint, uuid, text) from public, anon, authenticated;
revoke all on function public.supervisor_reward_quote(uuid, numeric),
  public.earnings_team_reward(uuid, uuid, numeric, text, uuid, bigint),
  public.supervisor_voucher_send(uuid, uuid, numeric, integer, text, text, uuid, bigint) from public, anon;
grant execute on function public.supervisor_reward_quote(uuid, numeric),
  public.earnings_team_reward(uuid, uuid, numeric, text, uuid, bigint),
  public.supervisor_voucher_send(uuid, uuid, numeric, integer, text, text, uuid, bigint) to authenticated;
notify pgrst, 'reload schema';
