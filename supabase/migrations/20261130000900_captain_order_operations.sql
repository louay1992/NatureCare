-- Captain 3.1.0 operations (owner decisions of 29 Nov 2026):
--  * Restore from cancellation: the holding captain (or the administration) brings a cancelled order back. It is
--    shown as "restored from cancellation" until it moves on, and is then handled like any other order (it can be
--    started, delivered and handed to another captain). Marketer-app orders included; their stock is reserved again
--    when delivery starts.
--  * Hand an order to another captain of the same governorate, in every status except delivered (and the closed
--    cancelled/returned states). The sender stays responsible until the receiver accepts; the receiver accepts or
--    rejects; the sender can withdraw a pending offer. When both captains use the same warehouse a reservation is
--    kept; otherwise it is released and the order waits for the new captain to start delivery from his stock.
--  * Edit order lines: change quantities or remove products at their saved prices, and add products. On a
--    marketer-app order an added product is priced at the marketer's price plus HER saved profit for that product;
--    without a valid saved profit it waits for her approval (she chooses a profit within the ceiling, zero included,
--    or rejects). Reservations follow the change under the shared stock locks.
-- Pending offers and pending price approvals expire when the order closes or changes hands.

begin;
set local lock_timeout = '5s';

alter table public.orders add column restored_at timestamptz;

-- 1) The transition guard learns two sanctioned paths: 'restore:<id>' and 'handoff:<id>'.
create or replace function naturecare_private.marketer_order_transition() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; held bigint; available bigint;
  override text := coalesce(current_setting('naturecare.order_override', true), '');
  moving boolean; reassigning boolean; restoring boolean; handing boolean;
begin
 if old.order_source<>'marketer_app' then return new; end if;
 moving := override = 'member:' || old.id::text;
 reassigning := override = 'reassign:' || old.id::text;
 restoring := override = 'restore:' || old.id::text;
 handing := override = 'handoff:' || old.id::text;
 if old.fulfillment_warehouse_id is not null and new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id
  and not ((reassigning or restoring) and new.fulfillment_warehouse_id is null) then raise exception 'مصدر المخزون التاريخي محفوظ'; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status
  and not (old.status='delivered' and new.status='returned')
  and not (restoring and old.status='cancelled' and new.status in ('new','assigned')) then raise exception 'الطلب مغلق؛ استخدم مسار تسوية معتمد'; end if;
 if row(new.order_source,new.province_id,new.area_id,new.governorate,new.delivery_fee)
 is distinct from row(old.order_source,old.province_id,old.area_id,old.governorate,old.delivery_fee)
 or (not moving and row(new.membership_id,new.marketer_id) is distinct from row(old.membership_id,old.marketer_id)) then
  raise exception 'بيانات الطلب المالية والتغطية محفوظة؛ استخدم مسار تعديل متوافق'; end if;
 if new.status='returned' and old.status<>'returned' and old.status<>'delivered' then raise exception 'يمكن إرجاع الطلبات المُسلَّمة فقط'; end if;
 if exists(select 1 from public.stock_reservations where order_id=old.id) and (new.captain_id is distinct from old.captain_id or new.status='assigned' and old.status<>'assigned')
  and not (handing and new.status is not distinct from old.status and new.captain_id is not null
   and exists(select 1 from public.captains c where c.id=new.captain_id and c.active and c.warehouse_id=old.fulfillment_warehouse_id)) then
  raise exception 'لا يمكن نقل طلب بعد حجز مخزونه'; end if;
 if new.captain_id is distinct from old.captain_id and new.captain_id is not null and not reassigning and not handing and not exists(select 1 from public.delivery_areas a
  join public.captains c on c.id=a.captain_id and c.active join public.warehouses w on w.id=c.warehouse_id where a.id=old.area_id and c.id=new.captain_id) then
  raise exception 'الكابتن لا يطابق تغطية المنطقة الحالية'; end if;
 if new.status='in_delivery' and not exists(select 1 from public.stock_reservations where order_id=old.id) then
  select c.warehouse_id into wh from public.captains c where c.id=new.captain_id and c.active for share;
  if wh is null then raise exception 'اربط كابتنًا فعالًا بمستودع أولًا'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.order_items where order_id=old.id));
  for need in select product_id,sum(qty)::integer qty from public.order_items where order_id=old.id group by product_id order by product_id loop
   select coalesce(sum(qty),0) into held from public.stock_reservations where warehouse_id=wh and product_id=need.product_id;
   select qty into available from public.stock where warehouse_id=wh and product_id=need.product_id;
   if coalesce(available,0)-held<need.qty then raise exception 'الكمية المتاحة غير كافية لحجز الطلب'; end if;
   insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(old.id,wh,need.product_id,need.qty);
  end loop;
  new.fulfillment_warehouse_id:=wh;
 elsif new.status='delivered' and old.status<>'delivered' then
  wh:=old.fulfillment_warehouse_id;
  if wh is null or not exists(select 1 from public.stock_reservations where order_id=old.id) then raise exception 'انقل الطلب إلى قيد التوصيل لحجز مخزونه أولًا'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.stock_reservations where order_id=old.id));
  for need in delete from public.stock_reservations where order_id=old.id returning product_id,qty loop
   update public.stock set qty=qty-need.qty where warehouse_id=wh and product_id=need.product_id;
   if not found then raise exception 'سجل المخزون المحجوز غير موجود'; end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note) values(wh,need.product_id,-need.qty,'sale',old.id,'تحويل الحجز إلى تسليم');
  end loop;
 elsif new.status='cancelled' and old.status<>'cancelled' then
  perform public.lock_stock(array[old.fulfillment_warehouse_id],array(select product_id from public.stock_reservations where order_id=old.id));
  delete from public.stock_reservations where order_id=old.id;
 end if;
 return new;
