-- Investment section («استثماري») inside NatureCare Plus.
--
-- What this adds:
--   1. «محفظة استثماراتي»: a second account per person inside the shared ledger. The financial account
--      (naturecare_private.ledger_entries) is unchanged; the investment account lives in invest_entries with the same
--      rules (immutable rows, one unique dedupe key per posting, one advisory lock per person).
--   2. Internal transfers in both directions: two linked postings in one transaction that create no money.
--   3. Deposits: cash handed to the area's captain (wallet and captain custody rise together, once) and Sham Cash
--      (a numbered intent, then verification by an administrator; nothing is credited before that).
--
-- Real money stays off until the owner decides: invest_settings.enabled is false by default, so every investor call
-- answers "switched off" and nothing can be posted. Contract: docs/investment/server-contract.md.

-- ---------------------------------------------------------------------------------------------------------------
-- Settings (one row)
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_settings(
  id boolean primary key default true check (id),
  revision integer not null default 1,
  enabled boolean not null default false,
  selected_enabled boolean not null default false,
  collective_enabled boolean not null default false,
  baskets_enabled boolean not null default false,
  transfers_enabled boolean not null default true,
  cash_deposit_enabled boolean not null default false,
  cash_deposit_min numeric(12,2) not null default 0 check (cash_deposit_min >= 0),
  cash_deposit_max numeric(12,2) check (cash_deposit_max is null or cash_deposit_max > 0),
  shamcash_enabled boolean not null default false,
  shamcash_code text check (shamcash_code is null or shamcash_code ~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$'),
  shamcash_name text check (shamcash_name is null or length(shamcash_name) between 1 and 120),
  shamcash_instructions text check (shamcash_instructions is null or length(shamcash_instructions) <= 600),
  shamcash_qr_path text check (shamcash_qr_path is null or length(shamcash_qr_path) <= 400),
  shamcash_min numeric(12,2) not null default 0 check (shamcash_min >= 0),
  shamcash_max numeric(12,2) check (shamcash_max is null or shamcash_max > 0),
  team_sales_policy text not null default 'exclude' check (team_sales_policy in ('exclude','count')),
  settlement_enabled boolean not null default false,
  -- Open financial decisions (docs/investment/open-decisions.ar.md). They stay at their most conservative value.
  early_close_enabled boolean not null default false,
  allocation_policy text not null default 'oldest_eligible' check (allocation_policy in ('oldest_eligible')),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (cash_deposit_max is null or cash_deposit_max >= cash_deposit_min),
  check (shamcash_max is null or shamcash_max >= shamcash_min)
);
insert into naturecare_private.invest_settings default values;
revoke all on naturecare_private.invest_settings from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Action log: who did what to which record. Feeds the timelines in the apps and the log in the console.
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_events(
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  actor uuid,
  actor_kind text not null check (actor_kind in ('investor','captain','admin','system')),
  entity text not null check (entity in ('settings','transfer','deposit','terms','position','campaign','basket','sale','settlement','adjust')),
  entity_id uuid,
  action text not null,
  note text check (note is null or length(note) <= 600),
  data jsonb
);
create index invest_events_entity on naturecare_private.invest_events(entity, entity_id, id);
revoke all on naturecare_private.invest_events from public, anon, authenticated;

create function naturecare_private.invest_log(p_actor_kind text, p_entity text, p_id uuid, p_action text, p_note text default null,
  p_data jsonb default null) returns void
language sql security definer set search_path = '' as $$
  insert into naturecare_private.invest_events(actor, actor_kind, entity, entity_id, action, note, data)
  values (public.current_business_auth_id(), p_actor_kind, p_entity, p_id, p_action, nullif(btrim(coalesce(p_note, '')), ''), p_data)
$$;
revoke all on function naturecare_private.invest_log(text, text, uuid, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- The investment account
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_entries(
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null,
  role text not null check (role in ('marketer','supervisor','manager','deputy')),
  kind text not null check (kind in ('transfer_in','transfer_out','cash_deposit','shamcash_deposit','deposit_reversal',
    'selected_fund','basket_fund','collective_fund','collective_refund','principal_return','profit','close_return','admin_adjust')),
  amount numeric(12,2) not null check (amount <> 0),
  currency text not null,
  balance_after numeric(14,2) not null check (balance_after >= 0),
  ref_type text not null check (ref_type in ('transfer','deposit','position','campaign','settlement','adjust')),
  ref_id uuid not null,
  link_id uuid,
  reason text check (reason is null or length(reason) <= 300),
  actor uuid,
  dedupe_key text not null unique,
  created_at timestamptz not null default clock_timestamp()
);
create index invest_entries_user on naturecare_private.invest_entries(user_id, seq);
create index invest_entries_ref on naturecare_private.invest_entries(ref_type, ref_id);
revoke all on naturecare_private.invest_entries from public, anon, authenticated;

create function naturecare_private.invest_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'قيود محفظة الاستثمار لا تُعدَّل ولا تُحذف'; end $$;
create trigger nc_invest_entries_immutable before update or delete on naturecare_private.invest_entries
  for each row execute function naturecare_private.invest_immutable();

create function naturecare_private.invest_balance(p_user uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from naturecare_private.invest_entries where user_id = p_user
$$;
revoke all on function naturecare_private.invest_balance(uuid) from public, anon, authenticated;

-- Posts one investment entry. Same lock as the financial ledger, so a transfer, a withdrawal request and a
-- participation of one person never interleave. The wallet can never go below zero: nobody ends up owing money.
-- Returns the entry id, or null when this dedupe key was posted before.
create function naturecare_private.invest_add(p_user uuid, p_kind text, p_amount numeric, p_ref_type text, p_ref uuid,
  p_reason text, p_key text, p_link uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r text; bal numeric; amt numeric := round(coalesce(p_amount, 0), 2); eid uuid;
begin
  if p_user is null or amt = 0 then raise exception 'قيد استثمار غير صالح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_user::text));
  if exists (select 1 from naturecare_private.invest_entries where dedupe_key = p_key) then return null; end if;
  select role into r from naturecare_private.staff_accounts where user_id = p_user;
  if r is null or r not in ('marketer','supervisor','manager','deputy') then raise exception 'حساب غير صالح لمحفظة الاستثمار'; end if;
  bal := naturecare_private.invest_balance(p_user);
  if bal + amt < 0 then raise exception 'المتاح في محفظة استثماراتي لا يكفي'; end if;
  insert into naturecare_private.invest_entries(user_id, role, kind, amount, currency, balance_after, ref_type, ref_id, link_id, reason, actor, dedupe_key)
  values (p_user, r, p_kind, amt, naturecare_private.currency_label(), bal + amt, p_ref_type, p_ref, p_link,
    nullif(btrim(coalesce(p_reason, '')), ''), public.current_business_auth_id(), p_key)
  returning id into eid;
  return eid;
end $$;
revoke all on function naturecare_private.invest_add(uuid, text, numeric, text, uuid, text, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Who may invest: an activated marketer (approved membership) or a supervisor. Returns null otherwise.
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_role(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when a.role = 'supervisor' then 'supervisor'
    when a.role = 'marketer' and exists (select 1 from public.marketer_memberships m where m.auth_user_id = p_user and m.status = 'approved')
      then 'marketer' end
  from naturecare_private.staff_accounts a where a.user_id = p_user
$$;
revoke all on function naturecare_private.invest_role(uuid) from public, anon, authenticated;

-- The caller's sales account. Anyone holding a wallet may read it and move money out; starting something new
-- (deposit, transfer in, participation) also needs invest_role() and the section switched on.
create function naturecare_private.invest_actor(p_new boolean default false) returns naturecare_private.staff_accounts
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts;
begin
  select * into a from naturecare_private.staff_accounts where user_id = public.current_business_auth_id();
  if a.user_id is null or a.role not in ('marketer','supervisor','manager','deputy')
    or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise exception using errcode = 'NC403', message = 'يتطلب حساب مبيعات فعالاً';
  end if;
  -- The master switch stops new requests only. Reading, cancelling, moving money back out and completing a request
  -- already in transit stay open, so switching the section off never strands anyone's money.
  if p_new and not (select enabled from naturecare_private.invest_settings where id) then
    raise exception using errcode = 'NC403', message = 'قسم الاستثمار غير مفعّل حالياً';
  end if;
  if p_new and naturecare_private.invest_role(a.user_id) is null then
    raise exception using errcode = 'NC403', message = 'الاستثمار متاح للمسوّقات والمشرفات المفعّلات فقط';
  end if;
  return a;
end $$;
revoke all on function naturecare_private.invest_actor(boolean) from public, anon, authenticated;

-- Participation figures of one person: money held or working, and piece counts. The participations migration
-- (20261204110000) replaces this function; until it runs nobody has a participation.
create function naturecare_private.invest_position_figures(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('held', 0, 'active_principal', 0, 'recovered_principal', 0, 'realized_profit', 0,
    'active', 0, 'completed', 0, 'pieces_waiting', 0, 'pieces_reserved', 0, 'pieces_awaiting_settlement', 0, 'pieces_settled', 0)
$$;
revoke all on function naturecare_private.invest_position_figures(uuid) from public, anon, authenticated;

-- The record an entry points at when it is neither a transfer nor a deposit (participation, campaign, settlement).
-- Replaced by the participations migration as well.
create function naturecare_private.invest_position_receipt(p_ref_type text, p_ref uuid, p_link uuid) returns jsonb
language sql stable security definer set search_path = '' as $$ select null::jsonb $$;
revoke all on function naturecare_private.invest_position_receipt(text, uuid, uuid) from public, anon, authenticated;

-- Tells an investor something happened: a notice inside the app (marketers; supervisors have no notice box) and a
-- push to her devices. Never fails the money operation that called it.
create function naturecare_private.invest_notify(p_user uuid, p_tag text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare u text; sec text;
begin
  begin
    insert into naturecare_private.marketer_notices(member_id, kind, title, body)
    select m.id, 'system', p_title, p_body from public.marketer_memberships m
    where m.auth_user_id = p_user and m.status = 'approved' limit 1;
    if not exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope = 'marketer' and d.user_id = p_user) then return; end if;
    select value into u from public.push_config where key = 'fn_url';
    select value into sec from public.push_config where key = 'push_secret';
    if u is null or sec is null then return; end if;
    perform net.http_post(url := u,
      body := jsonb_build_object('marketer_user', p_user, 'tag', p_tag, 'title', p_title, 'body', p_body, 'url', '/marketer.html?invest=1'),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
  exception when others then null;
  end;
end $$;
revoke all on function naturecare_private.invest_notify(uuid, text, text, text) from public, anon, authenticated;

create function public.invest_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); s naturecare_private.invest_settings; a naturecare_private.staff_accounts;
  r text; base jsonb; w jsonb;
begin
  select * into a from naturecare_private.staff_accounts where user_id = me;
  if a.user_id is null or a.role not in ('marketer','supervisor','manager','deputy') then
    raise exception using errcode = 'NC403', message = 'يتطلب حساب مبيعات فعالاً';
  end if;
  select * into s from naturecare_private.invest_settings where id;
  r := naturecare_private.invest_role(me);
  base := jsonb_build_object('enabled', s.enabled, 'eligible', r is not null,
    'reason', case when r is not null then null when a.role = 'marketer' then 'يتاح الاستثمار بعد تفعيل عضويتك في الفريق.'
      else 'الاستثمار متاح للمسوّقات والمشرفات المفعّلات فقط.' end,
    'role', a.role, 'currency', naturecare_private.currency_label());
  if not s.enabled then
    -- New money is stopped, but whoever still has money or open requests here keeps reading it and moving it back.
    w := naturecare_private.invest_wallet_json(me);
    if coalesce((w ->> 'available')::numeric, 0) = 0 and coalesce((w ->> 'held')::numeric, 0) = 0
      and coalesce((w ->> 'active_principal')::numeric, 0) = 0 and coalesce((w ->> 'pending_deposit_count')::int, 0) = 0 then
      return base;
    end if;
    return base || jsonb_build_object('stopped', true,
      'features', jsonb_build_object('selected', false, 'collective', false, 'baskets', false, 'transfers', s.transfers_enabled,
        'cash_deposit', false, 'shamcash', false),
      'wallet', w, 'financial', jsonb_build_object('available', naturecare_private.ledger_balance(me)),
      'positions', naturecare_private.invest_position_figures(me) - 'held' - 'active_principal' - 'recovered_principal' - 'realized_profit',
      'rules', jsonb_build_object('team_policy', s.team_sales_policy, 'allocation', s.allocation_policy, 'settlement', 'daily',
        'timezone', 'Asia/Damascus', 'pending_decisions', true),
      'as_of', now());
  end if;
  return base || jsonb_build_object(
    'features', jsonb_build_object('selected', s.selected_enabled, 'collective', s.collective_enabled, 'baskets', s.baskets_enabled,
      'transfers', s.transfers_enabled, 'cash_deposit', s.cash_deposit_enabled,
      'shamcash', s.shamcash_enabled and s.shamcash_code is not null and s.shamcash_name is not null),
    'wallet', naturecare_private.invest_wallet_json(me),
    'financial', jsonb_build_object('available', naturecare_private.ledger_balance(me)),
    'positions', naturecare_private.invest_position_figures(me) - 'held' - 'active_principal' - 'recovered_principal' - 'realized_profit',
    'rules', jsonb_build_object('team_policy', s.team_sales_policy, 'allocation', s.allocation_policy, 'settlement', 'daily',
      'timezone', 'Asia/Damascus', 'pending_decisions', true),
    'as_of', now());
end $$;
revoke all on function public.invest_home() from public, anon;
grant execute on function public.invest_home() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Administration: settings
-- ---------------------------------------------------------------------------------------------------------------
-- The five-minute job links sales to participations and, when settlement is on, pays what is due. It exists only
-- while the section is switched on, so a production database with the section off has no investment job at all.
create function naturecare_private.invest_job_sync() returns boolean
language plpgsql security definer set search_path = '' as $$
declare on_now boolean := (select enabled from naturecare_private.invest_settings where id);
begin
  if to_regnamespace('cron') is null then return false; end if;
  if on_now then
    execute $q$select cron.schedule('naturecare-invest', '*/5 * * * *', 'select naturecare_private.invest_tick()')$q$;
    return true;
  end if;
  begin execute $q$select cron.unschedule('naturecare-invest')$q$; exception when others then null; end;
  return false;
exception when others then
  return false;
end $$;
revoke all on function naturecare_private.invest_job_sync() from public, anon, authenticated;

create function naturecare_private.invest_job_scheduled() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare found boolean := false;
begin
  if to_regclass('cron.job') is null then return false; end if;
  execute $q$select exists (select 1 from cron.job where jobname = 'naturecare-invest')$q$ into found;
  return found;
exception when others then
  return false;
end $$;
revoke all on function naturecare_private.invest_job_scheduled() from public, anon, authenticated;

create function naturecare_private.invest_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(s) - 'id' - 'updated_by') || jsonb_build_object('currency', naturecare_private.currency_label(),
    'updated_by', case when s.updated_by is not null then naturecare_private.person_name(s.updated_by) end,
    'job_scheduled', naturecare_private.invest_job_scheduled())
  from naturecare_private.invest_settings s where s.id
$$;
revoke all on function naturecare_private.invest_settings_json() from public, anon, authenticated;

-- Reads the settings (null) or saves a subset of them. A save names the revision it was based on.
create function public.invest_admin_settings(p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.invest_settings; n naturecare_private.invest_settings; k text; patch jsonb;
  writable constant text[] := array['enabled','selected_enabled','collective_enabled','baskets_enabled','transfers_enabled',
    'cash_deposit_enabled','cash_deposit_min','cash_deposit_max','shamcash_enabled','shamcash_code','shamcash_name',
    'shamcash_instructions','shamcash_qr_path','shamcash_min','shamcash_max','team_sales_policy','settlement_enabled',
    'early_close_enabled'];
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_settings is null then return naturecare_private.invest_settings_json(); end if;
  if jsonb_typeof(p_settings) <> 'object' then raise exception 'إعدادات غير صالحة'; end if;
  select * into s from naturecare_private.invest_settings where id for update;
  if (p_settings ->> 'revision') is null or (p_settings ->> 'revision') !~ '^[0-9]{1,9}$' or (p_settings ->> 'revision')::integer <> s.revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت إعدادات الاستثمار. راجعها ثم أعد الحفظ.';
  end if;
  -- The allocation rule is an open decision: it is shown, never changed from here.
  if p_settings ? 'allocation_policy' and p_settings ->> 'allocation_policy' is distinct from s.allocation_policy then
    raise exception 'قاعدة التخصيص لا تُغيَّر قبل قرار المالك';
  end if;
  patch := p_settings - 'revision' - 'allocation_policy' - 'currency' - 'updated_at' - 'updated_by' - 'job_scheduled';
  for k in select jsonb_object_keys(patch) loop
    if not k = any (writable) then raise exception 'إعداد غير معروف: %', k; end if;
  end loop;
  begin
    n := jsonb_populate_record(s, patch);
  exception when others then raise exception 'قيمة إعداد غير صالحة';
  end;
  n.shamcash_code := nullif(btrim(coalesce(n.shamcash_code, '')), '');
  n.shamcash_name := nullif(btrim(coalesce(n.shamcash_name, '')), '');
  n.shamcash_instructions := nullif(btrim(coalesce(n.shamcash_instructions, '')), '');
  n.shamcash_qr_path := nullif(btrim(coalesce(n.shamcash_qr_path, '')), '');
  if n.enabled is null or n.selected_enabled is null or n.collective_enabled is null or n.baskets_enabled is null
    or n.transfers_enabled is null or n.cash_deposit_enabled is null or n.shamcash_enabled is null
    or n.settlement_enabled is null or n.early_close_enabled is null or n.cash_deposit_min is null or n.shamcash_min is null then
    raise exception 'قيمة إعداد ناقصة';
  end if;
  if n.team_sales_policy is null or n.team_sales_policy not in ('exclude','count') then raise exception 'سياسة مبيعات الفريق غير صالحة'; end if;
  if n.shamcash_code is not null and n.shamcash_code !~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$' then
    raise exception 'رمز شام كاش غير صالح';
  end if;
  if length(coalesce(n.shamcash_name, '')) > 120 or length(coalesce(n.shamcash_instructions, '')) > 600 then
    raise exception 'اسم المستلم أو التعليمات أطول من المسموح';
  end if;
  if n.shamcash_qr_path is not null and n.shamcash_qr_path !~ '^channel/[^/]{1,200}$' then raise exception 'مسار صورة QR غير صالح'; end if;
  -- The channel cannot be offered without somewhere to send the money and a name to check it against.
  if n.shamcash_enabled and (n.shamcash_code is null or n.shamcash_name is null) then
    raise exception 'أدخل رمز حساب شام كاش واسم المستلم قبل تفعيل القناة';
  end if;
  if 'NaN'::numeric in (n.cash_deposit_min, n.shamcash_min, coalesce(n.cash_deposit_max, 0), coalesce(n.shamcash_max, 0))
    or n.cash_deposit_min < 0 or n.shamcash_min < 0 or (n.cash_deposit_max is not null and n.cash_deposit_max < greatest(n.cash_deposit_min, 0.01))
    or (n.shamcash_max is not null and n.shamcash_max < greatest(n.shamcash_min, 0.01)) then
    raise exception 'حدود مبلغ الإيداع غير صالحة';
  end if;
  update naturecare_private.invest_settings set enabled = n.enabled, selected_enabled = n.selected_enabled,
    collective_enabled = n.collective_enabled, baskets_enabled = n.baskets_enabled, transfers_enabled = n.transfers_enabled,
    cash_deposit_enabled = n.cash_deposit_enabled, cash_deposit_min = n.cash_deposit_min, cash_deposit_max = n.cash_deposit_max,
    shamcash_enabled = n.shamcash_enabled, shamcash_code = n.shamcash_code, shamcash_name = n.shamcash_name,
    shamcash_instructions = n.shamcash_instructions, shamcash_qr_path = n.shamcash_qr_path, shamcash_min = n.shamcash_min,
    shamcash_max = n.shamcash_max, team_sales_policy = n.team_sales_policy, settlement_enabled = n.settlement_enabled,
    early_close_enabled = n.early_close_enabled, revision = s.revision + 1, updated_at = now(),
    updated_by = public.current_business_auth_id()
  where id;
  perform naturecare_private.invest_log('admin', 'settings', null, 'saved', null,
    jsonb_build_object('before', to_jsonb(s) - 'id', 'changed', patch));
  perform naturecare_private.invest_job_sync();
  return naturecare_private.invest_settings_json();
end $$;
revoke all on function public.invest_admin_settings(jsonb) from public, anon;
grant execute on function public.invest_admin_settings(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Repeated actions: every action on an existing record carries a request id made by the client. A second call with
-- the same id returns the first answer and writes nothing; the same id with other arguments is refused.
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_requests(
  request_id uuid primary key,
  action text not null,
  fingerprint text not null,
  result jsonb,
  actor uuid,
  at timestamptz not null default clock_timestamp()
);
revoke all on naturecare_private.invest_requests from public, anon, authenticated;

-- Call first in the action. Null means "new: do the work, then invest_request_done". A concurrent twin waits here
-- until the first one commits, then gets its stored answer.
create function naturecare_private.invest_request_seen(p_request uuid, p_action text, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.invest_requests;
begin
  if p_request is null then raise exception 'معرّف الطلب مطلوب'; end if;
  insert into naturecare_private.invest_requests(request_id, action, fingerprint, actor)
  values (p_request, p_action, p_fingerprint, public.current_business_auth_id()) on conflict (request_id) do nothing;
  if found then return null; end if;
  select * into r from naturecare_private.invest_requests where request_id = p_request;
  if r.action <> p_action or r.fingerprint <> p_fingerprint then raise exception 'طلب مكرر ببيانات مختلفة'; end if;
  return coalesce(r.result, 'null'::jsonb);
end $$;
revoke all on function naturecare_private.invest_request_seen(uuid, text, text) from public, anon, authenticated;

create function naturecare_private.invest_request_done(p_request uuid, p_result jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  update naturecare_private.invest_requests set result = p_result where request_id = p_request returning p_result
$$;
revoke all on function naturecare_private.invest_request_done(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Internal transfers between the financial account and the investment wallet
-- ---------------------------------------------------------------------------------------------------------------
-- The financial ledger learns two kinds. A transfer is always the pair (invest_transfer_out, transfer_in) or
-- (transfer_out, invest_transfer_in), written in one transaction: no money is made and none is lost.
alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'order_profit','order_return','admin_deduction','admin_reward','team_reward_out','team_reward_in','withdrawal','withdrawal_release',
  'personal_order_hold','personal_order_release','personal_order_refund','challenge_hold','challenge_release','challenge_share',
  'invest_transfer_out','invest_transfer_in'));

create table naturecare_private.invest_transfers(
  id uuid primary key,
  transfer_no bigint generated always as identity unique,
  user_id uuid not null,
  role text not null,
  direction text not null check (direction in ('to_invest','to_wallet')),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null,
  financial_before numeric(14,2) not null,
  financial_after numeric(14,2) not null,
  investment_before numeric(14,2) not null,
  investment_after numeric(14,2) not null,
  created_at timestamptz not null default clock_timestamp(),
  check (investment_after >= 0 and (direction = 'to_wallet' or financial_after >= 0)),
  check (financial_before + investment_before = financial_after + investment_after)
);
create index invest_transfers_user on naturecare_private.invest_transfers(user_id, transfer_no);
revoke all on naturecare_private.invest_transfers from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Deposit requests: cash handed to a captain, or a Sham Cash transfer verified by an administrator
-- ---------------------------------------------------------------------------------------------------------------
create table naturecare_private.invest_deposits(
  id uuid primary key,
  deposit_no bigint generated always as identity unique,
  user_id uuid not null,
  role text not null,
  channel text not null check (channel in ('captain_cash','shamcash')),
  status text not null,
  amount numeric(12,2) not null check (amount > 0),
  confirmed_amount numeric(12,2) check (confirmed_amount is null or confirmed_amount > 0),
  currency text not null,
  revision integer not null default 1,
  entry_id uuid,
  confirmed_at timestamptz,
  cancel_reason text check (cancel_reason is null or length(cancel_reason) <= 300),
  -- cash through a captain
  area_id uuid references public.delivery_areas(id),
  captain_id uuid references public.captains(id),
  contact_name text check (contact_name is null or length(contact_name) between 1 and 120),
  contact_phone text check (contact_phone is null or length(contact_phone) between 5 and 30),
  note text check (note is null or length(note) <= 300),
  difference_reason text check (difference_reason is null or length(difference_reason) <= 300),
  decline_reason text check (decline_reason is null or length(decline_reason) <= 300),
  custody_before numeric(14,2),
  custody_after numeric(14,2),
  reversed_at timestamptz,
  reverse_reason text check (reverse_reason is null or length(reverse_reason) <= 300),
  reversal_entry_id uuid,
  -- Sham Cash: the destination is copied when the request starts, so a later change of the code never rewrites it
  dest_code text,
  dest_name text,
  dest_instructions text,
  dest_qr_path text,
  reference text check (reference is null or length(reference) between 3 and 80),
  declared_amount numeric(12,2) check (declared_amount is null or declared_amount > 0),
  proof_path text check (proof_path is null or length(proof_path) <= 400),
  submitted_at timestamptz,
  info_request text check (info_request is null or length(info_request) <= 600),
  reject_reason text check (reject_reason is null or length(reject_reason) <= 600),
  verified_reference text check (verified_reference is null or length(verified_reference) between 3 and 80),
  reviewed_at timestamptz,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (channel = 'captain_cash' and status in ('pending','confirmed','declined','cancelled')
      or channel = 'shamcash' and status in ('awaiting_transfer','pending_review','needs_info','confirmed','rejected','cancelled')),
  check (status <> 'confirmed' or (confirmed_amount is not null and entry_id is not null and confirmed_at is not null)),
  check (channel <> 'captain_cash' or (area_id is not null and contact_name is not null and contact_phone is not null)),
  check (channel <> 'shamcash' or (dest_code is not null and dest_name is not null)),
  check (channel <> 'shamcash' or status <> 'confirmed' or verified_reference is not null)
);
create index invest_deposits_user on naturecare_private.invest_deposits(user_id, deposit_no desc);
create index invest_deposits_captain on naturecare_private.invest_deposits(captain_id, status) where channel = 'captain_cash';
-- What two spellings of one external reference (or of one destination code) share: letters and digits only, lower
-- case, Arabic and Persian digits read as digits. 'TX-777', 'tx777' and '#TX-٧٧٧.' are one transfer.
create function naturecare_private.invest_match_key(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select regexp_replace(lower(translate(coalesce(p_text, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')), '[^a-z0-9]', '', 'g')
$$;
revoke all on function naturecare_private.invest_match_key(text) from public, anon, authenticated;
create index invest_deposits_reference on naturecare_private.invest_deposits(naturecare_private.invest_match_key(dest_code),
  naturecare_private.invest_match_key(reference)) where channel = 'shamcash';
-- One open cash request per person.
create unique index invest_deposits_one_open_cash on naturecare_private.invest_deposits(user_id)
  where channel = 'captain_cash' and status = 'pending';
-- One external transfer is approved once: the same destination account and reference cannot be confirmed in two
-- requests, whoever owns them and however many administrators press confirm together.
-- A corrected (reversed) approval frees the reference, so the transfer can be credited to its real owner.
create unique index invest_deposits_verified_reference on naturecare_private.invest_deposits(
  naturecare_private.invest_match_key(dest_code), naturecare_private.invest_match_key(verified_reference))
  where channel = 'shamcash' and status = 'confirmed' and reversed_at is null;
revoke all on naturecare_private.invest_deposits from public, anon, authenticated;

create function naturecare_private.invest_wallet_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('available', b, 'held', f -> 'held', 'active_principal', f -> 'active_principal',
    'recovered_principal', f -> 'recovered_principal', 'realized_profit', f -> 'realized_profit', 'withdrawable', b,
    'pending_deposits', d.total, 'pending_deposit_count', d.n)
  from (select naturecare_private.invest_balance(p_user) b, naturecare_private.invest_position_figures(p_user) f) x,
    (select coalesce(sum(amount), 0) total, count(*) n from naturecare_private.invest_deposits
      where user_id = p_user and status in ('pending','awaiting_transfer','pending_review','needs_info')) d
$$;
revoke all on function naturecare_private.invest_wallet_json(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Small shared pieces: amounts, titles, references
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_amount(p_amount numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 9999999999.99 then
    raise exception 'المبلغ غير صالح';
  end if;
  return round(p_amount, 2);
end $$;

create function naturecare_private.invest_money(p_amount numeric) returns text
language sql stable set search_path = '' as $$
  select rtrim(rtrim(to_char(p_amount, 'FM999,999,999,990.00'), '0'), '.') || ' ' || naturecare_private.currency_label()
$$;

create function naturecare_private.invest_entry_title(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case p_kind when 'transfer_in' then 'تحويل من الرصيد المالي' when 'transfer_out' then 'تحويل إلى الرصيد المالي'
    when 'cash_deposit' then 'إيداع نقدي عبر الكابتن' when 'shamcash_deposit' then 'إيداع شام كاش'
    when 'deposit_reversal' then 'تصحيح إيداع' when 'selected_fund' then 'مشاركة في منتج' when 'basket_fund' then 'مشاركة ضمن سلة'
    when 'collective_fund' then 'اكتتاب في فرصة جماعية' when 'collective_refund' then 'ردّ اكتتاب'
    when 'principal_return' then 'أصل مسترد' when 'profit' then 'ربح محقق' when 'close_return' then 'أصل مردود عند الإقفال'
    when 'admin_adjust' then 'تصحيح إداري' else p_kind end
$$;

create function naturecare_private.invest_entry_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case when p_kind in ('transfer_in','transfer_out') then 'transfer'
    when p_kind in ('cash_deposit','shamcash_deposit','deposit_reversal') then 'deposit'
    when p_kind in ('selected_fund','basket_fund','collective_fund','collective_refund') then 'funding'
    when p_kind in ('principal_return','profit','close_return') then 'settlement' else 'adjust' end
$$;

-- Reference of a participation, campaign or settlement entry. The participations migration replaces this.
create function naturecare_private.invest_position_reference(p_ref_type text, p_ref uuid) returns text
language sql stable security definer set search_path = '' as $$ select null::text $$;
revoke all on function naturecare_private.invest_position_reference(text, uuid) from public, anon, authenticated;

create function naturecare_private.invest_reference(p_ref_type text, p_ref uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case p_ref_type
    when 'transfer' then (select 'NC-TRF-' || transfer_no from naturecare_private.invest_transfers where id = p_ref)
    when 'deposit' then (select 'NC-DEP-' || deposit_no from naturecare_private.invest_deposits where id = p_ref)
    when 'adjust' then null
    else naturecare_private.invest_position_reference(p_ref_type, p_ref) end
$$;
revoke all on function naturecare_private.invest_reference(text, uuid) from public, anon, authenticated;

create function naturecare_private.invest_entry_json(e naturecare_private.invest_entries) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'seq', e.seq, 'at', e.created_at, 'kind', e.kind,
    'group', naturecare_private.invest_entry_group(e.kind), 'title', naturecare_private.invest_entry_title(e.kind),
    'direction', case when e.amount > 0 then 'in' else 'out' end, 'amount', abs(e.amount), 'status', 'posted',
    'reference', naturecare_private.invest_reference(e.ref_type, e.ref_id), 'before', e.balance_after - e.amount,
    'after', e.balance_after, 'ref_type', e.ref_type, 'ref_id', e.ref_id, 'note', e.reason)
$$;
revoke all on function naturecare_private.invest_entry_json(naturecare_private.invest_entries) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Internal transfer: preview, transfer, receipt
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_transfer_json(t naturecare_private.invest_transfers) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'transfer_no', t.transfer_no, 'reference', 'NC-TRF-' || t.transfer_no,
    'direction', t.direction, 'amount', t.amount, 'currency', t.currency, 'fee', 0, 'status', 'completed', 'at', t.created_at,
    'financial', jsonb_build_object('before', t.financial_before, 'after', t.financial_after),
    'investment', jsonb_build_object('before', t.investment_before, 'after', t.investment_after))
$$;

-- Why a transfer cannot happen now, or null. The preview and the transfer share it, so they never disagree.
create function naturecare_private.invest_transfer_block(p_user uuid, p_direction text, p_amount numeric, p_fin numeric, p_inv numeric)
  returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select transfers_enabled from naturecare_private.invest_settings where id) then return 'التحويل الداخلي متوقف حالياً'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 9999999999.99 then return 'المبلغ غير صالح'; end if;
  if p_direction = 'to_invest' then
    if not (select enabled from naturecare_private.invest_settings where id) then return 'قسم الاستثمار غير مفعّل حالياً'; end if;
    if naturecare_private.invest_role(p_user) is null then return 'الاستثمار متاح للمسوّقات والمشرفات المفعّلات فقط'; end if;
    if p_fin < p_amount then return 'المتاح في الرصيد المالي لا يكفي'; end if;
  elsif p_inv < p_amount then
    return 'المتاح في محفظة الاستثمار لا يكفي';
  end if;
  return null;
end $$;
revoke all on function naturecare_private.invest_transfer_block(uuid, text, numeric, numeric, numeric) from public, anon, authenticated;

create function public.invest_transfer_preview(p_direction text, p_amount numeric) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); fin numeric; inv numeric; why text;
  amt numeric := coalesce(p_amount, 0); d numeric;
begin
  if p_direction is null or p_direction not in ('to_invest','to_wallet') then raise exception 'اتجاه التحويل غير صالح'; end if;
  fin := naturecare_private.ledger_balance(a.user_id); inv := naturecare_private.invest_balance(a.user_id);
  why := naturecare_private.invest_transfer_block(a.user_id, p_direction, p_amount, fin, inv);
  d := case p_direction when 'to_invest' then amt else -amt end;
  return jsonb_build_object('direction', p_direction, 'amount', amt, 'currency', naturecare_private.currency_label(), 'fee', 0,
    'source', case when d > 0 then jsonb_build_object('account', 'financial', 'before', fin, 'after', fin - d)
      else jsonb_build_object('account', 'investment', 'before', inv, 'after', inv + d) end,
    'destination', case when d > 0 then jsonb_build_object('account', 'investment', 'before', inv, 'after', inv + d)
      else jsonb_build_object('account', 'financial', 'before', fin, 'after', fin - d) end,
    'allowed', why is null, 'reason', why);
end $$;
revoke all on function public.invest_transfer_preview(text, numeric) from public, anon;
grant execute on function public.invest_transfer_preview(text, numeric) to authenticated;

-- One transaction, one lock per person, two postings. A repeated call returns the stored receipt.
create function public.invest_transfer(p_id uuid, p_direction text, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); t naturecare_private.invest_transfers;
  fin numeric; inv numeric; why text; d numeric; ref text;
begin
  if p_id is null then raise exception 'معرّف التحويل مطلوب'; end if;
  if p_direction is null or p_direction not in ('to_invest','to_wallet') then raise exception 'اتجاه التحويل غير صالح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  select * into t from naturecare_private.invest_transfers where id = p_id;
  if found then
    if t.user_id <> a.user_id or t.direction <> p_direction or t.amount is distinct from p_amount then
      raise exception 'طلب مكرر ببيانات مختلفة';
    end if;
    return naturecare_private.invest_transfer_json(t);
  end if;
  fin := naturecare_private.ledger_balance(a.user_id); inv := naturecare_private.invest_balance(a.user_id);
  why := naturecare_private.invest_transfer_block(a.user_id, p_direction, p_amount, fin, inv);
  if why is not null then
    if why ~ 'متوقف|غير مفعّل' then raise exception using errcode = 'NC403', message = why; end if;
    raise exception '%', why;
  end if;
  d := case p_direction when 'to_invest' then p_amount else -p_amount end;
  insert into naturecare_private.invest_transfers(id, user_id, role, direction, amount, currency, financial_before, financial_after,
    investment_before, investment_after)
  values (p_id, a.user_id, a.role, p_direction, p_amount, naturecare_private.currency_label(), fin, fin - d, inv, inv + d)
  returning * into t;
  ref := 'تحويل داخلي NC-TRF-' || t.transfer_no;
  if not naturecare_private.ledger_add(a.user_id, null, case when d > 0 then 'invest_transfer_out' else 'invest_transfer_in' end,
      -d, null, p_id, ref, a.user_id, 'invtrf:' || p_id || ':fin')
    or naturecare_private.invest_add(a.user_id, case when d > 0 then 'transfer_in' else 'transfer_out' end, d, 'transfer', p_id,
      ref, 'invtrf:' || p_id || ':inv') is null then
    raise exception 'تعذّر تسجيل التحويل';
  end if;
  perform naturecare_private.invest_log('investor', 'transfer', p_id, 'completed', null,
    jsonb_build_object('direction', p_direction, 'amount', p_amount));
  return naturecare_private.invest_transfer_json(t);
end $$;
revoke all on function public.invest_transfer(uuid, text, numeric) from public, anon;
grant execute on function public.invest_transfer(uuid, text, numeric) to authenticated;

create function public.invest_transfer_receipt(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); t naturecare_private.invest_transfers;
begin
  select * into t from naturecare_private.invest_transfers where id = p_id and user_id = a.user_id;
  if not found then raise exception 'التحويل غير موجود'; end if;
  return naturecare_private.invest_transfer_json(t);
end $$;
revoke all on function public.invest_transfer_receipt(uuid) from public, anon;
grant execute on function public.invest_transfer_receipt(uuid) to authenticated;

-- The financial statement names the transfer behind each of its two new kinds, so its receipt opens from there too.
alter function naturecare_private.statement_json(uuid) rename to statement_json_before_invest;
create function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select result || jsonb_build_object('entries', coalesce((select jsonb_agg(e || case when l.id is not null
      then jsonb_build_object('invest_transfer_id', l.ref_id) else '{}'::jsonb end order by n)
    from jsonb_array_elements(result -> 'entries') with ordinality x(e, n)
    left join naturecare_private.ledger_entries l on l.id = (e ->> 'id')::bigint and l.user_id = p_user
      and l.kind in ('invest_transfer_out','invest_transfer_in')), '[]'::jsonb))
  from (select naturecare_private.statement_json_before_invest(p_user) result) r
$$;
revoke all on function naturecare_private.statement_json(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Deposits: shared JSON
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_deposit_label(p_channel text, p_status text) returns text
language sql immutable set search_path = '' as $$
  select case p_status when 'pending' then 'بانتظار الكابتن' when 'declined' then 'تعذّر الاستلام' when 'cancelled' then 'أُلغي الطلب'
    when 'awaiting_transfer' then 'بانتظار تحويلك' when 'pending_review' then 'بانتظار التحقق' when 'needs_info' then 'مطلوب توضيح'
    when 'rejected' then 'رُفض الطلب'
    when 'confirmed' then case p_channel when 'captain_cash' then 'تم استلام الإيداع' else 'تم اعتماد الإيداع' end else p_status end
$$;

create function naturecare_private.invest_deposit_event_label(p_channel text, p_action text) returns text
language sql immutable set search_path = '' as $$
  select case p_action when 'created' then 'أُنشئ الطلب' when 'assigned' then 'أُسند إلى الكابتن' when 'submitted' then 'أُرسلت بيانات التحويل'
    when 'needs_info' then 'طُلب توضيح' when 'declined' then 'تعذّر الاستلام' when 'rejected' then 'رُفض الطلب'
    when 'cancelled' then 'أُلغي الطلب' when 'reversed' then 'صُحّح الإيداع'
    when 'confirmed' then case p_channel when 'captain_cash' then 'استلم الكابتن المبلغ' else 'اعتمدت الإدارة الإيداع' end else p_action end
$$;

-- A Sham Cash reference as compared: no spaces, Western digits.
create function naturecare_private.invest_reference_key(p_text text) returns text
language sql immutable set search_path = '' as $$
  select nullif(translate(regexp_replace(coalesce(p_text, ''), '\s+', '', 'g'), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '')
$$;

create function naturecare_private.invest_deposit_json(p_id uuid, p_admin boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'deposit_no', d.deposit_no, 'reference', 'NC-DEP-' || d.deposit_no, 'channel', d.channel, 'status', d.status,
    'status_label', naturecare_private.invest_deposit_label(d.channel, d.status), 'amount', d.amount,
    'confirmed_amount', d.confirmed_amount, 'currency', d.currency, 'revision', d.revision, 'created_at', d.created_at,
    'updated_at', d.updated_at, 'entry_id', d.entry_id,
    'can', jsonb_build_object('cancel', d.status in ('pending','awaiting_transfer','pending_review','needs_info'),
      'submit', d.status in ('awaiting_transfer','needs_info')),
    'reversed', case when d.reversed_at is not null then jsonb_build_object('at', d.reversed_at, 'reason', d.reverse_reason,
      'entry_id', d.reversal_entry_id) end,
    'cash', case when d.channel = 'captain_cash' then jsonb_build_object('area_id', d.area_id, 'area', a.name, 'province', p.name,
      'captain_name', c.name, 'captain_phone', c.phone, 'contact_name', d.contact_name, 'contact_phone', d.contact_phone,
      'note', d.note, 'difference_reason', d.difference_reason, 'confirmed_at', d.confirmed_at, 'decline_reason', d.decline_reason) end,
    'shamcash', case when d.channel = 'shamcash' then jsonb_build_object(
      'destination', jsonb_build_object('code', d.dest_code, 'name', d.dest_name, 'instructions', d.dest_instructions,
        'qr_path', d.dest_qr_path),
      'reference', d.reference, 'declared_amount', d.declared_amount, 'proof_path', d.proof_path, 'submitted_at', d.submitted_at,
      'info_request', d.info_request, 'reject_reason', d.reject_reason, 'reviewed_at', d.reviewed_at) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.action,
        'label', naturecare_private.invest_deposit_event_label(d.channel, e.action),
        'note', case when p_admin or e.actor_kind <> 'admin' or e.action in ('needs_info','rejected','cancelled','reversed') then e.note end,
        'actor', case e.actor_kind when 'investor' then 'you' else e.actor_kind end) order by e.id)
      from naturecare_private.invest_events e where e.entity = 'deposit' and e.entity_id = d.id), '[]'::jsonb))
    || case when p_admin then jsonb_build_object('user_id', d.user_id, 'user_name', s.name, 'user_phone', s.phone, 'user_role', d.role,
      'captain_id', d.captain_id, 'custody_before', d.custody_before, 'custody_after', d.custody_after,
      'cancel_reason', d.cancel_reason, 'verified_reference', d.verified_reference,
      'duplicates', (select count(*) from naturecare_private.invest_deposits o where o.channel = 'shamcash' and d.channel = 'shamcash'
        and o.id <> d.id
        and naturecare_private.invest_match_key(o.dest_code) = naturecare_private.invest_match_key(d.dest_code)
        and (naturecare_private.invest_match_key(o.reference) in (naturecare_private.invest_match_key(d.reference), naturecare_private.invest_match_key(d.verified_reference))
          or naturecare_private.invest_match_key(o.verified_reference) in (naturecare_private.invest_match_key(d.reference), naturecare_private.invest_match_key(d.verified_reference)))))
      else '{}'::jsonb end
  from naturecare_private.invest_deposits d
    left join public.delivery_areas a on a.id = d.area_id left join public.delivery_provinces p on p.id = a.province_id
    left join public.captains c on c.id = d.captain_id
    left join naturecare_private.staff_accounts s on s.user_id = d.user_id
  where d.id = p_id
$$;
revoke all on function naturecare_private.invest_deposit_json(uuid, boolean) from public, anon, authenticated;

create function naturecare_private.invest_deposit_limits(p_amount numeric, p_min numeric, p_max numeric) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_amount < coalesce(p_min, 0) then raise exception 'أقل مبلغ للإيداع هو %', naturecare_private.invest_money(p_min); end if;
  if p_max is not null and p_amount > p_max then raise exception 'أعلى مبلغ للإيداع هو %', naturecare_private.invest_money(p_max); end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Statement and one entry
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_statement_json(p_user uuid, p_filter jsonb, p_offset integer, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filter, '{}'::jsonb); grp text := nullif(f ->> 'group', ''); dir text := nullif(f ->> 'direction', '');
  t1 timestamptz; t2 timestamptz; off integer := greatest(coalesce(p_offset, 0), 0);
  lim integer := least(greatest(coalesce(p_limit, 30), 1), 100); result jsonb;
begin
  if grp is not null and grp not in ('transfer','deposit','funding','settlement','adjust') then raise exception 'تصنيف غير صالح'; end if;
  if dir is not null and dir not in ('in','out') then raise exception 'اتجاه غير صالح'; end if;
  begin
    if nullif(f ->> 'from', '') is not null then t1 := naturecare_private.day_start((f ->> 'from')::date); end if;
    if nullif(f ->> 'to', '') is not null then t2 := naturecare_private.day_start((f ->> 'to')::date + 1); end if;
  exception when others then raise exception 'تاريخ غير صالح';
  end;
  with m as (select e from naturecare_private.invest_entries e where e.user_id = p_user
    and (grp is null or naturecare_private.invest_entry_group(e.kind) = grp)
    and (dir is null or (dir = 'in') = (e.amount > 0))
    and (t1 is null or e.created_at >= t1) and (t2 is null or e.created_at < t2))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_entry_json(x.e) order by (x.e).seq desc)
      from (select m.e from m order by (m.e).seq desc offset off limit lim) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function naturecare_private.invest_statement_json(uuid, jsonb, integer, integer) from public, anon, authenticated;

create function public.invest_statement(p_filter jsonb default '{}'::jsonb, p_offset integer default 0, p_limit integer default 30)
  returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
begin
  return naturecare_private.invest_statement_json(a.user_id, p_filter, p_offset, p_limit);
end $$;
revoke all on function public.invest_statement(jsonb, integer, integer) from public, anon;
grant execute on function public.invest_statement(jsonb, integer, integer) to authenticated;

create function naturecare_private.invest_entry_receipt(e naturecare_private.invest_entries) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case e.ref_type
    when 'transfer' then (select naturecare_private.invest_transfer_json(t) from naturecare_private.invest_transfers t where t.id = e.ref_id)
    when 'deposit' then naturecare_private.invest_deposit_json(e.ref_id)
    when 'adjust' then null
    else naturecare_private.invest_position_receipt(e.ref_type, e.ref_id, e.link_id) end
$$;
revoke all on function naturecare_private.invest_entry_receipt(naturecare_private.invest_entries) from public, anon, authenticated;

create function public.invest_entry(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); e naturecare_private.invest_entries;
begin
  select * into e from naturecare_private.invest_entries where id = p_id and user_id = a.user_id;
  if not found then raise exception 'القيد غير موجود'; end if;
  return naturecare_private.invest_entry_json(e) || jsonb_build_object('receipt', naturecare_private.invest_entry_receipt(e));
end $$;
revoke all on function public.invest_entry(uuid) from public, anon;
grant execute on function public.invest_entry(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Deposits: the investor's calls
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_deposit_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); s naturecare_private.invest_settings;
begin
  select * into s from naturecare_private.invest_settings where id;
  return jsonb_build_object('currency', naturecare_private.currency_label(),
    'cash', jsonb_build_object('enabled', s.enabled and s.cash_deposit_enabled, 'min', s.cash_deposit_min, 'max', s.cash_deposit_max,
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', ar.id, 'name', ar.name, 'province', p.name) order by p.name, ar.name)
        from public.delivery_areas ar join public.delivery_provinces p on p.id = ar.province_id
        where naturecare_private.area_captain(ar.id) is not null), '[]'::jsonb),
      'contact', jsonb_build_object('name', a.name, 'phone', a.phone),
      'last_area_id', (select d.area_id from naturecare_private.invest_deposits d where d.user_id = a.user_id
        and d.channel = 'captain_cash' and naturecare_private.area_captain(d.area_id) is not null order by d.deposit_no desc limit 1)),
    'shamcash', jsonb_build_object('enabled', s.enabled and s.shamcash_enabled and s.shamcash_code is not null and s.shamcash_name is not null,
      'min', s.shamcash_min, 'max', s.shamcash_max),
    'open', (select jsonb_build_object('cash', count(*) filter (where channel = 'captain_cash'),
        'shamcash', count(*) filter (where channel = 'shamcash'))
      from naturecare_private.invest_deposits where user_id = a.user_id
        and status in ('pending','awaiting_transfer','pending_review','needs_info')));
end $$;
revoke all on function public.invest_deposit_options() from public, anon;
grant execute on function public.invest_deposit_options() to authenticated;

-- Sending the request adds no balance. The area's captain is chosen by the server.
create function public.invest_cash_deposit_submit(p_id uuid, p_amount numeric, p_area uuid, p_name text, p_phone text,
  p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(true); s naturecare_private.invest_settings;
  d naturecare_private.invest_deposits; amt numeric; cap uuid; n text := nullif(btrim(coalesce(p_name, '')), '');
  phone text := nullif(btrim(coalesce(p_phone, '')), ''); memo text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_id is null then raise exception 'معرّف الطلب مطلوب'; end if;
  amt := naturecare_private.invest_amount(p_amount);
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  select * into d from naturecare_private.invest_deposits where id = p_id;
  if found then
    if d.user_id <> a.user_id or d.channel <> 'captain_cash'
      or row(d.amount, d.area_id, d.contact_name, d.contact_phone, d.note) is distinct from row(amt, p_area, n, phone, memo) then
      raise exception 'طلب مكرر ببيانات مختلفة';
    end if;
    return naturecare_private.invest_deposit_json(p_id);
  end if;
  select * into s from naturecare_private.invest_settings where id;
  if not s.cash_deposit_enabled then
    raise exception using errcode = 'NC403', message = 'الإيداع النقدي عبر الكابتن متوقف حالياً';
  end if;
  perform naturecare_private.invest_deposit_limits(amt, s.cash_deposit_min, s.cash_deposit_max);
  if n is null or length(n) < 2 or length(n) > 100 or phone is null or phone !~ '^09[0-9]{8}$' or length(coalesce(memo, '')) > 300 then
    raise exception 'راجعي اسم مسلِّم المبلغ ورقم الموبايل والملاحظة';
  end if;
  cap := naturecare_private.area_captain(p_area);
  if cap is null then raise exception 'لا يوجد كابتن متاح لهذه المنطقة حالياً. اختاري منطقة أخرى.'; end if;
  if exists (select 1 from naturecare_private.invest_deposits where user_id = a.user_id and channel = 'captain_cash' and status = 'pending') then
    raise exception 'لديك طلب إيداع نقدي مفتوح. أكمليه أو ألغيه قبل طلب جديد.';
  end if;
  insert into naturecare_private.invest_deposits(id, user_id, role, channel, status, amount, currency, area_id, captain_id,
    contact_name, contact_phone, note)
  values (p_id, a.user_id, a.role, 'captain_cash', 'pending', amt, naturecare_private.currency_label(), p_area, cap, n, phone, memo)
  returning * into d;
  perform naturecare_private.invest_log('investor', 'deposit', p_id, 'created', null, jsonb_build_object('amount', amt));
  perform naturecare_private.invest_log('system', 'deposit', p_id, 'assigned', null, jsonb_build_object('captain_id', cap));
  perform naturecare_private.notify_captain(cap, 'invest_deposit', 'info', 'طلب إيداع محفظة NC-DEP-' || d.deposit_no,
    'استلام ' || naturecare_private.invest_money(amt) || ' من ' || n || '. لا يُضاف الرصيد قبل تأكيدك للاستلام.');
  return naturecare_private.invest_deposit_json(p_id);
end $$;
revoke all on function public.invest_cash_deposit_submit(uuid, numeric, uuid, text, text, text) from public, anon;
grant execute on function public.invest_cash_deposit_submit(uuid, numeric, uuid, text, text, text) to authenticated;

-- A numbered intent with the destination copied into it. Nothing is credited; the user is then sent to Sham Cash.
create function public.invest_shamcash_start(p_id uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(true); s naturecare_private.invest_settings;
  d naturecare_private.invest_deposits; amt numeric;
begin
  if p_id is null then raise exception 'معرّف الطلب مطلوب'; end if;
  amt := naturecare_private.invest_amount(p_amount);
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  select * into d from naturecare_private.invest_deposits where id = p_id;
  if found then
    if d.user_id <> a.user_id or d.channel <> 'shamcash' or d.amount <> amt then raise exception 'طلب مكرر ببيانات مختلفة'; end if;
    return naturecare_private.invest_deposit_json(p_id);
  end if;
  select * into s from naturecare_private.invest_settings where id;
  if not s.shamcash_enabled or s.shamcash_code is null or s.shamcash_name is null then
    raise exception using errcode = 'NC403', message = 'الإيداع عبر شام كاش متوقف حالياً';
  end if;
  perform naturecare_private.invest_deposit_limits(amt, s.shamcash_min, s.shamcash_max);
  if (select count(*) from naturecare_private.invest_deposits where user_id = a.user_id and channel = 'shamcash'
      and status in ('awaiting_transfer','pending_review','needs_info')) >= 3 then
    raise exception 'لديك ثلاثة طلبات شام كاش مفتوحة. أكمليها أو ألغي أحدها أولاً.';
  end if;
  insert into naturecare_private.invest_deposits(id, user_id, role, channel, status, amount, currency, dest_code, dest_name,
    dest_instructions, dest_qr_path)
  values (p_id, a.user_id, a.role, 'shamcash', 'awaiting_transfer', amt, naturecare_private.currency_label(), s.shamcash_code,
    s.shamcash_name, s.shamcash_instructions, s.shamcash_qr_path);
  perform naturecare_private.invest_log('investor', 'deposit', p_id, 'created', null, jsonb_build_object('amount', amt));
  return naturecare_private.invest_deposit_json(p_id);
end $$;
revoke all on function public.invest_shamcash_start(uuid, numeric) from public, anon;
grant execute on function public.invest_shamcash_start(uuid, numeric) to authenticated;

-- The user reports the transfer she made: reference, amount and an optional private proof. Still no balance.
-- A reference inside a waiting request reserves nothing: only a confirmation makes it unique.
create function public.invest_shamcash_submit(p_id uuid, p_revision integer, p_reference text, p_amount numeric,
  p_proof text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); d naturecare_private.invest_deposits;
  amt numeric := naturecare_private.invest_amount(p_amount); ref text := naturecare_private.invest_reference_key(p_reference);
  proof text := nullif(btrim(coalesce(p_proof, '')), '');
begin
  select * into d from naturecare_private.invest_deposits where id = p_id for update;
  if not found or d.user_id <> a.user_id or d.channel <> 'shamcash' then raise exception 'الطلب غير موجود'; end if;
  if d.status = 'pending_review' and d.revision = p_revision + 1
    and row(d.reference, d.declared_amount, d.proof_path) is not distinct from row(ref, amt, proof) then
    return naturecare_private.invest_deposit_json(p_id);
  end if;
  if d.status not in ('awaiting_transfer','needs_info') or d.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّر الطلب. حدّثي الصفحة ثم أعيدي المحاولة.';
  end if;
  if ref is null or length(ref) < 3 or length(ref) > 80 or ref !~ '^[A-Za-z0-9._:/#-]+$' then
    raise exception 'أدخلي رقم عملية التحويل كما يظهر في شام كاش';
  end if;
  if proof is not null and (length(proof) > 400 or proof !~ ('^' || a.user_id || '/' || d.id || '/[^/]+$')) then
    raise exception 'ملف الإثبات غير صالح';
  end if;
  update naturecare_private.invest_deposits set status = 'pending_review', reference = ref, declared_amount = amt,
    proof_path = proof, submitted_at = now(), revision = revision + 1, updated_at = now() where id = p_id;
  perform naturecare_private.invest_log('investor', 'deposit', p_id, 'submitted', null,
    jsonb_build_object('reference', ref, 'amount', amt, 'proof', proof is not null));
  perform public.notify('admin', null, 'invest_deposit', 'info', 'إيداع شام كاش بانتظار التحقق',
    'NC-DEP-' || d.deposit_no || ' · ' || coalesce(a.name, '') || ' · ' || naturecare_private.invest_money(amt), null);
  return naturecare_private.invest_deposit_json(p_id);
end $$;
revoke all on function public.invest_shamcash_submit(uuid, integer, text, numeric, text) from public, anon;
grant execute on function public.invest_shamcash_submit(uuid, integer, text, numeric, text) to authenticated;

-- Cancelling is for requests that moved no money inside the app. A confirmed deposit is never erased by it.
create function public.invest_deposit_cancel(p_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); d naturecare_private.invest_deposits;
  why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into d from naturecare_private.invest_deposits where id = p_id for update;
  if not found or d.user_id <> a.user_id then raise exception 'الطلب غير موجود'; end if;
  if d.status = 'cancelled' then return naturecare_private.invest_deposit_json(p_id); end if;
  if d.status not in ('pending','awaiting_transfer','pending_review','needs_info') then
    raise exception 'لا يمكن إلغاء الطلب في حالته الحالية';
  end if;
  update naturecare_private.invest_deposits set status = 'cancelled', cancel_reason = left(why, 300), revision = revision + 1,
    updated_at = now() where id = p_id;
  perform naturecare_private.invest_log('investor', 'deposit', p_id, 'cancelled', left(why, 300));
  if d.channel = 'captain_cash' then
    perform naturecare_private.notify_captain(d.captain_id, 'invest_deposit', 'info', 'أُلغي طلب إيداع محفظة NC-DEP-' || d.deposit_no,
      'ألغته صاحبة الطلب قبل الاستلام. لا تستلم المبلغ.');
  end if;
  return naturecare_private.invest_deposit_json(p_id);
end $$;
revoke all on function public.invest_deposit_cancel(uuid, text) from public, anon;
grant execute on function public.invest_deposit_cancel(uuid, text) to authenticated;

create function public.invest_deposits(p_state text default 'open', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); off integer := greatest(coalesce(p_offset, 0), 0);
  st text := coalesce(p_state, 'open'); result jsonb;
begin
  if st not in ('open','done') then raise exception 'حالة غير صالحة'; end if;
  with m as (select id, deposit_no, status in ('pending','awaiting_transfer','pending_review','needs_info') is_open
    from naturecare_private.invest_deposits where user_id = a.user_id)
  select jsonb_build_object('counts', jsonb_build_object('open', (select count(*) from m where is_open),
      'done', (select count(*) from m where not is_open)),
    'total', (select count(*) from m where is_open = (st = 'open')), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_deposit_json(x.id) order by x.deposit_no desc)
      from (select * from m where is_open = (st = 'open') order by deposit_no desc offset off limit 20) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_deposits(text, integer) from public, anon;
grant execute on function public.invest_deposits(text, integer) to authenticated;

create function public.invest_deposit(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
begin
  if not exists (select 1 from naturecare_private.invest_deposits where id = p_id and user_id = a.user_id) then
    raise exception 'الطلب غير موجود';
  end if;
  return naturecare_private.invest_deposit_json(p_id);
end $$;
revoke all on function public.invest_deposit(uuid) from public, anon;
grant execute on function public.invest_deposit(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Captain custody learns about wallet deposits
-- ---------------------------------------------------------------------------------------------------------------
alter table naturecare_private.custody_entries add column invest_deposit_id uuid references naturecare_private.invest_deposits(id);
alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check;
alter table naturecare_private.custody_entries add constraint custody_entries_kind_check check (kind in (
  'collection','collection_reversal','collection_adjust','admin_payment','pickup_payout','payment_reversal','wallet_delivery_fee',
  'peer_in','peer_out','peer_reverse_in','peer_reverse_out','invest_deposit','invest_deposit_reversal'));
-- A deposit raises custody once and can be corrected once.
create unique index custody_entries_invest_deposit on naturecare_private.custody_entries(invest_deposit_id, kind)
  where invest_deposit_id is not null;

alter function naturecare_private.custody_title(text) rename to custody_title_before_invest;
create function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case p_kind when 'invest_deposit' then 'استلام إيداع محفظة' when 'invest_deposit_reversal' then 'تصحيح إيداع محفظة'
    else naturecare_private.custody_title_before_invest(p_kind) end
$$;

alter function naturecare_private.custody_row_json(bigint, timestamptz, text, numeric, text, uuid, uuid, uuid, text, text, numeric)
  rename to custody_row_json_before_invest;
create function naturecare_private.custody_row_json(p_seq bigint, p_at timestamptz, p_kind text, p_amount numeric, p_currency text,
  p_order uuid, p_payment uuid, p_withdrawal uuid, p_note text, p_source text, p_after numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.custody_row_json_before_invest(p_seq, p_at, p_kind, p_amount, p_currency, p_order, p_payment,
      p_withdrawal, p_note, p_source, p_after)
    || case when p_kind in ('invest_deposit','invest_deposit_reversal') then coalesce((
        select jsonb_build_object('title', naturecare_private.custody_title(p_kind), 'invest_deposit_id', d.id,
          'deposit_no', d.deposit_no, 'party', d.contact_name)
        from naturecare_private.custody_entries e join naturecare_private.invest_deposits d on d.id = e.invest_deposit_id
        where e.seq = p_seq), '{}'::jsonb) else '{}'::jsonb end
$$;
revoke all on function naturecare_private.custody_row_json(bigint, timestamptz, text, numeric, text, uuid, uuid, uuid, text, text, numeric)
  from public, anon, authenticated;

-- A rebuild of the custody ledger keeps the deposit postings, exactly as it keeps the peer transfers.
alter function naturecare_private.rebuild_custody() rename to rebuild_custody_before_invest;
create function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform naturecare_private.rebuild_custody_before_invest();
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, note, source, invest_deposit_id)
  select d.captain_id, d.confirmed_at, 'invest_deposit', d.confirmed_amount, d.currency,
    'إيداع محفظة NC-DEP-' || d.deposit_no || ' · ' || d.contact_name, 'backfill', d.id
  from naturecare_private.invest_deposits d where d.channel = 'captain_cash' and d.status = 'confirmed'
  union all
  select d.captain_id, d.reversed_at, 'invest_deposit_reversal', -d.confirmed_amount, d.currency,
    'تصحيح إيداع محفظة NC-DEP-' || d.deposit_no, 'backfill', d.id
  from naturecare_private.invest_deposits d where d.channel = 'captain_cash' and d.status = 'confirmed' and d.reversed_at is not null;
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;
revoke all on function naturecare_private.rebuild_custody() from public, anon, authenticated;

-- Net cash a captain holds from wallet deposits. Same visibility rule as captain_peer_cash_net.
create function public.captain_invest_deposits_net(p_captain uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or public.is_admin() or public.my_captain_id() = p_captain then
    (select coalesce(sum(amount), 0) from naturecare_private.custody_entries where captain_id = p_captain and invest_deposit_id is not null)
  else 0 end
$$;
revoke all on function public.captain_invest_deposits_net(uuid) from public, anon;
grant execute on function public.captain_invest_deposits_net(uuid) to authenticated;

-- captain_balances: one new last column, and the balance includes it.
do $$
declare v text := pg_get_viewdef('public.captain_balances'::regclass, true); n text;
begin
  n := replace(v, '+ captain_peer_cash_net(id) AS balance', '+ captain_peer_cash_net(id) + captain_invest_deposits_net(id) AS balance');
  if n = v then raise exception 'captain_balances: balance expression not found'; end if;
  v := n;
  n := regexp_replace(v, '\s+FROM captains c;\s*$', E',\n    captain_invest_deposits_net(id) AS invest_deposits_total\n   FROM captains c');
  if n = v then raise exception 'captain_balances: FROM clause not found'; end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || n;
end $$;

alter function public.captain_account_overview(date, date) rename to captain_account_overview_before_invest;
alter function public.captain_account_overview_before_invest(date, date) set schema naturecare_private;
revoke all on function naturecare_private.captain_account_overview_before_invest(date, date) from public, anon, authenticated;
create function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := naturecare_private.captain_account_overview_before_invest(p_from, p_to); me uuid := public.my_captain_id();
begin
  return result || jsonb_build_object('invest_deposits', (select jsonb_build_object('count', count(*) filter (where kind = 'invest_deposit'),
      'total', coalesce(sum(amount), 0))
    from naturecare_private.custody_entries where captain_id = me and invest_deposit_id is not null
      and at >= naturecare_private.day_start((result ->> 'from')::date)
      and at < naturecare_private.day_start((result ->> 'to')::date + 1)));
end $$;
revoke all on function public.captain_account_overview(date, date) from public, anon;
grant execute on function public.captain_account_overview(date, date) to authenticated;

alter function naturecare_private.round_summary(uuid, timestamptz, timestamptz) rename to round_summary_before_invest;
create function naturecare_private.round_summary(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_set(r, '{money,invest_deposits}', to_jsonb(coalesce((select sum(amount) from naturecare_private.custody_entries
    where captain_id = p_captain and invest_deposit_id is not null and at >= p_from and at < p_to), 0)))
  from (select naturecare_private.round_summary_before_invest(p_captain, p_from, p_to) r) x
$$;
revoke all on function naturecare_private.round_summary(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Deposits: the captain's calls. Confirming here means "I took this cash for a wallet deposit" — it is not the
-- delivery of a cash-out request, and the captain decides nothing about Sham Cash.
-- ---------------------------------------------------------------------------------------------------------------
create function naturecare_private.invest_captain_row(d naturecare_private.invest_deposits) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'deposit_no', d.deposit_no, 'reference', 'NC-DEP-' || d.deposit_no, 'status', d.status,
    'status_label', case d.status when 'pending' then 'بانتظار الاستلام' when 'confirmed' then 'تم الاستلام'
      when 'declined' then 'تعذّر الاستلام' else 'أُلغي الطلب' end,
    'amount', d.amount, 'currency', d.currency, 'revision', d.revision, 'created_at', d.created_at, 'name', d.contact_name,
    'phone', d.contact_phone, 'area', (select name from public.delivery_areas where id = d.area_id), 'note', d.note,
    'received', d.confirmed_amount, 'difference_reason', d.difference_reason, 'custody_before', d.custody_before,
    'custody_after', d.custody_after, 'confirmed_at', d.confirmed_at, 'decline_reason', d.decline_reason,
    'reversed', d.reversed_at is not null)
$$;
revoke all on function naturecare_private.invest_captain_row(naturecare_private.invest_deposits) from public, anon, authenticated;

create function naturecare_private.invest_captain_receipt(d naturecare_private.invest_deposits) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'deposit_no', d.deposit_no, 'reference', 'NC-DEP-' || d.deposit_no, 'name', d.contact_name,
    'requested', d.amount, 'received', d.confirmed_amount, 'difference', d.confirmed_amount - d.amount,
    'difference_reason', d.difference_reason, 'currency', d.currency, 'custody_before', d.custody_before,
    'custody_after', d.custody_after, 'confirmed_at', d.confirmed_at)
$$;

create function public.captain_invest_deposits(p_state text default 'open', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); off integer := greatest(coalesce(p_offset, 0), 0); st text := coalesce(p_state, 'open');
  result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if st not in ('open','done') then raise exception 'حالة غير صالحة'; end if;
  with m as (select d from naturecare_private.invest_deposits d where d.captain_id = me and d.channel = 'captain_cash')
  select jsonb_build_object('custody', naturecare_private.custody_balance(me), 'currency', naturecare_private.currency_label(),
    'counts', jsonb_build_object('open', (select count(*) from m where (m.d).status = 'pending'),
      'done', (select count(*) from m where (m.d).status <> 'pending')),
    'total', (select count(*) from m where ((m.d).status = 'pending') = (st = 'open')), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_captain_row(x.d) order by x.k desc)
      from (select m.d, case when st = 'open' then (m.d).created_at else (m.d).updated_at end k from m
        where ((m.d).status = 'pending') = (st = 'open') order by 2 desc offset off limit 30) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.captain_invest_deposits(text, integer) from public, anon;
grant execute on function public.captain_invest_deposits(text, integer) to authenticated;

-- The wallet gets what was actually received, and custody rises by the same amount, in one transaction, once.
create function public.captain_confirm_invest_deposit(p_id uuid, p_revision integer, p_received numeric, p_reason text default null)
  returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); d naturecare_private.invest_deposits; got numeric; before numeric; eid uuid;
  why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into d from naturecare_private.invest_deposits where id = p_id and channel = 'captain_cash' for update;
  if not found or d.captain_id is distinct from me then raise exception 'طلب الإيداع غير موجود'; end if;
  if d.status = 'confirmed' then return naturecare_private.invest_captain_receipt(d); end if;
  if d.status <> 'pending' or d.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّر طلب الإيداع. حدّث القائمة.';
  end if;
  got := naturecare_private.invest_amount(p_received);
  -- Less than requested is recorded as received, with a reason. More is never credited here: one mistyped figure would
  -- create money the investor can move out before anyone notices; extra cash goes through a new request.
  if got > d.amount then raise exception 'المبلغ المستلم أكبر من المطلوب في الطلب. الزيادة تحتاج طلب إيداع جديداً.'; end if;
  if got <> d.amount and why is null then raise exception 'اكتب سبب اختلاف المبلغ المستلم عن المطلوب'; end if;
  if length(coalesce(why, '')) > 300 then raise exception 'سبب الاختلاف أطول من المسموح'; end if;
  eid := naturecare_private.invest_add(d.user_id, 'cash_deposit', got, 'deposit', d.id,
    'إيداع نقدي عبر الكابتن NC-DEP-' || d.deposit_no, 'invdep:' || d.id);
  if eid is null then raise exception 'سُجّل هذا الإيداع من قبل'; end if;
  perform pg_advisory_xact_lock(61383, hashtext(me::text));
  before := naturecare_private.custody_balance(me);
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, note, invest_deposit_id)
  values (me, clock_timestamp(), 'invest_deposit', got, d.currency, 'إيداع محفظة NC-DEP-' || d.deposit_no || ' · ' || d.contact_name, d.id);
  update naturecare_private.invest_deposits set status = 'confirmed', confirmed_amount = got, entry_id = eid, confirmed_at = now(),
    difference_reason = case when got <> d.amount then why end, custody_before = before, custody_after = before + got,
    revision = revision + 1, updated_at = now() where id = d.id returning * into d;
  perform naturecare_private.invest_log('captain', 'deposit', d.id, 'confirmed', d.difference_reason,
    jsonb_build_object('requested', d.amount, 'received', got, 'captain_id', me));
  perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'تم استلام إيداعك',
    'أضيف ' || naturecare_private.invest_money(got) || ' إلى محفظة استثماراتك. المرجع NC-DEP-' || d.deposit_no || '.');
  return naturecare_private.invest_captain_receipt(d);
end $$;
revoke all on function public.captain_confirm_invest_deposit(uuid, integer, numeric, text) from public, anon;
grant execute on function public.captain_confirm_invest_deposit(uuid, integer, numeric, text) to authenticated;

create function public.captain_decline_invest_deposit(p_id uuid, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); d naturecare_private.invest_deposits; why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into d from naturecare_private.invest_deposits where id = p_id and channel = 'captain_cash' for update;
  if not found or d.captain_id is distinct from me then raise exception 'طلب الإيداع غير موجود'; end if;
  if d.status = 'declined' then return naturecare_private.invest_captain_row(d); end if;
  if d.status <> 'pending' or d.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّر طلب الإيداع. حدّث القائمة.';
  end if;
  if why is null or length(why) > 300 then raise exception 'اكتب سبب تعذّر الاستلام'; end if;
  update naturecare_private.invest_deposits set status = 'declined', decline_reason = why, revision = revision + 1,
    updated_at = now() where id = d.id returning * into d;
  perform naturecare_private.invest_log('captain', 'deposit', d.id, 'declined', why, jsonb_build_object('captain_id', me));
  perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'تعذّر استلام إيداعك',
    'لم يُضف أي رصيد للطلب NC-DEP-' || d.deposit_no || '. السبب: ' || why);
  return naturecare_private.invest_captain_row(d);
end $$;
revoke all on function public.captain_decline_invest_deposit(uuid, integer, text) from public, anon;
grant execute on function public.captain_decline_invest_deposit(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Administration: deposits
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_admin_deposits(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); ch text := nullif(f ->> 'channel', ''); st text := nullif(f ->> 'status', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with m as (select d.id, d.deposit_no from naturecare_private.invest_deposits d
      left join naturecare_private.staff_accounts s on s.user_id = d.user_id
    where (ch is null or d.channel = ch)
      and (st is null or d.status = st
        or (st in ('open','done') and (d.status in ('pending','awaiting_transfer','pending_review','needs_info')) = (st = 'open')))
      and (q = '' or d.deposit_no::text = ltrim(q, '#') or lower('NC-DEP-' || d.deposit_no) = q
        or strpos(lower(coalesce(s.name, '')), q) > 0 or strpos(coalesce(s.phone, ''), q) > 0
        or strpos(lower(coalesce(d.contact_name, '')), q) > 0 or strpos(coalesce(d.contact_phone, ''), q) > 0
        or strpos(lower(coalesce(d.reference, '')), q) > 0 or strpos(lower(coalesce(d.verified_reference, '')), q) > 0))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_deposit_json(x.id, true) order by x.deposit_no desc)
      from (select * from m order by deposit_no desc offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_deposits(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_deposits(jsonb, integer) to authenticated;

create function naturecare_private.invest_admin_deposit_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.invest_deposit_json(d.id, true) || jsonb_build_object(
    'proof', case when d.proof_path is not null then jsonb_build_object('bucket', 'invest-deposit-proofs', 'path', d.proof_path) end,
    'duplicate_rows', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'reference', 'NC-DEP-' || o.deposit_no,
        'user_name', s.name, 'status', o.status, 'amount', coalesce(o.confirmed_amount, o.declared_amount, o.amount)) order by o.deposit_no)
      from naturecare_private.invest_deposits o left join naturecare_private.staff_accounts s on s.user_id = o.user_id
      where o.channel = 'shamcash' and d.channel = 'shamcash' and o.id <> d.id
        and naturecare_private.invest_match_key(o.dest_code) = naturecare_private.invest_match_key(d.dest_code)
        and (naturecare_private.invest_match_key(o.reference) in (naturecare_private.invest_match_key(d.reference), naturecare_private.invest_match_key(d.verified_reference))
          or naturecare_private.invest_match_key(o.verified_reference) in (naturecare_private.invest_match_key(d.reference), naturecare_private.invest_match_key(d.verified_reference)))), '[]'::jsonb))
  from naturecare_private.invest_deposits d where d.id = p_id
$$;
revoke all on function naturecare_private.invest_admin_deposit_json(uuid) from public, anon, authenticated;

create function public.invest_admin_deposit(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  result := naturecare_private.invest_admin_deposit_json(p_id);
  if result is null then raise exception 'الطلب غير موجود'; end if;
  return result;
end $$;
revoke all on function public.invest_admin_deposit(uuid) from public, anon;
grant execute on function public.invest_admin_deposit(uuid) to authenticated;

-- Sham Cash review. Confirming writes the status, the wallet entry and the notice together, once. The unique index
-- on (destination, verified reference) is what stops one external transfer from being approved twice.
create function public.invest_admin_shamcash_decide(p_id uuid, p_request uuid, p_revision integer, p_action text,
  p_amount numeric default null, p_reference text default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d naturecare_private.invest_deposits; seen jsonb; memo text := nullif(btrim(coalesce(p_note, '')), '');
  ref text := naturecare_private.invest_reference_key(p_reference); amt numeric; eid uuid; me uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_action is null or p_action not in ('confirm','need_info','reject') then raise exception 'إجراء غير صالح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'shamcash:' || p_action,
    jsonb_build_array(p_id, p_revision, p_amount, ref, memo)::text);
  if seen is not null then return seen; end if;
  select * into d from naturecare_private.invest_deposits where id = p_id and channel = 'shamcash' for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if d.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّر الطلب منذ فتحه. راجعه ثم أعد المحاولة.';
  end if;
  if length(coalesce(memo, '')) > 600 then raise exception 'النص أطول من المسموح'; end if;
  if p_action = 'confirm' then
    if d.status <> 'pending_review' then raise exception 'يُعتمد الطلب وهو بانتظار التحقق فقط'; end if;
    amt := naturecare_private.invest_amount(p_amount);
    if ref is null or length(ref) > 80 or ref !~ '^[A-Za-z0-9._:/#-]+$' or length(naturecare_private.invest_match_key(ref)) < 3 then
      raise exception 'أدخل رقم عملية التحويل الذي تحققت منه بأحرف وأرقام إنجليزية';
    end if;
    if exists (select 1 from naturecare_private.invest_deposits o where o.channel = 'shamcash' and o.status = 'confirmed'
        and o.reversed_at is null and o.id <> d.id
        and naturecare_private.invest_match_key(o.dest_code) = naturecare_private.invest_match_key(d.dest_code)
        and naturecare_private.invest_match_key(o.verified_reference) = naturecare_private.invest_match_key(ref)) then
      raise exception 'هذا التحويل معتمد في طلب آخر. لا يُعتمد التحويل الخارجي نفسه مرتين.';
    end if;
    eid := naturecare_private.invest_add(d.user_id, 'shamcash_deposit', amt, 'deposit', d.id, 'إيداع شام كاش NC-DEP-' || d.deposit_no,
      'invdep:' || d.id);
    if eid is null then raise exception 'سُجّل هذا الإيداع من قبل'; end if;
    begin
      update naturecare_private.invest_deposits set status = 'confirmed', confirmed_amount = amt, verified_reference = ref,
        entry_id = eid, confirmed_at = now(), reviewed_at = now(), reviewed_by = me, revision = revision + 1, updated_at = now()
      where id = d.id;
    exception when unique_violation then
      raise exception 'هذا التحويل معتمد في طلب آخر. لا يُعتمد التحويل الخارجي نفسه مرتين.';
    end;
    perform naturecare_private.invest_log('admin', 'deposit', d.id, 'confirmed', memo,
      jsonb_build_object('amount', amt, 'reference', ref, 'declared_amount', d.declared_amount));
    perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'تم اعتماد إيداعك',
      'أضيف ' || naturecare_private.invest_money(amt) || ' إلى محفظة استثماراتك. المرجع NC-DEP-' || d.deposit_no || '.');
  elsif p_action = 'need_info' then
    if d.status <> 'pending_review' then raise exception 'يُطلب التوضيح لطلب بانتظار التحقق فقط'; end if;
    if memo is null then raise exception 'اكتب التوضيح المطلوب'; end if;
    update naturecare_private.invest_deposits set status = 'needs_info', info_request = memo, reviewed_at = now(), reviewed_by = me,
      revision = revision + 1, updated_at = now() where id = d.id;
    perform naturecare_private.invest_log('admin', 'deposit', d.id, 'needs_info', memo);
    perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'مطلوب توضيح لإيداعك',
      'الطلب NC-DEP-' || d.deposit_no || ': ' || memo);
  else
    if d.status not in ('awaiting_transfer','pending_review','needs_info') then raise exception 'لا يمكن رفض الطلب في حالته الحالية'; end if;
    if memo is null then raise exception 'اكتب سبب الرفض'; end if;
    update naturecare_private.invest_deposits set status = 'rejected', reject_reason = memo, reviewed_at = now(), reviewed_by = me,
      revision = revision + 1, updated_at = now() where id = d.id;
    perform naturecare_private.invest_log('admin', 'deposit', d.id, 'rejected', memo);
    perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'رُفض طلب إيداعك',
      'لم يُضف أي رصيد للطلب NC-DEP-' || d.deposit_no || '. السبب: ' || memo);
  end if;
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_admin_deposit_json(p_id));
end $$;
revoke all on function public.invest_admin_shamcash_decide(uuid, uuid, integer, text, numeric, text, text) from public, anon;
grant execute on function public.invest_admin_shamcash_decide(uuid, uuid, integer, text, numeric, text, text) to authenticated;

-- Cash requests: move to another captain, cancel before the cash was taken, or correct a confirmed one. A correction
-- is one wallet entry and one custody entry; it is refused when the wallet no longer holds the amount (no debt).
create function public.invest_admin_cash_deposit(p_id uuid, p_request uuid, p_revision integer, p_action text,
  p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d naturecare_private.invest_deposits; seen jsonb; pl jsonb := coalesce(p_payload, '{}'::jsonb);
  why text := nullif(btrim(coalesce(pl ->> 'reason', '')), ''); cap uuid; eid uuid;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_action is null or p_action not in ('assign','cancel','reverse') then raise exception 'إجراء غير صالح'; end if;
  seen := naturecare_private.invest_request_seen(p_request, 'cash:' || p_action, jsonb_build_array(p_id, p_revision, pl)::text);
  if seen is not null then return seen; end if;
  -- Assigning and cancelling belong to cash requests; correcting a credited deposit serves both channels.
  select * into d from naturecare_private.invest_deposits where id = p_id and (channel = 'captain_cash' or p_action = 'reverse') for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if d.revision is distinct from p_revision then
    raise exception using errcode = 'NC409', message = 'تغيّر الطلب منذ فتحه. راجعه ثم أعد المحاولة.';
  end if;
  if length(coalesce(why, '')) > 300 then raise exception 'السبب أطول من المسموح'; end if;
  if p_action = 'assign' then
    if d.status <> 'pending' then raise exception 'يُسند الطلب قبل استلامه فقط'; end if;
    if coalesce(pl ->> 'captain_id', '') !~ '^[0-9a-fA-F-]{36}$' then raise exception 'اختر كابتناً فعالاً'; end if;
    select id into cap from public.captains where id = (pl ->> 'captain_id')::uuid and active;
    if cap is null then raise exception 'اختر كابتناً فعالاً'; end if;
    if cap is distinct from d.captain_id then
      update naturecare_private.invest_deposits set captain_id = cap, revision = revision + 1, updated_at = now() where id = d.id;
      perform naturecare_private.invest_log('admin', 'deposit', d.id, 'assigned', why, jsonb_build_object('captain_id', cap, 'from', d.captain_id));
      perform naturecare_private.notify_captain(d.captain_id, 'invest_deposit', 'info', 'نُقل طلب إيداع محفظة NC-DEP-' || d.deposit_no,
        'أسندته الإدارة إلى كابتن آخر. لا تستلم المبلغ.');
      perform naturecare_private.notify_captain(cap, 'invest_deposit', 'info', 'طلب إيداع محفظة NC-DEP-' || d.deposit_no,
        'استلام ' || naturecare_private.invest_money(d.amount) || ' من ' || d.contact_name || '. لا يُضاف الرصيد قبل تأكيدك للاستلام.');
    end if;
  elsif p_action = 'cancel' then
    if d.status <> 'pending' then raise exception 'يُلغى الطلب قبل استلام المبلغ فقط'; end if;
    if why is null then raise exception 'اكتب سبب الإلغاء'; end if;
    update naturecare_private.invest_deposits set status = 'cancelled', cancel_reason = why, revision = revision + 1, updated_at = now()
    where id = d.id;
    perform naturecare_private.invest_log('admin', 'deposit', d.id, 'cancelled', why);
    perform naturecare_private.notify_captain(d.captain_id, 'invest_deposit', 'info', 'أُلغي طلب إيداع محفظة NC-DEP-' || d.deposit_no,
      'ألغته الإدارة. لا تستلم المبلغ.');
    perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'أُلغي طلب إيداعك',
      'الطلب NC-DEP-' || d.deposit_no || '. السبب: ' || why);
  else
    if d.status <> 'confirmed' or d.reversed_at is not null then raise exception 'يُصحَّح إيداع مستلم لم يُصحَّح من قبل'; end if;
    if why is null then raise exception 'اكتب سبب التصحيح'; end if;
    perform pg_advisory_xact_lock(61372, hashtext(d.user_id::text));
    if naturecare_private.invest_balance(d.user_id) < d.confirmed_amount then
      raise exception 'المتاح في محفظة صاحبة الإيداع أقل من مبلغه. لا يُصحَّح الإيداع بما ينشئ ديناً.';
    end if;
    eid := naturecare_private.invest_add(d.user_id, 'deposit_reversal', -d.confirmed_amount, 'deposit', d.id,
      'تصحيح إيداع NC-DEP-' || d.deposit_no, 'invdep-rev:' || d.id);
    if eid is null then raise exception 'صُحّح هذا الإيداع من قبل'; end if;
    if d.channel = 'captain_cash' then
      perform pg_advisory_xact_lock(61383, hashtext(d.captain_id::text));
      insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, note, invest_deposit_id)
      values (d.captain_id, clock_timestamp(), 'invest_deposit_reversal', -d.confirmed_amount, d.currency,
        'تصحيح إيداع محفظة NC-DEP-' || d.deposit_no, d.id);
    end if;
    update naturecare_private.invest_deposits set reversed_at = now(), reverse_reason = why, reversal_entry_id = eid,
      revision = revision + 1, updated_at = now() where id = d.id;
    perform naturecare_private.invest_log('admin', 'deposit', d.id, 'reversed', why, jsonb_build_object('amount', d.confirmed_amount));
    if d.channel = 'captain_cash' then
      perform naturecare_private.notify_captain(d.captain_id, 'invest_deposit', 'warning', 'صُحّح إيداع محفظة NC-DEP-' || d.deposit_no,
        'خُصم ' || naturecare_private.invest_money(d.confirmed_amount) || ' من عهدتك بقرار الإدارة. السبب: ' || why);
    end if;
    perform naturecare_private.invest_notify(d.user_id, 'invdep' || d.deposit_no, 'صُحّح إيداعك',
      'خُصم ' || naturecare_private.invest_money(d.confirmed_amount) || ' من محفظة استثماراتك للطلب NC-DEP-' || d.deposit_no || '. السبب: ' || why);
  end if;
  return naturecare_private.invest_request_done(p_request, naturecare_private.invest_admin_deposit_json(p_id));
end $$;
revoke all on function public.invest_admin_cash_deposit(uuid, uuid, integer, text, jsonb) from public, anon;
grant execute on function public.invest_admin_cash_deposit(uuid, uuid, integer, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Administration: wallets, statement, correction, transfers
-- ---------------------------------------------------------------------------------------------------------------
create function public.invest_admin_wallets(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_filters ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with u as (select user_id from naturecare_private.invest_entries union select user_id from naturecare_private.invest_deposits),
  m as (select u.user_id, s.name, s.phone, s.role from u left join naturecare_private.staff_accounts s on s.user_id = u.user_id
    where q = '' or strpos(lower(coalesce(s.name, '')), q) > 0 or strpos(coalesce(s.phone, ''), q) > 0)
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'user_name', x.name, 'user_phone', x.phone,
        'user_role', x.role, 'wallet', naturecare_private.invest_wallet_json(x.user_id),
        'positions_active', (naturecare_private.invest_position_figures(x.user_id) ->> 'active')::integer,
        'last_entry_at', (select max(created_at) from naturecare_private.invest_entries e where e.user_id = x.user_id))
        order by x.name, x.user_id)
      from (select * from m order by name, user_id offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_wallets(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_wallets(jsonb, integer) to authenticated;

create function public.invest_admin_statement(p_user uuid, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.staff_accounts;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select * into s from naturecare_private.staff_accounts where user_id = p_user;
  if not found then raise exception 'الحساب غير موجود'; end if;
  return jsonb_build_object('user', jsonb_build_object('id', s.user_id, 'name', s.name, 'phone', s.phone, 'role', s.role),
      'wallet', naturecare_private.invest_wallet_json(p_user))
    || naturecare_private.invest_statement_json(p_user, '{}'::jsonb, p_offset, 50);
end $$;
revoke all on function public.invest_admin_statement(uuid, integer) from public, anon;
grant execute on function public.invest_admin_statement(uuid, integer) to authenticated;

-- A signed correction with a reason. It can never push a wallet below zero.
create function public.invest_admin_adjust(p_id uuid, p_user uuid, p_amount numeric, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e naturecare_private.invest_entries; why text := nullif(btrim(coalesce(p_reason, '')), ''); eid uuid;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_id is null or p_user is null then raise exception 'بيانات التصحيح ناقصة'; end if;
  if p_amount is null or p_amount = 0 or p_amount <> round(p_amount, 2) or abs(p_amount) > 9999999999.99 then
    raise exception 'المبلغ غير صالح';
  end if;
  if why is null or length(why) > 300 then raise exception 'اكتب سبب التصحيح'; end if;
  eid := naturecare_private.invest_add(p_user, 'admin_adjust', p_amount, 'adjust', p_id, why, 'invadj:' || p_id);
  select * into e from naturecare_private.invest_entries where dedupe_key = 'invadj:' || p_id;
  if eid is null then
    if e.user_id <> p_user or e.amount <> p_amount then raise exception 'طلب مكرر ببيانات مختلفة'; end if;
    return naturecare_private.invest_entry_json(e);
  end if;
  perform naturecare_private.invest_log('admin', 'adjust', p_id, case when p_amount > 0 then 'credited' else 'debited' end, why,
    jsonb_build_object('user_id', p_user, 'amount', p_amount));
  perform naturecare_private.invest_notify(p_user, 'invadj', 'تصحيح على محفظة استثماراتك',
    case when p_amount > 0 then 'أضيف ' else 'خُصم ' end || naturecare_private.invest_money(abs(p_amount)) || '. السبب: ' || why);
  return naturecare_private.invest_entry_json(e);
end $$;
revoke all on function public.invest_admin_adjust(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.invest_admin_adjust(uuid, uuid, numeric, text) to authenticated;

create function public.invest_admin_transfers(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); dir text := nullif(f ->> 'direction', '');
  q text := lower(btrim(coalesce(f ->> 'q', ''))); off integer := greatest(coalesce(p_offset, 0), 0); result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if dir is not null and dir not in ('to_invest','to_wallet') then raise exception 'اتجاه غير صالح'; end if;
  with m as (select t, s.name, s.phone from naturecare_private.invest_transfers t
      left join naturecare_private.staff_accounts s on s.user_id = t.user_id
    where (dir is null or t.direction = dir)
      and (q = '' or t.transfer_no::text = ltrim(q, '#') or lower('NC-TRF-' || t.transfer_no) = q
        or strpos(lower(coalesce(s.name, '')), q) > 0 or strpos(coalesce(s.phone, ''), q) > 0))
  select jsonb_build_object('currency', naturecare_private.currency_label(), 'total', (select count(*) from m), 'offset', off,
    'rows', coalesce((select jsonb_agg(naturecare_private.invest_transfer_json(x.t)
        || jsonb_build_object('user_id', (x.t).user_id, 'user_name', x.name, 'user_phone', x.phone) order by (x.t).transfer_no desc)
      from (select * from m order by (m.t).transfer_no desc offset off limit 50) x), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.invest_admin_transfers(jsonb, integer) from public, anon;
grant execute on function public.invest_admin_transfers(jsonb, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Private files: transfer proofs (one folder per person and request) and the channel's QR image
-- ---------------------------------------------------------------------------------------------------------------
-- Paths: "<auth user id>/<deposit id>/<file>" for a proof, "channel/<file>" for the Sham Cash QR.
-- A proof is written by its owner while her request still waits for it, and read by her and by administrators.
-- The QR is written by administrators and read by any sales account. Captains reach nothing here.
create function public.invest_proof_storage_access(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare parts text[] := string_to_array(coalesce(p_name, ''), '/'); me uuid := public.current_business_auth_id();
begin
  if me is null or array_length(parts, 1) is null then return false; end if;
  if parts[1] = 'channel' then
    if array_length(parts, 1) <> 2 or parts[2] = '' then return false; end if;
    if p_write then return public.is_admin(); end if;
    return public.is_admin() or exists (select 1 from naturecare_private.staff_accounts
      where user_id = me and role in ('marketer','supervisor','manager','deputy'));
  end if;
  if array_length(parts, 1) <> 3 or parts[3] = '' then return false; end if;
  if not p_write and public.is_admin() then return true; end if;
  return parts[1] = me::text and exists (select 1 from naturecare_private.invest_deposits d
    where d.id::text = parts[2] and d.user_id = me and d.channel = 'shamcash'
      and (not p_write or d.status in ('awaiting_transfer','needs_info')));
end $$;
revoke all on function public.invest_proof_storage_access(text, boolean) from public, anon;
grant execute on function public.invest_proof_storage_access(text, boolean) to authenticated;

do $$begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    execute $q$insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
      values('invest-deposit-proofs', 'invest-deposit-proofs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
      on conflict(id) do update set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types$q$;
    execute $q$create policy nc_invest_proof_read on storage.objects for select to authenticated
      using(bucket_id = 'invest-deposit-proofs' and public.invest_proof_storage_access(name, false))$q$;
    execute $q$create policy nc_invest_proof_insert on storage.objects for insert to authenticated
      with check(bucket_id = 'invest-deposit-proofs' and public.invest_proof_storage_access(name, true))$q$;
    execute $q$create policy nc_invest_proof_read_guard on storage.objects as restrictive for select to authenticated
      using(bucket_id <> 'invest-deposit-proofs' or public.invest_proof_storage_access(name, false))$q$;
    execute $q$create policy nc_invest_proof_insert_guard on storage.objects as restrictive for insert to authenticated
      with check(bucket_id <> 'invest-deposit-proofs' or public.invest_proof_storage_access(name, true))$q$;
    execute $q$create policy nc_invest_proof_update_guard on storage.objects as restrictive for update to authenticated
      using(bucket_id <> 'invest-deposit-proofs') with check(bucket_id <> 'invest-deposit-proofs')$q$;
    execute $q$create policy nc_invest_proof_delete_guard on storage.objects as restrictive for delete to authenticated
      using(bucket_id <> 'invest-deposit-proofs')$q$;
    execute $q$create policy nc_invest_proof_anon_guard on storage.objects as restrictive for all to anon
      using(bucket_id <> 'invest-deposit-proofs') with check(bucket_id <> 'invest-deposit-proofs')$q$;
  end if;
end $$;

-- Private helpers are reached only through the public functions above: no role executes them directly, including
-- the ones this file redefined (a redefinition returns to the default grant).
do $$declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_catalog.pg_proc p
    where p.pronamespace = 'naturecare_private'::regnamespace
      and (p.proname like 'invest\_%' or p.proname in ('custody_title','custody_row_json','rebuild_custody','round_summary',
        'statement_json','statement_json_before_invest','captain_account_overview_before_invest'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
