-- «يظهر في تطبيق الزبون» (docs/customer-app-plan.ar.md §5.6; the owner, 17 December 2026): the console may keep one of
-- NatureCare's offers out of the customer app. Such an offer is not named in the customer's store, not in her seller's
-- showcase (its customer prices and its list of NatureCare's offers), and not applied to the customer's quote or order.
-- The sellers' own orders, the console's preview and the reports keep it as they were.
--
-- * product_offers.customer_app, true unless the console turns it off (admin_offer_customer_app, as «يظهر عند كل
--   المسوّقات» has admin_offer_everywhere).
-- * The customer app's offers: while her store or her seller's showcase is read (storefront_catalog, now the customer
--   catalogue) and while her quote is priced (customer_channel(), 20261216130000), an offer kept out covers no product
--   (offer_covers, which every product offer reads) and no bundle (combo_offers).
-- * The sellers' own catalogue is seller_catalog, the catalogue as it was: commerce_catalog, supervisor_storefront_catalog
--   and marketer_save_profit (her profit ceiling) read it.

alter table public.product_offers add column customer_app boolean not null default true;

-- 1. Whether the offers read now are the customer app's.
create function naturecare_private.customer_app_offers() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.current_setting('naturecare.offer_audience', true), '') = 'customer_app'
    or naturecare_private.customer_channel()
$$;

-- 2. An offer kept out of the customer app covers nothing there.
alter function naturecare_private.offer_covers(public.product_offers, public.products) rename to offer_covers_before_customer_app;
create function naturecare_private.offer_covers(f public.product_offers, p public.products) returns boolean
language sql stable security definer set search_path = '' as $$
  select (f.customer_app or not naturecare_private.customer_app_offers())
    and naturecare_private.offer_covers_before_customer_app(f, p)
$$;

alter function naturecare_private.combo_offers(text) rename to combo_offers_before_customer_app;
create function naturecare_private.combo_offers(p_channel text default 'customer') returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not naturecare_private.customer_app_offers() then naturecare_private.combo_offers_before_customer_app(p_channel)
    else coalesce((select pg_catalog.jsonb_agg(x.j order by x.n)
      from pg_catalog.jsonb_array_elements(naturecare_private.combo_offers_before_customer_app(p_channel)) with ordinality x(j, n)
      where exists (select 1 from public.product_offers f where f.id::text = x.j ->> 'id' and f.customer_app)), '[]'::jsonb) end
$$;

-- 3. The sellers' own catalogue, as it was, and the customer catalogue read in the customer app's context.
alter function naturecare_private.storefront_catalog() rename to seller_catalog;
create function naturecare_private.storefront_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare was text := coalesce(pg_catalog.current_setting('naturecare.offer_audience', true), ''); r jsonb;
begin
  perform pg_catalog.set_config('naturecare.offer_audience', 'customer_app', true);
  r := naturecare_private.seller_catalog();
  perform pg_catalog.set_config('naturecare.offer_audience', was, true);
  return r;
end $$;

-- Unchanged from 20261214100000_supervisor_storefront_catalog.sql but for the catalogue they read.
create or replace function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
  return naturecare_private.seller_catalog();
end $$;

create or replace function public.supervisor_storefront_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return naturecare_private.seller_catalog() || jsonb_build_object('team_id', t.id, 'team', t.name);
end $$;

create or replace function public.marketer_save_profit(p_product uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; ceiling numeric;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_amount is null then
    if me is not null then
      delete from naturecare_private.supervisor_saved_profits where user_id = me and product_id = p_product;
    else
      delete from naturecare_private.marketer_saved_profits where membership_id = member and product_id = p_product;
    end if;
    return;
  end if;
  select (sku ->> 'max_profit')::numeric into ceiling
  from jsonb_array_elements(naturecare_private.seller_catalog() -> 'products') card
  cross join lateral jsonb_array_elements(coalesce(card -> 'options', jsonb_build_array(card))) sku
  where sku ->> 'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  if me is not null then
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount)
    values (me, p_product, p_amount)
    on conflict (user_id, product_id) do update set amount = excluded.amount;
  else
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount)
    values (member, p_product, p_amount)
    on conflict (membership_id, product_id) do update set amount = excluded.amount;
  end if;
end $$;

-- 4. The console: the offer says it, and turns it on or off.
alter function naturecare_private.offer_json(public.product_offers) rename to offer_json_before_customer_app;
create function naturecare_private.offer_json(f public.product_offers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.offer_json_before_customer_app(f) || pg_catalog.jsonb_build_object('customer_app', f.customer_app)
$$;

create function public.admin_offer_customer_app(p_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  update public.product_offers set customer_app = coalesce(p_on, true), updated_at = now() where id = p_id returning * into f;
  if f.id is null then raise exception 'العرض غير موجود'; end if;
  return naturecare_private.offer_json(f);
end $$;

revoke all on function naturecare_private.customer_app_offers(), naturecare_private.offer_covers(public.product_offers, public.products),
  naturecare_private.offer_covers_before_customer_app(public.product_offers, public.products), naturecare_private.combo_offers(text),
  naturecare_private.combo_offers_before_customer_app(text), naturecare_private.storefront_catalog(), naturecare_private.seller_catalog(),
  naturecare_private.offer_json(public.product_offers), naturecare_private.offer_json_before_customer_app(public.product_offers)
  from public, anon, authenticated;
revoke all on function public.admin_offer_customer_app(uuid, boolean) from public, anon;
grant execute on function public.admin_offer_customer_app(uuid, boolean) to authenticated;
