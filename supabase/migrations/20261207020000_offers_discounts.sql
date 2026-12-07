-- Offers engine, first kind: time-limited discounts (docs/offers-variants-plan.ar.md, phase 2).
--
-- The owner's rules:
--  * the administration bears the discount: a discount lowers the administration price of the product (A -> A');
--  * the supervisor margin, the manager and deputy shares and the marketer's profit cap all come from A';
--  * no points and no goals on a product sold with an offer;
--  * offers work in every sales channel: the marketer app (and the administration ordering for a marketer), the
--    administration's direct order, the personal balance order and the captain's private sale;
--  * when several discounts reach one product, the lowest price wins.
--
-- An order line keeps what it was sold with in order_items.offer (id, kind, role, title, the regular and offer
-- administration prices), so later edits of the offer never change a line already sold, and usage is counted from it.
-- The quote marks a line; the line is stamped at insert time (direct, personal, captain) or by fix_line, which every
-- marketer path already calls right after inserting a line.
begin;
set local lock_timeout = '5s';

-- 1) The offers ------------------------------------------------------------------------------------------------------
create table public.product_offers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  kind text not null default 'discount' check (kind in ('discount')),
  scope text not null default 'products' check (scope in ('products', 'category', 'collection', 'all')),
  product_ids uuid[] not null default '{}',
  category_id uuid references public.product_categories(id) on delete restrict,
  collection_id uuid references public.product_collections(id) on delete restrict,
  discount_type text not null check (discount_type in ('percent', 'amount')),
  discount_value numeric(14,2) not null check (discount_value > 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default false,
  max_per_order integer check (max_per_order between 1 and 10000),
  total_limit integer check (total_limit between 1 and 1000000),
  position integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (discount_type <> 'percent' or discount_value <= 90),
  check (scope <> 'products' or cardinality(product_ids) > 0),
  check (scope <> 'category' or category_id is not null),
  check (scope <> 'collection' or collection_id is not null)
);
create index product_offers_live on public.product_offers (starts_at, ends_at) where active;
alter table public.product_offers enable row level security;
revoke all on public.product_offers from public, anon, authenticated;
create policy subscription_required on public.product_offers as restrictive for all to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.product_offers as restrictive for all to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));
create trigger commerce_audit after insert or update or delete on public.product_offers
  for each row execute function naturecare_private.audit_commerce_change();

alter table public.order_items add column offer jsonb check (offer is null or jsonb_typeof(offer) = 'object');
create index order_items_offer on public.order_items ((offer ->> 'id')) where offer is not null;

-- 2) Pricing helpers ---------------------------------------------------------------------------------------------------
create function naturecare_private.offer_status(f public.product_offers) returns text
language sql stable set search_path = '' as $$
  select case when f.ends_at is not null and f.ends_at <= now() then 'ended' when not f.active then 'draft'
    when f.starts_at > now() then 'scheduled' else 'active' end
$$;

create function naturecare_private.offer_price(p_type text, p_value numeric, p_price numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case p_type when 'percent' then round(p_price * (1 - p_value / 100), 2) when 'amount' then p_price - p_value end
$$;

-- Pieces still held by live orders (a cancelled or returned order gives its pieces back; so do returned pieces).
create function naturecare_private.offer_used(p_offer uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.qty - i.wallet_returned_qty), 0)::bigint from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned') and i.id is distinct from p_except
$$;

create function naturecare_private.offer_covers(f public.product_offers, p public.products) returns boolean
language sql stable security definer set search_path = '' as $$
  select f.scope = 'all' or (f.scope = 'products' and p.id = any(f.product_ids)) or (f.scope = 'category' and f.category_id = p.category_id)
    or (f.scope = 'collection' and exists(select 1 from public.product_collection_items c where c.collection_id = f.collection_id and c.product_id = p.id))
$$;

-- The live discount a product sells with now: the lowest price among the offers in their window, switched on and not
-- spent. Carries the administration prices; offer_public() strips them before anything reaches a marketer.
create function naturecare_private.offer_for(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'discount_type', f.discount_type, 'discount_value', f.discount_value, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
    'max_per_order', f.max_per_order, 'remaining', case when f.total_limit is not null then f.total_limit - u.used end,
    'regular_admin_price', p.price, 'admin_price', x.price)
  from public.products p
    join public.product_offers f on f.kind = 'discount' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and naturecare_private.offer_covers(f, p)
    cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, p.price) price) x
    cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
  where p.id = p_product and x.price > 0 and x.price < p.price and (f.total_limit is null or u.used < f.total_limit)
  order by x.price, f.position, f.created_at, f.id limit 1
$$;

