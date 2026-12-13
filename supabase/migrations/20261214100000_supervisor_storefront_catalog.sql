-- One catalogue pipeline for both seller apps. The server chooses the seller from her
-- authenticated account. No membership, team or price is supplied by the supervisor app.
-- Keep commerce_catalog() for members and supervisor_sale_catalog() for older APKs.
-- Quote and commit remain supervisor_quote_sale / supervisor_submit_sale (20261214023100):
-- the primary team is part of the revision and the transaction rechecks it before writing.

-- The shared storefront keeps a real supervisor identity. Never borrow a team
-- member's membership, prices, preferences, wallet or notification history.
create function naturecare_private.supervisor_storefront_enabled(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and public.subscription_is_current() and public.owner_runtime_available()
    and exists (select 1 from naturecare_private.staff_accounts a where a.user_id=p_user and a.role='supervisor')
    and naturecare_private.leader_account_ok(p_user)
    and not exists (select 1 from public.subscription_owners s where s.user_id=p_user)
    and exists (select 1 from public.sales_teams t where t.supervisor_auth_id=p_user and t.active)
$$;
create function naturecare_private.supervisor_storefront_user() returns uuid
language sql stable security definer set search_path = '' as $$
  select me from (select naturecare_private.sales_actor() me) s
  where naturecare_private.supervisor_storefront_enabled(me)
$$;
revoke all on function naturecare_private.supervisor_storefront_enabled(uuid),
  naturecare_private.supervisor_storefront_user() from public, anon, authenticated;

create function naturecare_private.supervisor_owns_sale(o public.orders, seller uuid) returns boolean
language sql stable set search_path = '' as $$
 select coalesce(seller is not null and o.seller_auth_id=seller and o.seller_role='supervisor'
   and o.membership_id is null and o.order_source='marketer_app'
   and exists(select 1 from public.sales_teams t where t.id=o.origin_team_id
              and t.supervisor_auth_id=seller and t.active), false)
$$;

revoke all on function naturecare_private.supervisor_owns_sale(public.orders,uuid) from public, anon, authenticated;

-- Every supervisor sale, including a retry from the old app, revalidates the
-- active assignment and role. Keep the existing error for an unassigned user.
create or replace function naturecare_private.supervisor_sale_team() returns public.sales_teams
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); t public.sales_teams;
begin
  if me is null or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise exception 'غير مسموح';
  end if;
  t := naturecare_private.my_primary_team(me);
  if t.id is null then raise exception 'تحتاجين فريقاً معتمداً لتبيعي باسمكِ'; end if;
  if not naturecare_private.supervisor_storefront_enabled(me) then raise exception 'غير مسموح'; end if;
  return t;
end $$;

-- Only the inner price source changes. The same projections supply all photos, videos,
-- recommendations, collections, province/area lists and customer fees. The null member
-- reaches club_campaigns as null, so no marketer-only bonus can leak into an own sale.
create or replace function public.commerce_catalog_before_club() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then
   perform naturecare_private.supervisor_sale_team();
 else
   select team_id into strict team from public.marketer_memberships where id=member;
 end if;
 return (with visible as (
   select p.*, case when member is null then p.price else round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2) end team_price
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   left join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
     and (member is null or coalesce(m.margin,t.default_margin) between s.supervisor_min and s.supervisor_max))
 select jsonb_build_object('schema',1,'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
   'summary',p.summary,'usage',p.usage,'ingredients',p.ingredients,'warnings',p.warnings,'tags',to_jsonb(p.tags),
   'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
   'price',p.team_price,'profit_cap',p.marketer_profit_cap,'max_profit',trunc(p.team_price*p.marketer_profit_cap/100,2),
   'media',coalesce((select jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt,'role',v.role,'thumb',v.thumb_url,'width',v.width,'height',v.height)
     order by (v.role='card') desc,v.position,v.id) from public.product_media v where v.product_id=p.id),'[]'::jsonb),
   'complements',coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r join visible q on q.id=r.related_id where r.product_id=p.id and r.kind='complement'),'[]'::jsonb),
   'alternatives',coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r join visible q on q.id=r.related_id where r.product_id=p.id and r.kind='alternative'),'[]'::jsonb))
   order by p.name) from visible p),'[]'::jsonb),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'kind',c.kind,'cover',c.cover_url,'ends_at',c.ends_at,
   'product_ids',(select jsonb_agg(i.product_id order by i.position) from public.product_collection_items i join visible q on q.id=i.product_id where i.collection_id=c.id))
   order by c.position,c.name) from public.product_collections c where naturecare_private.collection_status(c)='active'
   and exists (select 1 from public.product_collection_items i join visible q on q.id=i.product_id where i.collection_id=c.id)),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',naturecare_private.area_customer_fee(a)) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)));
end $$;

-- Apply the discount to the same base as the quote. team_margin(null, sku) returns null,
-- not zero. A supervisor must see the actual discounted admin price and its lower ceiling.
create or replace function public.commerce_catalog_before_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out jsonb := '[]';
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.member_id();
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      b := round((o ->> 'admin_price')::numeric * (1 + case when team is null then 0
          else naturecare_private.team_margin(team, (p ->> 'id')::uuid) / 100 end), 2);
      mx := trunc(b * (p ->> 'profit_cap')::numeric / 100, 2);
      p := p || jsonb_build_object('price', b, 'regular_price', p -> 'price', 'max_profit', mx, 'marketer_points', 0,
        'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o));
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $$;

-- Share the existing chain from the innermost catalogue through rankings, options, gifts,
-- free pieces and multi-buy. combo_list already selects admin prices for a null margin team.
create or replace function naturecare_private.storefront_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(public.commerce_catalog_before_basket(), 'customer') || jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'),
    'combos', naturecare_private.combo_list((select m.team_id from public.marketer_memberships m where m.id = naturecare_private.member_id())))
