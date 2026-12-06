-- Repeated orders (owner, 6 December 2026): «فحص طلب مكرر: تكرار نفس الطلب لمسوقتين يظهر وسم خاص على الطلب لكابتن
-- التوصيل والمسوقة ولوحة التحكم: طلب مكرر على النظام برقم كذا. الفحص يكون من رقم الزبون ومنتجات الطلب.»
--
-- * Two orders repeat each other when they have the same customer phone (public.norm_phone: 0933…, +963933… and
--   00963933… are one number) and the same set of products, in any quantities, and neither is cancelled or returned.
-- * They must also have been on the system together: the newer one was entered while the older one was still open, or
--   within three days of the older one (a quick delivery does not hide a second entry made the next day). An order
--   delivered more than three days before the new one was made is a new purchase, not a repeat.
-- * Who entered them does not matter: two marketers, the same marketer twice, the console or an import.
-- * The mark is worked out when an order is read, never stored: cancelling one of the two, editing the products or the
--   phone moves or clears it at once, and no trigger writes to orders (whose update triggers move stock and money).
-- * Each side shows the numbers of the other orders only. Nothing else about another marketer's order is revealed.
begin;
set local lock_timeout = '5s';

-- Candidates are found by the normalised phone.
create index if not exists orders_customer_phone_norm_idx on public.orders (public.norm_phone(customer_phone));

-- The products of an order as a set: the same products in other quantities are the same order.
create function naturecare_private.order_product_set(p_order uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array_agg(distinct i.product_id order by i.product_id) from public.order_items i where i.order_id = p_order
$$;

-- Every other order that repeats one of the given orders. No access check: callers check who may see the orders.
create function naturecare_private.order_duplicates(p_orders uuid[]) returns table (order_id uuid, other_id uuid, other_no bigint)
language sql stable security definer set search_path = '' as $$
  select me.id, x.id, x.order_no
  from public.orders me
  join public.orders x on public.norm_phone(x.customer_phone) = public.norm_phone(me.customer_phone) and x.id <> me.id
  where me.id = any(p_orders) and public.norm_phone(me.customer_phone) <> ''
    and me.status not in ('cancelled', 'returned') and x.status not in ('cancelled', 'returned')
    and (x.created_at between me.created_at - interval '3 days' and me.created_at + interval '3 days'
      -- The older order was still open (not yet delivered) when the newer one was entered.
      or (x.created_at <= me.created_at and (x.status <> 'delivered' or x.delivered_at > me.created_at))
      or (me.created_at < x.created_at and (me.status <> 'delivered' or me.delivered_at > x.created_at)))
    and naturecare_private.order_product_set(x.id) = naturecare_private.order_product_set(me.id)
$$;

-- The repeats of the given orders that the caller may see, as order numbers: the console's administrators, the captain
-- of the order, the marketer who owns it and the staff member who created it (the same people the orders policies and
-- the marketer's own reads let see it). Anyone else gets nothing.
create function public.order_duplicates(p_orders uuid[]) returns table (order_id uuid, order_nos bigint[])
language sql stable security definer set search_path = '' as $$
  with viewer as (
    select public.is_admin() admin, public.my_captain_id() captain, naturecare_private.member_id() member,
      public.has_perm('view_orders') staff, public.current_business_auth_id() auth_id
  ), visible as (
    select o.id from public.orders o cross join viewer v
    where o.id = any(p_orders)
      and (v.admin or o.captain_id = v.captain or o.membership_id = v.member or (v.staff and o.created_by_auth_user_id = v.auth_id))
  )
  select d.order_id, array_agg(d.other_no order by d.other_no)
  from naturecare_private.order_duplicates(array(select id from visible)) d
  group by d.order_id
$$;

-- The captain's and the console's working list: each order carries «duplicates» ([{order_no}], empty when none).
-- Otherwise as in 20261126163501_production_review_integrity.
create or replace function public.working_orders(p_history_limit integer default 300,p_captain uuid default null)
returns jsonb language sql stable security invoker set search_path=public as $$
 with visible as (
  select o.* from orders o where (p_captain is null or o.captain_id=p_captain)
 ), chosen as (
  select * from visible where status not in ('delivered','returned','cancelled')
  union all (select * from visible where status in ('delivered','returned','cancelled')
   order by created_at desc,id desc limit greatest(0,least(coalesce(p_history_limit,300),1000)))
 ), repeats as (
  select * from public.order_duplicates(array(select id from chosen))
 ) select coalesce(jsonb_agg(to_jsonb(o)||jsonb_build_object('order_items',
    coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_id',i.product_id,'qty',i.qty,
     'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name)) order by i.id)
     from order_items i join products p on p.id=i.product_id where i.order_id=o.id),'[]'::jsonb),
    'duplicates',coalesce((select jsonb_agg(jsonb_build_object('order_no',n) order by n)
     from repeats r cross join unnest(r.order_nos) n where r.order_id=o.id),'[]'::jsonb))
    order by o.created_at desc,o.id desc),'[]'::jsonb) from chosen o;
$$;

-- One order's repeats for a reader already allowed to see it: [{order_no}], or [{id, order_no}] for the console.
create function naturecare_private.order_duplicate_json(p_order uuid, p_with_id boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(case when p_with_id then jsonb_build_object('id', d.other_id, 'order_no', d.other_no)
      else jsonb_build_object('order_no', d.other_no) end order by d.other_no), '[]'::jsonb)
  from naturecare_private.order_duplicates(array[p_order]) d
$$;

-- The marketer's own orders carry «duplicates» too (her orders only, so the numbers are the one thing she learns).
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.marketer_order_history(timestamptz,uuid)'::regprocedure);
  n := replace(d, '''assignment_reason'',q.assignment_reason,', '''assignment_reason'',q.assignment_reason,''duplicates'',naturecare_private.order_duplicate_json(q.id),');
  if n = d then raise exception 'no anchor in marketer_order_history'; end if;
  execute n;
end $$;

-- The console (administrators only): every list row and the order in full carry «duplicates» with the other order's id,
-- so the mark opens it.
alter function naturecare_private.order_row(public.orders) rename to order_row_before_duplicates;
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_duplicates(o) || jsonb_build_object('duplicates', naturecare_private.order_duplicate_json(o.id, true))
$$;

-- The console list filter «duplicate»: true keeps only the orders that have a repeat.
alter function naturecare_private.order_matches(public.orders, jsonb) rename to order_matches_before_duplicates;
create function naturecare_private.order_matches(o public.orders, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_matches_before_duplicates(o, f - 'duplicate')
    and (coalesce(f ->> 'duplicate', '') <> 'true' or exists (select 1 from naturecare_private.order_duplicates(array[o.id])))
$$;

revoke all on function naturecare_private.order_product_set(uuid), naturecare_private.order_duplicates(uuid[]),
  naturecare_private.order_duplicate_json(uuid, boolean), naturecare_private.order_row(public.orders),
  naturecare_private.order_row_before_duplicates(public.orders), naturecare_private.order_matches(public.orders, jsonb),
  naturecare_private.order_matches_before_duplicates(public.orders, jsonb) from public, anon, authenticated;
revoke all on function public.order_duplicates(uuid[]) from public, anon;
grant execute on function public.order_duplicates(uuid[]) to authenticated;
revoke all on function public.working_orders(integer,uuid) from public,anon;
grant execute on function public.working_orders(integer,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
