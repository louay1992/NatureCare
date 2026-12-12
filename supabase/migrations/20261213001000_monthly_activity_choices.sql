-- An alternate is a second set of conditions on ONE existing step, never a second
-- step or reward. Existing activities and openings have no decision to backfill.
begin;
set local lock_timeout = '5s';

create table naturecare_private.monthly_activity_alternatives (
  like naturecare_private.monthly_activity_steps including defaults including constraints,
  primary key (campaign_id,position),
  foreign key (campaign_id,position) references naturecare_private.monthly_activity_steps(campaign_id,position) on delete cascade,
  foreign key (product_id) references public.products(id),
  foreign key (province_id) references public.delivery_provinces(id),
  check (position >= 2)
);
alter table naturecare_private.monthly_activity_alternatives enable row level security;
revoke all on table naturecare_private.monthly_activity_alternatives from public,anon,authenticated,service_role;

alter table naturecare_private.monthly_activity_open_steps
  add column choice text check (choice is null or (choice in ('primary','alternative') and position >= 2)),
  add column original_choice text,
  add column original_opened_at timestamptz,
  add column rescue_id uuid,
  add constraint monthly_activity_rescue_audit check (
    (original_opened_at is null and original_choice is null and rescue_id is null)
    or (original_opened_at is not null and original_opened_at <= opened_at and rescue_id is not null
      and original_choice is not null and original_choice in ('primary','alternative')
      and choice is not null and original_choice <> choice)
  );

-- Common serializer for the console and the immediately available scratch card only.
create function naturecare_private.monthly_activity_options(s naturecare_private.monthly_activity_steps)
returns jsonb language sql stable set search_path = '' as $$
  select naturecare_private.monthly_activity_step_json(s) || jsonb_build_object('alternative',(
    select naturecare_private.monthly_activity_step_json(row(a.*)::naturecare_private.monthly_activity_steps)
    from naturecare_private.monthly_activity_alternatives a
    where a.campaign_id = s.campaign_id and a.position = s.position
  ))
$$;

-- Do not default an explicitly selected alternative to the primary task.
create function naturecare_private.monthly_activity_selected(p_campaign uuid,p_position integer,p_choice text)
returns setof naturecare_private.monthly_activity_steps language sql stable set search_path = '' as $$
  select s.* from naturecare_private.monthly_activity_steps s
    where s.campaign_id = p_campaign and s.position = p_position and p_choice is distinct from 'alternative'
  union all
  select a.* from naturecare_private.monthly_activity_alternatives a
    where a.campaign_id = p_campaign and a.position = p_position and p_choice = 'alternative'
$$;

-- Parse both paths identically. Both tables also enforce the same references,
-- metric/target constraints, field lengths and mandatory condition fields.
create function naturecare_private.monthly_activity_parse_step(p_campaign uuid,p_position integer,p_item jsonb)
returns naturecare_private.monthly_activity_steps language plpgsql stable set search_path = '' as $$
declare
  target_value numeric;
  offers uuid[];
begin
  if jsonb_typeof(p_item) is distinct from 'object'
    or (p_item ? 'offer_ids' and jsonb_typeof(p_item->'offer_ids') is distinct from 'array') then
    raise exception 'راجعي تفاصيل المهمة رقم %',p_position using errcode = '22023';
  end if;
  target_value := (p_item->>'target')::numeric;
  if target_value is null or target_value <= 0 or target_value > 9999999999.99
    or round(target_value,2) <> target_value then
    raise exception 'شرط المهمة رقم % غير صالح',p_position using errcode = '22023';
  end if;
  select coalesce(array_agg(x.value::uuid order by x.position),'{}'::uuid[]) into offers
  from jsonb_array_elements_text(coalesce(p_item->'offer_ids','[]'::jsonb)) with ordinality as x(value,position);
  if cardinality(offers) <> (select count(*) from public.product_offers where id = any(offers) and 'customer' = any(channels)) then
    raise exception 'اختاري عروض منتجات مختلفة متاحة لطلبات الزبائن في المهمة رقم %',p_position using errcode = '22023';
  end if;
  return row(p_campaign,p_position,btrim(p_item->>'title'),btrim(coalesce(p_item->>'description','')),
    p_item->>'metric',target_value,nullif(p_item->>'product_id','')::uuid,
    nullif(p_item->>'province_id','')::uuid,offers)::naturecare_private.monthly_activity_steps;
end $$;

