-- Temporary first-login presentation. An owner preview changes only presentation,
-- never phone verification, role, membership or the ordinary sign-in path.
create table naturecare_private.transition_settings (
 singleton boolean primary key default true check(singleton),
 revision int not null default 0,
 channels text[] not null default '{}',
 starts_at timestamptz, ends_at timestamptz,
 preview_tag text, preview_until timestamptz, actor uuid, changed_at timestamptz,
 check(channels <@ array['web','supervisor','marketer']),
 check(starts_at is null or ends_at is null or starts_at < ends_at)
);
insert into naturecare_private.transition_settings default values;
create table naturecare_private.transition_progress (
 account_id uuid primary key references auth.users(id) on delete cascade,
 first_entry timestamptz, password_set timestamptz
);
create table naturecare_private.transition_help (
 id uuid primary key default gen_random_uuid(), phone text not null,
 created_at timestamptz not null default now(), closed_at timestamptz, closed_by uuid
);
create unique index transition_pending on naturecare_private.transition_help(phone) where closed_at is null;
alter table naturecare_private.otp_challenges add column transition_channel text;
alter table naturecare_private.transition_settings enable row level security;
alter table naturecare_private.transition_progress enable row level security;
alter table naturecare_private.transition_help enable row level security;
revoke all on naturecare_private.transition_settings,naturecare_private.transition_progress,naturecare_private.transition_help from public,anon,authenticated,service_role;

create function public.sales_login_mode(p_channel text,p_device text default null)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_channel in ('web','marketer','supervisor') and (
  (p_channel=any(s.channels) and (s.starts_at is null or s.starts_at<=now()) and (s.ends_at is null or s.ends_at>now()))
  or (s.preview_until>now() and p_device ~ '^[0-9a-f]{64}$' and
   s.preview_tag=left(encode(sha256(convert_to(p_device,'UTF8')),'hex'),20)
   and exists(select from public.subscription_owners o where o.user_id=s.actor and o.active))),false)
 from naturecare_private.transition_settings s where singleton
$$;

