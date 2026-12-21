-- Phase one is an isolated lab. No money, points, production entitlements or orders.
-- Only the authenticated server supplies scope, fingerprint, limits and current review.
-- A task holds units once. Internal calls (including clarifications) have their own
-- operation ids and cost holds with zero user units. Costs are integer micro-units.
begin;

create table naturecare_private.nature_ai_operations (
  environment text not null check (environment = 'lab'),
  account_id text not null,
  operation_id text not null,
  scope jsonb not null,
  fingerprint text not null,
  skill text not null,
  version text not null,
  plan text not null check (plan in ('zahra','warda')),
  kind text not null check (kind in ('text','image','audio','admin')),
  provider text not null,
  reserved_at timestamptz not null,
  expires_at timestamptz not null,
  budget_day date not null,
  cycle date not null,
  allowance bigint not null check (allowance >= 0),
  units bigint not null check (units >= 0),
  max_cost bigint not null check (max_cost >= 0),
  actual_cost bigint check (actual_cost between 0 and max_cost),
  state text not null check (state in ('reserved','dispatched','unknown','succeeded','released','expired')),
  finished_at timestamptz,
  receipt_id uuid unique,
  result_code text,
  review jsonb,
  review_state text check (review_state in ('ready','changed','transferred','cancelled')),
  reviewed_at timestamptz,
  primary key (environment,account_id,operation_id),
  check ((state in ('succeeded','released','expired')) =
         (receipt_id is not null and actual_cost is not null and finished_at is not null))
);
alter table naturecare_private.nature_ai_operations enable row level security;
revoke all on naturecare_private.nature_ai_operations from public, anon, authenticated, service_role;
create index nature_ai_cycle on naturecare_private.nature_ai_operations(environment, account_id, plan, cycle);
create index nature_ai_recent on naturecare_private.nature_ai_operations(environment, account_id, reserved_at desc);
create index nature_ai_budget on naturecare_private.nature_ai_operations(environment, budget_day);
create index nature_ai_pending on naturecare_private.nature_ai_operations(environment, expires_at)
  where state in ('reserved','dispatched','unknown');
create unique index nature_ai_single_transfer on naturecare_private.nature_ai_operations
  (environment,account_id,(review->>'draftId'),(review->>'draftVersion'),(review->>'action'))
  where review_state='transferred';

-- Updating the budget row serializes the check-and-hold transaction across accounts.
-- A stale snapshot at repeatable read gets a serialization failure instead of overspending.
create table naturecare_private.nature_ai_experiment (
  environment text primary key check (environment='lab'),
  committed bigint not null check (committed >= 0)
);
alter table naturecare_private.nature_ai_experiment enable row level security;
revoke all on naturecare_private.nature_ai_experiment from public, anon, authenticated, service_role;

