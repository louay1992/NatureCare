-- Sales 8.0. Assignments inherit the exact tenure of the team's leadership.
-- The owner of a plan and its assignee may follow it. A replacement never inherits old notes.
begin;
set local lock_timeout = '5s';

create table naturecare_private.sales_support_plans (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  period_id uuid not null,
  author uuid not null references auth.users(id) on delete cascade,
  assignee uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  kind text not null check(kind in ('seed','sellers','pieces','personal','active','delivery','own','contest','late','repeat')),
  products uuid[] not null,
  late_ids uuid[] not null,
  days int not null check(days between 1 and 90),
  base int not null check(base>=0),
  goal int not null check(goal>=greatest(1,base)),
  action text not null check(length(action) between 3 and 600),
  minutes int not null check(minutes in (0,30,60,180)),
  created_at timestamptz not null default now(),
  state text not null default 'open' check(state in ('open','started','done')),
  note text,
  unique(author,request_id)
);
create unique index sales_support_topic on naturecare_private.sales_support_plans
  (team_id,period_id,kind,products) where state <> 'done';
create index sales_support_assignee on naturecare_private.sales_support_plans (assignee,created_at);
create table naturecare_private.sales_support_events (
  plan_id uuid not null references naturecare_private.sales_support_plans(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  state text not null check(state in ('started','done')),
  note text check(length(note)<=600),
  at timestamptz not null default now(),
  primary key(actor,request_id),
  unique(plan_id,state)
);
alter table naturecare_private.sales_support_plans enable row level security;
alter table naturecare_private.sales_support_events enable row level security;
revoke all on naturecare_private.sales_support_plans,naturecare_private.sales_support_events
  from public,anon,authenticated,service_role;

-- Current role checks apply to reads, mutations and retries. Team assignment changes rotate period_id.
create function naturecare_private.sales_support_visible(p_me uuid,p_id uuid default null)
returns setof naturecare_private.sales_support_plans language sql stable security definer set search_path='' as $$
  with actor as materialized (select naturecare_private.sales_workspace_role(p_me) as role),
  peers as materialized (select * from naturecare_private.sales_chat_peers(p_me))
  select p.* from actor a cross join lateral naturecare_private.sales_workspace_teams(p_me,a.role) t
  join naturecare_private.sales_support_plans p on p.team_id=t.team_id
  left join naturecare_private.sales_chat_periods e on e.team_id=t.team_id
  where (p_id is null or p.id=p_id) and p_me in (p.author,p.assignee)
    and p.period_id=coalesce(e.period_id,p.team_id)
    and (p.author<>p_me or a.role in ('manager','general'))
    and (p.author=p.assignee or exists (
      select 1 from peers c where c.team_id=p.team_id and c.epoch=p.period_id
        and c.peer=case when p.author=p_me then p.assignee else p.author end))
$$;

-- A SKU is the catalogue product ID. Count retained units, not basket quantities before returns.
create function naturecare_private.sales_support_value(
  p_team uuid,p_kind text,p_products uuid[],p_start timestamptz,p_end timestamptz,p_late uuid[]
) returns int language plpgsql stable set search_path='' as $$
declare n int;
begin
  if p_end<=p_start then return 0; end if;
  if p_kind='seed' then
    -- Only the first approved newcomer qualifies for step two, not a different seller.
    select case when exists(select 1 from public.orders o where o.origin_team_id=p_team
      and o.seller_role='marketer' and o.membership_id=m.id and o.status='delivered'
      and o.delivered_at>=m.decided_at and o.delivered_at<p_end) then 2 else 1 end into n
    from public.marketer_memberships m where m.team_id=p_team and m.status='approved'
      and m.decided_at>=p_start and m.decided_at<p_end order by m.decided_at,m.id limit 1;
  elsif p_kind='contest' then
    select count(distinct r.member_id) into n from naturecare_private.team_challenges c
    cross join lateral naturecare_private.challenge_counted(c) r
    where c.team_id=p_team and c.state not in ('draft','cancelled') and c.ends_at>p_start
      and c.starts_at<p_end and r.delivered_at>=p_start and r.delivered_at<p_end;
  else
    with delivered as (
      select o.id,o.membership_id from public.orders o join public.sales_teams t on t.id=o.origin_team_id
      where o.origin_team_id=p_team and o.status='delivered' and o.delivered_at>=p_start and o.delivered_at<p_end
        and case when p_kind in ('own','personal') then o.seller_role='supervisor'
          and o.seller_auth_id=t.supervisor_auth_id and o.membership_id is null else o.seller_role='marketer' end
        and (p_kind<>'late' or o.id=any(p_late))
    ), totals as (
      select d.membership_id,count(distinct d.id) as deliveries,sum(i.qty-i.wallet_returned_qty) as units
      from delivered d left join public.order_items i on cardinality(p_products)>0 and i.order_id=d.id
        and i.product_id=any(p_products) and i.qty>i.wallet_returned_qty
      where cardinality(p_products)=0 or i.id is not null group by d.membership_id
    )
    select case when p_kind in ('pieces','personal') then sum(units)
      when p_kind in ('sellers','active') then count(membership_id)
      when p_kind='repeat' then count(membership_id) filter(where deliveries>=2)
      else sum(deliveries) end into n from totals;
  end if;
  return coalesce(n,0);
end $$;

create function naturecare_private.sales_support_context(p_team uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.current_business_auth_id(); access_role text:=naturecare_private.sales_workspace_role(me);
  epoch uuid; people jsonb;
begin
  if access_role in ('manager','general') then
    select coalesce(e.period_id,t.team_id) into epoch
      from naturecare_private.sales_workspace_teams(me,access_role) t
      left join naturecare_private.sales_chat_periods e on e.team_id=t.team_id where t.team_id=p_team;
  end if;
  if epoch is null then raise exception 'لا صلاحية لإسناد خطة لهذا الفريق' using errcode='42501'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'name',name) order by priority,id) into people from (
    select c.peer id,c.peer_name name,case when c.peer_role='supervisor' then 1 else 2 end priority
      from naturecare_private.sales_chat_peers(me,p_team) c
      where c.peer_role='supervisor' or (access_role='general' and c.peer_role='manager')
    union all select me,a.name,3 from naturecare_private.staff_accounts a where a.user_id=me
  ) s;
  return jsonb_build_object('period',epoch,'assignees',people);
