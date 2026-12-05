begin;

-- Ads funding partners: an outside agency that funds and runs NatureCare ads from its own Meta ad account.
-- The owner invites its representative from the console, the representative links the agency's ad account through
-- Meta's official login, the owner reviews it and may make it the execution account for new quotes, and the owner
-- and the NatureCare accountant settle with the agency in a ledger kept apart from every member wallet.
-- Partner representatives are never console admins: they are not rows in public.admins, so no policy that trusts
-- any admin row reaches them, and every partner function checks the representative, the agency and its status.

create table naturecare_private.ads_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 2 and 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
create unique index ads_partners_name on naturecare_private.ads_partners (lower(name));

create table naturecare_private.ads_partner_invites (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'replaced')),
  expires_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Mailbox proof: the representative asks, from the owner's link, for a verification email to the invited address.
  verification_requested_at timestamptz,
  verification_sent_at timestamptz,
  verification_failed boolean not null default false,
  auth_user_id uuid
);

-- A representative belongs to exactly one agency. Suspending or revoking the person is separate from suspending the
-- agency's Meta authorization.
create table naturecare_private.ads_partner_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  partner_id uuid not null references naturecare_private.ads_partners(id),
  email text not null,
  invite_id uuid not null references naturecare_private.ads_partner_invites(id),
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table naturecare_private.ads_partner_members enable row level security;
revoke all on naturecare_private.ads_partner_members from public, anon, authenticated, service_role;

-- A Meta authorization granted by a representative through the official login. The operational token lives only in
-- Supabase Vault (secret_id); no browser, report or log ever receives it. Simulated grants carry no token.
create table naturecare_private.ads_partner_connections (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  meta_user_id text check (meta_user_id ~ '^[0-9]{5,30}$'),
  token_type text not null check (token_type in ('user', 'system_user', 'simulated')),
  secret_id uuid,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'revoked', 'expired')),
  connected_by uuid not null references auth.users(id),
  connected_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (token_type = 'simulated' or secret_id is not null)
);

-- An ad account the agency chose from the assets Meta proved. Choosing it never makes it usable: the owner reviews it,
-- and only an approved account with a fresh operational check may become the execution account for new quotes.
create table naturecare_private.ads_partner_accounts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  connection_id uuid references naturecare_private.ads_partner_connections(id),
  business_id text not null check (business_id ~ '^[0-9]{5,30}$'),
  business_name text not null check (char_length(business_name) between 1 and 120),
  account_id text not null check (account_id ~ '^[0-9]{5,30}$'),
  name text not null check (char_length(name) between 1 and 120),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  timezone_name text not null check (char_length(timezone_name) between 1 and 100),
  meta_status integer,
  disable_reason integer,
  access text not null check (access in ('advertise', 'read_only', 'none')),
  billing text not null default 'unknown' check (billing in ('ready', 'missing', 'unknown')),
  status text not null default 'pending_review' check (status in
    ('pending_review', 'pending_action', 'approved', 'rejected', 'suspended', 'needs_reverify', 'revoked')),
  status_reason text,
  checked_at timestamptz,
  check_ok boolean not null default false,
  simulated boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (partner_id, account_id)
);
-- One agency at a time per Meta ad account: another agency can link it only after the owner releases it explicitly.
create unique index ads_partner_accounts_one_agency on naturecare_private.ads_partner_accounts (account_id)
  where status not in ('rejected', 'revoked');

-- One Meta login attempt by a representative: a one-time state (only its hash is stored), bound to the person, the
-- agency, the environment, the purpose and the console origin to return to, valid 15 minutes and claimed once.
-- It is a separate table from the member page attempts, so neither flow can claim the other's state.
create table naturecare_private.ads_partner_connect_attempts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  user_id uuid not null references auth.users(id),
  state_hash text not null unique check (state_hash ~ '^[0-9a-f]{64}$'),
  purpose text not null default 'partner_ad_account' check (purpose = 'partner_ad_account'),
  environment text not null check (environment in ('preview', 'production')),
  return_origin text not null check (return_origin ~ '^https://[a-z0-9.-]+(:[0-9]+)?$' or return_origin ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$'),
  status text not null default 'pending' check (status in ('pending', 'exchanging', 'ready', 'failed', 'cancelled', 'expired')),
  outcome text,
  assets jsonb not null default '{}',
  connection_id uuid references naturecare_private.ads_partner_connections(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  finished_at timestamptz
);
alter table naturecare_private.ads_partner_connect_attempts enable row level security;
revoke all on naturecare_private.ads_partner_connect_attempts from public, anon, authenticated, service_role;

create table naturecare_private.ads_partner_account_events (
  id uuid primary key default gen_random_uuid(),
  account_ref uuid not null references naturecare_private.ads_partner_accounts(id),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  kind text not null check (kind ~ '^[a-z_]{2,40}$'),
  note text,
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table naturecare_private.ads_partner_account_events enable row level security;
revoke all on naturecare_private.ads_partner_account_events from public, anon, authenticated, service_role;

alter table naturecare_private.ads_partner_connections enable row level security;
alter table naturecare_private.ads_partner_accounts enable row level security;
revoke all on naturecare_private.ads_partner_connections, naturecare_private.ads_partner_accounts
  from public, anon, authenticated, service_role;

-- The execution account for new quotes: null keeps NatureCare's own primary ad account. The version makes a switch a
-- compare-and-set, so two owner sessions can never race; the history keeps who switched, when, and from what to what.
alter table naturecare_private.ads_settings
  add column execution_partner_account uuid references naturecare_private.ads_partner_accounts(id),
  add column execution_version bigint not null default 1;

create table naturecare_private.ads_execution_history (
  id uuid primary key default gen_random_uuid(),
  version bigint not null unique,
  previous_partner_account uuid references naturecare_private.ads_partner_accounts(id),
  previous_account_id text,
  partner_account uuid references naturecare_private.ads_partner_accounts(id),
  account_id text,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table naturecare_private.ads_execution_history enable row level security;
revoke all on naturecare_private.ads_execution_history from public, anon, authenticated, service_role;

-- A quote pins, at the moment it is issued, who funds and runs it: the agency, its Meta grant, business and ad account,
-- with the Meta currency, the offer (wallet) currency and the rate already on the quote. Campaigns, receipts, reports
-- and settlements read these pinned values whatever the execution account becomes later. Older quotes keep nulls,
-- which mean NatureCare's own account.
alter table naturecare_private.ads_quotes
  add column funding_partner_id uuid references naturecare_private.ads_partners(id),
  add column funding_partner_account uuid references naturecare_private.ads_partner_accounts(id),
  add column funding_business_id text,
  add column funding_connection_id uuid references naturecare_private.ads_partner_connections(id),
  add column execution_version bigint;
-- The pinned ad account is now either NatureCare's own (ads_ad_accounts) or an agency's (ads_partner_accounts); the pin
-- trigger is the only writer and checks it against whichever source the execution setting names.
alter table naturecare_private.ads_quotes drop constraint ads_quotes_meta_ad_account_id_fkey;
alter table naturecare_private.ads_quotes add constraint ads_quotes_partner_pin check (
  funding_partner_account is null or (funding_partner_id is not null and funding_business_id is not null
    and meta_ad_account_id is not null));

-- The setup session snapshots the password hash, so completing setup proves the representative set a new password
-- in the session that proved the mailbox, after the latest verification email.
create table naturecare_private.ads_partner_setup_sessions (
  invite_id uuid not null references naturecare_private.ads_partner_invites(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  requested_at timestamptz not null,
  password_version text not null,
  primary key (invite_id, session_id)
);
alter table naturecare_private.ads_partner_setup_sessions enable row level security;
revoke all on naturecare_private.ads_partner_setup_sessions from public, anon, authenticated, service_role;

alter table naturecare_private.ads_partners enable row level security;
alter table naturecare_private.ads_partner_invites enable row level security;
revoke all on naturecare_private.ads_partners, naturecare_private.ads_partner_invites
  from public, anon, authenticated, service_role;

create function naturecare_private.ads_partner_token_hash(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

create function naturecare_private.ads_partner_invite_json(i naturecare_private.ads_partner_invites) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'partner_id', i.partner_id, 'partner_name', p.name, 'email', i.email,
    'status', case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status end,
    'expires_at', i.expires_at, 'created_at', i.created_at)
  from naturecare_private.ads_partners p where p.id = i.partner_id
$$;

-- An invite never changes an existing account silently: an email already used by NatureCare, or invited for another
-- agency, is refused with the reason so the owner can resolve it explicitly.
create function naturecare_private.ads_partner_email_conflict(p_email text, p_partner uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from auth.users u where lower(u.email) = p_email and (
        exists (select 1 from public.subscription_owners o where o.user_id = u.id)
        or exists (select 1 from public.admins a where a.auth_user_id = u.id)
        or exists (select 1 from public.captains k where k.auth_user_id = u.id)
        or exists (select 1 from public.marketer_memberships m where m.auth_user_id = u.id)
        or exists (select 1 from naturecare_private.staff_accounts f where f.user_id = u.id)))
      or exists (select 1 from public.admins a where lower(a.email) = p_email)
      or exists (select 1 from public.captains k where lower(k.email) = p_email)
      or exists (select 1 from public.subscription_admin_invites i where i.email = p_email)
      then 'هذا البريد مرتبط بحساب في NatureCare. استخدم بريدًا مخصصًا لممثل الجهة'
    when exists (select 1 from naturecare_private.ads_partner_invites i where i.email = p_email
        and i.partner_id is distinct from p_partner and i.status = 'pending' and i.expires_at > now())
      then 'لهذا البريد دعوة لجهة أخرى. ألغِها أولًا إن كان الممثل انتقل إلى هذه الجهة'
  end
$$;

create function naturecare_private.ads_partner_require_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id();
begin
  if actor is null or not coalesce(naturecare_private.ads_can_configure(), false) then
    raise exception 'إدارة وسطاء التمويل لمالك النظام فقط';
  end if;
  return actor;
end $$;

create function public.ads_partner_owner_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform naturecare_private.ads_partner_require_owner();
  return jsonb_build_object(
    'partners', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status,
      'created_at', p.created_at) order by p.created_at) from naturecare_private.ads_partners p), '[]'),
    'invites', coalesce((select jsonb_agg(naturecare_private.ads_partner_invite_json(i) order by i.created_at desc)
      from naturecare_private.ads_partner_invites i), '[]'),
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'partner_id', m.partner_id,
      'email', m.email, 'status', m.status, 'created_at', m.created_at, 'updated_at', m.updated_at) order by m.created_at)
      from naturecare_private.ads_partner_members m), '[]'),
    'execution', (select jsonb_build_object('version', st.execution_version, 'partner_account', st.execution_partner_account,
        'account_id', coalesce(a.account_id, st.primary_ad_account_id), 'partner_id', a.partner_id, 'partner_name', p.name,
        'currency', coalesce(a.currency, (select x.currency from naturecare_private.ads_ad_accounts x where x.account_id = st.primary_ad_account_id)),
        'business_id', a.business_id, 'business_name', a.business_name, 'internal_account_id', st.primary_ad_account_id,
        'provider_currency', st.provider_currency)
      from naturecare_private.ads_settings st
      left join naturecare_private.ads_partner_accounts a on a.id = st.execution_partner_account
      left join naturecare_private.ads_partners p on p.id = a.partner_id where st.id),
    'execution_history', coalesce((select jsonb_agg(jsonb_build_object('version', h.version,
        'previous_partner_account', h.previous_partner_account, 'previous_account_id', h.previous_account_id,
        'partner_account', h.partner_account, 'account_id', h.account_id, 'created_at', h.created_at,
        'actor_email', (select lower(u.email) from auth.users u where u.id = h.actor_id)) order by h.version desc)
      from naturecare_private.ads_execution_history h), '[]'),
    'accounts', coalesce((select jsonb_agg(naturecare_private.ads_partner_account_json(a) || jsonb_build_object(
        'partner_name', p.name, 'updated_by_email', (select lower(u.email) from auth.users u where u.id = a.updated_by),
        'open_campaigns', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status,
            'updated_at', c.updated_at) order by c.updated_at desc)
          from naturecare_private.ads_campaigns c join naturecare_private.ads_quotes q on q.id = c.accepted_quote_id
          where q.funding_partner_account = a.id
            and c.status not in ('draft', 'settled', 'cancelled', 'rejected')), '[]'),
        'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'note', e.note, 'created_at', e.created_at,
          'actor_email', (select lower(u.email) from auth.users u where u.id = e.actor_id)) order by e.created_at desc)
          from naturecare_private.ads_partner_account_events e where e.account_ref = a.id), '[]'))
      order by a.updated_at desc)
      from naturecare_private.ads_partner_accounts a join naturecare_private.ads_partners p on p.id = a.partner_id), '[]'));
