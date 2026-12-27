-- Plus sales draw. Publishing a round is an explicit owner action. No existing
-- campaign is activated, paid out or announced by installing this migration.
-- The migration runner owns the transaction, including journal registration.
set local lock_timeout = '5s';

create table naturecare_private.plus_draws (
  id uuid primary key default gen_random_uuid(),
  creation_request uuid not null unique,
  owner_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  config jsonb not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  closes_at timestamptz not null,
  draws_at timestamptz not null,
  shows_at timestamptz not null,
  state text not null default 'draft' check(state in ('draft','active','paused')),
  published_at timestamptz,
  frozen_at timestamptz,
  announced_at timestamptz,
  checked_at timestamptz,
  check (isfinite(starts_at) and isfinite(shows_at) and starts_at<ends_at and ends_at<=closes_at
    and closes_at<=draws_at and draws_at<=shows_at and shows_at<=starts_at+interval '366 days'),
  check ((state='draft')=(published_at is null)),
  check (announced_at is null or frozen_at is not null)
);

-- A slice is keyed by its ordinal within one seller's aggregate. Under the
-- per-order rule the source UUID is the stable order, not a delivery event.
create table naturecare_private.plus_draw_tickets (
  id uuid primary key default gen_random_uuid(),
  code bigint generated always as identity (start with 100001) unique,
  campaign_id uuid not null references naturecare_private.plus_draws(id),
  seller uuid not null,
  member_id uuid,
  source_id uuid not null,
  order_no bigint,
  ordinal integer not null check(ordinal>0),
  amount numeric not null,
  issued_at timestamptz not null default clock_timestamp(),
  deposited_at timestamptz,
  eligible boolean not null default true,
  shuffle_key uuid,
  unique (campaign_id,seller,source_id,ordinal)
);
create table naturecare_private.plus_draw_winners (
  ticket_id uuid primary key references naturecare_private.plus_draw_tickets(id),
  campaign_id uuid not null references naturecare_private.plus_draws(id),
  seller uuid not null,
  member_id uuid,
  full_name text not null,
  position integer not null,
  prize_index integer not null,
  stage text not null default 'pending' check(stage in ('pending','credited','voucher','requested','shipped','delivered')),
  receipt jsonb,
  recipient jsonb,
  unique (campaign_id,seller),
  unique (campaign_id,position)
);
create table naturecare_private.plus_draw_views (
  campaign_id uuid not null references naturecare_private.plus_draws(id),
  seller uuid not null,
  watch_at integer not null check(watch_at>=0),
  played boolean not null,
  primary key (campaign_id,seller)
);
create table naturecare_private.plus_draw_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references naturecare_private.plus_draws(id),
  event_at timestamptz not null default clock_timestamp(),
  action text not null,
  actor uuid,
  ticket_id uuid
);
create index plus_draw_events_round on naturecare_private.plus_draw_events(campaign_id,event_at desc);
create table naturecare_private.plus_activity_starts (
  activity text not null check(activity in ('draw','wheel','month')),
  campaign_id uuid not null,
  opens_at timestamptz not null,
  ends_at timestamptz not null,
  title text not null,
  completed_at timestamptz,
  primary key(activity,campaign_id)
);
-- Hiding a shortcut neither cancels a campaign nor mutates earned rights.
create table naturecare_private.plus_activity_visibility (
  activity text not null check(activity in ('wheel','month')),
  campaign_id uuid not null,
  visible boolean not null,
  changed_by uuid not null,
  changed_at timestamptz not null default clock_timestamp(),
  primary key(activity,campaign_id)
);
create table naturecare_private.plus_activity_notified (
  activity text not null,
  campaign_id uuid not null,
  seller uuid not null,
  reason text not null,
  queued_at timestamptz not null default clock_timestamp(),
  primary key(activity,campaign_id,seller,reason)
);
do $$
declare rel text;
begin
  foreach rel in array array['plus_draws','plus_draw_tickets','plus_draw_winners','plus_draw_views',
      'plus_draw_events','plus_activity_starts','plus_activity_visibility','plus_activity_notified'] loop
    execute format('alter table naturecare_private.%I enable row level security',rel);
    execute format('revoke all on naturecare_private.%I from public,anon,authenticated,service_role',rel);
  end loop;
end $$;

-- Existing push outboxes and inbox permissions remain authoritative. The
-- routing data on a stale notice never authorises access to a different round.
alter table naturecare_private.marketer_notices
  add column plus_activity text, add column plus_campaign uuid;
alter table naturecare_private.leader_notices
  add column plus_activity text, add column plus_campaign uuid;
