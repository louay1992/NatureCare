-- Explicit catalogue prices are independent. Older FX-managed products retain their rate policy.
alter table public.products
 add column manual_prices boolean not null default false,
 add column cost_usd numeric(12,2) check (cost_usd >= 0 and cost_usd < 'Infinity'::numeric),
 add column max_order_qty integer check (max_order_qty between 1 and 10000),
 add column marketer_points integer not null default 0 check (marketer_points >= 0),
 add column supervisor_points integer not null default 0 check (supervisor_points >= 0);
create or replace function public.set_usd_exchange_rate(p_rate numeric) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  updated_count integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_rate is null or not (p_rate > 0 and p_rate < 'Infinity'::numeric) then
    raise exception 'أدخل سعر صرف أكبر من الصفر';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61371, 1);

  insert into public.settings(key, value)
  values ('usd_exchange_rate', p_rate::text), ('currency', 'ل.س')
  on conflict (key) do update set value = excluded.value;

  update public.products set price = round(price_usd * p_rate, 2)
  where not manual_prices and price_usd is not null and price is distinct from round(price_usd * p_rate, 2);
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;
create or replace function public.save_catalog_product(
  p_id uuid, p_name text, p_price numeric, p_cost numeric, p_price_usd numeric
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  rate numeric;
  usd numeric(12,2);
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_price_usd is not null and not (p_price_usd >= 0 and p_price_usd < 'Infinity'::numeric) then
    raise exception 'أدخل سعرًا صالحًا بالدولار';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61371, 1);
  usd := p_price_usd;
  if usd is not null then
    select value::numeric into rate from public.settings where key = 'usd_exchange_rate';
    if rate is null then raise exception 'حدّد سعر صرف الدولار من الإعدادات أولاً'; end if;
    p_price := round(usd * rate, 2);
  end if;
  if p_price is null or not (p_price >= 0 and p_price < 'Infinity'::numeric)
     or p_cost is null or not (p_cost >= 0 and p_cost < 'Infinity'::numeric)
     or coalesce(btrim(p_name), '') = '' then
    raise exception 'بيانات المنتج غير صحيحة';
  end if;

  if p_id is null then
    insert into public.products(name, price, cost, price_usd)
    values (btrim(p_name), p_price, p_cost, usd);
  else
    update public.products set manual_prices = false, name = btrim(p_name), price = p_price, cost = p_cost, price_usd = usd
    where id = p_id;
    if not found then raise exception 'المنتج غير موجود'; end if;
  end if;
end;
$$;

