-- Use only after reverting dependent clients and server deployments. Not a migration.
-- All ten migrations must be present and unchanged. Never cascade. Keep the migration ledger intact.
begin;
set local lock_timeout='3s';
set local search_path=public,pg_catalog;
do $guard$ declare expected record; begin
  for expected in select * from (values
    ('public.admin_captain_request_statuses(uuid[])','15ba6edc8fa9168dab036c81f232371a',true,'s'),
    ('public.admin_marketers_by_phone(text[])','466cb55db44ad0be11d004909453e960',true,'s'),
    ('public.admin_product_history(uuid)','c84874484ddafc0e80b715c4f8925ea5',true,'s'),
    ('public.commerce_team_panels()','76c1f817900cc56e367a3e62f2d98457',true,'s'),
    ('public.admin_ai_compare_orders(text[])','22e17aa2b59259e22b04ba17e78afff5',true,'s'),
    ('public.ads_meta_candidates(uuid, uuid, text[])','3218ec40ba83b1c7c69f17aa80899f5c',true,'s'),
    ('naturecare_private.availability_checks(jsonb, uuid[], uuid)','294b6696f2c4ec783a266558f9772c2c',false,'s'),
    ('naturecare_private.availability_items(jsonb)','efa61af6de949cc1e333e875e7ad77df',false,'i'),
    ('naturecare_private.availability_places(uuid[], uuid[], uuid)','19dfa7aa1aaa86e6ce44a2f3f3ffa364',false,'s'),
    ('naturecare_private.availability_positions(uuid[], uuid[])','ff01990c4a2cf5c8783e525767208bed',false,'s'),
    ('public.marketer_availability_check(uuid, uuid, jsonb)','6e94000e92c88c555c3959bca8823bb2',true,'s'),
    ('public.marketer_availability_provinces(uuid, integer, uuid[])','4c39de7bc97f64254b2bfea2e27733bf',true,'s'),
    ('public.marketer_province_availability(uuid)','05acf82f8f84b709f7f648db96ca88a7',true,'s'),
    ('public.marketer_stock_check(uuid, jsonb)','9307020a7905d85a3f8e932fbeb31d13',true,'s'),
    ('naturecare_private.customer_chat_list(naturecare_private.customer_chat_rooms, text, bigint, bigint, integer)','9133aac5dbde3b50a6c491070f52dc84',true,'v'),
    ('naturecare_private.customer_chat_message_json(naturecare_private.customer_chat_messages, text, jsonb)','331a4305a7c8ec3bda7e69bb8d5dd05c',true,'s'),
    ('naturecare_private.customer_chat_message_with_reply(naturecare_private.customer_chat_messages, text, jsonb, naturecare_private.customer_chat_messages)','7085c60f69a119e116f205628e4a3ccd',false,'s'),
    ('naturecare_private.showcase_changes(seller_stores, seller_showcases, jsonb)','1e2c0df15ff2977da098ba4067bfb4a7',false,'s'),
    ('naturecare_private.showcase_changes_from_stock(seller_stores, seller_showcases, jsonb, jsonb)','3919e7df7c4e048f43695f91fe2eccc5',false,'s'),
    ('naturecare_private.showcase_gift_map(uuid[])','d323ebb0a22583503f88f90e7fdf46d8',false,'s'),
    ('naturecare_private.showcase_numbers_from_batch(seller_stores, seller_showcases, jsonb, jsonb, jsonb)','f3a2f0eee9c995074d6d25fcf17225fb',false,'s'),
    ('naturecare_private.showcase_offer_checks(jsonb, jsonb)','8a883fa38fc0415e25d1416ec5cd5849',false,'s'),
    ('naturecare_private.showcase_offer_results(jsonb, jsonb, jsonb)','c2d421e164566e46b9187d30f9164e00',false,'s'),
    ('public.supervisor_price_impact(uuid, jsonb, text)','c423dfcb130f77b5a67765f770231dfc',true,'v'),
    ('public.supervisor_team_showcases(uuid)','bd1c8a45f3f6e0108d1fea4d0beaf38e',true,'v'),
    ('public.captain_pickup_receipts(uuid[])','b41a416de5f29a49bf517e26a11e1df9',true,'s'),
    ('public.marketer_card_events_batch(jsonb, uuid)','ca235d886dd75751c3efb9fce3b74f68',true,'v'),
    ('naturecare_private.catalogue_band_value(numeric, jsonb, boolean)','445e4c065760ad4732fe8900625a4316',false,'i'),
    ('public.commerce_catalog_before_club()','d951132e8ebd58e58a5907263606345e',true,'s'),
    ('public.commerce_catalog_before_options()','2bb305eb6b36ee423b9ae4f541451572',true,'s'),
    ('public.supervisor_sale_catalog()','c53cd39ccf2650b7d6af0b64f1a5988c',true,'s'),
    ('naturecare_private.plus_matches_receipt(naturecare_private.marketer_reward_claims, naturecare_private.marketer_reward_fulfilment, integer, jsonb)','98f8faba42539dbbd6bb4b4f43f309f3',false,'i'),
    ('public.supervisor_redemption_results(uuid, jsonb)','ccb62c0189e3b6ae4a8a88f09c9099b9',true,'v'),
    ('naturecare_private.combo_parts_parse(jsonb)','76e9cb63ac5c3f7a4219852dfd48831c',true,'s'),
    ('naturecare_private.personal_offer_normalize(jsonb)','483d4e487669acf7f8d167080f561e2e',false,'s'),
    ('naturecare_private.plus_validate_draw(jsonb)','7a8c0e53085018f6e006a56c98d64434',false,'s'),
    ('naturecare_private.showcase_hidden_offers(jsonb)','8dea5e16c807daf2be563e2b1b4e61eb',true,'s'),
    ('public.customer_address_book(uuid, integer, jsonb)','79d61cd16cf2b9f2ea1393fd11e4a06b',true,'v')
  ) src(signature,digest,definer,vol) loop
    if not exists (select from pg_proc p where p.oid=to_regprocedure(expected.signature)
       and md5(p.prosrc)=expected.digest and p.prosecdef=expected.definer and p.provolatile::text=expected.vol)
      then raise exception 'Changed or missing function %',expected.signature; end if;
  end loop; end $guard$;
