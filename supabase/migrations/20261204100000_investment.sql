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
  if not (select enabled from naturecare_private.invest_settings where id) then
    raise exception using errcode = 'NC403', message = 'قسم الاستثمار غير مفعّل حالياً';
  end if;
  if p_new and naturecare_private.invest_role(a.user_id) is null then
    raise exception using errcode = 'NC403', message = 'الاستثمار متاح للمسوّقات والمشرفات المفعّلات فقط';
  end if;
  return a;
end $$;
revoke all on function naturecare_private.invest_actor(boolean) from public, anon, authenticated;

create function naturecare_private.invest_wallet_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('available', b, 'held', 0, 'active_principal', 0, 'recovered_principal', 0, 'realized_profit', 0,
    'withdrawable', b, 'pending_deposits', 0, 'pending_deposit_count', 0)
  from (select naturecare_private.invest_balance(p_user) b) x
$$;
revoke all on function naturecare_private.invest_wallet_json(uuid) from public, anon, authenticated;

create function public.invest_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); s naturecare_private.invest_settings; a naturecare_private.staff_accounts;
  r text; base jsonb;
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
  if not s.enabled then return base; end if;
  return base || jsonb_build_object(
    'features', jsonb_build_object('selected', s.selected_enabled, 'collective', s.collective_enabled, 'baskets', s.baskets_enabled,
      'transfers', s.transfers_enabled, 'cash_deposit', s.cash_deposit_enabled,
      'shamcash', s.shamcash_enabled and s.shamcash_code is not null and s.shamcash_name is not null),
    'wallet', naturecare_private.invest_wallet_json(me),
    'financial', jsonb_build_object('available', naturecare_private.ledger_balance(me)),
    'positions', jsonb_build_object('active', 0, 'completed', 0, 'pieces_waiting', 0, 'pieces_reserved', 0,
      'pieces_awaiting_settlement', 0, 'pieces_settled', 0),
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
declare s naturecare_private.invest_settings; n naturecare_private.invest_settings;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_settings is null then return naturecare_private.invest_settings_json(); end if;
  select * into s from naturecare_private.invest_settings where id for update;
  if (p_settings ->> 'revision') is null or (p_settings ->> 'revision')::integer <> s.revision then
    raise exception using errcode = 'NC409', message = 'تغيّرت إعدادات الاستثمار. راجعها ثم أعد الحفظ.';
  end if;
  n := jsonb_populate_record(s, p_settings - 'revision');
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
    jsonb_build_object('before', to_jsonb(s) - 'id', 'changed', p_settings - 'revision'));
  perform naturecare_private.invest_job_sync();
  return naturecare_private.invest_settings_json();
end $$;
revoke all on function public.invest_admin_settings(jsonb) from public, anon;
grant execute on function public.invest_admin_settings(jsonb) to authenticated;

notify pgrst, 'reload schema';
