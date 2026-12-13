-- Supervisor app, batch 1 (docs/supervisor-app-plan.ar.md sections 4.1, 4.2, 4.7, 5.1-5.3).
-- Leadership assignments carry their own registration codes; a supervisor registers with one, the application pins the
-- assignment as it was, and only the administration decides, re-checking the pinned assignment in the same transaction.
-- Additional teams wait for the administration too. Team codes set from now on are six digits, unique across team and
-- assignment codes (and codes held by pending requests). Every path that makes a membership «approved» in a team passes
-- the same capacity check (100 by default) in a trigger. Leader roles are read from team assignments, never from
-- staff_accounts.role (owner decision 18).

-- 1. Settings: capacity and its warning threshold are data, not constants in functions.
alter table public.commerce_settings
  add column if not exists team_capacity integer not null default 100,
  add column if not exists team_capacity_warn integer not null default 95;
alter table public.commerce_settings drop constraint if exists commerce_settings_team_capacity_check;
alter table public.commerce_settings add constraint commerce_settings_team_capacity_check
  check (team_capacity between 1 and 10000 and team_capacity_warn between 1 and team_capacity);

-- 2. Code helpers. Arabic-Indic and Persian digits are read as Latin digits; zeros are kept (codes are text).
create or replace function naturecare_private.latin_digits(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')
$$;
create or replace function naturecare_private.code_norm(p text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(naturecare_private.latin_digits(p), '[\s‎‏‪-‮⁦-⁩-]', '', 'g'))
$$;

-- 3. Leadership assignments. One row per (manager, optional deputy, holder) line; the holder owns the code.
create table naturecare_private.leader_assignments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9]{7}$'),
  manager_auth_id uuid not null references auth.users(id),
  deputy_auth_id uuid references auth.users(id),
  holder text not null check (holder in ('manager', 'deputy')),
  label text check (label is null or length(btrim(label)) between 1 and 120),
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  stopped_at timestamptz,
  stopped_by uuid references auth.users(id),
  check (holder = 'manager' or deputy_auth_id is not null),
  check (deputy_auth_id is distinct from manager_auth_id)
);
create index leader_assignments_manager on naturecare_private.leader_assignments(manager_auth_id);
create index leader_assignments_deputy on naturecare_private.leader_assignments(deputy_auth_id);
create table naturecare_private.leader_code_history (
  id bigint generated always as identity primary key,
  assignment_id uuid not null references naturecare_private.leader_assignments(id),
  code text not null,
  replaced_at timestamptz not null default clock_timestamp(),
  actor uuid references auth.users(id)
);
create index leader_code_history_assignment on naturecare_private.leader_code_history(assignment_id);

