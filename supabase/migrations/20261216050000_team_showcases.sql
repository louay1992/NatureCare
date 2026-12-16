-- «معارض الفريق» (docs/customer-app-plan.ar.md §5.3): a supervisor follows the showcases of her team's members, to see
-- and guide, never to edit. For each member: whether she opened and published her showcase, how many products her
-- customers see, how many wait for a profit or are above their ceiling, what a publish would change, and how many
-- customers are linked to her store. And one member's showcase as her customers see it now (her published arrangement
-- at her published prices), or her draft while she has not published.
--
-- A member's prices come from her team's catalogue and her own saved profits, which every catalogue function reads from
-- the session (naturecare_private.member_id()). The supervisor's read names the member in a transaction-local setting,
-- and member_id() honours it only for an approved member of an active team the session's own supervisor runs. Nothing
-- outside these reads sets it, it is cleared before they return, and a client cannot set it.

-- 1. The member a supervisor's read is about.
create or replace function naturecare_private.member_id() returns uuid language sql stable security definer set search_path='' as $$
 select coalesce(
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id and t.active
     join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.id=nullif(pg_catalog.current_setting('naturecare.team_view',true),'')::uuid and m.status='approved'
     and t.supervisor_auth_id=naturecare_private.sales_actor()
     and public.subscription_is_current() and public.owner_runtime_available()),
  (select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id join public.marketers mk on mk.id=m.marketer_id and mk.active
   where m.auth_user_id=naturecare_private.sales_actor() and m.status='approved' and t.active
   and public.subscription_is_current() and public.owner_runtime_available()))
$$;

create function naturecare_private.team_view_begin(p_member uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config('naturecare.team_view', p_member::text, true);
  if naturecare_private.member_id() is distinct from p_member then
    perform pg_catalog.set_config('naturecare.team_view', '', true);
    raise exception 'غير مسموح';
  end if;
end $$;

create function naturecare_private.team_view_end() returns void
language sql volatile set search_path = '' as $$
  select pg_catalog.set_config('naturecare.team_view', '', true); select null::void
$$;

-- Her saved profits ({product: amount}), as marketer_profit_preferences() returns them to her.
create function naturecare_private.member_profits(p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(product_id, amount), '{}'::jsonb)
  from naturecare_private.marketer_saved_profits where membership_id = p_member
$$;

-- 2. Her numbers: the counts and changes of her own showcase_state(), from her team's catalogue.
create function naturecare_private.team_showcase_numbers(s public.seller_stores, sc public.seller_showcases, p_catalog jsonb,
  p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lines jsonb := naturecare_private.showcase_lines(p_catalog, naturecare_private.member_profits(p_member),
  sc.prices, sc.draft -> 'hidden', sc.published -> 'hidden', s.published_revision > 0);
begin
  return pg_catalog.jsonb_build_object(
    'counts', (select pg_catalog.jsonb_build_object(
      'live', count(*) filter (where (l ->> 'live')::boolean),
      'ready', count(*) filter (where l ->> 'status' = 'ready'),
      'partial', count(*) filter (where l ->> 'status' = 'partial'),
      'no_profit', count(*) filter (where l ->> 'status' = 'no_profit'),
      'over_ceiling', count(*) filter (where l ->> 'status' = 'over_ceiling'),
      'hidden', count(*) filter (where l ->> 'status' = 'hidden')) from pg_catalog.jsonb_array_elements(lines) l),
    'changes', (naturecare_private.showcase_changes(s, sc, lines) ->> 'count')::integer);
end $$;

create function naturecare_private.team_store(s public.seller_stores) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.id is null then null else pg_catalog.jsonb_build_object('id', s.id, 'code', s.code, 'status', s.status,
    'link', 'https://shop.nature-care.net/s/' || s.code, 'published_revision', s.published_revision, 'published_at', s.published_at,
    'display_name', s.display_name, 'photo', s.photo_path) end
$$;

-- 3. Her team's showcases. The catalogue is her team's, so it is read once, as its first approved member's.
create function public.supervisor_team_showcases(p_team uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); first uuid; catalog jsonb; rows jsonb := '[]';
  m record; s public.seller_stores; sc public.seller_showcases; numbers jsonb;
begin
  select id into first from public.marketer_memberships where team_id = t.id and status = 'approved' order by id limit 1;
  if first is not null then
    perform naturecare_private.team_view_begin(first);
    catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
  end if;
  for m in select mm.id, mm.name, mm.status, mm.auth_user_id from public.marketer_memberships mm
    where mm.team_id = t.id and mm.status in ('approved', 'suspended') order by mm.name, mm.id loop
    s := null; sc := null; numbers := null;
    select * into s from public.seller_stores where seller_auth_id = m.auth_user_id;
    if s.id is not null then
      select * into sc from public.seller_showcases where store_id = s.id;
      if m.status = 'approved' and catalog is not null and sc.store_id is not null then
        numbers := naturecare_private.team_showcase_numbers(s, sc, catalog, m.id);
      end if;
    end if;
    rows := rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', m.id, 'name', m.name, 'status', m.status,
      'store', naturecare_private.team_store(s), 'updated_at', sc.updated_at,
      'counts', numbers -> 'counts', 'changes', (numbers ->> 'changes')::integer,
      'customers', case when s.id is null then 0 else
        (select count(*) from public.customer_links l where l.store_id = s.id and l.ended_at is null) end));
  end loop;
  return pg_catalog.jsonb_build_object('team', pg_catalog.jsonb_build_object('id', t.id, 'name', t.name), 'members', rows);