CREATE OR REPLACE FUNCTION public.customer_address_book(p_user uuid, p_revision integer DEFAULT NULL::integer, p_entries jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := naturecare_private.customer_required();
  book naturecare_private.customer_address_books;
  x jsonb; province text; area text; ids uuid[] := '{}'; result jsonb := '[]'; uid uuid;
begin
  if auth.uid() is distinct from p_user or p_user is null then raise exception 'CUSTOMER_CHANGED' using errcode = '42501'; end if;
  if p_entries is null then
    select * into book from naturecare_private.customer_address_books where customer_id = me;
  else
    insert into naturecare_private.customer_address_books(customer_id) values (me) on conflict do nothing;
    select * into book from naturecare_private.customer_address_books where customer_id = me for update;
    if p_revision is distinct from book.revision then raise exception 'ADDRESS_REVISION' using errcode = 'P0001'; end if;
    if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 30 or octet_length(p_entries::text)>90000 then
      raise exception 'ADDRESS_LIMIT' using errcode = '22023';
    end if;
    -- The first entry is always the one default. Do not trap a person with a retired area: they can keep or delete it.
    for x in select value from jsonb_array_elements(p_entries) loop
      uid := (x->>'id')::uuid;
      if uid is null or uid = any(ids) then raise exception 'ADDRESS_ID' using errcode = '22023'; end if;
      ids := array_append(ids, uid);
      if book.entries @> jsonb_build_array(x) and exists(select from jsonb_array_elements(book.entries) e where e=x) then
        result := result || jsonb_build_array(x); continue;
      end if;
      if coalesce(x->>'kind','') not in ('home','work','other')
        or coalesce(length(btrim(x->>'label')),0) not between 1 and 40
        or coalesce(length(btrim(x->>'detail')),0) not between 3 and 300
        or length(x->>'building') > 40 or length(x->>'floor') > 24 or length(x->>'apartment') > 24 then
        raise exception 'INVALID_ADDRESS' using errcode = '22023';
      end if;
      select p.name, a.name into province, area from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id
        where a.id=(x->>'area')::uuid and p.id=(x->>'province')::uuid and p.active and a.active;
      if area is null then raise exception 'INVALID_AREA' using errcode = '22023'; end if;
      perform naturecare_private.customer_area_check((x->>'area')::uuid);
      result := result || jsonb_build_array(jsonb_build_object('id',uid,'kind',x->>'kind','label',btrim(x->>'label'),
        'detail',btrim(x->>'detail'),'province',(x->>'province')::uuid,'area',(x->>'area')::uuid,'provinceName',province,'areaName',area,
        'building',coalesce(btrim(x->>'building'),''),'floor',coalesce(btrim(x->>'floor'),''),'apartment',coalesce(btrim(x->>'apartment'),'')));
    end loop;
    update naturecare_private.customer_address_books set entries=result,revision=revision+1 where customer_id=me returning * into book;
  end if;
  return jsonb_build_object('revision',coalesce(book.revision,0),'entries',coalesce(book.entries,'[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_hidden_offers(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare out jsonb := '[]'; v jsonb; f public.product_offers;
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' or pg_catalog.jsonb_array_length(p) > 100 then
    raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
  end if;
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    if pg_catalog.jsonb_typeof(v) <> 'string' or v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
    end if;
    select * into f from public.product_offers where id = (v #>> '{}')::uuid;
    if f.id is null then raise exception 'عرض NatureCare غير موجود'; end if;
    if not f.everywhere and not out @> pg_catalog.jsonb_build_array(v) then out := out || pg_catalog.jsonb_build_array(v); end if;
  end loop;
  return out;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.plus_validate_draw(cfg jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare pr jsonb; slots integer:=0; row_count integer:=0; amt numeric; units integer; cost numeric;
begin
  if jsonb_typeof(cfg) is distinct from 'object' or length(cfg::text)>150000
     or coalesce(length(btrim(cfg->>'name')),0) not between 1 and 120
     or coalesce(cfg->>'rule','') not in ('order','sum')
     or coalesce(cfg->>'repeat','none') not in ('none','weekly','monthly')
     or coalesce((cfg->>'min')::numeric,0) not between 1 and 9999999999.99
     or round((cfg->>'min')::numeric,2)<>(cfg->>'min')::numeric
     or jsonb_typeof(cfg->'prizes') is distinct from 'array'
     or jsonb_array_length(cfg->'prizes') not between 1 and 50
     or not coalesce((cfg->>'start')::timestamptz<(cfg->>'end')::timestamptz
       and (cfg->>'end')::timestamptz<=(cfg->>'close')::timestamptz
       and (cfg->>'close')::timestamptz<=(cfg->>'draw')::timestamptz
       and (cfg->>'draw')::timestamptz<=(cfg->>'show')::timestamptz,false)
  then raise exception 'راجعي اسم القرعة ومواعيدها وشرط تأهّل المبيعات والجوائز'; end if;
  if coalesce((cfg->>'double')::boolean,false) and (not exists(select from public.products
      where id=(cfg->>'doubleProduct')::uuid and active and archived_at is null)
      or not coalesce((cfg->>'doubleStart')::timestamptz >= (cfg->>'start')::timestamptz
        and (cfg->>'doubleStart')::timestamptz < (cfg->>'doubleEnd')::timestamptz
        and (cfg->>'doubleEnd')::timestamptz <= (cfg->>'end')::timestamptz,false))
    then raise exception 'راجعي المنتج وفترة مضاعفة الفرص'; end if;
  perform (cfg->>'reminder')::boolean;
  for pr in select value from jsonb_array_elements(cfg->'prizes') loop
    row_count:=row_count+1;
    units:=(pr->>'count')::integer;
    amt:=coalesce(nullif(pr->>'amount','')::numeric,0);
    cost:=coalesce(nullif(pr->>'cost','')::numeric,0);
    if coalesce(length(btrim(pr->>'name')),0) not between 1 and 120
       or coalesce(pr->>'type','') not in ('cash','points','gift','voucher','product')
       or units is null or units not between 1 and 500
       or (coalesce((pr->>'grand')::boolean,false) and (units<>1 or row_count<>1))
       or (coalesce(pr->>'image','')<>'' and (length(pr->>'image')>2048 or pr->>'image' !~ '^https://[^[:space:]<>"]+$'))
       or cost not between 0 and 9999999999.99 or round(cost,2)<>cost
       or (pr->>'type' in ('cash','voucher','points') and (amt not between 0.01 and 9999999999.99 or round(amt,2)<>amt))
       or (pr->>'type'='points' and (amt<>trunc(amt) or amt>1000000))
       or (pr->>'type'='product' and not exists(select from public.products
            where id=(pr->>'productId')::uuid and active and archived_at is null))
    then raise exception 'راجعي نوع الجائزة واسمها وقيمتها والعدد'; end if;
    slots:=slots+units;
  end loop;
  if slots>500 then raise exception 'الحد الأقصى 500 جائزة في الدورة'; end if;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.personal_offer_normalize(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.combo_parts_parse(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k jsonb; out jsonb := '[]'; pid uuid; q numeric;
begin
  if jsonb_typeof(p) is distinct from 'array' then raise exception 'الباقة من منتجين على الأقل: أضف منتجاتها وكمياتها'; end if;
  for k in select value from jsonb_array_elements(p) loop
    begin
      pid := (k ->> 'product_id')::uuid; q := coalesce(nullif(k ->> 'qty', '')::numeric, 1);
    exception when others then raise exception 'قيمة غير صالحة في العرض';
    end;
    if pid is null or not exists(select 1 from public.products g where g.id = pid and g.active and g.archived_at is null) then
      raise exception 'اختر منتجات الباقة من المنتجات المتاحة';
    end if;
    if q <> trunc(q) or q not between 1 and 100 then raise exception 'كمية كل منتج في الباقة من 1 إلى 100'; end if;
    if exists(select 1 from jsonb_array_elements(out) e where e ->> 'product_id' = pid::text) then raise exception 'كل منتج يرد في الباقة مرة واحدة: اجمع كميته'; end if;
    out := out || jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', q::int));
  end loop;
  if jsonb_array_length(out) < 2 then raise exception 'الباقة من منتجين على الأقل: أضف منتجاً آخر'; end if;
  if jsonb_array_length(out) > 12 then raise exception 'الباقة 12 منتجاً على الأكثر'; end if;
  return out;
end $function$;
CREATE OR REPLACE FUNCTION public.supervisor_sale_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return jsonb_build_object('schema', 1, 'team_id', t.id, 'team', t.name,
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'category_id', p.category_id,
        'unit', p.sales_unit, 'max_order_qty', p.max_order_qty, 'price', p.price, 'profit_cap', naturecare_private.customer_band_rate(p.price),
        'max_profit', naturecare_private.marketer_ceiling(p.price,p.marketer_profit_cap,p.id),
        'thumb', (select coalesce(v.gallery_cover->>'url', v.thumb_url, v.url) from public.product_media v where v.product_id = p.id
          order by (v.gallery_cover is not null) desc, (v.role = 'card') desc, v.position, v.id limit 1)) order by p.name)
      from public.products p join public.product_categories c on c.id = p.category_id and c.active
      where p.active and p.app_published and p.archived_at is null), '[]'::jsonb),
    'provinces', coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'province_id', a.province_id,
        'delivery_fee', a.delivery_fee) order by a.name)
      from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id and p.active where a.active), '[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION public.commerce_catalog_before_options()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; ids uuid[] := naturecare_private.catalogue_subset_ids();
  r jsonb; dropped uuid[];
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.catalogue_member();
  r := doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('customer', ids, array['discount']) o
    ), e as (
      select e.p, e.ord, m.discount o
      from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid
    ), priced as (
      -- team_margin(team, product) inline: the product's price is the offer's regular_admin_price (offer_map reads it
      -- from the same row), so the product is not read once more for each card (re-measure of 21 Dec, doc §21.7).
      select e.*, case when e.o is not null then case when team is null then (e.o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((e.o ->> 'admin_price')::numeric,
          naturecare_private.catalogue_team_margin(team, (e.p ->> 'id')::uuid, (e.o ->> 'regular_admin_price')::numeric)) end end b
      from e
    )
    select jsonb_agg(case when o is null then p else p || jsonb_build_object('price', b, 'regular_price', p -> 'price',
        'max_profit', naturecare_private.marketer_ceiling(b, (p ->> 'profit_cap')::numeric, (p ->> 'id')::uuid),
        'marketer_points', 0, 'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o)) end order by ord)
    from priced where o is null or b is not null), '[]'::jsonb));
  if doc ? '_vis' then
    dropped := array(select d from naturecare_private.seller_dropped(team,
      array(select (y ->> 'id')::uuid from jsonb_array_elements(doc -> '_vis') y)) d);
    r := r || jsonb_build_object('_vis', coalesce((select jsonb_agg(v.x order by v.k)
      from jsonb_array_elements(doc -> '_vis') with ordinality v(x, k) where not ((v.x ->> 'id')::uuid = any(dropped))), '[]'::jsonb));
  end if;
  return r;
