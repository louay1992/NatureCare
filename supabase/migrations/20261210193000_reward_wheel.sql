-- A wheel grant derives from retained sales. The public RPC supplies the authenticated member.
-- Sales use the product invoice balance in SYP after the order discount and recorded returns.
create function naturecare_private.reward_wheel_progress(
  p_member uuid,
  p_condition text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_product_id uuid,
  p_goal_id uuid
) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  target_goal public.marketer_sales_goals;
  goal_progress jsonb;
  amount numeric;
begin
  if p_member is null or p_starts_at is null or p_ends_at is null or p_starts_at >= p_ends_at
    or not exists (
      select 1 from public.marketer_memberships m
      where m.id = p_member and m.status = 'approved' and m.auth_user_id is not null
    ) then
    return 0;
  end if;

  if p_condition = 'goal' then
    -- Keep the goal's published measurement window and audience. A campaign cannot pay for an earlier goal.
    select g.* into target_goal from public.marketer_sales_goals g
    where g.id = p_goal_id and g.active and g.starts_at <= now()
      and g.starts_at >= p_starts_at and g.ends_at <= p_ends_at;
    if not found then return 0; end if;

    goal_progress := naturecare_private.goal_metric_progress(target_goal, p_member);
    if (goal_progress ->> 'eligible')::boolean is true
      and (goal_progress ->> 'progress')::numeric >= target_goal.target then
      return 1;
    end if;
    return 0;
  end if;

  if p_condition not in ('orders', 'product', 'sales')
    or (p_condition = 'product' and p_product_id is null) then
    return 0;
  end if;

  with paid_orders as (
    select o.id,
      greatest(0, o.items_total - o.discount - o.wallet_refunded_total) as net_sales,
      coalesce(sum(i.qty - i.wallet_returned_qty) filter (where i.product_id = p_product_id), 0) as product_units
    from public.orders o
    join public.order_items i on i.order_id = o.id
      and i.qty > i.wallet_returned_qty and i.unit_price > 0
    where o.membership_id = p_member and o.order_source = 'marketer_app'
      and o.status = 'delivered' and o.cod_state in ('not_due', 'settled')
      and o.delivered_at >= p_starts_at and o.delivered_at < p_ends_at and o.delivered_at <= now()
    group by o.id
  )
  select case p_condition
    when 'orders' then count(*)
    when 'product' then coalesce(sum(product_units), 0)
    when 'sales' then coalesce(sum(net_sales), 0)
  end into amount from paid_orders;
  return coalesce(amount, 0);
end;
$$;

revoke all on function naturecare_private.reward_wheel_progress(uuid,text,timestamptz,timestamptz,uuid,uuid)
  from public, anon, authenticated, service_role;
