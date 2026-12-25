-- «طلباتي»: a card shows what is in the order (owner, 25 December 2026). The card gains `images`, one picture for
-- each line whose product has one, in the order of its names: the picture the order's own page already shows her
-- (customer_order_view, 20261222195000). Nothing else of the card changes, and an app that does not know them ignores them.
-- The function keeps its grants (create or replace): it is called by customer_my_orders and customer_order_view only.
begin;
create or replace function naturecare_private.customer_order_card(o public.orders)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare stage text := naturecare_private.customer_order_stage(o); tab text := naturecare_private.customer_order_tab(o.status);
  f naturecare_private.order_followups; summary jsonb; images jsonb; refunded numeric := naturecare_private.order_customer_returned(o);
begin
  if stage in ('scheduled','postponed') then f := naturecare_private.customer_order_window(o.id); end if;
  select pg_catalog.jsonb_build_object('pieces', coalesce(sum(i.qty), 0)::integer, 'lines', count(*)::integer,
      'names', coalesce(pg_catalog.jsonb_agg(p.name order by i.qty desc, p.name) filter (where p.id is not null), '[]'::jsonb)),
      coalesce(pg_catalog.jsonb_agg(v.src order by i.qty desc, p.name) filter (where v.src is not null), '[]'::jsonb)
    into summary, images from public.order_items i left join public.products p on p.id = i.product_id
      left join lateral (select coalesce(m.thumb_url, m.url) src from public.product_media m where m.product_id = i.product_id
        and m.kind = 'image' order by (m.role = 'card') desc, m.position, m.id limit 1) v on true
    where i.order_id = o.id;
  return pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at,
    'stage', stage, 'stage_label', naturecare_private.customer_stage_label(stage), 'tab', tab,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at, o.status_at, o.created_at),
    'total', o.total, 'net', o.total - refunded,
    'returns', case when o.status = 'returned' then 'full' when refunded > 0 then 'partial' else 'none' end,
    'partly_returned', o.status = 'delivered' and refunded > 0,
    'appointment', case when f.id is not null then pg_catalog.jsonb_build_object(
      'kind', case when f.confirmed then 'confirmed' else 'proposed' end, 'from', f.deliver_from, 'to', f.deliver_to) end,
    'summary', summary, 'images', images);
end $$;
commit;
