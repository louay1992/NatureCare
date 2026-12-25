-- The cover of a collection in her showcase (owner's brief, 25 December 2026): `cover`, the product of that collection whose
-- photo opens it. Optional: an app that does not know it sends none, and its collection stays as it was. The server names a
-- cover to customers only while they see that product.
create or replace function naturecare_private.showcase_clean(p jsonb, p_catalog jsonb, p_seller uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare products uuid[]; clean jsonb; idn jsonb; given jsonb; seen jsonb := '[]'; v jsonb; cols jsonb;
begin
  if p is null or pg_catalog.jsonb_typeof(p) <> 'object' then raise exception 'صيغة المعرض غير صحيحة'; end if;
  given := p -> 'sections';
  if given is not null and given <> 'null'::jsonb then
    if pg_catalog.jsonb_typeof(given) <> 'array' then raise exception 'رتّبي الأقسام دون تكرار'; end if;
    for v in select value from pg_catalog.jsonb_array_elements(given) loop
      if pg_catalog.jsonb_typeof(v) <> 'string' or v #>> '{}' not in ('picks', 'routines', 'collections', 'offers', 'categories')
        or seen @> pg_catalog.jsonb_build_array(v) then
        raise exception 'رتّبي الأقسام دون تكرار';
      end if;
      seen := seen || pg_catalog.jsonb_build_array(v);
    end loop;
    -- The rules of 20261215170000 know the other four sections only.
    p := p || pg_catalog.jsonb_build_object('sections', seen - 'routines');
  else
    seen := null;
  end if;
  if pg_catalog.jsonb_typeof(p -> 'collections') = 'array' and exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'collections') g
    where pg_catalog.jsonb_typeof(g) = 'object' and pg_catalog.jsonb_typeof(g -> 'cover') not in ('string', 'null')) then
    raise exception 'غلاف المجموعة غير صحيح';
  end if;
  clean := naturecare_private.showcase_clean(p, p_catalog);
  -- The cover: one of the collection's own products. One that left it is no cover, and nothing for her to correct.
  select coalesce(pg_catalog.jsonb_agg(c || case when (c -> 'product_ids') @> pg_catalog.jsonb_build_array(g -> 'cover')
      then pg_catalog.jsonb_build_object('cover', g -> 'cover') else '{}'::jsonb end order by n), '[]'::jsonb) into cols
  from pg_catalog.jsonb_array_elements(clean -> 'collections') with ordinality x(c, n)
  join pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p -> 'collections') = 'array' then p -> 'collections' else '[]' end) g on g ->> 'id' = c ->> 'id';
  idn := p -> 'identity';
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into products from pg_catalog.jsonb_array_elements(p_catalog -> 'products') e;
  return clean || pg_catalog.jsonb_build_object(
    'collections', cols,
    'sections', naturecare_private.showcase_with_routines(coalesce(seen, clean -> 'sections')),
    'routines', naturecare_private.showcase_routines(p -> 'routines', products),
    'pins', naturecare_private.showcase_pins(p -> 'pins', products),
    'offers', naturecare_private.showcase_offers(p -> 'offers', p_catalog),
    'hidden_offers', naturecare_private.showcase_hidden_offers(p -> 'hidden_offers'),
    'identity', (clean -> 'identity') || pg_catalog.jsonb_build_object(
      'photo', naturecare_private.showcase_photo(idn -> 'photo', p_seller, 'photo', 'الصورة'),
      'cover_photo', naturecare_private.showcase_photo(idn -> 'cover_photo', p_seller, 'cover', 'صورة الغلاف')));
end $$;

