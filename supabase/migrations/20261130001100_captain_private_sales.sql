-- Captain private sales (owner decision, 29 Nov 2026): the delivery captain sells from his own stock through the
-- "+" button. No customer data is asked: the order is created in the captain's name and number. It is priced like a
-- marketer order without a team margin: the administration price plus, when the captain chose to add profit, his
-- own profit within the product ceiling. He owes the administration the administration price only; his profit stays
-- with him and feeds "my private profits". The stock is reserved from his warehouse at once and leaves it when he
-- delivers; cancelling releases it. A private order cannot be handed to another captain or restored after cancel.

begin;
set local lock_timeout = '5s';

alter table public.orders drop constraint orders_order_source_check;
alter table public.orders add constraint orders_order_source_check check (order_source in ('operations','marketer_app','captain_sale'));

create table naturecare_private.captain_sale_lines (
 item_id uuid primary key references public.order_items(id) on delete cascade,
 admin_price numeric(12,2) not null check (admin_price >= 0),
 profit numeric(12,2) not null check (profit >= 0),
 profit_cap numeric(7,2)
);
revoke all on naturecare_private.captain_sale_lines from public, anon, authenticated;

-- Private orders keep their own customer list and click guard out of the shared ones.
create or replace function public.trg_customer() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare ph text := norm_phone(new.customer_phone);
begin
  if new.order_source = 'captain_sale' then return new; end if;
  if ph<>'' then
    insert into customers(phone,name,first_order_at,last_order_at) values(ph,new.customer_name,new.created_at,new.created_at)
    on conflict(phone) do update set name=excluded.name,
      first_order_at=least(customers.first_order_at,excluded.first_order_at), last_order_at=greatest(customers.last_order_at,excluded.last_order_at);
  end if; return new; end $function$;

create or replace function public.trg_dup_guard() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_table_name='captain_payments' then
  perform public.guard_once('cp|'||new.captain_id||'|'||new.amount||'|'||coalesce(new.note,''),15);
 elsif tg_table_name='marketer_payments' then
  perform public.guard_once('mp|'||new.marketer_id||'|'||new.amount||'|'||coalesce(new.note,''),15);
 elsif tg_table_name='orders' then
  if new.order_source in ('marketer_app','captain_sale') then return new; end if;
  if not exists(select 1 from public.order_submissions where actor_id=auth.uid() and request_id::text=current_setting('app.order_submission',true) and order_id is null) then
   perform public.guard_once('o|'||coalesce(auth.uid()::text,'')||'|'||new.customer_name||'|'||coalesce(new.customer_phone,'')||'|'||coalesce(new.captain_id::text,'')||'|'||coalesce(new.note,''),15);
  end if;
 end if;
 return new;
end $$;

-- Reservations of a private order follow its status; its holder and source never change.
create function naturecare_private.captain_sale_transition() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid := old.fulfillment_warehouse_id; need record;
begin
 if old.order_source<>'captain_sale' then return new; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status and not (old.status='delivered' and new.status='returned') then
  raise exception 'طلب البيع الخاص مغلق؛ أنشئ طلبًا جديدًا'; end if;
 if new.order_source is distinct from old.order_source or new.captain_id is distinct from old.captain_id or new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id then
  raise exception 'طلب البيع الخاص يبقى مع الكابتن الذي أنشأه'; end if;
 if new.status='delivered' and old.status<>'delivered' then
  if wh is null or not exists(select 1 from public.stock_reservations where order_id=old.id) then raise exception 'مخزون الطلب غير محجوز'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.stock_reservations where order_id=old.id));
  for need in delete from public.stock_reservations where order_id=old.id returning product_id,qty loop
   update public.stock set qty=qty-need.qty where warehouse_id=wh and product_id=need.product_id;
   if not found then raise exception 'سجل المخزون المحجوز غير موجود'; end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note) values(wh,need.product_id,-need.qty,'sale',old.id,'بيع خاص للكابتن');
  end loop;
 elsif new.status='cancelled' and old.status<>'cancelled' then
  perform public.lock_stock(array[wh],array(select product_id from public.stock_reservations where order_id=old.id));
  delete from public.stock_reservations where order_id=old.id;
 end if;
 return new;
