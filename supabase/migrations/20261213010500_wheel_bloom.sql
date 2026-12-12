begin;
set local lock_timeout = '5s';

-- NULL bloom retains the original one-off grant, original end time, owner/MFA policy and payout path.
-- The campaign row is the serialization point for reservations, prize availability, draws and choices.
alter table naturecare_private.reward_wheel_campaigns
  add column bloom jsonb,
  add column eligible_from timestamptz generated always as
    (case when activated_at is not null then greatest(starts_at,activated_at) end) stored,
  add column expires_at timestamptz,
  add column budget_total numeric(22,2),
  add column regular_held integer not null default 0 check (regular_held >= 0),
  add column choice_held integer not null default 0 check (choice_held >= 0),
  add column special_held integer not null default 0 check (special_held >= 0);
update naturecare_private.reward_wheel_campaigns set expires_at=ends_at,regular_held=reserved_spins;
alter table naturecare_private.reward_wheel_campaigns alter column expires_at set not null;
alter table naturecare_private.reward_wheel_prizes
  add column role text not null default 'regular' check (role in ('regular','grand','choice')),
  add column unit_cost numeric(15,2) check (unit_cost > 0);
alter table naturecare_private.reward_wheel_draws
  add column choice_pending boolean not null default false,
  add column draw_prizes jsonb;
create unique index wheel_member_open_choice on naturecare_private.reward_wheel_draws(member_id) where choice_pending;

create function naturecare_private.wheel_deadline() returns trigger language plpgsql set search_path='' as $$
begin
  new.expires_at := new.ends_at + make_interval(hours => 24 * coalesce((new.bloom->>'grace_days')::int,0));
  return new;
end $$;
create trigger wheel_deadline before insert or update of bloom, ends_at on naturecare_private.reward_wheel_campaigns
  for each row execute function naturecare_private.wheel_deadline();

