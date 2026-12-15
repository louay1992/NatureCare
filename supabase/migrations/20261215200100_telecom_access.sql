-- Independent principals for telecom settlement. Never provision staff, console
-- permissions or admin rows. All business operations re-check the live session.
alter table naturecare_private.telecom_transfers
  add column panel_key uuid not null default gen_random_uuid() unique;

create table naturecare_private.telecom_members (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references naturecare_private.telecom_providers(id),
  user_id uuid unique references auth.users(id),
  email text not null unique check (email = lower(btrim(email)) and char_length(email) <= 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and email !~ '\.local$'),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  allow_payments boolean not null default false,
  allow_phone boolean not null default false,
  status text not null check (status in ('sending','invited','active','failed','disabled')),
  revision bigint not null default 1,
  invitation_id uuid not null unique default gen_random_uuid(),
  invited_by uuid not null,
  requested_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  send_token uuid, completed_token_hash text,
  check ((status = 'sending') = (send_token is not null)),
  check (status not in ('invited','active') or user_id is not null)
);
create index telecom_members_provider on naturecare_private.telecom_members(provider_id);
create table naturecare_private.telecom_setup_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  invitation_id uuid not null,
  password_version text not null
);
create table naturecare_private.telecom_audit (
  id bigint generated always as identity primary key,
  provider_id uuid not null references naturecare_private.telecom_providers(id),
  actor_id uuid not null,
  event text not null,
  target_id uuid not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create index telecom_audit_provider on naturecare_private.telecom_audit(provider_id,created_at desc,id desc);
alter table naturecare_private.telecom_members enable row level security;
alter table naturecare_private.telecom_setup_sessions enable row level security;
alter table naturecare_private.telecom_audit enable row level security;
revoke all on naturecare_private.telecom_members,naturecare_private.telecom_setup_sessions,
 naturecare_private.telecom_audit from public,anon,authenticated,service_role;

-- Check both directions, including invitations for business accounts not yet bound to Auth.
create function naturecare_private.telecom_conflict(p_email text,p_user uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from auth.users u where lower(u.email)=p_email and u.id is distinct from p_user)
    or exists(select 1 from public.admins where auth_user_id=p_user or lower(email)=p_email)
    or exists(select 1 from public.captains where auth_user_id=p_user or lower(email)=p_email)
    or exists(select 1 from public.subscription_admin_invites where auth_user_id=p_user or email=p_email)
    or exists(select 1 from public.subscription_owners where user_id=p_user)
    or exists(select 1 from public.marketer_memberships where auth_user_id=p_user)
    or exists(select 1 from public.customer_accounts where user_id=p_user)
    or exists(select 1 from naturecare_private.staff_accounts where user_id=p_user)
    or exists(select 1 from naturecare_private.ads_partner_members where user_id=p_user or lower(email)=p_email)
    or exists(select 1 from naturecare_private.ads_partner_invites where auth_user_id=p_user or email=p_email)
$$;

create function naturecare_private.telecom_guard_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare uid uuid := (to_jsonb(new)->>tg_argv[0])::uuid;
  em text := lower(btrim(to_jsonb(new)->>'email'));
begin
  if em is null then select lower(u.email) into em from auth.users u where u.id=uid; end if;
  if em is not null then perform pg_advisory_xact_lock(hashtextextended('telecom:'||em,0)); end if;
  if exists(select 1 from naturecare_private.telecom_members m where m.email=em or m.user_id=uid)
    or (tg_table_schema='auth' and exists(select 1 from naturecare_private.telecom_members where email=lower(to_jsonb(old)->>'email'))) then
    raise exception 'TELECOM_IDENTITY' using detail='يحتاج هذا الحساب إلى بريد وهوية مستقلين عن وسيط الاتصالات.';
  end if;
  return new;
end $$;
create trigger nc_telecom_identity before insert or update of user_id on naturecare_private.staff_accounts
  for each row execute function naturecare_private.telecom_guard_identity('user_id');
create trigger nc_telecom_identity before insert or update of auth_user_id,email on public.admins
  for each row execute function naturecare_private.telecom_guard_identity('auth_user_id');
create trigger nc_telecom_identity before insert or update of auth_user_id,email on public.captains
  for each row execute function naturecare_private.telecom_guard_identity('auth_user_id');
create trigger nc_telecom_identity before insert or update of auth_user_id,email on public.subscription_admin_invites
  for each row execute function naturecare_private.telecom_guard_identity('auth_user_id');
create trigger nc_telecom_identity before insert or update of user_id on public.subscription_owners
  for each row execute function naturecare_private.telecom_guard_identity('user_id');
create trigger nc_telecom_identity before insert or update of auth_user_id on public.marketer_memberships
  for each row execute function naturecare_private.telecom_guard_identity('auth_user_id');
create trigger nc_telecom_identity before insert or update of user_id on public.customer_accounts
  for each row execute function naturecare_private.telecom_guard_identity('user_id');
create trigger nc_telecom_identity before insert or update of user_id,email on naturecare_private.ads_partner_members
  for each row execute function naturecare_private.telecom_guard_identity('user_id');
create trigger nc_telecom_identity before insert or update of auth_user_id,email on naturecare_private.ads_partner_invites
  for each row execute function naturecare_private.telecom_guard_identity('auth_user_id');
create trigger nc_telecom_identity before update of email,phone on auth.users
  for each row when (lower(old.email) is distinct from lower(new.email) or coalesce(old.phone,'')<>coalesce(new.phone,''))
  execute function naturecare_private.telecom_guard_identity('id');

-- Includes revoked sessions and the short window before the mailer has bound
-- the new Auth identity. The email path can only DENY, never grant access.
create function public.is_telecom_session() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from naturecare_private.telecom_members m where m.user_id=auth.uid()
    or m.email=(select lower(u.email) from auth.users u where u.id=auth.uid()))
