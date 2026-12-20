-- A silent `access_revoked` push to a marketer's bound phones when she loses her access (owner, 19 December 2026,
-- performance plan §5, item 5 option A). The marketer app no longer syncs every 60 s: it syncs on events and once every
-- 15 minutes in the foreground, so this push tells an open app to sync now, through the session check and the profile,
-- and show the existing rejection screen. The push grants and removes nothing: the server already refuses her requests,
-- and the app believes only the server's answer to that sync.
--
-- Paths that end her access, each caught by a trigger on the table it changes, whatever function or console screen
-- changed it:
--   * her membership leaves «approved» (public.admin_set_marketer_membership_active suspends it, any other status change),
--     moves to another team, changes account or sales record, or is deleted;
--   * her team is stopped (sales_teams.active), or her sales record is (marketers.active);
--   * an access recovery is issued for her account (naturecare_private.access_recoveries, staff_recovery_finish): her
--     sessions are revoked and she must change the temporary password.
--
-- Delivery reuses the existing path: net.http_post to the send-push function (push_config fn_url and push_secret, as
-- every notification trigger does), which sends an FCM data-only message. The payload is the kind and her account id
-- only; the FCM message is the kind, the binding and the app scope (no title, body, name, phone, team or order).
-- pg_net sends after commit, so a decision that rolls back sends nothing; a failure to queue never blocks the decision.
--
-- Only installations whose receiver keeps the signal silent are sent it: a build without that code would show an empty
-- notification. The app says so after binding (marketer_enable_access_signal), and a rebind forgets it.

alter table public.native_push_devices add column access_signal boolean not null default false;

create function naturecare_private.reset_access_signal() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.binding_id is distinct from old.binding_id or new.user_id is distinct from old.user_id or not new.enabled then
    new.access_signal := false;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.reset_access_signal() from public, anon, authenticated;
create trigger nc_reset_access_signal before update on public.native_push_devices
  for each row execute function naturecare_private.reset_access_signal();

-- The app, after binding: this installation's receiver keeps `access_revoked` silent. Her own enabled marketer
-- installation and binding only, as marketer_enable_live_updates.
create function public.marketer_enable_access_signal(p_installation uuid, p_binding uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then return false; end if;
  update public.native_push_devices set access_signal = true
    where installation_id = p_installation and binding_id = p_binding and user_id = auth.uid()
      and app_scope = 'marketer' and enabled;
  return found;
end $$;
revoke all on function public.marketer_enable_access_signal(uuid, uuid) from public, anon;
grant execute on function public.marketer_enable_access_signal(uuid, uuid) to authenticated;

-- send-push's targets for the signal. Unlike marketer_push_targets, it does not require an approved membership: the
-- signal goes out because her access just ended. The binding is the gate: the phone accepts it only for its binding.
create function public.marketer_access_signal_targets(p_user uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text)
language sql stable security definer set search_path = '' as $$
  select d.installation_id, d.fcm_token, d.binding_id, d.app_scope from public.native_push_devices d
  where owner_private.push_delivery_allowed() and d.enabled and d.access_signal and d.app_scope = 'marketer' and d.user_id = p_user
$$;
revoke all on function public.marketer_access_signal_targets(uuid) from public, anon, authenticated;
grant execute on function public.marketer_access_signal_targets(uuid) to service_role;

-- Queue the signal for one account. Nothing for an account without a capable phone, or without the push configuration.
create function naturecare_private.push_access_revoked(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u text; sec text;
begin
  if p_user is null or not exists (select 1 from public.native_push_devices d
    where d.user_id = p_user and d.enabled and d.access_signal and d.app_scope = 'marketer') then return; end if;
  select value into u from public.push_config where key = 'fn_url';
  select value into sec from public.push_config where key = 'push_secret';
  if u is null or sec is null then return; end if;
  begin
    perform net.http_post(url := u,
      body := jsonb_build_object('kind', 'access_revoked', 'marketer_user', p_user),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
  exception when others then null; -- a notification must never block the decision
  end;
end $$;
revoke all on function naturecare_private.push_access_revoked(uuid) from public, anon, authenticated;

create function naturecare_private.membership_access_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'approved' then perform naturecare_private.push_access_revoked(old.auth_user_id); end if;
    return old;
  end if;
  if old.status = 'approved' and (new.status is distinct from 'approved' or new.team_id is distinct from old.team_id
    or new.auth_user_id is distinct from old.auth_user_id or new.marketer_id is distinct from old.marketer_id) then
    perform naturecare_private.push_access_revoked(old.auth_user_id);
  end if;
  return new;
end $$;
revoke all on function naturecare_private.membership_access_revoked() from public, anon, authenticated;
create trigger nc_membership_access_revoked after update of status, team_id, auth_user_id, marketer_id or delete
  on public.marketer_memberships for each row execute function naturecare_private.membership_access_revoked();

create function naturecare_private.team_access_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.push_access_revoked(m.auth_user_id) from public.marketer_memberships m
    where m.team_id = new.id and m.status = 'approved';
  return new;
end $$;
revoke all on function naturecare_private.team_access_revoked() from public, anon, authenticated;
create trigger nc_team_access_revoked after update of active on public.sales_teams
  for each row when (old.active and not new.active) execute function naturecare_private.team_access_revoked();

create function naturecare_private.marketer_record_access_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.push_access_revoked(m.auth_user_id) from public.marketer_memberships m
    where m.marketer_id = new.id and m.status = 'approved';
  return new;
end $$;
revoke all on function naturecare_private.marketer_record_access_revoked() from public, anon, authenticated;
create trigger nc_marketer_record_access_revoked after update of active on public.marketers
  for each row when (old.active and not new.active) execute function naturecare_private.marketer_record_access_revoked();

create function naturecare_private.recovery_access_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.push_access_revoked(new.user_id);
  return new;
end $$;
revoke all on function naturecare_private.recovery_access_revoked() from public, anon, authenticated;
create trigger nc_recovery_access_revoked after update of outcome on naturecare_private.access_recoveries
  for each row when (new.outcome = 'issued' and old.outcome is distinct from 'issued')
  execute function naturecare_private.recovery_access_revoked();

notify pgrst, 'reload schema';