create or replace function public.admin_reward_wheel_create(p_config jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := naturecare_private.reward_wheel_owner();
  operation uuid := (p_config->>'operation')::uuid;
  campaign naturecare_private.reward_wheel_campaigns;
  b jsonb := nullif(p_config->'bloom','null'::jsonb);
  max_turns numeric := (b->>'max_spins')::numeric;
  grace numeric := (b->>'grace_days')::numeric;
  guarantee numeric := coalesce((b->>'guarantee_at')::numeric,0);
  early numeric := coalesce((b->>'early_from')::numeric,2);
  pct numeric := coalesce((b->>'early_percent')::numeric,0);
  budget numeric := (b->>'budget')::numeric;
  overhead numeric := coalesce((b->>'overhead')::numeric,0);
  cash_ceiling numeric := coalesce((p_config->>'cash_budget')::numeric,0);
  schedule jsonb:=b->'turn_odds';
  row_odds jsonb; turn int:=0; protect int:=0; grand_pct numeric; choice_pct numeric;
  grand_qty int:=0; grand_cost numeric:=0; grand_cash numeric:=0;
  need_grand int:=0; need_choice int:=0; need_regular int:=0;
  item record; prize naturecare_private.reward_wheel_prizes; cost numeric; lane text;
  regular_qty int:=0; bundle_qty int:=0; specials int:=0; bundle_role text;
  regular_cost numeric:=0; regular_cash numeric:=0; bundle_cost numeric:=0; bundle_cash numeric:=0;
begin
  if operation is null or jsonb_typeof(p_config->'prizes') is distinct from 'array'
    or jsonb_array_length(p_config->'prizes') not between 1 and 12 then
    raise exception 'يلزم معرّف الإنشاء وجائزة واحدة على الأقل' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reward-wheel:create:' || operation::text,0));
  select * into campaign from naturecare_private.reward_wheel_campaigns where creation_request=operation;
  if found then
    if campaign.created_by<>actor or campaign.creation_config<>p_config then
      raise exception 'معرّف الإنشاء مستخدم بالفعل' using errcode='22023';
    end if;
    return campaign.id;
  end if;
  if cash_ceiling not between 0 and 999999999999999999.99 or round(cash_ceiling,2)<>cash_ceiling then
    raise exception 'أدخلي ميزانية الجوائز المالية بشكل صحيح';
  end if;
  if b is not null then
    if jsonb_typeof(b)<>'object' or coalesce(b->>'season','classic') not in ('classic','eid','ramadan','winter')
      or (p_config->>'spins_per_member')::int is distinct from 1
      or max_turns is null or max_turns<>trunc(max_turns) or max_turns not between 1 and 20
      or (p_config->>'condition'='goal' and max_turns<>1)
      or grace is null or grace<>trunc(grace) or grace not between 1 and 30
      or guarantee<>trunc(guarantee) or (guarantee<>0 and guarantee not between 2 and max_turns)
      or early<>trunc(early) or early not between 2 and 20 or pct<>trunc(pct) or pct not between 0 and 25
      or (pct>0 and early>=guarantee)
      or budget is null or budget not between 0.01 and 999999999999999999.99 or round(budget,2)<>budget
      or overhead not between 0 and budget or round(overhead,2)<>overhead then
      raise exception 'تحققي من إعدادات الدورات والضمان والمهلة والميزانية' using errcode='22023';
    end if;
    -- Keep the exposed configuration a closed set of typed fields.
    b := jsonb_build_object('season',coalesce(b->>'season','classic'),'max_spins',max_turns::int,
      'grace_days',grace::int,'guarantee_at',guarantee::int,'early_from',early::int,
      'early_percent',pct::int,'budget',budget,'overhead',overhead);
    if schedule is not null then
      if guarantee<>0 or pct<>0 or jsonb_typeof(schedule)<>'array'
        or jsonb_array_length(schedule)<>max_turns then raise exception 'حددي نسب كل دورة حتى السقف'; end if;
      for row_odds in select value from jsonb_array_elements(schedule) loop
        turn:=turn+1;
        if jsonb_typeof(row_odds)<>'object' or jsonb_typeof(row_odds->'grand') is distinct from 'number'
          or jsonb_typeof(row_odds->'choice') is distinct from 'number'
          or row_odds-'grand'-'choice'<>'{}'::jsonb then raise exception 'أدخلي نسبتي الكبرى والاختيار فقط'; end if;
        grand_pct:=(row_odds->>'grand')::numeric;
        choice_pct:=(row_odds->>'choice')::numeric;
        if grand_pct<0 or choice_pct<0 or grand_pct+choice_pct>100 or
           round(grand_pct,2)<>grand_pct or round(choice_pct,2)<>choice_pct or
           (turn=1 and grand_pct+choice_pct<>0) then raise exception 'نسب غير صالحة للدورة %',turn; end if;
        if grand_pct+choice_pct=100 then protect:=turn; else need_regular:=need_regular+1; end if;
        if grand_pct>0 then need_grand:=need_grand+1; end if;
        if choice_pct>0 then need_choice:=need_choice+1; end if;
      end loop;
      b:=b||jsonb_build_object('turn_odds',schedule,'protect_through',protect);
    end if;
  end if;
  insert into naturecare_private.reward_wheel_campaigns(creation_request,creation_config,created_by,title,starts_at,
    ends_at,condition,threshold,product_id,goal_id,spins_per_member,cash_budget,bloom)
  values(operation,p_config,actor,btrim(p_config->>'title'),(p_config->>'starts_at')::timestamptz,
    (p_config->>'ends_at')::timestamptz,p_config->>'condition',(p_config->>'threshold')::numeric,
    (p_config->>'product_id')::uuid,(p_config->>'goal_id')::uuid,(p_config->>'spins_per_member')::integer,cash_ceiling,b)
  returning * into campaign;
  if campaign.ends_at<=clock_timestamp() then raise exception 'نهاية الحملة يجب أن تكون في المستقبل'; end if;
  if campaign.condition='goal' and not exists(select 1 from public.marketer_sales_goals g where g.id=campaign.goal_id
      and g.active and g.starts_at>=campaign.starts_at and g.ends_at<=campaign.ends_at) then
    raise exception 'حددي هدفاً مفعّلاً تقع مدته داخل فترة الحملة';
  end if;

  for item in select value as data,ordinality as position from jsonb_array_elements(p_config->'prizes') with ordinality loop
    lane:=coalesce(item.data->>'role','regular');
    if lane<>'regular' and guarantee=0 and schedule is null then raise exception 'حددي مرحلة الضمان للجائزة المميزة'; end if;
    cost:=case when b is not null then (item.data->>'unit_cost')::numeric end;
    if b is not null and (cost is null or cost not between 0.01 and 9999999999999.99 or round(cost,2)<>cost) then
      raise exception 'أدخلي تكلفة كل جائزة بالليرة السورية';
    end if;
    -- reward_prize_validate locks down the same voucher terms for random wins and every choice option.
    insert into naturecare_private.reward_wheel_prizes(campaign_id,position,kind,label,value,quantity,remaining,
      points_days,terms,role,unit_cost)
    values(campaign.id,item.position,item.data->>'kind',btrim(item.data->>'label'),(item.data->>'value')::numeric,
      (item.data->>'quantity')::integer,(item.data->>'quantity')::integer,(item.data->>'points_days')::integer,
      coalesce(item.data->'terms','{}'::jsonb),lane,cost) returning * into prize;
    if b is not null and (
      (prize.kind='cash' and cost<>prize.value)
      or (prize.kind in ('product_amount','product_credit') and cost<prize.value)
      or (prize.kind='invoice_percent' and cost<round(prize.value*(prize.terms->>'max_invoice')::numeric/100,2))
      or (prize.kind='product_delivery' and prize.terms->>'wheel_stock'='true'
          and cost<(prize.terms->>'sale_profit')::numeric*(prize.terms->>'units')::int)) then
      raise exception 'تكلفة الجائزة لا تغطي قيمتها المعلنة';
    end if;
    if lane='regular' then
      regular_qty:=regular_qty+prize.quantity;
      regular_cost:=regular_cost+prize.quantity*coalesce(cost,0);
      if prize.kind='cash' then regular_cash:=regular_cash+prize.quantity*prize.value; end if;
    elsif lane='grand' and schedule is not null then
      if grand_qty<>0 then raise exception 'حددي جائزة كبرى واحدة'; end if;
      grand_qty:=prize.quantity;
      grand_cost:=grand_qty*cost;
      if prize.kind='cash' then grand_cash:=grand_qty*prize.value; end if;
    else
      if specials>0 and (bundle_role<>lane or bundle_qty<>prize.quantity or lane='grand') then
        raise exception 'حددي جائزة كبرى واحدة أو مجموعة خيارات متساوية الكمية';
      end if;
      specials:=specials+1;
      bundle_role:=lane;
      bundle_qty:=prize.quantity;
      bundle_cost:=greatest(bundle_cost,cost);
      if prize.kind='cash' then bundle_cash:=greatest(bundle_cash,prize.value); end if;
    end if;
  end loop;
  if regular_qty<greatest(campaign.spins_per_member,guarantee-1) or (guarantee>0 and specials=0)
      or (bundle_role='choice' and specials<2) then
    raise exception 'تحققي من كميات الدورات والضمان ومن وجود هديتين للاختيار على الأقل';
  end if;
  if schedule is not null and (regular_qty<need_regular or grand_qty<need_grand or bundle_qty<need_choice
       or (need_grand=0 and grand_qty>0) or (need_choice=0 and bundle_qty>0)) then
    raise exception 'راجعي الكميات لتغطية مسار واحد كامل لكل فئة مستخدمة في الجدول';
  end if;
  if regular_cash+grand_cash+bundle_qty*bundle_cash<>cash_ceiling then
    raise exception 'الميزانية المالية يجب أن تطابق إجمالي الجوائز النقدية';
  end if;
  if b is not null then
    if regular_cost+grand_cost+bundle_qty*bundle_cost+overhead>budget then raise exception 'الميزانية لا تغطي الدورات والجوائز والمصاريف'; end if;
    update naturecare_private.reward_wheel_campaigns set
      bloom=b||jsonb_build_object('special_role',case when schedule is null then bundle_role end),
      budget_total=regular_cost+grand_cost+bundle_qty*bundle_cost+overhead where id=campaign.id;
  end if;
  return campaign.id;
end $$;

-- A scheduled end stops counting deliveries. The grace interval still accepts the retained
-- in-window deliveries and their settlements. A new campaign cannot evict unused rights early.
create or replace function public.admin_reward_wheel_set_state(p_campaign uuid,p_state text) returns void
language plpgsql security definer set search_path='' as $$
declare c naturecare_private.reward_wheel_campaigns;
begin
  perform naturecare_private.reward_wheel_owner();
  if p_state is null or p_state not in ('active','closed') then raise exception 'حالة الحملة غير معروفة'; end if;
  perform pg_advisory_xact_lock(hashtextextended('reward-wheel:state',0));
  select * into c from naturecare_private.reward_wheel_campaigns where id=p_campaign for update;
  if not found then raise exception 'حملة قرص الجوائز غير موجودة'; end if;
  if c.state=p_state then return; end if;
  if p_state='closed' then
    if c.bloom is not null and (c.reserved_spins>0 or c.special_held>0 or c.choice_held>0) and clock_timestamp()<c.expires_at then
      raise exception 'توجد دورات محفوظة، انتظري انتهاء مهلة التدوير';
    end if;
    update naturecare_private.reward_wheel_campaigns set state='closed',closed_at=clock_timestamp() where id=c.id;
    return;
  end if;
  if c.state<>'draft' or c.ends_at<=clock_timestamp() then raise exception 'تُفعّل فقط المسودات التي لم تنتهِ مدتها'; end if;
  if c.cash_budget>0 and not coalesce(public.owner_has_strong_session(),false) then
    raise sqlstate 'PT403' using message='يلزم التحقق الثنائي لمالك النظام لتفعيل جوائز مالية', detail='OWNER_MFA_REQUIRED';
  end if;
  if c.condition='goal' and not exists(select 1 from public.marketer_sales_goals g where g.id=c.goal_id
      and g.active and g.starts_at>=c.starts_at and g.ends_at<=c.ends_at) then
    raise exception 'الهدف غير مفعّل في مدة الحملة';
  end if;
  update naturecare_private.reward_wheel_campaigns set state='closed',closed_at=clock_timestamp()
    where state='active' and expires_at<=clock_timestamp();
  if exists(select 1 from naturecare_private.reward_wheel_campaigns where state='active') then
    raise exception 'هناك حملة نشطة أو مهلة تدوير لم تنتهِ';
  end if;
  update naturecare_private.reward_wheel_campaigns set state='active',activated_at=clock_timestamp() where id=c.id;
end $$;

create or replace function public.admin_reward_wheels() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare output jsonb;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'غير مسموح' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'starts_at',c.starts_at,'ends_at',c.ends_at,
    'eligible_from',c.eligible_from,'condition',c.condition,'threshold',c.threshold,'product_id',c.product_id,'goal_id',c.goal_id,
    'spins_per_member',c.spins_per_member,'cash_budget',c.cash_budget,'state',c.state,'reserved_spins',c.reserved_spins,
    'choice_held',c.choice_held,'special_held',c.special_held,'regular_held',c.regular_held,'expires_at',c.expires_at,'bloom',c.bloom,'budget_total',c.budget_total,'draws_count',s.draws_count,
    'pending_count',s.pending_count,'spent_total',case when c.bloom is not null then s.spent+
      case when c.activated_at is null then 0 else (c.bloom->>'overhead')::numeric end end,
    'prizes',(select jsonb_agg(jsonb_build_object('id',p.id,'kind',p.kind,'label',p.label,'value',p.value,
        'quantity',p.quantity,'remaining',p.remaining,'points_days',p.points_days,'terms',p.terms,
        'role',p.role,'unit_cost',p.unit_cost) order by p.position)
      from naturecare_private.reward_wheel_prizes p where p.campaign_id=c.id))
    order by (c.state='active') desc,c.created_at desc,c.id desc),'[]'::jsonb) into output
    from (select * from naturecare_private.reward_wheel_campaigns order by (state='active') desc,created_at desc,id desc limit 100) c
    cross join lateral (
      select count(*) draws_count, count(*) filter(where d.choice_pending) pending_count,
        coalesce(sum(p.unit_cost) filter(where not d.choice_pending),0) spent
      from naturecare_private.reward_wheel_draws d join naturecare_private.reward_wheel_prizes p on p.id=d.prize_id
      where d.campaign_id=c.id
    ) s;
  return output;
