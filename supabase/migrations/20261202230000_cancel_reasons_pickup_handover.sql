-- Owner's decisions, 2 December 2026:
--  * Cancelling a sales order, delivery or shipping, always carries a written reason: from the captain and the console
--    alike (the marketer's own cancellation and the shipping paths already required one).
begin;
set local lock_timeout = '5s';

-- The permission and state checks stay first, so someone else still hears «غير مسموح» before anything about the reason.
create or replace function public.cancel_order(p_order uuid, p_note text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare o orders; n text := nullif(trim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if not (is_admin() or coalesce(o.captain_id = my_captain_id(), false)) then raise exception 'غير مسموح'; end if;
  if o.status in ('delivered','cancelled','returned') then raise exception 'لا يمكن إلغاء هذا الطلب'; end if;
  if n is null then raise exception 'اكتب سبب الإلغاء'; end if;
  if length(n) > 500 then raise exception 'سبب الإلغاء أطول من 500 حرف'; end if;
  update orders set status = 'cancelled', captain_note = n where id = p_order;
  insert into order_events(order_id, status, note) values (p_order, 'cancelled', n);
end $function$;

-- ───────── The delivery captain cancels a pickup request (replaces «إرجاع للإدارة» in the app) ─────────
-- It closes the way an administration rejection does: status 'rejected' (the captain's «ملغى» state), the full held
-- amount returns to her balance, and the reason travels to the console, the pickup history and her phone.
create function public.captain_cancel_withdrawal(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id();
  w naturecare_private.withdrawals; n text := nullif(btrim(coalesce(p_reason, '')), ''); cap text;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id for update;
  if w.id is null or w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
  if w.status <> 'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
  if n is null or length(n) > 300 then raise exception 'اكتب سبب الإلغاء (حتى 300 حرف)'; end if;
  select name into cap from public.captains where id = me;
  update naturecare_private.withdrawals set status = 'rejected', stage_note = n, stage_at = now(), decided_at = now(),
    decided_by = actor, note = 'ألغاه الكابتن ' || cap || ': ' || n where id = p_id;
  perform naturecare_private.ledger_add(w.user_id, null, 'withdrawal_release', w.amount, null, p_id,
    left('ألغى الكابتن طلب القبض — ' || n, 300), actor, 'withdraw-release:' || p_id);
  perform public.notify('admin', null, 'withdrawal', 'warn', 'ألغى الكابتن طلب القبض #' || w.request_no, cap || ': ' || n, null);
  perform naturecare_private.push_withdrawal(w.user_id, w.request_no, 'ألغى الكابتن طلب القبض: ' || n);
end $$;

revoke all on function public.captain_cancel_withdrawal(uuid, text) from public, anon;
grant execute on function public.captain_cancel_withdrawal(uuid, text) to authenticated;

-- ───────── Handing a pickup to a colleague of the same province ─────────
-- The captain who handed it over and his note for the new captain; cleared when the administration reassigns.
alter table naturecare_private.withdrawals
  add column handoff_from uuid references public.captains(id),
  add column handoff_note text check (handoff_note is null or length(handoff_note) <= 300),
  add column handoff_at timestamptz;

-- A captain's province is his warehouse's province, as for peer transfers.
create function naturecare_private.captain_province(p_captain uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select w.province_id from public.captains c join public.warehouses w on w.id = c.warehouse_id where c.id = p_captain
$$;
revoke all on function naturecare_private.captain_province(uuid) from public, anon, authenticated;

-- Who he can hand a pickup to: the other active captains of his province.
create function public.captain_withdrawal_peers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); province uuid;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  province := naturecare_private.captain_province(me);
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
    from public.captains c join public.warehouses w on w.id = c.warehouse_id
    where c.active and c.id <> me and province is not null and w.province_id = province), '[]'::jsonb);
end $$;
revoke all on function public.captain_withdrawal_peers() from public, anon;
grant execute on function public.captain_withdrawal_peers() to authenticated;

create function public.captain_assign_withdrawal(p_id uuid, p_captain uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into w from naturecare_private.withdrawals where id = p_id for update;
  if w.id is null or w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
  if w.status <> 'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
  if n is null or length(n) > 300 then raise exception 'اكتب ملاحظة للكابتن (حتى 300 حرف)'; end if;
  if p_captain is null or p_captain = me or naturecare_private.captain_province(me) is null
    or not exists (select 1 from public.captains c where c.id = p_captain and c.active
      and naturecare_private.captain_province(c.id) = naturecare_private.captain_province(me)) then
    raise exception 'اختر كابتن فعّال آخر من المحافظة نفسها';
  end if;
  -- The new captain starts from «جديد»: the previous captain's stage and its note were his, not the new one's.
  update naturecare_private.withdrawals set captain_id = p_captain, assigned_at = now(), stage = null, stage_note = null,
    stage_at = null, handoff_from = me, handoff_note = n, handoff_at = now() where id = p_id;
  perform public.notify('captain', p_captain, 'withdrawal', 'info',
    'أسند إليك ' || (select name from public.captains where id = me) || ' طلب القبض #' || w.request_no, n, null);
end $$;

-- The pickup history (console) reads a captain's hand-over as «من سامي إلى نور: الملاحظة».
create or replace function naturecare_private.pickup_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.pickup_events(withdrawal_id,actor,kind,detail) values(new.id,public.current_business_auth_id(),
 case when TG_OP='INSERT' then 'created' when new.cancelled_by_owner and not old.cancelled_by_owner then 'cancelled'
 when new.status is distinct from old.status then new.status when new.stage is distinct from old.stage then coalesce(new.stage,'waiting')
 when new.captain_id is distinct from old.captain_id then 'assigned' else 'edited' end,
 case when TG_OP='UPDATE' and new.captain_id is distinct from old.captain_id and new.handoff_at is distinct from old.handoff_at
   and new.handoff_note is not null then
   'من '||coalesce((select name from public.captains where id=new.handoff_from),'')||' إلى '
   ||coalesce((select name from public.captains where id=new.captain_id),'')||': '||new.handoff_note
 else coalesce(new.stage_note,new.note) end);
 return new;
end $$;
revoke all on function public.captain_assign_withdrawal(uuid, uuid, text) from public, anon;
grant execute on function public.captain_assign_withdrawal(uuid, uuid, text) to authenticated;

-- An administration reassignment starts the pickup afresh: the last captain's hand-over note no longer applies.
create or replace function public.earnings_admin_assign_withdrawal(p_id uuid, p_captain uuid) returns void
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
    stage = null, stage_note = null, stage_at = null,
    handoff_from = null, handoff_note = null, handoff_at = null where id = p_id;
  if p_captain is not null and p_captain is distinct from w.captain_id then
    perform public.notify('captain', p_captain, 'withdrawal', 'info', 'طلب قبض مُسند إليك #' || w.request_no,
      naturecare_private.person_name(w.user_id) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
end $$;

-- Both captain lists carry who handed the pickup over and his note.
create or replace function public.captain_withdrawals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id();
begin
 if me is null then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('custody',naturecare_private.captain_custody(me),
  'fees_total',coalesce((select sum(fee) from naturecare_private.withdrawals where delivered_by_captain=me and status='paid'),0),
  'open',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'revision',w.revision,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),
    'phone',coalesce(w.recipient_phone,(select phone from naturecare_private.staff_accounts where user_id=w.user_id)),'recipient_note',w.recipient_note,'area',a.name,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
    'stage',w.stage,'stage_note',nullif(concat_ws(' · ',nullif(w.stage_note,''),case when w.recipient_note is not null then 'ملاحظة التسليم '||w.recipient_note end),''),'requested_at',w.requested_at,'assigned_at',w.assigned_at,
    'handoff_from',(select name from public.captains where id=w.handoff_from),'handoff_note',w.handoff_note) order by w.requested_at)
   from naturecare_private.withdrawals w left join public.delivery_areas a on a.id=w.area_id
   where w.captain_id=me and w.status='pending'),'[]'::jsonb),
  'done',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'revision',w.revision,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'area',a.name,
    'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'delivered_at',w.decided_at,'custody_before',w.custody_before,'custody_after',w.custody_after) order by w.decided_at desc)
   from (select * from naturecare_private.withdrawals where delivered_by_captain=me and status='paid' order by decided_at desc limit 30) w
   left join public.delivery_areas a on a.id=w.area_id),'[]'::jsonb));