create function naturecare_private.offer_public(p_offer jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select p_offer - 'regular_admin_price' - 'admin_price'
$$;

-- What a sold line keeps of its offer.
create function naturecare_private.offer_line(p_offer jsonb, p_role text, p_regular_unit numeric) returns jsonb
language sql immutable strict set search_path = '' as $$
  select (p_offer - 'starts_at' - 'remaining' - 'max_per_order' - 'description')
    || jsonb_build_object('role', p_role, 'regular_unit_price', p_regular_unit)
$$;

-- Lines that count toward points and goals: no offer, or a product only counted in a basket threshold.
create function naturecare_private.offer_counts(p_offer jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_offer is null or jsonb_typeof(p_offer) <> 'object' or coalesce(p_offer ->> 'role', '') = 'basket'
$$;

create function naturecare_private.offer_check_qty(p_offer jsonb, p_qty integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if (p_offer ->> 'max_per_order')::int is not null and p_qty > (p_offer ->> 'max_per_order')::int then
    raise exception 'حد العرض «%» % قطع في الطلب الواحد', p_offer ->> 'title', p_offer ->> 'max_per_order';
  end if;
  if (p_offer ->> 'remaining')::bigint is not null and p_qty > (p_offer ->> 'remaining')::bigint then
    raise exception 'بقي من العرض «%» % قطع فقط', p_offer ->> 'title', p_offer ->> 'remaining';
  end if;
end $$;

-- 3) Lines sold with an offer -----------------------------------------------------------------------------------------
-- The limits hold whatever path inserts or grows the line, one offer at a time.
create function naturecare_private.offer_line_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; used bigint;
begin
  if tg_op = 'UPDATE' and new.offer is not distinct from old.offer and new.qty <= old.qty then return new; end if;
  select * into f from public.product_offers where id = (new.offer ->> 'id')::uuid;
  if f.id is null then return new; end if;
  perform pg_advisory_xact_lock(61379, hashtext(f.id::text));
  if f.max_per_order is not null and new.qty > f.max_per_order then
    raise exception 'حد العرض «%» % قطع في الطلب الواحد', f.title, f.max_per_order;
  end if;
  if f.total_limit is not null then
    used := naturecare_private.offer_used(f.id, new.id);
    if used + new.qty > f.total_limit then
      raise exception 'بقي من العرض «%» % قطع فقط', f.title, greatest(f.total_limit - used, 0);
    end if;
  end if;
  return new;
end $$;
create trigger nc_offer_limits before insert or update of qty, offer on public.order_items
  for each row when (new.offer is not null and new.offer ? 'id') execute function naturecare_private.offer_line_limits();

-- No points on a line sold with an offer. Runs after item_capital has written the line's terms.
create function naturecare_private.offer_line_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.offer_counts(new.offer) then return null; end if;
  update public.order_item_capital set marketer_points = 0, supervisor_points = 0, club_bonus_points = 0, club_campaigns = '[]'
  where item_id = new.id and (marketer_points <> 0 or supervisor_points <> 0 or club_bonus_points <> 0 or club_campaigns <> '[]');
  return null;
end $$;
create trigger nc_offer_terms after insert or update of offer on public.order_items
  for each row when (new.offer is not null) execute function naturecare_private.offer_line_terms();

-- Every marketer path calls fix_line right after inserting a line: it stamps the line's offer first, so the price
-- snapshot below already sees it.
create or replace function naturecare_private.fix_line(p_item uuid, p_member uuid, it jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(it -> 'offer') = 'object' then
    perform set_config('naturecare.offer_stamp', p_item::text, true);
    update public.order_items set offer = it -> 'offer' where id = p_item and offer is null;
    perform set_config('naturecare.offer_stamp', '', true);
  end if;
  insert into public.order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,marketer_profit,profit_cap,cost,team_id,supervisor_auth_id,membership_id)
  values(p_item,it->>'name',(it->>'admin_price')::numeric,(it->>'supervisor_margin')::numeric,(it->>'price')::numeric,(it->>'profit')::numeric,
  (it->>'profit_cap')::numeric,(it->>'cost')::numeric,(it->>'team_id')::uuid,(it->>'supervisor_auth_id')::uuid,p_member);
  update public.order_item_capital set capital=(it->>'price')::numeric,cost=(it->>'cost')::numeric where item_id=p_item;
end $$;

-- 4) Function texts this migration patches (each replacement must hit) ----------------------------------------------
create function naturecare_private.offers_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function); n text;
begin
  if position(p_from in d) = 0 then raise exception 'offers: % does not contain the expected text', p_function; end if;
  n := replace(d, p_from, p_to);
  execute n;
end $$;

-- A historical marketer line stays closed, except for fix_line stamping the offer of a line it has just written.
select naturecare_private.offers_patch('naturecare_private.protect_app_line()'::regprocedure,
$x$ if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;$x$,
$x$ if o.order_source<>'marketer_app' then if tg_op='DELETE' then return old; end if; return new; end if;
 if tg_op='UPDATE' and old.offer is null and coalesce(current_setting('naturecare.offer_stamp',true),'')=old.id::text
 and row(new.id,new.order_id,new.product_id,new.qty,new.unit_price,new.list_price,new.wallet_returned_qty) is not distinct from
     row(old.id,old.order_id,old.product_id,old.qty,old.unit_price,old.list_price,old.wallet_returned_qty) then return new; end if;$x$);

