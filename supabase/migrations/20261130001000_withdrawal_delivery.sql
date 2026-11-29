-- Captain 3.2.0: the delivery captain hands a marketer the cash she asked for from her balance (owner decisions,
-- 29 Nov 2026).
--  * A delivery fee for withdrawal requests, like the order delivery fee, goes to the captain. It is set from the
--    console and can change at any time; each request keeps the fee it was created with.
--  * The full amount is held from her balance at request time (as before). She receives the amount minus the fee.
--    Example: 100,000 asked, fee 5,000: the captain pays 95,000 and keeps 5,000.
--  * The request goes automatically to the captain of the area she chooses; the administration can reassign it,
--    and paying from the office stays available.
--  * The captain's cash custody must cover the FULL amount. On delivery his custody goes down by the full amount
--    (95,000 paid out plus his 5,000 fee). Without enough custody he cannot deliver and sees how much is missing.
-- Delivery is recorded as a custody row in captain_payments (kind 'withdrawal'), so every existing balance, statement
-- and console view keeps one source of truth.

begin;
set local lock_timeout = '5s';

alter table public.commerce_settings
  add column withdrawal_fee numeric(12,2) not null default 0 check (withdrawal_fee >= 0 and withdrawal_fee < 10000000000);

alter table naturecare_private.withdrawals
  add column request_no bigint generated always as identity,
  add column fee numeric(12,2) not null default 0 check (fee >= 0),
  add column area_id uuid references public.delivery_areas(id),
  add column captain_id uuid references public.captains(id),
  add column assigned_at timestamptz,
  add column stage text check (stage is null or stage in ('in_progress','no_answer','closed','other')),
  add column stage_note text check (stage_note is null or length(stage_note) <= 300),
  add column stage_at timestamptz,
  add column delivered_by_captain uuid references public.captains(id),
  add column custody_before numeric(14,2),
  add column custody_after numeric(14,2),
  add constraint withdrawals_fee_below_amount check (fee < amount);
create unique index withdrawals_request_no on naturecare_private.withdrawals(request_no);
create index withdrawals_captain on naturecare_private.withdrawals(captain_id, status, requested_at desc);

alter table public.captain_payments
  add column kind text not null default 'payment' check (kind in ('payment','withdrawal')),
  add column withdrawal_id uuid unique;

-- A payout the captain records himself is not an administration receipt: no "payment received" notice.
create or replace function public.trg_pay_push() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare bal numeric;
begin
  if new.kind = 'withdrawal' then return new; end if;
  select balance into bal from captain_balances where captain_id = new.captain_id;
  perform notify('captain', new.captain_id, 'payment', 'success', '💰 تم تسجيل دفعة '||fmt_money(new.amount),
    'المبلغ المسجَّل: '||fmt_money(new.amount)||coalesce(E'\nالملاحظة: '||nullif(new.note,''),'')||E'\nالمتبقي عليك للإدارة بعد الدفعة: '||fmt_money(bal), null);
  return new;
end $function$;

