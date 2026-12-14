-- Keep one notice id, read flag and cursor. Route only after checking current ownership.
alter table naturecare_private.marketer_notices add column chat_thread text;
alter table naturecare_private.leader_notices add column chat_thread text;

create or replace function naturecare_private.supervisor_notice_page(me uuid, before_at timestamptz, before_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',n.id,'created_at',n.created_at,'read_at',n.read_at,
    'title',case when n.sensitive then 'إشعار من الفريق' else n.title end,
    'body',case when n.sensitive then 'افتحي التفاصيل لعرض الإشعار.' else n.body end,
    'kind',case when n.sensitive then 'system' when o.id is not null then 'order'
      when n.kind in ('pickup','product') then n.kind
      when n.kind in ('club_reward','club_expiry','club_tier','points') then 'points' else 'system' end,
    'order_id',o.id,
    -- Only a current application on this same team may open a member from an old alert.
    'team_route',case
      when n.sensitive then 'decision'
      when n.kind='join_request' then 'requests'
      when n.kind='team_message' then 'chat'
      when n.kind in ('follow_up','escalation_reply') and n.order_id is not null then 'order'
      when n.kind in ('team_code_changed','team_request_decision','team_deputy','member_transferred',
        'application_decision','code_application','voucher_released','challenge_joined','challenge_settled',
        'challenge_failed','challenge_cancelled','escalation_reply') then 'decision' end,
    'team_id',n.team_id,'chat_thread',n.chat_thread,
    'team_order_id',case when not n.sensitive and n.kind in ('follow_up','escalation_reply') then n.order_id end,
    'chat_member',case when not n.sensitive and n.kind='team_message' then n.ref_id end,
    'applicant_id',case when n.kind='join_request' and not n.sensitive and exists(
      select 1 from public.marketer_memberships m where m.id=n.ref_id and m.team_id=n.team_id and m.status='pending'
    ) then n.ref_id end,
    'pickup_id',case when not n.sensitive and n.kind='pickup' then n.ref_id end,
    'product_id',case when not n.sensitive and n.kind='product' then n.ref_id end,
    'province_id',case when not n.sensitive and n.kind='product' then n.province_id end
  ) order by n.created_at desc,n.id desc),'[]'::jsonb)
  from (select * from naturecare_private.leader_notices l where l.user_id=me
    and naturecare_private.supervisor_notice_visible(l,me)
    and (before_at is null or (l.created_at,l.id)<(before_at,before_id))
    order by l.created_at desc,l.id desc limit 100) n
    left join public.orders o on not n.sensitive and n.kind='order' and o.id=n.order_id
      and naturecare_private.supervisor_owns_sale(o,me)
$$;

create function public.supervisor_decision(p_notice uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.supervisor_storefront_user(); result jsonb;
begin
  select jsonb_build_object('title',n.title,'body',n.body,'at',n.created_at,'kind',n.kind,'team',n.team_id,
    'member',m.id,'status',r.status,'decided',r.decided_at,'name',r.name)
  into result from naturecare_private.leader_notices n
  left join naturecare_private.team_requests r on n.kind='team_request_decision' and r.id=n.ref_id and r.supervisor_auth_id=me
  left join naturecare_private.team_deputy_terms d on n.kind='team_deputy' and d.id=n.ref_id and d.team_id=n.team_id
  left join public.marketer_memberships m on m.team_id=n.team_id and m.status in ('approved','suspended')
    and m.id=case when n.kind='member_transferred' then n.ref_id else d.member_id end
  where n.id=p_notice and naturecare_private.supervisor_notice_visible(n,me);
  if result is null then raise exception 'لم يعد القرار متاحاً'; end if;
  return result;
end $$;

create function public.supervisor_order_detail(p_team uuid,p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); result jsonb;
begin
  select jsonb_build_object('id',o.id,'order_no',o.order_no,'status',o.status,'marketer',m.name,
    'created_at',o.created_at,'delivered_at',o.delivered_at,'items_total',o.items_total,'total',o.total,
    'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'qty',i.qty,'returned',i.wallet_returned_qty)
      order by p.name,i.id),'[]'::jsonb) from public.order_items i join public.products p on p.id=i.product_id where i.order_id=o.id))
  into result from public.orders o left join public.marketer_memberships m on m.id=o.membership_id
  where o.id=p_order and o.origin_team_id=t.id and o.seller_role='marketer';
  if result is null then raise exception 'الطلب غير متاح لهذا الفريق'; end if;
  return result;
