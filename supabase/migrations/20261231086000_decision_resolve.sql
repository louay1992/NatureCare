-- A captain's question is answered and carried out with one button (idea 3 of the console's development, «الرد والتنفيذ بزر واحد»).
--
-- Why: the console could only write a reply (admin_answer_decision). Whoever answered «نعم، أجّله» then opened the order and
-- did it there: one could be done without the other, the captain got two notices or three for one matter, and two people
-- could answer the same question differently.
--
-- What:
-- 1. admin_decision_resolve(id, action, data, note, request) changes the order, closes the question and tells the captain,
--    in one transaction. A change that is refused sends no reply and leaves nothing.
--      reply       the note alone. The order is not read.
--      keep_price  the amount stays: the reply says which it is.
--      address     {address, map}: map is «keep» or «drop», and required when the order has a map link.
--      price       {total}
--      postpone    {deliver_from, deliver_to, reason, remind_at, confirmed}: confirmed only when the word is true, which the
--                  caller sends when the customer agreed.
--      cancel      {reason}
--    The work is that of the single actions, called and not copied: edit_order, decide_price_request, admin_orders_postpone
--    and cancel_order. Their rules, their refusals, the history and what the marketer and the customer are told are theirs.
--    The reply begins with a line written here from what the order holds afterwards, then the note. The first two need the
--    section of the decisions alone, the others that of the orders too. A question that is no longer open is refused with who
--    answered and what (in words, and as JSON in the error's details). The same request again returns the first answer.
-- 2. One notice: while the order changes, public.notify leaves out the change's own notices to the captain who asked, of
--    that order alone (its kinds are named there), and the notice to the administration that he asked for an amount he did
--    not. Those that wait for the end of the transaction run before it is lifted. Every other notice goes out as before.
-- 3. An order that ended, or is no longer with the captain who asked, is not changed from here: he would be told an address
--    that is not his any more, and the one who has it would not know why.
-- 4. admin_decision_detail keeps its fields and gains «resolution», what was done, and «order», for the accounts that read
--    orders: the address, the map link, the appointment, whether it can be changed, and for the amount the marketer's profit
--    and the lowest that is accepted. order_price_limits holds the profit: decide_price_request reads it from there now, so
--    the amount that is shown and the one that is checked are one.
-- 5. admin_decisions(status, sort, after, limit): the oldest first, page by page. A page begins after a row and not after a
--    number of rows, because the rows before it leave the list as they are answered. None of its arguments has a default, so
--    the call of before can only mean the function of before, which is not touched. One index serves the list and its counts.
--
-- Locks: the question, then its order with order_step_lock (20261231035000), which never waits long with something in its
-- hands. admin_answer_decision takes them in this order too. The captain waits for neither: his application writes on a
-- question once it is answered, and his order is held for the change alone (tests/decision-resolve-concurrency.cjs).
--
-- To go back: run the last block of this file with the values of «old» and «new» exchanged, then
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_decision_resolve';
--   drop function public.admin_decision_resolve(uuid, text, jsonb, text, uuid);
--   drop function public.admin_decisions(text, text, uuid, integer);
--   drop function naturecare_private.decision_order(naturecare_private.order_decisions, public.orders);
--   drop function naturecare_private.decision_block(naturecare_private.order_decisions, public.orders);
--   drop function naturecare_private.decision_row(naturecare_private.order_decisions);
--   drop function naturecare_private.decision_time(text);
--   drop function naturecare_private.order_price_limits(public.orders);
--   drop index naturecare_private.order_decisions_list;
--   drop index naturecare_private.order_decisions_request;
--   alter table naturecare_private.order_decisions drop column resolve_request, drop column resolve_asked, drop column resolve_answer;
-- The orders and the replies keep what was done. What is lost is which action a reply came with, and a request sent again
-- after a lost reply is no longer known.

-- What a request asked, by whom, and what it was answered.
alter table naturecare_private.order_decisions add column resolve_request uuid, add column resolve_asked jsonb, add column resolve_answer jsonb;
create unique index order_decisions_request on naturecare_private.order_decisions(resolve_request) where resolve_request is not null;
create index order_decisions_list on naturecare_private.order_decisions(status, created_at, id);

-- How far the total of an order can go down: to the marketer's whole profit on her order, else to the delivery alone. The
-- amounts of the lines are items_total, and total = items_total + delivery_fee - discount - delivery_discount.
create function naturecare_private.order_price_limits(o public.orders, out profit numeric, out lowest numeric)
language sql stable security definer set search_path = '' as $$
  select x.profit, greatest(o.items_total - coalesce(x.profit, o.items_total), 0) + o.delivery_fee - o.discount - o.delivery_discount
    from (select case when o.order_source = 'marketer_app' then (select coalesce(sum(i.qty * s.marketer_profit), 0)
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id) end profit) x
$$;

-- Why the order of a question is not changed from here; null when it can be.
create function naturecare_private.decision_block(d naturecare_private.order_decisions, o public.orders) returns text
language sql stable security definer set search_path = '' as $$
  select case when o.status = 'delivered' then 'سُلّم الطلب، فلا يتغيّر. يمكن الرد فقط'
    when o.status = 'cancelled' then 'أُلغي الطلب، فلا يتغيّر. يمكن الرد فقط'
    when o.status = 'returned' then 'أُرجع الطلب، فلا يتغيّر. يمكن الرد فقط'
    when o.captain_id is null then 'الطلب الآن بلا كابتن، فلا يتغيّر من هنا. يمكن الرد فقط'
    when o.captain_id <> d.captain_id then 'الطلب الآن مع الكابتن ' || (select c.name from public.captains c where c.id = o.captain_id)
      || '، فلا يتغيّر من هنا. يمكن الرد فقط' end
$$;

-- A row of the list, with the fields it always had.
create function naturecare_private.decision_row(d naturecare_private.order_decisions) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.decision_json(d) || jsonb_build_object('captain', c.name, 'customer', o.customer_name, 'total', o.total, 'order_status', o.status)
    from public.captains c, public.orders o where c.id = d.captain_id and o.id = d.order_id
$$;

-- What the change needs before the press. The press asks again: a rule that is not here (a transfer that is being checked, a
-- fast delivery that is paid for) refuses there, in its own words.
create function naturecare_private.decision_order(d naturecare_private.order_decisions, o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.console_can_access('orders', false) then (
    select jsonb_build_object('address', o.customer_address, 'map_url', o.map_url, 'can_change', w.why is null, 'why', w.why,
        'appointment', (select jsonb_build_object('deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed is true)
          from naturecare_private.order_followups f where f.order_id = o.id and f.kind = 'postpone' and f.status = 'open' limit 1),
        'price', jsonb_build_object('total', o.total, 'profit', l.profit, 'lowest', l.lowest, 'only_down', o.order_source = 'marketer_app',
          'can_change', p.why is null, 'why', p.why,
          'asked', (select r.new_total from public.price_requests r where r.order_id = o.id and r.status = 'pending')))
      from naturecare_private.order_price_limits(o) l
        cross join lateral (select case when d.status <> 'open' then 'سبق الرد على هذا الطلب'
          else coalesce(naturecare_private.decision_block(d, o),
            case when not public.console_can_access('orders', true) then 'لا صلاحية لتعديل الطلبات. يمكن الرد فقط' end) end why) w
        cross join lateral (select case when w.why is not null then w.why
          when o.entry_channel = 'customer' then 'أكّد الزبون مبلغ هذا الطلب، فلا يُعدَّل'
          when o.order_source = 'personal_wallet' then 'الطلب مدفوع من الرصيد، فلا يُعدَّل مبلغه'
          when l.profit <= 0 then 'لم يبقَ للمسوّقة ربح يُخفَّض منه المبلغ'
          when o.items_total <= 0 then 'لا مبلغ للمنتجات في هذا الطلب' end why) p) end
$$;

-- An exact moment as the console sends it («2026-12-29T07:00:00.000Z»); null for anything else. The database would read
-- words like «tomorrow» as well.
create function naturecare_private.decision_time(p_text text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  if p_text ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$' then return p_text::timestamptz; end if;
  return null;
exception when datetime_field_overflow or invalid_datetime_format or invalid_time_zone_displacement_value then return null;
end $$;

create function public.admin_decision_resolve(p_id uuid, p_action text, p_data jsonb, p_note text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d naturecare_private.order_decisions; o public.orders; was public.orders; f naturecare_private.order_followups; pr public.price_requests;
  me uuid := public.current_business_auth_id(); data jsonb := coalesce(p_data, '{}'); said text := nullif(btrim(p_note), '');
  changes boolean := p_action in ('address', 'price', 'postpone', 'cancel');
  asked jsonb; place text; map text; amount numeric; since timestamptz; until timestamptz; remind timestamptz; agreed boolean; why text;
  step jsonb; line text; change jsonb; result jsonb;
begin
  if public.is_admin() is not true or public.console_can_access('decisions', true) is not true then
    raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if p_action is null or not (changes or p_action in ('reply', 'keep_price')) then
    raise sqlstate 'PT400' using message = 'إجراء غير معروف'; end if;
  if changes and public.console_can_access('orders', true) is not true then
    raise sqlstate 'PT403' using message = 'لا صلاحية لتعديل الطلبات. يمكن الرد فقط'; end if;
  if p_request is null then raise sqlstate 'PT400' using message = 'معرف العملية مطلوب'; end if;
  if jsonb_typeof(data) <> 'object' or length(data::text) > 4000 then raise sqlstate 'PT400' using message = 'بيانات الإجراء غير صالحة'; end if;

  if p_action = 'reply' then
    if said is null then raise sqlstate 'PT400' using message = 'نص الرد مطلوب'; end if;
    if length(said) > 1000 then raise sqlstate 'PT400' using message = 'نص الرد أطول من 1000 حرف'; end if;
  elsif length(said) > 400 then raise sqlstate 'PT400' using message = 'الملاحظة أطول من 400 حرف'; end if;
  if p_action = 'address' then
    place := nullif(btrim(data ->> 'address'), ''); map := data ->> 'map';
    if place is null then raise sqlstate 'PT400' using message = 'العنوان الصحيح مطلوب'; end if;
    if length(place) > 500 then raise sqlstate 'PT400' using message = 'العنوان أطول من 500 حرف'; end if;
  elsif p_action = 'price' then
    if jsonb_typeof(data -> 'total') = 'number' then amount := round((data ->> 'total')::numeric, 2); end if;
    if amount is null or amount < 0 then raise sqlstate 'PT400' using message = 'المبلغ الجديد مطلوب'; end if;
  elsif p_action = 'postpone' then
    since := naturecare_private.decision_time(data ->> 'deliver_from'); until := naturecare_private.decision_time(data ->> 'deliver_to');
    remind := naturecare_private.decision_time(data ->> 'remind_at'); agreed := coalesce(data -> 'confirmed' = 'true'::jsonb, false);
    if since is null or until is null then raise sqlstate 'PT400' using message = 'بداية الموعد ونهايته مطلوبتان'; end if;
    if remind is null and data ->> 'remind_at' is not null then raise sqlstate 'PT400' using message = 'موعد التذكير غير صالح'; end if;
  elsif p_action = 'cancel' then
    why := nullif(btrim(data ->> 'reason'), '');
    if why is null then raise sqlstate 'PT400' using message = 'سبب الإلغاء مطلوب'; end if;
    if length(why) > 500 then raise sqlstate 'PT400' using message = 'سبب الإلغاء أطول من 500 حرف'; end if;
  end if;
  asked := jsonb_build_object('by', me, 'action', p_action, 'data', data, 'note', said);

  -- Two answers at once: the second waits here for the first to end, and reads it.
  select * into d from naturecare_private.order_decisions where id = p_id for update;
  if d.id is null then raise sqlstate 'PT404' using message = 'طلب القرار غير موجود'; end if;
  if d.resolve_request = p_request and d.resolve_asked ->> 'by' = me::text then
    if d.resolve_asked is distinct from asked then raise sqlstate 'PT409' using message = 'معرف العملية استُخدم لبيانات مختلفة'; end if;
    return d.resolve_answer;
  end if;
  if d.status <> 'open' then
    raise sqlstate 'PT409' using message = coalesce('سبق الرد من ' || d.answered_by_name, 'سبق الرد على هذا الطلب')
        || coalesce(': ' || left(replace(d.answer, E'\n', ' · '), 200), ''),
      detail = jsonb_build_object('status', d.status, 'answered_by', d.answered_by_name, 'answered_at', d.answered_at, 'answer', d.answer,
        'action', d.resolve_answer ->> 'action')::text;
  end if;
  if exists (select 1 from naturecare_private.order_decisions x where x.resolve_request = p_request) then
    raise sqlstate 'PT409' using message = 'معرف العملية استُخدم لبيانات مختلفة'; end if;

  if p_action <> 'reply' then
    begin
      perform naturecare_private.order_step_lock(array[d.order_id], null, p_action = 'cancel');
    exception when sqlstate 'PT409' then
      raise sqlstate 'PT409' using message = 'الطلب قيد التعديل الآن؛ إعادة المحاولة بعد لحظات';
    end;
    select * into o from public.orders where id = d.order_id;
    if naturecare_private.decision_block(d, o) is not null then
      raise sqlstate 'PT409' using message = naturecare_private.decision_block(d, o); end if;
    was := o;
  end if;

  begin
    if changes then perform set_config('naturecare.decision_change', d.order_id || ':' || d.captain_id, true); end if;

    if p_action = 'keep_price' then
      line := 'يبقى المبلغ ' || public.fmt_money(o.total) || '.';
      change := jsonb_build_object('total', o.total);

    elsif p_action = 'address' then
      if o.map_url is null then map := null;
      elsif map is null or map not in ('keep', 'drop') then
        raise sqlstate 'PT400' using message = 'اختيار إبقاء رابط الموقع القديم أو حذفه مطلوب'; end if;
      if place = o.customer_address and map is distinct from 'drop' then
        raise sqlstate 'PT409' using message = 'هذا هو العنوان المسجّل؛ لم يتغيّر شيء'; end if;
      perform public.edit_order(o.id, jsonb_build_object('address', place) || case when map = 'drop' then '{"map_url": null}'::jsonb else '{}' end, null);
      select * into o from public.orders where id = d.order_id;
      line := case when o.customer_address is distinct from was.customer_address then 'العنوان الجديد: ' else 'العنوان كما هو: ' end || o.customer_address
        || case when was.map_url is null then '' when o.map_url is null then E'\nحُذف رابط الموقع القديم.' else E'\nرابط الموقع القديم باقٍ.' end;
      change := jsonb_build_object('address_before', was.customer_address, 'address', o.customer_address, 'map_url', o.map_url, 'map', map);

    elsif p_action = 'price' then
      if amount = o.total then raise sqlstate 'PT409' using message = 'هذا هو المبلغ المسجّل؛ لم يتغيّر شيء'; end if;
      -- An amount is changed by deciding a request for it. The captain's own waiting request is the one, when it asks for the
      -- same amount; one that asks for another is answered no, because the order can have one waiting only.
      select * into pr from public.price_requests where order_id = o.id and status = 'pending';
      if pr.new_total <> amount then
        perform public.decide_price_request(pr.id, false, 'حُدّد مبلغ آخر في الرد على طلب القرار');
        pr := null;
      end if;
      if pr.id is null then
        insert into public.price_requests(order_id, captain_id, old_total, new_total, reason)
          values (o.id, d.captain_id, o.total, amount, d.note) returning * into pr;
      end if;
      perform public.decide_price_request(pr.id, true, null);
      select * into o from public.orders where id = d.order_id;
      line := 'المبلغ الجديد ' || public.fmt_money(o.total) || '.';
      change := jsonb_build_object('total_before', was.total, 'total', o.total);

    elsif p_action = 'postpone' then
      select * into f from naturecare_private.order_followups where order_id = o.id and kind = 'postpone' and status = 'open';
      step := public.admin_orders_postpone(array[o.id], since, until, gen_random_uuid(), coalesce(data ->> 'reason', 'other'), null, remind, agreed)
        -> 'results' -> 0;
      if step ->> 'state' = 'already' then
        raise sqlstate 'PT409' using message = 'الطلب مؤجل إلى هذا الموعد؛ لم يتغيّر شيء';
      elsif step ->> 'state' <> 'done' then raise sqlstate 'PT409' using message = step ->> 'reason'; end if;
      line := case when f.deliver_from = since and f.deliver_to = until then 'تأكد موعد التوصيل: ' else 'أُجّل التوصيل إلى ' end;
      select * into f from naturecare_private.order_followups where order_id = o.id and kind = 'postpone' and status = 'open';
      line := line || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.'
        || case when f.confirmed is true then E'\nوافق الزبون على الموعد.' else '' end;
      change := jsonb_build_object('deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'remind_at', f.due_at, 'confirmed', f.confirmed is true);

    elsif p_action = 'cancel' then
      perform public.cancel_order(o.id, why);
      select * into o from public.orders where id = d.order_id;
      line := 'أُلغي الطلب. السبب: ' || o.captain_note;
      change := jsonb_build_object('reason', o.captain_note);
    end if;

    if changes then
      -- What waits for the end of the transaction runs here: its refusal is a refusal of the change, and its notice is one of it.
      set constraints all immediate;
      set constraints all deferred;
      perform set_config('naturecare.decision_change', '', true);
    end if;

    d.answer := concat_ws(E'\n', line, said); d.status := 'closed'; d.answered_by := me; d.answered_at := now();
    d.answered_by_name := coalesce((select coalesce(nullif(a.name, ''), a.email) from public.admins a where a.auth_user_id = me limit 1), 'الإدارة');
    result := naturecare_private.decision_row(d) || jsonb_build_object('action', p_action, 'line', line, 'reply_note', said, 'change', change);
    update naturecare_private.order_decisions set answer = d.answer, status = d.status, answered_by = d.answered_by, answered_at = d.answered_at,
      answered_by_name = d.answered_by_name, resolve_request = p_request, resolve_asked = asked, resolve_answer = result where id = d.id;
    perform public.notify('captain', d.captain_id, 'decision_answer', case when p_action = 'cancel' then 'danger' when changes then 'warning' else 'info' end,
      'رد الإدارة', format('الطلب #%s: %s', result ->> 'order_no', left(d.answer, 400)), d.order_id);
  exception when others then
    if sqlstate ~ '^(40|53|55|57|PT)' then raise; end if;
    raise sqlstate 'PT409' using message = naturecare_private.order_step_refusal(sqlstate, sqlerrm);
  end;
  return result;
end $$;

-- p_status: open, answered, closed or all. p_sort: oldest or newest. p_after: the last row of the page before, null for the
-- first page. p_limit: 1 to 100. The answer is that of the function of before, with «more».
create function public.admin_decisions(p_status text, p_sort text, p_after uuid, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[]; last naturecare_private.order_decisions; way text := case p_sort when 'oldest' then 'asc' when 'newest' then 'desc' end;
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if p_status is null or p_status not in ('open', 'answered', 'closed', 'all') then raise sqlstate 'PT400' using message = 'حالة غير معروفة'; end if;
  if way is null then raise sqlstate 'PT400' using message = 'ترتيب غير معروف'; end if;
  if p_limit is null or p_limit not between 1 and 100 then raise sqlstate 'PT400' using message = 'عدد الأسطر بين 1 و100'; end if;
  if p_after is not null then
    select * into last from naturecare_private.order_decisions where id = p_after;
    if last.id is null then raise sqlstate 'PT400' using message = 'بداية الصفحة غير موجودة'; end if;
  end if;
  execute format('select array(select x.id from naturecare_private.order_decisions x where %s and %s order by x.created_at %s, x.id %s limit $4)',
      case when p_status = 'all' then 'true' else 'x.status = $1' end,
      case when p_after is null then 'true' when way = 'asc' then '(x.created_at, x.id) > ($2, $3)' else '(x.created_at, x.id) < ($2, $3)' end, way, way)
    into ids using p_status, last.created_at, last.id, p_limit + 1;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(c.status, c.n), '{}'::jsonb)
      from (select x.status, count(*) n from naturecare_private.order_decisions x group by x.status) c),
    'more', cardinality(ids) > p_limit,
    'rows', (select coalesce(jsonb_agg(naturecare_private.decision_row(d) order by x.n), '[]'::jsonb)
      from unnest(ids[1:p_limit]) with ordinality x(id, n) join naturecare_private.order_decisions d on d.id = x.id));
end $$;

revoke all on function naturecare_private.order_price_limits(public.orders), naturecare_private.decision_block(naturecare_private.order_decisions, public.orders),
  naturecare_private.decision_row(naturecare_private.order_decisions), naturecare_private.decision_time(text),
  naturecare_private.decision_order(naturecare_private.order_decisions, public.orders) from public, anon, authenticated;
revoke all on function public.admin_decision_resolve(uuid, text, jsonb, text, uuid), public.admin_decisions(text, text, uuid, integer) from public, anon;
grant execute on function public.admin_decision_resolve(uuid, text, jsonb, text, uuid), public.admin_decisions(text, text, uuid, integer) to authenticated;
-- The orders section is asked for inside it, by the actions that need it. admin_decisions has its line by name already.
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_decision_resolve', 'decisions', true);

do $migration$
declare src text;
  place text[] := array['public.notify(text,uuid,text,text,text,text,uuid)', 'public.admin_decision_detail(uuid)',
    'public.decide_price_request(uuid,boolean,text)'];
  old text[] := array[
    $q$ if p_aud='captain' and p_cap is null then return; end if;$q$,
    $q$o.status not in ('delivered', 'cancelled', 'returned'))
    from naturecare_private.order_decisions d$q$,
    $q$select coalesce(sum(i.qty * s2.marketer_profit), 0) into profit_total
    from order_items i join order_price_snapshots s2 on s2.item_id = i.id where i.order_id = pr.order_id;$q$];
  new text[] := array[
    $q$ if p_aud='captain' and p_cap is null then return; end if;
 -- The order of a captain's question is changing by the answer to it (admin_decision_resolve): the answer is his one notice.
 if p_order::text=split_part(current_setting('naturecare.decision_change',true),':',1) and (p_aud='admin' and p_kind='price_request'
  or p_aud='captain' and p_cap::text=split_part(current_setting('naturecare.decision_change',true),':',2)
   and p_kind in ('order_edit','order_revision','price_decision','order','status')) then return; end if;$q$,
    $q$o.status not in ('delivered', 'cancelled', 'returned'),
    'resolution', case when d.resolve_answer is not null then jsonb_build_object('action', d.resolve_answer -> 'action',
      'line', d.resolve_answer -> 'line', 'reply_note', d.resolve_answer -> 'reply_note', 'change', d.resolve_answer -> 'change') end,
    'order', naturecare_private.decision_order(d, o))
    from naturecare_private.order_decisions d$q$,
    $q$profit_total := (naturecare_private.order_price_limits(o)).profit;$q$];
begin
  for i in 1 .. cardinality(place) loop
    src := pg_get_functiondef(place[i]::regprocedure);
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then
      raise exception 'unexpected definition of %', place[i]; end if;
    execute replace(src, old[i], new[i]);
  end loop;
end $migration$;

notify pgrst, 'reload schema';
