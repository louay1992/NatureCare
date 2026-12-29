-- An identical request from a second entry point can resolve to an existing operation.
-- Persist the second key in the same transaction: retrying it must still find that
-- operation after payment, cancellation or expiry. Only the submitting account can
-- use that key. All reads still go through the original actor/role checks.
create table naturecare_private.tsa_request_aliases (
  request_id uuid primary key,
  actor uuid not null,
  intent_id uuid not null references naturecare_private.tsa_intents(id),
  check (request_id <> intent_id)
);
create index tsa_request_alias_target on naturecare_private.tsa_request_aliases(intent_id);
alter table naturecare_private.tsa_request_aliases enable row level security;

-- Courier deposits have editable fields. Pin each creation (revision 0) and
-- accepted edit to its normalized input without copying contact information.
create table naturecare_private.financial_cash_attempts (
  request_id uuid not null,
  revision integer not null check (revision >= 0),
  deposit_id uuid not null references naturecare_private.invest_deposits(id),
  input_key bytea not null,
  primary key(request_id,revision),
  check (revision = 0 or request_id = deposit_id)
);
create index financial_cash_attempt_target on naturecare_private.financial_cash_attempts(deposit_id);
alter table naturecare_private.financial_cash_attempts enable row level security;
revoke all on naturecare_private.tsa_request_aliases,naturecare_private.financial_cash_attempts
  from public,anon,authenticated,service_role;

-- Patch only the replay branches. A changed definition must be reviewed instead
-- of replacing newer accounting, wallet, or notification code. No historical
-- alias can be inferred safely from a deposit's current fields.
do $patch$
declare fn regprocedure; old text; replacement text; src text;
begin
 for fn,old,replacement in select * from (values
   ('public.tsa_payment(text,jsonb)'::regprocedure,
    $old$items jsonb;$old$,
    $new$items jsonb; prior naturecare_private.tsa_request_aliases;$new$),
   ('public.tsa_payment(text,jsonb)'::regprocedure,
    $old$ if p_action='get' then$old$,
    $new$ if p_action='get' and key_id is null and sale is not null then
  perform pg_advisory_xact_lock_shared(hashtextextended('tsa:'||sale::text,0));
 end if;
 if p_action in ('get','create') and key_id is not null then
  if p_action='create' then
   perform pg_advisory_xact_lock(hashtextextended('tsa:key:'||key_id::text,0));
  else
   perform pg_advisory_xact_lock_shared(hashtextextended('tsa:key:'||key_id::text,0));
  end if;
  select * into prior from naturecare_private.tsa_request_aliases where request_id=key_id;
  if found then
   if prior.actor<>me then
    if p_action='get' then return null; end if;
    raise exception 'راجع الطلب السابق قبل إنشاء دفعة جديدة';
   end if;
   key_id:=prior.intent_id;
  end if;
 end if;
 if p_action='get' then$new$),
   ('public.tsa_payment(text,jsonb)'::regprocedure,
    $old$  if not found then return null; end if;
  return naturecare_private.tsa_view(i);$old$,
    $new$  if not found then return null; end if;
  if prior.request_id is not null then
   return naturecare_private.tsa_view(i)||jsonb_build_object('request_id',prior.request_id);
  end if;
  return naturecare_private.tsa_view(i);$new$),
   ('public.tsa_payment(text,jsonb)'::regprocedure,
    $old$   then raise exception 'راجع الطلب السابق قبل إنشاء دفعة جديدة'; end if;
   return naturecare_private.tsa_view(i);$old$,
    $new$   then raise exception 'راجع الطلب السابق قبل إنشاء دفعة جديدة'; end if;
   if i.id<>key_id then
    insert into naturecare_private.tsa_request_aliases(request_id,actor,intent_id) values(key_id,me,i.id);
   end if;
   return naturecare_private.tsa_view(i);$new$),
   ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)'::regprocedure,
    $old$memo text:=nullif(btrim(p_note),'');$old$,
    $new$memo text:=nullif(btrim(p_note),'');
  seen naturecare_private.financial_cash_attempts;
  fingerprint bytea:=sha256(convert_to(jsonb_build_array(trim_scale(p_amount),p_area,btrim(p_name),btrim(p_phone),memo)::text,'UTF8'));$new$),
   ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)'::regprocedure,
    $old$  select * into d from naturecare_private.invest_deposits where id=p_id for update;$old$,
    $new$  if p_id is null or p_revision<1 then raise exception 'راجعي طلب الإيداع'; end if;
  perform pg_advisory_xact_lock(hashtextextended('courier:key:'||p_id::text,0));
  select * into seen from naturecare_private.financial_cash_attempts
    where request_id=p_id and revision=coalesce(p_revision,0);
  if found then
    select * into strict d from naturecare_private.invest_deposits where id=seen.deposit_id for update;
    if row(d.user_id,d.role,d.financial_member) is distinct from row(a.user_id,a.role,member) then
      raise exception 'راجعي طلب الإيداع';
    end if;
    if seen.input_key is distinct from fingerprint then
      raise exception using errcode='NC409', message='تغيّرت بيانات المحاولة عن الطلب المفتوح. راجعي سجل الإيداع.';
    end if;
    return naturecare_private.invest_deposit_json(d.id);
  end if;
  select * into d from naturecare_private.invest_deposits where id=p_id for update;$new$),
   ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)'::regprocedure,
    $old$    if found then return naturecare_private.invest_deposit_json(d.id); end if;$old$,
    $new$    if found then
      insert into naturecare_private.financial_cash_attempts values(p_id,0,d.id,fingerprint);
      return naturecare_private.invest_deposit_json(d.id);
    end if;$new$),
   ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)'::regprocedure,
    $old$  return naturecare_private.invest_deposit_json(d.id);
