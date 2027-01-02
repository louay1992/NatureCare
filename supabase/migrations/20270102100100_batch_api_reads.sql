begin;

-- Only the owner's comparison uses this projection. The single-order investigator and
-- supply drafts still read admin_ai_order_snapshot. No payment, address or note is needed
-- to build the comparison's lead and evidence titles. Preserve slots for missing records.
create function public.admin_ai_compare_orders(p_refs text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_access()->>'is_owner' is distinct from 'true' then
    raise exception 'غير مسموح' using errcode = '42501';
  end if;
  if array_ndims(p_refs) is distinct from 1 or cardinality(p_refs) not between 2 and 3 then
    raise exception 'المقارنة لطلبين أو ثلاثة' using errcode = '22023';
  end if;

  return (
    with refs as (
      select pos,
        case when ref ~* '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$' then ref::uuid end as id,
        case when ref ~ '^[0-9]{1,19}$' then
          case when ref::numeric <= 9223372036854775807 then ref::bigint end end as number
      from unnest(p_refs) with ordinality as requested(ref, pos)
    ), matches as (
      select r.pos, o.id, o.order_no, o.status, o.captain_id, o.fulfillment_type, o.shipping_stage
      from refs r left join public.orders o on o.id = r.id or o.order_no = r.number
    ), targets as (
      select distinct id, captain_id, status from matches where id is not null
    ), followups as (
      select distinct on (f.order_id) f.order_id, f.kind, f.confirmed
      from targets t join naturecare_private.order_followups f on f.order_id = t.id and f.captain_id = t.captain_id
      where t.status not in ('delivered', 'cancelled', 'returned') and f.status = 'open'
      order by f.order_id, (f.kind = 'postpone') desc, f.due_at, f.id
    ), decisions as (
      select distinct on (d.order_id) d.order_id, d.id
      from targets t join naturecare_private.order_decisions d on d.order_id = t.id and d.captain_id = t.captain_id
      where t.status not in ('delivered', 'cancelled', 'returned') and d.status = 'open'
      order by d.order_id, d.created_at, d.id
    ), holds as (
      select h.order_id, jsonb_agg(jsonb_build_object(
        'product', p.name, 'warehouse', w.name, 'short', h.short, 'eta', h.eta
      ) order by h.warehouse_id, p.name, p.id) as items
      from targets t join naturecare_private.stock_holds_open h on h.order_id = t.id
      join public.products p on p.id = h.product_id
      join public.warehouses w on w.id = h.warehouse_id
      group by h.order_id
    ), reservations as (
      select s.order_id, sum(s.qty) as units
      from targets t join public.stock_reservations s on s.order_id = t.id group by s.order_id
    )
    select jsonb_agg(case when m.id is not null then jsonb_build_object(
      'id', m.id, 'number', m.order_no::text, 'status', m.status, 'assigned', m.captain_id is not null,
      'type', m.fulfillment_type, 'shipping_stage', m.shipping_stage,
      'decision', case when d.id is not null then jsonb_build_object('id', d.id) end,
      'followup', case when f.order_id is not null then jsonb_build_object('kind', f.kind, 'confirmed', f.confirmed) end,
      'holds', coalesce(h.items, '[]'::jsonb), 'reserved', jsonb_build_object('units', coalesce(s.units, 0))
    ) end order by m.pos)
    from matches m
    left join followups f on f.order_id = m.id
    left join decisions d on d.order_id = m.id
    left join holds h on h.order_id = m.id
    left join reservations s on s.order_id = m.id
  );
end $$;
revoke all on function public.admin_ai_compare_orders(text[]) from public, anon, service_role;
grant execute on function public.admin_ai_compare_orders(text[]) to authenticated;

-- Same owner, eligibility and expiry as ads_meta_candidate. Read only the chosen
-- assets from one ready attempt. Each attach still rechecks its own live grant.
create function public.ads_meta_candidates(p_owner uuid, p_attempt uuid, p_keys text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(asset - 'url' - 'pictureUrl' order by array_position(p_keys, asset->>'key')), '[]'::jsonb)
  from naturecare_private.ads_meta_attempts a
  cross join lateral jsonb_array_elements(a.assets) as entries(asset)
  where a.id = p_attempt and a.owner_id = p_owner and a.status = 'ready' and a.expires_at > now()
    and array_ndims(p_keys) = 1 and cardinality(p_keys) between 1 and 2
    and asset->>'key' = any(p_keys) and (select public.ads_meta_eligible(p_owner))
$$;
revoke all on function public.ads_meta_candidates(uuid,uuid,text[]) from public, anon, authenticated;
grant execute on function public.ads_meta_candidates(uuid,uuid,text[]) to service_role;

commit;
