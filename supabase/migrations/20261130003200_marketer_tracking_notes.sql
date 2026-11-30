-- Delivery note is visible in the owner's in-app feed; external display requires explicit installation opt-in.
begin;
alter table public.native_push_devices add column live_tracking_notes boolean not null default false;
create function naturecare_private.reset_tracking_note_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.binding_id is distinct from old.binding_id or new.user_id is distinct from old.user_id or not new.enabled then
    new.live_tracking_notes := false;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.reset_tracking_note_consent() from public, anon, authenticated;
create trigger nc_tracking_note_consent before update on public.native_push_devices for each row execute function naturecare_private.reset_tracking_note_consent();
create function public.marketer_enable_tracking_notes(p_installation uuid, p_binding uuid, p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  update public.native_push_devices set live_tracking_notes = p_enabled
    where installation_id = p_installation and binding_id = p_binding and user_id = auth.uid()
      and app_scope = 'marketer' and enabled;
  return found;
end $$;
revoke all on function public.marketer_enable_tracking_notes(uuid,uuid,boolean) from public, anon;
grant execute on function public.marketer_enable_tracking_notes(uuid,uuid,boolean) to authenticated;
create function public.marketer_tracking_push_targets(p_user uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text, live_tracking boolean, live_tracking_notes boolean)
language sql stable security definer set search_path = '' as $$
  select t.*, d.live_tracking_notes from public.marketer_live_push_targets(p_user) t
    join public.native_push_devices d on d.installation_id = t.installation_id and d.binding_id = t.binding_id
$$;
revoke all on function public.marketer_tracking_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.marketer_tracking_push_targets(uuid) to service_role;
create or replace function naturecare_private.marketer_tracking_snapshot(p_user uuid, p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at,o.status_at,o.created_at),
    'started', o.status in ('in_delivery','delivered') or exists (
      select 1 from public.order_events e where e.order_id = o.id and e.status in ('in_delivery','delivered')),
    'profit', case when o.status = 'delivered' then coalesce(earned.amount, case when quoted.amount = 0 then 0 end) else quoted.amount end,
    'status_note', case when o.status = 'other' then nullif(left(btrim(o.captain_note),600),'') end,
    'profit_recorded', o.status = 'delivered' and (earned.amount is not null or quoted.amount = 0))
  from public.orders o join public.marketer_memberships m on m.id = o.membership_id
    join public.sales_teams t on t.id = m.team_id
    cross join lateral (select coalesce(sum(i.qty * s.marketer_profit),0) amount
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
      where i.order_id = o.id and s.membership_id = m.id) quoted
    cross join lateral (select sum(l.amount) amount from naturecare_private.ledger_entries l
      where l.order_id = o.id and l.user_id = p_user and l.role = 'marketer'
        and l.kind in ('order_profit','order_return')) earned
  where o.id = p_order and m.auth_user_id = p_user and m.status = 'approved' and t.active
$$;
commit;
