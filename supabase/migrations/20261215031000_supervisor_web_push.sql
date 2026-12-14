-- One browser subscription per endpoint on the shared sales origin. The
-- server selects its role. Never turn a supervisor into a team member.
begin;
set local lock_timeout = '5s';

alter table public.push_subscriptions
  drop constraint push_sub_scope, drop constraint push_sub_owner,
  add constraint push_sub_scope check (app_scope in ('captain','admin','marketer','supervisor')),
  add constraint push_sub_owner check (
    (app_scope='captain' and captain_id is not null and admin_email is null)
    or (app_scope='admin' and admin_email is not null and captain_id is null)
    or (app_scope in ('marketer','supervisor') and auth_user_id is not null and captain_id is null and admin_email is null));

-- Neither sales scope may be claimed through the legacy admin/captain RPCs.
create or replace function owner_private.save_verified_web_push(p_endpoint text,p_p256dh text,p_auth text,p_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  captain uuid;
  administrator text;
begin
  if p_admin then
    if public.is_admin() then select lower(email) into administrator from public.admins where auth_user_id = actor; end if;
  else
    captain := public.my_captain_id();
  end if;
  if administrator is null and captain is null then raise exception 'غير مسموح'; end if;
  if not coalesce(owner_private.web_push_endpoint_allowed(p_endpoint), false)
    or not coalesce(pg_catalog.length(p_p256dh) between 1 and 256, false)
    or not coalesce(pg_catalog.length(p_auth) between 1 and 128, false) then
    raise exception 'عنوان اشتراك الإشعارات أو بياناته غير صالحة';
  end if;
  insert into public.push_subscriptions as subscription(app_scope,captain_id,admin_email,endpoint,p256dh,auth,auth_user_id)
  values(case when p_admin then 'admin' else 'captain' end,captain,administrator,p_endpoint,p_p256dh,p_auth,actor)
  on conflict(endpoint) do update set app_scope = excluded.app_scope,captain_id = excluded.captain_id,admin_email = excluded.admin_email,
      p256dh = excluded.p256dh,auth = excluded.auth,auth_user_id = excluded.auth_user_id
  where subscription.app_scope in ('captain','admin') and (subscription.auth_user_id = actor or (subscription.auth_user_id is null
    and subscription.captain_id is not distinct from captain
    and lower(subscription.admin_email) is not distinct from administrator
    and subscription.p256dh = p_p256dh and subscription.auth = p_auth));
  if not found then raise exception 'اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى'; end if;
end $$;
revoke all on function owner_private.save_verified_web_push(text,text,text,boolean) from public, anon, authenticated;

-- Keep the existing marketer-only RPC for old tabs. A role or account
-- change requires both original keys and always rotates the browser binding.
create function public.save_sales_web_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := naturecare_private.sales_actor();
  scope_name text;
  saved uuid;
begin
  if actor is null then raise exception 'غير مسموح'; end if;
  if exists (select from naturecare_private.staff_accounts where user_id=actor and role='supervisor') then
    if naturecare_private.supervisor_storefront_user() is distinct from actor then raise exception 'غير مسموح'; end if;
    scope_name := 'supervisor';
  elsif naturecare_private.marketer_may_receive_push(actor) then
    scope_name := 'marketer';
  else
    raise exception 'غير مسموح';
  end if;
  if not coalesce(owner_private.web_push_endpoint_allowed(p_endpoint), false)
    or not coalesce(pg_catalog.length(p_p256dh) between 1 and 256, false)
    or not coalesce(pg_catalog.length(p_auth) between 1 and 128, false) then
    raise exception 'عنوان اشتراك الإشعارات أو بياناته غير صالحة';
  end if;
  insert into public.push_subscriptions as s(app_scope, endpoint, p256dh, auth, auth_user_id)
  values(scope_name,p_endpoint,p_p256dh,p_auth,actor)
  on conflict(endpoint) do update set app_scope=excluded.app_scope, auth_user_id=excluded.auth_user_id,
    p256dh=excluded.p256dh, auth=excluded.auth,
    binding_id=case when s.app_scope=excluded.app_scope and s.auth_user_id=excluded.auth_user_id
      then s.binding_id else gen_random_uuid() end
  where s.app_scope in ('marketer','supervisor') and (
    (s.app_scope=excluded.app_scope and s.auth_user_id=excluded.auth_user_id)
    or (s.p256dh=excluded.p256dh and s.auth=excluded.auth))
  returning s.binding_id into saved;
  if saved is null then raise exception 'اشتراك الإشعارات مرتبط بحساب آخر على هذا المتصفح'; end if;
  return jsonb_build_object('binding_id',saved,'app_scope',scope_name,'account_id',actor);
end $$;

-- A delayed removal must not unsubscribe a later registration on the same endpoint.
create function public.remove_sales_web_push_subscription(p_endpoint text,p_binding uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where auth_user_id=public.current_business_auth_id()
    and app_scope in ('marketer','supervisor') and endpoint=p_endpoint and binding_id=p_binding
$$;
revoke all on function public.save_sales_web_push_subscription(text,text,text),
  public.remove_sales_web_push_subscription(text,uuid) from public,anon;
grant execute on function public.save_sales_web_push_subscription(text,text,text),
  public.remove_sales_web_push_subscription(text,uuid) to authenticated;

create function public.supervisor_web_push_targets(p_user uuid)
returns table(id uuid, binding_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.id,s.binding_id,s.endpoint,s.p256dh,s.auth from public.push_subscriptions s
  where s.app_scope='supervisor' and s.auth_user_id=p_user and owner_private.push_delivery_allowed()
    and owner_private.web_push_endpoint_allowed(s.endpoint) and naturecare_private.supervisor_storefront_enabled(p_user)
$$;
revoke all on function public.supervisor_web_push_targets(uuid) from public,anon,authenticated;
grant execute on function public.supervisor_web_push_targets(uuid) to service_role;

-- Replace the single gate. Both channels together still enqueue just one request.
create or replace function naturecare_private.push_supervisor_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; sec text; sale uuid; pickup uuid; dest text := '/marketer.html?notification=1';
begin
  if (not exists (select from public.supervisor_tracking_push_targets(new.user_id))
      and not exists (select from public.supervisor_web_push_targets(new.user_id)))
      or not naturecare_private.supervisor_notice_visible(new,new.user_id) then return null; end if;
  select value into u from public.push_config where key='fn_url';
  select value into sec from public.push_config where key='push_secret';
  if u is null or sec is null then return null; end if;
  if not new.sensitive then
    if new.kind='order' then
      select o.id into sale from public.orders o where o.id=new.order_id
        and naturecare_private.supervisor_owns_sale(o,new.user_id);
    elsif new.kind in ('follow_up','escalation_reply') and new.order_id is not null and new.team_id is not null then
      dest:=dest||'&team_notice='||new.id;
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

-- Only an opaque notice id travels to the browser. Resolve its team and
-- record under the current account and current browser binding at tap time.
create function public.supervisor_web_follow_destination(p_notice uuid,p_binding uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('team',n.team_id,'record',o.id)
  from naturecare_private.leader_notices n
  join public.orders o on o.id=n.order_id and o.origin_team_id=n.team_id and o.seller_role='marketer'
  where n.id=p_notice and not n.sensitive and n.kind in ('follow_up','escalation_reply')
    and n.user_id=auth.uid() and naturecare_private.supervisor_notice_visible(n,naturecare_private.supervisor_storefront_user())
    and exists (select from public.supervisor_web_push_targets(n.user_id) s where s.binding_id=p_binding)
$$;
revoke all on function public.supervisor_web_follow_destination(uuid,uuid) from public,anon;
grant execute on function public.supervisor_web_follow_destination(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
