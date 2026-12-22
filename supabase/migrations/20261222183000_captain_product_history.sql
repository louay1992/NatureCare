-- Filter before paging. The client cannot choose a warehouse, actor or captain.
-- The migration runner owns the transaction, including grants and schema reload.
create or replace function public.captain_product_history(p_product uuid, p_filters jsonb, p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id();
  wh uuid := public.my_warehouse_id();
  actor uuid := public.current_business_auth_id();
  first_day date := nullif(p_filters->>'from','')::date;
  last_day date := nullif(p_filters->>'to','')::date;
  first_row integer := greatest(0,p_offset);
  batch constant integer := 30;
  aspect text := coalesce(p_filters->>'aspect','all');
  stage text := coalesce(p_filters->>'status','all');
  q text := left(trim(coalesce(p_filters->>'reference','')),60);
begin
  if me is null or wh is null or actor is null or p_product is null
     or not exists(select 1 from public.captains where id=me and warehouse_id=wh)
    then raise exception 'غير مسموح'; end if;
  if first_day>last_day then raise exception 'راجع بداية الفترة ونهايتها'; end if;
  if p_filters->>'mode'='invoices' then
    -- Same actor/warehouse boundaries as inventory_invoice_page and inventory_invoice_details.
    return (with mine as (
      select i.id,i.invoice_no,i.reference,i.source,i.received_on,i.status,i.decision_note,i.submitted_by_admin,
             i.created_at,line.qty
      from naturecare_private.inventory_invoices i
      cross join lateral jsonb_to_recordset(i.items) line(product_id uuid,qty integer)
      where i.warehouse_id=wh and (i.submitted_by_admin or (i.captain_id=me and i.submitted_by=actor))
        and i.items @> jsonb_build_array(jsonb_build_object('product_id',p_product)) and line.product_id=p_product
        and (first_day is null or i.received_on>=first_day) and (last_day is null or i.received_on<=last_day)
        and (stage='all' or i.status::text=stage)
        and (aspect='all' or aspect=case when i.submitted_by_admin then 'admin' else 'self' end)
        and (q='' or position(lower(q) in lower(concat_ws(' ',i.invoice_no,i.reference,i.source)))>0)
    )
    select jsonb_build_object('total',(select count(*) from mine),'page_size',batch,'offset',first_row,
      'rows',coalesce((select jsonb_agg(to_jsonb(pg) order by pg.received_on desc,pg.created_at desc,pg.id desc)
      from (select * from mine order by received_on desc,created_at desc,id desc offset first_row limit batch) pg),'[]'::jsonb)));
  end if;
  return (with mine as (
    select m.id,m.kind,m.qty,m.qty_before,m.qty_after,m.created_at,m.note,o.order_no,
      i.invoice_no,t.transfer_no,pt.transfer_no peer_no,
      case when pt.id is null then null when m.warehouse_id=pt.destination_id then pt.sender_name else pt.receiver_name end peer_name
    from public.stock_movements m
    left join public.orders o on o.id=m.order_id
    left join naturecare_private.inventory_invoices i on i.id=m.inventory_invoice_id
    left join public.stock_transfers t on t.id=m.stock_transfer_id
    left join naturecare_private.peer_transfers pt on pt.id=m.peer_transfer_id
    where m.warehouse_id=wh and m.product_id=p_product
      and (first_day is null or m.created_at >= first_day::timestamp at time zone 'Asia/Damascus')
      and (last_day is null or m.created_at < (last_day+1)::timestamp at time zone 'Asia/Damascus')
      and (aspect='all' or (aspect='in' and m.qty>0) or (aspect='out' and m.qty<0)
           or (aspect='transfer' and (t.id is not null or pt.id is not null)) or m.kind::text=aspect)
      and (q='' or position(lower(q) in lower(concat_ws(' ',o.order_no,i.invoice_no,t.transfer_no,pt.transfer_no,m.note)))>0)
  )
  select jsonb_build_object('total',(select count(*) from mine),'page_size',batch,'offset',first_row,
    'on_hand',(select s.qty from public.stock s where s.warehouse_id=wh and s.product_id=p_product),
    'rows',coalesce((select jsonb_agg(to_jsonb(pg) order by pg.created_at desc,pg.id desc)
    from (select * from mine order by created_at desc,id desc offset first_row limit batch) pg),'[]'::jsonb)));
end $$;
revoke all on function public.captain_product_history(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.captain_product_history(uuid,jsonb,integer) to authenticated;
notify pgrst,'reload schema';