create function public.commerce_save_product(p_id uuid, p_create boolean, p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 product_name text := nullif(btrim(p_data->>'name'),'');
 syp numeric := (p_data->>'price')::numeric;
 usd numeric := nullif(p_data->>'price_usd','')::numeric;
 cost_syp numeric := (p_data->>'cost')::numeric;
 usd_cost numeric := nullif(p_data->>'cost_usd','')::numeric;
 fx boolean := coalesce((p_data->>'fx')::boolean,false);
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_create and (usd is null or usd_cost is null or nullif(p_data->>'max_order_qty','') is null) then
  raise exception 'أدخل السعر والتكلفة بالدولار والحد الأعلى للطلب';
 end if;
 if p_id is null or p_create is null or product_name is null or length(product_name)>240
    or syp is null or cost_syp is null or least(syp,cost_syp,usd,usd_cost)<0
    or greatest(syp,cost_syp,usd,usd_cost)>9999999999.99 then raise exception 'راجع الاسم وأسعار المنتج وتكلفته'; end if;
 perform pg_advisory_xact_lock(61371,1);
 perform pg_advisory_xact_lock(61372,1);
 if fx then
  select round(usd*value::numeric,2) into syp from public.settings where key='usd_exchange_rate';
  if syp is null then raise exception 'يلزم سعر الدولار وسعر الصرف للتسعير الآلي'; end if;
 end if;
 if p_create then
  insert into public.products(id,name,price,cost) values(p_id,product_name,syp,cost_syp)
  on conflict(id) do nothing;
  if not found then return p_id; end if;
 end if;
 update public.products set name=product_name, price=syp, price_usd=usd, cost=cost_syp, cost_usd=usd_cost,
  max_order_qty=nullif(p_data->>'max_order_qty','')::integer, manual_prices=not fx,
  marketer_points=(p_data->>'marketer_points')::integer, supervisor_points=(p_data->>'supervisor_points')::integer
 where id=p_id;
 if not found then raise exception 'المنتج غير موجود'; end if;
 return public.commerce_save('product',p_id,p_data);
end $$;

-- A limit applies to the combined quantity of the same product, including admin edits.
create function naturecare_private.check_order_product_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare cap integer; used_qty bigint;
begin
 if tg_op='UPDATE' and new.order_id=old.order_id and new.product_id=old.product_id and new.qty<=old.qty then return new; end if;
 perform 1 from public.orders where id=new.order_id for update;
 select max_order_qty into cap from public.products where id=new.product_id for share;
 if cap is not null then
  select coalesce(sum(qty),0) into used_qty from public.order_items
   where order_id=new.order_id and product_id=new.product_id and id<>new.id;
  if used_qty+new.qty>cap then raise exception 'الحد الأعلى لهذا المنتج في الطلب الواحد %',cap; end if;
 end if;
 return new;
end $$;
create trigger validate_order_product_limit before insert or update of qty,order_id,product_id on public.order_items
for each row execute function naturecare_private.check_order_product_limit();
create or replace function naturecare_private.quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb)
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
  if q>pr.max_order_qty then raise exception 'الحد الأعلى للمنتج % في الطلب الواحد %',pr.name,pr.max_order_qty; end if;
  b:=round(pr.price*(1+pr.s/100),2); maximum:=trunc(b*pr.marketer_profit_cap/100,2);
  if x>maximum then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج %',pr.name; end if;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',q,'profit',x,'price',b,'unit_price',b+x,
   'admin_price',pr.price,'supervisor_margin',pr.s,'profit_cap',pr.marketer_profit_cap,'cost',pr.cost,'team_id',pr.tid,'supervisor_auth_id',pr.supervisor));
  subtotal:=subtotal+(b+x)*q;
 end loop;
 return jsonb_build_object('items',lines,'items_total',subtotal,'delivery_fee',area.delivery_fee,'total',subtotal+area.delivery_fee,'province_id',p_province,'area_id',p_area);
end $$;
create or replace function public.commerce_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
 select team_id into team from public.marketer_memberships where id=member;
 return jsonb_build_object('schema',1,'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
 'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
 'price',round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2),'profit_cap',p.marketer_profit_cap,
 'max_profit',trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2),
 'media',coalesce((select jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt) order by v.position,v.id) from public.product_media v where v.product_id=p.id),'[]'::jsonb)))
 from public.products p join public.product_categories c on c.id=p.category_id and c.active
 join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
 left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
 where p.active and p.app_published and p.marketer_profit_cap is not null and coalesce(m.margin,t.default_margin) between s.supervisor_min and s.supervisor_max),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',a.delivery_fee) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb));
end $$;

alter table public.order_item_capital
 add column price_usd numeric(12,2), add column cost_usd numeric(12,2),
 add column marketer_points integer not null default 0,
 add column supervisor_points integer not null default 0;

create function naturecare_private.snapshot_catalogue_terms() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select p.price_usd,p.cost_usd,p.marketer_points,p.supervisor_points
 into new.price_usd,new.cost_usd,new.marketer_points,new.supervisor_points
 from public.order_items i join public.products p on p.id=i.product_id where i.id=new.item_id;
 return new;
end $$;
create trigger snapshot_catalogue_terms before insert on public.order_item_capital
for each row execute function naturecare_private.snapshot_catalogue_terms();

create function public.commerce_sales_results() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return (with delivered as (
  select i.product_id, i.qty, coalesce(s.admin_price,least(c.capital,i.unit_price)) revenue, c.cost,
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
revoke all on function public.commerce_sales_results(),public.commerce_save_product(uuid,boolean,jsonb) from public,anon;
grant execute on function public.commerce_sales_results(),public.commerce_save_product(uuid,boolean,jsonb) to authenticated;
revoke all on function naturecare_private.check_order_product_limit(),naturecare_private.snapshot_catalogue_terms() from public,anon,authenticated;

-- Only product presentation assets are public. Uploads require an administrator.
do $$begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('catalogue-media','catalogue-media',true,52428800,
    array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']);
  execute $policy$create policy catalogue_media_admin_insert on storage.objects for insert to authenticated
    with check(bucket_id='catalogue-media' and (select public.is_admin()))$policy$;
 end if;
end $$;
notify pgrst,'reload schema';