end $$;

-- 4. One member's showcase as her customers see it: her published arrangement, its identity from her store, at the
-- profits she published (a product above its ceiling now is withdrawn, as for her customers). Before her first
-- publish, her draft as she prepares it. Her numbers come with it.
create function public.supervisor_team_showcase(p_team uuid, p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); m public.marketer_memberships; s public.seller_stores;
  sc public.seller_showcases; catalog jsonb; state jsonb; lines jsonb; arrangement jsonb; published boolean;
begin
  select * into m from public.marketer_memberships where id = p_member and team_id = t.id;
  if m.id is null then raise exception 'هذه العضوية ليست في فريقكِ'; end if;
  if m.status <> 'approved' then raise exception 'معرضها غير متاح الآن؛ عضويتها غير فعالة'; end if;
  select * into s from public.seller_stores where seller_auth_id = m.auth_user_id;
  if s.id is not null then select * into sc from public.seller_showcases where store_id = s.id; end if;
  if sc.store_id is null then
    return pg_catalog.jsonb_build_object('member', pg_catalog.jsonb_build_object('id', m.id, 'name', m.name), 'state', null);
  end if;
  perform naturecare_private.team_view_begin(m.id);
  catalog := naturecare_private.storefront_catalog();
  state := naturecare_private.showcase_state(s.id);
  perform naturecare_private.team_view_end();
  published := s.published_revision > 0;
  if published then
    arrangement := sc.published || pg_catalog.jsonb_build_object('identity', pg_catalog.jsonb_build_object(
      'display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome, 'cover', s.cover, 'reply_hours', s.reply_hours,
      'photo', s.photo_path, 'cover_photo', s.cover_path));
    lines := naturecare_private.showcase_lines(catalog, sc.prices, sc.prices, sc.published -> 'hidden', sc.published -> 'hidden', true);
    state := state || pg_catalog.jsonb_build_object('draft', arrangement, 'products', lines,
      'company_offers', naturecare_private.showcase_company_offers(catalog, sc.published -> 'hidden_offers'),
      'offer_checks', naturecare_private.showcase_offer_checks(sc.published -> 'offers', lines));
  end if;
  return pg_catalog.jsonb_build_object('member', pg_catalog.jsonb_build_object('id', m.id, 'name', m.name),
    'published', published, 'state', state);