end$old$,
    $new$  insert into naturecare_private.financial_cash_attempts values(p_id,coalesce(p_revision,0),d.id,fingerprint);
  return naturecare_private.invest_deposit_json(d.id);
end$new$),
   ('public.invest_cash_deposit_submit(uuid,numeric,uuid,text,text,text)'::regprocedure,
    $old$  select * into d from naturecare_private.invest_deposits where id = p_id;$old$,
    $new$  perform pg_advisory_xact_lock(hashtextextended('courier:key:'||p_id::text,0));
  if exists(select from naturecare_private.financial_cash_attempts where request_id=p_id and revision=0) then
    raise exception 'طلب مكرر ببيانات مختلفة';
  end if;
  select * into d from naturecare_private.invest_deposits where id = p_id;$new$),
   ('public.invest_shamcash_start(uuid,numeric)'::regprocedure,
    $old$  select * into d from naturecare_private.invest_deposits where id = p_id;$old$,
    $new$  perform pg_advisory_xact_lock(hashtextextended('courier:key:'||p_id::text,0));
  if exists(select from naturecare_private.financial_cash_attempts where request_id=p_id and revision=0) then
    raise exception 'طلب مكرر ببيانات مختلفة';
  end if;
  select * into d from naturecare_private.invest_deposits where id = p_id;$new$),
   ('public.captain_confirm_invest_deposit(uuid,integer,numeric,text)'::regprocedure,
    $old$  if d.status = 'confirmed' then return naturecare_private.invest_captain_receipt(d); end if;$old$,
    $new$  if d.status = 'confirmed' then
    if p_revision is distinct from d.revision-1 or p_received is distinct from d.confirmed_amount or
       (d.confirmed_amount<>d.amount and why is distinct from d.difference_reason) then
      raise exception using errcode='NC409', message='تغيّرت بيانات الاستلام. راجع الإيصال.';
    end if;
    return naturecare_private.invest_captain_receipt(d);
  end if;$new$),
   ('public.captain_decline_invest_deposit(uuid,integer,text)'::regprocedure,
    $old$  if d.status = 'declined' then return naturecare_private.invest_captain_row(d); end if;$old$,
    $new$  if d.status = 'declined' then
    if p_revision is distinct from d.revision-1 or why is distinct from d.decline_reason then
      raise exception using errcode='NC409', message='تغيّرت بيانات الرفض. راجع الطلب.';
    end if;
    return naturecare_private.invest_captain_row(d);
  end if;$new$)
 ) as edits(target,source,updated) loop
   src:=pg_get_functiondef(fn);
   if array_length(string_to_array(src,old),1) is distinct from 2 then
    raise exception 'unexpected replay definition for %',fn;
   end if;
   execute replace(src,old,replacement);
 end loop;
end $patch$;

-- A reopened device can read before the original reserve commits. The shared
-- lock waits for the wallet writer, not for other readers. VOLATILE gives the
-- following SELECT a fresh statement snapshot. Neither lookup writes or sends.
create or replace function public.telecom_status(p_request uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
  perform pg_advisory_xact_lock_shared(61372,hashtext(a.user_id::text));
  return (select naturecare_private.telecom_customer(t)
    from naturecare_private.telecom_transfers t
    where t.user_id=a.user_id and t.captain_id is null and t.request_id=p_request);
end $$;

create or replace function public.captain_telecom_status(p_request uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a public.captains:=naturecare_private.telecom_driver();
begin
  perform pg_advisory_xact_lock_shared(61372,hashtext(a.auth_user_id::text));
  return (select naturecare_private.telecom_customer(t)
    from naturecare_private.telecom_transfers t
    where t.captain_id=a.id and t.user_id=a.auth_user_id and t.request_id=p_request);
end $$;

-- Resolve an alternate courier key even after the captain has closed the
-- request. Keep the original account check for both financial and investment
-- history. An alias never grants access to another user's record.
create or replace function public.invest_deposit(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.invest_actor(false); target uuid;
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('courier:key:'||p_id::text,0));
  select coalesce((select b.deposit_id from naturecare_private.financial_cash_attempts b
    where b.request_id=p_id and b.revision=0),p_id) into target;
  if not exists(select from naturecare_private.invest_deposits d where d.id=target and d.user_id=a.user_id) then
    raise exception 'الطلب غير موجود';
  end if;
  return naturecare_private.invest_deposit_json(target);
end $$;
