-- A single pool, reservation order, odds table, pending-choice lock and payout
-- transaction for both apps, including campaigns that are already active.
-- The two historical wheel tables use an opaque UUID called member_id: neither
-- grants nor draws has a membership FK. Keep marketer keys unchanged and allocate
-- one separate private key per supervisor. Never insert into marketer_memberships,
-- and never use an auth UUID directly as a membership or a draw key.

begin;
set local lock_timeout = '5s';

create table naturecare_private.supervisor_wheel_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  wheel_id uuid not null unique default gen_random_uuid(),
  show_first_name boolean not null default true
);
alter table naturecare_private.supervisor_wheel_accounts enable row level security;
revoke all on naturecare_private.supervisor_wheel_accounts from public, anon, authenticated, service_role;

-- New and existing staff use the same path. A dormant key on its own grants no access.
create function naturecare_private.supervisor_wheel_register() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into naturecare_private.supervisor_wheel_accounts(user_id)
  values(new.user_id) on conflict (user_id) do nothing;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_wheel_register() from public, anon, authenticated, service_role;
create trigger supervisor_wheel_register after insert or update of role, user_id
  on naturecare_private.staff_accounts for each row when (new.role='supervisor')
  execute function naturecare_private.supervisor_wheel_register();

insert into naturecare_private.supervisor_wheel_accounts(user_id)
select user_id from naturecare_private.staff_accounts where role='supervisor'
on conflict (user_id) do nothing;

create or replace function naturecare_private.reward_wheel_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then
    select w.wheel_id into member from naturecare_private.supervisor_wheel_accounts w
      where w.user_id=naturecare_private.supervisor_storefront_user();
  end if;
  -- Fail closed even if an import reused a private wheel ID as a membership ID.
  if member is null or exists(select 1 from naturecare_private.supervisor_wheel_accounts w
      join public.marketer_memberships m on m.id=w.wheel_id where w.wheel_id=member) then
    raise exception 'يلزم حساب مسوّقة معتمد للدخول إلى قرص الجوائز' using errcode = '42501';
  end if;
  return member;
end $$;

create or replace function naturecare_private.wheel_name_visible(p_member uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select show_first_name from naturecare_private.supervisor_wheel_accounts where wheel_id=p_member),
    (select show_first_name from naturecare_private.wheel_visibility where member_id=p_member), true)
$$;

