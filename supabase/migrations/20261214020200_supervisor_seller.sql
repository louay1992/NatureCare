-- Supervisor app, batch 2 (docs/supervisor-app-plan.ar.md sections 4.3 and 4.9; owner's brief section 5).
-- Every sales order names its seller, her role and the team it was created in (origin team); every line carries the
-- same seller. A marketer's membership can only change team while no order of her account is open, from the console
-- or from the supervisor's app (between her own teams); a cancelled order is never reopened after its seller moved.

-- 1. Seller and origin team on orders and lines, filled for the orders that exist.
alter table public.orders
  add column if not exists seller_auth_id uuid references auth.users(id),
  add column if not exists seller_role text,
  add column if not exists origin_team_id uuid references public.sales_teams(id),
  add column if not exists replaces_order_id uuid references public.orders(id);
alter table public.orders drop constraint if exists orders_seller_role_check;
alter table public.orders add constraint orders_seller_role_check check (seller_role is null or seller_role in ('marketer', 'supervisor'));
alter table public.order_price_snapshots
  add column if not exists seller_auth_id uuid references auth.users(id),
  add column if not exists seller_role text;
create index if not exists orders_seller on public.orders(seller_auth_id, created_at desc) where seller_auth_id is not null;
create index if not exists orders_origin_team on public.orders(origin_team_id, created_at desc) where origin_team_id is not null;
-- One live replacement per cancelled original (a lost reply returns the same replacement).
create unique index if not exists orders_one_live_replacement on public.orders(replaces_order_id)
  where replaces_order_id is not null and status <> 'cancelled';

-- Orders whose origin team cannot be read from consistent lines wait here for the administration: nothing is guessed.
create table naturecare_private.seller_backfill_review (
  order_id uuid primary key references public.orders(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.seller_backfill_review enable row level security;

-- Filling past rows must not look like activity on them (no push, no tracking revision, no transition guard), so the
-- user triggers of the two tables are off for these statements only, inside this migration's transaction.
-- Only the triggers that are enabled now are switched off and back on (a trigger disabled on purpose stays so).
create temporary table nc_backfill_triggers on commit drop as
  select tgrelid::regclass::text rel, tgname from pg_catalog.pg_trigger
  where tgrelid in ('public.orders'::regclass, 'public.order_price_snapshots'::regclass) and not tgisinternal and tgenabled = 'O';
do $$ declare r record; begin
  for r in select * from nc_backfill_triggers loop execute format('alter table %s disable trigger %I', r.rel, r.tgname); end loop;
end $$;
update public.order_price_snapshots s set seller_auth_id = m.auth_user_id, seller_role = 'marketer'
from public.marketer_memberships m where m.id = s.membership_id and s.seller_auth_id is null;
with lines as (
  select i.order_id, count(distinct s.team_id) teams, min(s.team_id::text)::uuid team
  from public.order_items i join public.order_price_snapshots s on s.item_id = i.id group by i.order_id
)
update public.orders o set seller_auth_id = m.auth_user_id, seller_role = 'marketer', origin_team_id = case when l.teams = 1 then l.team end
from public.marketer_memberships m, lines l
where m.id = o.membership_id and l.order_id = o.id and o.order_source = 'marketer_app' and o.seller_auth_id is null;
update public.orders o set seller_auth_id = m.auth_user_id, seller_role = 'marketer'
from public.marketer_memberships m
where m.id = o.membership_id and o.order_source = 'marketer_app' and o.seller_auth_id is null;
do $$ declare r record; begin
  for r in select * from nc_backfill_triggers loop execute format('alter table %s enable trigger %I', r.rel, r.tgname); end loop;
end $$;
drop table nc_backfill_triggers;
insert into naturecare_private.seller_backfill_review(order_id, reason)
select o.id, case when exists (select 1 from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id)
  then 'بنود الطلب تحمل أكثر من فريق' else 'لا لقطات أسعار للطلب' end
from public.orders o where o.order_source = 'marketer_app' and o.membership_id is not null and o.origin_team_id is null
on conflict do nothing;
alter table public.order_price_snapshots alter column seller_role set default 'marketer';
alter table public.order_price_snapshots drop constraint if exists order_price_snapshots_seller_check;
alter table public.order_price_snapshots add constraint order_price_snapshots_seller_check check (
  (seller_role = 'marketer' and membership_id is not null) or (seller_role = 'supervisor' and membership_id is null));
alter table public.order_price_snapshots alter column membership_id drop not null;

-- 2. New orders and lines take their seller from the membership (or, for a supervisor's own sale, from the seller
-- context set by her submission in the same transaction). The membership is read under the share lock that the
-- active-membership guard already takes, so a transfer either finishes first (and the lines priced for the old team
-- are refused) or waits for the order.
create or replace function naturecare_private.seller_context() returns jsonb
language sql stable set search_path = '' as $$
  select nullif(current_setting('naturecare.seller', true), '')::jsonb
$$;
create or replace function naturecare_private.order_seller() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.marketer_memberships; ctx jsonb := naturecare_private.seller_context();
begin
  if new.membership_id is not null then
    select * into m from public.marketer_memberships where id = new.membership_id for share;
    new.seller_auth_id := m.auth_user_id; new.seller_role := 'marketer';
    if new.order_source = 'marketer_app' then new.origin_team_id := m.team_id; end if;
  elsif ctx ->> 'role' = 'supervisor' and new.order_source = 'marketer_app' then
    new.seller_auth_id := (ctx ->> 'auth')::uuid; new.seller_role := 'supervisor'; new.origin_team_id := (ctx ->> 'team')::uuid;
  else
    new.seller_auth_id := null; new.seller_role := null; new.origin_team_id := null;
  end if;
  return new;
end $$;
create trigger nc_order_seller before insert on public.orders
  for each row execute function naturecare_private.order_seller();

create or replace function naturecare_private.snapshot_seller() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select ord.* into o from public.order_items i join public.orders ord on ord.id = i.order_id where i.id = new.item_id;
  if o.seller_role is not null then
    new.seller_auth_id := o.seller_auth_id; new.seller_role := o.seller_role;
    -- Priced for one team, created in another: her team changed between the summary and the submission.
    if o.origin_team_id is not null and new.team_id is distinct from o.origin_team_id then
      raise exception 'تغيّر فريقكِ؛ راجعي الملخص وأكّدي مجدداً';
    end if;
  elsif new.membership_id is not null then
    select m.auth_user_id, 'marketer' into new.seller_auth_id, new.seller_role from public.marketer_memberships m where m.id = new.membership_id;
  end if;
  return new;
end $$;
create trigger nc_snapshot_seller before insert on public.order_price_snapshots
  for each row execute function naturecare_private.snapshot_seller();

-- 3. The administration's change of seller on an open order moves the seller and the origin team with it.
create or replace function public.admin_order_change_marketer(p_order uuid, p_member uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; m public.marketer_memberships; t public.sales_teams; old_name text; v_note text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتب سبب التغيير (3 أحرف على الأقل)'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.order_source is distinct from 'marketer_app' then raise exception 'تغيير المسوّقة لطلبات المسوّقات فقط'; end if;
  if o.seller_role = 'supervisor' then raise exception 'هذا طلب بيع المشرفة؛ لا يُنقل إلى مسوّقة'; end if;
  if o.status in ('delivered', 'cancelled', 'returned') then raise exception 'لا يمكن تغيير المسوّقة بعد التسليم أو الإلغاء'; end if;
  select mm.* into m from public.marketer_memberships mm join public.marketers k on k.id = mm.marketer_id and k.active
    join public.sales_teams st on st.id = mm.team_id and st.active where mm.id = p_member and mm.status = 'approved' for share of mm;
  if not found then raise exception 'اختر مسوّقة بعضوية فعالة'; end if;
  if m.id = o.membership_id then raise exception 'الطلب مسجّل لهذه المسوّقة'; end if;
  select * into t from public.sales_teams where id = m.team_id;
  select name into old_name from public.marketer_memberships where id = o.membership_id;
  perform set_config('naturecare.order_override', 'member:' || o.id::text, true);
  update public.orders set membership_id = m.id, marketer_id = m.marketer_id, seller_auth_id = m.auth_user_id, seller_role = 'marketer',
    origin_team_id = m.team_id where id = o.id;
  perform set_config('naturecare.order_override', '', true);
  update public.order_price_snapshots s set membership_id = m.id, seller_auth_id = m.auth_user_id, seller_role = 'marketer', team_id = t.id,
    supervisor_auth_id = t.supervisor_auth_id, manager_auth_id = t.manager_id, deputy_auth_id = t.deputy_id,
    manager_share = case when t.manager_id is null then 0 else s.manager_share end,
    deputy_share = case when t.deputy_id is null then 0 else s.deputy_share end
  where s.item_id in (select id from public.order_items where order_id = o.id);
  insert into public.order_events(order_id, status, note)
  values (o.id, o.status, 'نقل الإداري الطلب من المسوّقة ' || coalesce(old_name, '—') || ' إلى ' || m.name || ' — ' || v_note);
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'order_marketer', o.id::text, 'UPDATE',
    jsonb_build_object('membership_id', o.membership_id, 'origin_team_id', o.origin_team_id),
    jsonb_build_object('membership_id', m.id, 'origin_team_id', m.team_id, 'reason', v_note));
end $$;

-- 4. Transfers. An order of the account is open until it is delivered (and, when shipped, its cash is settled), finally
-- cancelled or fully returned, with no price, edit or discount decision pending on it.
create or replace function naturecare_private.order_open_reason(o public.orders) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.status = 'new' and o.captain_id is null then 'غير مسند'
    when o.status = 'new' then 'جديد'
    when o.status = 'assigned' then 'مسند للكابتن'
    when o.status = 'in_delivery' then 'قيد التوصيل'
    when o.status = 'no_answer' then 'لم يرد'
    when o.status = 'closed' then 'الهاتف مغلق'
    when o.status = 'other' then 'مؤجل'
    when exists (select 1 from public.price_requests p where p.order_id = o.id and p.status = 'pending') then 'بانتظار السعر'
    when exists (select 1 from naturecare_private.order_edit_requests e where e.order_id = o.id and e.status = 'pending') then 'بانتظار قرار تعديل'
    when o.status <> 'cancelled' and o.fulfillment_type = 'shipping' and o.cod_state = 'due_from_carrier' then 'شحن غير محسوم'
    when o.status <> 'cancelled' and o.fulfillment_type = 'shipping'
      and coalesce(o.shipping_stage, '') in ('awaiting_confirmation', 'awaiting_handoff', 'handed_to_carrier', 'in_transit', 'arrived',
        'delivery_failed', 'return_started') then 'شحن غير محسوم'
  end
$$;
create or replace function naturecare_private.account_open_orders(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
    'reason', naturecare_private.order_open_reason(o), 'created_at', o.created_at) order by o.created_at), '[]'::jsonb)
  from public.orders o
  where (o.seller_auth_id = p_user or o.created_by_auth_user_id = p_user
      or o.membership_id in (select m.id from public.marketer_memberships m where m.auth_user_id = p_user))
    and naturecare_private.order_open_reason(o) is not null
$$;

create table naturecare_private.membership_transfers (
  id uuid primary key,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  from_team_id uuid not null references public.sales_teams(id),
  to_team_id uuid not null references public.sales_teams(id),
  source text not null check (source in ('admin', 'supervisor')),
  reason text not null check (length(reason) between 3 and 300),
  actor uuid,
  at timestamptz not null default clock_timestamp()
);
create index membership_transfers_member on naturecare_private.membership_transfers(member_id, at desc);
alter table naturecare_private.membership_transfers enable row level security;

-- What a transfer would do, before it is confirmed: the open orders that block it and the target team's room.
create or replace function naturecare_private.transfer_preview(m public.marketer_memberships, p_team uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('member_id', m.id, 'name', m.name, 'from_team', m.team_id, 'to_team', p_team,
    'open_orders', naturecare_private.account_open_orders(m.auth_user_id),
    'open_count', jsonb_array_length(naturecare_private.account_open_orders(m.auth_user_id)),
    'target_active', (select count(*) from public.marketer_memberships x where x.team_id = p_team and x.status = 'approved'),
    'capacity', s.team_capacity, 'counts_toward_cap', m.status = 'approved')
  from public.commerce_settings s where s.id
$$;
create or replace function naturecare_private.transfer_allowed(p_member uuid, p_team uuid) returns public.marketer_memberships
language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships; me uuid := public.current_business_auth_id();
begin
  select * into m from public.marketer_memberships where id = p_member;
  if m.id is null then raise exception 'العضوية غير موجودة'; end if;
  if public.is_admin() then
    if not exists (select 1 from public.sales_teams where id = p_team and active and supervisor_auth_id is not null) then raise exception 'الفريق غير متاح'; end if;
  elsif not exists (select 1 from public.sales_teams t where t.id = m.team_id and t.supervisor_auth_id = naturecare_private.sales_actor())
    or not exists (select 1 from public.sales_teams t where t.id = p_team and t.active and t.supervisor_auth_id = naturecare_private.sales_actor()) then
    raise exception 'تنقلين المسوّقة بين فرقكِ فقط';
  end if;
  if me is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  return m;
end $$;
create or replace function public.marketer_transfer_check(p_member uuid, p_team uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships := naturecare_private.transfer_allowed(p_member, p_team);
begin
  return naturecare_private.transfer_preview(m, p_team);
end $$;
create or replace function public.marketer_transfer(p_key uuid, p_member uuid, p_team uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.marketer_memberships; done naturecare_private.membership_transfers; open jsonb; why text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
  src text := case when public.is_admin() then 'admin' else 'supervisor' end; actor uuid := public.current_business_auth_id(); old_team uuid;
begin
  if p_key is null then raise exception 'معرّف النقل مطلوب'; end if;
  perform naturecare_private.transfer_allowed(p_member, p_team);
  -- The membership row first, then (in the capacity trigger) the target team's lock: the same order on every path.
  select * into m from public.marketer_memberships where id = p_member for update;
  select * into done from naturecare_private.membership_transfers where id = p_key;
  if done.id is not null then
    if done.member_id = p_member and done.to_team_id = p_team then
      return jsonb_build_object('status', 'transferred', 'team_id', p_team, 'from_team_id', done.from_team_id); end if;
    raise exception 'معرّف النقل استُخدم لعملية أخرى';
  end if;
  if length(why) not between 3 and 300 then raise exception 'اكتبي سبب النقل'; end if;
  if m.team_id = p_team then raise exception 'المسوّقة في هذا الفريق'; end if;
  if m.status not in ('approved', 'suspended') then raise exception 'تُنقل العضويات المفعّلة أو الموقوفة فقط'; end if;
  open := naturecare_private.account_open_orders(m.auth_user_id);
  if jsonb_array_length(open) > 0 then
    raise exception 'لا يمكن النقل: لدى المسوّقة % طلبات مفتوحة (%)', jsonb_array_length(open),
      (select string_agg('#' || (x ->> 'order_no') || ' ' || (x ->> 'reason'), '، ') from jsonb_array_elements(open) x);
  end if;
  old_team := m.team_id;
  perform set_config('naturecare.membership_source', src, true);
  perform set_config('naturecare.membership_reason', why, true);
  update public.marketer_memberships set team_id = p_team where id = m.id;
  insert into naturecare_private.membership_transfers(id, member_id, from_team_id, to_team_id, source, reason, actor)
  values (p_key, m.id, old_team, p_team, src, why, actor);
  perform naturecare_private.leader_notify(t.supervisor_auth_id, 'member_transferred', case when t.id = p_team then 'انضمت مسوّقة منقولة' else 'نُقلت مسوّقة من فريقكِ' end,
    m.name || case when t.id = p_team then ' انتقلت إلى فريق «' else ' انتقلت من فريق «' end || t.name || '». السبب: ' || why,
    t.id, m.id, null, 'member_transferred:' || p_key || ':' || t.id)
  from public.sales_teams t where t.id in (old_team, p_team);
  return jsonb_build_object('status', 'transferred', 'team_id', p_team, 'from_team_id', old_team);
end $$;

-- 5. A cancelled order is reopened only while its seller is still in the team it was created in and no live
-- replacement exists; after a transfer it is replaced, with the customer's confirmation, by a new order.
create or replace function naturecare_private.order_restore_block(o public.orders) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.status <> 'cancelled' then 'يمكن استرجاع الطلبات الملغية فقط'
    when o.order_source = 'personal_wallet' then 'الطلب الشخصي مغلق. أُعيد المبلغ إلى رصيد صاحبته'
    when o.order_source = 'captain_sale' then 'طلب البيع الخاص مغلق. أنشئ طلبًا جديدًا'
    when o.fulfillment_type = 'shipping' and o.shipping_stage = 'reassigned' then 'الشحنة حُوّلت إلى طلب آخر'
    when exists (select 1 from public.orders r where r.replaces_order_id = o.id and r.status <> 'cancelled') then 'للطلب بديل نشط؛ تابعي البديل'
    when o.membership_id is not null and o.origin_team_id is not null and exists (select 1 from public.marketer_memberships m
      where m.id = o.membership_id and (m.team_id <> o.origin_team_id or m.status <> 'approved')) then
      'نُقلت المسوّقة إلى فريق آخر بعد هذا الطلب؛ لا يُعاد فتحه. أنشئي طلباً بديلاً بعد تأكيد الزبون'
  end
$$;
create or replace function public.marketer_replacement_draft(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; member uuid := naturecare_private.member_id(); block text;
begin
  select * into o from public.orders where id = p_order;
  if member is null or o.id is null or o.membership_id is distinct from member then raise exception 'غير مسموح'; end if;
  block := naturecare_private.order_restore_block(o);
  if block is null then raise exception 'الطلب قابل للاسترجاع كما هو؛ لا يلزم بديل'; end if;
  if block not like 'نُقلت المسوّقة%' then raise exception '%', block; end if;
  -- The lines, the customer and the place only: prices, offers, vouchers and holds are those of the current team, and
  -- the customer confirms the new total before the replacement is sent.
  return jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', jsonb_build_object('name', o.customer_name,
    'phone', o.customer_phone, 'address', o.customer_address), 'province_id', o.province_id, 'area_id', o.area_id, 'old_total', o.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty)) from public.order_items i where i.order_id = o.id), '[]'::jsonb));
