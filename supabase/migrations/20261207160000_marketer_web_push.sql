-- Marketer web push (owner, 7 December 2026): the marketer app runs on https://web.nature-care.net for iPhone (the
-- home-screen web app, iOS 16.4+) and Android (Chrome tab or installed app), and her order notifications reach it there
-- like on the phone. Until now only an Android installation could be bound (native_push_devices), so a marketer who uses
-- the web app (every iPhone user) got nothing, and push_subscriptions only took captain or admin rows.
--
--  * push_subscriptions gets an app_scope ('captain', 'admin', 'marketer') and a binding_id. A row has exactly one owner
--    for its scope: a captain row its captain, an admin row its admin, a marketer row her own account (auth_user_id),
--    never a captain or an admin. Existing rows keep their owner and get their scope.
--  * public.save_marketer_push_subscription saves her browser's subscription (a known push service, valid keys) while
--    she has an approved membership in an active team, and returns its binding. Every message carries it; the app opens
--    a tap only when it matches the binding this browser saved for the signed-in account. Saving the same subscription
--    again keeps the binding. A browser subscription already saved by another account moves to the caller only when
--    she proves she holds it (the same keys, known only to that browser), and then gets a new binding, so a message
--    still queued for the earlier account never matches. public.remove_marketer_push_subscription removes her own.
--  * public.marketer_web_push_targets (service role only, for send-push) returns her subscriptions while delivery is
--    allowed (subscription current, no maintenance) and she may sell, like marketer_push_targets for phones.
--  * naturecare_private.marketer_has_push_target: a bound phone OR a browser subscription. Every marketer sender (order
--    status, captain operations, pickups, club tiers, investment) used to stop unless she had a bound phone; each now
--    asks this instead, so a web-only marketer reaches send-push. The functions are otherwise unchanged.
--  * The captain and admin save keeps its rules and records the scope; web_push_targets never returns a marketer row.
--
-- Tests: tests/marketer-web-push.test.cjs.
begin;
set local lock_timeout = '5s';

alter table public.push_subscriptions
  add column app_scope text not null default 'captain',
  add column binding_id uuid not null default gen_random_uuid();
update public.push_subscriptions set app_scope = 'admin' where admin_email is not null;
-- A row inserted without a scope (the captain and admin paths that predate it) takes the scope of its owner.
alter table public.push_subscriptions alter column app_scope drop default;
create or replace function naturecare_private.push_subscription_scope() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.app_scope is null then
    new.app_scope := case when new.admin_email is not null then 'admin' when new.captain_id is not null then 'captain' else 'marketer' end;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.push_subscription_scope() from public, anon, authenticated;
create trigger push_subscription_scope before insert on public.push_subscriptions
  for each row execute function naturecare_private.push_subscription_scope();
alter table public.push_subscriptions drop constraint if exists push_sub_owner;
alter table public.push_subscriptions add constraint push_sub_scope check (app_scope in ('captain', 'admin', 'marketer'));
alter table public.push_subscriptions add constraint push_sub_owner check (
  (app_scope = 'captain' and captain_id is not null and admin_email is null)
  or (app_scope = 'admin' and admin_email is not null and captain_id is null)
  or (app_scope = 'marketer' and auth_user_id is not null and captain_id is null and admin_email is null));
create index push_subscriptions_marketer on public.push_subscriptions(auth_user_id) where app_scope = 'marketer';

-- The captain and admin save (account_access_hardening), now recording the scope. A marketer row is never re-bound here.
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
  where subscription.app_scope <> 'marketer' and (subscription.auth_user_id = actor or (subscription.auth_user_id is null
    and subscription.captain_id is not distinct from captain
    and lower(subscription.admin_email) is not distinct from administrator
    and subscription.p256dh = p_p256dh and subscription.auth = p_auth));
  if not found then raise exception 'اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى'; end if;
end $$;
revoke all on function owner_private.save_verified_web_push(text,text,text,boolean) from public, anon, authenticated;

-- She may sell: an approved membership in an active team (the condition of marketer_push_targets).
create function naturecare_private.marketer_may_receive_push(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id
    where m.auth_user_id = p_user and m.status = 'approved' and t.active)
$$;
revoke all on function naturecare_private.marketer_may_receive_push(uuid) from public, anon, authenticated;

