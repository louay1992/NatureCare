-- Phase 2. Keep the original signatures, grants and accounting paths. Only verify replays.
-- Each submitted withdrawal keeps the facts needed by its three historical entry points.
-- No second copy of a recipient's name, telephone or note. Do not reconstruct historical
-- submissions from the current (possibly edited) state.
create table naturecare_private.pickup_submissions (
  id uuid primary key references naturecare_private.withdrawals(id) on delete cascade,
  amount numeric not null,
  area_id uuid,
  fee numeric not null,
  recipient_key bytea
);
alter table naturecare_private.pickup_submissions enable row level security;
revoke all on naturecare_private.pickup_submissions from public,anon,authenticated;

-- A null value identifies pre-migration edit/cancel receipts. Do not treat an unknown
-- content match as success, or execute the operation again.
alter table naturecare_private.pickup_operations add column request_fingerprint bytea;

CREATE OR REPLACE FUNCTION public.earnings_request_withdrawal(p_id uuid, p_amount numeric, p_area uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := public.current_business_auth_id(); s public.commerce_settings; w naturecare_private.withdrawals; bal numeric; cap uuid; submitted naturecare_private.pickup_submissions;
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me)
    or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب فريق المبيعات'; end if;
  if p_id is null then raise exception 'طلب غير صالح'; end if;
  -- Same order as both pickup entry points, before the user's balance lock.
  perform pg_advisory_xact_lock(61373,hashtext(p_id::text));
  select * into w from naturecare_private.withdrawals where id = p_id;
  if found then
    if w.user_id <> me then raise exception 'طلب غير صالح'; end if;
    select * into submitted from naturecare_private.pickup_submissions where id=p_id;
    if found then
      if row(submitted.amount,submitted.area_id) is distinct from row(p_amount,p_area)
        then raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ'; end if;
    elsif row(w.amount,w.area_id) is distinct from row(p_amount,p_area) then
      raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ';
    end if;
    return naturecare_private.statement_json(me);
  end if;
  select * into s from public.commerce_settings where id;
  if not coalesce(s.withdrawals_enabled, false) then raise exception 'السحب غير مفعّل حالياً'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتبي مبلغاً صحيحاً'; end if;
  if p_amount < coalesce(s.withdrawal_min, 0) then raise exception 'أقل مبلغ للسحب %', s.withdrawal_min; end if;
  if p_amount <= coalesce(s.withdrawal_fee, 0) then raise exception 'المبلغ يجب أن يتجاوز أجرة توصيل القبض %', s.withdrawal_fee; end if;
  if p_area is not null and not exists (select 1 from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id and p.active
    where a.id = p_area and a.active) then raise exception 'المنطقة غير متاحة'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  bal := naturecare_private.ledger_balance(me);
  if p_amount > bal then raise exception 'المبلغ أكبر من الرصيد المتاح'; end if;
  cap := case when p_area is null then null else naturecare_private.area_captain(p_area) end;
  insert into naturecare_private.withdrawals(id, user_id, amount, fee, area_id, captain_id, assigned_at)
    values (p_id, me, p_amount, coalesce(s.withdrawal_fee, 0), p_area, cap, case when cap is null then null else now() end) returning * into w;
  insert into naturecare_private.pickup_submissions(id,amount,area_id,fee) values(w.id,w.amount,w.area_id,w.fee);
  perform naturecare_private.ledger_add(me, null, 'withdrawal', -p_amount, null, p_id, 'طلب سحب', me, 'withdraw:' || p_id);
  if cap is not null then
    perform public.notify('captain', cap, 'withdrawal', 'info', 'طلب قبض جديد #' || w.request_no,
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
  return naturecare_private.statement_json(me);
end $function$;

CREATE OR REPLACE FUNCTION public.marketer_request_pickup(p_id uuid, p_amount numeric, p_area uuid, p_fee numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := public.current_business_auth_id(); fee numeric; existing naturecare_private.withdrawals; submitted naturecare_private.pickup_submissions;
begin
  if (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) or p_id is null or p_area is null then raise exception 'اختاري منطقة قبض صالحة'; end if;
  perform pg_advisory_xact_lock(61373, hashtext(p_id::text));
  select * into existing from naturecare_private.withdrawals where id=p_id;
  if found then
    if existing.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
    select * into submitted from naturecare_private.pickup_submissions where id=p_id;
    if found then
      if row(submitted.amount,submitted.area_id,submitted.fee) is distinct from row(p_amount,p_area,p_fee)
        then raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ'; end if;
    elsif row(existing.amount,existing.area_id,existing.fee) is distinct from row(p_amount,p_area,p_fee) then
      raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ';
    end if;
    return naturecare_private.statement_json(actor);
  end if;
  select coalesce(withdrawal_fee,0) into fee from public.commerce_settings where id for share;
  if fee is distinct from p_fee then raise exception 'تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.'; end if;
  return public.earnings_request_withdrawal(p_id,p_amount,p_area);
end $function$;

CREATE OR REPLACE FUNCTION public.marketer_submit_pickup(p_id uuid, p_amount numeric, p_area uuid, p_fee numeric, p_name text, p_phone text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals;
 n text:=nullif(btrim(p_name),''); phone text:=nullif(btrim(p_phone),''); memo text:=nullif(btrim(p_note),'');
 submitted naturecare_private.pickup_submissions;
 recipient bytea:=sha256(convert_to(jsonb_build_array(n,phone,memo)::text,'UTF8'));
begin
 if (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_id is null or n is null or length(n)<2 or length(n)>100 or phone is null or phone !~ '^09[0-9]{8}$' or length(coalesce(memo,''))>300 then raise exception 'راجعي اسم المستلم ورقم الموبايل والملاحظة'; end if;
 perform pg_advisory_xact_lock(61373,hashtext(p_id::text));
 select * into w from naturecare_private.withdrawals where id=p_id;
 if found then
  if w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
  select * into submitted from naturecare_private.pickup_submissions where id=p_id;
  if found then
   if row(submitted.amount,submitted.area_id,submitted.fee,submitted.recipient_key)
        is distinct from row(p_amount,p_area,p_fee,recipient)
     then raise exception 'تختلف بيانات هذه المحاولة عن الطلب المحفوظ، افتحي سجله'; end if;
  elsif row(w.amount,w.area_id,w.fee,w.recipient_name,w.recipient_phone,w.recipient_note)
        is distinct from row(p_amount,p_area,p_fee,n,phone,memo) then
   raise exception 'تختلف بيانات هذه المحاولة عن الطلب المحفوظ، افتحي سجله';
  end if;
  return naturecare_private.statement_json(actor);
 end if;
 perform public.marketer_request_pickup(p_id,p_amount,p_area,p_fee);
 update naturecare_private.pickup_submissions set recipient_key=recipient where id=p_id;
 if not found then raise exception 'تعذّر حفظ محاولتك'; end if;
 update naturecare_private.withdrawals set recipient_name=n,recipient_phone=phone,recipient_note=memo where id=p_id;
 return naturecare_private.statement_json(actor);
end $function$;

CREATE OR REPLACE FUNCTION public.marketer_edit_pickup(p_id uuid, p_operation uuid, p_revision integer, p_amount numeric, p_area uuid, p_fee numeric, p_name text, p_phone text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals; op naturecare_private.pickup_operations;
 n text:=nullif(btrim(p_name),''); phone text:=nullif(btrim(p_phone),''); memo text:=nullif(btrim(p_note),'');
 s public.commerce_settings; change numeric; cap uuid; required_fee numeric;
 payload bytea:=sha256(convert_to(jsonb_build_array(p_revision,trim_scale(p_amount),p_area,trim_scale(p_fee),n,phone,memo)::text,'UTF8'));
begin
 if (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_operation is null then raise exception 'محاولة غير صالحة'; end if;
 perform pg_advisory_xact_lock(61374,hashtext(p_operation::text));
 select * into op from naturecare_private.pickup_operations where id=p_operation;
 if found then
  if row(op.actor,op.withdrawal_id,op.kind) is distinct from row(actor,p_id,'edit'::text)
    then raise exception 'محاولة غير صالحة'; end if;
  if op.request_fingerprint is null then raise exception 'محاولة سابقة، راجعي سجل القبض للتحقق من النتيجة'; end if;
  if op.request_fingerprint is distinct from payload then raise exception 'تختلف بيانات المحاولة عن العملية المحفوظة'; end if;
  return naturecare_private.statement_json(actor);
 end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if not found or w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
 if w.status<>'pending' or w.stage is not null then raise exception 'يمكن تعديل الطلب خلال الانتظار قبل بدء التنفيذ فقط'; end if;
 if w.revision is distinct from p_revision then raise exception 'تغيّر الطلب؛ حدّثي السجل ثم راجعي التعديل'; end if;
 if n is null or length(n)<2 or length(n)>100 or phone is null or phone !~ '^09[0-9]{8}$' or length(coalesce(memo,''))>300 then raise exception 'راجعي اسم المستلم ورقم الموبايل والملاحظة'; end if;
 select * into s from public.commerce_settings where id for share;
 required_fee:=case when p_area is not distinct from w.area_id then w.fee else coalesce(s.withdrawal_fee,0) end;
 if p_fee is distinct from required_fee then raise exception 'تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.'; end if;
 if p_amount is null or p_amount<=p_fee or round(p_amount,2)<>p_amount or (p_amount<>w.amount and p_amount<coalesce(s.withdrawal_min,0)) or p_amount>=10000000000 then raise exception 'المبلغ لا يطابق الأجرة والحد الأدنى'; end if;
 if not exists(select 1 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.id=p_area and a.active) then raise exception 'المنطقة غير متاحة'; end if;
 perform pg_advisory_xact_lock(61372,hashtext(actor::text));
 change:=p_amount-w.amount;
 if change>0 and change>naturecare_private.ledger_balance(actor) then raise exception 'المبلغ أكبر من الرصيد المتاح بعد تسوية الحجز'; end if;
 cap:=naturecare_private.area_captain(p_area);
 if change<>0 then
  perform naturecare_private.ledger_add(actor,null,case when change>0 then 'withdrawal' else 'withdrawal_release' end,-change,null,p_id,'تعديل مبلغ طلب القبض',actor,'pickup-edit:'||p_operation);
 end if;
 update naturecare_private.withdrawals set amount=p_amount,fee=p_fee,area_id=p_area,captain_id=cap,
 assigned_at=case when cap is null then null else now() end,stage_note=null,stage_at=null,
 recipient_name=n,recipient_phone=phone,recipient_note=memo,delivery_snapshot_changed=true,revision=revision+1 where id=p_id;
 insert into naturecare_private.pickup_operations(id,withdrawal_id,actor,kind,request_fingerprint) values(p_operation,p_id,actor,'edit',payload);
 if cap is not null then perform public.notify('captain',cap,'withdrawal','info','تحديث طلب القبض #'||w.request_no,'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null); end if;
 return naturecare_private.statement_json(actor);
end $function$;

CREATE OR REPLACE FUNCTION public.marketer_cancel_pickup(p_id uuid, p_operation uuid, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals; op naturecare_private.pickup_operations;
 payload bytea:=sha256(convert_to(jsonb_build_array(p_revision)::text,'UTF8'));
begin
 if (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_operation is null then raise exception 'محاولة غير صالحة'; end if;
 perform pg_advisory_xact_lock(61374,hashtext(p_operation::text));
 select * into op from naturecare_private.pickup_operations where id=p_operation;
 if found then
  if row(op.actor,op.withdrawal_id,op.kind) is distinct from row(actor,p_id,'cancel'::text)
    then raise exception 'محاولة غير صالحة'; end if;
  if op.request_fingerprint is null then raise exception 'محاولة سابقة، راجعي سجل القبض للتحقق من النتيجة'; end if;
  if op.request_fingerprint is distinct from payload then raise exception 'تختلف بيانات المحاولة عن العملية المحفوظة'; end if;
  return naturecare_private.statement_json(actor);
 end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if not found or w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض؛ حدّثي السجل'; end if;
 if w.stage is not null then raise exception 'بدأ تنفيذ طلب القبض؛ تواصلي مع الكابتن أو الإدارة لإلغائه'; end if;
 if w.revision is distinct from p_revision then raise exception 'تغيّر الطلب؛ حدّثي السجل'; end if;
 update naturecare_private.withdrawals set status='rejected',cancelled_by_owner=true,decided_at=now(),decided_by=actor,
 note='ألغي بطلب المسوّقة قبل الصرف',revision=revision+1 where id=p_id;
 perform naturecare_private.ledger_add(actor,null,'withdrawal_release',w.amount,null,p_id,'إلغاء طلب القبض قبل الصرف',actor,'withdraw-release:'||p_id);
 insert into naturecare_private.pickup_operations(id,withdrawal_id,actor,kind,request_fingerprint) values(p_operation,p_id,actor,'cancel',payload);
 if w.captain_id is not null then perform public.notify('captain',w.captain_id,'withdrawal','info','ألغي طلب القبض #'||w.request_no,'ألغته المسوّقة قبل الصرف',null); end if;
 return naturecare_private.statement_json(actor);
end $function$;

CREATE OR REPLACE FUNCTION public.earnings_admin_adjust(p_id uuid, p_user uuid, p_kind text, p_amount numeric, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare note text := btrim(coalesce(p_reason, '')); me uuid := public.current_business_auth_id();
  entry_kind text := case p_kind when 'deduction' then 'admin_deduction' else 'admin_reward' end;
  signed_amount numeric := case p_kind when 'deduction' then -p_amount else p_amount end;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if me is null or p_id is null or p_kind is null or p_kind not in ('deduction', 'reward') then raise exception 'طلب غير صالح'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'اكتب مبلغاً صحيحاً'; end if;
  if length(note) not between 3 and 300 then raise exception 'اكتب السبب (3 أحرف على الأقل)'; end if;
  if not (exists (select 1 from naturecare_private.staff_accounts where user_id = p_user and role <> 'captain')
    or exists (select 1 from public.marketer_memberships where auth_user_id = p_user)
    or exists (select 1 from public.sales_teams where p_user in (supervisor_auth_id, manager_id, deputy_id)))
  then raise exception 'اختر حساباً من فريق المبيعات'; end if;
  -- The unique ledger key resolves even two different target wallets racing on one adjustment.
  -- A suppressed INSERT is successful only when the committed entry is the exact same action.
  if not naturecare_private.ledger_add(p_user,null,entry_kind,signed_amount,null,p_id,note,me,'adjust:'||p_id) then
    if not exists(select from naturecare_private.ledger_entries e where e.dedupe_key='adjust:'||p_id
      and e.actor=me and e.user_id=p_user and e.kind=entry_kind and e.amount=signed_amount
      and e.ref_id=p_id and e.reason=note)
    then raise exception 'استُخدم رقم العملية لبيانات مختلفة'; end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.captain_close_round(p_request uuid, p_expected_last_seq bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := public.my_captain_id(); r naturecare_private.captain_rounds; t1 timestamptz; t2 timestamptz := now(); s jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرّف محاولة الإقفال مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('captain-close-round:'||p_request::text,0));
  select * into r from naturecare_private.captain_rounds where request_id = p_request;
  if found then
    if r.captain_id is distinct from me or r.last_seq is distinct from p_expected_last_seq
      then raise exception 'محاولة إقفال مختلفة، راجع الجولة'; end if;
    return to_jsonb(r) - 'request_id';
  end if;
  perform 1 from public.captains where id = me for update;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  s := naturecare_private.round_summary(me, t1, t2);
  if (s->>'last_seq')::bigint is distinct from p_expected_last_seq then
    raise exception using message = 'تغيّرت الحركات منذ فتح المراجعة؛ راجع الملخص المحدّث ثم أقفل',
      detail = jsonb_build_object('code', 'round_changed')::text;
  end if;
  insert into naturecare_private.captain_rounds(captain_id, period_from, period_to, last_seq, snapshot, request_id)
  values (me, t1, t2, (s->>'last_seq')::bigint, s, p_request) returning * into r;
  perform public.notify('admin', null, 'round_closed', 'info', 'إقفال جولة كابتن',
    format('%s أقفل جولته رقم %s للمراجعة.', s->>'captain', r.round_no), null);
  return to_jsonb(r) - 'request_id';
end $function$;

-- An investment decision is also bound to the operator who made it. A second
-- administrator must not recover another operator's stored answer as their own.
create or replace function naturecare_private.invest_request_seen(p_request uuid,p_action text,p_fingerprint text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r naturecare_private.invest_requests;
  me uuid := public.current_business_auth_id();
begin
  if me is null or p_request is null then raise exception 'معرّف الطلب مطلوب'; end if;
  insert into naturecare_private.invest_requests(request_id,action,fingerprint,actor)
    values(p_request,p_action,p_fingerprint,me) on conflict (request_id) do nothing;
  if found then return null; end if;
  select * into strict r from naturecare_private.invest_requests where request_id=p_request;
  if row(r.actor,r.action,r.fingerprint) is distinct from row(me,p_action,p_fingerprint)
    then raise exception 'طلب مكرر ببيانات مختلفة'; end if;
  return coalesce(r.result,'null'::jsonb);
end $$;

-- A read that found no receipt can precede a delayed send. Only a committed
-- close can release the client key. The trigger also protects older clients
-- and stays in place across a function-only rollback. No money is moved here.
create table naturecare_private.invest_transfer_attempts (
  user_id uuid not null,
  id uuid not null,
  direction text not null check (direction in ('to_invest','to_wallet')),
  amount numeric(12,2) not null check (amount>0 and amount<=9999999999.99),
  closed boolean not null,
  primary key(user_id,id)
);
alter table naturecare_private.invest_transfer_attempts enable row level security;
revoke all on naturecare_private.invest_transfer_attempts from public,anon,authenticated;

-- The transfer function already holds the investor lock. Competing writes
-- to the same key exclude each other even under a transaction snapshot.
create function naturecare_private.invest_transfer_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into naturecare_private.invest_transfer_attempts(user_id,id,direction,amount,closed)
    values (new.user_id,new.id,new.direction,new.amount,false)
    on conflict (user_id,id) do nothing;
  if not found then raise exception 'أُغلقت محاولة التحويل أو سُجّلت سابقاً. تحققي من السجل.'; end if;
  return new;
end $$;
revoke all on function naturecare_private.invest_transfer_guard() from public,anon,authenticated;
create trigger invest_transfer_guard before insert on naturecare_private.invest_transfers
  for each row execute function naturecare_private.invest_transfer_guard();

create function public.invest_close_transfer_attempt(p_id uuid,p_direction text,p_amount numeric)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  a naturecare_private.staff_accounts := naturecare_private.invest_actor(false);
  t naturecare_private.invest_transfers;
  prior naturecare_private.invest_transfer_attempts;
begin
  if p_id is null or p_direction is null or p_direction not in ('to_invest','to_wallet')
     or p_amount is null or p_amount<=0 or p_amount>9999999999.99 or p_amount<>round(p_amount,2)
    then raise exception 'بيانات التحويل غير صالحة'; end if;
  perform pg_advisory_xact_lock(61372,hashtext(a.user_id::text));
  select * into t from naturecare_private.invest_transfers where id=p_id and user_id=a.user_id;
  if found then
    if t.direction<>p_direction or t.amount<>p_amount then raise exception 'طلب مكرر ببيانات مختلفة'; end if;
    return naturecare_private.invest_transfer_json(t);
  end if;
  insert into naturecare_private.invest_transfer_attempts(user_id,id,direction,amount,closed)
    values(a.user_id,p_id,p_direction,p_amount,true) on conflict (user_id,id) do nothing;
  if not found then
    select * into prior from naturecare_private.invest_transfer_attempts where user_id=a.user_id and id=p_id;
    if not found or not prior.closed or prior.direction<>p_direction or prior.amount<>p_amount
      then raise exception 'تعذّر إغلاق محاولة التحويل. تحققي من السجل.'; end if;
  end if;
  return jsonb_build_object('closed',true,'id',p_id,'direction',p_direction,'amount',p_amount);
end $$;
revoke all on function public.invest_close_transfer_attempt(uuid,text,numeric) from public,anon;
grant execute on function public.invest_close_transfer_attempt(uuid,text,numeric) to authenticated;
