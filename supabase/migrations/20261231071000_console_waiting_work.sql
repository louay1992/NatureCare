-- Work that waits and nobody counted (console finding 44): exchanges near or past their deadline or needing a step,
-- Express follow-up, incentive cycles that wait for a statement, a decision or a payment, shipping, telecom, Sham Cash
-- and the deposits of the investors.
--
-- A second light function (admin_waiting_work) instead of a heavier admin_attention, because
--   * admin_attention refuses every account that is not a full administrator, while each part here belongs to one section
--     and is given to whoever may open that section;
--   * the home draws its present list without waiting for this one, and a slow or failing part cannot hide it;
--   * the owner can leave this migration out without touching the present list.
-- Every number uses the rule of the list it opens. Where the list had no such filter it gets one, and nothing else:
-- admin_shipping_orders {waiting: payment|due}, telecom_panel {waiting: review|credit}, admin_incentive_board status
-- objections. The exchange desk filtered 100 loaded cases on the page, so an older late case could be missed:
-- admin_exchange_queue applies the same modes, search and filters on the server, over every case.
--
-- The three lists are written again from their definitions after 20261231030000, and the exchange queue searches with its
-- helpers, so this file needs that one and goes back before it.
--
-- To go back: docs/verification/console-waiting-work-rollback.sql.