-- Teams remember the assignment that leads them and whether manager and deputy exchange their shares on this team
-- (registered with a deputy's code: owner decision 10).
alter table public.sales_teams
  add column if not exists leader_assignment_id uuid references naturecare_private.leader_assignments(id),
  add column if not exists leader_shares_swapped boolean not null default false,
  add column if not exists dual_leadership boolean not null default false,
  add column if not exists created_at timestamptz;
create index if not exists sales_teams_leader_assignment on public.sales_teams(leader_assignment_id);

-- 4. Supervisor registration tickets (as self_registrations for marketers) and applications.
create table naturecare_private.supervisor_registrations (
  id uuid primary key,
  phone text not null,
  name text not null,
  province_id uuid not null references public.delivery_provinces(id),
  assignment_id uuid not null references naturecare_private.leader_assignments(id),
  code text not null,
  team_name text not null,
  team_code text not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create table naturecare_private.supervisor_applications (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  name text not null,
  phone text not null,
  province_id uuid references public.delivery_provinces(id),
  assignment_id uuid not null references naturecare_private.leader_assignments(id),
  pinned jsonb not null,
  team_name text not null check (length(btrim(team_name)) between 2 and 120),
  team_code text not null check (team_code ~ '^[0-9]{6}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text check (reason is null or length(btrim(reason)) between 3 and 300),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_key uuid,
  team_id uuid references public.sales_teams(id),
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create unique index supervisor_applications_one_pending on naturecare_private.supervisor_applications(user_id) where status = 'pending';
create index supervisor_applications_status on naturecare_private.supervisor_applications(status, created_at desc);
create index supervisor_applications_assignment on naturecare_private.supervisor_applications(assignment_id);

-- 5. The supervisor's primary team (the first team the administration approved) and additional team requests.
create table naturecare_private.supervisor_profiles (
  user_id uuid primary key references auth.users(id),
  primary_team_id uuid references public.sales_teams(id),
  updated_at timestamptz not null default clock_timestamp()
);
create table naturecare_private.team_requests (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  base_team_id uuid not null references public.sales_teams(id),
  name text not null check (length(btrim(name)) between 2 and 120),
  join_code text not null check (join_code ~ '^[0-9]{6}$'),
  default_margin numeric(7,2) not null,
  pinned jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (note is null or length(btrim(note)) between 1 and 300),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_key uuid,
  team_id uuid references public.sales_teams(id),
  created_at timestamptz not null default clock_timestamp()
);
create index team_requests_status on naturecare_private.team_requests(status, created_at desc);
create index team_requests_supervisor on naturecare_private.team_requests(supervisor_auth_id, created_at desc);

-- 6. Membership history: every status or team change of a marketer membership, with its actor and reason, and the
-- periods a membership spent in each team (read by transfers, restores and «عضوة منذ»).
create table naturecare_private.membership_events (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  team_id uuid references public.sales_teams(id),
  from_team_id uuid references public.sales_teams(id),
  kind text not null check (kind in ('requested', 'approved', 'rejected', 'suspended', 'reactivated', 'transferred')),
  source text not null check (source in ('admin', 'supervisor', 'system')),
  reason text check (reason is null or length(reason) <= 300),
  actor uuid,
  at timestamptz not null default clock_timestamp()
);
create index membership_events_member on naturecare_private.membership_events(member_id, at desc);
create table naturecare_private.membership_periods (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  team_id uuid not null references public.sales_teams(id),
  started_at timestamptz not null,
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index membership_periods_open on naturecare_private.membership_periods(member_id) where ended_at is null;
create index membership_periods_team on naturecare_private.membership_periods(team_id, started_at);
insert into naturecare_private.membership_periods(member_id, team_id, started_at)
select id, team_id, coalesce(decided_at, requested_at) from public.marketer_memberships;
insert into naturecare_private.membership_events(member_id, team_id, kind, source, actor, at)
select id, team_id, case status when 'pending' then 'requested' when 'approved' then 'approved' when 'rejected' then 'rejected' else 'suspended' end,
  'system', decided_by, coalesce(decided_at, requested_at)
from public.marketer_memberships;

-- 7. Leader notices: the supervisor's own inbox (section 4.10), separate from marketer notices.
create table naturecare_private.leader_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (length(kind) between 2 and 60),
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 600),
  team_id uuid references public.sales_teams(id),
  ref_id uuid,
  order_id uuid references public.orders(id),
  sensitive boolean not null default false,
  dedupe_key text unique,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz
);
create index leader_notices_user on naturecare_private.leader_notices(user_id, created_at desc);
alter table naturecare_private.leader_assignments enable row level security;
alter table naturecare_private.leader_code_history enable row level security;
alter table naturecare_private.supervisor_registrations enable row level security;
alter table naturecare_private.supervisor_applications enable row level security;
alter table naturecare_private.supervisor_profiles enable row level security;
alter table naturecare_private.team_requests enable row level security;
alter table naturecare_private.membership_events enable row level security;
alter table naturecare_private.membership_periods enable row level security;
alter table naturecare_private.leader_notices enable row level security;

create or replace function naturecare_private.leader_notify(p_user uuid, p_kind text, p_title text, p_body text, p_team uuid,
  p_ref uuid, p_order uuid, p_key text, p_sensitive boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  insert into naturecare_private.leader_notices(user_id, kind, title, body, team_id, ref_id, order_id, sensitive, dedupe_key)
  values (p_user, p_kind, left(p_title, 160), left(p_body, 600), p_team, p_ref, p_order, coalesce(p_sensitive, false), p_key)
  on conflict (dedupe_key) do nothing;
end $$;

-- 8. Code uniqueness across both kinds of code and the codes pending requests hold. Callers serialise on lock 61374.
create or replace function naturecare_private.code_taken(p_code text, p_team uuid default null, p_assignment uuid default null,
  p_request uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sales_teams t where t.join_code = p_code and t.id is distinct from p_team)
    or exists (select 1 from naturecare_private.leader_assignments a where a.code = p_code and a.id is distinct from p_assignment)
    or exists (select 1 from naturecare_private.leader_code_history h where h.code = p_code and h.assignment_id is distinct from p_assignment)
    or exists (select 1 from naturecare_private.supervisor_applications s where s.status = 'pending' and s.team_code = p_code and s.id is distinct from p_request)
    or exists (select 1 from naturecare_private.supervisor_registrations r where r.team_code = p_code and r.expires_at > now() and r.id is distinct from p_request)
    or exists (select 1 from naturecare_private.team_requests q where q.status = 'pending' and q.join_code = p_code and q.id is distinct from p_request)
$$;
create or replace function naturecare_private.code_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'sales_teams' then
    if exists (select 1 from naturecare_private.leader_assignments a where a.code = new.join_code)
      or exists (select 1 from naturecare_private.leader_code_history h where h.code = new.join_code)
    then raise exception 'هذا الكود مستخدم لتعيين قيادة؛ اختاري كوداً آخر'; end if;
  elsif exists (select 1 from public.sales_teams t where t.join_code = new.code) then
    raise exception 'هذا الكود مستخدم لفريق مسوّقات؛ اختاري كوداً آخر';
  end if;
  return new;
end $$;
create trigger nc_team_code_guard before insert or update of join_code on public.sales_teams
  for each row execute function naturecare_private.code_guard();
create trigger nc_assignment_code_guard before insert or update of code on naturecare_private.leader_assignments
  for each row execute function naturecare_private.code_guard();

create or replace function naturecare_private.team_code_problem(p_code text, p_team uuid default null, p_request uuid default null)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_code !~ '^[0-9]{6}$' then 'كود الفريق 6 أرقام بالضبط'
    when naturecare_private.code_taken(p_code, p_team, null, p_request) then 'هذا الكود مستخدم؛ جرّبي الكود المقترح أو كوداً آخر'
  end
$$;
create or replace function naturecare_private.free_team_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare candidate text;
begin
  for i in 1..60 loop
    candidate := lpad(floor(random() * 1000000)::int::text, 6, '0');
    if not naturecare_private.code_taken(candidate) then return candidate; end if;
  end loop;
  return null;
end $$;
create or replace function naturecare_private.free_assignment_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare candidate text; letters text := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; pool text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  for i in 1..60 loop
    candidate := substr(letters, 1 + floor(random() * length(letters))::int, 1);
    for j in 1..7 loop candidate := candidate || substr(pool, 1 + floor(random() * length(pool))::int, 1); end loop;
    if not naturecare_private.code_taken(candidate) then return candidate; end if;
  end loop;
  return null;
end $$;

-- 9. Who is who. A leader account is any confirmed sales account that is not a marketer, captain or administrator.
create or replace function naturecare_private.leader_account_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (
    select 1 from naturecare_private.staff_accounts a join auth.users u on u.id = a.user_id
    where a.user_id = p_user and a.role in ('supervisor', 'manager', 'deputy')
      and coalesce(u.email_confirmed_at, u.phone_confirmed_at) is not null and (u.banned_until is null or u.banned_until <= now()))
    and not exists (select 1 from public.marketer_memberships m where m.auth_user_id = p_user)
    and not exists (select 1 from public.captains c where c.auth_user_id = p_user)
    and not exists (select 1 from public.admins a where a.auth_user_id = p_user)
$$;
create or replace function naturecare_private.assignment_parties(a naturecare_private.leader_assignments) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('assignment_id', a.id, 'code', a.code, 'manager_auth_id', a.manager_auth_id,
    'deputy_auth_id', a.deputy_auth_id, 'holder', a.holder,
    'holder_auth_id', case a.holder when 'manager' then a.manager_auth_id else a.deputy_auth_id end,
    'manager_name', naturecare_private.person_name(a.manager_auth_id),
    'deputy_name', case when a.deputy_auth_id is not null then naturecare_private.person_name(a.deputy_auth_id) end,
    'holder_name', naturecare_private.person_name(case a.holder when 'manager' then a.manager_auth_id else a.deputy_auth_id end),
    'holder_label', case a.holder when 'manager' then 'مديرة المبيعات' else 'نائبة مديرة المبيعات' end,
    'active', a.active)
$$;
-- The same parties: a code rotation alone does not change an application (owner decision 18).
create or replace function naturecare_private.same_parties(p_pinned jsonb, p_current jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select (p_current ->> 'active')::boolean
    and p_pinned ->> 'manager_auth_id' is not distinct from p_current ->> 'manager_auth_id'
    and p_pinned ->> 'deputy_auth_id' is not distinct from p_current ->> 'deputy_auth_id'
    and p_pinned ->> 'holder' is not distinct from p_current ->> 'holder'
$$;

-- 10. Administration: assignments and their codes.
create or replace function public.admin_leader_assignments()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'assignments', coalesce((select jsonb_agg(naturecare_private.assignment_parties(a) || jsonb_build_object('label', a.label,
       'created_at', a.created_at, 'stopped_at', a.stopped_at,
       'teams', (select count(*) from public.sales_teams t where t.leader_assignment_id = a.id),
       'pending', (select count(*) from naturecare_private.supervisor_applications s where s.assignment_id = a.id and s.status = 'pending'))
       order by a.active desc, a.created_at desc) from naturecare_private.leader_assignments a), '[]'::jsonb),
    'leaders', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'name', a.name, 'role', a.role) order by a.name)
       from naturecare_private.staff_accounts a where naturecare_private.leader_account_ok(a.user_id) and a.role in ('manager', 'deputy')), '[]'::jsonb));
end $$;