-- As 20261224024000 left it, with the cover beside the collection's products.
CREATE OR REPLACE FUNCTION naturecare_private.customer_store_before_threshold(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.seller_stores; sc public.seller_showcases; seller jsonb; catalog jsonb; lines jsonb; hidden jsonb;
  products jsonb; ids jsonb; arrangement jsonb; offers jsonb; checks jsonb; hidden_offers jsonb;
  not_found constant jsonb := '{"status":"not_found"}';
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then return not_found; end if;
  select * into s from public.seller_stores where code = p_code;
  if s.id is null or s.published_revision = 0 then return not_found; end if;
  select * into sc from public.seller_showcases where store_id = s.id;
  if sc.store_id is null or sc.published is null then return not_found; end if;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return '{"status":"closed"}'; end if;
  if s.status = 'paused' then
    return pg_catalog.jsonb_build_object('status', 'paused', 'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name));
  end if;
  if s.status <> 'active' then return not_found; end if;

  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), (seller ->> 'member')::uuid, (seller ->> 'supervisor')::uuid);
  catalog := naturecare_private.storefront_catalog_of(array(select p.id from public.products p where sc.prices ? p.id::text));
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();

  arrangement := sc.published;
  hidden := coalesce(arrangement -> 'hidden', '[]'::jsonb);
  hidden_offers := coalesce(arrangement -> 'hidden_offers', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(catalog, sc.prices, sc.prices, hidden, hidden, true);
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.store_card(card, l, hidden_offers) order by n), '[]'::jsonb)
    into products
  from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'products', '[]'::jsonb)) with ordinality x(card, n)
  join pg_catalog.jsonb_array_elements(lines) l on l ->> 'id' = card ->> 'id'
  where (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(p -> 'id'), '[]'::jsonb) into ids from pg_catalog.jsonb_array_elements(products) p;

  -- Her offers that hold now on what customers see: the offer itself, never what it leaves her.
  checks := naturecare_private.showcase_offer_checks(arrangement -> 'offers', lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind',
      'product_id', o -> 'product_id', 'discount_type', o -> 'discount_type', 'discount_value', o -> 'discount_value',
      'buy_qty', o -> 'buy_qty', 'gift_product_id', o -> 'gift_product_id', 'gift_qty', o -> 'gift_qty', 'ends_at', o -> 'ends_at',
      'offer_price', c -> 'offer_price', 'pieces', c -> 'pieces')) order by n), '[]'::jsonb) into offers
  from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'offers', '[]'::jsonb)) with ordinality x(o, n)
  join pg_catalog.jsonb_array_elements(checks) c on c ->> 'id' = o ->> 'id'
  where c ->> 'status' in ('ok', 'needs_order_profit') and ids @> pg_catalog.jsonb_build_array(o -> 'product_id')
    and (o ->> 'gift_product_id' is null or ids @> pg_catalog.jsonb_build_array(o -> 'gift_product_id'));

  return pg_catalog.jsonb_build_object('status', 'open',
    'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path,
      'revision', s.published_revision, 'published_at', s.published_at),
    'sections', coalesce(arrangement -> 'sections', '[]'::jsonb),
    'pins', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p -> 'id', 'note', p -> 'note') order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'pins', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p -> 'id')), '[]'::jsonb),
    'picks', coalesce((select pg_catalog.jsonb_agg(p order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'picks', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p)), '[]'::jsonb),
    'collections', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', col -> 'id', 'name', col -> 'name',
        'product_ids', visible)
        || case when visible @> pg_catalog.jsonb_build_array(col -> 'cover') then pg_catalog.jsonb_build_object('cover', col -> 'cover') else '{}'::jsonb end
        order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'collections', '[]'::jsonb)) with ordinality x(col, n)
      cross join lateral (select pg_catalog.jsonb_agg(p order by k) visible
        from pg_catalog.jsonb_array_elements(col -> 'product_ids') with ordinality y(p, k) where ids @> pg_catalog.jsonb_build_array(p)) v
      where visible is not null), '[]'::jsonb),
    'routines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r -> 'id', 'name', r -> 'name',
        'note', r -> 'note', 'steps', steps) order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'routines', '[]'::jsonb)) with ordinality x(r, n)
      cross join lateral (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', st -> 'product_id', 'label', st -> 'label')
          order by k) steps
        from pg_catalog.jsonb_array_elements(r -> 'steps') with ordinality y(st, k)
        where ids @> pg_catalog.jsonb_build_array(st -> 'product_id')) v
      where pg_catalog.jsonb_array_length(coalesce(steps, '[]'::jsonb)) >= 2), '[]'::jsonb),
    'category_order', coalesce(arrangement -> 'category_order', '[]'::jsonb),
    'categories', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'name', c -> 'name',
        'image_url', c -> 'image_url') order by (c ->> 'position')::integer nulls last, c ->> 'name')
      from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'categories', '[]'::jsonb)) c
      where exists (select 1 from pg_catalog.jsonb_array_elements(products) p where p -> 'category_id' = c -> 'id')), '[]'::jsonb),
    'products', products,
    'offers', offers);
end $function$;

-- As 20261215210000 left it. A product she arranged and that then left her catalogue made every later save fail, whatever
-- she was changing. What her stored draft already names may stay in it until she takes it out (her app says it is gone);
-- customers never see it, and a product that was not there is still refused.
create or replace function public.showcase_save(p_draft jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  sc public.seller_showcases; catalog jsonb;
begin
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  catalog := naturecare_private.storefront_catalog();
  catalog := catalog || pg_catalog.jsonb_build_object('products', coalesce(catalog -> 'products', '[]') || coalesce((
    select pg_catalog.jsonb_agg(distinct pg_catalog.jsonb_build_object('id', k.id)) from (
      select v #>> '{}' as id from pg_catalog.jsonb_path_query(sc.draft, '$.picks[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.hidden[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.pins[*].id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.collections[*].product_ids[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.routines[*].steps[*].product_id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.offers[*].product_id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.offers[*].gift_product_id') v) k
    where not exists (select 1 from pg_catalog.jsonb_array_elements(catalog -> 'products') e where e ->> 'id' = k.id)), '[]'));
  update public.seller_showcases set draft = naturecare_private.showcase_clean(p_draft, catalog, s.seller_auth_id),
    draft_revision = draft_revision + 1, updated_at = now() where store_id = s.id;
  return naturecare_private.showcase_state(s.id);
end $$;