-- Lock-screen safe push to the person who asked (request number and a short label, no amounts).
create function naturecare_private.push_withdrawal(p_user uuid, p_no bigint, p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare u text; sec text;
begin
 if p_user is null or not exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope='marketer' and d.user_id=p_user) then return; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return; end if;
 begin
  perform net.http_post(url := u,
   body := jsonb_build_object('marketer_user',p_user,'tag','w'||p_no,'title','طلب القبض رقم '||p_no,'body',p_body),
   headers := jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null;
 end;
end $$;

create function naturecare_private.area_captain(p_area uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select c.id from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active
  join public.captains c on c.id=a.captain_id and c.active join public.warehouses w on w.id=c.warehouse_id
  where a.id=p_area and a.active
$$;

-- What the person who asked sees: the same statement plus fee, net, area, captain and progress.
create or replace function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'balance', naturecare_private.ledger_balance(p_user),
    'held', coalesce((select sum(amount) from naturecare_private.withdrawals where user_id = p_user and status = 'pending'), 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'role', e.role, 'amount', e.amount,
        'order_no', o.order_no, 'reason', e.reason, 'at', e.created_at) order by e.created_at desc, e.id desc)
      from (select * from naturecare_private.ledger_entries where user_id = p_user order by created_at desc, id desc limit 300) e
      left join public.orders o on o.id = e.order_id), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'amount', w.amount, 'fee', w.fee,
        'net', w.amount - w.fee, 'status', w.status, 'stage', w.stage, 'area', a.name, 'captain', c.name,
        'requested_at', w.requested_at, 'decided_at', w.decided_at, 'note', w.note) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals where user_id = p_user order by requested_at desc limit 50) w
      left join public.delivery_areas a on a.id = w.area_id left join public.captains c on c.id = coalesce(w.delivered_by_captain, w.captain_id)), '[]'::jsonb),
    'settings', (select jsonb_build_object('enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'fee', coalesce(s.withdrawal_fee, 0)) from (select 1) x left join public.commerce_settings s on s.id))
$$;

-- Requesting: the area decides the captain; without an active captain the request waits for the administration.
create function public.earnings_request_withdrawal(p_id uuid, p_amount numeric, p_area uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); s public.commerce_settings; w naturecare_private.withdrawals; bal numeric; cap uuid;
begin
  if me is null or not exists (select 1 from naturecare_private.staff_accounts where user_id = me)
    or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب فريق المبيعات'; end if;
  if p_id is null then raise exception 'طلب غير صالح'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id;
  if found then
    if w.user_id <> me then raise exception 'طلب غير صالح'; end if;
    return naturecare_private.statement_json(me); -- the same request again (lost reply)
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
  perform naturecare_private.ledger_add(me, null, 'withdrawal', -p_amount, null, p_id, 'طلب سحب', me, 'withdraw:' || p_id);
  if cap is not null then
    perform public.notify('captain', cap, 'withdrawal', 'info', 'طلب قبض جديد #' || w.request_no,
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
  return naturecare_private.statement_json(me);
end $$;

-- Older apps (no area): the request waits for the administration to assign it or pay it from the office.
create or replace function public.earnings_request_withdrawal(p_id uuid, p_amount numeric) returns jsonb
language sql security definer set search_path = '' as $$
  select public.earnings_request_withdrawal(p_id, p_amount, null::uuid)
$$;

-- The administration: queue with fee, net, area, captain and progress; assignment; settings with the fee.
create or replace function public.earnings_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'totals', (select jsonb_build_object('positive', coalesce(sum(greatest(b.total, 0)), 0), 'people', count(*),
        'held', (select coalesce(sum(amount), 0) from naturecare_private.withdrawals where status = 'pending'))
      from (select sum(amount) total from naturecare_private.ledger_entries group by user_id) b),
    'negative', coalesce((select jsonb_agg(n order by n.balance) from (
      select b.user_id id, naturecare_private.person_name(b.user_id) name,
        coalesce((select a.role from naturecare_private.staff_accounts a where a.user_id = b.user_id),
          (select e.role from naturecare_private.ledger_entries e where e.user_id = b.user_id and e.role is not null order by e.id desc limit 1)) role,
        b.total balance,
        (select jsonb_build_object('kind', e.kind, 'amount', e.amount, 'reason', e.reason, 'at', e.created_at)
          from naturecare_private.ledger_entries e where e.user_id = b.user_id and e.amount < 0 and e.kind in ('order_return', 'admin_deduction')
          order by e.created_at desc, e.id desc limit 1) cause
      from (select user_id, sum(amount) total from naturecare_private.ledger_entries group by user_id having sum(amount) < 0) b) n), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'user_id', w.user_id,
        'name', naturecare_private.person_name(w.user_id), 'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee,
        'area_id', w.area_id, 'area', a.name, 'captain_id', w.captain_id, 'captain', c.name, 'stage', w.stage, 'stage_note', w.stage_note,
        'requested_at', w.requested_at, 'assigned_at', w.assigned_at, 'balance', naturecare_private.ledger_balance(w.user_id)) order by w.requested_at)
      from naturecare_private.withdrawals w left join public.delivery_areas a on a.id = w.area_id left join public.captains c on c.id = w.captain_id
      where w.status = 'pending'), '[]'::jsonb),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from public.captains c join public.warehouses wh on wh.id = c.warehouse_id where c.active), '[]'::jsonb),
    'settings', (select jsonb_build_object('enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'manager_rate', coalesce(s.manager_rate, 0), 'deputy_rate', coalesce(s.deputy_rate, 0),
        'fee', coalesce(s.withdrawal_fee, 0))
      from (select 1) x left join public.commerce_settings s on s.id));
