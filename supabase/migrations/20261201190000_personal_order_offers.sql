-- Louay, 2026-12-01: management offers for purchases paid from the balance. Management sets tiers (a minimum purchase,
-- then a fixed discount, a percentage, free delivery, or a discount with free delivery). The best tier the basket reaches
-- applies. The buyer's hold is the net total; the company bears the discount. Returns refund the product value minus the
-- discount share, so a discount cannot be kept by returning goods. The delivering captain's fee is never reduced.
begin;
set local lock_timeout = '5s';

alter table public.commerce_settings add column personal_offers jsonb not null default '[]'::jsonb;
alter table naturecare_private.personal_orders
 add column discount numeric(12,2) not null default 0 check(discount>=0),
 add column delivery_discount numeric(12,2) not null default 0 check(delivery_discount>=0),
 add column offer jsonb;
alter table naturecare_private.personal_returns
 add column net_amount numeric(12,2) check(net_amount is null or (net_amount>=0 and net_amount<=amount));

create function naturecare_private.personal_offer_normalize(p jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare e jsonb; res jsonb:='[]'; m numeric; k text; v numeric; f boolean; lab text; sc text; pid uuid; mq numeric; price numeric;
 seen text[]:='{}'; key text;
begin
 if p is null then return null; end if;
 if jsonb_typeof(p)<>'array' or jsonb_array_length(p)>24 then raise exception 'عروض الشراء من الرصيد: حتى 24 عرضاً'; end if;
 for e in select value from jsonb_array_elements(p) loop
  sc:=coalesce(nullif(e->>'scope',''),'order');
  if sc not in ('order','product') then raise exception 'نطاق العرض غير صالح'; end if;
  begin
   v:=coalesce(nullif(e->>'value','')::numeric,0);
   if sc='order' then m:=(e->>'min')::numeric; else mq:=(e->>'min_qty')::numeric; pid:=(e->>'product_id')::uuid; end if;
  exception when others then raise exception 'قيم العرض غير صالحة';
  end;
  k:=e->>'kind'; f:=coalesce((e->>'free_delivery')::boolean,false); lab:=left(btrim(coalesce(e->>'label','')),60);
  if k is null or k not in ('amount','percent','none') then raise exception 'نوع العرض غير صالح'; end if;
  if sc='order' then
   if m is null or m<=0 or m>1000000000 or round(m,2)<>m then raise exception 'حد الشراء يجب أن يكون مبلغاً موجباً'; end if;
   if k='amount' and (v<=0 or v>=m or round(v,2)<>v) then raise exception 'الخصم الثابت يجب أن يكون أكبر من صفر وأقل من حد الشراء'; end if;
   key:='o:'||m;
  else
   select p2.price into price from public.products p2 where p2.id=pid;
   if price is null then raise exception 'منتج العرض غير موجود'; end if;
   if mq is null or mq<1 or mq>10000 or mq<>trunc(mq) then raise exception 'الكمية المطلوبة للعرض عدد صحيح من 1 إلى 10000'; end if;
   if k='amount' and (v<=0 or v>=price or round(v,2)<>v) then raise exception 'خصم القطعة يجب أن يكون أكبر من صفر وأقل من سعر المنتج'; end if;
   key:='p:'||pid||':'||mq;
  end if;
  if k='percent' and (v<=0 or v>90 or round(v,2)<>v) then raise exception 'نسبة الخصم من 0.01 إلى 90'; end if;
  if k='none' then v:=0; if not f then raise exception 'اختاري خصماً أو توصيلاً مجانياً للعرض'; end if; end if;
  if key=any(seen) then raise exception 'لا تكرري الحد نفسه في عرضين'; end if;
  seen:=seen||key;
  res:=res||jsonb_build_array(case when sc='order'
   then jsonb_build_object('label',lab,'scope','order','min',m,'kind',k,'value',v,'free_delivery',f)
   else jsonb_build_object('label',lab,'scope','product','product_id',pid,'min_qty',mq,'kind',k,'value',v,'free_delivery',f) end);
 end loop;
 return coalesce((select jsonb_agg(x order by x->>'scope' desc,coalesce((x->>'min')::numeric,0),x->>'product_id',coalesce((x->>'min_qty')::numeric,0)) from jsonb_array_elements(res) x),'[]'::jsonb);
end $$;

-- Order tier: the best one the basket reaches (largest benefit, then the higher threshold).
create function naturecare_private.personal_pick_offer(p_offers jsonb,p_sub numeric,p_fee numeric) returns jsonb
language sql immutable set search_path='' as $$
 select x.e||jsonb_build_object('discount',x.d,'delivery_discount',x.dd) from (
  select e,
   case e->>'kind' when 'amount' then least((e->>'value')::numeric,p_sub-1) when 'percent' then round(p_sub*(e->>'value')::numeric/100) else 0 end d,
   case when (e->>'free_delivery')::boolean then p_fee else 0 end dd,(e->>'min')::numeric m
  from jsonb_array_elements(coalesce(p_offers,'[]'::jsonb)) e where coalesce(e->>'scope','order')='order' and (e->>'min')::numeric<=p_sub) x
 where x.d+x.dd>0 order by x.d+x.dd desc,x.m desc limit 1
$$;

-- Order tier plus, for each product, the best product offer its quantity reaches. They add up (capped below the goods
-- value); free delivery from any applied offer waives the fee once.
create function naturecare_private.personal_offer_apply(p_offers jsonb,p_lines jsonb,p_sub numeric,p_fee numeric) returns jsonb
language plpgsql stable set search_path='' as $$
declare ord jsonb; d numeric:=0; free boolean:=false; applied jsonb:='[]'; ln jsonb; best jsonb;
begin
 ord:=naturecare_private.personal_pick_offer(p_offers,p_sub,p_fee);
 if ord is not null then
  d:=(ord->>'discount')::numeric; free:=(ord->>'delivery_discount')::numeric>0;
  applied:=applied||jsonb_build_array(ord);
 end if;
 for ln in select value from jsonb_array_elements(p_lines) loop
  best:=null;
  select x.e||jsonb_build_object('discount',x.pd,'product_name',ln->>'name') into best from (
   select e,
    case e->>'kind' when 'amount' then (e->>'value')::numeric*(ln->>'qty')::numeric
     when 'percent' then round((ln->>'unit_price')::numeric*(ln->>'qty')::numeric*(e->>'value')::numeric/100) else 0 end pd,
    coalesce((e->>'free_delivery')::boolean,false) f,(e->>'min_qty')::numeric mq
   from jsonb_array_elements(coalesce(p_offers,'[]'::jsonb)) e
   where e->>'scope'='product' and e->>'product_id'=ln->>'product_id' and (e->>'min_qty')::numeric<=(ln->>'qty')::numeric) x
  where x.pd>0 or x.f order by x.pd+case when x.f then p_fee else 0 end desc,x.mq desc limit 1;
  if best is not null then
   d:=d+(best->>'discount')::numeric; free:=free or (best->>'free_delivery')::boolean; applied:=applied||jsonb_build_array(best);
  end if;
 end loop;
 return jsonb_build_object('discount',least(d,p_sub-1),'delivery_discount',case when free then p_fee else 0 end,'order_offer',ord,'applied',applied);
end $$;

create or replace function naturecare_private.personal_quote(p_team uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); t public.sales_teams;
 area public.delivery_areas; pr record; it jsonb; qty numeric; unit numeric; sup numeric;
 sub numeric:=0; lines jsonb:='[]'; shares jsonb; r record; settings public.commerce_settings;
 offer jsonb; disc numeric:=0; ddisc numeric:=0; res jsonb;
begin
 select * into t from naturecare_private.personal_teams() where id=p_team;
 if t.id is null then raise exception 'اختاري فريقاً مخولاً لحسابك'; end if;
 select x.* into area from public.delivery_areas x join public.delivery_provinces p on p.id=x.province_id and p.active where x.id=p_area and x.active;
 if area.id is null then raise exception 'المنطقة غير متاحة'; end if;
 select * into settings from public.commerce_settings where id;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّدي كميات المنتج المكرر'; end if;
 for it in select value from jsonb_array_elements(p_items) order by value->>'product_id' loop
  qty:=(it->>'qty')::numeric;
  select p.*,coalesce(m.margin,t.default_margin) margin into pr from public.products p
   join public.product_categories c on c.id=p.category_id and c.active
   left join public.team_product_margins m on m.product_id=p.id and m.team_id=t.id
   where p.id=(it->>'product_id')::uuid and p.active and p.app_published and p.archived_at is null;
  if pr.id is null then raise exception 'منتج غير متاح'; end if;
  if qty is null or qty<>trunc(qty) or qty not between 1 and least(coalesce(pr.max_order_qty,10000),10000) then raise exception 'راجعي الكمية المسموحة'; end if;
  if a.role='marketer' and not (pr.margin between settings.supervisor_min and settings.supervisor_max) then raise exception 'تسعير المشرفة يحتاج مراجعة'; end if;
  unit:=case when a.role='marketer' then round(pr.price*(1+pr.margin/100),2) else pr.price end;
  sup:=unit-pr.price;
  shares:='[]';
  for r in select * from (values
   (t.supervisor_auth_id,'supervisor',sup),
   (t.manager_id,'manager',round(pr.price*settings.manager_rate/100,2)),
   (t.deputy_id,'deputy',round(pr.price*settings.deputy_rate/100,2))) v(user_id,role,amount)
   where user_id is not null and user_id<>a.user_id and amount>0 loop
   shares:=shares||jsonb_build_array(jsonb_build_object('user_id',r.user_id,'role',r.role,'amount',r.amount));
  end loop;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',qty,'unit_price',unit,'admin_price',pr.price,'cost',pr.cost,'shares',shares));
  sub:=sub+unit*qty;
 end loop;
 res:=naturecare_private.personal_offer_apply(settings.personal_offers,lines,sub,area.delivery_fee);
 disc:=(res->>'discount')::numeric; ddisc:=(res->>'delivery_discount')::numeric; offer:=nullif(res->'order_offer','null'::jsonb);
 return jsonb_build_object('items',lines,'items_total',sub,'delivery_fee',area.delivery_fee,'discount',disc,'delivery_discount',ddisc,'offer',offer,'offers_applied',res->'applied',
 'total',sub+area.delivery_fee-disc-ddisc,
 'area_id',p_area,'province_id',area.province_id,'team_id',t.id,'buyer_role',a.role,'policy',2);
end $$;
create or replace function public.personal_order_context(p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); t public.sales_teams; teams jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by x.name,x.id),'[]') into teams from naturecare_private.personal_teams() x;
 select * into t from naturecare_private.personal_teams() where p_team is null or id=p_team limit 1;
 if p_team is not null and t.id is null then raise exception 'الفريق غير متاح لحسابك'; end if;
 return jsonb_build_object('enabled',(select personal_orders_enabled from public.commerce_settings where id),'name',a.name,'phone',a.phone,'role',a.role,'teams',teams,'team_id',t.id,
 'available',naturecare_private.ledger_balance(a.user_id),
 'offers',coalesce((select jsonb_agg(case when x.e->>'scope'='product' then x.e||jsonb_build_object('product_name',(select pr.name from public.products pr where pr.id=(x.e->>'product_id')::uuid)) else x.e end order by x.n)
 from public.commerce_settings cs cross join lateral jsonb_array_elements(cs.personal_offers) with ordinality x(e,n) where cs.id),'[]'::jsonb),
 'held',coalesce((select sum(amount) from naturecare_private.personal_orders where buyer_id=a.user_id and state='held'),0),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',p.name||' · '||d.name,'province_id',p.id,'delivery_fee',d.delivery_fee) order by p.name,d.name)
 from public.delivery_areas d join public.delivery_provinces p on p.id=d.province_id and p.active where d.active),'[]'),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'max_order_qty',p.max_order_qty,
 'price',case when a.role='marketer' then round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2) else p.price end,
 'image',(select v.url from public.product_media v where v.product_id=p.id and v.kind='image' order by v.position,v.id limit 1)) order by p.name,p.id)
 from public.products p join public.product_categories c on c.id=p.category_id and c.active
 left join public.team_product_margins m on m.product_id=p.id and m.team_id=t.id
 where t.id is not null and p.active and p.app_published and p.archived_at is null
 and (a.role<>'marketer' or coalesce(m.margin,t.default_margin) between (select supervisor_min from public.commerce_settings where id) and (select supervisor_max from public.commerce_settings where id))),'[]'));
