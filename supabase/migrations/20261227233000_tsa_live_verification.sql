-- Keep a single-use ticket and a single wallet lease for both kinds of work.
-- Deploy the compatible worker first. No payments, backfill, wallet or limit changes here.
alter table naturecare_private.tsa_settings
 add column lookup_ticket uuid, add column lookup_tx text, add column lookup_after timestamptz;
alter table naturecare_private.tsa_intents add column lookup_checked_at timestamptz;
create index tsa_due_claim on naturecare_private.tsa_intents(wallet,lookup_at)
 where status='pending' and claim is not null and attempts=0 and lookup_checked_at is null;

-- The cheap scheduler checks the gate, not the provider. Keep the existing idle
-- cadence. SKIP LOCKED avoids inverting the collector's settings -> intent locks.
create or replace function naturecare_private.tsa_tick() returns boolean
language plpgsql security definer set search_path='' as $$
declare endpoint text; ticket uuid:=gen_random_uuid(); s naturecare_private.tsa_settings;
 due boolean; fast boolean; at_time timestamptz:=clock_timestamp();
begin
 select * into s from naturecare_private.tsa_settings where id and enabled
   and coalesce(lease_until,'-infinity')<=at_time and coalesce(nonce_until,'-infinity')<=at_time;
 if not found then return false; end if;
 due:=coalesce(s.next_at,'-infinity')<=at_time and (
   coalesce(s.last_ok,'-infinity')<=at_time-interval '59 seconds' or s.last_error is not null or
   exists(select from naturecare_private.tsa_intents t where t.wallet=s.wallet and t.status='pending'));
 fast:=not due and (s.next_at>at_time+interval '5 seconds') and at_time>=coalesce(s.lookup_after,'-infinity') and s.gap_since is null and s.last_error is null
   and s.last_ok>at_time-interval '3 minutes' and exists(
    select from naturecare_private.tsa_intents t where t.wallet=s.wallet and t.status='pending'
     and t.claim is not null and t.lookup_at<=at_time and t.attempts=0 and t.lookup_checked_at is null and t.expires_at>at_time);
 if not due and not coalesce(fast,false) then return false; end if;
 if to_regclass('vault.decrypted_secrets') is null then return false; end if;
 perform 1 from naturecare_private.tsa_settings where id and enabled and wallet=s.wallet
   and coalesce(lease_until,'-infinity')<=at_time and coalesce(nonce_until,'-infinity')<=at_time
   and next_at is not distinct from s.next_at and lookup_after is not distinct from s.lookup_after
   for update skip locked;
 if not found then return false; end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict endpoint using 'tsa_project_url';
 if endpoint !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or endpoint is null then return false; end if;
 update naturecare_private.tsa_settings set nonce=case when due then ticket end,
   lookup_ticket=case when fast then ticket end,nonce_until=clock_timestamp()+interval '27 seconds'
   where id;
 perform net.http_post(url:=endpoint||'/functions/v1/tsa-incoming',body:='{}'::jsonb,
   headers:=jsonb_build_object('Content-Type','application/json',case when fast then 'x-tsa-lookup' else 'x-tsa-ticket' end,ticket),
   timeout_milliseconds:=45000);
 return true;
exception when others then return false;
end $$;

