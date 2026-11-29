-- Stock is posted only when a submitted receipt is approved. Keep old receipts readable.
create table naturecare_private.inventory_invoices (
  id uuid primary key,
  warehouse_id uuid not null references public.warehouses(id),
  warehouse_name text not null,
  reference text not null check (length(reference) between 1 and 60),
  source text not null check (length(source) between 1 and 100),
  received_on date not null,
  note text not null check (length(note) <= 500),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  submitted_by uuid not null,
  captain_id uuid references public.captains(id) on delete set null,
  submitter_name text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  corrects_id uuid references naturecare_private.inventory_invoices(id),
  attachment_name text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text not null default '',
  check ((status = 'pending') = (decided_at is null and decided_by is null))
);
alter table naturecare_private.inventory_invoices enable row level security;
revoke all on naturecare_private.inventory_invoices from public, anon, authenticated;
create unique index inventory_invoice_reference on naturecare_private.inventory_invoices
  (warehouse_id, lower(source), lower(reference)) where status <> 'rejected';
create index inventory_invoice_captain on naturecare_private.inventory_invoices(captain_id, created_at desc, id desc);
create index inventory_invoice_queue on naturecare_private.inventory_invoices(status, created_at desc, id desc);
create index inventory_invoice_warehouse on naturecare_private.inventory_invoices(warehouse_id, created_at desc, id desc);

alter table public.stock_movements
  add column inventory_invoice_id uuid references naturecare_private.inventory_invoices(id),
  add column qty_before integer,
  add column qty_after integer,
  add constraint stock_movement_quantities check (
    (qty_before is null and qty_after is null)
    or (qty_before is not null and qty_after is not null and qty_before::bigint + qty = qty_after)
  );
create unique index inventory_invoice_movement on public.stock_movements(inventory_invoice_id, product_id)
  where inventory_invoice_id is not null;
create index stock_movements_warehouse_product_recent on public.stock_movements
  (warehouse_id, product_id, created_at desc, id desc);
create index stock_movements_warehouse_recent on public.stock_movements(warehouse_id, created_at desc, id desc);

-- Existing movement writers record the movement after adjusting stock and hold the stock lock.
-- Leave historical snapshots null; a present-day count cannot prove a historical balance.
create function naturecare_private.snapshot_stock_movement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.qty_after is null then
    select coalesce((select s.qty from public.stock s
      where s.warehouse_id = new.warehouse_id and s.product_id = new.product_id), 0)
    into new.qty_after;
    new.qty_before := new.qty_after - new.qty;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.snapshot_stock_movement() from public, anon, authenticated;
create trigger snapshot_stock_movement before insert on public.stock_movements
  for each row execute function naturecare_private.snapshot_stock_movement();

create function naturecare_private.inventory_threshold() returns integer
language sql stable set search_path = '' as $$
  select coalesce((select case when s.value ~ '^[0-9]{1,7}$' then s.value::integer end
    from public.settings s where s.key = 'low_stock'), 3)
$$;

create function public.admin_inventory_warehouses() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with reserved as (
    select warehouse_id, product_id, sum(qty) qty from public.stock_reservations group by warehouse_id, product_id
  ), holdings as (
    select s.warehouse_id, count(*) filter (where s.qty > 0) products,
      count(*) filter (where s.qty - coalesce(r.qty,0) <= naturecare_private.inventory_threshold()
        and p.active and p.archived_at is null) low
    from public.stock s join public.products p on p.id = s.product_id
    left join reserved r on r.warehouse_id = s.warehouse_id and r.product_id = s.product_id
    group by s.warehouse_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'main',w.is_main,
    'province',coalesce(pr.name, nullif(array_to_string(w.governorates,'، '),''), w.governorate),'captains',c.names,
    'products',coalesce(h.products,0),'low',coalesce(h.low,0)) order by w.is_main desc, w.name,w.id),'[]'::jsonb)
  into result from public.warehouses w left join public.delivery_provinces pr on pr.id = w.province_id
  left join holdings h on h.warehouse_id = w.id
  left join lateral (select string_agg(c.name,'، ' order by c.name) names from public.captains c
    where c.warehouse_id = w.id and c.active) c on true;
  return result;
end $$;

