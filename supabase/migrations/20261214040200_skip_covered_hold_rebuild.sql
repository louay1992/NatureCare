-- Preserve the original locking, FIFO and notice path for every shortage or open hold.
-- When no line can be short and no hold can be closed there is no transition to write.
-- Keep the existing function OID so callers and triggers retain the original ACL.
do $migration$
declare
  source text := pg_get_functiondef('naturecare_private.refresh_stock_holds(uuid,uuid[])'::regprocedure);
  anchor constant text := '  -- The orders this refresh can change:';
  fast_path constant text := $body$
  if not exists (select 1 from public.order_stock_holds h
                 where h.product_id=any(p_products) and h.resolved_at is null)
     and not exists (
       with positions as materialized (
         select sku,naturecare_private.stock_position(p_warehouse,sku) as pos
         from (select distinct unnest(p_products) as sku) products
       )
       select 1 from positions where
         (positions.pos->>'pending')::bigint > (positions.pos->>'on_hand')::bigint - (positions.pos->>'reserved')::bigint
           - naturecare_private.claims_uncovered(p_warehouse,sku)
           - naturecare_private.promised_packs(p_warehouse,sku)
     ) then return; end if;
$body$;
begin
  if strpos(source,anchor)=0 then raise exception 'Unexpected stock hold function body'; end if;
  execute replace(source,anchor,fast_path || anchor);
end $migration$;