do $$
declare src text; updated text;
begin
  src:=pg_get_functiondef('naturecare_private.supervisor_notice_page(uuid,timestamptz,uuid)'::regprocedure);
  updated:=replace(src,'''id'',n.id,''created_at'',n.created_at',
    '''id'',n.id,''created_at'',n.created_at,''plus_activity'',n.plus_activity,''plus_campaign'',n.plus_campaign');
  if updated=src then raise exception 'Unexpected supervisor inbox contract'; end if;
  execute updated;
end $$;

-- Do not replay old wheel or bloom campaigns on deploy. Future starts are
-- queued on activation, then checked against the actual campaign at dispatch.
create function naturecare_private.plus_queue_start() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.state='active' then
    insert into naturecare_private.plus_activity_starts(activity,campaign_id,opens_at,ends_at,title)
      values(tg_argv[0],new.id,new.starts_at,new.ends_at,new.title)
      on conflict (activity,campaign_id) do update set opens_at=excluded.opens_at,
        ends_at=excluded.ends_at,title=excluded.title;
  end if;
  return null;
end $$;
create trigger plus_wheel_open after insert or update of state,starts_at,ends_at on naturecare_private.reward_wheel_campaigns
  for each row execute function naturecare_private.plus_queue_start('wheel');
create trigger plus_month_open after insert or update of state,starts_at,ends_at on naturecare_private.monthly_activities
  for each row execute function naturecare_private.plus_queue_start('month');

create function naturecare_private.plus_notice(activity_key text, campaign uuid, seller_id uuid, member uuid,
  why text, headline text, message text) returns void language plpgsql set search_path='' as $$
begin
  insert into naturecare_private.plus_activity_notified(activity,campaign_id,seller,reason)
    values(activity_key,campaign,seller_id,why) on conflict do nothing;
  if not found then return; end if;
  if member is null then
    insert into naturecare_private.leader_notices(user_id,kind,title,body,plus_activity,plus_campaign)
      values(seller_id,'points',headline,message,activity_key,campaign);
  else
    insert into naturecare_private.marketer_notices(member_id,kind,title,body,plus_activity,plus_campaign)
      values(member,'points',headline,message,activity_key,campaign);
  end if;
end $$;

-- A background worker has no user's JWT. Apply the same role and team
-- rules without interpreting a server cron connection as a stale session.
create function naturecare_private.plus_draw_supervisor(seller uuid)
returns boolean language sql stable set search_path='' as $$
  select naturecare_private.leader_account_ok(seller)
    and exists(select from naturecare_private.staff_accounts where user_id=seller and role='supervisor')
    and exists(select from public.sales_teams where supervisor_auth_id=seller and active)
    and not exists(select from public.subscription_owners where user_id=seller)
$$;

create function naturecare_private.plus_send_starts() returns void language plpgsql set search_path='' as $$
declare job naturecare_private.plus_activity_starts; recipient record; sent integer;
begin
  if not exists(select from naturecare_private.plus_activity_starts where completed_at is null
    and opens_at<=now() and now()<ends_at) then return; end if;
  for job in select * from naturecare_private.plus_activity_starts s
    where completed_at is null and opens_at<=now() and now()<ends_at
      and not exists(select from naturecare_private.plus_activity_visibility v
        where v.activity=s.activity and v.campaign_id=s.campaign_id and not v.visible)
      and case activity
      when 'draw' then exists(select from naturecare_private.plus_draws where id=s.campaign_id and state='active')
      when 'month' then exists(select from naturecare_private.monthly_activities where id=s.campaign_id and state='active')
      else exists(select from naturecare_private.reward_wheel_campaigns where id=s.campaign_id and state='active') end
    for update skip locked
  loop
    sent:=0;
    for recipient in
      with audience as (
        select m.auth_user_id seller, m.id member from public.marketer_memberships m
          join public.sales_teams t on t.id=m.team_id and t.active
          join public.marketers mk on mk.id=m.marketer_id and mk.active
          where m.status='approved' and m.auth_user_id is not null
        union all
        select a.user_id,null::uuid from naturecare_private.staff_accounts a
          where a.role='supervisor' and naturecare_private.plus_draw_supervisor(a.user_id)
      )
      select distinct on (a.seller) a.* from audience a
        where not exists(select from naturecare_private.plus_activity_notified n
          where n.activity=job.activity and n.campaign_id=job.campaign_id and n.seller=a.seller and n.reason='start')
        order by a.seller,a.member nulls last limit 1000
    loop
      perform naturecare_private.plus_notice(job.activity,job.campaign_id,recipient.seller,recipient.member,'start',
        case job.activity when 'draw' then 'انطلقت قرعة المبيعات' when 'wheel' then 'انطلقت حملة قرص الجوائز'
          else 'بدأ النشاط الشهري' end,job.title||' · افتحي مكافآتي لمعرفة الشروط ومتابعة تقدّمكِ.');
      sent:=sent+1;
    end loop;
    if sent<1000 then update naturecare_private.plus_activity_starts set completed_at=clock_timestamp()
      where activity=job.activity and campaign_id=job.campaign_id; end if;
  end loop;
end $$;

create function naturecare_private.plus_validate_draw(cfg jsonb) returns void
language plpgsql stable set search_path='' as $$
declare pr jsonb; slots integer:=0; row_count integer:=0; amt numeric; units integer; cost numeric;
begin
  if jsonb_typeof(cfg) is distinct from 'object' or length(cfg::text)>150000
     or coalesce(length(btrim(cfg->>'name')),0) not between 1 and 120
     or coalesce(cfg->>'rule','') not in ('order','sum')
     or coalesce(cfg->>'repeat','none') not in ('none','weekly','monthly')
     or coalesce((cfg->>'min')::numeric,0) not between 1 and 9999999999.99
     or round((cfg->>'min')::numeric,2)<>(cfg->>'min')::numeric
     or jsonb_typeof(cfg->'prizes') is distinct from 'array'
     or jsonb_array_length(cfg->'prizes') not between 1 and 50
     or not coalesce((cfg->>'start')::timestamptz<(cfg->>'end')::timestamptz
       and (cfg->>'end')::timestamptz<=(cfg->>'close')::timestamptz
       and (cfg->>'close')::timestamptz<=(cfg->>'draw')::timestamptz
       and (cfg->>'draw')::timestamptz<=(cfg->>'show')::timestamptz,false)
  then raise exception 'راجعي اسم القرعة ومواعيدها وشرط تأهّل المبيعات والجوائز'; end if;
  if coalesce((cfg->>'double')::boolean,false) and (not exists(select from public.products
      where id=(cfg->>'doubleProduct')::uuid and active and archived_at is null)
      or not coalesce((cfg->>'doubleStart')::timestamptz >= (cfg->>'start')::timestamptz
        and (cfg->>'doubleStart')::timestamptz < (cfg->>'doubleEnd')::timestamptz
        and (cfg->>'doubleEnd')::timestamptz <= (cfg->>'end')::timestamptz,false))
    then raise exception 'راجعي المنتج وفترة مضاعفة الفرص'; end if;
  perform (cfg->>'reminder')::boolean;
  for pr in select value from jsonb_array_elements(cfg->'prizes') loop
    row_count:=row_count+1;
    units:=(pr->>'count')::integer;
    amt:=coalesce(nullif(pr->>'amount','')::numeric,0);
    cost:=coalesce(nullif(pr->>'cost','')::numeric,0);
    if coalesce(length(btrim(pr->>'name')),0) not between 1 and 120
       or coalesce(pr->>'type','') not in ('cash','points','gift','voucher','product')
       or units is null or units not between 1 and 500
       or (coalesce((pr->>'grand')::boolean,false) and (units<>1 or row_count<>1))
       or (coalesce(pr->>'image','')<>'' and (length(pr->>'image')>2048 or pr->>'image' !~ '^https://[^[:space:]<>"]+$'))
       or cost not between 0 and 9999999999.99 or round(cost,2)<>cost
       or (pr->>'type' in ('cash','voucher','points') and (amt not between 0.01 and 9999999999.99 or round(amt,2)<>amt))
       or (pr->>'type'='points' and (amt<>trunc(amt) or amt>1000000))
       or (pr->>'type'='product' and not exists(select from public.products
            where id=(pr->>'productId')::uuid and active and archived_at is null))
    then raise exception 'راجعي نوع الجائزة واسمها وقيمتها والعدد'; end if;
    slots:=slots+units;
  end loop;
  if slots>500 then raise exception 'الحد الأقصى 500 جائزة في الدورة'; end if;
end $$;

-- Settled customer sales only. Exchange lines carry the live retained
-- quantity, including replacements. Admin prices exclude seller profit and
-- delivery. A product bonus contributes only its share of net products.
create function naturecare_private.plus_draw_sales(c naturecare_private.plus_draws, who uuid)
returns table(seller uuid, member uuid, source_id uuid, order_no bigint, amount numeric, extra numeric)
language sql stable set search_path='' as $$
  with orders as materialized (
    select coalesce(m.auth_user_id,o.seller_auth_id) uid,o.membership_id,o.id,o.order_no,o.discount,o.reward_voucher,
      case when coalesce((c.config->>'double')::boolean,false)
        and o.delivered_at>=(c.config->>'doubleStart')::timestamptz and o.delivered_at<(c.config->>'doubleEnd')::timestamptz
        then (c.config->>'doubleProduct')::uuid end bonus_product
    from public.orders o left join public.marketer_memberships m on m.id=o.membership_id
    where o.order_source='marketer_app' and o.status='delivered' and o.cod_state in ('not_due','settled')
      and o.delivered_at>=greatest(c.starts_at,c.published_at) and o.delivered_at<c.ends_at and o.delivered_at<=clock_timestamp()
      and (who is null or o.membership_id=(select id from public.marketer_memberships where auth_user_id=who)
        or (o.membership_id is null and o.seller_auth_id=who))
      and ((m.status='approved' and m.auth_user_id is not null
        and exists(select from public.marketers mk where mk.id=m.marketer_id and mk.active)
        and exists(select from public.sales_teams t where t.id=m.team_id and t.active))
        or (o.membership_id is null and naturecare_private.supervisor_owns_sale(o,o.seller_auth_id)
          and naturecare_private.plus_draw_supervisor(o.seller_auth_id)))
  ), lines as (
    select o.uid,o.membership_id,o.id,o.order_no,i.product_id=o.bonus_product boosted,
      i.admin_price*(i.qty-i.wallet_returned_qty) gross,
      -- Use the invoice's retained order discount on discounted sales, exactly
      -- as in the company's profitability report. Discard awarded inventory.
      case when o.discount>0 then coalesce((
        select case when v.voucher_qty is null then
          round(v.line_order_discount*(i.qty-i.wallet_returned_qty)/i.qty,2)
          else v.line_order_discount-round(v.line_order_discount*least(i.wallet_returned_qty,v.voucher_qty)/v.voucher_qty,2) end
        from naturecare_private.profitability_invoice_lines v where v.order_id=o.id and v.item_id=i.id
      ),0) else 0 end discount
    from orders o join naturecare_private.exchange_sale_lines i on i.order_id=o.id
    where i.unit_price>0 and i.admin_price>0 and i.qty>i.wallet_returned_qty
      and not coalesce(o.reward_voucher->>'wheel_use'='sale'
        and o.reward_voucher#>>'{terms,product_id}'=i.product_id::text,false)
  )
  select uid,membership_id,id,order_no::bigint,sum(gross-discount),
    greatest(0,coalesce(sum(gross-discount) filter(where boosted),0))
    from lines group by uid,membership_id,id,order_no having sum(gross-discount)>0
$$;

-- Caller holds either the campaign exclusively (close/cron) or share +
-- one seller's advisory lock. Rechecking voids a returned coupon, including
-- one already deposited. A retry never changes a ticket's public number.
create function naturecare_private.plus_draw_sync(c naturecare_private.plus_draws,who uuid,mint boolean)
returns jsonb language plpgsql set search_path='' as $$
declare row_data record; sums jsonb; threshold numeric:=(c.config->>'min')::numeric;
begin
  with sales as materialized(select * from naturecare_private.plus_draw_sales(c,who)),
  earned as materialized(
    select seller,member,source_id,order_no,amount,case when extra>0 then 2 else 1 end quantity
      from sales where c.config->>'rule'='order' and amount>=threshold
    union all
    select seller,member,c.id,null,threshold,floor(sum(amount+extra)/threshold)::integer
      from sales where c.config->>'rule'='sum' group by seller,member
  ), revised as (
    update naturecare_private.plus_draw_tickets t set eligible=q.ok,amount=q.amount
    from (select d.id,(e.quantity is not null and d.ordinal<=e.quantity) ok,coalesce(e.amount,d.amount) amount
      from naturecare_private.plus_draw_tickets d left join earned e
        on d.seller=e.seller and d.member_id is not distinct from e.member and d.source_id=e.source_id
      where d.campaign_id=c.id and (who is null or d.seller=who)) q
    where t.id=q.id and (t.eligible,t.amount) is distinct from (q.ok,q.amount)
  ), added as (
    insert into naturecare_private.plus_draw_tickets(campaign_id,seller,member_id,source_id,order_no,ordinal,amount)
      select c.id,e.seller,e.member,e.source_id,e.order_no,n,e.amount
      from earned e cross join lateral generate_series(1,e.quantity) n
      where mint and not exists(select from naturecare_private.plus_draw_tickets old
        where old.campaign_id=c.id and old.seller=e.seller and old.source_id=e.source_id and old.ordinal=n)
      on conflict (campaign_id,seller,source_id,ordinal) do nothing returning seller,member_id,id
  )
  select jsonb_build_object('eligibleSales',coalesce(sum(amount),0),'weightedSales',coalesce(sum(amount+extra),0),
    'new',coalesce((select jsonb_agg(a) from (
      select seller,member_id,min(id::text) token,count(*) qty from added group by seller,member_id) a),'[]'::jsonb))
    into sums from sales;
  for row_data in select * from jsonb_to_recordset(sums->'new') as a(seller uuid,member_id uuid,token text,qty bigint)
  loop
    perform naturecare_private.plus_notice('draw',c.id,row_data.seller,row_data.member_id,'earned:'||row_data.token,
      'كوبونات جديدة بانتظاركِ',format('%s · لديكِ %s من الكوبونات الجديدة. ضعيها في الصندوق قبل الإقفال.',c.config->>'name',row_data.qty));
  end loop;
  return sums-'new';
end $$;

-- A random permutation of all valid deposited tickets. Taking the first
-- ticket per person and then sorting those tickets is exactly the same as
-- skipping that person's other tickets after a win. Preserve the permutation
-- and all remaining candidates privately, with no redraw operation.
create function naturecare_private.plus_draw_advance(campaign uuid) returns void
language plpgsql set search_path='' as $$
declare c naturecare_private.plus_draws; w naturecare_private.plus_draw_winners;
begin
  select * into c from naturecare_private.plus_draws where id=campaign and state='active'
    and announced_at is null and draws_at<=clock_timestamp() for update;
  if not found then return; end if;
  if c.frozen_at is null then
    perform naturecare_private.plus_draw_sync(c,null,false);
    update naturecare_private.plus_draw_tickets set shuffle_key=gen_random_uuid()
      where campaign_id=c.id and deposited_at is not null and eligible;
    with contenders as (
      select distinct on (t.seller) t.* from naturecare_private.plus_draw_tickets t
        where t.campaign_id=c.id and t.shuffle_key is not null order by t.seller,t.shuffle_key,t.id
    ), ranked as (
      select t.*,row_number() over(order by t.shuffle_key,t.id) pos from contenders t
    ), prizes as (
      select (ord-1)::integer idx,row_number() over (order by ord,unit) pos
        from jsonb_array_elements(c.config->'prizes') with ordinality x(pr,ord)
        cross join lateral generate_series(1,(pr->>'count')::integer) unit
    )
    insert into naturecare_private.plus_draw_winners(ticket_id,campaign_id,seller,member_id,full_name,position,prize_index)
      select t.id,c.id,t.seller,t.member_id,coalesce(m.name,s.name),t.pos,p.idx
      from ranked t join prizes p on p.pos=t.pos
      left join public.marketer_memberships m on m.id=t.member_id and m.auth_user_id=t.seller
      left join naturecare_private.staff_accounts s on s.user_id=t.seller and s.role='supervisor';
    update naturecare_private.plus_draws set frozen_at=clock_timestamp() where id=c.id;
    insert into naturecare_private.plus_draw_events(campaign_id,action) values(c.id,'freeze');
  end if;
  if c.shows_at<=clock_timestamp() then
    update naturecare_private.plus_draws set announced_at=clock_timestamp() where id=c.id;
    insert into naturecare_private.plus_draw_events(campaign_id,action) values(c.id,'announce');
    for w in select * from naturecare_private.plus_draw_winners where campaign_id=c.id loop
      perform naturecare_private.plus_notice('draw',c.id,w.seller,w.member_id,'winner','مبارك فوزكِ بالقرعة',
        format('%s · %s. راجعي السحب وجهّزي استلام جائزتكِ.',c.config->>'name',c.config->'prizes'->w.prize_index->>'name'));
    end loop;
  end if;
end $$;

create function naturecare_private.plus_draw_phase(c naturecare_private.plus_draws,at_time timestamptz)
returns text language sql stable set search_path='' as $$
  select case when c.id is null then null when c.state<>'active' then c.state
    when c.announced_at is not null then 'away' when c.frozen_at is not null then 'held'
    when at_time<c.starts_at then 'scheduled' when at_time<c.ends_at then 'open'
    when at_time<c.closes_at then 'grace' else 'locked' end
$$;

-- The summary never starts a monthly activity and never reserves a wheel spin.
create function naturecare_private.plus_activity_summary(seller uuid,member uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare wheel uuid; a naturecare_private.monthly_activities; e naturecare_private.monthly_activity_members;
  done integer; total integer; wheel_visible boolean; month_visible boolean;
  wheel_end timestamptz; next_start timestamptz;
begin
  select min(start_at) into next_start from (
    select eligible_from start_at from naturecare_private.reward_wheel_campaigns where state='active'
    union all select starts_at from naturecare_private.monthly_activities where state='active'
    union all select starts_at from naturecare_private.plus_draws where state='active') starts
    where start_at>now();
  select id,expires_at into wheel,wheel_end from naturecare_private.reward_wheel_campaigns
    where state='active' and eligible_from<=now() and now()<expires_at;
  select * into a from naturecare_private.monthly_activities
    where state='active' and starts_at<=now() and now()<ends_at;
  wheel_visible:=wheel is not null and not exists(select from naturecare_private.plus_activity_visibility
    where activity='wheel' and campaign_id=wheel and not visible);
  month_visible:=a.id is not null and not exists(select from naturecare_private.plus_activity_visibility
    where activity='month' and campaign_id=a.id and not visible);
  if seller is not null and not wheel_visible then wheel:=null; wheel_end:=null; end if;
  if seller is not null and not month_visible then a:=null; end if;
  if a.id is not null then
    select count(*) into total from naturecare_private.monthly_activity_steps where campaign_id=a.id;
    select * into e from naturecare_private.monthly_activity_members
      where campaign_id=a.id and (member_id=member or (member is null and supervisor_auth_id=seller));
    if e.claimed_at is not null then done:=total;
    elsif e.id is null then done:=0;
    else
      select coalesce(min((step->>'position')::int) filter(where not (step->>'complete')::boolean)-1,count(*)::int)
        into done from jsonb_array_elements(naturecare_private.monthly_activity_evaluate(a,e,now())) step;
    end if;
  end if;
  return jsonb_build_object('wheel',wheel,'month',a.id,'monthTitle',a.title,'monthDone',done,'monthTotal',total,
    'wheelVisible',wheel_visible,'monthVisible',month_visible,'wheelEndsAt',wheel_end,'monthEndsAt',a.ends_at,
    'nextStart',next_start);
end $$;

-- Personal wallet checkout already owns quote revisions, stock locks,
-- cancellation and returns. Only a voucher backed by a winning draw ticket
-- can cover the whole basket and delivery. Ordinary credit still covers one unit.
alter table naturecare_private.reward_vouchers
  add column sales_draw_ticket uuid unique references naturecare_private.plus_draw_winners(ticket_id),
  drop constraint reward_voucher_source,
  add constraint reward_voucher_source check(num_nonnulls(wheel_draw_id,monthly_entry_id,store_claim_id,sales_draw_ticket)=1);
alter table naturecare_private.supervisor_bonus_lots
  drop constraint supervisor_bonus_lots_kind_check,
  add constraint supervisor_bonus_lots_kind_check check(kind in ('wheel','monthly','draw'));

do $patch$
declare src text; updated text;
begin
  src:=pg_get_functiondef('naturecare_private.supervisor_programme(uuid,jsonb)'::regprocedure);
  updated:=replace(src,$a$case a.kind when 'wheel' then$a$,$a$case a.kind when 'draw' then 'مكافأة قرعة المبيعات' when 'wheel' then$a$);
  if src=updated then raise exception 'Unexpected supervisor programme contract'; end if;
  execute updated;

  src:=pg_get_functiondef('naturecare_private.reward_apply(jsonb,uuid,text)'::regprocedure);
  updated:=replace(src,$a$elsif v.kind in('product_amount','product_credit') then$a$,
    $a$elsif v.kind='product_credit' and v.sales_draw_ticket is not null then
    if p_channel is distinct from 'personal' then raise exception 'قسيمة القرعة مخصّصة للطلب الشخصي'; end if;
    d:=least(v.value,(q->>'items_total')::numeric);
    dd:=(q->>'delivery_fee')::numeric;
  elsif v.kind in('product_amount','product_credit') then$a$);
  if src=updated then raise exception 'Unexpected credit quote contract'; end if;
  src:=updated;
  updated:=replace(src,$a$if v.kind='invoice_percent' then
   allocated:=$a$,
    $a$if v.kind='product_credit' and v.sales_draw_ticket is not null then
   part:=least(d-allocated,(ln->>'unit_price')::numeric*(ln->>'qty')::numeric);
   allocated:=allocated+part;
  elsif v.kind='invoice_percent' then
   allocated:=$a$);
  if src=updated then raise exception 'Unexpected credit allocation contract'; end if;
  execute updated;
  src:=pg_get_functiondef('naturecare_private.reward_commit_before_svoucher(uuid,jsonb)'::regprocedure);
  updated:=replace(src,$a$in('product_amount','product_credit') then 1$a$,
    $a$in('product_amount','product_credit') and not exists(
      select from naturecare_private.reward_vouchers where id=v and sales_draw_ticket is not null) then 1$a$);
  if src=updated then raise exception 'Unexpected credit refund contract'; end if;
  execute updated;
end $patch$;

create function naturecare_private.plus_available_points(seller uuid,member uuid) returns bigint
language sql stable set search_path='' as $$
  select case when member is null then (select available from naturecare_private.supervisor_point_balance(seller))
    else (select coalesce(sum(remaining),0)::bigint from naturecare_private.marketer_point_lots where member_id=member
      and reversed_at is null and (expires_at is null or expires_at>now())) end
$$;

create function naturecare_private.plus_draw_claim(c naturecare_private.plus_draws,who uuid,member uuid,p_data jsonb)
returns void language plpgsql set search_path='' as $$
declare
  w naturecare_private.plus_draw_winners; pr jsonb; kind text; amount numeric;
  role_key text:=case when member is null then 'supervisor' else 'marketer' end;
  before_value numeric; after_value numeric; reason text:='جائزة قرعة المبيعات · '||(c.config->>'name');
  expires timestamptz:=now()+interval '365 days'; adjustment uuid; voucher_kind text; terms jsonb;
  step_name text:='credited'; shipping jsonb;
begin
  if c.announced_at is null then raise exception 'لم تُعلن النتائج بعد'; end if;
  select * into w from naturecare_private.plus_draw_winners where campaign_id=c.id
    and seller=who and member_id is not distinct from member for update;
  if not found then raise exception 'لا توجد جائزة لهذا الحساب' using errcode='42501'; end if;
  if w.stage<>'pending' then return; end if;
  pr:=c.config->'prizes'->w.prize_index;
  kind:=pr->>'type';
  amount:=case when kind in ('points','cash','voucher') then (pr->>'amount')::numeric else 1 end;
  if kind='cash' then
    perform pg_advisory_xact_lock(61372,hashtext(who::text));
    before_value:=naturecare_private.ledger_balance(who);
    if not naturecare_private.ledger_add(who,role_key,'admin_reward',amount,null,w.ticket_id,reason,null,'plus-draw:'||w.ticket_id)
      then raise exception 'تعذّر مطابقة قيد القرعة'; end if;
    after_value:=naturecare_private.ledger_balance(who);
  elsif kind='points' then
    perform pg_advisory_xact_lock(61374,hashtext(coalesce(member,who)::text));
    before_value:=naturecare_private.plus_available_points(who,member);
    if member is null then
      perform naturecare_private.supervisor_bonus_points(who,'draw',w.ticket_id::text,amount::bigint,expires);
    else
      insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,expires_at,operation_id)
        values(member,amount::bigint,reason,expires,w.ticket_id) returning id into adjustment;
      insert into naturecare_private.marketer_point_lots(order_id,member_id,source,earned,remaining,earned_at,expires_at)
        values(adjustment,member,'adjustment',amount::bigint,amount::bigint,now(),expires);
      perform naturecare_private.marketer_settle_debt(member);
    end if;
    after_value:=naturecare_private.plus_available_points(who,member);
  elsif kind in ('voucher','product') then
    voucher_kind:=case when kind='product' then 'product_delivery' else 'product_credit' end;
    terms:='{"valid_days":365,"channels":["personal"]}'::jsonb;
    if kind='product' then
      terms:=terms||jsonb_build_object('product_id',pr->>'productId','units',1,
        'provinces',(select jsonb_agg(id order by id) from public.delivery_provinces where active));
    end if;
    terms:=naturecare_private.reward_terms(voucher_kind,amount,terms)||
      jsonb_build_object('draw',c.id,'free_delivery',true,'basket',kind='voucher');
    insert into naturecare_private.reward_vouchers(id,member_id,supervisor_auth_id,kind,title,value,terms,expires_at,sales_draw_ticket)
      values(w.ticket_id,member,case when member is null then who end,voucher_kind,pr->>'name',amount,terms,expires,w.ticket_id);
    step_name:='voucher';
  elsif kind='gift' then
    if coalesce(length(btrim(p_data->>'name')),0) not between 2 and 120
      or coalesce(btrim(p_data->>'phone'),'') !~ '^[+0-9 ]{7,24}$'
      or length(regexp_replace(p_data->>'phone','[^0-9]','','g'))<7
      or coalesce(length(btrim(p_data->>'address')),0) not between 5 and 400
      then raise exception 'أكملي اسم المستلمة ورقم الهاتف وعنوان استلام الجائزة'; end if;
    shipping:=jsonb_build_object('name',btrim(p_data->>'name'),'phone',btrim(p_data->>'phone'),
      'address',btrim(p_data->>'address'));
    step_name:='requested';
  else raise exception 'الجائزة غير صالحة'; end if;
  update naturecare_private.plus_draw_winners set stage=step_name,recipient=shipping,
    receipt=jsonb_strip_nulls(jsonb_build_object('id',w.ticket_id,'type',kind,'amount',amount,'stage',step_name,
      'before',before_value,'after',after_value,'at',clock_timestamp()))
    where ticket_id=w.ticket_id;
  insert into naturecare_private.plus_draw_events(campaign_id,action,actor,ticket_id) values(c.id,'claim',who,w.ticket_id);
end $$;

-- Distinct projections for administration and the member. Never expose a
-- shipment address, private receipt or cost through the public result list.
create function naturecare_private.plus_draw_response(c naturecare_private.plus_draws,who uuid,member uuid,metrics jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  owner_view boolean:=who is null; stamp timestamptz:=clock_timestamp(); current_phase text;
  cfg jsonb:=c.config; rounds jsonb; tickets jsonb; result jsonb; views naturecare_private.plus_draw_views;
  aggregate_total integer; people integer; deposited integer; waiting integer; excluded integer; journal jsonb;
begin
  current_phase:=naturecare_private.plus_draw_phase(c,stamp);
  if not owner_view and c.id is not null then
    cfg:=jsonb_build_object('name',cfg->>'name','start',c.starts_at,'end',c.ends_at,'close',c.closes_at,
      'draw',c.draws_at,'show',c.shows_at,'min',cfg->'min','repeat',cfg->'repeat','rule',cfg->'rule',
      'double',cfg->'double','doubleProduct',cfg->'doubleProduct','doubleName',cfg->'doubleName',
      'doubleStart',cfg->'doubleStart','doubleEnd',cfg->'doubleEnd','reminder',cfg->'reminder',
      'prizes',(select jsonb_agg(jsonb_build_object('type',pr->'type','name',pr->'name','amount',pr->'amount',
        'productId',pr->'productId','count',pr->'count','grand',pr->'grand','image',pr->'image') order by ord)
        from jsonb_array_elements(cfg->'prizes') with ordinality x(pr,ord)));
  end if;
  select jsonb_agg(jsonb_build_object('id',r.id,'name',r.config->>'name',
    'phase',naturecare_private.plus_draw_phase(r,stamp)) order by r.starts_at desc,r.id) into rounds
    from naturecare_private.plus_draws r where owner_view or r.state<>'draft';
  select count(*) filter(where eligible and deposited_at is not null),count(distinct seller) filter(where eligible and deposited_at is not null),
    count(*) filter(where eligible and deposited_at is not null and (owner_view or seller=who)),
    count(*) filter(where eligible and deposited_at is null and (owner_view or seller=who)),
    count(*) filter(where not eligible and (owner_view or seller=who))
    into aggregate_total,people,deposited,waiting,excluded
    from naturecare_private.plus_draw_tickets where campaign_id=c.id;
  if not owner_view then
    select jsonb_agg(jsonb_build_object('uid',id,'code',code::text,'id',order_no,'amount',amount,
       'seq',ordinal,'deposited',deposited_at is not null,'depositedAt',deposited_at) order by code)
      into tickets from naturecare_private.plus_draw_tickets where campaign_id=c.id and seller=who and eligible;
    select * into views from naturecare_private.plus_draw_views where campaign_id=c.id and seller=who;
  else
    select jsonb_agg(jsonb_build_object('action',ev.action,'at',ev.event_at,'code',t.code::text) order by ev.id desc)
      into journal from (select * from naturecare_private.plus_draw_events where campaign_id=c.id order by id desc limit 100) ev
      left join naturecare_private.plus_draw_tickets t on t.id=ev.ticket_id;
  end if;
  if c.announced_at is not null then
    select jsonb_agg(jsonb_build_object('code',t.code::text,'mine',coalesce(w.seller=who,false),
      'index',w.prize_index,'fullName',w.full_name) ||
      case when owner_view or w.seller=who then jsonb_build_object('uid',w.ticket_id,'stage',w.stage,'receipt',w.receipt)
        else '{}'::jsonb end ||
      case when owner_view then jsonb_build_object('address',w.recipient) else '{}'::jsonb end order by w.position)
      into result from naturecare_private.plus_draw_winners w join naturecare_private.plus_draw_tickets t on t.id=w.ticket_id
      where w.campaign_id=c.id;
  end if;
  return jsonb_build_object('id',c.id,'cfg',cfg,'phase',current_phase,'now',stamp,
      'active',coalesce(current_phase in ('open','grace','locked','held'),false),'waiting',waiting,
      'count',case when owner_view then deposited+waiting else deposited end,'total',aggregate_total,
      'people',people,'excluded',excluded,'tickets',coalesce(tickets,'[]'::jsonb),'result',coalesce(result,'[]'::jsonb),
      'rounds',coalesce(rounds,'[]'::jsonb),'played',coalesce(views.played,false),'watchAt',coalesce(views.watch_at,0),
      'eligibleSales',0,'weightedSales',0)
    || coalesce(metrics,'{}'::jsonb)
    || jsonb_build_object('activities',naturecare_private.plus_activity_summary(who,member))
    || case when owner_view then jsonb_build_object('events',coalesce(journal,'[]'::jsonb)) else '{}'::jsonb end;
end $$;

create function public.marketer_plus_draw(p_action text default 'view',p_campaign uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=naturecare_private.sales_actor(); member uuid:=naturecare_private.member_id();
  c naturecare_private.plus_draws; campaign uuid:=p_campaign; stamp timestamptz;
  metrics jsonb; target uuid; watch integer; all_tickets boolean; view_done boolean;
begin
  if who is null or not (
    (member is not null and exists(select from public.marketer_memberships where id=member and auth_user_id=who))
    or (member is null and who is not distinct from naturecare_private.supervisor_storefront_user()))
    then raise exception 'يلزم حساب مبيعات فعّال' using errcode='42501'; end if;
  if p_action is null or p_action not in ('view','deposit','replay','claim') or (campaign is null and p_action<>'view')
    then raise exception 'اختاري القرعة والإجراء'; end if;
  if campaign is null then
    select id into campaign from naturecare_private.plus_draws where state<>'draft'
      order by case when state='active' and announced_at is null and starts_at<=clock_timestamp() then 1
        when state='active' and announced_at is null then 2 when announced_at is not null then 3 else 4 end,
        case when announced_at is null then starts_at end asc,announced_at desc limit 1;
    if campaign is null then return naturecare_private.plus_draw_response(c,who,member,null); end if;
  end if;
  -- A rejected claim or deposit cannot roll back a freshly selected result.
  -- The scheduler or a read advances the draw in its own successful action.
  if p_action='view' and exists(select from naturecare_private.plus_draws where id=campaign and state='active' and announced_at is null
      and draws_at<=clock_timestamp()) then perform naturecare_private.plus_draw_advance(campaign); end if;
  select * into c from naturecare_private.plus_draws where id=campaign and state<>'draft' for share;
  if not found then raise exception 'هذه القرعة غير متاحة'; end if;
  perform pg_advisory_xact_lock(hashtextextended('plus-draw:'||campaign||':'||who,0));
  stamp:=clock_timestamp();
  if c.state='active' and stamp>=c.starts_at and stamp<c.closes_at then
    metrics:=naturecare_private.plus_draw_sync(c,who,true);
  end if;
  if p_action='deposit' then
    target:=(p_data->>'uid')::uuid;
    all_tickets:=coalesce(p_data->'all'='true'::jsonb,false);
    if all_tickets=(target is not null) then raise exception 'اختاري كوبوناً واحداً أو إيداع الكل'; end if;
    if target is not null and not exists(select from naturecare_private.plus_draw_tickets
      where id=target and campaign_id=c.id and seller=who and member_id is not distinct from member and eligible)
      then raise exception 'الكوبون غير مستحقّ لهذا الحساب'; end if;
    stamp:=clock_timestamp();
    if c.state<>'active' or stamp<c.starts_at or stamp>=c.closes_at then
      if not exists(select from naturecare_private.plus_draw_tickets where campaign_id=c.id and seller=who
        and (all_tickets or id=target) and eligible and deposited_at is not null)
        then raise exception 'الإيداع غير متاح الآن'; end if;
    else
      with deposited as (
        update naturecare_private.plus_draw_tickets set deposited_at=stamp where campaign_id=c.id and seller=who
          and member_id is not distinct from member and eligible and deposited_at is null and (all_tickets or id=target)
          returning id
      )
      insert into naturecare_private.plus_draw_events(campaign_id,action,actor,ticket_id)
        select c.id,'deposit',who,id from deposited;
    end if;
  elsif p_action='replay' then
    if c.announced_at is null then raise exception 'لم تُعلن النتائج بعد'; end if;
    watch:=coalesce((p_data->>'watchAt')::integer,0);
    view_done:=coalesce((p_data->>'played')::boolean,false);
    if watch not between 0 and 86400000 then raise exception 'موضع العرض غير صالح'; end if;
    insert into naturecare_private.plus_draw_views as v(campaign_id,seller,watch_at,played)
      values(c.id,who,watch,view_done) on conflict(campaign_id,seller)
      do update set watch_at=greatest(v.watch_at,excluded.watch_at),played=v.played or excluded.played;
  elsif p_action='claim' then
    perform naturecare_private.plus_draw_claim(c,who,member,p_data);
  end if;
  return naturecare_private.plus_draw_response(c,who,member,metrics);
end $$;

create function public.admin_plus_draw(p_action text default 'view',p_campaign uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid:=naturecare_private.reward_wheel_owner(); c naturecare_private.plus_draws;
  cfg jsonb; campaign uuid:=p_campaign; req uuid; stamp timestamptz; metrics jsonb; event_name text;
  w naturecare_private.plus_draw_winners; stage_name text;
begin
  if p_action is null or p_action not in ('view','create','publish','pause','resume','ship','deliver','visibility') then
    raise exception 'إجراء الإدارة غير صالح'; end if;
  if p_action in ('create','publish','resume') then perform owner_private.require_owner_mfa(); end if;
  if p_action='visibility' then
    if jsonb_typeof(p_data->'visible') is distinct from 'boolean' or not coalesce((
      (p_data->>'activity'='wheel' and exists(select from naturecare_private.reward_wheel_campaigns
        where id=campaign and state='active' and expires_at>clock_timestamp()))
      or (p_data->>'activity'='month' and exists(select from naturecare_private.monthly_activities
        where id=campaign and state='active' and ends_at>clock_timestamp()))),false)
      then raise exception 'تحقّقي من النشاط المطلوب'; end if;
    insert into naturecare_private.plus_activity_visibility(activity,campaign_id,visible,changed_by)
      values(p_data->>'activity',campaign,(p_data->>'visible')::boolean,owner_id)
      on conflict (activity,campaign_id) do update set visible=excluded.visible,changed_by=excluded.changed_by,changed_at=clock_timestamp();
    p_action:='view'; campaign:=null;
  end if;
  if p_action='create' then
    cfg:=p_data->'cfg'; req:=(p_data->>'request')::uuid;
    if req is null then raise exception 'يلزم رقم فريد لحفظ المسوّدة'; end if;
    perform pg_advisory_xact_lock(hashtextextended('plus-draw:request:'||req,0));
    select * into c from naturecare_private.plus_draws where creation_request=req;
    if found then
      if c.owner_id is distinct from owner_id or c.config is distinct from cfg then raise exception 'تعارض رقم حفظ المسوّدة'; end if;
    else
      perform naturecare_private.plus_validate_draw(cfg);
      insert into naturecare_private.plus_draws(creation_request,owner_id,config,starts_at,ends_at,closes_at,draws_at,shows_at)
        values(req,owner_id,cfg,(cfg->>'start')::timestamptz,(cfg->>'end')::timestamptz,
          (cfg->>'close')::timestamptz,(cfg->>'draw')::timestamptz,(cfg->>'show')::timestamptz)
        returning * into c;
      event_name:='create';
    end if;
  else
    if campaign is null and p_action='view' then
      select id into campaign from naturecare_private.plus_draws
        order by (state='active' and announced_at is null and starts_at<=clock_timestamp()) desc,created_at desc limit 1;
      if campaign is null then return naturecare_private.plus_draw_response(c,null,null,null); end if;
    end if;
    if p_action='publish' then perform pg_advisory_xact_lock(hashtextextended('plus-draw:publish',0)); end if;
    select * into c from naturecare_private.plus_draws where id=campaign for update;
    if not found then raise exception 'اختاري القرعة'; end if;
    stamp:=clock_timestamp();
    if p_action='publish' and c.state='draft' then
      perform naturecare_private.plus_validate_draw(c.config);
      if stamp>=c.ends_at then raise exception 'انتهت مهلة المبيعات'; end if;
      if exists(select from naturecare_private.plus_draws d where d.state<>'draft' and d.id<>c.id
        and d.starts_at<c.shows_at and d.shows_at>c.starts_at) then raise exception 'تتداخل المواعيد مع قرعة منشورة'; end if;
      update naturecare_private.plus_draws set state='active',published_at=stamp where id=c.id returning * into c;
      insert into naturecare_private.plus_activity_starts(activity,campaign_id,opens_at,ends_at,title)
        values('draw',c.id,c.starts_at,c.ends_at,c.config->>'name');
      event_name:='publish';
    elsif p_action in ('pause','resume') then
      if c.state='draft' or c.frozen_at is not null or (p_action='pause' and stamp>=c.closes_at) then
        raise exception 'يتعذّر تغيير حالة هذه القرعة'; end if;
      if (p_action='pause')<>(c.state='paused') then
        update naturecare_private.plus_draws set state=case when p_action='pause' then 'paused' else 'active' end
          where id=c.id returning * into c;
        event_name:=p_action;
      end if;
    elsif p_action in ('ship','deliver') then
      if c.announced_at is null then raise exception 'لم تُعلن النتائج بعد'; end if;
      select * into w from naturecare_private.plus_draw_winners
        where campaign_id=c.id and ticket_id=(p_data->>'uid')::uuid for update;
      if not found or w.recipient is null then raise exception 'طلب استلام غير صالح'; end if;
      stage_name:=case when p_action='ship' then 'shipped' else 'delivered' end;
      if w.stage<>stage_name then
        if not ((w.stage='requested' and p_action='ship') or (w.stage='shipped' and p_action='deliver'))
          then raise exception 'تحققي من مرحلة تسليم الجائزة'; end if;
        update naturecare_private.plus_draw_winners set stage=stage_name,
          receipt=receipt||jsonb_build_object('stage',stage_name,'updatedAt',stamp) where ticket_id=w.ticket_id;
        perform naturecare_private.plus_notice('draw',c.id,w.seller,w.member_id,stage_name,
          case when p_action='ship' then 'شُحنت جائزتكِ' else 'تم تسليم جائزتكِ' end,c.config->>'name');
        event_name:=p_action;
      end if;
    end if;
    if c.state='active' and c.draws_at<=stamp and c.announced_at is null then
      perform naturecare_private.plus_draw_advance(c.id);
      select * into c from naturecare_private.plus_draws where id=campaign;
    end if;
  end if;
  if event_name is not null then
    insert into naturecare_private.plus_draw_events(campaign_id,action,actor,ticket_id) values(c.id,event_name,owner_id,w.ticket_id);
  end if;
  if c.state='active' and clock_timestamp()>=c.starts_at and clock_timestamp()<c.closes_at then
    metrics:=naturecare_private.plus_draw_sync(c,null,true);
  end if;
  return naturecare_private.plus_draw_response(c,null,null,metrics);
end $$;

-- Dispatch via the existing in-app/push path, in bounded batches. No network
-- call or transfer runs in the scheduler. A first view also advances a due draw
-- if a minute was missed, and holds the exact same row lock as the scheduler.
create function naturecare_private.plus_draw_tick() returns void
language plpgsql security definer set search_path='' as $$
declare c naturecare_private.plus_draws; recipient record;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('plus-draw:tick',0)) then return; end if;
  if not public.subscription_is_current() or not exists(select from owner_private.runtime_state where id and not maintenance)
    then return; end if;
  perform naturecare_private.plus_send_starts();
  for c in select * from naturecare_private.plus_draws where state='active'
    and starts_at<=now() and announced_at is null order by starts_at for update skip locked
  loop
    if c.draws_at<=clock_timestamp() then perform naturecare_private.plus_draw_advance(c.id);
    elsif c.closes_at>clock_timestamp() and (c.checked_at is null or c.checked_at<now()-interval '10 minutes'
      or c.closes_at-now()<interval '15 minutes') then
      perform naturecare_private.plus_draw_sync(c,null,true);
      update naturecare_private.plus_draws set checked_at=clock_timestamp() where id=c.id;
      if coalesce((c.config->>'reminder')::boolean,false) and c.closes_at-now()<=interval '24 hours' then
        for recipient in select distinct seller,member_id from naturecare_private.plus_draw_tickets
          where campaign_id=c.id and eligible and deposited_at is null loop
          perform naturecare_private.plus_notice('draw',c.id,recipient.seller,recipient.member_id,'reminder',
            'اقترب إقفال صندوق القرعة',(c.config->>'name')||' · ضعي كوبوناتكِ الجاهزة في الصندوق قبل الإقفال.');
        end loop;
      end if;
    end if;
  end loop;
end $$;

revoke all on function naturecare_private.plus_queue_start(),
  naturecare_private.plus_notice(text,uuid,uuid,uuid,text,text,text),
  naturecare_private.plus_draw_supervisor(uuid),naturecare_private.plus_send_starts(),naturecare_private.plus_validate_draw(jsonb),
  naturecare_private.plus_draw_sales(naturecare_private.plus_draws,uuid),
  naturecare_private.plus_draw_sync(naturecare_private.plus_draws,uuid,boolean),
  naturecare_private.plus_draw_advance(uuid),
  naturecare_private.plus_draw_phase(naturecare_private.plus_draws,timestamptz),
  naturecare_private.plus_activity_summary(uuid,uuid),
  naturecare_private.plus_available_points(uuid,uuid),
  naturecare_private.plus_draw_claim(naturecare_private.plus_draws,uuid,uuid,jsonb),
  naturecare_private.plus_draw_response(naturecare_private.plus_draws,uuid,uuid,jsonb),
  naturecare_private.plus_draw_tick(),
  public.marketer_plus_draw(text,uuid,jsonb),public.admin_plus_draw(text,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.marketer_plus_draw(text,uuid,jsonb),public.admin_plus_draw(text,uuid,jsonb) to authenticated;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('naturecare-plus-draw','* * * * *','select naturecare_private.plus_draw_tick()');
  end if;
end $$;
notify pgrst,'reload schema';
