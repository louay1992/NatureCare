-- The external wallet is independent of the broker's receivable and staff ledgers.
-- The Edge route must be installed first. A failed read never authorizes spending.
set local lock_timeout='5s';
do $$
begin
 if to_regclass('vault.decrypted_secrets') is not null then
  -- Hosted Supabase installs http only in its managed extensions schema.
  -- Never publish that schema or change grants on its shared objects.
  create extension if not exists http with schema extensions;
  if to_regtype('extensions.http_request') is null or to_regprocedure('extensions.http(extensions.http_request)') is null
   or exists(select from pg_db_role_setting s cross join lateral unnest(s.setconfig) v
    where v like 'pgrst.db_schemas=%' and 'extensions'=any(string_to_array(translate(split_part(v,'=',2),' "',''),',')))
   then raise exception 'Unexpected or exposed HTTP schema'; end if;
 end if;
end $$;

create table naturecare_private.telecom_funds (
 provider_id uuid primary key references naturecare_private.telecom_connectors(provider_id) on delete cascade,
 warn numeric(14,2) not null default 1000, reserve numeric(14,2) not null default 100,
 check(warn>reserve and reserve>=0 and warn<1000000000000),
 revision uuid not null default gen_random_uuid(),
 balance numeric, checked_at timestamptz, attempted_at timestamptz, valid boolean not null default false,
 low boolean not null default false, alerted_at timestamptz, queued_at timestamptz
);
insert into naturecare_private.telecom_funds(provider_id) select provider_id from naturecare_private.telecom_connectors;
create table naturecare_private.telecom_owner_devices (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text unique not null check(length(endpoint)<=2048), p256dh text not null, auth text not null
);
alter table naturecare_private.telecom_funds enable row level security;
alter table naturecare_private.telecom_owner_devices enable row level security;
revoke all on naturecare_private.telecom_funds,naturecare_private.telecom_owner_devices from public,anon,authenticated,service_role;

