-- Monthly activity binds ordered missions and a funded point prize to the existing delivered order and points ledgers.
-- Administrative changes, member steps, and claims are independent of the client-side scratch gesture.
begin;

create table naturecare_private.monthly_activities (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  description text not null check (length(description) <= 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  claim_until timestamptz not null,
  reward_points integer not null check (reward_points between 1 and 1000000),
  reward_label text not null check (length(reward_label) between 1 and 120),
  reward_days integer not null check (reward_days between 1 and 1825),
  capacity integer not null check (capacity between 1 and 100000),
  revision integer not null default 1 check (revision >= 1),
  state text not null default 'draft' check (state in ('draft','active','closed')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid,
  closed_at timestamptz,
  closed_by uuid,
  check (isfinite(starts_at) and isfinite(ends_at) and isfinite(claim_until)
    and starts_at < ends_at and ends_at <= starts_at + interval '62 days'
    and ends_at <= claim_until and claim_until <= ends_at + interval '90 days')
);
create unique index monthly_activities_only_one_active
  on naturecare_private.monthly_activities(state) where state = 'active';

create table naturecare_private.monthly_activity_steps (
  campaign_id uuid not null references naturecare_private.monthly_activities(id),
  position integer not null check (position between 1 and 8),
  title text not null check (length(title) between 1 and 100),
  description text not null check (length(description) <= 500),
  metric text not null check (metric in ('orders','product','value','province','product_province','offers')),
  target numeric(12,2) not null check (target > 0),
  product_id uuid references public.products(id),
  province_id uuid references public.delivery_provinces(id),
  offer_ids uuid[] not null default '{}',
  primary key (campaign_id,position),
  check ((metric in ('product','product_province')) = (product_id is not null)),
  check ((metric in ('province','product_province')) = (province_id is not null)),
  check (case when metric = 'offers' then cardinality(offer_ids) between 2 and 20 else cardinality(offer_ids) = 0 end),
  check (metric = 'value' or (target <= 10000 and trunc(target) = target))
);

create table naturecare_private.monthly_activity_saves (
  operation_id uuid primary key,
  campaign_id uuid not null references naturecare_private.monthly_activities(id),
  actor_id uuid not null,
  config jsonb not null,
  created_at timestamptz not null default now()
);

create table naturecare_private.monthly_activity_members (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  campaign_id uuid not null references naturecare_private.monthly_activities(id),
  member_id uuid not null references public.marketer_memberships(id),
  started_at timestamptz not null,
  claimed_at timestamptz,
  claim_proof jsonb,
  unique (campaign_id,member_id),
  unique (id,campaign_id),
  check ((claimed_at is null) = (claim_proof is null))
);
create index monthly_activity_member_history
  on naturecare_private.monthly_activity_members(member_id,started_at desc);

create table naturecare_private.monthly_activity_open_steps (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  entry_id uuid not null,
  campaign_id uuid not null,
  position integer not null,
  opened_at timestamptz not null,
  unique (entry_id,position),
  foreign key (entry_id,campaign_id) references naturecare_private.monthly_activity_members(id,campaign_id),
  foreign key (campaign_id,position) references naturecare_private.monthly_activity_steps(campaign_id,position)
);

do $$
declare relation_name text;
begin
  foreach relation_name in array array[
    'monthly_activities','monthly_activity_steps','monthly_activity_saves',
    'monthly_activity_members','monthly_activity_open_steps'
  ] loop
    execute format('alter table naturecare_private.%I enable row level security',relation_name);
    execute format('revoke all on table naturecare_private.%I from public,anon,authenticated,service_role',relation_name);
  end loop;
end $$;

create function naturecare_private.monthly_activity_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id();
begin
  if actor is null or not public.console_can_access('rewards',true)
    or not coalesce(public.is_subscription_owner(),false) then
    raise exception 'تعديل النشاط الشهري ضمن صلاحيات مالك النظام' using errcode = '42501';
  end if;
  return actor;
end $$;

create function naturecare_private.monthly_activity_step_json(
  p_step naturecare_private.monthly_activity_steps,p_confirmed numeric default 0,p_pending numeric default 0
) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'position',p_step.position,'title',p_step.title,'description',p_step.description,
    'metric',p_step.metric,'target',p_step.target,'confirmed',p_confirmed,'pending',p_pending,
    'product_id',p_step.product_id,'product_name',(select p.name from public.products p where p.id = p_step.product_id),
    'province_id',p_step.province_id,'province',(select p.name from public.delivery_provinces p where p.id = p_step.province_id),
    'province_name',(select p.name from public.delivery_provinces p where p.id = p_step.province_id),
    'offer_ids',p_step.offer_ids,'offer_names',coalesce((select jsonb_agg(o.title order by o.title,o.id)
      from public.product_offers o where o.id = any(p_step.offer_ids)),'[]'::jsonb),
    'offer_labels',coalesce((select jsonb_object_agg(o.id::text,o.title)
      from public.product_offers o where o.id = any(p_step.offer_ids)),'{}'::jsonb)
  )
$$;

create function public.admin_monthly_activities() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if not public.console_can_access('rewards',false) then
    raise exception 'يلزم إذن الاطلاع على المكافآت' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'title',a.title,'description',a.description,'state',a.state,'revision',a.revision,
    'starts_at',a.starts_at,'ends_at',a.ends_at,'claim_until',a.claim_until,
    'reward_points',a.reward_points,'reward_label',a.reward_label,'reward_days',a.reward_days,
    'capacity',a.capacity,'enrolled',coalesce(m.enrolled,0),'claimed',coalesce(m.claimed,0),
    'steps',coalesce(s.steps,'[]'::jsonb)
  ) order by (a.state = 'active') desc,a.created_at desc,a.id desc),'[]'::jsonb)
  into output
  from (select * from naturecare_private.monthly_activities
        order by (state = 'active') desc,created_at desc,id desc limit 100) a
  cross join lateral (
    select count(*) enrolled,count(claimed_at) claimed
    from naturecare_private.monthly_activity_members e where e.campaign_id = a.id
  ) m
  cross join lateral (
    select jsonb_agg(naturecare_private.monthly_activity_step_json(t) order by t.position) steps
    from naturecare_private.monthly_activity_steps t where t.campaign_id = a.id
  ) s;
  return output;