-- 5) The marketer quote (marketer app, administration ordering for a marketer, captain and order edits) -------------
-- A' replaces A; the marketer's price and cap follow it. An item with "offer": false opts out of the offer.
alter function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb) rename to quote_order_before_offers;
create function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare it jsonb; o jsonb; plain jsonb := '[]'; offers jsonb := '{}'; q jsonb; ln jsonb; lines jsonb := '[]'; sub numeric := 0;
  x numeric; a numeric; b numeric; mx numeric;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    return naturecare_private.quote_order_before_offers(p_member, p_province, p_area, p_items);
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    o := null;
    if jsonb_typeof(it) = 'object' and it -> 'offer' is distinct from 'false'::jsonb and it ->> 'product_id' ~* '^[0-9a-f-]{36}$' then
      o := naturecare_private.offer_for((it ->> 'product_id')::uuid);
    end if;
    if o is null then
      plain := plain || jsonb_build_array(case when jsonb_typeof(it) = 'object' then it - 'offer' else it end);
    else
      begin x := (it ->> 'profit')::numeric; exception when others then raise exception 'راجع الكمية ومبلغ الربح'; end;
      if x is null or not (x between 0 and 9999999999.99) or x <> round(x, 2) then raise exception 'راجع الكمية ومبلغ الربح'; end if;
      offers := offers || jsonb_build_object(it ->> 'product_id', o || jsonb_build_object('profit', x));
      plain := plain || jsonb_build_array((it - 'offer') || jsonb_build_object('profit', 0));
    end if;
  end loop;
  q := naturecare_private.quote_order_before_offers(p_member, p_province, p_area, plain);
  if offers = '{}'::jsonb then return q; end if;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    o := offers -> (ln ->> 'product_id');
    if o is not null then
      perform naturecare_private.offer_check_qty(o, (ln ->> 'qty')::int);
      a := (o ->> 'admin_price')::numeric; x := (o ->> 'profit')::numeric;
      b := round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2);
      mx := trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2);
      if x > mx then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج % بسعر العرض (الحد %)', ln ->> 'name', mx; end if;
      ln := ln || jsonb_build_object('profit', x, 'price', b, 'unit_price', b + x, 'admin_price', a,
        'offer', naturecare_private.offer_line(o - 'profit', 'discount', (ln ->> 'price')::numeric + x) || jsonb_build_object('regular_price', (ln ->> 'price')::numeric));
    end if;
    lines := lines || jsonb_build_array(ln);
    sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
  end loop;
  return q || jsonb_build_object('items', lines, 'items_total', sub, 'total', sub + (q ->> 'delivery_fee')::numeric);
end $$;

-- What the marketer (and the administration's marketer quote) sees: never an administration price.
create or replace function naturecare_private.present_quote(q jsonb) returns jsonb language sql immutable set search_path='' as $$
 select clean||jsonb_build_object('revision',md5(clean::text)) from (
  select (q-'items')||jsonb_build_object('items',(select jsonb_agg((i-'admin_price'-'supervisor_margin'-'cost'-'team_id'-'supervisor_auth_id')
    ||case when jsonb_typeof(i->'offer')='object' then jsonb_build_object('offer',naturecare_private.offer_public(i->'offer')) else '{}'::jsonb end)
   from jsonb_array_elements(q->'items') i)) clean
 ) public_quote
$$;

-- 6) The administration's direct order: sold at A' ------------------------------------------------------------------
alter function naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb) rename to quote_direct_order_before_offers;
create function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; ln jsonb; o jsonb; lines jsonb := '[]'; sub numeric := 0; skip text[] := '{}';
begin
  if jsonb_typeof(p_items) = 'array' then
    select coalesce(array_agg(value ->> 'product_id'), '{}') into skip from jsonb_array_elements(p_items)
    where jsonb_typeof(value) = 'object' and value -> 'offer' = 'false'::jsonb;
  end if;
  q := naturecare_private.quote_direct_order_before_offers(p_province, p_area, p_items);
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    o := case when not (ln ->> 'product_id' = any(skip)) then naturecare_private.offer_for((ln ->> 'product_id')::uuid) end;
    if o is not null then
      perform naturecare_private.offer_check_qty(o, (ln ->> 'qty')::int);
      ln := ln || jsonb_build_object('unit_price', (o ->> 'admin_price')::numeric,
        'offer', naturecare_private.offer_line(o, 'discount', (ln ->> 'unit_price')::numeric));
    end if;
    lines := lines || jsonb_build_array(ln);
    sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
  end loop;
  return q || jsonb_build_object('items', lines, 'items_total', sub, 'total', sub + (q ->> 'delivery_fee')::numeric);