create function public.telecom_owner_subscribe(p_endpoint text,p_key text,p_auth text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if not coalesce(owner_private.web_push_endpoint_allowed(p_endpoint) and p_key ~ '^[A-Za-z0-9_-]{87}$'
  and p_auth ~ '^[A-Za-z0-9_-]{22}$',false) then raise exception 'تعذر تسجيل الجهاز'; end if;
 insert into naturecare_private.telecom_owner_devices(user_id,endpoint,p256dh,auth) values(auth.uid(),p_endpoint,p_key,p_auth)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,id=gen_random_uuid();
end $$;
create function public.telecom_owner_targets() returns table(id uuid,endpoint text,p256dh text,auth text)
language sql stable security definer set search_path='' as $$
 select d.id,d.endpoint,d.p256dh,d.auth from naturecare_private.telecom_owner_devices d
 join public.subscription_owners o on o.user_id=d.user_id and o.active join auth.users u on u.id=d.user_id
 where owner_private.push_delivery_allowed() and coalesce(u.banned_until<now(),true)
 and owner_private.web_push_endpoint_allowed(d.endpoint)
$$;
create function public.telecom_expire_target(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.telecom_owner_devices where id=p_id;
 return found;
end $$;

create function naturecare_private.telecom_alert() returns boolean language plpgsql security definer set search_path='' as $$
declare u text; sec text;
begin
 if not exists(select from public.telecom_owner_targets()) then return false; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if coalesce(u,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co/functions/v1/send-push$' or sec is null then return false; end if;
 perform net.http_post(url:=u,headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec),
  body:=jsonb_build_object('kind','telecom_owner','title','تنبيه خدمات الاتصالات','body','راجع رصيد الخدمات في لوحة المالك.',
    'tag','telecom-owner','url','/console.html#telecom','icon','/icons/admin-192.png'));
 return true;
exception when others then return false;
end $$;

-- Only the fixed profile route receives the alias. No SQL supplied by a caller,
-- no provider credential in Postgres and no user data in this request.
create function naturecare_private.telecom_profile(p_alias text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare endpoint text; worker_key text; payload jsonb;
begin
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict endpoint using 'telecom_project_url';
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict worker_key using 'telecom_worker_secret';
 if coalesce(endpoint,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or
    coalesce(worker_key,'') !~ '^[a-f0-9]{64}$' or p_alias !~ '^[A-Z][A-Z0-9_]{0,31}$' then return null; end if;
 perform set_config('http.curlopt_timeout_ms','3800',true);
 perform set_config('http.curlopt_connecttimeout_ms','1500',true);
 execute $q$
  select r.content::jsonb from extensions.http(('POST',$1,
   array[extensions.http_header('x-telecom-profile-key',$2),extensions.http_header('x-telecom-alias',$3)],
   'application/json','{}')::extensions.http_request) r where r.status=200
 $q$ into payload using endpoint||'/functions/v1/telecom-worker',worker_key,p_alias;
 return payload;
exception when others then return null;
end $$;

create function naturecare_private.telecom_spend(q integer,unit numeric,terms jsonb) returns numeric
language sql immutable set search_path='' as $$
 select ceil(q*unit*coalesce((terms->>'fx')::numeric,1)*100)/100
$$;

-- Serialize per connector. Coalesce only overlapping browse requests. Both money
-- gates always take a new reading. Existing holds are counted across all roles.
create function naturecare_private.telecom_capacity(pid uuid,force_read boolean default false) returns numeric
language plpgsql security definer set search_path='' as $$
declare f naturecare_private.telecom_funds; channel text; snapshot jsonb; started timestamptz:=clock_timestamp();
 currency_code text; fx numeric; held numeric; amount numeric; warning boolean; sent boolean:=false;
begin
 select alias into strict channel from naturecare_private.telecom_connectors where provider_id=pid;
 insert into naturecare_private.telecom_funds(provider_id) values(pid) on conflict do nothing;
 select * into strict f from naturecare_private.telecom_funds where provider_id=pid for update;
 select coalesce(sum(naturecare_private.telecom_spend(d.quantity,d.unit_price,d.terms)),0) into held
  from naturecare_private.telecom_transfers t join naturecare_private.telecom_dispatch d using(id)
  where t.provider_id=pid and t.status='wait';
 if not force_read and f.attempted_at>=started then
  return case when f.valid then f.balance-f.reserve-held end;
 end if;
 -- The wallet is denominated independently of product quotes. When the API
 -- omits the wallet currency use SYP. A USD balance requires a verified rate.
 snapshot:=naturecare_private.telecom_profile(channel);
 currency_code:=coalesce(snapshot->>'currency','SYP');
 fx:=1;
 if currency_code='USD' then
  select min((terms->>'fx')::numeric) into fx from naturecare_private.telecom_contracts
   where provider_id=pid and valid_until>now() and terms->>'currency'='USD';
 end if;
 if currency_code not in ('SYP','USD') or coalesce(fx,0)<=0
   or coalesce(snapshot->>'balance','') !~ '^[0-9]{1,12}([.][0-9]{1,12})?$' then
  update naturecare_private.telecom_funds set valid=false,attempted_at=clock_timestamp() where provider_id=pid;
  return null;
 end if;
 amount:=trunc((snapshot->>'balance')::numeric*fx,2);
 warning:=amount<=f.warn;
 if warning and (not f.low or f.queued_at is null) then sent:=naturecare_private.telecom_alert(); end if;
 update naturecare_private.telecom_funds set balance=amount,valid=true,checked_at=clock_timestamp(),attempted_at=clock_timestamp(),
  alerted_at=case when warning and not f.low then clock_timestamp() else f.alerted_at end,
  queued_at=case when sent then clock_timestamp() when warning then f.queued_at end,low=warning
 where provider_id=pid;
 return amount-f.reserve-held;
end $$;

create function public.telecom_recheck_funds(p_alias text) returns void
language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 for pid in select provider_id from naturecare_private.telecom_connectors
  where alias=p_alias or (p_alias is null and live) order by provider_id loop
  perform naturecare_private.telecom_capacity(pid,true);
 end loop;
end $$;

-- Existing authenticated home methods own identity, ledger and manual gates.
-- Rejoin by immutable offer version. Never send provider IDs, limits, balances,
-- errors or diagnostic fields in a customer result.
create function naturecare_private.telecom_filter(h jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pid uuid; caps jsonb:='{}'; available jsonb; blocked jsonb;
begin
 for pid in select distinct t.provider_id from jsonb_array_elements(h->'tariffs') a
  join naturecare_private.telecom_tariffs t on t.version=(a->>'version')::uuid order by 1 loop
  caps:=caps||jsonb_build_object(pid,naturecare_private.telecom_capacity(pid));
 end loop;
 select coalesce(jsonb_agg(a order by n) filter(where ok),'[]'),
   coalesce(jsonb_agg(jsonb_build_object('amount',a->'amount','service',a->'service') order by n)
   filter(where ok is not true),'[]') into available,blocked
 from (select a,n,(caps->>t.provider_id::text)::numeric >=
     naturecare_private.telecom_spend(c.quantity,c.unit_price,c.terms) and
     t.expires_at>clock_timestamp() and c.valid_until>clock_timestamp() as ok
   from jsonb_array_elements(h->'tariffs') with ordinality as j(a,n)
   left join naturecare_private.telecom_tariffs t on t.version=(a->>'version')::uuid
   left join naturecare_private.telecom_contracts c using(provider_id,service,amount)) q;
 return h||jsonb_build_object('tariffs',available)||
  case when blocked='[]' then '{}'::jsonb else jsonb_build_object('unavailable',blocked) end;
end $$;
alter function public.telecom_home() set schema naturecare_private;
alter function public.telecom_home_v2() set schema naturecare_private;
alter function public.captain_telecom_home_v2() set schema naturecare_private;
create function public.telecom_home() returns jsonb language sql volatile security definer set search_path='' as $$
 select naturecare_private.telecom_filter(naturecare_private.telecom_home())
$$;
create function public.telecom_home_v2() returns jsonb language sql volatile security definer set search_path='' as $$
 select naturecare_private.telecom_filter(naturecare_private.telecom_home_v2())
$$;
create function public.captain_telecom_home_v2() returns jsonb language sql volatile security definer set search_path='' as $$
 select naturecare_private.telecom_filter(naturecare_private.captain_telecom_home_v2())
$$;

-- Both reserve methods have already locked the provider and handled replays.
-- Fail before the transfer, staff debit, custody entry and dispatch exist.
create function naturecare_private.telecom_check_funds() returns trigger
language plpgsql security definer set search_path='' as $$
declare capacity numeric;
begin
 capacity:=naturecare_private.telecom_capacity(new.provider_id,true);
 if capacity is null or not exists(select from naturecare_private.telecom_contracts c
  where c.provider_id=new.provider_id and c.service=new.service and c.amount=new.amount
  and c.valid_until>clock_timestamp() and naturecare_private.telecom_spend(c.quantity,c.unit_price,c.terms)<=capacity)
 then raise exception 'الخدمة غير متاحة حالياً'; end if;
 return new;
end $$;
create trigger telecom_check_funds before insert on naturecare_private.telecom_transfers
 for each row execute function naturecare_private.telecom_check_funds();

-- Never affect the status-only path. The current job is already included in held.
do $patch$
declare src text:=pg_get_functiondef('public.telecom_begin_send(uuid,uuid)'::regprocedure);
 anchor text:=' if not exists(select from naturecare_private.telecom_providers b';
begin
 if position(anchor in src)=0 then raise exception 'unexpected send gate'; end if;
 execute replace(src,anchor,$gate$ perform pg_advisory_xact_lock(61372,hashtext(t.user_id::text));
 perform 1 from naturecare_private.telecom_providers where id=t.provider_id for update;
 if coalesce(naturecare_private.telecom_capacity(t.provider_id,true),-1)<0
    or job.next_at<=clock_timestamp() or not exists(select from naturecare_private.telecom_providers b$gate$);
end $patch$;

alter function naturecare_private.telecom_pricing_panel(uuid) rename to telecom_pricing_details;
create function naturecare_private.telecom_pricing_panel(pid uuid) returns jsonb
language sql stable set search_path='' as $$
 select naturecare_private.telecom_pricing_details(pid)||
 case when naturecare_private.telecom_owner() then jsonb_build_object('funds',
  (select jsonb_build_object('warn',coalesce(f.warn,1000),'reserve',coalesce(f.reserve,100),
    'revision',f.revision,'balance',f.balance,'checked_at',f.checked_at,'alerted_at',f.alerted_at,
    'valid',coalesce(f.valid and f.checked_at>now()-interval '2 minutes',false),'low',coalesce(f.low,false),
    'devices',(select count(*) from naturecare_private.telecom_owner_devices where user_id=auth.uid()),
    'key',(select value from public.push_config where key='vapid_public'))
  from naturecare_private.telecom_connectors c left join naturecare_private.telecom_funds f using(provider_id)
  where c.provider_id=pid)) else '{}'::jsonb end
$$;
create function public.telecom_save_limits(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare prior jsonb;
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if not exists(select from naturecare_private.telecom_connectors where provider_id=p_provider) then raise exception 'تحقق من الحساب'; end if;
 if p_data is not null then
  if coalesce(p_data->>'warn','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
   or coalesce(p_data->>'reserve','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
   or (p_data->>'warn')::numeric<=(p_data->>'reserve')::numeric
  then raise exception 'يجب أن يتجاوز حد التنبيه احتياطي الإيقاف'; end if;
  select jsonb_build_object('warn',warn,'reserve',reserve) into prior
   from naturecare_private.telecom_funds where provider_id=p_provider for update;
  insert into naturecare_private.telecom_funds(provider_id,warn,reserve)
  select p_provider,(p_data->>'warn')::numeric,(p_data->>'reserve')::numeric where p_data->>'revision' is null on conflict do nothing;
  if not found then
   update naturecare_private.telecom_funds set warn=(p_data->>'warn')::numeric,reserve=(p_data->>'reserve')::numeric,
    revision=gen_random_uuid() where provider_id=p_provider and revision::text=p_data->>'revision';
   if not found then raise exception 'تغيّرت الحدود، حدّث الصفحة'; end if;
  end if;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
   select provider_id,auth.uid(),'funds',provider_id,prior,jsonb_build_object('warn',warn,'reserve',reserve)
    from naturecare_private.telecom_funds where provider_id=p_provider;
 end if;
 perform naturecare_private.telecom_capacity(p_provider,true);
 return jsonb_build_object('ok',true);
end $$;

revoke all on function naturecare_private.telecom_home(),naturecare_private.telecom_home_v2(),
 naturecare_private.captain_telecom_home_v2(),naturecare_private.telecom_alert(),
 naturecare_private.telecom_profile(text),naturecare_private.telecom_spend(integer,numeric,jsonb),
 naturecare_private.telecom_capacity(uuid,boolean),naturecare_private.telecom_filter(jsonb),
 naturecare_private.telecom_check_funds(),naturecare_private.telecom_pricing_panel(uuid),
 public.telecom_home(),public.telecom_home_v2(),public.captain_telecom_home_v2(),public.telecom_owner_subscribe(text,text,text),
 public.telecom_owner_targets(),public.telecom_expire_target(uuid),public.telecom_recheck_funds(text),public.telecom_save_limits(uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.telecom_home(),public.telecom_home_v2(),public.captain_telecom_home_v2(),
 public.telecom_owner_subscribe(text,text,text),public.telecom_save_limits(uuid,jsonb) to authenticated;
grant execute on function public.telecom_owner_targets(),public.telecom_expire_target(uuid),public.telecom_recheck_funds(text) to service_role;
notify pgrst,'reload schema';

-- Detect external usage and top-ups even while the console is closed. Preview
-- has no live connector or worker secrets. No job in disconnected databases.
do $$
begin
 if to_regclass('cron.job') is not null and to_regclass('vault.decrypted_secrets') is not null
   and exists(select from naturecare_private.telecom_connectors where live) then
  perform cron.schedule('naturecare-telecom-funds-v1','* * * * *',
    'select public.telecom_recheck_funds(null::text)');
 end if;
end $$;
