-- The team price is distinct from a supervisor's own sale. Review one specific team,
-- including the effect of inherited rates and exceptions, before committing a change.
-- Base prices only (no promotion, marketer profit or delivery). One row per product
-- family. The existing family triggers mirror an exception to its options.
create function public.supervisor_team_pricing(p_team uuid, p_scope text, p_products uuid[], p_margin numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.sales_teams := naturecare_private.my_team(p_team);
  s public.commerce_settings;
  r jsonb;
  lines jsonb;
  proposed numeric;
begin
  if p_scope is null or p_scope not in ('limits','catalog','default','selected','inherit') then
    raise exception 'حدّدي طريقة التسعير';
  end if;
  select * into s from public.commerce_settings where id;
  if not found then raise exception 'لم تحدّد الإدارة حدود الهامش بعد'; end if;
  r := jsonb_build_object('team_id', t.id, 'team', t.name, 'scope', p_scope, 'margin', t.default_margin,
    'min', s.supervisor_min, 'max', s.supervisor_max);
  if p_scope = 'limits' then return r; end if;
  if p_scope in ('selected','inherit') then
    if coalesce(cardinality(p_products), 0) not between 1 and 1000 then raise exception 'اختاري من منتج إلى 1000 منتج'; end if;
  elsif p_products is not null then
    raise exception 'راجعي المنتجات المختارة';
  end if;
  if p_scope in ('inherit','catalog') and p_margin is not null then raise exception 'راجعي طريقة التسعير'; end if;
  proposed := case when p_scope = 'inherit' then t.default_margin else p_margin end;
  if p_scope <> 'catalog' and (proposed is null or proposed not between s.supervisor_min and s.supervisor_max
      or round(proposed, 2) <> proposed) then
    raise exception 'الهامش خارج حدود الإدارة أو يتجاوز منزلتين عشريتين';
  end if;

  -- Include rates that fell outside the limits so the supervisor can correct them.
  -- No displayable price until the rate is back in range. The default preview shows
  -- only the products that follow it; exceptional rates are never reset by this path.
  -- A family can have a hidden root and other published options. Include
  -- the membership of the family in the optimistic revision, not just its name.
  with visible as (
    select coalesce(p.family_id, p.id) root, jsonb_agg(p.id order by p.id) members
    from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.active and p.app_published and p.marketer_profit_cap is not null and p.archived_at is null
    group by coalesce(p.family_id, p.id)
  ), catalog as (
    select p.id, coalesce(p.family_name, p.name) as title, p.category_id, c.name as category, v.members,
      p.price as base, m.margin is not null as custom, coalesce(m.margin, t.default_margin) as rate,
      p.option_name is not null as family
    from visible v join public.products p on p.id = v.root
    join public.product_categories c on c.id = p.category_id
    left join public.team_product_margins m on m.team_id = t.id and m.product_id = p.id
    where p.family_id is null and (p_products is null or p.id = any(p_products))
      and (p_scope <> 'default' or m.margin is null)
      and (p_scope <> 'inherit' or m.margin is not null)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'name', title, 'category', category, 'category_id', category_id, 'members', members, 'family', family, 'base', base,
    'custom', custom, 'margin', rate,
    'before', case when rate between s.supervisor_min and s.supervisor_max then round(base * (1 + rate / 100), 2) end,
    'after', round(base * (1 + proposed / 100), 2))
    order by title, id), '[]'::jsonb) into lines from catalog;

  if p_products is not null and jsonb_array_length(lines) <> cardinality(p_products) then
    raise exception 'تغيّرت قائمة المنتجات أو الهوامش، حدّثيها ثم اختاري من جديد';
  end if;
  r := r || jsonb_build_object('proposed', round(proposed, 2), 'products', lines);
  -- An optimistic version, never an authorization token. The write checks the role,
  -- exact selection, scope, prices, limits and result again under the pricing lock.
  return r || jsonb_build_object('revision', md5(r::text));
end $$;

create function public.supervisor_apply_pricing(p_team uuid, p_scope text, p_products uuid[], p_margin numeric, p_revision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare review jsonb;
begin
  if p_scope is null or p_scope not in ('default','selected','inherit') then raise exception 'حدّدي طريقة التسعير'; end if;
  perform naturecare_private.my_team(p_team);
  perform pg_advisory_xact_lock(61372, 1);
  perform 1 from public.sales_teams where id = p_team for update;
  perform 1 from public.commerce_settings where id for share;
  -- Keep the selected parent products in the same family between review and save.
  if p_scope <> 'default' then
    if coalesce(cardinality(p_products), 0) not between 1 and 1000 then raise exception 'اختاري من منتج إلى 1000 منتج'; end if;
    perform 1 from public.products where id = any(p_products) order by id for share;
  end if;
  review := public.supervisor_team_pricing(p_team, p_scope, p_products, p_margin);
  if p_revision is null or p_revision is distinct from (review ->> 'revision') then
    raise exception 'تغيّر التسعير منذ المعاينة، راجعي الأسعار الجديدة قبل الحفظ';
  end if;
  if p_scope = 'default' then
    -- commerce_set_margins(team, NULL, ...) would erase *all* exceptions.
    perform public.staff_set_default_margin(p_team, p_margin);
  elsif p_scope = 'selected' then
    perform public.commerce_set_margins(p_team, p_products, p_margin);
  else
    delete from public.team_product_margins where team_id = p_team and product_id = any(p_products);
  end if;
  return jsonb_build_object('team_id', p_team, 'scope', p_scope, 'revision', p_revision, 'margin', review -> 'proposed');
end $$;

-- Details of an order preventing a transfer. The list alone never grants access:
-- the current member and the order's team of origin must both be supervised by her.
create function public.supervisor_transfer_order(p_member uuid, p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships; o public.orders; t public.sales_teams; reason text;
begin
  select * into m from public.marketer_memberships where id = p_member;
  perform naturecare_private.my_team(m.team_id);
  select * into o from public.orders where id = p_order and membership_id = m.id;
  t := naturecare_private.my_team(o.origin_team_id);
  reason := naturecare_private.order_open_reason(o);
  if reason is null then raise exception 'أُغلق الطلب، أعيدي فحص النقل'; end if;
  return jsonb_build_object('order_no', o.order_no, 'status', o.status, 'reason', reason, 'created_at', o.created_at,
    'team', t.name, 'total', o.total, 'shipping', o.fulfillment_type = 'shipping',
    'waiting', exists (select 1 from public.order_supply_claims c where c.order_id = o.id and c.status = 'open'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(s.product_name, p.name), 'qty', i.qty)
        order by i.id)
      from public.order_items i join public.products p on p.id = i.product_id
        left join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id), '[]'::jsonb));
end $$;

revoke all on function public.supervisor_team_pricing(uuid,text,uuid[],numeric),
  public.supervisor_apply_pricing(uuid,text,uuid[],numeric,text), public.supervisor_transfer_order(uuid,uuid) from public, anon;
grant execute on function public.supervisor_team_pricing(uuid,text,uuid[],numeric),
  public.supervisor_apply_pricing(uuid,text,uuid[],numeric,text), public.supervisor_transfer_order(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
