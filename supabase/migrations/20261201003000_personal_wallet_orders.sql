-- Personal purchases: approved by Louay 2026-12-01. Marketer pays her supervisor's price,
-- leaders pay the administration price. Other beneficiaries retain their saved commissions.
-- Full payment is held from the same earnings ledger; no customer cash is collected.
-- On delivery the captain's fee is settled against his company due, exactly once.
begin;
set local lock_timeout = '5s';
-- Enable after compatible captain/marketer clients have been accepted; legacy captains collect the full total.
alter table public.commerce_settings add column personal_orders_enabled boolean not null default false;
alter table public.orders drop constraint orders_order_source_check;
alter table public.orders add constraint orders_order_source_check
 check (order_source in ('operations','marketer_app','captain_sale','personal_wallet'));

create table naturecare_private.personal_orders (
 order_id uuid primary key references public.orders(id),
 buyer_id uuid not null references auth.users(id),
 buyer_role text not null check (buyer_role in ('marketer','supervisor','manager','deputy')),
 team_id uuid not null references public.sales_teams(id),
 amount numeric(12,2) not null check (amount > 0),
 state text not null default 'held' check (state in ('held','paid','released','refunded')),
 created_at timestamptz not null default now()
);
create index personal_orders_buyer on naturecare_private.personal_orders(buyer_id,created_at desc,order_id);
create table naturecare_private.personal_order_lines (
 item_id uuid primary key references public.order_items(id),
 -- Only beneficiaries and their fixed per-unit amounts; never exposed to the captain.
 product_name text not null,
 qty integer not null check(qty>0),
 unit_price numeric(12,2) not null check(unit_price>=0),
 admin_price numeric(12,2) not null,
 cost numeric(12,2) not null,
 shares jsonb not null
);
alter table naturecare_private.personal_orders enable row level security;
alter table naturecare_private.personal_order_lines enable row level security;
revoke all on naturecare_private.personal_orders,naturecare_private.personal_order_lines from public,anon,authenticated;
alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check check (kind in
 ('order_profit','order_return','admin_deduction','admin_reward','team_reward_out','team_reward_in','withdrawal',
 'withdrawal_release','personal_order_hold','personal_order_release','personal_order_refund'));

alter table public.captain_payments drop constraint captain_payments_kind_check;
alter table public.captain_payments add constraint captain_payments_kind_check check (kind in ('payment','withdrawal','wallet_fee'));
alter table public.captain_payments add column wallet_order_id uuid unique references public.orders(id);
alter table public.captain_payments add constraint captain_wallet_fee_reference check
 ((kind='wallet_fee') = (wallet_order_id is not null));
alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check;
alter table naturecare_private.custody_entries add constraint custody_entries_kind_check check (kind in
 ('collection','collection_reversal','collection_adjust','admin_payment','pickup_payout','payment_reversal','wallet_delivery_fee'));

create function naturecare_private.personal_actor() returns naturecare_private.staff_accounts
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts;
begin
 select * into a from naturecare_private.staff_accounts where user_id=public.current_business_auth_id();
 if a.user_id is null or a.role not in ('marketer','supervisor','manager','deputy')
  or not public.subscription_is_current() or not public.owner_runtime_available()
  or (a.role='marketer' and naturecare_private.member_id() is null)
 then raise exception 'يتطلب حساب مبيعات فعالاً'; end if;
 return a;
end $$;
create function naturecare_private.personal_teams() returns setof public.sales_teams
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor();
begin
 return query select t.* from public.sales_teams t where t.active and
 ((a.role='marketer' and exists(select 1 from public.marketer_memberships m where m.id=naturecare_private.member_id() and m.team_id=t.id))
 or (a.role='supervisor' and t.supervisor_auth_id=a.user_id)
 or (a.role='manager' and t.manager_id=a.user_id)
 or (a.role='deputy' and (t.deputy_id=a.user_id or t.supervisor_auth_id=a.user_id))) order by t.name,t.id;
end $$;

create function naturecare_private.personal_quote(p_team uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); t public.sales_teams;
 area public.delivery_areas; pr record; it jsonb; qty numeric; unit numeric; sup numeric;
 sub numeric:=0; lines jsonb:='[]'; shares jsonb; r record; settings public.commerce_settings;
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
 return jsonb_build_object('items',lines,'items_total',sub,'delivery_fee',area.delivery_fee,'total',sub+area.delivery_fee,
 'area_id',p_area,'province_id',area.province_id,'team_id',t.id,'buyer_role',a.role,'policy',1);
