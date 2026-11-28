alter table public.orders add column order_source text not null default 'operations' check(order_source in ('operations','marketer_app')),
 add column membership_id uuid references public.marketer_memberships(id),
 add column province_id uuid references public.delivery_provinces(id), add column area_id uuid references public.delivery_areas(id),
 add column fulfillment_warehouse_id uuid references public.warehouses(id), add column assignment_reason text;
create index orders_membership on public.orders(membership_id,created_at desc);
create index orders_province on public.orders(province_id);
create index orders_area on public.orders(area_id);
create index orders_fulfillment_warehouse on public.orders(fulfillment_warehouse_id);
create table public.order_price_snapshots (
 item_id uuid primary key references public.order_items(id) on delete cascade,
 product_name text not null, admin_price numeric(12,2) not null, supervisor_margin numeric(7,2) not null,
 marketer_price numeric(12,2) not null, marketer_profit numeric(12,2) not null,
 profit_cap numeric(7,2) not null, cost numeric(12,2) not null,
 team_id uuid not null, supervisor_auth_id uuid not null, membership_id uuid not null,
 fixed_at timestamptz not null default now()
);
create table public.stock_reservations (
 order_id uuid not null references public.orders(id), warehouse_id uuid not null references public.warehouses(id),
 product_id uuid not null references public.products(id), qty integer not null check(qty>0),
 created_at timestamptz not null default now(), primary key(order_id,product_id)
);
create index stock_reservations_source on public.stock_reservations(warehouse_id,product_id);
create index stock_reservations_product on public.stock_reservations(product_id);
create table naturecare_private.marketer_submissions (
 actor uuid not null, request_id uuid not null, payload_hash text not null,
 order_id uuid not null references public.orders(id), primary key(actor,request_id)
);
do $$declare t text; begin
 foreach t in array array['order_price_snapshots','stock_reservations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t);
  execute format('create policy subscription_required on public.%I as restrictive to authenticated using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))',t);
  execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))',t);
 end loop;
end $$;

create function naturecare_private.quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member public.marketer_memberships; area public.delivery_areas; it jsonb; pr record; q int; x numeric; b numeric; maximum numeric; lines jsonb:='[]'; subtotal numeric:=0;
begin
 select * into member from public.marketer_memberships where id=p_member and status='approved';
 if member.id is null then raise exception 'العضوية غير مفعلة'; end if;
 select a.* into area from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active
 where a.id=p_area and a.province_id=p_province and a.active;
 if area.id is null then raise exception 'المنطقة غير متاحة أو لا تتبع المحافظة'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضف من منتج إلى 100 منتج'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّد كميات المنتج المكرر'; end if;
 for it in select value from jsonb_array_elements(p_items) order by value->>'product_id' loop
  if (it->>'qty')::numeric<>trunc((it->>'qty')::numeric) then raise exception 'الكمية يجب أن تكون عددًا صحيحًا'; end if;
  q:=(it->>'qty')::int; x:=(it->>'profit')::numeric;
  if q is null or q not between 1 and 10000 or x is null or not(x between 0 and 9999999999.99) or x<>round(x,2) then raise exception 'راجع الكمية ومبلغ الربح'; end if;
  select p.*,coalesce(m.margin,t.default_margin) s,t.id tid,t.supervisor_auth_id supervisor into pr
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   join public.sales_teams t on t.id=member.team_id and t.active join public.commerce_settings settings on settings.id
   left join public.team_product_margins m on m.product_id=p.id and m.team_id=t.id
   where p.id=(it->>'product_id')::uuid and p.active and p.app_published and p.marketer_profit_cap is not null
   and coalesce(m.margin,t.default_margin) between settings.supervisor_min and settings.supervisor_max;
  if pr.id is null then raise exception 'منتج غير متاح أو تسعيره يحتاج مراجعة'; end if;
  b:=round(pr.price*(1+pr.s/100),2); maximum:=trunc(b*pr.marketer_profit_cap/100,2);
  if x>maximum then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج %',pr.name; end if;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',q,'profit',x,'price',b,'unit_price',b+x,
   'admin_price',pr.price,'supervisor_margin',pr.s,'profit_cap',pr.marketer_profit_cap,'cost',pr.cost,'team_id',pr.tid,'supervisor_auth_id',pr.supervisor));
  subtotal:=subtotal+(b+x)*q;
 end loop;
 return jsonb_build_object('items',lines,'items_total',subtotal,'delivery_fee',area.delivery_fee,'total',subtotal+area.delivery_fee,'province_id',p_province,'area_id',p_area);