$$;
create or replace function public.current_business_auth_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id
        and (v.test_window is null or naturecare_private.otp_test_active(v.test_window)))
      or naturecare_private.otp_sales_phone(s.user_id) is null)
    and not exists (select 1 from public.customer_accounts c where c.user_id = s.user_id)
    and not public.is_telecom_session()
$$;
create or replace function public.enforce_subscription_request() returns void
language plpgsql stable security invoker set search_path = '' as $$
declare request_path text := pg_catalog.current_setting('request.path',true);
begin
  if current_user <> 'authenticated' then return; end if;
  if public.is_telecom_session() and coalesce(request_path,'') <> all(array['/rpc/telecom_setup_access',
      '/rpc/telecom_complete_setup','/rpc/telecom_access','/rpc/telecom_panel','/rpc/telecom_manage']) then
    raise sqlstate 'PT403' using message='TELECOM_SCOPE', detail='هذا الطلب غير متاح لحساب وسيط الاتصالات.';
  end if;
  if public.is_customer_session() and coalesce(request_path, '') !~ '^/rpc/customer_[a-z0-9_]+$' then
    raise sqlstate 'PT403' using message = 'CUSTOMER_SCOPE', detail = 'هذا الطلب غير متاح لحساب الزبون';
  end if;
  if request_path = any(array['/rpc/subscription_access','/rpc/get_subscription','/rpc/is_subscription_owner',
    '/rpc/owner_subscription','/rpc/save_subscription','/rpc/owner_admin_invites','/rpc/owner_has_strong_session',
    '/rpc/admin_setup_access','/rpc/complete_admin_setup'])
    or (left(request_path,11) = '/rpc/owner_' and public.is_subscription_owner()) then return; end if;
  if not public.subscription_has_started() then
    raise sqlstate 'PT402' using message = 'SUBSCRIPTION_NOT_STARTED', detail = 'اشتراك الشركة يبدأ في التاريخ المتفق عليه';
  end if;
  if not public.subscription_is_current() then
    raise sqlstate 'PT402' using message = 'SUBSCRIPTION_EXPIRED', detail = 'انتهى اشتراك الشركة. تواصل مع المالك';
  end if;
  if not public.owner_runtime_available() then
    raise sqlstate 'PT503' using message = 'PROJECT_MAINTENANCE', detail = 'التطبيق متوقف مؤقتًا لتحديث البيانات أو استعادتها. أعد تسجيل الدخول بعد انتهاء العملية';
  end if;
