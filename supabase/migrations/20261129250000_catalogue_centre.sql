-- Catalogue centre for the console and the marketer app.
--  * A category answers "what kind of product"; a marketing collection answers "why show these together" (the
--    administration's picks or a scheduled campaign). Tags help search and filtering. A product keeps one identity
--    and one stock in any number of collections.
--  * Structured content: summary, details (description), how to use, ingredients, approved warnings.
--  * Media carry a role (card cover, detail image, video cover), a thumbnail and their measured size and type.
--  * Related products chosen by the administration: complements and alternatives (never unpublished ones).
--  * Readiness: understandable missing parts; a draft always saves; a published product with gaps is shown as such.
--  * Draft, stopped (not for sale), archived (kept for order history, never published).
-- Collections, items and relations are written to the commerce audit log like the rest of the catalogue.

alter table public.products
  add column summary text not null default '' check (length(summary) <= 300),
  add column usage text not null default '' check (length(usage) <= 3000),
  add column ingredients text not null default '' check (length(ingredients) <= 3000),
  add column warnings text not null default '' check (length(warnings) <= 2000),
  add column tags text[] not null default '{}' check (cardinality(tags) <= 20),
  add column archived_at timestamptz,
  add column updated_at timestamptz not null default now();
create index products_tags on public.products using gin (tags);

create function naturecare_private.touch_product() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function naturecare_private.touch_product() from public, anon, authenticated;
create trigger nc_touch_product before update on public.products for each row execute function naturecare_private.touch_product();

alter table public.product_media
  add column role text not null default '' check (role in ('', 'card', 'detail', 'video_cover')),
  add column thumb_url text check (thumb_url is null or thumb_url ~ '^https://[^[:space:]]+$'),
  add column width integer check (width is null or width between 1 and 20000),
  add column height integer check (height is null or height between 1 and 20000),
  add column bytes bigint check (bytes is null or bytes between 0 and 104857600),
  add column mime text check (mime is null or mime ~ '^(image|video)/[a-z0-9.+-]+$');

create table public.product_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  description text not null default '' check (length(description) <= 500),
  kind text not null default 'curated' check (kind in ('curated', 'campaign')),
  cover_url text check (cover_url is null or cover_url ~ '^https://[^[:space:]]+$'),
  position integer not null default 0,
  active boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create table public.product_collection_items (
  collection_id uuid not null references public.product_collections(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  position integer not null default 0,
  primary key (collection_id, product_id)
);
create index product_collection_items_product on public.product_collection_items (product_id);
create table public.product_relations (
  product_id uuid not null references public.products(id) on delete cascade,
  related_id uuid not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('complement', 'alternative')),
  position integer not null default 0,
  primary key (product_id, related_id, kind),
  check (product_id <> related_id)
);
create index product_relations_related on public.product_relations (related_id);
alter table public.product_collections enable row level security;
alter table public.product_collection_items enable row level security;
alter table public.product_relations enable row level security;
revoke all on public.product_collections, public.product_collection_items, public.product_relations from anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['product_collections', 'product_collection_items', 'product_relations'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
  end loop;
end $$;
do $$ declare t text; begin
  foreach t in array array['product_collections', 'product_collection_items', 'product_relations'] loop
    execute format('create trigger commerce_audit after insert or update or delete on public.%I for each row execute function naturecare_private.audit_commerce_change()', t);
  end loop;
end $$;

create function naturecare_private.collection_status(c public.product_collections) returns text
language sql stable set search_path = '' as $$
  select case when not c.active then 'draft' when c.starts_at is not null and c.starts_at > now() then 'scheduled'
    when c.ends_at is not null and c.ends_at <= now() then 'ended' else 'active' end
$$;

-- What is missing before a product can be sold well in the app. Codes are explained in the console.
create function naturecare_private.product_issues(p public.products) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when p.archived_at is not null then 'archived' end,
    case when nullif(btrim(p.name), '') is null then 'name' end,
    case when not exists (select 1 from public.product_categories c where c.id = p.category_id and c.active) then 'category' end,
    case when coalesce(p.price, 0) <= 0 then 'price' end,
    case when p.cost is null then 'cost' end,
    case when p.max_order_qty is null then 'limit' end,
    case when p.marketer_profit_cap is null then 'profit_cap' end,
    case when not exists (select 1 from public.product_media m where m.product_id = p.id
      and ((m.kind = 'image' and m.url is not null) or (m.kind = 'spin360' and jsonb_array_length(m.frames) > 0))) then 'cover' end,
    case when exists (select 1 from public.product_media m where m.product_id = p.id
      and ((m.kind in ('image', 'video', 'panorama') and m.url is null) or (m.kind = 'spin360' and jsonb_array_length(m.frames) < 8))) then 'media' end,
    case when nullif(btrim(p.summary), '') is null and nullif(btrim(p.description), '') is null then 'content' end
  ], null)