end $$;

-- Use the same non-cancelled order cohort as supervisor_members, with one instant
-- for both half-open windows. Values are item totals, never ledger credits.
create function public.supervisor_member_performance(p_team uuid,p_member uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); cutoff timestamptz := statement_timestamp();
  span interval := make_interval(days=>p_days); result jsonb;
begin
  if p_days is null or p_days not in (7,30,90) or not exists(select from public.marketer_memberships m
    where m.id=p_member and m.team_id=t.id and m.status in ('approved','suspended')) then
    raise exception 'التقرير غير متاح لهذه العضوية'; end if;
  with cohort as (
    select o.id,o.status,o.items_total,o.created_at>=cutoff-span current_period from public.orders o
    where o.origin_team_id=t.id and o.membership_id=p_member and o.seller_role='marketer'
      and o.status<>'cancelled' and o.created_at>=cutoff-span-span and o.created_at<cutoff
  ), best as (
    select p.id,p.name,sum(i.qty-i.wallet_returned_qty) qty from cohort c
    join public.order_items i on c.id=i.order_id join public.products p on p.id=i.product_id
    where c.current_period and c.status='delivered' group by p.id,p.name
    having sum(i.qty-i.wallet_returned_qty)>0 order by qty desc,p.name,p.id limit 3
  )
  select jsonb_build_object('end_at',cutoff,'since',cutoff-span,'previous_since',cutoff-span-span,
    'count',count(*) filter(where current_period),'previous_count',count(*) filter(where not current_period),
    'delivered',count(*) filter(where current_period and status='delivered'),
    'previous_delivered',count(*) filter(where not current_period and status='delivered'),
    'value',coalesce(sum(items_total) filter(where current_period),0),
    'previous_value',coalesce(sum(items_total) filter(where not current_period),0),
    'best',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'qty',qty) order by qty desc,name,id),'[]'::jsonb) from best))
  into result from cohort;
  -- Six calendar months in Damascus, including this partial month. No private goals.
  result := result || jsonb_build_object('months',(
    select jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'value',s.value,'count',s.n) order by m)
    from generate_series(date_trunc('month',cutoff at time zone 'Asia/Damascus')-interval '5 months',
      date_trunc('month',cutoff at time zone 'Asia/Damascus'),interval '1 month') months(m)
    cross join lateral (
      select coalesce(sum(o.items_total),0) as value,count(*) as n from public.orders o
      where o.origin_team_id=t.id and o.membership_id=p_member and o.seller_role='marketer' and o.status<>'cancelled'
        and o.created_at >= (m at time zone 'Asia/Damascus')
        and o.created_at < least(cutoff,(m+interval '1 month') at time zone 'Asia/Damascus')
    ) s
  ),'challenge',(
    select jsonb_build_object('title',c.title,'metric',c.metric,'target',c.target,
      'contribution',a.contribution,'total',a.total)
    from naturecare_private.team_challenges c
    cross join lateral (select sum(cp.contribution) total,
      sum(cp.contribution) filter(where cp.member_id=p_member) contribution from naturecare_private.challenge_people(c) cp) a
    where c.sponsor_id=public.current_business_auth_id() and c.team_id=t.id and c.state in ('open','reached')
      and a.contribution is not null
  ));
  return result;
end $$;

revoke all on function public.supervisor_order_detail(uuid,uuid),public.supervisor_decision(uuid),
  public.supervisor_member_performance(uuid,uuid,integer) from public,anon;
grant execute on function public.supervisor_order_detail(uuid,uuid),public.supervisor_decision(uuid),
  public.supervisor_member_performance(uuid,uuid,integer) to authenticated;

