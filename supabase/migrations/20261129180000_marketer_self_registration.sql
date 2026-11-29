-- A marketer can create her own account from the app with her team's join code. The account is created by the
-- marketer-register Edge Function (service role, never the app) and lands as a *pending* membership: she cannot
-- see prices or sell until the team's supervisor approves her (commerce_decide_member).
--
-- Identity is the same as for accounts made in the console: the Auth email is <phone>@sales.naturecare.local and
-- the profile lives in naturecare_private.staff_accounts with role 'marketer', so sign-in, profile and the console
-- staff list work the same for both. The phone is unique across all staff and captains.
--
-- Abuse control: every attempt is recorded before it is judged (the function returns an error instead of raising,
-- so the record survives): per client key (a hash of the caller's address) 20 per 10 minutes and 60 per day (many people share one
-- public address behind carrier NAT or an office Wi-Fi during team onboarding), per
-- phone 5 per day, and at most 200 self-registrations per day in total. A wrong join code counts as an attempt.

create table naturecare_private.registration_attempts (
  id bigint generated always as identity primary key,
  client_key text not null check (length(client_key) between 16 and 128),
  phone text,
  outcome text not null,
  created_at timestamptz not null default now()
);
create index registration_attempts_client on naturecare_private.registration_attempts(client_key, created_at desc);
create index registration_attempts_phone on naturecare_private.registration_attempts(phone, created_at desc);

create table naturecare_private.self_registrations (
  id uuid primary key,
  phone text not null unique check (phone ~ '^09[0-9]{8}$'),
  name text not null check (length(name) between 2 and 120),
  province_id uuid not null references public.delivery_provinces(id),
  team_id uuid not null references public.sales_teams(id),
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index self_registrations_team on naturecare_private.self_registrations(team_id);
revoke all on naturecare_private.registration_attempts, naturecare_private.self_registrations from public, anon, authenticated;

-- Step 1 (service role only): judge the request and issue a 5-minute ticket that only Auth's user insert can redeem.
create function public.marketer_register_prepare(p_request uuid, p_code text, p_name text, p_phone text,
  p_province uuid, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := btrim(coalesce(p_phone, ''));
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
  elsif v_phone !~ '^09[0-9]{8}$' then fail := 'اكتبي رقماً سورياً من 10 خانات يبدأ بـ 09.';
  elsif (select count(*) from naturecare_private.registration_attempts where phone = btrim(p_phone) and created_at > now() - interval '1 day') >= 5 then
    fail := 'محاولات كثيرة لهذا الرقم اليوم. أعيدي المحاولة غداً أو تواصلي مع مشرفتك.';
  elsif length(v_name) not between 2 and 120 then fail := 'اكتبي الاسم الكامل.';
  elsif p_request is null then fail := 'طلب غير صالح.';
  elsif not public.subscription_is_current() or not public.owner_runtime_available() then fail := 'التسجيل غير متاح حالياً.';
  end if;

  if fail is null then
    select * into team from public.sales_teams where join_code = upper(btrim(coalesce(p_code, '')));
    if team.id is null then fail := 'كود الفريق غير صحيح. تأكدي منه مع مشرفتك.';
    elsif not team.active or team.supervisor_auth_id is null then fail := 'هذا الفريق لا يستقبل مسوّقات حالياً. تواصلي مع مشرفتك.';
    elsif not exists (select 1 from public.delivery_provinces where id = p_province and active) then fail := 'اختاري محافظة متاحة.';
    elsif exists (select 1 from naturecare_private.staff_accounts where phone = v_phone)
       or exists (select 1 from public.captains c where c.phone = v_phone or c.email = v_phone || '@captain.local')
       or exists (select 1 from auth.users u where lower(u.email) in (v_phone || '@sales.naturecare.local', v_phone || '@captain.local')) then
      fail := 'هذا الرقم مسجّل مسبقاً. سجّلي الدخول، أو اطلبي من الإدارة استعادة الوصول.';
    elsif exists (select 1 from naturecare_private.self_registrations where phone = v_phone) then
      fail := 'يوجد طلب تسجيل قيد الإنشاء لهذا الرقم. أعيدي المحاولة بعد دقائق.';
    elsif (select count(*) from naturecare_private.registration_attempts where outcome = 'ticket' and created_at > now() - interval '1 day') >= 200 then
      fail := 'التسجيل متوقف مؤقتاً. أعيدي المحاولة لاحقاً.';
    end if;
  end if;

  insert into naturecare_private.registration_attempts(client_key, phone, outcome)
  values (p_client, nullif(btrim(coalesce(p_phone, '')), ''), case when fail is null then 'ticket' else left(fail, 60) end);
  if fail is not null then return jsonb_build_object('ok', false, 'error', fail); end if;

  insert into naturecare_private.self_registrations(id, phone, name, province_id, team_id)
  values (p_request, v_phone, v_name, p_province, team.id);
  return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
end $$;

-- Step 3 (service role only): did Auth's insert redeem the ticket? Only "created: false" proves it did not.
create function public.marketer_register_status(p_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('created', exists (select 1 from naturecare_private.staff_accounts where request_id = p_request))
$$;

-- Step 2: Auth inserts the user (then writes app_metadata by update). The ticket becomes a marketer profile and a
-- pending membership in the same transaction, or the whole user is rolled back.
create function naturecare_private.activate_self_registration() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ticket uuid := (new.raw_app_meta_data ->> 'nc_self_registration')::uuid; r naturecare_private.self_registrations;
begin
  if ticket is null then return new; end if;
  delete from naturecare_private.self_registrations where id = ticket and expires_at > now() returning * into r;
  if not found then raise exception 'انتهت مهلة طلب التسجيل'; end if;
  if new.email is distinct from r.phone || '@sales.naturecare.local' or new.raw_app_meta_data ? 'nc_staff_request' then
    raise exception 'تعذر مطابقة طلب التسجيل'; end if;
  if not exists (select 1 from public.sales_teams where id = r.team_id and active and supervisor_auth_id is not null for share) then
    raise exception 'الفريق غير متاح'; end if;
  insert into naturecare_private.staff_accounts(user_id, request_id, created_by, role, name, phone, province_id)
  values (new.id, ticket, new.id, 'marketer', r.name, r.phone, r.province_id);
  insert into public.marketer_memberships(auth_user_id, team_id, name, phone, province_id)
  values (new.id, r.team_id, r.name, r.phone, r.province_id);
  return new;
end $$;
create trigger nc_self_registration_after_insert after insert on auth.users for each row
  when (new.raw_app_meta_data ? 'nc_self_registration') execute function naturecare_private.activate_self_registration();
create trigger nc_self_registration_after_update after update of raw_app_meta_data on auth.users for each row
  when (new.raw_app_meta_data ? 'nc_self_registration' and not (coalesce(old.raw_app_meta_data, '{}'::jsonb) ? 'nc_self_registration'))
  execute function naturecare_private.activate_self_registration();

revoke all on function naturecare_private.activate_self_registration() from public, anon, authenticated;
revoke all on function public.marketer_register_prepare(uuid, text, text, text, uuid, text), public.marketer_register_status(uuid)
  from public, anon, authenticated;
grant execute on function public.marketer_register_prepare(uuid, text, text, text, uuid, text), public.marketer_register_status(uuid)
  to service_role;

-- The registration screen needs the active provinces before the marketer has an account.
create function public.marketer_register_provinces() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]'::jsonb)
  from public.delivery_provinces where active and public.subscription_is_current() and public.owner_runtime_available()
$$;
revoke all on function public.marketer_register_provinces() from public;
grant execute on function public.marketer_register_provinces() to anon, authenticated;
