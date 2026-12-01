-- Louay, 2026-12-01: refund returned goods only; the earned delivery fee stays with the captain.
-- Additive return receipts preserve the original invoice, saved per-unit shares and historical stock source.
begin;
set local lock_timeout = '5s';
alter table public.order_items add column wallet_returned_qty integer not null default 0
 check(wallet_returned_qty>=0 and wallet_returned_qty<=qty);
alter table public.orders add column wallet_refunded_total numeric(12,2) not null default 0
 check(wallet_refunded_total>=0 and wallet_refunded_total<=items_total);
alter table naturecare_private.personal_orders drop constraint personal_orders_state_check;
alter table naturecare_private.personal_orders add constraint personal_orders_state_check
 check(state in ('held','paid','partially_refunded','released','refunded'));
create table naturecare_private.personal_returns(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id),
 actor_id uuid not null references auth.users(id),
 request_id uuid not null,
 fingerprint bytea not null,
 created_at timestamptz not null default clock_timestamp(),
 note text not null check(length(btrim(note)) between 3 and 500),
 restock boolean not null,
 amount numeric(12,2) not null check(amount>=0),
 unique(actor_id,request_id)
);
create index personal_returns_order on naturecare_private.personal_returns(order_id,created_at,id);
create table naturecare_private.personal_return_items(
 return_id uuid not null references naturecare_private.personal_returns(id),
 item_id uuid not null references public.order_items(id),
 qty integer not null check(qty>0),
 unit_price numeric(12,2) not null check(unit_price>=0),
 warehouse_id uuid references public.warehouses(id),
 primary key(return_id,item_id)
);
alter table naturecare_private.personal_returns enable row level security;
alter table naturecare_private.personal_return_items enable row level security;
revoke all on naturecare_private.personal_returns,naturecare_private.personal_return_items from public,anon,authenticated;

create function naturecare_private.personal_return_summary(p_order uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('refunded',case when w.state='refunded' then o.items_total else o.wallet_refunded_total end,
 'net_products',case when w.state='refunded' then 0 else o.items_total-o.wallet_refunded_total end,
 'fee_retained',o.delivery_fee,'partial',w.state='partially_refunded',
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'at',r.created_at,'amount',r.amount,'note',r.note,'restock',r.restock,
 'items',(select jsonb_agg(jsonb_build_object('name',l.product_name,'qty',x.qty,'unit_price',x.unit_price) order by x.item_id)
 from naturecare_private.personal_return_items x join naturecare_private.personal_order_lines l on l.item_id=x.item_id where x.return_id=r.id)) order by r.created_at desc,r.id)
 from naturecare_private.personal_returns r where r.order_id=p_order),'[]'::jsonb))
 from public.orders o join naturecare_private.personal_orders w on w.order_id=o.id where o.id=p_order
$$;

create function public.personal_return_context(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; lines jsonb;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select * into o from public.orders where id=p_order and order_source='personal_wallet';
 if o.id is null then raise exception 'الطلب الشخصي غير متاح'; end if;
 select jsonb_agg(jsonb_build_object('item_id',i.id,'name',l.product_name,'qty',i.qty,
 'returned_qty',case when o.status='returned' then i.qty else i.wallet_returned_qty end,
 'remaining_qty',case when o.status='returned' then 0 else i.qty-i.wallet_returned_qty end,'unit_price',l.unit_price) order by i.id)
 into lines from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id where i.order_id=o.id;
 return jsonb_build_object('order_id',o.id,'order_no',o.order_no,'eligible',o.status='delivered',
 'revision',md5(jsonb_build_object('status',o.status,'items',lines,'refunded',o.wallet_refunded_total)::text),
 'items',coalesce(lines,'[]'::jsonb),'returns',naturecare_private.personal_return_summary(o.id));
end $$;

-- No caller can turn a metadata update into a financial return through an old order editor.
create function naturecare_private.wallet_return_metadata_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare oid uuid;
begin
 if tg_table_name='orders' then
  oid:=new.id;
  if (tg_op='INSERT' and new.wallet_refunded_total=0) or
   (tg_op='UPDATE' and new.wallet_refunded_total=old.wallet_refunded_total and not
    (old.order_source='personal_wallet' and old.status='delivered' and new.status='returned')) then return new; end if;
 else
  oid:=new.order_id;
  if (tg_op='INSERT' and new.wallet_returned_qty=0) or (tg_op='UPDATE' and new.wallet_returned_qty=old.wallet_returned_qty) then return new; end if;
 end if;
 if current_setting('naturecare.personal_return',true) is distinct from oid::text then
  raise exception 'سجّل المرتجع من مسار المنتجات والكميات المعتمد';
 end if;
 return new;
end $$;
create trigger wallet_return_metadata before insert or update on public.orders for each row execute function naturecare_private.wallet_return_metadata_guard();
create trigger wallet_return_metadata before insert or update on public.order_items for each row execute function naturecare_private.wallet_return_metadata_guard();

create function public.personal_return_submit(p_request uuid,p_order uuid,p_revision text,p_items jsonb,p_note text,p_restock boolean default true) returns jsonb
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
 perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_refund',refund,o.id,receipt,
 'استرداد منتجات من الطلب #'||o.order_no||'؛ أجرة التوصيل المنفذ باقية — '||btrim(p_note),actor,'personal:refund-receipt:'||receipt);
 for person in select (s->>'user_id')::uuid user_id,s->>'role' role,sum((s->>'amount')::numeric*x.qty) amount
 from jsonb_to_recordset(packet) as x(item_id uuid,qty integer) join naturecare_private.personal_order_lines l on l.item_id=x.item_id
 cross join lateral jsonb_array_elements(l.shares) s group by 1,2 order by 1,2 loop
  perform naturecare_private.ledger_add(person.user_id,person.role,'order_return',-person.amount,o.id,receipt,
   'عكس حصة القطع المرتجعة من الطلب #'||o.order_no||' — '||btrim(p_note),actor,'personal:return-receipt:'||receipt||':'||person.role||':'||person.user_id);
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