create function public.admin_inventory_page(p_warehouse uuid, p_search text default '', p_category uuid default null,
  p_state text default 'all', p_sort text default 'name', p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; limit_rows integer := least(200, greatest(1, coalesce(p_limit,50)));
  q text := lower(left(btrim(coalesce(p_search,'')),120));
  low integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists(select from public.warehouses where id = p_warehouse) then raise exception 'المستودع غير موجود'; end if;
  low := naturecare_private.inventory_threshold();
  with reserved as (
    select product_id, sum(qty) qty from public.stock_reservations where warehouse_id = p_warehouse group by product_id
  ), matching as (
    select p.id product_id, p.name, left(p.id::text,8) code, cat.name category,
      coalesce(s.qty,0) qty, coalesce(r.qty,0) reserved, coalesce(s.qty,0) - coalesce(r.qty,0) available,
      m.created_at last_movement, p.archived_at is not null archived
    from public.products p left join public.stock s on s.product_id = p.id and s.warehouse_id = p_warehouse
    left join reserved r on r.product_id = p.id left join public.product_categories cat on cat.id = p.category_id
    left join lateral (select created_at from public.stock_movements where warehouse_id = p_warehouse
      and product_id = p.id order by created_at desc,id desc limit 1) m on true
    where (p_category is null or p.category_id = p_category)
      and (q = '' or strpos(lower(p.name),q) > 0 or strpos(p.id::text,q) > 0)
  ), filtered as (
    select *, case when available <= 0 then 'out' when available <= low then 'low' else 'ok' end stock_state
    from matching
  ), sorted as (
    select *, row_number() over(order by
      case when p_sort = 'quantity' then available end desc nulls last,
      case when p_sort = 'recent' then last_movement end desc nulls last, name, product_id) rn
    from filtered where p_state = 'all' or p_state = stock_state or (p_state = 'available' and available > 0)
  )
  select jsonb_build_object('total',(select count(*) from sorted),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) - 'rn' order by pg.rn)
      from (select * from sorted order by rn offset greatest(0,coalesce(p_offset,0)) limit limit_rows) pg),'[]'::jsonb))
  into result;
  return result;
end $$;

create function public.admin_inventory_movements(p_warehouse uuid, p_product uuid default null, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with recent as (
    select m.id, m.product_id, p.name, m.kind, m.qty, m.qty_before, m.qty_after, m.created_at, m.note,
      m.inventory_invoice_id, i.reference, o.order_no
    from public.stock_movements m join public.products p on p.id = m.product_id
    left join naturecare_private.inventory_invoices i on i.id = m.inventory_invoice_id
    left join public.orders o on o.id = m.order_id
    where m.warehouse_id = p_warehouse and (p_product is null or m.product_id = p_product)
  )
  select jsonb_build_object('total',(select count(*) from recent),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) order by pg.created_at desc,pg.id desc)
      from (select * from recent order by created_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50) pg),'[]'::jsonb))
  into result;
  return result;
end $$;