end $$;
create function naturecare_private.present_quote(q jsonb) returns jsonb language sql immutable set search_path='' as $$
 select clean||jsonb_build_object('revision',md5(clean::text)) from (
  select (q-'items')||jsonb_build_object('items',(select jsonb_agg(i-'admin_price'-'supervisor_margin'-'cost'-'team_id'-'supervisor_auth_id') from jsonb_array_elements(q->'items') i)) clean
 ) public_quote
$$;
create function public.commerce_quote_order(p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 return naturecare_private.present_quote(naturecare_private.quote_order(member,p_province,p_area,p_items));
end $$;
create function naturecare_private.fix_line(p_item uuid,p_member uuid,it jsonb) returns void
language plpgsql security definer set search_path='' as $$begin
 insert into public.order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,marketer_profit,profit_cap,cost,team_id,supervisor_auth_id,membership_id)
 values(p_item,it->>'name',(it->>'admin_price')::numeric,(it->>'supervisor_margin')::numeric,(it->>'price')::numeric,(it->>'profit')::numeric,
 (it->>'profit_cap')::numeric,(it->>'cost')::numeric,(it->>'team_id')::uuid,(it->>'supervisor_auth_id')::uuid,p_member);
 update public.order_item_capital set capital=(it->>'price')::numeric,cost=(it->>'cost')::numeric where item_id=p_item;
end $$;
create function public.commerce_submit_order(p_request uuid,p_revision text,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); v_actor uuid:=public.current_business_auth_id(); q jsonb; previous naturecare_private.marketer_submissions;
 oid uuid; cap uuid; reason text; it jsonb; line uuid; payload text;
begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 payload:=md5(jsonb_build_object('province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text);
 perform pg_advisory_xact_lock(hashtextextended('marketer-submit:'||v_actor::text||':'||p_request::text,0));
 select s.* into previous from naturecare_private.marketer_submissions s where s.actor=v_actor and s.request_id=p_request;
 if previous.order_id is not null then
  if previous.payload_hash<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  return previous.order_id;
 end if;
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120
 or coalesce(length(btrim(p_customer->>'phone')),0) not between 7 and 24
 or coalesce(length(btrim(p_customer->>'address')),0) not between 3 and 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 q:=naturecare_private.quote_order(member,p_province,p_area,p_items);
 if p_revision is distinct from (naturecare_private.present_quote(q)->>'revision') then raise exception 'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا'; end if;
 select c.id into cap from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active
 join public.warehouses w on w.id=c.warehouse_id where a.id=p_area for share of a,c;
 reason:=case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
 insert into public.orders(customer_name,customer_phone,customer_address,note,marketer_id,governorate,captain_id,status,delivery_fee,
 order_source,membership_id,province_id,area_id,assignment_reason)
 select btrim(p_customer->>'name'),btrim(p_customer->>'phone'),btrim(p_customer->>'address'),nullif(p_customer->>'note',''),
 m.marketer_id,p.name,cap,case when cap is null then 'new' else 'assigned' end,(q->>'delivery_fee')::numeric,
 'marketer_app',member,p_province,p_area,reason from public.marketer_memberships m join public.delivery_provinces p on p.id=p_province where m.id=member returning id into oid;
 for it in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into line;
  perform naturecare_private.fix_line(line,member,it);
 end loop;
 update public.orders set items_total=(q->>'items_total')::numeric,list_total=(q->>'items_total')::numeric,total=(q->>'total')::numeric where id=oid;
 insert into public.order_events(order_id,status,note) values(oid,case when cap is null then 'new' else 'assigned' end,coalesce(reason,'اعتماد تلقائي وإسناد حسب المنطقة'));
 insert into naturecare_private.marketer_submissions values(v_actor,p_request,payload,oid);
 return oid;
end $$;

-- The physical row is the common lock for all legacy stock movements and new reservations.
create function naturecare_private.protect_reserved_stock() returns trigger
language plpgsql security definer set search_path='' as $$
declare reserved bigint; begin
 select coalesce(sum(qty),0) into reserved from public.stock_reservations where warehouse_id=old.warehouse_id and product_id=old.product_id;
 if reserved>0 and (tg_op='DELETE' or new.warehouse_id is distinct from old.warehouse_id or new.product_id is distinct from old.product_id or new.qty<reserved) then
  raise exception 'هذه الكمية محجوزة لطلبات قيد التوصيل؛ المتاح لا يشمل المحجوز'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_reserved_stock before update or delete on public.stock for each row execute function naturecare_private.protect_reserved_stock();
create function naturecare_private.marketer_order_transition() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; held bigint; available bigint;
begin
 if old.order_source<>'marketer_app' then return new; end if;
 if old.fulfillment_warehouse_id is not null and new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id then raise exception 'مصدر المخزون التاريخي محفوظ'; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status then raise exception 'الطلب مغلق؛ استخدم مسار تسوية معتمد'; end if;
 if row(new.order_source,new.membership_id,new.province_id,new.area_id,new.marketer_id,new.governorate,new.delivery_fee)
 is distinct from row(old.order_source,old.membership_id,old.province_id,old.area_id,old.marketer_id,old.governorate,old.delivery_fee) then
  raise exception 'بيانات الطلب المالية والتغطية محفوظة؛ استخدم مسار تعديل متوافق'; end if;
 if new.status='returned' and old.status<>'returned' then raise exception 'مسار مرتجع طلبات المسوّقة يحتاج اعتماد قواعده أولًا'; end if;
 if exists(select 1 from public.stock_reservations where order_id=old.id) and (new.captain_id is distinct from old.captain_id or new.status='assigned' and old.status<>'assigned') then
  raise exception 'لا يمكن نقل طلب بعد حجز مخزونه'; end if;
 if new.captain_id is distinct from old.captain_id and new.captain_id is not null and not exists(select 1 from public.delivery_areas a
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
  -- All deletions and deductions are one transaction; failures restore reservations.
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
create trigger marketer_order_transition before update on public.orders for each row execute function naturecare_private.marketer_order_transition();

-- Keep legacy delivery behaviour intact; new orders use their historical reservation source.
alter function public.deliver_order(uuid,text) set schema naturecare_private;
revoke all on function naturecare_private.deliver_order(uuid,text) from public,anon,authenticated,service_role;
create function public.deliver_order(p_order uuid,p_note text default null) returns void
language plpgsql security definer set search_path='' as $$declare o public.orders; owed numeric; begin
 select * into o from public.orders where id=p_order for update;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 if not(public.is_admin() or coalesce(o.captain_id=public.my_captain_id(),false)) then raise exception 'غير مسموح'; end if;
 if o.order_source<>'marketer_app' then perform naturecare_private.deliver_order(p_order,p_note); return; end if;
 if o.status not in ('in_delivery','no_answer','closed','other') then raise exception 'الطلب غير جاهز للتسليم'; end if;
 owed:=case when coalesce((select value from public.settings where key='price_mode'),'actual')='list' then o.list_total else o.items_total end;
 update public.orders set status='delivered',delivered_at=now(),owed_amount=owed,captain_note=coalesce(nullif(btrim(p_note),''),captain_note) where id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,'delivered',p_note);
end $$;

-- Existing assignment UI/RPC keeps the agreed fee for an app order.
alter function public.assign_order(uuid,uuid) set schema naturecare_private;
revoke all on function naturecare_private.assign_order(uuid,uuid) from public,anon,authenticated,service_role;
create function public.assign_order(p_order uuid,p_captain uuid) returns void
language plpgsql security definer set search_path='' as $$declare o public.orders; begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.order_source<>'marketer_app' then perform naturecare_private.assign_order(p_order,p_captain); return; end if;
 if o.id is null or o.status not in ('new','assigned','in_delivery','no_answer','closed','other') then raise exception 'لا يمكن إسناد هذا الطلب'; end if;
 if p_captain is null or not exists(select 1 from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active
 join public.warehouses w on w.id=c.warehouse_id where a.id=o.area_id and c.id=p_captain) then raise exception 'اختر كابتن المنطقة الفعال والمرتبط بمستودع'; end if;
 update public.orders set captain_id=p_captain,status='assigned',assignment_reason=null where id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,'assigned','إسناد حسب المنطقة مع حفظ أجرة الطلب');
end $$;

-- Protect historical unit prices in all older clients too. Quantity edits remain possible before reservation.
create function naturecare_private.protect_app_line() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.orders; snap public.order_price_snapshots;
begin
 select * into o from public.orders where id=old.order_id for update;
 if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;
 if exists(select 1 from public.stock_reservations where order_id=o.id) or o.status in ('delivered','cancelled','returned') then raise exception 'لا يمكن تعديل بنود طلب محجوز أو مغلق'; end if;
 select * into snap from public.order_price_snapshots where item_id=old.id;
 if tg_op='UPDATE' and row(new.order_id,new.product_id,new.unit_price,new.list_price) is distinct from row(old.order_id,old.product_id,old.unit_price,old.list_price) then raise exception 'سعر وحدة المنتج التاريخي محفوظ'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_app_line before update or delete on public.order_items for each row execute function naturecare_private.protect_app_line();

create function naturecare_private.check_app_lines() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id left join public.order_price_snapshots s on s.item_id=i.id
 where i.order_id=new.order_id and o.order_source='marketer_app' and (s.item_id is null or i.unit_price<>s.marketer_price+s.marketer_profit or i.list_price<>s.marketer_price+s.marketer_profit)) then
  raise exception 'بند المسوّقة يحتاج تثبيت تسعيره على الخادم'; end if;
 return null;
