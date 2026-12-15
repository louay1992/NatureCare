-- Owner decision, 15 December 2026: the whole telecom setup is run from the console.
-- The owner records the proof of each unit, approves its pricing, and starts or stops
-- charging, each with an MFA session and an audit row. Nothing here sends a transfer:
-- the existing reserve and dispatch checks still require live, approved, fresh terms.

-- 1. Proof of one upstream unit. A new or changed proof withdraws the automatic prices
--    of that service until the owner approves its pricing again (telecom_reprice).
create function public.telecom_save_units(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare svc text:=p_data->>'service'; prior naturecare_private.telecom_units; saved naturecare_private.telecom_units;
 item jsonb; until timestamptz; proof text:=btrim(coalesce(p_data->>'evidence',''));
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if coalesce(svc,'') not in ('mtn','syriatel','mtn_cash','syriatel_cash')
  or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'TELECOM_INPUT'; end if;
 if (p_data->>'enabled')::boolean then
  if coalesce(p_data->>'currency','') not in ('USD','SYP')
   or jsonb_typeof(p_data->'face_per_unit') is distinct from 'number'
   or p_data->>'face_per_unit' !~ '^[1-9][0-9]{0,6}$' or (p_data->>'face_per_unit')::int>1000000
   or length(proof) not between 8 and 500 then raise exception 'TELECOM_INPUT'; end if;
  begin
   until:=(p_data->>'valid_until')::timestamptz;
  exception when others then raise exception 'TELECOM_INPUT';
  end;
  if until is null or not isfinite(until) or until<=clock_timestamp() or until>clock_timestamp()+interval '366 days'
   then raise exception 'TELECOM_INPUT'; end if;
 end if;
 perform pg_advisory_xact_lock(61373,386);
 select * into prior from naturecare_private.telecom_units where provider_id=p_provider and service=svc for update;
 if (p_data->>'enabled')::boolean then
  select catalog->svc into item from naturecare_private.telecom_connectors
   where provider_id=p_provider and checked_at>clock_timestamp()-interval '4 minutes';
  if item is null or item->>'name' is distinct from p_data->>'product_name'
   then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
  insert into naturecare_private.telecom_units(provider_id,service,product_name,currency,face_per_unit,evidence,valid_until)
  values(p_provider,svc,item->>'name',p_data->>'currency',(p_data->>'face_per_unit')::int,proof,until)
  on conflict(provider_id,service) do update set product_name=excluded.product_name,currency=excluded.currency,
   face_per_unit=excluded.face_per_unit,evidence=excluded.evidence,valid_until=excluded.valid_until
  returning * into saved;
 else
  delete from naturecare_private.telecom_units where provider_id=p_provider and service=svc;
 end if;
 perform naturecare_private.telecom_reprice(p_provider,svc);
 insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
 values(p_provider,auth.uid(),'units',p_provider,to_jsonb(prior),to_jsonb(saved));
 return jsonb_build_object('ok',true);
end $$;

-- 2. The charging switch. Starting needs an enabled account and at least one service
--    whose pricing was approved against its current proof. Stopping is always allowed:
--    unsent transfers then fail telecom_ready and are returned to their owners.
create function public.telecom_set_live(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c naturecare_private.telecom_connectors; want boolean;
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if jsonb_typeof(p_data->'live') is distinct from 'boolean' then raise exception 'TELECOM_INPUT'; end if;
 want:=(p_data->>'live')::boolean;
 perform pg_advisory_xact_lock(61373,386);
 select * into c from naturecare_private.telecom_connectors where provider_id=p_provider for update;
 if not found then raise exception 'TELECOM_PROVIDER'; end if;
 if want and not c.live and not (
   exists(select from naturecare_private.telecom_providers where id=p_provider and enabled)
   and exists(select from naturecare_private.telecom_rules r where r.provider_id=p_provider and r.enabled
     and r.approved_terms is not null
     and r.approved_terms=naturecare_private.telecom_terms(p_provider,r.service,c.catalog->r.service->>'name'))
   and exists(select from naturecare_private.telecom_contracts k where k.provider_id=p_provider
     and k.terms is not null and k.valid_until>statement_timestamp()))
 then raise exception 'TELECOM_NOT_READY'; end if;
 if c.live is distinct from want then
  update naturecare_private.telecom_connectors set live=want where provider_id=p_provider;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
  values(p_provider,auth.uid(),'live',p_provider,jsonb_build_object('live',c.live),jsonb_build_object('live',want));
 end if;
 return jsonb_build_object('ok',true,'live',want);
end $$;

-- 3. The dispatcher's key may live in Vault alone, so no copy has to be handed to the
--    Edge Function settings. Only the worker (service role) can ask, and only yes or no.
create function public.telecom_worker_key(p_key text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare stored text;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or to_regclass('vault.decrypted_secrets') is null then return false; end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into stored using 'telecom_worker_secret';
 return coalesce(stored ~ '^[a-f0-9]{64}$' and stored=p_key,false);
end $$;

-- 4. The pricing panel also shows each proof and whether the dispatcher is scheduled.
create or replace function naturecare_private.telecom_pricing_panel(pid uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare base jsonb; scheduled boolean:=false;
begin
 select jsonb_build_object('alias',c.alias,'checked_at',c.checked_at,'live',c.live,
 'catalog',coalesce((select jsonb_object_agg(k,v||coalesce(naturecare_private.telecom_terms(pid,k,v->>'name'),'{}'))
  from jsonb_each(c.catalog) j(k,v)),'{}'),
 'rules',coalesce((select jsonb_agg((to_jsonb(r)-'approved_terms'-'provider_id')||
   jsonb_build_object('fx',trim_scale(r.fx)::text,'approved',coalesce(r.approved_terms=t,false))||
   coalesce(t,'{}') order by r.service)
  from naturecare_private.telecom_rules r
  cross join lateral (select naturecare_private.telecom_terms(pid,r.service,c.catalog->r.service->>'name') t) u
  where r.provider_id=pid),'[]'))
 into base from naturecare_private.telecom_connectors c where c.provider_id=pid;
 if base is null then return null; end if;
 if to_regclass('cron.job') is not null then
  execute 'select exists(select from cron.job where jobname=$1 and active)' into scheduled using 'naturecare-telecom-v1';
 end if;
 return base||jsonb_build_object('dispatch',scheduled,
  'units',coalesce((select jsonb_object_agg(u.service,jsonb_build_object('product_name',u.product_name,'currency',u.currency,
    'face_per_unit',u.face_per_unit,'evidence',u.evidence,'valid_until',u.valid_until))
   from naturecare_private.telecom_units u where u.provider_id=pid),'{}'));
end $$;

revoke all on function public.telecom_save_units(uuid,jsonb),public.telecom_set_live(uuid,jsonb),
 public.telecom_worker_key(text) from public,anon,authenticated,service_role;
grant execute on function public.telecom_save_units(uuid,jsonb),public.telecom_set_live(uuid,jsonb) to authenticated;
grant execute on function public.telecom_worker_key(text) to service_role;