end $$;
revoke all on function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_order_before_offers(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.quote_direct_order_before_offers(uuid, uuid, jsonb) from public, anon, authenticated;

-- The administration's order (direct, or for a marketer) keeps the offer on the line it writes.
select naturecare_private.offers_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into line;$x$,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric,it->'offer') returning id into line;$x$);

-- 7) The personal balance order: the buyer's price, and every share, from A' ----------------------------------------
-- Product offers of the personal policy and its order tier leave out the lines sold with an offer.
create or replace function naturecare_private.personal_quote_before_officer_fee(p_team uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor(); t public.sales_teams;
 area public.delivery_areas; pr record; it jsonb; qty numeric; unit numeric; sup numeric; price numeric; ofr jsonb;
 sub numeric:=0; lines jsonb:='[]'; plain jsonb:='[]'; plain_sub numeric:=0; shares jsonb; r record; settings public.commerce_settings;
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
  ofr:=case when it->'offer' is distinct from 'false'::jsonb then naturecare_private.offer_for(pr.id) end;
  if ofr is not null then perform naturecare_private.offer_check_qty(ofr,qty::int); end if;
  price:=coalesce((ofr->>'admin_price')::numeric,pr.price);
  unit:=case when a.role='marketer' then round(price*(1+pr.margin/100),2) else price end;
  sup:=unit-price;
  shares:='[]';
  for r in select * from (values
   (t.supervisor_auth_id,'supervisor',sup),
   (t.manager_id,'manager',round(price*settings.manager_rate/100,2)),
   (t.deputy_id,'deputy',round(price*settings.deputy_rate/100,2))) v(user_id,role,amount)
   where user_id is not null and user_id<>a.user_id and amount>0 loop
   shares:=shares||jsonb_build_array(jsonb_build_object('user_id',r.user_id,'role',r.role,'amount',r.amount));
  end loop;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',qty,'unit_price',unit,'admin_price',price,'cost',pr.cost,'shares',shares)
   ||case when ofr is null then '{}'::jsonb else jsonb_build_object('offer',naturecare_private.offer_line(ofr,'discount',
     case when a.role='marketer' then round(pr.price*(1+pr.margin/100),2) else pr.price end)) end);
  sub:=sub+unit*qty;
  if ofr is null then plain:=plain||jsonb_build_array(lines -> (jsonb_array_length(lines)-1)); plain_sub:=plain_sub+unit*qty; end if;
 end loop;
 if plain_sub>0 then
  res:=naturecare_private.personal_offer_apply(settings.personal_offers,plain,plain_sub,area.delivery_fee);
 else
  res:=jsonb_build_object('discount',0,'delivery_discount',0,'order_offer',null,'applied','[]'::jsonb);
 end if;
 disc:=(res->>'discount')::numeric; ddisc:=(res->>'delivery_discount')::numeric; offer:=nullif(res->'order_offer','null'::jsonb);
 return jsonb_build_object('items',lines,'items_total',sub,'delivery_fee',area.delivery_fee,'discount',disc,'delivery_discount',ddisc,'offer',offer,'offers_applied',res->'applied',
 'total',sub+area.delivery_fee-disc-ddisc,
 'area_id',p_area,'province_id',area.province_id,'team_id',t.id,'buyer_role',a.role,'policy',2);
end $$;

create or replace function naturecare_private.personal_public_quote(q jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object('revision',md5(q::text))||(q-'items')||jsonb_build_object('items',
 (select jsonb_agg((i-'shares'-'admin_price'-'cost')
   ||case when jsonb_typeof(i->'offer')='object' then jsonb_build_object('offer',naturecare_private.offer_public(i->'offer')) else '{}'::jsonb end)
  from jsonb_array_elements(q->'items') i))
$$;

select naturecare_private.offers_patch('public.personal_order_submit(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into iid;$x$,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric,it->'offer') returning id into iid;$x$);

-- 8) The captain: private sale at A' (his cap follows it), and products he adds to a direct order ----------------------
select naturecare_private.offers_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$n text := nullif(btrim(coalesce(p_note,'')),''); province text;$x$,
$x$n text := nullif(btrim(coalesce(p_note,'')),''); province text; ofr jsonb;$x$);
select naturecare_private.offers_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$if pr.id is null then raise exception 'منتج غير متاح للبيع'; end if;$x$,
$x$if pr.id is null then raise exception 'منتج غير متاح للبيع'; end if;
  ofr := naturecare_private.offer_for(pr.id);
  if ofr is not null then perform naturecare_private.offer_check_qty(ofr, it.qty::int); pr.price := (ofr->>'admin_price')::numeric; end if;$x$);
select naturecare_private.offers_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,pr.id,it.qty::int,pr.price+it.profit,pr.price) returning id into line;$x$,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer) values(oid,pr.id,it.qty::int,pr.price+it.profit,pr.price,
   naturecare_private.offer_line(ofr,'discount',(ofr->>'regular_admin_price')::numeric+it.profit)) returning id into line;$x$);

