begin;

create table naturecare_private.marketer_notices (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  kind text not null check (kind in ('order','pickup','points','offer','update','system')),
  order_id uuid references public.orders(id) on delete cascade,
  pickup_id uuid references naturecare_private.withdrawals(id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index marketer_notices_member_time on naturecare_private.marketer_notices(member_id, created_at desc, id desc);
create table naturecare_private.marketer_followups (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  confirmed_at timestamptz
);
create unique index marketer_followups_open on naturecare_private.marketer_followups(order_id) where closed_at is null;
alter table naturecare_private.marketer_notices enable row level security;
alter table naturecare_private.marketer_followups enable row level security;
revoke all on naturecare_private.marketer_notices, naturecare_private.marketer_followups from public, anon, authenticated;

create function naturecare_private.marketer_log_order_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text;
begin
  if new.membership_id is null then return null; end if;
  if new.status = 'no_answer' then
    update naturecare_private.marketer_followups set closed_at=now() where order_id=new.id and closed_at is null;
    insert into naturecare_private.marketer_followups(order_id) values(new.id);
    if old.status='no_answer' then
      perform naturecare_private.push_marketer_order(new.id, 'محاولة توصيل جديدة، لم يردّ الزبون');
    end if;
  elsif new.status in ('delivered','cancelled','returned') then
    update naturecare_private.marketer_followups set closed_at=now() where order_id=new.id and closed_at is null;
  end if;
  if new.status is not distinct from old.status and new.status<>'no_answer' then return null; end if;
  label := case new.status when 'assigned' then 'أُسند للكابتن' when 'in_delivery' then 'قيد التوصيل'
    when 'no_answer' then 'لم يردّ الزبون. تابعي التواصل معه.' when 'closed' then 'مغلق'
    when 'other' then 'ملاحظة من الكابتن' when 'delivered' then 'تم التسليم'
    when 'cancelled' then 'أُلغي' when 'returned' then 'مرتجع' end;
  if label is not null then
    insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
    values(new.membership_id,'order',new.id,'طلب '||new.order_no,label);
  end if;
  return null;
end $$;
create trigger nc_marketer_order_activity after update of status on public.orders
for each row execute function naturecare_private.marketer_log_order_change();

-- Existing open orders can be followed up immediately after deploying this migration.
insert into naturecare_private.marketer_followups(order_id,opened_at)
  select id, coalesce(status_at, created_at) from public.orders where membership_id is not null and status='no_answer';

create function naturecare_private.marketer_log_pricing() returns trigger
language plpgsql security definer set search_path='' as $$
declare number bigint;
begin
  select order_no into number from public.orders where id=new.order_id;
  insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
    values(new.membership_id,'order',new.order_id,'طلب '||number,'منتجات أضافها الكابتن بانتظار تسعيرك.');
  return null;
end $$;
create trigger nc_marketer_pricing_activity after insert on naturecare_private.order_edit_requests
for each row execute function naturecare_private.marketer_log_pricing();

create function naturecare_private.marketer_log_pickup() returns trigger
language plpgsql security definer set search_path='' as $$
declare member uuid; label text;
begin
  if tg_op='UPDATE' then
    if row(new.status,new.stage,new.captain_id) is not distinct from row(old.status,old.stage,old.captain_id) then return null; end if;
  end if;
  select id into member from public.marketer_memberships where auth_user_id=new.user_id and status='approved';
  if member is null then return null; end if;
  label := case when new.status='paid' then 'تم صرف الطلب' when new.status='rejected' then 'أُغلق طلب القبض'
    when new.stage='in_progress' then 'الكابتن في الطريق' when new.stage='no_answer' then 'لم يتم الرد'
    when new.stage='closed' then 'تعذّر الوصول' when new.stage='other' then 'أضاف الكابتن ملاحظة'
    when new.captain_id is not null then 'أُسند للكابتن' else 'بانتظار الإسناد' end;
  insert into naturecare_private.marketer_notices(member_id,kind,pickup_id,title,body)
    values(member,'pickup',new.id,'طلب قبض '||new.request_no,label);
  return null;
end $$;
create trigger nc_marketer_pickup_activity after insert or update of status,stage,captain_id on naturecare_private.withdrawals
for each row execute function naturecare_private.marketer_log_pickup();

create function public.marketer_activity() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return jsonb_build_object(
    'notices',coalesce((select jsonb_agg(to_jsonb(n) - 'member_id' order by n.created_at desc,n.id desc)
      from (select * from naturecare_private.marketer_notices where member_id=member
        order by created_at desc,id desc limit 100) n),'[]'::jsonb),
    'unread',(select count(*) from naturecare_private.marketer_notices where member_id=member and read_at is null),
    'followups',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'order_id',f.order_id,'opened_at',f.opened_at)
        order by f.opened_at desc) from naturecare_private.marketer_followups f
      join public.orders o on o.id=f.order_id and o.membership_id=member where f.closed_at is null),'[]'::jsonb));