end $$;
create or replace function public.personal_order_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor();
begin
 return coalesce((select jsonb_agg(x order by x.created_at desc,x.id) from (
 select o.id,o.order_no,o.status,o.created_at,o.total,o.items_total,o.delivery_fee,w.state,w.discount,w.delivery_discount,w.offer,o.customer_address,o.customer_name,o.customer_phone,
 naturecare_private.personal_return_summary(o.id) returns,
 (select jsonb_agg(jsonb_build_object('name',l.product_name,'qty',i.qty,'unit_price',i.unit_price,
 'returned_qty',case when o.status='returned' then i.qty else i.wallet_returned_qty end) order by i.id)
 from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id where i.order_id=o.id) items
 from naturecare_private.personal_orders w join public.orders o on o.id=w.order_id where w.buyer_id=a.user_id order by o.created_at desc,o.id limit 100) x),'[]');
end $$;
create or replace function naturecare_private.personal_settlement() returns trigger
language plpgsql security definer set search_path='' as $$
declare w naturecare_private.personal_orders; r record;
begin
 select * into w from naturecare_private.personal_orders where order_id=new.id for update;
 if new.status='delivered' and old.status<>'delivered' then
  update naturecare_private.personal_orders set state='paid' where order_id=new.id and state='held';
  for r in select (s->>'user_id')::uuid user_id,s->>'role' role,sum((s->>'amount')::numeric*i.qty) amount
   from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id
   cross join lateral jsonb_array_elements(l.shares) s where i.order_id=new.id group by 1,2 order by 1,2 loop
   perform naturecare_private.ledger_add(r.user_id,r.role,'order_profit',r.amount,new.id,null,'حصة طلب شخصي رقم '||new.order_no,null,'personal:profit:'||new.id||':'||r.role||':'||r.user_id);
  end loop;
  if new.delivery_fee>0 then
   insert into public.captain_payments(captain_id,amount,kind,wallet_order_id,note)
   values(new.captain_id,new.delivery_fee,'wallet_fee',new.id,'أجرة الطلب الشخصي #'||new.order_no||'؛ خصمت من مستحق الشركة، لا تحصيل نقدي') on conflict(wallet_order_id) do nothing;
  end if;
 elsif new.status='cancelled' and old.status<>'cancelled' and w.state='held' then
  perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_release',w.amount,new.id,null,'فك حجز طلب شخصي ملغى',null,'personal:release:'||new.id);
  update naturecare_private.personal_orders set state='released' where order_id=new.id;
 elsif new.status='returned' and old.status='delivered' and w.state='paid' then
  -- Delivery was performed: refund goods; the saved delivery wage remains earned by the delivering captain.
  perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_refund',new.items_total-w.discount,new.id,null,'استرداد المنتجات؛ أجرة التوصيل المنفذ باقية',null,'personal:refund:'||new.id);
  for r in select user_id,role,sum(amount) amount from naturecare_private.ledger_entries where order_id=new.id and kind='order_profit' group by 1,2 order by 1,2 loop
   perform naturecare_private.ledger_add(r.user_id,r.role,'order_return',-r.amount,new.id,null,'عكس حصة مرتجع شخصي',null,'personal:return:'||new.id||':'||r.role||':'||r.user_id);
  end loop;
  update naturecare_private.personal_orders set state='refunded' where order_id=new.id;
 end if;
 return null;