end $$;
create function naturecare_private.personal_public_quote(q jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object('revision',md5(q::text))||(q-'items')||jsonb_build_object('items',
 (select jsonb_agg(i-'shares'-'admin_price'-'cost') from jsonb_array_elements(q->'items') i))
$$;
create function public.personal_order_quote(p_team uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); q jsonb;
begin
 if not coalesce((select personal_orders_enabled from public.commerce_settings where id),false) then raise exception 'الشراء من الرصيد غير مفعل حالياً'; end if;
 q:=naturecare_private.personal_public_quote(naturecare_private.personal_quote(p_team,p_area,p_items));
 return q||jsonb_build_object('available',naturecare_private.ledger_balance(a.user_id),
 'remaining',naturecare_private.ledger_balance(a.user_id)-(q->>'total')::numeric);
end $$;

create function public.personal_order_context(p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); t public.sales_teams; teams jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by x.name,x.id),'[]') into teams from naturecare_private.personal_teams() x;
 select * into t from naturecare_private.personal_teams() where p_team is null or id=p_team limit 1;
 if p_team is not null and t.id is null then raise exception 'الفريق غير متاح لحسابك'; end if;
 return jsonb_build_object('enabled',(select personal_orders_enabled from public.commerce_settings where id),'name',a.name,'phone',a.phone,'role',a.role,'teams',teams,'team_id',t.id,
 'available',naturecare_private.ledger_balance(a.user_id),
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

create function public.personal_order_submit(p_request uuid,p_revision text,p_team uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); prev public.order_submissions;
 fingerprint bytea; q jsonb; oid uuid; iid uuid; it jsonb; cap uuid; province text; v_total numeric;
begin
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 fingerprint:=sha256(convert_to(jsonb_build_object('kind','personal_wallet','revision',p_revision,'team',p_team,'area',p_area,'customer',p_customer,'items',p_items)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('personal-order:'||a.user_id||':'||p_request,0));
 select * into prev from public.order_submissions where actor_id=a.user_id and request_id=p_request;
 if prev.request_id is not null then
  if prev.fingerprint<>fingerprint then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  if prev.order_id is null then raise exception 'راجعي الإدارة؛ الطلب السابق غير متاح بعد الاستعادة'; end if;
  return prev.order_id;
 end if;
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

-- All legacy write paths meet this guard; quantities/prices/party cannot silently spend more wallet money.
create function naturecare_private.personal_order_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; need record; free bigint; reserved bigint;
begin
 if old.order_source<>'personal_wallet' then return new; end if;
 if row(new.order_source,new.membership_id,new.marketer_id,new.province_id,new.area_id,new.delivery_fee,new.items_total,new.list_total,new.total,new.fulfillment)
 is distinct from row(old.order_source,old.membership_id,old.marketer_id,old.province_id,old.area_id,old.delivery_fee,old.items_total,old.list_total,old.total,old.fulfillment)
 and current_setting('naturecare.personal_build',true) is distinct from old.id::text
 then raise exception 'مبالغ الطلب الشخصي محفوظة؛ ألغيه قبل التنفيذ وأعيدي الطلب'; end if;
 if old.fulfillment_warehouse_id is not null and new.fulfillment_warehouse_id is distinct from old.fulfillment_warehouse_id then raise exception 'مصدر مخزون الطلب الشخصي محفوظ'; end if;
 if old.fulfillment_warehouse_id is null and new.fulfillment_warehouse_id is not null and new.status<>'in_delivery' then raise exception 'احجزي المخزون عبر بدء التوصيل'; end if;
 if old.status in ('delivered','cancelled','returned') and new.captain_id is distinct from old.captain_id then raise exception 'كابتن الطلب المغلق محفوظ'; end if;
 if old.status in ('delivered','cancelled','returned') and new.status is distinct from old.status and not(old.status='delivered' and new.status='returned') then raise exception 'الطلب الشخصي مغلق'; end if;
 if exists(select 1 from public.stock_reservations where order_id=old.id) and new.captain_id is distinct from old.captain_id then raise exception 'أعيدي مخزون الطلب قبل تغيير الكابتن'; end if;
 if new.status='in_delivery' and not exists(select 1 from public.stock_reservations where order_id=old.id) then
  select warehouse_id into wh from public.captains where id=new.captain_id and active;
  if wh is null then raise exception 'اربط كابتناً فعالاً بمستودع'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.order_items where order_id=old.id));
  for need in select product_id,sum(qty)::int qty from public.order_items where order_id=old.id group by product_id order by product_id loop
   select coalesce(sum(qty),0) into reserved from public.stock_reservations where warehouse_id=wh and product_id=need.product_id;
   select qty into free from public.stock where warehouse_id=wh and product_id=need.product_id;
   if coalesce(free,0)-reserved<need.qty then raise exception 'الكمية المتاحة لا تكفي'; end if;
   insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(old.id,wh,need.product_id,need.qty);
  end loop;
  new.fulfillment_warehouse_id:=wh;
 elsif new.status='delivered' and old.status<>'delivered' then
  wh:=old.fulfillment_warehouse_id;
  if wh is null or not exists(select 1 from public.stock_reservations where order_id=old.id) then raise exception 'ابدأ التوصيل لحجز البضاعة أولاً'; end if;
  perform public.lock_stock(array[wh],array(select product_id from public.stock_reservations where order_id=old.id));
  for need in delete from public.stock_reservations where order_id=old.id returning product_id,qty loop
   update public.stock set qty=qty-need.qty where warehouse_id=wh and product_id=need.product_id;
   if not found then raise exception 'المخزون المحجوز غير موجود'; end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note) values(wh,need.product_id,-need.qty,'sale',old.id,'تسليم شراء من الرصيد');
  end loop;
 elsif new.status='cancelled' and old.status<>'cancelled' then
  delete from public.stock_reservations where order_id=old.id;
 end if;
 if new.status='delivered' then new.owed_amount:=0; end if;
 return new;
end $$;
create trigger personal_wallet_guard before update on public.orders for each row when(old.order_source='personal_wallet') execute function naturecare_private.personal_order_guard();
create function naturecare_private.personal_line_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare oid uuid:=case when tg_op='INSERT' then new.order_id else old.order_id end;
begin
 if exists(select 1 from public.orders where (id=oid or (tg_op='UPDATE' and id=new.order_id)) and order_source='personal_wallet')
 and current_setting('naturecare.personal_build',true) is distinct from oid::text then raise exception 'بنود الشراء من الرصيد محفوظة'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger personal_wallet_lines before insert or update or delete on public.order_items for each row execute function naturecare_private.personal_line_guard();