end $$;
create or replace function public.marketer_link_replacement(p_original uuid, p_replacement uuid, p_customer_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; r public.orders; member uuid := naturecare_private.member_id();
begin
  select * into o from public.orders where id = p_original for update;
  select * into r from public.orders where id = p_replacement for update;
  if member is null or o.id is null or r.id is null or o.membership_id is distinct from member or r.membership_id is distinct from member then
    raise exception 'غير مسموح'; end if;
  if r.replaces_order_id = o.id then return jsonb_build_object('original', o.id, 'replacement', r.id, 'total_difference', r.total - o.total); end if;
  if p_customer_confirmed is not true then raise exception 'وثّقي موافقة الزبون على الإجمالي الجديد'; end if;
  if naturecare_private.order_restore_block(o) not like 'نُقلت المسوّقة%' then raise exception 'لا يلزم بديل لهذا الطلب'; end if;
  if r.created_at < o.created_at or r.status = 'cancelled' then raise exception 'اختاري طلباً جديداً نشطاً'; end if;
  update public.orders set replaces_order_id = o.id where id = r.id;
  insert into public.order_events(order_id, status, note) values (r.id, r.status, 'بديل للطلب #' || o.order_no || ' بعد نقل المسوّقة؛ وافق الزبون على الإجمالي ' || r.total);
  return jsonb_build_object('original', o.id, 'replacement', r.id, 'total_difference', r.total - o.total);
end $$;

-- Execution: signed-in accounts call the public functions; the registration helpers are for the service role (the
-- marketer-register Edge Function) only.
revoke all on function public.marketer_transfer_check from public, anon;
grant execute on function public.marketer_transfer_check to authenticated;
revoke all on function public.marketer_transfer from public, anon;
grant execute on function public.marketer_transfer to authenticated;
revoke all on function public.marketer_replacement_draft from public, anon;
grant execute on function public.marketer_replacement_draft to authenticated;
revoke all on function public.marketer_link_replacement from public, anon;
grant execute on function public.marketer_link_replacement to authenticated;
revoke all on all functions in schema naturecare_private from public, anon, authenticated;