end $function$;
CREATE OR REPLACE FUNCTION public.commerce_catalog_before_club()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid:=naturecare_private.catalogue_member(); team uuid;
  top boolean := naturecare_private.catalogue_top(); own uuid[] := naturecare_private.catalogue_subset_ids(); cand uuid[];
begin
 if member is null then
   perform naturecare_private.catalogue_sale_team_id();
 else
   select team_id into strict team from public.marketer_memberships where id=member;
 end if;
 if own is null then
 return (with visible as materialized (
   select p.*, case when member is null then p.price else naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin)) end team_price
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   left join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.active and p.app_published and p.archived_at is null
     and (member is null or naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max))),
 links as (
   select r.product_id,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='complement') complements,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='alternative') alternatives
   from public.product_relations r join visible q on q.id=r.related_id
   group by r.product_id
 ), photos as (
   select v.product_id,jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt,'role',v.role,'thumb',v.thumb_url,'gallery',case when v.gallery_cover is not null then coalesce(v.gallery_cover->>'url',v.thumb_url,v.url) end,'width',v.width,'height',v.height)
     order by (v.role='card') desc,v.position,v.id) media
   from public.product_media v join visible q on q.id=v.product_id group by v.product_id
 ), contents as (
   select i.collection_id,jsonb_agg(i.product_id order by i.position) ids
   from public.product_collection_items i join visible q on q.id=i.product_id group by i.collection_id
 )
 select jsonb_build_object('schema',1,'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
   'summary',p.summary,'usage',p.usage,'ingredients',p.ingredients,'warnings',p.warnings,'tags',to_jsonb(p.tags),
   'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
   'price',p.team_price,'profit_cap',naturecare_private.customer_band_rate(p.team_price),'max_profit',naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id),
   'media',coalesce(v.media,'[]'::jsonb),
   'complements',coalesce(l.complements,'[]'::jsonb),
   'alternatives',coalesce(l.alternatives,'[]'::jsonb))
   order by p.name,p.id) from visible p left join photos v on v.product_id=p.id
     left join links l on l.product_id=p.id),'[]'::jsonb),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'kind',c.kind,'cover',c.cover_url,'ends_at',c.ends_at,
   'product_ids',items.ids) order by c.position,c.name)
   from public.product_collections c join contents items on items.collection_id=c.id
   where naturecare_private.collection_status(c)='active'),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',naturecare_private.area_customer_fee(a)) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)));
 end if;

 -- Subset: the asked SKUs, plus every SKU of the families their relations point at, plus (with the top-level keys) every
 -- SKU of the families of collection items, each read by primary key or the family index.
 select coalesce(pg_catalog.array_agg(distinct x.id), '{}'::uuid[]) into cand from (
   select o.id from pg_catalog.unnest(own) o(id)
   union all
   select q.id from (
     select coalesce(t.family_id, t.id) fam from public.product_relations r join public.products t on t.id = r.related_id
     where r.product_id = any(own)
     union
     select coalesce(t.family_id, t.id) from public.product_collection_items i join public.products t on t.id = i.product_id
     where top) f
   cross join lateral (
     select p.id from public.products p where p.id = f.fam and p.family_id is null
     union all
     select p.id from public.products p where p.family_id = f.fam and p.family_id is not null) q) x;

 return (with visible as materialized (
   select p.*, case when member is null then p.price else naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin)) end team_price,
     p.id = any(own) mine
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   left join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.id = any(cand) and p.active and p.app_published and p.archived_at is null
     and (member is null or naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max))),
 links as (
   select r.product_id,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='complement') complements,
     jsonb_agg(r.related_id order by r.position) filter(where r.kind='alternative') alternatives
   from public.product_relations r join visible q on q.id=r.related_id
   where r.product_id = any(own)
   group by r.product_id
 ), photos as (
   select v.product_id,jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt,'role',v.role,'thumb',v.thumb_url,'gallery',case when v.gallery_cover is not null then coalesce(v.gallery_cover->>'url',v.thumb_url,v.url) end,'width',v.width,'height',v.height)
     order by (v.role='card') desc,v.position,v.id) media
   from public.product_media v join visible q on q.id=v.product_id and q.mine group by v.product_id
 ), contents as (
   select i.collection_id,jsonb_agg(i.product_id order by i.position) ids
   from public.product_collection_items i join visible q on q.id=i.product_id group by i.collection_id
 )
 select jsonb_build_object('schema',1,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
   'summary',p.summary,'usage',p.usage,'ingredients',p.ingredients,'warnings',p.warnings,'tags',to_jsonb(p.tags),
   'max_order_qty',p.max_order_qty,'marketer_points',p.marketer_points,
   'price',p.team_price,'profit_cap',naturecare_private.customer_band_rate(p.team_price),'max_profit',naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id),
   'media',coalesce(v.media,'[]'::jsonb),
   'complements',coalesce(l.complements,'[]'::jsonb),
   'alternatives',coalesce(l.alternatives,'[]'::jsonb))
   order by p.name,p.id) from visible p left join photos v on v.product_id=p.id
     left join links l on l.product_id=p.id where p.mine),'[]'::jsonb),
 -- The other families' visible SKUs, for the card map only; with_options removes the key.
 '_vis',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'fam',coalesce(p.family_id,p.id),'option_value',p.option_value,
   'option_position',p.option_position,'ordkey',p.k)) from (select q.*, row_number() over (partition by coalesce(q.family_id,q.id) order by q.name,q.id) k
   from visible q where not q.mine) p),'[]'::jsonb))
 || case when top then jsonb_build_object('categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'collections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'kind',c.kind,'cover',c.cover_url,'ends_at',c.ends_at,
   'product_ids',items.ids) order by c.position,c.name)
   from public.product_collections c join contents items on items.collection_id=c.id
   where naturecare_private.collection_status(c)='active'),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',naturecare_private.area_customer_fee(a)) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)) else '{}'::jsonb end);