create function naturecare_private.personal_settlement() returns trigger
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
  perform naturecare_private.ledger_add(w.buyer_id,w.buyer_role,'personal_order_refund',new.items_total,new.id,null,'استرداد المنتجات؛ أجرة التوصيل المنفذ باقية',null,'personal:refund:'||new.id);
  for r in select user_id,role,sum(amount) amount from naturecare_private.ledger_entries where order_id=new.id and kind='order_profit' group by 1,2 order by 1,2 loop
   perform naturecare_private.ledger_add(r.user_id,r.role,'order_return',-r.amount,new.id,null,'عكس حصة مرتجع شخصي',null,'personal:return:'||new.id||':'||r.role||':'||r.user_id);
  end loop;
  update naturecare_private.personal_orders set state='refunded' where order_id=new.id;
 end if;
 return null;
end $$;
create trigger personal_wallet_settlement after update of status on public.orders for each row
 when(old.order_source='personal_wallet' and old.status is distinct from new.status) execute function naturecare_private.personal_settlement();

create function public.personal_order_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor();
begin
 return coalesce((select jsonb_agg(x order by x.created_at desc,x.id) from (
 select o.id,o.order_no,o.status,o.created_at,o.total,o.items_total,o.delivery_fee,w.state,o.customer_address,o.customer_name,o.customer_phone,
 (select jsonb_agg(jsonb_build_object('name',l.product_name,'qty',i.qty,'unit_price',i.unit_price) order by i.id)
 from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id where i.order_id=o.id) items
 from naturecare_private.personal_orders w join public.orders o on o.id=w.order_id where w.buyer_id=a.user_id order by o.created_at desc,o.id limit 100) x),'[]');
end $$;
create function public.personal_order_cancel(p_order uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); o public.orders;
begin
 select x.* into o from public.orders x join naturecare_private.personal_orders w on w.order_id=x.id and w.buyer_id=a.user_id where x.id=p_order for update of x;
 if o.id is null then raise exception 'الطلب غير متاح'; end if;
 if o.status='cancelled' then return; end if;
 if o.status not in ('new','assigned') then raise exception 'بدأ التنفيذ؛ راجعي الإدارة للإلغاء'; end if;
 update public.orders set status='cancelled' where id=o.id;
 insert into public.order_events(order_id,status,note) values(o.id,'cancelled','إلغاء طلب شخصي من صاحبته وفك الحجز');
end $$;


create function naturecare_private.personal_identity_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and new.order_source='personal_wallet' and current_setting('naturecare.personal_build',true) is distinct from new.id::text
 then raise exception 'أنشئي الطلب الشخصي عبر الدفع من الرصيد'; end if;
 if tg_op='UPDATE' and (old.order_source='personal_wallet' or new.order_source='personal_wallet') and old.order_source is distinct from new.order_source
 then raise exception 'لا يمكن تحويل طريقة دفع طلب قائم إلى الرصيد'; end if;
 return new;
end $$;
create trigger personal_wallet_identity before insert or update on public.orders for each row execute function naturecare_private.personal_identity_guard();
revoke all on function naturecare_private.personal_identity_guard() from public,anon,authenticated;

-- Dedicated fee entry: never presented as a cash payment to administration.
create or replace function naturecare_private.trg_custody_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare cur text:=naturecare_private.currency_label();
begin
 if tg_op in ('UPDATE','DELETE') then
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,payment_id,withdrawal_id,order_id,note)
  values(old.captain_id,clock_timestamp(),'payment_reversal',old.amount,cur,old.id,old.withdrawal_id,old.wallet_order_id,'إلغاء دفعة مسجلة');
 end if;
 if tg_op in ('INSERT','UPDATE') then
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,payment_id,withdrawal_id,order_id,note)
  values(new.captain_id,clock_timestamp(),case new.kind when 'withdrawal' then 'pickup_payout' when 'wallet_fee' then 'wallet_delivery_fee' else 'admin_payment' end,
  -new.amount,cur,new.id,new.withdrawal_id,new.wallet_order_id,new.note);
 end if;
 return null;
end $$;
create or replace function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path='' as $$
 select case p_kind when 'collection' then 'تحصيل طلب' when 'collection_reversal' then 'عكس تحصيل'
 when 'collection_adjust' then 'تصحيح تحصيل' when 'admin_payment' then 'تسديد للإدارة' when 'pickup_payout' then 'صرف طلب قبض'
 when 'payment_reversal' then 'إلغاء دفعة' when 'wallet_delivery_fee' then 'أجرة توصيل طلب مدفوع من الرصيد' else p_kind end
$$;

-- Before hooks created above run, a new personal order's exact ID permits building its fixed lines only.
-- Mark the ID before INSERT items / first totals update; no public RPC accepts this override.
-- Existing private helpers stay inaccessible, and only the explicit public entry points are granted.
revoke all on function naturecare_private.personal_actor(),naturecare_private.personal_teams(),naturecare_private.personal_quote(uuid,uuid,jsonb),
 naturecare_private.personal_public_quote(jsonb),naturecare_private.personal_order_guard(),naturecare_private.personal_line_guard(),naturecare_private.personal_settlement()
 from public,anon,authenticated;
revoke all on function public.personal_order_context(uuid),public.personal_order_quote(uuid,uuid,jsonb),
 public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb),public.personal_order_list(),public.personal_order_cancel(uuid) from public,anon;
grant execute on function public.personal_order_context(uuid),public.personal_order_quote(uuid,uuid,jsonb),
 public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb),public.personal_order_list(),public.personal_order_cancel(uuid) to authenticated;