end $$;

create function public.ads_partner_owner(p_action text, p_payload jsonb default '{}', p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := naturecare_private.ads_partner_require_owner(); partner naturecare_private.ads_partners;
  invite naturecare_private.ads_partner_invites; token text; mail text; account naturecare_private.ads_partner_accounts;
  reason text; config naturecare_private.ads_settings;
begin
  -- Every owner partner action changes who may reach NatureCare or which account spends: it needs the strong session.
  if not public.owner_has_strong_session() then
    raise sqlstate 'PT403' using message = 'يلزم التحقق الثنائي لمالك النظام لإكمال هذا الإجراء', detail = 'OWNER_MFA_REQUIRED';
  end if;
  if p_action = 'invite' then
    mail := lower(btrim(coalesce(p_payload->>'email', '')));
    if nullif(p_payload->>'partner_id', '') is not null then
      select * into partner from naturecare_private.ads_partners where id = (p_payload->>'partner_id')::uuid for update;
      if partner.id is null then raise exception 'الجهة غير موجودة'; end if;
      if exists (select 1 from naturecare_private.ads_partner_invites i where i.partner_id = partner.id
          and i.email = mail and i.status = 'pending' and i.expires_at > now()) then
        raise exception 'لهذا البريد دعوة سارية لهذه الجهة. انسخها أو أعد إصدارها';
      end if;
    else
      if exists (select 1 from naturecare_private.ads_partners x where lower(x.name) = lower(btrim(p_payload->>'partner_name'))) then
        raise exception 'جهة بهذا الاسم موجودة. اخترها من القائمة لدعوة ممثل جديد لها';
      end if;
    end if;
    if naturecare_private.ads_partner_email_conflict(mail, partner.id) is not null then
      raise exception '%', naturecare_private.ads_partner_email_conflict(mail, partner.id);
    end if;
    if partner.id is null then
      insert into naturecare_private.ads_partners(name, created_by)
        values (btrim(p_payload->>'partner_name'), actor) returning * into partner;
    end if;
    token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into naturecare_private.ads_partner_invites(partner_id, email, token_hash, expires_at, created_by)
      values (partner.id, mail, naturecare_private.ads_partner_token_hash(token), now() + interval '48 hours', actor)
      returning * into invite;
    return jsonb_build_object('invite', naturecare_private.ads_partner_invite_json(invite)
      || jsonb_build_object('token', token));
  end if;
  if p_action in ('reissue', 'revoke_invite') then
    select * into invite from naturecare_private.ads_partner_invites
      where id = nullif(p_payload->>'invite_id', '')::uuid for update;
    if invite.id is null or invite.status <> 'pending' then
      raise exception '%', case when p_action = 'reissue' then 'لا يمكن إعادة إصدار هذه الدعوة. أنشئ دعوة جديدة'
        else 'لا يمكن إلغاء هذه الدعوة' end;
    end if;
    update naturecare_private.ads_partner_invites
      set status = case when p_action = 'reissue' then 'replaced' else 'revoked' end, updated_at = now()
      where id = invite.id;
    if p_action = 'revoke_invite' then
      return jsonb_build_object('invite', naturecare_private.ads_partner_invite_json(
        (select i from naturecare_private.ads_partner_invites i where i.id = invite.id)));
    end if;
    if naturecare_private.ads_partner_email_conflict(invite.email, invite.partner_id) is not null then
      raise exception '%', naturecare_private.ads_partner_email_conflict(invite.email, invite.partner_id);
    end if;
    token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into naturecare_private.ads_partner_invites(partner_id, email, token_hash, expires_at, created_by)
      values (invite.partner_id, invite.email, naturecare_private.ads_partner_token_hash(token),
        now() + interval '48 hours', actor)
      returning * into invite;
    return jsonb_build_object('invite', naturecare_private.ads_partner_invite_json(invite)
      || jsonb_build_object('token', token));
  end if;
  if p_action in ('suspend_member', 'restore_member', 'revoke_member') then
    update naturecare_private.ads_partner_members m
      set status = case p_action when 'suspend_member' then 'suspended' when 'restore_member' then 'active' else 'revoked' end,
        updated_by = actor, updated_at = now()
      where m.user_id = nullif(p_payload->>'user_id', '')::uuid and m.status <> 'revoked';
    if not found then raise exception 'الممثل غير موجود أو أُلغيت عضويته'; end if;
    return public.ads_partner_owner_workspace();
  end if;
  if p_action in ('account_approve', 'account_reject', 'account_suspend', 'account_release') then
    select * into account from naturecare_private.ads_partner_accounts
      where id = nullif(p_payload->>'account', '')::uuid for update;
    if account.id is null then raise exception 'الحساب غير موجود'; end if;
    reason := nullif(btrim(coalesce(p_payload->>'reason', '')), '');
    if p_action = 'account_approve' then
      -- A suspension is lifted the same way an account is first approved: by the owner, after a fresh successful check.
      if account.status not in ('pending_review', 'approved', 'suspended') then raise exception 'لا يمكن اعتماد هذا الحساب بحالته الحالية'; end if;
      if not account.check_ok or account.checked_at is null or account.checked_at < now() - interval '15 minutes' then
        raise exception 'أعد التحقق من الحساب أولًا: الاعتماد يحتاج تحققًا تشغيليًا حديثًا من Meta';
      end if;
    elsif p_action in ('account_reject', 'account_suspend') and (reason is null or char_length(reason) not between 3 and 300) then
      raise exception '%', case when p_action = 'account_reject' then 'اكتب سبب الرفض ليتابعه الوسيط' else 'اكتب سبب التعليق' end;
    end if;
    update naturecare_private.ads_partner_accounts set
      status = case p_action when 'account_approve' then 'approved' when 'account_reject' then 'rejected'
        when 'account_suspend' then 'suspended' else 'revoked' end,
      status_reason = case when p_action = 'account_approve' then null
        when p_action = 'account_release' then 'حرّر المالك الحساب من هذه الجهة' else reason end,
      updated_by = actor, updated_at = now()
      where id = account.id;
    insert into naturecare_private.ads_partner_account_events(account_ref, partner_id, kind, note, actor_id)
      values (account.id, account.partner_id, replace(p_action, 'account_', ''), reason, actor);
    return public.ads_partner_owner_workspace();
  end if;
  if p_action = 'set_execution' then
    select * into config from naturecare_private.ads_settings where id for update;
    if nullif(p_payload->>'expected_version', '') is null or (p_payload->>'expected_version')::bigint <> config.execution_version then
      raise exception 'غيّرت جلسة أخرى حساب التنفيذ. حدّث الصفحة وراجع الحساب الحالي قبل التبديل';
    end if;
    if nullif(p_payload->>'account', '') is not null then
      select * into account from naturecare_private.ads_partner_accounts where id = (p_payload->>'account')::uuid for share;
      if account.id is null or account.status <> 'approved' then raise exception 'اعتمد جاهزية الحساب قبل تعيينه للتنفيذ'; end if;
      if account.simulated and not config.simulation then
        raise exception 'هذا حساب محاكاة لا ينفّذ إعلانات حقيقية. فعّل المحاكاة في المعاينة أو اختر حسابًا حقيقيًا';
      end if;
      if not account.check_ok or account.checked_at < now() - interval '15 minutes' or account.access <> 'advertise'
        or account.meta_status is distinct from 1 then
        raise exception 'التبديل يحتاج تحققًا حديثًا ناجحًا من Meta. أعد التحقق من الحساب ثم بدّل';
      end if;
      if not exists (select 1 from naturecare_private.ads_partners x where x.id = account.partner_id and x.status = 'active')
        or not exists (select 1 from naturecare_private.ads_partner_connections c where c.id = account.connection_id
          and c.status = 'active' and (c.expires_at is null or c.expires_at > now())) then
        raise exception 'تفويض الجهة غير ساري. لا يمكن التنفيذ على حسابها الآن';
      end if;
      if account.currency <> config.provider_currency then
        raise exception 'عملة حساب الوسيط % لا تطابق عملة التسعير %. عدّل عملة التسعير أولًا', account.currency, config.provider_currency;
      end if;
    end if;
    insert into naturecare_private.ads_execution_history(version, previous_partner_account, previous_account_id,
        partner_account, account_id, actor_id)
      values (config.execution_version + 1, config.execution_partner_account,
        coalesce((select a.account_id from naturecare_private.ads_partner_accounts a where a.id = config.execution_partner_account),
          config.primary_ad_account_id),
        account.id, coalesce(account.account_id, case when account.id is null then config.primary_ad_account_id end), actor);
    update naturecare_private.ads_settings set execution_partner_account = account.id,
      execution_version = config.execution_version + 1 where id;
    return public.ads_partner_owner_workspace();
  end if;
  if p_action in ('suspend_partner', 'restore_partner') then
    update naturecare_private.ads_partners set status = case when p_action = 'suspend_partner' then 'suspended' else 'active' end,
      updated_by = actor, updated_at = now()
      where id = nullif(p_payload->>'partner_id', '')::uuid;
    if not found then raise exception 'الجهة غير موجودة'; end if;
    return public.ads_partner_owner_workspace();
  end if;
  raise exception 'إجراء غير معروف';
end $$;

-- The invite page (through the partner invite function) learns only the agency and a masked email, never the address.
create function naturecare_private.ads_partner_email_hint(p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(split_part(p_email, '@', 1), 2) || repeat('•', greatest(char_length(split_part(p_email, '@', 1)) - 2, 1))
    || '@' || split_part(p_email, '@', 2)
$$;

create function public.ads_partner_invite_open(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare invite naturecare_private.ads_partner_invites; shown jsonb;
begin
  select * into invite from naturecare_private.ads_partner_invites where token_hash = p_token_hash;
  if invite.id is null then return jsonb_build_object('status', 'not_found'); end if;
  shown := naturecare_private.ads_partner_invite_json(invite);
  return jsonb_build_object('status', shown->>'status', 'partner_name', shown->>'partner_name',
    'email_hint', naturecare_private.ads_partner_email_hint(invite.email), 'expires_at', invite.expires_at);
end $$;

create function public.ads_partner_invite_send(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare invite naturecare_private.ads_partner_invites;
begin
  select * into invite from naturecare_private.ads_partner_invites where token_hash = p_token_hash for update;
  if invite.id is null or invite.status <> 'pending' or invite.expires_at <= now() then
    raise exception 'الدعوة لم تعد صالحة. اطلب من NatureCare دعوة جديدة';
  end if;
  if naturecare_private.ads_partner_email_conflict(invite.email, invite.partner_id) is not null then
    raise exception 'تحتاج الدعوة مراجعة من NatureCare قبل التفعيل';
  end if;
  if invite.verification_requested_at > now() - interval '60 seconds' then
    raise exception 'أُرسل رابط التحقق للتو. انتظر دقيقة قبل طلب رابط جديد';
  end if;
  update naturecare_private.ads_partner_invites set verification_requested_at = now(), verification_sent_at = null,
    verification_failed = false, updated_at = now() where id = invite.id;
  return jsonb_build_object('invite_id', invite.id, 'email', invite.email,
    'existing_user', exists (select 1 from auth.users u where lower(u.email) = invite.email));
end $$;

create function public.ads_partner_invite_sent(p_invite uuid, p_success boolean, p_auth_user uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update naturecare_private.ads_partner_invites set verification_sent_at = case when p_success then now() end,
    verification_failed = not p_success, auth_user_id = coalesce(p_auth_user, auth_user_id), updated_at = now()
    where id = p_invite and status = 'pending' and verification_requested_at is not null;
  return found;
end $$;

create function naturecare_private.ads_partner_setup_invite() returns naturecare_private.ads_partner_invites
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id(); em text; confirmed timestamptz;
  invite naturecare_private.ads_partner_invites;
begin
  select lower(u.email), u.email_confirmed_at into em, confirmed from auth.users u where u.id = actor;
  if em is null or confirmed is null then return null; end if;
  select i.* into invite from naturecare_private.ads_partner_invites i
    join naturecare_private.ads_partners p on p.id = i.partner_id and p.status = 'active'
    where i.email = em and i.status = 'pending' and i.expires_at > now() and i.verification_sent_at is not null
      and (i.auth_user_id is null or i.auth_user_id = actor)
    order by i.created_at desc limit 1;
  if invite.id is null or not owner_private.session_proves_mailbox(invite.verification_requested_at) then return null; end if;
  return invite;
end $$;

create function public.ads_partner_setup_access() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare invite naturecare_private.ads_partner_invites := naturecare_private.ads_partner_setup_invite();
  session uuid := nullif(auth.jwt()->>'session_id', '')::uuid; password_hash text;
begin
  if invite.id is null then return jsonb_build_object('allowed', false); end if;
  select u.encrypted_password into password_hash from auth.users u where u.id = public.current_business_auth_id();
  insert into naturecare_private.ads_partner_setup_sessions as setup(invite_id, session_id, requested_at, password_version)
    values (invite.id, session, invite.verification_requested_at, md5(coalesce(password_hash, '')))
    on conflict (invite_id, session_id) do update set requested_at = excluded.requested_at,
      password_version = excluded.password_version
    where setup.requested_at is distinct from excluded.requested_at;
  return jsonb_build_object('allowed', true, 'email', invite.email,
    'partner_name', (select p.name from naturecare_private.ads_partners p where p.id = invite.partner_id));
end $$;

create function public.ads_partner_complete_setup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id(); session uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  invite naturecare_private.ads_partner_invites := naturecare_private.ads_partner_setup_invite();
  password_hash text; partner naturecare_private.ads_partners;
begin
  if invite.id is null then raise exception 'لا توجد دعوة صالحة لهذا الحساب'; end if;
  perform 1 from naturecare_private.ads_partner_invites where id = invite.id and status = 'pending' for update;
  select u.encrypted_password into password_hash from auth.users u where u.id = actor;
  if not exists (select 1 from naturecare_private.ads_partner_setup_sessions s where s.invite_id = invite.id
      and s.session_id = session and s.requested_at = invite.verification_requested_at
      and s.password_version <> md5(coalesce(password_hash, ''))) then
    raise exception 'عيّن كلمة المرور الجديدة أولًا';
  end if;
  if naturecare_private.ads_partner_email_conflict(invite.email, invite.partner_id) is not null
      or exists (select 1 from naturecare_private.ads_partner_members m where m.user_id = actor) then
    raise exception 'هذا الحساب مرتبط بجهة أو حساب آخر. تواصل مع NatureCare';
  end if;
  insert into naturecare_private.ads_partner_members(user_id, partner_id, email, invite_id)
    values (actor, invite.partner_id, invite.email, invite.id);
  update naturecare_private.ads_partner_invites set status = 'accepted', auth_user_id = actor, updated_at = now()
    where id = invite.id;
  delete from naturecare_private.ads_partner_setup_sessions where invite_id = invite.id;
  delete from auth.sessions where user_id = actor and id <> session;
  select * into partner from naturecare_private.ads_partners where id = invite.partner_id;
  return jsonb_build_object('active', true, 'partner', jsonb_build_object('id', partner.id, 'name', partner.name));
end $$;

-- The partner space is granted only here: an active representative of an active agency, on a live session, while
-- the subscription is current. Hiding a menu is never the permission.
create function naturecare_private.ads_partner_member() returns naturecare_private.ads_partner_members
language plpgsql stable security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members;
begin
  select * into m from naturecare_private.ads_partner_members where user_id = public.current_business_auth_id();
  if m.user_id is null or not coalesce(public.subscription_is_current() and public.owner_runtime_available(), false) then
    return null;
  end if;
  return m;
end $$;

create function public.ads_partner_access() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members := naturecare_private.ads_partner_member(); partner naturecare_private.ads_partners;
begin
  if m.user_id is null then return null; end if;
  select * into partner from naturecare_private.ads_partners where id = m.partner_id;
  return jsonb_build_object('partner', jsonb_build_object('id', partner.id, 'name', partner.name, 'status', partner.status),
    'member', jsonb_build_object('email', m.email, 'status', m.status));
end $$;

-- Member functions refuse a partner representative outright instead of answering with an empty member workspace.
alter function public.ads_member_workspace() set schema naturecare_private;
alter function naturecare_private.ads_member_workspace() rename to ads_member_workspace_before_partners;
revoke all on function naturecare_private.ads_member_workspace_before_partners() from public, anon, authenticated, service_role;
create function public.ads_member_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from naturecare_private.ads_partner_members m where m.user_id = public.current_business_auth_id()) then
    raise exception 'مساحة وسيط التمويل لا تشمل إعلانات العضوات';
  end if;
  return naturecare_private.ads_member_workspace_before_partners();
end $$;
revoke all on function public.ads_member_workspace() from public, anon, service_role;
grant execute on function public.ads_member_workspace() to authenticated;

create function naturecare_private.ads_partner_actor() returns naturecare_private.ads_partner_members
language plpgsql stable security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members := naturecare_private.ads_partner_member();
begin
  if m.user_id is null then raise exception 'هذه المساحة لممثلي وسطاء التمويل المعتمدين فقط'; end if;
  if m.status = 'revoked' then raise exception 'انتهت عضويتك في مساحة الوسيط. تواصل مع NatureCare'; end if;
  if m.status = 'suspended' then raise exception 'عُلّق دخولك إلى مساحة الوسيط مؤقتًا. تواصل مع NatureCare'; end if;
  if exists (select 1 from naturecare_private.ads_partners p where p.id = m.partner_id and p.status <> 'active') then
    raise exception 'عُلّقت الجهة لدى NatureCare مؤقتًا. تواصل مع NatureCare';
  end if;
  return m;
end $$;

create function naturecare_private.ads_partner_account_json(a naturecare_private.ads_partner_accounts) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'partner_id', a.partner_id, 'business_id', a.business_id,
    'business_name', a.business_name, 'account_id', a.account_id, 'name', a.name, 'currency', a.currency,
    'timezone_name', a.timezone_name, 'meta_status', a.meta_status, 'disable_reason', a.disable_reason,
    'access', a.access, 'billing', a.billing, 'status', a.status, 'status_reason', a.status_reason,
    'checked_at', a.checked_at, 'check_ok', a.check_ok, 'simulated', a.simulated, 'created_at', a.created_at,
    'updated_at', a.updated_at)
$$;

create function public.ads_partner_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members := naturecare_private.ads_partner_actor(); partner naturecare_private.ads_partners;
begin
  select * into partner from naturecare_private.ads_partners where id = m.partner_id;
  return jsonb_build_object('partner', jsonb_build_object('id', partner.id, 'name', partner.name, 'status', partner.status),
    'member', jsonb_build_object('email', m.email, 'status', m.status),
    'simulation', coalesce((select x.simulation from naturecare_private.ads_settings x where x.id), false),
    'accounts', coalesce((select jsonb_agg(naturecare_private.ads_partner_account_json(a) order by a.created_at)
      from naturecare_private.ads_partner_accounts a where a.partner_id = m.partner_id), '[]'),
    'attempt', (select jsonb_build_object('id', t.id, 'status',
        case when t.status in ('pending', 'exchanging', 'ready') and t.expires_at <= now() then 'expired' else t.status end,
        'outcome', t.outcome, 'expires_at', t.expires_at, 'created_at', t.created_at,
        'assets', case when t.status = 'ready' and t.expires_at > now() then t.assets else '{}' end)
      from naturecare_private.ads_partner_connect_attempts t where t.user_id = m.user_id and t.partner_id = m.partner_id
      order by t.created_at desc limit 1));
end $$;

create function public.ads_partner_connect_begin(p_user uuid, p_state_hash text, p_return_origin text, p_environment text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members; attempt uuid;
begin
  select * into m from naturecare_private.ads_partner_members where user_id = p_user and status = 'active';
  if m.user_id is null or not exists (select 1 from naturecare_private.ads_partners p where p.id = m.partner_id and p.status = 'active')
    or not coalesce(public.subscription_is_current() and public.owner_runtime_available(), false) then
    raise exception 'هذه المساحة لممثلي وسطاء التمويل المعتمدين فقط';
  end if;
  update naturecare_private.ads_partner_connect_attempts set status = 'expired', finished_at = now()
    where user_id = p_user and status in ('pending', 'exchanging');
  insert into naturecare_private.ads_partner_connect_attempts(partner_id, user_id, state_hash, environment, return_origin)
    values (m.partner_id, p_user, p_state_hash, p_environment, p_return_origin) returning id into attempt;
  return jsonb_build_object('attempt_id', attempt);
end $$;

create function public.ads_partner_connect_claim(p_state_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  update naturecare_private.ads_partner_connect_attempts a set status = 'exchanging'
  where a.state_hash = p_state_hash and a.status = 'pending' and a.expires_at > now()
    and exists (select 1 from naturecare_private.ads_partner_members m join naturecare_private.ads_partners p on p.id = m.partner_id
      where m.user_id = a.user_id and m.partner_id = a.partner_id and m.status = 'active' and p.status = 'active')
  returning jsonb_build_object('attempt_id', a.id, 'partner_id', a.partner_id, 'user_id', a.user_id,
    'return_origin', a.return_origin, 'environment', a.environment)
$$;

-- Only public asset metadata that Meta returned is kept on the attempt, cleaned and bounded here as well.
create function naturecare_private.ads_partner_clean_assets(p_assets jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with businesses as (
    select distinct on (b->>'id') jsonb_build_object('id', b->>'id', 'name', left(btrim(b->>'name'), 120)) business
    from jsonb_array_elements(case when jsonb_typeof(p_assets->'businesses') = 'array' then p_assets->'businesses' else '[]' end) b
    where b->>'id' ~ '^[0-9]{5,30}$' and char_length(btrim(coalesce(b->>'name', ''))) between 1 and 200
    limit 50
  ), accounts as (
    select distinct on (a->>'account_id') jsonb_build_object('business_id', a->>'business_id',
      'business_name', left(btrim(a->>'business_name'), 120), 'account_id', a->>'account_id',
      'name', left(btrim(a->>'name'), 120), 'currency', a->>'currency', 'timezone_name', left(a->>'timezone_name', 100),
      'account_status', (a->>'account_status')::int, 'disable_reason', coalesce((a->>'disable_reason')::int, 0),
      'access', a->>'access', 'billing', coalesce(nullif(a->>'billing', ''), 'unknown')) account
    from jsonb_array_elements(case when jsonb_typeof(p_assets->'accounts') = 'array' then p_assets->'accounts' else '[]' end) a
    where a->>'account_id' ~ '^[0-9]{5,30}$' and a->>'currency' ~ '^[A-Z]{3}$'
      and a->>'access' in ('advertise', 'read_only', 'none') and coalesce(nullif(a->>'billing', ''), 'unknown') in ('ready', 'missing', 'unknown')
      and a->>'account_status' ~ '^[0-9]{1,3}$' and coalesce(a->>'disable_reason', '0') ~ '^[0-9]{1,3}$'
      and char_length(btrim(coalesce(a->>'name', ''))) between 1 and 200
      and char_length(coalesce(a->>'timezone_name', '')) between 1 and 100
      and exists (select 1 from businesses where business->>'id' = a->>'business_id'
        and business->>'name' = left(btrim(a->>'business_name'), 120))
    limit 200
  )
  select jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(business order by business->>'name') from businesses), '[]'),
    'accounts', coalesce((select jsonb_agg(account order by account->>'business_name', account->>'name') from accounts), '[]'))
$$;

create function public.ads_partner_connect_finish(p_attempt uuid, p_outcome text, p_assets jsonb, p_grant jsonb,
  p_reason text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare attempt naturecare_private.ads_partner_connect_attempts; connection uuid; secret uuid; token text := p_grant->>'token';
begin
  if p_outcome is null or p_outcome not in ('ready', 'failed', 'cancelled') then raise exception 'نتيجة الربط غير صالحة'; end if;
  select * into attempt from naturecare_private.ads_partner_connect_attempts where id = p_attempt for update;
  if attempt.id is null or attempt.status <> 'exchanging' then return false; end if;
  if p_outcome = 'ready' then
    if token is null or char_length(token) not between 16 and 4096 or token ~ '[[:space:]]'
      or coalesce(p_grant->>'token_type', '') not in ('user', 'system_user')
      or coalesce(p_grant->>'meta_user_id', '') !~ '^[0-9]{5,30}$' then
      raise exception 'اعتماد Meta غير صالح';
    end if;
    connection := gen_random_uuid();
    secret := vault.create_secret(token, 'ads_partner_connection_' || connection, 'Meta grant of an ads funding partner');
    insert into naturecare_private.ads_partner_connections(id, partner_id, meta_user_id, token_type, secret_id, scopes,
        expires_at, connected_by)
      values (connection, attempt.partner_id, p_grant->>'meta_user_id', p_grant->>'token_type', secret,
        coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(p_grant->'scopes') = 'array'
          then p_grant->'scopes' else '[]' end) x where x ~ '^[a-z_]{2,60}$'), '{}'),
        case when jsonb_typeof(p_grant->'expires_at') = 'number' and (p_grant->>'expires_at')::numeric > 0
          then to_timestamp((p_grant->>'expires_at')::numeric) end, attempt.user_id);
  end if;
  update naturecare_private.ads_partner_connect_attempts set status = p_outcome, finished_at = now(),
    outcome = case when p_outcome <> 'ready' then coalesce(left(p_reason, 60), p_outcome) end,
    assets = case when p_outcome = 'ready' then naturecare_private.ads_partner_clean_assets(p_assets) else '{}' end,
    connection_id = connection, expires_at = now() + interval '30 minutes'
    where id = attempt.id;
  return true;
end $$;

revoke all on function naturecare_private.ads_partner_clean_assets(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_connect_finish(uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.ads_partner_connect_finish(uuid, text, jsonb, jsonb, text) to service_role;
revoke all on function public.ads_partner_connect_begin(uuid, text, text, text), public.ads_partner_connect_claim(text)
  from public, anon, authenticated;
grant execute on function public.ads_partner_connect_begin(uuid, text, text, text), public.ads_partner_connect_claim(text)
  to service_role;
-- What an account's Meta facts allow: only an active account the agency may advertise on, with billing not known to
-- be missing, waits for NatureCare review; anything else needs an action first, with the next step in words.
create function naturecare_private.ads_partner_account_state(p_access text, p_meta_status integer, p_billing text,
  out status text, out reason text, out ok boolean)
language sql immutable set search_path = '' as $$
  select case when r is null then 'pending_review' else 'pending_action' end, r, r is null
  from (select case
    when p_meta_status is distinct from 1 then case p_meta_status
      when 2 then 'الحساب معطّل في Meta. راجع سبب التعطيل في مدير الإعلانات ثم أعد التحقق'
      when 3 then 'على الحساب مبالغ غير مسددة في Meta. سدّدها ثم أعد التحقق'
      when 7 then 'الحساب قيد مراجعة المخاطر في Meta. أعد التحقق بعد انتهاء المراجعة'
      when 8 then 'الحساب بانتظار التسوية في Meta. أعد التحقق بعد التسوية'
      when 9 then 'الحساب في فترة سماح لدى Meta. سوِّ الدفع ثم أعد التحقق'
      when 100 then 'الحساب قيد الإغلاق في Meta'
      when 101 then 'الحساب مغلق في Meta'
      else 'الحساب غير نشط في Meta. فعّله ثم أعد التحقق' end
    when p_access = 'read_only' then 'الوصول للقراءة فقط: يحتاج مسؤول حافظة الأعمال منح صلاحية الإعلان على هذا الحساب، ثم إعادة التحقق'
    when p_access <> 'advertise' then 'لا توجد صلاحية على هذا الحساب. اطلب من مسؤول حافظة الأعمال إضافتك ثم أعد الربط'
    when p_billing = 'missing' then 'لا توجد وسيلة دفع مفعّلة على الحساب في Meta. أضفها ثم أعد التحقق'
  end r) x
$$;

create function public.ads_partner_action(p_action text, p_payload jsonb default '{}', p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m naturecare_private.ads_partner_members := naturecare_private.ads_partner_actor();
  attempt naturecare_private.ads_partner_connect_attempts; asset jsonb; state record;
  account naturecare_private.ads_partner_accounts; scenario text; base text; connection uuid;
begin
  if p_request_id is null then raise exception 'معرّف العملية مطلوب'; end if;
  if not naturecare_private.ads_request_once(m.user_id, p_request_id, 'partner:' || p_action, null, p_payload) then
    return public.ads_partner_workspace();
  end if;
  if p_action = 'select_account' then
    select * into attempt from naturecare_private.ads_partner_connect_attempts
      where id = nullif(p_payload->>'attempt_id', '')::uuid and user_id = m.user_id and partner_id = m.partner_id
        and status = 'ready' and expires_at > now() for update;
    if attempt.id is null then raise exception 'انتهت صلاحية نتيجة الربط. اضغط «ربط Meta» من جديد'; end if;
    select a into asset from jsonb_array_elements(attempt.assets->'accounts') a
      where a->>'account_id' = p_payload->>'account_id' and a->>'business_id' = p_payload->>'business_id';
    if asset is null then raise exception 'اختر حسابًا من القائمة التي أثبتتها Meta'; end if;
    state := naturecare_private.ads_partner_account_state(asset->>'access', (asset->>'account_status')::int, asset->>'billing');
    begin
      insert into naturecare_private.ads_partner_accounts as x(partner_id, connection_id, business_id, business_name,
          account_id, name, currency, timezone_name, meta_status, disable_reason, access, billing, status, status_reason,
          checked_at, check_ok, simulated, created_by, updated_by)
        values (m.partner_id, attempt.connection_id, asset->>'business_id', asset->>'business_name', asset->>'account_id',
          asset->>'name', asset->>'currency', asset->>'timezone_name', (asset->>'account_status')::int,
          (asset->>'disable_reason')::int, asset->>'access', asset->>'billing', state.status, state.reason, now(),
          state.ok, exists (select 1 from naturecare_private.ads_partner_connections c where c.id = attempt.connection_id
            and c.token_type = 'simulated'), m.user_id, m.user_id)
        on conflict (partner_id, account_id) do update set connection_id = excluded.connection_id,
          business_id = excluded.business_id, business_name = excluded.business_name, name = excluded.name,
          currency = excluded.currency, timezone_name = excluded.timezone_name, meta_status = excluded.meta_status,
          disable_reason = excluded.disable_reason, access = excluded.access, billing = excluded.billing,
          status = case when x.status = 'approved' and excluded.check_ok and x.currency = excluded.currency
              and x.business_id = excluded.business_id then 'approved' else excluded.status end,
          status_reason = excluded.status_reason, checked_at = now(), check_ok = excluded.check_ok, simulated = excluded.simulated,
          updated_by = m.user_id, updated_at = now()
        returning * into account;
    exception when unique_violation then
      raise exception 'هذا الحساب مرتبط بجهة أخرى لدى NatureCare. يحتاج تحريرًا صريحًا من المالك قبل ربطه هنا';
    end;
    insert into naturecare_private.ads_partner_account_events(account_ref, partner_id, kind, note, actor_id)
      values (account.id, m.partner_id, 'linked', account.status, m.user_id);
    return public.ads_partner_workspace();
  end if;
  if p_action = 'simulate_connect' then
    -- Preview only: the outcomes of Meta's official login without Meta, with accounts marked simulated.
    if not coalesce((select x.simulation from naturecare_private.ads_settings x where x.id), false) then
      raise exception 'المحاكاة غير مفعّلة في هذه البيئة';
    end if;
    scenario := p_payload->>'scenario';
    if scenario is null or scenario not in ('ready', 'denied', 'missing_permission', 'no_assets', 'disabled') then
      raise exception 'حالة المحاكاة غير معروفة';
    end if;
    base := lpad((abs(hashtext(m.partner_id::text)) % 1000000000)::text, 9, '0');
    update naturecare_private.ads_partner_connect_attempts set status = 'expired', finished_at = now()
      where user_id = m.user_id and status in ('pending', 'exchanging', 'ready');
    if scenario in ('ready', 'no_assets', 'disabled') then
      insert into naturecare_private.ads_partner_connections(partner_id, token_type, scopes, connected_by)
        values (m.partner_id, 'simulated', '{ads_management,ads_read,business_management}', m.user_id) returning id into connection;
    end if;
    insert into naturecare_private.ads_partner_connect_attempts(partner_id, user_id, state_hash, environment, return_origin,
        status, outcome, assets, connection_id, finished_at, expires_at)
      values (m.partner_id, m.user_id, md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text), 'preview',
        'https://simulation.invalid', case scenario when 'denied' then 'cancelled' when 'missing_permission' then 'failed' else 'ready' end,
        case when scenario in ('denied', 'missing_permission') then scenario end,
        case when scenario in ('denied', 'missing_permission') then '{}'::jsonb else jsonb_build_object(
          'businesses', jsonb_build_array(jsonb_build_object('id', '81' || base, 'name', 'حافظة ' || (select x.name from naturecare_private.ads_partners x where x.id = m.partner_id))),
          'accounts', case when scenario = 'no_assets' then '[]'::jsonb else jsonb_build_array(
            jsonb_build_object('business_id', '81' || base, 'business_name', 'حافظة ' || (select x.name from naturecare_private.ads_partners x where x.id = m.partner_id),
              'account_id', '82' || base || '1', 'name', 'حساب الإعلانات الرئيسي', 'currency', 'USD', 'timezone_name', 'Asia/Damascus',
              'account_status', case when scenario = 'disabled' then 2 else 1 end, 'disable_reason', case when scenario = 'disabled' then 3 else 0 end,
              'access', 'advertise', 'billing', 'ready'),
            jsonb_build_object('business_id', '81' || base, 'business_name', 'حافظة ' || (select x.name from naturecare_private.ads_partners x where x.id = m.partner_id),
              'account_id', '82' || base || '2', 'name', 'حساب التقارير', 'currency', 'USD', 'timezone_name', 'Asia/Damascus',
              'account_status', 1, 'disable_reason', 0, 'access', 'read_only', 'billing', 'unknown')) end) end,
        connection, now(), now() + interval '30 minutes');
    return public.ads_partner_workspace();
  end if;
  raise exception 'إجراء غير معروف';
end $$;

-- The edge function stores each operational re-check here. An approved account that stays usable keeps its approval
-- with a fresh check time; lost access, a changed business or currency, or a withdrawn grant stops its use until the
-- agency fixes it and a new check passes. A failed check never changes which account executes; quotes stop on their own.
create function public.ads_partner_store_check(p_account uuid, p_facts jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare account naturecare_private.ads_partner_accounts; state record; reason text; failed text := p_facts->>'error';
  usable boolean;
begin
  select * into account from naturecare_private.ads_partner_accounts where id = p_account for update;
  if account.id is null or account.status in ('rejected', 'revoked') then return false; end if;
  if failed is not null then
    reason := case failed
      when 'grant_invalid' then 'انتهى تفويض Meta أو سُحب. يحتاج ممثل الجهة إعادة الربط من مساحته'
      when 'not_found' then 'تعذّر الوصول إلى الحساب في Meta بهذا التفويض. أعد الربط واختر الحساب من جديد'
      else 'تعذّر التحقق من Meta الآن. أعد المحاولة بعد قليل' end;
    if failed = 'grant_invalid' then
      update naturecare_private.ads_partner_connections set status = 'expired', revoked_at = now()
        where id = account.connection_id and status = 'active';
    end if;
    usable := false;
  elsif p_facts->>'business_id' is distinct from account.business_id or p_facts->>'currency' is distinct from account.currency then
    reason := 'تغيّرت حافظة الحساب أو عملته في Meta منذ الربط. يلزم ربط جديد ومراجعة NatureCare';
    usable := false;
  else
    state := naturecare_private.ads_partner_account_state(p_facts->>'access', (p_facts->>'account_status')::int, p_facts->>'billing');
    reason := state.reason; usable := state.ok;
  end if;
  update naturecare_private.ads_partner_accounts set
    name = case when failed is null and p_facts->>'name' is not null then left(btrim(p_facts->>'name'), 120) else name end,
    timezone_name = case when failed is null and p_facts->>'timezone_name' is not null then left(p_facts->>'timezone_name', 100) else timezone_name end,
    meta_status = case when failed is null then (p_facts->>'account_status')::int else meta_status end,
    disable_reason = case when failed is null then coalesce((p_facts->>'disable_reason')::int, 0) else disable_reason end,
    access = case when failed is null and p_facts->>'access' in ('advertise', 'read_only', 'none') then p_facts->>'access' else access end,
    billing = case when failed is null and p_facts->>'billing' in ('ready', 'missing', 'unknown') then p_facts->>'billing' else billing end,
    status = case
      when account.status = 'suspended' then 'suspended'
      when failed = 'unavailable' then account.status
      when account.status in ('approved', 'needs_reverify') then case when usable then 'approved' else 'needs_reverify' end
      else case when usable then 'pending_review' else 'pending_action' end end,
    status_reason = case when account.status = 'suspended' then account.status_reason else reason end,
    checked_at = now(), check_ok = usable, updated_at = now()
    where id = account.id;
  insert into naturecare_private.ads_partner_account_events(account_ref, partner_id, kind, note)
    values (account.id, account.partner_id, 'checked', coalesce(reason, 'جاهز للتشغيل'));
  return true;
end $$;

-- Only the edge function reads an agency's operational token, to call Meta on its behalf.
create function public.ads_partner_account_secret(p_account uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare secret text;
begin
  select d.decrypted_secret into secret
    from naturecare_private.ads_partner_accounts a
    join naturecare_private.ads_partner_connections c on c.id = a.connection_id and c.status = 'active'
      and (c.expires_at is null or c.expires_at > now())
    join vault.decrypted_secrets d on d.id = c.secret_id
    where a.id = p_account;
  return secret;
end $$;

-- Who may ask the edge function to re-check an account: the owner, or an active representative of its own agency.
create function public.ads_partner_check_target(p_account uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare account naturecare_private.ads_partner_accounts; m naturecare_private.ads_partner_members;
begin
  select * into account from naturecare_private.ads_partner_accounts where id = p_account;
  if not coalesce(naturecare_private.ads_can_configure(), false) then
    m := naturecare_private.ads_partner_actor();
    if account.partner_id is distinct from m.partner_id then account := null; end if;
  end if;
  if account.id is null or account.status in ('rejected', 'revoked') then raise exception 'الحساب غير متاح'; end if;
  return jsonb_build_object('account_ref', account.id, 'account_id', account.account_id, 'business_id', account.business_id,
    'currency', account.currency, 'simulated', account.simulated);
end $$;

-- Preview only: a simulated account re-checks against its own simulated facts, never Meta.
create function public.ads_partner_simulated_check(p_account uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.ads_partner_accounts;
begin
  select * into a from naturecare_private.ads_partner_accounts where id = p_account and simulated;
  if a.id is null or not coalesce((select x.simulation from naturecare_private.ads_settings x where x.id), false) then
    return false;
  end if;
  return public.ads_partner_store_check(a.id, jsonb_build_object('account_status', a.meta_status,
    'disable_reason', a.disable_reason, 'access', a.access, 'billing', a.billing, 'currency', a.currency,
    'business_id', a.business_id, 'name', a.name, 'timezone_name', a.timezone_name));
end $$;

revoke all on function public.ads_partner_simulated_check(uuid) from public, anon, authenticated;
grant execute on function public.ads_partner_simulated_check(uuid) to service_role;
revoke all on function public.ads_partner_check_target(uuid) from public, anon, service_role;
grant execute on function public.ads_partner_check_target(uuid) to authenticated;
revoke all on function public.ads_partner_store_check(uuid, jsonb), public.ads_partner_account_secret(uuid)
  from public, anon, authenticated;
grant execute on function public.ads_partner_store_check(uuid, jsonb), public.ads_partner_account_secret(uuid) to service_role;
revoke all on function naturecare_private.ads_partner_account_state(text, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_action(text, jsonb, uuid) from public, anon, service_role;
grant execute on function public.ads_partner_action(text, jsonb, uuid) to authenticated;
revoke all on function naturecare_private.ads_partner_actor(),
  naturecare_private.ads_partner_account_json(naturecare_private.ads_partner_accounts)
  from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_workspace() from public, anon, service_role;
grant execute on function public.ads_partner_workspace() to authenticated;
revoke all on function naturecare_private.ads_partner_member() from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_access() from public, anon, service_role;
grant execute on function public.ads_partner_access() to authenticated;
revoke all on function public.ads_partner_complete_setup() from public, anon, service_role;
grant execute on function public.ads_partner_complete_setup() to authenticated;
revoke all on function naturecare_private.ads_partner_setup_invite() from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_setup_access() from public, anon, service_role;
grant execute on function public.ads_partner_setup_access() to authenticated;
revoke all on function naturecare_private.ads_partner_email_conflict(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_invite_send(text), public.ads_partner_invite_sent(uuid, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.ads_partner_invite_send(text), public.ads_partner_invite_sent(uuid, boolean, uuid)
  to service_role;
revoke all on function naturecare_private.ads_partner_email_hint(text) from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_invite_open(text) from public, anon, authenticated;
grant execute on function public.ads_partner_invite_open(text) to service_role;
revoke all on function naturecare_private.ads_partner_token_hash(text), naturecare_private.ads_partner_require_owner(),
  naturecare_private.ads_partner_invite_json(naturecare_private.ads_partner_invites)
  from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_owner_workspace(), public.ads_partner_owner(text, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.ads_partner_owner_workspace(), public.ads_partner_owner(text, jsonb, uuid)
  to authenticated;


create or replace function naturecare_private.ads_pricing_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', s.fx_rate is not null and case
      when s.execution_partner_account is not null then pa.status = 'approved' and pp.status = 'active'
        and pa.currency = s.provider_currency and (not pa.simulated or s.simulation)
      else a.account_id is null or (a.status = 'verified' and a.currency = s.provider_currency) end,
    'reason', case when s.fx_rate is null then 'لم تحدد الإدارة سعر الصرف بعد'
      when s.execution_partner_account is not null and (pa.status <> 'approved' or pp.status <> 'active'
          or (pa.simulated and not s.simulation))
        then 'حساب الوسيط المعتمد للتنفيذ بحاجة إلى مراجعة قبل عروض جديدة'
      when s.execution_partner_account is not null and pa.currency <> s.provider_currency
        then 'عملة التسعير لا تطابق حساب الوسيط المعتمد للتنفيذ'
      when s.execution_partner_account is null and a.account_id is not null and a.status <> 'verified'
        then 'الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق'
      when s.execution_partner_account is null and a.account_id is not null and a.currency is distinct from s.provider_currency
        then 'عملة التسعير لا تطابق الحساب الإعلاني الرئيسي' end,
    'fee_rate', s.fee_rate, 'tax_rate', s.tax_rate, 'fx_rate', s.fx_rate, 'provider_currency', s.provider_currency,
    'wallet_currency', naturecare_private.currency_label(), 'min_daily_budget', s.min_daily_budget,
    'quote_minutes', s.quote_minutes,
    'account_id', case when s.execution_partner_account is not null then pa.account_id else s.primary_ad_account_id end,
    'funding_partner_id', pa.partner_id, 'funding_partner_name', pp.name,
    -- concat_ws skips nulls: with NatureCare's own account the version is the one approvals already carry.
    'version', md5(concat_ws('|', s.fee_rate, s.tax_rate, s.fx_rate, s.provider_currency,
      coalesce(s.primary_ad_account_id, ''), naturecare_private.currency_label(), s.execution_partner_account::text)))
  from naturecare_private.ads_settings s
  left join naturecare_private.ads_ad_accounts a on a.account_id = s.primary_ad_account_id
  left join naturecare_private.ads_partner_accounts pa on pa.id = s.execution_partner_account
  left join naturecare_private.ads_partners pp on pp.id = pa.partner_id
  where s.id
$$;

create or replace function naturecare_private.ads_price(p_owner uuid, p_budget_type text, p_provider_budget numeric, p_days int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.ads_settings; p jsonb := naturecare_private.ads_pricing_json();
  provider_total numeric; media numeric; fee numeric; tax numeric; total numeric; balance numeric;
begin
  select * into strict s from naturecare_private.ads_settings where id;
  if not (p->>'available')::boolean then raise exception 'التسعير غير متاح حاليًا: %', p->>'reason'; end if;
  if p_budget_type is null or p_budget_type not in ('daily','lifetime') then raise exception 'اختاري ميزانية يومية أو إجمالية'; end if;
  if p_days is null or p_days not between 1 and s.max_duration_days then
    raise exception 'اختاري مدة من يوم إلى % يومًا', s.max_duration_days;
  end if;
  if p_provider_budget is null or p_provider_budget <= 0 or round(p_provider_budget, 2) <> p_provider_budget then
    raise exception 'أدخلي ميزانية صحيحة';
  end if;
  provider_total := case when p_budget_type = 'daily' then p_provider_budget * p_days else p_provider_budget end;
  if provider_total < s.min_daily_budget * p_days then
    raise exception 'الحد الأدنى % % يوميًا', s.min_daily_budget, s.provider_currency;
  end if;
  media := ceil(provider_total * s.fx_rate * 100) / 100;
  if media not between s.min_budget and s.max_budget then
    raise exception 'الميزانية خارج الحدود المتاحة لحسابكِ';
  end if;
  fee := round(media * s.fee_rate, 2);
  tax := round((media + fee) * s.tax_rate, 2);
  total := media + fee + tax;
  balance := naturecare_private.ledger_balance(p_owner);
  return jsonb_build_object('available', true, 'budget_type', p_budget_type, 'daily_budget',
      case when p_budget_type = 'daily' then p_provider_budget end, 'duration_days', p_days,
    'provider_budget', provider_total, 'provider_currency', s.provider_currency, 'fx_rate', s.fx_rate,
    'media_budget', media, 'fee_rate', s.fee_rate, 'fee', fee, 'tax_rate', s.tax_rate, 'tax', tax, 'total', total,
    'wallet_currency', p->>'wallet_currency', 'balance', balance, 'after_hold', balance - total,
    'shortfall', greatest(total - balance, 0), 'pricing_version', p->>'version',
    'account_id', p->>'account_id', 'funding_partner_id', p->'funding_partner_id', 'expires_at', now() + make_interval(mins => s.quote_minutes),
    'rounding', 'media_up_fee_tax_half_up');
end $$;

create or replace function naturecare_private.ads_pin_quote_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare config naturecare_private.ads_settings; account naturecare_private.ads_partner_accounts;
  selected_id text; selected_currency text; selected_status text;
  expected_id text := nullif(current_setting('naturecare.ads_quote_expected_account', true), '');
begin
  select * into config from naturecare_private.ads_settings s where s.id for share;
  new.execution_version := config.execution_version;
  if config.execution_partner_account is not null then
    select * into account from naturecare_private.ads_partner_accounts a where a.id = config.execution_partner_account for share;
    if account.status is distinct from 'approved' or (account.simulated and not config.simulation)
        or not exists (select 1 from naturecare_private.ads_partners x where x.id = account.partner_id and x.status = 'active') then
      raise exception 'حساب الوسيط المعتمد للتنفيذ بحاجة إلى مراجعة قبل عروض جديدة';
    end if;
    if expected_id is not null and nullif(expected_id, 'none') is distinct from account.account_id then
      raise exception 'تغيّر الحساب الإعلاني الرئيسي. أعيدي فتح عرض السعر';
    end if;
    if new.currency is distinct from account.currency then
      raise exception 'عملة العرض يجب أن تطابق عملة حساب الوسيط المعتمد للتنفيذ';
    end if;
    new.meta_ad_account_id := account.account_id;
    new.funding_partner_id := account.partner_id;
    new.funding_partner_account := account.id;
    new.funding_business_id := account.business_id;
    new.funding_connection_id := account.connection_id;
    return new;
  end if;
  new.funding_partner_id := null; new.funding_partner_account := null; new.funding_business_id := null;
  new.funding_connection_id := null;
  selected_id := config.primary_ad_account_id;
  if expected_id is not null and nullif(expected_id, 'none') is distinct from selected_id then
    raise exception 'تغيّر الحساب الإعلاني الرئيسي. أعيدي فتح عرض السعر';
  end if;
  new.meta_ad_account_id := selected_id;
  if selected_id is null then return new; end if;
  select a.currency, a.status into selected_currency, selected_status
    from naturecare_private.ads_ad_accounts a where a.account_id = selected_id for share;
  if selected_status is distinct from 'verified' then
    raise exception 'الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق';
  end if;
  if new.currency is distinct from selected_currency then
    raise exception 'عملة العرض يجب أن تطابق عملة الحساب الإعلاني الرئيسي';
  end if;
  return new;
end $$;

-- Launch verification runs on the account the quote pinned; for an agency account the edge function uses its grant.
create or replace function public.ads_account_campaign_target(p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare target jsonb;
begin
  if public.current_business_auth_id() is null or not coalesce(naturecare_private.ads_can_operate(), false) then
    raise exception 'يتطلب صلاحية تشغيل الإعلانات';
  end if;
  select jsonb_build_object('quote_id', q.id, 'account_id', q.meta_ad_account_id,
    'platform', p.platform, 'identity_id', q.meta_identity_id, 'meta_campaign_id', c.meta_campaign_id,
    'partner_account', q.funding_partner_account)
    into target
    from naturecare_private.ads_campaigns c
    join naturecare_private.ads_quotes q on q.id = c.accepted_quote_id
    join naturecare_private.ads_pages p on p.id = c.page_id
    where c.id = p_campaign and c.submitted_at is not null;
  if target is null then raise exception 'لا يوجد عرض مقبول لهذه الحملة'; end if;
  return target;
end $$;

revoke all on function naturecare_private.ads_pricing_json(), naturecare_private.ads_pin_quote_account(),
  naturecare_private.ads_price(uuid, text, numeric, integer) from public, anon, authenticated, service_role;


-- The settlement calculator between NatureCare and an agency. It never touches a member wallet. The formula, after
-- conversion to the settlement currency where needed:
--   net ad spend   = Meta spend before tax − Meta credit applied
--   commission     = fixed + rate × agreed base, with the agreed minimum on the total commission
--   due to agency  = converted net + converted Meta tax + commission + commission tax + agreed payment fees
--                    − the agency's own separate credit
--   net paid       = approved payments − amounts the agency refunded
--   remaining      = due − net paid  (positive: due to the agency, zero: settled, negative: in NatureCare's favour)
-- Minor units per ISO 4217 for the currencies NatureCare settles in; every other code rounds to 2 places.
create function naturecare_private.ads_currency_digits(p_currency text) returns integer
language sql immutable set search_path = '' as $$
  select case when p_currency in ('BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND') then 3
    when p_currency in ('JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF', 'PYG') then 0 else 2 end
$$;

-- Amounts arrive as typed: Arabic-Indic or Latin digits, the Arabic or Latin decimal mark, optional grouping. Commission,
-- its tax and payment fees have no assumed value: an empty field is refused, and zero must be typed.
create function naturecare_private.ads_partner_number(p_terms jsonb, p_key text, p_label text, p_required boolean)
returns numeric language plpgsql immutable set search_path = '' as $$
declare raw text := btrim(coalesce(p_terms->>p_key, ''));
begin
  if raw = '' then
    if p_required then raise exception '%: أدخل قيمة (صفر إن لم توجد)', p_label; end if;
    return 0;
  end if;
  raw := translate(raw, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫', '01234567890123456789.');
  raw := replace(replace(replace(raw, '٬', ''), ' ', ''), chr(160), '');
  if raw ~ '^[0-9]{1,3}(,[0-9]{3})+([.][0-9]+)?$' then raw := replace(raw, ',', ''); end if;
  if raw !~ '^[0-9]{1,13}([.][0-9]{1,6})?$' then raise exception '%: أدخل مبلغًا صحيحًا موجبًا', p_label; end if;
  return raw::numeric;
end $$;

create function naturecare_private.ads_partner_compute(p_terms jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare spend numeric := naturecare_private.ads_partner_number(p_terms, 'spend', 'مصروف Meta', true);
  credit numeric := naturecare_private.ads_partner_number(p_terms, 'meta_credit', 'رصيد Meta المطبّق', false);
  tax numeric := naturecare_private.ads_partner_number(p_terms, 'meta_tax', 'ضريبة Meta', true);
  fixed numeric := naturecare_private.ads_partner_number(p_terms, 'commission_fixed', 'العمولة الثابتة', true);
  rate numeric := naturecare_private.ads_partner_number(p_terms, 'commission_rate', 'نسبة العمولة', true);
  commission_tax numeric := naturecare_private.ads_partner_number(p_terms, 'commission_tax', 'ضريبة العمولة', true);
  fees numeric := naturecare_private.ads_partner_number(p_terms, 'payment_fees', 'أجور الدفع', true);
  partner_credit numeric := naturecare_private.ads_partner_number(p_terms, 'partner_credit', 'رصيد الوسيط المستقل', false);
  meta_currency text := p_terms->>'meta_currency'; currency text := p_terms->>'settlement_currency';
  digits integer := naturecare_private.ads_currency_digits(p_terms->>'settlement_currency');
  factor numeric := 1; fx jsonb; net numeric; net_converted numeric; tax_converted numeric; commission numeric; due numeric;
  minimum numeric; lifted boolean := false;
begin
  if coalesce(meta_currency, '') !~ '^[A-Z]{3}$' or coalesce(currency, '') !~ '^[A-Z]{3}$' then
    raise exception 'رمز العملة يجب أن يكون ثلاثة أحرف لاتينية كبيرة مثل USD';
  end if;
  if coalesce(p_terms->>'commission_base', 'net') not in ('net', 'net_with_tax') then
    raise exception 'أساس العمولة: صافي الإعلان أو صافي الإعلان مع ضريبة Meta';
  end if;
  -- A source that already includes Meta tax is reduced to spend before tax, so the tax is counted once.
  if coalesce((p_terms->>'spend_includes_tax')::boolean, false) then
    if tax > spend then raise exception 'ضريبة Meta أكبر من المصروف الذي يشملها'; end if;
    spend := spend - tax;
  end if;
  if credit > spend then raise exception 'رصيد Meta المطبّق أكبر من المصروف'; end if;
  if rate > 100 then raise exception 'نسبة العمولة بين 0 و100'; end if;
  if meta_currency is distinct from currency then
    if nullif(p_terms->>'fx_rate', '') is not null
      and naturecare_private.ads_partner_number(p_terms, 'fx_rate', 'سعر الصرف', true) <= 0 then
      raise exception 'سعر الصرف: أدخل رقمًا أكبر من صفر';
    end if;
    if nullif(p_terms->>'fx_date', '') is not null and (p_terms->>'fx_date')::date > (now() at time zone 'Asia/Damascus')::date then
      raise exception 'تاريخ الصرف في المستقبل';
    end if;
    if nullif(p_terms->>'fx_rate', '') is null or p_terms->>'fx_direction' not in ('meta_to_settlement', 'settlement_to_meta')
      or nullif(p_terms->>'fx_date', '') is null or char_length(btrim(coalesce(p_terms->>'fx_reference', ''))) < 2 then
      raise exception 'العملتان مختلفتان: أدخل سعر الصرف المتفق عليه واتجاهه وتاريخه ومرجعه';
    end if;
    factor := naturecare_private.ads_partner_number(p_terms, 'fx_rate', 'سعر الصرف', true);
    if p_terms->>'fx_direction' = 'settlement_to_meta' then factor := 1 / factor; end if;
    fx := jsonb_build_object('rate', naturecare_private.ads_partner_number(p_terms, 'fx_rate', 'سعر الصرف', true), 'direction', p_terms->>'fx_direction',
      'date', (p_terms->>'fx_date')::date, 'reference', btrim(p_terms->>'fx_reference'));
  end if;
  net := spend - credit;
  net_converted := round(net * factor, digits);
  tax_converted := round(tax * factor, digits);
  commission := round(fixed, digits) + round(rate / 100 * (net_converted
    + case when p_terms->>'commission_base' = 'net_with_tax' then tax_converted else 0 end), digits);
  minimum := case when nullif(btrim(coalesce(p_terms->>'commission_min', '')), '') is not null
    then round(naturecare_private.ads_partner_number(p_terms, 'commission_min', 'الحد الأدنى للعمولة', true), digits) end;
  if minimum is not null and commission < minimum then commission := minimum; lifted := true; end if;
  due := net_converted + tax_converted + commission + round(commission_tax, digits) + round(fees, digits) - round(partner_credit, digits);
  return jsonb_build_object('currency', currency, 'meta_currency', meta_currency, 'digits', digits,
    'factor', coalesce(fx->'rate', '1'::jsonb), 'fx', fx,
    'net', net, 'net_converted', net_converted, 'meta_tax_converted', tax_converted, 'commission', commission, 'due', due,
    'commission_base', coalesce(p_terms->>'commission_base', 'net'), 'commission_min', minimum,
    'commission_min_applied', lifted, 'spend_before_tax', spend,
    'lines', jsonb_build_array(
      jsonb_build_object('key', 'net', 'amount', net_converted, 'effect', 'add'),
      jsonb_build_object('key', 'meta_tax', 'amount', tax_converted, 'effect', 'add'),
      jsonb_build_object('key', 'commission', 'amount', commission, 'effect', 'add'),
      jsonb_build_object('key', 'commission_tax', 'amount', round(commission_tax, digits), 'effect', 'add'),
      jsonb_build_object('key', 'payment_fees', 'amount', round(fees, digits), 'effect', 'add'),
      jsonb_build_object('key', 'partner_credit', 'amount', round(partner_credit, digits), 'effect', 'subtract')));
end $$;

-- Settlement with agencies belongs to the owner and to staff with the ads finance permission (the accountant).
create function naturecare_private.ads_partner_require_finance() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id();
begin
  if actor is null or not (coalesce(naturecare_private.ads_can_configure(), false) or coalesce(naturecare_private.ads_can_finance(), false)) then
    raise exception 'تسوية وسطاء التمويل للمالك ومحاسب NatureCare المخوّل فقط';
  end if;
  return actor;
end $$;

create function public.ads_partner_calculate(p_terms jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform naturecare_private.ads_partner_require_finance();
  return naturecare_private.ads_partner_compute(p_terms);
end $$;

revoke all on function naturecare_private.ads_currency_digits(text), naturecare_private.ads_partner_number(jsonb, text, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function naturecare_private.ads_partner_compute(jsonb), naturecare_private.ads_partner_require_finance()
  from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_calculate(jsonb) from public, anon, service_role;
grant execute on function public.ads_partner_calculate(jsonb) to authenticated;


-- Settlement statements with agencies. An estimate never creates a debt. An actual statement is drafted from a campaign's
-- pinned agency, account and Meta currency, and only its approval writes the invoice to the agency ledger. Corrections
-- after approval are reversals, so the approved statement stays auditable.
create table naturecare_private.ads_partner_statements (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('estimate', 'actual')),
  status text not null check (status in ('estimate', 'draft', 'approved', 'reversed')),
  partner_id uuid references naturecare_private.ads_partners(id),
  scenario text check (scenario is null or char_length(scenario) between 2 and 120),
  campaign_id uuid references naturecare_private.ads_campaigns(id),
  quote_id uuid references naturecare_private.ads_quotes(id),
  partner_account uuid references naturecare_private.ads_partner_accounts(id),
  account_id text,
  terms jsonb not null,
  result jsonb not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  due numeric(20, 6) not null,
  meta_invoice_ref text check (meta_invoice_ref is null or char_length(meta_invoice_ref) between 1 and 120),
  partner_invoice_ref text check (partner_invoice_ref is null or char_length(partner_invoice_ref) between 1 and 120),
  evidence text check (evidence is null or char_length(evidence) <= 500),
  report_spend numeric(20, 6),
  discrepancy_reason text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  reversed_by uuid references auth.users(id),
  reversed_at timestamptz,
  reverse_reason text,
  check ((kind = 'estimate') = (status = 'estimate')),
  check (kind = 'estimate' or (partner_id is not null and campaign_id is not null)),
  check (partner_id is not null or scenario is not null)
);

create table naturecare_private.ads_partner_ledger (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references naturecare_private.ads_partners(id),
  statement_id uuid not null references naturecare_private.ads_partner_statements(id),
  kind text not null check (kind in ('invoice', 'payment', 'refund', 'reversal')),
  -- An invoice and its reversal carry the statement's due, which an agency credit may make negative; money moved is positive.
  amount numeric(20, 6) not null check (case when kind in ('invoice', 'reversal') then amount <> 0 else amount > 0 end),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reference text not null check (char_length(reference) between 1 and 120),
  evidence text check (evidence is null or char_length(evidence) <= 500),
  note text check (note is null or char_length(note) <= 300),
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

-- One open actual statement per campaign, and one payment or refund per agency reference, so a resent or concurrent
-- request can never record the same invoice or transfer twice.
create unique index ads_partner_statements_one_actual on naturecare_private.ads_partner_statements(campaign_id)
  where kind = 'actual' and status in ('draft', 'approved');
create index ads_partner_statements_partner on naturecare_private.ads_partner_statements(partner_id, created_at desc);
create unique index ads_partner_ledger_reference on naturecare_private.ads_partner_ledger(partner_id, kind, lower(reference))
  where kind in ('payment', 'refund');
create index ads_partner_ledger_statement on naturecare_private.ads_partner_ledger(statement_id, created_at);

alter table naturecare_private.ads_partner_statements enable row level security;
alter table naturecare_private.ads_partner_ledger enable row level security;
revoke all on naturecare_private.ads_partner_statements, naturecare_private.ads_partner_ledger
  from public, anon, authenticated, service_role;

create function naturecare_private.ads_partner_uuid(p_value text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p_value::uuid end
$$;

-- What the report says the campaign spent in its Meta currency: the final receipt when there is one, else the latest report.
create function naturecare_private.ads_partner_report_spend(p_campaign uuid, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.provider_spent from naturecare_private.ads_receipts r
      where r.campaign_id = p_campaign and r.provider_currency = p_currency),
    (select r.provider_spent from naturecare_private.ads_reports r
      where r.campaign_id = p_campaign and r.provider_currency = p_currency order by r.id desc limit 1))
$$;

-- Another open statement of the same agency carries this agency invoice for a different campaign: the invoice covers several
-- campaigns, and until allocations by documented lines are supported it needs handling instead of being counted per campaign.
create function naturecare_private.ads_partner_shared_invoice(t naturecare_private.ads_partner_statements) returns boolean
language sql stable security definer set search_path = '' as $$
  select t.kind = 'actual' and t.status in ('draft', 'approved') and exists (
    select 1 from naturecare_private.ads_partner_statements o
    where o.id <> t.id and o.partner_id = t.partner_id and o.kind = 'actual' and o.status in ('draft', 'approved')
      and o.campaign_id is distinct from t.campaign_id and lower(o.partner_invoice_ref) = lower(t.partner_invoice_ref))
$$;

create function naturecare_private.ads_partner_statement_json(t naturecare_private.ads_partner_statements) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(t) - 'created_by' - 'approved_by' - 'reversed_by' || jsonb_build_object(
    'partner_name', (select p.name from naturecare_private.ads_partners p where p.id = t.partner_id),
    'campaign_title', (select c.title from naturecare_private.ads_campaigns c where c.id = t.campaign_id),
    'created_by_email', (select lower(u.email) from auth.users u where u.id = t.created_by),
    'approved_by_email', (select lower(u.email) from auth.users u where u.id = t.approved_by),
    'reversed_by_email', (select lower(u.email) from auth.users u where u.id = t.reversed_by),
    'invoiced', l.invoiced, 'paid', l.paid, 'refunded', l.refunded, 'net_paid', l.paid - l.refunded,
    'remaining', case when t.status in ('approved', 'reversed') then l.invoiced - (l.paid - l.refunded) end,
    'balance_state', case when t.status not in ('approved', 'reversed') then null
      when l.invoiced - (l.paid - l.refunded) > 0 then 'due_to_partner'
      when l.invoiced - (l.paid - l.refunded) < 0 then 'credit_to_naturecare' else 'settled' end,
    'discrepancy', case when t.report_spend is not null then (t.result->>'spend_before_tax')::numeric - t.report_spend end,
    'needs_handling', naturecare_private.ads_partner_shared_invoice(t),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'amount', e.amount,
        'currency', e.currency, 'reference', e.reference, 'evidence', e.evidence, 'note', e.note, 'created_at', e.created_at,
        'actor_email', (select lower(u.email) from auth.users u where u.id = e.actor_id)) order by e.created_at, e.id)
      from naturecare_private.ads_partner_ledger e where e.statement_id = t.id), '[]'))
  from (select
      coalesce(sum(e.amount) filter (where e.kind = 'invoice'), 0) - coalesce(sum(e.amount) filter (where e.kind = 'reversal'), 0)
        as invoiced,
      coalesce(sum(e.amount) filter (where e.kind = 'payment'), 0) as paid,
      coalesce(sum(e.amount) filter (where e.kind = 'refund'), 0) as refunded
    from naturecare_private.ads_partner_ledger e where e.statement_id = t.id) l
$$;

-- The finance view: estimates and actual statements filtered by agency, account, campaign, period, kind and status, the
-- stopped agency campaigns still waiting for their statement, and each agency's balance per currency from its own ledger.
create function public.ads_partner_settlement_workspace(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}');
  f_partner uuid := naturecare_private.ads_partner_uuid(f->>'partner_id');
  f_campaign uuid := naturecare_private.ads_partner_uuid(f->>'campaign_id');
  f_account text := nullif(btrim(coalesce(f->>'account_id', '')), '');
  f_kind text := nullif(f->>'kind', ''); f_status text := nullif(f->>'status', '');
  f_from date; f_to date; f_q text := lower(nullif(btrim(coalesce(f->>'q', '')), ''));
begin
  perform naturecare_private.ads_partner_require_finance();
  begin
    f_from := nullif(f->>'from', '')::date; f_to := nullif(f->>'to', '')::date;
  exception when others then raise exception 'الفترة: اكتب التاريخ بالصيغة 2026-12-31';
  end;
  return jsonb_build_object(
    'partners', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status) order by p.name)
      from naturecare_private.ads_partners p), '[]'),
    'statements', coalesce((select jsonb_agg(naturecare_private.ads_partner_statement_json(t) order by t.created_at desc, t.id)
      from (select * from naturecare_private.ads_partner_statements t
        where (f_partner is null or t.partner_id = f_partner) and (f_campaign is null or t.campaign_id = f_campaign)
          and (f_account is null or t.account_id = f_account) and (f_kind is null or t.kind = f_kind)
          and (f_status is null or t.status = f_status)
          and (f_from is null or (t.created_at at time zone 'Asia/Damascus')::date >= f_from)
          and (f_to is null or (t.created_at at time zone 'Asia/Damascus')::date <= f_to)
          and (f_q is null or strpos(lower(concat_ws(' ', t.scenario, t.meta_invoice_ref, t.partner_invoice_ref, t.account_id,
            (select c.title from naturecare_private.ads_campaigns c where c.id = t.campaign_id))), f_q) > 0)
        order by t.created_at desc, t.id limit 300) t), '[]'),
    'eligible', coalesce((select jsonb_agg(jsonb_build_object('campaign_id', c.id, 'title', c.title, 'status', c.status,
        'partner_id', q.funding_partner_id, 'partner_name', p.name, 'partner_account', q.funding_partner_account,
        'account_id', q.meta_ad_account_id, 'meta_currency', q.currency,
        'report_spend', naturecare_private.ads_partner_report_spend(c.id, q.currency), 'updated_at', c.updated_at)
        order by c.updated_at desc, c.id)
      from naturecare_private.ads_campaigns c
      join naturecare_private.ads_quotes q on q.id = c.accepted_quote_id and q.campaign_id = c.id
      join naturecare_private.ads_partners p on p.id = q.funding_partner_id
      where c.status in ('stopped', 'settled') and (f_partner is null or q.funding_partner_id = f_partner)
        and not exists (select 1 from naturecare_private.ads_partner_statements t
          where t.campaign_id = c.id and t.kind = 'actual' and t.status in ('draft', 'approved'))), '[]'),
    'balances', coalesce((select jsonb_agg(jsonb_build_object('partner_id', b.partner_id, 'partner_name', p.name,
        'currency', b.currency, 'invoiced', b.invoiced, 'net_paid', b.net_paid, 'remaining', b.invoiced - b.net_paid,
        'balance_state', case when b.invoiced - b.net_paid > 0 then 'due_to_partner'
          when b.invoiced - b.net_paid < 0 then 'credit_to_naturecare' else 'settled' end) order by p.name, b.currency)
      from (select e.partner_id, e.currency,
          sum(case e.kind when 'invoice' then e.amount when 'reversal' then -e.amount else 0 end) as invoiced,
          sum(case e.kind when 'payment' then e.amount when 'refund' then -e.amount else 0 end) as net_paid
        from naturecare_private.ads_partner_ledger e where f_partner is null or e.partner_id = f_partner
        group by e.partner_id, e.currency) b
      join naturecare_private.ads_partners p on p.id = b.partner_id), '[]'));
end $$;

create function public.ads_partner_settlement(p_action text, p_payload jsonb default '{}', p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := naturecare_private.ads_partner_require_finance(); payload jsonb := coalesce(p_payload, '{}');
  v_result jsonb; v_terms jsonb; c naturecare_private.ads_campaigns; q naturecare_private.ads_quotes;
  t naturecare_private.ads_partner_statements; target uuid; v_meta_ref text; v_partner_ref text; v_evidence text; v_reason text;
  v_amount numeric; v_digits integer; v_net_paid numeric; v_reference text; v_report numeric; v_difference numeric;
begin
  if p_request_id is null then raise exception 'معرّف العملية مطلوب'; end if;
  if p_action not in ('save_estimate', 'save_actual', 'approve', 'payment', 'refund', 'reverse', 'discard') then
    raise exception 'إجراء غير معروف';
  end if;
  target := naturecare_private.ads_partner_uuid(coalesce(payload->>'statement_id', payload->>'campaign_id'));
  if not naturecare_private.ads_request_once(actor, p_request_id, 'partner_settlement_' || p_action, target, payload) then
    return public.ads_partner_settlement_workspace();
  end if;
  v_evidence := nullif(btrim(coalesce(payload->>'evidence', '')), '');
  if char_length(v_evidence) > 500 then raise exception 'الدليل: 500 حرف على الأكثر'; end if;

  if p_action = 'save_estimate' then
    v_result := naturecare_private.ads_partner_compute(payload->'terms');
    insert into naturecare_private.ads_partner_statements(kind, status, partner_id, scenario, terms, result, currency, due, created_by)
      values ('estimate', 'estimate', naturecare_private.ads_partner_uuid(payload->>'partner_id'),
        nullif(btrim(payload->>'scenario'), ''), payload->'terms', v_result, v_result->>'currency', (v_result->>'due')::numeric, actor);
    return public.ads_partner_settlement_workspace();
  end if;

  if p_action = 'save_actual' then
    select * into c from naturecare_private.ads_campaigns where id = naturecare_private.ads_partner_uuid(payload->>'campaign_id')
      for update;
    if not found then raise exception 'الحملة غير موجودة'; end if;
    select * into q from naturecare_private.ads_quotes where id = c.accepted_quote_id and campaign_id = c.id;
    if q.funding_partner_id is null then raise exception 'هذه الحملة لم تُنفَّذ عبر حساب وسيط تمويل'; end if;
    if c.status not in ('stopped', 'settled') then raise exception 'تُطابق الحملة مع فاتورتها بعد توقفها أو انتهائها فقط'; end if;
    -- The agency, its account and the Meta currency come from the campaign's pinned quote, never from the form.
    if nullif(payload->'terms'->>'meta_currency', '') is not null and payload->'terms'->>'meta_currency' <> q.currency then
      raise exception 'عملة Meta لهذه الحملة هي % كما ثُبّتت في عرضها', q.currency;
    end if;
    v_terms := coalesce(payload->'terms', '{}') || jsonb_build_object('meta_currency', q.currency);
    v_result := naturecare_private.ads_partner_compute(v_terms);
    v_meta_ref := nullif(btrim(coalesce(payload->>'meta_invoice_ref', '')), '');
    v_partner_ref := nullif(btrim(coalesce(payload->>'partner_invoice_ref', '')), '');
    if v_meta_ref is null and v_evidence is null then raise exception 'أدخل مرجع فاتورة Meta أو دليلها'; end if;
    if v_partner_ref is null then raise exception 'أدخل مرجع فاتورة الوسيط'; end if;
    if char_length(v_meta_ref) > 120 or char_length(v_partner_ref) > 120 then raise exception 'المرجع: 120 حرفًا على الأكثر'; end if;
    v_reason := nullif(btrim(coalesce(payload->>'discrepancy_reason', '')), '');
    v_report := naturecare_private.ads_partner_report_spend(c.id, q.currency);
    select * into t from naturecare_private.ads_partner_statements
      where campaign_id = c.id and kind = 'actual' and status in ('draft', 'approved') for update;
    if found and t.status = 'approved' then
      raise exception 'لهذه الحملة كشف معتمد. اعكسه بسبب موثّق ثم أنشئ الكشف المصحّح';
    end if;
    if found then
      update naturecare_private.ads_partner_statements set terms = v_terms, result = v_result, currency = v_result->>'currency',
        due = (v_result->>'due')::numeric, meta_invoice_ref = v_meta_ref, partner_invoice_ref = v_partner_ref,
        evidence = v_evidence, report_spend = v_report, discrepancy_reason = v_reason, created_by = actor,
        created_at = now()
      where id = t.id;
    else
      insert into naturecare_private.ads_partner_statements(kind, status, partner_id, campaign_id, quote_id, partner_account,
        account_id, terms, result, currency, due, meta_invoice_ref, partner_invoice_ref, evidence, report_spend,
        discrepancy_reason, created_by)
      values ('actual', 'draft', q.funding_partner_id, c.id, q.id, q.funding_partner_account, q.meta_ad_account_id, v_terms,
        v_result, v_result->>'currency', (v_result->>'due')::numeric, v_meta_ref, v_partner_ref, v_evidence, v_report, v_reason, actor);
    end if;
    return public.ads_partner_settlement_workspace();
  end if;

  select * into t from naturecare_private.ads_partner_statements where id = target for update;
  if not found then raise exception 'الكشف غير موجود'; end if;

  if p_action = 'discard' then
    if t.status not in ('estimate', 'draft') then raise exception 'يُحذف التقدير أو المسودة فقط؛ الكشف المعتمد يُعكس بسبب موثّق'; end if;
    delete from naturecare_private.ads_partner_statements where id = t.id;
    return public.ads_partner_settlement_workspace();
  end if;
  if t.kind = 'estimate' then raise exception 'التقدير لا يُعتمد ولا يُنشئ دينًا ولا دفعات'; end if;
  v_digits := naturecare_private.ads_currency_digits(t.currency);

  if p_action = 'approve' then
    if t.status <> 'draft' then raise exception 'يُعتمد الكشف وهو مسودة فقط'; end if;
    if naturecare_private.ads_partner_shared_invoice(t) then
      raise exception 'فاتورة الوسيط % مسجّلة لحملة أخرى. تحتاج توزيعًا موثّقًا على الحملات قبل الاعتماد', t.partner_invoice_ref;
    end if;
    v_reason := coalesce(nullif(btrim(coalesce(payload->>'discrepancy_reason', '')), ''), t.discrepancy_reason);
    v_difference := (t.result->>'spend_before_tax')::numeric - t.report_spend;
    if v_difference is not null
      and round(abs(v_difference), naturecare_private.ads_currency_digits(t.result->>'meta_currency')) > 0
      and char_length(coalesce(v_reason, '')) < 3 then
      raise exception 'مصروف التقرير % يختلف عن الفاتورة %: اكتب سبب الاختلاف قبل الاعتماد',
        trim_scale(t.report_spend), trim_scale((t.result->>'spend_before_tax')::numeric);
    end if;
    if char_length(v_reason) > 300 then raise exception 'سبب الاختلاف: 300 حرف على الأكثر'; end if;
    update naturecare_private.ads_partner_statements set status = 'approved', approved_by = actor, approved_at = now(),
      discrepancy_reason = v_reason where id = t.id;
    if t.due <> 0 then
      insert into naturecare_private.ads_partner_ledger(partner_id, statement_id, kind, amount, currency, reference, evidence, actor_id)
        values (t.partner_id, t.id, 'invoice', t.due, t.currency, t.partner_invoice_ref, coalesce(v_evidence, t.evidence), actor);
    end if;
    return public.ads_partner_settlement_workspace();
  end if;

  if p_action = 'reverse' then
    if t.status <> 'approved' then raise exception 'يُعكس الكشف المعتمد فقط'; end if;
    v_reason := nullif(btrim(coalesce(payload->>'reason', '')), '');
    if char_length(coalesce(v_reason, '')) < 3 or char_length(v_reason) > 300 then raise exception 'اكتب سبب العكس'; end if;
    update naturecare_private.ads_partner_statements set status = 'reversed', reversed_by = actor, reversed_at = now(),
      reverse_reason = v_reason where id = t.id;
    if t.due <> 0 then
      insert into naturecare_private.ads_partner_ledger(partner_id, statement_id, kind, amount, currency, reference, evidence, note, actor_id)
        values (t.partner_id, t.id, 'reversal', t.due, t.currency, t.partner_invoice_ref, v_evidence, v_reason, actor);
    end if;
    return public.ads_partner_settlement_workspace();
  end if;

  -- Payments and refunds: amounts in the statement's settlement currency, each with its own agency reference.
  if p_action = 'payment' and t.status <> 'approved' then raise exception 'تُسجَّل الدفعات على كشف معتمد فقط'; end if;
  if p_action = 'refund' and t.status not in ('approved', 'reversed') then
    raise exception 'تُسجَّل المبالغ المردودة على كشف معتمد أو معكوس فقط';
  end if;
  v_amount := naturecare_private.ads_partner_number(payload, 'amount', 'المبلغ', true);
  if v_amount <= 0 then raise exception 'المبلغ: أدخل مبلغًا أكبر من صفر'; end if;
  if v_amount <> round(v_amount, v_digits) then
    raise exception 'المبلغ: % منازل عشرية على الأكثر لعملة %', v_digits, t.currency;
  end if;
  v_reference := nullif(btrim(coalesce(payload->>'reference', '')), '');
  if v_reference is null then
    raise exception '%', case p_action when 'payment' then 'أدخل مرجع الدفعة' else 'أدخل مرجع المبلغ المردود' end;
  end if;
  if char_length(v_reference) > 120 then raise exception 'المرجع: 120 حرفًا على الأكثر'; end if;
  if char_length(payload->>'note') > 300 then raise exception 'الملاحظة: 300 حرف على الأكثر'; end if;
  if p_action = 'refund' then
    select coalesce(sum(case kind when 'payment' then e.amount else -e.amount end), 0) into v_net_paid
      from naturecare_private.ads_partner_ledger e where e.statement_id = t.id and e.kind in ('payment', 'refund');
    if v_amount > v_net_paid then
      raise exception 'المبلغ المردود أكبر من صافي ما دُفع على هذا الكشف (% %)', trim_scale(v_net_paid), t.currency;
    end if;
  end if;
  begin
    insert into naturecare_private.ads_partner_ledger(partner_id, statement_id, kind, amount, currency, reference, evidence, note, actor_id)
      values (t.partner_id, t.id, p_action, v_amount, t.currency, v_reference, v_evidence,
        nullif(btrim(coalesce(payload->>'note', '')), ''), actor);
  exception when unique_violation then
    raise exception 'المرجع % مسجّل لهذه الجهة من قبل؛ لم تُسجَّل الحركة مرة ثانية', v_reference;
  end;
  return public.ads_partner_settlement_workspace();
end $$;

revoke all on function naturecare_private.ads_partner_uuid(text), naturecare_private.ads_partner_report_spend(uuid, text),
  naturecare_private.ads_partner_shared_invoice(naturecare_private.ads_partner_statements),
  naturecare_private.ads_partner_statement_json(naturecare_private.ads_partner_statements)
  from public, anon, authenticated, service_role;
revoke all on function public.ads_partner_settlement_workspace(jsonb), public.ads_partner_settlement(text, jsonb, uuid)
  from public, anon, service_role;
grant execute on function public.ads_partner_settlement_workspace(jsonb), public.ads_partner_settlement(text, jsonb, uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