end $$;

-- The wheel's eligible sales are the same for projections, grants, reminders and the
-- orders locked at draw time. The source is the persisted order creation timestamp.
-- An order waiting for delivery or settlement at activation is never retroactively earned.
create function naturecare_private.wheel_sale_ids(c naturecare_private.reward_wheel_campaigns,member uuid)
returns table(order_id uuid) language sql stable set search_path='' as $$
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
$$;

create function naturecare_private.wheel_progress(c naturecare_private.reward_wheel_campaigns,member uuid)
returns numeric language plpgsql stable set search_path='' as $$
declare g public.marketer_sales_goals; amount numeric; personal bigint; previous bigint;
begin
  if c.activated_at is null or c.eligible_from>now() then return 0; end if;
  if c.condition<>'goal' then
    with paid as (
      select o.id, greatest(0,o.items_total-o.discount-o.wallet_refunded_total) net_sales,
        coalesce(sum(i.qty-i.wallet_returned_qty) filter(where i.product_id=c.product_id),0) units
      from naturecare_private.wheel_sale_ids(c,member) s
      join public.orders o on o.id=s.order_id
      join public.order_items i on i.order_id=o.id and i.qty>i.wallet_returned_qty and i.unit_price>0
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
  with eligible as (
    select o.id,o.membership_id,o.customer_phone,o.delivered_at,i.product_id,
      i.qty-i.wallet_returned_qty qty,cap.marketer_points
    from naturecare_private.wheel_sale_ids(c,member) s
    join public.orders o on o.id=s.order_id
    join public.order_items i on i.order_id=o.id
    join public.order_item_capital cap on cap.item_id=i.id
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
      select 1 from public.orders old where old.membership_id=member and old.status='delivered'
      and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g')
      and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8 and old.delivered_at<eligible.delivered_at))
    else count(distinct id) end,count(distinct id) filter(where membership_id=member)
    into amount,personal from eligible;
  if g.metric='team_orders' and personal<g.minimum_contribution then return 0; end if;
  if g.metric='improvement' then
    select count(*) into previous from public.orders where membership_id=member and status='delivered'
      and delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and delivered_at<g.starts_at;
    amount:=greatest(0,amount-previous);
  end if;
  return case when amount>=g.target then 1 else 0 end;
