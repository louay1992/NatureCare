-- A shared Plus response backed by supervisor sales. Club balances, tier
-- windows, reward stock and claim ids stay authoritative in the original
-- supervisor_points and supervisor_club_redeem implementations.
create table naturecare_private.supervisor_club_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  target_reward uuid references public.marketer_rewards(id) on delete set null,
  garden text not null default 'compact' check (garden in ('show','compact','hide')),
  account_target boolean not null default false,
  expiry_reminders boolean not null default true,
  remind_days integer not null default 7 check (remind_days in (3,7,14,30))
);
create table naturecare_private.supervisor_reward_favourites (
  user_id uuid references auth.users(id) on delete cascade,
  reward_id uuid references public.marketer_rewards(id) on delete cascade,
  primary key(user_id,reward_id)
);
alter table naturecare_private.supervisor_club_preferences enable row level security;
alter table naturecare_private.supervisor_reward_favourites enable row level security;
revoke all on naturecare_private.supervisor_club_preferences, naturecare_private.supervisor_reward_favourites
  from public, anon, authenticated;

create function naturecare_private.supervisor_programme(me uuid, points jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  -- The old supervisor-only client lacks the voucher review and checkout
  -- paths. Enable those offers on the shared, revision-aware client.
  with rewards as (
    select case when j->>'kind'='voucher' then j||'{"eligible":true}'::jsonb else j end r, pos
    from jsonb_array_elements(points->'rewards') with ordinality as x(j,pos)
  )
  select (points - 'rows') || jsonb_build_object(
    'club_schema', 1, 'club_admin_schema', 1, 'tier_up',
      (select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
        from naturecare_private.supervisor_tier_ups u where u.user_id=me order by u.id desc limit 1),
    'rewards', coalesce((select jsonb_agg(r order by pos) from rewards),'[]'::jsonb),
    'preferences', coalesce((select to_jsonb(p)-'user_id' from naturecare_private.supervisor_club_preferences p where user_id=me),
      jsonb_build_object('target_reward',null,'garden','compact','account_target',false,'expiry_reminders',true,'remind_days',7)),
    'tiers', (select jsonb_agg(t order by t.threshold,t.id) from public.marketer_club_tiers t),
    'favourites', coalesce((select jsonb_agg(reward_id order by reward_id)
      from naturecare_private.supervisor_reward_favourites where user_id=me),'[]'::jsonb),
    'target', (select r || jsonb_build_object('available_now',(r->>'quantity')::integer>0 and (r->>'eligible')::boolean)
      from rewards join naturecare_private.supervisor_club_preferences p
        on p.user_id=me and p.target_reward=(r->>'id')::uuid),
    'reserved', coalesce((select sum(cost) from naturecare_private.marketer_reward_claims
      where leader_auth_id=me and state='pending'),0),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('order_id',r.order_id,'order_no',r.order_no,
        'earned',case when r.state='returned' then greatest(0,r.earned+r.exchanged) else r.points end,
        'remaining',greatest(0,r.points-r.used),'earned_at',r.earned_at,
        'expires_at',r.expires_at,'reversed_at',case when r.state='returned' then r.updated_at end)
      order by r.earned_at desc,r.order_id desc)
      from (select s.*,o.status_at as updated_at from naturecare_private.supervisor_point_rows(me) s
        join public.orders o on o.id=s.order_id where s.state<>'waiting'
        order by s.earned_at desc,s.order_id desc limit 100) r),'[]'::jsonb),
    -- Goals for a supervisor come from the goals RPC with her own actor.
    -- No rights are inherited from team members by loading the storefront.
    'goals','[]'::jsonb, 'vouchers','[]'::jsonb, 'voucher_orders','[]'::jsonb, 'point_adjustments',
      coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'points',a.points,'created_at',a.earned_at,
        'expires_at',a.expires_at,'remaining',greatest(0,a.points-c.used),'reason',
        case a.kind when 'wheel' then 'مكافأة قرص الجوائز' else 'مكافأة النشاط الشهري' end)
        order by a.earned_at desc,a.id desc) from
        (select * from naturecare_private.supervisor_bonus_lots where user_id=me order by earned_at desc,id desc limit 100) a
        join naturecare_private.supervisor_point_credits(me) c on c.bonus_id=a.id),'[]'::jsonb))
$$;
revoke all on function naturecare_private.supervisor_programme(uuid,jsonb) from public,anon,authenticated;

create or replace function public.marketer_programme() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; doc jsonb;
begin
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    return naturecare_private.supervisor_programme(me,public.supervisor_points());
  end if;
  doc:=public.marketer_programme_before_tier_push();
  return doc || jsonb_build_object('tier_up',(select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
    from naturecare_private.marketer_club_tier_ups u where u.member_id=member order by u.id desc limit 1));
end $$;

create or replace function public.marketer_club_refresh() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; days integer; n bigint; deadline timestamptz;
begin
  if member is not null then
    perform naturecare_private.club_expiry_notice(member);
    perform naturecare_private.goal_voucher_sweep(member);
  else
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    select case when p.expiry_reminders then p.remind_days else 0 end into days
      from naturecare_private.supervisor_club_preferences p where p.user_id=me;
    if coalesce(days,7)>0 then
      select sum(points-used),min(expires_at) into n,deadline from naturecare_private.supervisor_point_credits(me)
      where state in ('active','partly_returned') and points>used and expires_at<=now()+make_interval(days=>coalesce(days,7));
      if n>0 then
        perform naturecare_private.leader_notify(me,'club_expiry','استفيدي من نقاطك',
          n||' نقطة قريبة الانتهاء، أقرب موعد '||to_char(deadline at time zone 'Asia/Damascus','DD/MM/YYYY'),
          null,null,null,'supervisor-club-expiry:'||me||':'||(now() at time zone 'Asia/Damascus')::date);
      end if;
    end if;
  end if;
  return public.marketer_programme();