create or replace function public.marketer_wheel_visibility(p_visible boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.reward_wheel_staff();
begin
  if p_visible is null then raise exception 'حددي خيار ظهور الاسم'; end if;
  update naturecare_private.supervisor_wheel_accounts set show_first_name=p_visible where wheel_id=me;
  if not found then
    insert into naturecare_private.wheel_visibility(member_id,show_first_name)
      values(me,p_visible) on conflict(member_id) do update set show_first_name=excluded.show_first_name;
  end if;
  return p_visible;
end $$;

-- Team activity remains available to eligible marketers on team goals. Supervisors
-- qualify exclusively from their own retained sales, even for a team target.
-- The original cohort still controls both previews and the order locks at spin time.

create or replace function naturecare_private.wheel_sale_ids(c naturecare_private.reward_wheel_campaigns, member uuid) returns table(order_id uuid)
language sql stable set search_path = '' as $$
  select o.id
  from public.marketer_memberships me
  join public.orders o on o.order_source='marketer_app' and o.status='delivered'
    and o.cod_state in ('not_due','settled')
    and o.created_at>=c.eligible_from and o.created_at<c.ends_at
    and o.delivered_at>=c.eligible_from and o.delivered_at<c.ends_at and o.delivered_at<=now()
  join public.marketer_memberships seller on seller.id=o.membership_id
  left join public.marketer_sales_goals g on g.id=c.goal_id
  where me.id=member and me.status='approved' and me.auth_user_id is not null
    and (o.membership_id=member or (g.metric='team_orders' and seller.team_id=me.team_id))
    and (c.condition<>'goal' or (g.active and g.starts_at>=c.starts_at and g.ends_at<=c.ends_at
      and (g.team_id is null or g.team_id=me.team_id)
      and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at))
  union all
  select o.id from naturecare_private.supervisor_wheel_accounts w
  join public.orders o on o.seller_auth_id=w.user_id and o.status='delivered'
    and o.cod_state in ('not_due','settled')
    and o.created_at>=c.eligible_from and o.created_at<c.ends_at
    and o.delivered_at>=c.eligible_from and o.delivered_at<c.ends_at and o.delivered_at<=now()
  left join public.marketer_sales_goals g on g.id=c.goal_id
  where w.wheel_id=member and naturecare_private.supervisor_owns_sale(o,w.user_id)
    and (c.condition<>'goal' or (g.active and g.starts_at>=c.starts_at and g.ends_at<=c.ends_at
      and (g.team_id is null or g.team_id=o.origin_team_id)
      and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at))
$$;

create or replace function naturecare_private.wheel_progress(c naturecare_private.reward_wheel_campaigns, member uuid) returns numeric
language plpgsql stable set search_path = '' as $$
declare g public.marketer_sales_goals; amount numeric; personal bigint; previous bigint; sup uuid;
begin
  if c.activated_at is null or c.eligible_from>now() then return 0; end if;
  if c.condition<>'goal' then
    with paid as (
      select o.id, greatest(0,o.items_total-o.discount-o.wallet_refunded_total+coalesce((select sum(ex.customer_delta) from naturecare_private.exchange_receipts ex where ex.order_id=o.id),0)) net_sales,
        coalesce(sum(i.qty-i.wallet_returned_qty) filter(where i.product_id=c.product_id),0) units
      from naturecare_private.wheel_sale_ids(c,member) s
      join public.orders o on o.id=s.order_id
      join naturecare_private.exchange_sale_lines i on i.order_id=o.id and i.qty>i.wallet_returned_qty and i.unit_price>0
      group by o.id
    )
    select case c.condition when 'orders' then count(*) when 'sales' then sum(net_sales)
      when 'product' then sum(units) end into amount from paid;
    return coalesce(amount,0);
  end if;

  -- The actual goal and team totals outside the wheel must not change. Use the native goal
  -- metrics on the wheel's narrower cohort only. For repeat and improvement, past activity
  -- remains a historical reference, never an additional sale credited to this campaign.
  select * into g from public.marketer_sales_goals where id=c.goal_id and active and starts_at<=now()
    and starts_at>=c.starts_at and ends_at<=c.ends_at;
  if not found or g.target is null then return 0; end if;
  select user_id into sup from naturecare_private.supervisor_wheel_accounts where wheel_id=member;
  with eligible as (
    select o.id,o.membership_id,o.customer_phone,o.delivered_at,i.product_id,
      i.qty-i.wallet_returned_qty qty,i.marketer_points
    from naturecare_private.wheel_sale_ids(c,member) s
    join public.orders o on o.id=s.order_id
    join naturecare_private.exchange_sale_lines i on i.order_id=o.id
    where i.qty>i.wallet_returned_qty and naturecare_private.offer_counts(i.offer)
      and (g.product_id is null or i.product_id=g.product_id)
      and (g.collection_id is null or exists(select 1 from public.product_collection_items x
        where x.collection_id=g.collection_id and x.product_id=i.product_id))
  )
  select case g.metric
    when 'units' then coalesce(sum(qty),0)
    when 'variety' then count(distinct product_id)
    when 'points' then coalesce(sum(qty::bigint*marketer_points),0)
    when 'repeat' then count(distinct id) filter(where exists(
      select 1 from public.orders old where (old.membership_id=member or
        (sup is not null and old.seller_auth_id=sup and naturecare_private.supervisor_owns_sale(old,sup))) and old.status='delivered'
      and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g')
      and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8 and old.delivered_at<eligible.delivered_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=old.id and l.qty>l.wallet_returned_qty)))
    else count(distinct id) end,count(distinct id) filter(where membership_id=member or sup is not null)
    into amount,personal from eligible;
  if g.metric='team_orders' and personal<g.minimum_contribution then return 0; end if;
  if g.metric='improvement' then
    select count(*) into previous from public.orders where
      (membership_id=member or (sup is not null and seller_auth_id=sup and naturecare_private.supervisor_owns_sale(orders,sup)))
      and status='delivered'
      and delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and delivered_at<g.starts_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=orders.id and l.qty>l.wallet_returned_qty);
    amount:=greatest(0,amount-previous);
  end if;
  return case when amount>=g.target then 1 else 0 end;
