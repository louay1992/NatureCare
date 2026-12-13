-- One independent owner row per supervisor. The validation rules for panels
-- and monthly target are inherited from the current home-layout contract.
create table naturecare_private.supervisor_home_preferences (
  like naturecare_private.marketer_home_preferences including defaults including constraints
);
alter table naturecare_private.supervisor_home_preferences rename column membership_id to user_id;
alter table naturecare_private.supervisor_home_preferences
  add primary key (user_id), add foreign key (user_id) references auth.users(id) on delete cascade;
alter table naturecare_private.supervisor_home_preferences enable row level security;
revoke all on naturecare_private.supervisor_home_preferences from public, anon, authenticated;
alter table naturecare_private.staff_accounts add column supervisor_avatar_path text
  check (supervisor_avatar_path is null or (role='supervisor' and supervisor_avatar_path=user_id::text||'/avatar.jpg'));

create or replace function public.marketer_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
    return (select jsonb_build_object('id',a.user_id,'name',a.name,'phone',a.phone,'avatar_path',a.supervisor_avatar_path)
      from naturecare_private.staff_accounts a where a.user_id=me and a.role='supervisor');
  end if;
  return (select jsonb_build_object('id',m.auth_user_id,'name',coalesce(a.name,m.name),
    'phone',coalesce(a.phone,m.phone),'avatar_path',m.avatar_path)
    from public.marketer_memberships m
    left join naturecare_private.staff_accounts a on a.user_id=m.auth_user_id and a.role='marketer' where m.id=member);
end $$;

create or replace function public.marketer_update_profile(p_name text default null, p_avatar boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.current_business_auth_id(); member uuid := naturecare_private.member_id();
  clean text := nullif(regexp_replace(btrim(p_name),'[[:space:]]+',' ','g'),'');
  picture text := case when p_avatar then uid::text || '/avatar.jpg' else null end;
begin
  if uid is null or (member is null and naturecare_private.supervisor_storefront_user() is distinct from uid) then
    raise exception 'يتطلب عضوية نشطة';
  end if;
  if p_name is not null and coalesce(char_length(clean),0) not between 2 and 120 then
    raise exception 'اكتبي اسماً من حرفين إلى 120 حرفاً';
  end if;
  if member is null then
    update naturecare_private.staff_accounts set name=coalesce(clean,name),
      supervisor_avatar_path=case when p_avatar is null then supervisor_avatar_path else picture end
    where user_id=uid and role='supervisor';
  else
    if p_name is not null then
      update naturecare_private.staff_accounts set name=clean where user_id=uid and role='marketer';
    end if;
    update public.marketer_memberships set name=coalesce(clean,name),
      avatar_path=case when p_avatar is null then avatar_path else picture end where id=member;
    if p_name is not null then
      update public.marketers set name=clean where id=(select marketer_id from public.marketer_memberships where id=member);
    end if;
  end if;
  return public.marketer_account();
end $$;

create or replace function public.marketer_home_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; layout jsonb;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
    select jsonb_build_object('cards',cards,'goal',monthly_deliveries,'smart',smart_order) into layout
    from naturecare_private.supervisor_home_preferences where user_id=me;
  else
    select jsonb_build_object('cards',cards,'goal',monthly_deliveries,'smart',smart_order) into layout
    from naturecare_private.marketer_home_preferences where membership_id=member;
  end if;
  return coalesce(layout, jsonb_build_object('cards',array['tracking','orders','sales','balance','points','rewards','campaigns',
    'deals','pickup','bestseller','repeat','occasion','invest','arrivals'],'goal',null,'smart',true));
end $$;

create or replace function public.marketer_save_home_layout(p_cards text[], p_goal integer, p_smart boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_cards is null or array_position(p_cards,null) is not null
    or cardinality(p_cards) <> (select count(distinct k) from unnest(p_cards) k)
  then raise exception 'راجعي اختيار البطاقات'; end if;
  if member is null then
    insert into naturecare_private.supervisor_home_preferences(user_id,cards,monthly_deliveries,smart_order)
    values(me,p_cards,p_goal,coalesce(p_smart,true))
    on conflict (user_id) do update set cards=excluded.cards, monthly_deliveries=excluded.monthly_deliveries,
      smart_order=excluded.smart_order;
  else
    insert into naturecare_private.marketer_home_preferences(membership_id,cards,monthly_deliveries,smart_order)
    values(member,p_cards,p_goal,coalesce(p_smart,true))
    on conflict (membership_id) do update set cards=excluded.cards, monthly_deliveries=excluded.monthly_deliveries,
      smart_order=excluded.smart_order;
  end if;
end $$;

-- Existing marketers retain their original targeting. A supervisor sees
-- company-wide cards, cards for her own province and teams she actually leads.
create or replace function naturecare_private.marketer_live_cards()
returns setof public.marketer_home_cards language sql stable security definer set search_path = '' as $$
  with viewer as materialized (
    select m.team_id, m.province_id from public.marketer_memberships m where m.id=naturecare_private.member_id()
    union all
    select t.id,a.province_id from naturecare_private.staff_accounts a
    join public.sales_teams t on t.supervisor_auth_id=a.user_id and t.active
    where a.user_id=naturecare_private.supervisor_storefront_user()
  )
  select c.* from public.marketer_home_cards c
  where c.published and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
    and exists (select 1 from viewer v where (c.team_id is null or c.team_id=v.team_id)
      and (c.province_id is null or c.province_id=v.province_id))
  order by c.position,c.id limit 12
$$;

-- Use the same theme/calendar decision, without inventing a membership anniversary.
create or replace function public.marketer_ambience() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid;
begin
  if member is not null then return naturecare_private.ambience_for(member,now()); end if;
  me:=naturecare_private.supervisor_storefront_user();
  if me is null then return jsonb_build_object('v',1,'scene',null,'reason','none','until',null,'next_check',null,'now',now()); end if;
  return naturecare_private.ambience_for(null,now()) || jsonb_build_object('first_name',
    (select split_part(btrim(a.name),' ',1) from naturecare_private.staff_accounts a where a.user_id=me));
end $$;

-- Pickup already uses the caller's own sales identity, limits, ledger lock
-- and receipt. Extend only the admission check; keep the exact debit,
-- cancellation, area, fee, replay and revision checks in that single pipeline.
do $$
declare target regprocedure; def text; patched text;
begin
  foreach target in array array['public.marketer_request_pickup(uuid,numeric,uuid,numeric)'::regprocedure,
    'public.marketer_submit_pickup(uuid,numeric,uuid,numeric,text,text,text)'::regprocedure,
    'public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text)'::regprocedure,
    'public.marketer_cancel_pickup(uuid,uuid,integer)'::regprocedure] loop
    def:=pg_get_functiondef(target);
    patched:=replace(def,'if naturecare_private.member_id() is null or ',
      'if (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) or ');
    if patched=def then raise exception 'Unrecognised pickup gate in %',target; end if;
    execute patched;
  end loop;
end $$;

notify pgrst, 'reload schema';