create function public.save_marketer_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  saved uuid;
begin
  if actor is null or not naturecare_private.marketer_may_receive_push(actor) then raise exception 'غير مسموح'; end if;
  if not coalesce(owner_private.web_push_endpoint_allowed(p_endpoint), false)
    or not coalesce(pg_catalog.length(p_p256dh) between 1 and 256, false)
    or not coalesce(pg_catalog.length(p_auth) between 1 and 128, false) then
    raise exception 'عنوان اشتراك الإشعارات أو بياناته غير صالحة';
  end if;
  insert into public.push_subscriptions as s(app_scope, captain_id, admin_email, endpoint, p256dh, auth, auth_user_id)
  values ('marketer', null, null, p_endpoint, p_p256dh, p_auth, actor)
  on conflict (endpoint) do update set app_scope = 'marketer', captain_id = null, admin_email = null,
      p256dh = excluded.p256dh, auth = excluded.auth, auth_user_id = excluded.auth_user_id,
      -- A new owner: a new binding, so nothing still queued for the earlier account matches hers.
      binding_id = case when s.app_scope = 'marketer' and s.auth_user_id = excluded.auth_user_id then s.binding_id else gen_random_uuid() end
  -- Only a marketer row ever moves: a captain's or admin's subscription on this browser is never taken over, keys or not.
  where s.app_scope = 'marketer'
    and (s.auth_user_id = excluded.auth_user_id or (s.p256dh = excluded.p256dh and s.auth = excluded.auth))
  returning s.binding_id into saved;
  if saved is null then raise exception 'اشتراك الإشعارات مرتبط بحساب آخر على هذا المتصفح'; end if;
  return saved;
end $$;
revoke all on function public.save_marketer_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_marketer_push_subscription(text, text, text) to authenticated;

create function public.remove_marketer_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions
  where endpoint = p_endpoint and app_scope = 'marketer' and auth_user_id = public.current_business_auth_id()
$$;
revoke all on function public.remove_marketer_push_subscription(text) from public, anon;
grant execute on function public.remove_marketer_push_subscription(text) to authenticated;

