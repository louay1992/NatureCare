-- The access helpers, with plans that are kept (load test of 23 December 2026, docs/perf/scale-review-2026-12.ar.md).
--
-- Every request of every app asks these functions who is calling: naturecare_private.member_id() alone took 13 ms, because
-- a «language sql» function that is SECURITY DEFINER cannot be inlined, and PostgreSQL parses and plans it again on every
-- call, with every function it calls in turn. In plpgsql the plan is made once per connection: member_id() takes 0.4 ms and
-- is_admin() 0.2 ms instead of 2.0 ms.
--
-- Nothing else changes: each body below is the current one, word for word, inside «begin return ( … ); end». Names,
-- arguments, results, STABLE, SECURITY DEFINER, search_path, owner and grants stay (create or replace keeps the last two).
-- tests/access-helper-plans.test.cjs asks the old and the new ones the same questions for every kind of session: roles,
-- inactive accounts, limited administrators, expired sessions and subscriptions, maintenance, telecom and customers.
begin;
set local lock_timeout = '5s';

create or replace function public.is_telecom_session() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select exists(select 1 from naturecare_private.telecom_members m where m.user_id=auth.uid()
    or m.email=(select lower(u.email) from auth.users u where u.id=auth.uid()))
); end $$;

create or replace function naturecare_private.otp_test_active(p_window uuid) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select exists (
    select 1 from naturecare_private.otp_test_window w
    join public.subscription_owners o on o.user_id = w.actor and o.active
    where w.window_id = p_window and w.ends_at > pg_catalog.statement_timestamp()
  )
); end $$;

create or replace function naturecare_private.otp_sales_phone(p_user uuid) returns text language plpgsql stable security definer set search_path = '' as $$
begin return (
  select a.phone from naturecare_private.staff_accounts a
  where a.user_id = p_user and a.role in ('marketer', 'supervisor', 'manager', 'deputy')
    and not exists (select 1 from public.admins d where d.auth_user_id = p_user)
    and not exists (select 1 from public.captains c where c.auth_user_id = p_user)
); end $$;

create or replace function public.current_business_auth_id() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return (
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id
        and (v.test_window is null or naturecare_private.otp_test_active(v.test_window)))
      or naturecare_private.otp_sales_phone(s.user_id) is null)
    and not exists (select 1 from public.customer_accounts c where c.user_id = s.user_id)
    and not public.is_telecom_session()
); end $$;

create or replace function public.subscription_is_current() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select not exists (
    select 1 from public.project_subscription s where s.id
    and (pg_catalog.now() at time zone 'Asia/Damascus')::date not between s.starts_on and s.valid_until
  )
); end $$;

create or replace function public.subscription_has_started() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select not exists(select 1 from public.project_subscription where id
    and starts_on > (pg_catalog.now() at time zone 'Asia/Damascus')::date)
); end $$;

create or replace function public.owner_runtime_available() returns boolean language plpgsql stable security definer set search_path = 'public', 'owner_private', 'pg_temp' as $$
begin return (
 select not maintenance and (session_cutoff is null or coalesce(to_timestamp(nullif(auth.jwt()->>'iat','')::double precision),'-infinity'::timestamptz)>=session_cutoff)
 from runtime_state where id
); end $$;

create or replace function naturecare_private.is_customer_user(p_user uuid) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select p_user is not null and exists (select 1 from public.customer_accounts where user_id = p_user)
); end $$;

create or replace function public.is_customer_session() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select naturecare_private.is_customer_user(auth.uid())
); end $$;

create or replace function public.is_subscription_owner() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select exists(select 1 from public.subscription_owners o where o.user_id = public.current_business_auth_id() and o.active)
); end $$;

create or replace function naturecare_private.sales_actor() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return (
 select actor from (select public.current_business_auth_id() actor) s where actor is not null
 and not exists(select 1 from public.admins where auth_user_id=actor)
 and not exists(select 1 from public.captains where auth_user_id=actor)
 and not exists(select 1 from public.subscription_owners where user_id=actor)
); end $$;

create or replace function naturecare_private.member_id() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return (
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
); end $$;

create or replace function naturecare_private.supervisor_storefront_user() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return (
  select coalesce(
    (select v.supervisor from naturecare_private.store_views v
      where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and naturecare_private.supervisor_storefront_enabled(v.supervisor)),
    (select me from (select naturecare_private.sales_actor() me) s where naturecare_private.supervisor_storefront_enabled(me)))
); end $$;

create or replace function public.my_captain_id() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return (
  select c.id from public.captains c where c.auth_user_id = public.current_business_auth_id() and c.active
    and public.subscription_is_current() and public.owner_runtime_available()
); end $$;

create or replace function naturecare_private.console_full_admin() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
 select public.subscription_is_current() and public.owner_runtime_available() and (
  public.is_subscription_owner() or exists (
   select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and a.perms is null
  )
 )
); end $$;

create or replace function public.console_can_access(p_section text, p_write boolean DEFAULT false) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
 select coalesce(p_section = any(naturecare_private.console_sections()) and p_write is not null
  and public.subscription_is_current() and public.owner_runtime_available() and (
   public.is_subscription_owner() or exists(
    select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and (
     a.perms is null or ('console:' || p_section || ':write') = any(a.perms)
     or (not p_write and ('console:' || p_section || ':read') = any(a.perms))
    )
   )
  ),false)
); end $$;

create or replace function naturecare_private.console_rpc_allowed() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
 select exists (
  select 1 from naturecare_private.console_rpc_access a
  where pg_catalog.current_setting('request.path',true) = '/rpc/' || a.rpc
    and pg_catalog.current_setting('request.method',true) in ('GET','POST')
    and public.console_can_access(a.section,a.write_required)
 )
); end $$;

create or replace function public.is_admin() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
 select coalesce(naturecare_private.console_full_admin(),false) or naturecare_private.console_rpc_allowed()
); end $$;

create or replace function public.has_perm(p text) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin return (
  select public.subscription_is_current() and public.owner_runtime_available() and (
    public.is_subscription_owner() or exists (
      select 1 from public.admins a where a.auth_user_id = public.current_business_auth_id() and (a.perms is null or p = any(a.perms))
    )
  )
); end $$;

create or replace function public.my_access() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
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
); end $$;

commit;