end $$;

-- The draw is locked by the shared spin/choice routine. Use its recorded prize,
-- never a client-provided payee, amount or expiration. Keep the existing member
-- payout implementation intact, including adjustment, debt and expiry handling.
alter function naturecare_private.reward_wheel_fulfill(uuid,uuid,text,numeric,integer)
  rename to reward_wheel_fulfill_member;
revoke all on function naturecare_private.reward_wheel_fulfill_member(uuid,uuid,text,numeric,integer)
  from public, anon, authenticated, service_role;

create function naturecare_private.reward_wheel_fulfill(p_member uuid, p_draw uuid, p_kind text, p_value numeric, p_points_days integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.supervisor_storefront_user();
  d naturecare_private.reward_wheel_draws;
  p naturecare_private.reward_wheel_prizes;
  k text := 'reward-wheel:' || p_draw;
  msg text;
begin
  if me is null then
    perform naturecare_private.reward_wheel_fulfill_member(p_member,p_draw,p_kind,p_value,p_points_days);
    return;
  end if;
  if p_member is distinct from naturecare_private.reward_wheel_staff() then raise exception 'حساب الجائزة غير صالح'; end if;
  select * into strict d from naturecare_private.reward_wheel_draws
    where id=p_draw and member_id=p_member and kind=p_kind and value=p_value and not choice_pending;
  select * into strict p from naturecare_private.reward_wheel_prizes
    where id=d.prize_id and campaign_id=d.campaign_id and kind=d.kind and value=d.value;
  if d.kind='cash' then
    if not naturecare_private.ledger_add(me,'supervisor','admin_reward',d.value,null,d.id,'مكافأة قرص الجوائز',null,k)
      and not exists(select 1 from naturecare_private.ledger_entries e where e.dedupe_key=k and e.user_id=me
        and e.role='supervisor' and e.ref_id=d.id and e.kind='admin_reward' and e.amount=d.value) then
      raise exception 'تعذر مطابقة قيد جائزة القرص';
    end if;
    msg:='أُضيفت جائزتكِ إلى رصيدكِ المالي.';
  elsif d.kind='points' then
    perform naturecare_private.supervisor_bonus_points(me,'wheel',d.id::text,d.value::bigint,
      now()+make_interval(days=>p.points_days));
    msg:='أُضيفت جائزتكِ إلى نقاطكِ.';
  else
    insert into naturecare_private.reward_vouchers(id,supervisor_auth_id,kind,title,value,terms,expires_at,wheel_draw_id)
      values(d.id,me,d.kind,d.label,d.value,p.terms,clock_timestamp()+make_interval(days=>(p.terms->>'valid_days')::integer),d.id)
      on conflict (id) do nothing;
    if not exists(select 1 from naturecare_private.reward_vouchers v
      where v.wheel_draw_id=d.id and v.id=d.id and v.supervisor_auth_id=me and v.kind=d.kind and v.value=d.value) then
      raise exception 'تعذر مطابقة قسيمة الجائزة';
    end if;
    msg:=d.label || ' · راجعي شروطها وصلاحيتها في Plus ← مكافآتي ← قسائمي.';
  end if;
  perform naturecare_private.leader_notify(me,'points','ربحتِ من قرص الجوائز',msg,null,d.id,null,k);
end $$;
revoke all on function naturecare_private.reward_wheel_fulfill(uuid,uuid,text,numeric,integer)
  from public, anon, authenticated, service_role;

commit;
