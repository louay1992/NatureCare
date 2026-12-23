-- The shell of the marketer app asks for the balance purchase context at every opening and at every wallet change, only to
-- know whether «طلب لنفسي» is open, for which team, and which offers to show. personal_order_context also builds every
-- product with its price for the team, and every area: about 0.4 s of one core and 1.7 MB of JSON for each opening
-- (load test of 23 December 2026, docs/perf/scale-review-2026-12.ar.md).
--
-- personal_order_access is the same document without `products` and `areas`: tests/personal-order-access.test.cjs compares
-- every other key and every refusal. The cart and the personal shop, which need the products, keep the full one.
-- p_supervisor: a supervisor's own sale, on her primary team (supervisor_personal_order_context).
--
-- An added read; nothing that exists changes. Rollback: drop function public.personal_order_access(boolean); an app that
-- does not find it (PGRST202) reads the full context as before.
begin;
create or replace function public.personal_order_access(p_supervisor boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p_team uuid := case when p_supervisor then (naturecare_private.supervisor_sale_team()).id end;
  a naturecare_private.staff_accounts := naturecare_private.personal_actor();
  marketer boolean := a.role = 'marketer';
  teams jsonb; t public.sales_teams;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name, x.id), '[]') into teams
    from naturecare_private.personal_teams() x;
  select x.* into t from naturecare_private.personal_teams() x where p_team is null or x.id = p_team limit 1;
  if p_team is not null and t.id is null then raise exception 'الفريق غير متاح لحسابك'; end if;
  return jsonb_build_object('enabled', (select s.personal_orders_enabled from public.commerce_settings s where s.id),
    'name', a.name, 'phone', a.phone, 'role', a.role, 'teams', teams, 'team_id', t.id,
    'available', naturecare_private.ledger_balance(a.user_id),
    'held', coalesce((select sum(o.amount) from naturecare_private.personal_orders o where o.buyer_id = a.user_id and o.state = 'held'), 0),
    'basket_offers', naturecare_private.basket_tiers('personal'),
    -- The offers of personal_order_context (20261207140000 and later), key for key.
    'offers', coalesce((select jsonb_agg(x.e order by x.k, x.name, x.n, x.created_at, x.id) from (
      select 1 k, ''::text name, f.min_total n, f.created_at, f.id, jsonb_build_object('id', f.id, 'title', f.title, 'label', f.title,
          'scope', 'order', 'min', f.min_total, 'kind', coalesce(f.discount_type, 'none'), 'value', coalesce(f.discount_value, 0),
          'free_delivery', f.free_delivery, 'gift', f.gift_product_id is not null, 'ends_at', f.ends_at) e
        from public.product_offers f
        where f.kind = 'basket' and 'personal' = any(f.channels) and (f.discount_type is not null or f.free_delivery)
          and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
          and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
      union all
      select 2, p.name, f.min_qty, f.created_at, f.id, jsonb_build_object('id', f.id, 'title', f.title, 'label', f.title,
          'scope', 'product', 'product_id', p.id, 'product_name', p.name, 'min_qty', f.min_qty, 'kind', f.discount_type,
          'value', f.discount_value, 'free_delivery', false, 'ends_at', f.ends_at, 'price', m.price, 'regular_price', m.regular)
        from public.product_offers f
          join public.products p on p.id = any(f.product_ids) and p.active and p.app_published and p.archived_at is null
          cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, p.price) price) y
          cross join lateral (select case when marketer then naturecare_private.team_margin(t.id, p.id) end margin) g
          cross join lateral (select case when marketer then naturecare_private.supervisor_unit_price(y.price, g.margin) else y.price end price,
            case when marketer then naturecare_private.supervisor_unit_price(p.price, g.margin) else p.price end regular) m
        where f.kind = 'discount' and f.min_qty is not null and 'personal' = any(f.channels)
          and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and y.price > 0
          and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
          and (not marketer or m.price is not null)) x), '[]'::jsonb));
end $$;
revoke all on function public.personal_order_access(boolean) from public, anon;
grant execute on function public.personal_order_access(boolean) to authenticated;
commit;