end $$;
revoke all on function naturecare_private.sales_support_visible(uuid,uuid),
  naturecare_private.sales_support_context(uuid),
  naturecare_private.sales_support_value(uuid,text,uuid[],timestamptz,timestamptz,uuid[])
  from public,anon,authenticated,service_role;

create function public.sales_support_baseline(p_team uuid,p_kind text,p_days int,p_products uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  context_data jsonb:=naturecare_private.sales_support_context(p_team);
  today date:=(now() at time zone 'Asia/Damascus')::date;
  start_day date;
  v_base int:=0; v_max int; members int;
begin
  if p_days is null or p_days not between 1 and 90 or p_kind is null
    or p_kind not in ('seed','sellers','pieces','personal','active','delivery','own','contest','late','repeat')
    or p_products is null or cardinality(p_products)>40
    or ((p_kind in ('sellers','pieces','personal'))<>(cardinality(p_products)>0))
    or (select count(*) from public.products where id=any(p_products) and app_published)<>cardinality(p_products)
    then raise exception 'راجعي المؤشّر والفترة والمنتجات المحدّدة'; end if;
  start_day:=today+1-p_days;
  select count(*) into members from public.marketer_memberships m
    join public.marketers k on k.id=m.marketer_id and k.active where m.team_id=p_team and m.status='approved';
  if p_kind='seed' then
    if members>0 then raise exception 'الفريق يضمّ مسوّقات حالياً'; end if;
    v_max:=2;
  elsif p_kind='late' then
    select count(*) into v_max from public.orders where origin_team_id=p_team and seller_role='marketer'
      and status not in ('delivered','cancelled','returned') and created_at < now()-interval '48 hours';
  else
    v_base:=naturecare_private.sales_support_value(p_team,p_kind,p_products,
      start_day::timestamp at time zone 'Asia/Damascus',now(),'{}');
    v_max:=case when p_kind in ('sellers','active','repeat','contest') then members else v_base+1000 end;
  end if;
  return context_data||jsonb_build_object('base',v_base,'max',v_max,'from',start_day,'to',today);
end $$;

create function public.sales_support_create(p_team uuid,p_kind text,p_days int,p_products uuid[],p_period uuid,
    p_base int,p_goal int,p_assignee uuid,p_action text,p_minutes int,p_request uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  me uuid:=public.current_business_auth_id();
  body text:=btrim(p_action,E' \r\n\t');
  context_data jsonb;
  item naturecare_private.sales_support_plans;
  late_orders uuid[]:='{}';
  selected uuid[];
begin
  perform 1 from public.sales_teams t where t.id=p_team and me in (t.supervisor_auth_id,t.manager_id,t.deputy_id) for share;
  if not found then raise exception 'الفريق غير متاح' using errcode='42501'; end if;
  if p_request is null or p_products is null or cardinality(p_products)>40 or p_minutes is null
    or p_minutes not in (0,30,60,180) or body is null or length(body) not between 3 and 600
    or body !~ '[^[:space:]]' then raise exception 'راجعي نص الخطة وموعدها'; end if;
  perform pg_advisory_xact_lock(61642,hashtext(me::text));
  perform pg_advisory_xact_lock(61643,hashtext(p_team::text));
  context_data:=naturecare_private.sales_support_context(p_team);
  if (context_data->>'period')::uuid is distinct from p_period or not (
    (context_data->'assignees') @> jsonb_build_array(jsonb_build_object('id',p_assignee)))
    then raise exception 'تغيّرت صلاحيات الفريق أو المسؤولة' using errcode='42501'; end if;
  selected:=array(select x from unnest(p_products) x order by x);
  select * into item from naturecare_private.sales_support_plans where author=me and request_id=p_request;
  if found then
    if (item.team_id,item.period_id,item.kind,item.days,item.products,item.base,item.goal,item.assignee,item.action,item.minutes)
      is distinct from (p_team,p_period,p_kind,p_days,selected,p_base,p_goal,p_assignee,body,p_minutes)
      then raise exception 'مفتاح الخطة مستخدم'; end if;
    return item.id;
  end if;
  context_data:=public.sales_support_baseline(p_team,p_kind,p_days,selected);
  if p_base is distinct from (context_data->>'base')::int or p_goal is null or p_goal<greatest(1,p_base)
    or p_goal>(context_data->>'max')::int then raise exception 'راجعي خطّ الأساس والهدف'; end if;
  if p_kind='late' then
    late_orders:=array(select id from public.orders where origin_team_id=p_team and seller_role='marketer'
      and status not in ('delivered','cancelled','returned') and created_at < now()-interval '48 hours');
    if cardinality(late_orders)<p_goal then raise exception 'تغيّر عدد الطلبات المتأخّرة'; end if;
  end if;
  insert into naturecare_private.sales_support_plans
    (team_id,period_id,author,assignee,request_id,kind,products,late_ids,days,base,goal,action,minutes)
    values(p_team,p_period,me,p_assignee,p_request,p_kind,selected,late_orders,p_days,p_base,p_goal,body,p_minutes)
    on conflict do nothing returning * into item;
  if not found then raise exception 'توجد خطة مفتوحة لهذا المؤشّر'; end if;
  if me<>p_assignee then
    perform public.sales_chat_send(p_team,p_assignee,'خطة دعم · '||body,gen_random_uuid(),p_period);
  end if;
  return item.id;
end $$;

create function public.sales_support_plans()
returns jsonb language sql stable security definer set search_path='' as $$
  with plans as materialized (
    select p.*,(p.created_at at time zone 'Asia/Damascus')::date+1 as tomorrow
    from naturecare_private.sales_support_visible(public.current_business_auth_id()) p
  ), periods as (
    select p.*,case when p.kind in ('late','seed') then p.created_at
      else p.tomorrow::timestamp at time zone 'Asia/Damascus' end as starts,
      (p.tomorrow+p.days)::timestamp at time zone 'Asia/Damascus' as ends,
      (p.tomorrow+least(p.days,7))::timestamp at time zone 'Asia/Damascus' as checkpoint from plans p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'teamId',p.team_id,'teamName',t.name,'kind',p.kind,'days',p.days,
    'productIds',p.products,'products',array(select name from public.products where id=any(p.products) order by id),
    'assigneeId',p.assignee,'assignee',a.name,'authorId',p.author,'author',b.name,
    'action',p.action,'base',p.base,'goal',p.goal,
    'current',naturecare_private.sales_support_value(p.team_id,p.kind,p.products,p.starts,least(now(),p.ends),p.late_ids),
    'createdAt',p.created_at,'dueAt',p.created_at+make_interval(mins=>p.minutes),
    'checkpointAt',p.checkpoint-interval '1 second','measureAt',p.ends-interval '1 second',
    'state',p.state,'note',p.note,'complete',now()>=p.ends,
    'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.at,'state',e.state,
      'actor',case when e.actor=p.author then b.name else a.name end,'note',e.note) order by e.at)
      from naturecare_private.sales_support_events e where e.plan_id=p.id),'[]'::jsonb)
  ) order by p.state='done',p.created_at desc,p.id),'[]'::jsonb)
  from periods p join public.sales_teams t on t.id=p.team_id
  join naturecare_private.staff_accounts a on a.user_id=p.assignee
  join naturecare_private.staff_accounts b on b.user_id=p.author