$$;

create function naturecare_private.product_status(p public.products) returns text
language sql stable security definer set search_path = '' as $$
  select case when p.archived_at is not null then 'archived' when not p.active then 'stopped'
    when p.app_published and cardinality(naturecare_private.product_issues(p)) = 0 then 'published'
    when p.app_published then 'published_issues' else 'draft' end
$$;
revoke all on function naturecare_private.collection_status(public.product_collections), naturecare_private.product_issues(public.products),
  naturecare_private.product_status(public.products), naturecare_private.touch_product() from public, anon, authenticated;

-- The catalogue workspace in one read: products with readiness, stock, recent sales, media and relations; collections.
create function public.admin_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'products', coalesce((select jsonb_agg(x order by x->>'name') from (
      select to_jsonb(p) || jsonb_build_object(
        'category', (select name from public.product_categories where id = p.category_id),
        'issues', to_jsonb(naturecare_private.product_issues(p)), 'status', naturecare_private.product_status(p),
        'media', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('shared', (select count(distinct o.product_id) from public.product_media o
            where o.url = m.url and o.product_id <> m.product_id)) order by m.position, m.id) from public.product_media m where m.product_id = p.id), '[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
          'reserved', (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id)),
        'sold_30d', (select coalesce(sum(i.qty), 0) from public.order_items i join public.orders o on o.id = i.order_id
          where i.product_id = p.id and o.status = 'delivered' and o.delivered_at > now() - interval '30 days')) x
      from public.products p) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $$;

-- Saving a product keeps the existing pricing and publishing rules, then applies content, tags, archive state,
-- collections, relations and media metadata in the same transaction.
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
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_create and (usd is null or usd_cost is null or nullif(p_data->>'max_order_qty','') is null) then
  raise exception 'أدخل السعر والتكلفة بالدولار والحد الأعلى للطلب';
 end if;
 if p_id is null or p_create is null or product_name is null or length(product_name)>240
    or syp is null or cost_syp is null or least(syp,cost_syp,usd,usd_cost)<0
    or greatest(syp,cost_syp,usd,usd_cost)>9999999999.99 then raise exception 'راجع الاسم وأسعار المنتج وتكلفته'; end if;
 if archive and coalesce((p_data->>'published')::boolean,false) then raise exception 'المنتج المؤرشف لا يُنشر؛ ألغِ الأرشفة أولاً'; end if;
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

