-- The way back from supabase/migrations/20261231045600_transfer_draft_days.sql: admin_low_stock_draft as
-- 20261202030100_console_home_insights.sql wrote it, word for word. It changes this function only, never data, and its grants
-- stay. The console needs nothing first: without max_cover in the answer it keeps the transfer it had. This runs before
-- stock-low-rule-rollback.sql, which drops the helpers the newer definition reads.

create or replace function public.admin_low_stock_draft(p_warehouse uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare low integer:=naturecare_private.inventory_threshold(); w public.warehouses; source public.warehouses;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into w from public.warehouses where id=p_warehouse;
 if not found then raise exception 'المستودع غير موجود'; end if;
 if w.is_main then raise exception 'المستودع الرئيسي هو مصدر المناقلات؛ اختر مستودع كابتن'; end if;
 select * into source from public.warehouses where is_main order by name,id limit 1;
 return (with reserved as (
   select warehouse_id, product_id, sum(qty) qty from public.stock_reservations
   where warehouse_id in (p_warehouse, source.id) group by warehouse_id, product_id
 ), low_rows as (
   select p.id product_id, p.name, s.qty - coalesce(r.qty,0) available,
     coalesce(ms.qty,0) - coalesce(mr.qty,0) source_available
   from public.stock s join public.products p on p.id=s.product_id and p.active and p.archived_at is null
   left join reserved r on r.warehouse_id=p_warehouse and r.product_id=s.product_id
   left join public.stock ms on ms.warehouse_id=source.id and ms.product_id=s.product_id
   left join reserved mr on mr.warehouse_id=source.id and mr.product_id=s.product_id
   where s.warehouse_id=p_warehouse and s.qty - coalesce(r.qty,0) <= low
 )
 select jsonb_build_object('threshold',low,'warehouse_id',w.id,'warehouse',w.name,
  'source_id',source.id,'source',source.name,'total',(select count(*) from low_rows),
  'captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from public.captains c where c.warehouse_id=w.id and c.active),'[]'::jsonb),
  -- A transfer holds at most 150 products; the emptiest go first.
  'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',x.product_id,'name',x.name,'available',x.available,
    'source_available',x.source_available,'suggested',greatest(1,low+1-x.available)) order by x.available,x.name,x.product_id)
   from (select * from low_rows order by available,name,product_id limit 150) x),'[]'::jsonb)));
end $$;
