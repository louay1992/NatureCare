-- Strictly separate installations, bindings, preferences and delivery lists
-- for the supervisor package. Browser subscriptions remain marketer-only.
alter table public.native_push_devices drop constraint native_push_devices_scope,
  add constraint native_push_devices_scope check (
    (app_scope='captain' and admin_email is null) or (app_scope='admin' and captain_id is null)
    or (app_scope in ('marketer','supervisor') and captain_id is null and admin_email is null));
alter table public.native_push_preferences drop constraint native_push_preferences_scope,
  add constraint native_push_preferences_scope check (
    (app_scope='captain' and captain_id is not null and admin_email is null)
    or (app_scope='admin' and admin_email is not null and captain_id is null)
    or (app_scope in ('marketer','supervisor') and captain_id is null and admin_email is null));

-- A rebind must acquire fresh consent before any detailed snapshot is
-- transmitted. The old trigger already clears permission for captain notes.
create or replace function naturecare_private.reset_tracking_note_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.binding_id is distinct from old.binding_id or new.user_id is distinct from old.user_id or not new.enabled then
    new.live_tracking_notes:=false;
    if new.app_scope='supervisor' then new.live_tracking:=false; end if;
  end if;
  return new;
end $$;

-- native-device calls this with the caller's JWT before binding or testing.
create function public.supervisor_device_owner() returns uuid
language sql stable security definer set search_path = '' as $$
  select naturecare_private.supervisor_storefront_user()
$$;
revoke all on function public.supervisor_device_owner() from public, anon;
grant execute on function public.supervisor_device_owner() to authenticated;

create function public.supervisor_tracking_push_targets(p_user uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text, live_tracking boolean, live_tracking_notes boolean)
language sql stable security definer set search_path = '' as $$
  select d.installation_id,d.fcm_token,d.binding_id,d.app_scope,d.live_tracking,d.live_tracking_notes
  from public.native_push_devices d where d.enabled and d.user_id=p_user and d.app_scope='supervisor'
    and owner_private.push_delivery_allowed() and naturecare_private.supervisor_storefront_enabled(p_user)
$$;
revoke all on function public.supervisor_tracking_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.supervisor_tracking_push_targets(uuid) to service_role;

create or replace function public.marketer_enable_live_updates(p_installation uuid, p_binding uuid, p_enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare scope text := 'marketer';
begin
  if naturecare_private.member_id() is null then
    if naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
    scope:='supervisor';
  end if;
  update public.native_push_devices set live_tracking=p_enabled
    where installation_id=p_installation and binding_id=p_binding and user_id=auth.uid()
      and app_scope=scope and enabled;
  return found;
end $$;

create or replace function public.marketer_enable_tracking_notes(p_installation uuid, p_binding uuid, p_enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare scope text := 'marketer';
begin
  if naturecare_private.member_id() is null then
    if naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
    scope:='supervisor';
  end if;
  update public.native_push_devices set live_tracking_notes=p_enabled
    where installation_id=p_installation and binding_id=p_binding and user_id=auth.uid()
      and app_scope=scope and enabled;
  return found;
end $$;

-- The existing leader inbox is the only outbox, including own-sale updates,
-- withdrawals, products and team alerts. No free text, amount, customer or
-- team data is copied to the lock screen. Recheck account and binding at send.
create function naturecare_private.push_supervisor_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; sec text; sale uuid; pickup uuid; dest text := '/marketer.html?notification=1';
begin
  if not exists (select from public.supervisor_tracking_push_targets(new.user_id))
      or not naturecare_private.supervisor_notice_visible(new,new.user_id) then return null; end if;
  select value into u from public.push_config where key='fn_url';
  select value into sec from public.push_config where key='push_secret';
  if u is null or sec is null then return null; end if;
  if not new.sensitive then
    if new.kind='order' then
      select o.id into sale from public.orders o where o.id=new.order_id
        and naturecare_private.supervisor_owns_sale(o,new.user_id);
    elsif new.kind='pickup' then
      pickup:=new.ref_id;
    elsif new.kind='club_tier' then
      dest:=dest||'&club=goals'||coalesce((select '&celebrate='||u.tier_id
        from naturecare_private.supervisor_tier_ups u where u.user_id=new.user_id
          and new.dedupe_key='supervisor-tier:'||u.id),'');
    elsif new.kind='product' and new.ref_id is not null then
      dest:=dest||'&product='||new.ref_id||coalesce('&province='||new.province_id,'');
    end if;
  end if;
  perform net.http_post(url:=u,
    body:=jsonb_strip_nulls(jsonb_build_object('supervisor_user',new.user_id,'order_id',sale,
      'pickup_id',pickup,'tag','supervisor-'||coalesce(sale,pickup,new.id),'url',dest,
      'title','مشرفة NatureCare','body',case when sale is not null then 'تحديث على طلبكِ'
        when pickup is not null then 'تحديث على طلب القبض' else 'لديكِ إشعار جديد' end)),
    headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
  return null;
exception when others then
  -- Network failures must never roll back a sale, payout or membership.
  return null;
end $$;
revoke all on function naturecare_private.push_supervisor_notice() from public, anon, authenticated;
create trigger push_supervisor_notice after insert on naturecare_private.leader_notices
  for each row execute function naturecare_private.push_supervisor_notice();
notify pgrst, 'reload schema';