end $$;

-- 2) Saved lines: a captain's sanctioned edit ('app.captain_edit' = the order id) may change a quantity or remove a
--    line while the order is open, even when its stock is reserved. Prices, product and order never change here.
create or replace function naturecare_private.protect_app_line() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.orders; snap public.order_price_snapshots;
begin
 select * into o from public.orders where id=old.order_id for update;
 if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;
 if tg_op='UPDATE' and coalesce(current_setting('app.price_decision',true),'')='1'
 and o.status not in ('delivered','cancelled','returned')
 and row(new.order_id,new.product_id,new.qty) is not distinct from row(old.order_id,old.product_id,old.qty)
 and new.unit_price<=old.unit_price and new.list_price<=old.list_price then return new; end if;
 if coalesce(current_setting('app.captain_edit',true),'')=o.id::text and o.status in ('assigned','in_delivery','no_answer','closed','other') then
  if tg_op='DELETE' then return old; end if;
  if row(new.order_id,new.product_id,new.unit_price,new.list_price) is not distinct from row(old.order_id,old.product_id,old.unit_price,old.list_price) then return new; end if;
 end if;
 if exists(select 1 from public.stock_reservations where order_id=o.id) or o.status in ('delivered','cancelled','returned') then raise exception 'لا يمكن تعديل بنود طلب محجوز أو مغلق'; end if;
 select * into snap from public.order_price_snapshots where item_id=old.id;
 if tg_op='UPDATE' and row(new.order_id,new.product_id,new.unit_price,new.list_price) is distinct from row(old.order_id,old.product_id,old.unit_price,old.list_price) then raise exception 'سعر وحدة المنتج التاريخي محفوظ'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;

-- 3) Restore from cancellation.
create or replace function public.restore_order(p_order uuid, p_note text default null)
returns void language plpgsql security definer set search_path='' as $$
declare o public.orders; n text := nullif(btrim(coalesce(p_note,'')),''); ns text;
begin
 select * into o from public.orders where id=p_order for update;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 if not (public.is_admin() or coalesce(o.captain_id=public.my_captain_id(),false)) then raise exception 'غير مسموح'; end if;
 if o.status<>'cancelled' then raise exception 'يمكن استرجاع الطلبات الملغية فقط'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 ns := case when o.captain_id is null then 'new' else 'assigned' end;
 perform set_config('naturecare.order_override','restore:'||o.id::text,true);
 update public.orders set status=ns, captain_note=null, restored_at=now(), fulfillment_warehouse_id=null where id=p_order;
 perform set_config('naturecare.order_override','',true);
 insert into public.order_events(order_id,status,note) values(p_order,ns,'استرجاع من الإلغاء'||coalesce(' — '||n,''));
end $$;

-- 4) Marketer push helper (lock-screen safe: order number and a short label).
create function naturecare_private.push_marketer_order(p_order uuid, p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders; owner uuid; u text; sec text;
begin
 select * into o from public.orders where id=p_order;
 if o.membership_id is null then return; end if;
 select m.auth_user_id into owner from public.marketer_memberships m where m.id=o.membership_id;
 if owner is null or not exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope='marketer' and d.user_id=owner) then return; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return; end if;
 begin
  perform net.http_post(url := u,
   body := jsonb_build_object('marketer_user',owner,'order_id',o.id,'tag','m'||o.id,'title','تحديث طلبك رقم '||o.order_no,'body',p_body),
   headers := jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null;
 end;
end $$;

-- 5) Hand-offs between captains.
create table naturecare_private.order_handoffs (
 id uuid primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 from_captain uuid not null references public.captains(id),
 to_captain uuid not null references public.captains(id),
 note text check (note is null or length(note) <= 500),
 status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn','expired')),
 outcome text check (outcome is null or outcome in ('kept','moved','plain')),
 decision_note text check (decision_note is null or length(decision_note) <= 500),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 check (from_captain <> to_captain)
);
create unique index order_handoffs_one_pending on naturecare_private.order_handoffs(order_id) where status='pending';
create index order_handoffs_to on naturecare_private.order_handoffs(to_captain, status, created_at desc);
create index order_handoffs_from on naturecare_private.order_handoffs(from_captain, created_at desc);
revoke all on naturecare_private.order_handoffs from public, anon, authenticated;