end $$;

create function public.admin_monthly_activity_save(p_config jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := naturecare_private.monthly_activity_owner();
  operation uuid;
  campaign naturecare_private.monthly_activities;
  saved naturecare_private.monthly_activity_saves;
  item record;
  target_value numeric;
  offers uuid[];
begin
  if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text) > 32000
    or jsonb_typeof(p_config->'steps') is distinct from 'array' then
    raise exception 'راجعي بيانات النشاط والمهمات' using errcode = '22023';
  end if;
  operation := nullif(p_config->>'operation','')::uuid;
  if operation is null or jsonb_array_length(p_config->'steps') not between 1 and 8 then
    raise exception 'يلزم معرّف للحفظ ومن مهمة واحدة إلى ثمان مهمات' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('monthly-activity:save:' || operation::text,0));
  select * into saved from naturecare_private.monthly_activity_saves where operation_id = operation;
  if found then
    if saved.actor_id is distinct from actor or saved.config is distinct from p_config then
      raise exception 'معرّف الحفظ مستخدم ببيانات مختلفة' using errcode = '22023';
    end if;
    return saved.campaign_id;
  end if;

  if nullif(p_config->>'id','') is null then
    insert into naturecare_private.monthly_activities(
      title,description,starts_at,ends_at,claim_until,reward_points,reward_label,reward_days,capacity,created_by
    ) values(
      btrim(p_config->>'title'),btrim(coalesce(p_config->>'description','')),
      (p_config->>'starts_at')::timestamptz,(p_config->>'ends_at')::timestamptz,(p_config->>'claim_until')::timestamptz,
      (p_config->>'reward_points')::integer,btrim(p_config->>'reward_label'),
      (p_config->>'reward_days')::integer,(p_config->>'capacity')::integer,actor
    ) returning * into campaign;
  else
    select * into campaign from naturecare_private.monthly_activities where id = (p_config->>'id')::uuid for update;
    if campaign.id is null or campaign.state <> 'draft'
      or campaign.revision is distinct from (p_config->>'revision')::integer then
      raise sqlstate 'PT409' using message = 'تغيّرت المسودة أو نُشرت. حدّثي القائمة قبل الحفظ.';
    end if;
    update naturecare_private.monthly_activities a set
      title = btrim(p_config->>'title'), description = btrim(coalesce(p_config->>'description','')),
      starts_at = (p_config->>'starts_at')::timestamptz, ends_at = (p_config->>'ends_at')::timestamptz,
      claim_until = (p_config->>'claim_until')::timestamptz, reward_points = (p_config->>'reward_points')::integer,
      reward_label = btrim(p_config->>'reward_label'), reward_days = (p_config->>'reward_days')::integer,
      capacity = (p_config->>'capacity')::integer,revision = a.revision + 1
    where a.id = campaign.id returning * into campaign;
    delete from naturecare_private.monthly_activity_steps where campaign_id = campaign.id;
  end if;
  if campaign.ends_at <= clock_timestamp() then
    raise exception 'نهاية النشاط يجب أن تكون في المستقبل' using errcode = '22023';
  end if;

  for item in select value item,ordinality::integer position from jsonb_array_elements(p_config->'steps') with ordinality loop
    if jsonb_typeof(item.item) is distinct from 'object'
      or (item.item ? 'offer_ids' and jsonb_typeof(item.item->'offer_ids') is distinct from 'array') then
      raise exception 'راجعي تفاصيل المهمة رقم %',item.position using errcode = '22023';
    end if;
    target_value := (item.item->>'target')::numeric;
    if target_value is null or target_value <= 0 or target_value > 9999999999.99
      or round(target_value,2) <> target_value then
      raise exception 'شرط المهمة رقم % غير صالح',item.position using errcode = '22023';
    end if;
    select coalesce(array_agg(x.value::uuid order by x.position),'{}'::uuid[]) into offers
    from jsonb_array_elements_text(coalesce(item.item->'offer_ids','[]'::jsonb))
      with ordinality as x(value,position);
    if cardinality(offers) <> (select count(*) from public.product_offers where id = any(offers) and 'customer' = any(channels)) then
      raise exception 'اختاري عروض منتجات مختلفة متاحة لطلبات الزبائن في المهمة رقم %',item.position using errcode = '22023';
    end if;
    insert into naturecare_private.monthly_activity_steps(
      campaign_id,position,title,description,metric,target,product_id,province_id,offer_ids
    ) values(campaign.id,item.position,btrim(item.item->>'title'),btrim(coalesce(item.item->>'description','')),
      item.item->>'metric',target_value,nullif(item.item->>'product_id','')::uuid,
      nullif(item.item->>'province_id','')::uuid,offers);
  end loop;
  insert into naturecare_private.monthly_activity_saves(operation_id,campaign_id,actor_id,config)
  values(operation,campaign.id,actor,p_config);
  return campaign.id;