end $$;

create or replace function public.captain_pickups(p_state text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  with mine as (
    select w.*, naturecare_private.pickup_state(w.status, w.stage) state from naturecare_private.withdrawals w
    where (w.status = 'paid' and w.delivered_by_captain = me) or (w.status <> 'paid' and w.captain_id = me))
  select jsonb_build_object(
    'custody', naturecare_private.custody_balance(me), 'currency', naturecare_private.currency_label(),
    'counts', (select coalesce(jsonb_object_agg(state, n), '{}'::jsonb) from (select state, count(*) n from mine group by state) c),
    'total', (select count(*) from mine where p_state = 'all' or state = p_state),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'state', w.state, 'revision', w.revision,
        'name', coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)),
        'phone', case when w.status = 'pending' then (select phone from naturecare_private.staff_accounts where user_id = w.user_id) end,
        'area', a.name, 'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee, 'stage', w.stage, 'stage_note', w.stage_note,
        'requested_at', w.requested_at, 'assigned_at', w.assigned_at, 'decided_at', w.decided_at,
        'custody_before', w.custody_before, 'custody_after', w.custody_after,
        'handoff_from', (select name from public.captains where id = w.handoff_from), 'handoff_note', w.handoff_note) order by
        case when w.status = 'pending' then 0 else 1 end, coalesce(w.decided_at, w.requested_at) desc)
      from (select * from mine where p_state = 'all' or state = p_state
        order by case when status = 'pending' then 0 else 1 end, coalesce(decided_at, requested_at) desc
        offset greatest(coalesce(p_offset, 0), 0) limit 50) w
      left join public.delivery_areas a on a.id = w.area_id), '[]'::jsonb)) into result;
  return result;
end $$;


commit;
