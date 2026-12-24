-- Rollback of 20261224030000_customer_store_quick.sql: the two bodies it replaced, from 20261217140000_customer_company_offers.sql
-- and 20261215170000_customer_showcase.sql. Run it in one transaction, on preview first, with the same md5 guard as a
-- migration. CREATE OR REPLACE keeps every grant; nothing else changes, and the answers are the same before and after, only
-- slower. tests/customer-store-quick.test.cjs applies it after the migration and checks both bodies and every answer.

create or replace function naturecare_private.store_card(p_card jsonb, p_line jsonb, p_hidden_offers jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select naturecare_private.store_card_before_deals(p_card, p_line, p_hidden_offers)
    || pg_catalog.jsonb_build_object('deals', naturecare_private.store_deals(p_card, p_hidden_offers))
$$;

create or replace function naturecare_private.showcase_lines(p_catalog jsonb, p_saved jsonb, p_prices jsonb, p_hidden jsonb,
  p_live_hidden jsonb, p_published boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare card jsonb; sku jsonb; head jsonb; skus jsonb; rows jsonb; out jsonb := '[]';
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
      saved := (p_saved ->> (sku ->> 'id'))::numeric;
      frozen := (p_prices ->> (sku ->> 'id'))::numeric;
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
    out := out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', card -> 'id', 'category_id', card -> 'category_id', 'status', status, 'live', any_live,
      'price', head -> 'price', 'max_profit', head -> 'max_profit', 'profit', head -> 'profit',
      'customer_price', head -> 'customer_price', 'published_profit', head -> 'published_profit',
      'live_price', head -> 'live_price', 'offer', card -> 'offer' is not null,
      'skus', case when total > 1 then rows else '[]'::jsonb end));
  end loop;
  return out;
end $$;
