-- Versioned, account-scoped delivery snapshots. No customer identity, address, phone or captain data leaves here.
begin;
alter table public.orders add column tracking_revision bigint not null default 0;
alter table public.orders add column tracking_updated_at timestamptz;
create function naturecare_private.bump_order_tracking() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.tracking_revision := case when tg_op = 'INSERT' then 1 else old.tracking_revision + 1 end;
  new.tracking_updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function naturecare_private.bump_order_tracking() from public, anon, authenticated;
create trigger nc_tracking_revision before insert or update on public.orders for each row execute function naturecare_private.bump_order_tracking();

alter table public.native_push_devices add column live_tracking boolean not null default false;
create function public.marketer_enable_live_updates(p_installation uuid, p_binding uuid, p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  update public.native_push_devices set live_tracking = p_enabled
    where installation_id = p_installation and binding_id = p_binding and user_id = auth.uid()
      and app_scope = 'marketer' and enabled;
  return found;
end $$;
revoke all on function public.marketer_enable_live_updates(uuid,uuid,boolean) from public, anon;
grant execute on function public.marketer_enable_live_updates(uuid,uuid,boolean) to authenticated;

create function public.marketer_live_push_targets(p_user uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text, live_tracking boolean)
language sql stable security definer set search_path = '' as $$
  select t.*, d.live_tracking from public.marketer_push_targets(p_user) t
    join public.native_push_devices d on d.installation_id = t.installation_id and d.binding_id = t.binding_id
$$;
revoke all on function public.marketer_live_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.marketer_live_push_targets(uuid) to service_role;

create function naturecare_private.marketer_tracking_snapshot(p_user uuid, p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at,o.status_at,o.created_at),
    'started', o.status in ('in_delivery','delivered') or exists (
      select 1 from public.order_events e where e.order_id = o.id and e.status in ('in_delivery','delivered')),
    'profit', case when o.status = 'delivered' then coalesce(earned.amount, case when quoted.amount = 0 then 0 end) else quoted.amount end,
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
revoke all on function naturecare_private.marketer_tracking_snapshot(uuid,uuid) from public, anon, authenticated;

create function public.marketer_live_order_snapshot(p_user uuid, p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.marketer_tracking_snapshot(p_user,p_order)
$$;
revoke all on function public.marketer_live_order_snapshot(uuid,uuid) from public, anon, authenticated;
grant execute on function public.marketer_live_order_snapshot(uuid,uuid) to service_role;

create function public.marketer_live_orders() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return jsonb_build_object('as_of', now(), 'orders', coalesce((select jsonb_agg(naturecare_private.marketer_tracking_snapshot(auth.uid(),x.id)
    order by x.tracking_updated_at desc, x.id) from (
      select o.id, coalesce(o.tracking_updated_at,o.status_at,o.created_at) tracking_updated_at from public.orders o where o.membership_id = member
        and (o.status not in ('delivered','cancelled','returned') or coalesce(o.tracking_updated_at,o.status_at,o.created_at) > now() - interval '24 hours')
      order by (o.status in ('delivered','cancelled','returned')), coalesce(o.tracking_updated_at,o.status_at,o.created_at) desc, o.id limit 100
    ) x), '[]'::jsonb));
end $$;
revoke all on function public.marketer_live_orders() from public, anon;
grant execute on function public.marketer_live_orders() to authenticated;

-- Tracking is one configurable slide inside the existing announcements carousel.
alter table naturecare_private.marketer_home_preferences drop constraint marketer_home_preferences_cards_check;
alter table naturecare_private.marketer_home_preferences add constraint marketer_home_preferences_cards_check
  check (cardinality(cards)<=5 and cards <@ array['tracking','orders','sales','goal','balance']::text[]);
update naturecare_private.marketer_home_preferences set cards = array_prepend('tracking',cards)
  where not ('tracking' = any(cards));
create or replace function public.marketer_home_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  return coalesce((select jsonb_build_object('cards',cards,'goal',monthly_deliveries)
    from naturecare_private.marketer_home_preferences where membership_id=member),
    '{"cards":["tracking"],"goal":null}'::jsonb);
end $$;
commit;