end $$;
create constraint trigger check_app_lines after insert or update on public.order_items deferrable initially deferred for each row execute function naturecare_private.check_app_lines();

create function public.commerce_my_orders() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 return coalesce((select jsonb_agg(v order by v.created_at desc) from (select o.id,o.order_no,o.status,o.customer_name,o.customer_phone,o.customer_address,o.items_total,o.delivery_fee,o.total,o.assignment_reason,o.created_at,
 coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,'qty',i.qty,'unit_price',i.unit_price,'profit',s.marketer_profit))
 from public.order_items i join public.order_price_snapshots s on s.item_id=i.id where i.order_id=o.id),'[]'::jsonb) items
 from public.orders o where o.membership_id=member order by o.created_at desc limit 200) v),'[]'::jsonb);
end $$;
revoke all on all functions in schema naturecare_private from public,anon,authenticated;
revoke all on function public.commerce_quote_order(uuid,uuid,jsonb),public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb),public.commerce_my_orders(),public.assign_order(uuid,uuid),public.deliver_order(uuid,text) from public,anon;
grant execute on function public.commerce_quote_order(uuid,uuid,jsonb),public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb),public.commerce_my_orders(),public.assign_order(uuid,uuid),public.deliver_order(uuid,text) to authenticated;
notify pgrst,'reload schema';

