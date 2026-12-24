-- A guest's read of a store is stopped after 3 seconds (statement_timeout of anon), and a store that shows the whole
-- catalogue (588 products on 24 December 2026) took 2.0 seconds on average and 2.9 at most: two first visits that morning
-- ended in «canceling statement due to statement timeout», which the customer sees as «the store could not open now».
-- 20261224024000 helps the stores that show a part of the catalogue only.
--
-- About 0.9 of these seconds went to two functions that did the same work over for every product. Measured on production
-- in one call: price lines 415 ms, cards 512 ms, and the two halves of a card alone 91 and 21 ms.
--
-- * store_card was an SQL function that calls two others. PostgreSQL prepares the functions inside an SQL function again at
--   each call of it, so once per product. In PL/pgSQL they stay prepared for the whole read.
-- * showcase_lines appended each product to a growing jsonb, which copies all the products before it, and looked the
--   profits up in a stored value, which unpacks all of it at each look-up. It collects the products in an array now, and
--   unpacks the profits once. The seller's showcase, its publish and the price impact use it too.
--
-- The answers stay exactly the same: tests/customer-store-quick.test.cjs compares both with the definitions they replace.
create or replace function naturecare_private.store_card(p_card jsonb, p_line jsonb, p_hidden_offers jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  return naturecare_private.store_card_before_deals(p_card, p_line, p_hidden_offers)
    || pg_catalog.jsonb_build_object('deals', naturecare_private.store_deals(p_card, p_hidden_offers));
end $$;

create or replace function naturecare_private.showcase_lines(p_catalog jsonb, p_saved jsonb, p_prices jsonb, p_hidden jsonb,
  p_live_hidden jsonb, p_published boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare card jsonb; sku jsonb; head jsonb; skus jsonb; rows jsonb; lines jsonb[] := '{}';
  -- Read out of storage once: each look-up in a stored value would unpack all of it again.
  saves jsonb := p_saved || '{}'::jsonb; prices jsonb := p_prices || '{}'::jsonb;
  price numeric; ceiling numeric; saved numeric; frozen numeric; ok boolean; live boolean;
  oks integer; total integer; over integer; any_live boolean; status text;
begin
  for card in select value from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) loop
    skus := case when pg_catalog.jsonb_typeof(card -> 'options') = 'array' and pg_catalog.jsonb_array_length(card -> 'options') > 0
      then card -> 'options' else pg_catalog.jsonb_build_array(card) end;
    rows := '[]'; oks := 0; total := 0; over := 0; any_live := false; head := null;
    for sku in select value from pg_catalog.jsonb_array_elements(skus) loop
      price := (sku ->> 'price')::numeric;
      ceiling := (sku ->> 'max_profit')::numeric;
      saved := (saves ->> (sku ->> 'id'))::numeric;
      frozen := (prices ->> (sku ->> 'id'))::numeric;
      ok := coalesce(saved > 0 and saved <= ceiling, false);
      live := coalesce(p_published and frozen > 0 and frozen <= ceiling, false)
        and not coalesce(p_live_hidden @> pg_catalog.jsonb_build_array(card -> 'id'), false);
      total := total + 1;
      if ok then oks := oks + 1; end if;
      if saved > ceiling then over := over + 1; end if;
      any_live := any_live or live;
      sku := pg_catalog.jsonb_build_object('id', sku -> 'id', 'value', sku -> 'value', 'price', price, 'max_profit', ceiling,
        'profit', saved, 'customer_price', case when ok then price + saved end, 'published_profit', frozen,
        'live_price', case when live then price + frozen end, 'ok', ok, 'live', live);
      rows := rows || pg_catalog.jsonb_build_array(sku);
      if head is null or sku ->> 'id' = card ->> 'id' then head := sku; end if;
    end loop;
    status := case when coalesce(p_hidden @> pg_catalog.jsonb_build_array(card -> 'id'), false) then 'hidden'
      when oks = total then 'ready' when oks > 0 then 'partial' when over > 0 then 'over_ceiling' else 'no_profit' end;
    lines := pg_catalog.array_append(lines, pg_catalog.jsonb_build_object(
      'id', card -> 'id', 'category_id', card -> 'category_id', 'status', status, 'live', any_live,
      'price', head -> 'price', 'max_profit', head -> 'max_profit', 'profit', head -> 'profit',
      'customer_price', head -> 'customer_price', 'published_profit', head -> 'published_profit',
      'live_price', head -> 'live_price', 'offer', card -> 'offer' is not null,
      'skus', case when total > 1 then rows else '[]'::jsonb end));
  end loop;
  return pg_catalog.to_jsonb(lines);
end $$;
