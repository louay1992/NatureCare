-- One-way pricing feed. Neither a rate nor an owner session can authorize a debit.
-- An operator must independently establish the wallet currency AND face value of
-- one upstream qty, against the exact service name, with a dated source.
create table naturecare_private.telecom_units (
 provider_id uuid references naturecare_private.telecom_connectors(provider_id),
 service text check(service in ('mtn','syriatel','mtn_cash','syriatel_cash')),
 product_name text not null check(length(product_name) between 1 and 180),
 currency text not null check(currency in ('USD','SYP')),
 face_per_unit integer not null check(face_per_unit between 1 and 1000000),
 evidence text not null check(length(btrim(evidence)) between 8 and 500),
 valid_until timestamptz not null check(isfinite(valid_until)),
 primary key(provider_id,service)
);
create table naturecare_private.telecom_rules (
 provider_id uuid references naturecare_private.telecom_connectors(provider_id),
 service text check(service in ('mtn','syriatel','mtn_cash','syriatel_cash')),
 fx numeric(14,6) not null check(fx>0 and fx<=10000000),
 bps int not null check(bps between 0 and 100000),
 step int not null check(step between 1 and 100000),
 quantities int[] not null check(cardinality(quantities) between 1 and 30),
 version uuid not null default gen_random_uuid(),
 enabled boolean not null,
 -- null means saved preview only; operator verification needs owner re-approval
 approved_terms jsonb,
 primary key(provider_id,service)
);
create unique index telecom_active_route on naturecare_private.telecom_rules(service) where enabled;
create table naturecare_private.telecom_ticks (
 singleton boolean primary key default true check(singleton),
 nonce uuid not null default gen_random_uuid(), expires_at timestamptz not null
);
alter table naturecare_private.telecom_units enable row level security;
alter table naturecare_private.telecom_rules enable row level security;
alter table naturecare_private.telecom_ticks enable row level security;
revoke all on naturecare_private.telecom_units,naturecare_private.telecom_rules,naturecare_private.telecom_ticks
 from public,anon,authenticated,service_role;
alter table naturecare_private.telecom_contracts add column terms jsonb;
alter table naturecare_private.telecom_dispatch add column terms jsonb;
create trigger telecom_dispatch_snapshot before update of alias,product_name,quantity,unit_price,terms on naturecare_private.telecom_dispatch
 for each row execute function naturecare_private.ledger_immutable();

with first_account as (
 insert into naturecare_private.telecom_providers(name,mode) values('محطة بلس','credit') returning id
)
insert into naturecare_private.telecom_connectors(provider_id,alias) select id,'PRIMARY' from first_account;

create function naturecare_private.telecom_terms(pid uuid,svc text,product text) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('currency',u.currency,'face_per_unit',u.face_per_unit,
  'product_name',product,'valid_until',extract(epoch from u.valid_until))
 from naturecare_private.telecom_units u
 where u.provider_id=pid and u.service=svc and u.product_name=product and u.valid_until>statement_timestamp()
$$;

create function naturecare_private.telecom_pricing_panel(pid uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('alias',c.alias,'checked_at',c.checked_at,'live',c.live,
 'catalog',coalesce((select jsonb_object_agg(k,v||coalesce(naturecare_private.telecom_terms(pid,k,v->>'name'),'{}'))
  from jsonb_each(c.catalog) j(k,v)),'{}'),
 'rules',coalesce((select jsonb_agg((to_jsonb(r)-'approved_terms'-'provider_id')||
   jsonb_build_object('fx',trim_scale(r.fx)::text,'approved',coalesce(r.approved_terms=t,false))||
   coalesce(t,'{}') order by r.service)
  from naturecare_private.telecom_rules r
  cross join lateral (select naturecare_private.telecom_terms(pid,r.service,c.catalog->r.service->>'name') t) u
  where r.provider_id=pid),'[]'))
 from naturecare_private.telecom_connectors c where c.provider_id=pid
$$;

-- Serialize reconfiguration/catalog writes with the initial hold and send gate.
-- Rebuild only the affected rule. Invalid feed data withdraws the affected
-- service, never a fallback amount. No automatic rows exist without approved terms.
create function naturecare_private.telecom_reprice(pid uuid,svc text) returns void
language plpgsql set search_path='' as $$
declare r naturecare_private.telecom_rules; item jsonb; terms jsonb; q int; face bigint; cost_syp bigint; expiry timestamptz;
begin
 delete from naturecare_private.telecom_tariffs where provider_id=pid and service=svc and automatic;
 delete from naturecare_private.telecom_contracts where provider_id=pid and service=svc and telecom_contracts.terms is not null;
 select * into r from naturecare_private.telecom_rules where provider_id=pid and service=svc and enabled;
 if not found or r.approved_terms is null then return; end if;
 select catalog->svc into item from naturecare_private.telecom_connectors where provider_id=pid;
 terms:=naturecare_private.telecom_terms(pid,svc,item->>'name');
 if terms is distinct from r.approved_terms then return; end if;
 expiry:=to_timestamp((terms->>'valid_until')::numeric);
 foreach q in array r.quantities loop
  if (q between (item->>'min')::int and (item->>'max')::int) is not true then continue; end if;
  face:=q::bigint*(terms->>'face_per_unit')::int;
  cost_syp:=round((item->>'price')::numeric*q*r.fx);
  insert into naturecare_private.telecom_contracts(provider_id,service,amount,cost,quantity,unit_price,product_name,valid_until,terms)
  values(pid,svc,face,cost_syp,q,(item->>'price')::numeric,item->>'name',expiry,
    terms||jsonb_build_object('fx',r.fx,'rule',r.version));
  insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at,automatic)
  values(svc,face,pid,cost_syp,r.bps,r.step,true,expiry,true);
 end loop;