end $$;

create function public.admin_monthly_activity_set_state(p_campaign uuid,p_state text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := naturecare_private.monthly_activity_owner();
  campaign naturecare_private.monthly_activities;
  mark_at timestamptz;
begin
  if p_state is null or p_state not in ('active','closed') then
    raise exception 'حالة النشاط غير معروفة' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('monthly-activity:state',0));
  select * into campaign from naturecare_private.monthly_activities where id = p_campaign for update;
  if campaign.id is null then raise sqlstate 'PT404' using message = 'النشاط الشهري غير موجود'; end if;
  if campaign.state = p_state then return; end if;
  if not coalesce(public.owner_has_strong_session(),false) then
    raise sqlstate 'PT403' using message = 'يلزم التحقق الثنائي لمالك النظام لتغيير حالة النشاط الشهري', detail = 'OWNER_MFA_REQUIRED';
  end if;
  mark_at := clock_timestamp();
  if p_state = 'closed' then
    if campaign.state <> 'active' then raise sqlstate 'PT409' using message = 'يمكن إيقاف نشاط منشور فقط'; end if;
    update naturecare_private.monthly_activities set state = 'closed',closed_at = least(ends_at,mark_at),closed_by = actor
      where id = p_campaign;
    return;
  end if;
  if campaign.state <> 'draft' or campaign.ends_at <= mark_at then
    raise sqlstate 'PT409' using message = 'يمكن نشر مسودة لم تنتهِ مدتها فقط';
  end if;
  if not exists(select 1 from naturecare_private.monthly_activity_steps where campaign_id = p_campaign)
    or exists(
      select 1 from naturecare_private.monthly_activity_steps s
      left join public.products p on p.id = s.product_id
      left join public.delivery_provinces r on r.id = s.province_id
      where s.campaign_id = p_campaign and (
        (s.product_id is not null and not coalesce(p.active and p.app_published,false))
        or (s.province_id is not null and not coalesce(r.active,false))
        or (s.metric = 'offers' and cardinality(s.offer_ids) <> (
          select count(*) from public.product_offers o
          where o.id = any(s.offer_ids) and 'customer' = any(o.channels) and o.active
            and o.starts_at < campaign.ends_at and (o.ends_at is null or o.ends_at > greatest(campaign.starts_at,mark_at))
        ))
      )
    ) then
    raise exception 'تحقّقي من نشر الأصناف ونشاط المحافظات والعروض المختارة خلال الحملة' using errcode = '22023';
  end if;
  update naturecare_private.monthly_activities set state = 'closed',closed_at = ends_at,closed_by = actor
    where state = 'active' and ends_at <= mark_at;
  if exists(select 1 from naturecare_private.monthly_activities where state = 'active') then
    raise sqlstate 'PT409' using message = 'أوقفي النشاط المنشور الحالي قبل تفعيل نشاط آخر';
  end if;
  update naturecare_private.monthly_activities set state = 'active',published_at = mark_at,published_by = actor
    where id = p_campaign;