end $$;

create or replace function public.earnings_save_settings(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare fee numeric := nullif(p_data ->> 'fee', '')::numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if not exists (select 1 from public.commerce_settings where id) then raise exception 'احفظ حدود نسبة المشرفة أولاً'; end if;
  if fee is not null and (fee < 0 or round(fee, 2) <> fee) then raise exception 'أجرة توصيل القبض غير صالحة'; end if;
  update public.commerce_settings set
    withdrawals_enabled = coalesce((p_data ->> 'enabled')::boolean, withdrawals_enabled),
    withdrawal_min = coalesce((p_data ->> 'min')::numeric, withdrawal_min),
    withdrawal_note = coalesce(btrim(p_data ->> 'note'), withdrawal_note),
    manager_rate = coalesce((p_data ->> 'manager_rate')::numeric, manager_rate),
    deputy_rate = coalesce((p_data ->> 'deputy_rate')::numeric, deputy_rate),
    withdrawal_fee = coalesce(fee, withdrawal_fee),
    updated_at = now()
  where id;
end $$;

create function public.earnings_admin_assign_withdrawal(p_id uuid, p_captain uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w naturecare_private.withdrawals;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id for update;
  if not found then raise exception 'طلب السحب غير موجود'; end if;
  if w.status <> 'pending' then raise exception 'تمت معالجة طلب السحب سابقاً'; end if;
  if p_captain is not null and not exists (select 1 from public.captains c join public.warehouses wh on wh.id = c.warehouse_id where c.id = p_captain and c.active)
    then raise exception 'اختر كابتنًا فعالًا مرتبطًا بمستودع'; end if;
  update naturecare_private.withdrawals set captain_id = p_captain, assigned_at = case when p_captain is null then null else now() end,
    stage = null, stage_note = null, stage_at = null where id = p_id;
  if p_captain is not null and p_captain is distinct from w.captain_id then
    perform public.notify('captain', p_captain, 'withdrawal', 'info', 'طلب قبض مُسند إليك #' || w.request_no,
      naturecare_private.person_name(w.user_id) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
end $$;

-- The captain's side.
create function naturecare_private.captain_custody(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select balance from public.captain_balances where captain_id=p_captain),0)
$$;

create function public.captain_withdrawals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id();
begin
 if me is null then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('custody',naturecare_private.captain_custody(me),
  'fees_total',coalesce((select sum(fee) from naturecare_private.withdrawals where delivered_by_captain=me and status='paid'),0),
  'open',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'name',naturecare_private.person_name(w.user_id),
    'phone',(select phone from naturecare_private.staff_accounts where user_id=w.user_id),'area',a.name,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
    'stage',w.stage,'stage_note',w.stage_note,'requested_at',w.requested_at,'assigned_at',w.assigned_at) order by w.requested_at)
   from naturecare_private.withdrawals w left join public.delivery_areas a on a.id=w.area_id
   where w.captain_id=me and w.status='pending'),'[]'::jsonb),
  'done',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'name',naturecare_private.person_name(w.user_id),'area',a.name,
    'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'delivered_at',w.decided_at,'custody_before',w.custody_before,'custody_after',w.custody_after) order by w.decided_at desc)
   from (select * from naturecare_private.withdrawals where delivered_by_captain=me and status='paid' order by decided_at desc limit 30) w
   left join public.delivery_areas a on a.id=w.area_id),'[]'::jsonb));
end $$;

create function public.captain_withdrawal_stage(p_id uuid, p_stage text, p_note text default null) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; n text := nullif(btrim(coalesce(p_note,'')),'');
begin
 if me is null then raise exception 'غير مسموح'; end if;
 if p_stage not in ('in_progress','no_answer','closed','other') then raise exception 'حالة غير صالحة'; end if;
 if p_stage='other' and n is null then raise exception 'اكتب الملاحظة'; end if;
 if length(coalesce(n,''))>300 then raise exception 'الملاحظة أطول من 300 حرف'; end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null or w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
 update naturecare_private.withdrawals set stage=p_stage, stage_note=n, stage_at=now() where id=p_id;
 perform naturecare_private.push_withdrawal(w.user_id,w.request_no,case p_stage when 'in_progress' then 'الكابتن في الطريق إليك'
  when 'no_answer' then 'حاول الكابتن الاتصال بك ولم تردّي' when 'closed' then 'هاتفك مغلق؛ تواصلي مع الكابتن' else 'ملاحظة من الكابتن' end);
