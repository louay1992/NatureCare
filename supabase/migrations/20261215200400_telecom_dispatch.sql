-- The next migration adds verified FX terms. No enabled connector is seeded.
create table naturecare_private.telecom_connectors (
 provider_id uuid primary key references naturecare_private.telecom_providers(id),
 alias text unique not null check (alias ~ '^[A-Z][A-Z0-9_]{0,31}$'),
 live boolean not null default false,
 catalog jsonb not null default '{}',
 checked_at timestamptz
);
create table naturecare_private.telecom_contracts (
 provider_id uuid references naturecare_private.telecom_connectors(provider_id),
 service text check (service in ('syriatel','mtn','syriatel_cash','mtn_cash')),
 amount bigint check (amount > 0),
 cost bigint not null check (cost > 0),
 quantity integer not null check (quantity between 1 and 5000),
 unit_price numeric(24,12) not null check (unit_price>0 and unit_price<'Infinity'::numeric),
 product_name text not null check (length(product_name) between 1 and 180),
 valid_until timestamptz not null check (isfinite(valid_until)),
 primary key(provider_id,service,amount)
);
create table naturecare_private.telecom_dispatch (
 id uuid primary key references naturecare_private.telecom_transfers(id),
 alias text not null references naturecare_private.telecom_connectors(alias),
 product_name text not null, quantity integer not null, unit_price numeric(24,12) not null,
 started_at timestamptz, lease uuid, next_at timestamptz default now(),
 attempts integer not null default 0, last_event text
);
create index telecom_dispatch_due on naturecare_private.telecom_dispatch(next_at) where next_at is not null;
alter table naturecare_private.telecom_connectors enable row level security;
alter table naturecare_private.telecom_contracts enable row level security;
alter table naturecare_private.telecom_dispatch enable row level security;
revoke all on naturecare_private.telecom_connectors,naturecare_private.telecom_contracts,
 naturecare_private.telecom_dispatch from public,anon,authenticated,service_role;

create or replace function naturecare_private.telecom_ready(p_provider uuid,p_service text,p_amount bigint,p_cost bigint)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from naturecare_private.telecom_connectors b
  join naturecare_private.telecom_contracts c using(provider_id)
  where b.provider_id=p_provider and b.live and b.checked_at>now()-interval '4 minutes'
   and c.service=p_service and c.amount=p_amount and c.cost=p_cost and c.valid_until>now()
   and b.catalog->c.service->>'name'=c.product_name
   and (b.catalog->c.service->>'price')::numeric=c.unit_price
   and c.quantity between (b.catalog->c.service->>'min')::integer and (b.catalog->c.service->>'max')::integer
 )
$$;
create function naturecare_private.telecom_enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.telecom_dispatch(id,alias,product_name,quantity,unit_price)
 select new.id,b.alias,c.product_name,c.quantity,c.unit_price
 from naturecare_private.telecom_connectors b join naturecare_private.telecom_contracts c using(provider_id)
 where b.provider_id=new.provider_id and c.service=new.service and c.amount=new.amount and c.cost=new.cost
 and naturecare_private.telecom_ready(new.provider_id,new.service,new.amount,new.cost)
 for share of b,c;
 if not found
 then raise exception 'تغيّر اتفاق الخدمة'; end if;
 return new;
end $$;
create trigger telecom_enqueue after insert on naturecare_private.telecom_transfers
 for each row execute function naturecare_private.telecom_enqueue();

create function public.telecom_channels() returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(alias),'[]') from naturecare_private.telecom_connectors b
 where (b.live or b.alias='PRIMARY') and (checked_at is null or checked_at<now()-interval '90 seconds')
$$;
create function public.telecom_catalog(p_alias text,p_catalog jsonb,p_started timestamptz default clock_timestamp()) returns void
language sql security definer set search_path='' as $$
 update naturecare_private.telecom_connectors set catalog=p_catalog,checked_at=now() where alias=p_alias and live
