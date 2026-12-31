-- After reverting the clients. Restore the exact previous definitions and grants in place.
begin;
set local lock_timeout = '2s';
-- Keep the checked return RPC and its existing grants for already installed
-- clients. It has no cache dependency. Reapplying the migration is safe.
drop function public.captain_reference_settings(text);
drop function public.admin_shipping_overview(text),public.admin_area_coverage_options(text),public.admin_inventory_warehouses(text),
  public.seller_pricing_plans(bigint),public.admin_design_studio(jsonb);
-- From 20261218010000_sales_identity.sql
create or replace function public.staff_my_profile() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',case when sp.user_id is not null and naturecare_private.supervisor_storefront_enabled(a.user_id)
   then 'supervisor' else a.role end,'sales_title',case when sp.user_id is null then null when sp.general_id is null then 'general' else 'team' end,'name',a.name,'province',p.name,'team',t.name,'membership',m.status,
 'must_change_password',naturecare_private.must_change_password(a.user_id),
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'margin',s.default_margin) order by s.name)
 from public.sales_teams s where s.supervisor_auth_id=a.user_id and s.active),'[]'::jsonb))
 from naturecare_private.staff_accounts a left join naturecare_private.sales_profiles sp on sp.user_id=a.user_id left join public.delivery_provinces p on p.id=a.province_id
 left join public.marketer_memberships m on m.auth_user_id=a.user_id left join public.sales_teams t on t.id=m.team_id
 where a.user_id=public.current_business_auth_id() and public.subscription_is_current() and public.owner_runtime_available()
$$;
-- From 20261130000700_app_launcher_icons.sql
create or replace function public.app_brand_logo(p_app text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with live as (
    select l.* from public.app_brand_logos l
    where l.app = p_app and l.published
      and (l.starts_at is null or l.starts_at <= now())
      and (l.ends_at is null or l.ends_at > now())
      and public.subscription_is_current()
  )
  select case when logo.id is null and icon.id is null then null else jsonb_build_object(
    'id', logo.id, 'image_url', logo.image_url, 'ends_at', logo.ends_at,
    'icon', icon.launcher_icon, 'icon_ends_at', icon.ends_at) end
  from (select 1) one
  left join lateral (
    select * from live where image_url is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) logo on true
  left join lateral (
    select * from live where launcher_icon is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) icon on true
$$;
-- From 20261219212408_studio_library.sql
create or replace function naturecare_private.design_list(p_supervisor boolean, p_campaign uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with viewer as materialized (
   select case when not p_supervisor then naturecare_private.member_id() end as member,
     case when p_supervisor then naturecare_private.supervisor_storefront_enabled(naturecare_private.sales_actor()) end as supervisor
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'revision',v.revision,'spec',v.spec - 'scope') order by v.created_at desc),'[]'::jsonb)
 from naturecare_private.design_campaigns c join naturecare_private.design_versions v on v.campaign=c.id and v.revision=c.live
 cross join viewer u
 where (p_campaign is null or c.id=p_campaign) and (
   (u.supervisor and v.spec->>'scope' in ('supervisors','all'))
   or (u.member is not null and exists (select 1 from public.marketer_memberships m
      where m.id=u.member and m.auth_user_id=naturecare_private.sales_actor())
     and (v.spec->>'scope' in ('marketers','all') or (coalesce(v.spec->>'scope','pilot')='pilot' and u.member=any(v.audience))))
 )
 and ((v.spec->>'offer') is null or exists(select 1 from public.product_offers o where o.id=(v.spec->>'offer')::uuid
  and o.active and o.starts_at<=now() and (o.ends_at is null or o.ends_at>now())))
 and coalesce((v.spec->>'start')::timestamptz,'-infinity')<=now()
 and coalesce((v.spec->>'end')::timestamptz,'infinity')>now()
$$;
-- From 20261227102000_customer_store_light.sql
create or replace function public.customer_store_light(p_code text, p_known text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := public.customer_store(p_code); h text;
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  r := r || pg_catalog.jsonb_build_object(
    'store', r -> 'store' || pg_catalog.jsonb_build_object('chat', naturecare_private.customer_chat_on()),
    'products', coalesce((select pg_catalog.jsonb_agg(naturecare_private.store_light_product(p) order by n)
      from pg_catalog.jsonb_array_elements(r -> 'products') with ordinality x(p, n)), '[]'::jsonb));
  h := pg_catalog.md5(r::text);
  if p_known = h then return pg_catalog.jsonb_build_object('status', 'same', 'hash', h); end if;
  return r || pg_catalog.jsonb_build_object('hash', h);
end $$;
drop function naturecare_private.sales_reference_revisions(uuid,uuid,uuid,boolean), naturecare_private.design_windows(boolean,uuid);
drop trigger reward_places on public.delivery_provinces;
drop trigger reward_places on public.delivery_areas;
drop trigger reward_places on public.captains;
drop trigger reward_places on public.warehouses;
drop function naturecare_private.advance_reward_places();
drop table naturecare_private.reward_places_revision;
drop function naturecare_private.store_stamp(text);
drop table naturecare_private.store_validator;
notify pgrst, 'reload schema';
commit;