end $$;

create function public.captain_return_withdrawal(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; n text := nullif(btrim(coalesce(p_reason,'')),''); cap text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 if n is null or length(n)>300 then raise exception 'اكتب سبب الإرجاع (حتى 300 حرف)'; end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null or w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
 update naturecare_private.withdrawals set captain_id=null, assigned_at=null, stage=null, stage_note=n, stage_at=now() where id=p_id;
 select name into cap from public.captains where id=me;
 perform public.notify('admin',null,'withdrawal','warn','أعاد الكابتن طلب القبض #'||w.request_no,cap||': '||n,null);
end $$;

-- Delivery: the custody (what he owes the administration) must cover the full amount; it drops by the full amount.
create function public.captain_deliver_withdrawal(p_id uuid, p_expected_net numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; before numeric; after numeric; cap text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 perform 1 from public.captains where id=me for update;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null then raise exception 'طلب القبض غير موجود'; end if;
 if w.status='paid' and w.delivered_by_captain=me then
  return jsonb_build_object('request_no',w.request_no,'name',naturecare_private.person_name(w.user_id),'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
   'custody_before',w.custody_before,'custody_after',w.custody_after,'delivered_at',w.decided_at); -- the same delivery again (lost reply)
 end if;
 if w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
 if p_expected_net is distinct from (w.amount-w.fee) then raise exception 'تغيّر المبلغ المستحق؛ حدّث الطلب وراجعه'; end if;
 before := naturecare_private.captain_custody(me);
 if before < w.amount then
  raise exception 'عهدتك % ل.س أقل من المبلغ الكامل % ل.س؛ ينقصك % ل.س. سلّم الطلب بعد تحصيل المزيد أو أرجعه للإدارة',
   to_char(before,'FM999999999990.##'), to_char(w.amount,'FM999999999990.##'), to_char(w.amount-before,'FM999999999990.##');
 end if;
 insert into public.captain_payments(captain_id,amount,note,kind,withdrawal_id)
  values(me,w.amount,'صرف طلب القبض #'||w.request_no||': دُفع '||to_char(w.amount-w.fee,'FM999999999990.##')||' وأجرة '||to_char(w.fee,'FM999999999990.##'),'withdrawal',w.id);
 after := naturecare_private.captain_custody(me);
 update naturecare_private.withdrawals set status='paid', decided_at=now(), decided_by=public.current_business_auth_id(), delivered_by_captain=me,
  custody_before=before, custody_after=after, note=coalesce(note,'سلّمه الكابتن') where id=p_id returning * into w;
 select name into cap from public.captains where id=me;
 perform naturecare_private.push_withdrawal(w.user_id,w.request_no,'تم تسليمك مبلغ القبض');
 return jsonb_build_object('request_no',w.request_no,'name',naturecare_private.person_name(w.user_id),'captain',cap,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
  'custody_before',before,'custody_after',after,'delivered_at',w.decided_at);
end $$;

revoke all on function naturecare_private.push_withdrawal(uuid,bigint,text), naturecare_private.area_captain(uuid),
 naturecare_private.statement_json(uuid), naturecare_private.captain_custody(uuid) from public, anon, authenticated;
revoke all on function public.earnings_request_withdrawal(uuid,numeric,uuid), public.earnings_request_withdrawal(uuid,numeric),
 public.earnings_admin_overview(), public.earnings_save_settings(jsonb), public.earnings_admin_assign_withdrawal(uuid,uuid),
 public.captain_withdrawals(), public.captain_withdrawal_stage(uuid,text,text), public.captain_return_withdrawal(uuid,text),
 public.captain_deliver_withdrawal(uuid,numeric) from public, anon;
grant execute on function public.earnings_request_withdrawal(uuid,numeric,uuid), public.earnings_request_withdrawal(uuid,numeric),
 public.earnings_admin_overview(), public.earnings_save_settings(jsonb), public.earnings_admin_assign_withdrawal(uuid,uuid),
 public.captain_withdrawals(), public.captain_withdrawal_stage(uuid,text,text), public.captain_return_withdrawal(uuid,text),
 public.captain_deliver_withdrawal(uuid,numeric) to authenticated;

notify pgrst, 'reload schema';
commit;
