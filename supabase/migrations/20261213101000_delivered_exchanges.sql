-- Delivered order aftercare. Never rewrite the historical invoice or create a second sale.
begin;
set local lock_timeout='5s';

create table naturecare_private.exchanges (
 id uuid primary key default gen_random_uuid(),
 request_no bigint generated always as identity unique,
 request_id uuid not null, actor_id uuid not null,
 order_id uuid not null references public.orders(id),
 item_id uuid not null references public.order_items(id),
 parent_id uuid references naturecare_private.exchanges(id),
 product_id uuid not null references public.products(id),
 replacement_id uuid references public.products(id),
 actual_id uuid references public.products(id),
 qty integer not null check(qty between 1 and 10000),
 reason text not null check(reason in ('defect','wrong','shipping_damage','delivery_damage','entry','preference')),
 solution text not null check(solution in ('same','other','wait','refund')),
 shipping boolean not null,
 note text not null check(length(note) between 1 and 1500), lot text,
 photos text[] not null default '{}', quote jsonb not null, agreed numeric(14,2),
 customer_delta numeric(14,2) not null, fee numeric(14,2) not null default 0 check(fee>=0),
 marketer_fee numeric(14,2) not null default 0 check(marketer_fee between 0 and fee),
 status text not null default 'review' check(status in ('review','info','offered','ready','assigned','failed','completed','closed','rejected','cancelled','returning')),
 leg text not null default 'exchange' check(leg in ('exchange','inspection','giveback')),
 captain_id uuid references public.captains(id), warehouse_id uuid references public.warehouses(id),
 picked boolean not null default false, task_note text, tracking text, carrier_name text,
 owner_id uuid, contacted_at timestamptz, disposition text,
 revision integer not null default 1, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), due_at timestamptz not null, completed_at timestamptz,
 unique(actor_id,request_id),
 check((reason<>'shipping_damage' or shipping) and (reason<>'delivery_damage' or not shipping)),
 check(reason in ('entry','preference') or cardinality(photos)>0)
);
create index exchanges_by_order on naturecare_private.exchanges(order_id,updated_at desc);
create index exchanges_by_line on naturecare_private.exchanges(item_id,parent_id);
create index exchanges_by_task on naturecare_private.exchanges(captain_id,status,updated_at desc);
create index exchanges_by_update on naturecare_private.exchanges(updated_at desc);
create table naturecare_private.exchange_events (
 seq bigint generated always as identity primary key,
 exchange_id uuid not null references naturecare_private.exchanges(id),
 actor_id uuid not null, request_id uuid not null, fingerprint bytea not null,
 role text not null, action text not null, at timestamptz not null default clock_timestamp(),
 note text, internal text, snapshot jsonb not null,
 unique(actor_id,request_id)
);
create index exchange_timeline on naturecare_private.exchange_events(exchange_id,seq);
alter table naturecare_private.exchanges enable row level security;
alter table naturecare_private.exchange_events enable row level security;
revoke all on naturecare_private.exchanges,naturecare_private.exchange_events from public,anon,authenticated;

-- Five working days. Friday/Saturday are the default weekend in the absence of a branch calendar.
create function naturecare_private.exchange_due(t timestamptz) returns timestamptz
language sql stable set search_path='' as $$
 select ((t at time zone 'Asia/Damascus')+i*interval '1 day') at time zone 'Asia/Damascus'
 from generate_series(1,10) i where extract(isodow from (t at time zone 'Asia/Damascus')+i*interval '1 day') not in (5,6)
 order by i offset 4 limit 1
$$;

create function naturecare_private.exchange_held(line_id uuid,parent uuid,except_id uuid default null) returns integer
language sql stable security definer set search_path='' as $$
 select coalesce(sum(qty),0)::integer from naturecare_private.exchanges
 where item_id=line_id and parent_id is not distinct from parent and id is distinct from except_id and status not in ('cancelled','rejected')
$$;
-- All writes lock the original order first. Cover legacy full returns as well as the individual receipt path.
create function naturecare_private.exchange_return_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='orders' then
  if old.status='delivered' and new.status is distinct from old.status and
    exists(select from naturecare_private.exchanges where order_id=old.id and status not in ('cancelled','rejected')) then
   raise exception 'يوجد طلب تبديل مرتبط بهذه الفاتورة. راجع الكميات المتبقية'; end if;
 else
  if new.wallet_returned_qty>old.wallet_returned_qty then
   perform 1 from public.orders where id=old.order_id for update;
   if exists(select from naturecare_private.exchanges a join naturecare_private.reward_order_lines d on d.item_id=a.item_id
     where a.item_id=old.id and a.parent_id is null and d.discount>0 and a.status not in ('completed','closed','cancelled','rejected')) then
    raise exception 'أكمل التبديل قبل إعادة تخصيص خصم القسيمة'; end if;
   if new.wallet_returned_qty+naturecare_private.exchange_held(old.id,null)>old.qty then
    raise exception 'كمية المرتجع تتداخل مع طلب تبديل'; end if;
  end if;
 end if;
 return new;
end $$;
create trigger exchange_guard_full before update of status on public.orders
 for each row execute function naturecare_private.exchange_return_guard();
create trigger exchange_guard_partial before update of wallet_returned_qty on public.order_items
 for each row execute function naturecare_private.exchange_return_guard();

create function public.exchange_member() returns boolean language sql stable security definer set search_path='' as $$
 select naturecare_private.member_id() is not null
$$;
revoke all on function public.exchange_member() from public,anon;
grant execute on function public.exchange_member() to authenticated;
create index exchanges_photos on naturecare_private.exchanges using gin(photos);
create function public.exchange_evidence_read(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.console_can_access('orders',false) or
 (naturecare_private.member_id() is not null and
  (split_part(p_name,'/',1)=public.current_business_auth_id()::text or exists(
    select from naturecare_private.exchanges x join public.orders o on o.id=x.order_id
    where x.photos @> array[p_name] and o.membership_id=naturecare_private.member_id())))
$$;
revoke all on function public.exchange_evidence_read(text) from public,anon;
grant execute on function public.exchange_evidence_read(text) to authenticated;
-- Private, append-only evidence. The RPC also requires a completed object under this actor + action ID.
do $$begin
 if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
   values('exchange-evidence','exchange-evidence',false,6291456,array['image/jpeg','image/png','image/webp']);
  create policy nc_exchange_upload on storage.objects for insert to authenticated with check(
   bucket_id='exchange-evidence' and split_part(name,'/',1)=public.current_business_auth_id()::text
   and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|jpeg|png|webp)$'
   and (public.console_can_access('orders',true) or public.exchange_member()));
  create policy nc_exchange_view on storage.objects for select to authenticated using(
   bucket_id='exchange-evidence' and public.exchange_evidence_read(name));
  create policy nc_exchange_read_guard on storage.objects as restrictive for select to authenticated using(
   bucket_id<>'exchange-evidence' or public.exchange_evidence_read(name));
  create policy nc_exchange_insert_guard on storage.objects as restrictive for insert to authenticated with check(
   bucket_id<>'exchange-evidence' or (split_part(name,'/',1)=public.current_business_auth_id()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|jpeg|png|webp)$'
    and (public.exchange_member() or public.console_can_access('orders',true))));
  create policy nc_exchange_update_guard on storage.objects as restrictive for update to authenticated
   using(bucket_id<>'exchange-evidence') with check(bucket_id<>'exchange-evidence');
  create policy nc_exchange_delete_guard on storage.objects as restrictive for delete to authenticated using(bucket_id<>'exchange-evidence');
  create policy nc_exchange_anon_guard on storage.objects as restrictive for all to anon
   using(bucket_id<>'exchange-evidence') with check(bucket_id<>'exchange-evidence');
 end if;
end $$;