end $$;

create or replace function public.marketer_club_redeem(p_claim uuid,p_reward uuid,p_expected integer,p_recipient jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; existed boolean; member uuid:=naturecare_private.member_id();
begin
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    -- Read allocation history in a fresh statement, once the claim and
    -- all its lot uses are visible to the stable programme query.
    perform public.supervisor_club_redeem(p_claim,p_reward,p_expected,p_recipient);
    return public.marketer_programme();
  end if;
  if exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim and member_id is distinct from member)
    then raise exception 'مرجع استبدال غير صالح'; end if;
  existed:=exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim);
  perform naturecare_private.marketer_club_redeem_before_delivery(p_claim,p_reward,p_expected,p_recipient);
  if not existed then perform naturecare_private.route_reward_delivery(p_claim,p_recipient); end if;
  return public.marketer_programme();
end $$;

-- Existing preference mutations remain private implementations for marketers.
alter function public.marketer_club_preference(text,uuid,text) set schema naturecare_private;
revoke all on function naturecare_private.marketer_club_preference(text,uuid,text) from public,anon,authenticated;
create function public.marketer_club_preference(p_action text,p_reward uuid default null,p_value text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid:=naturecare_private.supervisor_storefront_user();
begin
  if me is null then return naturecare_private.marketer_club_preference(p_action,p_reward,p_value); end if;
  perform pg_advisory_xact_lock(61374,hashtext(me::text));
  if p_reward is not null and (p_action='target' or p_value='true') and not exists(
    select 1 from public.marketer_rewards where id=p_reward and active and archived_at is null
      and kind in ('cash','product','gift','voucher') and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()))
    then raise exception 'العرض غير متاح'; end if;
  insert into naturecare_private.supervisor_club_preferences(user_id) values(me) on conflict do nothing;
  if p_action='target' then
    update naturecare_private.supervisor_club_preferences set target_reward=p_reward where user_id=me;
  elsif p_action='favourite' and p_reward is not null and p_value in ('true','false') then
    if p_value='true' then
      insert into naturecare_private.supervisor_reward_favourites(user_id,reward_id) values(me,p_reward) on conflict do nothing;
    else delete from naturecare_private.supervisor_reward_favourites where user_id=me and reward_id=p_reward; end if;
  elsif p_action='garden' and p_value in ('show','compact','hide') then
    update naturecare_private.supervisor_club_preferences set garden=p_value where user_id=me;
  elsif p_action='account_target' and p_value in ('true','false') then
    update naturecare_private.supervisor_club_preferences set account_target=p_value='true' where user_id=me;
  elsif p_action='reminders' and p_value in ('true','false') then
    update naturecare_private.supervisor_club_preferences set expiry_reminders=p_value='true' where user_id=me;
  elsif p_action='remind_days' and p_value in ('3','7','14','30') then
    update naturecare_private.supervisor_club_preferences set remind_days=p_value::int where user_id=me;
  else raise exception 'تفضيل غير صالح'; end if;
  return public.marketer_programme();
end $$;
revoke all on function public.marketer_club_preference(text,uuid,text) from public,anon;
grant execute on function public.marketer_club_preference(text,uuid,text) to authenticated;

-- Keep the existing field validation in a single place for both roles.
do $$
declare src text; changed text;
begin
  src:=pg_get_functiondef('public.marketer_club_preferences_save(jsonb)'::regprocedure);
  changed:=replace(src,'if member is null then raise exception',
    'if member is null and naturecare_private.supervisor_storefront_user() is null then raise exception');
  if changed=src then raise exception 'Unexpected club preference guard'; end if;
  src:=changed;
  changed:=replace(src,'perform pg_advisory_xact_lock(61374,hashtext(member::text));',$patch$
 if member is null then
   member:=naturecare_private.supervisor_storefront_user();
   perform pg_advisory_xact_lock(61374,hashtext(member::text));
   insert into naturecare_private.supervisor_club_preferences(user_id) values(member) on conflict do nothing;
   update naturecare_private.supervisor_club_preferences set
     garden=coalesce(p->>'garden',garden),expiry_reminders=coalesce((p->>'expiry_reminders')::boolean,expiry_reminders),
     account_target=coalesce((p->>'account_target')::boolean,account_target),remind_days=coalesce((p->>'remind_days')::int,remind_days)
   where user_id=member;
   return public.marketer_programme();
 end if;
 perform pg_advisory_xact_lock(61374,hashtext(member::text));$patch$);
  if changed=src then raise exception 'Unexpected club preference validation'; end if;
  execute changed;
end $$;

-- The shared recipient sheet needs the same provinces that the existing
-- supervisor redemption service uses, without granting a membership.
do $$
declare src text:=pg_get_functiondef('public.marketer_reward_delivery_context()'::regprocedure); changed text;
begin
  changed:=replace(src,'if naturecare_private.member_id() is null then raise exception',
    'if naturecare_private.supervisor_storefront_user() is not null then return public.supervisor_reward_delivery_context(); end if;
     if naturecare_private.member_id() is null then raise exception');
  if changed=src then raise exception 'Unexpected reward delivery context'; end if;
  execute changed;
end $$;

notify pgrst, 'reload schema';
