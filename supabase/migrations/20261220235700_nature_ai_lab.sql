-- Keep lab-only records outside the public business schema and its restore set.
-- No production switch. Only the dedicated Edge handler may operate this lab.
create table naturecare_private.nature_ai_lab (
  singleton boolean primary key default true check (singleton),
  revision bigint not null default 0,
  settings jsonb,
  fallback jsonb,
  facts jsonb not null default '{}',
  comparison jsonb,
  paused text[] not null default '{}'
);
insert into naturecare_private.nature_ai_lab(singleton) values (true);

-- A purpose has its own expiry. No conversations, phone numbers, files or prompts.
create table naturecare_private.nature_ai_permissions (
  scope jsonb not null,
  purpose text not null check (purpose in ('assistant','reminder')),
  granted_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  primary key (scope,purpose)
);
create table naturecare_private.nature_ai_measures (
  event_id uuid primary key,
  happened_at timestamptz not null default now(),
  metric jsonb not null check (jsonb_typeof(metric) = 'object')
);
create index nature_ai_measures_time on naturecare_private.nature_ai_measures(happened_at);
create table naturecare_private.nature_ai_changes (
  revision bigint primary key,
  changed_at timestamptz not null default now(),
  changed_by uuid not null,
  action text not null,
  reason text
);
alter table naturecare_private.nature_ai_lab enable row level security;
alter table naturecare_private.nature_ai_permissions enable row level security;
alter table naturecare_private.nature_ai_measures enable row level security;
alter table naturecare_private.nature_ai_changes enable row level security;
revoke all on naturecare_private.nature_ai_lab, naturecare_private.nature_ai_permissions, naturecare_private.nature_ai_measures,
  naturecare_private.nature_ai_changes from public, anon, authenticated, service_role;