-- The governorate of an order: its own province, else the province of its captain's warehouse.
create function naturecare_private.order_province(o public.orders) returns uuid
language sql stable security definer set search_path='' as $$
 select coalesce(o.province_id,(select w.province_id from public.captains c join public.warehouses w on w.id=c.warehouse_id where c.id=o.captain_id))
$$;

create function naturecare_private.handoff_open(o public.orders) returns boolean
language sql immutable set search_path='' as $$
 select o.status in ('assigned','in_delivery','no_answer','closed','other') and o.order_source in ('operations','marketer_app')
$$;

create function public.captain_handoff_candidates(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); o public.orders; province uuid; mine uuid;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order;
 if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
 if not naturecare_private.handoff_open(o) then raise exception 'لا يمكن إسناد هذا الطلب في حالته الحالية'; end if;
 province := naturecare_private.order_province(o);
 select warehouse_id into mine from public.captains where id=me;
 return coalesce((select jsonb_agg(x order by (x->>'covers_area')::boolean desc, (x->>'same_warehouse')::boolean desc, x->>'name') from (
  select jsonb_build_object('id',c.id,'name',c.name,'phone',c.phone,'warehouse',w.name,
   'covers_area',exists(select 1 from public.delivery_areas a where a.id=o.area_id and a.captain_id=c.id),
   'same_warehouse',c.warehouse_id=mine,
   'open_orders',(select count(*) from public.orders x where x.captain_id=c.id and x.status in ('assigned','in_delivery','no_answer','closed','other'))) x
  from public.captains c join public.warehouses w on w.id=c.warehouse_id
  where c.active and c.id<>me and province is not null and w.province_id=province) v),'[]'::jsonb);
end $$;

create function public.captain_handoff_offer(p_id uuid, p_order uuid, p_to uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); o public.orders; h naturecare_private.order_handoffs; target public.captains; sender text;
 n text := nullif(btrim(coalesce(p_note,'')),''); pieces bigint;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 if p_id is null then raise exception 'معرف الإسناد مطلوب'; end if;
 select * into o from public.orders where id=p_order for update;
 select * into h from naturecare_private.order_handoffs where id=p_id;
 if h.id is not null then
  if h.order_id<>p_order or h.to_captain<>p_to or h.from_captain<>me then raise exception 'معرف الإسناد استُخدم لطلب آخر'; end if;
  return to_jsonb(h);
 end if;
 if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
 if not naturecare_private.handoff_open(o) then raise exception 'لا يمكن إسناد هذا الطلب في حالته الحالية'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 if exists(select 1 from naturecare_private.order_handoffs where order_id=p_order and status='pending') then raise exception 'يوجد إسناد لهذا الطلب بانتظار الرد'; end if;
 select c.* into target from public.captains c join public.warehouses w on w.id=c.warehouse_id
  where c.id=p_to and c.active and c.id<>me and w.province_id=naturecare_private.order_province(o);
 if target.id is null then raise exception 'اختر كابتنًا فعالًا في المحافظة نفسها'; end if;
 insert into naturecare_private.order_handoffs(id,order_id,from_captain,to_captain,note) values(p_id,p_order,me,p_to,n) returning * into h;
 select name into sender from public.captains where id=me;
 select coalesce(sum(qty),0) into pieces from public.order_items where order_id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,o.status,'عرض إسناد من '||sender||' إلى '||target.name||coalesce(' — '||n,''));
 perform public.notify('captain',p_to,'handoff','info','طلب مُسند إليك بانتظار قبولك',
  'من '||sender||': الطلب #'||o.order_no||' · '||pieces||' قطعة'||coalesce(' — '||n,''),p_order);
 return to_jsonb(h);
end $$;

