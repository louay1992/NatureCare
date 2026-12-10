begin;
set local lock_timeout='5s';
-- Immutable wheel rights, separate from goal vouchers which credit the cash wallet.
alter table naturecare_private.reward_wheel_prizes add column terms jsonb not null default '{}';
do $$declare r record;begin
 for r in select conname from pg_constraint where conrelid='naturecare_private.reward_wheel_prizes'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind%' loop
  execute format('alter table naturecare_private.reward_wheel_prizes drop constraint %I',r.conname);
 end loop;
 for r in select conname from pg_constraint where conrelid='naturecare_private.reward_wheel_draws'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind%' loop
  execute format('alter table naturecare_private.reward_wheel_draws drop constraint %I',r.conname);
 end loop;
end $$;
alter table naturecare_private.reward_wheel_prizes add constraint wheel_prize_contract check(
 (kind='cash' and value between 0.01 and 9999999999.99 and trunc(value,2)=value and points_days is null)
 or(kind='points' and value between 1 and 1000000 and trunc(value)=value and points_days is not null and points_days between 1 and 1825)
 or(kind in('delivery_min','gift_min','product_delivery','invoice_percent','product_amount','product_credit')
   and value between 0.01 and 9999999999.99 and trunc(value,2)=value and points_days is null));
alter table naturecare_private.reward_wheel_draws add constraint wheel_draw_kind check(kind in('cash','points','delivery_min','gift_min','product_delivery','invoice_percent','product_amount','product_credit'));
create table naturecare_private.reward_vouchers(
 id uuid primary key references naturecare_private.reward_wheel_draws(id),
 member_id uuid not null references public.marketer_memberships(id),
 kind text not null,
 title text not null,
 value numeric not null,
 terms jsonb not null,
 issued_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 order_id uuid unique references public.orders(id),
 claim_id uuid unique references naturecare_private.marketer_reward_claims(id),
 used_at timestamptz,
 check(num_nonnulls(order_id,claim_id)<=1)
);
alter table naturecare_private.reward_vouchers enable row level security;
revoke all on naturecare_private.reward_vouchers from public,anon,authenticated;
create index reward_vouchers_member on naturecare_private.reward_vouchers(member_id,issued_at desc,id);
-- Per-line allocation is also the refund contract. A product coupon covers one unit, never the whole basket.
create table naturecare_private.reward_order_lines(
 item_id uuid primary key references public.order_items(id),
 voucher_id uuid not null references naturecare_private.reward_vouchers(id),
 discount numeric(14,2) not null check(discount>=0),
 qty integer not null check(qty>0)
);
alter table naturecare_private.reward_order_lines enable row level security;
revoke all on naturecare_private.reward_order_lines from public,anon,authenticated;
alter table public.orders add column reward_voucher jsonb;
alter table naturecare_private.personal_orders add column reward_voucher jsonb;

