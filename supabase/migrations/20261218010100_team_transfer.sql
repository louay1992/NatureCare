begin;
-- Only a database operator can import verified source rows. No source data or credentials in migrations.
create table naturecare_private.transfer_people(
 supervisor_key bigint primary key check(supervisor_key>0),
 sales_key bigint unique check(sales_key>0), parent_key bigint references naturecare_private.transfer_people(sales_key),
 name text not null check(length(btrim(name)) between 1 and 120), phone text unique not null check(phone ~ '^09[0-9]{8}$'),
 province text, margin numeric check(margin between 0 and 1000 and round(margin,2)=margin),
 actor uuid not null references auth.users(id), user_id uuid unique references naturecare_private.staff_accounts(user_id),
 request_id uuid unique not null default gen_random_uuid(), token text, deadline timestamptz, claimed boolean default false not null,
 check(parent_key is null or (sales_key is not null and parent_key<>sales_key))
);
create table naturecare_private.transfer_teams(
 source_id bigint primary key check(source_id>0), name text not null check(length(btrim(name)) between 1 and 120),
 original_code text unique not null, replacement_code text unique check(replacement_code ~ '^[1-9][0-9]{5}$'),
 member_percent numeric, sales_key bigint references naturecare_private.transfer_people(sales_key),
 general_key bigint references naturecare_private.transfer_people(sales_key),
 supervisor_key bigint, hold text, team_id uuid unique references public.sales_teams(id),
 check(general_key is null or general_key<>sales_key)
);
create index transfer_team_supervisors on naturecare_private.transfer_teams(supervisor_key);
create index transfer_claim on naturecare_private.transfer_people(token) where token is not null;
revoke all on naturecare_private.transfer_people,naturecare_private.transfer_teams from public,anon,authenticated,service_role;

-- A single-use, short-lived batch handle is issued in the database and consumed by the worker.
-- Bound to the project by the caller. The worker cannot supply or change any fields.
create function public.claim_staff_transfer(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return '[]'::jsonb; end if;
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

create function naturecare_private.activate_staff_transfer() returns trigger language plpgsql security definer set search_path='' as $$
declare p naturecare_private.transfer_people; parent uuid; province_id uuid; job text;
begin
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
create trigger nc_staff_transfer after insert on auth.users for each row
 when(new.raw_app_meta_data ? 'nc_transfer') execute function naturecare_private.activate_staff_transfer();

-- GoTrue can add the protected application metadata after the insert in the same transaction.
create trigger nc_staff_transfer_metadata after update of raw_app_meta_data on auth.users for each row
 when(new.raw_app_meta_data ? 'nc_transfer' and not coalesce(old.raw_app_meta_data ? 'nc_transfer',false))
 execute function naturecare_private.activate_staff_transfer();

-- Finalizing never updates an existing team, payment, membership, or order. Editing the holding rows is private.
create function naturecare_private.finish_team_transfer(p_id bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare t naturecare_private.transfer_teams; s naturecare_private.transfer_people; manager uuid; gm uuid;
 a naturecare_private.sales_profiles; code text; dest uuid;
begin
 perform pg_advisory_xact_lock(61372,1);
 perform pg_advisory_xact_lock(61374,1);
 select * into strict t from naturecare_private.transfer_teams where source_id=p_id for update;
 if t.team_id is not null then return t.team_id; end if;
 if t.hold is not null then raise exception 'الفريق قيد المراجعة'; end if;
 select * into strict s from naturecare_private.transfer_people where supervisor_key=t.supervisor_key for share;
 select user_id into manager from naturecare_private.transfer_people where sales_key=t.sales_key;
 select user_id into gm from naturecare_private.transfer_people where sales_key=t.general_key;
 if s.user_id is null or not naturecare_private.leader_account_ok(s.user_id)
   or not exists(select from naturecare_private.staff_accounts where user_id=s.user_id and phone=s.phone and name=s.name)
   then raise exception 'لا يمكن اعتماد المشرفة'; end if;
 if t.sales_key is null then
   -- Explicit personal team. No paid manager or secondary recipient.
   if t.general_key is not null or s.sales_key is null or not exists(
      select from naturecare_private.sales_profiles where user_id=s.user_id and general_id is null)
      then raise exception 'لا يمكن اعتماد التعيين'; end if;
 else
   select * into a from naturecare_private.sales_profiles where user_id=manager;
   if not found or a.general_id is distinct from gm or (t.general_key is not null and gm is null)
     or s.user_id=manager or s.user_id=gm or not naturecare_private.leader_account_ok(manager)
     or (gm is not null and not naturecare_private.leader_account_ok(gm))
     then raise exception 'لا يمكن اعتماد التعيين'; end if;
 end if;
 code:=upper(t.original_code);
 if t.replacement_code is not null then
   if code ~ '^[A-Z0-9]{6,24}$' and not naturecare_private.code_taken(code)
     then raise exception 'كود الفريق الأصلي متاح'; end if;
   code:=t.replacement_code;
 end if;
 if code !~ '^[A-Z0-9]{6,24}$' or naturecare_private.code_taken(code) then raise exception 'راجع كود الفريق'; end if;
 if not exists(select from public.commerce_settings where id and s.margin between supervisor_min and supervisor_max)
   then raise exception 'راجع نسبة المشرفة'; end if;
 insert into public.sales_teams(name,join_code,supervisor_auth_id,default_margin,manager_id,deputy_id,active,
   leader_assignment_id,leader_shares_swapped,dual_leadership,created_at)
 values(t.name,code,s.user_id,s.margin,manager,gm,true,a.assignment_id,false,false,clock_timestamp()) returning id into dest;
 insert into naturecare_private.supervisor_profiles(user_id,primary_team_id) values(s.user_id,dest) on conflict(user_id) do nothing;
 update naturecare_private.transfer_teams set team_id=dest where source_id=p_id;
 return dest;
end $$;
revoke all on function naturecare_private.activate_staff_transfer(),naturecare_private.finish_team_transfer(bigint) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