create or replace function public.admin_leader_assignment_save(p_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.leader_assignments; manager uuid := nullif(p_data ->> 'manager_auth_id', '')::uuid;
  deputy uuid := nullif(p_data ->> 'deputy_auth_id', '')::uuid; holder text := coalesce(p_data ->> 'holder', 'manager');
  wanted text := nullif(naturecare_private.code_norm(p_data ->> 'code'), ''); actor uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_id is null then raise exception 'معرّف التعيين مطلوب'; end if;
  perform pg_advisory_xact_lock(61374, 1);
  select * into a from naturecare_private.leader_assignments where id = p_id for update;
  if not naturecare_private.leader_account_ok(manager) then raise exception 'اختاري حساب مديرة مبيعات فعالاً'; end if;
  if holder not in ('manager', 'deputy') then raise exception 'حدّدي صاحبة الكود'; end if;
  if holder = 'deputy' and deputy is null then raise exception 'كود النائبة يحتاج نائبة مديرة المبيعات'; end if;
  if deputy is not null and not naturecare_private.leader_account_ok(deputy) then raise exception 'اختاري حساب نائبة فعالاً'; end if;
  if deputy = manager then raise exception 'النائبة غير المديرة'; end if;
  if wanted is not null and wanted !~ '^[A-Z][A-Z0-9]{7}$' then raise exception 'كود التعيين 8 خانات تبدأ بحرف لاتيني'; end if;
  if wanted is not null and naturecare_private.code_taken(wanted, null, p_id) then raise exception 'كود التعيين مستخدم؛ اختاري كوداً آخر'; end if;
  if a.id is null then
    insert into naturecare_private.leader_assignments(id, code, manager_auth_id, deputy_auth_id, holder, label, created_by)
    values (p_id, coalesce(wanted, naturecare_private.free_assignment_code()), manager, deputy, holder,
      nullif(btrim(coalesce(p_data ->> 'label', '')), ''), actor) returning * into a;
  else
    if not a.active then raise exception 'التعيين موقوف؛ أنشئي تعييناً جديداً'; end if;
    if wanted is not null and wanted <> a.code then
      insert into naturecare_private.leader_code_history(assignment_id, code, actor) values (a.id, a.code, actor);
    end if;
    update naturecare_private.leader_assignments set code = coalesce(wanted, a.code), manager_auth_id = manager, deputy_auth_id = deputy,
      holder = p_data ->> 'holder', label = nullif(btrim(coalesce(p_data ->> 'label', '')), ''), updated_at = clock_timestamp()
    where id = a.id returning * into a;
  end if;
  return naturecare_private.assignment_parties(a);
end $$;

-- Stopping an assignment stops new registrations with its code; teams it already leads keep their leadership and
-- shares until the administration edits them team by team (question 18).
create or replace function public.admin_leader_assignment_stop(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.leader_assignments;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  update naturecare_private.leader_assignments set active = false, stopped_at = coalesce(stopped_at, clock_timestamp()),
    stopped_by = coalesce(stopped_by, public.current_business_auth_id()), updated_at = clock_timestamp()
  where id = p_id returning * into a;
  if a.id is null then raise exception 'التعيين غير موجود'; end if;
  return naturecare_private.assignment_parties(a);
end $$;

-- 11. The code a supervisor types at registration. Rate-limited like the marketer registration.
create or replace function naturecare_private.code_attempts_exceeded(p_client text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '10 minutes') >= 20
    or (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '1 day') >= 60
$$;
create or replace function public.supervisor_code_check(p_code text, p_client text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text := naturecare_private.code_norm(p_code); a naturecare_private.leader_assignments; fail text;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  perform pg_advisory_xact_lock(61372, 2);
  if naturecare_private.code_attempts_exceeded(p_client) then fail := 'محاولات كثيرة. انتظري قليلاً ثم أعيدي المحاولة.';
  elsif not public.subscription_is_current() or not public.owner_runtime_available() then fail := 'التسجيل غير متاح حالياً.';
  elsif exists (select 1 from public.sales_teams where join_code = v) then
    fail := 'هذا كود فريق مسوّقات، اطلبي كود مديرة المبيعات.';
  else
    select * into a from naturecare_private.leader_assignments where code = v;
    if a.id is null then fail := 'كود مديرة المبيعات غير صحيح. تأكدي منه مع صاحبته.';
    elsif not a.active then fail := 'هذا الكود متوقف ولا يقبل تسجيلات جديدة.';
    end if;
  end if;
  insert into naturecare_private.registration_attempts(client_key, outcome)
  values (p_client, case when fail is null then 'leader_code' else left('code: ' || fail, 60) end);
  if fail is not null then return jsonb_build_object('ok', false, 'error', fail); end if;
  -- Only what she needs to recognise the line: the holder, her role on this assignment and whose line it is.
  return jsonb_build_object('ok', true, 'holder_name', naturecare_private.person_name(case a.holder when 'manager' then a.manager_auth_id else a.deputy_auth_id end),
    'holder_label', case a.holder when 'manager' then 'مديرة المبيعات' else 'نائبة مديرة المبيعات' end,
    'line', 'خط ' || naturecare_private.person_name(a.manager_auth_id));
end $$;

-- 12. Registration of a new supervisor account (called by the marketer-register edge function with the service role,
-- kind «supervisor», after the phone OTP ticket was checked).
create or replace function public.supervisor_register_prepare(p_request uuid, p_code text, p_name text, p_phone text,
  p_province uuid, p_team_name text, p_team_code text, p_client text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare checked jsonb := public.syrian_mobile_result(p_phone); v_phone text := checked ->> 'local'; canonical text := checked ->> 'canonical';
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); team_name text := regexp_replace(btrim(coalesce(p_team_name, '')), '\s+', ' ', 'g');
  team_code text := naturecare_private.code_norm(p_team_code); a naturecare_private.leader_assignments; live naturecare_private.supervisor_registrations; fail text;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  perform pg_advisory_xact_lock(61372, 2);
  perform pg_advisory_xact_lock(61374, 1);
  delete from naturecare_private.registration_attempts where created_at < now() - interval '2 days';
  delete from naturecare_private.supervisor_registrations where expires_at <= now();
  select * into live from naturecare_private.supervisor_registrations where id = p_request;
  if found and live.phone = v_phone then return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local'); end if;
  if naturecare_private.code_attempts_exceeded(p_client) then fail := 'محاولات كثيرة. انتظري قليلاً ثم أعيدي المحاولة.';
  elsif not (checked ->> 'valid')::boolean then fail := checked ->> 'message';
  elsif length(v_name) not between 2 and 120 then fail := 'اكتبي الاسم الكامل.';
  elsif p_request is null then fail := 'طلب غير صالح.';
  elsif not public.subscription_is_current() or not public.owner_runtime_available() then fail := 'التسجيل غير متاح حالياً.';
  elsif exists (select 1 from public.sales_teams where join_code = naturecare_private.code_norm(p_code)) then
    fail := 'هذا كود فريق مسوّقات، اطلبي كود مديرة المبيعات.';
  end if;
  if fail is null then
    select * into a from naturecare_private.leader_assignments where code = naturecare_private.code_norm(p_code);
    if a.id is null then fail := 'كود مديرة المبيعات غير صحيح. تأكدي منه مع صاحبته.';
    elsif not a.active then fail := 'هذا الكود متوقف ولا يقبل تسجيلات جديدة.';
    elsif not exists (select 1 from public.delivery_provinces where id = p_province and active) then fail := 'اختاري محافظة متاحة.';
    elsif length(team_name) not between 2 and 120 then fail := 'اكتبي اسم الفريق الأول.';
    elsif naturecare_private.team_code_problem(team_code, null, p_request) is not null then
      fail := naturecare_private.team_code_problem(team_code, null, p_request);
    elsif exists (select 1 from naturecare_private.staff_accounts where public.canonical_syrian_mobile(phone, true, true) = canonical)
      or exists (select 1 from public.captains c where public.canonical_syrian_mobile(c.phone, true, true) = canonical)
      or exists (select 1 from auth.users u where split_part(lower(u.email), '@', 2) in ('sales.naturecare.local', 'captain.local')
        and public.canonical_syrian_mobile(split_part(u.email, '@', 1), true, true) = canonical) then
      fail := 'هذا الرقم مسجّل مسبقاً. سجّلي الدخول بحسابكِ ثم قدّمي طلب الإشراف منه.';
    elsif exists (select 1 from naturecare_private.supervisor_registrations where public.canonical_syrian_mobile(phone, true, true) = canonical)
      or exists (select 1 from naturecare_private.self_registrations where public.canonical_syrian_mobile(phone, true, true) = canonical) then
      fail := 'يوجد طلب تسجيل قيد الإنشاء لهذا الرقم. أعيدي المحاولة بعد دقائق.';
    end if;
  end if;
  insert into naturecare_private.registration_attempts(client_key, phone, outcome)
  values (p_client, coalesce(v_phone, nullif(checked ->> 'normalized', '')), case when fail is null then 'supervisor_ticket' else left(fail, 60) end);
  if fail is not null then
    return jsonb_build_object('ok', false, 'error', fail, 'suggestion', case when fail like 'هذا الكود مستخدم%' then naturecare_private.free_team_code() end);
  end if;
  insert into naturecare_private.supervisor_registrations(id, phone, name, province_id, assignment_id, code, team_name, team_code)
  values (p_request, v_phone, v_name, p_province, a.id, a.code, team_name, team_code);
  return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
end $$;

create or replace function public.supervisor_register_status(p_request uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('created', exists (select 1 from naturecare_private.supervisor_applications where id = p_request))
$$;

-- The account is created «waiting for the administration»: a staff account of type supervisor with no team, no
-- metadata role (so it is not listed among team leaders) and one pending application pinning the assignment.
create or replace function naturecare_private.open_supervisor_application(p_id uuid, p_user uuid, p_name text, p_phone text,
  p_province uuid, a naturecare_private.leader_assignments, p_team_name text, p_team_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare parties jsonb := naturecare_private.assignment_parties(a);
begin
  insert into naturecare_private.supervisor_applications(id, user_id, name, phone, province_id, assignment_id, pinned, team_name, team_code, history)
  values (p_id, p_user, p_name, p_phone, p_province, a.id, parties, p_team_name, p_team_code,
    jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'event', 'submitted', 'code', a.code)));
  perform public.notify('admin', null, 'supervisor_application', 'info', 'طلب مشرفة جديد: ' || p_name,
    'سجّلت بكود ' || (parties ->> 'holder_label') || ' ' || (parties ->> 'holder_name') || ' · فريق «' || p_team_name || '»', null);
  perform naturecare_private.leader_notify((parties ->> 'holder_auth_id')::uuid, 'code_application', 'سجّلت مشرفة بكودكِ',
    p_name || ' سجّلت بكودكِ وطلبها بانتظار قرار الإدارة.', null, p_id, null, 'code_application:' || p_id);
end $$;

create or replace function naturecare_private.activate_supervisor_registration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ticket uuid := (new.raw_app_meta_data ->> 'nc_supervisor_registration')::uuid; r naturecare_private.supervisor_registrations;
  a naturecare_private.leader_assignments;
begin
  if ticket is null then return new; end if;
  delete from naturecare_private.supervisor_registrations where id = ticket and expires_at > now() returning * into r;
  if not found then raise exception 'انتهت مهلة طلب التسجيل'; end if;
  if new.email is distinct from r.phone || '@sales.naturecare.local' or new.raw_app_meta_data ? 'nc_staff_request'
    or new.raw_app_meta_data ? 'nc_self_registration' or new.raw_app_meta_data ? 'sales_role' then
    raise exception 'تعذر مطابقة طلب التسجيل'; end if;
  select * into a from naturecare_private.leader_assignments where id = r.assignment_id for share;
  if not a.active then raise exception 'هذا الكود متوقف ولا يقبل تسجيلات جديدة'; end if;
  insert into naturecare_private.staff_accounts(user_id, request_id, created_by, role, name, phone, province_id)
  values (new.id, ticket, new.id, 'supervisor', r.name, r.phone, r.province_id);
  perform naturecare_private.open_supervisor_application(ticket, new.id, r.name, r.phone, r.province_id, a, r.team_name, r.team_code);
  return new;
end $$;
create trigger nc_supervisor_registration_after_insert after insert on auth.users
  for each row when (new.raw_app_meta_data ? 'nc_supervisor_registration')
  execute function naturecare_private.activate_supervisor_registration();
-- Supabase Auth writes app_metadata in a later UPDATE of the same row (as for nc_self_registration).
create trigger nc_supervisor_registration_after_update after update of raw_app_meta_data on auth.users
  for each row when (new.raw_app_meta_data ? 'nc_supervisor_registration'
    and not coalesce(old.raw_app_meta_data, '{}'::jsonb) ? 'nc_supervisor_registration')
  execute function naturecare_private.activate_supervisor_registration();

-- An existing leader account (signed in) asks to supervise a team with an assignment code, keeping its identity,
-- history and balance. One pending application per account.
create or replace function public.supervisor_apply(p_request uuid, p_code text, p_team_name text, p_team_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); s naturecare_private.staff_accounts; a naturecare_private.leader_assignments;
  team_name text := regexp_replace(btrim(coalesce(p_team_name, '')), '\s+', ' ', 'g'); team_code text := naturecare_private.code_norm(p_team_code);
  problem text;
begin
  if p_request is null then raise exception 'طلب غير صالح'; end if;
  if exists (select 1 from naturecare_private.supervisor_applications where id = p_request and user_id = me) then
    return public.supervisor_session(); end if;
  select * into s from naturecare_private.staff_accounts where user_id = me;
  if me is null or s.user_id is null or s.role not in ('supervisor', 'manager', 'deputy')
    or exists (select 1 from public.marketer_memberships where auth_user_id = me) then raise exception 'يتطلب حساب قيادة مبيعات فعالاً'; end if;
  perform pg_advisory_xact_lock(61374, 1);
  if exists (select 1 from naturecare_private.supervisor_applications where user_id = me and status = 'pending') then
    raise exception 'لديكِ طلب إشراف قيد المراجعة'; end if;
  if exists (select 1 from public.sales_teams where join_code = naturecare_private.code_norm(p_code)) then
    raise exception 'هذا كود فريق مسوّقات، اطلبي كود مديرة المبيعات.'; end if;
  select * into a from naturecare_private.leader_assignments where code = naturecare_private.code_norm(p_code) for share;
  if a.id is null then raise exception 'كود مديرة المبيعات غير صحيح'; end if;
  if not a.active then raise exception 'هذا الكود متوقف ولا يقبل تسجيلات جديدة'; end if;
  if length(team_name) not between 2 and 120 then raise exception 'اكتبي اسم الفريق الأول'; end if;
  problem := naturecare_private.team_code_problem(team_code, null, p_request);
  if problem is not null then raise exception '%', problem; end if;
  perform naturecare_private.open_supervisor_application(p_request, me, s.name, s.phone, s.province_id, a, team_name, team_code);
  return public.supervisor_session();
end $$;

-- 13. What the supervisor app opens with: waiting, rejected (with the reason and a new application), or her teams.
create or replace function naturecare_private.supervisor_teams_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'join_code', t.join_code, 'margin', t.default_margin,
    'primary', t.id = p.primary_team_id, 'active_members', (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved'),
    'pending_members', (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'pending'),
    'capacity', s.team_capacity, 'capacity_warn', s.team_capacity_warn,
    'manager_name', naturecare_private.person_name(t.manager_id),
    'deputy_name', case when t.deputy_id is not null then naturecare_private.person_name(t.deputy_id) end,
    'shares_swapped', t.leader_shares_swapped) order by (t.id = p.primary_team_id) desc, t.name, t.id), '[]'::jsonb)
  from public.sales_teams t cross join public.commerce_settings s left join naturecare_private.supervisor_profiles p on p.user_id = p_user
  where s.id and t.supervisor_auth_id = p_user and t.active
$$;
create or replace function public.supervisor_session()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); s naturecare_private.staff_accounts; app naturecare_private.supervisor_applications;
  teams jsonb;