create function naturecare_private.reward_terms(p_kind text,p_value numeric,p_terms jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare days numeric;channels jsonb;product uuid;provinces jsonb;units numeric;v numeric;k text;
begin
 if p_kind in('cash','points') then return '{}';end if;
 if jsonb_typeof(p_terms) is distinct from 'object' then raise exception 'أكملي شروط قسيمة الجائزة';end if;
 days:=(p_terms->>'valid_days')::numeric;channels:=p_terms->'channels';
 if days is null or days<>trunc(days) or days not between 1 and 365 then raise exception 'صلاحية القسيمة من يوم إلى 365 يوماً';end if;
 if jsonb_typeof(channels) is distinct from 'array' or jsonb_array_length(channels) not between 1 and 2
 or exists(select 1 from jsonb_array_elements_text(channels) c where c not in('customer','personal'))
 or (select count(distinct c) from jsonb_array_elements_text(channels)c)<>jsonb_array_length(channels) then raise exception 'اختاري قناة استخدام القسيمة صراحة';end if;
 if p_kind='product_credit' and channels<>'["personal"]'::jsonb then raise exception 'قسيمة القيمة متاحة لطلب من الرصيد فقط';end if;
 if p_kind='product_delivery' and channels<>'["personal"]'::jsonb then raise exception 'جائزة الاستلام المستقل لا تستخدم في طلب زبون';end if;
 if p_kind in('gift_min','product_delivery') then
  product:=nullif(p_terms->>'product_id','')::uuid;units:=coalesce((p_terms->>'units')::numeric,1);
  if product is null or not exists(select 1 from public.products where id=product and active and archived_at is null)
  or units<>trunc(units) or units not between 1 and 100 then raise exception 'حددي منتج الجائزة وكمية صحيحة من 1 إلى 100';end if;
 end if;
 if p_kind in('delivery_min','product_delivery') then
  provinces:=p_terms->'provinces';
  if jsonb_typeof(provinces) is distinct from 'array' or jsonb_array_length(provinces)<1
   or exists(select 1 from jsonb_array_elements_text(provinces) p where not exists(select 1 from public.delivery_provinces d where d.id=p::uuid and d.active)) then raise exception 'حددي محافظات تغطية التوصيل المجاني';end if;
 end if;
 k:=case p_kind when 'delivery_min' then 'min_products' when 'gift_min' then 'min_products' when 'invoice_percent' then 'max_invoice' when 'product_amount' then 'min_unit' end;
 if k is not null then
  v:=(p_terms->>k)::numeric;
  if v is null or v<=0 or v>9999999999.99 or v<>round(v,2) then raise exception 'حد قيمة المنتجات أو المنتج مطلوب وموجب';end if;
 end if;
 if p_kind='invoice_percent' and p_value>100 then raise exception 'نسبة الخصم لا تتجاوز 100 بالمئة';end if;
 if p_terms ? 'products' and (jsonb_typeof(p_terms->'products')<>'array' or exists(select 1 from jsonb_array_elements_text(p_terms->'products') p where not exists(select 1 from public.products d where d.id=p::uuid and d.active and d.archived_at is null))) then raise exception 'نطاق منتجات القسيمة غير صالح';end if;
 return jsonb_strip_nulls(jsonb_build_object('version',1,'currency','SYP','basis','admin_products','valid_days',days,'channels',channels,
 'product_id',product,'units',case when product is not null then units end,'provinces',provinces,
 'min_products',case when k='min_products' then v end,'max_invoice',case when k='max_invoice' then v end,
 'min_unit',case when k='min_unit' then v end,'products',p_terms->'products',
 'product_offers','forbidden','combination','exclusive','remainder','forfeit','cancel','release_before_delivery','return','net_paid_no_reissue'));
end $$;
create function naturecare_private.reward_prize_validate() returns trigger language plpgsql security definer set search_path='' as $$
begin new.terms:=naturecare_private.reward_terms(new.kind,new.value,new.terms);return new;end $$;
create trigger reward_prize_validate before insert on naturecare_private.reward_wheel_prizes for each row execute function naturecare_private.reward_prize_validate();
-- Patch only known source anchors; abort the migration if a later implementation changed the contract.
create function naturecare_private.reward_patch(p_function regprocedure,p_from text,p_to text) returns void language plpgsql set search_path='' as $$
declare d text:=pg_get_functiondef(p_function);begin
 if position(p_from in d)=0 then raise exception 'reward contract anchor missing: %',p_function;end if;
 execute replace(d,p_from,p_to);
end $$;
select naturecare_private.reward_patch('public.admin_reward_wheel_create(jsonb)',
 'campaign_id,position,kind,label,value,quantity,remaining,points_days)',
 'campaign_id,position,kind,label,value,quantity,remaining,points_days,terms)');
select naturecare_private.reward_patch('public.admin_reward_wheel_create(jsonb)',
 '(item.data->>''points_days'')::integer);',
 '(item.data->>''points_days'')::integer,coalesce(item.data->''terms'',''{}''::jsonb));');
select naturecare_private.reward_patch('public.admin_reward_wheels()',
 '''points_days'',p.points_days)', '''points_days'',p.points_days,''terms'',p.terms)');
select naturecare_private.reward_patch('naturecare_private.reward_wheel_view(naturecare_private.reward_wheel_campaigns,uuid,numeric,integer)',
 '''value'',p.value,''remaining'',p.remaining)', '''value'',p.value,''remaining'',p.remaining,''terms'',p.terms)');
alter function naturecare_private.reward_wheel_fulfill(uuid,uuid,text,numeric,integer) rename to reward_wheel_fulfill_before_vouchers;
create function naturecare_private.reward_wheel_fulfill(p_member uuid,p_draw uuid,p_kind text,p_value numeric,p_points_days integer) returns void
language plpgsql security definer set search_path='' as $$
declare d naturecare_private.reward_wheel_draws;p naturecare_private.reward_wheel_prizes;
begin
 if p_kind in('cash','points') then perform naturecare_private.reward_wheel_fulfill_before_vouchers(p_member,p_draw,p_kind,p_value,p_points_days);return;end if;
 if p_member is distinct from naturecare_private.reward_wheel_staff() then raise exception 'عضوية الجائزة غير صالحة';end if;
 select * into strict d from naturecare_private.reward_wheel_draws where id=p_draw and member_id=p_member and kind=p_kind and value=p_value;
 select * into strict p from naturecare_private.reward_wheel_prizes where id=d.prize_id;
 insert into naturecare_private.reward_vouchers(id,member_id,kind,title,value,terms,expires_at)
 values(d.id,p_member,d.kind,d.label,d.value,p.terms,clock_timestamp()+make_interval(days=>(p.terms->>'valid_days')::integer)) on conflict(id) do nothing;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(p_member,'points','قسيمة جائزة جديدة',d.label||' · راجعي شروطها وصلاحيتها في Plus ← مكافآتي ← قسائمي.');
end $$;
create function naturecare_private.reward_voucher_json(v naturecare_private.reward_vouchers) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',v.id,'kind',v.kind,'title',v.title,'value',v.value,'terms',v.terms,'issued_at',v.issued_at,'expires_at',v.expires_at,
 'order_id',v.order_id,'claim_id',v.claim_id,'state',case when v.used_at is not null then 'used' when v.expires_at<=clock_timestamp() then 'expired' else 'active' end,
 'product_name',(select name from public.products where id=nullif(v.terms->>'product_id','')::uuid))
