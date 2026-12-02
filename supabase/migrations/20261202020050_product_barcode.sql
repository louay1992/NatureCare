-- Product barcodes (owner batch, item 7): the captain scans the code printed on a pack to find the product in his
-- stock or add it to a stock invoice. A barcode is optional, belongs to one product only, and is entered in the
-- console's product editor. Arabic-Indic digits and spaces typed by hand are normalised before saving or searching.
begin;
set local lock_timeout='5s';

alter table public.products add column barcode text
  constraint products_barcode_format check (barcode ~ '^[0-9A-Za-z._/+-]{4,64}$');
create unique index products_barcode_unique on public.products(barcode) where barcode is not null;

-- What a person typed or a scanner read, in the stored form: Western digits, no spaces; empty means none.
create function naturecare_private.clean_barcode(p text) returns text
language sql immutable set search_path='' as $$
  select nullif(regexp_replace(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'\s','','g'),'')
$$;
revoke all on function naturecare_private.clean_barcode(text) from public, anon, authenticated;

-- Saving a product (catalogue centre, 20261129250000) now also saves its barcode. Everything else is unchanged.
create or replace function public.commerce_save_product(p_id uuid, p_create boolean, p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 product_name text := nullif(btrim(p_data->>'name'),'');
 syp numeric := (p_data->>'price')::numeric;
 usd numeric := nullif(p_data->>'price_usd','')::numeric;
 cost_syp numeric := (p_data->>'cost')::numeric;
 usd_cost numeric := nullif(p_data->>'cost_usd','')::numeric;
 fx boolean := coalesce((p_data->>'fx')::boolean,false);
 archive boolean := coalesce((p_data->>'archived')::boolean,false);
 tag_list text[]; m jsonb; i integer := 0; seen_card boolean := false; rel text; ids uuid[];
 code text := naturecare_private.clean_barcode(p_data->>'barcode'); taken text;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_create and (usd is null or usd_cost is null or nullif(p_data->>'max_order_qty','') is null) then
  raise exception 'أدخل السعر والتكلفة بالدولار والحد الأعلى للطلب';
 end if;
 if p_id is null or p_create is null or product_name is null or length(product_name)>240
    or syp is null or cost_syp is null or least(syp,cost_syp,usd,usd_cost)<0
    or greatest(syp,cost_syp,usd,usd_cost)>9999999999.99 then raise exception 'راجع الاسم وأسعار المنتج وتكلفته'; end if;
 if archive and coalesce((p_data->>'published')::boolean,false) then raise exception 'المنتج المؤرشف لا يُنشر؛ ألغِ الأرشفة أولاً'; end if;
 if code is not null and code !~ '^[0-9A-Za-z._/+-]{4,64}$' then
  raise exception 'الباركود من 4 إلى 64 رمزاً: أرقام أو حروف لاتينية دون مسافات';
 end if;
 if p_data ? 'tags' then
  if jsonb_typeof(p_data->'tags') <> 'array' then raise exception 'الوسوم غير صالحة'; end if;
  select coalesce(array_agg(distinct t order by t), '{}') into tag_list from (select regexp_replace(btrim(value), '\s+', ' ', 'g') t from jsonb_array_elements_text(p_data->'tags')) x where t <> '';
  if cardinality(tag_list) > 20 or exists (select 1 from unnest(tag_list) t where length(t) > 40) then raise exception 'حتى 20 وسماً، كل وسم حتى 40 حرفاً'; end if;
 end if;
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
 perform public.commerce_save('product',p_id,p_data);
 -- The barcode is optional and belongs to one product only; an empty field clears it.
 if p_data ? 'barcode' then
  select name into taken from public.products where barcode = code and id <> p_id;
  if taken is not null then raise exception 'هذا الباركود مسجّل للمنتج «%»', taken; end if;
  update public.products set barcode = code where id = p_id;
 end if;
 update public.products set
  summary = case when p_data ? 'summary' then btrim(p_data->>'summary') else summary end,
  usage = case when p_data ? 'usage' then btrim(p_data->>'usage') else usage end,
  ingredients = case when p_data ? 'ingredients' then btrim(p_data->>'ingredients') else ingredients end,
  warnings = case when p_data ? 'warnings' then btrim(p_data->>'warnings') else warnings end,
  tags = coalesce(tag_list, tags),
  archived_at = case when not (p_data ? 'archived') then archived_at when archive then coalesce(archived_at, now()) else null end,
  app_published = case when archive then false else app_published end
 where id = p_id;
 -- Media metadata, in the same order commerce_save wrote the rows (positions from 0). One card cover at most.
 for m in select value from jsonb_array_elements(coalesce(p_data->'media','[]'::jsonb)) loop
  update public.product_media set
   role = case when coalesce(m->>'role','') = 'card' and seen_card then '' else coalesce(nullif(m->>'role',''), '') end,
   thumb_url = nullif(m->>'thumb_url',''), width = nullif(m->>'width','')::integer, height = nullif(m->>'height','')::integer,
   bytes = nullif(m->>'bytes','')::bigint, mime = nullif(m->>'mime','')
  where product_id = p_id and position = i;
  if coalesce(m->>'role','') = 'card' then seen_card := true; end if;
  i := i + 1;
 end loop;
 if p_data ? 'collections' then
  if jsonb_typeof(p_data->'collections') <> 'array' then raise exception 'المجموعات غير صالحة'; end if;
  select coalesce(array_agg(value::uuid), '{}') into ids from jsonb_array_elements_text(p_data->'collections');
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.product_collections c where c.id = x)) then raise exception 'مجموعة غير موجودة'; end if;
  delete from public.product_collection_items where product_id = p_id and collection_id <> all(ids);
  insert into public.product_collection_items(collection_id, product_id, position)
  select x, p_id, coalesce((select max(position) + 1 from public.product_collection_items where collection_id = x), 0) from unnest(ids) x
  on conflict do nothing;
 end if;
 foreach rel in array array['complement', 'alternative'] loop
  if p_data ? (rel || 's') then
   if jsonb_typeof(p_data->(rel || 's')) <> 'array' or jsonb_array_length(p_data->(rel || 's')) > 12 then raise exception 'حتى 12 منتجاً مرتبطاً من كل نوع'; end if;
   select coalesce(array_agg(value::uuid order by n), '{}') into ids from jsonb_array_elements_text(p_data->(rel || 's')) with ordinality e(value, n);
   if p_id = any(ids) or exists (select 1 from unnest(ids) x where not exists (select 1 from public.products p where p.id = x)) then raise exception 'منتج مرتبط غير صالح'; end if;
   delete from public.product_relations where product_id = p_id and kind = rel;
   insert into public.product_relations(product_id, related_id, kind, position) select p_id, x, rel, n - 1 from unnest(ids) with ordinality u(x, n);
  end if;
 end loop;
 return p_id;
