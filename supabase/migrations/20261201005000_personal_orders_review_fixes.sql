-- Review fixes for personal orders paid from the earnings balance (#91). The two earlier migrations stay unchanged.
--  * Return receipts keep the full note; the ledger reason is short (order no., receipt id, at most 300 characters).
--  * A personal order created while its area had no captain is assigned like a marketer order: the area captain,
--    the saved delivery fee, and it appears in the waiting list.
--  * Price changes, reassignment after the stock is reserved and blank-note full returns answer clearly up front.
--  * The purchase label covers partially refunded orders; a wallet fee is never shown as a cash payment, while the
--    captain balance stays exactly the 3.4 custody ledger.
--  * Return receipts are append-only, indexed by line, and a lost-reply retry of a submission returns its order.
begin;
set local lock_timeout = '5s';

-- 2) Ledger reason: the note may be up to 500 characters, the ledger reason at most 300.
create or replace function public.personal_return_submit(p_request uuid,p_order uuid,p_revision text,p_items jsonb,p_note text,p_restock boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); o public.orders; w naturecare_private.personal_orders;
 previous naturecare_private.personal_returns; ctx jsonb; packet jsonb; fingerprint bytea; entry record; person record;
 receipt uuid; refund numeric; wh uuid; all_back boolean; count_items integer; old_build text; old_return text;