$$;

create function public.sales_support_update(p_id uuid,p_state text,p_note text,p_request uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  me uuid:=public.current_business_auth_id();
  body text:=nullif(btrim(p_note,E' \r\n\t'),'');
  event naturecare_private.sales_support_events;
  item naturecare_private.sales_support_plans;
begin
  if p_state is null or p_state not in ('started','done') or length(body)>600 or p_request is null
    then raise exception 'راجعي الحالة وملاحظة المتابعة'; end if;
  perform 1 from public.sales_teams t join naturecare_private.sales_support_plans p on p.team_id=t.id
    where p.id=p_id and me in (p.author,p.assignee) for share of t;
  if not found then raise exception 'الخطة غير متاحة' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(61642,hashtext(me::text));
  perform 1 from naturecare_private.sales_support_plans where id=p_id for update;
  select * into item from naturecare_private.sales_support_visible(me,p_id);
  if not found then raise exception 'الخطة غير متاحة' using errcode='42501'; end if;
  select * into event from naturecare_private.sales_support_events where actor=me and request_id=p_request;
  if found then
    if (event.plan_id,event.state,event.note) is distinct from (p_id,p_state,body)
      then raise exception 'مفتاح المتابعة مستخدم'; end if;
    return;
  end if;
  if item.state='done' or item.state=p_state then raise exception 'تغيّرت حالة الخطة، حدّثي المتابعات'; end if;
  insert into naturecare_private.sales_support_events(plan_id,actor,request_id,state,note)
    values(p_id,me,p_request,p_state,body);
  update naturecare_private.sales_support_plans set state=p_state,note=coalesce(body,note) where id=p_id;
end $$;

revoke all on function public.sales_support_baseline(uuid,text,int,uuid[]),
  public.sales_support_create(uuid,text,int,uuid[],uuid,int,int,uuid,text,int,uuid),
  public.sales_support_plans(),public.sales_support_update(uuid,text,text,uuid) from public,anon;
grant execute on function public.sales_support_baseline(uuid,text,int,uuid[]),
  public.sales_support_create(uuid,text,int,uuid[],uuid,int,int,uuid,text,int,uuid),
  public.sales_support_plans(),public.sales_support_update(uuid,text,text,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