select naturecare_private.offers_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$request uuid; t numeric; kept uuid[] := '{}'; removed record; captain text;$x$,
$x$request uuid; t numeric; kept uuid[] := '{}'; removed record; captain text; ofr jsonb;$x$);
select naturecare_private.offers_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(p_order,it.product_id,it.qty::int,product.price,product.price) returning id into line;$x$,
$x$ofr := naturecare_private.offer_for(it.product_id);
   if ofr is not null then perform naturecare_private.offer_check_qty(ofr, it.qty::int); end if;
   insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer) values(p_order,it.product_id,it.qty::int,
    coalesce((ofr->>'admin_price')::numeric,product.price),coalesce((ofr->>'admin_price')::numeric,product.price),
    naturecare_private.offer_line(ofr,'discount',product.price)) returning id into line;$x$);

-- 9) No goals on a line sold with an offer ------------------------------------------------------------------------------
select naturecare_private.offers_patch('naturecare_private.goal_metric_progress(public.marketer_sales_goals,uuid)'::regprocedure,
$x$where o.status='delivered' and i.qty>i.wallet_returned_qty$x$,
$x$where o.status='delivered' and i.qty>i.wallet_returned_qty and naturecare_private.offer_counts(i.offer)$x$);

select naturecare_private.offers_patch('naturecare_private.challenge_rows(naturecare_private.team_challenges)'::regprocedure,
$x$when 'orders' then 1$x$,
$x$when 'orders' then case when exists(select 1 from public.order_items i where i.order_id = o.id and i.qty > i.wallet_returned_qty
          and naturecare_private.offer_counts(i.offer)) then 1 else 0 end$x$);
select naturecare_private.offers_patch('naturecare_private.challenge_rows(naturecare_private.team_challenges)'::regprocedure,
$x$from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id)$x$,
$x$from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id and naturecare_private.offer_counts(i.offer))$x$);
select naturecare_private.offers_patch('naturecare_private.challenge_rows(naturecare_private.team_challenges)'::regprocedure,
$x$where i.order_id = o.id and i.product_id = c.product_id) >= c.min_qty$x$,
$x$where i.order_id = o.id and i.product_id = c.product_id and naturecare_private.offer_counts(i.offer)) >= c.min_qty$x$);
select naturecare_private.offers_patch('naturecare_private.challenge_rows(naturecare_private.team_challenges)'::regprocedure,
$x$else (select coalesce(sum((i.qty-i.wallet_returned_qty)), 0) from public.order_items i where i.order_id = o.id and i.product_id = c.product_id)$x$,
$x$else (select coalesce(sum((i.qty-i.wallet_returned_qty)), 0) from public.order_items i where i.order_id = o.id and i.product_id = c.product_id
          and naturecare_private.offer_counts(i.offer))$x$);

-- A goal voucher is worth a share of the goods that count toward goals.
create or replace function naturecare_private.goal_voucher_order_base(p_order uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(i.qty*s.marketer_price),0)::numeric(14,2) from public.order_items i
 join public.order_price_snapshots s on s.item_id=i.id where i.order_id=p_order and naturecare_private.offer_counts(i.offer)
$$;

-- 10) Order views name the offer of each line: the marketer sees its title and regular price, never the administration's.
select naturecare_private.offers_patch('public.marketer_order_history(timestamptz,uuid)'::regprocedure,
$x$'points_per_unit',c.marketer_points) order by i.id)$x$,
$x$'points_per_unit',c.marketer_points,'offer',naturecare_private.offer_public(i.offer)) order by i.id)$x$);