-- Full-return buttons use the same receipts and only return the quantity still held by the buyer.
alter function public.return_order(uuid,boolean,text) rename to return_order_before_personal_partial;
alter function public.return_order_before_personal_partial(uuid,boolean,text) set schema naturecare_private;
revoke all on function naturecare_private.return_order_before_personal_partial(uuid,boolean,text) from public,anon,authenticated,service_role;
create function public.return_order(p_order uuid,p_restock boolean default true,p_note text default null) returns void
language plpgsql security definer set search_path='' as $$
declare ctx jsonb; items jsonb; o public.orders;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id=p_order for update;
 if o.order_source is distinct from 'personal_wallet' then perform naturecare_private.return_order_before_personal_partial(p_order,p_restock,p_note);return; end if;
 ctx:=public.personal_return_context(p_order);
 select jsonb_agg(jsonb_build_object('item_id',x->>'item_id','qty',(x->>'remaining_qty')::int)) into items
 from jsonb_array_elements(ctx->'items') x where (x->>'remaining_qty')::int>0;
 perform public.personal_return_submit(gen_random_uuid(),p_order,ctx->>'revision',coalesce(items,'[]'),p_note,p_restock);
end $$;

alter function public.admin_order_details(uuid) rename to admin_order_details_before_partial;
alter function public.admin_order_details_before_partial(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_partial(uuid) from public,anon,authenticated,service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb; ctx jsonb;
begin
 r:=naturecare_private.admin_order_details_before_partial(p_order);
 if r->>'order_source'<>'personal_wallet' then return r; end if;
 ctx:=public.personal_return_context(p_order);
 return r||jsonb_build_object('return_context',ctx,'returns',ctx->'returns',
  'items',(select jsonb_agg(e||jsonb_build_object('returned_qty',i.wallet_returned_qty,'remaining_qty',i.qty-i.wallet_returned_qty) order by n)
   from jsonb_array_elements(r->'items') with ordinality x(e,n) join public.order_items i on i.id=(e->>'id')::uuid));
end $$;

create or replace function public.personal_order_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor();
begin
 return coalesce((select jsonb_agg(x order by x.created_at desc,x.id) from (
 select o.id,o.order_no,o.status,o.created_at,o.total,o.items_total,o.delivery_fee,w.state,o.customer_address,o.customer_name,o.customer_phone,
 naturecare_private.personal_return_summary(o.id) returns,
 (select jsonb_agg(jsonb_build_object('name',l.product_name,'qty',i.qty,'unit_price',i.unit_price,
 'returned_qty',case when o.status='returned' then i.qty else i.wallet_returned_qty end) order by i.id)
 from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id where i.order_id=o.id) items
 from naturecare_private.personal_orders w join public.orders o on o.id=w.order_id where w.buyer_id=a.user_id order by o.created_at desc,o.id limit 100) x),'[]');
end $$;

alter function naturecare_private.personal_restore_validate() rename to personal_restore_validate_before_partial;
create function naturecare_private.personal_restore_validate() returns void
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.personal_restore_validate_before_partial();
 if exists(select 1 from public.order_items i where i.wallet_returned_qty<>
  coalesce((select sum(x.qty) from naturecare_private.personal_return_items x where x.item_id=i.id),0))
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

revoke all on function naturecare_private.personal_return_summary(uuid),naturecare_private.wallet_return_metadata_guard(),
 naturecare_private.personal_restore_validate(),naturecare_private.personal_restore_validate_before_partial() from public,anon,authenticated;
revoke all on function public.personal_return_context(uuid),public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean),
 public.return_order(uuid,boolean,text),public.admin_order_details(uuid),public.personal_order_list() from public,anon;