-- Adapt the existing edit form without repricing any existing line or delivery fee.
alter function public.edit_order(uuid,jsonb,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.edit_order(uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
create function public.edit_order(p_order uuid,p_info jsonb,p_items jsonb default null) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders; it jsonb; previous public.order_items; prepared jsonb:='[]'; additions jsonb:='[]'; q jsonb; b numeric; line uuid; quoted jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.order_source<>'marketer_app' or o.id is null then perform naturecare_private.edit_order(p_order,p_info,p_items); return; end if;
 if p_items is null then perform naturecare_private.edit_order(p_order,p_info,null); return; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100
 or (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'راجع بنود الطلب والمنتجات المكررة'; end if;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 for it in select value from jsonb_array_elements(p_items) loop
  select * into previous from public.order_items where order_id=p_order and product_id=(it->>'product_id')::uuid;
  if previous.id is not null then
   if nullif(it->>'unit_price','')::numeric is not null and (it->>'unit_price')::numeric<>previous.unit_price then raise exception 'سعر وحدة المنتج التاريخي محفوظ'; end if;
   prepared:=prepared||jsonb_build_array(jsonb_build_object('item_id',previous.id,'product_id',previous.product_id,'qty',it->'qty','unit_price',previous.unit_price));
  else
   q:=naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,jsonb_build_array(jsonb_build_object('product_id',it->>'product_id','qty',it->'qty','profit',0)));
   b:=(q->'items'->0->>'price')::numeric;
   additions:=additions||jsonb_build_array(jsonb_build_object('product_id',it->>'product_id','qty',it->'qty','profit',coalesce(nullif(it->>'unit_price','')::numeric,b)-b));
  end if;
 end loop;
 if jsonb_array_length(additions)>0 then
  q:=naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,additions);
  for quoted in select value from jsonb_array_elements(q->'items') loop
   prepared:=prepared||jsonb_build_array(jsonb_build_object('product_id',quoted->>'product_id','qty',quoted->'qty','unit_price',quoted->'unit_price'));
  end loop;
 end if;
 perform naturecare_private.edit_order(p_order,p_info,prepared);
 if jsonb_array_length(additions)>0 then
  for quoted in select value from jsonb_array_elements(q->'items') loop
   select id into line from public.order_items where order_id=p_order and product_id=(quoted->>'product_id')::uuid;
   perform naturecare_private.fix_line(line,o.membership_id,quoted);
  end loop;
 end if;
end $$;
revoke all on function public.edit_order(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.edit_order(uuid,jsonb,jsonb) to authenticated;

-- Supervisor receives only her own applications and product margin controls.
create function public.commerce_team_console(p_team uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.subscription_is_current() or not public.owner_runtime_available() or not exists(select 1 from public.sales_teams
 where id=p_team and supervisor_auth_id=naturecare_private.sales_actor() and active) then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'phone',m.phone,'status',m.status,'requested_at',m.requested_at) order by m.requested_at)
 from public.marketer_memberships m where m.team_id=p_team),'[]'::jsonb),
 'limits',(select jsonb_build_object('min',s.supervisor_min,'max',s.supervisor_max) from public.commerce_settings s where id),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'price',p.price,'margin',coalesce(m.margin,t.default_margin)))
 from public.products p join public.sales_teams t on t.id=p_team left join public.team_product_margins m on m.team_id=p_team and m.product_id=p.id
 where p.active and p.app_published),'[]'::jsonb));
