-- Captain stock from the server (owner batch, item 6). The stock screen no longer pages, searches and filters the whole
-- warehouse in the phone: the server answers one page of 50 with the totals, the per-state counts, the categories
-- and, when the captain groups by category, each group's size. A second read lists one product's movements in his
-- warehouse (what came in or went out, with the order, invoice or transfer behind it). Both read the captain's own
-- warehouse only (public.my_captain_id()) and change nothing. The app keeps the snapshot list, read-only, when it is
-- offline or the server does not have these functions yet.
begin;
set local lock_timeout='5s';

create function public.captain_stock_page(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me uuid := public.my_captain_id(); wh uuid; low integer; size constant integer := 50;
  f jsonb := case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end;
  q text := lower(left(btrim(coalesce(f->>'search','')),120));
  typed text := lower(coalesce(naturecare_private.clean_barcode(left(f->>'search',120)),''));
  code text := naturecare_private.clean_barcode(left(f->>'barcode',80));
  cat text := nullif(f->>'category','');
  st text := coalesce(nullif(f->>'state',''),'all');
  grouped boolean := coalesce(f->>'grouped','false') = 'true';
  start integer := greatest(0,coalesce(p_offset,0));
  result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if st not in ('all','low','out','reserved') then raise exception 'حالة المخزون غير معروفة'; end if;
  -- A category that no longer exists (or a name the offline list remembered) filters nothing.
  if cat is not null and cat <> 'none' and not exists (select 1 from public.product_categories c where c.id::text = cat) then
    cat := null;
  end if;
  select warehouse_id into wh from public.captains where id = me;
  low := naturecare_private.inventory_threshold();
  with reserved as (
    select r.product_id, sum(r.qty) qty from public.stock_reservations r where r.warehouse_id = wh group by r.product_id
  ), rated as (
    select s.product_id, p.name, p.barcode, p.category_id, c.name category, s.qty on_hand, coalesce(r.qty,0) reserved,
      greatest(0, s.qty - coalesce(r.qty,0)) available,
      case when s.qty - coalesce(r.qty,0) <= 0 then 'out' when s.qty - coalesce(r.qty,0) <= low then 'low' else 'ok' end state,
      c.image_url category_image
    from public.stock s join public.products p on p.id = s.product_id
    left join public.product_categories c on c.id = p.category_id
    left join reserved r on r.product_id = s.product_id
    where s.warehouse_id = wh
  ), searched as (
    select * from rated
    where (code is null or barcode = code)
      and (q = '' or strpos(lower(name), q) > 0 or (typed <> '' and strpos(lower(coalesce(barcode,'')), typed) > 0))
  ), in_category as (
    select * from searched
    where cat is null or (cat = 'none' and category_id is null) or category_id::text = cat
  ), matching as (
    select * from in_category where st = 'all' or (st = 'reserved' and reserved > 0) or st = state
  ), ordered as (
    select *, row_number() over (order by
      case when grouped then category end nulls last,
      case state when 'out' then 0 when 'low' then 1 else 2 end, name, product_id) rn
    from matching
  )
  select jsonb_build_object('schema',1,'page_size',size,'offset',start,'low',low,
    'total',(select count(*) from matching),
    -- The state tabs count what the search and the category leave, whatever state is chosen.
    'counts',(select jsonb_build_object('all',count(*),'low',count(*) filter (where state = 'low'),
      'out',count(*) filter (where state = 'out'),'reserved',count(*) filter (where reserved > 0)) from in_category),
    -- The category chips count the whole warehouse, so they stay put while the captain searches.
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',g.category_id,'name',g.category,'total',g.n)
        order by g.category is null, g.category)
      from (select category_id, category, count(*) n from rated group by category_id, category) g),'[]'::jsonb),
    'groups',case when grouped then coalesce((select jsonb_agg(jsonb_build_object('id',g.category_id,'name',g.category,'total',g.n,
        'attention',g.attention) order by g.category is null, g.category)
      from (select category_id, category, count(*) n, count(*) filter (where state <> 'ok') attention
        from matching group by category_id, category) g),'[]'::jsonb) end,
    -- A scanned code that is no product of this warehouse still names the product, if it is in the catalogue.
    'match',case when code is not null then (select jsonb_build_object('id',p.id,'name',p.name) from public.products p
      where p.barcode = code) end,
    'rows',coalesce((select jsonb_agg(jsonb_build_object('product_id',o.product_id,'name',o.name,'barcode',o.barcode,
        'category_id',o.category_id,'category',o.category,'on_hand',o.on_hand,'reserved',o.reserved,'available',o.available,
        'state',o.state,'image',coalesce((select coalesce(v.thumb_url,v.url) from public.product_media v
          where v.product_id = o.product_id and v.kind = 'image' order by (v.role = 'card') desc, v.position, v.id limit 1),
          o.category_image)) order by o.rn)
      from (select * from ordered order by rn offset start limit size) o),'[]'::jsonb))
  into result;
  return result;
end $$;

create function public.captain_stock_movements(p_product uuid, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); wh uuid; size constant integer := 30; start integer := greatest(0,coalesce(p_offset,0));
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_product is null then raise exception 'اختر منتجاً'; end if;
  select warehouse_id into wh from public.captains where id = me;
  return (with mine as (
    select m.id, m.kind, m.qty, m.qty_before, m.qty_after, m.created_at, m.note, o.order_no,
      i.invoice_no, t.transfer_no, pt.transfer_no peer_no,
      case when pt.id is null then null when m.warehouse_id = pt.destination_id then pt.sender_name else pt.receiver_name end peer_name
    from public.stock_movements m
    left join public.orders o on o.id = m.order_id
    left join naturecare_private.inventory_invoices i on i.id = m.inventory_invoice_id
    left join public.stock_transfers t on t.id = m.stock_transfer_id
    left join naturecare_private.peer_transfers pt on pt.id = m.peer_transfer_id
    where m.warehouse_id = wh and m.product_id = p_product
  )
  select jsonb_build_object('schema',1,'page_size',size,'offset',start,'total',(select count(*) from mine),
    'on_hand',(select s.qty from public.stock s where s.warehouse_id = wh and s.product_id = p_product),
    'rows',coalesce((select jsonb_agg(to_jsonb(pg) order by pg.created_at desc, pg.id desc)
      from (select * from mine order by created_at desc, id desc offset start limit size) pg),'[]'::jsonb)));
end $$;

revoke all on function public.captain_stock_page(jsonb,integer), public.captain_stock_movements(uuid,integer) from public, anon, authenticated;
grant execute on function public.captain_stock_page(jsonb,integer), public.captain_stock_movements(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