create function naturecare_private.exchange_photos(files jsonb,actor uuid,request uuid,required boolean)
returns text[] language plpgsql security definer set search_path='' as $$
declare path text; valid boolean; keys text[]:='{}';
begin
 if jsonb_typeof(files)<>'array' or jsonb_array_length(files)>5 then raise exception 'يمكنك رفع خمس صور في المرة الواحدة'; end if;
 for path in select jsonb_array_elements_text(files) loop
  if path is null or path=any(keys) or path !~ ('^'||actor||'/'||request||'/[0-9a-f-]{36}[.](jpg|jpeg|png|webp)$')
   or to_regclass('storage.objects') is null then raise exception 'صورة غير صالحة لهذا الطلب'; end if;
  execute $q$select exists(select from storage.objects where bucket_id='exchange-evidence' and name=$1
   and (metadata->>'size')::bigint between 1 and 6291456 and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp'))$q$
   into valid using path;
  if not valid then raise exception 'لم يكتمل رفع صورة المنتج'; end if;
  keys:=array_append(keys,path);
 end loop;
 if required and cardinality(keys)=0 then raise exception 'أرفقي صورة المنتج لإتمام طلب التبديل'; end if;
 return keys;
end $$;

-- A voucher can cover just the first piece of a line. Both exchange and ordinary
-- return receipts must advance the same discount allocation cursor.
create or replace function naturecare_private.reward_return_net(p_order uuid,p_items jsonb)
returns numeric language sql stable security definer set search_path='' as $$
 select coalesce(sum(i.unit_price*x.qty -
 (round(r.discount*least(u.taken+x.qty,r.qty)/r.qty,2)-round(r.discount*least(u.taken,r.qty)/r.qty,2))),0)
 from jsonb_to_recordset(p_items) x(item_id uuid,qty integer)
 join public.order_items i on i.id=x.item_id and i.order_id=p_order
 join naturecare_private.reward_order_lines r on r.item_id=i.id
 cross join lateral (select i.wallet_returned_qty+coalesce(sum(e.qty),0) taken
   from naturecare_private.exchanges e where e.item_id=i.id and e.parent_id is null and e.status in ('completed','closed')) u
$$;
-- Preserve the console's existing permissions and optimistic revision hash.
do $$declare src text; updated text; begin
 src:=pg_get_functiondef('public.order_return_context(uuid)'::regprocedure);
 updated:=replace(src,'''remaining_qty'',i.qty-i.wallet_returned_qty',
  '''remaining_qty'',greatest(0,i.qty-i.wallet_returned_qty-naturecare_private.exchange_held(i.id,null))');
 if updated=src then raise exception 'Unexpected return context definition'; end if;
 execute updated;
end $$;
-- Exchange stock. Use the same reservation pool, locks and movement snapshots as regular sales.
-- A different physical SKU may need a second hold in the original warehouse for a verified mis-pick.
alter table public.stock_reservations
  add column exchange_id uuid references naturecare_private.exchanges(id),
  add column exchange_leg text,
  drop constraint stock_reservation_origin,
  add constraint stock_reservation_origin check (
    num_nonnulls(order_id,transfer_id,club_claim_id,peer_transfer_id,reward_order_id,exchange_id)=1
    and (exchange_id is null) = (exchange_leg is null)
    and (exchange_leg is null or exchange_leg in ('out','actual'))
  );
create unique index stock_exchange_once on public.stock_reservations(exchange_id,exchange_leg)
  where exchange_id is not null;

-- A NULL exception means exclude nothing. IS DISTINCT FROM NULL by itself would miss *every*
-- non-order hold, allowing the pack/bonus-piece paths to count a reserved box as free.
create or replace function naturecare_private.free_units(p_warehouse uuid, p_product uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path='' as $$
  select coalesce((select qty from public.stock where warehouse_id=p_warehouse and product_id=p_product),0)
    - coalesce((select sum(qty) from public.stock_reservations where warehouse_id=p_warehouse and product_id=p_product
        and (p_except is null or order_id is distinct from p_except)),0)
$$;

-- Picked-up units never enter sellable stock on pickup. Even after a failed visit or reassignment,
-- retain the actual product, quantity, holder and destination of that receipt.
create table naturecare_private.exchange_quarantine(
  exchange_id uuid primary key references naturecare_private.exchanges(id),
  product_id uuid not null references public.products(id),
  warehouse_id uuid not null references public.warehouses(id),
  captain_id uuid references public.captains(id),
  qty integer not null check(qty>0),
  picked_at timestamptz not null default clock_timestamp(),
  disposition text not null default 'hold' check(disposition in ('hold','restock','damaged','supplier','giveback')),
  resolved_at timestamptz,
  check((resolved_at is null)=(disposition='hold'))
);
create index exchange_quarantine_warehouse on naturecare_private.exchange_quarantine(warehouse_id,disposition);
create index exchange_quarantine_product on naturecare_private.exchange_quarantine(product_id);
create index exchange_quarantine_captain on naturecare_private.exchange_quarantine(captain_id);
create table naturecare_private.exchange_movements(
  exchange_id uuid not null references naturecare_private.exchanges(id),
  leg text not null check(leg in ('out','actual','correct','restock')),
  movement_id uuid not null unique references public.stock_movements(id),
  primary key(exchange_id,leg)
);
alter table naturecare_private.exchange_quarantine enable row level security;
alter table naturecare_private.exchange_movements enable row level security;
revoke all on naturecare_private.exchange_quarantine,naturecare_private.exchange_movements from public,anon,authenticated;

-- Keep queued orders ahead and count only boxes that are themselves unpromised. A reservation
-- opens boxes under the same sorted stock locks; preview has no writes.
create function naturecare_private.exchange_free(wh uuid,p uuid) returns integer
language sql stable security definer set search_path='' as $$
  select coalesce((select least(2147483647::bigint, greatest(0,
      naturecare_private.free_units(wh,p)
      - (naturecare_private.stock_position_before_packs(wh,p)->>'pending')::bigint
      + case when s.pack_of is null then 0 else s.pack_size * greatest(0,
          naturecare_private.free_units(wh,s.pack_of)
          - (naturecare_private.stock_position_before_packs(wh,s.pack_of)->>'pending')::bigint)
        end))::int from public.products s where s.id=p and wh is not null),0)
$$;
create function naturecare_private.exchange_available(o public.orders,p uuid) returns integer
language sql stable security definer set search_path='' as $$
  select naturecare_private.exchange_free(
    coalesce(naturecare_private.area_warehouse(o.area_id),o.fulfillment_warehouse_id),p)
$$;

-- Caller has locked every (warehouse,product), including the corresponding outer packs.
create function naturecare_private.exchange_take_hold(x naturecare_private.exchanges,wh uuid,p uuid,step text) returns void
language plpgsql security definer set search_path='' as $$
declare missing bigint; size integer;
begin
  if step='actual' then
    -- The mis-picked piece is already physically absent. Opening a new box cannot account for it.
    if naturecare_private.free_units(wh,p)<x.qty then
      raise exception 'طابق مخزون المنتج الذي خرج فعلاً مع مستودع البيع قبل إسناد التبديل';
    end if;
  else
    if naturecare_private.exchange_free(wh,p)<x.qty then
      raise exception 'البديل غير متوفر بالكمية المطلوبة بعد الحجوزات والطلبات السابقة';
    end if;
    missing:=x.qty-naturecare_private.free_units(wh,p);
    if missing>0 then
      select pack_size into size from public.products where id=p;
      if size is null then raise exception 'تعذر حجز الكمية المطلوبة'; end if;
      perform naturecare_private.pack_move(wh,p,ceil(missing::numeric/size)::integer,x.order_id,
        'فتح علبة للتبديل EX-'||x.request_no);
    end if;
  end if;
  insert into public.stock_reservations(warehouse_id,product_id,qty,exchange_id,exchange_leg)
    values(wh,p,x.qty,x.id,step);
end $$;

create function naturecare_private.exchange_move(x naturecare_private.exchanges,wh uuid,p uuid,step text) returns void
language plpgsql security definer set search_path='' as $$
declare mid uuid; delta integer; label text;
begin
  label:=case step when 'out' then 'تسليم البديل' when 'actual' then 'إثبات خروج الصنف الفعلي'
    when 'correct' then 'تصحيح خصم الصنف المسجّل' when 'restock' then 'إعادة القطعة السليمة بعد الفحص' end;
  if step in ('out','actual') then
    delta:=-x.qty;
    delete from public.stock_reservations where exchange_id=x.id and exchange_leg=step
      and warehouse_id=wh and product_id=p and qty=x.qty;
    if not found then raise exception 'لا يوجد حجز مطابق لعملية التبديل'; end if;
    update public.stock set qty=qty+delta where warehouse_id=wh and product_id=p and qty>=x.qty;
    if not found then raise exception 'الكمية المحجوزة للتبديل غير متاحة'; end if;
  else
    delta:=x.qty;
    insert into public.stock(warehouse_id,product_id,qty) values(wh,p,delta)
      on conflict(warehouse_id,product_id) do update set qty=public.stock.qty+excluded.qty;
  end if;
  -- Committing a second sale/ordinary return would corrupt sales counts and return eligibility.
  insert into public.stock_movements(warehouse_id,product_id,qty,kind,order_id,note)
    values(wh,p,delta,'adjust',x.order_id,label||' · تبديل EX-'||x.request_no) returning id into mid;
  insert into naturecare_private.exchange_movements(exchange_id,leg,movement_id) values(x.id,step,mid);
end $$;

-- Called inside the case transition under its row lock; no client supplies a trusted row.
create function naturecare_private.exchange_stock(x naturecare_private.exchanges,op text) returns void
language plpgsql security definer set search_path='' as $$
declare
  o public.orders;
  receipt naturecare_private.exchange_quarantine;
  wh uuid:=x.warehouse_id;
  origin uuid;
  actual uuid:=case when x.reason='wrong' then x.actual_id else x.product_id end;
  replacement uuid:=case x.solution when 'same' then x.product_id when 'other' then x.replacement_id end;
  mispick boolean:=x.reason='wrong';
  covered boolean;
  valid_area boolean;
begin
  if op='release' then
    -- A failed visit releases unfulfilled holds, never a unit already collected from the customer.
    perform public.lock_stock(array(select warehouse_id from public.stock_reservations where exchange_id=x.id),
      array(select product_id from public.stock_reservations where exchange_id=x.id));
    delete from public.stock_reservations where exchange_id=x.id;
    return;
  end if;
  if actual is null or (mispick and actual=x.product_id) then
    raise exception 'حدّد الصنف المختلف الذي استلمه الزبون فعلاً قبل الإسناد';
  end if;
  select * into receipt from naturecare_private.exchange_quarantine where exchange_id=x.id for update;
  if receipt.exchange_id is not null and
      (receipt.disposition<>'hold' or receipt.qty<>x.qty or receipt.product_id<>actual) then
    raise exception 'المنتج أو الكمية لا يطابقان إيصال الاستلام المعلّق';
  end if;

  if op in ('giveback','restock','hold','damaged','supplier') then
    if receipt.exchange_id is null then raise exception 'لا يوجد إيصال استلام للقطعة'; end if;
    if op='hold' then return; end if;
    if op='restock' then
      perform public.lock_stock(array[receipt.warehouse_id],array[actual]);
      perform naturecare_private.exchange_move(x,receipt.warehouse_id,actual,'restock');
    elsif op='giveback' and wh is distinct from receipt.warehouse_id then
      raise exception 'أعد القطعة لصاحبها من مستودع الاستلام';
    end if;
    update naturecare_private.exchange_quarantine set disposition=op,resolved_at=clock_timestamp()
      where exchange_id=x.id;
    return;
  end if;

  if wh is null then raise exception 'يلزم مستودع لتنفيذ التبديل'; end if;
  select * into strict o from public.orders where id=x.order_id;
  if op='reserve' then
    if x.shipping then
      perform 1 from public.warehouses where id=wh for share;
      if not found or x.captain_id is not null then raise exception 'اختر مستودع تنفيذ الشحنة'; end if;
    else
      select (c.id=naturecare_private.area_captain(o.area_id) or
        (o.province_id is not null and w.province_id=o.province_id)) into valid_area
      from public.captains c join public.warehouses w on w.id=c.warehouse_id
      where c.id=x.captain_id and c.active and c.warehouse_id=wh for share of c,w;
      if valid_area is not true then raise exception 'اختر كابتن المنطقة أو كابتناً فعّالاً بمستودع في محافظة الطلب'; end if;
    end if;
    if x.leg='inspection' then return; end if;
    if x.leg='giveback' then
      if receipt.warehouse_id is distinct from wh then raise exception 'أعد القطعة لصاحبها من مستودع الاستلام'; end if;
      return;
    end if;
  elsif op='pickup' then
    insert into naturecare_private.exchange_quarantine(exchange_id,warehouse_id,product_id,captain_id,qty)
      values(x.id,wh,actual,x.captain_id,x.qty);
    return;
  elsif op='deliver' then
    if receipt.exchange_id is null then raise exception 'أكّد استلام القطعة أولاً'; end if;
  else
    raise exception 'عملية مخزنية غير معروفة';
  end if;

  if x.solution is null or x.solution not in ('same','other','refund')
    or (x.solution<>'refund' and replacement is null) then
    raise exception 'حدّد البديل أو الاسترجاع قبل إسناد المهمة';
  end if;
  if mispick then
    if x.parent_id is not null then
      select warehouse_id into origin from naturecare_private.exchanges where id=x.parent_id;
    else
      select coalesce((select m.warehouse_id from public.stock_movements m where m.order_id=x.order_id
        and m.product_id=x.product_id and m.kind='sale' and m.qty<0 order by m.created_at,m.id limit 1),
        o.fulfillment_warehouse_id) into origin;
    end if;
    if origin is null then raise exception 'تعذّر تحديد مستودع البيع الأصلي لمطابقة الجرد'; end if;
  end if;
  -- For a verified mis-pick with the correct SKU now sent out of that same warehouse,
  -- the invoice debit already accounts for the replacement. Charge the physical SKU only.
  covered:=mispick and wh=origin and replacement is not distinct from x.product_id;
  perform public.lock_stock(array[wh,origin],array[actual,replacement,x.product_id]);
  if op='reserve' then
    if mispick then perform naturecare_private.exchange_take_hold(x,origin,actual,'actual'); end if;
    if replacement is not null and not covered then
      perform naturecare_private.exchange_take_hold(x,wh,replacement,'out');
    end if;
  else
    if mispick then
      perform naturecare_private.exchange_move(x,origin,actual,'actual');
      if not covered then perform naturecare_private.exchange_move(x,origin,x.product_id,'correct'); end if;
    end if;
    if replacement is not null and not covered then
      perform naturecare_private.exchange_move(x,wh,replacement,'out');
    end if;
    if exists(select 1 from public.stock_reservations where exchange_id=x.id) then
      raise exception 'تغيّر حجز التبديل، راجع بيانات الإسناد';
    end if;
  end if;
end $$;

revoke all on function naturecare_private.free_units(uuid,uuid,uuid),
 naturecare_private.exchange_free(uuid,uuid),naturecare_private.exchange_available(public.orders,uuid),
 naturecare_private.exchange_take_hold(naturecare_private.exchanges,uuid,uuid,text),
 naturecare_private.exchange_move(naturecare_private.exchanges,uuid,uuid,text),
 naturecare_private.exchange_stock(naturecare_private.exchanges,text) from public,anon,authenticated,service_role;
-- One immutable settlement per executed exchange. The original delivery, custody,
-- price snapshots and payouts remain untouched. A child replaces its parent's terms.
create table naturecare_private.exchange_receipts (
  exchange_id uuid primary key references naturecare_private.exchanges(id),
  request_no bigint not null unique,
  order_id uuid not null references public.orders(id),
  item_id uuid not null references public.order_items(id),
  parent_id uuid references naturecare_private.exchange_receipts(exchange_id),
  replacement_id uuid references public.products(id),
  qty integer not null check(qty > 0),
  captain_id uuid references public.captains(id),
  currency text not null,
  customer_delta numeric(14,2) not null,
  fee numeric(14,2) not null check(fee >= 0),
  marketer_fee numeric(14,2) not null check(marketer_fee between 0 and fee),
  new_total numeric(14,2) not null check(new_total >= 0),
  new_profit numeric(14,2) not null check(new_profit >= 0),
  terms jsonb not null,
  posted_at timestamptz not null default clock_timestamp()
);
create index exchange_receipts_item on naturecare_private.exchange_receipts(item_id);
create index exchange_receipts_order on naturecare_private.exchange_receipts(order_id);
create index exchange_receipts_captain on naturecare_private.exchange_receipts(captain_id,posted_at);
create index exchange_receipts_parent on naturecare_private.exchange_receipts(parent_id);
alter table naturecare_private.exchange_receipts enable row level security;
revoke all on naturecare_private.exchange_receipts from public,anon,authenticated;
create trigger nc_exchange_receipt_immutable before update or delete on naturecare_private.exchange_receipts
 for each row execute function naturecare_private.ledger_immutable();

-- Historical beneficiaries stay fixed. Freeze the new unit shares at offer time.
create function naturecare_private.exchange_terms(p_item uuid,p_parent uuid,p_product uuid,p_qty integer,p_solution text,p_price numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 s public.order_price_snapshots; o public.orders; c public.commerce_settings;
 prev jsonb; next_terms jsonb; p public.products; base numeric; prev_receipt naturecare_private.exchange_receipts;
begin
 select * into strict s from public.order_price_snapshots where item_id=p_item;
 select ord.* into strict o from public.orders ord join public.order_items i on i.order_id=ord.id where i.id=p_item;
 if p_parent is not null then
   select * into strict prev_receipt from naturecare_private.exchange_receipts
   where exchange_id=p_parent and item_id=p_item and qty>=p_qty and replacement_id is not null;
   prev:=prev_receipt.terms->'new';
 else
   select jsonb_build_object('admin',s.admin_price,'supervisor',s.marketer_price-s.admin_price,
      'manager',s.manager_share,'deputy',s.deputy_share,'points',coalesce(cap.marketer_points,0),
      'cost',coalesce(cap.cost,0),'original',true)
   into prev from public.order_items i left join public.order_item_capital cap on cap.item_id=i.id where i.id=p_item;
 end if;
 if p_solution='same' then
   next_terms:=prev;
 elsif p_solution='refund' then
   next_terms:=jsonb_build_object('admin',0,'supervisor',0,'manager',0,'deputy',0,'points',0,'cost',0,'original',false);
 elsif p_solution='other' then
   select * into strict p from public.products where id=p_product;
   select * into strict c from public.commerce_settings where id;
   base:=coalesce((naturecare_private.order_product_terms(o,p_product)->>'admin_price')::numeric,p.price);
   if base is null or p_price is null or p_price < base then raise exception 'تعذّر تثبيت حصص المنتج البديل'; end if;
   next_terms:=jsonb_build_object('admin',base,'supervisor',p_price-base,
     'manager',case when s.manager_auth_id is null then 0 else round(base*c.manager_rate/100,2) end,
     'deputy',case when s.deputy_auth_id is null then 0 else round(base*c.deputy_rate/100,2) end,
     'points',p.marketer_points,'cost',coalesce(p.cost,0),'original',false);
 else
   raise exception 'حدّد حل التبديل قبل اعتماد التسوية';
 end if;
 return jsonb_build_object('old',prev,'new',next_terms,
   'points_delta',p_qty*((next_terms->>'points')::bigint-(prev->>'points')::bigint),
   'supervisor_delta',p_qty*((next_terms->>'supervisor')::numeric-(prev->>'supervisor')::numeric),
   'manager_delta',p_qty*((next_terms->>'manager')::numeric-(prev->>'manager')::numeric),
   'deputy_delta',p_qty*((next_terms->>'deputy')::numeric-(prev->>'deputy')::numeric));
end $$;

-- Subtract spent points through the existing debt mechanism. Do not renew expiry.
create function naturecare_private.exchange_points(o public.orders,p_delta bigint)
returns void language plpgsql security definer set search_path='' as $$
declare lot naturecare_private.marketer_point_lots; debt bigint; valid_days integer; stamp timestamptz;
begin
 if p_delta=0 then return; end if;
 perform pg_advisory_xact_lock(61374,hashtext(o.membership_id::text));
 select * into lot from naturecare_private.marketer_point_lots where order_id=o.id for update;
 if p_delta>0 then
   if lot.order_id is null then
     select validity_days into valid_days from public.marketer_programme_settings where id;
     stamp:=coalesce(o.delivered_at,o.status_at,o.created_at);
     insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at,expires_at)
       values(o.id,o.membership_id,p_delta,p_delta,stamp,stamp+make_interval(days=>valid_days));
   elsif lot.reversed_at is not null then
     update naturecare_private.marketer_point_lots set earned=p_delta,remaining=p_delta,debt_payment=0,reversed_at=null where order_id=o.id;
   else
     update naturecare_private.marketer_point_lots set earned=earned+p_delta,remaining=remaining+p_delta where order_id=o.id;
   end if;
 elsif lot.order_id is not null and lot.reversed_at is null then
   debt:=greatest(0,least(lot.earned,-p_delta)-lot.remaining);
   if lot.earned<=-p_delta then
     update naturecare_private.marketer_point_lots set reversed_at=now() where order_id=o.id;
   else
     update naturecare_private.marketer_point_lots set earned=earned+p_delta,remaining=greatest(0,remaining+p_delta) where order_id=o.id;
   end if;
   if debt>0 then
     insert into naturecare_private.marketer_point_debts(member_id,points) values(o.membership_id,debt)
     on conflict(member_id) do update set points=naturecare_private.marketer_point_debts.points+excluded.points;
   end if;
 end if;
 perform naturecare_private.marketer_settle_debt(o.membership_id);
end $$;

-- Each posting has a unique receipt reference; replay cannot post either leg again.
do $$
declare t text; extra text; constraint_name text; original text;
begin
 foreach t in array array['ledger_entries','custody_entries'] loop
   constraint_name:=t||'_kind_check';
   extra:=case t when 'ledger_entries' then 'exchange_profit' else 'exchange_cash' end;
   select pg_get_expr(conbin,conrelid) into strict original from pg_constraint
     where conname=constraint_name and conrelid=('naturecare_private.'||t)::regclass;
   execute format('alter table naturecare_private.%I drop constraint %I, add constraint %I check ((%s) or kind in (%L,%L))',
     t,constraint_name,constraint_name,original,extra,'exchange_fee');
 end loop;
end $$;
alter table naturecare_private.custody_entries add column exchange_id uuid references naturecare_private.exchange_receipts(exchange_id);
create unique index custody_exchange_post_once on naturecare_private.custody_entries(exchange_id,kind) where exchange_id is not null;
create view naturecare_private.exchange_custody as
 select r.captain_id,r.posted_at at,t.kind,t.amount,r.currency,r.exchange_id,t.title||' #'||r.request_no note
 from naturecare_private.exchange_receipts r
 cross join lateral (values
  ('exchange_cash',r.customer_delta,case when r.customer_delta>0 then 'تحصيل فرق التبديل' else 'ردّ فرق التبديل' end),
  ('exchange_fee',-r.fee,'أجرة التبديل')
 ) t(kind,amount,title) where r.captain_id is not null and t.amount<>0;
revoke all on naturecare_private.exchange_custody from public,anon,authenticated;

-- Live progress consumes the quantities still held by the buyer. A same-product
-- correction keeps any gift/offer conditions; an alternative is not a new order.
create view naturecare_private.exchange_sale_lines as
 select i.id,i.order_id,i.product_id,i.qty,
    i.wallet_returned_qty+coalesce((select sum(r.qty) from naturecare_private.exchange_receipts r
      where r.item_id=i.id and r.parent_id is null),0)::integer wallet_returned_qty,
    i.unit_price,i.offer,s.team_id,s.marketer_price,s.marketer_profit,s.admin_price,c.marketer_points
 from public.order_items i left join public.order_price_snapshots s on s.item_id=i.id
 left join public.order_item_capital c on c.item_id=i.id
 union all
 select r.exchange_id,r.order_id,r.replacement_id,r.qty,
    coalesce((select sum(ch.qty) from naturecare_private.exchange_receipts ch where ch.parent_id=r.exchange_id),0)::integer,
    case when (r.terms#>>'{new,original}')::boolean then i.unit_price else r.new_total/r.qty end,
    case when (r.terms#>>'{new,original}')::boolean then i.offer end,s.team_id,
    (r.terms#>>'{new,admin}')::numeric+(r.terms#>>'{new,supervisor}')::numeric,r.new_profit/r.qty,
    (r.terms#>>'{new,admin}')::numeric,(r.terms#>>'{new,points}')::integer
 from naturecare_private.exchange_receipts r join public.order_items i on i.id=r.item_id
 join public.order_price_snapshots s on s.item_id=r.item_id where r.replacement_id is not null;
revoke all on naturecare_private.exchange_sale_lines from public,anon,authenticated;

-- Changes are narrowly applied to the installed functions to preserve their existing filters,
-- time windows and offer rules. Fail the migration if an upstream definition no longer matches.
do $$
declare fn regprocedure; src text; upd text;
begin
 foreach fn in array array[
   'naturecare_private.goal_metric_progress(public.marketer_sales_goals,uuid)'::regprocedure,
   'naturecare_private.challenge_rows(naturecare_private.team_challenges)'::regprocedure,
   'naturecare_private.reward_wheel_progress(uuid,text,timestamptz,timestamptz,uuid,uuid)'::regprocedure,
   'naturecare_private.monthly_activity_candidates(uuid,naturecare_private.monthly_activity_steps,timestamptz,timestamptz,timestamptz,uuid[],boolean,uuid[])'::regprocedure
 ] loop
   src:=pg_get_functiondef(fn);
   upd:=replace(src,'public.order_items i','naturecare_private.exchange_sale_lines i');
   if upd=src then raise exception 'exchange progress source missing: %',fn; end if;
   upd:=replace(upd,' join public.order_item_capital c on c.item_id=i.id','');
   upd:=replace(upd,'c.marketer_points','i.marketer_points');
   upd:=replace(upd,' join public.order_price_snapshots s on s.item_id = i.id','');
   upd:=replace(replace(replace(replace(upd,'s.marketer_price','i.marketer_price'),
     's.marketer_profit','i.marketer_profit'),'s.admin_price','i.admin_price'),'s.team_id','i.team_id');
   upd:=replace(upd,'when ''orders'' then 1','when ''orders'' then case when exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=o.id and l.qty>l.wallet_returned_qty) then 1 else 0 end');
   upd:=replace(upd,'old.delivered_at<eligible.delivered_at','old.delivered_at<eligible.delivered_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=old.id and l.qty>l.wallet_returned_qty)');
   upd:=replace(upd,'and delivered_at<g.starts_at;','and delivered_at<g.starts_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=orders.id and l.qty>l.wallet_returned_qty);');
   upd:=replace(upd,'o.wallet_refunded_total)',
     'o.wallet_refunded_total+coalesce((select sum(ex.customer_delta) from naturecare_private.exchange_receipts ex where ex.order_id=o.id),0))');
   execute upd;
 end loop;
 src:=pg_get_functiondef('naturecare_private.goal_profit_rows(uuid,timestamptz,timestamptz)'::regprocedure);
 upd:=replace(src,'e.kind = ''order_return''','e.kind in (''order_return'',''exchange_profit'')');
 if src=upd then raise exception 'exchange goal reversal anchor missing'; end if;
 execute upd;
end $$;

-- The funding engine may only settle original units retained by the customer.
-- A different replacement is not offered to investors a second time. Reducing
-- the linked quantity uses the engine's existing release/reallocation path.
alter function naturecare_private.invest_item_view(uuid) rename to invest_item_before_exchange;
create function naturecare_private.invest_item_view(p_item uuid)
returns table(order_id uuid,order_no bigint,product_id uuid,qty integer,source text,order_created_at timestamptz,
 alive boolean,eligible_at timestamptz,warehouse_id uuid,attribution text,seller_id uuid,supervisor_id uuid,
 team_id uuid,membership_id uuid,void_reason text)
language sql stable security definer set search_path='' as $$
 select v.order_id,v.order_no,v.product_id,greatest(0,v.qty-x.removed),v.source,v.order_created_at,
    v.alive and v.qty>x.removed,v.eligible_at,v.warehouse_id,v.attribution,v.seller_id,v.supervisor_id,
    v.team_id,v.membership_id,case when v.alive and v.qty<=x.removed then 'exchange' else v.void_reason end
 from naturecare_private.invest_item_before_exchange(p_item) v
 cross join lateral (
   select coalesce(sum(r.qty),0)::integer removed from naturecare_private.exchange_receipts r
    where r.item_id=p_item and (r.terms#>>'{old,original}')::boolean and not (r.terms#>>'{new,original}')::boolean
 ) x
$$;

-- The interim delta on a shipping sale not yet paid enters its eventual
-- original credit once. No early debit is made against an uncredited profit.
alter function naturecare_private.order_share_participants(uuid) rename to order_participants_before_exchange;
create function naturecare_private.order_share_participants(p_order uuid)
returns table(user_id uuid,role text,amount numeric)
language sql stable security definer set search_path='' as $$
 select x.user_id,x.role,sum(x.amount) from (
   select * from naturecare_private.order_participants_before_exchange(p_order)
   union all
   select share.user_id,share.role,share.amount
   from naturecare_private.exchange_receipts r join public.order_price_snapshots s on s.item_id=r.item_id
   join public.marketer_memberships m on m.id=s.membership_id
   cross join lateral (values
     (m.auth_user_id,'marketer',(r.terms->>'profit_delta')::numeric),
     (s.supervisor_auth_id,'supervisor',(r.terms->>'supervisor_delta')::numeric),
     (s.manager_auth_id,'manager',(r.terms->>'manager_delta')::numeric),
     (s.deputy_auth_id,'deputy',(r.terms->>'deputy_delta')::numeric)
   ) share(user_id,role,amount)
   where r.order_id=p_order and share.user_id is not null
 ) x group by x.user_id,x.role
$$;

create function naturecare_private.exchange_settle(x naturecare_private.exchanges)
returns void language plpgsql security definer set search_path='' as $$
declare
 o public.orders; s public.order_price_snapshots; seller uuid; share record;
 actor uuid:=public.current_business_auth_id(); t jsonb:=x.quote->'terms';
 investor naturecare_private.invest_links; overflow_qty integer; units integer;
begin
 select * into strict o from public.orders where id=x.order_id for update;
 if exists(select 1 from naturecare_private.exchange_receipts where exchange_id=x.id) then return; end if;
 if o.status<>'delivered' or o.order_source<>'marketer_app' or x.leg<>'exchange' or not x.picked
    or x.solution not in ('same','other','refund') or x.shipping is distinct from (x.captain_id is null)
    or jsonb_typeof(t) is distinct from 'object' or (t->>'points_delta') is null
    or x.customer_delta is distinct from (x.quote->>'customer_delta')::numeric
    or (x.quote->>'profit_delta') is null or x.marketer_fee>0 and x.reason<>'entry' then
   raise exception 'بيانات تسوية التبديل غير مكتملة';
 end if;
 select a.* into strict s from public.order_price_snapshots a join public.order_items i on i.id=a.item_id
    where i.order_id=o.id and a.item_id=x.item_id;
 select auth_user_id into strict seller from public.marketer_memberships where id=s.membership_id;
 if seller is null then raise exception 'تعذّر تحديد حساب المسوّقة الأصلي'; end if;
 t:=t||jsonb_build_object('profit_delta',(x.quote->>'profit_delta')::numeric,
   'actual_cost',coalesce((select cost from public.products where id=coalesce(x.actual_id,x.product_id)),0));
 if x.solution<>'refund' then
   t:=jsonb_set(t,'{new}',(t->'new')||(select jsonb_build_object('name',name,'cost',case when x.reason='wrong' and x.solution='same' then (t#>>'{old,cost}')::numeric else coalesce(cost,0) end)
      from public.products where id=coalesce(x.replacement_id,x.product_id)));
 end if;
 if (t#>>'{old,original}')::boolean and not (t#>>'{new,original}')::boolean then
   perform naturecare_private.invest_lock_products(array[(select product_id from public.order_items where id=x.item_id)]);
 end if;
 insert into naturecare_private.exchange_receipts(exchange_id,request_no,order_id,item_id,parent_id,replacement_id,qty,
    captain_id,currency,customer_delta,fee,marketer_fee,new_total,new_profit,terms)
 values(x.id,x.request_no,x.order_id,x.item_id,x.parent_id,
    case when x.solution<>'refund' then coalesce(x.replacement_id,x.product_id) end,x.qty,x.captain_id,
    naturecare_private.currency_label(),x.customer_delta,x.fee,x.marketer_fee,(x.quote->>'total')::numeric,
    (x.quote->>'old_profit')::numeric+(x.quote->>'profit_delta')::numeric,t);

 for share in select * from (values
    (seller,'marketer',(t->>'profit_delta')::numeric),
    (s.supervisor_auth_id,'supervisor',(t->>'supervisor_delta')::numeric),
    (s.manager_auth_id,'manager',(t->>'manager_delta')::numeric),
    (s.deputy_auth_id,'deputy',(t->>'deputy_delta')::numeric)
 ) a(user_id,role,delta) where a.user_id is not null order by a.user_id,a.role loop
   if o.fulfillment_type is distinct from 'shipping' or o.cod_state='settled' then
     perform naturecare_private.ledger_add(share.user_id,share.role,'exchange_profit',share.delta,o.id,x.id,
       'تسوية ربح التبديل #'||x.request_no||' للطلب #'||o.order_no,actor,'exchange-profit:'||x.id||':'||share.role);
   end if;
   if share.role='marketer' and x.marketer_fee>0 then
     perform naturecare_private.ledger_add(seller,'marketer','exchange_fee',-x.marketer_fee,o.id,x.id,
       'حصة المسوّقة من أجرة التبديل #'||x.request_no,actor,'exchange-fee:'||x.id);
   end if;
 end loop;
 insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,exchange_id,note)
   select captain_id,at,kind,amount,currency,exchange_id,note from naturecare_private.exchange_custody where exchange_id=x.id;
 perform naturecare_private.exchange_points(o,(t->>'points_delta')::bigint);

 if (t#>>'{old,original}')::boolean and not (t#>>'{new,original}')::boolean
     and exists(select 1 from naturecare_private.invest_sale_items where item_id=x.item_id) then
   select v.qty into units from naturecare_private.invest_item_view(x.item_id) v;
   -- Partial disputes preserve what was already disbursed and never claw back money.
   if units>0 then
     select coalesce(sum(qty),0)-units into overflow_qty from naturecare_private.invest_links
       where item_id=x.item_id and status='settled';
     for investor in select * from naturecare_private.invest_links where item_id=x.item_id and status='settled'
       order by settled_at desc,id for update loop
       exit when overflow_qty<=0;
       if investor.qty>overflow_qty then
         update naturecare_private.invest_links set qty=qty-overflow_qty where id=investor.id;
         insert into naturecare_private.invest_links(item_id,position_id,campaign_id,product_id,qty,status,created_at,
             eligible_at,settled_at,run_id,closed_at,reason)
           values(investor.item_id,investor.position_id,investor.campaign_id,investor.product_id,overflow_qty,
             'disputed',investor.created_at,investor.eligible_at,investor.settled_at,investor.run_id,clock_timestamp(),
             'returned_after_settlement') returning * into investor;
       else
         update naturecare_private.invest_links set status='disputed',closed_at=clock_timestamp(),
           reason='returned_after_settlement' where id=investor.id;
       end if;
       perform naturecare_private.invest_log('system','sale',x.item_id,'disputed',null,
          jsonb_build_object('link_id',investor.id,'exchange_id',x.id,'qty',investor.qty,'run_id',investor.run_id,
          'position_id',investor.position_id,'campaign_id',investor.campaign_id,'order_no',o.order_no));
       overflow_qty:=overflow_qty-investor.qty;
     end loop;
   end if;
   perform naturecare_private.invest_sync_item(x.item_id);
 end if;
end $$;
revoke all on function naturecare_private.exchange_terms(uuid,uuid,uuid,integer,text,numeric),
 naturecare_private.exchange_points(public.orders,bigint),naturecare_private.exchange_settle(naturecare_private.exchanges),
 naturecare_private.order_share_participants(uuid),naturecare_private.order_participants_before_exchange(uuid),
 naturecare_private.invest_item_view(uuid),naturecare_private.invest_item_before_exchange(uuid) from public,anon,authenticated;

-- Include both signed cash and wages independently in the source-based balance.
create function public.captain_exchange_net(p_captain uuid,p_fee_only boolean)
returns numeric language sql stable security definer set search_path='' as $$
 select case when public.is_admin() or public.my_captain_id()=p_captain
   or current_setting('role',true)='service_role'
   or (session_user in ('postgres','supabase_admin') and current_setting('role',true)='none') then
   (select coalesce(sum(case when p_fee_only then fee else customer_delta-fee end),0)
    from naturecare_private.exchange_receipts where captain_id=p_captain) else 0 end
$$;
revoke all on function public.captain_exchange_net(uuid,boolean) from public,anon;
grant execute on function public.captain_exchange_net(uuid,boolean) to authenticated,service_role;
do $$
declare src text:=pg_get_viewdef('public.captain_balances'::regclass,true); upd text;
begin
 upd:=replace(src,' AS balance',' + public.captain_exchange_net(id,false) AS balance');
 upd:=replace(upd,' AS fees_total',' + public.captain_exchange_net(id,true) AS fees_total');
 if strpos(upd,'captain_exchange_net(id,false)')=0 or strpos(upd,'captain_exchange_net(id,true)')=0
   then raise exception 'captain_balances exchange anchors missing'; end if;
 execute 'create or replace view public.captain_balances with (security_invoker=true) as '||upd;
end $$;

alter function naturecare_private.rebuild_custody() rename to rebuild_custody_before_exchange;
create function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.rebuild_custody_before_exchange();
 insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,exchange_id,note,source)
   select captain_id,at,kind,amount,currency,exchange_id,note,'backfill' from naturecare_private.exchange_custody;
 return (select count(*)::integer from naturecare_private.custody_entries);
end $$;
alter function naturecare_private.custody_title(text) rename to custody_title_before_exchange;
create function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path='' as $$
 select case p_kind when 'exchange_cash' then 'فرق التبديل' when 'exchange_fee' then 'أجرة التبديل'
   else naturecare_private.custody_title_before_exchange(p_kind) end
$$;
alter function naturecare_private.round_summary(uuid,timestamptz,timestamptz) rename to round_summary_before_exchange;
create function naturecare_private.round_summary(p_captain uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_set(result,'{money}',(result->'money')||jsonb_build_object(
    'exchange_cash',coalesce(sum(e.amount) filter(where e.kind='exchange_cash'),0),
    'exchange_fees',coalesce(-sum(e.amount) filter(where e.kind='exchange_fee'),0)))
 from (select naturecare_private.round_summary_before_exchange(p_captain,p_from,p_to) result) x
 left join naturecare_private.custody_entries e on e.captain_id=p_captain and e.at>=p_from and e.at<p_to
   and e.kind in ('exchange_cash','exchange_fee') group by result
$$;
revoke all on function naturecare_private.rebuild_custody(),naturecare_private.rebuild_custody_before_exchange(),
 naturecare_private.custody_title(text),naturecare_private.custody_title_before_exchange(text),
 naturecare_private.round_summary(uuid,timestamptz,timestamptz),naturecare_private.round_summary_before_exchange(uuid,timestamptz,timestamptz)
 from public,anon,authenticated;

-- Extend the installed report queries in place, retaining their authorization, filters, and paging.
create function naturecare_private.exchange_report_patch(fn regprocedure,needle text,repl text)
returns void language plpgsql set search_path='' as $$
declare src text:=pg_get_functiondef(fn); upd text:=replace(src,needle,repl);
begin
 if upd=src then raise exception 'missing exchange report anchor: % at %',fn,needle; end if;
 execute upd;
end $$;
revoke all on function naturecare_private.exchange_report_patch(regprocedure,text,text) from public,anon,authenticated;
do $change$
declare fn regprocedure;
begin
 fn:='naturecare_private.custody_audit_snapshot()'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$),
expected as materialized($$,$$ union all
 select e.captain_id,e.kind,e.exchange_id::text,e.currency,e.amount,jsonb_build_object('note',e.note)
 from naturecare_private.exchange_custody e
),
expected as materialized($$);
 perform naturecare_private.exchange_report_patch(fn,$$when kind='reward_delivery_fee' then 'reward'$$,
    $$when kind in ('exchange_cash','exchange_fee') then kind when kind='reward_delivery_fee' then 'reward'$$);
 perform naturecare_private.exchange_report_patch(fn,$$when kind='reward_delivery_fee' then reward_claim_id::text$$,
    $$when kind in ('exchange_cash','exchange_fee') then exchange_id::text when kind='reward_delivery_fee' then reward_claim_id::text$$);
 fn:='naturecare_private.financial_rows(uuid,uuid,uuid,text)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,'c.invest_deposit_id,c.reward_claim_id)','c.invest_deposit_id,c.reward_claim_id,c.exchange_id)');
 fn:='naturecare_private.custody_row_json(bigint,timestamptz,text,numeric,text,uuid,uuid,uuid,text,text,numeric)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$|| case when p_kind='reward_delivery_fee'$$,
    $$|| case when p_kind in ('exchange_cash','exchange_fee') then coalesce((
         select jsonb_build_object('exchange_id',r.exchange_id,'exchange_no',r.request_no)
         from naturecare_private.custody_entries ce join naturecare_private.exchange_receipts r on r.exchange_id=ce.exchange_id
         where ce.seq=p_seq),'{}'::jsonb)
      when p_kind='reward_delivery_fee'$$);
 fn:='public.captain_custody_entry(bigint)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$elsif result->>'kind'='reward_delivery_fee' then$$,
    $$elsif result->>'kind' in ('exchange_cash','exchange_fee') then
      result:=result||jsonb_build_object('why',case when result->>'kind'='exchange_fee'
        then 'خُصمت أجرة تنفيذ التبديل من المبلغ المستحق للشركة'
        when (result->>'amount')::numeric<0 then 'انخفضت عهدتك بعد ردّ فرق السعر للزبون'
        else 'زادت عهدتك بعد تحصيل فرق السعر من الزبون' end||' في التبديل رقم #'||(result->>'exchange_no')||'.');
    elsif result->>'kind'='reward_delivery_fee' then$$);
 fn:='public.captain_account_overview(date,date)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$'reward_delivery_fees', fees,$$,$$'reward_delivery_fees', fees,
    'exchange_cash',coalesce((select sum(amount) from e where kind='exchange_cash'),0),
    'exchange_fees',coalesce((select -sum(amount) from e where kind='exchange_fee'),0),$$);
 perform naturecare_private.exchange_report_patch(fn,',0)+fees)',$$,0)+fees+coalesce((select -sum(amount) from e where kind='exchange_fee'),0))$$);
 fn:='public.captain_statement(uuid)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$select jsonb_build_object('id',p.claim_id,$$,$$select jsonb_build_object(
      'id',r.exchange_id,'kind','exchange_fee','order_id',r.order_id,'exchange_no',r.request_no,
      'delivery_fee',r.fee,'delivered_at',r.posted_at,'customer_name','تبديل')
    from naturecare_private.exchange_receipts r where r.captain_id=p_captain and r.fee>0
    union all
    select jsonb_build_object('id',p.claim_id,$$);
 fn:='public.captain_issue_statement(date,date,text)'::regprocedure;
 perform naturecare_private.exchange_report_patch(fn,$$select coalesce(jsonb_agg(x order by x->>'at'),'[]'::jsonb) into lines from jsonb_array_elements(lines) x;$$,
    $$lines:=lines||coalesce((select jsonb_agg(jsonb_build_object('at',r.posted_at,'kind','exchange_fee',
      'title','أجرة التبديل','amount',r.fee,'exchange_id',r.exchange_id,'exchange_no',r.request_no,'order_id',r.order_id))
      from naturecare_private.exchange_receipts r where r.captain_id=me and r.posted_at>=t1 and r.posted_at<t2 and r.fee>0),'[]'::jsonb);
    select coalesce(jsonb_agg(x order by x->>'at'),'[]'::jsonb) into lines from jsonb_array_elements(lines) x;$$);
 -- A partly reversed points lot can have fewer earned points than a pending prize
 -- used. Return only the available room, then cancel debt with the remainder.
 select p.oid::regprocedure into strict fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where p.proname='admin_marketer_reward_decision_before_club' and n.nspname in('public','naturecare_private');
 perform naturecare_private.exchange_report_patch(fn,
    $$update naturecare_private.marketer_point_lots set remaining=remaining+used.points where order_id=used.order_id;
   else$$,
    $$select least(used.points,earned-remaining) into outstanding from naturecare_private.marketer_point_lots where order_id=used.order_id for update;
    update naturecare_private.marketer_point_lots set remaining=remaining+outstanding where order_id=used.order_id;
    used.points:=used.points-outstanding;
   end if;
   if used.points>0 then$$);
 perform naturecare_private.exchange_report_patch(fn,$$outstanding:=least(refunded,lot.debt_payment);$$,
    $$select least(refunded,lot.debt_payment,earned-remaining) into outstanding from naturecare_private.marketer_point_lots where order_id=lot.order_id;$$);
end $change$;
drop function naturecare_private.exchange_report_patch(regprocedure,text,text);

-- Quote from the saved invoice, not today's catalogue. Protected groups allow a like-for-like
-- correction but a change of consideration must also pass the existing offer/voucher checks.
create function naturecare_private.exchange_quote(o public.orders,line_id uuid,parent uuid,n integer,
 reason text,solution text,replacement uuid,profit numeric,agreed numeric,skip_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 i public.order_items; s public.order_price_snapshots; prev naturecare_private.exchanges;
 old_product uuid; paid numeric; earned numeric; price numeric; cap numeric; total numeric;
 available integer:=0; terms jsonb; available_qty integer; packet jsonb; original_net numeric; consumed int;
begin
 if reason is null or reason not in ('wrong','entry','defect','shipping_damage','delivery_damage','preference') then raise exception 'حددي سبب التبديل'; end if;
 if reason='shipping_damage' and o.fulfillment_type is distinct from 'shipping' then raise exception 'تلف أثناء الشحن مخصص لطلبات الشحن'; end if;
 if reason='delivery_damage' and o.fulfillment_type is distinct from 'delivery' then raise exception 'تحققي من نوع التوصيل'; end if;
 if solution is null or solution not in ('wait','same','other','refund') then raise exception 'اختاري طريقة التبديل'; end if;
 select * into i from public.order_items a where a.id=line_id and a.order_id=o.id;
 select * into s from public.order_price_snapshots a where a.item_id=i.id;
 if i.id is null or s.item_id is null then raise exception 'تعذّر تحديد تسعير القطعة من الفاتورة، راجعي الإدارة'; end if;
 old_product:=i.product_id;
 available_qty:=i.qty-i.wallet_returned_qty;
 if parent is not null then
  select * into prev from naturecare_private.exchanges a where a.id=parent and a.item_id=i.id
    and a.status in ('completed','closed') and a.solution in ('same','other');
  if prev.id is null then raise exception 'تعذّر التحقق من إيصال التبديل السابق'; end if;
  old_product:=prev.replacement_id;
  available_qty:=prev.qty;
 end if;
 if n is null or n<1 or n>available_qty-naturecare_private.exchange_held(line_id,parent,skip_id) then
   raise exception 'الكمية تتجاوز المتبقي أو يوجد طلب تبديل جارٍ لهذه القطعة'; end if;
 select coalesce(sum(a.qty),0)::integer into consumed from naturecare_private.exchanges a
   where a.item_id=line_id and a.parent_id is not distinct from parent and a.status in ('completed','closed');
 if parent is null and o.reward_voucher is not null and exists(
   select from naturecare_private.reward_order_lines d where d.item_id=line_id and d.discount>0)
   and naturecare_private.exchange_held(line_id,null,skip_id)>consumed then
    raise exception 'أكمل التبديل السابق لتحديد المتبقي من خصم القسيمة'; end if;
 packet:=jsonb_build_array(jsonb_build_object('item_id',i.id,'qty',n));
 if parent is not null then
  if solution in ('other','refund') and (prev.quote#>>'{terms,new,original}')::boolean then
   perform naturecare_private.offer_return_check(o.id,packet);
  end if;
  paid:=round((prev.quote->>'total')::numeric*(n+consumed)/prev.qty,2)
        -round((prev.quote->>'total')::numeric*consumed/prev.qty,2);
  earned:=(prev.quote->>'profit')::numeric*n;
  price:=(prev.quote->>'price')::numeric;
 else
  earned:=s.marketer_profit*n;
  price:=s.marketer_price;
  if solution in ('other','refund') then
    -- Retain all bundle, gift and return-eligibility checks before apportioning the invoice.
    perform naturecare_private.order_return_compute(o,packet);
  end if;
  if o.reward_voucher is not null then
    paid:=naturecare_private.reward_return_net(o.id,packet);
  else
    consumed:=consumed+i.wallet_returned_qty;
    select sum(b.qty*b.unit_price) into original_net from public.order_items b where b.order_id=o.id;
    paid:=coalesce(round((n+consumed)*i.unit_price*(o.items_total-o.discount)/nullif(original_net,0),2)
         -round(consumed*i.unit_price*(o.items_total-o.discount)/nullif(original_net,0),2),0);
  end if;
  paid:=least(paid,greatest(0,o.items_total-o.discount-o.wallet_refunded_total-
      coalesce((select sum((a.quote->>'paid')::numeric) from naturecare_private.exchanges a
        where a.order_id=o.id and a.parent_id is null and a.status in ('completed','closed')),0)));
 end if;
 cap:=earned/n;
 total:=paid;
 if solution='other' then
  if replacement is null or replacement=old_product then raise exception 'اختاري منتجاً مختلفاً'; end if;
  terms:=naturecare_private.order_product_terms(o,replacement);
  price:=(terms->>'price')::numeric; cap:=(terms->>'max_profit')::numeric;
  if price is null or cap is null then raise exception 'تعذّر تسعير البديل حالياً، اختاري انتظار المعالجة'; end if;
  if reason='entry' then
   if agreed is null or agreed<0 or agreed<>round(agreed,2) then raise exception 'أدخلي المبلغ المتفق عليه للكمية'; end if;
   profit:=(agreed/n)-price;
  else
   profit:=coalesce(profit,least(earned/n,cap));
   if profit*n>earned then raise exception 'لا يمكن زيادة الربح عند معالجة الشكوى'; end if;
  end if;
  if profit<0 or profit>cap or profit<>round(profit,2) then raise exception 'الربح خارج حدود البديل، راجعي الإدارة أو اختاري بديلاً آخر'; end if;
  total:=(price+profit)*n;
  available:=naturecare_private.exchange_available(o,replacement);
 elsif solution='refund' then
  profit:=0; price:=0; cap:=0; total:=0;
 else
  if solution='same' and reason='entry' then raise exception 'حددي المنتج الصحيح لتصحيح خطأ التسجيل'; end if;
  profit:=earned/n;
  if solution='same' then available:=naturecare_private.exchange_available(o,old_product); end if;
 end if;
 if paid is null or earned is null or paid<0 or total<0 then raise exception 'تحتاج الفاتورة مطابقة مالية'; end if;
 return jsonb_build_object('paid',paid,'old_profit',earned,'price',price,'cap',cap,'profit',profit,'total',total,
   'customer_delta',total-paid,'profit_delta',profit*n-earned,'available',available);
end $$;

-- Explicit, narrow projection for the courier. Never return evidence, staff notes, shares or margins.
create function naturecare_private.exchange_view(x naturecare_private.exchanges,r text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; j jsonb; hist jsonb; active_leg boolean:=x.leg='exchange';
begin
 select * into strict o from public.orders where id=x.order_id;
 j:=jsonb_build_object('id',x.id,'request_no',x.request_no,'revision',x.revision,'status',x.status,'leg',x.leg,
   'order_no',o.order_no,'customer_name',o.customer_name,'customer_phone',o.customer_phone,'customer_address',o.customer_address,
   'shipping',x.shipping,'qty',x.qty,'product_name',(select name from public.products where id=x.product_id),
   'actual_name',(select name from public.products where id=x.actual_id),
   'replacement_name',(select name from public.products where id=x.replacement_id),
   'solution',x.solution,'picked',x.picked,'customer_delta',case when r='captain' and not active_leg then 0 else x.customer_delta end,
   'fee',x.fee,'created_at',x.created_at,'due_at',x.due_at,'updated_at',x.updated_at,'tracking',x.tracking,'task_note',x.task_note);
 if r='captain' then return j; end if;
 select coalesce(jsonb_agg(jsonb_build_object('at',e.at,'action',e.action,'role',e.role,'note',e.note)||
   case when r='admin' then jsonb_build_object('internal',e.internal,'actor',naturecare_private.person_name(e.actor_id)) else '{}' end
   order by e.seq),'[]') into hist from naturecare_private.exchange_events e where e.exchange_id=x.id;
 j:=j||jsonb_build_object('order_id',o.id,'item_id',x.item_id,'parent_id',x.parent_id,'request_id',x.request_id,
  'product_id',x.product_id,'actual_id',x.actual_id,'replacement_id',x.replacement_id,'reason',x.reason,'note',x.note,
  'lot',x.lot,'agreed',x.agreed,'photos',x.photos,'quote',case when r='admin' then x.quote else x.quote-'terms' end,
  'marketer_fee',x.marketer_fee,'history',hist,'disposition',x.disposition,'carrier_name',x.carrier_name,'completed_at',x.completed_at);
 if r='admin' then
  j:=j||jsonb_build_object('captain_id',x.captain_id,'warehouse_id',x.warehouse_id,
    'receipt_warehouse_id',(select warehouse_id from naturecare_private.exchange_quarantine where exchange_id=x.id),
    'receipt_warehouse_name',(select w.name from naturecare_private.exchange_quarantine q join public.warehouses w on w.id=q.warehouse_id where q.exchange_id=x.id),
    'marketer_name',(select name from public.marketer_memberships where id=o.membership_id),
    'owner_name',(select coalesce(a.name,a.email) from public.admins a where a.auth_user_id=x.owner_id),'contacted_at',x.contacted_at);
 end if;
 return j;
end $$;

create function naturecare_private.exchange_context(o public.orders,r text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('order_id',o.id,'order_no',o.order_no,'shipping',o.fulfillment_type='shipping','customer_name',o.customer_name,
 'items',coalesce((select jsonb_agg(jsonb_build_object('item_id',i.id,'product_id',i.product_id,'name',s.product_name,'qty',i.qty,
  'remaining',i.qty-i.wallet_returned_qty-h.n,'returned',i.wallet_returned_qty,'held',h.n,
  'paid',case when o.reward_voucher is not null then naturecare_private.reward_return_net(o.id,jsonb_build_array(jsonb_build_object('item_id',i.id,'qty',1)))
   else coalesce(round(i.unit_price*(o.items_total-o.discount)/nullif((select sum(v.qty*v.unit_price) from public.order_items v where v.order_id=o.id),0),2),0) end,
  'profit',s.marketer_profit) order by i.id)
 from public.order_items i join public.order_price_snapshots s on s.item_id=i.id
 cross join lateral (select naturecare_private.exchange_held(i.id,null) n) h where i.order_id=o.id),'[]'),
 'cases',coalesce((select jsonb_agg(naturecare_private.exchange_view(x,r) order by x.updated_at desc) from naturecare_private.exchanges x
 where x.order_id=o.id),'[]'))
$$;

create function naturecare_private.exchange_products(o public.orders,q text,skip integer,actual boolean)
returns jsonb language sql stable security definer set search_path='' as $$
 with candidates as materialized (
  select p.id,p.name,case when actual then '{}'::jsonb else naturecare_private.order_product_terms(o,p.id) end terms
  from public.products p where (actual or (p.active and p.app_published and p.archived_at is null))
   and (position(lower(q) in lower(p.name))>0 or p.barcode=q or p.id::text=q)
  order by p.name,p.id),
 page as (select * from candidates where terms is not null order by name,id offset skip limit 40)
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'price',coalesce((c.terms->>'price')::numeric,0),
    'cap',coalesce((c.terms->>'max_profit')::numeric,0),'available',naturecare_private.exchange_available(o,c.id)) order by c.name,c.id),'[]')
 from page c
$$;
-- Retain the original allocation of basket discounts, shipping support and investment.
-- Price snapshots and invoices are never overwritten. Read only posted receipts here.
alter view naturecare_private.profitability_lines rename to profitability_invoice_lines;
create view naturecare_private.profitability_lines as
with movement as materialized (
 select r.*,x.warehouse_id,x.reason,x.solution,
    (r.terms#>>'{old,original}')::boolean from_invoice,
    (r.terms#>>'{new,original}')::boolean on_invoice,
    (r.terms#>>'{old,cost}')::numeric old_cost,(r.terms#>>'{new,cost}')::numeric new_cost,
    (r.terms#>>'{new,admin}')::numeric new_admin,
    (r.terms#>>'{new,manager}')::numeric+(r.terms#>>'{new,deputy}')::numeric new_leadership,
    -- A wrongly packed unit never consumed the invoice product. Its real cost belongs to the actual SKU.
    q.disposition='restock' or x.reason='wrong' recovered
 from naturecare_private.exchange_receipts r
 join naturecare_private.exchanges x on x.id=r.exchange_id
 join naturecare_private.exchange_quarantine q on q.exchange_id=r.exchange_id
), departed as (
 select item_id,
   coalesce(sum(qty) filter(where not on_invoice),0)::integer gone,
   coalesce(sum(qty) filter(where not on_invoice and recovered),0) back,
   sum(qty*(case when on_invoice then new_cost else 0 end-old_cost)) cost_delta,
   coalesce(sum(qty*old_cost) filter(where not on_invoice and not recovered),0) loss
 from movement where from_invoice group by item_id
), invoiced as (
 select a.*,coalesce(d.gone,0) gone,coalesce(d.back,0) back,
    coalesce(d.cost_delta,0) cost_delta,coalesce(d.loss,0) loss,
    case when coalesce(d.gone,0)=0 then a.order_discount
      when a.voucher_qty is not null then a.line_order_discount-round(a.line_order_discount*least(a.returned_qty+d.gone,a.voucher_qty)/a.voucher_qty,2)
      else round(a.line_order_discount*(a.qty-d.gone)/a.original_qty,2) end kept_discount
 from naturecare_private.profitability_invoice_lines a left join departed d on d.item_id=a.item_id
), children as (
 select parent_id,sum(qty)::integer gone,coalesce(sum(qty) filter(where recovered),0) back
 from movement where parent_id is not null group by parent_id
)
select order_id,order_no,created_at,delivered_at,status,status_at,province_id,area_id,captain_id,
 warehouse_id,order_source,fulfillment_type,discount,delivery_discount,voucher_discount,voucher_qty,
 order_offer,item_id,product_id,category_id,product_name,original_qty,returned_qty+gone returned_qty,
 unit_price,offer,admin_price,unit_cost,has_cost,has_price,leadership_unit,team_id,membership_id,
 supervisor_auth_id,manager_auth_id,deputy_auth_id,basis,discount_basis,restocked_qty+back restocked_qty,
 discount_denominator,discount_running,denominator,running,ordinal,line_order_discount,delivery_support,
 kept_discount retained_discount,qty-gone qty,kept_discount order_discount,
 admin_price*(qty-gone)-kept_discount revenue,cost+cost_delta cost,unrecovered_cost+loss unrecovered_cost,
 leadership_unit*(qty-gone) leadership,greatest(free_qty-gone,0) free_qty,
 case when gone=0 then line_discount else line_discount*(qty-gone)/nullif(qty,0) end line_discount
from invoiced
union all
-- A replacement line keeps the same order and historical beneficiaries. Use a distinct item key
-- so investment links and bonuses cannot be joined again. Descendants reduce only their own parent.
select a.order_id,a.order_no,a.created_at,a.delivered_at,a.status,a.status_at,a.province_id,a.area_id,a.captain_id,
 m.warehouse_id,a.order_source,a.fulfillment_type,0,0,null,null,null,m.exchange_id,m.replacement_id,p.category_id,
 m.terms#>>'{new,name}',m.qty,coalesce(ch.gone,0),m.new_total/m.qty,null,m.new_admin,m.new_cost,
 m.new_cost is not null,m.new_admin is not null,m.new_leadership,a.team_id,a.membership_id,
 a.supervisor_auth_id,a.manager_auth_id,a.deputy_auth_id,m.new_total,0,coalesce(ch.back,0),
 0,0,0,0,a.ordinal,0,0,0,m.qty-coalesce(ch.gone,0),0,
 m.new_admin*(m.qty-coalesce(ch.gone,0)),m.new_cost*(m.qty-coalesce(ch.gone,0)),
 m.new_cost*(coalesce(ch.gone,0)-coalesce(ch.back,0)),m.new_leadership*(m.qty-coalesce(ch.gone,0)),0,0
from movement m join invoiced a on a.item_id=m.item_id
join public.products p on p.id=m.replacement_id left join children ch on ch.parent_id=m.exchange_id
where not m.on_invoice;
revoke all on naturecare_private.profitability_lines from public,anon,authenticated;

-- The journal carries only the company's part of a visit. Same-item corrections do not
-- reduce net sales. Any lost physical unit is charged once until actually restocked.
alter view naturecare_private.profitability_costs rename to profitability_costs_before_exchanges;
create view naturecare_private.profitability_costs as
 select * from naturecare_private.profitability_costs_before_exchanges
 union all
 select 'exchange-fee:'||r.exchange_id,r.posted_at,'exchange_fee',x.product_id,r.order_id,
   r.captain_id,x.warehouse_id,r.fee-r.marketer_fee,r.currency,'#'||r.request_no,
   'حصة الشركة من أجرة التبديل بعد طرح حصة المسوّقة',null
 from naturecare_private.exchange_receipts r join naturecare_private.exchanges x on x.id=r.exchange_id
 where r.fee>r.marketer_fee
 union all
 select 'exchange-loss:'||r.exchange_id,r.posted_at,'exchange_loss',q.product_id,r.order_id,
   q.captain_id,q.warehouse_id,r.qty*case when x.reason='wrong' then (r.terms->>'actual_cost')::numeric
                                        else (r.terms#>>'{old,cost}')::numeric end,
   r.currency,'#'||r.request_no,'قطعة تبديل لم تعد إلى المخزون المتاح',null
 from naturecare_private.exchange_receipts r join naturecare_private.exchanges x on x.id=r.exchange_id
 join naturecare_private.exchange_quarantine q on q.exchange_id=r.exchange_id
 where q.disposition<>'restock' and (x.reason='wrong' or (r.terms#>>'{new,original}')::boolean);
revoke all on naturecare_private.profitability_costs from public,anon,authenticated;

-- The seasonal wheel, if already installed, uses its own activation windows and eligibility rules.
-- Keep those intact and replace only the source for retained products and net customer consideration.
do $$
declare
 fn regprocedure:=to_regprocedure('naturecare_private.wheel_progress(naturecare_private.reward_wheel_campaigns,uuid)');
 src text; upd text;
begin
 if fn is null then return; end if;
 src:=pg_get_functiondef(fn);
 if position('naturecare_private.exchange_sale_lines' in src)>0 then return; end if;
 if position('public.order_items i' in src)=0 or position('o.wallet_refunded_total)' in src)=0
    or position('join public.order_item_capital cap on cap.item_id=i.id' in src)=0 then
   raise exception 'تغيّر مصدر أهلية قرص الجوائز. راجع ربط القطع المستبدلة';
 end if;
 upd:=replace(src,'public.order_items i','naturecare_private.exchange_sale_lines i');
 upd:=replace(upd,'join public.order_item_capital cap on cap.item_id=i.id','');
 upd:=replace(upd,'cap.marketer_points','i.marketer_points');
 upd:=replace(upd,'old.delivered_at<eligible.delivered_at','old.delivered_at<eligible.delivered_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=old.id and l.qty>l.wallet_returned_qty)');
 upd:=replace(upd,'and delivered_at<g.starts_at;','and delivered_at<g.starts_at and exists(select 1 from naturecare_private.exchange_sale_lines l where l.order_id=orders.id and l.qty>l.wallet_returned_qty);');
 upd:=replace(upd,'o.wallet_refunded_total)',
  'o.wallet_refunded_total+coalesce((select sum(ex.customer_delta) from naturecare_private.exchange_receipts ex where ex.order_id=o.id),0))');
 execute upd;
end $$;

-- One transaction per command, with authorization before reading a receipt and an immutable
-- command log. Retries return current state; a reused key with different input is rejected.
create function public.exchange_api(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 r text:=p_data->>'role'; actor uuid:=public.current_business_auth_id();
 member uuid; cap uuid; oid uuid:=(p_data->>'order_id')::uuid; target uuid:=(p_data->>'id')::uuid;
 req uuid:=(p_data->>'request_id')::uuid; key_hash bytea;
 o public.orders; x naturecare_private.exchanges; e naturecare_private.exchange_events;
 writing boolean:=p_action not in ('context','preview','products','options','list','count');
 skip integer:=least(1000000,greatest(0,(p_data->>'offset')::int)); j jsonb; q jsonb;
 msg text:=nullif(btrim(p_data->>'note'),''); private_msg text:=nullif(btrim(p_data->>'internal'),'');
 actual uuid:=(p_data->>'actual_id')::uuid; replacement uuid:=(p_data->>'replacement_id')::uuid;
 solution text:=p_data->>'solution'; agreed numeric:=(p_data->>'agreed')::numeric;
 title text; body text;
begin
 if actor is null or r is null or p_action is null or r not in ('admin','captain','marketer')
   or pg_column_size(p_data)>65536 then raise exception 'لا تملك صلاحية هذه العملية'; end if;
 if r='admin' then
  if public.console_can_access('orders',writing) is not true then raise exception 'تحتاج صلاحية إدارة الطلبات'; end if;
 elsif r='captain' then
  cap:=public.my_captain_id();
  if cap is null or p_action not in ('list','count','pickup','complete','fail') then raise exception 'المهمة غير متاحة'; end if;
 else
  member:=naturecare_private.member_id();
  if member is null or p_action not in ('list','context','products','preview','submit','reply','accept','cancel') then raise exception 'الطلب غير متاح'; end if;
 end if;
 if p_action='options' and r='admin' then
  return jsonb_build_object('captains',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
   from public.captains where active and warehouse_id is not null),'[]'),
   'warehouses',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id) from public.warehouses),'[]'));
 end if;
 if p_action='count' and r='captain' then
  return to_jsonb((select count(*) from naturecare_private.exchanges where captain_id=cap and status='assigned'));
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(naturecare_private.exchange_view(b,r) order by (r='captain' and b.status='assigned') desc,b.updated_at desc,b.id),'[]')
    into j from (select a.* from naturecare_private.exchanges a join public.orders z on z.id=a.order_id
      where (oid is null or z.id=oid) and (r='admin' or (r='marketer' and z.membership_id=member)
       or (r='captain' and a.captain_id=cap and (a.status in ('assigned','failed','completed','closed','rejected') or (a.status='review' and a.picked and a.leg='inspection'))))
     order by (r='captain' and a.status='assigned') desc,a.updated_at desc,a.id offset skip limit 100) b;
  return j;
 end if;
 if writing then
  if req is null or length(msg)>1500 or length(private_msg)>1500 or length(p_data->>'lot')>150 then raise exception 'تحقّق من مرجع العملية وطول الملاحظة'; end if;
  key_hash:=sha256(convert_to(p_action||p_data::text,'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('ex:'||actor||':'||req,0));
  select * into e from naturecare_private.exchange_events where actor_id=actor and request_id=req;
  if found then
   if e.fingerprint<>key_hash then raise exception 'استُخدم رقم العملية ببيانات أخرى'; end if;
   target:=e.exchange_id;
  end if;
 end if;
 if target is not null then
  select a.order_id into oid from naturecare_private.exchanges a where a.id=target;
 end if;
 if writing then select * into o from public.orders where id=oid for update;
 else select * into o from public.orders where id=oid; end if;
 if o.id is null or o.order_source is distinct from 'marketer_app' or o.membership_id is null
   or (r='marketer' and o.membership_id is distinct from member) then raise exception 'الطلب غير متاح للتبديل'; end if;
 if target is not null then
  select * into strict x from naturecare_private.exchanges where id=target;
  if r='captain' and x.captain_id is distinct from cap then raise exception 'هذه المهمة ليست مسندة إليك'; end if;
  if e.exchange_id is not null then return naturecare_private.exchange_view(x,r); end if;
  if writing and x.revision is distinct from (p_data->>'revision')::integer then raise exception 'تغيّرت الحالة، حدّث الطلب قبل المتابعة'; end if;
 end if;
 if o.status is distinct from 'delivered' then raise exception 'التبديل للطلبات المسلّمة فقط'; end if;
 if p_action='context' then return naturecare_private.exchange_context(o,r); end if;
 if p_action='products' then return naturecare_private.exchange_products(o,btrim(coalesce(p_data->>'q','')),skip,coalesce((p_data->>'all')::boolean,false)); end if;
 if p_action in ('preview','submit','offer') then
  if target is null then
   if p_action='offer' then raise exception 'اختر طلب تبديل'; end if;
   x.order_id:=o.id; x.item_id:=(p_data->>'item_id')::uuid; x.parent_id:=(p_data->>'parent_id')::uuid;
   x.qty:=(p_data->>'qty')::int; x.reason:=p_data->>'reason';
   if x.parent_id is null then select i.product_id into x.product_id from public.order_items i where i.id=x.item_id and i.order_id=o.id;
   else select a.replacement_id into x.product_id from naturecare_private.exchanges a where a.id=x.parent_id and a.item_id=x.item_id; end if;
  elsif p_action='submit' or r<>'admin' then raise exception 'تعذّر إنشاء الطلب بهذا المعرّف'; end if;
  if solution='refund' and (r<>'admin' or target is null) then raise exception 'الاسترجاع يتطلب قرار الإدارة'; end if;
  if x.reason<>'entry' or solution<>'other' then agreed:=null; end if;
  q:=naturecare_private.exchange_quote(o,x.item_id,x.parent_id,x.qty,x.reason,solution,replacement,
        (p_data->>'profit')::numeric,agreed,target);
  if p_action='preview' then
   if r='admin' and solution<>'wait' then
    q:=q||jsonb_build_object('terms',naturecare_private.exchange_terms(x.item_id,x.parent_id,
      case when solution='same' then x.product_id else replacement end,x.qty,solution,(q->>'price')::numeric));
   end if;
   return q;
  end if;
  if msg is null then raise exception 'اكتب ملاحظة توضح السبب'; end if;
  if (q->>'customer_delta')::numeric is distinct from (p_data->>'customer_delta')::numeric or
    (q->>'profit_delta')::numeric is distinct from (p_data->>'profit_delta')::numeric then raise exception 'تغيّر المبلغ، راجع التسوية مجدداً'; end if;
  if x.reason='wrong' then
   if actual=x.product_id or (x.picked and actual is distinct from x.actual_id) then raise exception 'تحقّق من الصنف المستلم فعلاً'; end if;
   x.actual_id:=actual;
  else x.actual_id:=x.product_id; end if;
  x.agreed:=agreed; x.solution:=solution;
  x.replacement_id:=case solution when 'same' then x.product_id when 'other' then replacement end;
  x.quote:=q; x.customer_delta:=(q->>'customer_delta')::numeric;
 end if;
 if p_action='submit' then
  x.photos:=naturecare_private.exchange_photos(coalesce(p_data->'photos','[]'),actor,req,x.reason not in ('entry','preference'));
  insert into naturecare_private.exchanges(request_id,actor_id,order_id,item_id,parent_id,product_id,replacement_id,actual_id,
    qty,reason,solution,shipping,note,lot,photos,quote,agreed,customer_delta,due_at)
   values(req,actor,o.id,x.item_id,x.parent_id,x.product_id,x.replacement_id,x.actual_id,x.qty,x.reason,x.solution,
    o.fulfillment_type='shipping',msg,nullif(btrim(p_data->>'lot'),''),x.photos,q,x.agreed,x.customer_delta,naturecare_private.exchange_due(now()))
   returning * into x;
 else
  if target is null or not writing then raise exception 'اختر طلب التبديل'; end if;
  if x.status in ('closed','rejected','cancelled') then raise exception 'تم إقفال الملف'; end if;
  if p_action not in ('accept','pickup','complete') and msg is null then raise exception 'الملاحظة مطلوبة'; end if;
  if p_action in ('offer','inspect') and x.reason='wrong' then
    if actual is null or actual=x.product_id or (p_data->>'verified')::boolean is not true then raise exception 'أكّد مطابقة الصنف الفعلي مع الجرد'; end if;
    x.actual_id:=actual;
  end if;
  if r='admin' and x.owner_id is null then x.owner_id:=actor; end if;
  if p_action='contact' and r='admin' then
   x.contacted_at:=coalesce(x.contacted_at,now()); x.owner_id:=actor;
  elsif p_action='info' and r='admin' and x.status in ('review','offered','info') then
   x.status:='info';
  elsif p_action='reply' and r='marketer' and x.status in ('info','offered') then
   x.photos:=x.photos||naturecare_private.exchange_photos(coalesce(p_data->'photos','[]'),actor,req,false);
   if cardinality(x.photos)>25 then raise exception 'بلغت الحد الأقصى للمرفقات'; end if;
   x.status:='review';
  elsif p_action='cancel' and r='marketer' and x.status in ('review','info','offered','ready') and not x.picked then
   x.status:='cancelled';
  elsif p_action='reject' and r='admin' and x.status in ('review','info','offered','ready','failed') and x.leg<>'giveback' then
   x.status:=case when x.picked then 'returning' else 'rejected' end;
   if x.picked then x.leg:='giveback'; x.customer_delta:=0; x.fee:=0; x.marketer_fee:=0; end if;
  elsif p_action='offer' and r='admin' and x.status in ('review','ready','offered','failed') and x.leg<>'giveback' then
   if x.reason='preference' or solution='wait' or (p_data->>'customer_confirmed')::boolean is not true then
     raise exception 'تحتاج الحالة سبباً مقبولاً وحلاً محدداً وموافقة الزبون'; end if;
   x.fee:=coalesce((p_data->>'fee')::numeric,0); x.marketer_fee:=coalesce((p_data->>'marketer_fee')::numeric,0);
   if x.fee::text='NaN' or x.marketer_fee<0 or x.fee<x.marketer_fee or (x.marketer_fee>0 and x.reason<>'entry') then
    raise exception 'راجع حصة المسوّقة من أجرة التبديل'; end if;
   x.quote:=q||jsonb_build_object('terms',naturecare_private.exchange_terms(x.item_id,x.parent_id,x.replacement_id,x.qty,x.solution,(q->>'price')::numeric));
   if (p_data->>'marketer_confirmed')::boolean is true then
    if length(btrim(coalesce(p_data->>'marketer_evidence',''))) not between 3 and 1000 then
     raise exception 'وثّق موافقة المسوّقة على التسوية أو أرسل العرض للتأكيد'; end if;
    private_msg:=concat_ws(E'\n',private_msg,'توثيق موافقة المسوّقة: '||btrim(p_data->>'marketer_evidence'));
   end if;
   x.status:=case when (p_data->>'marketer_confirmed')::boolean is true then 'ready' else 'offered' end;
   x.leg:='exchange'; x.captain_id:=null; x.contacted_at:=coalesce(x.contacted_at,now());
  elsif p_action='accept' and r='marketer' and x.status='offered' then
   x.status:='ready';
  elsif r='admin' and ((p_action='assign' and x.status in ('ready','returning'))
    or (p_action='inspect' and x.status='review' and not x.picked and x.reason<>'preference')
    or (p_action='retry' and x.status='failed')) then
   if p_action='inspect' then x.leg:='inspection'; end if;
   if x.shipping then
    x.captain_id:=null; x.warehouse_id:=(p_data->>'warehouse_id')::uuid;
    x.tracking:=nullif(btrim(p_data->>'tracking'),''); x.carrier_name:=nullif(btrim(p_data->>'carrier_name'),'');
    if x.tracking is null or x.carrier_name is null then raise exception 'رقم التتبع وشركة الشحن مطلوبان'; end if;
   else
    x.captain_id:=(p_data->>'captain_id')::uuid;
    select warehouse_id into x.warehouse_id from public.captains where id=x.captain_id and active;
   end if;
   if x.leg='exchange' and x.customer_delta<0 and (p_data->>'funded')::boolean is not true then
    raise exception 'أكّد تأمين المبلغ قبل الإسناد'; end if;
   x.task_note:=msg; x.status:='assigned';
   perform naturecare_private.exchange_stock(x,'reserve');
  elsif x.status='assigned' and ((r='captain' and not x.shipping) or (r='admin' and x.shipping)) then
   if p_action='pickup' and not x.picked then
    perform naturecare_private.exchange_stock(x,'pickup');
    x.picked:=true;
    if x.leg='inspection' then x.status:='review'; end if;
   elsif p_action='fail' then
    perform naturecare_private.exchange_stock(x,'release');
    x.status:='failed';
   elsif p_action='complete' and x.picked and (p_data->>'delivered')::boolean is true and x.leg<>'inspection' then
    if (p_data->>'amount')::numeric is distinct from x.customer_delta then raise exception 'المبلغ لا يطابق التسوية المعتمدة'; end if;
    if x.leg='giveback' then
     perform naturecare_private.exchange_stock(x,'giveback'); x.status:='rejected';
    else
     perform naturecare_private.exchange_stock(x,'deliver');
     perform naturecare_private.exchange_settle(x);
     x.status:='completed'; x.completed_at:=clock_timestamp(); x.disposition:='hold';
    end if;
   else raise exception 'تحقق من الاستلام ومبلغ العملية وتأكيد التنفيذ'; end if;
  elsif p_action='close' and r='admin' and x.status='completed' then
   x.disposition:=p_data->>'disposition';
   if x.disposition is null or x.disposition not in ('hold','damaged','restock','supplier') then raise exception 'حدد مصير القطعة بعد الفحص'; end if;
   perform naturecare_private.exchange_stock(x,x.disposition);
   if x.disposition<>'hold' then x.status:='closed'; end if;
  else raise exception 'الإجراء لا يناسب الحالة أو الصلاحية الحالية'; end if;
  update naturecare_private.exchanges a set revision=a.revision+1,updated_at=clock_timestamp(),
    actual_id=x.actual_id,agreed=x.agreed,solution=x.solution,replacement_id=x.replacement_id,quote=x.quote,
    customer_delta=x.customer_delta,photos=x.photos,status=x.status,leg=x.leg,fee=x.fee,marketer_fee=x.marketer_fee,
    owner_id=x.owner_id,contacted_at=x.contacted_at,captain_id=x.captain_id,warehouse_id=x.warehouse_id,
    tracking=x.tracking,carrier_name=x.carrier_name,task_note=x.task_note,picked=x.picked,
    completed_at=x.completed_at,disposition=x.disposition where a.id=x.id returning * into x;
 end if;
 insert into naturecare_private.exchange_events(exchange_id,actor_id,request_id,fingerprint,role,action,note,internal,snapshot)
 values(x.id,actor,req,key_hash,r,p_action,msg,case when r='admin' then private_msg end,
   jsonb_build_object('case',to_jsonb(x),'customer_confirmed',p_data->'customer_confirmed','marketer_confirmed',p_data->'marketer_confirmed',
     'funded',p_data->'funded','verified',p_data->'verified','amount',p_data->'amount'));
 title:='تبديل #'||x.request_no||' · الطلب #'||o.order_no;
 body:=case x.status when 'review' then 'الطلب قيد المراجعة' when 'info' then 'مطلوب استكمال المعلومات'
   when 'offered' then 'راجعي العرض وأكّدي التسوية' when 'ready' then 'تم اعتماد الحل' when 'assigned' then 'مهمة تبديل قيد التنفيذ'
   when 'failed' then 'تعذّر التنفيذ، بانتظار متابعة الإدارة' when 'returning' then 'إعادة القطعة بعد الفحص'
   when 'rejected' then 'لم تتم الموافقة على التبديل' when 'cancelled' then 'تم إلغاء طلب التبديل' else 'تم تنفيذ التبديل' end;
 if r<>'admin' then perform public.notify('admin',null,'order_exchange','info',title,body,null); end if;
 if p_action in ('inspect','assign','retry') and x.captain_id is not null then
   perform public.notify('captain',x.captain_id,'order','info',title,'لديك مهمة تبديل، افتح مهام التبديل للاطلاع عليها',null);
 end if;
 if r<>'marketer' and p_action not in ('contact','close','pickup') then
  insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
   values(o.membership_id,'order',o.id,title,body);
  perform naturecare_private.push_marketer_order(o.id,title||' · '||body);
 end if;
 return naturecare_private.exchange_view(x,r);
end $$;
revoke all on function public.exchange_api(text,jsonb) from public,anon;
grant execute on function public.exchange_api(text,jsonb) to authenticated;
do $$declare fn regprocedure; begin
 for fn in select a.oid::regprocedure from pg_proc a join pg_namespace n on n.oid=a.pronamespace
  where n.nspname='naturecare_private' and a.proname like 'exchange\_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',fn);
 end loop;
end $$;
commit;