begin
 if not public.is_admin() or actor is null then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if p_request is null or p_order is null or p_restock is null then raise exception 'بيانات المرتجع غير مكتملة'; end if;
 if length(btrim(coalesce(p_note,''))) not between 3 and 500 then raise exception 'اكتب سبب المرتجع من 3 إلى 500 حرف'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'اختر منتجات المرتجع وكمياتها'; end if;
 select jsonb_agg(value order by value->>'item_id') into packet from jsonb_array_elements(p_items);
 fingerprint:=sha256(convert_to(jsonb_build_object('order',p_order,'revision',p_revision,'items',packet,'note',btrim(p_note),'restock',p_restock)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('personal-return:'||actor||':'||p_request,0));
 select * into previous from naturecare_private.personal_returns where actor_id=actor and request_id=p_request;
 if previous.id is not null then
  if previous.fingerprint<>fingerprint then raise exception 'معرف المرتجع استُخدم لبيانات مختلفة'; end if;
  return jsonb_build_object('id',previous.id,'order_id',previous.order_id,'amount',previous.amount,'replayed',true);
 end if;
 select * into o from public.orders where id=p_order for update;
 if o.id is null or o.order_source<>'personal_wallet' or o.status<>'delivered' then raise exception 'يمكن إرجاع الطلبات الشخصية المسلّمة فقط'; end if;
 select * into w from naturecare_private.personal_orders where order_id=o.id for update;
 if w.state not in ('paid','partially_refunded') then raise exception 'حالة الدفع لا تسمح بالمرتجع'; end if;
 ctx:=public.personal_return_context(o.id);
 if p_revision is distinct from ctx->>'revision' then raise exception 'تغيّرت كميات المرتجع؛ حدّث المعاينة قبل التأكيد'; end if;
 if (select count(distinct value->>'item_id') from jsonb_array_elements(packet))<>jsonb_array_length(packet) then raise exception 'لا تكرر بند المرتجع'; end if;
 for entry in select * from jsonb_to_recordset(packet) as x(item_id uuid,qty numeric) loop
  if entry.qty is null or entry.qty<>trunc(entry.qty) or entry.qty<1 or entry.qty>10000 then raise exception 'كمية المرتجع يجب أن تكون عدداً صحيحاً موجباً'; end if;
  if not exists(select 1 from public.order_items i where i.id=entry.item_id and i.order_id=o.id and entry.qty<=i.qty-i.wallet_returned_qty) then raise exception 'كمية المرتجع تتجاوز المتبقي أو البند لا يتبع الطلب'; end if;
 end loop;
 select sum(l.unit_price*x.qty) into refund from jsonb_to_recordset(packet) as x(item_id uuid,qty integer)
 join naturecare_private.personal_order_lines l on l.item_id=x.item_id;
 wh:=o.fulfillment_warehouse_id;
 if wh is null then select warehouse_id into wh from public.stock_movements where order_id=o.id and kind='sale' and qty<0 order by created_at,id limit 1; end if;
 if p_restock and wh is null then raise exception 'مصدر المخزون التاريخي غير متاح؛ راجع الجرد قبل اعتماد الإعادة'; end if;
 if p_restock then perform public.lock_stock(array[wh],array(select i.product_id from jsonb_to_recordset(packet) as x(item_id uuid,qty integer) join public.order_items i on i.id=x.item_id)); end if;
 -- Lock all affected balances in UUID order, including the buyer, before posting any movement.
 for person in select user_id from (
  select w.buyer_id user_id union select (s->>'user_id')::uuid
  from jsonb_to_recordset(packet) as x(item_id uuid,qty integer)
  join naturecare_private.personal_order_lines l on l.item_id=x.item_id cross join lateral jsonb_array_elements(l.shares) s
 ) users order by user_id loop perform pg_advisory_xact_lock(61372,hashtext(person.user_id::text)); end loop;
 insert into naturecare_private.personal_returns(order_id,actor_id,request_id,fingerprint,note,restock,amount)
 values(o.id,actor,p_request,fingerprint,btrim(p_note),p_restock,refund) returning id into receipt;
 insert into naturecare_private.personal_return_items(return_id,item_id,qty,unit_price,warehouse_id)
 select receipt,x.item_id,x.qty,l.unit_price,case when p_restock then wh else null end
 from jsonb_to_recordset(packet) as x(item_id uuid,qty integer) join naturecare_private.personal_order_lines l on l.item_id=x.item_id;
 -- The full note stays on the receipt; the statement line names the order and the receipt and fits 300 characters.
 perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_refund',refund,o.id,receipt,
 left('استرداد منتجات من الطلب #'||o.order_no||' · إيصال '||receipt||'؛ أجرة التوصيل المنفذ باقية — '||btrim(p_note),300),actor,'personal:refund-receipt:'||receipt);
 for person in select (s->>'user_id')::uuid user_id,s->>'role' role,sum((s->>'amount')::numeric*x.qty) amount
 from jsonb_to_recordset(packet) as x(item_id uuid,qty integer) join naturecare_private.personal_order_lines l on l.item_id=x.item_id
 cross join lateral jsonb_array_elements(l.shares) s group by 1,2 order by 1,2 loop
  perform naturecare_private.ledger_add(person.user_id,person.role,'order_return',-person.amount,o.id,receipt,
   left('عكس حصة القطع المرتجعة من الطلب #'||o.order_no||' · إيصال '||receipt||' — '||btrim(p_note),300),actor,'personal:return-receipt:'||receipt||':'||person.role||':'||person.user_id);
 end loop;
 if p_restock then
  insert into public.stock(warehouse_id,product_id,qty)
  select wh,i.product_id,sum(x.qty) from naturecare_private.personal_return_items x join public.order_items i on i.id=x.item_id where x.return_id=receipt group by i.product_id
  on conflict(warehouse_id,product_id) do update set qty=public.stock.qty+excluded.qty;
  insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note)
  select wh,i.product_id,sum(x.qty),'return',o.id,'مرتجع شخصي #'||o.order_no||' · إيصال '||receipt
  from naturecare_private.personal_return_items x join public.order_items i on i.id=x.item_id where x.return_id=receipt group by i.product_id;
 end if;
 old_build:=current_setting('naturecare.personal_build',true);old_return:=current_setting('naturecare.personal_return',true);
 perform set_config('naturecare.personal_return',o.id::text,true);perform set_config('naturecare.personal_build',o.id::text,true);
 update public.order_items i set wallet_returned_qty=i.wallet_returned_qty+x.qty
 from naturecare_private.personal_return_items x where x.return_id=receipt and i.id=x.item_id;
 select bool_and(i.wallet_returned_qty=i.qty),sum(x.qty) into all_back,count_items
 from public.order_items i left join naturecare_private.personal_return_items x on x.item_id=i.id and x.return_id=receipt where i.order_id=o.id;
 update naturecare_private.personal_orders set state=case when all_back then 'refunded' else 'partially_refunded' end where order_id=o.id;
 update public.orders set wallet_refunded_total=wallet_refunded_total+refund,status=case when all_back then 'returned' else status end where id=o.id;
 perform set_config('naturecare.personal_build',coalesce(old_build,''),true);perform set_config('naturecare.personal_return',coalesce(old_return,''),true);
 insert into public.order_events(order_id,status,note) values(o.id,case when all_back then 'returned' else 'delivered' end,
  case when all_back then 'مرتجع كامل' else 'مرتجع جزئي' end||' · '||count_items||' قطعة · استرداد '||refund||' · أجرة الكابتن باقية · '||btrim(p_note));
 perform public.notify('captain',o.captain_id,'status','info','مرتجع من الطلب الشخصي #'||o.order_no,'سُجلت القطع المرتجعة في النظام؛ أجرة التوصيل المنفّذ باقية لك ولا تحصيل نقدي من المستلمة.',o.id);
 perform public.notify('admin',null,'order_return','info','مرتجع طلب شخصي #'||o.order_no,'أُعيد '||refund||' إلى الرصيد وعُكست حصص القطع المرتجعة فقط؛ أجرة الكابتن باقية.',o.id);
 return jsonb_build_object('id',receipt,'order_id',o.id,'amount',refund,'all_returned',all_back,'replayed',false);