end $$;
create or replace function naturecare_private.personal_return_summary(p_order uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('refunded',case when w.state='refunded' then o.items_total-w.discount else coalesce((select sum(coalesce(x.net_amount,x.amount)) from naturecare_private.personal_returns x where x.order_id=p_order),0) end,
 'net_products',case when w.state='refunded' then 0 else o.items_total-w.discount-coalesce((select sum(coalesce(x.net_amount,x.amount)) from naturecare_private.personal_returns x where x.order_id=p_order),0) end,'discount',w.discount,
 'fee_retained',o.delivery_fee,'partial',w.state='partially_refunded',
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'at',r.created_at,'amount',coalesce(r.net_amount,r.amount),'note',r.note,'restock',r.restock,
 'items',(select jsonb_agg(jsonb_build_object('name',l.product_name,'qty',x.qty,'unit_price',x.unit_price) order by x.item_id)
 from naturecare_private.personal_return_items x join naturecare_private.personal_order_lines l on l.item_id=x.item_id where x.return_id=r.id)) order by r.created_at desc,r.id)
 from naturecare_private.personal_returns r where r.order_id=p_order),'[]'::jsonb))
 from public.orders o join naturecare_private.personal_orders w on w.order_id=o.id where o.id=p_order
$$;
create or replace function public.personal_return_submit(p_request uuid,p_order uuid,p_revision text,p_items jsonb,p_note text,p_restock boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); o public.orders; w naturecare_private.personal_orders;
 previous naturecare_private.personal_returns; ctx jsonb; packet jsonb; fingerprint bytea; entry record; person record;
 receipt uuid; refund numeric; net numeric; wh uuid; all_back boolean; count_items integer; old_build text; old_return text;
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
  return jsonb_build_object('id',previous.id,'order_id',previous.order_id,'amount',coalesce(previous.net_amount,previous.amount),'replayed',true);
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
 -- The discount is returned in proportion, cumulatively, so a full return refunds exactly items_total minus the discount.
 net:=refund-(round(w.discount*(o.wallet_refunded_total+refund)/o.items_total)-round(w.discount*o.wallet_refunded_total/o.items_total));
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
 insert into naturecare_private.personal_returns(order_id,actor_id,request_id,fingerprint,note,restock,amount,net_amount)
 values(o.id,actor,p_request,fingerprint,btrim(p_note),p_restock,refund,net) returning id into receipt;
 insert into naturecare_private.personal_return_items(return_id,item_id,qty,unit_price,warehouse_id)
 select receipt,x.item_id,x.qty,l.unit_price,case when p_restock then wh else null end
 from jsonb_to_recordset(packet) as x(item_id uuid,qty integer) join naturecare_private.personal_order_lines l on l.item_id=x.item_id;
 -- The full note stays on the receipt; the statement line names the order and the receipt and fits 300 characters.
 if net>0 then perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_refund',net,o.id,receipt,
 left('استرداد منتجات من الطلب #'||o.order_no||' · إيصال '||receipt||'؛ أجرة التوصيل المنفذ باقية — '||btrim(p_note),300),actor,'personal:refund-receipt:'||receipt); end if;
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
  case when all_back then 'مرتجع كامل' else 'مرتجع جزئي' end||' · '||count_items||' قطعة · استرداد '||net||' · أجرة الكابتن باقية · '||btrim(p_note));
 perform public.notify('captain',o.captain_id,'status','info','مرتجع من الطلب الشخصي #'||o.order_no,'سُجلت القطع المرتجعة في النظام؛ أجرة التوصيل المنفّذ باقية لك ولا تحصيل نقدي من المستلمة.',o.id);
 perform public.notify('admin',null,'order_return','info','مرتجع طلب شخصي #'||o.order_no,'أُعيد '||net||' إلى الرصيد وعُكست حصص القطع المرتجعة فقط؛ أجرة الكابتن باقية.',o.id);
 return jsonb_build_object('id',receipt,'order_id',o.id,'amount',net,'all_returned',all_back,'replayed',false);
