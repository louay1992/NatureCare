-- This read runs with the caller's JWT, never the service key. The Edge function
-- repeats it before returning a result. A claimed scope can only narrow access.
create function public.nature_ai_identity(p_user uuid, p_scope jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  team uuid;
  store uuid;
  seller_role text;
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
  select s.id into store from public.seller_stores s
    where s.seller_auth_id = actor and s.status = 'active' and s.id::text = p_scope->>'storeId';
  if store is null then return null; end if;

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
  if team is null or team::text is distinct from p_scope->>'teamId' then return null; end if;
  return jsonb_build_object('account', actor, 'role', seller_role, 'team', team, 'store', store);
end $$;
revoke all on function public.nature_ai_identity(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.nature_ai_identity(uuid,jsonb) to authenticated;
