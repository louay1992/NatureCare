-- A seller's gift stays within her profit (the owner, 17 December 2026): «ما بصير ينعمل عرض بمبلغ سالب». A gift whose
-- company price is more than her profit on the pieces the customer pays for is never offered: it is checked as
-- gift_over_profit, kept back from her published store like a discount deeper than her profit (too_deep), and so never
-- reaches her customer's store, quote or order (they read the same checks, 20261216150000). It holds again by itself once
-- her profit or the gift's price brings it within. 1+1 to 3+1 stay as they were: their free piece may come out of her
-- profit on the rest of the order (needs_order_profit).
--
-- Unchanged otherwise from 20261216000000_showcase_offers.sql.
create or replace function naturecare_private.showcase_offer_checks(p_offers jsonb, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare out jsonb := '[]'; o jsonb; l jsonb; sku jsonb; price numeric; profit numeric; cut numeric; row_out jsonb;
  status text; buy integer; free_cost numeric;
begin
  for o in select value from pg_catalog.jsonb_array_elements(coalesce(p_offers, '[]')) loop
    select e into l from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]')) e where e ->> 'id' = o ->> 'product_id';
    price := (l ->> 'customer_price')::numeric;
    profit := (l ->> 'profit')::numeric;
    row_out := pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind', 'product_id', o -> 'product_id',
      'customer_price', price, 'profit', profit);
    status := null;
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
      free_cost := case when o ->> 'kind' = 'gift' then (select (e ->> 'price')::numeric from pg_catalog.jsonb_array_elements(p_lines) e
        where e ->> 'id' = o ->> 'gift_product_id') else (l ->> 'price')::numeric end;
      row_out := row_out || pg_catalog.jsonb_build_object('pieces', buy + 1, 'offer_price', price * buy, 'free_cost', free_cost,
        'profit_after', profit * buy - free_cost);
      if profit * buy - free_cost < 0 then
        -- A gift never goes below her profit on the paid pieces; 1+1 to 3+1 may take the rest of the order's profit.
        status := case when o ->> 'kind' = 'gift' then 'gift_over_profit' else 'needs_order_profit' end;
      end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; end if;
    out := out || pg_catalog.jsonb_build_array(row_out || pg_catalog.jsonb_build_object('status', coalesce(status, 'ok')));
  end loop;
  return out;
end $$;