end $$;

create function naturecare_private.telecom_owner() returns boolean
language sql stable set search_path='' as $$
  select coalesce(public.current_business_auth_id()=auth.uid() and public.owner_has_strong_session()
    and exists(select 1 from auth.users where id=auth.uid() and coalesce(banned_until<now(),true)),false)
$$;
create function naturecare_private.telecom_grants(m naturecare_private.telecom_members) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('status',m.status,'allow_payments',m.allow_payments,
    'allow_phone',m.allow_phone,'revision',m.revision)
$$;
create function public.telecom_owner_reserve_invite(p_email text,p_name text,p_provider uuid,
  p_allow_payments boolean,p_allow_phone boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare em text:=lower(btrim(p_email)); m naturecare_private.telecom_members; prev jsonb;
begin
  if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
  if not exists(select 1 from naturecare_private.telecom_providers where id=p_provider)
    or coalesce(length(btrim(p_name)),0) not between 2 and 100
    or coalesce(em,'') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(em)>254 or em ~ '\.local$'
  then raise exception 'TELECOM_INVITE_INVALID'; end if;
  perform pg_advisory_xact_lock(hashtextextended('telecom:'||em,0));
  select * into m from naturecare_private.telecom_members where email=em for update;
  if (m.id is not null and (m.provider_id<>p_provider or m.status='active'))
    or naturecare_private.telecom_conflict(em,m.user_id) then
    raise sqlstate 'PT409' using message='TELECOM_IDENTITY';
  end if;
  if m.requested_at>clock_timestamp()-interval '1 minute' then raise sqlstate 'PT429' using message='TELECOM_THROTTLE'; end if;
  if m.id is not null then
    prev:=naturecare_private.telecom_grants(m);
    delete from naturecare_private.telecom_setup_sessions where invitation_id=m.invitation_id;
  end if;
  insert into naturecare_private.telecom_members as prior
    (provider_id,email,name,allow_payments,allow_phone,status,invited_by,expires_at,send_token)
  values(p_provider,em,btrim(p_name),coalesce(p_allow_payments,false),coalesce(p_allow_phone,false),
    'sending',auth.uid(),clock_timestamp()+interval '24 hours',gen_random_uuid())
  on conflict(email) do update set name=excluded.name,allow_payments=excluded.allow_payments,
    allow_phone=excluded.allow_phone,status='sending',invited_by=excluded.invited_by,
    invitation_id=excluded.invitation_id,requested_at=excluded.requested_at,expires_at=excluded.expires_at,
    send_token=excluded.send_token,completed_token_hash=null,revision=prior.revision+1 returning * into m;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
    values(p_provider,auth.uid(),'invite',m.id,prev,naturecare_private.telecom_grants(m));
  return jsonb_build_object('invitation_id',m.invitation_id,'send_token',m.send_token,
    'existing_user',m.user_id is not null,'auth_user_id',m.user_id);
end $$;

create function public.telecom_finish_invite(p_invitation_id uuid,p_token uuid,p_success boolean,p_auth_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m naturecare_private.telecom_members;
begin
  select * into m from naturecare_private.telecom_members where invitation_id=p_invitation_id
    and expires_at>clock_timestamp() for update;
  if not found or p_success is null or p_token is null then raise exception 'TELECOM_INVITE_INVALID'; end if;
  if m.completed_token_hash=md5(p_token::text) and
     ((p_success and m.status='invited' and m.user_id=p_auth_user_id)
        or (not p_success and m.status='failed' and p_auth_user_id is null)) then
    return '{"ok":true}'::jsonb;
  end if;
  if m.status<>'sending' or m.send_token is distinct from p_token then raise exception 'TELECOM_INVITE_INVALID'; end if;
  if p_success and ((m.user_id is not null and m.user_id is distinct from p_auth_user_id)
    or not exists(select 1 from auth.users where id=p_auth_user_id and lower(email)=m.email and coalesce(phone,'')='')
    or naturecare_private.telecom_conflict(m.email,p_auth_user_id)) then raise exception 'TELECOM_IDENTITY'; end if;
  update naturecare_private.telecom_members set status=case when p_success then 'invited' else 'failed' end,
    send_token=null,completed_token_hash=md5(p_token::text),user_id=case when p_success then p_auth_user_id else user_id end where id=m.id;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id)
    values(m.provider_id,m.invited_by,case when p_success then 'invited' else 'failed' end,m.id);
  return '{"ok":true}'::jsonb;
end $$;

-- A signed claim without the corresponding live Auth session is not a login.
-- No prior login or ordinary password login can stand in for mailbox proof.
create function naturecare_private.telecom_member(p_setup boolean)
returns naturecare_private.telecom_members language sql set search_path='' as $$
  select m.* from naturecare_private.telecom_members m
    join auth.users u on u.id=m.user_id and lower(u.email)=m.email and u.email_confirmed_at is not null
      and coalesce(u.phone,'')='' and (u.banned_until is null or u.banned_until<now())
    join auth.sessions s on s.user_id=u.id and s.id=nullif(auth.jwt()->>'session_id','')::uuid
      and s.created_at>=m.requested_at and (s.not_after is null or s.not_after>now())
  where m.user_id=auth.uid() and not naturecare_private.telecom_conflict(m.email,m.user_id)
    and (m.status='active' or (p_setup and m.status='invited' and m.expires_at>clock_timestamp()
      and exists(select 1 from public.subscription_owners where user_id=m.invited_by and active)))
    and (not p_setup or exists(
      select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr')='array'
        then auth.jwt()->'amr' else '[]'::jsonb end) method
      where method->>'method' in ('invite','recovery','otp') and jsonb_typeof(method->'timestamp')='number'
        and (method->>'timestamp')::numeric >= extract(epoch from date_trunc('second',m.requested_at))))
  for share of m