create or replace function public.trg_pay_push() returns trigger
language plpgsql security definer set search_path='public' as $$
declare bal numeric;
begin
 if new.kind='withdrawal' then return new; end if;
 select balance into bal from captain_balances where captain_id=new.captain_id;
 if new.kind='wallet_fee' then
  perform notify('captain',new.captain_id,'payment','success','أجرة توصيل طلب مدفوع من الرصيد',
   'احتُسبت أجرتك '||fmt_money(new.amount)||' وخصمت من مستحق الشركة؛ لا مبلغ مطلوب من المستلمة.'||E'\nمستحق الشركة بعد التسوية: '||fmt_money(bal),new.wallet_order_id);
  return new;
 end if;
 perform notify('captain',new.captain_id,'payment','success','💰 تم تسجيل دفعة '||fmt_money(new.amount),
  'المبلغ المسجَّل: '||fmt_money(new.amount)||coalesce(E'\nالملاحظة: '||nullif(new.note,''),'')||E'\nالمتبقي عليك للإدارة بعد الدفعة: '||fmt_money(bal),null);
 return new;
end $$;

create function naturecare_private.personal_payment_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op in ('UPDATE','DELETE') and old.kind='wallet_fee' then raise exception 'أجرة الطلب المدفوع من الرصيد قيد ثابت'; end if;
 if tg_op in ('INSERT','UPDATE') and new.kind='wallet_fee' and not exists
 (select 1 from public.orders o join naturecare_private.personal_orders w on w.order_id=o.id
 where o.id=new.wallet_order_id and o.order_source='personal_wallet' and o.status='delivered' and w.state='paid'
 and o.captain_id=new.captain_id and o.delivery_fee=new.amount) then raise exception 'أجرة طلب شخصي غير صالحة'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger personal_fee_guard before insert or update or delete on public.captain_payments for each row execute function naturecare_private.personal_payment_guard();
revoke all on function naturecare_private.personal_payment_guard() from public,anon,authenticated;

-- Separate wage settlement in every financial overview and closing, never hidden inside a cash receipt.
alter function public.captain_account_overview(date,date) rename to captain_account_overview_before_wallet;
alter function public.captain_account_overview_before_wallet(date,date) set schema naturecare_private;
revoke all on function naturecare_private.captain_account_overview_before_wallet(date,date) from public,anon,authenticated,service_role;
create function public.captain_account_overview(p_from date default null,p_to date default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; t1 timestamptz; t2 timestamptz;
begin
 result:=naturecare_private.captain_account_overview_before_wallet(p_from,p_to);
 t1:=naturecare_private.day_start((result->>'from')::date);t2:=naturecare_private.day_start((result->>'to')::date+1);
 return result||jsonb_build_object('wages',(result->'wages')||jsonb_build_object('delivery',
 coalesce((select sum(o.delivery_fee) from public.orders o where o.captain_id=public.my_captain_id() and o.order_source<>'personal_wallet' and o.status='delivered' and o.delivered_at>=t1 and o.delivered_at<t2),0)
 +coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=public.my_captain_id() and p.kind='wallet_fee' and p.created_at>=t1 and p.created_at<t2),0)),
 'wallet_fees',coalesce((select sum(p.amount) from public.captain_payments p
 where p.captain_id=public.my_captain_id() and p.kind='wallet_fee' and p.created_at>=t1 and p.created_at<t2),0));
end $$;
revoke all on function public.captain_account_overview(date,date) from public,anon;
grant execute on function public.captain_account_overview(date,date) to authenticated;

alter function naturecare_private.order_row(public.orders) rename to order_row_before_personal;
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.order_row_before_personal(o)||case when o.order_source='personal_wallet' then
 jsonb_build_object('personal_purchase',true,'payment_method','wallet','cash_to_collect',0,
 'buyer_name',naturecare_private.person_name(w.buyer_id),'buyer_role',w.buyer_role,'payment_state',w.state,
 'team_no',t.team_no,'team',t.name,'team_code',t.join_code) else '{}'::jsonb end
 from (select 1) x left join naturecare_private.personal_orders w on w.order_id=o.id
 left join public.sales_teams t on t.id=w.team_id
$$;
revoke all on function naturecare_private.order_row(public.orders),naturecare_private.order_row_before_personal(public.orders) from public,anon,authenticated;