create function public.nature_ai_ledger(
  p_action text, p_scope jsonb, p_operation_id text, p_data jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  env text := p_scope->>'environment';
  actor text := p_scope->>'accountId';
  limits jsonb := p_data->'limits';
  tier text := p_data->>'plan';
  preview jsonb := p_data->'review';
  task naturecare_private.nature_ai_operations%rowtype;
  stamp timestamptz;
  today date;
  month_start date;
  period_start date;
  quota bigint;
  remaining bigint;
  units_required bigint;
  cost bigint;
  committed_cost bigint;
  released_cost bigint;
  actual bigint;
  ttl integer;
  replay boolean := false;
  usage_row record;
  budget record;
  alert_level int := 0;
  key_name text;
  invalid constant jsonb := '{"ok":false,"code":"invalid"}';
  missing constant jsonb := '{"ok":false,"code":"not_found"}';
begin
  if coalesce(p_action,'') not in ('reserve','dispatch','settle','release','status','balance','history','confirm','cancel')
     or env is distinct from 'lab' or jsonb_typeof(p_data) is distinct from 'object'
     or coalesce(p_scope->>'role','') not in ('marketer','supervisor','owner','admin')
     or coalesce(p_scope->>'mode','') not in ('personal','team','admin')
     or p_scope - array['accountId','environment','role','teamId','storeId','mode'] <> '{}'
     or (p_action not in ('balance','history') and coalesce(p_operation_id,'') !~ '^[A-Za-z0-9_.:-]{1,128}$')
  then return invalid; end if;
  foreach key_name in array array['accountId','teamId','storeId'] loop
    if coalesce(p_scope->>key_name,'') !~ '^[A-Za-z0-9_.:-]{1,128}$' then return invalid; end if;
  end loop;

  -- A lost reply is not evidence of failure. A never-dispatched hold expires;
  -- a dispatched call keeps its full hold and concurrency slot until reconciled.
  insert into naturecare_private.nature_ai_experiment as e(environment,committed)
    values(env,0) on conflict(environment) do update set committed=e.committed
    returning committed into committed_cost;
  stamp := clock_timestamp();
  today := (stamp at time zone 'Asia/Damascus')::date;
  month_start := date_trunc('month',today::timestamp)::date;
  with expired as (
    update naturecare_private.nature_ai_operations set state='expired',finished_at=stamp,
      actual_cost=0,receipt_id=gen_random_uuid()
    where environment=env and state='reserved' and expires_at<=stamp returning max_cost
  ) select coalesce(sum(max_cost),0) into released_cost from expired;
  if released_cost>0 then
    update naturecare_private.nature_ai_experiment set committed=committed-released_cost
      where environment=env returning committed into committed_cost;
  end if;
  update naturecare_private.nature_ai_operations set state='unknown'
    where environment=env and state='dispatched' and expires_at<=stamp;

  if p_action='history' then
    -- Balance is shared across scopes, the detailed activity stream is not.
    return jsonb_build_object('ok',true,'items',(
      select coalesce(jsonb_agg(jsonb_build_object('operationId',op.operation_id,
        'skill',op.skill,'state',op.state,'startedAt',op.reserved_at,'finishedAt',op.finished_at,
        'units',op.units,'plan',op.plan,'receiptId',op.receipt_id) order by op.reserved_at desc), '[]')
      from (select * from naturecare_private.nature_ai_operations
        where environment=env and account_id=actor and scope=p_scope
        order by reserved_at desc limit 20) op
    ));
  elsif p_action='balance' then
    if coalesce(tier,'') not in ('zahra','warda')
       or coalesce(limits->>'units','') !~ '^[0-9]{1,15}$' then return invalid; end if;
    quota := (limits->>'units')::bigint;
    period_start := case when tier='zahra' then today else month_start end;
  else
    select * into task from naturecare_private.nature_ai_operations
      where environment=env and account_id=actor and operation_id=p_operation_id;
    if found then
      if task.scope <> p_scope then return missing; end if;
      tier := task.plan;
      quota := task.allowance;
      period_start := task.cycle;
    elsif p_action <> 'reserve' then
      return missing;
    end if;
  end if;

  if p_action='reserve' then
    if task.operation_id is not null then
      if (task.fingerprint,task.skill,task.version,task.plan,task.kind,task.provider,
          task.units::text,task.max_cost::text,task.review)
         is distinct from
         (p_data->>'fingerprint',p_data->>'skill',p_data->>'version',p_data->>'plan',
          p_data->>'kind',p_data->>'provider',p_data->>'units',p_data->>'maxCost',preview)
      then return '{"ok":false,"code":"conflict"}'; end if;
      replay := true;
    else
      if coalesce(tier,'') not in ('zahra','warda')
        or coalesce(p_data->>'kind','') not in ('text','audio','image','admin')
        or coalesce(p_data->>'fingerprint','') !~ '^[a-f0-9]{64}$'
        or coalesce(p_data->>'units','') !~ '^[0-9]{1,15}$'
        or coalesce(p_data->>'maxCost','') !~ '^[0-9]{1,15}$'
        or coalesce(p_data->>'ttlSeconds','') !~ '^[0-9]{1,4}$'
        or jsonb_typeof(limits) is distinct from 'object'
      then return invalid; end if;
      foreach key_name in array array['skill','version','provider'] loop
        if coalesce(p_data->>key_name,'') !~ '^[A-Za-z0-9_.:-]{1,96}$' then return invalid; end if;
      end loop;
      if preview is not null then
        if jsonb_typeof(preview)<>'object'
          or preview - array['draftId','draftVersion','quoteVersion','destination','action'] <> '{}'
        then return invalid; end if;
        foreach key_name in array array['draftId','draftVersion','quoteVersion','destination','action'] loop
          if coalesce(preview->>key_name,'') !~ '^[A-Za-z0-9_.:-]{1,128}$' then return invalid; end if;
        end loop;
      end if;
      -- No implicit grants. Configured allocations can only tighten the parent ceilings.
      if not (limits ?& array['units','accountDaily','accountMonthly','companyDaily','companyMonthly',
                                'kindDaily','accountConcurrent','companyConcurrent','experiment'])
         or exists(select from jsonb_each_text(limits) where coalesce(value,'') !~ '^[0-9]{1,15}$')
      then return invalid; end if;
      quota := (limits->>'units')::bigint;
      period_start := case when tier='zahra' then today else month_start end;
      units_required := (p_data->>'units')::bigint;
      cost := (p_data->>'maxCost')::bigint;
      ttl := (p_data->>'ttlSeconds')::int;
      if ttl not between 1 and 900 then return invalid; end if;
    end if;
  end if;

  select quota-coalesce(sum(units),0) into remaining
    from naturecare_private.nature_ai_operations
    where environment=env and account_id=actor and plan=tier and cycle=period_start
      and state not in ('expired','released');
  if p_action='balance' then
    return jsonb_build_object('ok',true,'remaining',greatest(remaining,0),'allowance',quota,
      'renewsAt',(case when tier='zahra' then today+1 else (month_start+interval '1 month')::date end)
                    ::timestamp at time zone 'Asia/Damascus');
  end if;

  if p_action='reserve' and not replay then
    if remaining<units_required then return '{"ok":false,"code":"insufficient_units"}'; end if;
    if limits ? 'attemptsPerMinute' and (select count(*) from naturecare_private.nature_ai_operations
        where environment=env and account_id=actor and reserved_at>stamp-interval '1 minute')
        >= (limits->>'attemptsPerMinute')::bigint
    then return '{"ok":false,"code":"rate_limit"}'; end if;
    if (select count(*) from naturecare_private.nature_ai_operations
        where environment=env and state in ('reserved','dispatched','unknown')) >= (limits->>'companyConcurrent')::bigint
      or (select count(*) from naturecare_private.nature_ai_operations
        where environment=env and account_id=actor and state in ('reserved','dispatched','unknown')) >= (limits->>'accountConcurrent')::bigint
    then return '{"ok":false,"code":"concurrency_limit"}'; end if;

    -- Only scan this month's lab calls. The budget row carries the lifetime experiment cap.
    select sum(charge) as company_monthly, sum(charge) filter(where daily) as company_daily,
      sum(charge) filter(where own) as account_monthly, sum(charge) filter(where own and daily) as account_daily,
      sum(charge) filter(where media) as kind_monthly, sum(charge) filter(where media and daily) as kind_daily,
      sum(charge) filter(where capability) as skill_monthly, sum(charge) filter(where capability and daily) as skill_daily,
      sum(charge) filter(where vendor) as provider_monthly, sum(charge) filter(where vendor and daily) as provider_daily,
      sum(charge) filter(where same_tier) as plan_monthly, sum(charge) filter(where same_tier and daily) as plan_daily
      into usage_row
    from (
      select coalesce(actual_cost,max_cost) as charge, budget_day=today as daily,
        account_id=actor as own, kind=p_data->>'kind' as media, skill=p_data->>'skill' as capability,
        provider=p_data->>'provider' as vendor, plan=tier as same_tier
      from naturecare_private.nature_ai_operations
      where environment=env and budget_day>=month_start
    ) costs;
    for budget in select * from (values
      ('experiment',committed_cost),('companyDaily',usage_row.company_daily),('companyMonthly',usage_row.company_monthly),
      ('accountDaily',usage_row.account_daily),('accountMonthly',usage_row.account_monthly),
      ('kindDaily',usage_row.kind_daily),('kindMonthly',usage_row.kind_monthly),
      ('skillDaily',usage_row.skill_daily),('skillMonthly',usage_row.skill_monthly),
      ('providerDaily',usage_row.provider_daily),('providerMonthly',usage_row.provider_monthly),
      ('planDaily',usage_row.plan_daily),('planMonthly',usage_row.plan_monthly)
    ) as caps(dimension,consumed) where limits ? dimension loop
      if coalesce(budget.consumed,0)+cost > (limits->>budget.dimension)::bigint then
        return jsonb_build_object('ok',false,'code','budget_limit','dimension',budget.dimension);
      end if;
      if cost>0 then
        alert_level := greatest(alert_level,case
          when (coalesce(budget.consumed,0)+cost)*100 >= (limits->>budget.dimension)::bigint*100 then 100
          when (coalesce(budget.consumed,0)+cost)*100 >= (limits->>budget.dimension)::bigint*90 then 90
          when (coalesce(budget.consumed,0)+cost)*100 >= (limits->>budget.dimension)::bigint*70 then 70 else 0 end);
      end if;
    end loop;
    remaining := remaining-units_required;
    update naturecare_private.nature_ai_experiment set committed=committed+cost where environment=env;
    insert into naturecare_private.nature_ai_operations
      (environment,account_id,operation_id,scope,fingerprint,skill,version,plan,kind,provider,
       reserved_at,expires_at,budget_day,cycle,allowance,units,max_cost,state,review)
    values(env,actor,p_operation_id,p_scope,p_data->>'fingerprint',p_data->>'skill',p_data->>'version',
      tier,p_data->>'kind',p_data->>'provider',stamp,stamp+make_interval(secs=>ttl),today,
      period_start,quota,units_required,cost,'reserved',preview) returning * into task;

  elsif p_action='dispatch' then
    if task.state='reserved' then
      update naturecare_private.nature_ai_operations set state='dispatched'
        where environment=env and account_id=actor and operation_id=p_operation_id returning * into task;
    else replay := true; end if;

  elsif p_action in ('settle','release') then
    if task.receipt_id is not null then
      replay := true;
    else
      if coalesce(p_data->>'actualCost','') !~ '^[0-9]{1,15}$'
        or (p_data ? 'resultCode' and coalesce(p_data->>'resultCode','') !~ '^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$')
      then return invalid; end if;
      actual := (p_data->>'actualCost')::bigint;
      if actual>task.max_cost then return '{"ok":false,"code":"cost_exceeds_hold"}'; end if;
      if p_action='release' then remaining := remaining+task.units; end if;
      update naturecare_private.nature_ai_experiment set committed=committed-task.max_cost+actual where environment=env;
      update naturecare_private.nature_ai_operations set
        state=case when p_action='settle' then 'succeeded' else 'released' end,
        receipt_id=gen_random_uuid(),actual_cost=actual,finished_at=stamp,result_code=p_data->>'resultCode',
        review_state=case when p_action='settle' and review is not null then 'ready' end
        where environment=env and account_id=actor and operation_id=p_operation_id returning * into task;
    end if;

  elsif p_action in ('confirm','cancel') then
    if task.review_state is null then return '{"ok":false,"code":"not_ready"}'; end if;
    if task.review_state='ready' then
      if p_data->'review' is distinct from task.review then return '{"ok":false,"code":"invalid_approval"}'; end if;
      if p_action='confirm' and exists (
        select from naturecare_private.nature_ai_operations where environment=env and account_id=actor
          and review_state='transferred' and review->>'draftId'=task.review->>'draftId'
          and review->>'draftVersion'=task.review->>'draftVersion' and review->>'action'=task.review->>'action'
      ) then return '{"ok":false,"code":"already_transferred"}'; end if;
      update naturecare_private.nature_ai_operations set reviewed_at=stamp,
        review_state=case when p_action='cancel' then 'cancelled'
          when p_data->'current' is distinct from task.review then 'changed' else 'transferred' end
        where environment=env and account_id=actor and operation_id=p_operation_id returning * into task;
    else replay := true; end if;
    if task.review_state='changed' then return '{"ok":false,"code":"review_changed"}'; end if;
  end if;

  -- Internal costs are omitted. The server consumes budgetAlert, never the client.
  return jsonb_build_object('ok',true,'operationId',task.operation_id,'state',task.state,
    'replayed',replay,'receiptId',task.receipt_id,'resultCode',task.result_code,'reviewState',task.review_state,
    'remaining',greatest(remaining,0),'budgetAlert',alert_level);
end $$;
revoke all on function public.nature_ai_ledger(text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.nature_ai_ledger(text,jsonb,text,jsonb) to service_role;

commit;