end $$;

create function naturecare_private.wheel_earned(c naturecare_private.reward_wheel_campaigns,progress numeric)
returns integer language sql immutable set search_path='' as $$
  select case when progress is null or progress<c.threshold then 0
    when c.bloom is null then c.spins_per_member
    else least((c.bloom->>'max_spins')::int, floor(progress/c.threshold))::int end
$$;

-- Capacity includes the already protected path to the milestone. Merely inspecting the Plus
-- summary never takes it. On first open protect one guaranteed win and the regular turns leading
-- to it, without granting those turns until earned. No post-milestone spin can use these holds.
create function naturecare_private.wheel_capacity(c naturecare_private.reward_wheel_campaigns,granted int)
returns integer language plpgsql stable set search_path='' as $$
declare ordinary int; special int; milestone int:=coalesce((c.bloom->>'guarantee_at')::int,0);
begin
  -- Reserve each feasible outcome, never the expected payout. A 100% special
  -- row protects the path through it on first qualification. Other rows are
  -- reserved as earned, in order. Never redistribute a depleted category.
  if c.bloom ? 'turn_odds' then
    return (
      with stock as (
        select coalesce(sum(remaining) filter(where role='regular'),0)-c.regular_held as normal,
          coalesce(max(remaining) filter(where role='grand'),0)-c.special_held as grand,
          coalesce(min(remaining) filter(where role='choice'),0)-c.choice_held as choice
        from naturecare_private.reward_wheel_prizes where campaign_id=c.id
      ), future as (
        select i, (p->>'grand')::numeric as g, (p->>'choice')::numeric as h
        from jsonb_array_elements(c.bloom->'turn_odds') with ordinality t(p,i)
        where i>case when granted=0 then 0 else greatest(granted,(c.bloom->>'protect_through')::int) end
      ), needs as (
        select i,count(*) filter(where g+h<100) over w as n,count(*) filter(where g>0) over w as a,
          count(*) filter(where h>0) over w as b from future window w as (order by i)
      ), cap as (
        select coalesce(min(i)-1,(c.bloom->>'max_spins')::int)::int as last_turn
        from needs cross join stock where n>normal or a>grand or b>choice
      )
      select case when last_turn<(c.bloom->>'protect_through')::int then 0 else last_turn end from cap
    );
  end if;
  select coalesce(sum(remaining) filter(where role='regular'),0)-c.regular_held,
         coalesce(min(remaining) filter(where role<>'regular'),0)-c.special_held
    into ordinary,special from naturecare_private.reward_wheel_prizes where campaign_id=c.id;
  if c.bloom is null then
    return case when granted>0 or ordinary>=c.spins_per_member then c.spins_per_member else 0 end;
  end if;
  if milestone>0 and granted=0 then
    if special<1 or ordinary<milestone-1 then return 0; end if;
    ordinary:=ordinary-(milestone-1);
  end if;
  return least((c.bloom->>'max_spins')::int,greatest(granted,milestone)+ordinary);