create function public.captain_handoff_decide(p_handoff uuid, p_accept boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); h naturecare_private.order_handoffs; o public.orders; mine uuid; receiver text; v_outcome text;
 n text := nullif(btrim(coalesce(p_note,'')),''); reserved boolean;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select order_id into o.id from naturecare_private.order_handoffs where id=p_handoff;
 if o.id is null then raise exception 'الإسناد غير موجود'; end if;
 select * into o from public.orders where id=o.id for update;
 select * into h from naturecare_private.order_handoffs where id=p_handoff for update;
 if h.to_captain<>me then raise exception 'هذا الإسناد ليس لك'; end if;
 if h.status<>'pending' then raise exception 'تم البت في هذا الإسناد'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 select name into receiver from public.captains where id=me;
 if not coalesce(p_accept,false) then
  update naturecare_private.order_handoffs set status='rejected', decided_at=now(), decision_note=n where id=h.id returning * into h;
  insert into public.order_events(order_id,status,note) values(o.id,o.status,'رفض '||receiver||' الإسناد'||coalesce(' — '||n,''));
  perform public.notify('captain',h.from_captain,'handoff','warn','رُفض إسناد الطلب #'||o.order_no,receiver||coalesce(': '||n,''),o.id);
  return to_jsonb(h);
 end if;
 if o.captain_id is distinct from h.from_captain or not naturecare_private.handoff_open(o) then
  update naturecare_private.order_handoffs set status='expired', decided_at=now() where id=h.id;
  raise exception 'تغيّر الطلب منذ عرض الإسناد؛ لم يعد متاحًا';
 end if;
 select warehouse_id into mine from public.captains where id=me and active;
 if mine is null then raise exception 'اربط حسابك بمستودع فعال أولًا'; end if;
 update naturecare_private.order_handoffs set status='accepted', decided_at=now(), decision_note=n where id=h.id;
 reserved := exists(select 1 from public.stock_reservations where order_id=o.id);
 if o.order_source='marketer_app' and reserved and o.fulfillment_warehouse_id is distinct from mine then
  v_outcome := 'moved';
  perform public.lock_stock(array[o.fulfillment_warehouse_id],array(select product_id from public.stock_reservations where order_id=o.id));
  delete from public.stock_reservations where order_id=o.id;
  perform set_config('naturecare.order_override','reassign:'||o.id::text,true);
  update public.orders set captain_id=me, status='assigned', fulfillment_warehouse_id=null, assignment_reason=null where id=o.id;
 else
  v_outcome := case when reserved then 'kept' else 'plain' end;
  perform set_config('naturecare.order_override','handoff:'||o.id::text,true);
  update public.orders set captain_id=me, assignment_reason=null where id=o.id;
 end if;
 perform set_config('naturecare.order_override','',true);
 update naturecare_private.order_handoffs set outcome=v_outcome where id=h.id returning * into h;
 insert into public.order_events(order_id,status,note) values(o.id,case when v_outcome='moved' then 'assigned' else o.status end,
  'قبل '||receiver||' الإسناد'||case when v_outcome='moved' then '؛ أُلغي الحجز من المستودع السابق ويُحجز من مستودعه عند بدء التوصيل' else '' end||coalesce(' — '||n,''));
 perform public.notify('captain',h.from_captain,'handoff','info','قبل '||receiver||' الطلب #'||o.order_no,
  case when v_outcome='moved' then 'أعد المنتجات المحجوزة لهذا الطلب إلى مخزونك' else 'انتقل الطلب إلى زميلك' end,o.id);
 return to_jsonb(h);
end $$;

create function public.captain_handoff_withdraw(p_handoff uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); h naturecare_private.order_handoffs; o public.orders; sender text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select * into h from naturecare_private.order_handoffs where id=p_handoff for update;
 if h.id is null or h.from_captain<>me then raise exception 'الإسناد غير موجود'; end if;
 if h.status<>'pending' then return to_jsonb(h); end if;
 update naturecare_private.order_handoffs set status='withdrawn', decided_at=now() where id=h.id returning * into h;
 select * into o from public.orders where id=h.order_id;
 select name into sender from public.captains where id=me;
 insert into public.order_events(order_id,status,note) values(o.id,o.status,'سحب '||sender||' عرض الإسناد');
 perform public.notify('captain',h.to_captain,'handoff','info','سُحب إسناد الطلب #'||o.order_no,'سحب '||sender||' العرض',o.id);
 return to_jsonb(h);
end $$;

-- 6) Price approvals for products a captain adds without a saved marketer profit.
create table naturecare_private.order_edit_requests (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 captain_id uuid not null references public.captains(id),
 membership_id uuid not null references public.marketer_memberships(id),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
 note text check (note is null or length(note) <= 500),
 status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn','expired')),
 decided_profits jsonb,
 decision_note text check (decision_note is null or length(decision_note) <= 500),
 created_at timestamptz not null default now(),
 decided_at timestamptz
);
create unique index order_edit_requests_one_pending on naturecare_private.order_edit_requests(order_id) where status='pending';
create index order_edit_requests_member on naturecare_private.order_edit_requests(membership_id, status, created_at desc);
revoke all on naturecare_private.order_edit_requests from public, anon, authenticated;