end $$;

-- The captain's catalogue (invoice gallery, private sale) and stock rows carry the barcode, so a scan or a typed
-- code finds the product, offline too (the stock list is part of the saved snapshot).
create or replace function public.captain_catalog(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); wh uuid; o public.orders; team uuid; member uuid;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select warehouse_id into wh from public.captains where id=me;
 if p_order is not null then
  select * into o from public.orders where id=p_order;
  if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
  if o.order_source='marketer_app' then
   member := o.membership_id; select team_id into team from public.marketer_memberships where id=member;
  end if;
 end if;
 return jsonb_build_object('schema',1,'products',coalesce((select jsonb_agg(x order by x->>'name') from (
  select jsonb_build_object('id',p.id,'name',p.name,'category',c.name,'code',left(p.id::text,8),'barcode',p.barcode,'unit',p.sales_unit,
   'image',coalesce((select coalesce(v.thumb_url,v.url) from public.product_media v where v.product_id=p.id and v.kind='image' order by (v.role='card') desc,v.position,v.id limit 1),c.image_url),
   'admin_price',p.price,'max_order_qty',p.max_order_qty,'profit_cap',p.marketer_profit_cap,
   'available',greatest(0,coalesce((select s.qty from public.stock s where s.warehouse_id=wh and s.product_id=p.id),0)
     -coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=wh and r.product_id=p.id),0)),
   'marketer',case when member is null then null else (select jsonb_build_object('price',round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2),
      'max_profit',trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2),
      'saved_profit',(select sp.amount from naturecare_private.marketer_saved_profits sp where sp.membership_id=member and sp.product_id=p.id
        and sp.amount<=trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2)))
     from public.sales_teams t left join public.team_product_margins m on m.team_id=t.id and m.product_id=p.id where t.id=team) end) x
  from public.products p left join public.product_categories c on c.id=p.category_id
  where p.active and p.archived_at is null and (member is null or (p.app_published and p.marketer_profit_cap is not null))) v),'[]'::jsonb));
end $$;

create or replace function public.captain_stock() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); wh uuid;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select warehouse_id into wh from public.captains where id=me;
 if wh is null then return jsonb_build_object('schema',1,'rows','[]'::jsonb); end if;
 return jsonb_build_object('schema',1,'rows',coalesce((select jsonb_agg(x order by x->>'name') from (
  select jsonb_build_object('product_id',s.product_id,'name',p.name,'category',c.name,'barcode',p.barcode,'on_hand',s.qty,
   'reserved',coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=wh and r.product_id=s.product_id),0),
   'image',coalesce((select coalesce(v.thumb_url,v.url) from public.product_media v where v.product_id=p.id and v.kind='image'
     order by (v.role='card') desc,v.position,v.id limit 1),c.image_url)) x
  from public.stock s join public.products p on p.id=s.product_id left join public.product_categories c on c.id=p.category_id
  where s.warehouse_id=wh) v),'[]'::jsonb));
end $$;

notify pgrst,'reload schema';
commit;