end $$;

-- 6) A full return of a personal order called with a blank note (the generic console return, older clients) records a
-- standard reason instead of failing on the receipt's note rule.
create or replace function public.return_order(p_order uuid,p_restock boolean default true,p_note text default null) returns void
language plpgsql security definer set search_path='' as $$
declare ctx jsonb; items jsonb; o public.orders;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.order_source is distinct from 'personal_wallet' then perform naturecare_private.return_order_before_personal_partial(p_order,p_restock,p_note);return; end if;
 ctx:=public.personal_return_context(p_order);
 select jsonb_agg(jsonb_build_object('item_id',x->>'item_id','qty',(x->>'remaining_qty')::int)) into items
 from jsonb_array_elements(ctx->'items') x where (x->>'remaining_qty')::int>0;
 perform public.personal_return_submit(gen_random_uuid(),p_order,ctx->>'revision',coalesce(items,'[]'),
  coalesce(nullif(btrim(coalesce(p_note,'')),''),'مرتجع كامل للكميات المتبقية من لوحة الإدارة'),p_restock);
end $$;

-- 3) Assignment keeps the saved fee of a personal order and follows the area captain, like a marketer order.
create or replace function public.assign_order(p_order uuid,p_captain uuid) returns void
language plpgsql security definer set search_path='' as $$declare o public.orders; begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.order_source not in ('marketer_app','personal_wallet') then perform naturecare_private.assign_order(p_order,p_captain); return; end if;
 if o.id is null or o.status not in ('new','assigned','in_delivery','no_answer','closed','other') then raise exception 'لا يمكن إسناد هذا الطلب'; end if;
 if o.order_source='personal_wallet' and exists(select 1 from public.stock_reservations where order_id=o.id) then raise exception 'لا يمكن نقل طلب بعد حجز مخزونه'; end if;
 if p_captain is null or not exists(select 1 from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active
 join public.warehouses w on w.id=c.warehouse_id where a.id=o.area_id and c.id=p_captain) then raise exception 'اختر كابتن المنطقة الفعال والمرتبط بمستودع'; end if;
 update public.orders set captain_id=p_captain,status='assigned',assignment_reason=null where id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,'assigned','إسناد حسب المنطقة مع حفظ أجرة الطلب');
end $$;

create or replace function public.commerce_operations_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('waiting',coalesce((select jsonb_agg(v order by v.created_at) from (
 select o.id,o.order_no,o.area_id,o.customer_name,o.delivery_fee,o.created_at,o.assignment_reason from public.orders o
 where o.order_source in ('marketer_app','personal_wallet') and o.status='new' and o.captain_id is null order by o.created_at limit 200) v),'[]'::jsonb),
 'waiting_count',(select count(*) from public.orders where order_source in ('marketer_app','personal_wallet') and status='new' and captain_id is null),
 'reservations',coalesce((select jsonb_agg(v) from (select r.warehouse_id,r.product_id,sum(r.qty) as reserved,
 coalesce(s.qty,0) as on_hand,coalesce(s.qty,0)-sum(r.qty) as available,count(distinct r.order_id) as orders
 from public.stock_reservations r left join public.stock s on s.warehouse_id=r.warehouse_id and s.product_id=r.product_id
 group by r.warehouse_id,r.product_id,s.qty order by r.warehouse_id,r.product_id limit 200) v),'[]'::jsonb));
end $$;