-- No text or participant name in a notification. A previous conversation cannot
-- be continued after a transfer, account relink or change of supervisor.
create table naturecare_private.team_messages (
  id uuid primary key default gen_random_uuid(),
  thread text not null,
  sender uuid not null references auth.users(id) on delete cascade,
  client_key uuid not null,
  body text not null check(length(body) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  unique(sender,client_key)
);
alter table naturecare_private.team_messages enable row level security;
revoke all on naturecare_private.team_messages from public,anon,authenticated;
create index team_message_page on naturecare_private.team_messages(thread,created_at desc,id desc);

create function public.team_conversation(p_team uuid default null,p_member uuid default null,p_thread text default null,
  p_before uuid default null,p_seen uuid[] default null,p_body text default null,p_key uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); mine uuid := naturecare_private.member_id();
  member uuid := coalesce(mine,p_member); peer text; room text; team uuid; leader uuid;
  sent naturecare_private.team_messages; cursor_at timestamptz; rows jsonb;
  msg text := btrim(p_body,E' \r\n\t');
begin
  if me is null or member is null or (mine is not null and (p_member is not null or p_team is not null)) then
    raise exception 'المحادثة غير متاحة'; end if;
  select t.id,t.supervisor_auth_id,case when mine is null then m.name else a.name end,
    md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id))
  into team,leader,peer,room from public.marketer_memberships m
    join public.sales_teams t on t.id=m.team_id and t.active
    join public.marketers mk on mk.id=m.marketer_id and mk.active
    join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id and a.role='supervisor'
    join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
  where m.id=member and m.status='approved' and m.auth_user_id is not null
    and ((mine is null and t.supervisor_auth_id=me and t.id=p_team) or (mine=m.id and m.auth_user_id=me))
  for share of t,m,mp,mk,a;
  if room is null or not naturecare_private.supervisor_storefront_enabled(leader)
    or (p_thread is not null and p_thread<>room) then raise exception 'المحادثة غير متاحة'; end if;
  if p_body is not null then
    if p_thread is null or p_key is null or length(msg) not between 1 and 1000 or msg !~ '[^[:space:]]'
      or p_before is not null then raise exception 'راجعي الرسالة ثم أعيدي المحاولة'; end if;
    perform pg_advisory_xact_lock(61520,hashtext(me::text));
    select * into sent from naturecare_private.team_messages where sender=me and client_key=p_key;
    if found then
      if sent.thread<>room or sent.body<>msg then raise exception 'مفتاح إرسال مستخدم'; end if;
    else
      if (select count(*) from naturecare_private.team_messages where thread=room and sender=me
        and created_at>clock_timestamp()-interval '1 minute')>=20 then raise exception 'تمهّلي دقيقة قبل إرسال المزيد'; end if;
      insert into naturecare_private.team_messages(thread,sender,client_key,body) values(room,me,p_key,msg) returning * into sent;
      if mine is null then
        insert into naturecare_private.marketer_notices(id,member_id,kind,title,body,chat_thread)
          values(sent.id,member,'system','رسالة من مشرفة الفريق','افتحي المحادثة لقراءة الرسالة.',room);
      else
        insert into naturecare_private.leader_notices(id,user_id,kind,title,body,team_id,ref_id,chat_thread)
          values(sent.id,leader,'team_message','رسالة من مسوّقة في فريقكِ','افتحي المحادثة لقراءة الرسالة.',team,member,room);
      end if;
    end if;
  end if;
  -- A notification read is separate from the recipient actually seeing a message.
  if cardinality(p_seen)>0 and cardinality(p_seen)<=50 then
    update naturecare_private.team_messages set read_at=clock_timestamp()
      where thread=room and sender<>me and id=any(p_seen) and read_at is null;
    if mine is null then
      update naturecare_private.leader_notices set read_at=clock_timestamp()
        where user_id=me and chat_thread=room and id=any(p_seen) and read_at is null;
    else
      update naturecare_private.marketer_notices set read_at=clock_timestamp()
        where member_id=mine and chat_thread=room and id=any(p_seen) and read_at is null;
    end if;
  end if;
  if p_before is not null then
    select created_at into cursor_at from naturecare_private.team_messages where id=p_before and thread=room;
    if not found then raise exception 'حدّثي المحادثة'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'mine',x.sender=me,'at',x.created_at,
    'read',x.read_at is not null,'body',x.body) order by x.created_at desc,x.id desc),'[]'::jsonb)
  into rows from (select * from naturecare_private.team_messages where thread=room
    and (p_before is null or (created_at,id)<(cursor_at,p_before)) order by created_at desc,id desc limit 50) x;
  return jsonb_build_object('thread',room,'name',peer,'messages',rows);