$$;
create function public.telecom_setup_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare m naturecare_private.telecom_members:=naturecare_private.telecom_member(true);
begin
  if m.id is null then return '{"allowed":false}'::jsonb; end if;
  if m.status='invited' then
    insert into naturecare_private.telecom_setup_sessions(session_id,invitation_id,password_version)
      select (auth.jwt()->>'session_id')::uuid,m.invitation_id,md5(coalesce(encrypted_password,'')) from auth.users where id=m.user_id
      on conflict(session_id) do nothing;
  end if;
  return jsonb_build_object('allowed',true,'email',m.email,'provider_name',
    (select name from naturecare_private.telecom_providers where id=m.provider_id));
end $$;
create function public.telecom_complete_setup() returns jsonb
language plpgsql security definer set search_path='' as $$
declare m naturecare_private.telecom_members; sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
  perform 1 from naturecare_private.telecom_members where user_id=auth.uid() for update;
  m:=naturecare_private.telecom_member(true);
  if m.id is null then raise exception 'TELECOM_INVITE_INVALID'; end if;
  if m.status='active' then return '{"active":true}'::jsonb; end if;
  if not exists(select 1 from naturecare_private.telecom_setup_sessions setup
      join auth.users u on u.id=m.user_id where setup.session_id=sid and setup.invitation_id=m.invitation_id
        and coalesce(u.encrypted_password,'')<>'' and setup.password_version<>md5(u.encrypted_password))
    then raise exception 'TELECOM_PASSWORD_REQUIRED'; end if;
  update naturecare_private.telecom_members set status='active',revision=revision+1 where id=m.id;
  delete from naturecare_private.telecom_setup_sessions where invitation_id=m.invitation_id;
  delete from auth.sessions where user_id=m.user_id and id<>sid;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id)
    values(m.provider_id,m.user_id,'activated',m.id);
  return '{"active":true}'::jsonb;