$$;
create function public.marketer_reward_vouchers() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m uuid:=naturecare_private.reward_wheel_staff();begin
 return coalesce((select jsonb_agg(naturecare_private.reward_voucher_json(v) order by v.issued_at desc,v.id) from naturecare_private.reward_vouchers v where v.member_id=m),'[]');end $$;
alter function naturecare_private.reward_wheel_draw_json(naturecare_private.reward_wheel_draws) rename to reward_wheel_draw_json_before_vouchers;
create function naturecare_private.reward_wheel_draw_json(p naturecare_private.reward_wheel_draws) returns jsonb language sql stable set search_path='' as $$
 select naturecare_private.reward_wheel_draw_json_before_vouchers(p)||jsonb_build_object('voucher',
 (select naturecare_private.reward_voucher_json(v) from naturecare_private.reward_vouchers v where id=p.id))
$$;
-- One opaque marker is included in the existing signed/idempotent item packet, then stripped before product parsing.
create function naturecare_private.reward_selection(p jsonb) returns uuid language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(p) is distinct from 'array' then raise exception 'بنود الطلب غير صالحة';end if;
 if (select count(*) from jsonb_array_elements(p)e where e ? 'reward_voucher')>1 then raise exception 'قسيمة جائزة واحدة لكل طلب';end if;
 if exists(select 1 from jsonb_array_elements(p)e where e ? 'reward_voucher' and ((select count(*) from jsonb_object_keys(e))<>1 or nullif(e->>'reward_voucher','') is null)) then raise exception 'مرجع قسيمة غير صالح';end if;
 return (select (e->>'reward_voucher')::uuid from jsonb_array_elements(p)e where e ? 'reward_voucher');
