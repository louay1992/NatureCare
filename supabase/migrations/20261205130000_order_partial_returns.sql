-- Louay, 2026-12-05: partial returns for any delivered sales or shipping order, from the console.
-- A receipt returns some pieces of a delivered order. Each beneficiary loses exactly the saved per-unit share of the
-- returned pieces (marketer, supervisor, sales manager, deputy), the pieces go back to the warehouse they left, the
-- captain's due amount (delivery) or the shipping company's due amount (shipping, before settlement) drops by the
-- refund, the marketer's points drop, and a retry never counts twice. The original invoice stays as it was: the
-- returned quantities and the refunded total accumulate in order_items.wallet_returned_qty and
-- orders.wallet_refunded_total, already read by the reports. Personal wallet orders keep their own receipts.
begin;
set local lock_timeout = '5s';

create table naturecare_private.order_returns(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id),
 actor_id uuid not null references auth.users(id),
 request_id uuid not null,
 fingerprint bytea not null,
 created_at timestamptz not null default clock_timestamp(),
 note text not null check(length(btrim(note)) between 3 and 500),
 restock boolean not null,
 warehouse_id uuid references public.warehouses(id),
 refund numeric(12,2) not null check(refund>=0),
 owed_reduction numeric(12,2) not null check(owed_reduction>=0),
 cod_reduction numeric(12,2) not null check(cod_reduction>=0),
 points bigint not null check(points>=0),
 shares_posted boolean not null,
 all_returned boolean not null,
 unique(actor_id,request_id)
);
create index order_returns_order on naturecare_private.order_returns(order_id,created_at,id);
create table naturecare_private.order_return_items(
 return_id uuid not null references naturecare_private.order_returns(id),
 item_id uuid not null references public.order_items(id),
 qty integer not null check(qty>0),
 unit_price numeric(12,2) not null check(unit_price>=0),
 primary key(return_id,item_id)
);
create table naturecare_private.order_return_shares(
 return_id uuid not null references naturecare_private.order_returns(id),
 user_id uuid not null,
 role text not null,
 amount numeric(12,2) not null,
 primary key(return_id,user_id,role)
);
alter table naturecare_private.order_returns enable row level security;
alter table naturecare_private.order_return_items enable row level security;
alter table naturecare_private.order_return_shares enable row level security;
revoke all on naturecare_private.order_returns,naturecare_private.order_return_items,naturecare_private.order_return_shares
 from public,anon,authenticated;
create function naturecare_private.order_return_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'إيصالات المرتجع لا تُعدَّل ولا تُحذف'; end $$;
create trigger order_returns_immutable before update or delete on naturecare_private.order_returns
 for each row execute function naturecare_private.order_return_immutable();
create trigger order_return_items_immutable before update or delete on naturecare_private.order_return_items
 for each row execute function naturecare_private.order_return_immutable();
create trigger order_return_shares_immutable before update or delete on naturecare_private.order_return_shares
 for each row execute function naturecare_private.order_return_immutable();

-- Why an order cannot take a return now, or null when it can.
create function naturecare_private.order_return_block(o public.orders) returns text
language sql stable security definer set search_path='' as $$
 select case
  when o.id is null then 'الطلب غير موجود'
  when o.order_source='personal_wallet' then 'الطلب الشخصي يُرجع من مسار الرصيد'
  when coalesce(o.fulfillment,'')='shipping' then 'شحنة النظام القديم لا تقبل مرتجعاً جزئياً'
  when o.status<>'delivered' then 'يمكن إرجاع الطلبات المسلّمة فقط'
  when not exists(select 1 from public.order_items i where i.order_id=o.id and i.wallet_returned_qty<i.qty) then 'لا توجد كميات متبقية للإرجاع'
 end
$$;

create function naturecare_private.order_return_history(p_order uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'at',r.created_at,'note',r.note,'restock',r.restock,
  'warehouse',(select w.name from public.warehouses w where w.id=r.warehouse_id),'refund',r.refund,
  'owed_reduction',r.owed_reduction,'cod_reduction',r.cod_reduction,'points',r.points,'shares_posted',r.shares_posted,
  'all_returned',r.all_returned,
  'by',(select coalesce(nullif(a.name,''),a.email) from public.admins a where a.auth_user_id=r.actor_id limit 1),
  'items',(select jsonb_agg(jsonb_build_object('name',coalesce(s.product_name,p.name),'qty',x.qty,'unit_price',x.unit_price) order by x.item_id)
   from naturecare_private.order_return_items x join public.order_items i on i.id=x.item_id
   join public.products p on p.id=i.product_id left join public.order_price_snapshots s on s.item_id=i.id where x.return_id=r.id),
  'shares',(select coalesce(jsonb_agg(jsonb_build_object('role',h.role,'name',naturecare_private.person_name(h.user_id),'amount',h.amount) order by h.role,h.user_id),'[]'::jsonb)
   from naturecare_private.order_return_shares h where h.return_id=r.id)) order by r.created_at desc,r.id),'[]'::jsonb)
 from naturecare_private.order_returns r where r.order_id=p_order
