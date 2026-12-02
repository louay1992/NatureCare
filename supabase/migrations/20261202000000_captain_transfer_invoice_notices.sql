-- Captain notifications for warehouse transfers and product invoices (owner batch, 2 December 2026).
-- Until now neither sent anything: a captain learned of a shipment or an invoice decision only by opening the screen.
-- Each notice links to its record so the app can open it, and is pushed like every other captain notice.
begin;
set local lock_timeout='5s';

alter table public.notifications
  add column if not exists stock_transfer_id uuid references public.stock_transfers(id) on delete set null,
  add column if not exists inventory_invoice_id uuid references naturecare_private.inventory_invoices(id) on delete set null;

create or replace function naturecare_private.notify_captain(p_captain uuid, p_kind text, p_level text, p_title text, p_body text,
  p_transfer uuid default null, p_invoice uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare nid uuid;
begin
  if p_captain is null then return; end if;
  if random() < 0.02 then delete from public.notifications where created_at < now() - interval '90 days'; end if;
  insert into public.notifications(audience,captain_id,kind,level,title,body,stock_transfer_id,inventory_invoice_id)
    values('captain',p_captain,p_kind,p_level,left(p_title,200),left(p_body,1000),p_transfer,p_invoice) returning id into nid;
  perform public.dispatch_order_push('captain',p_captain,left(p_title,200),left(p_body,1000),'notification:'||nid,null);
end $$;

create or replace function naturecare_private.stock_transfer_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare cap uuid; units integer; title text; body text; level text;
begin
  if new.status is not distinct from old.status then return new; end if;
  cap := coalesce(new.captain_id,(select captain_id from public.warehouses where id=new.destination_id));
  select coalesce(sum(case when new.status='in_transit' then shipped else requested end),0) into units
    from public.stock_transfer_items where transfer_id=new.id;
  title := 'مناقلة #'||new.transfer_no;
  if new.status='in_transit' then
    level := 'info';
    body := units||' قطعة من '||new.source_name||' في الطريق إلى مستودعك. سجّل الاستلام عند وصولها.';
  elsif new.status='completed' and old.status in ('in_transit','partial') then
    level := 'success';
    body := 'أُغلقت المناقلة. تجد ما استُلم وما سُوّي في تفاصيلها.';
  elsif new.status='cancelled' and old.status in ('ready','in_transit','partial') then
    level := 'warn';
    body := 'ألغت الإدارة هذه المناقلة. لا تغيير على مخزونك.';
  else
    return new;
  end if;
  perform naturecare_private.notify_captain(cap,'stock_transfer',level,title,body,new.id,null);
  return new;
end $$;
drop trigger if exists stock_transfer_notice on public.stock_transfers;
create trigger stock_transfer_notice after update of status on public.stock_transfers
  for each row execute function naturecare_private.stock_transfer_notice();

-- Invoices already notified on a management invoice and on approval (20261130000800). Keep both, link them to the
-- invoice, and tell the captain when an invoice is rejected so they can send a correction.
create or replace function naturecare_private.notify_inventory_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  invoice_label text := 'فاتورة #' || new.invoice_no;
begin
  if tg_op = 'INSERT' then
    if not new.submitted_by_admin then return new; end if;
    for recipient in
      select id from public.captains
      where warehouse_id = new.warehouse_id and active and auth_user_id is not null
    loop
      perform naturecare_private.notify_captain(recipient, 'invoice_added', 'info',
        'أضافت الإدارة ' || invoice_label,
        'أُضيفت فاتورة لمستودعك. يمكنك مراجعتها في «فواتيري».', null, new.id);
    end loop;
  elsif old.status = 'pending' and new.status <> 'pending' and not new.submitted_by_admin then
    -- An old invoice belongs to its original submitter, even if the captain role changes accounts.
    select id into recipient from public.captains
    where id = new.captain_id and active and auth_user_id = new.submitted_by;
    if new.status = 'approved' then
      perform naturecare_private.notify_captain(recipient, 'invoice_approved', 'success',
        'اعتمدت الإدارة ' || invoice_label,
        'أُضيفت منتجات الفاتورة إلى مخزون ' || new.warehouse_name || '. يمكنك مراجعتها في «فواتيري».', null, new.id);
    else
      perform naturecare_private.notify_captain(recipient, 'invoice_rejected', 'warn',
        'رفضت الإدارة ' || invoice_label,
        case when btrim(new.decision_note) <> '' then 'السبب: ' || new.decision_note || '. ' else '' end
          || 'راجعها في «فواتيري» وأرسل تصحيحاً.', null, new.id);
    end if;
  end if;
  return new;
end $$;

revoke all on function naturecare_private.notify_captain(uuid,text,text,text,text,uuid,uuid),
  naturecare_private.stock_transfer_notice(), naturecare_private.notify_inventory_invoice() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