$$;
create function public.telecom_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare jobs jsonb;
begin
 with picked as (
  select d.id from naturecare_private.telecom_dispatch d join naturecare_private.telecom_transfers t using(id)
  where t.status='wait' and d.next_at<=clock_timestamp()
  order by d.next_at,d.id limit 6 for update of d skip locked
 ), leased as (
  update naturecare_private.telecom_dispatch d set lease=gen_random_uuid(),next_at=clock_timestamp()+interval '90 seconds',
    attempts=attempts+1 from picked where picked.id=d.id returning d.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'lease',d.lease,'alias',d.alias,
  'quantity',d.quantity,'unit',d.unit_price::text,'name',d.product_name,'sent',d.started_at is not null,
  'order',t.provider_order_id,'phone',t.phone,'service',t.service)), '[]') into jobs
 from leased d join naturecare_private.telecom_transfers t using(id);
 return jobs;
end $$;
-- Record dispatch *before* touching the payment endpoint. After this point
-- even a lost response or a cold restart can only cause UUID status queries.
create function public.telecom_begin_send(p_id uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare job naturecare_private.telecom_dispatch; t naturecare_private.telecom_transfers;
begin
 perform pg_advisory_xact_lock_shared(61373,386);
 select * into strict job from naturecare_private.telecom_dispatch
 where id=p_id and lease=p_lease and started_at is null and next_at>clock_timestamp() for update;
 select * into strict t from naturecare_private.telecom_transfers where id=p_id and status='wait' for update;
 if not exists(select from naturecare_private.telecom_providers b
   join naturecare_private.telecom_tariffs a on a.provider_id=b.id
   join naturecare_private.telecom_contracts c using(provider_id,service,amount)
   where b.id=t.provider_id and b.enabled and a.enabled and a.version=t.version and a.expires_at>now()
    and a.service=t.service and a.amount=t.amount and c.quantity=job.quantity and c.product_name=job.product_name
    and c.unit_price=job.unit_price and naturecare_private.telecom_ready(t.provider_id,t.service,t.amount,t.cost))
   or t.created_at<now()-interval '5 minutes' then
  perform public.telecom_settle(t.id,t.provider_id,'reject',null,null);
  update naturecare_private.telecom_dispatch set lease=null,next_at=null,last_event='stale' where id=p_id;
  return false;
 end if;
 update naturecare_private.telecom_dispatch set started_at=clock_timestamp(),last_event='dispatch' where id=p_id;
 return true;
end $$;
create function public.telecom_complete(p_id uuid,p_lease uuid,p_event text,p_order text default null,p_ref text default null)
returns void language plpgsql security definer set search_path='' as $$
declare job naturecare_private.telecom_dispatch; t naturecare_private.telecom_transfers; finished boolean;
begin
 select * into strict job from naturecare_private.telecom_dispatch where id=p_id and lease=p_lease for update;
 select * into strict t from naturecare_private.telecom_transfers where id=p_id for update;
 if p_event is null or p_event not in ('unsent','reject','accept','wait','uncertain','mismatch')
  or ((job.started_at is null) is distinct from (p_event='unsent'))
  or (p_event='accept' and p_order is null)
 then raise exception 'تعذّرت مطابقة الطلب'; end if;
 finished:=p_event in ('unsent','accept','reject');
 if p_event in ('unsent','accept','reject','wait') then
  perform public.telecom_settle(p_id,t.provider_id,case when p_event='unsent' then 'reject' else p_event end,p_order,p_ref);
 end if;
 update naturecare_private.telecom_dispatch set lease=null,last_event=p_event,
  next_at=case when not finished then clock_timestamp()+make_interval(secs=>least(900,10*(1<<least(job.attempts-1,7)))) end
 where id=p_id;
end $$;
revoke all on function naturecare_private.telecom_ready(uuid,text,bigint,bigint),naturecare_private.telecom_enqueue(),
 public.telecom_channels(),public.telecom_catalog(text,jsonb,timestamptz),public.telecom_claim(),public.telecom_begin_send(uuid,uuid),
 public.telecom_complete(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.telecom_channels(),public.telecom_catalog(text,jsonb,timestamptz),public.telecom_claim(),
 public.telecom_begin_send(uuid,uuid),public.telecom_complete(uuid,uuid,text,text,text) to service_role;
