-- A catalogue reads one committed tier version per layer. Arithmetic is identical
-- to customer_band_rate / marketer_limited_ceiling. No cross-request caching:
-- the next read uses the newest visible revision. Sales checks stay unchanged.
create function naturecare_private.catalogue_band_value(price_in numeric, p_bands jsonb, p_limit boolean)
returns numeric language plpgsql immutable parallel safe set search_path = '' as $$
declare band jsonb; rate_pct numeric;
begin
  if price_in is null then return null; end if;
  if p_limit and price_in <= 0 then return 0; end if;
  for i in 0..coalesce(jsonb_array_length(p_bands),0)-1 loop
    band := p_bands -> i;
    if band ->> 'until' is null or price_in <= (band ->> 'until')::numeric then
      rate_pct := (band ->> 'rate')::numeric;
      if rate_pct is null or rate_pct not between 0 and 1000 then raise exception 'نسبة شريحة غير صالحة'; end if;
      if not p_limit then return rate_pct; end if;
      return least(greatest(0,9999999999.99-price_in),case when rate_pct>0 then trunc(price_in*rate_pct/100,2) end);
    end if;
  end loop;
  raise no_data_found;
end $$;
revoke all on function naturecare_private.catalogue_band_value(numeric,jsonb,boolean) from public,anon,authenticated;

-- Fail closed if a subsequent edit changed any targeted expression. In particular
-- both the full and subset paths of the first function must be patched together.
do $patch$
declare change record; src text;
begin
  for change in select * from (values
    ('public.commerce_catalog_before_club()'::regprocedure,
      $old$declare member uuid:=$old$,
      $new$declare batch_bands jsonb := (select bands from naturecare_private.marketer_tier_versions order by revision desc limit 1);
  member uuid:=$new$,1),
    ('public.commerce_catalog_before_club()'::regprocedure,
      $old$naturecare_private.customer_band_rate(p.team_price)$old$,
      $new$naturecare_private.catalogue_band_value(p.team_price,batch_bands,false)$new$,2),
    ('public.commerce_catalog_before_club()'::regprocedure,
      $old$naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id)$old$,
      $new$naturecare_private.catalogue_band_value(p.team_price,batch_bands,true)$new$,2),
    ('public.commerce_catalog_before_options()'::regprocedure,
      $old$declare doc jsonb :=$old$,
      $new$declare batch_bands jsonb := (select bands from naturecare_private.marketer_tier_versions order by revision desc limit 1);
  doc jsonb :=$new$,1),
    ('public.commerce_catalog_before_options()'::regprocedure,
      $old$naturecare_private.marketer_ceiling(b, (p ->> 'profit_cap')::numeric, (p ->> 'id')::uuid)$old$,
      $new$naturecare_private.catalogue_band_value(b,batch_bands,true)$new$,1),
    ('public.supervisor_sale_catalog()'::regprocedure,
      $old$declare t public.sales_teams := naturecare_private.supervisor_sale_team();$old$,
      $new$declare t public.sales_teams := naturecare_private.supervisor_sale_team();
  batch_bands jsonb := (select bands from naturecare_private.marketer_tier_versions order by revision desc limit 1);$new$,1),
    ('public.supervisor_sale_catalog()'::regprocedure,
      $old$naturecare_private.customer_band_rate(p.price)$old$,
      $new$naturecare_private.catalogue_band_value(p.price,batch_bands,false)$new$,1),
    ('public.supervisor_sale_catalog()'::regprocedure,
      $old$naturecare_private.marketer_ceiling(p.price,p.marketer_profit_cap,p.id)$old$,
      $new$naturecare_private.catalogue_band_value(p.price,batch_bands,true)$new$,1)
  ) as patches(fn,marker,replacement,expected) loop
    src := pg_get_functiondef(change.fn);
    if length(src)-length(replace(src,change.marker,'')) <> change.expected*length(change.marker) then
      raise exception 'Unexpected catalogue definition in %', change.fn;
    end if;
    execute replace(src,change.marker,change.replacement);
  end loop;
end $patch$;