end $$;
revoke all on function public.team_conversation(uuid,uuid,text,uuid,uuid[],text,uuid) from public,anon;
grant execute on function public.team_conversation(uuid,uuid,text,uuid,uuid[],text,uuid) to authenticated;

-- Only this supervisor's payments. Summarize the full selection; expand receipts for one page only.
create function public.supervisor_reward_history(p_team uuid,p_query text default '',p_filter text default 'all',
  p_days int default 0,p_before timestamptz default null,p_id uuid default null,p_kind text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team);
  me uuid := public.current_business_auth_id(); q text := lower(btrim(coalesce(p_query,'')));
  since_at timestamptz; result jsonb;
begin
  if p_days is null or p_days not in (0,7,30,90) or length(q)>100 then raise exception 'راجعي فترة البحث والاسم'; end if;
  since_at := case when p_days=0 then '-infinity'::timestamptz else statement_timestamp()-make_interval(days=>p_days) end;
  with items as (
    select r.id,'cash' kind,r.created_at,r.amount,'paid' state,0 remaining,0 recovered
    from naturecare_private.team_reward_receipts r
    where r.supervisor_auth_id=me and r.team_id=t.id and r.created_at>=since_at and strpos(lower(r.member_name),q)>0
    union all
    select v.id,'voucher',v.created_at,v.amount,naturecare_private.supervisor_voucher_state(v),v.remaining,
      coalesce(v.released_amount,0)+coalesce((select sum(e.amount) from naturecare_private.supervisor_voucher_events e
        where e.voucher_id=v.id and e.kind='returned_after_end'),0)
    from naturecare_private.supervisor_vouchers v
    where v.supervisor_auth_id=me and v.team_id=t.id and v.created_at>=since_at and strpos(lower(v.member_name),q)>0
  ), matches as (
    select * from items where p_filter='all' or kind=p_filter or state=p_filter or (p_filter='returned' and recovered>0)
  ), page as (
    select * from matches where p_before is null or (created_at,id,kind)<(p_before,p_id,p_kind)
    order by created_at desc,id desc,kind desc limit 25
  )
  select jsonb_build_object('count',count(*),'cash',coalesce(sum(amount) filter(where kind='cash'),0),
    'vouchers',count(*) filter(where kind='voucher'),'value',coalesce(sum(amount) filter(where kind='voucher'),0),
    'active',coalesce(sum(remaining) filter(where state='active'),0),'recovered',coalesce(sum(recovered),0),
    'used',coalesce(sum(amount-remaining-recovered) filter(where kind='voucher'),0),
    'awaiting',coalesce(sum(remaining) filter(where state='expired'),0),
    'highest',max(amount) filter(where kind='voucher'),'latest',max(created_at) filter(where kind='voucher'),
    'rows',coalesce((select jsonb_agg(jsonb_build_object('kind',p.kind) || case when p.kind='cash' then
      naturecare_private.team_reward_json(r) else naturecare_private.supervisor_voucher_receipt_json(v) end
      order by p.created_at desc,p.id desc,p.kind desc) from page p
      left join naturecare_private.team_reward_receipts r on p.kind='cash' and r.id=p.id
      left join naturecare_private.supervisor_vouchers v on p.kind='voucher' and v.id=p.id),'[]'::jsonb))
  into result from matches;
  return result;
end $$;
revoke all on function public.supervisor_reward_history(uuid,text,text,int,timestamptz,uuid,text) from public,anon;
grant execute on function public.supervisor_reward_history(uuid,text,text,int,timestamptz,uuid,text) to authenticated;