create function public.inventory_invoice_products(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; q text := lower(left(btrim(coalesce(p_search,'')),120)); admin boolean := public.is_admin();
begin
  if not admin and public.my_warehouse_id() is null then raise exception 'غير مسموح'; end if;
  select coalesce(jsonb_agg(to_jsonb(p) order by p.name,p.id),'[]'::jsonb) into result from (
    select id, name, left(id::text,8) code from public.products
    where (admin or (active and archived_at is null)) and
      (q = '' or strpos(lower(name),q) > 0 or strpos(id::text,q) > 0)
    order by name,id limit 20
  ) p;
  return result;
end $$;

create function public.inventory_submit_invoice(p_id uuid, p_warehouse uuid, p_reference text, p_source text,
  p_received_on date, p_note text, p_items jsonb, p_corrects uuid default null, p_attachment text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id(); admin boolean := public.is_admin();
  captain uuid; wh uuid := p_warehouse; wh_name text; actor_name text;
  ref text := btrim(coalesce(p_reference,'')); src text := btrim(coalesce(p_source,''));
  memo text := btrim(coalesce(p_note,'')); document_name text := nullif(btrim(p_attachment),'');
  items jsonb; previous naturecare_private.inventory_invoices; input_size integer;
begin
  if actor is null or (not admin and public.my_captain_id() is null) then raise exception 'غير مسموح'; end if;
  if p_id is null or length(ref) not between 1 and 60 or length(src) not between 1 and 100
    or p_received_on is null or not isfinite(p_received_on) or p_received_on > (now() at time zone 'Asia/Damascus')::date
    or length(memo) > 500 then raise exception 'تحقق من المرجع والمصدر والتاريخ والملاحظة'; end if;
  if (p_corrects is not null or document_name is not null) and not admin then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'أضف بنود الفاتورة'; end if;
  input_size := jsonb_array_length(p_items);
  if input_size not between 1 and 200 then raise exception 'أدخل من منتج واحد إلى 200 منتج'; end if;
  if exists(select from jsonb_to_recordset(p_items) as x(product_id uuid, qty integer)
    where product_id is null or qty is null or qty = 0 or (p_corrects is null and qty < 0)) then
    raise exception 'أدخل كمية صحيحة لكل منتج'; end if;
  if input_size <> (select count(distinct product_id) from jsonb_to_recordset(p_items) as x(product_id uuid)) then
    raise exception 'المنتج مكرر في الفاتورة'; end if;

  perform pg_advisory_xact_lock(hashtextextended('inventory-invoice:' || p_id::text,0));
  select * into previous from naturecare_private.inventory_invoices where id = p_id;
  if found then
    if previous.submitted_by = actor and previous.warehouse_id = p_warehouse
      and previous.reference = ref and previous.source = src and previous.received_on = p_received_on
      and previous.note = memo and previous.corrects_id is not distinct from p_corrects
      and previous.attachment_name is not distinct from document_name
      and (select jsonb_agg(to_jsonb(x) order by x.product_id) from jsonb_to_recordset(previous.items) as x(product_id uuid, qty integer))
        = (select jsonb_agg(to_jsonb(x) order by x.product_id) from jsonb_to_recordset(p_items) as x(product_id uuid, qty integer))
    then return p_id;
    end if;
    raise exception 'مرجع العملية مستخدم. راجع سجل الفواتير';
  end if;

  if admin then
    select coalesce(nullif(name,''),email) into actor_name from public.admins where auth_user_id = actor and perms is null;
  else
    captain := public.my_captain_id();
    select warehouse_id,name into wh,actor_name from public.captains where id = captain and active for share;
    if wh is null or wh is distinct from p_warehouse then raise exception 'تغيّر مستودع الكابتن. حدّث حسابك'; end if;
  end if;
  select name into wh_name from public.warehouses where id = wh and (admin or not is_main) for key share;
  if not found then raise exception 'المستودع غير موجود أو غير متاح'; end if;
  if p_corrects is not null and (length(memo) = 0 or not exists(
      select from naturecare_private.inventory_invoices where id = p_corrects and warehouse_id = wh and status = 'approved'
        and corrects_id is null
    )) then raise exception 'اختر فاتورة معتمدة واكتب سبب التصحيح'; end if;
  if document_name is not null then
    if length(document_name) > 180 or to_regclass('storage.objects') is null then raise exception 'المرفق غير متاح'; end if;
    if not exists(select from storage.objects where bucket_id = 'inventory-invoices'
      and name = actor::text || '/' || p_id::text || '/document') then raise exception 'ارفع المرفق أولاً'; end if;
  end if;
  select jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'qty',x.qty) order by p.id) into items
  from jsonb_to_recordset(p_items) as x(product_id uuid,qty integer) join public.products p on p.id = x.product_id
  where admin or (p.active and p.archived_at is null);
  if coalesce(jsonb_array_length(items),0) <> input_size then raise exception 'أحد المنتجات غير متاح'; end if;
  insert into naturecare_private.inventory_invoices(id,warehouse_id,warehouse_name,reference,source,received_on,
    note,items,submitted_by,captain_id,submitter_name,corrects_id,attachment_name)
  values(p_id,wh,wh_name,ref,src,p_received_on,memo,items,actor,captain,coalesce(actor_name,'الإدارة'),p_corrects,document_name);
  return p_id;
exception when unique_violation then
  raise exception 'توجد فاتورة لهذا المصدر والمرجع في المستودع نفسه';
end $$;

create function public.inventory_invoice_page(p_warehouse uuid default null, p_search text default '',
  p_status text default 'all', p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); captain uuid := public.my_captain_id(); result jsonb;
  q text := lower(left(btrim(coalesce(p_search,'')),120));
