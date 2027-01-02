-- Narrow, read-only projections for list views. Deploy before the web files.
begin;

-- Keep the same gate as admin_captain_payment_request. The evening page only
-- needs to know what became of the requests no longer on the first page.
create function public.admin_captain_request_statuses(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.captain_requests_access(false) is not true then
    raise sqlstate 'PT403' using message = 'هذا القسم خارج صلاحيات الحساب';
  end if;
  if cardinality(p_ids) > 20 then raise sqlstate 'PT400' using message = 'اختر حتى 20 طلباً'; end if;
  return coalesce((select jsonb_object_agg(r.id, r.status)
    from naturecare_private.captain_payment_requests r where r.id = any(p_ids)), '{}'::jsonb);
end $$;

-- The same staff directory read right. Never pick an ambiguous phone for a sale.
-- Both the quote and the individual order submission still check the membership.
create function public.admin_marketers_by_phone(p_phones text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.console_can_access('staff', false) is not true then
    raise sqlstate 'PT403' using message = 'هذا القسم خارج صلاحيات الحساب';
  end if;
  if cardinality(p_phones) > 500 then raise sqlstate 'PT400' using message = 'اختر حتى 500 رقم'; end if;
  return coalesce((select jsonb_object_agg(m.phone, m.id) from (
    select phone, min(id::text) as id from public.marketer_memberships
    where status = 'approved' and phone = any(p_phones) and phone ~ '^09[0-9]{8}$'
    group by phone having count(*) = 1
  ) m), '{}'::jsonb);
end $$;

-- Only the two sections displayed on staff-access. Derive the entire scope on
-- the server, once. Never send the product catalogue or approved member list.
create function public.commerce_team_panels() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := naturecare_private.sales_actor();
begin
  if actor is null or public.subscription_is_current() is not true or public.owner_runtime_available() is not true
    then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  return (
    with teams as materialized (
      select id from public.sales_teams where supervisor_auth_id = actor and active
    ), pending as (
      select m.team_id, jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'phone',m.phone,'status',m.status)
        order by m.requested_at,m.id) as members
      from teams t join public.marketer_memberships m on m.team_id = t.id where m.status = 'pending'
      group by m.team_id
    ), prices as (
      select m.team_id, jsonb_agg(jsonb_build_object('order_no',o.order_no,'marketer',m.name,'phone',m.phone,
        'captain',c.name,'items',(select string_agg((i->>'name')||' ×'||(i->>'qty'),'، ' order by pos)
          from jsonb_array_elements(q.items) with ordinality as items(i,pos)))
        order by q.created_at,q.id) as pricing
      from teams t join public.marketer_memberships m on m.team_id = t.id
      join naturecare_private.order_edit_requests q on q.membership_id = m.id
      join public.orders o on o.id = q.order_id join public.captains c on c.id = q.captain_id
      where q.status = 'pending' group by m.team_id
    )
    select coalesce(jsonb_object_agg(t.id,jsonb_build_object('members',coalesce(p.members,'[]'::jsonb),
      'pricing',coalesce(q.pricing,'[]'::jsonb))), '{}'::jsonb)
    from teams t left join pending p on p.team_id = t.id left join prices q on q.team_id = t.id
  );
end $$;

revoke all on function public.admin_captain_request_statuses(uuid[]), public.admin_marketers_by_phone(text[]),
  public.commerce_team_panels() from public, anon;
grant execute on function public.admin_captain_request_statuses(uuid[]), public.admin_marketers_by_phone(text[]),
  public.commerce_team_panels() to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values
 ('admin_captain_request_statuses','captain-requests',false), ('admin_captain_request_statuses','finance',false),
 ('admin_marketers_by_phone','staff',false);

-- Carry the exact log ids for callers allowed to read the activity log. This
-- removes name/rename probes. Values still go through admin_audit_changes.
do $migration$
declare original text := pg_get_functiondef('public.admin_product_history(uuid)'::regprocedure);
  needle text := $s$jsonb_build_object('at', a.created_at, 'kind', a.entity_kind$s$;
begin
  if strpos(original,needle) = 0 then raise exception 'Unexpected product history definition'; end if;
  execute replace(original, needle,
    $s$(case when a.entity_kind = 'products' and (select public.console_can_access('activity', false))
      then jsonb_build_object('audit_id', a.id::text) else '{}'::jsonb end) ||
    jsonb_build_object('at', a.created_at, 'kind', a.entity_kind$s$);
end $migration$;
commit;