end $$;

create or replace function naturecare_private.reward_wheel_reserve(
  p_campaign naturecare_private.reward_wheel_campaigns,p_member uuid,p_progress numeric
) returns integer language plpgsql volatile set search_path='' as $$
declare g naturecare_private.reward_wheel_grants;
  acquired int; current_grant int; ordinary int; special int; choices int:=0;
  milestone int:=coalesce((p_campaign.bloom->>'guarantee_at')::int,0);
begin
  select * into g from naturecare_private.reward_wheel_grants
    where campaign_id=p_campaign.id and member_id=p_member;
  current_grant:=coalesce(g.granted,0);
  acquired:=least(naturecare_private.wheel_earned(p_campaign,p_progress),
                  naturecare_private.wheel_capacity(p_campaign,current_grant));
  if acquired>current_grant then
    if p_campaign.bloom ? 'turn_odds' then
      milestone:=(p_campaign.bloom->>'protect_through')::int;
      select count(*) filter(where rows_to_hold.g+h<100),count(*) filter(where rows_to_hold.g>0),count(*) filter(where h>0)
        into ordinary,special,choices
      from (select (p->>'grand')::numeric g,(p->>'choice')::numeric h
        from jsonb_array_elements(p_campaign.bloom->'turn_odds') with ordinality t(p,i)
        where i>case when current_grant=0 then 0 else greatest(current_grant,milestone) end
          and i<=greatest(acquired,milestone)) rows_to_hold;
    else
      special:=case when milestone>0 and current_grant=0 then 1 else 0 end;
      ordinary:=greatest(acquired,milestone)-greatest(current_grant,milestone)+special*(milestone-1);
    end if;
    insert into naturecare_private.reward_wheel_grants(campaign_id,member_id,granted)
      values(p_campaign.id,p_member,acquired)
      on conflict(campaign_id,member_id) do update set granted=excluded.granted;
    update naturecare_private.reward_wheel_campaigns set reserved_spins=reserved_spins+(acquired-current_grant),
      regular_held=regular_held+ordinary, special_held=special_held+special,choice_held=choice_held+choices where id=p_campaign.id;
  end if;
  -- A return suspends the newest unspent turns. Reattaining a threshold reactivates the same
  -- ordinal instead of giving a second grant or clawing back an already delivered prize.
  return greatest(0,acquired-coalesce(g.used,0));
end $$;

-- Integer weights provide a single source of truth for the rendered arc and server lottery.
-- With a 5% early chance, each regular unit weighs 95 and the special sector weighs 5 * total.
-- At most 12 * 1,000,000 * 100 units, within reward_wheel_unit's 32-bit input range.
create function naturecare_private.wheel_segments(c naturecare_private.reward_wheel_campaigns,turn_no int)
returns jsonb language sql stable set search_path='' as $$
  with pool as (
    select p.*,row_number() over(partition by role order by position) as option_no
    from naturecare_private.reward_wheel_prizes p where campaign_id=c.id
  ), units as (
    select coalesce(sum(remaining) filter(where role='regular'),0) as normal,
      coalesce(min(remaining) filter(where role<>'regular'),0) as special from pool
  ), odds as (
    select normal,
      ((c.bloom->'turn_odds'->(turn_no-1)->>'grand')::numeric*100)::int as g,
      ((c.bloom->'turn_odds'->(turn_no-1)->>'choice')::numeric*100)::int as h,
      case
      when turn_no=(c.bloom->>'guarantee_at')::int then 100
      when turn_no>=(c.bloom->>'early_from')::int and turn_no<(c.bloom->>'guarantee_at')::int
        and special>c.special_held then (c.bloom->>'early_percent')::int
      else 0 end as pct
    from units
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'kind',p.kind,'role',p.role,'remaining',p.remaining,
    'label',case when p.role='choice' then 'اختاري هديتكِ' else p.label end,
    'value',case when p.role='choice' then 0 else p.value end,
    'terms',case when p.role='choice' then '{}'::jsonb else p.terms end,
    'weight',case when c.bloom ? 'turn_odds' then
        case when p.remaining=0 then 0 when odds.g is null then 0
          when p.role='regular' then p.remaining::bigint*(10000-odds.g-odds.h)
          when p.role='grand' then greatest(1,odds.normal)*odds.g
          else greatest(1,odds.normal)*odds.h end
                  when p.role='regular' then p.remaining*(100-odds.pct)
                  when p.remaining>0 then greatest(1,odds.normal)*odds.pct else 0 end
  ) order by p.position),'[]'::jsonb)
  from pool p cross join odds where p.role<>'choice' or option_no=1
$$;

create or replace function naturecare_private.reward_wheel_draw_json(p naturecare_private.reward_wheel_draws)
returns jsonb language sql stable set search_path='' as $$
  select naturecare_private.reward_wheel_draw_json_before_vouchers(p)||jsonb_build_object(
    'role',(select role from naturecare_private.reward_wheel_prizes where id=p.prize_id),
    'choice_pending',p.choice_pending,'ordinal',p.ordinal,
    'voucher',(select naturecare_private.reward_voucher_json(v) from naturecare_private.reward_vouchers v where v.id=p.id))
