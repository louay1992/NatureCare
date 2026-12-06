-- Repeated orders and the trusted customer (owner, 6 December 2026, after 20261206100000):
-- «تنبيه الطلب المكرر يظهر عندما يكون الطلبين او اكثر بحالة غير مسلم مثل جديد او قيد التوصيل وغيرها. اما اذا كان للزبون
-- طلبات مكررة على النظام ومسلمة يظهر وسم: زبون دائم وموثوق ✔️». The owner then chose: any delivered orders, whatever
-- their products, and two or more of them.
--
-- * Two orders repeat each other when they have the same customer phone (public.norm_phone) and the same set of
--   products, and neither is delivered, cancelled or returned. There is no time window any more: two open orders repeat
--   each other however far apart they were entered, and a delivered order is never a repeat.
-- * An order's customer is «زبون دائم وموثوق» when two or more of the customer's other orders (the same phone) were
--   delivered, whatever their products. Every reader of the order gets this one fact, never the other orders.
-- * Both are worked out when an order is read, never stored, as in 20261206100000. public.order_marks gives both for
--   the orders the caller may see, and replaces public.order_duplicates.
begin;
set local lock_timeout = '5s';

-- Every other order that repeats one of the given orders: both still open. No access check: callers check who may see
-- the orders.
create or replace function naturecare_private.order_duplicates(p_orders uuid[]) returns table (order_id uuid, other_id uuid, other_no bigint)
language sql stable security definer set search_path = '' as $$
  select me.id, x.id, x.order_no
  from public.orders me
  join public.orders x on public.norm_phone(x.customer_phone) = public.norm_phone(me.customer_phone) and x.id <> me.id
  where me.id = any(p_orders) and public.norm_phone(me.customer_phone) <> ''
    and me.status not in ('delivered', 'cancelled', 'returned') and x.status not in ('delivered', 'cancelled', 'returned')
    and naturecare_private.order_product_set(x.id) = naturecare_private.order_product_set(me.id)
$$;

-- Two or more of the customer's other orders were delivered. No access check, as above.
create function naturecare_private.order_trusted(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= 2
  from public.orders me
  join public.orders x on public.norm_phone(x.customer_phone) = public.norm_phone(me.customer_phone) and x.id <> me.id
  where me.id = p_order and public.norm_phone(me.customer_phone) <> '' and x.status = 'delivered'
$$;

-- Both marks of the given orders, one row for each order the caller may see: the console's administrators, the captain
-- of the order, the marketer who owns it and the staff member who created it. Anyone else gets nothing.
create function public.order_marks(p_orders uuid[]) returns table (order_id uuid, duplicate_nos bigint[], trusted_customer boolean)
language sql stable security definer set search_path = '' as $$
  with viewer as (
    select public.is_admin() admin, public.my_captain_id() captain, naturecare_private.member_id() member,
      public.has_perm('view_orders') staff, public.current_business_auth_id() auth_id
  ), visible as (
    select o.id from public.orders o cross join viewer v
    where o.id = any(p_orders)
      and (v.admin or o.captain_id = v.captain or o.membership_id = v.member or (v.staff and o.created_by_auth_user_id = v.auth_id))
  )
  select s.id,
    coalesce((select array_agg(d.other_no order by d.other_no) from naturecare_private.order_duplicates(array[s.id]) d), '{}'),
    naturecare_private.order_trusted(s.id)
  from visible s
$$;

-- The captain's and the console's working list: each order carries «duplicates» ([{order_no}], empty when none) and
-- «trusted_customer». Otherwise as in 20261206100000_duplicate_orders.
create or replace function public.working_orders(p_history_limit integer default 300,p_captain uuid default null)
returns jsonb language sql stable security invoker set search_path=public as $$
 with visible as (
  select o.* from orders o where (p_captain is null or o.captain_id=p_captain)
 ), chosen as (
  select * from visible where status not in ('delivered','returned','cancelled')
  union all (select * from visible where status in ('delivered','returned','cancelled')
   order by created_at desc,id desc limit greatest(0,least(coalesce(p_history_limit,300),1000)))
 ), marks as (
  select * from public.order_marks(array(select id from chosen))
 ) select coalesce(jsonb_agg(to_jsonb(o)||jsonb_build_object('order_items',
    coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_id',i.product_id,'qty',i.qty,
     'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name)) order by i.id)
     from order_items i join products p on p.id=i.product_id where i.order_id=o.id),'[]'::jsonb),
    'duplicates',coalesce((select jsonb_agg(jsonb_build_object('order_no',n) order by n)
     from marks m cross join unnest(m.duplicate_nos) n where m.order_id=o.id),'[]'::jsonb),
    'trusted_customer',coalesce((select m.trusted_customer from marks m where m.order_id=o.id),false))
    order by o.created_at desc,o.id desc),'[]'::jsonb) from chosen o;
$$;

-- The marketer's own orders carry «trusted_customer» next to «duplicates».
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.marketer_order_history(timestamptz,uuid)'::regprocedure);
  n := replace(d, '''duplicates'',naturecare_private.order_duplicate_json(q.id),',
    '''duplicates'',naturecare_private.order_duplicate_json(q.id),''trusted_customer'',naturecare_private.order_trusted(q.id),');
  if n = d then raise exception 'no anchor in marketer_order_history'; end if;
  execute n;
end $$;

-- The console: every list row and the order in full carry «trusted_customer» too.
create or replace function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_duplicates(o) || jsonb_build_object(
    'duplicates', naturecare_private.order_duplicate_json(o.id, true),
    'trusted_customer', naturecare_private.order_trusted(o.id))
$$;

-- order_marks replaces it (no released app called it; the captain's next build asks order_marks).
drop function public.order_duplicates(uuid[]);

revoke all on function naturecare_private.order_duplicates(uuid[]), naturecare_private.order_trusted(uuid),
  naturecare_private.order_row(public.orders) from public, anon, authenticated;
revoke all on function public.order_marks(uuid[]) from public, anon;
grant execute on function public.order_marks(uuid[]) to authenticated;
revoke all on function public.working_orders(integer,uuid) from public,anon;
grant execute on function public.working_orders(integer,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
