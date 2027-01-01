-- Sales 8.0. All credits, reversals and withdrawal reservations have already
-- changed *one* ledger. Team membership and today's commission rules never
-- determine past entitlements. No payment, posting or new accounting store.
begin;

create function naturecare_private.sales_statement_search_key(p_text text)
returns text language sql immutable strict set search_path = '' as $$
  select regexp_replace(
    translate(lower(p_text), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹إأآٱىة', '01234567890123456789اااايه'),
    '[[:space:]ـًٌٍَُِّْٰ#.,،/·_-]+', '', 'g')
$$;
revoke all on function naturecare_private.sales_statement_search_key(text) from public, anon, authenticated;

create function naturecare_private.sales_earnings_source(p_kind text,p_role text)
returns integer language sql immutable strict set search_path = '' as $$
  select case when p_kind in ('order_profit','order_return','exchange_profit') then
    case p_role when 'marketer' then 0 when 'supervisor_sale' then 0 when 'supervisor' then 1
      when 'manager' then 2 when 'deputy' then 3 end
  end
$$;
revoke all on function naturecare_private.sales_earnings_source(text,text) from public, anon, authenticated;

create function public.sales_manager_statement(p_filter jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  access_role text := naturecare_private.sales_workspace_role(me);
  today date := (now() at time zone 'Asia/Damascus')::date;
  day_to date;
  day_from date;
  from_at timestamptz;
  to_at timestamptz;
  page_size integer;
  page_offset integer;
  by_oldest boolean;
  pick_source integer;
  pick_team uuid;
  pick_kind text;
  pick_uid text;
  q text;
  num text;
  search_type text;
  answer jsonb;
begin
  if me is null or access_role is null or access_role not in ('general','manager','supervisor') then
    raise exception 'هذا الكشف خاص بالمشرفة ومديرة المبيعات' using errcode='42501';
  end if;
  if jsonb_typeof(p_filter) is distinct from 'object' or length(p_filter::text)>2048
    or p_filter - array['from','to','source','kind','teamId','limit','before','asOf','query','uid','asc'] <> '{}'::jsonb then
    raise exception 'راجعي خيارات كشف الحركات';
  end if;
  pick_uid := nullif(p_filter->>'uid','');
  pick_source := (p_filter->>'source')::integer;
  pick_team := (p_filter->>'teamId')::uuid;
  pick_kind := nullif(p_filter->>'kind','');
  page_size := least(200, greatest(1, coalesce((p_filter->>'limit')::integer,50)));
  page_offset := coalesce((p_filter->>'before')::integer,0);
  by_oldest := coalesce((p_filter->>'asc')::boolean,false);
  day_to := coalesce((p_filter->>'to')::date,today);
  day_from := coalesce((p_filter->>'from')::date,day_to - 29);
  if not isfinite(day_to) or not isfinite(day_from) or day_to < day_from or day_to > today or day_from < day_to - 365 then
    raise exception 'راجعي الفترة، واختاري حتى ٣٦٦ يوماً منتهية اليوم أو قبله';
  end if;
  from_at := day_from::timestamp at time zone 'Asia/Damascus';
  to_at := (day_to + 1)::timestamp at time zone 'Asia/Damascus';
  if pick_source not between 0 and 3 or length(p_filter->>'query')>120
      or pick_kind not in ('profit','return','hold','release','paid','bonus','deposit','deduct','adjust','payout')
      or page_offset<0 or (page_offset>0 and nullif(p_filter->>'asOf','') is null) then
    raise exception 'راجعي خيارات كشف الحركات';
  end if;
  q := nullif(naturecare_private.sales_statement_search_key(p_filter->>'query'),'');
  if q ~ '^(رقم)?(ال)?طلب(رقم)?[0-9]+$' then
    search_type := 'order';
  elsif q ~ '^(رقم)?(ال)?فريق(رقم)?[0-9]+$' then
    search_type := 'team';
  elsif q ~ '^(رقم)?[0-9]+$' then
    search_type := 'number';
  end if;
  if search_type is not null then num := substring(q from '[0-9]+$'); end if;

  with postings as materialized (
    select e.id, e.kind, e.role, e.amount, e.order_id, e.ref_id, e.reason, e.created_at,
      naturecare_private.sales_earnings_source(e.kind,e.role) as source
    from naturecare_private.ledger_entries e
    where e.user_id = me
  ), payments as materialized (
    select w.id, w.request_no, w.fee, w.amount, w.status, w.decided_at
    from naturecare_private.withdrawals w where w.user_id = me
  ), totals as (
    select coalesce(sum(p.amount),0) available,
      coalesce((select sum(w.amount) from payments w where w.status = 'pending'),0) held,
      jsonb_build_array(coalesce(sum(p.amount) filter(where p.source=0),0),coalesce(sum(p.amount) filter(where p.source=1),0),
        coalesce(sum(p.amount) filter(where p.source=2),0),coalesce(sum(p.amount) filter(where p.source=3),0)) sums,
      coalesce(sum(p.amount) filter(where p.created_at < from_at),0) opening,
      coalesce(sum(p.amount) filter(where p.created_at < to_at),0) closing,
      coalesce(sum(p.amount) filter(where p.created_at>=from_at and p.created_at<to_at and p.amount>0),0) plus,
      coalesce(-sum(p.amount) filter(where p.created_at>=from_at and p.created_at<to_at and p.amount<0),0) minus,
      count(*) posting_count, max(p.id) newest_id
    from postings p
  ), events as (
    select p.id, p.id::text uid, p.created_at at_time, p.amount delta, abs(p.amount) face,
      p.source, p.role, p.kind raw_kind, p.order_id, p.ref_id, p.reason, w.request_no, w.fee,
      case
        when p.kind in ('order_profit','exchange_profit') then 'profit'
        when p.kind='order_return' then 'return'
        when p.kind='withdrawal' then 'hold'
        when p.kind='withdrawal_release' then 'release'
        when p.kind in ('admin_reward','team_reward_in','challenge_share') then 'bonus'
        when p.kind in ('shamcash_deposit','courier_deposit') then 'deposit'
        when p.kind='admin_deduction' then 'deduct'
        else 'adjust'
      end kind
    from postings p
    left join payments w on p.kind in ('withdrawal','withdrawal_release') and w.id=p.ref_id
    union all
    -- A payment receipt is a real status change, with no second spendable-balance change.
    select w.request_no, 'W-'||w.request_no, w.decided_at, 0, w.amount, null, null, 'withdrawal_paid',
      null, w.id, 'صرف طلب القبض', w.request_no, w.fee, 'paid'
    from payments w where w.status='paid' and w.decided_at is not null
  ), held_events as (
    select at_time,case when kind='hold' then face else -face end change
    from events where kind in ('hold','release','paid')
  ), reserved as (
    select coalesce(sum(change) filter(where at_time<from_at),0) opening,
      coalesce(sum(change) filter(where at_time<to_at),0) closing,
      coalesce(sum(change) filter(where at_time>=from_at and at_time<to_at and change>0),0) plus,
      coalesce(-sum(change) filter(where at_time>=from_at and at_time<to_at and change<0),0) minus
    from held_events
  ), breakdown as (
    select jsonb_build_array(coalesce(sum(p.amount) filter(where p.source=0),0),coalesce(sum(p.amount) filter(where p.source=1),0),
      coalesce(sum(p.amount) filter(where p.source=2),0),coalesce(sum(p.amount) filter(where p.source=3),0)) sums
    from postings p where p.created_at>=from_at and p.created_at<to_at
  ), running as (
    select e.*,
      sum(e.delta) over(order by e.at_time,e.kind='paid',e.id rows unbounded preceding) balance_after
    from events e
  ), selected as materialized (
    select r.* from running r
    where (case when pick_uid is not null then r.uid=pick_uid else r.at_time>=from_at and r.at_time<to_at end)
      and (pick_source is null or r.source=pick_source)
      and (pick_kind is null or r.kind=pick_kind or (pick_kind='payout' and r.kind in ('hold','paid','release')))
  ), orders_in_view as (
    select distinct s.order_id from selected s where s.order_id is not null and s.source is not null
  ), snapshots as (
    -- Group by order first. A return is not an extra copy of every order line.
    select ids.order_id,
      min(s.supervisor_auth_id::text)::uuid supervisor_id,
      min(s.manager_auth_id::text) filter(where s.deputy_auth_id=me)::uuid manager_id,
      sum(i.qty*s.admin_price) filter(where s.manager_auth_id=me and s.manager_share>0) manager_base,
      sum(i.qty*s.admin_price) filter(where s.deputy_auth_id=me and s.deputy_share>0) deputy_base,
      sum(i.qty*s.manager_share) filter(where s.manager_auth_id=me) manager_credit,
      sum(i.qty*s.deputy_share) filter(where s.deputy_auth_id=me) deputy_credit
    from orders_in_view ids join public.order_items i on i.order_id=ids.order_id
    join public.order_price_snapshots s on s.item_id=i.id
    group by ids.order_id
  ), details as (
    select e.*, o.order_no, t.team_id, t.team_name team, t.team_no,
      sup.name supervisor, manager.name route_name,
      case when e.source=0 and o.seller_auth_id=me then o.customer_name end customer,
      case when e.raw_kind='order_profit' and e.source=2 and e.delta=s.manager_credit then s.manager_base
           when e.raw_kind='order_profit' and e.source=3 and e.delta=s.deputy_credit then s.deputy_base end as basis,
      coalesce(o.order_no::text,'W-'||e.request_no,e.ref_id::text,e.uid) reference
    from selected e
    left join public.orders o on o.id=e.order_id
    -- The money stays with the historical recipient. Never disclose an out-of-scope team's current details.
    left join naturecare_private.sales_workspace_teams(me,access_role) t on t.team_id=o.origin_team_id
    left join snapshots s on s.order_id=e.order_id
    left join naturecare_private.staff_accounts sup on t.team_id is not null and sup.user_id=s.supervisor_id
    left join naturecare_private.staff_accounts manager on t.team_id is not null and access_role<>'supervisor'
      and e.source=3 and manager.user_id=s.manager_id
  ), matches as materialized (
    select d.*
    from details d where (pick_team is null or pick_team=d.team_id)
      and (q is null or case search_type
        when 'team' then d.team_no::text=num
        when 'order' then d.order_no::text=num
        when 'number' then d.team_no::text=num or d.order_no::text=num or d.request_no::text=num
        else strpos(naturecare_private.sales_statement_search_key(
          concat_ws('|',d.team,d.supervisor,d.route_name,d.customer,d.reference,d.reason)),q)>0 end)
  ), summary as (
    select count(*) total, coalesce(sum(delta),0) net,
      md5(coalesce(string_agg(concat_ws(':',uid,team_id,team,supervisor,route_name,customer),',' order by at_time,id,uid),'')) fingerprint
    from matches
  ), page as (
    select m.* from matches m
    order by case when by_oldest then m.at_time end asc, m.at_time desc,
      case when by_oldest then (m.kind='paid') end asc,(m.kind='paid') desc,
      case when by_oldest then m.id end asc,m.id desc
    limit page_size offset page_offset
  ), original_credits as (
    select x.order_id,x.role, min(x.id) id
    from postings x join (select distinct order_id,role from page where kind='return') p
      on p.order_id=x.order_id and p.role=x.role
    where x.kind='order_profit' group by x.order_id,x.role
  ), original_holds as (
    select x.ref_id, min(x.id) id
    from postings x join (select distinct ref_id from page where kind in ('release','paid')) p on p.ref_id=x.ref_id
    where x.kind='withdrawal' group by x.ref_id
  ), data as (
    select jsonb_agg(jsonb_build_object(
      'uid',p.uid,'at',p.at_time,'kind',p.kind,'rawKind',p.raw_kind,'source',p.source,
      'delta',p.delta,'before',p.balance_after-p.delta,'after',p.balance_after,'face',p.face,
      'ref',p.reference,'order',p.order_no,'orderId',p.order_id,'teamId',p.team_id,'team',p.team,'teamNumber',p.team_no,
      'supervisor',p.supervisor,'route',p.route_name,'customer',p.customer,'reason',p.reason,
      'base',p.basis,'fee',p.fee,
      'original',case
        when p.kind='return' and orig.id<p.id then orig.id::text
        when p.kind in ('paid','release') then h.id::text end
    ) order by case when by_oldest then p.at_time end asc,p.at_time desc,
      case when by_oldest then (p.kind='paid') end asc,(p.kind='paid') desc,
      case when by_oldest then p.id end asc,p.id desc) rows
    from page p
    left join original_credits orig on orig.order_id=p.order_id and orig.role=p.role
    left join original_holds h on h.ref_id=p.ref_id
  )
  select jsonb_build_object('available',t.available,'held',t.held,'book',t.available+t.held,'sums',t.sums,
    'role',access_role,'filtered',pick_source is not null or pick_team is not null or pick_kind is not null or q is not null or pick_uid is not null,
    'period',jsonb_build_object('from',day_from,'to',day_to,'open',t.opening,'close',t.closing,'plus',t.plus,'minus',t.minus,
      'heldOpen',r.opening,'heldClose',r.closing,'heldIn',r.plus,'heldOut',r.minus,'sums',b.sums),
    'count',m.total,'delta',m.net,'rows',coalesce(d.rows,'[]'::jsonb),
    'asOf',md5(concat_ws('|',me,access_role,day_from,day_to,t.posting_count,t.newest_id,t.held,r.closing,r.minus,m.fingerprint)),
    'next',case when m.total-page_offset>page_size then (page_offset::bigint+page_size)::text end)
  into answer from totals t cross join summary m cross join data d cross join reserved r cross join breakdown b;
  if p_filter->>'asOf' is not null and p_filter->>'asOf' <> answer->>'asOf' then
    raise exception 'تغيّر الكشف. أعيدي فتحه للحصول على نسخة محدّثة.';
  end if;
  return answer;
end $$;
revoke all on function public.sales_manager_statement(jsonb) from public, anon, authenticated;
grant execute on function public.sales_manager_statement(jsonb) to authenticated;

-- Two complete, equally long Damascus windows including today. Historical profit
-- totals use the same signed ledger shares as the statement. Only the team list
-- and projections require a current assignment. No future amount is booked.
create function public.sales_manager_insights(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  access_role text := naturecare_private.sales_workspace_role(me);
  today date := (now() at time zone 'Asia/Damascus')::date;
  first_day date;
  prior_day date;
  starts timestamptz;
begin
  if me is null or access_role is null or access_role not in ('general','manager','supervisor') then
    raise exception 'هذا التحليل خاص بالمشرفة ومديرة المبيعات' using errcode='42501';
  end if;
  if p_days is null or p_days not in (7,14,30) then raise exception 'اختاري ٧ أو ١٤ أو ٣٠ يوماً'; end if;
  first_day := today + 1 - p_days;
  prior_day := first_day - p_days;
  starts := first_day::timestamp at time zone 'Asia/Damascus';
  return (
    with teams as materialized (
      select * from naturecare_private.sales_workspace_teams(me,access_role)
    ), posted as materialized (
      select e.order_id, e.created_at>=starts recent, e.amount,
        naturecare_private.sales_earnings_source(e.kind,e.role) source
      from naturecare_private.ledger_entries e
      where e.user_id=me and e.kind in ('order_profit','order_return','exchange_profit')
        and e.created_at >= prior_day::timestamp at time zone 'Asia/Damascus'
        and e.created_at < (today+1)::timestamp at time zone 'Asia/Damascus'
    ), sources as (
      select i,coalesce(sum(p.amount) filter(where p.recent),0) net,
        coalesce(sum(p.amount) filter(where not p.recent),0) previous
      from generate_series(0,3) i left join posted p on p.source=i group by i
    ), ranked as (
      select o.origin_team_id team_id, p.source,
        sum(p.amount) filter(where p.recent) net,
        count(distinct p.order_id) filter(where p.recent) orders,
        coalesce(sum(p.amount) filter(where not p.recent),0) previous
      from posted p join public.orders o on o.id=p.order_id
      where p.source in (2,3) and access_role<>'supervisor'
      group by o.origin_team_id,p.source having bool_or(p.recent)
    ), pending as materialized (
      select o.id,o.order_no,o.origin_team_id,o.status='delivered' awaiting_carrier
      from teams t join public.orders o on o.origin_team_id=t.team_id
      where o.order_source='marketer_app' and naturecare_private.order_awaits_credit(o)
        and not exists (select from naturecare_private.ledger_entries e where e.user_id=me
          and e.order_id=o.id and e.kind='order_profit')
    ), lines as materialized (
      select p.id,i.id item_id,i.qty-i.wallet_returned_qty kept,
        case when s.membership_id is not null then m.auth_user_id else s.seller_auth_id end seller,
        s.marketer_profit + coalesce(g.wheel_sale_unit,0) seller_unit,
        s.supervisor_auth_id supervisor,coalesce(s.supervisor_net_share,s.marketer_price-s.admin_price) supervisor_unit,
        s.manager_auth_id manager,s.manager_share manager_unit,
        s.deputy_auth_id deputy,s.deputy_share deputy_unit
      from pending p join public.order_items i on i.order_id=p.id
      join public.order_price_snapshots s on s.item_id=i.id
      left join naturecare_private.reward_order_lines g on g.item_id=i.id
      left join public.marketer_memberships m on m.id=s.membership_id
    ), exchanges as (
      select r.item_id,sum((r.terms->>'profit_delta')::numeric) seller,
        sum((r.terms->>'supervisor_delta')::numeric) supervisor,
        sum((r.terms->>'manager_delta')::numeric) manager,
        sum((r.terms->>'deputy_delta')::numeric) deputy
      from naturecare_private.exchange_receipts r join lines l on l.item_id=r.item_id
      group by r.item_id
    ), shares as (
      -- Set-wise equivalent of order_share_participants (20261216190000).
      -- Deduct the seller's express supplement ONCE per order, not per item.
      select l.id,v.source,sum(v.amount) gross
      from lines l left join exchanges e on e.item_id=l.item_id
      cross join lateral (values
        (0,l.seller,l.seller_unit*l.kept+coalesce(e.seller,0)),
        (1,l.supervisor,l.supervisor_unit*l.kept+coalesce(e.supervisor,0)),
        (2,l.manager,l.manager_unit*l.kept+coalesce(e.manager,0)),
        (3,l.deputy,l.deputy_unit*l.kept+coalesce(e.deputy,0))
      ) v(source,payee,amount)
      where v.payee=me and (v.source<2 or access_role<>'supervisor')
      group by l.id,v.source
    ), projected as (
      select s.id,s.source,round(case when s.source=0 and x.seller=me
          and (x.covered or (x.payer='profit' and x.applied))
        then greatest(0,s.gross-x.cover-case when x.payer='profit' and x.applied then x.extra else 0 end)
        else s.gross end,2) amount
      from shares s left join naturecare_private.express_contract x on x.id=s.id
    )
    select jsonb_build_object(
      'days',p_days,'from',first_day,'to',today,'previousFrom',prior_day,'previousTo',first_day-1,
      'available',naturecare_private.ledger_balance(me),
      'current',(select jsonb_agg(net order by i) from sources),
      'previous',(select jsonb_agg(previous order by i) from sources),
      'teams',coalesce((select jsonb_agg(jsonb_build_object(
        'teamId',t.team_id,'teamNumber',t.team_no,'team',t.team_name,'supervisor',a.name,'source',r.source,
        'net',r.net,'previous',r.previous,'orders',r.orders) order by r.net desc,t.team_no,r.source)
        from ranked r join teams t on t.team_id=r.team_id
        left join naturecare_private.staff_accounts a on a.user_id=t.supervisor_id),'[]'::jsonb),
      'pending',coalesce((select jsonb_agg(jsonb_build_object(
        'order',p.order_no,'orderId',p.id,'teamId',t.team_id,'team',t.team_name,
        'source',s.source,'amount',s.amount,'awaitingCarrier',p.awaiting_carrier) order by p.order_no desc,s.source)
        from projected s join pending p on p.id=s.id join teams t on t.team_id=p.origin_team_id
        where s.amount<>0),'[]'::jsonb)
    )
  );
end $$;
revoke all on function public.sales_manager_insights(integer) from public,anon,authenticated;
grant execute on function public.sales_manager_insights(integer) to authenticated;
notify pgrst, 'reload schema';
commit;
