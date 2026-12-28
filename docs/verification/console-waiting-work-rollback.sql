-- The way back from supabase/migrations/20261231041000_console_waiting_work.sql: the shipping list, the telecom panel and
-- the incentive board as they were before it, without the counts of waiting work and the exchange queue. It changes
-- functions only, never data. A screen that calls admin_waiting_work or admin_exchange_queue must go first. The lists are
-- the ones 20261231030000 leaves, so this runs before the way back of that migration, never after it.

CREATE OR REPLACE FUNCTION public.admin_shipping_orders(p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); q text := nullif(btrim(coalesce(f->>'search', '')), '');
  off integer := greatest(coalesce((f->>'offset')::integer, 0), 0); total bigint; rows jsonb;
  rx text := naturecare_private.search_text(f->>'search'); ph text[] := naturecare_private.search_phones(f->>'search');
  num text := naturecare_private.search_digits(f->>'search'); code text := naturecare_private.search_fold(f->>'search');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select count(*) into total from public.orders o
   where o.fulfillment_type = 'shipping'
     and (nullif(f->>'company', '') is null or o.shipping_company_id = (f->>'company')::uuid)
     and (nullif(f->>'stage', '') is null or o.shipping_stage = f->>'stage')
     and (nullif(f->>'cod', '') is null or o.cod_state = f->>'cod')
     and (q is null or o.order_no::text = num or o.customer_name ~* rx or o.customer_phone like any (ph)
          or o.id in (select y.id from public.orders y where num ~ '^09[0-9]{8}$' and public.norm_phone(y.customer_phone) = num)
          or lower(o.waybill_no) in (lower(q), code));
  select coalesce(jsonb_agg(x order by x.created_at desc, x.order_no desc), '[]'::jsonb) into rows from (
    select o.id, o.order_no, o.created_at, o.customer_name, o.customer_phone, o.status, o.shipping_stage stage, o.waybill_no,
      o.cod_state, o.cod_amount, o.owed_amount, o.items_total, o.delivery_fee, o.collection_fee, o.total, o.payment_method, o.payment_status, o.paid_at, o.tsa_managed, o.tsa_review, o.officer_fee, o.officer_fee_paid_at, o.shipping_handed_at, o.delivered_at,
      o.return_loss_bearer, o.return_loss_amount, naturecare_private.shipping_due(o.id) due, naturecare_private.shipping_expected_fee(o.id) expected_fee, o.shipping_company_id company_id, sc.name company_name,
      case when sc.tracking_url is not null and o.waybill_no is not null then replace(sc.tracking_url, '{waybill}', o.waybill_no) end tracking_url,
      cp.name officer_name, pr.name province, ar.name area
    from public.orders o join public.shipping_companies sc on sc.id = o.shipping_company_id
      left join public.captains cp on cp.id = o.captain_id left join public.delivery_provinces pr on pr.id = o.province_id
      left join public.delivery_areas ar on ar.id = o.area_id
    where o.fulfillment_type = 'shipping'
      and (nullif(f->>'company', '') is null or o.shipping_company_id = (f->>'company')::uuid)
      and (nullif(f->>'stage', '') is null or o.shipping_stage = f->>'stage')
      and (nullif(f->>'cod', '') is null or o.cod_state = f->>'cod')
      and (q is null or o.order_no::text = num or o.customer_name ~* rx or o.customer_phone like any (ph)
          or o.id in (select y.id from public.orders y where num ~ '^09[0-9]{8}$' and public.norm_phone(y.customer_phone) = num)
           or lower(o.waybill_no) in (lower(q), code))
    order by o.created_at desc, o.order_no desc limit 50 offset off) x;
  return jsonb_build_object('total', total, 'offset', off, 'rows', rows);
end $function$;