begin
  if me is null or not public.subscription_is_current() or not public.owner_runtime_available() then return jsonb_build_object('state', 'none'); end if;
  select * into s from naturecare_private.staff_accounts where user_id = me;
  if s.user_id is null or exists (select 1 from public.marketer_memberships where auth_user_id = me) then return jsonb_build_object('state', 'none'); end if;
  teams := naturecare_private.supervisor_teams_json(me);
  select * into app from naturecare_private.supervisor_applications where user_id = me order by created_at desc limit 1;
  return jsonb_build_object('state', case when jsonb_array_length(teams) > 0 then 'active' when app.status = 'pending' then 'pending'
      when app.status = 'rejected' then 'rejected' else 'none' end,
    'name', s.name, 'teams', teams,
    'pending_team_requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'join_code', q.join_code,
       'created_at', q.created_at, 'status', q.status, 'note', q.note) order by q.created_at desc)
       from naturecare_private.team_requests q where q.supervisor_auth_id = me and (q.status = 'pending' or q.decided_at > now() - interval '30 days')), '[]'::jsonb),
    -- While waiting she sees her application and its state only: no prices, wallet or team.
    'application', case when app.id is not null then jsonb_build_object('id', app.id, 'status', app.status, 'reason', app.reason,
       'created_at', app.created_at, 'decided_at', app.decided_at, 'team_name', app.team_name, 'team_code', app.team_code,
       'holder_name', app.pinned ->> 'holder_name', 'holder_label', app.pinned ->> 'holder_label',
       'line', 'خط ' || (app.pinned ->> 'manager_name')) end);
end $$;

-- 14. The holder of a code reads the applications made with it (no decision, no note: decision 16).
create or replace function public.leader_code_applications()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor();
begin
  if me is null or not naturecare_private.leader_account_ok(me) then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone,
    'province', (select p.name from public.delivery_provinces p where p.id = s.province_id), 'created_at', s.created_at,
    'status', s.status, 'reason', s.reason, 'team', (select t.name from public.sales_teams t where t.id = s.team_id),
    'code', s.pinned ->> 'code') order by s.created_at desc)
    from naturecare_private.supervisor_applications s where (s.pinned ->> 'holder_auth_id')::uuid = me), '[]'::jsonb);
end $$;

-- 15. The administration's queue and decision.
create or replace function public.admin_supervisor_applications(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'user_id', s.user_id, 'name', s.name, 'phone', s.phone,
    'province', (select p.name from public.delivery_provinces p where p.id = s.province_id), 'status', s.status, 'reason', s.reason,
    'created_at', s.created_at, 'decided_at', s.decided_at, 'team_name', s.team_name, 'team_code', s.team_code, 'team_id', s.team_id,
    'pinned', s.pinned, 'current', naturecare_private.assignment_parties(a),
    'assignment_changed', not naturecare_private.same_parties(s.pinned, naturecare_private.assignment_parties(a)),
    'dual_role', s.user_id in (a.manager_auth_id, a.deputy_auth_id), 'history', s.history) order by s.created_at)
    from naturecare_private.supervisor_applications s join naturecare_private.leader_assignments a on a.id = s.assignment_id
    where p_status is null or s.status = p_status), '[]'::jsonb);
