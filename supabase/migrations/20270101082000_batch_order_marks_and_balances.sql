-- Refuse to overwrite a changed visibility rule or silently diverge from
-- the single-order and wallet calculations. Compare normalized line endings.
do $guard$
declare r record;
begin
  for r in select * from (values
    ('public.order_marks(uuid[])','bf89fdc33cce71fae518cb888d58079e'),
    ('naturecare_private.order_product_set(uuid)','9de84c65778145965066281c55cffd3d'),
    ('naturecare_private.order_duplicates(uuid[])','1b5aabac530c908c94dac0960233306b'),
    ('naturecare_private.order_delivered_count(uuid)','55d235813f8b5f8cec3a60e19833405e'),
    ('naturecare_private.order_trusted(uuid)','d230fa5fdc107fc9535577a4848c4db0'),
    ('naturecare_private.ledger_balance(uuid)','907e3b6386c9f6f6931db86e13c014be')
  ) expected(signature,body_hash) loop
    if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid=r.signature::regprocedure
        and p.prosecdef and p.provolatile='s') is distinct from r.body_hash then
      raise exception 'Changed order or balance rule in %', r.signature;
    end if;
  end loop;
end $guard$;

-- working_orders calls order_marks once per screen. Keep the point lookup for a
-- single order or small selection. For a list, do the same work by distinct
-- normalized phone. Never return the matching orders' ids, products or phones.
create or replace function public.order_marks(p_orders uuid[]) returns table (order_id uuid, duplicate_nos bigint[], trusted_customer boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_orders),0) <= 8 then
    return query
    with viewer as materialized (
      select public.is_admin() admin, public.my_captain_id() captain, naturecare_private.member_id() member,
        public.has_perm('view_orders') staff, public.current_business_auth_id() auth_id
    )
    select o.id,
      coalesce((select array_agg(d.other_no order by d.other_no) from naturecare_private.order_duplicates(array[o.id]) d), '{}'),
      naturecare_private.order_trusted(o.id)
    from public.orders o cross join viewer v
    where o.id = any(p_orders)
      and (v.admin or o.captain_id = v.captain or o.membership_id = v.member or (v.staff and o.created_by_auth_user_id = v.auth_id));
    return;
  end if;
  return query
  with viewer as materialized (
    select public.is_admin() admin, public.my_captain_id() captain, naturecare_private.member_id() member,
      public.has_perm('view_orders') staff, public.current_business_auth_id() auth_id
  ), visible as materialized (
    select o.id, o.order_no, o.status, public.norm_phone(o.customer_phone) phone_key
    from public.orders o cross join viewer v
    where o.id = any(p_orders)
      and (v.admin or o.captain_id = v.captain or o.membership_id = v.member or (v.staff and o.created_by_auth_user_id = v.auth_id))
  ), phones as (
    select phone_key, bool_or(status not in ('delivered','returned','cancelled')) need_sets
    from visible where phone_key <> '' group by phone_key
  ), related as materialized (
    -- Parameterized lookup through orders_customer_phone_norm_idx. Do not
    -- normalize every historical order to answer one page.
    select x.id, x.order_no, x.status, p.phone_key
    from phones p cross join lateral (
      select o.id, o.order_no, o.status from public.orders o
      where public.norm_phone(o.customer_phone) = p.phone_key
        and (o.status = 'delivered' or (p.need_sets and o.status not in ('returned','cancelled')))
      offset 0
    ) x
  ), delivered as (
    select phone_key, count(*) n from related where status = 'delivered' group by phone_key
  ), sets as materialized (
    -- The inner join also excludes orders with no items, for which the
    -- historical order_product_set returns NULL and no equality can hold.
    select x.id, x.order_no, x.phone_key, array_agg(distinct i.product_id order by i.product_id) products
    from related x join public.order_items i on i.order_id = x.id
    where x.status <> 'delivered' group by x.id, x.order_no, x.phone_key
  ), duplicates as (
    -- Build the ordered list once per group. In particular a busy phone
    -- can have many orders that the current page does not ask to see.
    select s.phone_key, s.products, array_agg(s.order_no order by s.order_no) numbers
    from sets s group by s.phone_key, s.products having count(*) > 1
  )
  select v.id, coalesce(array_remove(g.numbers, v.order_no),'{}'::bigint[]),
    coalesce(d.n - (v.status = 'delivered')::integer >= 2, false)
  from visible v left join delivered d on d.phone_key = v.phone_key
    left join sets s on s.id = v.id
    left join duplicates g on g.phone_key = s.phone_key and g.products = s.products;
end $$;

-- Only the complete marketer directory sorted by balance needs a grouped
-- pass over the ledger. A search keeps the indexed point reads, and every
-- other sort skips the aggregate. Keep the authoritative page values,
-- permissions, tie breakers, membership scope and financial writes intact.
do $adjust$
declare
  target regprocedure := 'naturecare_private.admin_user_directory_before_team_count(text,text,integer,integer)'::regprocedure;
  src text := pg_get_functiondef(target);
  old_join constant text := $a$from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            cross join lateral$a$;
  new_join constant text := $b$from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            left join (
              select e.user_id, sum(e.amount) balance from naturecare_private.ledger_entries e
              where col = 'balance' and pat is null group by e.user_id
            ) totals on totals.user_id = m.user_id
            cross join lateral$b$;
  old_sort constant text := $a$when 'balance' then case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end$a$;
  new_sort constant text := $b$when 'balance' then case when pat is null then coalesce(totals.balance,0)
                  when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end$b$;
begin
  if array_length(string_to_array(src, old_join),1) <> 2 or array_length(string_to_array(src, old_sort),1) <> 2 then
    raise exception 'Unexpected balance sort in %', target;
  end if;
  execute replace(replace(src,old_join,new_join),old_sort,new_sort);
end $adjust$;