end $$;
create function naturecare_private.reward_strip(p jsonb) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(e order by n),'[]') from jsonb_array_elements(p) with ordinality x(e,n) where not(e ? 'reward_voucher')
$$;
create function naturecare_private.reward_apply(q jsonb,p_id uuid,p_channel text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v naturecare_private.reward_vouchers;basis numeric;d numeric:=0;dd numeric:=0;target integer;ln jsonb;lines jsonb:='[]';
 gift public.products;giftline jsonb;allocated numeric:=0;part numeric;remaining numeric;item record;counted numeric;cap uuid;wh uuid;stockline record;
begin
 if p_id is null then return q;end if;
 select * into v from naturecare_private.reward_vouchers where id=p_id and member_id=naturecare_private.member_id();
 if v.id is null then raise exception 'القسيمة لا تتبع حسابك';end if;
 if v.used_at is not null then raise exception 'استُخدمت القسيمة في طلب سابق';end if;
 if v.expires_at<=clock_timestamp() then raise exception 'انتهت صلاحية قسيمة الجائزة';end if;
 if not(v.terms->'channels' ? p_channel) or v.kind='product_delivery' then raise exception 'قناة الطلب غير مؤهلة لهذه القسيمة';end if;
 -- Owner's binding clarification: none of the six vouchers can accompany any product offer.
 -- Do not silently drop a product promotion or recalculate it as an ordinary purchase.
 if coalesce((q->>'discount')::numeric,0)>0 or coalesce((q->>'delivery_discount')::numeric,0)>0
 or exists(select 1 from jsonb_array_elements(q->'items') e where jsonb_typeof(e->'offer')='object') then
  raise exception 'لا يمكن استخدام أي قسيمة جائزة في طلب يحتوي على عروض منتجات؛ تبقى القسيمة متاحة لطلب دون عروض';
 end if;
 select coalesce(sum((e->>'admin_price')::numeric*(e->>'qty')::numeric) filter(where (e->>'unit_price')::numeric>0),0) into basis from jsonb_array_elements(q->'items') e;
 if basis<=0 then raise exception 'أضيفي منتجات مدفوعة لاستخدام القسيمة';end if;
 if v.kind in('delivery_min','gift_min') and basis<(v.terms->>'min_products')::numeric then raise exception 'قيمة المنتجات دون الربح والتوصيل غير كافية؛ المتبقي %',((v.terms->>'min_products')::numeric-basis);end if;
 if v.kind='delivery_min' then
  if naturecare_private.area_ships((q->>'area_id')::uuid) or not(v.terms->'provinces' ? (q->>'province_id')) then raise exception 'الوجهة خارج تغطية التوصيل المجاني';end if;
  dd:=(q->>'delivery_fee')::numeric;
 elsif v.kind='invoice_percent' then
  if basis>(v.terms->>'max_invoice')::numeric then raise exception 'قيمة فاتورة المنتجات تتجاوز الحد الأعلى للقسيمة';end if;
  d:=round(basis*v.value/100,2);
 elsif v.kind in('product_amount','product_credit') then
  select n::integer into target from jsonb_array_elements(q->'items') with ordinality x(e,n)
   where (e->>'unit_price')::numeric>0 and (e->>'admin_price')::numeric>=coalesce((v.terms->>'min_unit')::numeric,0)
    and (not(v.terms ? 'products') or v.terms->'products'='[]'::jsonb or v.terms->'products' ? (e->>'product_id'))
   order by (e->>'admin_price')::numeric desc,e->>'product_id',n limit 1;
  if target is null then raise exception 'لا يوجد منتج منفرد يحقق شروط سعر القسيمة أو نطاقها';end if;
  d:=least(v.value,((q->'items')->(target-1)->>'unit_price')::numeric);
 elsif v.kind='gift_min' then
  select * into gift from public.products where id=(v.terms->>'product_id')::uuid and active and archived_at is null;
  if gift.id is null then raise exception 'منتج الهدية غير متاح؛ راجعي الإدارة';end if;
  giftline:=(q->'items'->0)||jsonb_build_object('product_id',gift.id,'name',gift.name,'qty',(v.terms->>'units')::integer,
    'unit_price',0,'admin_price',0,'price',0,'profit',0,'profit_cap',0,'supervisor_margin',0,'cost',gift.cost,'shares','[]'::jsonb,
    'offer',jsonb_build_object('id',v.id,'kind','reward','role','free','title',v.title,'min_total',(v.terms->>'min_products')::numeric,'get_qty',(v.terms->>'units')::integer,'gift_product_id',gift.id,'gift_name',gift.name,'regular_admin_price',gift.price,'admin_price',0,'reward_voucher',v.id));
 end if;
 -- A percent award is allocated cumulatively at cents; a fixed/credit award affects exactly one selected unit.
 for item in select e,n from jsonb_array_elements(q->'items') with ordinality x(e,n) loop
  ln:=item.e;
  if v.kind='invoice_percent' then
   allocated:=allocated+(ln->>'admin_price')::numeric*(ln->>'qty')::numeric;
   part:=round(allocated*v.value/100,2)-round((allocated-(ln->>'admin_price')::numeric*(ln->>'qty')::numeric)*v.value/100,2);
  else part:=case when item.n=target then d else 0 end;end if;
  lines:=lines||jsonb_build_array(ln||jsonb_build_object('reward_discount',part));
 end loop;
 if giftline is not null then lines:=lines||jsonb_build_array(giftline||jsonb_build_object('reward_discount',0));end if;
 select c.warehouse_id into wh from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active where a.id=(q->>'area_id')::uuid;
 if wh is null then raise exception 'اختاري منطقة بكابتن ومستودع متاحين لقسيمة الجائزة';end if;
 for stockline in select (e->>'product_id')::uuid product_id,sum((e->>'qty')::integer) qty from jsonb_array_elements(lines)e group by 1 loop
  if coalesce((select qty from public.stock where warehouse_id=wh and product_id=stockline.product_id),0)
   -coalesce((select sum(qty) from public.stock_reservations where warehouse_id=wh and product_id=stockline.product_id),0)<stockline.qty then raise exception 'مخزون منتج الطلب أو الهدية لا يكفي في مستودع المنطقة';end if;
 end loop;
 return q||jsonb_build_object('items',lines,'discount',d,'delivery_discount',dd,'total',(q->>'total')::numeric-d-dd,
 'reward_voucher',jsonb_build_object('id',v.id,'kind',v.kind,'title',v.title,'terms',v.terms,'value',v.value,'basis',basis,
 'discount',d,'delivery_discount',dd,'funded_by','NatureCare','expires_at',v.expires_at));
end $$;
-- Apply after the final fee, and avoid applying twice through v2's call to quote_order.
alter function naturecare_private.quote_order(uuid,uuid,uuid,jsonb) rename to quote_order_before_reward;
create function naturecare_private.quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select naturecare_private.reward_apply(naturecare_private.quote_order_before_reward(p_member,p_province,p_area,naturecare_private.reward_strip(p_items)),naturecare_private.reward_selection(p_items),'customer')
$$;
alter function naturecare_private.quote_order_v2(uuid,uuid,uuid,jsonb,jsonb) rename to quote_order_v2_before_reward;
create function naturecare_private.quote_order_v2(p_member uuid,p_province uuid,p_area uuid,p_items jsonb,p_options jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select naturecare_private.reward_apply(naturecare_private.quote_order_v2_before_reward(p_member,p_province,p_area,naturecare_private.reward_strip(p_items),p_options),naturecare_private.reward_selection(p_items),'customer')
$$;
alter function naturecare_private.personal_quote(uuid,uuid,jsonb) rename to personal_quote_before_reward;
create function naturecare_private.personal_quote(p_team uuid,p_area uuid,p_items jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select naturecare_private.reward_apply(naturecare_private.personal_quote_before_reward(p_team,p_area,naturecare_private.reward_strip(p_items)),naturecare_private.reward_selection(p_items),'personal')
$$;
-- Reserve confirmed reward stock separately until the ordinary dispatch transaction takes over its reservation.
alter table public.stock_reservations add column reward_order_id uuid references public.orders(id);
do $$declare r record;begin
 for r in select conname from pg_constraint where conrelid='public.stock_reservations'::regclass and contype='c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop
  execute format('alter table public.stock_reservations drop constraint %I',r.conname);
 end loop;
end $$;
alter table public.stock_reservations add constraint stock_reservation_origin check(num_nonnulls(order_id,transfer_id,club_claim_id,peer_transfer_id,reward_order_id)=1);
create unique index stock_reward_order_once on public.stock_reservations(reward_order_id,product_id);
create function naturecare_private.reward_lock(p_items jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=naturecare_private.reward_selection(p_items);begin
 if v is not null then perform 1 from naturecare_private.reward_vouchers where id=v for update;end if;
end $$;
create function naturecare_private.reward_commit(p_order uuid,q jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=(q->'reward_voucher'->>'id')::uuid;ln jsonb;it uuid;cap uuid;wh uuid;r record;available bigint;held bigint;
begin
 if v is null then return;end if;
 update naturecare_private.reward_vouchers set order_id=p_order,used_at=clock_timestamp() where id=v and member_id=naturecare_private.member_id() and used_at is null and expires_at>clock_timestamp();
 if not found then raise exception 'القسيمة لم تعد متاحة؛ أعيدي مراجعة الطلب';end if;
 perform set_config('naturecare.reward_commit',p_order::text,true);
 update public.orders set reward_voucher=q->'reward_voucher',offer=(q->'reward_voucher')||jsonb_build_object('free_delivery',coalesce((q->>'delivery_discount')::numeric,0)>0) where id=p_order;
 perform set_config('naturecare.reward_commit','',true);
 update naturecare_private.personal_orders set reward_voucher=q->'reward_voucher' where order_id=p_order;
 for ln in select e from jsonb_array_elements(q->'items')e loop
  select i.id into strict it from public.order_items i where i.order_id=p_order and i.product_id=(ln->>'product_id')::uuid
   and i.unit_price=(ln->>'unit_price')::numeric and i.qty=(ln->>'qty')::integer;
  insert into naturecare_private.reward_order_lines(item_id,voucher_id,discount,qty)
   values(it,v,coalesce((ln->>'reward_discount')::numeric,0),case when q->'reward_voucher'->>'kind' in('product_amount','product_credit') then 1 else (ln->>'qty')::integer end);
 end loop;
 select captain_id into cap from public.orders where id=p_order;
 select warehouse_id into wh from public.captains where id=cap and active for share;
 if wh is null then raise exception 'اختاري منطقة بكابتن ومستودع متاحين لقسيمة الجائزة';end if;
 perform public.lock_stock(array[wh],array(select product_id from public.order_items where order_id=p_order));
 for r in select product_id,sum(qty)::integer qty from public.order_items where order_id=p_order group by product_id order by product_id loop
  select qty into available from public.stock where warehouse_id=wh and product_id=r.product_id;
  select coalesce(sum(qty),0) into held from public.stock_reservations where warehouse_id=wh and product_id=r.product_id;
  if coalesce(available,0)-held<r.qty then raise exception 'مخزون منتج الطلب أو الهدية لا يكفي في مستودع المنطقة';end if;
  insert into public.stock_reservations(warehouse_id,product_id,qty,reward_order_id) values(wh,r.product_id,r.qty,p_order);
 end loop;
 insert into public.order_events(order_id,status,note) select id,status,'قسيمة جائزة من NatureCare · '||(q->'reward_voucher'->>'title')||' · خصم منتجات '||coalesce(q->'reward_voucher'->>'discount','0')||' · إعفاء توصيل '||coalesce(q->'reward_voucher'->>'delivery_discount','0') from public.orders where id=p_order;
end $$;
alter table naturecare_private.personal_orders drop constraint personal_orders_amount_check;
alter table naturecare_private.personal_orders add constraint personal_orders_amount_check check(amount>=0);
select naturecare_private.reward_patch('public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb)',
 'if v_total<=0 then', 'if v_total<0 or (v_total=0 and q->''reward_voucher'' is null) then');
-- Existing revision/fingerprint, stock, price snapshots and wallet deduction remain in the original transactions.
select naturecare_private.reward_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)',
 'q:=naturecare_private.quote_order(member,p_province,p_area,p_items);',
 'perform naturecare_private.reward_lock(p_items); q:=naturecare_private.quote_order(member,p_province,p_area,p_items);');
select naturecare_private.reward_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)',
 'q := naturecare_private.quote_order_v2(member, p_province, p_area, p_items, p_options);',
 'perform naturecare_private.reward_lock(p_items); q := naturecare_private.quote_order_v2(member, p_province, p_area, p_items, p_options);');
select naturecare_private.reward_patch('public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb)',
 'q:=naturecare_private.personal_quote(p_team,p_area,p_items);',
 'perform naturecare_private.reward_lock(p_items); q:=naturecare_private.personal_quote(p_team,p_area,p_items);');
select naturecare_private.reward_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)','return oid;', 'perform naturecare_private.reward_commit(oid,q); return oid;');
select naturecare_private.reward_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)','return oid;', 'perform naturecare_private.reward_commit(oid,q); return oid;');
select naturecare_private.reward_patch('public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb)','return oid;', 'perform naturecare_private.reward_commit(oid,q); return oid;');
-- Block later price/quantity/recipient changes: cancel before delivery and submit with the released coupon instead.
create function naturecare_private.reward_order_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.reward_voucher is distinct from old.reward_voucher and current_setting('naturecare.reward_commit',true) is distinct from old.id::text then raise exception 'بيانات قسيمة الطلب يثبتها الخادم';end if;
 if old.reward_voucher is null then return new;end if;
 if row(new.province_id,new.area_id,new.captain_id,new.delivery_fee,new.items_total,new.list_total,new.total,new.discount,new.delivery_discount,new.reward_voucher)
  is distinct from row(old.province_id,old.area_id,old.captain_id,old.delivery_fee,old.items_total,old.list_total,old.total,old.discount,old.delivery_discount,old.reward_voucher)
  or (old.status in('cancelled','returned') and new.status<>old.status) then raise exception 'طلب قسيمة الجائزة محفوظ؛ ألغيه قبل التسليم وأعيدي الطلب لتغيير المنتجات أو الوجهة';end if;
 if new.status in('in_delivery','cancelled') and new.status is distinct from old.status then
  perform public.lock_stock(array(select distinct warehouse_id from public.stock_reservations where reward_order_id=old.id),array(select product_id from public.stock_reservations where reward_order_id=old.id));
  delete from public.stock_reservations where reward_order_id=old.id;
 end if;
 return new;