begin
  if not admin and captain is null then raise exception 'غير مسموح'; end if;
  with documents as (
    select id, warehouse_id, warehouse_name, reference, source, received_on, submitter_name, status, decision_note, created_at,
      jsonb_array_length(items) lines, false legacy
    from naturecare_private.inventory_invoices i
    where admin or (i.captain_id = captain and i.submitted_by = public.current_business_auth_id())
    union all
    select i.id, i.warehouse_id, w.name, left(i.id::text,8),
      case when i.deducted_from_main then 'مناقلة قديمة' else 'فاتورة قديمة' end,
      (i.created_at at time zone 'Asia/Damascus')::date, 'الإدارة', 'approved', '', i.created_at,
      (select count(*)::integer from public.stock_invoice_items where invoice_id = i.id), true
    from public.stock_invoices i join public.warehouses w on w.id = i.warehouse_id where admin
  ), filtered as (
    select * from documents where (p_warehouse is null or warehouse_id = p_warehouse)
      and (p_status = 'all' or status = p_status)
      and (q = '' or strpos(lower(reference),q) > 0 or strpos(lower(source),q) > 0 or strpos(lower(warehouse_name),q) > 0)
  )
  select jsonb_build_object('total',(select count(*) from filtered),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) order by pg.created_at desc,pg.id desc) from (
      select * from filtered order by created_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50
    ) pg),'[]'::jsonb)) into result;
  return result;
end $$;

create function public.inventory_invoice_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); result jsonb; invoice naturecare_private.inventory_invoices;
begin
  select * into invoice from naturecare_private.inventory_invoices i where i.id = p_id
    and (admin or (i.captain_id = public.my_captain_id() and i.submitted_by = public.current_business_auth_id()));
  if found then
    select jsonb_agg(to_jsonb(line) || case when admin and invoice.status = 'pending' then
      jsonb_build_object('qty_before',coalesce(s.qty,0),'qty_after',coalesce(s.qty,0)::bigint + line.qty,
        'reserved',coalesce(r.qty,0))
      else jsonb_build_object('qty_before',m.qty_before,'qty_after',m.qty_after) end order by line.name,line.product_id)
    into result from jsonb_to_recordset(invoice.items) as line(product_id uuid,name text,qty integer)
    left join public.stock s on s.warehouse_id = invoice.warehouse_id and s.product_id = line.product_id
    left join lateral (select sum(qty) qty from public.stock_reservations where warehouse_id = invoice.warehouse_id
      and product_id = line.product_id) r on admin
    left join public.stock_movements m on m.inventory_invoice_id = p_id and m.product_id = line.product_id;
    return (to_jsonb(invoice) - 'items' - 'submitted_by' - 'decided_by') || jsonb_build_object(
      'items',result,'legacy',false,'corrects_reference',(select reference from naturecare_private.inventory_invoices where id = invoice.corrects_id),
      'attachment_path',case when admin and invoice.attachment_name is not null then invoice.submitted_by::text || '/' || p_id::text || '/document' end);
  end if;
  if admin then
    select jsonb_build_object('id',i.id,'warehouse_name',w.name,'warehouse_id',w.id,'reference',left(i.id::text,8),
      'source',case when i.deducted_from_main then 'مناقلة قديمة' else 'فاتورة قديمة' end,'note',i.note,
      'received_on',(i.created_at at time zone 'Asia/Damascus')::date,'status','approved','legacy',true,'submitter_name','الإدارة',
      'items',coalesce((select jsonb_agg(jsonb_build_object('name',p.name,'product_id',p.id,'qty',item.qty) order by p.name,item.id)
        from public.stock_invoice_items item join public.products p on p.id = item.product_id where item.invoice_id = i.id),'[]'::jsonb))
    into result from public.stock_invoices i join public.warehouses w on w.id = i.warehouse_id where i.id = p_id;
    if found then return result; end if;
  end if;
  raise exception 'الفاتورة غير موجودة أو غير متاحة';
end $$;

create function public.admin_decide_inventory_invoice(p_id uuid, p_approve boolean, p_reason text default '',
  p_expected jsonb default null)