-- 6) The total of a personal order is the wallet payment already held; a captain cannot request to change it.
create or replace function public.request_price_change(p_order uuid, p_new_total numeric, p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare o public.orders; rid uuid; n text := nullif(trim(coalesce(p_reason,'')), '');
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.captain_id is distinct from public.my_captain_id() then raise exception 'غير مسموح'; end if;
  if o.order_source = 'personal_wallet' then
    raise exception 'الطلب مدفوع من الرصيد بمبالغ محفوظة؛ لا يمكن تعديل إجماليه. للتصحيح تلغيه الإدارة وتعيد صاحبته الطلب'; end if;
  if o.status not in ('assigned','in_delivery','no_answer','closed','other') then raise exception 'لا يمكن طلب تعديل سعر هذا الطلب'; end if;
  if n is null then raise exception 'اكتب سبب طلب التعديل'; end if;
  if p_new_total is null or p_new_total < 0 then raise exception 'مبلغ غير صالح'; end if;
  if p_new_total < o.delivery_fee then raise exception 'الإجمالي المطلوب أقل من أجرة التوصيل'; end if;
  if p_new_total = o.total then raise exception 'الإجمالي المطلوب مطابق للحالي'; end if;
  if exists (select 1 from public.price_requests where order_id = p_order and status = 'pending') then
    raise exception 'يوجد طلب تعديل سعر معلّق لهذا الطلب، انتظر قرار الإداري'; end if;
  insert into public.price_requests(order_id, captain_id, old_total, new_total, reason)
  values (p_order, o.captain_id, o.total, p_new_total, n) returning id into rid;
  insert into public.order_events(order_id, status, note)
  values (p_order, o.status, 'طلب الكابتن تعديل إجمالي الفاتورة من ' || o.total || ' إلى ' || p_new_total || ' — السبب: ' || n);
  return rid;
end $$;

-- 6) A personal order's stock is reserved from the delivering captain's warehouse and its source is fixed; reassigning
-- it then is refused here with the way forward, instead of by the order guard.
create or replace function public.admin_order_reassign(p_order uuid, p_captain uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.captains; old_name text; v_note text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتب سبب الإسناد (3 أحرف على الأقل)'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status in ('delivered', 'cancelled', 'returned') then raise exception 'لا يمكن إسناد طلب مسلّم أو ملغى أو مرتجع'; end if;
  if o.order_source = 'personal_wallet' and exists (select 1 from public.stock_reservations where order_id = o.id) then
    raise exception 'بدأ توصيل الطلب الشخصي وحُجز مخزونه من مستودع كابتنه؛ لا يمكن تغيير الكابتن الآن. ألغِ الطلب ليُفك حجز الرصيد ثم تعيد صاحبته الطلب'; end if;
  select * into c from public.captains where id = p_captain and active and warehouse_id is not null for share;
  if not found then raise exception 'اختر كابتناً فعالاً مرتبطاً بمستودع'; end if;
  if c.id is not distinct from o.captain_id then raise exception 'الطلب مسند لهذا الكابتن'; end if;
  select name into old_name from public.captains where id = o.captain_id;
  if o.order_source = 'marketer_app' then
    if exists (select 1 from public.stock_reservations where order_id = o.id) then
      perform public.lock_stock(array[o.fulfillment_warehouse_id], array(select product_id from public.stock_reservations where order_id = o.id));
      delete from public.stock_reservations where order_id = o.id;
    end if;
    perform set_config('naturecare.order_override', 'reassign:' || o.id::text, true);
    update public.orders set captain_id = c.id, status = 'assigned', fulfillment_warehouse_id = null, assignment_reason = v_note where id = o.id;
    perform set_config('naturecare.order_override', '', true);
  else
    update public.orders set captain_id = c.id, status = 'assigned', assignment_reason = v_note where id = o.id;
  end if;
  insert into public.order_events(order_id, status, note)
  values (o.id, 'assigned', 'أعاد الإداري إسناد الطلب' || coalesce(' من ' || old_name, '') || ' إلى ' || c.name || ' — ' || v_note);
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'order_captain', o.id::text, 'UPDATE', jsonb_build_object('captain_id', o.captain_id, 'status', o.status),
    jsonb_build_object('captain_id', c.id, 'reason', v_note));
end $$;

-- 7) A partially refunded purchase is still a purchase on the statement.
create or replace function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select result||jsonb_build_object('personal_held',coalesce((select sum(amount) from naturecare_private.personal_orders where buyer_id=p_user and state='held'),0),
 'entries',coalesce((select jsonb_agg(e||case when e->>'kind'='personal_order_hold' and w.state in ('paid','partially_refunded','refunded')
 then jsonb_build_object('kind','personal_order_purchase') else '{}'::jsonb end order by n)
 from jsonb_array_elements(result->'entries') with ordinality a(e,n)
 left join naturecare_private.ledger_entries l on l.id=(e->>'id')::bigint and l.user_id=p_user
 left join naturecare_private.personal_orders w on w.order_id=l.order_id),'[]'))
 from(select naturecare_private.statement_json_before_personal(p_user) result) x
$$;