alter function public.admin_order_details(uuid) rename to admin_order_details_before_offer_lines;
alter function public.admin_order_details_before_offer_lines(uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_order_details_before_offer_lines(uuid) from public, anon, authenticated, service_role;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.admin_order_details_before_offer_lines(p_order);
begin
  if r is null or jsonb_typeof(r -> 'items') is distinct from 'array' then return r; end if;
  return r || jsonb_build_object('items', coalesce((select jsonb_agg(e || jsonb_build_object('offer', i.offer) order by n)
    from jsonb_array_elements(r -> 'items') with ordinality x(e, n)
      left join public.order_items i on i.id::text = e ->> 'id'), '[]'::jsonb));
end $$;
revoke all on function public.admin_order_details(uuid) from public, anon;
grant execute on function public.admin_order_details(uuid) to authenticated;

drop function naturecare_private.offers_patch(regprocedure, text, text);

-- 11) Catalogues: the struck price, the lower cap, no points --------------------------------------------------------------
create function naturecare_private.team_margin(p_team uuid, p_product uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(m.margin, t.default_margin) from public.sales_teams t
    left join public.team_product_margins m on m.team_id = t.id and m.product_id = p_product where t.id = p_team
$$;

alter function public.commerce_catalog() rename to commerce_catalog_before_offers;
revoke all on function public.commerce_catalog_before_offers() from public, anon, authenticated;
create function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out jsonb := '[]';
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.member_id();
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      b := round((o ->> 'admin_price')::numeric * (1 + naturecare_private.team_margin(team, (p ->> 'id')::uuid) / 100), 2);
      mx := trunc(b * (p ->> 'profit_cap')::numeric / 100, 2);
      p := p || jsonb_build_object('price', b, 'regular_price', p -> 'price', 'max_profit', mx, 'marketer_points', 0,
        'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o));
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $$;

alter function public.personal_order_context(uuid) rename to personal_order_context_before_offers;
revoke all on function public.personal_order_context_before_offers(uuid) from public, anon, authenticated;
create function public.personal_order_context(p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.personal_order_context_before_offers(p_team); p jsonb; o jsonb; price numeric; out jsonb := '[]';
begin
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      price := case when doc ->> 'role' = 'marketer'
        then round((o ->> 'admin_price')::numeric * (1 + naturecare_private.team_margin((doc ->> 'team_id')::uuid, (p ->> 'id')::uuid) / 100), 2)
        else (o ->> 'admin_price')::numeric end;
      p := p || jsonb_build_object('price', price, 'regular_price', p -> 'price', 'offer', naturecare_private.offer_public(o));
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $$;

alter function public.captain_catalog(uuid) rename to captain_catalog_before_offers;
revoke all on function public.captain_catalog_before_offers(uuid) from public, anon, authenticated;
create function public.captain_catalog(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.captain_catalog_before_offers(p_order); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out jsonb := '[]';
begin
  select m.team_id into team from public.orders x join public.marketer_memberships m on m.id = x.membership_id
  where x.id = p_order and x.order_source = 'marketer_app';
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      p := p || jsonb_build_object('admin_price', (o ->> 'admin_price')::numeric, 'regular_admin_price', p -> 'admin_price',
        'offer', naturecare_private.offer_public(o));
      if jsonb_typeof(p -> 'marketer') = 'object' and team is not null then
        b := round((o ->> 'admin_price')::numeric * (1 + naturecare_private.team_margin(team, (p ->> 'id')::uuid) / 100), 2);
        mx := trunc(b * (p ->> 'profit_cap')::numeric / 100, 2);
        p := jsonb_set(p, '{marketer}', (p -> 'marketer') || jsonb_build_object('price', b, 'regular_price', p -> 'marketer' -> 'price',
          'max_profit', mx, 'saved_profit', case when (p -> 'marketer' ->> 'saved_profit')::numeric <= mx then p -> 'marketer' -> 'saved_profit' end));
      end if;
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $$;

-- The console's catalogue shows which products sell with an offer now.
alter function public.admin_catalogue() rename to admin_catalogue_before_offers;
revoke all on function public.admin_catalogue_before_offers() from public, anon, authenticated;
create function public.admin_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.admin_catalogue_before_offers();
begin
  return doc || jsonb_build_object('products', coalesce((select jsonb_agg(p || jsonb_build_object('offer', naturecare_private.offer_for((p ->> 'id')::uuid))
    order by e.ord) from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)), '[]'::jsonb));
end $$;

-- 12) The administration's tools ---------------------------------------------------------------------------------------
create function naturecare_private.offer_usage(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('orders', count(distinct i.order_id), 'units', coalesce(sum(i.qty - i.wallet_returned_qty), 0),
    'discount_total', coalesce(sum(((i.offer ->> 'regular_admin_price')::numeric - (i.offer ->> 'admin_price')::numeric) * (i.qty - i.wallet_returned_qty)), 0))
  from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned')
$$;

create function naturecare_private.offer_json(f public.product_offers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f), 'usage', naturecare_private.offer_usage(f.id),
    'used', exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price) order by p.name, p.id)
      from public.products p where p.id = any(f.product_ids)), '[]'::jsonb))
$$;

-- The products an offer reaches (sellable ones).
create function naturecare_private.offer_scope_products(f public.product_offers) returns setof public.products
language sql stable security definer set search_path = '' as $$
  select p.* from public.products p where p.active and p.archived_at is null and naturecare_private.offer_covers(f, p)
$$;