$$;

create or replace function naturecare_private.reward_wheel_view(
  p_campaign naturecare_private.reward_wheel_campaigns,p_member uuid,p_progress numeric,p_spins integer
) returns jsonb language plpgsql volatile set search_path='' as $$
declare g naturecare_private.reward_wheel_grants; pending uuid; choices jsonb; history jsonb;
  granted int; turns int; capacity int; live boolean;
begin
  select * into g from naturecare_private.reward_wheel_grants where campaign_id=p_campaign.id and member_id=p_member;
  granted:=coalesce(g.granted,0);
  turns:=coalesce(g.used,0);
  live:=p_campaign.state='active' and clock_timestamp()>=p_campaign.eligible_from and clock_timestamp()<p_campaign.expires_at;
  capacity:=naturecare_private.wheel_capacity(p_campaign,granted);
  select d.id into pending from naturecare_private.reward_wheel_draws d
    where d.member_id=p_member and d.campaign_id=p_campaign.id and d.choice_pending;
  if pending is not null then
    select jsonb_build_object('draw_id',pending,'options',jsonb_agg(jsonb_build_object(
      'id',p.id,'kind',p.kind,'label',p.label,'value',p.value,'terms',p.terms,'points_days',p.points_days)
      order by p.position)) into choices
    from naturecare_private.reward_wheel_prizes p where p.campaign_id=p_campaign.id and p.role='choice';
  end if;
  if pending is not null or not live then p_spins:=0; end if;
  select coalesce(jsonb_agg(naturecare_private.reward_wheel_draw_json(d) order by d.ordinal desc),'[]'::jsonb)
    into history from naturecare_private.reward_wheel_draws d
    where d.campaign_id=p_campaign.id and d.member_id=p_member;
  return jsonb_build_object(
    'campaign',p_campaign.id,'title',p_campaign.title,'starts_at',p_campaign.starts_at,
    'ends_at',p_campaign.ends_at,'expires_at',p_campaign.expires_at,'eligible_from',p_campaign.eligible_from,
    'share_first_name',naturecare_private.wheel_name_visible(p_member),
    'bloom',p_campaign.bloom-'budget'-'overhead','condition',p_campaign.condition,'threshold',p_campaign.threshold,
    'progress',p_progress,'spins',p_spins,'granted',granted,'used',turns,'pending_choice',choices,
    'sold_out',capacity<=granted and granted<coalesce((p_campaign.bloom->>'max_spins')::int,p_campaign.spins_per_member),
    'guarantee_reserved',live and granted>0 and turns<coalesce((p_campaign.bloom->>'guarantee_at')::int,0),
    'target_label',case p_campaign.condition
      when 'product' then (select p.name from public.products p where p.id=p_campaign.product_id)
      when 'goal' then (select goal.title from public.marketer_sales_goals goal where goal.id=p_campaign.goal_id) end,
    'next_request',case when p_spins>0 and granted>turns then g.next_request end,
    'prizes',naturecare_private.wheel_segments(p_campaign,turns+1),'history',history,'last_draw',history->0);
end $$;

create function naturecare_private.wheel_status(reserve_turns boolean) returns jsonb
language plpgsql volatile set search_path='' as $$
declare member uuid:=naturecare_private.reward_wheel_staff(); c naturecare_private.reward_wheel_campaigns;
  progress numeric; spins int; last_draw jsonb; pending_campaign uuid; g naturecare_private.reward_wheel_grants;
begin
  -- A pending choice has already spent a turn and a bundle. It survives the draw deadline,
  -- and gets priority over a later campaign until its owner has chosen exactly one option.
  select d.campaign_id into pending_campaign from naturecare_private.reward_wheel_draws d
    where d.member_id=member and d.choice_pending;
  if reserve_turns then
    select * into c from naturecare_private.reward_wheel_campaigns
      where id=pending_campaign or (pending_campaign is null and state='active'
        and eligible_from<=clock_timestamp() and clock_timestamp()<expires_at) for update;
  else
    -- Concurrent Plus readers can share a coherent snapshot without acquiring a reservation.
    select * into c from naturecare_private.reward_wheel_campaigns
      where id=pending_campaign or (pending_campaign is null and state='active'
        and eligible_from<=clock_timestamp() and clock_timestamp()<expires_at) for share;
  end if;
  if c.id is not null then
    progress:=coalesce(naturecare_private.wheel_progress(c,member),0);
    if pending_campaign is not null then
      return naturecare_private.reward_wheel_view(c,member,progress,0);
    end if;
    if clock_timestamp()<c.expires_at then
      if reserve_turns then
        spins:=naturecare_private.reward_wheel_reserve(c,member,progress);
        -- The hold counters changed. Never display pre-hold capacity as post-hold odds.
        select * into strict c from naturecare_private.reward_wheel_campaigns where id=c.id;
      else
        select * into g from naturecare_private.reward_wheel_grants where member_id=member and campaign_id=c.id;
        spins:=greatest(0,least(naturecare_private.wheel_earned(c,progress),
          naturecare_private.wheel_capacity(c,coalesce(g.granted,0)))-coalesce(g.used,0));
      end if;
      return naturecare_private.reward_wheel_view(c,member,progress,spins);
    end if;
  end if;
  select naturecare_private.reward_wheel_draw_json(d) into last_draw from naturecare_private.reward_wheel_draws d
    where d.member_id=member order by d.created_at desc,d.id desc limit 1;
  return jsonb_build_object('campaign',null,'share_first_name',naturecare_private.wheel_name_visible(member),'spins',0,'prizes','[]'::jsonb,'next_request',null,'last_draw',last_draw);