-- Reserved orders follow their lines: same warehouse, same locks, never more than what is free.
create function naturecare_private.sync_order_reservation(p_order uuid) returns void
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; others bigint; on_hand bigint;
begin
 select fulfillment_warehouse_id into wh from public.orders where id=p_order;
 if wh is null or not exists(select 1 from public.stock_reservations where order_id=p_order) then return; end if;
 perform public.lock_stock(array[wh],array(select product_id from public.order_items where order_id=p_order
  union select product_id from public.stock_reservations where order_id=p_order));
 delete from public.stock_reservations r where r.order_id=p_order and not exists(select 1 from public.order_items i where i.order_id=p_order and i.product_id=r.product_id);
 for need in select i.product_id, sum(i.qty)::integer qty, min(p.name) pname from public.order_items i join public.products p on p.id=i.product_id
  where i.order_id=p_order group by i.product_id order by i.product_id loop
  select coalesce(sum(qty),0) into others from public.stock_reservations where warehouse_id=wh and product_id=need.product_id and order_id is distinct from p_order;
  select qty into on_hand from public.stock where warehouse_id=wh and product_id=need.product_id;
  if coalesce(on_hand,0)-others<need.qty then raise exception 'الكمية المتاحة في مستودعك غير كافية للمنتج %',need.pname; end if;
  insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(p_order,wh,need.product_id,need.qty)
   on conflict (order_id,product_id) do update set qty=excluded.qty;
 end loop;
end $$;

create function naturecare_private.retotal_order(p_order uuid) returns numeric
language plpgsql security definer set search_path='' as $$
declare subtotal numeric; baseline numeric; t numeric;
begin
 select sum(qty*unit_price), sum(qty*list_price) into subtotal, baseline from public.order_items where order_id=p_order;
 update public.orders set price_adjust=0, items_total=coalesce(subtotal,0), list_total=coalesce(baseline,0), total=coalesce(subtotal,0)+coalesce(delivery_fee,0)
  where id=p_order returning total into t;
 return t;
end $$;

-- The marketer's base price and ceiling for one product of her order (profit zero), or null when not quotable.
create function naturecare_private.order_product_terms(o public.orders, p_product uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb; line jsonb; saved numeric; maximum numeric;
begin
 begin
  q := naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,jsonb_build_array(jsonb_build_object('product_id',p_product,'qty',1,'profit',0)));
 exception when others then return null;
 end;
 line := q->'items'->0;
 maximum := trunc((line->>'price')::numeric*(line->>'profit_cap')::numeric/100,2);
 select amount into saved from naturecare_private.marketer_saved_profits where membership_id=o.membership_id and product_id=p_product;
 return line||jsonb_build_object('max_profit',maximum,'saved_profit',case when saved<=maximum then saved else null end);
end $$;