end $$;
create function public.telecom_save_pricing(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare svc text:=p_data->>'service'; prior naturecare_private.telecom_rules; saved naturecare_private.telecom_rules;
 item jsonb; proof jsonb; qs int[]; rate numeric; margin int; increment_syp int; q int;
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or
    coalesce(svc,'') not in ('mtn','syriatel','mtn_cash','syriatel_cash') then raise exception 'TELECOM_INPUT'; end if;
 perform pg_advisory_xact_lock(61373,386);
 select * into prior from naturecare_private.telecom_rules where provider_id=p_provider and service=svc;
 if prior.version is distinct from (p_data->>'version')::uuid then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
 if not (p_data->>'enabled')::boolean then
   update naturecare_private.telecom_rules set enabled=false,version=gen_random_uuid(),approved_terms=null
    where provider_id=p_provider and service=svc returning * into strict saved;
 else
   select catalog->svc into item from naturecare_private.telecom_connectors
    where provider_id=p_provider and checked_at>clock_timestamp()-interval '4 minutes';
   if item is null or item->>'price' is distinct from p_data->>'expected_price'
    then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
   proof:=naturecare_private.telecom_terms(p_provider,svc,item->>'name');
   if (proof->>'currency',proof->>'face_per_unit') is distinct from (p_data->>'currency',p_data->>'face_per_unit')
     then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
   if exists(select from naturecare_private.telecom_rules where service=svc and enabled and provider_id<>p_provider)
    or exists(select from naturecare_private.telecom_tariffs where service=svc and not automatic and enabled)
    then raise exception 'أوقف التسعيرة النشطة لهذه الخدمة أولاً'; end if;
   if coalesce(p_data->>'fx','') !~ '^[0-9]{1,8}([.][0-9]{1,6})?$'
    or coalesce(p_data->>'bps','') !~ '^[0-9]{1,6}$' or coalesce(p_data->>'step','') !~ '^[0-9]{1,6}$'
    or jsonb_typeof(p_data->'quantities') is distinct from 'array'
    or jsonb_array_length(p_data->'quantities') not between 1 and 30 then raise exception 'TELECOM_INPUT'; end if;
   rate:=(p_data->>'fx')::numeric; margin:=(p_data->>'bps')::int; increment_syp:=(p_data->>'step')::int;
   if proof->>'currency'='SYP' and rate<>1 then raise exception 'TELECOM_CURRENCY'; end if;
   select array_agg(distinct v::int order by v::int) into qs from jsonb_array_elements_text(p_data->'quantities') j(v)
    where v ~ '^[1-9][0-9]{0,3}$' and v::int between (item->>'min')::int and (item->>'max')::int;
   if cardinality(qs) is distinct from jsonb_array_length(p_data->'quantities') then raise exception 'TELECOM_QUANTITY'; end if;
   foreach q in array qs loop
     perform naturecare_private.telecom_price(round((item->>'price')::numeric*q*rate)::bigint,margin,increment_syp);
   end loop;
   insert into naturecare_private.telecom_rules(provider_id,service,fx,bps,step,quantities,enabled,approved_terms)
    values(p_provider,svc,rate,margin,increment_syp,qs,true,proof)
   on conflict(provider_id,service) do update set fx=excluded.fx,bps=excluded.bps,step=excluded.step,
    quantities=excluded.quantities,enabled=true,approved_terms=excluded.approved_terms,version=gen_random_uuid()
    returning * into saved;
 end if;
 perform naturecare_private.telecom_reprice(p_provider,svc);
 insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
 values(p_provider,auth.uid(),'pricing',saved.version,to_jsonb(prior),to_jsonb(saved));
 return jsonb_build_object('ok',true,'version',saved.version);
end $$;

create or replace function public.telecom_catalog(p_alias text,p_catalog jsonb,p_started timestamptz default clock_timestamp())
returns void language plpgsql security definer set search_path='' as $$
declare b naturecare_private.telecom_connectors; svc text;
begin
 perform pg_advisory_xact_lock(61373,386);
 select * into strict b from naturecare_private.telecom_connectors where alias=p_alias for update;
 if p_started is null or p_started>clock_timestamp()+interval '10 seconds' or p_started<=b.checked_at
  or p_started<clock_timestamp()-interval '2 minutes' then return; end if;
 update naturecare_private.telecom_connectors set checked_at=p_started,catalog=p_catalog where provider_id=b.provider_id;
 for svc in select service from naturecare_private.telecom_rules where provider_id=b.provider_id and enabled
  and (p_catalog->service is distinct from b.catalog->service or
    (approved_terms is not null and not exists(select from naturecare_private.telecom_tariffs a
      where a.provider_id=b.provider_id and a.service=telecom_rules.service and a.automatic)))
 loop
  begin
   perform naturecare_private.telecom_reprice(b.provider_id,svc);
  exception when numeric_value_out_of_range or raise_exception or integrity_constraint_violation or invalid_text_representation then
   delete from naturecare_private.telecom_tariffs where provider_id=b.provider_id and service=svc and automatic;
   delete from naturecare_private.telecom_contracts where provider_id=b.provider_id and service=svc and telecom_contracts.terms is not null;
  end;
 end loop;
end $$;

create or replace function naturecare_private.telecom_ready(p_provider uuid,p_service text,p_amount bigint,p_cost bigint)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from naturecare_private.telecom_connectors b
  join naturecare_private.telecom_contracts c using(provider_id)
  where b.provider_id=p_provider and b.live and b.checked_at>statement_timestamp()-interval '4 minutes'
   and c.service=p_service and c.amount=p_amount and c.cost=p_cost and c.valid_until>statement_timestamp()
   and b.catalog->c.service->>'name'=c.product_name
   and (b.catalog->c.service->>'price')::numeric=c.unit_price
   and c.quantity between (b.catalog->c.service->>'min')::integer and (b.catalog->c.service->>'max')::integer
   and ((c.terms is null and b.alias<>'PRIMARY') or
    (c.terms-'fx'-'rule'=naturecare_private.telecom_terms(p_provider,p_service,c.product_name)
     and exists(select from naturecare_private.telecom_rules r where r.provider_id=p_provider and r.service=p_service
      and r.enabled and r.version::text=c.terms->>'rule')))
 )