end $$;
create trigger captain_sale_transition before update on public.orders for each row
 when (old.order_source = 'captain_sale') execute function naturecare_private.captain_sale_transition();

-- Delivery: private orders owe the administration price total (his profit stays with him).
create or replace function public.deliver_order(p_order uuid,p_note text default null) returns void
language plpgsql security definer set search_path='' as $$declare o public.orders; owed numeric; begin
 select * into o from public.orders where id=p_order for update;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 if not(public.is_admin() or coalesce(o.captain_id=public.my_captain_id(),false)) then raise exception 'غير مسموح'; end if;
 if o.order_source='operations' then perform naturecare_private.deliver_order(p_order,p_note); return; end if;
 if o.status not in ('in_delivery','no_answer','closed','other') then raise exception 'الطلب غير جاهز للتسليم'; end if;
 owed:=case when o.order_source='captain_sale' then o.list_total
  when coalesce((select value from public.settings where key='price_mode'),'actual')='list' then o.list_total else o.items_total end;
 update public.orders set status='delivered',delivered_at=now(),owed_amount=owed,captain_note=coalesce(nullif(btrim(p_note),''),captain_note) where id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,'delivered',p_note);
end $$;

-- p_items: [{product_id, qty, profit}]; profit is zero when the captain does not add profit.
create function public.captain_sale_submit(p_request uuid, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); v_actor uuid := public.current_business_auth_id(); cap public.captains; previous public.order_submissions;
 payload bytea; it record; pr public.products; maximum numeric; free bigint; oid uuid; line uuid; sub numeric := 0; base numeric := 0; gain numeric := 0;
 n text := nullif(btrim(coalesce(p_note,'')),''); province text;
begin
 if me is null or v_actor is null then raise exception 'غير مسموح'; end if;
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 payload := sha256(convert_to(jsonb_build_object('kind','captain_sale','items',p_items,'note',n)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('captain-sale:'||v_actor::text||':'||p_request::text,0));
 select s.* into previous from public.order_submissions s where s.actor_id=v_actor and s.request_id=p_request;
 if previous.request_id is not null then
  if previous.fingerprint<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  return jsonb_build_object('order_id',previous.order_id,'order_no',(select order_no from public.orders where id=previous.order_id));
 end if;
 insert into public.order_submissions(actor_id,request_id,fingerprint) values(v_actor,p_request,payload);
 select * into cap from public.captains where id=me and active for update;
 if cap.warehouse_id is null then raise exception 'اربط حسابك بمستودع فعال أولًا'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضف من منتج إلى 100 منتج'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّد كميات المنتج المكرر'; end if;
 perform public.lock_stock(array[cap.warehouse_id],array(select (value->>'product_id')::uuid from jsonb_array_elements(p_items)));
 select p.name into province from public.warehouses w join public.delivery_provinces p on p.id=w.province_id where w.id=cap.warehouse_id;
 insert into public.orders(customer_name,customer_phone,note,captain_id,status,delivery_fee,order_source,governorate,fulfillment_warehouse_id,assignment_reason)
  values(cap.name,cap.phone,n,me,'in_delivery',0,'captain_sale',province,cap.warehouse_id,'بيع خاص للكابتن') returning id into oid;
 for it in select * from jsonb_to_recordset(p_items) as x(product_id uuid, qty numeric, profit numeric) order by product_id loop
  if it.qty is null or it.qty<>trunc(it.qty) or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عددًا صحيحًا من 1 إلى 10000'; end if;
  select * into pr from public.products where id=it.product_id and active and archived_at is null;
  if pr.id is null then raise exception 'منتج غير متاح للبيع'; end if;
  maximum := case when pr.marketer_profit_cap is null then 0 else trunc(pr.price*pr.marketer_profit_cap/100,2) end;
  if it.profit is null or it.profit<0 or it.profit<>round(it.profit,2) then raise exception 'راجع مبلغ الربح للمنتج %',pr.name; end if;
  if it.profit>maximum then raise exception 'ربحك يتجاوز السقف المسموح للمنتج % (%)',pr.name,maximum; end if;
  select coalesce(s.qty,0)-coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=cap.warehouse_id and r.product_id=pr.id),0)
   into free from (select 1) x left join public.stock s on s.warehouse_id=cap.warehouse_id and s.product_id=pr.id;
  if coalesce(free,0)<it.qty then raise exception 'المتاح من % في مستودعك % فقط',pr.name,greatest(coalesce(free,0),0); end if;
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,pr.id,it.qty::int,pr.price+it.profit,pr.price) returning id into line;
  insert into naturecare_private.captain_sale_lines(item_id,admin_price,profit,profit_cap) values(line,pr.price,it.profit,pr.marketer_profit_cap);
  insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(oid,cap.warehouse_id,pr.id,it.qty::int);
  sub := sub+(pr.price+it.profit)*it.qty; base := base+pr.price*it.qty; gain := gain+it.profit*it.qty;
 end loop;
 update public.orders set items_total=sub, list_total=base, total=sub where id=oid;
 update public.order_submissions set order_id=oid where actor_id=v_actor and request_id=p_request;
 insert into public.order_events(order_id,status,note) values(oid,'in_delivery','طلب بيع خاص للكابتن'||case when gain>0 then '؛ ربحه '||gain else '' end);
 return jsonb_build_object('order_id',oid,'order_no',(select order_no from public.orders where id=oid),'total',sub,'owed',base,'profit',gain);
