-- Captain audit: a period explains its movements, never today's order values plus their corrections again.
-- Product-reward delivery is paid by NatureCare by reducing custody, without a cash receipt from the recipient.
begin;
set local lock_timeout = '5s';

create function public.captain_reward_delivery_fees(p_captain uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  -- SECURITY DEFINER changes current_user, so trust the caller's SQL role, never the function owner.
  -- PostgREST authenticated/anon sessions retain their role here, even when their JWT has no subject.
  select case when public.is_admin() or public.my_captain_id() = p_captain
    or current_setting('role',true) = 'service_role'
    or (session_user in ('postgres','supabase_admin') and current_setting('role',true) = 'none') then
    (select coalesce(sum(p.amount), 0) from naturecare_private.reward_delivery_payments p where p.captain_id = p_captain)
  else 0 end
$$;
revoke all on function public.captain_reward_delivery_fees(uuid) from public, anon;
grant execute on function public.captain_reward_delivery_fees(uuid) to authenticated,service_role;

do $$
declare original text := pg_get_viewdef('public.captain_balances'::regclass, true); modified text;
begin
  modified := replace(original, ' AS balance', ' - public.captain_reward_delivery_fees(id) AS balance');
  modified := replace(modified, ' AS fees_total', ' + public.captain_reward_delivery_fees(id) AS fees_total');
  if modified = original or strpos(modified, 'captain_reward_delivery_fees(id) AS balance') = 0 then
    raise exception 'captain_balances: expected balance/fees projections missing';
  end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || modified;
end $$;

alter function naturecare_private.rebuild_custody() rename to rebuild_custody_before_reward_delivery;
create function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.rebuild_custody_before_reward_delivery();
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, note, source, reward_claim_id)
    select p.captain_id, p.created_at, 'reward_delivery_fee', -p.amount, p.currency,
      'أجرة توصيل الجائزة', 'backfill', p.claim_id
    from naturecare_private.reward_delivery_payments p where p.amount <> 0;
  return (select count(*)::integer from naturecare_private.custody_entries);
end $$;
revoke all on function naturecare_private.rebuild_custody(), naturecare_private.rebuild_custody_before_reward_delivery()
  from public, anon, authenticated;

alter function public.captain_account_overview(date,date) rename to captain_account_overview_before_audit;
alter function public.captain_account_overview_before_audit(date,date) set schema naturecare_private;
revoke all on function naturecare_private.captain_account_overview_before_audit(date,date) from public, anon, authenticated;
create function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb := naturecare_private.captain_account_overview_before_audit(p_from,p_to);
  me uuid := public.my_captain_id(); t1 timestamptz; t2 timestamptz; fees numeric; summary jsonb;
begin
  t1 := naturecare_private.day_start((result->>'from')::date);
  t2 := naturecare_private.day_start((result->>'to')::date + 1);
  select coalesce(sum(p.amount),0) into fees from naturecare_private.reward_delivery_payments p
    where p.captain_id = me and p.created_at >= t1 and p.created_at < t2;
  with e as (select * from naturecare_private.custody_entries where captain_id = me and at >= t1 and at < t2)
  select jsonb_build_object(
    'orders', (result->'orders') || jsonb_build_object('collected', coalesce((select sum(amount) from e where kind='collection'),0), 'count', (select count(distinct order_id) from e where kind='collection')),
    'pickups', (result->'pickups') || jsonb_build_object('deducted', coalesce((select -sum(amount) from e where kind='pickup_payout'),0), 'count', (select count(*) from e where kind='pickup_payout')),
    'reward_delivery_fees', fees,
    'wages', (result->'wages') || jsonb_build_object('delivery', coalesce((result->'wages'->>'delivery')::numeric,0)+fees)
  ) into summary;
  return result || summary;
end $$;
revoke all on function public.captain_account_overview(date,date) from public, anon;
grant execute on function public.captain_account_overview(date,date) to authenticated;

alter function naturecare_private.round_summary(uuid,timestamptz,timestamptz) rename to round_summary_before_reward_delivery;
create function naturecare_private.round_summary(p_captain uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_set(result, '{money,reward_delivery_fees}', to_jsonb(coalesce((
    select -sum(e.amount) from naturecare_private.custody_entries e where e.captain_id = p_captain
      and e.kind='reward_delivery_fee' and e.at >= p_from and e.at < p_to),0)))
  from (select naturecare_private.round_summary_before_reward_delivery(p_captain,p_from,p_to) result) x
$$;
revoke all on function naturecare_private.round_summary(uuid,timestamptz,timestamptz),
 naturecare_private.round_summary_before_reward_delivery(uuid,timestamptz,timestamptz) from public, anon, authenticated;

alter function naturecare_private.custody_row_json(bigint,timestamptz,text,numeric,text,uuid,uuid,uuid,text,text,numeric)
  rename to custody_row_json_before_reward_delivery;
create function naturecare_private.custody_row_json(p_seq bigint,p_at timestamptz,p_kind text,p_amount numeric,p_currency text,
  p_order uuid,p_payment uuid,p_withdrawal uuid,p_note text,p_source text,p_after numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.custody_row_json_before_reward_delivery(p_seq,p_at,p_kind,p_amount,p_currency,p_order,p_payment,
    p_withdrawal,p_note,p_source,p_after) || case when p_kind='reward_delivery_fee' then coalesce((
      select jsonb_build_object('reward_claim_id',f.claim_id,'reward_no',f.request_no,'party',f.recipient_name)
      from naturecare_private.custody_entries e join naturecare_private.marketer_reward_fulfilment f on f.claim_id=e.reward_claim_id
      where e.seq=p_seq),'{}'::jsonb) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('payment_request_id',r.id,'payment_request_no',r.request_no,'payment_type',r.kind,
      'payment_method',r.method,'title',case when r.kind='expense' then 'مصاريف عمل معتمدة' else naturecare_private.custody_title(p_kind) end)
      from naturecare_private.captain_payment_requests r where r.payment_id=p_payment and p_kind='admin_payment'),'{}'::jsonb)
