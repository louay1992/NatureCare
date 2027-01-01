-- Guest stock is optional on older servers. Checkout retains its own order verification.
drop function if exists public.customer_store_stock(text, uuid);
notify pgrst, 'reload schema';
