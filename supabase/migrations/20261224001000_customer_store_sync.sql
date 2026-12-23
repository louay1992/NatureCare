-- The store's conditional read (docs/customer-store-cache.ar.md): a device that kept a seller's store asks with the hash
-- of the answer it holds. The server computes the store of this moment exactly as customer_store does, and compares:
--   {status: same, hash}        nothing a customer sees has changed; the device goes on with its copy
--   {status: open, ..., hash}   the whole store, with the hash to ask with next time
--   the other answers           (not_found, closed, paused) as customer_store gives them
-- The hash is of the whole answer, so no price, offer, stock or arrangement change can be missed, and no cache, trigger
-- or list of dependencies stands between a change and the customer. It saves the transfer, not the computation.
--
-- It runs with the caller's own rights and only calls customer_store, which every installed store keeps using as it is.
create function public.customer_store_sync(p_code text, p_known text default null) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare r jsonb := public.customer_store(p_code); h text;
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  h := pg_catalog.md5(r::text);
  if p_known = h then return pg_catalog.jsonb_build_object('status', 'same', 'hash', h); end if;
  return r || pg_catalog.jsonb_build_object('hash', h);
end $$;
revoke all on function public.customer_store_sync(text, text) from public;
grant execute on function public.customer_store_sync(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
