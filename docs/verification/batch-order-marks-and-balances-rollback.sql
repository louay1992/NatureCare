do $guard$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid='public.order_marks(uuid[])'::regprocedure)
      is distinct from '910ba71ed32083581e44351058ec3518' then
    raise exception 'Changed order_marks, review before rollback';
  end if;
end $guard$;

-- Restore 20261224010000 order_marks and the original 20261231035800 balance sort.
create or replace function public.order_marks(p_orders uuid[]) returns table (order_id uuid, duplicate_nos bigint[], trusted_customer boolean)
language sql stable security definer set search_path = '' as $$
  with viewer as materialized (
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

do $adjust$
declare
  target regprocedure := 'naturecare_private.admin_user_directory_before_team_count(text,text,integer,integer)'::regprocedure;
  src text := pg_get_functiondef(target);
  new_join constant text := $a$from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            cross join lateral$a$;
  old_join constant text := $b$from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            left join (
              select e.user_id, sum(e.amount) balance from naturecare_private.ledger_entries e
              where col = 'balance' and pat is null group by e.user_id
            ) totals on totals.user_id = m.user_id
            cross join lateral$b$;
  new_sort constant text := $a$when 'balance' then case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end$a$;
  old_sort constant text := $b$when 'balance' then case when pat is null then coalesce(totals.balance,0)
                  when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end$b$;
begin
  if array_length(string_to_array(src, old_join),1) <> 2 or array_length(string_to_array(src, old_sort),1) <> 2 then
    raise exception 'Unexpected balance sort in %', target;
  end if;
  execute replace(replace(src,old_join,new_join),old_sort,new_sort);
end $adjust$;