grant execute on function public.personal_return_context(uuid),public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean),
 public.return_order(uuid,boolean,text),public.admin_order_details(uuid),public.personal_order_list() to authenticated;
create or replace function public.commerce_sales_results() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return (with delivered as (
  select i.product_id, i.qty-i.wallet_returned_qty qty, coalesce(s.admin_price,least(c.capital,i.unit_price)) revenue, c.cost,
   c.price_usd,c.cost_usd,c.marketer_points,c.supervisor_points,s.membership_id,s.supervisor_auth_id
  from public.orders o join public.order_items i on i.order_id=o.id
  join public.order_item_capital c on c.item_id=i.id
  left join public.order_price_snapshots s on s.item_id=i.id
  where o.status='delivered'
 ), margins as (
  select p.id,p.name,sum(d.qty) qty,sum(d.revenue*d.qty) revenue,sum(d.cost*d.qty) cost,
   sum((d.revenue-d.cost)*d.qty) margin,
   sum((d.price_usd-d.cost_usd)*d.qty) margin_usd,
   coalesce(sum(d.qty) filter(where d.price_usd is null or d.cost_usd is null),0) missing_usd
  from delivered d join public.products p on p.id=d.product_id group by p.id,p.name
 ), rewards as (
  select 'marketer' role,m.id,m.name,sum(d.marketer_points::bigint*d.qty) points
  from delivered d join public.marketer_memberships m on m.id=d.membership_id
  where d.marketer_points>0 group by m.id,m.name
  union all
  select 'supervisor',u.id,coalesce(u.email,u.phone,u.id::text),sum(d.supervisor_points::bigint*d.qty)
  from delivered d join auth.users u on u.id=d.supervisor_auth_id
  where d.supervisor_points>0 group by u.id,u.email,u.phone
 )
 select jsonb_build_object('margins',coalesce((select jsonb_agg(m order by m.name,m.id) from margins m),'[]'::jsonb),
  'rewards',coalesce((select jsonb_agg(r order by r.role,r.name,r.id) from rewards r),'[]'::jsonb)));
end $$;

create or replace view captain_balances with (security_invoker = true) as
select c.id as captain_id, c.name,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_total,
  coalesce((select sum(delivery_fee) from orders o where o.captain_id = c.id and o.status = 'delivered' and o.order_source <> 'personal_wallet'), 0) + coalesce((select sum(amount) from captain_payments p where p.captain_id=c.id and p.kind='wallet_fee'),0) as fees_total,
  coalesce((select count(*) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_count,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) as paid_total,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0)
   - coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) as balance,
  coalesce((select sum(items_total-wallet_refunded_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as sales_total,
  coalesce((select sum(list_total-coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as list_total,
  coalesce((select sum(items_total-wallet_refunded_total-list_total+coalesce((select sum(i.wallet_returned_qty*i.list_price) from public.order_items i where i.order_id=o.id),0)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as variance
from captains c;

create or replace function dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare low int; day_start timestamptz; res jsonb;
begin
  if not is_admin() then raise exception 'غير مسموح'; end if;
  select coalesce((select value::int from settings where key = 'low_stock'), 3) into low;
  day_start := date_trunc('day', now() at time zone 'Asia/Amman') at time zone 'Asia/Amman';
  select jsonb_build_object(
    'by_status', (select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) from (select status, count(*) c from orders group by status) x),
    'delivered_today', (select count(*) from orders where status = 'delivered' and delivered_at >= day_start),
    'sales_today', (select coalesce(sum(items_total-wallet_refunded_total), 0) from orders where status = 'delivered' and delivered_at >= day_start),
    'owed_total', (select coalesce(sum(balance), 0) from captain_balances),
    'low_stock', (select coalesce(jsonb_agg(jsonb_build_object('warehouse', w.name, 'product', p.name, 'qty', s.qty) order by s.qty), '[]'::jsonb)
                  from stock s join warehouses w on w.id = s.warehouse_id join products p on p.id = s.product_id
                  where s.qty <= low and p.active)
  ) into res;
  return res;
end $$;


commit;