-- 8) Wallet fees settle the captain's due without cash: paid_total counts cash payments and pickup payouts only, and
-- wallet_fees_total (new, last column) holds the fees. balance is unchanged and equals the 3.4 custody ledger.
-- 12) Returned quantities exist on personal orders only, so other orders skip the per-order line lookup.
create or replace view public.captain_balances with (security_invoker = true) as
select c.id as captain_id, c.name,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_total,
  coalesce((select sum(delivery_fee) from orders o where o.captain_id = c.id and o.status = 'delivered' and o.order_source <> 'personal_wallet'), 0) + coalesce((select sum(amount) from captain_payments p where p.captain_id=c.id and p.kind='wallet_fee'),0) as fees_total,
  coalesce((select count(*) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_count,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id and p.kind <> 'wallet_fee'), 0) as paid_total,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0)
   - coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) as balance,
  coalesce((select sum(items_total-wallet_refunded_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as sales_total,
  coalesce((select sum(list_total-case when o.order_source='personal_wallet' then coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0) else 0 end) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as list_total,
  coalesce((select sum(items_total-wallet_refunded_total-list_total+case when o.order_source='personal_wallet' then coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0) else 0 end) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as variance,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id and p.kind = 'wallet_fee'), 0) as wallet_fees_total
from captains c;

create or replace function public.admin_user_details(p_role text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.captains; m public.marketer_memberships; result jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_role = 'captain' then
    select * into c from public.captains where id = p_id;
    if not found then raise exception 'الكابتن غير موجود'; end if;
    return jsonb_build_object('role', 'captain', 'id', c.id, 'user_id', c.auth_user_id, 'name', c.name,
      'phone', coalesce(c.phone, case when c.email ~ '^09[0-9]{8}@' then split_part(c.email, '@', 1) end),
      'login', c.email, 'linked', c.auth_user_id is not null, 'active', c.active, 'created_at', c.created_at,
      'warehouse', (select jsonb_build_object('id', w.id, 'name', w.name, 'main', w.is_main, 'province', coalesce(p.name, w.governorate))
        from public.warehouses w left join public.delivery_provinces p on p.id = w.province_id where w.id = c.warehouse_id),
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'province', p.name, 'fee', a.delivery_fee, 'active', a.active)
        order by p.name, a.name) from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id where a.captain_id = c.id), '[]'::jsonb),
      'account', coalesce((select jsonb_build_object('delivered_total', b.delivered_total, 'fees_total', b.fees_total, 'paid_total', b.paid_total,
        'wallet_fees_total', b.wallet_fees_total, 'due', b.balance, 'delivered', b.delivered_count) from public.captain_balances b where b.captain_id = c.id),
        jsonb_build_object('delivered_total', 0, 'fees_total', 0, 'paid_total', 0, 'wallet_fees_total', 0, 'due', 0, 'delivered', 0)),
      'collections', null,
      'open_orders', (select count(*) from public.orders o where o.captain_id = c.id and o.status not in ('delivered', 'cancelled', 'returned')),
      'payments', coalesce((select jsonb_agg(x order by x.created_at desc) from (select pm.amount, pm.note, pm.created_at, pm.kind from public.captain_payments pm
        where pm.captain_id = c.id order by pm.created_at desc limit 10) x), '[]'::jsonb));
  elsif p_role = 'marketer' then
    select * into m from public.marketer_memberships where id = p_id;
    if not found then
      if not exists (select 1 from naturecare_private.staff_accounts where user_id = p_id and role = 'marketer') then raise exception 'المسوّقة غير موجودة'; end if;
      return (select jsonb_build_object('role', 'marketer', 'id', a.user_id, 'user_id', a.user_id, 'name', a.name, 'phone', a.phone,
        'status', 'no_team', 'province_id', a.province_id, 'province', p.name, 'team', null,
        'balance', naturecare_private.ledger_balance(a.user_id), 'held', naturecare_private.held_amount(a.user_id),
        'orders', jsonb_build_object('total', 0, 'open', 0, 'delivered', 0, 'returned', 0, 'cancelled', 0))
        from naturecare_private.staff_accounts a left join public.delivery_provinces p on p.id = a.province_id where a.user_id = p_id);
    end if;
    return jsonb_build_object('role', 'marketer', 'id', m.id, 'user_id', m.auth_user_id, 'name', m.name, 'phone', m.phone,
      'status', m.status, 'requested_at', m.requested_at, 'decided_at', m.decided_at, 'province_id', m.province_id,
      'province', (select name from public.delivery_provinces where id = m.province_id),
      'team', (select jsonb_build_object('id', t.id, 'name', t.name, 'code', t.join_code, 'active', t.active,
          'supervisor', naturecare_private.person_name(t.supervisor_auth_id), 'supervisor_phone', naturecare_private.login_phone(t.supervisor_auth_id),
          'manager', case when t.manager_id is null then null else naturecare_private.person_name(t.manager_id) end,
          'deputy', case when t.deputy_id is null then null else naturecare_private.person_name(t.deputy_id) end)
        from public.sales_teams t where t.id = m.team_id),
      'balance', case when m.auth_user_id is null then 0 else naturecare_private.ledger_balance(m.auth_user_id) end,
      'held', case when m.auth_user_id is null then 0 else naturecare_private.held_amount(m.auth_user_id) end,
      'orders', (select jsonb_build_object('total', count(*), 'open', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned')),
          'delivered', count(*) filter (where o.status = 'delivered'), 'returned', count(*) filter (where o.status = 'returned'),
          'cancelled', count(*) filter (where o.status = 'cancelled'))
        from public.orders o where o.membership_id = m.id));
  elsif p_role in ('supervisor', 'manager', 'deputy') then
    if not exists (select 1 from naturecare_private.leader_ids(p_role) l where l.id = p_id) then raise exception 'الحساب غير موجود'; end if;
    return jsonb_build_object('role', p_role, 'id', p_id, 'user_id', p_id, 'name', naturecare_private.person_name(p_id),
      'phone', naturecare_private.login_phone(p_id),
      'province_id', (select province_id from naturecare_private.staff_accounts where user_id = p_id),
      'province', (select p.name from naturecare_private.staff_accounts a join public.delivery_provinces p on p.id = a.province_id where a.user_id = p_id),
      'suspended', exists (select 1 from auth.users u where u.id = p_id and u.banned_until > now()),
      'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'code', t.join_code, 'active', t.active,
          'supervisor', naturecare_private.person_name(t.supervisor_auth_id),
          'marketers', (select count(*) from public.marketer_memberships x where x.team_id = t.id and x.status = 'approved'),
          'pending', (select count(*) from public.marketer_memberships x where x.team_id = t.id and x.status = 'pending')) order by t.name)
        from naturecare_private.leader_teams(p_id, p_role) t), '[]'::jsonb),
      'balance', naturecare_private.ledger_balance(p_id), 'held', naturecare_private.held_amount(p_id));
  end if;
  raise exception 'نوع المستخدم غير معروف';