end $$;

-- Creates a team led by the pinned parties. Shared by an approved application and an approved additional team.
create or replace function naturecare_private.create_led_team(p_supervisor uuid, p_name text, p_code text, p_margin numeric,
  p_parties jsonb, p_dual boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare team uuid; s public.commerce_settings;
begin
  select * into s from public.commerce_settings where id;
  if p_margin is null or p_margin not between s.supervisor_min and s.supervisor_max then raise exception 'الهامش خارج حدود الإدارة'; end if;
  insert into public.sales_teams(name, join_code, supervisor_auth_id, default_margin, manager_id, deputy_id, active,
    leader_assignment_id, leader_shares_swapped, dual_leadership, created_at)
  values (p_name, p_code, p_supervisor, p_margin, (p_parties ->> 'manager_auth_id')::uuid, (p_parties ->> 'deputy_auth_id')::uuid, true,
    (p_parties ->> 'assignment_id')::uuid, p_parties ->> 'holder' = 'deputy', coalesce(p_dual, false), clock_timestamp())
  returning id into team;
  return team;
end $$;

create or replace function public.admin_supervisor_application_decide(p_id uuid, p_key uuid, p_approve boolean, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare app naturecare_private.supervisor_applications; a naturecare_private.leader_assignments; current jsonb; actor uuid := public.current_business_auth_id();
  v_reason text := nullif(btrim(coalesce(p_data ->> 'reason', '')), ''); v_name text; v_code text; margin numeric; team uuid;
  relink uuid := nullif(p_data ->> 'relink_assignment_id', '')::uuid; dual boolean;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_key is null or p_approve is null then raise exception 'اختاري القرار'; end if;
  select * into app from naturecare_private.supervisor_applications where id = p_id for update;
  if app.id is null then raise exception 'الطلب غير موجود'; end if;
  if app.status <> 'pending' then
    -- The same decision sent again (a lost reply) returns what is known; any other decision is refused.
    if app.decision_key = p_key then return jsonb_build_object('status', app.status, 'team_id', app.team_id); end if;
    raise exception 'سبق اتخاذ قرار في هذا الطلب'; end if;
  if not p_approve then
    if v_reason is null or length(v_reason) < 3 then raise exception 'اكتبي سبب الرفض'; end if;
    update naturecare_private.supervisor_applications set status = 'rejected', reason = left(v_reason, 300), decided_by = actor,
      decided_at = clock_timestamp(), decision_key = p_key,
      history = history || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'event', 'rejected', 'actor', actor, 'reason', v_reason))
    where id = app.id;
    perform naturecare_private.leader_notify(app.user_id, 'application_decision', 'رُفض طلب الإشراف', 'السبب: ' || v_reason, null, app.id, null,
      'application_decision:' || app.id);
    perform naturecare_private.leader_notify((app.pinned ->> 'holder_auth_id')::uuid, 'code_application', 'قرار طلب مسجّل بكودكِ',
      app.name || ': رفضت الإدارة الطلب.', null, app.id, null, 'code_application_decision:' || app.id);
    return jsonb_build_object('status', 'rejected');
  end if;
  perform pg_advisory_xact_lock(61374, 1);
  -- An explicit relink to another active assignment, recorded in the application history (question 16).
  if relink is not null then
    if coalesce((p_data ->> 'confirm_relink')::boolean, false) is not true then raise exception 'أكّدي ربط الطلب بالتعيين الجديد'; end if;
    select * into a from naturecare_private.leader_assignments where id = relink for share;
    if a.id is null or not a.active then raise exception 'التعيين البديل غير فعّال'; end if;
    update naturecare_private.supervisor_applications set assignment_id = a.id, pinned = naturecare_private.assignment_parties(a),
      history = history || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'event', 'relinked', 'actor', actor,
        'from', app.pinned, 'to', naturecare_private.assignment_parties(a)))
    where id = app.id returning * into app;
  else
    select * into a from naturecare_private.leader_assignments where id = app.assignment_id for share;
  end if;
  current := naturecare_private.assignment_parties(a);
  if not naturecare_private.same_parties(app.pinned, current) then
    raise exception 'تغيّر تعيين القيادة منذ التسجيل؛ راجعي «ما ثُبّت» مقابل «الحالي» ثم ارفضي بسبب أو اربطي الطلب صراحة بتعيين فعّال';
  end if;
  dual := app.user_id in (a.manager_auth_id, a.deputy_auth_id);
  if dual and coalesce((p_data ->> 'allow_dual_role')::boolean, false) is not true then
    raise exception 'صاحبة الطلب نفسها في قيادة هذا الخط؛ يلزم تعيين إداري صريح بالحصتين';
  end if;
  if not naturecare_private.leader_account_ok((current ->> 'manager_auth_id')::uuid)
    or ((current ->> 'deputy_auth_id') is not null and not naturecare_private.leader_account_ok((current ->> 'deputy_auth_id')::uuid)) then
    raise exception 'حساب في قيادة التعيين لم يعد فعالاً'; end if;
  if exists (select 1 from public.marketer_memberships where auth_user_id = app.user_id) then raise exception 'الحساب مرتبط بعضوية مسوّقة'; end if;
  v_name := regexp_replace(btrim(coalesce(p_data ->> 'team_name', app.team_name)), '\s+', ' ', 'g');
  v_code := naturecare_private.code_norm(coalesce(p_data ->> 'team_code', app.team_code));
  if length(v_name) not between 2 and 120 then raise exception 'اكتبي اسم الفريق'; end if;
  if naturecare_private.team_code_problem(v_code, null, app.id) is not null then
    raise exception '%', naturecare_private.team_code_problem(v_code, null, app.id); end if;
  margin := coalesce(nullif(p_data ->> 'margin', '')::numeric, (select supervisor_min from public.commerce_settings where id));
  team := naturecare_private.create_led_team(app.user_id, v_name, v_code, margin, current, dual);
  insert into naturecare_private.supervisor_profiles(user_id, primary_team_id) values (app.user_id, team)
  on conflict (user_id) do update set primary_team_id = coalesce(naturecare_private.supervisor_profiles.primary_team_id, excluded.primary_team_id),
    updated_at = clock_timestamp();
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('sales_role', 'supervisor')
  where id = app.user_id and coalesce(raw_app_meta_data ->> 'sales_role', '') = '';
  update naturecare_private.supervisor_applications set status = 'approved', decided_by = actor, decided_at = clock_timestamp(),
    decision_key = p_key, team_id = team, team_name = v_name, team_code = v_code,
    history = history || jsonb_build_array(jsonb_build_object('at', clock_timestamp(), 'event', 'approved', 'actor', actor, 'team_id', team))
  where id = app.id;
  perform naturecare_private.leader_notify(app.user_id, 'application_decision', 'وافقت الإدارة على طلب الإشراف',
    'فريقكِ «' || v_name || '» جاهز. كود الانضمام ' || v_code || '.', team, app.id, null, 'application_decision:' || app.id);
  perform naturecare_private.leader_notify((app.pinned ->> 'holder_auth_id')::uuid, 'code_application', 'قرار طلب مسجّل بكودكِ',
    app.name || ': وافقت الإدارة وأُنشئ فريق «' || v_name || '».', team, app.id, null, 'code_application_decision:' || app.id);
  return jsonb_build_object('status', 'approved', 'team_id', team);
end $$;

-- 16. Additional teams: requested from the app, decided by the administration with a note (decision 12).
create or replace function naturecare_private.my_primary_team(p_user uuid) returns public.sales_teams
language sql stable security definer set search_path = '' as $$
  select t.* from public.sales_teams t left join naturecare_private.supervisor_profiles p on p.user_id = p_user
  where t.supervisor_auth_id = p_user and t.active
  order by (t.id = p.primary_team_id) desc, t.created_at nulls first, t.team_no limit 1