$$;

create function public.order_return_context(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; lines jsonb; block text;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select * into o from public.orders where id=p_order;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 block:=naturecare_private.order_return_block(o);
 select jsonb_agg(jsonb_build_object('item_id',i.id,'product_id',i.product_id,'name',coalesce(s.product_name,p.name),'qty',i.qty,
  'returned_qty',i.wallet_returned_qty,'remaining_qty',i.qty-i.wallet_returned_qty,'unit_price',i.unit_price) order by i.id)
 into lines from public.order_items i join public.products p on p.id=i.product_id left join public.order_price_snapshots s on s.item_id=i.id
 where i.order_id=o.id;
 return jsonb_build_object('order_id',o.id,'order_no',o.order_no,'order_source',o.order_source,
  'kind',case when o.fulfillment_type='shipping' then 'shipping' else 'delivery' end,
  'eligible',block is null,'reason',block,
  'revision',md5(jsonb_build_object('status',o.status,'items',lines,'refunded',o.wallet_refunded_total,'owed',o.owed_amount,'cod',o.cod_amount,'cod_state',o.cod_state)::text),
  'items',coalesce(lines,'[]'::jsonb),
  'summary',jsonb_build_object('items_total',o.items_total,'delivery_fee',o.delivery_fee,'refunded',o.wallet_refunded_total,
   'owed_amount',o.owed_amount,'cod_amount',o.cod_amount,'cod_state',o.cod_state,'payment_method',o.payment_method),
  'history',naturecare_private.order_return_history(o.id));
end $$;

-- The exact effect of returning the given pieces, shared by the preview and the receipt so both always agree.
--  refund: the customer's money for the pieces. With an order-level price change (price_adjust) it is the pieces'
--   share of the invoice; the last pieces take exactly what is left, so the receipts always add up to the invoice.
--  owed_reduction: the captain's due drops by the same share of what he owes (actual or list price, as fixed at
--   delivery). Shipping orders owe nothing to a captain.
--  cod_reduction: a shipping company that has not paid yet owes the refund less. After its payment NatureCare refunds.
--  shares: the saved per-unit shares of the returned pieces, per beneficiary. When the last pieces go back, each
--   beneficiary's reversal is exactly what is still credited for this order, so nothing is left over by rounding.
create function naturecare_private.order_return_pick(p_items jsonb) returns table(item_id uuid,qty integer)
language sql immutable set search_path='' as $$
 select x.item_id::uuid,x.qty::integer from jsonb_to_recordset(p_items) as x(item_id text,qty numeric)
