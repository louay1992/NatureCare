-- Keep the origin when accounts or warehouse assignments change.
alter table naturecare_private.inventory_invoices
  add column submitted_by_admin boolean not null default false;

-- A null captain alone also occurs when a captain account has been deleted.
update naturecare_private.inventory_invoices i
set submitted_by_admin = true
where i.captain_id is null and exists(
  select from public.admins a where a.auth_user_id = i.submitted_by and a.perms is null
);

-- Give both invoice tables numbers from one sequence. Historical receipts get numbers too.
create sequence naturecare_private.inventory_invoice_number_seq;
revoke all on sequence naturecare_private.inventory_invoice_number_seq from public, anon, authenticated;

alter table public.stock_invoices add column invoice_no bigint not null
  default nextval('naturecare_private.inventory_invoice_number_seq'::regclass) unique;
alter table naturecare_private.inventory_invoices add column invoice_no bigint not null
  default nextval('naturecare_private.inventory_invoice_number_seq'::regclass) unique;
alter table public.stock_invoices alter column invoice_no drop default;
alter table naturecare_private.inventory_invoices alter column invoice_no drop default;

create function naturecare_private.set_inventory_invoice_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.invoice_no := nextval('naturecare_private.inventory_invoice_number_seq'::regclass);
  else
    new.invoice_no := old.invoice_no;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.set_inventory_invoice_number() from public, anon, authenticated;
create trigger set_inventory_invoice_number before insert or update of invoice_no on public.stock_invoices
  for each row execute function naturecare_private.set_inventory_invoice_number();
create trigger set_inventory_invoice_number before insert or update of invoice_no on naturecare_private.inventory_invoices
  for each row execute function naturecare_private.set_inventory_invoice_number();

create or replace function public.inventory_invoice_products(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; q text := lower(left(btrim(coalesce(p_search,'')),120)); admin boolean := public.is_admin();
begin
  if not admin and public.my_warehouse_id() is null then raise exception 'غير مسموح'; end if;
  if length(q) < 2 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(p) order by p.name,p.id),'[]'::jsonb) into result from (
    select id, name, left(id::text,8) code from public.products
    where (admin or (active and archived_at is null))
      and (strpos(lower(name),q) > 0 or strpos(id::text,q) > 0)
    order by name,id limit 8
  ) p;
  return result;
end $$;

create or replace function public.inventory_submit_invoice(p_id uuid, p_warehouse uuid, p_reference text, p_source text,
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
  select name into wh_name from public.warehouses where id = wh for key share;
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
    note,items,submitted_by,captain_id,submitter_name,corrects_id,attachment_name,submitted_by_admin)
  values(p_id,wh,wh_name,ref,src,p_received_on,memo,items,actor,captain,coalesce(actor_name,'الإدارة'),p_corrects,document_name,admin);
  return p_id;
exception when unique_violation then
  raise exception 'توجد فاتورة لهذا المصدر والمرجع في المستودع نفسه';
end $$;

create or replace function public.inventory_invoice_page(p_warehouse uuid default null, p_search text default '',
  p_status text default 'all', p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); captain uuid := public.my_captain_id(); result jsonb;
  actor uuid := public.current_business_auth_id(); warehouse uuid := public.my_warehouse_id();
  q text := lower(left(btrim(coalesce(p_search,'')),120));
begin
  if not admin and captain is null then raise exception 'غير مسموح'; end if;
  with documents as (
    select id, invoice_no, warehouse_id, warehouse_name, reference, source, received_on, submitter_name, status, decision_note, created_at,
      jsonb_array_length(items) lines, false legacy, i.submitted_by_admin
    from naturecare_private.inventory_invoices i
    where admin
      or (i.captain_id = captain and i.submitted_by = actor)
      or (i.submitted_by_admin and i.warehouse_id = warehouse)
    union all
    select i.id, i.invoice_no, i.warehouse_id, w.name, left(i.id::text,8),
      case when i.deducted_from_main then 'مناقلة قديمة' else 'فاتورة قديمة' end,
      (i.created_at at time zone 'Asia/Damascus')::date, 'الإدارة', 'approved', '', i.created_at,
      (select count(*)::integer from public.stock_invoice_items where invoice_id = i.id), true, true
    from public.stock_invoices i join public.warehouses w on w.id = i.warehouse_id where admin
  ), filtered as (
    select * from documents where (p_warehouse is null or warehouse_id = p_warehouse)
      and (p_status = 'all' or status = p_status)
      and (q = '' or invoice_no::text = ltrim(q,'#') or strpos(lower(reference),q) > 0
        or strpos(lower(source),q) > 0 or strpos(lower(warehouse_name),q) > 0)
  )
  select jsonb_build_object('total',(select count(*) from filtered),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) order by pg.created_at desc,pg.id desc) from (
      select * from filtered order by created_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50
    ) pg),'[]'::jsonb)) into result;
  return result;
end $$;

create or replace function public.inventory_invoice_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); result jsonb; invoice naturecare_private.inventory_invoices;
  captain uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id();
  warehouse uuid := public.my_warehouse_id();
begin
  select * into invoice from naturecare_private.inventory_invoices i where i.id = p_id
    and (admin
      or (i.captain_id = captain and i.submitted_by = actor)
      or (i.submitted_by_admin and i.warehouse_id = warehouse));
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
    return (to_jsonb(invoice) - 'items' - 'submitted_by' - 'decided_by' - 'attachment_name') || jsonb_build_object(
      'items',result,'legacy',false,'corrects_reference',(select reference from naturecare_private.inventory_invoices where id = invoice.corrects_id),
      'attachment_name',case when admin then invoice.attachment_name end,
      'attachment_path',case when admin and invoice.attachment_name is not null then invoice.submitted_by::text || '/' || p_id::text || '/document' end);
  end if;
  if admin then
    select jsonb_build_object('id',i.id,'invoice_no',i.invoice_no,'warehouse_name',w.name,'warehouse_id',w.id,'reference',left(i.id::text,8),
      'source',case when i.deducted_from_main then 'مناقلة قديمة' else 'فاتورة قديمة' end,'note',i.note,
      'received_on',(i.created_at at time zone 'Asia/Damascus')::date,'status','approved','legacy',true,'submitter_name','الإدارة',
      'items',coalesce((select jsonb_agg(jsonb_build_object('name',p.name,'product_id',p.id,'qty',item.qty) order by p.name,item.id)
        from public.stock_invoice_items item join public.products p on p.id = item.product_id where item.invoice_id = i.id),'[]'::jsonb))
    into result from public.stock_invoices i join public.warehouses w on w.id = i.warehouse_id where i.id = p_id;
    if found then return result; end if;
  end if;
  raise exception 'الفاتورة غير موجودة أو غير متاحة';
end $$;