end $$;

create or replace function public.admin_order_trace(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return jsonb_build_object(
    'entries', coalesce((select jsonb_agg(x order by x->>'at', x->>'seq') from (
      select jsonb_build_object('at', e.created_at, 'seq', 1, 'type', 'status', 'status', e.status, 'note', e.note, 'by', e.by_email) x
        from public.order_events e where e.order_id = o.id
      union all
      select jsonb_build_object('at', m.created_at, 'seq', 2, 'type', 'stock', 'kind', m.kind, 'qty', m.qty, 'note', m.note, 'by', m.created_by,
        'warehouse', (select name from public.warehouses where id = m.warehouse_id), 'product', (select name from public.products where id = m.product_id))
        from public.stock_movements m where m.order_id = o.id
      union all
      select jsonb_build_object('at', l.created_at, 'seq', 3, 'type', 'ledger', 'kind', l.kind, 'role', l.role, 'amount', l.amount,
        'person', naturecare_private.person_name(l.user_id), 'note', l.reason)
        from naturecare_private.ledger_entries l where l.order_id = o.id
      union all
      select jsonb_build_object('at', r.created_at, 'seq', 4, 'type', 'price', 'status', 'requested', 'old_total', r.old_total, 'new_total', r.new_total, 'note', r.reason)
        from public.price_requests r where r.order_id = o.id
      union all
      select jsonb_build_object('at', r.decided_at, 'seq', 5, 'type', 'price', 'status', r.status, 'old_total', r.old_total, 'new_total', r.new_total, 'note', r.admin_note)
        from public.price_requests r where r.order_id = o.id and r.decided_at is not null) y), '[]'::jsonb),
    'reserved', coalesce((select jsonb_agg(jsonb_build_object('warehouse', (select name from public.warehouses where id = r.warehouse_id),
        'product', (select name from public.products where id = r.product_id), 'qty', r.qty, 'at', r.created_at) order by r.created_at)
      from public.stock_reservations r where r.order_id = o.id), '[]'::jsonb),
    'collection', jsonb_build_object('captain', (select name from public.captains where id = o.captain_id),
      'counted', o.status = 'delivered', 'owed', case when o.status = 'delivered' then coalesce(o.owed_amount, o.total - coalesce(o.delivery_fee, 0)) end,
      'captain_due', (select b.balance from public.captain_balances b where b.captain_id = o.captain_id),
      'last_payment_at', (select max(p.created_at) from public.captain_payments p where p.captain_id = o.captain_id and p.kind <> 'wallet_fee')));
end $$;

-- 12) Return lines are looked up by order line (restore validation and the item rows of a return).
create index personal_return_items_item on naturecare_private.personal_return_items(item_id);