-- Reads and checks an offer from the console form. p_id keeps the identity of an offer being edited.
create function naturecare_private.offer_parse(p jsonb, p_id uuid default null) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; lowest numeric; per_order numeric; total numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في العرض'; end if;
  begin
    f.id := coalesce(p_id, gen_random_uuid());
    f.title := btrim(coalesce(p ->> 'title', ''));
    f.description := btrim(coalesce(p ->> 'description', ''));
    f.kind := coalesce(nullif(p ->> 'kind', ''), 'discount');
    f.scope := coalesce(nullif(p ->> 'scope', ''), 'products');
    f.product_ids := coalesce((select array_agg(distinct value::uuid) from jsonb_array_elements_text(coalesce(p -> 'product_ids', '[]'::jsonb))), '{}');
    f.category_id := nullif(p ->> 'category_id', '')::uuid;
    f.collection_id := nullif(p ->> 'collection_id', '')::uuid;
    f.discount_type := p ->> 'discount_type';
    f.discount_value := (p ->> 'discount_value')::numeric;
    f.starts_at := coalesce(nullif(p ->> 'starts_at', '')::timestamptz, now());
    f.ends_at := nullif(p ->> 'ends_at', '')::timestamptz;
    f.active := coalesce((p ->> 'active')::boolean, false);
    per_order := nullif(p ->> 'max_per_order', '')::numeric;
    total := nullif(p ->> 'total_limit', '')::numeric;
    f.position := coalesce(nullif(p ->> 'position', '')::integer, 0);
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if length(f.title) not between 1 and 80 then raise exception 'العنوان مطلوب ولا يتجاوز 80 حرفاً'; end if;
  if length(f.description) > 500 then raise exception 'الوصف لا يتجاوز 500 حرف'; end if;
  if f.kind <> 'discount' then raise exception 'نوع العرض غير متاح بعد'; end if;
  if f.scope not in ('products', 'category', 'collection', 'all') then raise exception 'نطاق العرض غير صالح'; end if;
  if f.scope <> 'products' then f.product_ids := '{}'; end if;
  if f.scope <> 'category' then f.category_id := null; end if;
  if f.scope <> 'collection' then f.collection_id := null; end if;
  if f.scope = 'products' and (cardinality(f.product_ids) = 0
    or exists(select 1 from unnest(f.product_ids) x where not exists(select 1 from public.products p where p.id = x and p.archived_at is null))) then
    raise exception 'اختر منتجاً واحداً على الأقل من المنتجات المتاحة';
  end if;
  if cardinality(f.product_ids) > 500 then raise exception 'العرض يصل إلى 500 منتج على الأكثر'; end if;
  if f.scope = 'category' and not exists(select 1 from public.product_categories c where c.id = f.category_id) then raise exception 'اختر صنف العرض'; end if;
  if f.scope = 'collection' and not exists(select 1 from public.product_collections c where c.id = f.collection_id) then raise exception 'اختر مجموعة العرض'; end if;
  if f.discount_type is null or f.discount_type not in ('percent', 'amount') then raise exception 'اختر نوع الخصم: نسبة أو مبلغ'; end if;
  if f.discount_value is null or f.discount_value <> round(f.discount_value, 2) then raise exception 'راجع قيمة الخصم'; end if;
  if f.discount_type = 'percent' and f.discount_value not between 1 and 90 then raise exception 'النسبة بين 1 و90'; end if;
  if f.discount_type = 'amount' then
    select min(price) into lowest from naturecare_private.offer_scope_products(f);
    if lowest is null then raise exception 'لا منتجات متاحة في نطاق العرض'; end if;
    if f.discount_value <= 0 or f.discount_value >= lowest then
      raise exception 'مبلغ الخصم يجب أن يكون أقل من سعر كل منتج في العرض (أقل سعر %)', lowest;
    end if;
  end if;
  if f.ends_at is not null and f.ends_at <= f.starts_at then raise exception 'تاريخ النهاية يجب أن يكون بعد البداية'; end if;
  if per_order is not null and (per_order <> trunc(per_order) or per_order not between 1 and 10000) then raise exception 'الحد لكل طلب بين 1 و10000 قطعة'; end if;
  if total is not null and (total <> trunc(total) or total not between 1 and 1000000) then raise exception 'الحد الكلي للعرض بين 1 و1000000 قطعة'; end if;
  f.max_per_order := per_order; f.total_limit := total;
  return f;
end $$;

create function public.admin_offers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  return jsonb_build_object('offers', coalesce((select jsonb_agg(naturecare_private.offer_json(f)
    order by array_position(array['active', 'scheduled', 'draft', 'ended'], naturecare_private.offer_status(f)), f.position, f.created_at desc, f.id)
    from public.product_offers f), '[]'::jsonb));
end $$;

