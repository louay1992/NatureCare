-- The catalogue centre tables (collections, collection items, related products) follow the owner runtime rule like
-- every other business table: when the owner turns the runtime off, signed-in users can neither read nor write them.
do $$ declare t text; begin
  foreach t in array array['product_collections', 'product_collection_items', 'product_relations'] loop
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;