-- Same delivery and limits for every valid phone. Don't publish the underlying purpose.
create function public.transition_start(p_channel text,p_device text,p_phone text,p_client text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 cfg naturecare_private.otp_settings; ch naturecare_private.otp_challenges;
 uid uuid; token text; purpose_key text;
begin
 if not coalesce(public.sales_login_mode(p_channel,p_device),false) then return '{"ok":false,"code":"mode_off"}'; end if;
 if p_phone is null or p_phone !~ '^09[0-9]{8}$' or p_client is null or length(p_client) not between 16 and 128 then return '{"ok":false,"code":"invalid"}'; end if;
 perform pg_catalog.pg_advisory_xact_lock(61372,9);
 select * into strict cfg from naturecare_private.otp_settings where id;
 delete from naturecare_private.otp_challenges where created_at<now()-interval '2 days';
 if (select count(*) from naturecare_private.otp_challenges where phone=p_phone and created_at>now()-interval '1 hour')>=cfg.phone_hourly
 or (select count(*) from naturecare_private.otp_challenges where client_key=p_client and created_at>now()-interval '1 hour')>=cfg.client_hourly
 then return '{"ok":false,"code":"limit"}'; end if;
 select a.user_id into uid from naturecare_private.staff_accounts a join auth.users u on u.id=a.user_id where a.phone=p_phone and naturecare_private.otp_sales_phone(a.user_id)=p_phone
   and (u.banned_until is null or u.banned_until<=now());
 purpose_key:=case when uid is null then 'register' else 'reset' end;
 update naturecare_private.otp_challenges set expires_at=now() where phone=p_phone and purpose in ('register','reset') and verified_at is null and expires_at>now();
 token:=naturecare_private.otp_new_code(cfg);
 insert into naturecare_private.otp_challenges(purpose,phone,user_id,code_hash,channel,client_key,expires_at,transition_channel)
 values(purpose_key,p_phone,uid,'',case when cfg.provider='whatsapp' then 'whatsapp' else 'sms' end,p_client,now()+cfg.code_ttl,p_channel)
 returning * into ch;
 update naturecare_private.otp_challenges set code_hash=naturecare_private.otp_hash(ch.id::text||token) where id=ch.id;
 return naturecare_private.otp_reply(ch,cfg,token);
end $$;

create function naturecare_private.was_imported(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from naturecare_private.transfer_people where user_id=p_id)
 or exists(select from naturecare_private.verified_membership_import where account_id=p_id and linked_at is not null)
$$;
revoke all on function naturecare_private.was_imported(uuid) from public,anon,authenticated,service_role;

-- A verified session predating this release must not be sent through initial setup.
insert into naturecare_private.transition_progress(account_id,first_entry)
select user_id,min(verified_at) from naturecare_private.otp_verified_sessions
where test_window is null and naturecare_private.was_imported(user_id) group by user_id;

create function public.transition_route(p_ticket text,p_help boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ch naturecare_private.otp_challenges; a naturecare_private.staff_accounts; team text; first_use boolean;
begin
 select * into ch from naturecare_private.otp_challenges where ticket_hash=naturecare_private.otp_hash(p_ticket)
   and transition_channel is not null and verified_at is not null and ticket_expires_at>clock_timestamp()
   and test_window is null and used_at is null and claimed_at is null for update;
 if not found then return '{"ok":false,"code":"expired"}'; end if;
 if p_help then
   insert into naturecare_private.transition_help(phone) values(ch.phone) on conflict do nothing;
   update naturecare_private.otp_challenges set ticket_expires_at=now() where id=ch.id;
   return '{"step":"sent"}';
 end if;
 if ch.purpose='register' then
   if public.canonical_syrian_mobile(ch.phone,false) is null
    or exists(select from naturecare_private.staff_accounts where public.canonical_syrian_mobile(phone,true,true)=public.canonical_syrian_mobile(ch.phone,true,true))
    or exists(select from public.captains where public.canonical_syrian_mobile(phone,true,true)=public.canonical_syrian_mobile(ch.phone,true,true))
    or exists(select from auth.users where email in (ch.phone||'@sales.naturecare.local',ch.phone||'@captain.local'))
    then return '{"step":"help"}'; end if;
   return '{"step":"new"}';
 end if;
 select * into a from naturecare_private.staff_accounts where user_id=ch.user_id and phone=ch.phone;
 if not found or naturecare_private.otp_sales_phone(ch.user_id) is distinct from ch.phone
    or exists(select from auth.users u where u.id=ch.user_id and u.banned_until>now()) then return '{"step":"help"}'; end if;
 if ch.transition_channel='supervisor' and a.role<>'supervisor' then return '{"step":"other"}'; end if;
 first_use:=naturecare_private.was_imported(a.user_id)
   and not exists(select from naturecare_private.transition_progress where account_id=a.user_id)
   and not exists(select from naturecare_private.otp_verified_sessions where user_id=a.user_id and test_window is null);
 if not first_use then return '{"step":"password"}'; end if;
 if a.role='marketer' then
   select t.name into team from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id
    join public.marketers mk on mk.id=m.marketer_id where m.auth_user_id=a.user_id and m.status='approved' and t.active and mk.active;
   if team is null then return '{"step":"help"}'; end if;
 else
   select t.name into team from naturecare_private.supervisor_profiles p join public.sales_teams t on t.id=p.primary_team_id
    where p.user_id=a.user_id and t.supervisor_auth_id=a.user_id and t.active;
   if team is null then
     select t.name into team from public.sales_teams t where t.active and
       (t.supervisor_auth_id=a.user_id or t.manager_id=a.user_id or t.deputy_id=a.user_id) order by t.team_no limit 1;
   end if;
   if team is null and a.role='supervisor' then return '{"step":"help"}'; end if;
 end if;
 return jsonb_build_object('step','activate','name',split_part(trim(a.name),' ',1),'team',team,'role',a.role);
end $$;

-- Existing sign-ins use the verified ticket only after password authentication.
create function public.transition_claim(p_ticket text,p_user uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ch naturecare_private.otp_challenges;
begin
 select * into ch from naturecare_private.otp_challenges where ticket_hash=naturecare_private.otp_hash(p_ticket)
   and user_id=p_user and purpose='reset' and transition_channel is not null and verified_at is not null
   and test_window is null and ticket_expires_at>now() and claimed_at is null for update;
 if not found or not naturecare_private.otp_live_session(p_user,p_session)
   or naturecare_private.otp_sales_phone(p_user) is distinct from ch.phone then return '{"ok":false,"code":"invalid"}'; end if;
 if ch.used_at is null then
   update naturecare_private.otp_challenges set used_at=now() where id=ch.id;
 end if;
 return public.marketer_otp_claim(p_ticket,p_user,p_session);
end $$;

-- Record successful password setup separately from first workspace entry.
create function public.transition_password_set(p_user uuid)
returns void language sql security definer set search_path='' as $$
 insert into naturecare_private.transition_progress(account_id,password_set)
 select p_user,now() where naturecare_private.was_imported(p_user)
 on conflict(account_id) do update set password_set=excluded.password_set
$$;
create function public.transition_entered() returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not naturecare_private.otp_live_session(uid,(auth.jwt()->>'session_id')::uuid)
   or naturecare_private.otp_sales_phone(uid) is null
   or not exists(select from naturecare_private.otp_verified_sessions v where v.user_id=uid
    and v.session_id=(auth.jwt()->>'session_id')::uuid and v.test_window is null)
   or not naturecare_private.was_imported(uid) then return; end if;
 insert into naturecare_private.transition_progress as p(account_id,first_entry) values(uid,now())
 on conflict(account_id) do update set first_entry=excluded.first_entry where p.first_entry is null;
end $$;

revoke all on function public.sales_login_mode(text,text),public.transition_start(text,text,text,text),
 public.transition_route(text,boolean),public.transition_claim(text,uuid,uuid),public.transition_password_set(uuid),
 public.transition_entered() from public,anon,authenticated,service_role;
grant execute on function public.sales_login_mode(text,text) to anon,authenticated;
grant execute on function public.transition_start(text,text,text,text),public.transition_route(text,boolean),
 public.transition_claim(text,uuid,uuid),public.transition_password_set(uuid) to service_role;
grant execute on function public.transition_entered() to authenticated;

-- Only the owner sees cohort counts and verified help requests. A manager with
-- several teams counts once overall and once in each relevant team breakdown.
create function public.owner_transition_report()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare report jsonb;
begin
 if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then raise sqlstate 'PT403' using message='OWNER_ONLY'; end if;
 with cohort as materialized (
  select a.user_id,a.role,p.first_entry,m.team_id from (
   select account_id as uid,team_id from naturecare_private.verified_membership_import where linked_at is not null
   union all select user_id,null::uuid from naturecare_private.transfer_people where user_id is not null
  ) m join naturecare_private.staff_accounts a on a.user_id=m.uid
  left join naturecare_private.transition_progress p on p.account_id=m.uid
 ), roles as (
  select role,count(*) total,count(first_entry) entered from cohort group by role
 ), assigned as (
  select team_id,user_id from cohort where team_id is not null
  union select id,supervisor_auth_id from public.sales_teams
  union select id,manager_id from public.sales_teams
  union select id,deputy_id from public.sales_teams
 ), teams as (
  select t.team_no,t.name,count(*) total,count(c.first_entry) entered
  from assigned x join cohort c on c.user_id=x.user_id join public.sales_teams t on t.id=x.team_id
  join naturecare_private.transfer_teams tt on tt.team_id=t.id group by t.id
 ), pending as (
  select id,phone,created_at from naturecare_private.transition_help where closed_at is null order by created_at limit 50
 )
 select jsonb_build_object('total',(select count(*) from cohort),'entered',(select count(first_entry) from cohort),
  'roles',coalesce((select jsonb_agg(roles order by role) from roles),'[]'),
  'teams',coalesce((select jsonb_agg(teams order by team_no) from teams),'[]'),
  'requests',coalesce((select jsonb_agg(pending order by created_at) from pending),'[]'),
  'outstanding',(select count(*) from naturecare_private.transition_help where closed_at is null),
  'closed',(select count(*) from naturecare_private.transition_help where closed_at is not null),
  'failures',(select count(*) from naturecare_private.otp_challenges where transition_channel is not null
     and created_at>=now()-interval '24 hours' and verified_at is null and expires_at<=now()),
  'settings',to_jsonb(s)-'actor'-'singleton','at',now(),
  'active',(select coalesce(jsonb_agg(k),'[]') from unnest(s.channels) as k where public.sales_login_mode(k)))
 into report from naturecare_private.transition_settings s;
 return report;
end $$;

create function public.owner_transition_change(p_revision integer,p_action text,p_details jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare s naturecare_private.transition_settings; choices text[]; tag text; since timestamptz; until_at timestamptz;
begin
 perform owner_private.require_owner_mfa();
 if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then raise sqlstate 'PT403' using message='OWNER_ONLY'; end if;
 select * into strict s from naturecare_private.transition_settings where singleton for update;
 if p_revision is distinct from s.revision then raise sqlstate 'PT409' using message='تغيّرت الإعدادات. حدّث الصفحة.'; end if;
 if p_action='resolve' then
  update naturecare_private.transition_help set closed_by=auth.uid(),closed_at=now() where id=(p_details->>'id')::uuid and closed_at is null;
  if not found then raise sqlstate 'PT409' using message='أُغلق الطلب مسبقاً'; end if;
 elsif p_action='configure' then
  choices:=array(select distinct jsonb_array_elements_text(p_details->'channels'));
  since:=(p_details->>'start')::timestamptz;
  until_at:=(p_details->>'end')::timestamptz;
  if cardinality(choices)=0 or not choices <@ array['web','supervisor','marketer'] or
    (until_at is not null and until_at<=greatest(since,now())) or not coalesce(isfinite(since),true) or not coalesce(isfinite(until_at),true)
    then raise sqlstate 'PT400' using message='راجع المنصات والفترة'; end if;
  update naturecare_private.transition_settings set channels=choices,starts_at=since,ends_at=until_at,preview_tag=null,preview_until=null where singleton;
 elsif p_action='stop' then
  update naturecare_private.transition_settings set channels='{}',starts_at=null,ends_at=null,preview_tag=null,preview_until=null where singleton;
 elsif p_action='preview' then
  tag:=lower(p_details->>'tag');
  if tag is null or tag !~ '^[a-f0-9]{20}$' then raise sqlstate 'PT400' using message='معرّف الجهاز غير صالح'; end if;
  update naturecare_private.transition_settings set preview_tag=tag,preview_until=now()+interval '15 minutes' where singleton;
 elsif p_action='end_preview' then
  update naturecare_private.transition_settings set preview_tag=null,preview_until=null where singleton;
 else raise sqlstate 'PT400' using message='إجراء غير صالح'; end if;
 if p_action<>'resolve' then
   update naturecare_private.transition_settings set actor=auth.uid(),changed_at=now(),revision=revision+1 where singleton returning * into s;
 end if;
 insert into owner_private.admin_audit(actor_id,action,email,new_value)
 values(auth.uid(),'transition_'||p_action,coalesce(auth.jwt()->>'email',''),jsonb_build_object(
   'revision',s.revision,'channels',s.channels,'start',s.starts_at,'end',s.ends_at,'preview_until',s.preview_until,
   'request',case when p_action='resolve' then p_details->>'id' end));
end $$;
revoke all on function public.owner_transition_report(),public.owner_transition_change(integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.owner_transition_report(),public.owner_transition_change(integer,text,jsonb) to authenticated;