end $$;

-- A candidate may contribute only the value/units of a retained purchase. Gift lines are not paid units.
-- Delivered but unsettled orders remain pending. Undelivered retained orders can be shown as potential progress.
create function naturecare_private.monthly_activity_candidates(
  p_member uuid,p_step naturecare_private.monthly_activity_steps,p_opened timestamptz,
  p_cutoff timestamptz,p_now timestamptz,p_used uuid[],p_live boolean,p_pinned uuid[]
) returns table(order_id uuid,at timestamptz,confirmed boolean,amount numeric)
language sql stable set search_path = '' as $$
  with candidates as (
    select o.id,coalesce(o.delivered_at,o.created_at) as at,
      o.status = 'delivered' and o.cod_state in ('not_due','settled') as confirmed,
      greatest(0,o.items_total-o.discount-o.wallet_refunded_total) as net_products,
      lines.units,
      lines.offer_match
        or (o.offer->>'id' = any(p_step.offer_ids::text[])
          and (coalesce(o.offer->>'scope','order') <> 'product' or lines.product_delivery_match))
        or (o.offer->'delivery_offer'->>'id' = any(p_step.offer_ids::text[])
          and lines.attached_delivery_match) as offer_match
    from public.orders o
    cross join lateral (
      select coalesce(sum(i.qty-i.wallet_returned_qty) filter (where i.product_id = p_step.product_id),0) units,
        coalesce(bool_or(i.offer->>'id' = any(p_step.offer_ids::text[])
          and i.offer->>'gift_removed' is null),false) offer_match,
        coalesce(bool_or(o.offer->'products' ? i.product_id::text),false) product_delivery_match,
        coalesce(bool_or(o.offer->'delivery_offer'->'products' ? i.product_id::text),false) attached_delivery_match
      from public.order_items i
      where i.order_id = o.id and i.qty > i.wallet_returned_qty and i.unit_price > 0
      having count(*) > 0
    ) lines
    where o.membership_id = p_member and o.order_source = 'marketer_app'
      and not (o.id = any(p_used))
      and (p_step.province_id is null or o.province_id = p_step.province_id)
      and (
        (o.status = 'delivered' and o.delivered_at >= p_opened
          and o.delivered_at < p_cutoff and o.delivered_at <= p_now
          and ((o.cod_state in ('not_due','settled') and (p_pinned is null or o.id = any(p_pinned)))
            or (p_live and o.cod_state not in ('not_due','settled'))))
        or (p_live and o.status in ('new','assigned','in_delivery','no_answer','closed','other')
          and o.created_at < p_cutoff and o.created_at <= p_now)
      )
  )
  select id,at,confirmed,case p_step.metric when 'value' then net_products
    when 'product' then units when 'product_province' then units else 1 end
  from candidates
  where net_products > 0
    and (p_step.metric not in ('product','product_province') or units > 0)
    and (p_step.metric <> 'offers' or offer_match)