$$;
create or replace function public.supervisor_team_request(p_request uuid, p_name text, p_code text, p_margin numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); base public.sales_teams; a naturecare_private.leader_assignments; parties jsonb;
  team_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); team_code text := naturecare_private.code_norm(p_code);
  problem text; s public.commerce_settings;
begin
  if p_request is null then raise exception 'طلب غير صالح'; end if;
  if exists (select 1 from naturecare_private.team_requests where id = p_request and supervisor_auth_id = me) then return public.supervisor_session(); end if;
  base := naturecare_private.my_primary_team(me);
  if me is null or base.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61374, 1);
  select * into s from public.commerce_settings where id;
  if length(team_name) not between 2 and 120 then raise exception 'اكتبي اسم الفريق'; end if;
  problem := naturecare_private.team_code_problem(team_code, null, p_request);
  if problem is not null then raise exception '%', problem; end if;
  if p_margin is null or p_margin not between s.supervisor_min and s.supervisor_max then raise exception 'الهامش خارج حدود الإدارة'; end if;
  -- Leadership is copied from the primary team, never chosen by the supervisor.
  if base.leader_assignment_id is not null then
    select * into a from naturecare_private.leader_assignments where id = base.leader_assignment_id;
    parties := naturecare_private.assignment_parties(a);
  else
    parties := jsonb_build_object('assignment_id', null, 'manager_auth_id', base.manager_id, 'deputy_auth_id', base.deputy_id,
      'holder', case when base.leader_shares_swapped then 'deputy' else 'manager' end, 'active', true,
      'manager_name', naturecare_private.person_name(base.manager_id));
  end if;
  insert into naturecare_private.team_requests(id, supervisor_auth_id, base_team_id, name, join_code, default_margin, pinned)
  values (p_request, me, base.id, team_name, team_code, p_margin, parties || jsonb_build_object('swapped', base.leader_shares_swapped));
  perform public.notify('admin', null, 'team_request', 'info', 'طلب فريق إضافي: ' || team_name,
    naturecare_private.person_name(me) || ' تطلب فريقاً إضافياً بكود ' || team_code, null);
  return public.supervisor_session();
end $$;

create or replace function public.admin_team_requests(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'supervisor', naturecare_private.person_name(q.supervisor_auth_id),
    'supervisor_auth_id', q.supervisor_auth_id, 'base_team', (select t.name from public.sales_teams t where t.id = q.base_team_id),
    'name', q.name, 'join_code', q.join_code, 'margin', q.default_margin, 'status', q.status, 'note', q.note,
    'created_at', q.created_at, 'decided_at', q.decided_at, 'pinned', q.pinned, 'team_id', q.team_id,
    'teams', (select count(*) from public.sales_teams t where t.supervisor_auth_id = q.supervisor_auth_id and t.active)) order by q.created_at)
    from naturecare_private.team_requests q where p_status is null or q.status = p_status), '[]'::jsonb);
end $$;