end $$;

-- "My private profits": delivered private sales in a period, by product and by day (Damascus time).
create function public.captain_sales_summary(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); since timestamptz := now()-make_interval(days=>greatest(1,least(coalesce(p_days,30),366)));
begin
 if me is null then raise exception 'غير مسموح'; end if;
 return (with sold as (
   select o.id,o.delivered_at,i.product_id,p.name,i.qty,i.unit_price,coalesce(l.admin_price,i.list_price) admin_price,coalesce(l.profit,i.unit_price-i.list_price) profit
   from public.orders o join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id
   left join naturecare_private.captain_sale_lines l on l.item_id=i.id
   where o.captain_id=me and o.order_source='captain_sale' and o.status='delivered' and o.delivered_at>=since)
  select jsonb_build_object('days',greatest(1,least(coalesce(p_days,30),366)),
   'orders',(select count(distinct id) from sold),'pieces',coalesce((select sum(qty) from sold),0),
   'revenue',coalesce((select sum(qty*unit_price) from sold),0),'owed',coalesce((select sum(qty*admin_price) from sold),0),
   'profit',coalesce((select sum(qty*profit) from sold),0),
   'open',(select count(*) from public.orders where captain_id=me and order_source='captain_sale' and status not in ('delivered','cancelled','returned')),
   'products',coalesce((select jsonb_agg(x order by (x->>'profit')::numeric desc, x->>'name') from (select jsonb_build_object('product_id',product_id,'name',min(name),
     'qty',sum(qty),'revenue',sum(qty*unit_price),'profit',sum(qty*profit)) x from sold group by product_id) v),'[]'::jsonb),
   'by_day',coalesce((select jsonb_agg(jsonb_build_object('day',d,'orders',c,'profit',g) order by d) from (
     select (delivered_at at time zone 'Asia/Damascus')::date d,count(distinct id) c,sum(qty*profit) g from sold group by 1) v),'[]'::jsonb)));
end $$;

revoke all on function naturecare_private.captain_sale_transition() from public, anon, authenticated;
revoke all on function public.deliver_order(uuid,text), public.captain_sale_submit(uuid,jsonb,text), public.captain_sales_summary(integer) from public, anon;
grant execute on function public.deliver_order(uuid,text), public.captain_sale_submit(uuid,jsonb,text), public.captain_sales_summary(integer) to authenticated;

notify pgrst, 'reload schema';
commit;