end $function$;
CREATE OR REPLACE FUNCTION public.supervisor_team_showcases(p_team uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.sales_teams := naturecare_private.my_team(p_team); first uuid; catalog jsonb; rows jsonb := '[]';
  m record; s public.seller_stores; sc public.seller_showcases; numbers jsonb;
begin
  select id into first from public.marketer_memberships where team_id = t.id and status = 'approved' order by id limit 1;
  if first is not null then
    perform naturecare_private.team_view_begin(first);
    catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
  end if;
  for m in select mm.id, mm.name, mm.status, mm.auth_user_id from public.marketer_memberships mm
    where mm.team_id = t.id and mm.status in ('approved', 'suspended') order by mm.name, mm.id loop
    s := null; sc := null; numbers := null;
    select * into s from public.seller_stores where seller_auth_id = m.auth_user_id;
    if s.id is not null then
      select * into sc from public.seller_showcases where store_id = s.id;
      if m.status = 'approved' and catalog is not null and sc.store_id is not null then
        numbers := naturecare_private.team_showcase_numbers(s, sc, catalog, m.id);
      end if;
    end if;
    rows := rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', m.id, 'name', m.name, 'status', m.status,
      'store', naturecare_private.team_store(s), 'updated_at', sc.updated_at,
      'counts', numbers -> 'counts', 'changes', (numbers ->> 'changes')::integer,
      'customers', case when s.id is null then 0 else
        (select count(*) from public.customer_links l where l.store_id = s.id and l.ended_at is null) end));
  end loop;
  return pg_catalog.jsonb_build_object('team', pg_catalog.jsonb_build_object('id', t.id, 'name', t.name), 'members', rows);