alter function public.admin_order_details(uuid) rename to admin_order_details_before_personal;
alter function public.admin_order_details_before_personal(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_personal(uuid) from public,anon,authenticated,service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; v_shares jsonb; amounts jsonb;
begin
 result:=naturecare_private.admin_order_details_before_personal(p_order);
 if result->>'order_source'<>'personal_wallet' then return result; end if;
 select jsonb_build_object('supervisor',coalesce(sum((s->>'amount')::numeric*i.qty) filter(where s->>'role'='supervisor'),0),
 'manager',coalesce(sum((s->>'amount')::numeric*i.qty) filter(where s->>'role'='manager'),0),
 'deputy',coalesce(sum((s->>'amount')::numeric*i.qty) filter(where s->>'role'='deputy'),0),'marketer',0) into v_shares
 from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id cross join lateral jsonb_array_elements(l.shares) s where i.order_id=p_order;
 select jsonb_build_object('product_value',sum(i.qty*l.admin_price),'cost',sum(i.qty*l.cost),
 'company_net',sum(i.qty*(i.unit_price-l.cost))-(v_shares->>'supervisor')::numeric-(v_shares->>'manager')::numeric-(v_shares->>'deputy')::numeric)
 into amounts from public.order_items i join naturecare_private.personal_order_lines l on l.item_id=i.id where i.order_id=p_order;
 return result||jsonb_build_object('items',(select jsonb_agg(e||jsonb_build_object('name',l.product_name,'cost',l.cost,'admin_price',l.admin_price,'marketer_profit',0,
 'marketer_price',l.unit_price,'supervisor_share',coalesce((select sum((v->>'amount')::numeric) from jsonb_array_elements(l.shares) v where v->>'role'='supervisor'),0),
 'manager_share',coalesce((select sum((v->>'amount')::numeric) from jsonb_array_elements(l.shares) v where v->>'role'='manager'),0),
 'deputy_share',coalesce((select sum((v->>'amount')::numeric) from jsonb_array_elements(l.shares) v where v->>'role'='deputy'),0)) order by n)
 from jsonb_array_elements(result->'items') with ordinality x(e,n) join naturecare_private.personal_order_lines l on l.item_id=(e->>'id')::uuid),
 'can',(result->'can')||jsonb_build_object('edit',false),
 'breakdown',(result->'breakdown')||v_shares||amounts);
end $$;
revoke all on function public.admin_order_details(uuid) from public,anon;
grant execute on function public.admin_order_details(uuid) to authenticated;


alter function naturecare_private.round_summary(uuid,timestamptz,timestamptz) rename to round_summary_before_wallet;
create function naturecare_private.round_summary(p_captain uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select result||jsonb_build_object('money',(result->'money')||jsonb_build_object('wallet_fees',
 coalesce((select -sum(amount) from naturecare_private.custody_entries where captain_id=p_captain and kind='wallet_delivery_fee' and at>=p_from and at<p_to),0)))
 from(select naturecare_private.round_summary_before_wallet(p_captain,p_from,p_to) result) x
$$;
revoke all on function naturecare_private.round_summary(uuid,timestamptz,timestamptz),naturecare_private.round_summary_before_wallet(uuid,timestamptz,timestamptz) from public,anon,authenticated;

create or replace function public.captain_issue_statement(p_from date, p_to date, p_kind text default 'all') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); t1 timestamptz; t2 timestamptz; lines jsonb; head naturecare_private.captain_statements;
  cap public.captains; opening numeric := 0; closing numeric := 0; tin numeric := 0; tout numeric := 0;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  if p_kind not in ('all','pickups','payments','wages') then raise exception 'نوع كشف غير صالح'; end if;
  t1 := naturecare_private.day_start(p_from); t2 := naturecare_private.day_start(p_to + 1);
  select * into cap from public.captains where id = me;
  if p_kind = 'wages' then
    select coalesce(jsonb_agg(x order by x->>'at'), '[]'::jsonb) into lines from (
      select jsonb_build_object('at', o.delivered_at, 'kind', 'delivery_fee', 'title', 'أجرة توصيل', 'order_no', o.order_no,
        'party', o.customer_name, 'amount', o.delivery_fee) x
      from public.orders o where o.captain_id = me and o.status = 'delivered' and o.order_source <> 'personal_wallet' and o.delivered_at >= t1 and o.delivered_at < t2
        and coalesce(o.delivery_fee, 0) <> 0
      union all
      select jsonb_build_object('at',p.created_at,'kind','wallet_delivery_fee','title','أجرة طلب مدفوع من الرصيد','order_no',o.order_no,'party',o.customer_name,'amount',p.amount)
      from public.captain_payments p join public.orders o on o.id=p.wallet_order_id where p.captain_id=me and p.kind='wallet_fee' and p.created_at>=t1 and p.created_at<t2
      union all
      select jsonb_build_object('at', w.decided_at, 'kind', 'pickup_fee', 'title', 'أجرة قبض', 'request_no', w.request_no,
        'party', coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)), 'amount', w.fee)
      from naturecare_private.withdrawals w where w.delivered_by_captain = me and w.status = 'paid' and w.decided_at >= t1
        and w.decided_at < t2 and w.fee <> 0) s;
    select coalesce(sum((x->>'amount')::numeric), 0) into tin from jsonb_array_elements(lines) x;
  else
    with r as (select * from naturecare_private.custody_rows(me) where at >= t1 and at < t2
      and (p_kind = 'all' or (p_kind = 'pickups' and kind = 'pickup_payout') or (p_kind = 'payments' and kind = 'admin_payment')))
    select coalesce(jsonb_agg(naturecare_private.custody_row_json(seq, at, kind, amount, currency, order_id, payment_id,
        withdrawal_id, note, source, balance_after) order by at, seq), '[]'::jsonb),
      coalesce(sum(amount) filter (where amount > 0), 0), coalesce(-sum(amount) filter (where amount < 0), 0)
    into lines, tin, tout from r;
    opening := naturecare_private.custody_balance(me, t1); closing := naturecare_private.custody_balance(me, t2);
  end if;
  insert into naturecare_private.captain_statements(captain_id, kind, period_from, period_to, opening, closing, total_in,
    total_out, row_count) values (me, p_kind, p_from, p_to, opening, closing, tin, tout, jsonb_array_length(lines))
  returning * into head;
  return jsonb_build_object('reference', 'NC-ST-' || head.statement_no, 'statement_no', head.statement_no, 'kind', p_kind,
    'captain', cap.name, 'captain_code', left(cap.id::text, 8), 'phone', cap.phone, 'from', p_from, 'to', p_to,
    'currency', naturecare_private.currency_label(), 'issued_at', head.issued_at, 'opening', opening, 'closing', closing,
    'total_in', tin, 'total_out', tout, 'rows', lines);