end $$;
create function public.telecom_access() returns jsonb
language plpgsql security definer set search_path='' as $$
declare m naturecare_private.telecom_members:=naturecare_private.telecom_member(false);
begin
  if m.id is null then return '{"active":false}'::jsonb; end if;
  return jsonb_build_object('active',true,'provider_id',m.provider_id,'provider_name',
    (select name from naturecare_private.telecom_providers where id=m.provider_id),
    'allow_payments',m.allow_payments,'allow_phone',m.allow_phone,'revision',m.revision);
end $$;

-- Separate whitelists in SQL. Never return a row object containing the raw
-- phone, and never use the hidden suffix/prefix or customer name as an oracle.
create function public.telecom_panel(p_provider uuid default null,p_filters jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_mode boolean:=naturecare_private.telecom_owner();
  m naturecare_private.telecom_members;
  pid uuid:=p_provider; result jsonb; day_start timestamptz; day_end timestamptz;
  lim int; q text:=nullif(btrim(p_filters->>'q'),'');
begin
  if not owner_mode then
    m:=naturecare_private.telecom_member(false);
    if m.id is null or p_provider<>m.provider_id then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
    pid:=m.provider_id;
  elsif pid is null then
    select id into pid from naturecare_private.telecom_providers order by created_at,id limit 1;
  elsif not exists(select 1 from naturecare_private.telecom_providers where id=pid) then
    raise exception 'TELECOM_PROVIDER';
  end if;
  day_start:=nullif(p_filters->>'from','')::date::timestamp at time zone 'Asia/Damascus';
  day_end:=(nullif(p_filters->>'to','')::date+1)::timestamp at time zone 'Asia/Damascus';
  if day_end<=day_start or length(q)>120 then raise exception 'TELECOM_FILTER'; end if;
  lim:=greatest(1,least(coalesce((p_filters->>'limit')::int,30),100));

  with filtered as (
    select t.id,t.transfer_no from naturecare_private.telecom_transfers t where t.provider_id=pid
      and (day_start is null or t.created_at>=day_start) and (day_end is null or t.created_at<day_end)
      and (nullif(p_filters->>'service','') is null or t.service=p_filters->>'service')
      and (nullif(p_filters->>'status','') is null or t.status=p_filters->>'status')
      and (q is null or right(t.phone,4)=q or t.transfer_ref=q or t.provider_order_id=q
        or (owner_mode and (strpos(t.full_name,q)>0 or t.transfer_no::text=q)))
  ), page as (
    select * from filtered order by transfer_no desc limit lim offset greatest(0,(p_filters->>'offset')::int)
  ), ledger as (
    select e.id,e.created_at from naturecare_private.telecom_provider_entries e where e.provider_id=pid
      and (day_start is null or e.created_at>=day_start) and (day_end is null or e.created_at<day_end)
      and (nullif(p_filters->>'kind','') is null or e.kind=p_filters->>'kind')
  ), entries_page as (
    select * from ledger order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'entries_offset')::int)
  )
  select jsonb_build_object(
    'owner',owner_mode,'allow_payments',owner_mode or m.allow_payments,'allow_phone',owner_mode or m.allow_phone,
    'revision',m.revision,'provider_id',pid,
    'providers',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'mode',p.mode,
        'opening',p.opening,'enabled',p.enabled) order by p.created_at,p.id)
       from naturecare_private.telecom_providers p where owner_mode or p.id=pid),'[]'),
    'summary',(select jsonb_build_object('due',coalesce(naturecare_private.telecom_due(pid),0),
      'charges',coalesce(sum(amount) filter(where kind='charge'),0),
      'credits',coalesce(sum(amount) filter(where kind='credit'),0),
      'payments',coalesce(sum(case kind when 'payment' then amount when 'payment_reversal' then -amount else 0 end),0),
      'pending_credit',(select coalesce(sum(cost),0) from naturecare_private.telecom_transfers
        where provider_id=pid and status='refunded' and not vendor_refunded))
      from naturecare_private.telecom_provider_entries where provider_id=pid),
    'orders_total',(select count(*) from filtered),
    'orders',coalesce((select jsonb_agg(jsonb_build_object(
      'key',t.panel_key,'service',t.service,'amount',t.amount,'phone','••••••'||right(t.phone,4),
      'cost',t.cost,'status',t.status,'created_at',t.created_at,'updated_at',t.updated_at,
      'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,'vendor_refunded',t.vendor_refunded)
      ||case when owner_mode then jsonb_build_object('transfer_no',t.transfer_no,'full_name',t.full_name,
         'balance_before',t.balance_before,'balance_after',t.balance_after,'price',t.price,
         'profit',case when t.status='accept' then t.price-t.cost
           when t.status='refunded' and not t.vendor_refunded then -t.cost else 0 end,'bps',t.bps,'step',t.step)
        else '{}'::jsonb end order by t.transfer_no desc)
      from page join naturecare_private.telecom_transfers t using(id) where t.provider_id=pid),'[]'),
    'entries_total',(select count(*) from ledger),
    'entries',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'kind',e.kind,'amount',e.amount,'balance_before',e.balance_before,'balance_after',e.balance_after,
      'created_at',e.created_at,'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,
      'reverses',e.reverses,'reversed',exists(select 1 from naturecare_private.telecom_provider_entries x
        where x.provider_id=pid and x.reverses=e.id),'note',case when e.actor_id=auth.uid() then e.note end)
      order by e.created_at desc,e.id desc)
      from entries_page join naturecare_private.telecom_provider_entries e using(id)
      left join naturecare_private.telecom_transfers t on t.id=e.transfer_id and t.provider_id=pid
      where e.provider_id=pid),'[]')
  ) into result;
  if not owner_mode then return result; end if;

  with tracked as (
    select a.id,a.created_at from naturecare_private.telecom_audit a where a.provider_id=pid
      and (day_start is null or a.created_at>=day_start) and (day_end is null or a.created_at<day_end)
  ), selected as (
    select * from tracked order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'audit_offset')::int)
  )
  select result||jsonb_build_object(
    'pricing',naturecare_private.telecom_pricing_panel(pid),
    'tariffs',coalesce((select jsonb_agg(jsonb_build_object('provider_id',r.provider_id,'service',r.service,
      'amount',r.amount,'auto',r.automatic,'cost',r.cost,'bps',r.bps,'step',r.step,'enabled',r.enabled,'version',r.version,
      'expires_at',r.expires_at,'price',naturecare_private.telecom_price(r.cost,r.bps,r.step),
      'ready',exists(select 1 from naturecare_private.telecom_providers p where p.id=r.provider_id and p.enabled)
        and naturecare_private.telecom_ready(r.provider_id,r.service,r.amount,r.cost)) order by r.service,r.amount)
      from naturecare_private.telecom_tariffs r),'[]'),
    'members',coalesce((select jsonb_agg(naturecare_private.telecom_grants(b)||jsonb_build_object(
      'id',b.id,'email',b.email,'name',b.name,'expires_at',b.expires_at,
      'status',case when b.status in ('invited','sending') and b.expires_at<=now() then 'expired' else b.status end)
      order by b.requested_at desc,b.id) from naturecare_private.telecom_members b where b.provider_id=pid),'[]'),
    'audit_total',(select count(*) from tracked),
    'audit',coalesce((select jsonb_agg(jsonb_build_object('actor_id',a.actor_id,'event',a.event,'created_at',a.created_at,
       'target_id',a.target_id,'before_data',a.before_data,'after_data',a.after_data) order by a.created_at desc,a.id desc)
       from selected join naturecare_private.telecom_audit a using(id)),'[]')
  ) into result;
  return result;