-- A wheel prize is fulfilled from its locked draw in the same transaction. The member UUID is a
-- marketer_memberships row; the financial ledger instead uses the auth UUID on that row.
create function naturecare_private.reward_wheel_fulfill(
  p_member uuid, p_draw uuid, p_kind text, p_value numeric, p_points_days integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_points bigint;
  v_expiry timestamptz;
  v_adjustment uuid;
  v_reason constant text := 'مكافأة قرص الجوائز';
  v_key text := 'reward-wheel:' || p_draw;
begin
  if p_member is null or p_draw is null or p_member is distinct from naturecare_private.member_id() then
    raise exception 'يتطلب استلام جائزة القرص عضوية تسويقية فعّالة';
  end if;
  select m.auth_user_id into v_user
    from public.marketer_memberships m
    where m.id = p_member and m.status = 'approved';
  if v_user is null then raise exception 'المسوّقة غير مؤهّلة لاستلام الجائزة'; end if;

  if p_kind = 'cash' then
    if p_value is null or p_value <= 0 or p_value > 9999999999.99 or p_value <> round(p_value, 2)
       or p_points_days is not null then
      raise exception 'مبلغ جائزة القرص غير صالح';
    end if;
    if not naturecare_private.ledger_add(v_user, 'marketer', 'admin_reward', p_value, null,
        p_draw, v_reason, null, v_key) then
      if not exists (select 1 from naturecare_private.ledger_entries e
        where e.dedupe_key = v_key and e.user_id = v_user and e.role = 'marketer'
          and e.kind = 'admin_reward' and e.ref_id = p_draw and e.amount = p_value) then
        raise exception 'تعذر مطابقة قيد جائزة القرص';
      end if;
      return;
    end if;
    insert into naturecare_private.marketer_notices(member_id, kind, title, body)
      values (p_member, 'points', 'ربحتِ من قرص الجوائز', 'أُضيفت جائزتكِ إلى رصيدكِ المالي.');
  elsif p_kind = 'points' then
    if p_value is null or p_value <= 0 or p_value > 1000000 or p_value <> trunc(p_value)
       or p_points_days is null or p_points_days not between 1 and 1825 then
      raise exception 'عدد نقاط جائزة القرص أو صلاحيتها غير صالح';
    end if;
    v_points := p_value::bigint;
    v_expiry := now() + make_interval(days => p_points_days);
    -- Use the same lock as redemptions, returns and manual adjustments. The adjustment feeds the points history
    -- and the existing tier calculation, and the lot retains its verified expiration and its remaining balance.
    perform pg_advisory_xact_lock(61374, hashtext(p_member::text));
    insert into naturecare_private.marketer_point_adjustments(member_id, points, reason, expires_at, operation_id)
      values (p_member, v_points, v_reason, v_expiry, p_draw)
      on conflict (operation_id) do nothing returning id into v_adjustment;
    if v_adjustment is null then
      if not exists (select 1 from naturecare_private.marketer_point_adjustments a
        join naturecare_private.marketer_point_lots l on l.order_id = a.id and l.source = 'adjustment'
        where a.operation_id = p_draw and a.member_id = p_member and a.points = v_points
          and a.reason = v_reason and l.member_id = p_member and l.earned = v_points) then
        raise exception 'تعذر مطابقة قيد نقاط جائزة القرص';
      end if;
      return;
    end if;
    insert into naturecare_private.marketer_point_lots(order_id, member_id, source, earned, remaining, earned_at, expires_at)
      values (v_adjustment, p_member, 'adjustment', v_points, v_points, now(), v_expiry);
    perform naturecare_private.marketer_settle_debt(p_member);
    insert into naturecare_private.marketer_notices(member_id, kind, title, body)
      values (p_member, 'points', 'ربحتِ من قرص الجوائز', 'أُضيفت جائزتكِ إلى نقاطكِ.');
  else
    raise exception 'نوع جائزة القرص غير متاح';
  end if;
end $$;
revoke all on function naturecare_private.reward_wheel_fulfill(uuid, uuid, text, numeric, integer)
  from public, anon, authenticated;
-- A wheel campaign is a fixed pool of funded prizes. Prize quantities and the motivating condition cannot be
-- changed after creation. Unspent grants reserve stock, so a displayed turn is backed by a prize in the pool.
create table naturecare_private.reward_wheel_campaigns (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  creation_request uuid not null unique,
  creation_config jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  title text not null check(length(btrim(title)) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  condition text not null check(condition in ('orders','product','sales','goal')),
  threshold numeric not null check(threshold between 0.01 and 1000000000),
  product_id uuid references public.products(id),
  goal_id uuid references public.marketer_sales_goals(id),
  spins_per_member integer not null check(spins_per_member between 1 and 20),
  cash_budget numeric(20,2) not null check(cash_budget >= 0),
  state text not null default 'draft' check(state in ('draft','active','closed')),
  activated_at timestamptz,
  closed_at timestamptz,
  reserved_spins integer not null default 0 check(reserved_spins >= 0),
  check(isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  check((condition = 'product') = (product_id is not null)),
  check((condition = 'goal') = (goal_id is not null)),
  check(case condition when 'goal' then threshold = 1 when 'sales' then round(threshold,2) = threshold
    else trunc(threshold) = threshold end)
);
create unique index reward_wheel_one_active on naturecare_private.reward_wheel_campaigns(state) where state = 'active';

create table naturecare_private.reward_wheel_prizes (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  campaign_id uuid not null references naturecare_private.reward_wheel_campaigns(id),
  position integer not null check(position between 1 and 12),
  kind text not null check(kind in ('cash','points')),
  label text not null check(length(btrim(label)) between 1 and 90),
  value numeric not null,
  quantity integer not null check(quantity between 1 and 1000000),
  remaining integer not null check(remaining between 0 and quantity),
  points_days integer,
  check((kind = 'cash' and value between 0.01 and 9999999999.99 and trunc(value,2) = value and points_days is null)
    or (kind = 'points' and value between 1 and 1000000 and trunc(value) = value and points_days is not null
      and points_days between 1 and 1825)),
  unique(campaign_id,position),
  unique(campaign_id,id)
);

create table naturecare_private.reward_wheel_grants (
  campaign_id uuid not null references naturecare_private.reward_wheel_campaigns(id),
  member_id uuid not null,
  granted integer not null check(granted between 1 and 20),
  used integer not null default 0 check(used between 0 and granted),
  next_request uuid not null default pg_catalog.gen_random_uuid(),
  granted_at timestamptz not null default now(),
  primary key(campaign_id,member_id)
);

create table naturecare_private.reward_wheel_draws (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  campaign_id uuid not null,
  member_id uuid not null,
  request_id uuid not null,
  ordinal integer not null check(ordinal between 1 and 20),
  prize_id uuid not null,
  kind text not null check(kind in ('cash','points')),
  label text not null,
  value numeric not null,
  created_at timestamptz not null default now(),
  foreign key(campaign_id,member_id) references naturecare_private.reward_wheel_grants(campaign_id,member_id),
  foreign key(campaign_id,prize_id) references naturecare_private.reward_wheel_prizes(campaign_id,id),
  unique(member_id,request_id),
  unique(campaign_id,member_id,ordinal)
);
create index reward_wheel_draws_member_recent on naturecare_private.reward_wheel_draws(member_id,created_at desc,id desc);

alter table naturecare_private.reward_wheel_campaigns enable row level security;
alter table naturecare_private.reward_wheel_prizes enable row level security;
alter table naturecare_private.reward_wheel_grants enable row level security;
alter table naturecare_private.reward_wheel_draws enable row level security;
revoke all on naturecare_private.reward_wheel_campaigns,naturecare_private.reward_wheel_prizes,
  naturecare_private.reward_wheel_grants,naturecare_private.reward_wheel_draws from public,anon,authenticated;

create function naturecare_private.reward_wheel_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يلزم حساب مسوّقة معتمد للدخول إلى قرص الجوائز' using errcode = '42501'; end if;
  return member;
end $$;

create function naturecare_private.reward_wheel_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id();
begin
  if actor is null or not coalesce(public.is_admin() and public.is_subscription_owner(), false) then
    raise exception 'حملات قرص الجوائز ضمن صلاحيات مالك النظام' using errcode = '42501';
  end if;
  return actor;
end $$;

create function naturecare_private.reward_wheel_draw_json(p naturecare_private.reward_wheel_draws) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p.id is null then null else jsonb_build_object('id',p.id,'prize_id',p.prize_id,
    'kind',p.kind,'label',p.label,'value',p.value,'created_at',p.created_at) end
$$;

-- PostgreSQL's gen_random_uuid draws an OS-backed random UUID. Its leading 32 bits do not include the fixed UUID
-- version or variant. Rejection sampling keeps every stocked unit equally likely even when stock is not a power of two.
create function naturecare_private.reward_wheel_unit(p_count integer) returns integer
language plpgsql volatile set search_path = '' as $$
declare bytes bytea; candidate bigint; ceiling bigint;
begin
  if p_count is null or p_count < 1 then raise exception 'الجوائز غير متوفرة'; end if;
  ceiling := (4294967296::bigint / p_count) * p_count;
  loop
    bytes := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
    candidate := (pg_catalog.get_byte(bytes,0)::bigint << 24) + (pg_catalog.get_byte(bytes,1)::bigint << 16)
      + (pg_catalog.get_byte(bytes,2)::bigint << 8) + pg_catalog.get_byte(bytes,3);
    if candidate < ceiling then return (candidate % p_count)::integer + 1; end if;
  end loop;
end $$;

-- The caller holds the campaign row lock. Return the number of rights still available after any existing grant and
-- this progress check. A returned order before a draw can put an unspent right on hold while progress is below target.
create function naturecare_private.reward_wheel_reserve(
  p_campaign naturecare_private.reward_wheel_campaigns,p_member uuid,p_progress numeric
) returns integer language plpgsql volatile set search_path = '' as $$
declare already naturecare_private.reward_wheel_grants; stock integer;
begin
  if p_progress < p_campaign.threshold then return 0; end if;
  select * into already from naturecare_private.reward_wheel_grants
    where campaign_id = p_campaign.id and member_id = p_member;
  if found then return already.granted - already.used; end if;
  select coalesce(sum(remaining),0) into stock from naturecare_private.reward_wheel_prizes where campaign_id = p_campaign.id;
  if stock - p_campaign.reserved_spins < p_campaign.spins_per_member then return 0; end if;
  insert into naturecare_private.reward_wheel_grants(campaign_id,member_id,granted)
    values(p_campaign.id,p_member,p_campaign.spins_per_member);
  update naturecare_private.reward_wheel_campaigns set reserved_spins = reserved_spins + p_campaign.spins_per_member
    where id = p_campaign.id;
  return p_campaign.spins_per_member;
end $$;

create function naturecare_private.reward_wheel_view(
  p_campaign naturecare_private.reward_wheel_campaigns,p_member uuid,p_progress numeric,p_spins integer
) returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object('campaign',p_campaign.id,'title',p_campaign.title,'starts_at',p_campaign.starts_at,
    'ends_at',p_campaign.ends_at,'condition',p_campaign.condition,'threshold',p_campaign.threshold,
    'progress',p_progress,'spins',p_spins,'target_label',case p_campaign.condition
      when 'product' then (select p.name from public.products p where p.id = p_campaign.product_id)
      when 'goal' then (select g.title from public.marketer_sales_goals g where g.id = p_campaign.goal_id) end,
    'next_request',case when p_spins > 0 then (select g.next_request from naturecare_private.reward_wheel_grants g
      where g.campaign_id = p_campaign.id and g.member_id = p_member) end,
    'prizes',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'kind',p.kind,'label',p.label,
      'value',p.value,'remaining',p.remaining) order by p.position)
      from naturecare_private.reward_wheel_prizes p where p.campaign_id = p_campaign.id),'[]'::jsonb),
    'last_draw',(select naturecare_private.reward_wheel_draw_json(d) from naturecare_private.reward_wheel_draws d
      where d.campaign_id = p_campaign.id and d.member_id = p_member order by d.ordinal desc limit 1))