end $$;

alter function naturecare_private.statement_json(uuid) rename to statement_json_before_personal;
create function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select result||jsonb_build_object('personal_held',coalesce((select sum(amount) from naturecare_private.personal_orders where buyer_id=p_user and state='held'),0),
 'entries',coalesce((select jsonb_agg(e||case when e->>'kind'='personal_order_hold' and w.state in ('paid','refunded')
 then jsonb_build_object('kind','personal_order_purchase') else '{}'::jsonb end order by n)
 from jsonb_array_elements(result->'entries') with ordinality a(e,n)
 left join naturecare_private.ledger_entries l on l.id=(e->>'id')::bigint and l.user_id=p_user
 left join naturecare_private.personal_orders w on w.order_id=l.order_id),'[]'))
 from(select naturecare_private.statement_json_before_personal(p_user) result) x
$$;
revoke all on function naturecare_private.statement_json(uuid),naturecare_private.statement_json_before_personal(uuid) from public,anon,authenticated;


alter function naturecare_private.order_matches(public.orders,jsonb) rename to order_matches_before_personal;
create function naturecare_private.order_matches(o public.orders,f jsonb) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare w naturecare_private.personal_orders; t public.sales_teams; a naturecare_private.staff_accounts;
begin
 if f->>'source'='personal_wallet' and o.order_source<>'personal_wallet' then return false; end if;
 if o.order_source<>'personal_wallet' then return naturecare_private.order_matches_before_personal(o,f); end if;
 if f->>'source' in ('direct','marketer_app') then return false; end if;
 select * into w from naturecare_private.personal_orders where order_id=o.id;
 select * into t from public.sales_teams where id=w.team_id;
 select * into a from naturecare_private.staff_accounts where user_id=w.buyer_id;
 if nullif(f->>'team','') is not null and t.team_no::text<>btrim(f->>'team') and lower(t.join_code)<>lower(btrim(f->>'team')) then return false; end if;
 if nullif(f->>'supervisor','') is not null and t.supervisor_auth_id is distinct from (f->>'supervisor')::uuid then return false; end if;
 if nullif(f->>'manager','') is not null and t.manager_id is distinct from (f->>'manager')::uuid then return false; end if;
 if nullif(f->>'deputy','') is not null and t.deputy_id is distinct from (f->>'deputy')::uuid then return false; end if;
 if nullif(f->>'marketer','') is not null and not(lower(a.name) like naturecare_private.like_pattern(f->>'marketer') or a.phone like naturecare_private.like_pattern(f->>'marketer')) then return false; end if;
 return naturecare_private.order_matches_before_personal(o,f-'source'-'team'-'supervisor'-'manager'-'deputy'-'marketer');