$$;

revoke all on function naturecare_private.storefront_catalog(), public.commerce_catalog_before_club(),
  public.commerce_catalog_before_options(), naturecare_private.supervisor_sale_team() from public, anon, authenticated;

create or replace function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
  return naturecare_private.storefront_catalog();
end $$;

create function public.supervisor_storefront_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return naturecare_private.storefront_catalog() || jsonb_build_object('team_id', t.id, 'team', t.name);
end $$;
revoke all on function public.supervisor_storefront_catalog() from public, anon;
grant execute on function public.supervisor_storefront_catalog() to authenticated;

-- Saved profits are preferences, never an authority over the next quote. Key them by
-- seller and concrete SKU. Null clears the preference, zero is a valid explicit profit.
create table naturecare_private.supervisor_saved_profits (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  amount numeric(16,2) not null check (amount >= 0 and amount < 100000000000000),
  primary key (user_id, product_id)
);
alter table naturecare_private.supervisor_saved_profits enable row level security;
revoke all on naturecare_private.supervisor_saved_profits from public, anon, authenticated;

create or replace function public.marketer_profit_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is not null then
    return coalesce((select jsonb_object_agg(product_id, amount) from naturecare_private.marketer_saved_profits
      where membership_id = member), '{}'::jsonb);
  end if;
  me := naturecare_private.supervisor_storefront_user();
  if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  return coalesce((select jsonb_object_agg(product_id, amount) from naturecare_private.supervisor_saved_profits
    where user_id = me), '{}'::jsonb);
end $$;

create or replace function public.marketer_save_profit(p_product uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; ceiling numeric;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_amount is null then
    if me is not null then
      delete from naturecare_private.supervisor_saved_profits where user_id = me and product_id = p_product;
    else
      delete from naturecare_private.marketer_saved_profits where membership_id = member and product_id = p_product;
    end if;
    return;
  end if;
  select (sku ->> 'max_profit')::numeric into ceiling
  from jsonb_array_elements(naturecare_private.storefront_catalog() -> 'products') card
  cross join lateral jsonb_array_elements(coalesce(card -> 'options', jsonb_build_array(card))) sku
  where sku ->> 'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  if me is not null then
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount)
    values (me, p_product, p_amount)
    on conflict (user_id, product_id) do update set amount = excluded.amount;
  else
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount)
    values (member, p_product, p_amount)
    on conflict (membership_id, product_id) do update set amount = excluded.amount;
  end if;
end $$;

-- Area options are shared. Payment details always belong to the seller of this order,
-- even when the caller can see the order in a team report.
create or replace function public.commerce_checkout_options(p_area uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.commerce_settings; a public.delivery_areas; ship boolean; methods text[]; company text;
begin
  if naturecare_private.member_id() is null and not public.is_admin()
    and naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into s from public.commerce_settings where id;
  if p_area is not null then select * into a from public.delivery_areas where id = p_area; end if;
  ship := coalesce(a.fulfillment_mode = 'shipping', false);
  methods := naturecare_private.checkout_methods(p_area);
  if ship then select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id; end if;
  return jsonb_build_object('door_enabled', not ship and coalesce(s.door_delivery_enabled, false),
    'door_fee', case when ship then 0 else coalesce(s.door_delivery_fee, 0) end,
    'methods', to_jsonb(methods),
    'shamcash_enabled', methods && array['shamcash_cod','shamcash_prepaid'],
    'prepaid_ready', case when p_area is null then null when not ('shamcash_prepaid' = any(methods)) then false
      else coalesce(naturecare_private.prepaid_ready_for(p_area), false) end)
    || case when ship then jsonb_build_object('fulfillment', 'shipping', 'shipping_company', company) else '{}'::jsonb end;
end $$;

create or replace function public.commerce_order_payment_code(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; o public.orders; code text; label text; is_open boolean;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  select x.* into o from public.orders x where x.id = p_order
    and (x.membership_id = member or naturecare_private.supervisor_owns_sale(x, me));
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if o.payment_method <> 'shamcash_prepaid' then raise exception 'هذا الطلب لا يُدفع مسبقاً بشام كاش'; end if;
  -- A shipping order is paid to the administration's code; a delivery order to its captain's.
  if o.fulfillment_type = 'shipping' then
    select s.shipping_shamcash_code, s.shipping_shamcash_name into code, label from public.commerce_settings s where s.id;
  else
    select p.shamcash_code, p.account_name into code, label from naturecare_private.captain_payment_accounts p where p.captain_id = o.captain_id;
  end if;
  is_open := o.payment_status = 'awaiting' and o.status not in ('delivered','cancelled','returned');
  return jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'total', o.total, 'customer_name', o.customer_name,
    'customer_phone', o.customer_phone, 'status', o.payment_status, 'paid_at', o.paid_at, 'order_status', o.status,
    'available', is_open and code is not null, 'payee', case when o.fulfillment_type = 'shipping' then 'administration' else 'captain' end,
    'code', case when is_open then code end, 'account_name', case when is_open then label end);
end $$;