-- Same result as the earlier check (every order line's returned quantity equals its receipts), evaluated only for
-- lines that carry a returned quantity or a receipt; both exist on personal orders only.
create or replace function naturecare_private.personal_restore_validate() returns void
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.personal_restore_validate_before_partial();
 if exists(select 1 from public.order_items i where i.wallet_returned_qty<>0 and i.wallet_returned_qty<>
  coalesce((select sum(x.qty) from naturecare_private.personal_return_items x where x.item_id=i.id),0))
 or exists(select 1 from naturecare_private.personal_return_items x join public.order_items i on i.id=x.item_id where i.wallet_returned_qty=0)
 or exists(select 1 from naturecare_private.personal_return_items x join naturecare_private.personal_returns r on r.id=x.return_id
  join public.order_items i on i.id=x.item_id join naturecare_private.personal_order_lines l on l.item_id=i.id
  where i.order_id<>r.order_id or x.unit_price<>l.unit_price)
 or exists(select 1 from naturecare_private.personal_returns r where r.amount<>coalesce((select sum(x.qty*x.unit_price) from naturecare_private.personal_return_items x where x.return_id=r.id),0))
 or exists(select 1 from naturecare_private.personal_orders w join public.orders o on o.id=w.order_id where
  o.wallet_refunded_total<>coalesce((select sum(amount) from naturecare_private.personal_returns where order_id=o.id),0)
  or (w.state in ('held','paid','released') and exists(select 1 from public.order_items i where i.order_id=o.id and i.wallet_returned_qty>0))
  or (w.state='refunded' and exists(select 1 from naturecare_private.personal_returns r where r.order_id=o.id) and (o.wallet_refunded_total<>o.items_total or exists(select 1 from public.order_items i where i.order_id=o.id and i.wallet_returned_qty<>i.qty)))
  or (w.state='partially_refunded' and (o.status<>'delivered' or not exists(select 1 from public.order_items i where i.order_id=o.id and i.wallet_returned_qty>0)
  or not exists(select 1 from public.order_items i where i.order_id=o.id and i.wallet_returned_qty<i.qty))))
 then raise exception 'النسخة لا تطابق إيصالات المرتجع الجزئي؛ يلزم استرداد نسخة مالية كاملة متطابقة'; end if;
end $$;

-- 13) Return receipts are append-only, like the earnings ledger. A restore never writes these private tables, and
-- ordinary triggers do not fire under session_replication_role='replica'.
create function naturecare_private.personal_return_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'إيصالات المرتجع لا تُعدَّل ولا تُحذف'; end $$;
create trigger personal_returns_immutable before update or delete on naturecare_private.personal_returns
  for each row execute function naturecare_private.personal_return_immutable();
create trigger personal_return_items_immutable before update or delete on naturecare_private.personal_return_items
  for each row execute function naturecare_private.personal_return_immutable();

-- 14) A retry after a lost reply returns the accepted order before any account check, so a suspended subscription or
-- account change cannot turn an already accepted purchase into a definitive refusal on the device.
create or replace function public.personal_order_submit(p_request uuid,p_revision text,p_team uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); a naturecare_private.staff_accounts; prev public.order_submissions;
 fingerprint bytea; q jsonb; oid uuid; iid uuid; it jsonb; cap uuid; province text; v_total numeric;
