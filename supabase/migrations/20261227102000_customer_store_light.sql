-- The light store read (owner's assignment of 25 December 2026, "Customer store v2"). The first visit of a large store
-- downloads every product's description, usage, ingredients, warnings and every picture, which only the product page
-- shows: 2.05 MB of JSON (540 KB gzipped) for 588 products, 86 % of it those fields.
--
-- 1. public.customer_store_light(p_code, p_known), anon and authenticated: what customer_store_sync answers (the same
--    statuses, the same `same`/`hash` handshake over its own answer), with every product's description, usage,
--    ingredients and warnings left out; `media` holds the first picture the app draws (pictureOf in
--    apps/customer/src/model.ts: an image or panorama, else a video with a thumb, else a 360 spin), whole with its
--    thumb, and `media_count` the number of pictures; options keep id, value, swatch, price and available, their media cut
--    the same way. `store.chat` says whether chat is on for this open store; it is inside the hash, so turning chat on
--    or off reaches a kept copy.
-- 2. public.customer_product(p_code, p_product), anon and authenticated: {"status":"open","product":{…}} with the product
--    exactly as customer_store gives it, {"status":"gone"} when the store does not show it (never why), and the store's
--    own not_found / closed / paused answers.
-- The light read starts from public.customer_store itself, so it still builds the whole store: it saves the transfer,
-- not the computation. customer_product reads its one card through naturecare_private.store_products_of
-- (20261227100000), the store read's own steps for that card alone, so no price, visibility or offer rule can differ and
-- a product page does not cost the whole store. tests/customer-store-light.test.cjs proves both equal customer_store.
-- customer_store and customer_store_sync are unchanged for the pages already installed.
-- Rollback: docs/verification/customer-chat-rollback.sql.

-- The first picture the app draws, as a one-element array (or empty).
create function naturecare_private.store_light_media(p_media jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce((select pg_catalog.jsonb_build_array(m) from (
      select m, n, case when m ->> 'kind' in ('image', 'panorama') then 0
        when m ->> 'kind' = 'video' and coalesce(m ->> 'thumb', '') <> '' then 1 when m ->> 'kind' = 'spin360' then 2 end rank
      from pg_catalog.jsonb_array_elements(coalesce(p_media, '[]'::jsonb)) with ordinality x(m, n)) y
    -- A picture of none of these kinds is never drawn first.
    where rank is not null order by rank, n limit 1), '[]'::jsonb)
$$;

create function naturecare_private.store_light_product(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select (p - 'description' - 'usage' - 'ingredients' - 'warnings')
    || pg_catalog.jsonb_build_object('media', naturecare_private.store_light_media(p -> 'media'),
      'media_count', pg_catalog.jsonb_array_length(coalesce(p -> 'media', '[]'::jsonb)),
      'options', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o -> 'id', 'value', o -> 'value',
          'swatch', o -> 'swatch', 'price', o -> 'price', 'available', o -> 'available',
          'media', naturecare_private.store_light_media(o -> 'media')) order by n)
        from pg_catalog.jsonb_array_elements(coalesce(p -> 'options', '[]'::jsonb)) with ordinality x(o, n)), '[]'::jsonb))
$$;

create function public.customer_store_light(p_code text, p_known text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := public.customer_store(p_code); h text;
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  r := r || pg_catalog.jsonb_build_object(
    'store', r -> 'store' || pg_catalog.jsonb_build_object('chat', naturecare_private.customer_chat_on()),
    'products', coalesce((select pg_catalog.jsonb_agg(naturecare_private.store_light_product(p) order by n)
      from pg_catalog.jsonb_array_elements(r -> 'products') with ordinality x(p, n)), '[]'::jsonb));
  h := pg_catalog.md5(r::text);
  if p_known = h then return pg_catalog.jsonb_build_object('status', 'same', 'hash', h); end if;
  return r || pg_catalog.jsonb_build_object('hash', h);
end $$;

create function public.customer_product(p_code text, p_product uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := naturecare_private.store_products_of(p_code, array[p_product]); p jsonb;
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  select x into p from pg_catalog.jsonb_array_elements(r -> 'products') x where x ->> 'id' = p_product::text limit 1;
  if p is null then return '{"status":"gone"}'::jsonb; end if;
  return pg_catalog.jsonb_build_object('status', 'open', 'product', p);
end $$;

revoke all on function naturecare_private.store_light_media(jsonb), naturecare_private.store_light_product(jsonb)
  from public, anon, authenticated;
revoke all on function public.customer_store_light(text, text), public.customer_product(text, uuid) from public;
grant execute on function public.customer_store_light(text, text), public.customer_product(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