create or replace function public.admin_team_request_decide(p_id uuid, p_key uuid, p_approve boolean, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q naturecare_private.team_requests; a naturecare_private.leader_assignments; current jsonb; team uuid; actor uuid := public.current_business_auth_id();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_key is null or p_approve is null then raise exception 'اختاري القرار'; end if;
  select * into q from naturecare_private.team_requests where id = p_id for update;
  if q.id is null then raise exception 'الطلب غير موجود'; end if;
  if q.status <> 'pending' then
    if q.decision_key = p_key then return jsonb_build_object('status', q.status, 'team_id', q.team_id); end if;
    raise exception 'سبق اتخاذ قرار في هذا الطلب'; end if;
  if not p_approve then
    if v_note is null then raise exception 'اكتبي ملاحظة الرفض'; end if;
    update naturecare_private.team_requests set status = 'rejected', note = left(v_note, 300), decided_by = actor, decided_at = clock_timestamp(),
      decision_key = p_key where id = q.id;
    perform naturecare_private.leader_notify(q.supervisor_auth_id, 'team_request_decision', 'رُفض طلب الفريق «' || q.name || '»',
      'ملاحظة الإدارة: ' || v_note, null, q.id, null, 'team_request_decision:' || q.id);
    return jsonb_build_object('status', 'rejected');
  end if;
  perform pg_advisory_xact_lock(61374, 1);
  if (q.pinned ->> 'assignment_id') is not null then
    select * into a from naturecare_private.leader_assignments where id = (q.pinned ->> 'assignment_id')::uuid for share;
    current := naturecare_private.assignment_parties(a);
    if not naturecare_private.same_parties(q.pinned, current) then
      raise exception 'تغيّر تعيين القيادة منذ الطلب؛ ارفضي بملاحظة واطلبي من المشرفة إعادة الطلب'; end if;
  else
    current := q.pinned;
  end if;
  if not exists (select 1 from public.sales_teams t where t.supervisor_auth_id = q.supervisor_auth_id and t.active) then
    raise exception 'لم تعد للمشرفة فرق فعالة'; end if;
  team := naturecare_private.create_led_team(q.supervisor_auth_id, q.name, q.join_code, q.default_margin, current, false);
  update public.sales_teams set leader_shares_swapped = coalesce((q.pinned ->> 'swapped')::boolean, false) where id = team;
  update naturecare_private.team_requests set status = 'approved', note = v_note, decided_by = actor, decided_at = clock_timestamp(),
    decision_key = p_key, team_id = team where id = q.id;
  perform naturecare_private.leader_notify(q.supervisor_auth_id, 'team_request_decision', 'قُبل الفريق «' || q.name || '»',
    coalesce('ملاحظة الإدارة: ' || v_note, 'كود الانضمام ' || q.join_code || ' يعمل الآن.'), team, q.id, null, 'team_request_decision:' || q.id);
  return jsonb_build_object('status', 'approved', 'team_id', team);
end $$;

-- 17. The supervisor's own team settings: name and six-digit code, checked at once with a free suggestion.
create or replace function naturecare_private.my_team(p_team uuid) returns public.sales_teams
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams; me uuid := naturecare_private.sales_actor();
begin
  select * into t from public.sales_teams where id = p_team and supervisor_auth_id = me and active;
  if me is null or t.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  return t;
end $$;
create or replace function public.supervisor_team_code_check(p_team uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); v text := naturecare_private.code_norm(p_code);
  problem text := naturecare_private.team_code_problem(naturecare_private.code_norm(p_code), p_team);
begin
  if v = t.join_code then return jsonb_build_object('ok', false, 'code', v, 'error', 'هذا هو الكود الحالي'); end if;
  return jsonb_build_object('ok', problem is null, 'code', v, 'error', problem,
    'suggestion', case when problem is not null then naturecare_private.free_team_code() end);
end $$;
create or replace function public.supervisor_team_code_change(p_team uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); v text := naturecare_private.code_norm(p_code); problem text;
begin
  perform pg_advisory_xact_lock(61374, 1);
  if v = t.join_code then return jsonb_build_object('join_code', v); end if;
  problem := naturecare_private.team_code_problem(v, p_team);
  if problem is not null then raise exception '%', problem; end if;
  -- The old code stops at once for new registrations; registrations already in progress keep their team.
  update public.sales_teams set join_code = v where id = t.id;
  perform naturecare_private.leader_notify(t.supervisor_auth_id, 'team_code_changed', 'تغيّر كود فريق «' || t.name || '»',
    'الكود الجديد ' || v || '. الكود القديم لم يعد يعمل للتسجيلات الجديدة.', t.id, null, null, null);
  return jsonb_build_object('join_code', v, 'previous', t.join_code);
end $$;
create or replace function public.supervisor_team_rename(p_team uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); v text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if length(v) not between 2 and 120 then raise exception 'اكتبي اسم الفريق'; end if;
  update public.sales_teams set name = v where id = t.id;
  return jsonb_build_object('name', v);
end $$;

-- 18. Capacity: every path that makes a membership «approved» in a team passes here. A transaction-scoped advisory
-- lock per team (not a row lock: decide_marketer_membership and order creation hold FOR SHARE on the team row, and
-- upgrading two share locks would deadlock) serialises the count; only the target team is locked, so two opposite
-- transfers never wait on each other. Memberships already above the cap are never dropped.
create or replace function naturecare_private.team_capacity_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cap int; active_count int;
begin
  if new.status <> 'approved' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'approved' and old.team_id = new.team_id then return new; end if;
  perform pg_advisory_xact_lock(61373, hashtext(new.team_id::text));
  select team_capacity into cap from public.commerce_settings where id;
  select count(*) into active_count from public.marketer_memberships m where m.team_id = new.team_id and m.status = 'approved' and m.id <> new.id;
  if active_count >= coalesce(cap, 100) then
    raise exception 'الفريق مكتمل: % مسوّقة مفعّلة من %. لا يمكن تفعيل مسوّقة إضافية فيه.', active_count, coalesce(cap, 100);
  end if;
  return new;
end $$;
create trigger nc_team_capacity before insert or update of status, team_id on public.marketer_memberships
  for each row execute function naturecare_private.team_capacity_guard();

-- 19. Membership history, written by the database for every path (app, console, triggers).
create or replace function naturecare_private.log_membership_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare src text := coalesce(nullif(current_setting('naturecare.membership_source', true), ''),
    case when public.is_admin() then 'admin' when exists (select 1 from public.sales_teams t where t.id = new.team_id
      and t.supervisor_auth_id = public.current_business_auth_id()) then 'supervisor' else 'system' end);
  why text := nullif(current_setting('naturecare.membership_reason', true), ''); kind text;
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.membership_periods(member_id, team_id, started_at) values (new.id, new.team_id, clock_timestamp());
    insert into naturecare_private.membership_events(member_id, team_id, kind, source, actor)
    values (new.id, new.team_id, case when new.status = 'approved' then 'approved' else 'requested' end, src, public.current_business_auth_id());
    return new;
  end if;
  if new.team_id is distinct from old.team_id then
    update naturecare_private.membership_periods set ended_at = clock_timestamp() where member_id = new.id and ended_at is null;
    insert into naturecare_private.membership_periods(member_id, team_id, started_at) values (new.id, new.team_id, clock_timestamp());
    insert into naturecare_private.membership_events(member_id, team_id, from_team_id, kind, source, reason, actor)
    values (new.id, new.team_id, old.team_id, 'transferred', src, why, public.current_business_auth_id());
  end if;
  if new.status is distinct from old.status then
    kind := case when new.status = 'approved' and old.status = 'suspended' then 'reactivated' when new.status = 'approved' then 'approved'
      when new.status = 'rejected' then 'rejected' when new.status = 'suspended' then 'suspended' else 'requested' end;
    insert into naturecare_private.membership_events(member_id, team_id, kind, source, reason, actor)
    values (new.id, new.team_id, kind, src, why, public.current_business_auth_id());
  end if;
  return new;
end $$;
create trigger nc_membership_history after insert or update of status, team_id on public.marketer_memberships
  for each row execute function naturecare_private.log_membership_change();

-- 20. The supervisor decides her own team's memberships with a reason; she never reverses an administration stop.
create or replace function public.supervisor_member_decide(p_member uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare why text := nullif(btrim(coalesce(p_reason, '')), ''); m public.marketer_memberships;
begin
  if p_approve is null then raise exception 'اختاري القرار'; end if;
  if not p_approve and (why is null or length(why) < 3) then raise exception 'اكتبي سبب الرفض'; end if;
  perform set_config('naturecare.membership_source', 'supervisor', true);
  perform set_config('naturecare.membership_reason', coalesce(left(why, 300), ''), true);
  perform naturecare_private.decide_marketer_membership(p_member, p_approve, false, null);
  select * into m from public.marketer_memberships where id = p_member;
  return jsonb_build_object('status', m.status);
end $$;

create or replace function public.supervisor_member_set_active(p_member uuid, p_active boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); m public.marketer_memberships; why text := nullif(btrim(coalesce(p_reason, '')), '');
  last_stop text;
begin
  if p_active is null then raise exception 'اختاري الإجراء'; end if;
  if why is null or length(why) < 3 then raise exception 'اكتبي السبب'; end if;
  select mm.* into m from public.marketer_memberships mm join public.sales_teams t on t.id = mm.team_id
  where mm.id = p_member and t.supervisor_auth_id = me and t.active for update of mm;
  if m.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  if p_active then
    if m.status = 'approved' then return jsonb_build_object('status', m.status); end if;
    if m.status <> 'suspended' then raise exception 'يمكن إعادة تفعيل العضويات الموقوفة فقط'; end if;
    select e.source into last_stop from naturecare_private.membership_events e where e.member_id = m.id and e.kind = 'suspended' order by e.at desc, e.id desc limit 1;
    if last_stop = 'admin' then raise exception 'أوقفت الإدارة هذه العضوية؛ إعادة تفعيلها للإدارة'; end if;
    if m.marketer_id is null or not exists (select 1 from public.marketers where id = m.marketer_id and active) then
      raise exception 'سجل المسوّقة موقوف لدى الإدارة'; end if;
  else
    if m.status = 'suspended' then return jsonb_build_object('status', m.status); end if;
    if m.status <> 'approved' then raise exception 'يمكن إيقاف العضويات المفعّلة فقط'; end if;
  end if;
  perform set_config('naturecare.membership_source', 'supervisor', true);
  perform set_config('naturecare.membership_reason', left(why, 300), true);
  update public.marketer_memberships set status = case when p_active then 'approved' else 'suspended' end, decided_by = me,
    decided_at = greatest(clock_timestamp(), m.decided_at + interval '1 microsecond') where id = m.id returning * into m;
  return jsonb_build_object('status', m.status);
end $$;

-- 21. Manager and deputy exchange their share rates on a team registered with the deputy's code (decision 10).
create or replace function naturecare_private.snapshot_leader_shares()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; s public.commerce_settings; manager_rate numeric; deputy_rate numeric;
begin
  select * into t from public.sales_teams where id = new.team_id;
  select * into s from public.commerce_settings where id;
  manager_rate := case when t.leader_shares_swapped then coalesce(s.deputy_rate, 0) else coalesce(s.manager_rate, 0) end;
  deputy_rate := case when t.leader_shares_swapped then coalesce(s.manager_rate, 0) else coalesce(s.deputy_rate, 0) end;
  new.manager_auth_id := t.manager_id;
  new.deputy_auth_id := t.deputy_id;
  new.manager_share := case when t.manager_id is null then 0 else round(new.admin_price * manager_rate / 100, 2) end;
  new.deputy_share := case when t.deputy_id is null then 0 else round(new.admin_price * deputy_rate / 100, 2) end;
  if exists(select 1 from public.order_items i where i.id = new.item_id and i.offer ->> 'role' = 'free') then
    new.manager_share := 0; new.deputy_share := 0;
  end if;
  return new;
end $$;

-- 22. A self-registration with the code of a full team is refused up front (a courtesy: the real cap is at activation).
create or replace function naturecare_private.team_full(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.marketer_memberships m where m.team_id = p_team and m.status = 'approved')
    >= coalesce((select team_capacity from public.commerce_settings where id), 100)
$$;
create or replace function public.marketer_register_prepare(p_request uuid, p_code text, p_name text, p_phone text, p_province uuid, p_client text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  checked jsonb := public.syrian_mobile_result(p_phone);
  v_phone text := checked->>'local';
  canonical text := checked->>'canonical';
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  team public.sales_teams;
  live naturecare_private.self_registrations;
  fail text;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  perform pg_advisory_xact_lock(61372, 2);
  delete from naturecare_private.registration_attempts where created_at < now() - interval '2 days';
  delete from naturecare_private.self_registrations where expires_at <= now();

  -- An exact retry of a ticket still waiting for Auth gets the same answer (lost reply on the network).
  select * into live from naturecare_private.self_registrations where id = p_request;
  if found and live.phone = v_phone then
    return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
  end if;

  if (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '10 minutes') >= 20
  or (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '1 day') >= 60 then
    fail := 'محاولات كثيرة. انتظري قليلاً ثم أعيدي المحاولة.';
  elsif not (checked->>'valid')::boolean then fail := checked->>'message';
  elsif (select count(*) from naturecare_private.registration_attempts where public.canonical_syrian_mobile(phone,true,true) = canonical and created_at > now() - interval '1 day') >= 5 then
    fail := 'محاولات كثيرة لهذا الرقم اليوم. أعيدي المحاولة غداً أو تواصلي مع مشرفتك.';
  elsif length(v_name) not between 2 and 120 then fail := 'اكتبي الاسم الكامل.';
  elsif p_request is null then fail := 'طلب غير صالح.';
  elsif not public.subscription_is_current() or not public.owner_runtime_available() then fail := 'التسجيل غير متاح حالياً.';
  end if;

  if fail is null then
    select * into team from public.sales_teams where join_code = naturecare_private.code_norm(p_code);
    if team.id is null then
      fail := case when exists (select 1 from naturecare_private.leader_assignments where code = naturecare_private.code_norm(p_code))
        then 'هذا كود تسجيل مشرفات، اطلبي كود الفريق من مشرفتك.' else 'كود الفريق غير صحيح. تأكدي منه مع مشرفتك.' end;
    elsif not team.active or team.supervisor_auth_id is null then fail := 'هذا الفريق لا يستقبل مسوّقات حالياً. تواصلي مع مشرفتك.';
    elsif naturecare_private.team_full(team.id) then fail := 'الفريق مكتمل، اطلبي كود فريق آخر من مشرفتك.';
    elsif not exists (select 1 from public.delivery_provinces where id = p_province and active) then fail := 'اختاري محافظة متاحة.';
    elsif exists (select 1 from naturecare_private.staff_accounts where public.canonical_syrian_mobile(phone,true,true) = canonical)
       or exists (select 1 from public.captains c where public.canonical_syrian_mobile(c.phone,true,true) = canonical or (pg_catalog.split_part(pg_catalog.lower(c.email),'@',2) = 'captain.local' and public.canonical_syrian_mobile(pg_catalog.split_part(c.email,'@',1),true,true) = canonical))
       or exists (select 1 from auth.users u where pg_catalog.split_part(pg_catalog.lower(u.email),'@',2) in ('sales.naturecare.local','captain.local') and public.canonical_syrian_mobile(pg_catalog.split_part(u.email,'@',1),true,true) = canonical) then
      fail := 'هذا الرقم مسجّل مسبقاً. سجّلي الدخول، أو اطلبي من الإدارة استعادة الوصول.';
    elsif exists (select 1 from naturecare_private.self_registrations where public.canonical_syrian_mobile(phone,true,true) = canonical)
       or exists (select 1 from naturecare_private.supervisor_registrations where public.canonical_syrian_mobile(phone,true,true) = canonical) then
      fail := 'يوجد طلب تسجيل قيد الإنشاء لهذا الرقم. أعيدي المحاولة بعد دقائق.';
    elsif (select count(*) from naturecare_private.registration_attempts where outcome = 'ticket' and created_at > now() - interval '1 day') >= 200 then
      fail := 'التسجيل متوقف مؤقتاً. أعيدي المحاولة لاحقاً.';
    end if;
  end if;

  insert into naturecare_private.registration_attempts(client_key, phone, outcome)
  values (p_client, coalesce(v_phone,nullif(checked->>'normalized','')), case when fail is null then 'ticket' else left(fail, 60) end);
  if fail is not null then return jsonb_build_object('ok', false, 'error', fail); end if;

  insert into naturecare_private.self_registrations(id, phone, name, province_id, team_id)
  values (p_request, v_phone, v_name, p_province, team.id);
  return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
end $function$;

-- Joining from a signed-in account reads Arabic-Indic digits too, and says so when the code is a leadership code.
create or replace function public.commerce_join_team(p_code text, p_name text, p_phone text, p_province uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := naturecare_private.sales_actor(); team uuid; result uuid;
begin
  if actor is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'سجل الدخول أولًا'; end if;
  if exists (select 1 from public.admins where auth_user_id = actor) or exists (select 1 from public.captains where auth_user_id = actor)
    or exists (select 1 from public.subscription_owners where user_id = actor) then raise exception 'استخدم حساب المسوّقة المستقل'; end if;
  select id into team from public.sales_teams where join_code = naturecare_private.code_norm(p_code) and active for share;
  if team is null then
    if exists (select 1 from naturecare_private.leader_assignments where code = naturecare_private.code_norm(p_code)) then
      raise exception 'هذا كود تسجيل مشرفات، اطلبي كود الفريق من مشرفتك'; end if;
    raise exception 'كود الفريق غير صالح';
  end if;
  if not exists (select 1 from public.delivery_provinces where id = p_province and active) then raise exception 'المحافظة غير متاحة'; end if;
  insert into public.marketer_memberships(auth_user_id, team_id, name, phone, province_id)
  values (actor, team, btrim(p_name), btrim(p_phone), p_province) returning id into result;
  return result;
end $$;

-- 23. The supervisor's inbox.
create or replace function public.supervisor_notices(p_before timestamptz default null, p_limit integer default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor();
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me and role in ('supervisor', 'manager', 'deputy')) then
    raise exception 'غير مسموح'; end if;
  return jsonb_build_object('unread', (select count(*) from naturecare_private.leader_notices where user_id = me and read_at is null),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body,
      'team_id', n.team_id, 'ref_id', n.ref_id, 'order_id', n.order_id, 'sensitive', n.sensitive, 'created_at', n.created_at,
      'read', n.read_at is not null) order by n.created_at desc) from (select * from naturecare_private.leader_notices
      where user_id = me and (p_before is null or created_at < p_before) order by created_at desc
      limit least(greatest(coalesce(p_limit, 40), 1), 100)) n), '[]'::jsonb));