end $$;

-- 5. Her members' showcase photos, to draw the showcase she opens (in public: storage policies run as the client).
create function public.team_showcase_photo_visible(p_owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id and t.active
    where m.auth_user_id::text = p_owner and m.status in ('approved', 'suspended')
      and t.supervisor_auth_id = naturecare_private.sales_actor())
$$;

do $$
begin
  if to_regclass('storage.objects') is not null then
    execute $policy$create policy seller_pictures_team_read on storage.objects for select to authenticated
      using (bucket_id = 'showcase-photos' and (select public.team_showcase_photo_visible(split_part(name, '/', 1))))$policy$;
  end if;
end $$;

revoke all on function naturecare_private.team_view_begin(uuid), naturecare_private.team_view_end(),
  naturecare_private.member_profits(uuid), naturecare_private.team_store(public.seller_stores),
  naturecare_private.team_showcase_numbers(public.seller_stores, public.seller_showcases, jsonb, uuid)
  from public, anon, authenticated;
revoke all on function public.team_showcase_photo_visible(text) from public, anon;
grant execute on function public.team_showcase_photo_visible(text) to authenticated;
revoke all on function public.supervisor_team_showcases(uuid), public.supervisor_team_showcase(uuid, uuid) from public, anon;
grant execute on function public.supervisor_team_showcases(uuid), public.supervisor_team_showcase(uuid, uuid) to authenticated;