create function public.admin_save_offer(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; previous public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if p_id is not null then
    select * into previous from public.product_offers where id = p_id for update;
    if previous.id is null then raise exception 'العرض غير موجود'; end if;
  end if;
  f := naturecare_private.offer_parse(p, p_id);
  if previous.id is null then
    insert into public.product_offers(id, title, description, kind, scope, product_ids, category_id, collection_id, discount_type, discount_value,
      starts_at, ends_at, active, max_per_order, total_limit, position, created_by)
    values (f.id, f.title, f.description, f.kind, f.scope, f.product_ids, f.category_id, f.collection_id, f.discount_type, f.discount_value,
      f.starts_at, f.ends_at, f.active, f.max_per_order, f.total_limit, f.position, public.current_business_auth_id())
    returning * into f;
  else
    update public.product_offers set title = f.title, description = f.description, scope = f.scope, product_ids = f.product_ids,
      category_id = f.category_id, collection_id = f.collection_id, discount_type = f.discount_type, discount_value = f.discount_value,
      starts_at = f.starts_at, ends_at = f.ends_at, active = f.active, max_per_order = f.max_per_order, total_limit = f.total_limit,
      position = f.position, updated_at = now()
    where id = p_id returning * into f;
  end if;
  return naturecare_private.offer_json(f);
end $$;

create function public.admin_offer_action(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; copy public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  select * into f from public.product_offers where id = p_id for update;
  if f.id is null then raise exception 'العرض غير موجود'; end if;
  case p_action
  when 'activate' then
    if f.ends_at is not null and f.ends_at <= now() then raise exception 'انتهى موعد العرض؛ عدّل تاريخ النهاية ثم فعّله'; end if;
    update public.product_offers set active = true, updated_at = now() where id = p_id returning * into f;
  when 'pause' then
    update public.product_offers set active = false, updated_at = now() where id = p_id returning * into f;
  when 'end' then
    if f.ends_at is not null and f.ends_at <= now() then return naturecare_private.offer_json(f); end if;
    update public.product_offers set starts_at = least(starts_at, now() - interval '1 second'), ends_at = now(), updated_at = now()
    where id = p_id returning * into f;
  when 'duplicate' then
    insert into public.product_offers(title, description, kind, scope, product_ids, category_id, collection_id, discount_type, discount_value,
      starts_at, ends_at, active, max_per_order, total_limit, position, created_by)
    values (left(f.title, 72) || ' (نسخة)', f.description, f.kind, f.scope, f.product_ids, f.category_id, f.collection_id, f.discount_type,
      f.discount_value, case when f.ends_at is not null and f.ends_at <= now() then now() else f.starts_at end,
      case when f.ends_at is not null and f.ends_at <= now() then now() + (f.ends_at - f.starts_at) else f.ends_at end,
      false, f.max_per_order, f.total_limit, f.position, public.current_business_auth_id())
    returning * into copy;
    return naturecare_private.offer_json(copy);
  when 'delete' then
    if exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text) then
      raise exception 'استُخدم العرض في طلبات؛ أنهِه بدل حذفه ليبقى أثره في الطلبات والتقارير';
    end if;
    delete from public.product_offers where id = p_id;
    return jsonb_build_object('id', p_id, 'deleted', true);
  else
    raise exception 'إجراء غير معروف على العرض';
  end case;
  return naturecare_private.offer_json(f);
end $$;

-- What the offer does to each product before it is saved: the new price, the company's margin over cost, and other
-- live offers that already reach the product (the lowest price wins).
create function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', x.id, 'name', x.name, 'regular_price', x.price, 'price', y.price, 'cost', x.cost,
      'margin', case when x.cost is null then null else y.price - x.cost end,
      'below_cost', x.cost is not null and y.price < x.cost, 'invalid', y.price <= 0,
      'other_offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'status', naturecare_private.offer_status(o),
          'price', naturecare_private.offer_price(o.discount_type, o.discount_value, x.price)) order by o.created_at)
        from public.product_offers o where o.id <> f.id and naturecare_private.offer_status(o) in ('active', 'scheduled')
          and naturecare_private.offer_covers(o, x)), '[]'::jsonb)) order by x.name, x.id)
    from naturecare_private.offer_scope_products(f) x
      cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, x.price) price) y), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.offer_status(public.product_offers), naturecare_private.offer_price(text, numeric, numeric),
  naturecare_private.offer_used(uuid, uuid), naturecare_private.offer_covers(public.product_offers, public.products),
  naturecare_private.offer_for(uuid), naturecare_private.offer_public(jsonb), naturecare_private.offer_line(jsonb, text, numeric),
  naturecare_private.offer_counts(jsonb), naturecare_private.offer_check_qty(jsonb, integer), naturecare_private.offer_line_limits(),
  naturecare_private.offer_line_terms(), naturecare_private.team_margin(uuid, uuid), naturecare_private.offer_usage(uuid),
  naturecare_private.offer_json(public.product_offers), naturecare_private.offer_scope_products(public.product_offers),
  naturecare_private.offer_parse(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.commerce_catalog(), public.personal_order_context(uuid), public.captain_catalog(uuid), public.admin_catalogue(),
  public.admin_offers(), public.admin_save_offer(uuid, jsonb), public.admin_offer_action(uuid, text), public.admin_offer_preview(jsonb)
  from public, anon;
grant execute on function public.commerce_catalog(), public.personal_order_context(uuid), public.captain_catalog(uuid), public.admin_catalogue(),
  public.admin_offers(), public.admin_save_offer(uuid, jsonb), public.admin_offer_action(uuid, text), public.admin_offer_preview(jsonb)
  to authenticated;

-- The console's catalogue section manages offers.
do $section$
begin
  if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
  insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
    ('admin_offers', 'catalogue', false), ('admin_offer_preview', 'catalogue', false),
    ('admin_save_offer', 'catalogue', true), ('admin_offer_action', 'catalogue', true);
end $section$;

notify pgrst, 'reload schema';
commit;