end $$;
create or replace function public.supervisor_notice_read(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update naturecare_private.leader_notices set read_at = coalesce(read_at, clock_timestamp())
  where (p_id is null or id = p_id) and user_id = naturecare_private.sales_actor()
$$;

-- Execution: signed-in accounts call the public functions; the registration helpers are for the service role (the
-- marketer-register Edge Function) only.
revoke all on function public.admin_leader_assignments from public, anon;
grant execute on function public.admin_leader_assignments to authenticated;
revoke all on function public.admin_leader_assignment_save from public, anon;
grant execute on function public.admin_leader_assignment_save to authenticated;
revoke all on function public.admin_leader_assignment_stop from public, anon;
grant execute on function public.admin_leader_assignment_stop to authenticated;
revoke all on function public.supervisor_code_check from public, anon, authenticated;
grant execute on function public.supervisor_code_check to service_role;
revoke all on function public.supervisor_register_prepare from public, anon, authenticated;
grant execute on function public.supervisor_register_prepare to service_role;
revoke all on function public.supervisor_register_status from public, anon, authenticated;
grant execute on function public.supervisor_register_status to service_role;
revoke all on function public.supervisor_apply from public, anon;
grant execute on function public.supervisor_apply to authenticated;
revoke all on function public.supervisor_session from public, anon;
grant execute on function public.supervisor_session to authenticated;
revoke all on function public.leader_code_applications from public, anon;
grant execute on function public.leader_code_applications to authenticated;
revoke all on function public.admin_supervisor_applications from public, anon;
grant execute on function public.admin_supervisor_applications to authenticated;
revoke all on function public.admin_supervisor_application_decide from public, anon;
grant execute on function public.admin_supervisor_application_decide to authenticated;
revoke all on function public.supervisor_team_request from public, anon;
grant execute on function public.supervisor_team_request to authenticated;
revoke all on function public.admin_team_requests from public, anon;
grant execute on function public.admin_team_requests to authenticated;
revoke all on function public.admin_team_request_decide from public, anon;
grant execute on function public.admin_team_request_decide to authenticated;
revoke all on function public.supervisor_team_code_check from public, anon;
grant execute on function public.supervisor_team_code_check to authenticated;
revoke all on function public.supervisor_team_code_change from public, anon;
grant execute on function public.supervisor_team_code_change to authenticated;
revoke all on function public.supervisor_team_rename from public, anon;
grant execute on function public.supervisor_team_rename to authenticated;
revoke all on function public.supervisor_member_decide from public, anon;
grant execute on function public.supervisor_member_decide to authenticated;
revoke all on function public.supervisor_member_set_active from public, anon;
grant execute on function public.supervisor_member_set_active to authenticated;
revoke all on function public.supervisor_notices from public, anon;
grant execute on function public.supervisor_notices to authenticated;
revoke all on function public.supervisor_notice_read from public, anon;
grant execute on function public.supervisor_notice_read to authenticated;
revoke all on all functions in schema naturecare_private from public, anon, authenticated;