end $$;
revoke all on function naturecare_private.order_matches(public.orders,jsonb),naturecare_private.order_matches_before_personal(public.orders,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.trg_orders_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare staff_actor boolean := exists(select 1 from admins where lower(email)=lower(auth.jwt() ->> 'email'));
        full_actor boolean := is_admin(); who text; lines text; head text; sn text;
begin

  if new.order_source='personal_wallet' then
   if tg_op='UPDATE' and new.captain_id is not null and
    (new.captain_id is distinct from old.captain_id or new.status is distinct from old.status or new.customer_address is distinct from old.customer_address or new.note is distinct from old.note) then
    perform notify('captain',new.captain_id,'status','info','طلب شخصي #'||new.order_no||' · '||status_ar(new.status),
     'مدفوع من الرصيد، التحصيل من المستلمة صفر. أجرتك '||fmt_money(new.delivery_fee)||' تخصم من المستحق عليك للشركة عند التسليم.'||E'\nالمستلمة: '||new.customer_name||E'\nالعنوان: '||coalesce(new.customer_address,''),new.id);
   end if;
   return new;
  end if;
  if not staff_actor then return new; end if;
  if tg_op = 'INSERT' then return new; end if;
  lines := order_lines(new.id);
  head := 'الزبون: '||new.customer_name||coalesce(E'\nالهاتف: '||nullif(new.customer_phone,''),'')||coalesce(E'\nالمحافظة: '||nullif(new.governorate,''),'')||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),'')
          ||E'\nالمنتجات: '||lines||E'\nالمطلوب من الزبون: '||fmt_money(new.total)||' (منتجات '||fmt_money(new.items_total)||' + توصيل '||fmt_money(new.delivery_fee)||')'
          ||coalesce(E'\nملاحظة: '||nullif(new.note,''),'');
  if old.total = 0 and old.items_total = 0 and new.total > 0 then
    if new.captain_id is not null then perform notify('captain', new.captain_id, 'new_order', 'info', '📦 طلب جديد #'||new.order_no, head, new.id); end if;
    if not full_actor then
      select coalesce(name,email) into who from admins where lower(email)=lower(auth.jwt() ->> 'email');
      perform notify('admin', null, 'staff_order', 'info', '🆕 طلب جديد #'||new.order_no||' من '||coalesce(who,'موظف'), head||E'\nالكابتن: '||coalesce((select name from captains where id=new.captain_id),'بدون إسناد'), new.id);
    end if;
    return new;
  end if;
  if new.captain_id is distinct from old.captain_id then
    if new.captain_id is not null then perform notify('captain', new.captain_id, 'new_order', 'info', '📦 طلب جديد #'||new.order_no, head, new.id); end if;
    if old.captain_id is not null then perform notify('captain', old.captain_id, 'order_removed', 'warn', '↩️ سُحب منك الطلب #'||new.order_no, 'تم نقل الطلب إلى كابتن آخر.'||E'\nالزبون: '||new.customer_name||E'\nالمنتجات: '||lines, new.id); end if;
  elsif new.captain_id is null then return new;
  elsif new.note is distinct from old.note and new.note is not null then
    perform notify('captain', new.captain_id, 'admin_note', 'warn', '💬 ملاحظة من الإداري — طلب #'||new.order_no, new.note||E'\n\nالزبون: '||new.customer_name||E'\nالحالة: '||status_ar(new.status), new.id);
  elsif coalesce(current_setting('app.skip_edit',true),'')='1' and new.total is distinct from old.total then return new;
  elsif new.total is distinct from old.total or new.customer_address is distinct from old.customer_address or new.map_url is distinct from old.map_url or new.customer_phone is distinct from old.customer_phone then
    perform notify('captain', new.captain_id, 'order_edit', 'warn', '✏️ تم تعديل الطلب #'||new.order_no,
      case when new.total is distinct from old.total then 'الإجمالي الآن '||fmt_money(new.total)||' (كان '||fmt_money(old.total)||')'||E'\nالمنتجات: '||lines else 'تغيّرت بيانات الزبون (العنوان أو الهاتف أو الموقع)' end
      ||E'\nالزبون: '||new.customer_name||coalesce(E'\nالمحافظة: '||nullif(new.governorate,''),'')||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),''), new.id);
  elsif new.status is distinct from old.status then
    sn := status_ar(new.status);
    perform notify('captain', new.captain_id, 'status',
      case when new.status in ('cancelled','returned') then 'danger' else 'info' end,
      case new.status when 'cancelled' then '❌ أُلغي الطلب #'||new.order_no when 'returned' then '↩️ أُرجع الطلب #'||new.order_no else '🔄 تغيّرت حالة الطلب #'||new.order_no end,
      'الحالة الآن: '||sn||E'\nالزبون: '||new.customer_name||E'\nالمنتجات: '||lines, new.id);
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.trg_orders_push_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cn text; lines text; base text; t text; lv text := 'info';
begin

  if new.order_source='personal_wallet' then
   if new.status is distinct from old.status then
    perform notify('admin',null,'status','info','طلب شخصي #'||new.order_no||' · '||status_ar(new.status),'الدفع من الرصيد؛ التحصيل النقدي صفر؛ أجرة الكابتن '||fmt_money(new.delivery_fee),new.id);
   end if;
   return new;
  end if;
  if exists(select 1 from admins where lower(email)=lower(auth.jwt() ->> 'email')) or old.captain_id is null then return new; end if;
  select name into cn from captains where id = new.captain_id;
  lines := order_lines(new.id);
  base := 'الكابتن: '||coalesce(cn,'—')||E'\nالزبون: '||new.customer_name||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),'')||E'\nالمنتجات: '||lines;
  if new.status is distinct from old.status then
    t := case new.status
      when 'delivered' then '✅ تم تسليم الطلب #'||new.order_no
      when 'in_delivery' then '🚚 الطلب #'||new.order_no||' قيد التوصيل'
      when 'no_answer' then '📵 الزبون لم يرد — طلب #'||new.order_no
      when 'closed' then '🔒 هاتف الزبون مغلق — طلب #'||new.order_no
      when 'other' then '📝 ملاحظة أخرى — طلب #'||new.order_no
      when 'cancelled' then '❌ ألغى الكابتن الطلب #'||new.order_no
      else '🔄 تحديث حالة الطلب #'||new.order_no end;
    lv := case when new.status='delivered' then 'success' when new.status in ('no_answer','closed','other') then 'warn' when new.status='cancelled' then 'danger' else 'info' end;
    perform notify('admin', null, 'status', lv, t,
      base||E'\nالحالة: '||status_ar(new.status)
      ||case when new.status='delivered' then E'\nالمبلغ المستحق للإدارة: '||fmt_money(coalesce(new.owed_amount,new.items_total))||E'\nأجرة التوصيل: '||fmt_money(new.delivery_fee)||E'\nالمطلوب من الزبون: '||fmt_money(new.total) else '' end
      ||coalesce(E'\nملاحظة الكابتن: '||nullif(new.captain_note,''),''), new.id);
  elsif new.captain_note is distinct from old.captain_note and new.captain_note is not null then
    perform notify('admin', null, 'captain_note', 'warn', '💬 ملاحظة من الكابتن — طلب #'||new.order_no, new.captain_note||E'\n\n'||base||E'\nالحالة: '||status_ar(new.status), new.id);
  end if;
  return new;
end $function$;
create or replace function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from naturecare_private.custody_entries;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
  select o.captain_id, coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',
    naturecare_private.order_custody_value(o.owed_amount, o.items_total), naturecare_private.currency_label(), o.id,
    'تحصيل الطلب #' || o.order_no, 'backfill'
  from public.orders o
  where o.status = 'delivered' and o.captain_id is not null
    and naturecare_private.order_custody_value(o.owed_amount, o.items_total) <> 0;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, order_id, note, source)
  select p.captain_id, p.created_at, case p.kind when 'withdrawal' then 'pickup_payout' when 'wallet_fee' then 'wallet_delivery_fee' else 'admin_payment' end,
    -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.wallet_order_id, p.note, 'backfill'
  from public.captain_payments p;
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;