begin
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 fingerprint:=sha256(convert_to(jsonb_build_object('kind','personal_wallet','revision',p_revision,'team',p_team,'area',p_area,'customer',p_customer,'items',p_items)::text,'UTF8'));
 if actor is not null then
  perform pg_advisory_xact_lock(hashtextextended('personal-order:'||actor||':'||p_request,0));
  select * into prev from public.order_submissions where actor_id=actor and request_id=p_request;
  if prev.request_id is not null then
   if prev.fingerprint<>fingerprint then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
   if prev.order_id is null then raise exception 'راجعي الإدارة؛ الطلب السابق غير متاح بعد الاستعادة'; end if;
   return prev.order_id;
  end if;
 end if;
 a:=naturecare_private.personal_actor();
 if not coalesce((select personal_orders_enabled from public.commerce_settings where id),false) then raise exception 'الشراء من الرصيد غير مفعل حالياً'; end if;
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120
 or coalesce(p_customer->>'phone','') !~ '^\+?[0-9]{7,16}$'
 or coalesce(length(btrim(p_customer->>'address')),0) not between 3 and 1000
 or length(coalesce(p_customer->>'note',''))>1000 then raise exception 'راجعي اسم المستلمة والموبايل والعنوان'; end if;
 -- Same lock order as ordinary commerce; rates and the financial review cannot change under this submission.
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 q:=naturecare_private.personal_quote(p_team,p_area,p_items);
 if p_revision is distinct from (naturecare_private.personal_public_quote(q)->>'revision') then raise exception 'تغيّر السعر أو الأجرة أو الحصص؛ راجعي الملخص مجدداً'; end if;
 v_total:=(q->>'total')::numeric;
 if v_total<=0 then raise exception 'إجمالي الطلب يجب أن يكون موجباً'; end if;
 perform pg_advisory_xact_lock(61372,hashtext(a.user_id::text));
 if v_total>naturecare_private.ledger_balance(a.user_id) then raise exception 'الرصيد المتاح لا يكفي للمنتجات والتوصيل'; end if;
 insert into public.order_submissions(actor_id,request_id,fingerprint) values(a.user_id,p_request,fingerprint);
 perform set_config('app.order_submission',p_request::text,true);
 cap:=naturecare_private.area_captain(p_area);
 select name into province from public.delivery_provinces where id=(q->>'province_id')::uuid;
 oid:=gen_random_uuid();
 perform set_config('naturecare.personal_build',oid::text,true);
 insert into public.orders(id,customer_name,customer_phone,customer_address,note,governorate,captain_id,status,
 delivery_fee,order_source,province_id,area_id,assignment_reason)
 values(oid,btrim(p_customer->>'name'),p_customer->>'phone',btrim(p_customer->>'address'),nullif(p_customer->>'note',''),province,cap,
 case when cap is null then 'new' else 'assigned' end,(q->>'delivery_fee')::numeric,'personal_wallet',
 (q->>'province_id')::uuid,p_area,case when cap is null then 'بانتظار كابتن المنطقة' end) returning id into oid;
 insert into naturecare_private.personal_orders(order_id,buyer_id,buyer_role,team_id,amount) values(oid,a.user_id,a.role,p_team,v_total);
 perform set_config('naturecare.personal_build',oid::text,true);
 for it in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into iid;
  insert into naturecare_private.personal_order_lines(item_id,product_name,qty,unit_price,admin_price,cost,shares) values(iid,it->>'name',(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'admin_price')::numeric,(it->>'cost')::numeric,it->'shares');
 end loop;
 update public.orders set items_total=(q->>'items_total')::numeric,list_total=(q->>'items_total')::numeric,total=v_total where id=oid;
 perform naturecare_private.ledger_add(a.user_id,a.role,'personal_order_hold',-v_total,oid,p_request,'حجز شراء منتجات وتوصيل من الرصيد',a.user_id,'personal:hold:'||oid);
 update public.order_submissions set order_id=oid where actor_id=a.user_id and request_id=p_request;
 perform set_config('app.order_submission','',true);
 perform set_config('naturecare.personal_build','',true);
 insert into public.order_events(order_id,status,note) values(oid,case when cap is null then 'new' else 'assigned' end,'طلب شخصي مدفوع من الرصيد؛ التحصيل صفر؛ أجرة الكابتن تخصم من مستحق الشركة عند التسليم');
 if cap is not null then
  perform public.notify('captain',cap,'new_order','info','طلب شخصي مدفوع من الرصيد #'||(select order_no from public.orders where id=oid),
  'المستلمة: '||btrim(p_customer->>'name')||E'\nالعنوان: '||btrim(p_customer->>'address')||E'\nالتحصيل النقدي: صفر. أجرتك '||(q->>'delivery_fee')||' تخصم من المستحق عليك للشركة عند التسليم.',oid);
 end if;
 perform public.notify('admin',null,'new_order','info','طلب شخصي من الرصيد',a.name||' · '||a.role||' · الإجمالي '||v_total,oid);
 return oid;
end $$;

revoke all on function naturecare_private.personal_return_immutable(),naturecare_private.statement_json(uuid),
 naturecare_private.personal_restore_validate() from public,anon,authenticated;
revoke all on function public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean),public.return_order(uuid,boolean,text),
 public.assign_order(uuid,uuid),public.commerce_operations_summary(),public.request_price_change(uuid,numeric,text),
 public.admin_order_reassign(uuid,uuid,text),public.admin_user_details(text,uuid),public.admin_order_trace(uuid),
 public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean),public.return_order(uuid,boolean,text),
 public.assign_order(uuid,uuid),public.commerce_operations_summary(),public.request_price_change(uuid,numeric,text),
 public.admin_order_reassign(uuid,uuid,text),public.admin_user_details(text,uuid),public.admin_order_trace(uuid),
 public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