create function public.marketer_web_push_targets(p_user uuid)
returns table(id uuid, binding_id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.binding_id, s.endpoint, s.p256dh, s.auth from public.push_subscriptions s
  where owner_private.push_delivery_allowed() and s.app_scope = 'marketer' and s.auth_user_id = p_user
    and owner_private.web_push_endpoint_allowed(s.endpoint) and naturecare_private.marketer_may_receive_push(p_user)
$$;
revoke all on function public.marketer_web_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.marketer_web_push_targets(uuid) to service_role;

-- A bound phone or a browser subscription: the senders below call send-push only then.
create function naturecare_private.marketer_has_push_target(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and (
    exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope = 'marketer' and d.user_id = p_user)
    or exists (select 1 from public.push_subscriptions s where s.app_scope = 'marketer' and s.auth_user_id = p_user))
$$;
revoke all on function naturecare_private.marketer_has_push_target(uuid) from public, anon, authenticated;

-- The marketer senders: unchanged but for the gate (a bound phone OR a browser subscription).

-- naturecare_private.push_order_to_marketer (20261129200000_marketer_timeline_and_push.sql), with the new gate.
create or replace function naturecare_private.push_order_to_marketer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid; u text; sec text; label text;
begin
  if new.order_source <> 'marketer_app' or new.membership_id is null or new.status is not distinct from old.status then return new; end if;
  label := case new.status when 'assigned' then 'أُسند للكابتن' when 'in_delivery' then 'قيد التوصيل'
    when 'no_answer' then 'لم يردّ الزبون' when 'closed' then 'مغلق — يحتاج متابعتك' when 'other' then 'ملاحظة من الكابتن'
    when 'delivered' then 'تم التسليم' when 'cancelled' then 'أُلغي' when 'returned' then 'مرتجع' else null end;
  if label is null then return new; end if;
  select m.auth_user_id into owner from public.marketer_memberships m where m.id = new.membership_id;
  if owner is null or not naturecare_private.marketer_has_push_target(owner)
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

-- naturecare_private.push_marketer_order (20261130000900_captain_order_operations.sql), with the new gate.
create or replace function naturecare_private.push_marketer_order(p_order uuid, p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders; owner uuid; u text; sec text;
begin
 select * into o from public.orders where id=p_order;
 if o.membership_id is null then return; end if;
 select m.auth_user_id into owner from public.marketer_memberships m where m.id=o.membership_id;
 if owner is null or not naturecare_private.marketer_has_push_target(owner) then return; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return; end if;
 begin
  perform net.http_post(url := u,
   body := jsonb_build_object('marketer_user',owner,'order_id',o.id,'tag','m'||o.id,'title','تحديث طلبك رقم '||o.order_no,'body',p_body),
   headers := jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null;
 end;
end $$;

-- naturecare_private.push_withdrawal (20261130002200_pickup_workspace.sql), with the new gate.
create or replace function naturecare_private.push_withdrawal(p_user uuid, p_no bigint, p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare u text; sec text; pickup uuid;
begin
 if p_user is null or not naturecare_private.marketer_has_push_target(p_user) then return; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return; end if;
 select id into pickup from naturecare_private.withdrawals where user_id=p_user and request_no=p_no;
 begin
  perform net.http_post(url := u,
   body := jsonb_build_object('marketer_user',p_user,'tag','w'||p_no,'title','طلب القبض رقم '||p_no,'body',p_body,'pickup_id',pickup,'url','/marketer.html?pickup='||pickup),
   headers := jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null;
 end;
end $$;

-- naturecare_private.club_tier_crossing (20261203020000_club_tier_push.sql), with the new gate.
create or replace function naturecare_private.club_tier_crossing(p_member uuid,p_delta bigint) returns int
language plpgsql security definer set search_path='' as $$
declare after_n bigint;before_n bigint;reached public.marketer_club_tiers;owner uuid;u text;sec text;begin
 if p_member is null or p_delta is null or p_delta<=0 then return null;end if;
 -- Serialise with every other points writer of this marketer; the statements below read with a fresh snapshot.
 perform pg_advisory_xact_lock(61374,hashtext(p_member::text));
 after_n:=naturecare_private.club_level_points(p_member);
 -- Level points never go below zero, so neither does the value before this write.
 before_n:=greatest(0,after_n-p_delta);
 select * into reached from public.marketer_club_tiers where threshold<=after_n order by threshold desc,id desc limit 1;
 if reached.id is null or reached.threshold<=before_n then return null;end if;
 if exists(select 1 from naturecare_private.marketer_club_tier_ups where member_id=p_member and tier_id=reached.id and created_at=now()) then
  return null;
 end if;
 insert into naturecare_private.marketer_club_tier_ups(member_id,tier_id,tier_title,points_before,points_after)
  values(p_member,reached.id,reached.title,before_n,after_n);
 insert into naturecare_private.marketer_notices(member_id,kind,title,body)
  values(p_member,'points','أزهر مستوى جديد','وصلتِ إلى مستوى '||reached.title||' في نادي NatureCare.');
 select m.auth_user_id into owner from public.marketer_memberships m where m.id=p_member;
 if owner is null or not naturecare_private.marketer_has_push_target(owner) then
  return reached.id;
 end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return reached.id;end if;
 begin
  perform net.http_post(url:=u,
   body:=jsonb_build_object('marketer_user',owner,'tag','club-tier','title','أزهر مستوى جديد 🌸',
    'body','وصلتِ إلى مستوى '||reached.title||' في نادي NatureCare. افتحي أهدافي للاحتفال.',
    'url','/marketer.html?club=goals&celebrate='||reached.id),
   headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null; -- a notification must never block the points write
 end;
 return reached.id;
end $$;

-- naturecare_private.invest_notify (20261204100000_investment.sql), with the new gate.
create or replace function naturecare_private.invest_notify(p_user uuid, p_tag text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare u text; sec text;
begin
  begin
    insert into naturecare_private.marketer_notices(member_id, kind, title, body)
    select m.id, 'system', p_title, p_body from public.marketer_memberships m
    where m.auth_user_id = p_user and m.status = 'approved' limit 1;
    if not naturecare_private.marketer_has_push_target(p_user) then return; end if;
    select value into u from public.push_config where key = 'fn_url';
    select value into sec from public.push_config where key = 'push_secret';
    if u is null or sec is null then return; end if;
    perform net.http_post(url := u,
      body := jsonb_build_object('marketer_user', p_user, 'tag', p_tag, 'title', p_title, 'body', p_body, 'url', '/marketer.html?invest=1'),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
  exception when others then null;
  end;
end $$;

notify pgrst, 'reload schema';
commit;
