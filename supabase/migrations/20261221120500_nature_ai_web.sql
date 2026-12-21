-- Project-local web switch. Applying the schema alone leaves all environments unchanged.
-- Both web roles use the existing zero-money receipt protocol in the private ledger.
begin;
set local lock_timeout='5s';

create function naturecare_private.launch_nature_ai_web() returns bigint
language plpgsql security invoker set search_path='' as $$
declare applied bigint;
begin
  -- One-time production bootstrap, never reset an owner decision, pause or revision.
  update naturecare_private.nature_ai_lab set revision=1,
    settings='{"revision":1,"enabled":true,"accounts":["web-sellers-v1"],
      "roles":["marketer","supervisor"],"platforms":["web"],"appVersions":[],
      "skills":["sale.prepare","knowledge.read"],"provider":"simulation","model":"simulation",
      "providerEnabled":false,"imagesEnabled":false,"countries":[],"dataKinds":[]}'::jsonb
    where singleton and revision=0 and settings is null and cardinality(paused)=0
      and not exists(select from naturecare_private.nature_ai_permissions)
      and not exists(select from naturecare_private.nature_ai_operations)
    returning revision into applied;
  if applied is null then raise exception 'web_launch_requires_unused_project'; end if;
  return applied;
end $$;
revoke all on function naturecare_private.launch_nature_ai_web() from public,anon,authenticated,service_role;

-- This read runs with the caller's JWT, never the service key. The Edge function
-- repeats it before returning a result. A claimed scope can only narrow access.
create or replace function public.nature_ai_identity(p_user uuid, p_scope jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  team uuid;
  store uuid;
  seller_role text;
  web_release boolean := exists(select 1 from naturecare_private.nature_ai_lab
    where settings->'accounts' = '["web-sellers-v1"]'::jsonb);
begin
  if actor is null or actor is distinct from p_user or jsonb_typeof(p_scope) is distinct from 'object'
     or public.subscription_is_current() is not true or public.owner_runtime_available() is not true
     or not exists (select 1 from auth.users u where u.id = actor
       and coalesce(u.email_confirmed_at, u.phone_confirmed_at) is not null
       and (u.banned_until is null or u.banned_until <= now())) then
    return null;
  end if;
  if p_scope = '{}'::jsonb then
    if public.owner_has_strong_session() is true then
      return jsonb_build_object('account', actor, 'role', 'owner', 'team', 'lab', 'store', 'lab');
    end if;
    return null;
  end if;

  -- A personal sale may not borrow a member's identity through team or guest views.
  if naturecare_private.sales_actor() is distinct from actor or naturecare_private.must_change_password(actor)
     or p_scope - array['role','teamId','storeId','platform','appVersion'] <> '{}'::jsonb
     or coalesce(p_scope->>'platform','') not in ('android','ios','web')
     or jsonb_typeof(p_scope->'appVersion') is distinct from 'string'
     or p_scope->>'appVersion' !~ '^v?[0-9]{1,8}([.][0-9]{1,8}){0,2}(-[A-Za-z0-9.-]{1,24})?$' then
    return null;
  end if;
  -- Web sellers use their own private sale workspace. Never create/publish a shop.
  -- Keep the isolated preview on its existing explicit store check.
  if web_release then
    if p_scope->>'platform' is distinct from 'web'
       or (p_scope ? 'storeId' and p_scope->>'storeId' is distinct from actor::text) then return null; end if;
    store := actor;
  else
    select s.id into store from public.seller_stores s
    where s.seller_auth_id = actor and s.status = 'active' and s.id::text = p_scope->>'storeId';
    if store is null then return null; end if;
  end if;

  if p_scope->>'role' = 'marketer' then
    select t.id into team
      from public.marketer_memberships m
      join public.sales_teams t on t.id = m.team_id and t.active
      join public.marketers mk on mk.id = m.marketer_id and mk.active
      join naturecare_private.staff_accounts a on a.user_id = m.auth_user_id and a.role = 'marketer'
      join naturecare_private.membership_periods mp on mp.member_id = m.id and mp.team_id = t.id and mp.ended_at is null
      where m.auth_user_id = actor and m.status = 'approved';
    seller_role := 'marketer';
  elsif p_scope->>'role' = 'supervisor' and naturecare_private.supervisor_storefront_enabled(actor) then
    -- Match the team's actual selection in supervisor_sale_team(), including a
    -- sales manager who also has an active personal supervisor assignment.
    team := (naturecare_private.my_primary_team(actor)).id;
    seller_role := 'supervisor';
  end if;
  if team is null or ((not web_release or p_scope ? 'teamId' or p_scope ? 'storeId')
      and team::text is distinct from p_scope->>'teamId') then return null; end if;
  return jsonb_build_object('account', actor, 'role', seller_role, 'team', team, 'store', store);
end $$;
revoke all on function public.nature_ai_identity(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.nature_ai_identity(uuid,jsonb) to authenticated;

-- Retain all original ownership, membership, pause, consent and local-route predicates.
-- The web marker is never a user id. It only matches a role enabled by the owner
-- and a private workspace whose id equals the verified actor.
do $migration$
declare
  target regprocedure;
  definition text;
  previous text;
  replacement text;
begin
  foreach target in array array['public.nature_ai_orders(jsonb,uuid)'::regprocedure,
                               'public.nature_ai_watch(uuid,uuid,uuid,integer,jsonb)'::regprocedure,
                               'public.nature_ai_expand(text,jsonb,jsonb)'::regprocedure] loop
    definition := pg_get_functiondef(target);
    if target = 'public.nature_ai_expand(text,jsonb,jsonb)'::regprocedure then
      previous := $$lab.settings->'accounts' ? actor_uid::text$$;
      replacement := $$(lab.settings->'accounts' ? actor_uid::text or
         (lab.settings->'accounts' = '["web-sellers-v1"]'::jsonb
          and lab.settings->'roles' ? (p_scope->>'role') and p_scope->>'storeId'=actor_uid::text))$$;
    else
      previous := $$l.settings->'accounts' ? actor::text$$;
      replacement := $$(l.settings->'accounts' ? actor::text or
         (l.settings->'accounts' = '["web-sellers-v1"]'::jsonb
          and l.settings->'roles' ? (p_scope->>'role') and p_scope->>'storeId'=actor::text))$$;
    end if;
    if position(previous in definition)=0 then raise exception 'unexpected routine %',target; end if;
    execute replace(definition,previous,replacement);
  end loop;
end;
$migration$;
commit;