$$;

create function public.marketer_reward_wheel() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.reward_wheel_staff(); campaign naturecare_private.reward_wheel_campaigns;
  progress numeric; spins integer; last_draw jsonb;
begin
  select * into campaign from naturecare_private.reward_wheel_campaigns
    where state = 'active' and starts_at <= clock_timestamp() and clock_timestamp() < ends_at for update;
  if campaign.id is not null then
    progress := coalesce(naturecare_private.reward_wheel_progress(member,campaign.condition,campaign.starts_at,
      campaign.ends_at,campaign.product_id,campaign.goal_id),0);
    if clock_timestamp() < campaign.ends_at then
      spins := naturecare_private.reward_wheel_reserve(campaign,member,progress);
      return naturecare_private.reward_wheel_view(campaign,member,progress,spins);
    end if;
  end if;
  select naturecare_private.reward_wheel_draw_json(d) into last_draw from naturecare_private.reward_wheel_draws d
    where d.member_id = member order by d.created_at desc,d.id desc limit 1;
  return jsonb_build_object('campaign',null,'spins',0,'prizes','[]'::jsonb,'next_request',null,'last_draw',last_draw);
end $$;

create function public.marketer_spin_reward_wheel(p_campaign uuid,p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.reward_wheel_staff(); campaign naturecare_private.reward_wheel_campaigns;
  prize naturecare_private.reward_wheel_prizes; draw naturecare_private.reward_wheel_draws; next_request uuid;
  progress numeric; spins integer; stock integer; unit integer; turn_no integer; snapshot jsonb;
begin
  if p_campaign is null or p_request is null then raise exception 'معرّف الحملة ومحاولة التدوير مطلوبان' using errcode = '22023'; end if;
  select * into campaign from naturecare_private.reward_wheel_campaigns where id = p_campaign for update;
  select * into draw from naturecare_private.reward_wheel_draws where member_id = member and request_id = p_request;
  if draw.id is not null and draw.campaign_id <> p_campaign then
    raise exception 'معرّف المحاولة مسجل لحملة أخرى' using errcode = '22023';
  end if;
  if campaign.id is null or campaign.state <> 'active' or clock_timestamp() < campaign.starts_at
    or clock_timestamp() >= campaign.ends_at then
    return jsonb_build_object('campaign',null,'spins',0,'prizes','[]'::jsonb,'next_request',null,
      'last_draw',naturecare_private.reward_wheel_draw_json(draw),'draw',naturecare_private.reward_wheel_draw_json(draw),
      'message',case when draw.id is null then 'حملة قرص الجوائز غير نشطة حالياً.' end);
  end if;
  -- Only the home RPC can issue a reservation. A spin with a missing or foreign token cannot create one.
  select g.granted - g.used,g.next_request into spins,next_request from naturecare_private.reward_wheel_grants g
    where g.campaign_id = campaign.id and g.member_id = member;
  if draw.id is null and spins > 0 and p_request = next_request and campaign.condition in ('orders','product','sales') then
    -- Returns and settlement lock the order before changing its retained lines, payment state or ledger. Keep that
    -- snapshot pinned through fulfillment. A fixed order also avoids inversions between eligibility operations.
    perform o.id from public.orders o where o.membership_id = member and o.order_source = 'marketer_app'
      and o.status = 'delivered' and o.cod_state in ('not_due','settled')
      and o.delivered_at >= campaign.starts_at and o.delivered_at < campaign.ends_at and o.delivered_at <= now()
      order by o.id for share of o;
  end if;
  progress := coalesce(naturecare_private.reward_wheel_progress(member,campaign.condition,campaign.starts_at,
    campaign.ends_at,campaign.product_id,campaign.goal_id),0);
  spins := case when progress >= campaign.threshold then coalesce(spins,0) else 0 end;
  if draw.id is not null then
    return naturecare_private.reward_wheel_view(campaign,member,progress,spins)
      || jsonb_build_object('draw',naturecare_private.reward_wheel_draw_json(draw));
  end if;
  if clock_timestamp() >= campaign.ends_at then
    return jsonb_build_object('campaign',null,'spins',0,'prizes','[]'::jsonb,'next_request',null,'last_draw',null,'draw',null,
      'message','انتهت حملة قرص الجوائز.');
  end if;
  if spins = 0 then
    snapshot := naturecare_private.reward_wheel_view(campaign,member,progress,0);
    return snapshot || jsonb_build_object('draw',null,'message',case when progress < campaign.threshold
      then 'لم يكتمل شرط التدوير.' else 'لا توجد دورات متاحة حالياً.' end);
  end if;
  if p_request is distinct from next_request then
    return naturecare_private.reward_wheel_view(campaign,member,progress,spins)
      || jsonb_build_object('draw',null,'message','تغيّرت فرصة التدوير. راجعي الفرص المتاحة وحاولي مجدداً.');
  end if;
  select coalesce(sum(remaining),0) into stock from naturecare_private.reward_wheel_prizes where campaign_id = campaign.id;
  unit := naturecare_private.reward_wheel_unit(stock);
  select p.* into strict prize from naturecare_private.reward_wheel_prizes p
    join (select id,sum(remaining) over(order by position) as boundary from naturecare_private.reward_wheel_prizes
      where campaign_id = campaign.id and remaining > 0) as checked on checked.id = p.id
    where checked.boundary >= unit order by p.position limit 1;
  -- The server token names one specific turn. Two tabs see the same token until that turn is committed;
  -- replay then returns its recorded draw rather than silently spending another available turn.
  update naturecare_private.reward_wheel_grants set used = used + 1,next_request = pg_catalog.gen_random_uuid()
    where campaign_id = campaign.id and member_id = member
    returning used into turn_no;
  update naturecare_private.reward_wheel_campaigns set reserved_spins = reserved_spins - 1 where id = campaign.id;
  update naturecare_private.reward_wheel_prizes set remaining = remaining - 1 where id = prize.id;
  insert into naturecare_private.reward_wheel_draws(campaign_id,member_id,request_id,ordinal,prize_id,kind,label,value)
    values(campaign.id,member,p_request,turn_no,prize.id,prize.kind,prize.label,prize.value) returning * into draw;
  perform naturecare_private.reward_wheel_fulfill(member,draw.id,prize.kind,prize.value,prize.points_days);
  return naturecare_private.reward_wheel_view(campaign,member,progress,spins-1)
    || jsonb_build_object('draw',naturecare_private.reward_wheel_draw_json(draw));
end $$;

create function public.admin_reward_wheels() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'غير مسموح' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'starts_at',c.starts_at,'ends_at',c.ends_at,
    'condition',c.condition,'threshold',c.threshold,'product_id',c.product_id,'goal_id',c.goal_id,
    'spins_per_member',c.spins_per_member,'cash_budget',c.cash_budget,'state',c.state,'reserved_spins',c.reserved_spins,
    'prizes',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'kind',p.kind,'label',p.label,
      'value',p.value,'quantity',p.quantity,'remaining',p.remaining,'points_days',p.points_days) order by p.position)
      from naturecare_private.reward_wheel_prizes p where p.campaign_id = c.id),'[]'::jsonb))
    order by (c.state = 'active') desc,c.created_at desc,c.id desc),'[]'::jsonb) into output
    from (select * from naturecare_private.reward_wheel_campaigns order by (state = 'active') desc,created_at desc,id desc limit 100) c;
  return output;