create function public.captain_edit_order(p_order uuid, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); o public.orders; it record; previous public.order_items; product public.products;
 n text := nullif(btrim(coalesce(p_note,'')),''); terms jsonb; q jsonb; line uuid; pending jsonb := '[]'; summary text[] := '{}';
 request uuid; t numeric; kept uuid[] := '{}'; removed record; captain text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
 if o.status not in ('assigned','in_delivery','no_answer','closed','other') or o.order_source not in ('operations','marketer_app') then
  raise exception 'لا يمكن تعديل منتجات هذا الطلب في حالته الحالية'; end if;
 if o.fulfillment='shipping' and o.stock_out then raise exception 'لا يمكن تعديل البنود بعد خروج الشحنة من المستودع'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
  raise exception 'لإزالة كل المنتجات استخدم إلغاء الطلب'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّد كميات المنتج المكرر'; end if;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 perform set_config('app.captain_edit',o.id::text,true);
 for it in select * from jsonb_to_recordset(p_items) as x(product_id uuid, qty numeric) order by product_id loop
  if it.qty is null or it.qty<>trunc(it.qty) or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عددًا صحيحًا من 1 إلى 10000'; end if;
  select * into product from public.products where id=it.product_id;
  if product.id is null then raise exception 'منتج غير موجود'; end if;
  select * into previous from public.order_items where order_id=p_order and product_id=it.product_id order by id limit 1;
  if previous.id is not null then
   if previous.qty<>it.qty then
    update public.order_items set qty=it.qty::int where id=previous.id;
    summary := summary||(product.name||' '||previous.qty||'←'||it.qty::int);
   end if;
   kept := kept||previous.id;
  elsif o.order_source='operations' then
   if not product.active or product.archived_at is not null then raise exception 'المنتج % غير متاح للبيع',product.name; end if;
   insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(p_order,it.product_id,it.qty::int,product.price,product.price) returning id into line;
   kept := kept||line; summary := summary||('+ '||product.name||' ×'||it.qty::int);
  else
   terms := naturecare_private.order_product_terms(o,it.product_id);
   if terms is null then raise exception 'المنتج % غير متاح في كتالوج المسوّقة',product.name; end if;
   if terms->>'saved_profit' is not null then
    q := naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,jsonb_build_array(jsonb_build_object('product_id',it.product_id,'qty',it.qty::int,'profit',(terms->>'saved_profit')::numeric)));
    insert into public.order_items(order_id,product_id,qty,unit_price,list_price)
     values(p_order,it.product_id,it.qty::int,(q->'items'->0->>'unit_price')::numeric,(q->'items'->0->>'unit_price')::numeric) returning id into line;
    perform naturecare_private.fix_line(line,o.membership_id,q->'items'->0);
    kept := kept||line; summary := summary||('+ '||product.name||' ×'||it.qty::int);
   else
    pending := pending||jsonb_build_array(jsonb_build_object('product_id',it.product_id,'name',product.name,'qty',it.qty::int,
     'price',(terms->>'price')::numeric,'max_profit',(terms->>'max_profit')::numeric));
   end if;
  end if;
 end loop;
 for removed in select i.id, p.name, i.qty from public.order_items i join public.products p on p.id=i.product_id
  where i.order_id=p_order and not (i.id=any(kept)) loop
  delete from public.order_items where id=removed.id;
  summary := summary||('− '||removed.name||' ×'||removed.qty);
 end loop;
 if not exists(select 1 from public.order_items where order_id=p_order) then raise exception 'لإزالة كل المنتجات استخدم إلغاء الطلب'; end if;
 perform naturecare_private.sync_order_reservation(p_order);
 t := naturecare_private.retotal_order(p_order);
 perform set_config('app.captain_edit','',true);
 if cardinality(summary)>0 then
  update public.price_requests set status='rejected', admin_note='أُلغي لأن الكابتن عدّل بنود الطلب', decided_at=now() where order_id=p_order and status='pending';
 end if;
 if jsonb_array_length(pending)>0 then
  if exists(select 1 from naturecare_private.order_edit_requests where order_id=p_order and status='pending') then
   raise exception 'يوجد تعديل سابق بانتظار تسعير المسوّقة؛ انتظر قرارها أو اسحبه'; end if;
  insert into naturecare_private.order_edit_requests(order_id,captain_id,membership_id,items,note) values(p_order,me,o.membership_id,pending,n) returning id into request;
 end if;
 if cardinality(summary)=0 and request is null then return jsonb_build_object('changed',false,'total',t,'request',null); end if;
 select name into captain from public.captains where id=me;
 insert into public.order_events(order_id,status,note) values(p_order,o.status,
  'عدّل الكابتن '||captain||' المنتجات'||case when cardinality(summary)>0 then ': '||array_to_string(summary,'، ') else '' end
  ||case when request is not null then '؛ بانتظار تسعير المسوّقة: '||(select string_agg((x->>'name')||' ×'||(x->>'qty'),'، ') from jsonb_array_elements(pending) x) else '' end
  ||coalesce(' — '||n,''));
 if o.order_source='marketer_app' then
  perform naturecare_private.push_marketer_order(p_order,case when request is not null then 'أضاف الكابتن منتجات بانتظار موافقتك على ربحها' else 'عدّل الكابتن منتجات الطلب' end);
 end if;
 return jsonb_build_object('changed',cardinality(summary)>0,'total',t,'request',request);
end $$;

create function public.captain_withdraw_order_edit(p_request uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); r naturecare_private.order_edit_requests;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select * into r from naturecare_private.order_edit_requests where id=p_request for update;
 if r.id is null or r.captain_id<>me then raise exception 'التعديل غير موجود'; end if;
 if r.status<>'pending' then return; end if;
 update naturecare_private.order_edit_requests set status='withdrawn', decided_at=now() where id=r.id;
 insert into public.order_events(order_id,status,note) select r.order_id,o.status,'سحب الكابتن طلب تسعير المنتجات المضافة' from public.orders o where o.id=r.order_id;
end $$;

create function public.marketer_order_edit_requests() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'order_no',o.order_no,'customer_name',o.customer_name,
  'status',r.status,'items',r.items,'note',r.note,'captain',c.name,'created_at',r.created_at,'decided_at',r.decided_at) order by r.created_at desc)
  from naturecare_private.order_edit_requests r join public.orders o on o.id=r.order_id join public.captains c on c.id=r.captain_id
  where r.membership_id=member and (r.status='pending' or r.created_at>now()-interval '30 days')),'[]'::jsonb);
end $$;