-- A business-only snapshot restore preserves live earnings ledgers. Refuse a rewind which would orphan or
-- rewrite a wallet purchase; a full matching backup can still be restored by the existing full-database path.
create function naturecare_private.personal_restore_validate() returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from naturecare_private.personal_orders w left join public.orders o on o.id=w.order_id
 where o.id is null or o.order_source<>'personal_wallet' or o.total<>w.amount
 or (w.state='held' and o.status in ('delivered','returned','cancelled'))
 or (w.state='paid' and o.status<>'delivered') or(w.state='released' and o.status<>'cancelled') or(w.state='refunded' and o.status<>'returned'))
 or exists(select 1 from naturecare_private.personal_order_lines l left join public.order_items i on i.id=l.item_id where i.id is null or i.qty<>l.qty or i.unit_price<>l.unit_price)
 or exists(select 1 from public.orders o where o.order_source='personal_wallet' and not exists(select 1 from naturecare_private.personal_orders w where w.order_id=o.id))
 then raise exception 'النسخة لا تطابق الطلبات المدفوعة من الرصيد؛ يلزم استرداد نسخة مالية كاملة متطابقة'; end if;
end $$;
revoke all on function naturecare_private.personal_restore_validate() from public,anon,authenticated;

create or replace view captain_balances with (security_invoker = true) as
select c.id as captain_id, c.name,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_total,
  coalesce((select sum(delivery_fee) from orders o where o.captain_id = c.id and o.status = 'delivered' and o.order_source <> 'personal_wallet'), 0) + coalesce((select sum(amount) from captain_payments p where p.captain_id=c.id and p.kind='wallet_fee'),0) as fees_total,
  coalesce((select count(*) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as delivered_count,
  coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) as paid_total,
  coalesce((select sum(coalesce(o.owed_amount, o.items_total)) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0)
   - coalesce((select sum(amount) from captain_payments p where p.captain_id = c.id), 0) as balance,
  coalesce((select sum(items_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as sales_total,
  coalesce((select sum(list_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as list_total,
  coalesce((select sum(items_total - list_total) from orders o where o.captain_id = c.id and o.status = 'delivered'), 0) as variance
from captains c;
create or replace function public.earnings_save_settings(p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare fee numeric := nullif(p_data ->> 'fee', '')::numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if not exists (select 1 from public.commerce_settings where id) then raise exception 'احفظ حدود نسبة المشرفة أولاً'; end if;
  if fee is not null and (fee < 0 or round(fee, 2) <> fee) then raise exception 'أجرة توصيل القبض غير صالحة'; end if;
  update public.commerce_settings set
    personal_orders_enabled=coalesce((p_data->>'personal_orders_enabled')::boolean,personal_orders_enabled),
    withdrawals_enabled = coalesce((p_data ->> 'enabled')::boolean, withdrawals_enabled),
    withdrawal_min = coalesce((p_data ->> 'min')::numeric, withdrawal_min),
    withdrawal_note = coalesce(btrim(p_data ->> 'note'), withdrawal_note),
    manager_rate = coalesce((p_data ->> 'manager_rate')::numeric, manager_rate),
    deputy_rate = coalesce((p_data ->> 'deputy_rate')::numeric, deputy_rate),
    withdrawal_fee = coalesce(fee, withdrawal_fee),
    updated_at = now()
  where id;
end $$;
create or replace function public.earnings_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'totals', (select jsonb_build_object('positive', coalesce(sum(greatest(b.total, 0)), 0), 'people', count(*),
        'held', (select coalesce(sum(amount), 0) from naturecare_private.withdrawals where status = 'pending'))
      from (select sum(amount) total from naturecare_private.ledger_entries group by user_id) b),
    'negative', coalesce((select jsonb_agg(n order by n.balance) from (
      select b.user_id id, naturecare_private.person_name(b.user_id) name,
        coalesce((select a.role from naturecare_private.staff_accounts a where a.user_id = b.user_id),
          (select e.role from naturecare_private.ledger_entries e where e.user_id = b.user_id and e.role is not null order by e.id desc limit 1)) role,
        b.total balance,
        (select jsonb_build_object('kind', e.kind, 'amount', e.amount, 'reason', e.reason, 'at', e.created_at)
          from naturecare_private.ledger_entries e where e.user_id = b.user_id and e.amount < 0 and e.kind in ('order_return', 'admin_deduction')
          order by e.created_at desc, e.id desc limit 1) cause
      from (select user_id, sum(amount) total from naturecare_private.ledger_entries group by user_id having sum(amount) < 0) b) n), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'user_id', w.user_id,
        'name', naturecare_private.person_name(w.user_id), 'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee,
        'area_id', w.area_id, 'area', a.name, 'captain_id', w.captain_id, 'captain', c.name, 'stage', w.stage, 'stage_note', w.stage_note,
        'requested_at', w.requested_at, 'assigned_at', w.assigned_at, 'balance', naturecare_private.ledger_balance(w.user_id)) order by w.requested_at)
      from naturecare_private.withdrawals w left join public.delivery_areas a on a.id = w.area_id left join public.captains c on c.id = w.captain_id
      where w.status = 'pending'), '[]'::jsonb),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from public.captains c join public.warehouses wh on wh.id = c.warehouse_id where c.active), '[]'::jsonb),
    'settings', (select jsonb_build_object('personal_orders_enabled',coalesce(s.personal_orders_enabled,false),'enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'manager_rate', coalesce(s.manager_rate, 0), 'deputy_rate', coalesce(s.deputy_rate, 0),
        'fee', coalesce(s.withdrawal_fee, 0))
      from (select 1) x left join public.commerce_settings s on s.id));
end $$;
commit;
