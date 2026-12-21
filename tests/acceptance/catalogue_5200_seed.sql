-- 5,200 published products for the catalogue-at-scale device and web checks (catalogue-5200 parts of
-- .github/workflows/marketer-acceptance.yml). Run it only on the disposable acceptance server that the workflow starts on
-- its runner, after tests/acceptance/journey.mjs made the accounts, the team, the provinces and the warehouses:
--   psql "$DB_URL" -v media_base=http://10.0.2.2:8789/catalogue-media -f tests/acceptance/catalogue_5200_seed.sql
-- Synthetic data only. The catalogue part of scripts/perf/catalogue-seed.sql (the load model's seed), without its orders
-- and sales org: 4,400 single products plus 200 families of 4 options (5,200 SKUs, 4,600 cards), each with a card image
-- and a thumbnail and most with two gallery images, as URLs on the runner's image server
-- (tests/acceptance/catalogue_media_server.py; no binary image is stored), offers of every kind, collections, relations
-- and stock in every warehouse the journey made. Triggers stay on, as when the console publishes products.
-- Every searchable name carries a Latin code (NCX00001…, NCF0001…): adb types ASCII only.
-- The live-change targets keep stock and no offer, so the checks read them plainly: NCX00011 (hidden), NCX00022 (price)
-- and family NCF0007 (its four options run out). NCX00033 has no offer of its own either: the checks read on its card the
-- store-wide offer they start with the change (the wide event).
\set ON_ERROR_STOP on
\if :{?media_base}
\else
\set media_base 'http://127.0.0.1:8789/catalogue-media'
\endif
begin;
select set_config('acceptance.media_base', :'media_base', true);
do $guard$ begin
  -- The journey's fixture must exist, and the seed must not run twice.
  if not exists (select 1 from public.warehouses) then raise exception 'run tests/acceptance/journey.mjs first: no warehouse'; end if;
  if exists (select 1 from public.products where name like 'NCX%') then raise exception 'the 5,200-product seed is already there'; end if;
end $guard$;
create function pg_temp.u(t text) returns uuid language sql immutable as $$ select md5('acceptance-5200:' || t)::uuid $$;
create function pg_temp.h(t text) returns integer language sql immutable as $$ select abs(hashtext('acceptance-5200:' || t)) $$;
create function pg_temp.single(i int) returns uuid language sql immutable as $$ select pg_temp.u('p' || i) $$;

insert into public.product_categories(id, name, active, position)
select pg_temp.u('cat' || i), 'تصنيف تجريبي NC' || lpad(i::text, 2, '0'), true, 100 + i from generate_series(1, 30) i;

-- 4,400 single products.
insert into public.products(id, name, price, cost, category_id, active, app_published, marketer_profit_cap, summary, description, usage,
  ingredients, warnings, tags, published_at, created_at, marketer_points, max_order_qty)
select pg_temp.single(i), 'NCX' || lpad(i::text, 5, '0') || ' ' || (array['كريم طبيعي','زيت عطري','سيروم','شامبو أعشاب','صابون زيتون','مرطب يدين'])[1 + i % 6],
  10000 + (pg_temp.h('price' || i) % 190) * 1000, 5000, pg_temp.u('cat' || (1 + i % 30)), true, true, 20,
  repeat('ملخص تجريبي للمنتج ', 6), repeat('وصف تجريبي مطول للمنتج يشرح الفوائد والاستخدام. ', 10),
  repeat('طريقة الاستعمال التجريبية. ', 8), repeat('مكون تجريبي، ', 15), repeat('تحذير تجريبي. ', 6),
  array['tag' || (i % 40), 'tag' || (i % 7), 'natural'],
  now() - ((pg_temp.h('pub' || i) % 365) || ' days')::interval, now() - ((pg_temp.h('new' || i) % 400) || ' days')::interval, i % 5, 20
from generate_series(1, 4400) i;

-- 200 families of 4 options: the heads (option 1) first, then the options that point at them.
create temp table family_seed as
select f, o, pg_temp.u('f' || f || 'o' || o) id, 'NCF' || lpad(f::text, 4, '0') code from generate_series(1, 200) f, generate_series(1, 4) o;
insert into public.products(id, name, price, cost, category_id, active, app_published, marketer_profit_cap, summary, description, usage,
  ingredients, warnings, tags, published_at, family_id, family_name, option_name, option_value, option_position, max_order_qty)
select s.id, s.code || ' مجموعة العناية ' || s.o, 20000 + s.o * 1000, 8000, pg_temp.u('cat' || (1 + s.f % 30)), true, true, 20,
  repeat('ملخص تجريبي للمنتج ', 6), repeat('وصف تجريبي مطول للمنتج يشرح الفوائد والاستخدام. ', 10),
  repeat('طريقة الاستعمال التجريبية. ', 8), repeat('مكون تجريبي، ', 15), repeat('تحذير تجريبي. ', 6),
  array['tag' || (s.f % 40), 'family'], now() - ((pg_temp.h('fpub' || s.f) % 365) || ' days')::interval,
  case when s.o = 1 then null else pg_temp.u('f' || s.f || 'o1') end, s.code || ' مجموعة العناية', 'الحجم',
  (array['50 مل','100 مل','250 مل','500 مل'])[s.o], s.o, 20
from family_seed s where s.o = 1 order by s.f;
insert into public.products(id, name, price, cost, category_id, active, app_published, marketer_profit_cap, summary, description, usage,
  ingredients, warnings, tags, published_at, family_id, family_name, option_name, option_value, option_position, max_order_qty)
select s.id, s.code || ' مجموعة العناية ' || s.o, 20000 + s.o * 1000, 8000, pg_temp.u('cat' || (1 + s.f % 30)), true, true, 20,
  repeat('ملخص تجريبي للمنتج ', 6), repeat('وصف تجريبي مطول للمنتج يشرح الفوائد والاستخدام. ', 10),
  repeat('طريقة الاستعمال التجريبية. ', 8), repeat('مكون تجريبي، ', 15), repeat('تحذير تجريبي. ', 6),
  array['tag' || (s.f % 40), 'family'], now() - ((pg_temp.h('fpub' || s.f) % 365) || ' days')::interval,
  case when s.o = 1 then null else pg_temp.u('f' || s.f || 'o1') end, s.code || ' مجموعة العناية', 'الحجم',
  (array['50 مل','100 مل','250 مل','500 مل'])[s.o], s.o, 20
from family_seed s where s.o > 1 order by s.f;

-- The runner's image server speaks plain HTTP (the acceptance APK allows cleartext to the emulator host only), but
-- product_media accepts https URLs only. On this disposable server alone, its two URL checks also accept URLs under
-- media_base, compared as a literal prefix; every other condition of the checks is unchanged, and they stay validated.
do $media$
declare v_base text := current_setting('acceptance.media_base') || '/';
begin
  if v_base !~ '^http://(10\.0\.2\.2|127\.0\.0\.1|localhost):[0-9]+/' then
    raise exception 'media_base must be the runner''s image server, not %', v_base;
  end if;
  alter table public.product_media drop constraint product_media_check, drop constraint product_media_thumb_url_check;
  execute format($sql$alter table public.product_media
    add constraint product_media_check check (kind = 'spin360' and jsonb_typeof(frames) = 'array' and jsonb_array_length(frames) between 8 and 120
      and url is null or kind <> 'spin360' and url is not null and (url ~ '^https://[^[:space:]]+$' or left(url, %1$s) = %2$L and url !~ '[[:space:]]')
      and frames = '[]'::jsonb),
    add constraint product_media_thumb_url_check check (thumb_url is null or thumb_url ~ '^https://[^[:space:]]+$'
      or left(thumb_url, %1$s) = %2$L and thumb_url !~ '[[:space:]]')$sql$, length(v_base), v_base);
end $media$;

-- Images as URLs only: a card image and its 480 px thumbnail, and two gallery images for about 60 % of the products.
insert into public.product_media(product_id, kind, role, url, thumb_url, position, width, height, alt)
select p.id, 'image', 'card', current_setting('acceptance.media_base') || '/' || p.id || '.webp',
  current_setting('acceptance.media_base') || '/' || p.id || '-480.webp', 0, 1080, 1080, p.name
from public.products p where p.name like 'NCX%' or p.name like 'NCF%';
insert into public.product_media(product_id, kind, role, url, thumb_url, position, width, height, alt)
select p.id, 'image', '', current_setting('acceptance.media_base') || '/' || md5(p.id::text || g)::uuid || '.webp',
  current_setting('acceptance.media_base') || '/' || md5(p.id::text || g)::uuid || '-480.webp', g, 1080, 1350, p.name
from public.products p, generate_series(1, 2) g where (p.name like 'NCX%' or p.name like 'NCF%') and pg_temp.h(p.id::text) % 10 < 6;

-- Relations (alternatives and complements) and ten curated collections.
with ranked as (select id, row_number() over (order by name) rn from public.products where name like 'NCX%')
insert into public.product_relations(product_id, related_id, kind, position)
select a.id, b.id, 'alternative', b.rn - a.rn - 1 from ranked a join ranked b on b.rn in (a.rn + 1, a.rn + 2) where a.rn % 2 = 0;
with ranked as (select id, row_number() over (order by name) rn from public.products where name like 'NCX%')
insert into public.product_relations(product_id, related_id, kind, position)
select a.id, b.id, 'complement', 0 from ranked a join ranked b on b.rn = a.rn + 7 where a.rn % 3 = 0;
insert into public.product_collections(id, name, kind, position, active)
select pg_temp.u('col' || i), 'مجموعة تجريبية NC' || i, 'curated', 100 + i, true from generate_series(1, 10) i;
with ranked as (select id, row_number() over (order by name) rn from public.products where name like 'NCX%' or name like 'NCF%')
insert into public.product_collection_items(collection_id, product_id, position)
select pg_temp.u('col' || (1 + rn % 10)), id, rn from ranked where rn % 17 = 0;

-- Stock in every warehouse: about one product in seven is out in a given warehouse, so availability varies by place.
insert into public.stock(warehouse_id, product_id, qty)
select w.id, p.id, case when pg_temp.h(w.id::text || p.id::text) % 7 = 0 then 0 else 5 + pg_temp.h(p.id::text || w.id::text) % 60 end
from public.products p cross join public.warehouses w
where p.name like 'NCX%' or p.name like 'NCF%';
update public.stock set qty = 25
where product_id in (pg_temp.single(11), pg_temp.single(22), pg_temp.u('f7o1'), pg_temp.u('f7o2'), pg_temp.u('f7o3'), pg_temp.u('f7o4'));

-- Offers of every kind, away from the live-change targets (single 11 and 22, family 7, categories 8, 12 and 23).
insert into public.product_offers(id, title, kind, scope, product_ids, discount_type, discount_value, starts_at, active, total_limit, position, channels)
select pg_temp.u('off-d' || i), 'خصم تجريبي ' || i, 'discount', 'products', array[pg_temp.single(200 + i * 7), pg_temp.single(201 + i * 7), pg_temp.single(202 + i * 7)],
  'percent', 10, now() - interval '5 days', true, case when i % 5 = 0 then 5000 end, 100 + i, '{customer,personal}' from generate_series(1, 150) i;
insert into public.product_offers(id, title, kind, scope, category_id, discount_type, discount_value, starts_at, active, total_limit, position)
select pg_temp.u('off-c' || i), 'خصم فئة تجريبي ' || i, 'discount', 'category', pg_temp.u('cat' || i), 'percent', 5, now() - interval '5 days', true,
  case when i = 1 then 20000 end, 300 + i from generate_series(1, 3) i;
insert into public.product_offers(id, title, kind, scope, collection_id, discount_type, discount_value, starts_at, active, position)
values (pg_temp.u('off-col1'), 'خصم مجموعة تجريبي', 'discount', 'collection', pg_temp.u('col1'), 'amount', 1000, now() - interval '5 days', true, 310);
insert into public.product_offers(id, title, kind, scope, product_ids, buy_qty, get_qty, starts_at, active, total_limit, position)
select pg_temp.u('off-b' || i), 'اشترِ 2 واحصل 1 تجريبي ' || i, 'bundle', 'products', array[pg_temp.single(1500 + i * 5)], 2, 1, now() - interval '5 days', true,
  case when i % 4 = 0 then 3000 end, 400 + i from generate_series(1, 20) i;
insert into public.product_offers(id, title, kind, scope, product_ids, buy_qty, get_qty, gift_product_id, starts_at, active, position)
select pg_temp.u('off-g' || i), 'هدية تجريبية ' || i, 'gift', 'products', array[pg_temp.single(1700 + i * 5)], 1, 1, pg_temp.single(1900 + i),
  now() - interval '5 days', true, 500 + i from generate_series(1, 10) i;
insert into public.product_offers(id, title, kind, scope, product_ids, buy_qty, get_qty, discount_type, discount_value, starts_at, active, position, channels)
select pg_temp.u('off-m' || i), 'متعدد تجريبي ' || i, 'multibuy', 'products', array[pg_temp.single(1100 + i * 3)], 2, 1, 'percent', 50,
  now() - interval '5 days', true, 600 + i, '{customer}' from generate_series(1, 10) i;
insert into public.product_offers(id, title, kind, scope, product_ids, discount_type, discount_value, min_qty, starts_at, active, position, channels)
select pg_temp.u('off-pq' || i), 'كمية تجريبية ' || i, 'discount', 'products', array[pg_temp.single(2300 + i)], 'percent', 15, 5,
  now() - interval '5 days', true, 700 + i, '{personal}' from generate_series(1, 2) i;
commit;

-- The nightly rankings once, as the load model does after its seed (refresh_catalogue_ranks), then fresh statistics.
select naturecare_private.refresh_catalogue_ranks();
analyze;
select (select count(*) from public.products where name like 'NCX%' or name like 'NCF%') as products,
  (select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%') as cards,
  (select count(*) from public.product_media m join public.products p on p.id = m.product_id where p.name like 'NCX%' or p.name like 'NCF%') as media,
  (select count(*) from public.product_offers where title like '%تجريبي%' or title like '%تجريبية%') as offers;