end $$;

create unique index telecom_audit_financial_once on naturecare_private.telecom_audit(event,target_id)
  where event in ('payment','reverse_payment','refund','match_credit');
create trigger telecom_audit_immutable before update or delete on naturecare_private.telecom_audit
  for each row execute function naturecare_private.ledger_immutable();

create function public.telecom_manage(p_provider uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_mode boolean:=naturecare_private.telecom_owner();
  actor uuid:=auth.uid();
  pid uuid:=p_provider; target uuid; prev jsonb; curr jsonb; response jsonb:='{"ok":true}';
  memo text:=nullif(btrim(p_data->>'note'),''); before_due bigint;
  m naturecare_private.telecom_members; p naturecare_private.telecom_providers;
  e naturecare_private.telecom_provider_entries; t naturecare_private.telecom_transfers;
  r naturecare_private.telecom_tariffs; expires timestamptz;
begin
  if not owner_mode then
    m:=naturecare_private.telecom_member(false);
    if m.id is null or pid is distinct from m.provider_id or p_action is null
      or not ((p_action='payment' and m.allow_payments) or (p_action='reveal' and m.allow_phone))
      then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(memo)>300
    or (p_action in ('reverse_payment','refund','match_credit') and memo is null)
    then raise exception 'TELECOM_INPUT'; end if;

  case p_action
  when 'reveal' then
    select * into t from naturecare_private.telecom_transfers where provider_id=pid and panel_key=(p_data->>'key')::uuid;
    if not found then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
    target:=t.panel_key;
    response:=jsonb_build_object('phone',t.phone);
  when 'payment' then
    curr:=naturecare_private.telecom_payment(pid,actor,(p_data->>'request_id')::uuid,(p_data->>'amount')::bigint,memo);
    target:=(curr->>'id')::uuid;
    response:=response||curr;
  when 'reverse_payment' then
    perform 1 from naturecare_private.telecom_providers where id=pid for update;
    select * into e from naturecare_private.telecom_provider_entries
      where id=(p_data->>'id')::uuid and provider_id=pid and kind='payment';
    if not found then raise exception 'TELECOM_PAYMENT'; end if;
    target:=e.id;
    if exists(select 1 from naturecare_private.telecom_provider_entries where reverses=target)
      then return response; end if;
    before_due:=naturecare_private.telecom_due(pid);
    insert into naturecare_private.telecom_provider_entries
      (provider_id,kind,amount,actor_id,request_id,note,reverses,balance_before,balance_after)
      values(pid,'payment_reversal',e.amount,actor,gen_random_uuid(),memo,target,before_due,before_due+e.amount);
    curr:=jsonb_build_object('amount',e.amount,'due',before_due+e.amount);
  when 'refund','match_credit' then
    select * into t from naturecare_private.telecom_transfers
      where provider_id=pid and panel_key=(p_data->>'key')::uuid for update;
    if not found then raise exception 'TELECOM_TRANSFER'; end if;
    target:=t.panel_key;
    perform naturecare_private.telecom_reverse(t.id,actor,p_action='match_credit');
    curr:=jsonb_build_object('reason',memo,'amount',case when p_action='refund' then t.price else t.cost end);
  when 'provider' then
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'TELECOM_INPUT'; end if;
    if pid is null then
      insert into naturecare_private.telecom_providers(name,mode,opening,enabled)
        values(btrim(p_data->>'name'),p_data->>'mode',(p_data->>'opening')::bigint,(p_data->>'enabled')::boolean)
        returning * into p;
      pid:=p.id;
    else
      select * into strict p from naturecare_private.telecom_providers where id=pid for update;
      if (p_data ? 'mode' and (p_data->>'mode') is distinct from p.mode)
        or (p_data ? 'opening' and (p_data->>'opening')::bigint is distinct from p.opening)
        then raise exception 'TELECOM_FIXED_ACCOUNT'; end if;
      prev:=to_jsonb(p);
      update naturecare_private.telecom_providers set name=btrim(p_data->>'name'),
        enabled=(p_data->>'enabled')::boolean where id=pid returning * into p;
    end if;
    target:=pid; curr:=to_jsonb(p); response:=response||jsonb_build_object('id',pid);
  when 'tariff' then
    perform pg_advisory_xact_lock(61373,386);
    if exists(select from naturecare_private.telecom_rules where service=p_data->>'service' and enabled)
      then raise exception 'أوقف التسعير التلقائي لهذه الخدمة أولاً'; end if;
    expires:=(p_data->>'expires_at')::timestamptz;
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or
      ((p_data->>'enabled')::boolean and expires<=clock_timestamp()) then raise exception 'TELECOM_TARIFF'; end if;
    perform 1 from naturecare_private.telecom_providers where id=pid;
    if not found then raise exception 'TELECOM_PROVIDER'; end if;
    select * into r from naturecare_private.telecom_tariffs where service=p_data->>'service'
      and amount=(p_data->>'amount')::bigint for update;
    if r.version is distinct from (p_data->>'version')::uuid then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
    if r.version is null then
      insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at)
        values(p_data->>'service',(p_data->>'amount')::bigint,pid,(p_data->>'cost')::bigint,
          (p_data->>'bps')::integer,(p_data->>'step')::integer,(p_data->>'enabled')::boolean,expires)
        returning * into r;
    else
      prev:=to_jsonb(r);
      update naturecare_private.telecom_tariffs set provider_id=pid,cost=(p_data->>'cost')::bigint,
        bps=(p_data->>'bps')::integer,step=(p_data->>'step')::integer,enabled=(p_data->>'enabled')::boolean,
        expires_at=expires where service=r.service and amount=r.amount returning * into r;
    end if;
    target:=r.version; curr:=to_jsonb(r);
    if (prev->>'provider_id')::uuid<>pid then
      insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
        values((prev->>'provider_id')::uuid,actor,'tariff',target,prev,curr);
    end if;
  when 'permissions','disable' then
    select * into m from naturecare_private.telecom_members
      where id=(p_data->>'id')::uuid and provider_id=pid for update;
    if not found or (p_data ? 'revision' and m.revision is distinct from (p_data->>'revision')::bigint)
      then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
    target:=m.id; prev:=naturecare_private.telecom_grants(m);
    if p_action='disable' then
      delete from naturecare_private.telecom_setup_sessions where invitation_id=m.invitation_id;
      update naturecare_private.telecom_members set status='disabled',allow_phone=false,allow_payments=false,
        send_token=null,revision=revision+1 where id=target returning * into m;
    else
      if (m.status<>'active' and (m.status<>'invited' or m.expires_at<=clock_timestamp()))
        or jsonb_typeof(p_data->'allow_phone') is distinct from 'boolean'
        or jsonb_typeof(p_data->'allow_payments') is distinct from 'boolean' then raise exception 'TELECOM_GRANTS'; end if;
      update naturecare_private.telecom_members set allow_payments=(p_data->>'allow_payments')::boolean,
        allow_phone=(p_data->>'allow_phone')::boolean,revision=revision+1 where id=target returning * into m;
    end if;
    curr:=naturecare_private.telecom_grants(m);
  else raise exception 'TELECOM_ACTION';
  end case;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
    values(pid,actor,p_action,target,prev,curr) on conflict do nothing;
  return response;
end $$;

revoke all on sequence naturecare_private.telecom_audit_id_seq from public,anon,authenticated,service_role;
revoke all on function naturecare_private.telecom_conflict(text,uuid),naturecare_private.telecom_guard_identity(),
  naturecare_private.telecom_owner(),naturecare_private.telecom_grants(naturecare_private.telecom_members),
  naturecare_private.telecom_member(boolean) from public,anon,authenticated,service_role;
revoke all on function public.telecom_finish_invite(uuid,uuid,boolean,uuid) from public,anon,authenticated;
grant execute on function public.telecom_finish_invite(uuid,uuid,boolean,uuid) to service_role;

revoke all on function public.is_telecom_session(),public.telecom_owner_reserve_invite(text,text,uuid,boolean,boolean),
  public.telecom_setup_access(),public.telecom_complete_setup(),public.telecom_access(),
  public.telecom_panel(uuid,jsonb),public.telecom_manage(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.is_telecom_session(),public.telecom_owner_reserve_invite(text,text,uuid,boolean,boolean),
  public.telecom_setup_access(),public.telecom_complete_setup(),public.telecom_access(),
  public.telecom_panel(uuid,jsonb),public.telecom_manage(uuid,text,jsonb) to authenticated;
