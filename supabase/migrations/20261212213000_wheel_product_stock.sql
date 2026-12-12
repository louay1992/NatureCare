begin;
set local lock_timeout='5s';

-- Only the wheel may grant stock rights. Other product vouchers keep their existing
-- standalone delivery contract, even when the voucher schema is shared with the store.
create or replace function naturecare_private.reward_prize_validate() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  original jsonb := new.terms;
  bonus numeric;
  product_price numeric;
begin
  new.terms := naturecare_private.reward_terms(new.kind,new.value,new.terms);
  if original->'wheel_stock'='true'::jsonb then
    if new.kind<>'product_delivery' then raise exception 'المخزون مخصص لجائزة المنتج فقط'; end if;
    bonus := (original->>'sale_profit')::numeric;
    select price into product_price from public.products where id=(new.terms->>'product_id')::uuid;
    if bonus is null or bonus<=0 or bonus<>round(bonus,2) or bonus>product_price
      or bonus*(new.terms->>'units')::integer>9999999999.99 then
      raise exception 'أدخلي ربحاً إضافياً موجباً للقطعة لا يتجاوز سعر المنتج أو حد القيد المالي';
    end if;
    new.terms:=new.terms||jsonb_build_object('wheel_stock',true,'sale_profit',bonus);
  end if;
  return new;
end $$;

-- A single id and its purpose are part of the already fingerprinted request.
-- Never allow a use mode to change after the customer has reviewed the quote.
create or replace function naturecare_private.reward_selection(p jsonb) returns uuid
language plpgsql immutable set search_path='' as $$
declare selection text;
begin
 if jsonb_typeof(p) is distinct from 'array' then raise exception 'بنود الطلب غير صالحة'; end if;
 if (select count(*) from jsonb_array_elements(p)e where e ? 'reward_voucher')>1 then raise exception 'قسيمة جائزة واحدة لكل طلب'; end if;
 if exists(select 1 from jsonb_array_elements(p)e where e ? 'reward_voucher'
    and ((select count(*) from jsonb_object_keys(e))<>1 or nullif(e->>'reward_voucher','') is null)) then
   raise exception 'مرجع قسيمة غير صالح';
 end if;
 select e->>'reward_voucher' into selection from jsonb_array_elements(p)e where e ? 'reward_voucher';
 if position(':' in selection)>0 and selection !~ '^[0-9a-fA-F-]+:(gift|sale)$' then raise exception 'طريقة استخدام المنتج غير صالحة';end if;
 return split_part(selection,':',1)::uuid;
end $$;