end $$;

create or replace function public.marketer_reward_wheel() returns jsonb
language sql volatile security definer set search_path='' as $$
  select naturecare_private.wheel_status(true)
$$;
create function public.marketer_wheel_summary() returns jsonb
language sql volatile security definer set search_path='' as $$
  select naturecare_private.wheel_status(false)
$$;

create or replace function public.marketer_spin_reward_wheel(p_campaign uuid,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.reward_wheel_staff();
  c naturecare_private.reward_wheel_campaigns; g naturecare_private.reward_wheel_grants;
  prize naturecare_private.reward_wheel_prizes; draw naturecare_private.reward_wheel_draws;
  progress numeric; spins integer; total integer; unit integer; ordinal_no integer;
  segments jsonb; prize_key uuid; guaranteed int; row_odds jsonb; g_bp int; h_bp int; lane text; pending boolean; receipt jsonb;
begin
  if p_campaign is null or p_request is null then raise exception 'معرّف الحملة ومحاولة التدوير مطلوبان'; end if;
  select * into c from naturecare_private.reward_wheel_campaigns where id=p_campaign for update;
  select * into draw from naturecare_private.reward_wheel_draws where member_id=member and request_id=p_request;
  if draw.id is not null and draw.campaign_id<>p_campaign then
    raise exception 'معرّف المحاولة مسجل لحملة أخرى' using errcode='22023';
  end if;
  if (c.id is null or c.state<>'active' or c.eligible_from is null or clock_timestamp()<c.eligible_from or clock_timestamp()>=c.expires_at)
     and not coalesce(draw.choice_pending,false) then
    receipt:=naturecare_private.reward_wheel_draw_json(draw);
    return jsonb_build_object('campaign',null,'share_first_name',naturecare_private.wheel_name_visible(member),'spins',0,'prizes','[]'::jsonb,'next_request',null,
      'last_draw',receipt,'draw',receipt,'draw_prizes',draw.draw_prizes,
      'message',case when draw.id is null then 'حملة قرص الجوائز غير نشطة حالياً.' end);
  end if;
  select * into g from naturecare_private.reward_wheel_grants where campaign_id=c.id and member_id=member;
  if draw.id is null and g.used<g.granted and p_request=g.next_request then
    -- Returns take the order lock before adjusting lines. Include contributing team
    -- members, lock deterministically, and then recalculate from the retained sale lines.
    perform o.id from naturecare_private.wheel_sale_ids(c,member) s
      join public.orders o on o.id=s.order_id order by o.id for share of o;
  end if;
  progress:=coalesce(naturecare_private.wheel_progress(c,member),0);
  spins:=greatest(0,least(g.granted,naturecare_private.wheel_earned(c,progress))-g.used);
  if draw.id is not null then
    return naturecare_private.reward_wheel_view(c,member,progress,spins)
      ||jsonb_build_object('draw',naturecare_private.reward_wheel_draw_json(draw),'draw_prizes',draw.draw_prizes);
  end if;
  if clock_timestamp()>=c.expires_at then
    return jsonb_build_object('campaign',null,'share_first_name',naturecare_private.wheel_name_visible(member),'spins',0,'prizes','[]'::jsonb,'next_request',null,'last_draw',null,'draw',null,
      'message','انتهت مهلة التدوير.');
  end if;
  if exists(select 1 from naturecare_private.reward_wheel_draws d where d.member_id=member and d.choice_pending) then
    return naturecare_private.wheel_status(false)||jsonb_build_object('draw',null,'message','اختاري هديتكِ أولاً.');
  end if;
  if spins=0 or p_request is distinct from g.next_request then
    return naturecare_private.reward_wheel_view(c,member,progress,spins)||jsonb_build_object('draw',null,
      'message',case when spins>0 then 'تغيّرت فرصة التدوير. راجعي الفرص المتاحة وحاولي مجدداً.'
        when progress<c.threshold then 'لم يكتمل شرط التدوير.' else 'لا توجد دورات متاحة حالياً.' end);
  end if;
  ordinal_no:=g.used+1;
  guaranteed:=case when ordinal_no=(c.bloom->>'guarantee_at')::int then 1 else 0 end;
  segments:=naturecare_private.wheel_segments(c,ordinal_no);
  row_odds:=c.bloom->'turn_odds'->(ordinal_no-1);
  if row_odds is not null then
    -- Split the draw into category then item. Multiplying 12M units by
    -- 10,000 would overflow the original 32-bit rejection sampler.
    g_bp:=((row_odds->>'grand')::numeric*100)::int;
    h_bp:=((row_odds->>'choice')::numeric*100)::int;
    unit:=naturecare_private.reward_wheel_unit(10000);
    lane:=case when unit<=g_bp then 'grand' when unit<=g_bp+h_bp then 'choice' else 'regular' end;
    select sum((s->>'remaining')::int) into total from jsonb_array_elements(segments) s where s->>'role'=lane;
  else
    select sum((s->>'weight')::int) into total from jsonb_array_elements(segments) s;
  end if;
  unit:=naturecare_private.reward_wheel_unit(total);
  select (s->>'id')::uuid into strict prize_key from (
    select s,i,sum((s->>(case when lane is null then 'weight' else 'remaining' end))::int) over(order by i) as boundary
    from jsonb_array_elements(segments) with ordinality x(s,i) where lane is null or s->>'role'=lane
  ) ranked where boundary>=unit order by i limit 1;
  select * into strict prize from naturecare_private.reward_wheel_prizes where id=prize_key and campaign_id=c.id;
  pending:=prize.role='choice';
  update naturecare_private.reward_wheel_grants set used=ordinal_no,next_request=pg_catalog.gen_random_uuid()
    where campaign_id=c.id and member_id=member;
  -- An early special spends surplus special stock and releases its regular hold. It never
  -- consumes the guaranteed milestone, including the winner's own future entitlement.
  update naturecare_private.reward_wheel_campaigns set reserved_spins=reserved_spins-1,
    regular_held=regular_held-case when lane is null then 1-guaranteed else (g_bp+h_bp<10000)::int end,
    special_held=special_held-case when lane is null then guaranteed else (g_bp>0)::int end,
    choice_held=choice_held-case when lane is null then 0 else (h_bp>0)::int end
    where id=c.id returning * into c;
  -- One choice ticket covers every option. Decrement the entire bundle now so that whichever
  -- option is later chosen can never be won or promised again in the meantime.
  update naturecare_private.reward_wheel_prizes set remaining=remaining-1
    where campaign_id=c.id and (id=prize_key or (pending and role='choice'));
  insert into naturecare_private.reward_wheel_draws(campaign_id,member_id,request_id,ordinal,prize_id,kind,label,value,
      choice_pending,draw_prizes)
    values(c.id,member,p_request,ordinal_no,prize.id,prize.kind,
      case when pending then 'اختاري هديتكِ' else prize.label end,case when pending then 0 else prize.value end,
      pending,segments) returning * into draw;
  if not pending then
    perform naturecare_private.reward_wheel_fulfill(member,draw.id,prize.kind,prize.value,prize.points_days);
  end if;
  return naturecare_private.reward_wheel_view(c,member,progress,spins-1)
    ||jsonb_build_object('draw',naturecare_private.reward_wheel_draw_json(draw),'draw_prizes',segments);
end $$;

-- Choices are already-paid-for rights, independent of the draw deadline. The same draw ID
-- reaches the existing points, cash, product or voucher fulfillment exactly once.
create function public.marketer_wheel_choose(p_draw uuid,p_prize uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.reward_wheel_staff(); c naturecare_private.reward_wheel_campaigns;
  d naturecare_private.reward_wheel_draws; prize naturecare_private.reward_wheel_prizes;
  g naturecare_private.reward_wheel_grants; progress numeric; spins int;
begin
  select * into c from naturecare_private.reward_wheel_campaigns where id=(
    select campaign_id from naturecare_private.reward_wheel_draws where id=p_draw and member_id=member) for update;
  if not found then raise exception 'الاختيار غير متاح لهذا الحساب' using errcode='42501'; end if;
  select * into strict d from naturecare_private.reward_wheel_draws where id=p_draw and member_id=member for update;
  select * into prize from naturecare_private.reward_wheel_prizes
    where id=p_prize and campaign_id=c.id and role='choice';
  if not found or not exists(select 1 from naturecare_private.reward_wheel_prizes where id=d.prize_id and role='choice') then
    raise exception 'هذه الهدية ليست ضمن خيارات الدورة';
  end if;
  if d.choice_pending then
    update naturecare_private.reward_wheel_draws set choice_pending=false,prize_id=prize.id,kind=prize.kind,
      label=prize.label,value=prize.value where id=p_draw returning * into d;
    perform naturecare_private.reward_wheel_fulfill(member,d.id,prize.kind,prize.value,prize.points_days);
  elsif d.prize_id<>p_prize then
    raise exception 'تم اختيار هدية أخرى لهذه الدورة';
  end if;
  select * into strict g from naturecare_private.reward_wheel_grants where campaign_id=c.id and member_id=member;
  progress:=naturecare_private.wheel_progress(c,member);
  spins:=greatest(0,least(g.granted,naturecare_private.wheel_earned(c,progress))-g.used);
  return naturecare_private.reward_wheel_view(c,member,progress,spins)
    ||jsonb_build_object('draw',naturecare_private.reward_wheel_draw_json(d),'draw_prizes',d.draw_prizes);
end $$;

revoke all on function naturecare_private.wheel_deadline(),
  naturecare_private.wheel_sale_ids(naturecare_private.reward_wheel_campaigns,uuid),
  naturecare_private.wheel_progress(naturecare_private.reward_wheel_campaigns,uuid),
  naturecare_private.wheel_earned(naturecare_private.reward_wheel_campaigns,numeric),
  naturecare_private.wheel_capacity(naturecare_private.reward_wheel_campaigns,integer),
  naturecare_private.wheel_segments(naturecare_private.reward_wheel_campaigns,integer),
  naturecare_private.wheel_status(boolean)
  from public,anon,authenticated,service_role;
revoke all on function public.marketer_wheel_summary(),public.marketer_wheel_choose(uuid,uuid)
  from public,anon,service_role;
grant execute on function public.marketer_wheel_summary(),public.marketer_wheel_choose(uuid,uuid)
  to authenticated;
commit;