-- The exchange desk's modes (console-exchange-views.js): pending, urgent (under review and due within a day or late), action.
create function naturecare_private.exchange_waits(p_mode text, p_status text, p_shipping boolean, p_due timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select case p_mode when 'pending' then p_status in ('review', 'info')
    when 'urgent' then p_status in ('review', 'info') and p_due < now() + interval '1 day'
    when 'action' then p_status in ('ready', 'failed', 'returning', 'completed') or (p_status = 'assigned' and p_shipping)
    when 'all' then true else false end
$$;

-- What a shipping order waits for: payment (prepaid, the transfer not confirmed yet and not followed by Sham Cash itself)
-- or due (at the company past its pickup or return days, the state the list already draws).
create function naturecare_private.shipping_waits(o public.orders)
returns text language sql stable set search_path = '' as $$
  select case when o.fulfillment_type is distinct from 'shipping' then null
    when o.payment_method = 'shamcash_prepaid' and o.payment_status <> 'paid' and not o.tsa_managed
      and o.shipping_stage in ('awaiting_confirmation', 'awaiting_handoff') and o.status not in ('cancelled', 'returned', 'delivered') then 'payment'
    when o.status = 'in_delivery' and o.shipping_handed_at is not null and naturecare_private.shipping_due(o.id) ->> 'state' is not null then 'due' end
$$;

-- What a telecom transfer waits for from the owner: review (still open, and the provider's answer did not match or an
-- hour passed) or credit (refunded to the customer, its cost not credited by the provider yet).
create function naturecare_private.telecom_waits(t naturecare_private.telecom_transfers)
returns text language sql stable set search_path = '' as $$
  select case when t.status = 'refunded' and not t.vendor_refunded then 'credit'
    when t.status = 'wait' and (t.created_at < now() - interval '1 hour'
      or exists (select from naturecare_private.telecom_dispatch d where d.id = t.id and d.issue = 'verification')) then 'review' end
$$;
revoke all on function naturecare_private.exchange_waits(text, text, boolean, timestamptz), naturecare_private.shipping_waits(public.orders),
  naturecare_private.telecom_waits(naturecare_private.telecom_transfers) from public, anon, authenticated;

-- A closed order waits for nothing, so the list sets it aside before asking the rule: closed ones are all the history.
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
     and (nullif(f->>'waiting', '') is null or (o.status not in ('delivered', 'cancelled', 'returned') and naturecare_private.shipping_waits(o) = f->>'waiting'))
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
      and (nullif(f->>'waiting', '') is null or (o.status not in ('delivered', 'cancelled', 'returned') and naturecare_private.shipping_waits(o) = f->>'waiting'))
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
      and (nullif(p_filters->>'waiting','') is null or (owner_mode and t.status in ('wait','refunded') and naturecare_private.telecom_waits(t)=p_filters->>'waiting'))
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
  if p_status is not null and p_status not in ('open','ready','review','approved','paid','needs_review','qualified','objections') then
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
      when 'objections' then (r->>'objections')::int > 0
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

-- The exchange desk's cases of one mode, with its own search and filters, paged on the server. The counts are the four
-- buttons above the list: every case, whatever is searched, as the desk counts them.
create function public.admin_exchange_queue(p_mode text default 'urgent', p_search text default '', p_offset integer default 0, p_limit integer default 50,
  p_status text default null, p_transport text default null, p_reason text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := left(btrim(coalesce(p_search, '')), 120); rx text := naturecare_private.search_text(q);
  ph text[] := naturecare_private.search_phones(q); num text := naturecare_private.search_digits(q); result jsonb;
begin
  if not public.console_can_access('orders', false) then raise sqlstate 'PT403' using message = 'لا صلاحية لقراءة الطلبات'; end if;
  if p_mode is null or p_mode not in ('all', 'pending', 'urgent', 'action') then raise sqlstate 'PT400' using message = 'حالة التبديل غير معروفة'; end if;
  if nullif(p_transport, '') not in ('shipping', 'delivery') then raise sqlstate 'PT400' using message = 'طريقة التنفيذ غير معروفة'; end if;
  with listed as (
    select x.id, row_number() over (order by case when p_mode = 'urgent' then x.due_at end, x.updated_at desc, x.id) rn
    from naturecare_private.exchanges x join public.orders o on o.id = x.order_id
    where naturecare_private.exchange_waits(p_mode, x.status, x.shipping, x.due_at)
      and x.status = coalesce(nullif(p_status, ''), x.status) and x.reason = coalesce(nullif(p_reason, ''), x.reason)
      and x.shipping = coalesce(nullif(p_transport, '') = 'shipping', x.shipping)
      -- The words the desk finds a case by (console-exchange-views.js, filtered), as exchange_view names them; the typed
      -- number, phone and name are read as in every other search (20261231030000).
      and (q = '' or o.order_no::text = num or o.customer_phone like any (ph) or (num ~ '^09[0-9]{8}$' and public.norm_phone(o.customer_phone) = num)
        or concat_ws(' ', 'EX-' || x.request_no, '#' || o.order_no, o.customer_name, o.customer_phone,
          (select m.name from public.marketer_memberships m where m.id = o.membership_id), (select coalesce(a.name, a.email) from public.admins a where a.auth_user_id = x.owner_id),
          (select p.name from public.products p where p.id = x.product_id), x.lot, x.carrier_name, x.tracking) ~* rx)
  )
  select jsonb_build_object('mode', p_mode, 'total', (select count(*) from listed),
    'counts', (select jsonb_build_object('all', count(*), 'pending', count(*) filter (where naturecare_private.exchange_waits('pending', status, shipping, due_at)),
      'urgent', count(*) filter (where naturecare_private.exchange_waits('urgent', status, shipping, due_at)),
      'action', count(*) filter (where naturecare_private.exchange_waits('action', status, shipping, due_at))) from naturecare_private.exchanges),
    'rows', coalesce((select jsonb_agg(naturecare_private.exchange_view(x, 'admin') order by g.rn) from (select * from listed order by rn
      offset greatest(0, coalesce(p_offset, 0)) limit least(100, greatest(1, coalesce(p_limit, 50)))) g
      join naturecare_private.exchanges x on x.id = g.id), '[]'::jsonb)) into result;
  return result;
end $$;

create function public.admin_waiting_work()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare items jsonb := '[]'::jsonb; r record;
begin
  if (naturecare_private.console_full_admin() or naturecare_private.console_scoped()) is not true then
    raise sqlstate 'PT403' using message = 'يلزم حساب إدارة'; end if;

  if public.console_can_access('orders', false) then
    select count(*) filter (where naturecare_private.exchange_waits('urgent', status, shipping, due_at)) urgent,
      count(*) filter (where naturecare_private.exchange_waits('urgent', status, shipping, due_at) and due_at < now()) late,
      min(due_at) filter (where status in ('review', 'info')) due,
      count(*) filter (where status in ('review', 'info')) pending, min(created_at) filter (where status in ('review', 'info')) pending_oldest,
      count(*) filter (where naturecare_private.exchange_waits('action', status, shipping, due_at)) act,
      min(updated_at) filter (where naturecare_private.exchange_waits('action', status, shipping, due_at)) act_oldest
      into r from naturecare_private.exchanges where status in ('review', 'info', 'ready', 'failed', 'returning', 'completed', 'assigned');
    if r.urgent > 0 then items := items || jsonb_build_object('id', 'exchanges_due', 'tone', case when r.late > 0 then 'red' else 'amber' end,
      'count', r.urgent, 'late', r.late, 'due', r.due, 'route', 'orders', 'filter', jsonb_build_object('page', 'exchanges', 'mode', 'urgent')); end if;
    if r.act > 0 then items := items || jsonb_build_object('id', 'exchanges_action', 'tone', 'amber', 'count', r.act, 'oldest', r.act_oldest,
      'route', 'orders', 'filter', jsonb_build_object('page', 'exchanges', 'mode', 'action')); end if;
    -- Every case under review, the urgent ones included, as the list it opens. Left out when all of them are urgent: the
    -- first line already says it.
    if r.pending > r.urgent then items := items || jsonb_build_object('id', 'exchanges_review', 'tone', 'blue', 'count', r.pending, 'oldest', r.pending_oldest,
      'route', 'orders', 'filter', jsonb_build_object('page', 'exchanges', 'mode', 'pending')); end if;
  end if;

  -- The Express monitor is for full administrators only (express_admin): the tasks it filters by, over its open queue.
  if naturecare_private.console_full_admin() then
    select count(*) filter (where risk or issue or missing or call) n, count(*) filter (where risk) risk, count(*) filter (where issue) issue,
      count(*) filter (where missing) missing, count(*) filter (where call) call, min(created) filter (where risk or issue or missing or call) oldest into r
      from (select created, x.approval in ('dispute', 'unknown') or x.phase = 'review' issue,
          coalesce(x.receipt in ('missing', 'different') and x.reviewed is null, false) missing, coalesce(x.readiness = 'call' and x.ready_seen is null, false) call,
          coalesce(x.phase in ('offered', 'accepted', 'moving') and (case x.phase when 'offered' then x.offered_until when 'accepted' then x.start_by else x.due end)
            <= now() + make_interval(mins => (x.policy ->> 'alert_minutes')::int), false) risk
        from naturecare_private.express_contract x where x.phase not in ('completed', 'cancelled', 'returned')
          or (x.receipt in ('missing', 'different') and x.reviewed is null)) e;
    if r.n > 0 then items := items || jsonb_build_object('id', 'express', 'tone', case when r.risk + r.issue > 0 then 'red' else 'amber' end, 'count', r.n,
      'oldest', r.oldest, 'parts', jsonb_build_object('risk', r.risk, 'issue', r.issue, 'receipt', r.missing, 'call', r.call),
      'route', 'coverage', 'filter', jsonb_build_object('page', 'express', 'task', 'waiting')); end if;
  end if;

  if naturecare_private.incentives_access(false) then
    for r in select e.state, count(*) n, min(e.ends_at) oldest, string_agg(e.name, '، ' order by e.ends_at, e.name) names,
        case when e.state = 'approved' and count(distinct e.currency) = 1 then sum(e.remaining) end amount, min(e.currency) currency
      from (select c.name, cy.ends_at, cy.currency, case when st.id is null then 'ready' else sj.j ->> 'status' end state, (sj.j ->> 'remaining')::numeric remaining
        from naturecare_private.captain_incentive_cycles cy join public.captains c on c.id = cy.captain_id
        left join naturecare_private.captain_incentive_statements st on st.cycle_id = cy.id
        left join lateral (select naturecare_private.incentive_statement_json(st.id) j where st.id is not null) sj on true
        where cy.ends_at <= now()) e where e.state in ('ready', 'review', 'approved') group by e.state
    loop
      items := items || jsonb_strip_nulls(jsonb_build_object('id', 'incentives_' || r.state, 'tone', case r.state when 'approved' then 'blue' else 'amber' end, 'count', r.n,
        'oldest', r.oldest, 'names', r.names, 'amount', r.amount, 'currency', case when r.amount is not null then r.currency end,
        'route', 'incentives', 'filter', jsonb_build_object('status', r.state)));
    end loop;
    -- Only cycles with an open objection are worked out in full; the board counts an objection when its order is in the cycle.
    select count(*) n, min(e.oldest) oldest, string_agg(e.name, '، ' order by e.oldest, e.name) names into r
      from (select c.name, w.oldest from naturecare_private.captain_incentive_cycles cy join public.captains c on c.id = cy.captain_id
        join (select cycle_id, min(created_at) oldest from naturecare_private.captain_incentive_objections where status = 'open' group by cycle_id) w on w.cycle_id = cy.id
        where cy.starts_at <= now() and naturecare_private.incentive_cycle_state(cy.id) in ('open', 'ready', 'review')
          and (cy.ends_at <= now() or not exists (select from naturecare_private.captain_incentive_cycles l where l.captain_id = cy.captain_id
            and l.starts_at <= now() and l.starts_at > cy.starts_at))
          and (naturecare_private.incentive_summary(cy.id, now()) ->> 'objections')::int > 0) e;
    if r.n > 0 then items := items || jsonb_build_object('id', 'incentives_objections', 'tone', 'amber', 'count', r.n, 'oldest', r.oldest, 'names', r.names,
      'route', 'incentives', 'filter', jsonb_build_object('status', 'objections')); end if;
  end if;

  if public.console_can_access('shipping', false) then
    select count(*) filter (where w = 'payment') pay, sum(total) filter (where w = 'payment') pay_amount, min(created_at) filter (where w = 'payment') pay_oldest,
      count(*) filter (where w = 'due') due, min(shipping_handed_at) filter (where w = 'due') due_oldest,
      count(*) filter (where w = 'due' and naturecare_private.shipping_due(id) ->> 'state' = 'return') late into r
      from (select o.id, o.total, o.created_at, o.shipping_handed_at, naturecare_private.shipping_waits(o) w from public.orders o
        where o.fulfillment_type = 'shipping' and o.status not in ('delivered', 'cancelled', 'returned')) s;
    if r.due > 0 then items := items || jsonb_build_object('id', 'shipping_due', 'tone', case when r.late > 0 then 'red' else 'amber' end, 'count', r.due, 'late', r.late,
      'oldest', r.due_oldest, 'route', 'shipping', 'filter', jsonb_build_object('tab', 'orders', 'waiting', 'due')); end if;
    if r.pay > 0 then items := items || jsonb_build_object('id', 'shipping_payments', 'tone', 'amber', 'count', r.pay, 'amount', r.pay_amount, 'oldest', r.pay_oldest,
      'route', 'shipping', 'filter', jsonb_build_object('tab', 'orders', 'waiting', 'payment')); end if;
    -- The two amounts the settlements tab offers to pay (admin_shipping_overview officer_fees and reimbursements).
    for r in select k, count(*) n, sum(amount) amount, min(at) oldest, string_agg(distinct name, '، ') names from (
        select 'shipping_fees' k, o.delivery_fee amount, o.delivered_at at, c.name from public.orders o join public.captains c on c.id = o.captain_id
          where o.fulfillment_type = 'shipping' and o.shipping_stage = 'delivered_by_carrier' and coalesce(o.delivery_fee, 0) > 0
            and o.officer_fee_paid_at is null and o.payment_method = 'shamcash_prepaid'
        union all select 'shipping_losses', o.return_loss_amount, o.status_at, c.name from public.orders o join public.captains c on c.id = o.captain_id
          where o.fulfillment_type = 'shipping' and o.return_loss_bearer = 'naturecare' and coalesce(o.return_loss_amount, 0) > 0 and o.return_reimbursed_at is null) m
      group by k order by k
    loop
      items := items || jsonb_build_object('id', r.k, 'tone', 'blue', 'count', r.n, 'amount', r.amount, 'oldest', r.oldest, 'names', r.names,
        'route', 'shipping', 'filter', jsonb_build_object('tab', 'settlements'));
    end loop;
  end if;

  -- Sham Cash deposits of the investors whose transfer nobody checked yet, the state the bell calls «يحتاج إجراء» too.
  if public.console_can_access('investments', false) then
    select count(*) n, sum(coalesce(declared_amount, amount)) amount, min(coalesce(submitted_at, created_at)) oldest into r
      from naturecare_private.invest_deposits where channel = 'shamcash' and status = 'pending_review';
    if r.n > 0 then items := items || jsonb_build_object('id', 'invest_deposits', 'tone', 'amber', 'count', r.n, 'amount', r.amount,
      'currency', naturecare_private.currency_label(), 'oldest', r.oldest, 'route', 'investments',
      'filter', jsonb_build_object('tab', 'deposits', 'channel', 'shamcash', 'status', 'pending_review')); end if;
  end if;

  -- The telecom panel is the owner's own, with the second step (telecom_panel); one line for each provider.
  if naturecare_private.telecom_owner() then
    for r in select p.id provider, p.name, t.w, count(*) n, min(t.created_at) oldest, sum(naturecare_private.telecom_book_cost(t.x)) amount
      from (select x, x.provider_id, x.created_at, naturecare_private.telecom_waits(x) w from naturecare_private.telecom_transfers x where x.status in ('wait', 'refunded')) t
      join naturecare_private.telecom_providers p on p.id = t.provider_id where t.w is not null group by p.id, p.name, t.w order by p.name, t.w desc
    loop
      items := items || jsonb_build_object('id', 'telecom_' || r.w, 'tone', case r.w when 'review' then 'red' else 'blue' end, 'count', r.n, 'amount', r.amount,
        'oldest', r.oldest, 'names', r.name, 'route', 'telecom', 'filter', jsonb_build_object('provider', r.provider, 'waiting', r.w));
    end loop;
  end if;

  -- Sham Cash is the owner's own, with the second step (owner_tsa).
  if public.owner_has_strong_session() then
    select count(*) n, sum(amount) amount, min(created_at) oldest into r from naturecare_private.tsa_intents where status = 'review';
    if r.n > 0 then items := items || jsonb_build_object('id', 'tsa_review', 'tone', 'amber', 'count', r.n, 'amount', r.amount, 'oldest', r.oldest,
      'route', 'tsa', 'filter', jsonb_build_object('status', 'review')); end if;
    select count(*) n, min(l.requested_at) oldest, string_agg(c.name, '، ' order by l.requested_at) names into r
      from naturecare_private.tsa_links l join public.captains c on c.id = l.captain and c.auth_user_id = l.actor where c.active;
    if r.n > 0 then items := items || jsonb_build_object('id', 'tsa_links', 'tone', 'blue', 'count', r.n, 'oldest', r.oldest, 'names', r.names,
      'route', 'tsa', 'filter', jsonb_build_object('section', 'links')); end if;
  end if;

  return jsonb_build_object('items', coalesce((select jsonb_agg(e order by array_position(array['red', 'amber', 'blue'], e ->> 'tone'), n)
    from jsonb_array_elements(items) with ordinality x(e, n)), '[]'::jsonb), 'at', now());
end $$;

revoke all on function public.admin_exchange_queue(text, text, integer, integer, text, text, text), public.admin_waiting_work() from public, anon;
grant execute on function public.admin_exchange_queue(text, text, integer, integer, text, text, text), public.admin_waiting_work() to authenticated;
-- admin_waiting_work checks each section itself, so it is not registered under one.
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_exchange_queue', 'orders', false);