$$;

-- Allocate the earliest retained eligible orders per opened step, once per campaign. Recompute on reliable current
-- data so returns before payout can reopen an earlier requirement without deleting later unlocked milestones.
create function naturecare_private.monthly_activity_evaluate(
  p_campaign naturecare_private.monthly_activities,p_entry naturecare_private.monthly_activity_members,p_now timestamptz,
  p_pinned uuid[] default null
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  result jsonb := '[]'::jsonb;
  used uuid[] := '{}';
  selected_ids uuid[];
  confirmed_amount numeric;
  pending_amount numeric;
  opened_step record;
  task naturecare_private.monthly_activity_steps;
  cutoff timestamptz := least(p_campaign.ends_at,coalesce(p_campaign.closed_at,p_campaign.ends_at));
  live boolean := p_campaign.state = 'active' and p_now < p_campaign.ends_at;
begin
  for opened_step in select o.position,o.opened_at,o.id
    from naturecare_private.monthly_activity_open_steps o
    where o.entry_id = p_entry.id order by o.position
  loop
    select * into strict task from naturecare_private.monthly_activity_steps s
      where s.campaign_id = p_campaign.id and s.position = opened_step.position;
    with eligible as materialized (
      select * from naturecare_private.monthly_activity_candidates(
        p_entry.member_id,task,opened_step.opened_at,cutoff,p_now,used,live,p_pinned
      )
    ), running_paid as (
      select e.*,coalesce(sum(e.amount) over (
        order by e.at,e.order_id rows between unbounded preceding and 1 preceding
      ),0) prior_amount
      from eligible e where e.confirmed
    ), counted as (
      select x.* from running_paid x where task.metric <> 'value' and x.prior_amount < task.target
      union all
      (select x.* from running_paid x where task.metric = 'value' and x.amount >= task.target
       order by x.at,x.order_id limit 1)
    )
    select
      coalesce((select array_agg(order_id order by at,order_id) from counted),'{}'::uuid[]),
      case when task.metric = 'value' then coalesce((select max(amount) from eligible where confirmed),0)
        else coalesce((select sum(amount) from counted),0) end,
      case when task.metric = 'value' then coalesce((select max(amount) from eligible where not confirmed),0)
        else coalesce((select sum(amount) from eligible where not confirmed),0) end
    into selected_ids,confirmed_amount,pending_amount;
    if cardinality(selected_ids) > 0 then used := used || selected_ids; end if;
    result := result || jsonb_build_array(jsonb_build_object(
      'position',task.position,'completion_id',opened_step.id,'confirmed',confirmed_amount,
      'pending',pending_amount,'complete',confirmed_amount >= task.target,'orders',selected_ids
    ));
  end loop;
  return result;
end $$;

create function public.marketer_monthly_activity(
  p_action text default 'view',p_campaign uuid default null,p_step integer default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := naturecare_private.member_id();
  campaign naturecare_private.monthly_activities;
  entry naturecare_private.monthly_activity_members;
  current_task naturecare_private.monthly_activity_steps;
  next_task naturecare_private.monthly_activity_steps;
  evaluated jsonb := '[]'::jsonb;
  next_face jsonb;
  task_face jsonb;
  message_text text;
  output_status text;
  completion uuid;
  completed integer := 0;
  total_steps integer;
  opened_count integer;
  current_position integer;
  state_steps jsonb;
  reward jsonb;
  record_at timestamptz;
  cutoff timestamptz;
  live boolean;
  adjust_id uuid;
  point_expiry timestamptz;
  point_reason constant text := 'مكافأة النشاط الشهري';
  current_campaign uuid;
  historical record;
  historical_result jsonb;
  evidence_ids uuid[];
begin
  if member is null then raise exception 'يلزم حساب مسوّقة معتمد لدخول النشاط الشهري' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('view','start','reveal','claim')
    or (p_action <> 'view' and p_campaign is null)
    or (p_action = 'reveal' and (p_step is null or p_step not between 2 and 8))
    or (p_action <> 'reveal' and p_step is not null) then
    raise exception 'إجراء النشاط الشهري غير صالح' using errcode = '22023';
  end if;
  select id into current_campaign from naturecare_private.monthly_activities
    where state = 'active' and starts_at <= clock_timestamp() and clock_timestamp() < ends_at;
  if p_campaign is null then
    -- Completed older entries stay reachable while their claim window is open, even while a new month is live.
    -- Only already-opened final steps can yield a claimable entry. Bound that historical work per Plus refresh.
    for historical in
      select a campaign,e entry from naturecare_private.monthly_activity_members e
      join naturecare_private.monthly_activities a on a.id = e.campaign_id
      join naturecare_private.monthly_activity_open_steps o on o.entry_id = e.id
      where e.member_id = member and e.claimed_at is null and a.id is distinct from current_campaign
        and a.claim_until >= clock_timestamp()
        and o.position = (select max(s.position) from naturecare_private.monthly_activity_steps s where s.campaign_id = a.id)
      order by a.claim_until,e.started_at,e.id limit 8
    loop
      historical_result := naturecare_private.monthly_activity_evaluate(
        historical.campaign,historical.entry,clock_timestamp()
      );
      if jsonb_array_length(historical_result) > 0 and not exists(
        select 1 from jsonb_array_elements(historical_result) x where not (x->>'complete')::boolean
      ) then
        p_campaign := (historical.campaign).id;
        exit;
      end if;
    end loop;
    p_campaign := coalesce(p_campaign,current_campaign);
    if p_campaign is null then
      select e.campaign_id into p_campaign from naturecare_private.monthly_activity_members e
      join naturecare_private.monthly_activities a on a.id = e.campaign_id
      where e.member_id = member and (e.claimed_at is not null or a.claim_until >= clock_timestamp())
      order by e.started_at desc,e.id desc limit 1;
    end if;
  end if;

  if p_action = 'start' then
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign for update;
  elsif p_action in ('reveal','claim') then
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign for share;
  else
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign;
  end if;
  if campaign.id is not null then
    if p_action = 'view' then
      select * into entry from naturecare_private.monthly_activity_members
      where campaign_id = campaign.id and member_id = member;
    else
      select * into entry from naturecare_private.monthly_activity_members
      where campaign_id = campaign.id and member_id = member for update;
    end if;
  end if;
  record_at := clock_timestamp();
  live := campaign.state = 'active' and record_at >= campaign.starts_at and record_at < campaign.ends_at;
  if campaign.id is null or not coalesce(live or entry.id is not null,false) then
    return jsonb_build_object('status','none','campaign',null,'steps','[]'::jsonb,'task',null,
      'next',null,'completion_id',null,'completed_count',0,'reward',null,'message',null,
      'current_campaign_id',current_campaign);
  end if;
  cutoff := least(campaign.ends_at,coalesce(campaign.closed_at,campaign.ends_at));
  select count(*) into total_steps from naturecare_private.monthly_activity_steps where campaign_id = campaign.id;

  if entry.id is null then
    if p_action = 'start' and live then
      if (select count(*) from naturecare_private.monthly_activity_members where campaign_id = campaign.id) >= campaign.capacity then
        output_status := 'full'; message_text := 'اكتمل عدد المشاركات المتاح لهذا النشاط.';
      else
        insert into naturecare_private.monthly_activity_members(campaign_id,member_id,started_at)
        values(campaign.id,member,record_at) returning * into entry;
        insert into naturecare_private.monthly_activity_open_steps(entry_id,campaign_id,position,opened_at)
        values(entry.id,campaign.id,1,record_at);
      end if;
    elsif p_action <> 'view' then
      message_text := 'ابدئي النشاط الشهري قبل متابعة المهمات.';
    end if;
    if entry.id is null and output_status is null then
      if (select count(*) from naturecare_private.monthly_activity_members where campaign_id = campaign.id) >= campaign.capacity then
        output_status := 'full'; message_text := 'اكتمل عدد المشاركات المتاح لهذا النشاط.';
      else
        output_status := 'ready';
      end if;
    end if;
  end if;

  if entry.id is not null and entry.claimed_at is null then
    -- Evaluate mutations against the exact set of paid order rows that this transaction pinned. A delivery
    -- committed after the lock statement may qualify next time, but cannot enter an unprotected payout snapshot.
    if p_action in ('reveal','claim') then
      select coalesce(array_agg(locked.id),'{}'::uuid[]) into evidence_ids from (
        select o.id from public.orders o
        where o.membership_id = member and o.order_source = 'marketer_app' and o.status = 'delivered'
          and o.cod_state in ('not_due','settled') and o.delivered_at >= entry.started_at and o.delivered_at < cutoff
        order by o.id for share of o
      ) locked;
      record_at := clock_timestamp();
      live := campaign.state = 'active' and record_at >= campaign.starts_at and record_at < campaign.ends_at;
    end if;
    evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at,evidence_ids);
    opened_count := jsonb_array_length(evaluated);
    select min((x->>'position')::integer) into current_position
    from jsonb_array_elements(evaluated) x where not (x->>'complete')::boolean;

    if p_action = 'reveal' and live then
      if p_step <= opened_count then
        -- Retrying the acknowledged gesture simply returns the server's current phase.
        null;
      elsif p_step = opened_count+1 and p_step <= total_steps and current_position is null then
        insert into naturecare_private.monthly_activity_open_steps(entry_id,campaign_id,position,opened_at)
        values(entry.id,campaign.id,p_step,record_at);
        evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at,evidence_ids);
        opened_count := jsonb_array_length(evaluated);
        current_position := p_step;
      else
        message_text := 'أكملي المهمة الحالية قبل كشف التالية.';
      end if;
    elsif p_action = 'reveal' and not live then
      message_text := 'توقّف الكشف بانتهاء فترة النشاط.';
    end if;

    completed := coalesce(current_position-1,opened_count);
    if p_action = 'claim' and record_at <= campaign.claim_until and completed = total_steps then
      point_expiry := record_at + make_interval(days => campaign.reward_days);
      perform pg_advisory_xact_lock(61374,hashtext(member::text));
      if clock_timestamp() > campaign.claim_until then
        message_text := 'انتهت مهلة استلام الجائزة.';
      else
        insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,expires_at,operation_id)
        values(member,campaign.reward_points,point_reason,point_expiry,entry.id) returning id into adjust_id;
        insert into naturecare_private.marketer_point_lots(order_id,member_id,source,earned,remaining,earned_at,expires_at)
        values(adjust_id,member,'adjustment',campaign.reward_points,campaign.reward_points,record_at,point_expiry);
        perform naturecare_private.marketer_settle_debt(member);
        insert into naturecare_private.marketer_notices(member_id,kind,title,body)
        values(member,'points','مكافأة النشاط الشهري','أُضيفت نقاط النشاط إلى كشف نقاطكِ.');
        update naturecare_private.monthly_activity_members set claimed_at = record_at,claim_proof = evaluated
        where id = entry.id returning * into entry;
      end if;
    elsif p_action = 'claim' then
      message_text := case when record_at > campaign.claim_until then 'انتهت مهلة استلام الجائزة.'
        else 'تُتاح الجائزة بعد اعتماد جميع المهمات.' end;
    end if;

    if current_position is null then
      select (evaluated->(opened_count-1)->>'completion_id')::uuid into completion;
      current_position := opened_count;
    end if;
    if entry.claimed_at is null then
      if completed = total_steps and record_at <= campaign.claim_until and message_text is distinct from 'انتهت مهلة استلام الجائزة.' then
        output_status := 'reward';
      elsif not live then
        output_status := 'expired';
      elsif completed = opened_count and opened_count < total_steps then
        output_status := 'scratch';
        select * into next_task from naturecare_private.monthly_activity_steps s
        where s.campaign_id = campaign.id and s.position = opened_count+1;
        next_face := naturecare_private.monthly_activity_step_json(next_task);
      else
        output_status := 'active';
      end if;
      select * into current_task from naturecare_private.monthly_activity_steps s
      where s.campaign_id = campaign.id and s.position = current_position;
      if current_task.position is not null then
        task_face := naturecare_private.monthly_activity_step_json(current_task,
          (evaluated->(current_position-1)->>'confirmed')::numeric,
          (evaluated->(current_position-1)->>'pending')::numeric);
      end if;
    end if;
  end if;

  if entry.claimed_at is not null then
    output_status := 'claimed'; completed := total_steps; current_position := null; completion := null;
  end if;
  if output_status in ('reward','claimed') then
    reward := jsonb_build_object('points',campaign.reward_points,'label',campaign.reward_label,
      'id',entry.id,'claimed_at',entry.claimed_at);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('position',s.position,'state',case
    when s.position <= completed then 'done'
    when s.position = coalesce(current_position,1) and output_status not in ('claimed','expired') then 'current'
    else 'locked' end,'opened',o.id is not null,'title',case when o.id is not null then s.title end)
    order by s.position),'[]'::jsonb) into state_steps
  from naturecare_private.monthly_activity_steps s
  left join naturecare_private.monthly_activity_open_steps o on o.entry_id = entry.id
    and o.campaign_id = s.campaign_id and o.position = s.position
  where s.campaign_id = campaign.id;

  return jsonb_build_object('status',output_status,'campaign',jsonb_build_object(
    'id',campaign.id,'title',campaign.title,'description',campaign.description,'starts_at',campaign.starts_at,
    'ends_at',campaign.ends_at,'claim_until',campaign.claim_until,'step_count',total_steps,
    'reward_points',campaign.reward_points,'reward_label',campaign.reward_label
  ),'steps',state_steps,'task',task_face,'next',next_face,'completion_id',completion,
  'completed_count',completed,'reward',reward,'message',message_text,'current_campaign_id',current_campaign);
end $$;

revoke all on function naturecare_private.monthly_activity_owner(),
  naturecare_private.monthly_activity_step_json(naturecare_private.monthly_activity_steps,numeric,numeric),
  naturecare_private.monthly_activity_candidates(uuid,naturecare_private.monthly_activity_steps,timestamptz,timestamptz,timestamptz,uuid[],boolean,uuid[]),
  naturecare_private.monthly_activity_evaluate(naturecare_private.monthly_activities,naturecare_private.monthly_activity_members,timestamptz,uuid[])
  from public,anon,authenticated,service_role;
revoke all on function public.admin_monthly_activities(),
  public.admin_monthly_activity_save(jsonb),public.admin_monthly_activity_set_state(uuid,text),
  public.marketer_monthly_activity(text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.admin_monthly_activities(),
  public.admin_monthly_activity_save(jsonb),public.admin_monthly_activity_set_state(uuid,text),
  public.marketer_monthly_activity(text,uuid,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