$$;
revoke all on function naturecare_private.custody_row_json(bigint,timestamptz,text,numeric,text,uuid,uuid,uuid,text,text,numeric),
 naturecare_private.custody_row_json_before_reward_delivery(bigint,timestamptz,text,numeric,text,uuid,uuid,uuid,text,text,numeric)
 from public,anon,authenticated;

alter function public.captain_custody_entry(bigint) rename to captain_custody_entry_before_audit;
alter function public.captain_custody_entry_before_audit(bigint) set schema naturecare_private;
revoke all on function naturecare_private.captain_custody_entry_before_audit(bigint) from public,anon,authenticated;
create function public.captain_custody_entry(p_seq bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb := naturecare_private.captain_custody_entry_before_audit(p_seq);
begin
 if result->>'payment_type'='expense' then
   result := result || jsonb_build_object('why','انخفضت عهدتك بعد اعتماد مصروف العمل رقم #' || (result->>'payment_request_no') || '، دون تسليم نقدي للإدارة.');
 elsif result->>'kind'='reward_delivery_fee' then
   result := result || jsonb_build_object('why','خُصمت أجرة توصيل الجائزة رقم #' || (result->>'reward_no') || ' من المستحق للشركة بعد التسليم؛ لا تحصيل من المستلمة.');
 end if;
 return result;
end $$;
revoke all on function public.captain_custody_entry(bigint) from public,anon;
grant execute on function public.captain_custody_entry(bigint) to authenticated;

-- Keep the established statement and its permissions, adding the company's reward wages before it totals/persists rows.
do $$
declare original text := pg_get_functiondef('public.captain_issue_statement(date,date,text)'::regprocedure); modified text;
begin
  modified := replace(original,
    'select coalesce(sum((x->>''amount'')::numeric), 0) into tin from jsonb_array_elements(lines) x;',
    'lines := lines || coalesce((select jsonb_agg(jsonb_build_object(''at'',p.created_at,''kind'',''reward_delivery_fee'',
      ''title'',''أجرة توصيل جائزة'',''amount'',p.amount,''reward_claim_id'',p.claim_id,''reward_no'',f.request_no,''party'',f.recipient_name))
      from naturecare_private.reward_delivery_payments p join naturecare_private.marketer_reward_fulfilment f on f.claim_id=p.claim_id where p.captain_id=me and p.created_at>=t1 and p.created_at<t2),''[]''::jsonb);
    select coalesce(jsonb_agg(x order by x->>''at''),''[]''::jsonb) into lines from jsonb_array_elements(lines) x;
    select coalesce(sum((x->>''amount'')::numeric), 0) into tin from jsonb_array_elements(lines) x;');
  if modified = original then raise exception 'captain_issue_statement: wage total anchor missing'; end if;
  execute modified;
end $$;

-- The older account screen and web client still call captain_statement. Give them the same wage sources.
alter function public.captain_statement(uuid) rename to captain_statement_before_reward_delivery;
alter function public.captain_statement_before_reward_delivery(uuid) set schema naturecare_private;
revoke all on function naturecare_private.captain_statement_before_reward_delivery(uuid) from public,anon,authenticated;
create function public.captain_statement(p_captain uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := naturecare_private.captain_statement_before_reward_delivery(p_captain);
begin
  return result || jsonb_build_object('wage_rows',coalesce((select jsonb_agg(x order by x->>'delivered_at',x->>'id') from (
    select jsonb_build_object('id',o.id,'kind','delivery_fee','order_no',o.order_no,'customer_name',o.customer_name,
      'delivery_fee',o.delivery_fee,'delivered_at',o.delivered_at) x
    from public.orders o where o.captain_id=p_captain and o.status='delivered' and o.fulfillment_type='delivery'
      and o.order_source<>'personal_wallet' and coalesce(o.delivery_fee,0)<>0
    union all
    select jsonb_build_object('id',p.id,'order_id',o.id,'kind','wallet_delivery_fee','order_no',o.order_no,
      'customer_name',o.customer_name,'delivery_fee',p.amount,'delivered_at',p.created_at)
    from public.captain_payments p join public.orders o on o.id=p.wallet_order_id
    where p.captain_id=p_captain and p.kind='wallet_fee'
    union all
    select jsonb_build_object('id',p.claim_id,'kind','reward_delivery_fee','reward_no',f.request_no,
      'customer_name',f.recipient_name,'delivery_fee',p.amount,'delivered_at',p.created_at)
    from naturecare_private.reward_delivery_payments p join naturecare_private.marketer_reward_fulfilment f on f.claim_id=p.claim_id
    where p.captain_id=p_captain
  ) rows),'[]'::jsonb));
end $$;
revoke all on function public.captain_statement(uuid) from public,anon;
grant execute on function public.captain_statement(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
