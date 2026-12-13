-- Supervisor app, batch 3 (docs/supervisor-app-plan.ar.md sections 4.4 and 4.6; owner's brief section 6).
-- One team deputy per team takes a share of the supervisor's supervision on the orders created once her promotion (or a
-- new rate) is in force, 24 hours after it is saved by the server clock; the share is fixed on every line when the order
-- is created and credited beside the supervisor's net share, each under its own role and key. A supervisor's own sale is
-- priced at the administration price on her primary team: no supervision and no team deputy on it, her profit under the
-- role supervisor_sale.

-- 1. Ledger roles, the deputy terms of each team and the term in force at any moment.
alter table naturecare_private.ledger_entries drop constraint if exists ledger_entries_role_check;
alter table naturecare_private.ledger_entries add constraint ledger_entries_role_check
  check (role = any (array['marketer', 'supervisor', 'manager', 'deputy', 'team_deputy', 'supervisor_sale']));

-- A promotion and each later rate are terms; a term is in force from effective_at until it is ended (removal, transfer,
-- suspension) and the latest term in force wins. A term still waiting can be cancelled, never edited.
create table naturecare_private.team_deputy_terms (
  id uuid primary key default gen_random_uuid(),
  request_key uuid unique,
  team_id uuid not null references public.sales_teams(id),
  member_id uuid not null references public.marketer_memberships(id),
  deputy_auth_id uuid not null references auth.users(id),
  kind text not null check (kind in ('promote', 'rate')),
  rate numeric(5,2) not null check (rate > 0 and rate <= 100),
  effective_at timestamptz not null,
  ended_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  closed_by uuid references auth.users(id),
  close_reason text check (close_reason in ('cancelled', 'removed', 'transferred', 'suspended')),
  check (ended_at is null or cancelled_at is null)
);
create unique index team_deputy_one_per_team on naturecare_private.team_deputy_terms(team_id)
  where kind = 'promote' and cancelled_at is null and ended_at is null;
create index team_deputy_terms_team on naturecare_private.team_deputy_terms(team_id, effective_at desc) where cancelled_at is null;
create index team_deputy_terms_deputy on naturecare_private.team_deputy_terms(deputy_auth_id, created_at desc);
alter table naturecare_private.team_deputy_terms enable row level security;

create or replace function naturecare_private.team_deputy_at(p_team uuid, p_at timestamptz)
returns naturecare_private.team_deputy_terms language sql stable security definer set search_path = '' as $$
  select t.* from naturecare_private.team_deputy_terms t
  where t.team_id = p_team and t.cancelled_at is null and t.effective_at <= p_at and (t.ended_at is null or t.ended_at > p_at)
  order by t.effective_at desc, t.created_at desc limit 1
$$;

-- 2. Every line keeps its team deputy, her rate and her rounded share per piece; the supervisor's net share is the rest,
-- so the two always add up to the supervision of the line. Lines from before this migration read as all supervisor.
alter table public.order_price_snapshots
  add column if not exists team_deputy_auth_id uuid references auth.users(id),
  add column if not exists team_deputy_rate numeric(5,2),
  add column if not exists team_deputy_share numeric(12,2) not null default 0 check (team_deputy_share >= 0),
  add column if not exists supervisor_net_share numeric(12,2);
alter table public.order_price_snapshots drop constraint if exists order_price_snapshots_supervision_split;
alter table public.order_price_snapshots add constraint order_price_snapshots_supervision_split check (
  supervisor_net_share is null or supervisor_net_share + team_deputy_share = marketer_price - admin_price);

-- The deputy in force when the order was created, so a line added to the order later follows the same rule. An edit of
-- the line's prices keeps her and her rate and recomputes the split.
create or replace function naturecare_private.snapshot_supervision_split() returns trigger
language plpgsql security definer set search_path = '' as $$
declare created timestamptz; d naturecare_private.team_deputy_terms; gross numeric := coalesce(new.marketer_price - new.admin_price, 0);
begin
  if tg_op = 'INSERT' then
    new.team_deputy_auth_id := null; new.team_deputy_rate := null;
    if new.seller_role is distinct from 'supervisor' and new.supervisor_auth_id is not null and gross > 0 then
      select o.created_at into created from public.order_items i join public.orders o on o.id = i.order_id where i.id = new.item_id;
      d := naturecare_private.team_deputy_at(new.team_id, coalesce(created, now()));
      if d.id is not null then new.team_deputy_auth_id := d.deputy_auth_id; new.team_deputy_rate := d.rate; end if;
    end if;
  end if;
  new.team_deputy_share := case when new.team_deputy_auth_id is null then 0
    else round(greatest(gross, 0) * new.team_deputy_rate / 100, 2) end;
  new.supervisor_net_share := gross - new.team_deputy_share;
  return new;
end $$;
create trigger nc_snapshot_supervision_split before insert or update of marketer_price, admin_price on public.order_price_snapshots
  for each row execute function naturecare_private.snapshot_supervision_split();

-- 3. The shares of an order: the seller (a marketer, or the supervisor on her own sale), the supervisor's net share, the
-- team deputy's share and the two leaders. Delivery, returns and exchanges all read them from here, each role and person
-- under its own key, so nothing is credited whole and taken back.
create or replace function naturecare_private.order_participants_before_exchange(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select share.user_id, share.role, sum(share.unit_amount * (i.qty - i.wallet_returned_qty))
  from public.order_items i
  join public.order_price_snapshots s on s.item_id = i.id
  left join naturecare_private.reward_order_lines r on r.item_id = i.id
  left join public.marketer_memberships m on m.id = s.membership_id
  cross join lateral (values
    (case when s.membership_id is not null then m.auth_user_id else s.seller_auth_id end,
      case when s.seller_role = 'supervisor' then 'supervisor_sale' else 'marketer' end, s.marketer_profit + coalesce(r.wheel_sale_unit, 0)),
    (s.supervisor_auth_id, 'supervisor', coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price)),
    (s.team_deputy_auth_id, 'team_deputy', s.team_deputy_share),
    (s.manager_auth_id, 'manager', s.manager_share),
    (s.deputy_auth_id, 'deputy', s.deputy_share)
  ) share(user_id, role, unit_amount)
  where i.order_id = p_order and share.user_id is not null
  group by share.user_id, share.role
