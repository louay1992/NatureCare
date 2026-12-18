-- No offer of a seller's may leave her below zero, whatever it is (the owner, 17 December 2026): «ما بصير المسوقة تعمل
-- أي عرض يخلي رصيدها سالب شو ما كان». A discount deeper than her profit was already kept back (too_deep) and a gift
-- dearer than her profit on the paid pieces too (gift_over_profit, 20261217150000). Now 1+1 to 3+1 likewise: a free piece
-- whose company price is more than her profit on the pieces the customer pays for is checked as free_over_profit, kept
-- back from her published store, and never reaches her customer's store, quote or order. Nothing of hers takes the rest
-- of an order's profit any more; the order's own shortage check stays as a last guard.
--
-- Unchanged otherwise from 20261217150000_showcase_gift_within_profit.sql.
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
      -- Never below her profit on the paid pieces, a gift or a free piece of the same product.
      if profit * buy - free_cost < 0 then
        status := case when o ->> 'kind' = 'gift' then 'gift_over_profit' else 'free_over_profit' end;
      end if;
    end if;
    -- An offer on a product her customers do not see waits for it, whatever its numbers say.
    if coalesce(l ->> 'status', '') not in ('ready', 'partial') or price is null then status := 'not_visible'; end if;
    if (o ->> 'ends_at')::timestamptz <= pg_catalog.now() then status := 'ended'; end if;
    out := out || pg_catalog.jsonb_build_array(row_out || pg_catalog.jsonb_build_object('status', coalesce(status, 'ok')));
  end loop;
  return out;
end $$;
