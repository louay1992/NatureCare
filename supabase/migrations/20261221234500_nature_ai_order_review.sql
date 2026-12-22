begin;
-- Same account, role, active membership, consent, stop and local orders switch as
-- the interactive desk. Aggregate before limiting. Never return customer fields.
create function public.nature_ai_order_review(p_scope jsonb, p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=(p_scope->>'accountId')::uuid;
  team uuid:=(p_scope->>'teamId')::uuid;
  p_days integer:=(p_data->>'days')::integer;
  member uuid;
  seller uuid;
  first_day date:=(now() at time zone 'Asia/Damascus')::date + 1 - p_days;
  start_at timestamptz:=first_day::timestamp at time zone 'Asia/Damascus';
begin
  if p_days is null or p_days not in (1,7,30) then raise exception 'invalid_period'; end if;
  if actor is null or team is null or p_scope->>'storeId' is distinct from actor::text
    or p_scope->>'environment' is distinct from 'lab' or p_scope->>'mode' is distinct from 'personal'
    or not exists(select from naturecare_private.nature_ai_lab l where l.singleton
      and l.revision=(p_data->>'revision')::bigint and l.settings->>'enabled'='true'
      and l.settings->'skills' ? 'sale.prepare' and cardinality(l.paused)=0
      and l.settings->'accounts'='["web-sellers-v1"]'::jsonb
      and l.settings->'roles' ? (p_scope->>'role'))
    or not exists(select from naturecare_private.nature_ai_permissions
      where scope=p_scope and purpose='assistant' and expires_at>now()
        and granted_at=(p_data->>'granted')::timestamptz)
    or not exists(select from naturecare_private.nature_ai_routes where task='orders' and policy->>'provider'='local')
    then raise exception 'forbidden'; end if;
  if p_scope->>'role'='supervisor' then
    select supervisor_auth_id into strict seller from public.sales_teams
      where id=team and active and supervisor_auth_id=actor;
  elsif p_scope->>'role'='marketer' then
    select id into strict member from public.marketer_memberships
      where auth_user_id=actor and team_id=team and status='approved';
  else raise exception 'forbidden'; end if;
  return (
    with owned as materialized (
      select o.id,o.order_no,o.status,o.created_at,o.status_at,o.payment_status
      from public.orders o
      where o.created_at >= ((first_day-p_days)::timestamp at time zone 'Asia/Damascus')
        and o.created_at <= now() and o.order_source is distinct from 'personal_wallet'
        and (o.membership_id=member or (o.seller_auth_id=seller
          and o.origin_team_id::text=p_scope->>'teamId'
          and naturecare_private.supervisor_owns_sale(o,seller)))
    ), recent as (select * from owned where created_at>=start_at),
    ranked as (
      select id,order_no,status,created_at,status_at,case
        when status in ('cancelled','delivered','returned','rejected','closed','ended') then null
        when exists(select from naturecare_private.order_edit_requests r where r.order_id=q.id
          and r.status='pending' and (r.membership_id=member or r.supervisor_auth_id=seller)) then 'price'
        when status='no_answer' then 'contact'
        when status='postponed' then 'appointment'
        when payment_status='awaiting' then 'payment' end as reason
      from recent q
    )
    select jsonb_build_object('at',now(),'from',start_at,'days',p_days,
      'total',(select count(*) from recent),
      'previous',(select count(*) from owned where created_at<start_at),
      'counts',coalesce((select jsonb_object_agg(status,n) from
        (select status,count(*) n from recent group by status) by_status),'{}'::jsonb),
      'highlights',coalesce((select jsonb_agg(to_jsonb(h) order by reason is null,created_at desc,id)
        from (select * from ranked order by reason is null,created_at desc,id limit 5) h),'[]'::jsonb))
  );
end $$;
revoke all on function public.nature_ai_order_review(jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_order_review(jsonb,jsonb) to service_role;
commit;