end $function$;
CREATE OR REPLACE FUNCTION public.supervisor_price_impact(p_team uuid, p_plan jsonb, p_revision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  review jsonb := public.supervisor_price_plan(p_team, p_plan, p_revision);
  warn numeric := coalesce((select s.customer_rise_warn from public.commerce_settings s where s.id), 10);
  viewer uuid; before_catalog jsonb; after_catalog jsonb; pairs jsonb := '[]'; m record;
  live jsonb; hidden jsonb; published jsonb; draft jsonb;
  empty jsonb := '{"products":[],"summary":{"products":0,"members":0,"rising":0,"withdrawn":0,"withdrawn_members":0,"partial":0}}';
begin
  select id into viewer from public.marketer_memberships where team_id = p_team and status = 'approved' order by id limit 1;
  if viewer is null or not exists (select 1 from pg_catalog.jsonb_array_elements(review -> 'rows') r
      where not (r ->> 'protected')::boolean and (r ->> 'before') is distinct from (r ->> 'after')) then
    return pg_catalog.jsonb_build_object('warn', warn, 'draft', empty) || empty;
  end if;

  perform naturecare_private.team_view_begin(viewer);
  before_catalog := naturecare_private.storefront_catalog();
  perform naturecare_private.team_view_end();
  begin
    perform public.supervisor_price_apply(p_team, p_plan, review ->> 'revision');
    perform naturecare_private.team_view_begin(viewer);
    after_catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
    raise sqlstate 'NCDRY';
  exception when sqlstate 'NCDRY' then null;
  end;

  for m in select mm.id, st.status, st.published_revision, sc.prices, sc.draft, sc.published
    from public.marketer_memberships mm
    join public.seller_stores st on st.seller_auth_id = mm.auth_user_id
    join public.seller_showcases sc on sc.store_id = st.id
    where mm.team_id = p_team and mm.status = 'approved' and st.status in ('draft', 'active') loop
    live := m.published -> 'hidden';
    if m.status = 'active' and m.published_revision > 0 then
      pairs := pairs || naturecare_private.showcase_impact_pairs('published', m.id,
        naturecare_private.showcase_lines(before_catalog, '{}', m.prices, live, live, true),
        naturecare_private.showcase_lines(after_catalog, '{}', m.prices, live, live, true));
    end if;
    hidden := m.draft -> 'hidden';
    pairs := pairs || naturecare_private.showcase_impact_pairs('draft', m.id,
      naturecare_private.showcase_lines(before_catalog, naturecare_private.member_profits(m.id), m.prices, hidden, live,
        m.published_revision > 0),
      naturecare_private.showcase_lines(after_catalog, naturecare_private.member_profits(m.id), m.prices, hidden, live,
        m.published_revision > 0));
  end loop;

  published := naturecare_private.showcase_impact_report(pairs, 'published', review -> 'rows', warn);
  draft := naturecare_private.showcase_impact_report(pairs, 'draft', review -> 'rows', warn);
  return pg_catalog.jsonb_build_object('warn', warn, 'draft', draft) || published;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare out jsonb := '[]'; o jsonb; l jsonb; g jsonb; sku jsonb; price numeric; profit numeric; cut numeric; row_out jsonb;
  status text; reason text; buy integer; free_cost numeric;
begin
  for o in select value from pg_catalog.jsonb_array_elements(coalesce(p_offers, '[]')) loop
    l := null; g := null;
    select e into l from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'product_id';
    price := (l ->> 'customer_price')::numeric;
    profit := (l ->> 'profit')::numeric;
    row_out := pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind', 'product_id', o -> 'product_id',
      'customer_price', price, 'profit', profit);
    status := null; reason := null;
    if o ->> 'kind' = 'discount' then
      cut := naturecare_private.showcase_cut(o, price);
      row_out := row_out || pg_catalog.jsonb_build_object('offer_price', price - cut, 'profit_after', profit - cut);
      -- Deeper than her profit on any option she sells: that option would sell below her own price.
      for sku in select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(coalesce(l -> 'skus', '[]')) > 0
          then l -> 'skus' else pg_catalog.jsonb_build_array(l) end) loop
        if (sku ->> 'customer_price') is not null
          and naturecare_private.showcase_cut(o, (sku ->> 'customer_price')::numeric) > (sku ->> 'profit')::numeric then
          status := 'too_deep';
        end if;
      end loop;
    else
      -- A free piece earns her nothing and costs her its company price out of her profit in the same order (ق16, ق20).
      buy := (o ->> 'buy_qty')::integer;
      -- 1+1 gives the same product; a gift gives another one, at its company price after NatureCare's own offer.
      if o ->> 'kind' = 'gift' then
        select e into g from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'gift_product_id';
      end if;
      free_cost := case when o ->> 'kind' = 'gift' then (g ->> 'price')::numeric else (l ->> 'price')::numeric end;
      row_out := row_out || pg_catalog.jsonb_build_object('pieces', buy + 1, 'offer_price', price * buy, 'free_cost', free_cost,
        'profit_after', profit * buy - free_cost);
      if o ->> 'kind' = 'gift' then
        -- Her store names and shows the gift, so its customers must see it there; and there must be a piece to give.
        if coalesce(g ->> 'status', '') not in ('ready', 'partial') then reason := 'gift_not_visible'; end if;
        if not naturecare_private.showcase_gift_in_stock((o ->> 'gift_product_id')::uuid) then reason := 'gift_out'; end if;
      end if;
      -- Never below her profit on the paid pieces, a gift or a free piece of the same product.
      if profit * buy - free_cost < 0 then
        status := case when o ->> 'kind' = 'gift' then 'gift_over_profit' else 'free_over_profit' end; reason := null;
      end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; reason := null; end if;
    -- What she decided comes before what the numbers say; an end that passed comes before a pause.
    if o -> 'paused' = 'true'::jsonb then reason := 'paused'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; reason := null; end if;
    if o -> 'draft' = 'true'::jsonb then reason := 'draft'; end if;
    -- `reason` is newer than the installed apps, which read any status they do not know as «ready»: with a reason, `status`
    -- says what they understand, that her customers do not see the offer.
    out := out || pg_catalog.jsonb_build_array(row_out || case when reason is null
      then pg_catalog.jsonb_build_object('status', coalesce(status, 'ok'))
      else pg_catalog.jsonb_build_object('status', 'not_visible', 'reason', reason) end);
  end loop;
  return out;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.showcase_changes(s seller_stores, sc seller_showcases, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare idn jsonb := sc.draft -> 'identity'; fields jsonb := '[]'; f text; published jsonb; prices jsonb; withdrawn jsonb;
  unpublished integer; arrangement boolean; pending boolean; n integer; checks jsonb; blocked jsonb;
  live jsonb := pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
    'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path);
begin
  foreach f in array array['display_name', 'bio', 'welcome', 'cover', 'reply_hours', 'photo', 'cover_photo'] loop
    if coalesce(idn -> f, 'null'::jsonb) is distinct from coalesce(live -> f, 'null'::jsonb) then
      fields := fields || pg_catalog.to_jsonb(f);
    end if;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'price', l -> 'customer_price')), '[]')
    into published
  from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('ready', 'partial') and not (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'from', l -> 'live_price', 'to', l -> 'customer_price')), '[]')
    into prices from pg_catalog.jsonb_array_elements(p_lines) l
  where l ->> 'status' in ('ready', 'partial') and (l ->> 'live')::boolean and l -> 'live_price' is distinct from l -> 'customer_price';
  select coalesce(pg_catalog.jsonb_agg(l -> 'id'), '[]') into withdrawn from pg_catalog.jsonb_array_elements(p_lines) l
  where (l ->> 'live')::boolean and l ->> 'status' not in ('ready', 'partial');
  select count(*) into unpublished from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('no_profit', 'over_ceiling');
  checks := naturecare_private.showcase_offer_checks(sc.draft -> 'offers', p_lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'status', c -> 'status')), '[]') into blocked
  from pg_catalog.jsonb_array_elements(checks) c where c ->> 'status' not in ('ok', 'needs_order_profit') and coalesce(c ->> 'reason', '') not in ('paused', 'draft');
  arrangement := naturecare_private.showcase_publishable(sc.draft, checks, sc.published) is distinct from sc.published;
  pending := naturecare_private.showcase_consented_prices(p_lines, sc.prices) is distinct from sc.prices;
  n := pg_catalog.jsonb_array_length(fields) + pg_catalog.jsonb_array_length(published) + pg_catalog.jsonb_array_length(prices)
    + pg_catalog.jsonb_array_length(withdrawn) + case when arrangement then 1 else 0 end;
  if n = 0 and pending then n := 1; end if;
  return pg_catalog.jsonb_build_object('identity', fields, 'published', published, 'prices', prices, 'withdrawn', withdrawn,
    'arrangement', arrangement, 'unpublished', unpublished, 'offers_blocked', blocked, 'count', n);
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.customer_chat_message_json(p_m naturecare_private.customer_chat_messages, p_side text, p_products jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r naturecare_private.customer_chat_messages; card jsonb; now_state jsonb; reply jsonb;
begin
  if p_m.reply_to is not null then
    select * into r from naturecare_private.customer_chat_messages where id = p_m.reply_to and room_id = p_m.room_id;
    if r.id is not null then
      reply := pg_catalog.jsonb_build_object('id', r.id, 'mine', r.sender = p_side, 'body', pg_catalog.left(r.body, 120),
        'product', r.product ->> 'name');
    end if;
  end if;
  if p_m.product is not null then
    card := naturecare_private.customer_chat_card(p_products, p_m.product ->> 'product_id', p_m.product ->> 'option_id');
    now_state := case when card is null or card ? 'option_missing' then '{"state":"hidden","price":null}'::jsonb
      else pg_catalog.jsonb_build_object('state', case when (card ->> 'available')::boolean then 'available' else 'sold_out' end,
        'price', card -> 'price') end;
  end if;
  return pg_catalog.jsonb_build_object('id', p_m.id, 'seq', p_m.seq, 'mine', p_m.sender = p_side, 'at', p_m.created_at,
      'body', p_m.body, 'reply', reply,
      'product', case when p_m.product is null then null else p_m.product || pg_catalog.jsonb_build_object('now', now_state) end)
    || case when p_m.sender = p_side then pg_catalog.jsonb_build_object('key', p_m.key) else '{}'::jsonb end;
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.customer_chat_list(p_room naturecare_private.customer_chat_rooms, p_side text, p_after bigint, p_before bigint, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  n integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  top bigint := p_room.seq; delta boolean := false; rows naturecare_private.customer_chat_messages[]; products jsonb;
  out jsonb := '[]'::jsonb; m naturecare_private.customer_chat_messages; more boolean;
begin
  if p_after is not null and p_after >= 0 and p_after <= top and top - p_after <= 200 then
    delta := true;
    select coalesce(array_agg(x order by x.seq), '{}') into rows from naturecare_private.customer_chat_messages x
      where x.room_id = p_room.id and x.seq > p_after and x.seq <= top;
    more := false;
  else
    select coalesce(array_agg(x order by x.seq), '{}') into rows from (select * from naturecare_private.customer_chat_messages y
        where y.room_id = p_room.id and y.seq <= top and (p_before is null or y.seq < p_before)
        order by y.seq desc limit n) x;
    more := exists (select 1 from naturecare_private.customer_chat_messages y where y.room_id = p_room.id
      and y.seq < coalesce((select min(r.seq) from unnest(rows) r), least(coalesce(p_before, top + 1), top + 1)));
  end if;
  if exists (select 1 from unnest(rows) r where r.product is not null) then
    products := naturecare_private.customer_chat_products(p_room.store_id,
      array(select distinct (r.product ->> 'product_id')::uuid from unnest(rows) r where r.product is not null));
  end if;
  foreach m in array rows loop
    out := out || pg_catalog.jsonb_build_array(naturecare_private.customer_chat_message_json(m, p_side, products));
  end loop;
  return pg_catalog.jsonb_build_object('messages', out, 'delta', delta, 'more', more);
end $function$;
CREATE OR REPLACE FUNCTION public.marketer_stock_check(p_area uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id(); wh uuid; result jsonb := '[]'::jsonb; it record; s public.commerce_settings;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
  select * into s from public.commerce_settings where id;
  wh := naturecare_private.area_warehouse(p_area);
  if wh is null then
    return jsonb_build_object('covered', false, 'items', '[]'::jsonb, 'any_short', false,
      'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours);
  end if;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    if it.qty is null or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    if not exists (select 1 from public.products p where p.id = it.product_id and p.active and p.archived_at is null
      and (member is not null or naturecare_private.marketer_visible_product(p.id))) then continue; end if;
    result := result || jsonb_build_array(naturecare_private.product_availability(wh, it.product_id, it.qty)
      || jsonb_build_object('name', (select name from public.products where id = it.product_id)));
  end loop;
  return jsonb_build_object('covered', true, 'items', result, 'any_short', exists (select 1 from jsonb_array_elements(result) x where (x->>'short')::int > 0),
    'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours, 'checked_at', now());
end $function$;
CREATE OR REPLACE FUNCTION public.marketer_province_availability(p_province uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id(); line jsonb; result jsonb := '{}'::jsonb; p record;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if not exists (select 1 from public.delivery_provinces where id = p_province and active) then raise exception 'اختاري محافظة'; end if;
  for p in select x.id from public.products x join public.product_categories c on c.id = x.category_id and c.active
    where x.active and x.app_published and x.archived_at is null loop
    line := naturecare_private.availability_line(p.id, 1, p_province, null);
    if line ->> 'state' = 'immediate' then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'all'));
    elsif line ->> 'state' = 'needs_area' and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate') then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'areas',
        'areas', (select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'name', x ->> 'name')) from jsonb_array_elements(line -> 'areas') x
          where x ->> 'state' = 'immediate')));
    end if;
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', p_province,
    'province_name', (select name from public.delivery_provinces where id = p_province), 'products', result);
