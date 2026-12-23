-- Rollback of 20261224011000_access_helper_plans.sql: the access helpers in SQL, as before. Same answers, slower. Run only on the owner's decision.
begin;

CREATE OR REPLACE FUNCTION public.is_telecom_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from naturecare_private.telecom_members m where m.user_id=auth.uid()
    or m.email=(select lower(u.email) from auth.users u where u.id=auth.uid()))
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.otp_test_active(p_window uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from naturecare_private.otp_test_window w
    join public.subscription_owners o on o.user_id = w.actor and o.active
    where w.window_id = p_window and w.ends_at > pg_catalog.statement_timestamp()
  )
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.otp_sales_phone(p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.phone from naturecare_private.staff_accounts a
  where a.user_id = p_user and a.role in ('marketer', 'supervisor', 'manager', 'deputy')
    and not exists (select 1 from public.admins d where d.auth_user_id = p_user)
    and not exists (select 1 from public.captains c where c.auth_user_id = p_user)
$function$;

CREATE OR REPLACE FUNCTION public.current_business_auth_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id
        and (v.test_window is null or naturecare_private.otp_test_active(v.test_window)))
      or naturecare_private.otp_sales_phone(s.user_id) is null)
    and not exists (select 1 from public.customer_accounts c where c.user_id = s.user_id)
    and not public.is_telecom_session()
$function$;

CREATE OR REPLACE FUNCTION public.subscription_is_current()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not exists (
    select 1 from public.project_subscription s where s.id
    and (pg_catalog.now() at time zone 'Asia/Damascus')::date not between s.starts_on and s.valid_until
  )
$function$;

CREATE OR REPLACE FUNCTION public.subscription_has_started()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not exists(select 1 from public.project_subscription where id
    and starts_on > (pg_catalog.now() at time zone 'Asia/Damascus')::date)
$function$;

CREATE OR REPLACE FUNCTION public.owner_runtime_available()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'owner_private', 'pg_temp'
AS $function$
 select not maintenance and (session_cutoff is null or coalesce(to_timestamp(nullif(auth.jwt()->>'iat','')::double precision),'-infinity'::timestamptz)>=session_cutoff)
 from runtime_state where id;
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.is_customer_user(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_user is not null and exists (select 1 from public.customer_accounts where user_id = p_user)
$function$;

CREATE OR REPLACE FUNCTION public.is_customer_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select naturecare_private.is_customer_user(auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.is_subscription_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.subscription_owners o where o.user_id = public.current_business_auth_id() and o.active)
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.sales_actor()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select actor from (select public.current_business_auth_id() actor) s where actor is not null
 and not exists(select 1 from public.admins where auth_user_id=actor)
 and not exists(select 1 from public.captains where auth_user_id=actor)
 and not exists(select 1 from public.subscription_owners where user_id=actor)
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.member_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(
  (select m.id from naturecare_private.store_views v join public.marketer_memberships m on m.id = v.member
     join public.sales_teams t on t.id = m.team_id and t.active join public.marketers mk on mk.id = m.marketer_id and mk.active
   where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and m.status = 'approved'
     and public.subscription_is_current() and public.owner_runtime_available()),
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id and t.active
     join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.id=nullif(pg_catalog.current_setting('naturecare.team_view',true),'')::uuid and m.status='approved'
     and t.supervisor_auth_id=naturecare_private.sales_actor()
     and public.subscription_is_current() and public.owner_runtime_available()),
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.auth_user_id=naturecare_private.sales_actor() and m.status='approved' and t.active
   and public.subscription_is_current() and public.owner_runtime_available()))
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.supervisor_storefront_user()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select v.supervisor from naturecare_private.store_views v
      where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and naturecare_private.supervisor_storefront_enabled(v.supervisor)),
    (select me from (select naturecare_private.sales_actor() me) s where naturecare_private.supervisor_storefront_enabled(me)))
$function$;

CREATE OR REPLACE FUNCTION public.my_captain_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id from public.captains c where c.auth_user_id = public.current_business_auth_id() and c.active
    and public.subscription_is_current() and public.owner_runtime_available()
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.console_full_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select public.subscription_is_current() and public.owner_runtime_available() and (
  public.is_subscription_owner() or exists (
   select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and a.perms is null
  )
 )
$function$;

CREATE OR REPLACE FUNCTION public.console_can_access(p_section text, p_write boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(p_section = any(naturecare_private.console_sections()) and p_write is not null
  and public.subscription_is_current() and public.owner_runtime_available() and (
   public.is_subscription_owner() or exists(
    select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and (
     a.perms is null or ('console:' || p_section || ':write') = any(a.perms)
     or (not p_write and ('console:' || p_section || ':read') = any(a.perms))
    )
   )
  ),false)
$function$;

CREATE OR REPLACE FUNCTION naturecare_private.console_rpc_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from naturecare_private.console_rpc_access a
  where pg_catalog.current_setting('request.path',true) = '/rpc/' || a.rpc
    and pg_catalog.current_setting('request.method',true) in ('GET','POST')
    and public.console_can_access(a.section,a.write_required)
 )
$function$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(naturecare_private.console_full_admin(),false) or naturecare_private.console_rpc_allowed()
$function$;

CREATE OR REPLACE FUNCTION public.has_perm(p text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.subscription_is_current() and public.owner_runtime_available() and (
    public.is_subscription_owner() or exists (
      select 1 from public.admins a where a.auth_user_id = public.current_business_auth_id() and (a.perms is null or p = any(a.perms))
    )
  )
$function$;

CREATE OR REPLACE FUNCTION public.my_access()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when not coalesce(public.subscription_is_current() and public.owner_runtime_available(), false)
      then '{"role":"none","perms":[]}'::jsonb
    when public.is_subscription_owner()
      then '{"role":"full","perms":[],"is_owner":true}'::jsonb
    else coalesce((
      select pg_catalog.jsonb_build_object('role', case when a.perms is null then 'full' else 'staff' end,
        'perms', coalesce(pg_catalog.to_jsonb(a.perms), '[]'::jsonb))
      from public.admins a where a.auth_user_id = public.current_business_auth_id()
    ), '{"role":"none","perms":[]}'::jsonb)
  end
$function$;
commit;