end $$;
create trigger a00_reward_order_guard before update on public.orders for each row execute function naturecare_private.reward_order_guard();
create function naturecare_private.reward_cancel_release() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' and old.status not in('delivered','returned','cancelled') then
  update naturecare_private.reward_vouchers set order_id=null,used_at=null where order_id=new.id;
 end if;return null;
end $$;
create trigger reward_cancel_release after update of status on public.orders for each row execute function naturecare_private.reward_cancel_release();
create function naturecare_private.reward_line_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  if exists(select 1 from public.orders o where o.id=new.order_id and o.reward_voucher is not null) then raise exception 'بنود طلب قسيمة الجائزة محفوظة';end if;
  return new;
 end if;
 if exists(select 1 from public.orders o where o.id=old.order_id and o.reward_voucher is not null) and
 (tg_op='DELETE' or row(new.product_id,new.qty,new.unit_price,new.list_price) is distinct from row(old.product_id,old.qty,old.unit_price,old.list_price)) then raise exception 'بنود طلب قسيمة الجائزة محفوظة';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger a00_reward_line_guard before insert or update or delete on public.order_items for each row execute function naturecare_private.reward_line_guard();
-- Retotal uses the confirmed reward instead of looking it up as a mutable public promotion.
alter function naturecare_private.order_offer_now(uuid) rename to order_offer_now_before_reward;
create function naturecare_private.order_offer_now(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;begin
 select reward_voucher into r from public.orders where id=p_order;
 if r is not null then return r||jsonb_build_object('label',r->>'title','kind','reward');end if;
 return naturecare_private.order_offer_now_before_reward(p_order);end $$;
-- Returns consume the discounted unit first. Rounding is cumulative so the full retained amount reconciles to cents.
create function naturecare_private.reward_return_net(p_order uuid,p_items jsonb) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce(sum(i.unit_price*x.qty - (round(r.discount*least(i.wallet_returned_qty+x.qty,r.qty)/r.qty,2)-round(r.discount*least(i.wallet_returned_qty,r.qty)/r.qty,2))),0)
 from jsonb_to_recordset(p_items) x(item_id uuid,qty integer) join public.order_items i on i.id=x.item_id and i.order_id=p_order
 join naturecare_private.reward_order_lines r on r.item_id=i.id
$$;
select naturecare_private.reward_patch('naturecare_private.order_return_compute(public.orders,jsonb)',
 'refund:=greatest(0,least(refund,o.items_total-o.discount-o.wallet_refunded_total));',
 'if o.reward_voucher is not null then refund:=naturecare_private.reward_return_net(o.id,packet);end if;
 refund:=greatest(0,least(refund,o.items_total-o.discount-o.wallet_refunded_total));');
-- Customer refunds reduce what the captain owes by that net amount; commissions still reverse from fixed snapshots.
select naturecare_private.reward_patch('naturecare_private.order_return_compute(public.orders,jsonb)',
 'posted:=exists(select 1 from naturecare_private.ledger_entries',
 'if o.reward_voucher is not null and o.owed_amount is not null then owed_red:=refund;end if;
 posted:=exists(select 1 from naturecare_private.ledger_entries');
select naturecare_private.reward_patch('public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean)',
 'wh:=o.fulfillment_warehouse_id;',
 'if w.reward_voucher is not null then net:=naturecare_private.reward_return_net(o.id,packet);end if;
 wh:=o.fulfillment_warehouse_id;');
-- The conditional gift and its purchased lines return together; gifts alone never create cash or commissions.
-- Replace the legacy check only for our gift: its trigger set is the complete paid basket.
select naturecare_private.reward_patch('naturecare_private.offer_return_check_before_combo(uuid,jsonb)',
 'when f.offer ->> ''kind'' = ''basket''', 'when f.offer ->> ''kind'' in (''basket'',''reward'')');
select naturecare_private.reward_patch('naturecare_private.offer_return_check_before_combo(uuid,jsonb)',
 'then i.offer ->> ''id'' = f.offer ->> ''id'' and i.offer ->> ''role'' = ''basket''',
 'then case when f.offer ? ''reward_voucher'' then i.unit_price>0 else i.offer ->> ''id'' = f.offer ->> ''id'' and i.offer ->> ''role'' = ''basket'' end');
-- Expose the receipt in each existing details/read contract, independently of promotions.
alter function public.admin_order_details(uuid) rename to admin_order_details_before_reward_voucher;
alter function public.admin_order_details_before_reward_voucher(uuid) set schema naturecare_private;
create function public.admin_order_details(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=naturecare_private.admin_order_details_before_reward_voucher(p_order);begin
 return r||jsonb_build_object('reward_voucher',(select reward_voucher from public.orders where id=p_order));end $$;
-- Physical wheel prizes reuse claims, routing, custody, cancellation and wage settlement without spending points.
alter table naturecare_private.marketer_reward_claims alter column reward_id drop not null;
alter table naturecare_private.marketer_reward_claims add column wheel_voucher_id uuid references naturecare_private.reward_vouchers(id);
create unique index reward_wheel_claim_active_once on naturecare_private.marketer_reward_claims(wheel_voucher_id) where state<>'rejected';
alter table naturecare_private.marketer_reward_claims add constraint reward_claim_source check(num_nonnulls(reward_id,wheel_voucher_id)=1);
alter table naturecare_private.marketer_reward_fulfilment add column reward_units integer not null default 1 check(reward_units between 1 and 100);

-- Existing trigger cannot delegate a trigger call, so retain its exact source and add the wheel snapshot branch.
create or replace function naturecare_private.club_claim_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.marketer_rewards;m public.marketer_memberships;v naturecare_private.reward_vouchers;p public.products;
begin
 select * into m from public.marketer_memberships where id=new.member_id;
 if new.wheel_voucher_id is not null then
  select * into strict v from naturecare_private.reward_vouchers where id=new.wheel_voucher_id and member_id=new.member_id and kind='product_delivery';
  select * into strict p from public.products where id=(v.terms->>'product_id')::uuid;
  insert into naturecare_private.marketer_reward_fulfilment(claim_id,stage,product_id,recipient_name,phone,company_cost,terms,reward_units,events)
  values(new.id,'pending',p.id,m.name,m.phone,p.cost*(v.terms->>'units')::integer,'المنتج والتوصيل مجاناً دون مشتريات؛ التحصيل صفر',(v.terms->>'units')::integer,jsonb_build_array(jsonb_build_object('stage','pending','at',now())));
 else
  select * into r from public.marketer_rewards where id=new.reward_id;
  insert into naturecare_private.marketer_reward_fulfilment(claim_id,stage,product_id,recipient_name,phone,image_url,description,cash,company_cost,delivery_method,terms,events)
  values(new.id,new.state,r.product_id,m.name,m.phone,r.image_url,r.description,r.cash,r.company_cost,r.delivery_method,r.terms,jsonb_build_array(jsonb_build_object('stage',new.state,'at',now())));
 end if;return null;
end $$;
select naturecare_private.reward_patch('naturecare_private.route_reward_delivery(uuid,jsonb)',
 '<1 then raise exception ''منتج الجائزة', '<f.reward_units then raise exception ''منتج الجائزة');
select naturecare_private.reward_patch('naturecare_private.route_reward_delivery(uuid,jsonb)',
 'values(cap.warehouse_id,f.product_id,1,p_claim)', 'values(cap.warehouse_id,f.product_id,f.reward_units,p_claim)');
select naturecare_private.reward_patch('public.club_reward_action(uuid,integer,text,uuid,text,jsonb)',
 '<1 then raise exception ''مخزون الجائزة', '<f.reward_units then raise exception ''مخزون الجائزة');
select naturecare_private.reward_patch('public.club_reward_action(uuid,integer,text,uuid,text,jsonb)',
 'values(wh,f.product_id,1,c.id)', 'values(wh,f.product_id,f.reward_units,c.id)');
select naturecare_private.reward_patch('public.club_reward_action(uuid,integer,text,uuid,text,jsonb)',
 'qty=qty-1 where warehouse_id=f.warehouse_id and product_id=f.product_id and qty>=1',
 'qty=qty-f.reward_units where warehouse_id=f.warehouse_id and product_id=f.product_id and qty>=f.reward_units');
select naturecare_private.reward_patch('public.club_reward_action(uuid,integer,text,uuid,text,jsonb)',
 'values(f.warehouse_id,f.product_id,-1,''adjust''', 'values(f.warehouse_id,f.product_id,-f.reward_units,''adjust''');
create function public.marketer_reward_product_claim(p_voucher uuid,p_recipient jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=naturecare_private.reward_wheel_staff();v naturecare_private.reward_vouchers;f naturecare_private.marketer_reward_fulfilment;claim uuid;
begin
 -- Same lock order as the existing captain/admin claim actions, then the coupon row.
 perform pg_advisory_xact_lock(61374,hashtext(m::text));
 select * into v from naturecare_private.reward_vouchers where id=p_voucher and member_id=m for update;
 if v.id is null or v.kind<>'product_delivery' then raise exception 'جائزة منتج غير صالحة لحسابك';end if;
 if v.claim_id is not null then select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=v.claim_id;return naturecare_private.club_fulfilment_public(f);end if;
 if v.used_at is not null or v.expires_at<=clock_timestamp() then raise exception 'جائزة المنتج مستخدمة أو منتهية الصلاحية';end if;
 perform naturecare_private.club_validate_recipient(p_recipient);
 if not(v.terms->'provinces' ? (p_recipient->>'province_id')) then raise exception 'الوجهة خارج تغطية جائزة المنتج';end if;
 insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,wheel_voucher_id,reward_name,kind,cost,state)
 values(pg_catalog.gen_random_uuid(),m,null,v.id,v.title||' · '||(select name from public.products where id=(v.terms->>'product_id')::uuid)||' × '||(v.terms->>'units'),'product',0,'pending') returning id into claim;
 update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(p_recipient->>'name'),phone=p_recipient->>'phone',address=btrim(p_recipient->>'address') where claim_id=claim;
 perform naturecare_private.route_reward_delivery(claim,p_recipient);
 update naturecare_private.reward_vouchers set claim_id=claim,used_at=clock_timestamp() where id=v.id;
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=claim;
 return naturecare_private.club_fulfilment_public(f);
end $$;
-- Cancellation requires the existing returned-goods proof while the prize is with a captain.
create function naturecare_private.reward_claim_release() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.state='pending' and new.state='rejected' and new.wheel_voucher_id is not null then
  update naturecare_private.reward_vouchers set claim_id=null,used_at=null where id=new.wheel_voucher_id and claim_id=new.id;
 end if;return null;
end $$;
create trigger reward_claim_release after update of state on naturecare_private.marketer_reward_claims for each row execute function naturecare_private.reward_claim_release();
-- Receipts are read through the regular order surfaces; do not make a second discount/saving line.
alter function naturecare_private.order_row(public.orders) rename to order_row_before_reward_voucher;
create function naturecare_private.order_row(o public.orders) returns jsonb language sql stable set search_path='' as $$
 select naturecare_private.order_row_before_reward_voucher(o)||jsonb_build_object('reward_voucher',o.reward_voucher)
$$;
select naturecare_private.reward_patch('public.marketer_order_history(timestamptz,uuid)',
 '''total'',q.total,''discount'',q.discount', '''total'',q.total,''reward_voucher'',q.reward_voucher,''discount'',q.discount');
select naturecare_private.reward_patch('public.personal_order_list()',
 'o.total,o.items_total,o.delivery_fee,w.state', 'o.total,o.items_total,o.delivery_fee,w.reward_voucher,w.state');
create function naturecare_private.reward_order_insert_guard() returns trigger language plpgsql set search_path='' as $$
begin if new.reward_voucher is not null then raise exception 'يصدر الخادم بيانات القسيمة بعد إنشاء الطلب';end if;return new;end $$;
create trigger reward_order_insert_guard before insert on public.orders for each row execute function naturecare_private.reward_order_insert_guard();
-- Function ACLs are explicit, including the private originals retained by the wrappers.
do $$declare r record;begin
 for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='naturecare_private' and (p.proname like 'reward_%' or p.proname in('quote_order','quote_order_v2','personal_quote','order_offer_now','order_row','quote_order_before_reward','quote_order_v2_before_reward','personal_quote_before_reward','order_offer_now_before_reward','order_row_before_reward_voucher','admin_order_details_before_reward_voucher')) loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',r.sig);
 end loop;
end $$;
revoke all on function public.marketer_reward_vouchers(),public.marketer_reward_product_claim(uuid,jsonb),public.admin_order_details(uuid) from public,anon;
grant execute on function public.marketer_reward_vouchers(),public.marketer_reward_product_claim(uuid,jsonb),public.admin_order_details(uuid) to authenticated;
drop function naturecare_private.reward_patch(regprocedure,text,text);
notify pgrst,'reload schema';
commit;