$$;

create or replace function naturecare_private.order_share_participants(p_order uuid)
returns table(user_id uuid, role text, amount numeric)
language sql stable security definer set search_path = '' as $$
 select x.user_id, x.role, sum(x.amount) from (
   select * from naturecare_private.order_participants_before_exchange(p_order)
   union all
   select share.user_id, share.role, share.amount
   from naturecare_private.exchange_receipts r join public.order_price_snapshots s on s.item_id = r.item_id
   left join public.marketer_memberships m on m.id = s.membership_id
   cross join lateral (values
     (case when s.membership_id is not null then m.auth_user_id else s.seller_auth_id end,
       case when s.seller_role = 'supervisor' then 'supervisor_sale' else 'marketer' end, (r.terms ->> 'profit_delta')::numeric),
     (s.supervisor_auth_id, 'supervisor', (r.terms ->> 'supervisor_delta')::numeric),
     (s.team_deputy_auth_id, 'team_deputy', (r.terms ->> 'team_deputy_delta')::numeric),
     (s.manager_auth_id, 'manager', (r.terms ->> 'manager_delta')::numeric),
     (s.deputy_auth_id, 'deputy', (r.terms ->> 'deputy_delta')::numeric)
   ) share(user_id, role, amount)
   where r.order_id = p_order and share.user_id is not null
 ) x group by x.user_id, x.role
$$;