end $function$;
CREATE OR REPLACE FUNCTION public.marketer_availability_check(p_province uuid, p_area uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id(); s public.commerce_settings; result jsonb := '[]'::jsonb; it record; province uuid := p_province;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active; end if;
  if province is null then raise exception 'اختاري محافظة الزبون'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
  select * into s from public.commerce_settings where id;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    if it.qty is null or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    result := result || jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)));
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', province, 'area_id', p_area,
    'province_name', (select name from public.delivery_provinces where id = province),
    'area_name', (select name from public.delivery_areas where id = p_area),
    'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours, 'items', result);
end $function$;
CREATE OR REPLACE FUNCTION public.admin_product_history(p_product uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return coalesce((select jsonb_agg(x order by x->>'at' desc) from (
    select jsonb_build_object('at', a.created_at, 'kind', a.entity_kind, 'action', a.action,
      'actor', coalesce((select email from public.admins where auth_user_id = a.actor_id), naturecare_private.person_name(a.actor_id)),
      'fields', case when a.action = 'UPDATE' then (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(a.after_data) k
          where k not in ('updated_at') and a.before_data -> k is distinct from a.after_data -> k) else '[]'::jsonb end,
      'collection', (select name from public.product_collections where id = (coalesce(a.after_data, a.before_data) ->> 'collection_id')::uuid)) x
    from public.commerce_audit_log a
    where (a.entity_kind = 'products' and a.entity_id = p_product::text)
       or (a.entity_kind in ('product_media', 'product_collection_items', 'product_relations') and coalesce(a.after_data, a.before_data) ->> 'product_id' = p_product::text)
    order by a.created_at desc, a.id desc limit 150) y), '[]'::jsonb);
end $function$;
delete from naturecare_private.console_rpc_access where write_required=false and (rpc,section) in (('admin_captain_request_statuses','captain-requests'),('admin_captain_request_statuses','finance'),('admin_marketers_by_phone','staff'));
drop function public.supervisor_redemption_results(uuid, jsonb),
  naturecare_private.plus_matches_receipt(naturecare_private.marketer_reward_claims, naturecare_private.marketer_reward_fulfilment, integer, jsonb),
  naturecare_private.catalogue_band_value(numeric, jsonb, boolean),
  public.marketer_card_events_batch(jsonb, uuid),
  public.captain_pickup_receipts(uuid[]),
  naturecare_private.showcase_offer_results(jsonb, jsonb, jsonb),
  naturecare_private.showcase_numbers_from_batch(seller_stores, seller_showcases, jsonb, jsonb, jsonb),
  naturecare_private.showcase_gift_map(uuid[]),
  naturecare_private.showcase_changes_from_stock(seller_stores, seller_showcases, jsonb, jsonb),
  naturecare_private.customer_chat_message_with_reply(naturecare_private.customer_chat_messages, text, jsonb, naturecare_private.customer_chat_messages),
  public.marketer_availability_provinces(uuid, integer, uuid[]),
  naturecare_private.availability_positions(uuid[], uuid[]),
  naturecare_private.availability_places(uuid[], uuid[], uuid),
  naturecare_private.availability_items(jsonb),
  naturecare_private.availability_checks(jsonb, uuid[], uuid),
  public.ads_meta_candidates(uuid, uuid, text[]),
  public.admin_ai_compare_orders(text[]),
  public.commerce_team_panels(),
  public.admin_marketers_by_phone(text[]),
  public.admin_captain_request_statuses(uuid[]);
notify pgrst,'reload schema';
commit;