returns text language plpgsql security definer set search_path = '' as $$
declare invoice naturecare_private.inventory_invoices; line record; ids uuid[]; before_qty integer;
  after_qty bigint; held bigint; reason text := btrim(coalesce(p_reason,'')); expected jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_approve is null then raise exception 'حدد قرار الاعتماد'; end if;
  select * into invoice from naturecare_private.inventory_invoices where id = p_id for update;
  if not found then raise exception 'الفاتورة غير موجودة'; end if;
  if invoice.status = (case when p_approve then 'approved' else 'rejected' end) then return invoice.status; end if;
  if invoice.status <> 'pending' then raise exception 'صدر قرار لهذه الفاتورة مسبقاً'; end if;
  if not p_approve and length(reason) not between 1 and 500 then raise exception 'اكتب سبب الرفض'; end if;
  if p_approve then
    if jsonb_typeof(p_expected) is distinct from 'object' then raise exception 'راجع معاينة المخزون أولاً'; end if;
    select array_agg(product_id order by product_id) into ids from jsonb_to_recordset(invoice.items) as x(product_id uuid);
    perform public.lock_stock(array[invoice.warehouse_id],ids);
    -- Validate the entire receipt against this approval's preview before posting any line.
    select jsonb_object_agg(p.id::text,coalesce(s.qty,0)) into expected
    from public.products p left join public.stock s on s.warehouse_id = invoice.warehouse_id and s.product_id = p.id
    where p.id = any(ids);
    if expected is distinct from p_expected then raise exception 'تغيّر المخزون منذ المعاينة. حدّث الفاتورة وراجع الكميات'; end if;
    for line in select * from jsonb_to_recordset(invoice.items) as x(product_id uuid,name text,qty integer) order by product_id loop
      before_qty := (expected ->> line.product_id::text)::integer;
      after_qty := before_qty::bigint + line.qty;
      select coalesce(sum(qty),0) into held from public.stock_reservations where warehouse_id = invoice.warehouse_id
        and product_id = line.product_id;
      if after_qty < held or after_qty > 2147483647 then raise exception 'الكمية النهائية غير صالحة للمنتج % (المحجوز %)',line.name,held; end if;
      insert into public.stock(warehouse_id,product_id,qty) values(invoice.warehouse_id,line.product_id,after_qty)
        on conflict (warehouse_id,product_id) do update set qty = excluded.qty;
      insert into public.stock_movements(warehouse_id,product_id,qty,kind,note,inventory_invoice_id,qty_before,qty_after)
        values(invoice.warehouse_id,line.product_id,line.qty,case when invoice.corrects_id is null then 'invoice' else 'adjust' end,
          nullif(invoice.note,''),invoice.id,before_qty,after_qty);
    end loop;
  end if;
  update naturecare_private.inventory_invoices
  set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(),
    decided_by = public.current_business_auth_id(), decision_note = case when p_approve then '' else reason end
  where id = p_id returning status into invoice.status;
  return invoice.status;
end $$;

do $$
begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('inventory-invoices','inventory-invoices',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']);
    execute $policy$create policy invoice_attachments_upload on storage.objects for insert to authenticated
      with check(bucket_id = 'inventory-invoices' and (select public.is_admin())
        and split_part(name,'/',1) = (select public.current_business_auth_id())::text
        and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/document$')$policy$;
    execute $policy$create policy invoice_attachments_read on storage.objects for select to authenticated
      using(bucket_id = 'inventory-invoices' and (select public.is_admin()))$policy$;
  end if;
end $$;

revoke all on function naturecare_private.inventory_threshold() from public, anon, authenticated;
revoke all on function public.admin_inventory_warehouses(), public.admin_inventory_page(uuid,text,uuid,text,text,integer,integer),
  public.admin_inventory_movements(uuid,uuid,integer), public.inventory_invoice_products(text),
  public.inventory_submit_invoice(uuid,uuid,text,text,date,text,jsonb,uuid,text), public.inventory_invoice_page(uuid,text,text,integer),
  public.inventory_invoice_details(uuid), public.admin_decide_inventory_invoice(uuid,boolean,text,jsonb) from public, anon, authenticated;
grant execute on function public.admin_inventory_warehouses(), public.admin_inventory_page(uuid,text,uuid,text,text,integer,integer),
  public.admin_inventory_movements(uuid,uuid,integer), public.inventory_invoice_products(text),
  public.inventory_submit_invoice(uuid,uuid,text,text,date,text,jsonb,uuid,text), public.inventory_invoice_page(uuid,text,text,integer),
  public.inventory_invoice_details(uuid), public.admin_decide_inventory_invoice(uuid,boolean,text,jsonb) to authenticated;