create or replace function public.nature_ai_control(p_action text,p_scope jsonb,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s naturecare_private.nature_ai_lab;
  owner_scope boolean := p_scope->>'role' = 'owner';
  purpose_id text := p_data->>'purpose';
  permission_list jsonb;
  reason text;
  fact jsonb;
  measured jsonb;
  receipt jsonb;
begin
  if p_scope->>'environment' is distinct from 'lab' or (p_scope->>'accountId') is null
    or coalesce(p_scope->>'role','') not in ('owner','marketer','supervisor')
    or p_scope->>'teamId' is null or p_scope->>'storeId' is null then
    raise exception 'invalid_scope';
  end if;
  if p_action in ('consent','revoke','delete') then
    delete from naturecare_private.nature_ai_permissions where scope=p_scope
      and (p_action='delete' or purpose=purpose_id or expires_at<=now());
    if p_action='consent' then
      insert into naturecare_private.nature_ai_permissions(scope,purpose,expires_at)
        values(p_scope,purpose_id,now()+interval '24 hours')
        on conflict(scope,purpose) do update set granted_at=excluded.granted_at,expires_at=excluded.expires_at;
    end if;
    return '{"ok":true}';
  end if;
  if p_action='read' then
    select * into strict s from naturecare_private.nature_ai_lab;
    select coalesce(jsonb_object_agg(purpose,jsonb_build_object('grantedAt',granted_at,'expiresAt',expires_at)), '{}')
      into permission_list from naturecare_private.nature_ai_permissions where scope=p_scope and expires_at>now();
    return jsonb_build_object('revision',s.revision,'settings',s.settings,'facts',s.facts,
      'previous',s.fallback is not null or cardinality(s.paused)>0,'comparison',s.comparison,'paused',s.paused,'permissions',permission_list);
  end if;
  if p_action='metrics' and owner_scope then
    return coalesce((select jsonb_agg(metric) from (select metric from naturecare_private.nature_ai_measures
      where happened_at>now()-interval '7 days' order by happened_at desc limit 500) q),'[]'::jsonb);
  end if;
  -- Verify revision and consent again in the same transaction as the debit.
  -- An owner stop, withdrawal or revoke cannot slip between these checks and settlement.
  if p_action='finish' then
    select * into strict s from naturecare_private.nature_ai_lab for share;
    if not owner_scope then
      perform 1 from naturecare_private.nature_ai_permissions
        where scope=p_scope and purpose='assistant' and expires_at>clock_timestamp()
          and granted_at=(p_data->>'grantedAt')::timestamptz for share;
      if not found then reason := 'revoked'; end if;
    end if;
    if reason is not null or s.revision is distinct from (p_data->>'revision')::bigint
       or s.settings->>'enabled' is distinct from 'true'
       or (p_data ? 'factId' and not coalesce(
         (s.facts->(p_data->>'factId')->>'validUntil')::timestamptz > clock_timestamp(),false)) then
      perform public.nature_ai_ledger('release',p_scope,p_data->>'operationId',
        '{"actualCost":0,"resultCode":"access_changed"}');
      return '{"ok":false,"code":"access_changed"}';
    end if;
    receipt := public.nature_ai_ledger(
      case when p_data->'metric'->>'outcome'='correct' then 'settle' else 'release' end,
      p_scope,p_data->>'operationId',jsonb_build_object('actualCost',0,'resultCode',p_data->>'resultCode'));
    if receipt->>'ok'='true' and receipt->>'replayed'='false' then
      perform public.nature_ai_control('record',p_scope,p_data);
    end if;
    return receipt;
  end if;
  if p_action='record' then
    measured := p_data->'metric';
    if coalesce(measured->>'skill','') not in ('lab.simulate','provider.check','knowledge.read')
       or measured - array['skill','version','outcome','elapsedMs','costKind','costMicros','corrections','critical','scope','simulated'] <> '{}' then
      raise exception 'invalid_metric';
    end if;
    delete from naturecare_private.nature_ai_measures where happened_at<=now()-interval '7 days';
    insert into naturecare_private.nature_ai_measures(event_id,metric)
      values((p_data->>'id')::uuid,measured) on conflict do nothing;
    if not found or measured->>'critical' is null then return '{"ok":true}'; end if;
    reason := measured->>'critical';
  elsif not owner_scope then
    raise exception 'owner_required';
  end if;

  -- Serialize safety stops and owner changes. A stale panel can never overwrite a stop.
  select * into strict s from naturecare_private.nature_ai_lab for update;
  if p_action not in ('record','stop') and (p_data->>'revision')::bigint is distinct from s.revision then
    return '{"ok":false,"code":"stale_revision"}';
  end if;
  if p_action='configure' then
    if jsonb_typeof(p_data->'config') is distinct from 'object' then raise exception 'invalid_settings'; end if;
    if exists(select 1 from unnest(s.paused) k where (p_data->'config'->'skills') ? k) then
      return '{"ok":false,"code":"rollback_required"}';
    end if;
    s.settings := p_data->'config';
    s.comparison := null;
  elsif p_action='stop' then
    s.settings := coalesce(s.settings,p_data->'config') || '{"enabled":false,"providerEnabled":false,"imagesEnabled":false}';
  elsif p_action='rollback' then
    if s.fallback is null and cardinality(s.paused)=0 then
      return '{"ok":false,"code":"no_previous"}';
    end if;
    -- A first-ever incident may predate all approvals. Only a closed lab is safe then.
    s.settings := s.fallback;
    s.comparison := null;
    s.paused := '{}';
    -- Retain the last explicitly verified checkpoint for subsequent incidents.
  elsif p_action in ('approve','withdraw') then
    fact := p_data->'fact';
    if coalesce(fact->>'id','') not in ('sale.review','delivery.quote','stock.confirm') then raise exception 'invalid_fact'; end if;
    s.comparison := null;
    s.facts := s.facts || jsonb_build_object(fact->>'id',fact);
  elsif p_action='compare' then
    s.comparison := p_data->'comparison';
    if s.comparison->>'decision'='pause' then
      reason := 'failed_safety_check';
    end if;
  elsif p_action='checkpoint' then
    if s.settings is null or cardinality(s.paused)>0 or s.comparison->>'passed' is distinct from 'true' then
      return '{"ok":false,"code":"comparison_required"}';
    end if;
    s.fallback := s.settings;
  elsif p_action<>'record' then raise exception 'invalid_action';
  end if;
  if reason is not null then
    if not (coalesce(measured->>'skill','lab.simulate')=any(s.paused)) then
      s.paused := array_append(s.paused,coalesce(measured->>'skill','lab.simulate'));
    end if;
    s.settings := jsonb_set(s.settings,'{skills}',(s.settings->'skills') - s.paused);
  end if;
  update naturecare_private.nature_ai_lab set settings=s.settings, revision=s.revision+1,
    facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback;
  insert into naturecare_private.nature_ai_changes(revision,changed_by,action,reason)
    values(s.revision+1,(p_scope->>'accountId')::uuid,p_action,reason);
  return jsonb_build_object('ok',true,'revision',s.revision+1);
end;
$$;
revoke all on function public.nature_ai_control(text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.nature_ai_control(text,jsonb,jsonb) to service_role;
