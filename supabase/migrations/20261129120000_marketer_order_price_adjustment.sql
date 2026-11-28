-- Approving a captain's price-change request on a marketer-app order.
-- The product's administration price, the supervisor margin and the saved marketer price are never touched.
-- A lower total is taken from the marketer's own profit on the order, spread over the lines by each line's share
-- of that profit and never below zero. A request that raises the price, or lowers it by more than the marketer's
-- profit, cannot be approved (it can still be rejected). Orders of other kinds keep the existing behaviour.

-- One sanctioned change to a saved line: an approved price decision may lower the unit price while the order is
-- open, even if its stock is reserved. Quantity, product and order never change here. Everything else is as before.
create or replace function naturecare_private.protect_app_line() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.orders; snap public.order_price_snapshots;
begin
 select * into o from public.orders where id=old.order_id for update;
 if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;
 if tg_op='UPDATE' and coalesce(current_setting('app.price_decision',true),'')='1'
 and o.status not in ('delivered','cancelled','returned')
 and row(new.order_id,new.product_id,new.qty) is not distinct from row(old.order_id,old.product_id,old.qty)
 and new.unit_price<=old.unit_price and new.list_price<=old.list_price then return new; end if;
 if exists(select 1 from public.stock_reservations where order_id=o.id) or o.status in ('delivered','cancelled','returned') then raise exception 'لا يمكن تعديل بنود طلب محجوز أو مغلق'; end if;
 select * into snap from public.order_price_snapshots where item_id=old.id;
 if tg_op='UPDATE' and row(new.order_id,new.product_id,new.unit_price,new.list_price) is distinct from row(old.order_id,old.product_id,old.unit_price,old.list_price) then raise exception 'سعر وحدة المنتج التاريخي محفوظ'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;

CREATE OR REPLACE FUNCTION public.decide_price_request(p_id uuid, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pr price_requests; o orders; n text := nullif(trim(coalesce(p_note,'')), '');
  target numeric; ratio numeric; s numeric; discount numeric; profit_total numeric; line record; cut numeric;
begin
  if not is_admin() then raise exception 'غير مسموح'; end if;
  -- Order edits, price requests, and approval all take the order lock first.
  select o0.* into o from orders o0 join price_requests p on p.order_id = o0.id
  where p.id = p_id for update of o0;
  if not found then raise exception 'الطلب غير موجود'; end if;
  select * into pr from price_requests where id = p_id and order_id = o.id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if pr.status <> 'pending' then raise exception 'تم البتّ في هذا الطلب مسبقاً'; end if;
  perform set_config('app.skip_edit','1',true);
  if p_approve and o.order_source = 'marketer_app' then
    if o.status not in ('new','assigned','in_delivery','no_answer','closed','other') then
      raise exception 'حالة الطلب تغيّرت ولا يمكن تعديل سعره، ارفض الطلب'; end if;
    target := pr.new_total - o.delivery_fee;
    if target < 0 then raise exception 'الإجمالي المطلوب أقل من أجرة التوصيل'; end if;
    discount := o.items_total - target;
    if discount <= 0 then raise exception 'زيادة السعر على طلب مسوّقة غير معتمدة؛ يمكن رفض الطلب فقط'; end if;
    select coalesce(sum(i.qty * s2.marketer_profit), 0) into profit_total
    from order_items i join order_price_snapshots s2 on s2.item_id = i.id where i.order_id = pr.order_id;
    if discount > profit_total then
      raise exception 'الخصم (%) يتجاوز ربح المسوّقة في هذا الطلب (%)؛ لا يمكن اعتماده', discount, profit_total; end if;
    perform set_config('app.price_decision','1',true);
    -- Each unit loses the same share of its own profit; the price of the product and the supervisor margin stay as saved.
    for line in select i.id, s2.marketer_profit from order_items i join order_price_snapshots s2 on s2.item_id = i.id
      where i.order_id = pr.order_id order by i.id loop
      cut := least(line.marketer_profit, round(discount * line.marketer_profit / profit_total, 2));
      update order_price_snapshots set marketer_profit = marketer_profit - cut where item_id = line.id;
      update order_items set unit_price = unit_price - cut, list_price = list_price - cut where id = line.id;
    end loop;
    select sum(qty * unit_price) into s from order_items where order_id = pr.order_id;
    update orders set price_adjust = target - s, items_total = target, total = pr.new_total,
      list_total = (select sum(qty * list_price) from order_items where order_id = pr.order_id)
      where id = pr.order_id;
    insert into order_events(order_id, status, note) values (pr.order_id, o.status,
      'وافق الإداري على تعديل إجمالي الفاتورة من ' || pr.old_total || ' إلى ' || pr.new_total
      || '؛ خُصم ' || discount || ' من ربح المسوّقة دون تغيير سعر المنتج' || coalesce(' — ملاحظة: ' || n, ''));
  elsif p_approve then
    if o.status not in ('new','assigned','in_delivery','no_answer','closed','other') then
      raise exception 'حالة الطلب تغيّرت ولا يمكن تعديل سعره، ارفض الطلب'; end if;
    target := pr.new_total - o.delivery_fee;
    if target < 0 then raise exception 'الإجمالي المطلوب أقل من أجرة التوصيل'; end if;
    if o.items_total <= 0 then raise exception 'لا يمكن توزيع الفرق على طلب إجمالي منتجاته صفر'; end if;
    ratio := target / o.items_total;
    update order_items set unit_price = round(unit_price * ratio, 2) where order_id = pr.order_id;
    select sum(qty * unit_price) into s from order_items where order_id = pr.order_id;
    update orders set price_adjust = target - s, items_total = target, total = pr.new_total,
      list_total = (select sum(qty * list_price) from order_items where order_id = pr.order_id)
      where id = pr.order_id;
    insert into order_events(order_id, status, note) values (pr.order_id, o.status,
      'وافق الإداري على تعديل إجمالي الفاتورة من ' || pr.old_total || ' إلى ' || pr.new_total || coalesce(' — ملاحظة: ' || n, ''));
  else
    insert into order_events(order_id, status, note) values (pr.order_id, o.status, 'رفض الإداري تعديل الإجمالي' || coalesce(' — السبب: ' || n, ''));
  end if;
  update price_requests set status = case when p_approve then 'approved' else 'rejected' end, admin_note = n, decided_at = now() where id = p_id;
end $function$;

-- The marketer sees each approved discount taken from her profit on an order, with the captain's stated reason.
-- Only the amount, the reason and the date are shown; the administrator's own note stays internal.
create or replace function public.commerce_my_orders() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 return coalesce((select jsonb_agg(v order by v.created_at desc) from (select o.id,o.order_no,o.status,o.customer_name,o.customer_phone,o.customer_address,o.items_total,o.delivery_fee,o.total,o.assignment_reason,o.created_at,
 coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,'qty',i.qty,'unit_price',i.unit_price,'profit',s.marketer_profit))
 from public.order_items i join public.order_price_snapshots s on s.item_id=i.id where i.order_id=o.id),'[]'::jsonb) items,
 coalesce((select jsonb_agg(jsonb_build_object('amount',p.old_total-p.new_total,'reason',p.reason,'decided_at',p.decided_at) order by p.decided_at,p.id)
 from public.price_requests p where p.order_id=o.id and p.status='approved'),'[]'::jsonb) adjustments
 from public.orders o where o.membership_id=member order by o.created_at desc limit 200) v),'[]'::jsonb);
end $$;