-- A return reverses each person's share under the role it was credited to.
create or replace function naturecare_private.order_return_compute(o orders, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare packet jsonb; entry record; gross numeric; picked numeric; all_back boolean; refund numeric; prev_owed numeric;
 original numeric; list_basis boolean; basis_gross numeric; basis_picked numeric; owed_red numeric:=0; cod_red numeric:=0;
 posted boolean; shares jsonb; pts bigint; wh uuid; folded boolean; kept_gross numeric; kept_list numeric;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'اختر منتجات المرتجع وكمياتها'; end if;
 select jsonb_agg(value order by value->>'item_id') into packet from jsonb_array_elements(p_items);
 if (select count(distinct value->>'item_id') from jsonb_array_elements(packet))<>jsonb_array_length(packet) then raise exception 'لا تكرر بند المرتجع'; end if;
 for entry in select * from jsonb_to_recordset(packet) as x(item_id text,qty numeric) loop
  if entry.qty is null or entry.qty<>trunc(entry.qty) or entry.qty<1 or entry.qty>10000 then raise exception 'كمية المرتجع يجب أن تكون عدداً صحيحاً موجباً'; end if;
  if entry.item_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not exists(select 1 from public.order_items i
   where i.id=entry.item_id::uuid and i.order_id=o.id and entry.qty<=i.qty-i.wallet_returned_qty) then
   raise exception 'كمية المرتجع تتجاوز المتبقي أو البند لا يتبع الطلب'; end if;
 end loop;
 perform naturecare_private.offer_return_check(o.id,packet);
 select sum(i.qty*i.unit_price),sum(coalesce(k.qty,0)*i.unit_price),bool_and(i.wallet_returned_qty+coalesce(k.qty,0)=i.qty),
  sum(i.qty*i.list_price),sum(coalesce(k.qty,0)*i.list_price)
 into gross,picked,all_back,basis_gross,basis_picked
 from public.order_items i left join naturecare_private.order_return_pick(packet) k on k.item_id=i.id where i.order_id=o.id;
 refund:=case when all_back then o.items_total-o.discount-o.wallet_refunded_total when gross>0 then round(picked*(o.items_total-o.discount)/gross,2) else 0 end;
 if o.reward_voucher is not null then refund:=naturecare_private.reward_return_net(o.id,packet);end if;
 refund:=greatest(0,least(refund,o.items_total-o.discount-o.wallet_refunded_total));
 if coalesce(o.owed_amount,0)>0 or (o.owed_amount is not null and o.delivery_discount>0) then
  select coalesce(sum(r.owed_reduction),0),coalesce(bool_or(r.owed_reduction=0 and r.cod_reduction>0),false) into prev_owed,folded
  from naturecare_private.order_returns r where r.order_id=o.id;
  folded:=folded and o.fulfillment_type='shipping';
  if folded then
   select sum((i.qty-i.wallet_returned_qty)*i.unit_price),sum((i.qty-i.wallet_returned_qty)*i.list_price) into kept_gross,kept_list
   from public.order_items i where i.order_id=o.id;
   original:=o.owed_amount;
   list_basis:=o.list_total<>o.items_total and basis_gross>0 and o.owed_amount=round(o.list_total*kept_list/basis_gross,2);
   if list_basis then basis_gross:=kept_list; else basis_gross:=kept_gross;basis_picked:=picked; end if;
  else
   original:=o.owed_amount+prev_owed+o.delivery_discount;
   list_basis:=o.order_source='captain_sale' or (original+o.discount=o.list_total and o.list_total<>o.items_total);
   if not list_basis then basis_gross:=gross;basis_picked:=picked; end if;
  end if;
  owed_red:=case when all_back then o.owed_amount+o.delivery_discount when basis_gross>0 then round(basis_picked*original/basis_gross,2) else 0 end;
  owed_red:=greatest(0,least(owed_red,o.owed_amount+o.delivery_discount));
 end if;
 if o.fulfillment_type='shipping' and (o.cod_state='due_from_carrier' or naturecare_private.carrier_order_state(o)='due') then
  cod_red:=greatest(0,least(refund,coalesce(o.cod_amount,0))); end if;
 if o.reward_voucher is not null and o.owed_amount is not null then owed_red:=refund;end if;
 posted:=exists(select 1 from naturecare_private.ledger_entries e where e.order_id=o.id and e.kind='order_profit');
 select coalesce(jsonb_agg(jsonb_build_object('user_id',z.user_id,'role',z.role,'name',naturecare_private.person_name(z.user_id),'amount',z.amount)
  order by z.role,z.user_id),'[]'::jsonb) into shares from (
  select y.user_id,y.role,case when all_back and posted then coalesce((select sum(e.amount) from naturecare_private.ledger_entries e
    where e.order_id=o.id and e.user_id=y.user_id and e.role=y.role and e.kind in ('order_profit','order_return')),0)
   else round(sum(y.amount),2) end amount
  from (
   select case when s.membership_id is not null then m.auth_user_id else s.seller_auth_id end user_id,
    case when s.seller_role='supervisor' then 'supervisor_sale' else 'marketer' end role,k.qty*(s.marketer_profit+coalesce((select b.wheel_sale_unit from naturecare_private.reward_order_lines b where b.item_id=k.item_id),0)) amount from naturecare_private.order_return_pick(packet) k
    join public.order_price_snapshots s on s.item_id=k.item_id left join public.marketer_memberships m on m.id=s.membership_id
   union all select s.supervisor_auth_id,'supervisor',k.qty*coalesce(s.supervisor_net_share,s.marketer_price-s.admin_price) from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.team_deputy_auth_id,'team_deputy',k.qty*s.team_deputy_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.manager_auth_id,'manager',k.qty*s.manager_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
   union all select s.deputy_auth_id,'deputy',k.qty*s.deputy_share from naturecare_private.order_return_pick(packet) k join public.order_price_snapshots s on s.item_id=k.item_id
  ) y where y.user_id is not null group by y.user_id,y.role) z where round(z.amount,2)<>0;
 select coalesce(sum(k.qty::bigint*c.marketer_points),0) into pts from naturecare_private.order_return_pick(packet) k join public.order_item_capital c on c.item_id=k.item_id;
 if not exists(select 1 from naturecare_private.marketer_point_lots l where l.order_id=o.id and l.reversed_at is null) then pts:=0; end if;
 wh:=coalesce((select m.warehouse_id from public.stock_movements m where m.order_id=o.id and m.kind='sale' and m.qty<0 order by m.created_at,m.id limit 1),
  o.fulfillment_warehouse_id,(select c.warehouse_id from public.captains c where c.id=o.captain_id));
 return jsonb_build_object('items',(select jsonb_agg(jsonb_build_object('item_id',i.id,'name',coalesce(s.product_name,p.name),'qty',k.qty,'unit_price',i.unit_price) order by i.id)
   from naturecare_private.order_return_pick(packet) k join public.order_items i on i.id=k.item_id join public.products p on p.id=i.product_id
   left join public.order_price_snapshots s on s.item_id=i.id),
  'refund',refund,'owed_reduction',owed_red,'cod_reduction',cod_red,'customer_refund_by',case
   when o.fulfillment_type='shipping' and cod_red>0 then 'carrier' when owed_red>0 then 'captain' else 'naturecare' end,
  'shares',shares,'shares_posted',posted,'points',pts,'warehouse_id',wh,
  'warehouse',(select w.name from public.warehouses w where w.id=wh),'all_returned',all_back,
  'delivery_fee_kept',o.delivery_fee);
end $fn$;

-- An exchange moves the supervisor's net share and the team deputy's share separately.
create or replace function naturecare_private.exchange_terms(p_item uuid, p_parent uuid, p_product uuid, p_qty integer, p_solution text, p_price numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
   select jsonb_build_object('admin',s.admin_price,'supervisor',coalesce(s.supervisor_net_share,s.marketer_price-s.admin_price),
      'team_deputy',s.team_deputy_share,'manager',s.manager_share,'deputy',s.deputy_share,'points',coalesce(cap.marketer_points,0),
      'cost',coalesce(cap.cost,0),'original',true)
   into prev from public.order_items i left join public.order_item_capital cap on cap.item_id=i.id where i.id=p_item;
 end if;
 if p_solution='same' then
   next_terms:=prev;
 elsif p_solution='refund' then
   next_terms:=jsonb_build_object('admin',0,'supervisor',0,'team_deputy',0,'manager',0,'deputy',0,'points',0,'cost',0,'original',false);
 elsif p_solution='other' then
   select * into strict p from public.products where id=p_product;
   select * into strict c from public.commerce_settings where id;
   base:=coalesce((naturecare_private.order_product_terms(o,p_product)->>'admin_price')::numeric,p.price);
   if base is null or p_price is null or p_price < base then raise exception 'تعذّر تثبيت حصص المنتج البديل'; end if;
   next_terms:=jsonb_build_object('admin',base,
     'supervisor',p_price-base-case when s.team_deputy_auth_id is null then 0 else round(greatest(p_price-base,0)*s.team_deputy_rate/100,2) end,
     'team_deputy',case when s.team_deputy_auth_id is null then 0 else round(greatest(p_price-base,0)*s.team_deputy_rate/100,2) end,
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
   'deputy_delta',p_qty*((next_terms->>'deputy')::numeric-(prev->>'deputy')::numeric),
   'team_deputy_delta',p_qty*(coalesce((next_terms->>'team_deputy')::numeric,0)-coalesce((prev->>'team_deputy')::numeric,0)));
end $fn$;

-- The console lists the new roles in their place.
create or replace function naturecare_private.admin_order_profit_rows(o orders, p_allow_balances boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
  with planned as (
    select * from naturecare_private.order_share_participants(o.id) where o.order_source = 'marketer_app'
    union all
    select (s ->> 'user_id')::uuid, s ->> 'role', sum((s ->> 'amount')::numeric * i.qty)
    from public.order_items i join naturecare_private.personal_order_lines l on l.item_id = i.id
      cross join lateral jsonb_array_elements(l.shares) s
    where i.order_id = o.id and o.order_source = 'personal_wallet' group by 1, 2
  ), credited as (
    select e.user_id, e.role, sum(e.amount) amount, min(e.id) first_id, max(e.id) last_id
    from naturecare_private.ledger_entries e where e.order_id = o.id and e.kind = 'order_profit'
    group by e.user_id, e.role
  ), bounds as (
    select c.user_id, min(c.first_id) first_id, max(c.last_id) last_id from credited c group by c.user_id
  ), people as (
    select coalesce(p.user_id, c.user_id) user_id, coalesce(p.role, c.role) role,
      coalesce(c.amount, round(p.amount, 2)) amount
    from planned p full join credited c on c.user_id = p.user_id and c.role = p.role
  ), history as (
    -- The prior journal uses the same per-person advisory lock before allocating its identity.
    select b.user_id, coalesce(sum(e.amount) filter (where e.id < b.first_id), 0) balance_before,
      coalesce(sum(e.amount), 0) balance_after
    from bounds b left join naturecare_private.ledger_entries e on e.user_id = b.user_id and e.id <= b.last_id
    where p_allow_balances and not exists (
      select 1 from naturecare_private.order_profit_balances s where s.order_id = o.id and s.user_id = b.user_id
    ) group by b.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('role', p.role, 'name',
    coalesce(case when p.role = 'marketer' then (select m.name from public.marketer_memberships m
      where m.id = o.membership_id and m.auth_user_id = p.user_id) end, naturecare_private.person_name(p.user_id)),
    'profit', p.amount, 'balance_before', coalesce(s.balance_before, h.balance_before),
    'balance_after', coalesce(s.balance_after, h.balance_after))
    order by array_position(array['marketer', 'supervisor_sale', 'supervisor', 'team_deputy', 'deputy_supervisor', 'manager', 'deputy'], p.role), p.user_id), '[]')
  from people p
  left join naturecare_private.order_profit_balances s on p_allow_balances and s.order_id = o.id and s.user_id = p.user_id
  left join history h on h.user_id = p.user_id
$fn$;

-- An exchange settles the team deputy's difference beside the others, under its own key; on a shipped sale whose cash
-- is not settled yet it waits for the delivery credit like the other differences.
create or replace function naturecare_private.exchange_team_deputy_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders; s public.order_price_snapshots; delta numeric := (new.terms ->> 'team_deputy_delta')::numeric;
begin
  if coalesce(delta, 0) = 0 then return new; end if;
  select * into s from public.order_price_snapshots where item_id = new.item_id;
  select * into o from public.orders where id = new.order_id;
  if s.team_deputy_auth_id is not null and (o.fulfillment_type is distinct from 'shipping' or o.cod_state = 'settled') then
    perform naturecare_private.ledger_add(s.team_deputy_auth_id, 'team_deputy', 'exchange_profit', delta, o.id, new.exchange_id,
      'تسوية ربح التبديل #' || new.request_no || ' للطلب #' || o.order_no, public.current_business_auth_id(),
      'exchange-profit:' || new.exchange_id || ':team_deputy');
  end if;
  return new;
end $$;
create trigger nc_exchange_team_deputy after insert on naturecare_private.exchange_receipts
  for each row execute function naturecare_private.exchange_team_deputy_credit();

-- 4. Promoting, re-rating, cancelling and removing the team deputy, from the supervisor's app; the deputy's own space.
create or replace function naturecare_private.deputy_rate_ok(p_rate numeric) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_rate is null or p_rate <= 0 or p_rate > 100 or p_rate <> round(p_rate, 2) then
    raise exception 'النسبة بين 0.01%% و100%% من حصتكِ';
  end if;
end $$;

create or replace function naturecare_private.deputy_term_json(t naturecare_private.team_deputy_terms) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'team_id', t.team_id, 'team', (select s.name from public.sales_teams s where s.id = t.team_id),
    'member_id', t.member_id, 'name', (select m.name from public.marketer_memberships m where m.id = t.member_id),
    'kind', t.kind, 'rate', t.rate, 'effective_at', t.effective_at, 'ended_at', t.ended_at, 'cancelled_at', t.cancelled_at,
    'close_reason', t.close_reason, 'created_at', t.created_at,
    'state', case when t.cancelled_at is not null then 'cancelled' when t.ended_at is not null then 'ended'
      when t.effective_at > clock_timestamp() then 'pending' else 'active' end)
$$;

create or replace function naturecare_private.deputy_notify(t naturecare_private.team_deputy_terms, p_event text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare sup uuid := (select s.supervisor_auth_id from public.sales_teams s where s.id = t.team_id);
begin
  insert into naturecare_private.marketer_notices(member_id, kind, title, body) values (t.member_id, 'system', left(p_title, 160), left(p_body, 600));
  perform naturecare_private.leader_notify(sup, 'team_deputy', p_title, p_body, t.team_id, t.id, null,
    'team-deputy:' || t.id || ':' || p_event);
end $$;

create or replace function public.supervisor_deputy_preview(p_member uuid, p_rate numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships; t public.sales_teams; recent numeric; at timestamptz := clock_timestamp() + interval '24 hours';
begin
  select * into m from public.marketer_memberships where id = p_member;
  t := naturecare_private.my_team(m.team_id);
  perform naturecare_private.deputy_rate_ok(p_rate);
  if m.status <> 'approved' or m.auth_user_id is null then raise exception 'رفّعي مسوّقة مفعّلة من فريقكِ'; end if;
  select coalesce(sum(e.amount), 0) into recent from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
  where e.user_id = t.supervisor_auth_id and e.role = 'supervisor' and e.kind = 'order_profit' and o.origin_team_id = t.id
    and e.created_at > clock_timestamp() - interval '30 days';
  return jsonb_build_object('member_id', m.id, 'name', m.name, 'team_id', t.id, 'team', t.name, 'rate', p_rate, 'effective_at', at,
    'per_1000', round(1000 * p_rate / 100, 2), 'last_30_days', recent, 'last_30_days_share', round(recent * p_rate / 100, 2),
    'message', 'من كل طلب لفريق ' || t.name || ' يُنشأ بعد ' || to_char(at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
      || ': ' || p_rate || '% من حصتكِ تذهب إلى ' || m.name);
end $$;

create or replace function public.supervisor_deputy_promote(p_key uuid, p_member uuid, p_rate numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.marketer_memberships; t public.sales_teams; prior naturecare_private.team_deputy_terms;
  term naturecare_private.team_deputy_terms; me uuid := naturecare_private.sales_actor();
begin
  if p_key is null then raise exception 'معرّف العملية مطلوب'; end if;
  select * into m from public.marketer_memberships where id = p_member;
  t := naturecare_private.my_team(m.team_id);
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into prior from naturecare_private.team_deputy_terms where request_key = p_key;
  if prior.id is not null then
    if prior.kind <> 'promote' or prior.member_id is distinct from p_member or prior.rate is distinct from p_rate then
      raise exception 'معرّف العملية استُخدم لعملية أخرى';
    end if;
    return naturecare_private.deputy_term_json(prior);
  end if;
  perform naturecare_private.deputy_rate_ok(p_rate);
  select * into m from public.marketer_memberships where id = p_member for share;
  if m.team_id is distinct from t.id or m.status <> 'approved' or m.auth_user_id is null then
    raise exception 'رفّعي مسوّقة مفعّلة من فريقكِ';
  end if;
  if exists (select 1 from naturecare_private.team_deputy_terms x where x.team_id = t.id and x.cancelled_at is null and x.ended_at is null) then
    raise exception 'للفريق نائبة واحدة: اعزلي الحالية أو ألغي الترفيع المنتظر أولاً';
  end if;
  insert into naturecare_private.team_deputy_terms(request_key, team_id, member_id, deputy_auth_id, kind, rate, effective_at, created_by)
  values (p_key, t.id, m.id, m.auth_user_id, 'promote', p_rate, clock_timestamp() + interval '24 hours', me) returning * into term;
  perform naturecare_private.deputy_notify(term, 'promoted', 'ترفيع إلى نائبة المشرفة',
    'رُفّعت ' || m.name || ' نائبةً لمشرفة ' || t.name || ' بنسبة ' || term.rate || '% من حصة الإشراف، على الطلبات التي تُنشأ من '
    || to_char(term.effective_at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI') || '.');
  return naturecare_private.deputy_term_json(term);
end $$;

create or replace function public.supervisor_deputy_rate(p_key uuid, p_team uuid, p_rate numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; cur naturecare_private.team_deputy_terms; waiting naturecare_private.team_deputy_terms;
  prior naturecare_private.team_deputy_terms; term naturecare_private.team_deputy_terms; me uuid := naturecare_private.sales_actor();
begin
  if p_key is null then raise exception 'معرّف العملية مطلوب'; end if;
  t := naturecare_private.my_team(p_team);
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into prior from naturecare_private.team_deputy_terms where request_key = p_key;
  if prior.id is not null then
    if prior.kind <> 'rate' or prior.team_id is distinct from t.id or prior.rate is distinct from p_rate then
      raise exception 'معرّف العملية استُخدم لعملية أخرى';
    end if;
    return naturecare_private.deputy_term_json(prior);
  end if;
  perform naturecare_private.deputy_rate_ok(p_rate);
  select * into waiting from naturecare_private.team_deputy_terms x where x.team_id = t.id and x.cancelled_at is null
    and x.ended_at is null and x.effective_at > clock_timestamp() order by x.effective_at desc limit 1;
  -- Two deferred changes on top of each other are not settled by the references: the waiting one is cancelled first.
  if waiting.id is not null then
    raise exception 'لديكِ تغيير ينتظر السريان في %؛ ألغيه أولاً',
      to_char(waiting.effective_at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI');
  end if;
  cur := naturecare_private.team_deputy_at(t.id, clock_timestamp());
  if cur.id is null then raise exception 'لا نائبة سارية في الفريق'; end if;
  if cur.rate = p_rate then raise exception 'هذه هي النسبة السارية'; end if;
  insert into naturecare_private.team_deputy_terms(request_key, team_id, member_id, deputy_auth_id, kind, rate, effective_at, created_by)
  values (p_key, t.id, cur.member_id, cur.deputy_auth_id, 'rate', p_rate, clock_timestamp() + interval '24 hours', me) returning * into term;
  perform naturecare_private.deputy_notify(term, 'rate', 'تغيير نسبة نائبة المشرفة',
    'النسبة الجديدة ' || term.rate || '% تسري من ' || to_char(term.effective_at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
    || ' على الطلبات التي تُنشأ بعده. الطلبات قبله تبقى على ' || cur.rate || '%.');
  return naturecare_private.deputy_term_json(term);
end $$;

create or replace function public.supervisor_deputy_cancel(p_term uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare term naturecare_private.team_deputy_terms; t public.sales_teams;
begin
  select * into term from naturecare_private.team_deputy_terms where id = p_term;
  t := naturecare_private.my_team(term.team_id);
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  select * into term from naturecare_private.team_deputy_terms where id = p_term;
  if term.cancelled_at is not null then return naturecare_private.deputy_term_json(term); end if;
  if term.ended_at is not null or term.effective_at <= clock_timestamp() then
    raise exception 'سرى التغيير ولا يُلغى؛ يمكنكِ تغيير النسبة أو العزل';
  end if;
  update naturecare_private.team_deputy_terms set cancelled_at = clock_timestamp(), closed_by = naturecare_private.sales_actor(),
    close_reason = 'cancelled' where id = term.id returning * into term;
  perform naturecare_private.deputy_notify(term, 'cancelled', case when term.kind = 'promote' then 'إلغاء ترفيع نائبة المشرفة'
    else 'إلغاء تغيير نسبة نائبة المشرفة' end, 'أُلغي التغيير قبل سريانه، ولا أثر له على أي طلب.');
  return naturecare_private.deputy_term_json(term);
end $$;

-- Removal is immediate: what waits is cancelled, what is in force ends now. Lines of orders created before now keep their
-- deputy share, credited when they are delivered.
create or replace function naturecare_private.end_team_deputy(p_team uuid, p_member uuid, p_reason text, p_actor uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare n int; last naturecare_private.team_deputy_terms;
begin
  update naturecare_private.team_deputy_terms set cancelled_at = clock_timestamp(), closed_by = p_actor, close_reason = p_reason
  where team_id = p_team and (p_member is null or member_id = p_member) and cancelled_at is null and ended_at is null
    and effective_at > clock_timestamp();
  update naturecare_private.team_deputy_terms set ended_at = clock_timestamp(), closed_by = p_actor, close_reason = p_reason
  where team_id = p_team and (p_member is null or member_id = p_member) and cancelled_at is null and ended_at is null;
  get diagnostics n = row_count;
  select * into last from naturecare_private.team_deputy_terms where team_id = p_team and (p_member is null or member_id = p_member)
    and close_reason = p_reason order by coalesce(ended_at, cancelled_at) desc limit 1;
  if last.id is not null then
    perform naturecare_private.deputy_notify(last, 'ended:' || clock_timestamp()::text, 'انتهاء منصب نائبة المشرفة',
      'تبقى لكِ أرباح الطلبات التي أُنشئت حتى ' || to_char(clock_timestamp() at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
      || '، وتُضاف عند تسليمها.');
  end if;
  return n;
end $$;

create or replace function public.supervisor_deputy_remove(p_team uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams;
begin
  t := naturecare_private.my_team(p_team);
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  if not exists (select 1 from naturecare_private.team_deputy_terms where team_id = t.id and cancelled_at is null and ended_at is null) then
    raise exception 'لا نائبة في الفريق';
  end if;
  perform naturecare_private.end_team_deputy(t.id, null, 'removed', naturecare_private.sales_actor());
  return public.supervisor_deputy_state(t.id);
end $$;

-- Leaving the team or the active state ends the post at once, whoever made the change.
create or replace function naturecare_private.team_deputy_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from naturecare_private.team_deputy_terms where member_id = new.id and team_id = old.team_id
      and cancelled_at is null and ended_at is null)
     and (new.team_id is distinct from old.team_id or new.status <> 'approved') then
    perform pg_advisory_xact_lock(61375, hashtext(old.team_id::text));
    perform naturecare_private.end_team_deputy(old.team_id, new.id,
      case when new.team_id is distinct from old.team_id then 'transferred' else 'suspended' end, public.current_business_auth_id());
  end if;
  return new;
end $$;
create trigger nc_team_deputy_membership after update of team_id, status on public.marketer_memberships
  for each row execute function naturecare_private.team_deputy_membership();

create or replace function public.supervisor_deputy_state(p_team uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams; cur naturecare_private.team_deputy_terms; waiting naturecare_private.team_deputy_terms;
begin
  t := naturecare_private.my_team(p_team);
  cur := naturecare_private.team_deputy_at(t.id, clock_timestamp());
  select * into waiting from naturecare_private.team_deputy_terms x where x.team_id = t.id and x.cancelled_at is null
    and x.ended_at is null and x.effective_at > clock_timestamp() order by x.effective_at desc limit 1;
  return jsonb_build_object('team_id', t.id, 'team', t.name,
    'current', case when cur.id is not null then naturecare_private.deputy_term_json(cur) end,
    'pending', case when waiting.id is not null then naturecare_private.deputy_term_json(waiting) end,
    'history', coalesce((select jsonb_agg(naturecare_private.deputy_term_json(x) order by x.created_at desc)
      from (select * from naturecare_private.team_deputy_terms where team_id = t.id order by created_at desc limit 50) x), '[]'::jsonb));
end $$;

-- «مساحة نائبة المشرفة» in the marketer's account: her own posts and money only, never the team's members.
create or replace function public.marketer_deputy_space()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); live naturecare_private.team_deputy_terms;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into live from naturecare_private.team_deputy_terms where deputy_auth_id = me and cancelled_at is null and ended_at is null
  order by (effective_at <= clock_timestamp()) desc, effective_at desc limit 1;
  return jsonb_build_object(
    'post', case when live.id is not null then naturecare_private.deputy_term_json(live) end,
    'credited', (select coalesce(sum(amount), 0) from naturecare_private.ledger_entries
      where user_id = me and role = 'team_deputy' and kind in ('order_profit', 'exchange_profit')),
    'returned', (select coalesce(-sum(amount), 0) from naturecare_private.ledger_entries
      where user_id = me and role = 'team_deputy' and kind = 'order_return'),
    'waiting', (select coalesce(sum(s.team_deputy_share * (i.qty - i.wallet_returned_qty)), 0)
      from public.order_price_snapshots s join public.order_items i on i.id = s.item_id join public.orders o on o.id = i.order_id
      where s.team_deputy_auth_id = me and o.status not in ('delivered', 'cancelled', 'returned')),
    'history', coalesce((select jsonb_agg(naturecare_private.deputy_term_json(x) order by x.created_at desc)
      from (select * from naturecare_private.team_deputy_terms where deputy_auth_id = me order by created_at desc limit 50) x), '[]'::jsonb));
end $$;


-- 5. «مبيعاتي»: the supervisor sells in her own name, on her primary team (the leaders' shares follow it), with no
-- membership. The quote base reads her from the seller context her calls set for their own transaction only.
-- Her own sale has no supervision, so its lines name no supervisor; every other line still does.
alter table public.order_price_snapshots alter column supervisor_auth_id drop not null;
alter table public.order_price_snapshots drop constraint if exists order_price_snapshots_supervisor_check;
alter table public.order_price_snapshots add constraint order_price_snapshots_supervisor_check
  check (supervisor_auth_id is not null or seller_role = 'supervisor');

create or replace function naturecare_private.supervisor_sale_team() returns public.sales_teams
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); t public.sales_teams;
begin
  if me is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
  t := naturecare_private.my_primary_team(me);
  if t.id is null then raise exception 'تحتاجين فريقاً معتمداً لتبيعي باسمكِ'; end if;
  return t;
end $$;

create or replace function naturecare_private.supervisor_sale_context() returns public.sales_teams
language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  perform set_config('naturecare.seller', jsonb_build_object('auth', t.supervisor_auth_id, 'role', 'supervisor', 'team', t.id)::text, true);
  return t;
end $$;

create or replace function public.supervisor_quote_sale(p_province uuid, p_area uuid, p_items jsonb, p_options jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_context();
begin
  return naturecare_private.present_quote(naturecare_private.quote_order_v2(null, p_province, p_area, p_items, coalesce(p_options, '{}'::jsonb)))
    || jsonb_build_object('team_id', t.id, 'team', t.name);
end $$;

create or replace function public.supervisor_submit_sale(p_request uuid, p_revision text, p_province uuid, p_area uuid,
  p_customer jsonb, p_items jsonb, p_options jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_context(); v_actor uuid := t.supervisor_auth_id; q jsonb;
  previous public.order_submissions; oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea; choice jsonb; extra text := '';
  claims jsonb; shipping boolean := exists (select 1 from public.delivery_areas a where a.id = p_area and a.fulfillment_mode = 'shipping');
begin
  if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  payload := sha256(convert_to(jsonb_build_object('kind', 'supervisor_sale_v1', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('marketer-submit:' || v_actor::text || ':' || p_request::text, 0));
  select s.* into previous from public.order_submissions s where s.actor_id = v_actor and s.request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
    if previous.order_id is null then raise exception 'لم يعد الطلب السابق متاحًا بعد الاستعادة؛ راجع الإدارة'; end if;
    return previous.order_id;
  end if;
  claims := naturecare_private.availability_gate(p_province, p_area, p_items, 'sale');
  insert into public.order_submissions(actor_id, request_id, fingerprint) values (v_actor, p_request, payload);
  p_customer := jsonb_set(p_customer, '{phone}', to_jsonb(naturecare_private.require_syrian_mobile(p_customer ->> 'phone')));
  if coalesce(length(btrim(p_customer ->> 'name')), 0) not between 1 and 120
  or coalesce(length(btrim(p_customer ->> 'phone')), 0) not between 7 and 24
  or (not shipping and coalesce(length(btrim(p_customer ->> 'address')), 0) not between 3 and 1000)
  or coalesce(length(btrim(p_customer ->> 'address')), 0) > 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
  choice := naturecare_private.checkout_choice(p_options);
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  perform naturecare_private.reward_lock(p_items); q := naturecare_private.quote_order_v2(null, p_province, p_area, p_items, p_options);
  if p_revision is distinct from (naturecare_private.present_quote(q) ->> 'revision') then
    raise exception 'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا'; end if;
  select c.id into cap from public.delivery_areas a join public.captains c on c.id = a.captain_id and c.active
    join public.warehouses w on w.id = c.warehouse_id where a.id = p_area for share of a, c;
  reason := case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
  insert into public.orders(customer_name, customer_phone, customer_address, note, marketer_id, governorate, captain_id, status, delivery_fee,
    order_source, membership_id, province_id, area_id, assignment_reason, delivery_mode, door_fee, door_address, payment_method, payment_status)
  select btrim(p_customer ->> 'name'), btrim(p_customer ->> 'phone'), coalesce(btrim(p_customer ->> 'address'), ''), nullif(p_customer ->> 'note', ''),
    null, p.name, cap, case when cap is null then 'new' else 'assigned' end, (q ->> 'delivery_fee')::numeric,
    'marketer_app', null, p_province, p_area, reason, q ->> 'delivery_mode', (q ->> 'door_fee')::numeric, nullif(choice -> 'door_address', 'null'::jsonb),
    q ->> 'payment_method', q ->> 'payment_status'
  from public.delivery_provinces p where p.id = p_province returning id into oid;
  for it in select value from jsonb_array_elements(q -> 'items') loop
    insert into public.order_items(order_id, product_id, qty, unit_price, list_price)
      values (oid, (it ->> 'product_id')::uuid, (it ->> 'qty')::int, (it ->> 'unit_price')::numeric, (it ->> 'unit_price')::numeric) returning id into line;
    perform naturecare_private.fix_line(line, null, it);
  end loop;
  update public.orders set items_total = (q ->> 'items_total')::numeric, list_total = (q ->> 'items_total')::numeric, total = (q ->> 'total')::numeric,
    discount = coalesce((q ->> 'discount')::numeric, 0), delivery_discount = coalesce((q ->> 'delivery_discount')::numeric, 0),
    offer = case when jsonb_typeof(q -> 'offer') = 'object' then q -> 'offer' end where id = oid;
  if q ->> 'delivery_mode' = 'door' then extra := extra || '؛ توصيل لباب المنزل (+' || (q ->> 'door_fee') || ')'; end if;
  if q ->> 'payment_method' <> 'cash' then extra := extra || '؛ الدفع: ' || naturecare_private.payment_label(q ->> 'payment_method'); end if;
  insert into public.order_events(order_id, status, note) values (oid, case when cap is null then 'new' else 'assigned' end,
    coalesce(reason, 'اعتماد تلقائي وإسناد حسب المنطقة') || '؛ بيع المشرفة' || extra);
  update public.order_submissions set order_id = oid where actor_id = v_actor and request_id = p_request;
  perform naturecare_private.reward_commit(oid, q);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;

create or replace function public.supervisor_my_sales(p_before timestamptz default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor();
begin
  if me is null or not exists (select 1 from public.sales_teams where supervisor_auth_id = me) then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
      'customer', o.customer_name, 'items_total', o.items_total, 'total', o.total, 'created_at', o.created_at,
      'team_id', o.origin_team_id, 'team', (select t.name from public.sales_teams t where t.id = o.origin_team_id),
      'profit', (select coalesce(sum(s.marketer_profit * (i.qty - i.wallet_returned_qty)), 0) from public.order_items i
        join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id),
      'credited', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e
        where e.order_id = o.id and e.user_id = me and e.role = 'supervisor_sale')) order by o.created_at desc, o.id desc)
    from (select * from public.orders where seller_auth_id = me and seller_role = 'supervisor'
      and (p_before is null or created_at < p_before) order by created_at desc, id desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)) o), '[]'::jsonb);
end $$;

-- The quote base prices a supervisor's own sale (no membership, seller context set) on her primary team, margin 0.
create or replace function naturecare_private.quote_order_before_offers(p_member uuid, p_province uuid, p_area uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare member public.marketer_memberships; area public.delivery_areas; it jsonb; pr record; q int; x numeric; b numeric; maximum numeric; lines jsonb:='[]'; subtotal numeric:=0;
 ctx jsonb:=naturecare_private.seller_context(); own_sale boolean:=false; v_team uuid;
begin
 if p_member is null and ctx->>'role'='supervisor' then
  own_sale:=true; v_team:=(ctx->>'team')::uuid;
 else
  select * into member from public.marketer_memberships where id=p_member and status='approved';
  if member.id is null then raise exception 'العضوية غير مفعلة'; end if;
  v_team:=member.team_id;
 end if;
 select a.* into area from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active
 where a.id=p_area and a.province_id=p_province and a.active;
 if area.id is null then raise exception 'المنطقة غير متاحة أو لا تتبع المحافظة'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضف من منتج إلى 100 منتج'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّد كميات المنتج المكرر'; end if;
 for it in select value from jsonb_array_elements(p_items) order by value->>'product_id' loop
  if (it->>'qty')::numeric<>trunc((it->>'qty')::numeric) then raise exception 'الكمية يجب أن تكون عددًا صحيحًا'; end if;
  q:=(it->>'qty')::int; x:=(it->>'profit')::numeric;
  if q is null or q not between 1 and 10000 or x is null or not(x between 0 and 9999999999.99) or x<>round(x,2) then raise exception 'راجع الكمية ومبلغ الربح'; end if;
  select p.*,case when own_sale then 0 else coalesce(m.margin,t.default_margin) end s,t.id tid,case when own_sale then null else t.supervisor_auth_id end supervisor into pr
   from public.products p join public.product_categories c on c.id=p.category_id and c.active
   join public.sales_teams t on t.id=v_team and t.active join public.commerce_settings settings on settings.id
   left join public.team_product_margins m on m.product_id=p.id and m.team_id=t.id
   where p.id=(it->>'product_id')::uuid and p.active and p.app_published and p.marketer_profit_cap is not null
   and (own_sale or coalesce(m.margin,t.default_margin) between settings.supervisor_min and settings.supervisor_max);
  if pr.id is null then raise exception 'منتج غير متاح أو تسعيره يحتاج مراجعة'; end if;
  if q>pr.max_order_qty then raise exception 'الحد الأعلى للمنتج % في الطلب الواحد %',pr.name,pr.max_order_qty; end if;
  b:=round(pr.price*(1+pr.s/100),2); maximum:=trunc(b*pr.marketer_profit_cap/100,2);
  if x>maximum then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج %',pr.name; end if;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',q,'profit',x,'price',b,'unit_price',b+x,
   'admin_price',pr.price,'supervisor_margin',pr.s,'profit_cap',pr.marketer_profit_cap,'cost',pr.cost,'team_id',pr.tid,'supervisor_auth_id',pr.supervisor));
  subtotal:=subtotal+(b+x)*q;
 end loop;
 return jsonb_build_object('items',lines,'items_total',subtotal,'delivery_fee',area.delivery_fee,'total',subtotal+area.delivery_fee,'province_id',p_province,'area_id',p_area);
end $fn$;

-- Execution: signed-in accounts call the public functions; each checks the caller (the supervisor of the team, or
-- the deputy herself) on the server.
revoke all on function public.supervisor_deputy_preview from public, anon;
grant execute on function public.supervisor_deputy_preview to authenticated;
revoke all on function public.supervisor_deputy_promote from public, anon;
grant execute on function public.supervisor_deputy_promote to authenticated;
revoke all on function public.supervisor_deputy_rate from public, anon;
grant execute on function public.supervisor_deputy_rate to authenticated;
revoke all on function public.supervisor_deputy_cancel from public, anon;
grant execute on function public.supervisor_deputy_cancel to authenticated;
revoke all on function public.supervisor_deputy_remove from public, anon;
grant execute on function public.supervisor_deputy_remove to authenticated;
revoke all on function public.supervisor_deputy_state from public, anon;
grant execute on function public.supervisor_deputy_state to authenticated;
revoke all on function public.marketer_deputy_space from public, anon;
grant execute on function public.marketer_deputy_space to authenticated;
revoke all on function public.supervisor_quote_sale from public, anon;
grant execute on function public.supervisor_quote_sale to authenticated;
revoke all on function public.supervisor_submit_sale from public, anon;
grant execute on function public.supervisor_submit_sale to authenticated;
revoke all on function public.supervisor_my_sales from public, anon;
grant execute on function public.supervisor_my_sales to authenticated;
revoke all on all functions in schema naturecare_private from public, anon, authenticated;