end $$;
revoke all on function public.commerce_team_console(uuid) from public,anon;
grant execute on function public.commerce_team_console(uuid) to authenticated;
notify pgrst,'reload schema';
create function public.commerce_operations_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('waiting',coalesce((select jsonb_agg(v order by v.created_at) from (
 select o.id,o.order_no,o.area_id,o.customer_name,o.delivery_fee,o.created_at,o.assignment_reason from public.orders o
 where o.order_source='marketer_app' and o.status='new' and o.captain_id is null order by o.created_at limit 200) v),'[]'::jsonb),
 'waiting_count',(select count(*) from public.orders where order_source='marketer_app' and status='new' and captain_id is null),
 'reservations',coalesce((select jsonb_agg(v) from (select r.warehouse_id,r.product_id,sum(r.qty) as reserved,
 coalesce(s.qty,0) as on_hand,coalesce(s.qty,0)-sum(r.qty) as available,count(distinct r.order_id) as orders
 from public.stock_reservations r left join public.stock s on s.warehouse_id=r.warehouse_id and s.product_id=r.product_id
 group by r.warehouse_id,r.product_id,s.qty order by r.warehouse_id,r.product_id limit 200) v),'[]'::jsonb));
end $$;
revoke all on function public.commerce_operations_summary() from public,anon;
grant execute on function public.commerce_operations_summary() to authenticated;
notify pgrst,'reload schema';

-- App submissions have an explicit idempotency key; a separate order for the same
-- customer must not be swallowed by the legacy fifteen-second click guard.
create or replace function public.trg_dup_guard() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_table_name='captain_payments' then
  perform public.guard_once('cp|'||new.captain_id||'|'||new.amount||'|'||coalesce(new.note,''),15);
 elsif tg_table_name='marketer_payments' then
  perform public.guard_once('mp|'||new.marketer_id||'|'||new.amount||'|'||coalesce(new.note,''),15);
 elsif tg_table_name='orders' then
  if new.order_source='marketer_app' then return new; end if;
  if not exists(select 1 from public.order_submissions where actor_id=auth.uid() and request_id::text=current_setting('app.order_submission',true) and order_id is null) then
   perform public.guard_once('o|'||coalesce(auth.uid()::text,'')||'|'||new.customer_name||'|'||coalesce(new.customer_phone,'')||'|'||coalesce(new.captain_id::text,'')||'|'||coalesce(new.note,''),15);
  end if;
 end if;
 return new;
end $$;
revoke all on function public.trg_dup_guard() from public,anon,authenticated;

-- Snapshot allocations are estimates, not newly authorized earnings. The existing
-- single-marketer ledger retains its original operational order population until
-- multi-role accrual, discounts and return rules are approved.
create or replace view public.order_profits with (security_invoker=true) as
select o.id as order_id,o.order_no,o.marketer_id,o.status,o.delivered_at,o.customer_name,o.items_total,
 coalesce(sum(c.capital*i.qty),0) as capital,o.items_total-coalesce(sum(c.capital*i.qty),0) as profit
from public.orders o left join public.order_items i on i.order_id=o.id left join public.order_item_capital c on c.item_id=i.id
where o.order_source='operations' group by o.id;
create or replace function public.admin_profit_items()
returns table(item_id uuid,order_id uuid,order_no bigint,product_id uuid,product_name text,marketer_id uuid,captain_id uuid,status text,created_at timestamptz,delivered_at timestamptz,governorate text,delivery_fee numeric,first_item boolean,qty integer,unit_price numeric,capital numeric,cost numeric,fulfillment text,shipping_cost numeric,carrier_id uuid)
language sql stable security definer set search_path='' as $$
 select i.id,o.id,o.order_no::bigint,i.product_id,p.name,o.marketer_id,o.captain_id,o.status::text,o.created_at,o.delivered_at,o.governorate,o.delivery_fee,
 (row_number() over(partition by o.id order by i.id)=1),i.qty,i.unit_price,coalesce(c.capital,p.price),coalesce(c.cost,0),o.fulfillment,o.shipping_cost,o.carrier_id
 from public.orders o join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id left join public.order_item_capital c on c.item_id=i.id
 where public.is_admin() and o.order_source='operations' order by o.created_at desc,o.id desc,i.id desc
$$;
notify pgrst,'reload schema';

revoke all on naturecare_private.marketer_submissions from public,anon,authenticated;