$$;
create function naturecare_private.order_return_compute(o public.orders,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare packet jsonb; entry record; gross numeric; picked numeric; all_back boolean; refund numeric; prev_owed numeric;
 original numeric; list_basis boolean; basis_gross numeric; basis_picked numeric; owed_red numeric:=0; cod_red numeric:=0;
 posted boolean; shares jsonb; pts bigint; wh uuid;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'اختر منتجات المرتجع وكمياتها'; end if;
 select jsonb_agg(value order by value->>'item_id') into packet from jsonb_array_elements(p_items);
 if (select count(distinct value->>'item_id') from jsonb_array_elements(packet))<>jsonb_array_length(packet) then raise exception 'لا تكرر بند المرتجع'; end if;
 for entry in select * from jsonb_to_recordset(packet) as x(item_id text,qty numeric) loop
  if entry.qty is null or entry.qty<>trunc(entry.qty) or entry.qty<1 or entry.qty>10000 then raise exception 'كمية المرتجع يجب أن تكون عدداً صحيحاً موجباً'; end if;
  if entry.item_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not exists(select 1 from public.order_items i
   where i.id=entry.item_id::uuid and i.order_id=o.id and entry.qty<=i.qty-i.wallet_returned_qty) then
   raise exception 'كمية المرتجع تتجاوز المتبقي أو البند لا يتبع الطلب'; end if;
 end loop;
 select sum(i.qty*i.unit_price),sum(coalesce(k.qty,0)*i.unit_price),bool_and(i.wallet_returned_qty+coalesce(k.qty,0)=i.qty),
  sum(i.qty*i.list_price),sum(coalesce(k.qty,0)*i.list_price)
 into gross,picked,all_back,basis_gross,basis_picked
 from public.order_items i left join naturecare_private.order_return_pick(packet) k on k.item_id=i.id where i.order_id=o.id;
 refund:=case when all_back then o.items_total-o.wallet_refunded_total when gross>0 then round(picked*o.items_total/gross,2) else 0 end;
 refund:=greatest(0,least(refund,o.items_total-o.wallet_refunded_total));
 if o.fulfillment_type is distinct from 'shipping' and coalesce(o.owed_amount,0)>0 then
  select coalesce(sum(r.owed_reduction),0) into prev_owed from naturecare_private.order_returns r where r.order_id=o.id;
  original:=o.owed_amount+prev_owed;
  list_basis:=o.order_source='captain_sale' or (original=o.list_total and o.list_total<>o.items_total);
  if not list_basis then basis_gross:=gross;basis_picked:=picked; end if;
  owed_red:=case when all_back then o.owed_amount when basis_gross>0 then round(basis_picked*original/basis_gross,2) else 0 end;
  owed_red:=greatest(0,least(owed_red,o.owed_amount));
 end if;
 if o.fulfillment_type='shipping' and o.cod_state='due_from_carrier' then cod_red:=greatest(0,least(refund,coalesce(o.cod_amount,0))); end if;
 posted:=exists(select 1 from naturecare_private.ledger_entries e where e.order_id=o.id and e.kind='order_profit');
 select coalesce(jsonb_agg(jsonb_build_object('user_id',z.user_id,'role',z.role,'name',naturecare_private.person_name(z.user_id),'amount',z.amount)
  order by z.role,z.user_id),'[]'::jsonb) into shares from (
  select y.user_id,y.role,case when all_back and posted then coalesce((select sum(e.amount) from naturecare_private.ledger_entries e
    where e.order_id=o.id and e.user_id=y.user_id and e.role=y.role and e.kind in ('order_profit','order_return')),0)
   else round(sum(y.amount),2) end amount
  from (
   select m.auth_user_id user_id,'marketer' role,k.qty*s.marketer_profit amount from naturecare_private.order_return_pick(packet) k
    join public.order_price_snapshots s on s.item_id=k.item_id join public.marketer_memberships m on m.id=s.membership_id
   union all select s.supervisor_auth_id,'supervisor',k.qty*(s.marketer_price-s.admin_price) from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.manager_auth_id,'manager',k.qty*s.manager_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.deputy_auth_id,'deputy',k.qty*s.deputy_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
  ) y where y.user_id is not null group by y.user_id,y.role) z where round(z.amount,2)<>0;
 select coalesce(sum(k.qty::bigint*c.marketer_points),0) into pts from naturecare_private.order_return_pick(packet) k join public.order_item_capital c on c.item_id=k.item_id;
 if not exists(select 1 from naturecare_private.marketer_point_lots l where l.order_id=o.id and l.reversed_at is null) then pts:=0; end if;
 wh:=coalesce((select m.warehouse_id from public.stock_movements m where m.order_id=o.id and m.kind='sale' and m.qty<0 order by m.created_at,m.id limit 1),
  o.fulfillment_warehouse_id,(select c.warehouse_id from public.captains c where c.id=o.captain_id));
 return jsonb_build_object('items',(select jsonb_agg(jsonb_build_object('item_id',i.id,'name',coalesce(s.product_name,p.name),'qty',k.qty,'unit_price',i.unit_price) order by i.id)
   from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id join public.products p on p.id=i.product_id
   left join public.order_price_snapshots s on s.item_id=i.id),
  'refund',refund,'owed_reduction',owed_red,'cod_reduction',cod_red,'customer_refund_by',case
   when o.fulfillment_type='shipping' and cod_red>0 then 'carrier' when o.fulfillment_type='shipping' then 'naturecare'
   when owed_red>0 then 'captain' else 'naturecare' end,
  'shares',shares,'shares_posted',posted,'points',pts,'warehouse_id',wh,
  'warehouse',(select w.name from public.warehouses w where w.id=wh),'all_returned',all_back,
  'delivery_fee_kept',o.delivery_fee);
end $$;

create function public.order_return_preview(p_order uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; block text;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select * into o from public.orders where id=p_order;
 block:=naturecare_private.order_return_block(o);
 if block is not null then raise exception '%',block; end if;
 return naturecare_private.order_return_compute(o,p_items);
end $$;

-- One receipt. Every effect is the preview's, computed again under the order lock after checking its revision.
create function public.order_return_submit(p_request uuid,p_order uuid,p_revision text,p_items jsonb,p_note text,p_restock boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); o public.orders; previous naturecare_private.order_returns; packet jsonb;
 fp bytea; eff jsonb; block text; receipt uuid; wh uuid; person record; lot naturecare_private.marketer_point_lots; pts bigint;
 keep bigint; debt bigint; n text:=btrim(coalesce(p_note,'')); pieces integer; all_back boolean; owed_red numeric; cod_red numeric;
 refund numeric; old_personal text; old_return text; old_ship text; summary text;
begin
 if not public.is_admin() or actor is null then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if p_request is null or p_order is null or p_restock is null then raise exception 'بيانات المرتجع غير مكتملة'; end if;
 if length(n) not between 3 and 500 then raise exception 'اكتب سبب المرتجع من 3 إلى 500 حرف'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'اختر منتجات المرتجع وكمياتها'; end if;
 select jsonb_agg(value order by value->>'item_id') into packet from jsonb_array_elements(p_items);
 fp:=sha256(convert_to(jsonb_build_object('order',p_order,'revision',p_revision,'items',coalesce(packet,'[]'::jsonb),'note',n,'restock',p_restock)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('order-return:'||actor||':'||p_request,0));
 select * into previous from naturecare_private.order_returns where actor_id=actor and request_id=p_request;
 if previous.id is not null then
  if previous.fingerprint<>fp then raise exception 'معرف المرتجع استُخدم لبيانات مختلفة'; end if;
  return jsonb_build_object('id',previous.id,'order_id',previous.order_id,'refund',previous.refund,'owed_reduction',previous.owed_reduction,
   'cod_reduction',previous.cod_reduction,'all_returned',previous.all_returned,'replayed',true);
 end if;
 select * into o from public.orders where id=p_order for update;
 block:=naturecare_private.order_return_block(o);
 if block is not null then raise exception '%',block; end if;
 if p_revision is distinct from public.order_return_context(o.id)->>'revision' then raise exception 'تغيّرت كميات المرتجع أو مبالغه؛ حدّث المعاينة قبل التأكيد'; end if;
 eff:=naturecare_private.order_return_compute(o,packet);
 refund:=(eff->>'refund')::numeric;owed_red:=(eff->>'owed_reduction')::numeric;cod_red:=(eff->>'cod_reduction')::numeric;
 all_back:=(eff->>'all_returned')::boolean;pts:=(eff->>'points')::bigint;wh:=nullif(eff->>'warehouse_id','')::uuid;
 if p_restock and wh is null then raise exception 'مستودع البيع الأصلي غير معروف؛ سجّل المرتجع دون إعادة للجرد وراجع الجرد'; end if;
 if p_restock then perform public.lock_stock(array[wh],array(select i.product_id from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id)); end if;
 for person in select (s->>'user_id')::uuid user_id from jsonb_array_elements(eff->'shares') s order by 1 loop
  perform pg_advisory_xact_lock(61372,hashtext(person.user_id::text));
 end loop;
 insert into naturecare_private.order_returns(order_id,actor_id,request_id,fingerprint,note,restock,warehouse_id,refund,owed_reduction,cod_reduction,points,shares_posted,all_returned)
 values(o.id,actor,p_request,fp,n,p_restock,case when p_restock then wh end,refund,owed_red,cod_red,pts,(eff->>'shares_posted')::boolean,all_back) returning id into receipt;
 insert into naturecare_private.order_return_items(return_id,item_id,qty,unit_price)
 select receipt,k.item_id,k.qty,i.unit_price from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id;
 insert into naturecare_private.order_return_shares(return_id,user_id,role,amount)
 select receipt,(s->>'user_id')::uuid,s->>'role',(s->>'amount')::numeric from jsonb_array_elements(eff->'shares') s;
 select sum(k.qty) into pieces from naturecare_private.order_return_pick(packet) k;
 -- Shares already credited are reversed now; a shipping order not yet paid by the company credits only the kept pieces later.
 if (eff->>'shares_posted')::boolean then
  for person in select (s->>'user_id')::uuid user_id,s->>'role' role,(s->>'amount')::numeric amount from jsonb_array_elements(eff->'shares') s order by 1,2 loop
   perform naturecare_private.ledger_add(person.user_id,person.role,'order_return',-person.amount,o.id,receipt,
    'مرتجع جزئي من الطلب #'||o.order_no||' ('||pieces||' قطعة) — '||n,actor,'order-return:'||receipt||':'||person.role||':'||person.user_id);
  end loop;
 end if;
 if p_restock then
  insert into public.stock(warehouse_id,product_id,qty)
  select wh,i.product_id,sum(k.qty) from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id group by i.product_id
  on conflict(warehouse_id,product_id) do update set qty=public.stock.qty+excluded.qty;
  insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note)
  select wh,i.product_id,sum(k.qty),'return',o.id,'مرتجع جزئي #'||o.order_no||' · إيصال '||receipt
  from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id group by i.product_id;
 end if;
 -- Points of the returned pieces leave the order's lot; points already spent become a debt settled from later lots.
 if pts>0 then
  select * into lot from naturecare_private.marketer_point_lots where order_id=o.id and reversed_at is null for update;
  if lot.order_id is not null then
   if pts>=lot.earned then
    update naturecare_private.marketer_point_lots set reversed_at=now() where order_id=o.id;
    debt:=lot.earned-lot.remaining;
   else
    keep:=greatest(0,lot.remaining-pts);debt:=pts-(lot.remaining-keep);
    update naturecare_private.marketer_point_lots set earned=earned-pts,remaining=keep where order_id=o.id;
   end if;
   if debt>0 then
    insert into naturecare_private.marketer_point_debts(member_id,points) values(lot.member_id,debt)
    on conflict(member_id) do update set points=naturecare_private.marketer_point_debts.points+excluded.points;
   end if;
   perform naturecare_private.marketer_settle_debt(lot.member_id);
  end if;
 end if;
 old_personal:=current_setting('naturecare.personal_return',true);old_return:=current_setting('naturecare.order_return',true);
 old_ship:=current_setting('naturecare.shipping_op',true);
 perform set_config('naturecare.personal_return',o.id::text,true);perform set_config('naturecare.order_return',o.id::text,true);
 if all_back and o.fulfillment_type='shipping' then perform set_config('naturecare.shipping_op','on',true); end if;
 update public.order_items i set wallet_returned_qty=i.wallet_returned_qty+k.qty
 from naturecare_private.order_return_pick(packet) k where i.id=k.item_id;
 update public.orders set wallet_refunded_total=wallet_refunded_total+refund,
  owed_amount=case when owed_amount is null then null else owed_amount-owed_red end,
  cod_amount=case when cod_amount is null then null else cod_amount-cod_red end,
  status=case when all_back then 'returned' else status end,
  shipping_stage=case when all_back and fulfillment_type='shipping' then 'return_received' else shipping_stage end
 where id=o.id;
 perform set_config('naturecare.personal_return',coalesce(old_personal,''),true);perform set_config('naturecare.order_return',coalesce(old_return,''),true);
 perform set_config('naturecare.shipping_op',coalesce(old_ship,''),true);
 summary:=(select string_agg(x->>'name'||' × '||(x->>'qty'),'، ' order by x->>'name') from jsonb_array_elements(eff->'items') x);
 insert into public.order_events(order_id,status,note) values(o.id,case when all_back then 'returned' else 'delivered' end,
  case when all_back then 'مرتجع كامل' else 'مرتجع جزئي' end||': '||summary||' · قيمة '||refund||
  case when owed_red>0 then ' · خُفّض المستحق على الكابتن '||owed_red else '' end||
  case when cod_red>0 then ' · خُفّض المستحق على شركة الشحن '||cod_red else '' end||
  case when p_restock then ' · عادت القطع إلى '||coalesce(eff->>'warehouse','المستودع') else ' · دون إعادة إلى الجرد' end||' — '||n);
 if o.captain_id is not null then
  perform public.notify('captain',o.captain_id,'order_return','info',case when all_back then 'مرتجع كامل' else 'مرتجع جزئي' end||' من الطلب #'||o.order_no,
   summary||case when owed_red>0 then '. خُفّض المستحق عليك '||owed_red||' ل.س' else '' end||
   case when p_restock then '. أعد القطع إلى '||coalesce(eff->>'warehouse','المستودع')||'.' else '.' end,o.id);
 end if;
 -- The status change already tells the marketer of a full return; a partial one keeps the order delivered.
 if o.membership_id is not null and not all_back then
  insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
  values(o.membership_id,'order',o.id,'طلب '||o.order_no,'مرتجع جزئي: '||summary||'. عُكست حصة هذه القطع فقط من ربحك، وبقي الطلب مسلّماً.');
  perform naturecare_private.push_marketer_order(o.id,'مرتجع جزئي: '||summary);
 end if;
 return jsonb_build_object('id',receipt,'order_id',o.id,'refund',refund,'owed_reduction',owed_red,'cod_reduction',cod_red,
  'all_returned',all_back,'replayed',false);
end $$;

-- A delivered app line is closed; only the return path may count its returned pieces.
create or replace function naturecare_private.protect_app_line() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.orders; snap public.order_price_snapshots;
begin
 select * into o from public.orders where id=old.order_id for update;
 if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;
 if tg_op='UPDATE' and coalesce(current_setting('naturecare.order_return',true),'')=o.id::text and o.status='delivered'
 and row(new.id,new.order_id,new.product_id,new.qty,new.unit_price,new.list_price) is not distinct from
     row(old.id,old.order_id,old.product_id,old.qty,old.unit_price,old.list_price)
 and new.wallet_returned_qty>old.wallet_returned_qty then return new; end if;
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

-- A full return reverses what is still credited for the order (its profit less any partial reversal), and brings
-- back only the pieces still with the customer.
create or replace function naturecare_private.order_earnings() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record;
begin
  if new.order_source <> 'marketer_app' or new.status is not distinct from old.status then return new; end if;
  if new.status = 'delivered' then
    if new.fulfillment_type = 'shipping' then return new; end if;
    for r in select * from naturecare_private.order_shares(new.id) order by user_id, role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, new.id, null,
        'تسليم طلب رقم ' || new.order_no, null, 'deliver:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  elsif new.status = 'returned' and old.status = 'delivered' then
    for r in select e.user_id, e.role, sum(e.amount) amount from naturecare_private.ledger_entries e
      where e.order_id = new.id and e.kind in ('order_profit','order_return') group by e.user_id, e.role order by e.user_id, e.role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_return', -r.amount, new.id, null,
        'مرتجع طلب رقم ' || new.order_no, null, 'return:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  end if;
  return new;
end $$;

-- Shares credited later (a shipping order when the company pays) count only the pieces the customer kept.
create or replace function naturecare_private.order_shares(p_order uuid) returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path='' as $$
  select x.user_id, x.role, sum(x.amount) from (
    select m.auth_user_id user_id, 'marketer' role, (i.qty - i.wallet_returned_qty) * s.marketer_profit amount
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
      join public.marketer_memberships m on m.id = s.membership_id where i.order_id = p_order
    union all select s.supervisor_auth_id, 'supervisor', (i.qty - i.wallet_returned_qty) * (s.marketer_price - s.admin_price)
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
    union all select s.manager_auth_id, 'manager', (i.qty - i.wallet_returned_qty) * s.manager_share
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
    union all select s.deputy_auth_id, 'deputy', (i.qty - i.wallet_returned_qty) * s.deputy_share
      from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
  ) x where x.user_id is not null group by x.user_id, x.role having round(sum(x.amount), 2) <> 0
$$;

create or replace function naturecare_private.return_order_before_personal_partial(p_order uuid, p_restock boolean default true, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o orders; wh uuid;
begin
  if not is_admin() then raise exception 'غير مسموح'; end if;
  select * into o from orders where id = p_order for update;
  if not found or o.status <> 'delivered' then raise exception 'يمكن إرجاع الطلبات المُسلَّمة فقط'; end if;
  update orders set status = 'returned', captain_note = coalesce(p_note, captain_note) where id = p_order;
  insert into order_events(order_id, status, note)
  values (p_order, 'returned', case when p_restock then 'عادت البضاعة للمستودع' else 'مرتجع بدون إعادة للجرد' end);
  if p_restock then
    select warehouse_id into wh from captains where id = o.captain_id;
    select coalesce((select warehouse_id from stock_movements where order_id=p_order and kind='sale' and qty<0 order by created_at,id limit 1),wh) into wh;
    if wh is not null and exists(select 1 from order_items where order_id = p_order and qty > wallet_returned_qty) then
      perform public.lock_stock(array[wh], array(select product_id from order_items where order_id=p_order and qty > wallet_returned_qty));
      insert into stock(warehouse_id, product_id, qty)
      select wh, product_id, sum(qty - wallet_returned_qty) from order_items where order_id = p_order and qty > wallet_returned_qty group by product_id
      on conflict (warehouse_id, product_id) do update set qty = stock.qty + excluded.qty;
      insert into stock_movements(warehouse_id, product_id, qty, kind, order_id, note)
      select wh, product_id, sum(qty - wallet_returned_qty), 'return', p_order, 'مرتجع طلب #' || o.order_no
      from order_items where order_id = p_order and qty > wallet_returned_qty group by product_id;
    end if;
  end if;
end $$;
revoke all on function naturecare_private.return_order_before_personal_partial(uuid,boolean,text) from public,anon,authenticated,service_role;

-- The console order sheet: receipts, money summary and returned quantity of each line of a sales or shipping order.
alter function public.admin_order_details(uuid) rename to admin_order_details_before_order_returns;
alter function public.admin_order_details_before_order_returns(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_order_returns(uuid) from public,anon,authenticated,service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb; o public.orders;
begin
 r:=naturecare_private.admin_order_details_before_order_returns(p_order);
 if r is null or r->>'order_source'='personal_wallet' then return r; end if;
 select * into o from public.orders where id=p_order;
 return r||jsonb_build_object('order_returns',jsonb_build_object('refunded',o.wallet_refunded_total,
   'net_products',o.items_total-o.wallet_refunded_total,'delivery_fee',o.delivery_fee,'owed_amount',o.owed_amount,
   'cod_amount',o.cod_amount,'cod_state',o.cod_state,'history',naturecare_private.order_return_history(o.id)),
  'items',coalesce((select jsonb_agg(e||jsonb_build_object('returned_qty',i.wallet_returned_qty,'remaining_qty',i.qty-i.wallet_returned_qty) order by n)
   from jsonb_array_elements(r->'items') with ordinality x(e,n) join public.order_items i on i.id=(e->>'id')::uuid),r->'items'));
end $$;
revoke all on function public.admin_order_details(uuid) from public,anon;
grant execute on function public.admin_order_details(uuid) to authenticated;

-- Goals and team challenges measured in pieces or value leave out the returned pieces.
create or replace function naturecare_private.goal_metric_progress(g marketer_sales_goals, p_member uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team uuid;n bigint;personal bigint;previous bigint;begin
 select team_id into team from public.marketer_memberships where id=p_member;
 if g.target is null or (g.team_id is not null and g.team_id is distinct from team) then return null;end if;
 with eligible as(select o.id,o.membership_id,o.customer_phone,o.delivered_at,i.product_id,i.qty-i.wallet_returned_qty qty,c.marketer_points from public.orders o join public.marketer_memberships m on m.id=o.membership_id join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id where o.status='delivered' and i.qty>i.wallet_returned_qty and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at and (o.membership_id=p_member or(g.metric='team_orders' and m.team_id=team)) and(g.product_id is null or i.product_id=g.product_id) and(g.collection_id is null or exists(select 1 from public.product_collection_items x where x.collection_id=g.collection_id and x.product_id=i.product_id)))
 select case g.metric when 'units' then coalesce(sum(qty),0) when 'variety' then count(distinct product_id) when 'points' then coalesce(sum(qty::bigint*marketer_points),0) when 'repeat' then count(distinct id) filter(where exists(select 1 from public.orders old where old.membership_id=p_member and old.status='delivered' and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g') and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8 and old.delivered_at<eligible.delivered_at)) else count(distinct id) end,count(distinct id) filter(where membership_id=p_member) into n,personal from eligible;
 if g.metric='improvement' then select count(*) into previous from public.orders where membership_id=p_member and status='delivered' and delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and delivered_at<g.starts_at;n:=greatest(0,n-previous);end if;
 return jsonb_build_object('progress',n,'contribution',personal,'eligible',g.metric<>'team_orders' or personal>=g.minimum_contribution);
end $function$;

create or replace function naturecare_private.challenge_rows(c naturecare_private.team_challenges)
 RETURNS TABLE(member_id uuid, order_id uuid, amount numeric, delivered_at timestamp with time zone, running numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with eligible as (
    select o.membership_id member_id, o.id order_id, o.delivered_at,
      (case c.metric
        when 'orders' then 1
        when 'sales_value' then (select sum((i.qty-i.wallet_returned_qty) * case c.terms->>'value_basis' when 'customer_invoice' then s.marketer_price + s.marketer_profit
            when 'marketer_price' then s.marketer_price else s.admin_price end)
          from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id)
        when 'product_orders' then case when (select coalesce(sum((i.qty-i.wallet_returned_qty)), 0) from public.order_items i
          where i.order_id = o.id and i.product_id = c.product_id) >= c.min_qty then 1 else 0 end
        else (select coalesce(sum((i.qty-i.wallet_returned_qty)), 0) from public.order_items i where i.order_id = o.id and i.product_id = c.product_id)
      end)::numeric amount
    from public.orders o
      join naturecare_private.team_challenge_members m on m.challenge_id = c.id and m.member_id = o.membership_id
    where o.order_source = 'marketer_app' and o.status = 'delivered' and o.cod_state in ('not_due', 'settled') and o.created_at >= c.starts_at
      and o.delivered_at >= c.starts_at and o.delivered_at < c.ends_at
      and not exists(select 1 from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
        where i.order_id = o.id and s.team_id is distinct from c.team_id))
  select e.member_id, e.order_id, e.amount, e.delivered_at, sum(e.amount) over (order by e.delivered_at, e.order_id)
  from eligible e where coalesce(e.amount, 0) > 0
$function$;

-- Every postponement of a marketer's order, and every new date for it, reaches the marketer: in her inbox and by push.
-- Damascus time, the reason the captain chose and the note he meant for her; never his private note.
create function naturecare_private.damascus_when(p_at timestamptz) returns text
language sql immutable set search_path='' as $$
 select (array['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'])[extract(dow from p_at at time zone 'Asia/Damascus')::int+1]
  ||' '||extract(day from p_at at time zone 'Asia/Damascus')::int||' '||
  (array['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'])[extract(month from p_at at time zone 'Asia/Damascus')::int]
$$;
create function naturecare_private.postpone_notice_marketer() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.orders; body text; same_day boolean;
begin
 if new.kind<>'postpone' or new.status<>'open' then return null; end if;
 if tg_op='UPDATE' and new.postpone_count<=old.postpone_count then return null; end if;
 select * into o from public.orders where id=new.order_id;
 if o.membership_id is null then return null; end if;
 same_day:=(new.deliver_from at time zone 'Asia/Damascus')::date=(new.deliver_to at time zone 'Asia/Damascus')::date;
 body:='أُجّل التوصيل إلى '||naturecare_private.damascus_when(new.deliver_from)||' من '||to_char(new.deliver_from at time zone 'Asia/Damascus','HH24:MI')||
  ' إلى '||case when same_day then '' else naturecare_private.damascus_when(new.deliver_to)||' ' end||to_char(new.deliver_to at time zone 'Asia/Damascus','HH24:MI')||
  case when new.confirmed then ' (موعد مؤكد مع الزبون)' else ' (موعد مقترح)' end||
  ' · السبب: '||case new.reason when 'customer_request' then 'طلب الزبون' when 'not_available' then 'الزبون غير متاح'
   when 'no_answer' then 'لم يرد الزبون' when 'unreachable' then 'تعذّر الوصول إلى الزبون' else 'سبب آخر' end||
  coalesce(' · ملاحظة الكابتن: '||nullif(btrim(new.shared_note),''),'')||
  case when new.postpone_count>1 then ' · مرات التأجيل: '||new.postpone_count else '' end;
 insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body) values(o.membership_id,'order',o.id,'طلب '||o.order_no,body);
 perform naturecare_private.push_marketer_order(o.id,body);
 return null;
end $$;
create trigger postpone_notice_marketer after insert or update on naturecare_private.order_followups
 for each row execute function naturecare_private.postpone_notice_marketer();
revoke all on function naturecare_private.damascus_when(timestamptz),naturecare_private.postpone_notice_marketer() from public,anon,authenticated;

revoke all on function naturecare_private.order_return_immutable(),naturecare_private.order_return_block(public.orders),
 naturecare_private.order_return_history(uuid),naturecare_private.order_return_compute(public.orders,jsonb),naturecare_private.order_return_pick(jsonb) from public,anon,authenticated;
revoke all on function public.order_return_context(uuid),public.order_return_preview(uuid,jsonb),public.order_return_submit(uuid,uuid,text,jsonb,text,boolean) from public,anon;
grant execute on function public.order_return_context(uuid),public.order_return_preview(uuid,jsonb),public.order_return_submit(uuid,uuid,text,jsonb,text,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
