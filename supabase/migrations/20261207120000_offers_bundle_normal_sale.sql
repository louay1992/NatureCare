-- The paid pieces of a 1+1 or 2+1 offer are a normal sale (owner, 7 December 2026; docs/offers-free-pieces.ar.md).
--
-- The owner's decisions, which replace those of 20261207050000 for the paid pieces:
--  * the marketer sells each paid piece at its normal price (her supervisor's price plus her profit), with her profit
--    and her supervisor's margin;
--  * the sales manager and the deputy take their shares on it, and it earns its points and counts toward goals, during
--    the offer as after a removed gift;
--  * the marketer buys the paid pieces from her balance at her supervisor's price (the price with the margin), and the
--    captain's private sale keeps the profit he types on them;
--  * only the free piece earns nothing: no profit, no share and no points.
-- The same holds for the product that brings a gift (role 'trigger'): it already kept its price and profit, and now
-- earns its points too. A bundle still takes the place of a discount on its product (no stacking), and the administration's
-- direct order, which has no marketer, still sells the paid pieces at the console price.
begin;
set local lock_timeout = '5s';

create function naturecare_private.normal_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'bundle normal sale: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'bundle normal sale: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) The marketer's quote: the bundle line keeps her profit (it still takes no discount), then is stamped 'paid'.
select naturecare_private.normal_patch('naturecare_private.quote_order_before_basket(uuid,uuid,uuid,jsonb)'::regprocedure,
$x$it || '{"offer":false,"profit":0}'::jsonb$x$,
$x$it || '{"offer":false}'::jsonb$x$);
select naturecare_private.normal_patch('naturecare_private.quote_order_before_basket(uuid,uuid,uuid,jsonb)'::regprocedure,
$x$        ln := (ln - 'offer') || jsonb_build_object('profit', 0, 'price', ln -> 'admin_price', 'unit_price', ln -> 'admin_price',
          'supervisor_margin', 0, 'offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'price')::numeric));$x$,
$x$        ln := (ln - 'offer') || jsonb_build_object('offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'unit_price')::numeric));$x$);

-- 2) The personal balance order: the paid pieces at her buying price, with the shares of that price.
select naturecare_private.normal_patch('naturecare_private.personal_quote_before_basket(uuid,uuid,jsonb)'::regprocedure,
$x$        ln := (ln - 'offer') || jsonb_build_object('unit_price', ln -> 'admin_price', 'shares', '[]'::jsonb,
          'offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'unit_price')::numeric));$x$,
$x$        ln := (ln - 'offer') || jsonb_build_object('offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'unit_price')::numeric));$x$);

-- 3) The leaders' shares: none on a free piece only.
select naturecare_private.normal_patch('naturecare_private.snapshot_leader_shares()'::regprocedure,
$x$i.offer ->> 'role' in ('paid', 'free')$x$,
$x$i.offer ->> 'role' = 'free'$x$);

-- 4) Points and goals: the paid pieces of a bundle and the product that brings a gift count, like a basket's lines.
create or replace function naturecare_private.offer_counts(p_offer jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_offer is null or jsonb_typeof(p_offer) <> 'object' or coalesce(p_offer ->> 'role', '') in ('basket', 'paid', 'trigger')
$$;

-- 5) The catalogues (commerce_catalog, captain_catalog, personal_order_context): a product with a free offer keeps its
-- points, its point campaigns and its price.
create or replace function naturecare_private.with_free_offer(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when f is null then p else p || jsonb_build_object('free_offer', (f - 'remaining') || jsonb_build_object('remaining', f -> 'remaining')) end
  from (select naturecare_private.free_offer_for((p ->> 'id')::uuid) f) x
$$;

-- 6) The captain's private sale keeps the profit he types on the paid pieces (within the product's cap).
select naturecare_private.normal_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  if fre ->> 'kind' = 'bundle' then ofr := null; it.profit := 0; end if;$x$,
$x$  if fre ->> 'kind' = 'bundle' then ofr := null; end if;$x$);

drop function naturecare_private.normal_patch(regprocedure, text, text);

notify pgrst, 'reload schema';
commit;