create or replace function public.tsa_take(p_ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s naturecare_private.tsa_settings; jobs jsonb; tx_id text; instant timestamptz:=clock_timestamp();
begin
 select * into s from naturecare_private.tsa_settings where id and enabled and nonce_until>=instant
   and (nonce=p_ticket or lookup_ticket=p_ticket) and coalesce(lease_until,'-infinity')<=instant for update;
 if not found then return null; end if;
 if s.lookup_ticket=p_ticket then
   if s.gap_since is not null or s.last_error is not null or s.last_ok is null or s.last_ok<=instant-interval '3 minutes'
     or s.lookup_after>instant or s.next_at<=instant+interval '5 seconds' then
     update naturecare_private.tsa_settings set lookup_ticket=null,nonce_until=null where id;
     return null;
   end if;
   select t.claim into tx_id from naturecare_private.tsa_intents t
    where t.wallet=s.wallet and t.status='pending' and t.claim is not null and t.attempts=0
     and t.lookup_at<=instant and t.lookup_checked_at is null and t.expires_at>instant order by t.lookup_at,t.id limit 1;
   if tx_id is null then
     update naturecare_private.tsa_settings set lookup_ticket=null,nonce_until=null where id;
     return null;
   end if;
   jobs:=jsonb_build_array(tx_id);
 else
   if s.next_at>instant then return null; end if;
   select coalesce(jsonb_agg(q.claim),'[]') into jobs from (
    select t.claim from naturecare_private.tsa_intents t where t.wallet=s.wallet and t.status='pending'
     and t.claim is not null and t.lookup_at<=instant group by t.claim order by min(t.lookup_at),t.claim limit 5) q;
 end if;
 update naturecare_private.tsa_settings set nonce=null,lookup_ticket=null,nonce_until=null,lease=gen_random_uuid(),
   lease_until=clock_timestamp()+case when tx_id is null then interval '55 seconds' else interval '18 seconds' end,
   next_at=case when tx_id is null then clock_timestamp()+interval '30 seconds' else next_at end,
   lookup_tx=tx_id,lookup_after=case when tx_id is not null then clock_timestamp()+interval '1 second' else lookup_after end
   where id returning * into s;
 return jsonb_build_object('wallet',s.wallet,'lease',s.lease,'claims',jobs,'lookup_only',tx_id is not null);
end $$;

-- Only the service can finish a lease. An isolated lookup does not advance the
-- history cursor or its success time. Never use a single lookup to outrun a
-- conflicting code, an overlapping personal remittance or a gap in history.
create function naturecare_private.tsa_direct_result(s naturecare_private.tsa_settings, data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare v jsonb; x text:=s.lookup_tx; wait_until timestamptz; observed boolean;
begin
 update naturecare_private.tsa_settings set lease=null,lease_until=null,lookup_tx=null where id;
 if data->>'error' is not null then
   wait_until:=clock_timestamp()+make_interval(secs=>least(86400,greatest(30,(data->>'retry')::int)));
   update naturecare_private.tsa_settings set lookup_after=wait_until,
     next_at=case when data->>'error'='limited' then greatest(next_at,wait_until) else next_at end where id;
   update naturecare_private.tsa_intents set lookup_at=wait_until where wallet=s.wallet and status='pending' and claim=x;
   return true;
 end if;
 if data->>'wallet' is distinct from s.wallet or data->'lookup_only' is distinct from 'true'::jsonb
    or data->'rows' is distinct from '[]'::jsonb or jsonb_array_length(data->'lookups') is distinct from 1
    or data#>>'{lookups,0,tx}' is distinct from x then raise exception 'wrong lookup'; end if;
 v:=data#>'{lookups,0,row}';
 if v='null'::jsonb then
   update naturecare_private.tsa_intents set attempts=attempts+1,lookup_checked_at=clock_timestamp(),lookup_at=clock_timestamp()+interval '5 seconds'
    where wallet=s.wallet and claim=x and status='pending' and attempts=0;
   return true;
 end if;
 if v->>'tx' is distinct from x or jsonb_typeof(v->'note') is distinct from 'string' then raise exception 'invalid lookup'; end if;
 if s.last_error is not null or s.gap_since is not null or not naturecare_private.tsa_enabled() then return true; end if;
 -- A lookup already observed in a continuous history can go through the normal
 -- locked comparison right away. Never let a foreign claim trigger a coded
 -- payment or a personal captain payment. Otherwise await the shared history.
 select exists(select from naturecare_private.tsa_incoming b where b.wallet=s.wallet and b.tx=x
   and b.note='' and b.used_by is null and b.reason is distinct from 'conflict') into observed;
 if observed and v->>'note'='' and not exists(
   select from naturecare_private.tsa_intents t where t.wallet=s.wallet and t.kind='captain'
     and t.status in ('pending','review') and t.target->>'personal_sender'=v->>'sender')
   and exists(select from naturecare_private.tsa_intents t where t.wallet=s.wallet and t.claim=x and t.status='pending'
     and (v->>'at')::timestamptz between date_trunc('second',t.created_at) and t.expires_at) then
   perform naturecare_private.tsa_observe(s.wallet,v);
   update naturecare_private.tsa_intents set status='review',reason='no_code',attempts=attempts+1
     where wallet=s.wallet and claim=x and status='pending';
 else
   -- Keep the regular lookup due: the history worker re-reads both sources.
   update naturecare_private.tsa_intents set lookup_checked_at=clock_timestamp()
    where wallet=s.wallet and claim=x and status='pending' and attempts=0;
 end if;
 return true;
end $$;
revoke all on function naturecare_private.tsa_direct_result(naturecare_private.tsa_settings,jsonb) from public,anon,authenticated,service_role;

do $patch$
declare fn regprocedure:='public.tsa_finish(uuid,jsonb)'::regprocedure;
 src text:=pg_get_functiondef(fn); needle text:='update naturecare_private.tsa_settings set lease=null,lease_until=null where id;';
begin
 if cardinality(string_to_array(src,needle)) is distinct from 2 then raise exception 'unexpected collector'; end if;
 execute replace(src,needle,$branch$if s.lookup_tx is not null then return naturecare_private.tsa_direct_result(s,p_data); end if;
 if p_data ? 'lookup_only' then raise exception 'unexpected lookup'; end if;
 $branch$||needle);
end $patch$;

-- A wake-up follows only the authorized transition; a repeat tap or a read
-- never creates work. The next tick recovers a busy lock or a missed wake.
create function naturecare_private.tsa_wake() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.tsa_tick();
 return null;
end $$;
revoke all on function naturecare_private.tsa_wake() from public,anon,authenticated,service_role;
create trigger tsa_wake after update of reported_at,claim on naturecare_private.tsa_intents
 for each row when (new.status='pending' and
   ((old.reported_at is null and new.reported_at is not null) or (old.claim is null and new.claim is not null)))
 execute function naturecare_private.tsa_wake();

-- Only the existing private topics receive an invalidation, with no intent
-- identifier or payment data. On a sale route to the current parties only.
create function naturecare_private.tsa_signal() returns trigger
language plpgsql security definer set search_path='' as $$
declare seller uuid; cap uuid;
begin
 if naturecare_private.live_signals_off() then return null; end if;
 if new.kind='deposit' then seller:=new.actor;
 elsif new.kind='captain' then
   select id into cap from public.captains where id=(new.target->>'subject')::uuid and active and auth_user_id=new.actor;
 elsif new.kind='sale' then
   select case when o.membership_id is null and o.seller_role='supervisor' then o.seller_auth_id
     else m.auth_user_id end,o.captain_id into seller,cap
     from public.orders o left join public.marketer_memberships m on m.id=o.membership_id and m.status='approved'
     where o.id=new.order_id and o.tsa_managed;
 end if;
 if seller is not null then perform naturecare_private.live_enqueue('seller:'||seller,'tsa',null,null); end if;
 if cap is not null then perform naturecare_private.live_enqueue('captain:'||cap,'tsa',null,null); end if;
 return null;
end $$;
revoke all on function naturecare_private.tsa_signal() from public,anon,authenticated,service_role;
create trigger tsa_signal after update on naturecare_private.tsa_intents
 for each row when (old.status is distinct from new.status or old.reported_at is distinct from new.reported_at
    or old.claim is distinct from new.claim or old.lookup_checked_at is distinct from new.lookup_checked_at)
 execute function naturecare_private.tsa_signal();

-- Display a server-relative estimate only. No account identifiers, absolute
-- scheduler timestamps, claim, transaction evidence or other users' state.
do $patch$
declare fn regprocedure:='naturecare_private.tsa_view(naturecare_private.tsa_intents)'::regprocedure;
 src text:=pg_get_functiondef(fn); needle text:=$old$'source',i.target->>'source','amount',i.amount,$old$;
begin
 if cardinality(string_to_array(src,needle)) is distinct from 2 then raise exception 'unexpected payment view'; end if;
 execute replace(src,needle,needle||$add$
 'verification',case when i.status='pending' and (i.reported_at is not null or i.claim is not null) then
   (select jsonb_build_object(
    'stage',case when not naturecare_private.tsa_enabled() then 'delayed'
      when i.claim is not null and i.attempts=0 and i.lookup_checked_at is null then 'lookup'
      when s.lease_until>now() and s.lookup_tx is null then 'reading'
      else 'waiting' end,
    'next_seconds',case when naturecare_private.tsa_enabled() then
      greatest(0,ceil(extract(epoch from s.next_at-now())))::int end)
    from naturecare_private.tsa_settings s where s.id) end,$add$);
end $patch$;