$$;
create or replace function naturecare_private.telecom_enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.telecom_dispatch(id,alias,product_name,quantity,unit_price,terms)
 select new.id,b.alias,c.product_name,c.quantity,c.unit_price,c.terms
 from naturecare_private.telecom_connectors b join naturecare_private.telecom_contracts c using(provider_id)
 where b.provider_id=new.provider_id and c.service=new.service and c.amount=new.amount and c.cost=new.cost
 and naturecare_private.telecom_ready(new.provider_id,new.service,new.amount,new.cost)
 for share of b,c;
 if not found then raise exception 'تغيّر اتفاق الخدمة'; end if;
 return new;
end $$;

create function public.telecom_catalog_target(p_provider uuid) returns text
language plpgsql security definer set search_path='' as $$
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 return (select alias from naturecare_private.telecom_connectors where provider_id=p_provider);
end $$;

create function public.telecom_consume_tick(p_nonce uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.telecom_ticks where nonce=p_nonce and expires_at>clock_timestamp();
 if not found then return null; end if;
 return public.telecom_channels();
end $$;
revoke all on function naturecare_private.telecom_terms(uuid,text,text),naturecare_private.telecom_pricing_panel(uuid),
 naturecare_private.telecom_reprice(uuid,text),public.telecom_save_pricing(uuid,jsonb),
 public.telecom_catalog_target(uuid),public.telecom_consume_tick(uuid) from public,anon,authenticated,service_role;
grant execute on function public.telecom_save_pricing(uuid,jsonb),public.telecom_catalog_target(uuid) to authenticated;
grant execute on function public.telecom_consume_tick(uuid) to service_role;