create function naturecare_private.wheel_customer_reward(q jsonb, packet jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  voucher uuid:=naturecare_private.reward_selection(packet);
  purpose text;
  v naturecare_private.reward_vouchers;
  product public.products;
  units integer;
  basis numeric;
  wh uuid;
  lines jsonb:=q->'items';
  gift jsonb;
begin
  if voucher is null then return q; end if;
  select split_part(e->>'reward_voucher',':',2) into purpose from jsonb_array_elements(packet)e where e ? 'reward_voucher';
  if purpose='' then return naturecare_private.reward_apply(q,voucher,'customer'); end if;
  select * into v from naturecare_private.reward_vouchers where id=voucher and member_id=naturecare_private.member_id();
  if v.id is null or v.kind<>'product_delivery' or v.terms->'wheel_stock' is distinct from 'true'::jsonb
     or not exists(select 1 from naturecare_private.reward_wheel_draws d where d.id=v.id and d.member_id=v.member_id) then
    raise exception 'المنتج ليس ضمن مخزون القرص الخاص بحسابك';
  end if;
  if v.used_at is not null then raise exception 'استُخدم هذا المنتج من مخزون القرص'; end if;
  if v.expires_at<=clock_timestamp() then raise exception 'انتهت صلاحية منتج القرص'; end if;
  if coalesce((q->>'discount')::numeric,0)>0 or coalesce((q->>'delivery_discount')::numeric,0)>0
    or exists(select 1 from jsonb_array_elements(lines)e where jsonb_typeof(e->'offer')='object') then
    raise exception 'لا يمكن استخدام منتج القرص في طلب يحتوي على عروض منتجات';
  end if;
  select p.* into product from public.products p where p.id=(v.terms->>'product_id')::uuid and p.active and p.archived_at is null;
  if product.id is null then raise exception 'منتج القرص غير متاح حالياً'; end if;
  units:=(v.terms->>'units')::integer;
  select coalesce(sum((e->>'admin_price')::numeric*(e->>'qty')::integer),0) into basis from jsonb_array_elements(lines)e where (e->>'unit_price')::numeric>0;
  if basis<=0 then raise exception 'أضيفي منتجاً مدفوعاً إلى الطلب'; end if;
  if purpose='sale' then
    if (select count(*) from jsonb_array_elements(lines)e where e->>'product_id'=product.id::text)<>1
      or not exists(select 1 from jsonb_array_elements(lines)e where e->>'product_id'=product.id::text
         and (e->>'qty')::integer=units and (e->>'unit_price')::numeric>0) then
      raise exception 'أضيفي المنتج نفسه بكمية مطابقة لمخزون الجائزة (% قطعة)',units;
    end if;
  elsif purpose='gift' then
    -- Same free-line stamp as a conditional gift. Normal price snapshots,
    -- point exclusion and the joint-return rule apply to this line too.
    gift:=(lines->0)||jsonb_build_object('product_id',product.id,'name',product.name,'qty',units,
      'unit_price',0,'admin_price',0,'price',0,'profit',0,'profit_cap',0,'supervisor_margin',0,'cost',product.cost,'shares','[]'::jsonb,
      'offer',jsonb_build_object('id',v.id,'kind','reward','role','free','title',v.title,'min_total',0,'get_qty',units,
      'gift_product_id',product.id,'gift_name',product.name,'regular_admin_price',product.price,'admin_price',0,'reward_voucher',v.id));
    lines:=lines||jsonb_build_array(gift);
  else raise exception 'طريقة استخدام المنتج غير صالحة'; end if;
  select c.warehouse_id into wh from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active where a.id=(q->>'area_id')::uuid;
  if wh is null then raise exception 'اختاري منطقة توصيل بكابتن ومستودع متاحين'; end if;
  if exists(
    select 1 from (select (e->>'product_id')::uuid product_id,sum((e->>'qty')::integer) qty from jsonb_array_elements(lines)e group by 1) x
    left join public.stock s on s.product_id=x.product_id and s.warehouse_id=wh
    where coalesce(s.qty,0)-coalesce((select sum(r.qty) from public.stock_reservations r where r.product_id=x.product_id and r.warehouse_id=wh),0)<x.qty
  ) then raise exception 'مخزون منتج الطلب أو الجائزة لا يكفي في مستودع المنطقة'; end if;
  return q||jsonb_build_object('items',lines,'reward_voucher',jsonb_build_object(
    'id',v.id,'kind',v.kind,'title',v.title,'terms',v.terms,'value',v.value,'basis',basis,'wheel_use',purpose,
    'discount',0,'delivery_discount',0,'funded_by','NatureCare','expires_at',v.expires_at));
end $$;
revoke all on function naturecare_private.wheel_customer_reward(jsonb,jsonb) from public,anon,authenticated,service_role;

create or replace function naturecare_private.quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.wheel_customer_reward(naturecare_private.quote_order_before_reward(
   p_member,p_province,p_area,naturecare_private.reward_strip(p_items)),p_items)
$$;
create or replace function naturecare_private.quote_order_v2(p_member uuid,p_province uuid,p_area uuid,p_items jsonb,p_options jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.wheel_customer_reward(naturecare_private.quote_order_v2_before_reward(
   p_member,p_province,p_area,naturecare_private.reward_strip(p_items),p_options),p_items)
$$;

-- Snapshot the extra profit only on the sold item in the same transaction
-- that consumes the right and locks the warehouse reservation.
alter table naturecare_private.reward_order_lines add column wheel_sale_unit numeric(12,2) not null default 0 check(wheel_sale_unit>=0);
create function naturecare_private.wheel_stock_line() returns trigger
language plpgsql security definer set search_path='' as $$
declare receipt jsonb;
begin
 select o.reward_voucher into receipt from public.order_items i join public.orders o on o.id=i.order_id
 where i.id=new.item_id and o.reward_voucher->>'wheel_use'='sale' and o.reward_voucher->>'id'=new.voucher_id::text
   and o.reward_voucher->'terms'->>'product_id'=i.product_id::text;
 if found then new.wheel_sale_unit:=(receipt->'terms'->>'sale_profit')::numeric; end if;
 return new;
end $$;
revoke all on function naturecare_private.wheel_stock_line() from public,anon,authenticated,service_role;
create trigger wheel_stock_line before insert on naturecare_private.reward_order_lines for each row execute function naturecare_private.wheel_stock_line();

-- Preserve the existing one payment per order/user/role, including the balance
-- snapshots. The extra is never charged to the customer or the captain.
create or replace function naturecare_private.order_share_participants(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select share.user_id, share.role, sum(share.unit_amount * (i.qty - i.wallet_returned_qty))
  from public.order_items i
  join public.order_price_snapshots s on s.item_id = i.id
  left join naturecare_private.reward_order_lines r on r.item_id=i.id
  left join public.marketer_memberships m on m.id = s.membership_id
  cross join lateral (values
    (m.auth_user_id, 'marketer', s.marketer_profit+coalesce(r.wheel_sale_unit,0)),
    (s.supervisor_auth_id, 'supervisor', s.marketer_price - s.admin_price),
    (s.manager_auth_id, 'manager', s.manager_share),
    (s.deputy_auth_id, 'deputy', s.deputy_share)
  ) share(user_id, role, unit_amount)
  where i.order_id = p_order and share.user_id is not null
  group by share.user_id, share.role
$$;

-- Keep the paid-price basis, voucher return rules and other intervening
-- migrations intact. Abort rather than silently missing a ledger/report change.
do $patch$
declare
 d text;
 patch record;
begin
 for patch in select * from (values
   -- Keep the marketer's history and live preview consistent with the delivered
   -- ledger. History subtracts return debits itself, so quote the original unit.
   ('naturecare_private.marketer_tracking_snapshot(uuid,uuid)',
    'sum(i.qty * s.marketer_profit)',
    'sum((i.qty-case when o.reward_voucher->>''wheel_use''=''sale'' then i.wallet_returned_qty else 0 end) * (s.marketer_profit+coalesce((select b.wheel_sale_unit from naturecare_private.reward_order_lines b where b.item_id=i.id),0)))'),
   ('public.marketer_order_history(timestamptz,uuid)',
    '''profit'',s.marketer_profit,',
    '''profit'',s.marketer_profit+coalesce((select b.wheel_sale_unit from naturecare_private.reward_order_lines b where b.item_id=i.id),0),'),
   ('naturecare_private.order_return_compute(public.orders,jsonb)',
    'k.qty*s.marketer_profit amount',
    'k.qty*(s.marketer_profit+coalesce((select b.wheel_sale_unit from naturecare_private.reward_order_lines b where b.item_id=k.item_id),0)) amount'),
   ('public.admin_profitability_report(jsonb)',
    'l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0) profit',
    'coalesce(wheel.wheel_sale_unit,0)*l.qty wheel_bonus,
     l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0)-coalesce(wheel.wheel_sale_unit,0)*l.qty profit'),
   ('public.admin_profitability_report(jsonb)',
    'from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id',
    'from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id
     left join naturecare_private.reward_order_lines wheel on wheel.item_id=l.item_id'),
   ('public.admin_profitability_report(jsonb)',
    'sum(disputes) disputes,sum(profit) profit',
    'sum(disputes) disputes,sum(profit) profit,sum(wheel_bonus) wheel_bonus'),
   ('public.admin_profitability_report(jsonb)',
    'coalesce(e.amount,0) expenses,',
    'coalesce(e.amount,0)+coalesce(f.wheel_bonus,0) expenses,')
 ) as patches(sig,needle,replacement)
 loop
  d:=pg_get_functiondef(patch.sig::regprocedure);
  if position(patch.needle in d)=0 then raise exception 'Wheel stock contract changed: %',patch.sig; end if;
  execute replace(d,patch.needle,patch.replacement);
 end loop;
end $patch$;
commit;