CREATE OR REPLACE FUNCTION public.telecom_panel(p_provider uuid DEFAULT NULL::uuid, p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  owner_mode boolean:=naturecare_private.telecom_owner();
  m naturecare_private.telecom_members;
  pid uuid:=p_provider; result jsonb; day_start timestamptz; day_end timestamptz;
  lim int; q text:=nullif(btrim(p_filters->>'q'),''); rx text:=naturecare_private.search_text(p_filters->>'q'); num text:=naturecare_private.search_digits(p_filters->>'q');
begin
  if not owner_mode then
    m:=naturecare_private.telecom_member(false);
    if m.id is null or p_provider<>m.provider_id then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
    pid:=m.provider_id;
  elsif pid is null then
    select id into pid from naturecare_private.telecom_providers order by created_at,id limit 1;
  elsif not exists(select 1 from naturecare_private.telecom_providers where id=pid) then
    raise exception 'TELECOM_PROVIDER';
  end if;
  day_start:=nullif(p_filters->>'from','')::date::timestamp at time zone 'Asia/Damascus';
  day_end:=(nullif(p_filters->>'to','')::date+1)::timestamp at time zone 'Asia/Damascus';
  if day_end<=day_start or length(q)>120 then raise exception 'TELECOM_FILTER'; end if;
  lim:=greatest(1,least(coalesce((p_filters->>'limit')::int,30),100));

  with filtered as (
    select t.id,t.transfer_no from naturecare_private.telecom_transfers t where t.provider_id=pid
      and (day_start is null or t.created_at>=day_start) and (day_end is null or t.created_at<day_end)
      and (nullif(p_filters->>'service','') is null or t.service=p_filters->>'service')
      and (nullif(p_filters->>'status','') is null or t.status=p_filters->>'status')
      and (q is null or right(t.phone,4) in (q,num) or t.transfer_ref=q or t.provider_order_id=q
        or (owner_mode and (t.full_name~*rx or t.transfer_no::text in (q,num))))
  ), page as (
    select * from filtered order by transfer_no desc limit lim offset greatest(0,(p_filters->>'offset')::int)
  ), ledger as (
    select e.id,e.created_at from naturecare_private.telecom_provider_entries e where e.provider_id=pid
      and (day_start is null or e.created_at>=day_start) and (day_end is null or e.created_at<day_end)
      and (nullif(p_filters->>'kind','') is null or e.kind=p_filters->>'kind')
  ), entries_page as (
    select * from ledger order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'entries_offset')::int)
  )
  select jsonb_build_object(
    'owner',owner_mode,'allow_payments',owner_mode or m.allow_payments,'allow_phone',owner_mode or m.allow_phone,
    'revision',m.revision,'provider_id',pid,
    'providers',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'mode',p.mode,
        'opening',p.opening,'enabled',p.enabled) order by p.created_at,p.id)
       from naturecare_private.telecom_providers p where owner_mode or p.id=pid),'[]'),
    'summary',(select jsonb_build_object('due',coalesce(naturecare_private.telecom_due(pid),0),
      'charges',coalesce(sum(amount) filter(where kind='charge'),0),
      'credits',coalesce(sum(amount) filter(where kind='credit'),0),
      'payments',coalesce(sum(case kind when 'payment' then amount when 'payment_reversal' then -amount else 0 end),0),
      'pending_credit',(select coalesce(sum(naturecare_private.telecom_book_cost(x)),0) from naturecare_private.telecom_transfers x
        where provider_id=pid and status='refunded' and not vendor_refunded))
      from naturecare_private.telecom_provider_entries where provider_id=pid),
    'orders_total',(select count(*) from filtered),
    'orders',coalesce((select jsonb_agg(jsonb_build_object(
      'key',t.panel_key,'service',t.service,'amount',t.amount,'phone','••••••'||right(t.phone,4),
      'cost',coalesce(rc.cost,t.cost),'status',t.status,'created_at',t.created_at,'updated_at',t.updated_at,
      'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,'vendor_refunded',t.vendor_refunded)
      ||case when owner_mode then jsonb_build_object('transfer_no',t.transfer_no,'full_name',t.full_name,'role',t.role,
         'balance_before',t.balance_before,'balance_after',t.balance_after,'price',t.price,
         'issue',(select case when d.last_event='stale' then 'unsent' else d.issue end
            from naturecare_private.telecom_dispatch d where d.id=t.id),
         'quoted_cost',t.cost,'cost_changed',coalesce(rc.total<>rc.expected,false),
         'vendor_total',trim_scale(rc.total)::text,'vendor_quote',trim_scale(rc.expected)::text,
         'vendor_currency',rc.currency,'cost_fx',rc.fx,'currency_from_reply',rc.currency_from_reply,
         'profit',case when t.status='accept' then t.price-coalesce(rc.cost,t.cost)
           when t.status='refunded' and not t.vendor_refunded then -coalesce(rc.cost,t.cost) else 0 end,'bps',t.bps,'step',t.step)
        else '{}'::jsonb end order by t.transfer_no desc)
      from page join naturecare_private.telecom_transfers t using(id) left join naturecare_private.telecom_receipts rc on rc.transfer_id=t.id where t.provider_id=pid),'[]'),
    'entries_total',(select count(*) from ledger),
    'entries',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'kind',e.kind,'amount',e.amount,'balance_before',e.balance_before,'balance_after',e.balance_after,
      'created_at',e.created_at,'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,
      'reverses',e.reverses,'reversed',exists(select 1 from naturecare_private.telecom_provider_entries x
        where x.provider_id=pid and x.reverses=e.id),'note',case when e.actor_id=auth.uid() then e.note end)
      order by e.created_at desc,e.id desc)
      from entries_page join naturecare_private.telecom_provider_entries e using(id)
      left join naturecare_private.telecom_transfers t on t.id=e.transfer_id and t.provider_id=pid
      where e.provider_id=pid),'[]')
  ) into result;
  if not owner_mode then return result; end if;

  with tracked as (
    select a.id,a.created_at from naturecare_private.telecom_audit a where a.provider_id=pid
      and (day_start is null or a.created_at>=day_start) and (day_end is null or a.created_at<day_end)
  ), selected as (
    select * from tracked order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'audit_offset')::int)
  )
  select result||jsonb_build_object(
    'pricing',naturecare_private.telecom_pricing_panel(pid),
    'tariffs',coalesce((select jsonb_agg(jsonb_build_object('provider_id',r.provider_id,'service',r.service,
      'amount',r.amount,'auto',r.automatic,'cost',r.cost,'bps',r.bps,'step',r.step,'enabled',r.enabled,'version',r.version,
      'expires_at',r.expires_at,'price',naturecare_private.telecom_sale(r.service,r.cost,r.bps,r.step),
      'ready',exists(select 1 from naturecare_private.telecom_providers p where p.id=r.provider_id and p.enabled)
        and naturecare_private.telecom_ready(r.provider_id,r.service,r.amount,r.cost)) order by r.service,r.amount)
      from naturecare_private.telecom_tariffs r),'[]'),
    'members',coalesce((select jsonb_agg(naturecare_private.telecom_grants(b)||jsonb_build_object(
      'id',b.id,'email',b.email,'name',b.name,'expires_at',b.expires_at,
      'status',case when b.status in ('invited','sending') and b.expires_at<=now() then 'expired' else b.status end)
      order by b.requested_at desc,b.id) from naturecare_private.telecom_members b where b.provider_id=pid),'[]'),
    'audit_total',(select count(*) from tracked),
    'audit',coalesce((select jsonb_agg(jsonb_build_object('actor_id',a.actor_id,'event',a.event,'created_at',a.created_at,
       'target_id',a.target_id,'before_data',a.before_data,'after_data',a.after_data) order by a.created_at desc,a.id desc)
       from selected join naturecare_private.telecom_audit a using(id)),'[]')
  ) into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_incentive_board(p_status text DEFAULT NULL::text, p_province uuid DEFAULT NULL::uuid, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare rows jsonb; filtered jsonb; lim int := least(greatest(coalesce(p_limit, 50), 1), 200); off int := greatest(coalesce(p_offset, 0), 0);
  q text := naturecare_private.search_text(p_query); ph text[] := naturecare_private.search_phones(p_query);
begin
  perform naturecare_private.incentives_require(false);
  if p_status is not null and p_status not in ('open','ready','review','approved','paid','needs_review','qualified') then
    raise exception 'حالة غير معروفة'; end if;
  -- Each captain's latest cycle, and beside it any earlier one that ended and is not paid yet: a captain switched on again
  -- before his payout keeps that payout in sight.
  select coalesce(jsonb_agg(naturecare_private.incentive_board_row(cy.id) order by c.name, cy.starts_at desc), '[]'::jsonb) into rows
    from public.captains c
    join naturecare_private.captain_incentive_cycles cy on cy.captain_id = c.id and cy.starts_at <= now()
    where (cy.id = (select x.id from naturecare_private.captain_incentive_cycles x where x.captain_id = c.id and x.starts_at <= now()
        order by x.starts_at desc limit 1)
      or naturecare_private.incentive_cycle_state(cy.id) in ('ready','review','approved'))
      and (q is null or c.name ~* q or c.phone like any (ph))
      and (p_province is null or exists (select 1 from public.warehouses w where w.id = c.warehouse_id and w.province_id = p_province));
  select coalesce(jsonb_agg(r), '[]'::jsonb) into filtered from jsonb_array_elements(rows) r
    where p_status is null or case p_status
      when 'needs_review' then (r->>'needs_review')::int > 0 or (r->>'objections')::int > 0
      when 'qualified' then r->'tier' is not null and r->'tier' <> 'null'::jsonb
      else r->>'state' = p_status end;
  return jsonb_build_object('total', jsonb_array_length(filtered), 'offset', off, 'limit', lim,
    'can_edit', naturecare_private.incentives_access(true), 'can_pay', naturecare_private.incentives_pay_access(),
    'rows', coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(filtered) with ordinality x(e, n) where n > off and n <= off + lim), '[]'::jsonb),
    'totals', jsonb_build_object(
      'expected', coalesce((select jsonb_object_agg(cur, amt) from (select r->>'currency' cur, sum((r->>'expected')::numeric) amt
          from jsonb_array_elements(filtered) r where r->>'state' in ('open','ready','review') group by r->>'currency') t), '{}'::jsonb),
      'entitled', coalesce((select sum((r->>'entitled')::numeric) from jsonb_array_elements(filtered) r), 0),
      'paid', coalesce((select sum((r->>'paid')::numeric) from jsonb_array_elements(filtered) r), 0),
      'states', (select jsonb_build_object('open', count(*) filter (where r->>'state' = 'open'),
          'ready', count(*) filter (where r->>'state' = 'ready'), 'review', count(*) filter (where r->>'state' = 'review'),
          'approved', count(*) filter (where r->>'state' = 'approved'), 'paid', count(*) filter (where r->>'state' = 'paid'))
        from jsonb_array_elements(rows) r),
      'tiers', (select jsonb_build_object(
          'none', count(*) filter (where r->'tier' is null or r->'tier' = 'null'::jsonb),
          'bronze', count(*) filter (where r->'tier'->>'key' = 'bronze'), 'silver', count(*) filter (where r->'tier'->>'key' = 'silver'),
          'gold', count(*) filter (where r->'tier'->>'key' = 'gold'), 'platinum', count(*) filter (where r->'tier'->>'key' = 'platinum'))
        from jsonb_array_elements(filtered) r),
      'near_threshold', (select count(*) from jsonb_array_elements(filtered) r
        where (r->>'needed_next')::int between 1 and 2 and (r->>'next_reachable')::boolean),
      'needs_review', (select coalesce(sum((r->>'needs_review')::int), 0) from jsonb_array_elements(filtered) r),
      'objections', (select coalesce(sum((r->>'objections')::int), 0) from jsonb_array_elements(filtered) r)));
end $function$;

drop function if exists public.admin_waiting_work();
drop function if exists public.admin_exchange_queue(text, text, integer, integer, text, text, text);
drop function if exists naturecare_private.exchange_waits(text, text, boolean, timestamptz);
drop function if exists naturecare_private.shipping_waits(public.orders);
drop function if exists naturecare_private.telecom_waits(naturecare_private.telecom_transfers);
delete from naturecare_private.console_rpc_access where rpc = 'admin_exchange_queue';