end $$;

create function public.admin_reward_wheel_create(p_config jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := naturecare_private.reward_wheel_owner(); operation uuid;
  campaign naturecare_private.reward_wheel_campaigns; item record; cash_ceiling numeric; cash_total numeric; stock integer;
begin
  if jsonb_typeof(p_config) is distinct from 'object' or jsonb_typeof(p_config->'prizes') is distinct from 'array' then
    raise exception 'تحقّق من شروط الحملة والجوائز' using errcode = '22023';
  end if;
  operation := (p_config->>'operation')::uuid;
  if operation is null or jsonb_array_length(p_config->'prizes') not between 1 and 12 then
    raise exception 'يلزم معرّف الإنشاء وجائزة واحدة على الأقل' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reward-wheel:create:' || operation::text,0));
  select * into campaign from naturecare_private.reward_wheel_campaigns where creation_request = operation;
  if found then
    if campaign.created_by <> actor or campaign.creation_config <> p_config then
      raise exception 'معرّف الإنشاء مستخدم بالفعل' using errcode = '22023';
    end if;
    return campaign.id;
  end if;
  cash_ceiling := coalesce((p_config->>'cash_budget')::numeric,0);
  if cash_ceiling not between 0 and 999999999999999999.99 or trunc(cash_ceiling,2) <> cash_ceiling then
    raise exception 'أدخلي ميزانية الجوائز المالية بشكل صحيح' using errcode = '22023';
  end if;
  insert into naturecare_private.reward_wheel_campaigns(creation_request,creation_config,created_by,title,starts_at,
    ends_at,condition,threshold,product_id,goal_id,spins_per_member,cash_budget)
  values(operation,p_config,actor,btrim(p_config->>'title'),(p_config->>'starts_at')::timestamptz,
    (p_config->>'ends_at')::timestamptz,p_config->>'condition',(p_config->>'threshold')::numeric,
    (p_config->>'product_id')::uuid,(p_config->>'goal_id')::uuid,(p_config->>'spins_per_member')::integer,cash_ceiling)
  returning * into campaign;
  if campaign.ends_at <= clock_timestamp() then raise exception 'نهاية الحملة يجب أن تكون في المستقبل' using errcode = '22023'; end if;
  if campaign.condition = 'goal' and not exists(select 1 from public.marketer_sales_goals g where g.id = campaign.goal_id
      and g.active and g.starts_at >= campaign.starts_at and g.ends_at <= campaign.ends_at) then
    raise exception 'حددي هدفاً مفعّلاً تقع مدته داخل فترة الحملة' using errcode = '22023';
  end if;
  for item in select value as data,ordinality as position from jsonb_array_elements(p_config->'prizes') with ordinality loop
    insert into naturecare_private.reward_wheel_prizes(campaign_id,position,kind,label,value,quantity,remaining,points_days)
    values(campaign.id,item.position,item.data->>'kind',btrim(item.data->>'label'),(item.data->>'value')::numeric,
      (item.data->>'quantity')::integer,(item.data->>'quantity')::integer,(item.data->>'points_days')::integer);
  end loop;
  select coalesce(sum(quantity),0),coalesce(sum(quantity * value) filter(where kind = 'cash'),0)
    into stock,cash_total from naturecare_private.reward_wheel_prizes where campaign_id = campaign.id;
  if stock < campaign.spins_per_member then raise exception 'كمية الجوائز لا تكفي للدورات' using errcode = '22023'; end if;
  if cash_total <> campaign.cash_budget then raise exception 'الميزانية المالية يجب أن تطابق إجمالي الجوائز النقدية' using errcode = '22023'; end if;
  return campaign.id;
end $$;

create function public.admin_reward_wheel_set_state(p_campaign uuid,p_state text) returns void
language plpgsql security definer set search_path = '' as $$
declare campaign naturecare_private.reward_wheel_campaigns;
begin
  perform naturecare_private.reward_wheel_owner();
  if p_state is null or p_state not in ('active','closed') then raise exception 'حالة الحملة غير معروفة' using errcode = '22023'; end if;
  -- Serializes owner edits before taking individual campaign locks. Draws only take their own campaign lock.
  perform pg_advisory_xact_lock(hashtextextended('reward-wheel:state',0));
  select * into campaign from naturecare_private.reward_wheel_campaigns where id = p_campaign for update;
  if campaign.id is null then raise exception 'حملة قرص الجوائز غير موجودة' using errcode = '22023'; end if;
  if p_state = campaign.state then return; end if;
  if p_state = 'closed' then
    update naturecare_private.reward_wheel_campaigns set state = 'closed',closed_at = clock_timestamp() where id = campaign.id;
    return;
  end if;
  if campaign.state <> 'draft' or campaign.ends_at <= clock_timestamp() then
    raise exception 'تُفعّل فقط المسودات التي لم تنتهِ مدتها' using errcode = '22023';
  end if;
  if campaign.cash_budget > 0 and not coalesce(public.owner_has_strong_session(),false) then
    raise sqlstate 'PT403' using message = 'يلزم التحقق الثنائي لمالك النظام لتفعيل جوائز مالية', detail = 'OWNER_MFA_REQUIRED';
  end if;
  if campaign.condition = 'goal' and not exists(select 1 from public.marketer_sales_goals g where g.id = campaign.goal_id
      and g.active and g.starts_at >= campaign.starts_at and g.ends_at <= campaign.ends_at) then
    raise exception 'الهدف غير مفعّل في مدة الحملة' using errcode = '22023';
  end if;
  update naturecare_private.reward_wheel_campaigns set state = 'closed',closed_at = clock_timestamp()
    where state = 'active' and ends_at <= clock_timestamp();
  if exists(select 1 from naturecare_private.reward_wheel_campaigns where state = 'active') then
    raise exception 'أغلقي الحملة النشطة قبل تفعيل حملة أخرى' using errcode = '22023';
  end if;
  update naturecare_private.reward_wheel_campaigns set state = 'active',activated_at = clock_timestamp() where id = campaign.id;
end $$;

revoke all on function naturecare_private.reward_wheel_staff(),naturecare_private.reward_wheel_owner(),
  naturecare_private.reward_wheel_draw_json(naturecare_private.reward_wheel_draws),naturecare_private.reward_wheel_unit(integer),
  naturecare_private.reward_wheel_reserve(naturecare_private.reward_wheel_campaigns,uuid,numeric),
  naturecare_private.reward_wheel_view(naturecare_private.reward_wheel_campaigns,uuid,numeric,integer)
  from public,anon,authenticated,service_role;
revoke all on function public.marketer_reward_wheel(),public.marketer_spin_reward_wheel(uuid,uuid),public.admin_reward_wheels(),
  public.admin_reward_wheel_create(jsonb),public.admin_reward_wheel_set_state(uuid,text) from public,anon;
grant execute on function public.marketer_reward_wheel(),public.marketer_spin_reward_wheel(uuid,uuid),public.admin_reward_wheels(),
  public.admin_reward_wheel_create(jsonb),public.admin_reward_wheel_set_state(uuid,text) to authenticated;