end $$;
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
 insert into naturecare_private.personal_orders(order_id,buyer_id,buyer_role,team_id,amount,discount,delivery_discount,offer)
 values(oid,a.user_id,a.role,p_team,v_total,(q->>'discount')::numeric,(q->>'delivery_discount')::numeric,nullif(q->'offers_applied','[]'::jsonb));
 perform set_config('naturecare.personal_build',oid::text,true);
 for it in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into iid;
  insert into naturecare_private.personal_order_lines(item_id,product_name,qty,unit_price,admin_price,cost,shares) values(iid,it->>'name',(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'admin_price')::numeric,(it->>'cost')::numeric,it->'shares');
 end loop;
 update public.orders set items_total=(q->>'items_total')::numeric,list_total=(q->>'items_total')::numeric,total=v_total where id=oid;
 perform naturecare_private.ledger_add(a.user_id,a.role,'personal_order_hold',-v_total,oid,p_request,'حجز شراء منتجات وتوصيل من الرصيد'||case when (q->>'discount')::numeric+(q->>'delivery_discount')::numeric>0 then ' بعد عرض الإدارة (وفّرت '||((q->>'discount')::numeric+(q->>'delivery_discount')::numeric)||')' else '' end,a.user_id,'personal:hold:'||oid);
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

create or replace function public.earnings_save_settings(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare fee numeric := nullif(p_data ->> 'fee', '')::numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if not exists (select 1 from public.commerce_settings where id) then raise exception 'احفظ حدود نسبة المشرفة أولاً'; end if;
  if fee is not null and (fee < 0 or round(fee, 2) <> fee) then raise exception 'أجرة توصيل القبض غير صالحة'; end if;
  update public.commerce_settings set
    personal_orders_enabled=coalesce((p_data->>'personal_orders_enabled')::boolean,personal_orders_enabled),
    personal_offers=coalesce(naturecare_private.personal_offer_normalize(p_data->'personal_offers'),personal_offers),
    withdrawals_enabled = coalesce((p_data ->> 'enabled')::boolean, withdrawals_enabled),
    withdrawal_min = coalesce((p_data ->> 'min')::numeric, withdrawal_min),
    withdrawal_note = coalesce(btrim(p_data ->> 'note'), withdrawal_note),
    manager_rate = coalesce((p_data ->> 'manager_rate')::numeric, manager_rate),
    deputy_rate = coalesce((p_data ->> 'deputy_rate')::numeric, deputy_rate),
    withdrawal_fee = coalesce(fee, withdrawal_fee),
    updated_at = now()
  where id;
end $$;

alter function public.earnings_admin_overview() rename to earnings_admin_overview_before_offers;
alter function public.earnings_admin_overview_before_offers() set schema naturecare_private;
revoke all on function naturecare_private.earnings_admin_overview_before_offers() from public,anon,authenticated,service_role;
create function public.earnings_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  r:=naturecare_private.earnings_admin_overview_before_offers();
  return jsonb_set(r,'{settings,personal_offers}',coalesce((select personal_offers from public.commerce_settings where id),'[]'::jsonb));
end $$;

alter function public.admin_order_details(uuid) rename to admin_order_details_before_offers;
alter function public.admin_order_details_before_offers(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_offers(uuid) from public,anon,authenticated,service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb; w naturecare_private.personal_orders;
begin
 r:=naturecare_private.admin_order_details_before_offers(p_order);
 if r->>'order_source'<>'personal_wallet' then return r; end if;
 select * into w from naturecare_private.personal_orders where order_id=p_order;
 -- The company bears the offer: it comes off the company's net, never off anyone's commission.
 return r||jsonb_build_object('offer',jsonb_build_object('discount',w.discount,'delivery_discount',w.delivery_discount,'label',w.offer->0->>'label','applied',coalesce(w.offer,'[]'::jsonb),'paid',w.amount),
  'breakdown',(r->'breakdown')||jsonb_build_object('offer_discount',w.discount+w.delivery_discount,
   'company_net',coalesce((r->'breakdown'->>'company_net')::numeric,0)-w.discount-w.delivery_discount));
end $$;

revoke all on function naturecare_private.personal_offer_normalize(jsonb),naturecare_private.personal_pick_offer(jsonb,numeric,numeric),naturecare_private.personal_offer_apply(jsonb,jsonb,numeric,numeric) from public,anon,authenticated;
revoke all on function public.earnings_admin_overview(),public.admin_order_details(uuid) from public,anon;
grant execute on function public.earnings_admin_overview(),public.admin_order_details(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
