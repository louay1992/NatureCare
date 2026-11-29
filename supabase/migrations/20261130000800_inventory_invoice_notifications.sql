begin;
set local lock_timeout = '5s';

create function naturecare_private.notify_inventory_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  invoice_label text := 'فاتورة #' || new.invoice_no;
begin
  if tg_op = 'INSERT' then
    if not new.submitted_by_admin then return new; end if;
    -- Management invoices are visible to every active captain of the selected warehouse.
    for recipient in
      select id from public.captains
      where warehouse_id = new.warehouse_id and active and auth_user_id is not null
    loop
      perform public.notify('captain', recipient, 'invoice_added', 'info',
        'أضافت الإدارة ' || invoice_label,
        'أُضيفت فاتورة لمستودعك. يمكنك مراجعتها في «فواتيري».', null);
    end loop;
  elsif old.status = 'pending' and new.status = 'approved' and not new.submitted_by_admin then
    -- An old invoice belongs to its original submitter, even if the captain role changes accounts.
    select id into recipient from public.captains
    where id = new.captain_id and active and auth_user_id = new.submitted_by;
    perform public.notify('captain', recipient, 'invoice_approved', 'success',
      'اعتمدت الإدارة ' || invoice_label,
      'تم اعتماد الفاتورة التي أرسلتها. يمكنك مراجعتها في «فواتيري».', null);
  end if;
  return new;
end $$;

revoke all on function naturecare_private.notify_inventory_invoice() from public, anon, authenticated;
create trigger notify_inventory_invoice after insert or update of status on naturecare_private.inventory_invoices
for each row execute function naturecare_private.notify_inventory_invoice();

create function public.admin_pending_inventory_invoices(p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return (
    with pending as (
      select i.id, i.invoice_no, i.submitter_name, i.warehouse_name, i.created_at
      from naturecare_private.inventory_invoices i
      where i.status = 'pending' and not i.submitted_by_admin
    )
    select jsonb_build_object('total', (select count(*) from pending), 'rows',
      coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at, r.id) from (
        select * from pending order by created_at, id offset greatest(coalesce(p_offset,0),0) limit 3
      ) r), '[]'::jsonb))
  );
end $$;

revoke all on function public.admin_pending_inventory_invoices(integer) from public, anon;
grant execute on function public.admin_pending_inventory_invoices(integer) to authenticated;

commit;
