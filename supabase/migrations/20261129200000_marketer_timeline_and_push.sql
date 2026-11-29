-- The marketer's order timeline and order notifications, built on what exists:
--  * order_events (written by every order operation) is the timeline source. The marketer sees each event's status
--    and time only: notes are free text from captains and administrators (names, internal remarks) and stay internal.
--  * Notifications reuse the native FCM path (native-device registers the device, send-push delivers). A third app
--    scope, 'marketer', is allowed on devices and preferences; targets are only the order owner's own bound devices
--    while her membership is approved. The message carries the order number and the new status, never customer data.

create function public.commerce_my_order_events(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if not exists (select 1 from public.orders where id = p_order and membership_id = member) then raise exception 'الطلب غير موجود'; end if;
  -- The first event is the creation; an approved price change is marked so the app can link it to the discount.
  return coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at,
      'kind', case when e.n = 1 then 'created' when e.note like 'وافق الإداري على تعديل%' then 'price' else 'status' end)
    order by e.created_at, e.id)
    from (select x.*, row_number() over (order by x.created_at, x.id) n from public.order_events x where x.order_id = p_order) e), '[]'::jsonb);
end $$;
revoke all on function public.commerce_my_order_events(uuid) from public, anon;
grant execute on function public.commerce_my_order_events(uuid) to authenticated;

-- Allow the 'marketer' scope on native devices and preferences (no captain, no admin email).
do $$ declare c record; begin
  for c in select conname, conrelid::regclass t from pg_constraint
    where conrelid in ('public.native_push_devices'::regclass, 'public.native_push_preferences'::regclass)
    and contype = 'c' and pg_get_constraintdef(oid) like '%app_scope%' loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table public.native_push_devices add constraint native_push_devices_scope check (
  (app_scope = 'captain' and admin_email is null) or (app_scope = 'admin' and captain_id is null)
  or (app_scope = 'marketer' and captain_id is null and admin_email is null));
alter table public.native_push_preferences add constraint native_push_preferences_scope check (
  (app_scope = 'captain' and captain_id is not null and admin_email is null)
  or (app_scope = 'admin' and admin_email is not null and captain_id is null)
  or (app_scope = 'marketer' and captain_id is null and admin_email is null));

-- Devices that may receive a marketer's order notification: hers, enabled, and only while she may sell.
create function public.marketer_push_targets(p_user uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text)
language sql stable security definer set search_path = '' as $$
  select d.installation_id, d.fcm_token, d.binding_id, d.app_scope from public.native_push_devices d
  where owner_private.push_delivery_allowed() and d.enabled and d.app_scope = 'marketer' and d.user_id = p_user
  and exists (select 1 from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id
    where m.auth_user_id = p_user and m.status = 'approved' and t.active)
$$;
revoke all on function public.marketer_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.marketer_push_targets(uuid) to service_role;

-- Status changes of a marketer-app order notify its owner. Lock-screen safe: order number and status only.
create function naturecare_private.push_order_to_marketer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid; u text; sec text; label text;
begin
  if new.order_source <> 'marketer_app' or new.membership_id is null or new.status is not distinct from old.status then return new; end if;
  label := case new.status when 'assigned' then 'أُسند للكابتن' when 'in_delivery' then 'قيد التوصيل'
    when 'no_answer' then 'لم يردّ الزبون' when 'closed' then 'مغلق — يحتاج متابعتك' when 'other' then 'ملاحظة من الكابتن'
    when 'delivered' then 'تم التسليم' when 'cancelled' then 'أُلغي' when 'returned' then 'مرتجع' else null end;
  if label is null then return new; end if;
  select m.auth_user_id into owner from public.marketer_memberships m where m.id = new.membership_id;
  if owner is null or not exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope = 'marketer' and d.user_id = owner)
  then return new; end if;
  select value into u from public.push_config where key = 'fn_url';
  select value into sec from public.push_config where key = 'push_secret';
  if u is null or sec is null then return new; end if;
  begin
    perform net.http_post(url := u,
      body := jsonb_build_object('marketer_user', owner, 'order_id', new.id, 'tag', 'm' || new.id,
        'title', 'تحديث طلبك رقم ' || new.order_no, 'body', label),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
  exception when others then null; -- a notification must never block the order operation
  end;
  return new;
end $$;
revoke all on function naturecare_private.push_order_to_marketer() from public, anon, authenticated;
create trigger nc_marketer_order_push after update of status on public.orders
  for each row when (new.order_source = 'marketer_app') execute function naturecare_private.push_order_to_marketer();