create function public.admin_save_collection(p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; c_name text := regexp_replace(btrim(coalesce(p_data->>'name', '')), '\s+', ' ', 'g');
  starts timestamptz := nullif(p_data->>'starts_at', '')::timestamptz; ends timestamptz := nullif(p_data->>'ends_at', '')::timestamptz;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_id is null or length(c_name) not between 1 and 120 then raise exception 'اكتب اسم المجموعة'; end if;
  if starts is not null and ends is not null and ends <= starts then raise exception 'نهاية الحملة بعد بدايتها'; end if;
  if coalesce(p_data->>'kind', 'curated') not in ('curated', 'campaign') then raise exception 'نوع غير معروف'; end if;
  perform pg_advisory_xact_lock(61372, 1);
  insert into public.product_collections(id, name, description, kind, cover_url, position, active, starts_at, ends_at)
  values (p_id, c_name, btrim(coalesce(p_data->>'description', '')), coalesce(p_data->>'kind', 'curated'), nullif(btrim(coalesce(p_data->>'cover_url', '')), ''),
    coalesce(nullif(p_data->>'position', '')::integer, 0), coalesce((p_data->>'active')::boolean, false), starts, ends)
  on conflict (id) do update set name = excluded.name, description = excluded.description, kind = excluded.kind, cover_url = excluded.cover_url,
    position = excluded.position, active = excluded.active, starts_at = excluded.starts_at, ends_at = excluded.ends_at;
  if p_data ? 'product_ids' then
    if jsonb_typeof(p_data->'product_ids') <> 'array' or jsonb_array_length(p_data->'product_ids') > 300 then raise exception 'حتى 300 منتج في المجموعة'; end if;
    select coalesce(array_agg(value::uuid order by n), '{}') into ids from jsonb_array_elements_text(p_data->'product_ids') with ordinality e(value, n);
    if exists (select 1 from unnest(ids) x where not exists (select 1 from public.products p where p.id = x)) then raise exception 'منتج غير موجود'; end if;
    delete from public.product_collection_items where collection_id = p_id and product_id <> all(ids);
    insert into public.product_collection_items(collection_id, product_id, position) select p_id, x, n - 1 from unnest(ids) with ordinality u(x, n)
    on conflict (collection_id, product_id) do update set position = excluded.position;
  end if;
  return p_id;
end $$;

create function public.admin_delete_collection(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  delete from public.product_collections where id = p_id;
  if not found then raise exception 'المجموعة غير موجودة'; end if;
end $$;

-- Bulk changes with a result per product. Publishing skips any product that is not ready and says why.
create function public.admin_products_bulk(p_ids uuid[], p_action text, p_value text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.products; done uuid[] := '{}'; skipped jsonb := '[]'::jsonb; issues text[];
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if cardinality(coalesce(p_ids, '{}')) not between 1 and 500 then raise exception 'اختر من 1 إلى 500 منتج'; end if;
  if p_action not in ('publish', 'unpublish', 'archive', 'unarchive', 'stop', 'resume', 'set_category', 'add_collection', 'remove_collection') then raise exception 'إجراء غير معروف'; end if;
  if p_action = 'set_category' and not exists (select 1 from public.product_categories where id = p_value::uuid) then raise exception 'اختر صنفاً'; end if;
  if p_action in ('add_collection', 'remove_collection') and not exists (select 1 from public.product_collections where id = p_value::uuid) then raise exception 'اختر مجموعة'; end if;
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  for p in select * from public.products where id = any(p_ids) order by name for update loop
    if p_action = 'publish' then
      issues := naturecare_private.product_issues(p);
      if cardinality(issues) > 0 or not exists (select 1 from public.commerce_settings) then
        skipped := skipped || jsonb_build_array(jsonb_build_object('id', p.id, 'name', p.name, 'issues', to_jsonb(issues))); continue;
      end if;
      update public.products set app_published = true where id = p.id;
    elsif p_action = 'unpublish' then update public.products set app_published = false where id = p.id;
    elsif p_action = 'archive' then update public.products set archived_at = coalesce(archived_at, now()), app_published = false where id = p.id;
    elsif p_action = 'unarchive' then update public.products set archived_at = null where id = p.id;
    elsif p_action = 'stop' then update public.products set active = false where id = p.id;
    elsif p_action = 'resume' then update public.products set active = true where id = p.id;
    elsif p_action = 'set_category' then update public.products set category_id = p_value::uuid where id = p.id;
    elsif p_action = 'add_collection' then
      insert into public.product_collection_items(collection_id, product_id, position)
      values (p_value::uuid, p.id, coalesce((select max(position) + 1 from public.product_collection_items where collection_id = p_value::uuid), 0)) on conflict do nothing;
    elsif p_action = 'remove_collection' then delete from public.product_collection_items where collection_id = p_value::uuid and product_id = p.id;
    end if;
    done := done || p.id;
  end loop;
  return jsonb_build_object('done', to_jsonb(done), 'skipped', skipped);
end $$;

-- A product's change history from the audit log: the product row, its media, collections and relations.
create function public.admin_product_history(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;

-- The marketer app catalogue: unchanged prices and rules; adds content, tags, media roles and thumbnails, active
-- collections in their window, and the administration's related products that are themselves on sale.
create or replace function public.commerce_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
 select team_id into team from public.marketer_memberships where id=member;
 return (with visible as (
   select p.*, round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2) team_price
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
   left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
   where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
     and coalesce(m.margin,t.default_margin) between s.supervisor_min and s.supervisor_max)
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
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',a.delivery_fee) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb)));
end $$;

revoke all on function public.admin_catalogue(), public.admin_save_collection(uuid, jsonb), public.admin_delete_collection(uuid),
  public.admin_products_bulk(uuid[], text, text), public.admin_product_history(uuid) from public, anon;
grant execute on function public.admin_catalogue(), public.admin_save_collection(uuid, jsonb), public.admin_delete_collection(uuid),
  public.admin_products_bulk(uuid[], text, text), public.admin_product_history(uuid) to authenticated;