create or replace function public.admin_monthly_activities() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if not public.console_can_access('rewards',false) then
    raise exception 'يلزم إذن الاطلاع على المكافآت' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'title',a.title,'description',a.description,'state',a.state,'revision',a.revision,
    'starts_at',a.starts_at,'ends_at',a.ends_at,'claim_until',a.claim_until,
    'choice_contract',2,'reward_kind',a.reward_kind,'reward_value',a.reward_value,'reward_terms',a.reward_terms,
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
    select jsonb_agg(naturecare_private.monthly_activity_options(t) order by t.position) steps
    from naturecare_private.monthly_activity_steps t where t.campaign_id = a.id
  ) s;
  return output;
end $$;

create or replace function naturecare_private.admin_monthly_activity_save_before_prizes(p_config jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := naturecare_private.monthly_activity_owner();
  operation uuid;
  campaign naturecare_private.monthly_activities;
  saved naturecare_private.monthly_activity_saves;
  item record;
  main_step naturecare_private.monthly_activity_steps;
  alt_step naturecare_private.monthly_activity_steps;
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
    main_step := naturecare_private.monthly_activity_parse_step(campaign.id,item.position,item.item);
    insert into naturecare_private.monthly_activity_steps select main_step.*;
    if item.item->'alternative' <> 'null'::jsonb then
      if item.position = 1 or item.item->'alternative'->'alternative' <> 'null'::jsonb then
        raise exception 'يمكن إضافة بديل واحد فقط بدءاً من المهمة الثانية.' using errcode = '22023';
      end if;
      alt_step := naturecare_private.monthly_activity_parse_step(campaign.id,item.position,item.item->'alternative');
      if (main_step.metric,main_step.target,main_step.product_id,main_step.province_id)
          is not distinct from (alt_step.metric,alt_step.target,alt_step.product_id,alt_step.province_id)
        and main_step.offer_ids @> alt_step.offer_ids and alt_step.offer_ids @> main_step.offer_ids then
        raise exception 'اختاري شرطين مختلفين للمهمة رقم %',item.position using errcode = '22023';
      end if;
      insert into naturecare_private.monthly_activity_alternatives select alt_step.*;
    end if;
  end loop;
  insert into naturecare_private.monthly_activity_saves(operation_id,campaign_id,actor_id,config)
  values(operation,campaign.id,actor,p_config);
  return campaign.id;
end $$;

-- Contract 2 is explicit in both directions. Old servers reject it and old
-- consoles cannot remove alternatives by resubmitting only the primary paths.
create or replace function public.admin_monthly_activity_save(p_config jsonb,p_prize_contract integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := naturecare_private.monthly_activity_owner();
  operation uuid := nullif(p_config->>'operation','')::uuid;
  existing uuid := nullif(p_config->>'id','')::uuid;
  saved naturecare_private.monthly_activity_saves;
  campaign_id uuid;
  k text := coalesce(p_config->>'reward_kind','points');
  v numeric;
  terms jsonb;
  cfg jsonb;
begin
  if p_prize_contract is null or p_prize_contract not in (1,2) then
    raise exception 'عقد جائزة النشاط غير مدعوم' using errcode='22023';
  end if;
  if jsonb_typeof(p_config->'steps') is distinct from 'array' or octet_length(p_config::text) > 32000 then
    raise exception 'راجعي بيانات النشاط والمهمات' using errcode = '22023';
  end if;
  if p_prize_contract = 1 and exists (
    select 1 from jsonb_array_elements(p_config->'steps') x where x->'alternative' <> 'null'::jsonb
  ) then
    raise exception 'حدّثي لوحة الإدارة لحفظ مهمة بخيارين.' using errcode = '22023';
  end if;

  -- Take locks in the same order as the draft writer. Replays return the original
  -- id, even if a different operation subsequently edited or published the draft.
  perform pg_advisory_xact_lock(hashtextextended('monthly-activity:save:' || operation::text,0));
  select * into saved from naturecare_private.monthly_activity_saves where operation_id = operation;
  if found and saved.actor_id = actor and saved.config = p_config then return saved.campaign_id; end if;
  v := case when k = 'points' then (p_config->>'reward_points')::numeric else (p_config->>'reward_value')::numeric end;
  terms := naturecare_private.expanded_reward_terms(k,v,coalesce(p_config->'reward_terms','{}'));
  cfg := p_config || jsonb_build_object('reward_kind',k,'reward_value',v,'reward_terms',terms,
    'reward_points',case when k = 'points' then v else 1 end,
    'reward_days',coalesce((p_config->>'reward_days')::integer,30));
  if saved.operation_id is not null then
    return naturecare_private.admin_monthly_activity_save_before_prizes(cfg);
  end if;
  if p_prize_contract = 1 and existing is not null then
    perform 1 from naturecare_private.monthly_activities a where a.id = existing for update;
    if exists (select 1 from naturecare_private.monthly_activity_alternatives a where a.campaign_id = existing) then
      raise exception 'حدّثي لوحة الإدارة لتعديل مهمة بخيارين.' using errcode = 'PT409';
    end if;
  end if;
  campaign_id := naturecare_private.admin_monthly_activity_save_before_prizes(cfg);
  update naturecare_private.monthly_activities set reward_kind = k,reward_value = v,reward_terms = terms
    where id = campaign_id and state = 'draft';
  return campaign_id;
end $$;

create or replace function public.admin_monthly_activity_save(p_config jsonb)
returns uuid language sql security definer set search_path = '' as $$
  select public.admin_monthly_activity_save(p_config,1)
$$;

create or replace function public.admin_monthly_activity_set_state(p_campaign uuid,p_state text) returns void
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
      select 1 from (
        select * from naturecare_private.monthly_activity_steps
        union all
        select * from naturecare_private.monthly_activity_alternatives
      ) s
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

-- Only a verified outage of the chosen product permits a switch. Use the same
-- area routing, pack-aware stock and reservations as the cart. No client-supplied
-- stock flag, exposure of quantities or assumption that missing inventory is zero.
create function naturecare_private.monthly_activity_rescue(
  opened naturecare_private.monthly_activity_open_steps, p_member uuid, p_lock boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  selected naturecare_private.monthly_activity_steps;
  replacement naturecare_private.monthly_activity_steps;
  warehouses uuid[];
begin
  if opened.choice is null or opened.rescue_id is not null then return null; end if;
  select * into strict selected from naturecare_private.monthly_activity_selected(
    opened.campaign_id,opened.position,opened.choice);
  if selected.product_id is null then return null; end if;
  select * into strict replacement from naturecare_private.monthly_activity_selected(
    opened.campaign_id,opened.position,case opened.choice when 'primary' then 'alternative' else 'primary' end);
  select array_agg(distinct c.warehouse_id) into warehouses
  from public.delivery_areas a join public.delivery_provinces r on r.id = a.province_id and r.active
  join public.captains c on c.id = a.captain_id and c.active and c.warehouse_id is not null
  where a.active and (selected.province_id is null or a.province_id = selected.province_id);
  if warehouses is null then return null; end if;
  if p_lock then perform public.lock_stock(warehouses,array[selected.product_id]); end if;
  if exists (
    select 1 from unnest(warehouses) w(id)
    left join public.stock s on s.warehouse_id = w.id and s.product_id = selected.product_id
    where s.qty is null or (naturecare_private.product_availability(w.id,selected.product_id,1)->>'state') is distinct from 'out'
  ) then return null; end if;

  -- Demand positive evidence for the other path too. For an offer, a live
  -- qualifying customer price/delivery on a stocked SKU is a safe witness.
  if not exists (
    select 1 from public.marketer_memberships m
    join public.sales_teams t on t.id = m.team_id
    join public.commerce_settings cfg on cfg.id
    join public.products p on p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
    join public.product_categories cat on cat.id = p.category_id and cat.active
    left join public.team_product_margins margin on margin.team_id = t.id and margin.product_id = p.id
    join public.stock s on s.product_id = p.id
    where m.id = p_member and m.status = 'approved'
      and coalesce(margin.margin,t.default_margin) between cfg.supervisor_min and cfg.supervisor_max
      and (replacement.product_id is null or p.id = replacement.product_id)
      and exists (select 1 from public.delivery_areas a
        join public.delivery_provinces r on r.id = a.province_id and r.active
        join public.captains c on c.id = a.captain_id and c.active
        where a.active and c.warehouse_id = s.warehouse_id
          and (replacement.province_id is null or a.province_id = replacement.province_id))
      and (naturecare_private.product_availability(s.warehouse_id,p.id,1)->>'free')::integer > 0
      and (replacement.metric <> 'offers'
        or (naturecare_private.offer_for(p.id,'customer',1)->>'id')::uuid = any(replacement.offer_ids)
        or (naturecare_private.delivery_offer_for(p.id,'customer')->>'id')::uuid = any(replacement.offer_ids))
  ) then return null; end if;
  return naturecare_private.monthly_activity_step_json(replacement);
end $$;

create or replace function naturecare_private.monthly_activity_evaluate(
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
  for opened_step in select o.*
    from naturecare_private.monthly_activity_open_steps o
    where o.entry_id = p_entry.id order by o.position
  loop
    select * into strict task from naturecare_private.monthly_activity_selected(
      p_campaign.id,opened_step.position,opened_step.choice);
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
      'position',task.position,'completion_id',opened_step.id,
      'opened_at',opened_step.opened_at,'choice',opened_step.choice,'rescue_id',opened_step.rescue_id,
      'confirmed',confirmed_amount,'pending',pending_amount,'complete',confirmed_amount >= task.target,'orders',selected_ids
    ));
  end loop;
  return result;
end $$;

create or replace function naturecare_private.monthly_activity_prizes_core(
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
  opened naturecare_private.monthly_activity_open_steps;
  requested text := case p_action when 'choose_primary' then 'primary' when 'choose_alternative' then 'alternative' end;
  rescue boolean := p_action = 'rescue';
begin
  -- Use exactly the existing reveal gate and entry lock for both paths.
  if requested is not null or rescue then p_action := 'reveal'; end if;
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
        where o.membership_id = member and o.order_source = 'marketer_app' and (
          (o.status = 'delivered' and (rescue or o.cod_state in ('not_due','settled'))
            and o.delivered_at >= entry.started_at and o.delivered_at < cutoff)
          or (rescue and o.status in ('new','assigned','in_delivery','no_answer','closed','other'))
        )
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
      if rescue then
        select * into opened from naturecare_private.monthly_activity_open_steps
          where entry_id = entry.id and position = p_step;
        if opened.rescue_id is not null then
          null; -- lost reply: never toggle the decision back
        elsif opened.choice is null or p_step <> opened_count or current_position is distinct from p_step
          or (evaluated->(p_step-1)->>'confirmed')::numeric <> 0 or (evaluated->(p_step-1)->>'pending')::numeric <> 0 then
          message_text := 'لا يمكن تبديل هذه المهمة. احتفظنا باختياركِ وتقدّمكِ.';
        elsif naturecare_private.monthly_activity_rescue(opened,member,true) is null then
          message_text := 'تغيّر التوافر. احتفظنا باختياركِ.';
        else
          -- A delivery or a new order may have committed while stock was locked.
          -- Re-read without the paid evidence filter before changing the opening.
          record_at := clock_timestamp();
          evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at);
          if record_at >= campaign.ends_at or (evaluated->(p_step-1)->>'confirmed')::numeric <> 0
            or (evaluated->(p_step-1)->>'pending')::numeric <> 0 or exists (
              select 1 from jsonb_array_elements(evaluated) x
              where (x->>'position')::integer < p_step and not (x->>'complete')::boolean
            ) then
            raise exception 'تغيّرت حالة المهمة. حدّثي النشاط قبل تبديلها.' using errcode = 'PT409';
          end if;
          update naturecare_private.monthly_activity_open_steps
            set original_opened_at = opened_at,original_choice = choice,opened_at = record_at,rescue_id = pg_catalog.gen_random_uuid(),
              choice = case choice when 'primary' then 'alternative' else 'primary' end
            where id = opened.id and rescue_id is null;
          evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at);
        end if;
      elsif p_step <= opened_count then
        -- Repeated and conflicting gestures return the decision already recorded.
        null;
      elsif p_step = opened_count+1 and p_step <= total_steps and current_position is null then
        if exists (select 1 from naturecare_private.monthly_activity_alternatives a
          where a.campaign_id = campaign.id and a.position = p_step) then
          if requested is null then
            raise exception 'حدّثي التطبيق واختاري واحدة من المهمتين قبل البدء.' using errcode = 'PT409';
          end if;
        elsif requested is not null then
          raise exception 'هذه المهمة لا تتطلب اختياراً.' using errcode = '22023';
        end if;
        insert into naturecare_private.monthly_activity_open_steps(entry_id,campaign_id,position,opened_at,choice)
        values(entry.id,campaign.id,p_step,record_at,requested);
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
        if campaign.reward_kind='points' then
        insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,expires_at,operation_id)
        values(member,campaign.reward_points,point_reason,point_expiry,entry.id) returning id into adjust_id;
        insert into naturecare_private.marketer_point_lots(order_id,member_id,source,earned,remaining,earned_at,expires_at)
        values(adjust_id,member,'adjustment',campaign.reward_points,campaign.reward_points,record_at,point_expiry);
        perform naturecare_private.marketer_settle_debt(member);
        insert into naturecare_private.marketer_notices(member_id,kind,title,body)
        values(member,'points','مكافأة النشاط الشهري','أُضيفت نقاط النشاط إلى كشف نقاطكِ.');
        else perform naturecare_private.monthly_reward_issue(campaign,entry);end if;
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
        next_face := naturecare_private.monthly_activity_options(next_task);
      else
        output_status := 'active';
      end if;
      select * into strict opened from naturecare_private.monthly_activity_open_steps
        where entry_id = entry.id and position = current_position;
      select * into strict current_task from naturecare_private.monthly_activity_selected(
        campaign.id,current_position,opened.choice);
      if current_task.position is not null then
        task_face := naturecare_private.monthly_activity_step_json(current_task,
          (evaluated->(current_position-1)->>'confirmed')::numeric,
          (evaluated->(current_position-1)->>'pending')::numeric)
          || jsonb_build_object('opened_at',opened.opened_at,'choice',opened.choice);
        if output_status = 'active' and current_position = opened_count and opened.choice is not null
          and (task_face->>'confirmed')::numeric = 0 and (task_face->>'pending')::numeric = 0 then
          task_face := task_face || jsonb_build_object('rescue',
            naturecare_private.monthly_activity_rescue(opened,member,false));
        end if;
      end if;
    end if;
  end if;

  if entry.claimed_at is not null then
    output_status := 'claimed'; completed := total_steps; current_position := null; completion := null;
  end if;
  if output_status in ('reward','claimed') then
    reward := jsonb_build_object('points',campaign.reward_points,'label',campaign.reward_label,
      'id',entry.id,'claimed_at',entry.claimed_at,'kind',campaign.reward_kind,'value',case when campaign.reward_kind='points' then campaign.reward_points else campaign.reward_value end,'terms',campaign.reward_terms);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('position',s.position,'state',case
    when s.position <= completed then 'done'
    when s.position = coalesce(current_position,1) and output_status not in ('claimed','expired') then 'current'
    else 'locked' end,'opened',o.id is not null,'title',case when o.choice = 'alternative' then a.title
      when o.id is not null then s.title end)
    order by s.position),'[]'::jsonb) into state_steps
  from naturecare_private.monthly_activity_steps s
  left join naturecare_private.monthly_activity_alternatives a on a.campaign_id = s.campaign_id and a.position = s.position
  left join naturecare_private.monthly_activity_open_steps o on o.entry_id = entry.id
    and o.campaign_id = s.campaign_id and o.position = s.position
  where s.campaign_id = campaign.id;

  return jsonb_build_object('status',output_status,'campaign',jsonb_build_object(
    'id',campaign.id,'title',campaign.title,'description',campaign.description,'starts_at',campaign.starts_at,
    'ends_at',campaign.ends_at,'claim_until',campaign.claim_until,'step_count',total_steps,
    'reward_points',campaign.reward_points,'reward_label',campaign.reward_label,'reward_kind',campaign.reward_kind,'reward_value',campaign.reward_value,'reward_terms',campaign.reward_terms
  ),'steps',state_steps,'task',task_face,'next',next_face,'completion_id',completion,
  'completed_count',completed,'reward',reward,'message',message_text,'current_campaign_id',current_campaign);
end $$;

revoke all on function
  naturecare_private.monthly_activity_options(naturecare_private.monthly_activity_steps),
  naturecare_private.monthly_activity_selected(uuid,integer,text),
  naturecare_private.monthly_activity_parse_step(uuid,integer,jsonb),
  naturecare_private.monthly_activity_rescue(naturecare_private.monthly_activity_open_steps,uuid,boolean),
  naturecare_private.admin_monthly_activity_save_before_prizes(jsonb),
  naturecare_private.monthly_activity_evaluate(naturecare_private.monthly_activities,naturecare_private.monthly_activity_members,timestamptz,uuid[]),
  naturecare_private.monthly_activity_prizes_core(text,uuid,integer)
from public,anon,authenticated,service_role;

revoke all on function public.admin_monthly_activity_save(jsonb),public.admin_monthly_activity_save(jsonb,integer),
  public.admin_monthly_activities(),public.admin_monthly_activity_set_state(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_monthly_activity_save(jsonb),public.admin_monthly_activity_save(jsonb,integer),
  public.admin_monthly_activities(),public.admin_monthly_activity_set_state(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