end $$;

create function public.marketer_read_notice(p_notice uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  update naturecare_private.marketer_notices set read_at=now()
    where member_id=member and read_at is null and (p_notice is null or id=p_notice);
end $$;

create function public.marketer_confirm_customer(p_order uuid,p_attempt uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders; task naturecare_private.marketer_followups; member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into o from public.orders where id=p_order and membership_id=member for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  select * into task from naturecare_private.marketer_followups where id=p_attempt and order_id=o.id for update;
  if found and task.confirmed_at is not null then return; end if;
  if not found or task.closed_at is not null or o.status in ('delivered','cancelled','returned') then
    raise exception 'تغيّرت حالة المتابعة. حدّثي الطلب.';
  end if;
  update naturecare_private.marketer_followups set confirmed_at=now(),closed_at=now() where id=task.id;
  insert into public.order_events(order_id,status,note) values(o.id,o.status,'أكّد الزبون الطلب بعد تواصل المسوّقة');
  if o.captain_id is not null then
    perform public.notify('captain',o.captain_id,'order','info','أكّد الزبون الطلب #'||o.order_no,
      'أكّد الزبون الطلب بعد تواصل المسوّقة.',o.id);
  end if;
end $$;

create function public.marketer_repeat_order(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.orders; member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into o from public.orders where id=p_order and membership_id=member;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return jsonb_build_object('province',o.province_id,'area',o.area_id,
    'customer',jsonb_build_object('name',o.customer_name,'phone',o.customer_phone,'address',o.customer_address,'note',''),
    'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'qty',i.qty,'profit',s.marketer_profit)
      order by i.id) from public.order_items i join public.order_price_snapshots s on s.item_id=i.id
      where i.order_id=o.id),'[]'::jsonb));
end $$;

-- Confirm the fee within the same transaction as the reservation. An exact retry
-- returns the owner's existing request even after the tariff changes.
create function public.marketer_request_pickup(p_id uuid,p_amount numeric,p_area uuid,p_fee numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := public.current_business_auth_id(); fee numeric; existing naturecare_private.withdrawals;
begin
  if naturecare_private.member_id() is null or p_id is null or p_area is null then raise exception 'اختاري منطقة قبض صالحة'; end if;
  perform pg_advisory_xact_lock(61373, hashtext(p_id::text));
  select * into existing from naturecare_private.withdrawals where id=p_id;
  if found then
    if existing.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
    return naturecare_private.statement_json(actor);
  end if;
  select coalesce(withdrawal_fee,0) into fee from public.commerce_settings where id for share;
  if fee is distinct from p_fee then raise exception 'تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.'; end if;
  return public.earnings_request_withdrawal(p_id,p_amount,p_area);
end $$;

revoke all on function naturecare_private.marketer_log_order_change(),naturecare_private.marketer_log_pricing(),
  naturecare_private.marketer_log_pickup() from public,anon,authenticated;
revoke all on function public.marketer_activity(),public.marketer_read_notice(uuid),public.marketer_confirm_customer(uuid,uuid),
  public.marketer_repeat_order(uuid),public.marketer_request_pickup(uuid,numeric,uuid,numeric) from public,anon;
grant execute on function public.marketer_activity(),public.marketer_read_notice(uuid),public.marketer_confirm_customer(uuid,uuid),
  public.marketer_repeat_order(uuid),public.marketer_request_pickup(uuid,numeric,uuid,numeric) to authenticated;
notify pgrst, 'reload schema';
commit;
