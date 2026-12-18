begin;
set local lock_timeout='5s';

-- Only the operator loads verified snapshots. No names, phones or destinations come from the HTTP request.
create table naturecare_private.marketer_transfer_runs (
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users(id),
 started_at timestamptz not null, captured_at timestamptz not null, finished_at timestamptz,
 source_count integer not null check(source_count>0), source_high bigint not null check(source_high>0),
 fingerprint text not null unique check(fingerprint ~ '^[0-9a-f]{64}$'),
 approved_at timestamptz, eligible_high bigint, verified_high bigint, last_source bigint, last_success_at timestamptz,
 check(started_at<=captured_at and (finished_at is null or finished_at>=captured_at))
);
create unique index marketer_transfer_single_run on naturecare_private.marketer_transfer_runs ((true)) where finished_at is null;

create table naturecare_private.marketer_transfer_batches (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references naturecare_private.marketer_transfer_runs,
 unique(run_id,id), ticket_hash text unique check(ticket_hash ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz not null default clock_timestamp(), deadline timestamptz not null,
 claimed_at timestamptz, ended_at timestamptz, expected integer not null check(expected between 1 and 25),
 linked integer not null default 0 check(linked between 0 and expected),
 check(deadline>issued_at and deadline<=issued_at+interval '15 minutes'),
 check(ticket_hash is null or (claimed_at is null and ended_at is null))
);
create table naturecare_private.marketer_transfer_rows (
 run_id uuid not null references naturecare_private.marketer_transfer_runs,
 source_id bigint not null check(source_id>0), primary key(run_id,source_id),
 source_team bigint, team_id uuid, province_id uuid, raw_province text,
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 name text, phone text, decision text not null check(decision in ('excluded','review','existing','ready','issued','linked','verified')),
 reason text, batch_id uuid, foreign key(run_id,batch_id) references naturecare_private.marketer_transfer_batches(run_id,id),
 request_id uuid unique, user_id uuid unique, member_id uuid unique, marketer_id uuid unique,
 linked_at timestamptz, verified_at timestamptz,
 check(case when decision in ('excluded','review','existing') then reason is not null
      else source_team is not null and team_id is not null and province_id is not null
       and name is not null and length(btrim(name)) between 1 and 120 and phone is not null and phone ~ '^09[0345689][0-9]{7}$' end),
 check(decision not in ('issued','linked','verified') or (batch_id is not null and request_id is not null)),
 check((decision in ('linked','verified'))=(user_id is not null)),
 check(decision not in ('linked','verified') or (member_id is not null and marketer_id is not null and linked_at is not null)),
 check((decision='verified')=(verified_at is not null))
);
-- All retries and future snapshots must preserve the first successful source mapping.
create unique index marketer_transfer_once on naturecare_private.marketer_transfer_rows(source_id)
 where decision in ('issued','linked','verified');
create unique index marketer_transfer_run_phone on naturecare_private.marketer_transfer_rows(run_id,phone)
 where decision in ('ready','issued','linked','verified');
create index marketer_transfer_batch_rows on naturecare_private.marketer_transfer_rows(batch_id);
alter table naturecare_private.marketer_transfer_runs enable row level security;
alter table naturecare_private.marketer_transfer_batches enable row level security;
alter table naturecare_private.marketer_transfer_rows enable row level security;
revoke all on naturecare_private.marketer_transfer_runs,naturecare_private.marketer_transfer_batches,
 naturecare_private.marketer_transfer_rows from public,anon,authenticated,service_role;

-- The existing worker accepts just a single-use ticket and creates a passwordless identity with protected app metadata.
create or replace function public.claim_staff_transfer(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; b naturecare_private.marketer_transfer_batches;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '[]'::jsonb; end if;
 update naturecare_private.marketer_transfer_batches q set ticket_hash=null,claimed_at=clock_timestamp()
 where q.ticket_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and q.ended_at is null
   and q.claimed_at is null and q.deadline>clock_timestamp() and exists(
    select from naturecare_private.marketer_transfer_runs r join public.subscription_owners o on o.user_id=r.actor and o.active
    where r.id=q.run_id and r.approved_at is not null and r.finished_at is null)
 returning q.* into b;
 if found then
   select jsonb_agg(jsonb_build_object('request',request_id,'name',name,'phone',phone,'role','marketer') order by source_id)
     into result from naturecare_private.marketer_transfer_rows where batch_id=b.id and decision='issued';
   if coalesce(jsonb_array_length(result),0)<>b.expected then raise exception 'دفعة غير مكتملة'; end if;
   return result;
 end if;
 with picked as (
   update naturecare_private.transfer_people t set claimed=true,token=null
    where token=p_token and not claimed and deadline>now() and user_id is null
   returning t.request_id,t.name,t.phone,t.sales_key
 )
 select jsonb_agg(jsonb_build_object('request',request_id,'name',name,'phone',phone,'role',
    case when sales_key is null then 'supervisor' else 'manager' end)) into result from picked;
 return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function public.claim_staff_transfer(text) from public,anon,authenticated;
grant execute on function public.claim_staff_transfer(text) to service_role;

-- Do not depend on browser-supplied identity data. Resolve the admin-approved assignment again at commit.
create function naturecare_private.link_transferred_marketer(p_user uuid,p_request uuid,p_email text,p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare p naturecare_private.marketer_transfer_rows; b naturecare_private.marketer_transfer_batches;
 actor_id uuid; supervisor uuid; province text; canonical text; mid uuid; membership uuid:=gen_random_uuid(); linked_time timestamptz;
begin
 select * into p from naturecare_private.marketer_transfer_rows
   where request_id=p_request and decision='issued' and user_id is null for update;
 if not found or p_email is distinct from p.phone||'@sales.naturecare.local'
   or (p_name is not null and p_name is distinct from p.name)
   then raise exception 'بيانات النقل غير متطابقة'; end if;
 select * into b from naturecare_private.marketer_transfer_batches
   where id=p.batch_id and run_id=p.run_id and claimed_at is not null and ended_at is null
   and linked<expected and deadline>clock_timestamp() for update;
 if not found then raise exception 'دفعة غير معتمدة'; end if;
 select r.actor into actor_id from naturecare_private.marketer_transfer_runs r
   join public.subscription_owners o on o.user_id=r.actor and o.active
   where r.id=p.run_id and r.finished_at is null and r.approved_at is not null for share of r,o;
 if not found then raise exception 'نقل غير معتمد'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketer-phone:'||p.phone,0));
 select t.supervisor_auth_id into supervisor from naturecare_private.transfer_teams x join public.sales_teams t on t.id=x.team_id
   join naturecare_private.transfer_people s on s.supervisor_key=x.supervisor_key and s.user_id=t.supervisor_auth_id
   where x.source_id=p.source_team and x.hold is null and t.active and t.id=p.team_id
   and naturecare_private.leader_account_ok(s.user_id) for share of x,t,s;
 if not found then raise exception 'تعذّر إثبات الفريق المنقول أو مشرفته'; end if;
 select name into province from public.delivery_provinces where id=p.province_id and active for share;
 if not found then raise exception 'راجع المحافظة'; end if;
 canonical:=public.canonical_syrian_mobile(p.phone);
 -- Normal local aliases match exactly. Only unusual or historic formats require full normalization.
 if canonical is null
   or exists(select from naturecare_private.staff_accounts where phone=p.phone or user_id=p_user)
   or exists(select from public.captains where public.canonical_syrian_mobile(phone,true,true)=canonical or auth_user_id=p_user)
   or exists(select from public.marketer_memberships m where
      case when m.phone like '09________' and m.phone !~ '[^0-9]' then m.phone=p.phone
      else public.canonical_syrian_mobile(m.phone,true,true)=canonical end)
   or exists(select from public.marketers m where
      case when m.phone like '09________' and m.phone !~ '[^0-9]' then m.phone=p.phone
      else public.canonical_syrian_mobile(m.phone,true,true)=canonical end)
   or exists(select from public.customer_accounts c where public.canonical_syrian_mobile(c.phone,true,true)=canonical)
   or exists(select from auth.users u where u.id<>p_user and (
      (u.phone is not null and public.canonical_syrian_mobile(u.phone,true,true)=canonical) or
      case when u.email ~ '^09[0-9]{8}@(sales[.]naturecare[.]local|captain[.]local)$'
       then u.email in (p_email,p.phone||'@captain.local')
       when split_part(lower(u.email),'@',2) in ('sales.naturecare.local','captain.local')
       then public.canonical_syrian_mobile(split_part(u.email,'@',1),true,true)=canonical else false end))
   or exists(select from naturecare_private.self_registrations where phone=p.phone and expires_at>now())
   or exists(select from naturecare_private.supervisor_registrations where phone=p.phone and expires_at>now())
   or exists(select from naturecare_private.marketer_phone_changes where new_phone=p.phone and expires_at>now())
   or exists(select from naturecare_private.staff_requests where details->>'phone'=p.phone and expires_at>now())
   or exists(select from naturecare_private.customer_signups where public.canonical_syrian_mobile(phone,true,true)=canonical and expires_at>now())
   then raise exception 'راجع تعارض رقم الموبايل'; end if;
 linked_time:=clock_timestamp();
 if linked_time>=b.deadline then raise exception 'انتهت مهلة النقل'; end if;
 insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
 values(p_user,p_request,actor_id,'marketer',p.name,p.phone,p.province_id);
 insert into public.marketers(name,phone,governorate,active) values(p.name,p.phone,province,true) returning id into mid;
 update naturecare_private.marketer_transfer_rows set decision='linked',member_id=membership,
   user_id=p_user,marketer_id=mid,linked_at=linked_time
   where run_id=p.run_id and source_id=p.source_id;
 -- The one-time capacity permit is issued and consumed in this transaction, including for teams below the cap.
 insert into naturecare_private.verified_membership_import(source_id,source_team,batch,member_id,account_id,
   seller_id,team_id,supervisor_id,province_source)
 values(p.source_id,p.source_team,b.id,membership,p_user,mid,p.team_id,supervisor,coalesce(p.raw_province,province));
 insert into public.marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,decided_by,decided_at)
 values(membership,p_user,p.team_id,p.name,p.phone,p.province_id,'approved',mid,actor_id,linked_time);
 if not exists(select from naturecare_private.verified_membership_import where member_id=membership and linked_at is not null)
   then raise exception 'لم يتم توثيق ربط العضوية'; end if;
 update naturecare_private.marketer_transfer_batches set linked=linked+1,
   ended_at=case when linked+1=expected then clock_timestamp() end where id=b.id;
end $$;
revoke all on function naturecare_private.link_transferred_marketer(uuid,uuid,text,text) from public,anon,authenticated,service_role;

create or replace function naturecare_private.activate_staff_transfer() returns trigger language plpgsql security definer set search_path='' as $$
declare p naturecare_private.transfer_people; parent uuid; province_id uuid; job text;
begin
 if new.raw_app_meta_data->>'sales_role'='marketer' then
   perform naturecare_private.link_transferred_marketer(new.id,(new.raw_app_meta_data->>'nc_transfer')::uuid,
     new.email,new.raw_user_meta_data->>'name');
   return new;
 end if;
 perform pg_advisory_xact_lock(61372,1);
 select * into p from naturecare_private.transfer_people
  where request_id=(new.raw_app_meta_data->>'nc_transfer')::uuid and user_id is null and claimed and deadline>now() for update;
 if not found or not exists(select from public.subscription_owners where user_id=p.actor and active) then raise exception 'دفعة غير معتمدة'; end if;
 job:=case when p.sales_key is null then 'supervisor' else 'manager' end;
 if new.email is distinct from p.phone||'@sales.naturecare.local' or new.raw_app_meta_data->>'sales_role' is distinct from job
    or (new.raw_user_meta_data ? 'name' and new.raw_user_meta_data->>'name' is distinct from p.name) then raise exception 'تغيّرت بيانات الهوية'; end if;
 perform naturecare_private.check_staff_phone(new.id,p.phone);
 if p.parent_key is not null then
   select sp.user_id into parent from naturecare_private.transfer_people g join naturecare_private.sales_profiles sp using(user_id)
    where g.sales_key=p.parent_key and sp.general_id is null and naturecare_private.leader_account_ok(g.user_id);
   if parent is null then raise exception 'تحتاج مديرة عامة مفعّلة'; end if;
 end if;
 select min(id::text)::uuid into province_id from public.delivery_provinces where name=p.province and active having count(*)=1;
 insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
 values(new.id,p.request_id,p.actor,job,p.name,p.phone,province_id);
 if p.sales_key is not null then
  insert into naturecare_private.sales_profiles(user_id,general_id,assigned_by) values(new.id,parent,p.actor);
 end if;
 update naturecare_private.transfer_people set user_id=new.id,deadline=null,claimed=false where supervisor_key=p.supervisor_key;
 return new;
end $$;
revoke all on function naturecare_private.activate_staff_transfer() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