-- 6. «أثر تسعيري على الزبون»: before she approves a new margin, what her members' customers will pay. A member's
-- customer price is the team price and her saved profit; a new team price moves it by the same amount, and moves her
-- ceiling (the product's cap of the team price), so a lower margin can withdraw a product whose profit no longer fits
-- until she reprices it. The administration sets the rise above which the supervisor is warned (10% by default).
alter table public.commerce_settings add column customer_rise_warn numeric(5,2) not null default 10
  check (customer_rise_warn between 0 and 100 and round(customer_rise_warn, 2) = customer_rise_warn);

-- The settings save keeps every earlier rule: the warning travels with the limits (and presets) in the same write, from
-- the console that sends presets and from one that sends the limits alone.
do $warn$
declare
  src text := pg_get_functiondef('naturecare_private.commerce_save(text,uuid,jsonb)'::regprocedure);
  block text := $new$
  if p_data ? 'customer_rise_warn' then
    if jsonb_typeof(p_data->'customer_rise_warn') <> 'number' or (p_data->>'customer_rise_warn')::numeric not between 0 and 100
      or round((p_data->>'customer_rise_warn')::numeric, 2) <> (p_data->>'customer_rise_warn')::numeric then
      raise exception 'نسبة التنبيه من 0 إلى 100٪ بمنزلتين عشريتين على الأكثر';
    end if;
    update public.commerce_settings set customer_rise_warn=(p_data->>'customer_rise_warn')::numeric where id;
  end if;$new$;
  presets text := $old$supervisor_price_presets=excluded.supervisor_price_presets,updated_at=now();$old$;
  plain text := $old$supervisor_max=excluded.supervisor_max,updated_at=now();$old$;
begin
  if (pg_catalog.length(src) - pg_catalog.length(pg_catalog.replace(src, presets, ''))) <> pg_catalog.length(presets)
    or (pg_catalog.length(src) - pg_catalog.length(pg_catalog.replace(src, plain, ''))) <> pg_catalog.length(plain) then
    raise exception 'Unexpected commerce settings contract';
  end if;
  execute pg_catalog.replace(pg_catalog.replace(src, presets, presets || block), plain, plain || block);
end $warn$;

-- The plan's own review (supervisor_price_plan: her team, the same revision), then each changed price against the
-- profits her approved members saved on it (any option of a family), inside the ceiling today.
create function public.supervisor_price_impact(p_team uuid, p_plan jsonb, p_revision text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  review jsonb := public.supervisor_price_plan(p_team, p_plan, p_revision);
  warn numeric := coalesce((select s.customer_rise_warn from public.commerce_settings s where s.id), 10);
  rows jsonb;
begin
  with changed as (
    select (r ->> 'id')::uuid id, (r ->> 'before')::numeric before, (r ->> 'after')::numeric after
    from pg_catalog.jsonb_array_elements(review -> 'rows') r
    where not (r ->> 'protected')::boolean and r ->> 'before' is not null and r ->> 'after' is not null
      and (r ->> 'before')::numeric <> (r ->> 'after')::numeric),
  saved as (
    select x.id, x.before, x.after, sp.membership_id, sp.amount, p.marketer_profit_cap cap
    from changed x
    join public.products p on p.id = x.id or p.family_id = x.id
    join naturecare_private.marketer_saved_profits sp on sp.product_id = p.id
    join public.marketer_memberships m on m.id = sp.membership_id and m.team_id = p_team and m.status = 'approved'
    where p.marketer_profit_cap is not null and sp.amount > 0 and sp.amount <= trunc(x.before * p.marketer_profit_cap / 100, 2)),
  lines as (
    select id, before, after, membership_id, before + amount was, after + amount now,
      amount > trunc(after * cap / 100, 2) out from saved),
  per as (
    select id, min(before) before, min(after) after, count(distinct membership_id) members,
      count(distinct membership_id) filter (where out) withdrawn,
      pg_catalog.jsonb_build_object('min', min(was), 'max', max(was)) customer_before,
      case when bool_and(out) then null else pg_catalog.jsonb_build_object('min', min(now) filter (where not out),
        'max', max(now) filter (where not out)) end customer_after,
      max(round(100 * (now - was) / was, 2)) filter (where not out) rise
    from lines group by id)
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', id, 'before', before, 'after', after,
      'members', members, 'withdrawn', withdrawn, 'customer_before', customer_before, 'customer_after', customer_after,
      'rise', rise, 'warn', coalesce(rise > warn, false)) order by withdrawn desc, rise desc nulls last, id), '[]'::jsonb)
    into rows from per;
  return pg_catalog.jsonb_build_object('warn', warn, 'products', rows, 'summary', pg_catalog.jsonb_build_object(
    'products', pg_catalog.jsonb_array_length(rows),
    'members', (select count(distinct sp.membership_id) from pg_catalog.jsonb_array_elements(rows) r
      join public.products p on p.id = (r ->> 'id')::uuid or p.family_id = (r ->> 'id')::uuid
      join naturecare_private.marketer_saved_profits sp on sp.product_id = p.id
      join public.marketer_memberships m on m.id = sp.membership_id and m.team_id = p_team and m.status = 'approved'
      where sp.amount > 0 and sp.amount <= trunc((r ->> 'before')::numeric * p.marketer_profit_cap / 100, 2)),
    'rising', (select count(*) from pg_catalog.jsonb_array_elements(rows) r where (r ->> 'warn')::boolean),
    'withdrawn', (select coalesce(sum((r ->> 'withdrawn')::integer), 0) from pg_catalog.jsonb_array_elements(rows) r),
    'withdrawn_members', (select count(distinct sp.membership_id) from pg_catalog.jsonb_array_elements(rows) r
      join public.products p on p.id = (r ->> 'id')::uuid or p.family_id = (r ->> 'id')::uuid
      join naturecare_private.marketer_saved_profits sp on sp.product_id = p.id
      join public.marketer_memberships m on m.id = sp.membership_id and m.team_id = p_team and m.status = 'approved'
      where sp.amount > 0 and sp.amount <= trunc((r ->> 'before')::numeric * p.marketer_profit_cap / 100, 2)
        and sp.amount > trunc((r ->> 'after')::numeric * p.marketer_profit_cap / 100, 2))));
end $$;

revoke all on function public.supervisor_price_impact(uuid, jsonb, text) from public, anon;
grant execute on function public.supervisor_price_impact(uuid, jsonb, text) to authenticated;