-- p_profits: {"<product id>": amount}. p_remember saves the chosen amounts as her profit for those products.
create function public.marketer_decide_order_edit(p_request uuid, p_accept boolean, p_profits jsonb default '{}', p_note text default null, p_remember boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id(); r naturecare_private.order_edit_requests; o public.orders; x jsonb; q jsonb; quoted jsonb;
 n text := nullif(btrim(coalesce(p_note,'')),''); lines jsonb := '[]'; line uuid; t numeric; amount numeric;
begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 select order_id into o.id from naturecare_private.order_edit_requests where id=p_request and membership_id=member;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 select * into o from public.orders where id=o.id for update;
 select * into r from naturecare_private.order_edit_requests where id=p_request for update;
 if r.status<>'pending' then raise exception 'تم البت في هذا التعديل'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 if not coalesce(p_accept,false) then
  update naturecare_private.order_edit_requests set status='rejected', decided_at=now(), decision_note=n where id=r.id;
  insert into public.order_events(order_id,status,note) values(o.id,o.status,'رفضت المسوّقة إضافة المنتجات'||coalesce(' — '||n,''));
  perform public.notify('captain',o.captain_id,'order_edit','warn','رفضت المسوّقة المنتجات المضافة للطلب #'||o.order_no,coalesce(n,'بقي الطلب كما هو'),o.id);
  return jsonb_build_object('status','rejected');
 end if;
 if o.status not in ('assigned','in_delivery','no_answer','closed','other') then
  update naturecare_private.order_edit_requests set status='expired', decided_at=now() where id=r.id;
  raise exception 'تغيّرت حالة الطلب؛ لم يعد التعديل متاحًا';
 end if;
 if jsonb_typeof(coalesce(p_profits,'{}')) is distinct from 'object' then raise exception 'راجعي مبالغ الربح'; end if;
 for x in select value from jsonb_array_elements(r.items) loop
  if exists(select 1 from public.order_items where order_id=o.id and product_id=(x->>'product_id')::uuid) then
   update naturecare_private.order_edit_requests set status='expired', decided_at=now() where id=r.id;
   raise exception 'تغيّرت منتجات الطلب منذ إرسال التعديل؛ لم يعد متاحًا';
  end if;
  amount := coalesce(nullif(p_profits->>(x->>'product_id'),'')::numeric,0);
  lines := lines||jsonb_build_array(jsonb_build_object('product_id',x->>'product_id','qty',(x->>'qty')::int,'profit',amount));
 end loop;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 q := naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,lines);
 for quoted in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price)
   values(o.id,(quoted->>'product_id')::uuid,(quoted->>'qty')::int,(quoted->>'unit_price')::numeric,(quoted->>'unit_price')::numeric) returning id into line;
  perform naturecare_private.fix_line(line,o.membership_id,quoted);
  if coalesce(p_remember,false) then
   insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount) values(member,(quoted->>'product_id')::uuid,(quoted->>'profit')::numeric)
    on conflict (membership_id,product_id) do update set amount=excluded.amount;
  end if;
 end loop;
 perform naturecare_private.sync_order_reservation(o.id);
 t := naturecare_private.retotal_order(o.id);
 update public.price_requests set status='rejected', admin_note='أُلغي لأن منتجات الطلب تغيّرت', decided_at=now() where order_id=o.id and status='pending';
 update naturecare_private.order_edit_requests set status='approved', decided_at=now(), decision_note=n,
  decided_profits=(select jsonb_object_agg(i->>'product_id',(i->>'profit')::numeric) from jsonb_array_elements(q->'items') i) where id=r.id;
 insert into public.order_events(order_id,status,note) values(o.id,o.status,'اعتمدت المسوّقة المنتجات المضافة: '
  ||(select string_agg((i->>'name')||' ×'||(i->>'qty')||' بربح '||(i->>'profit'),'، ') from jsonb_array_elements(q->'items') i)||coalesce(' — '||n,''));
 perform public.notify('captain',o.captain_id,'order_edit','info','اعتمدت المسوّقة المنتجات المضافة للطلب #'||o.order_no,'الإجمالي الجديد '||t,o.id);
 return jsonb_build_object('status','approved','total',t);
end $$;

-- 7) Pending offers and approvals end when the order closes or changes hands outside the hand-off itself.
create function naturecare_private.expire_order_pending() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('delivered','cancelled','returned') or new.captain_id is distinct from old.captain_id then
  update naturecare_private.order_handoffs set status='expired', decided_at=now()
   where order_id=new.id and status='pending' and (new.status in ('delivered','cancelled','returned') or from_captain is distinct from new.captain_id);
 end if;
 if new.status in ('delivered','cancelled','returned') then
  update naturecare_private.order_edit_requests set status='expired', decided_at=now() where order_id=new.id and status='pending';
 end if;
 return null;
end $$;
create trigger nc_expire_order_pending after update of status, captain_id on public.orders
 for each row execute function naturecare_private.expire_order_pending();

-- 8) What the captain needs beside his orders: offers to him and from him, and prices waiting for marketers.
create function public.captain_workbench() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id();
begin
 if me is null then raise exception 'غير مسموح'; end if;
 return jsonb_build_object(
  'incoming',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'order_id',o.id,'order_no',o.order_no,'status',o.status,'from',c.name,'from_phone',c.phone,
    'note',h.note,'created_at',h.created_at,'governorate',o.governorate,'area',a.name,'address',o.customer_address,'total',o.total,
    'pieces',(select coalesce(sum(qty),0) from public.order_items where order_id=o.id),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'qty',i.qty) order by p.name),'[]'::jsonb) from public.order_items i join public.products p on p.id=i.product_id where i.order_id=o.id))
    order by h.created_at)
   from naturecare_private.order_handoffs h join public.orders o on o.id=h.order_id join public.captains c on c.id=h.from_captain
   left join public.delivery_areas a on a.id=o.area_id where h.to_captain=me and h.status='pending'),'[]'::jsonb),
  'outgoing',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'order_id',h.order_id,'order_no',o.order_no,'to',c.name,'status',h.status,'outcome',h.outcome,
    'note',h.note,'decision_note',h.decision_note,'created_at',h.created_at,'decided_at',h.decided_at) order by h.created_at desc)
   from (select * from naturecare_private.order_handoffs where from_captain=me order by created_at desc limit 50) h
   join public.orders o on o.id=h.order_id join public.captains c on c.id=h.to_captain),'[]'::jsonb),
  'edits',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'items',r.items,'status',r.status,'created_at',r.created_at) order by r.created_at desc)
   from naturecare_private.order_edit_requests r join public.orders o on o.id=r.order_id
   where o.captain_id=me and r.status='pending'),'[]'::jsonb));
end $$;

-- 9) Products a captain can add: his free stock, the administration price and, for a marketer's order he holds,
--    her price, ceiling and saved profit (what the customer pays for one unit).
create function public.captain_catalog(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); wh uuid; o public.orders; team uuid; member uuid;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select warehouse_id into wh from public.captains where id=me;
 if p_order is not null then
  select * into o from public.orders where id=p_order;
  if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
  if o.order_source='marketer_app' then
   member := o.membership_id; select team_id into team from public.marketer_memberships where id=member;
  end if;
 end if;
 return jsonb_build_object('schema',1,'products',coalesce((select jsonb_agg(x order by x->>'name') from (
  select jsonb_build_object('id',p.id,'name',p.name,'category',c.name,'code',left(p.id::text,8),'unit',p.sales_unit,
   'image',coalesce((select coalesce(v.thumb_url,v.url) from public.product_media v where v.product_id=p.id and v.kind='image' order by (v.role='card') desc,v.position,v.id limit 1),c.image_url),
   'admin_price',p.price,'max_order_qty',p.max_order_qty,'profit_cap',p.marketer_profit_cap,
   'available',greatest(0,coalesce((select s.qty from public.stock s where s.warehouse_id=wh and s.product_id=p.id),0)
     -coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=wh and r.product_id=p.id),0)),
   'marketer',case when member is null then null else (select jsonb_build_object('price',round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2),
      'max_profit',trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2),
      'saved_profit',(select sp.amount from naturecare_private.marketer_saved_profits sp where sp.membership_id=member and sp.product_id=p.id
        and sp.amount<=trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2)))
     from public.sales_teams t left join public.team_product_margins m on m.team_id=t.id and m.product_id=p.id where t.id=team) end) x
  from public.products p left join public.product_categories c on c.id=p.category_id
  where p.active and p.archived_at is null and (member is null or (p.app_published and p.marketer_profit_cap is not null))) v),'[]'::jsonb));
end $$;

revoke all on function naturecare_private.push_marketer_order(uuid,text), naturecare_private.order_province(public.orders),
 naturecare_private.handoff_open(public.orders), naturecare_private.sync_order_reservation(uuid), naturecare_private.retotal_order(uuid),
 naturecare_private.order_product_terms(public.orders,uuid), naturecare_private.expire_order_pending() from public, anon, authenticated;
revoke all on function public.restore_order(uuid,text), public.captain_handoff_candidates(uuid), public.captain_handoff_offer(uuid,uuid,uuid,text),
 public.captain_handoff_decide(uuid,boolean,text), public.captain_handoff_withdraw(uuid), public.captain_edit_order(uuid,jsonb,text),
 public.captain_withdraw_order_edit(uuid), public.marketer_order_edit_requests(), public.marketer_decide_order_edit(uuid,boolean,jsonb,text,boolean),
 public.captain_workbench(), public.captain_catalog(uuid) from public, anon;
grant execute on function public.restore_order(uuid,text), public.captain_handoff_candidates(uuid), public.captain_handoff_offer(uuid,uuid,uuid,text),
 public.captain_handoff_decide(uuid,boolean,text), public.captain_handoff_withdraw(uuid), public.captain_edit_order(uuid,jsonb,text),
 public.captain_withdraw_order_edit(uuid), public.marketer_order_edit_requests(), public.marketer_decide_order_edit(uuid,boolean,jsonb,text,boolean),
 public.captain_workbench(), public.captain_catalog(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
