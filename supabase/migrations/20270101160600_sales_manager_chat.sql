-- Private one-to-one messages in the live team hierarchy. No body is published to Realtime,
-- the console or a generic notification channel. An app reads its own inbox with a fresh role check.
begin;
set local lock_timeout = '5s';

create table naturecare_private.sales_chat_periods (
  team_id uuid primary key references public.sales_teams(id) on delete cascade,
  period_id uuid not null default gen_random_uuid()
);
create table naturecare_private.sales_chat_messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  period_id uuid not null,
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  body text not null check (length(body) between 1 and 1500),
  created_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz,
  unique(sender, request_id),
  check(sender <> recipient)
);
create index sales_chat_thread on naturecare_private.sales_chat_messages
  (team_id, period_id, least(sender,recipient), greatest(sender,recipient), seq desc);
create index sales_chat_new on naturecare_private.sales_chat_messages(recipient,team_id,period_id,sender,seq)
  where seen_at is null;
create index sales_chat_received on naturecare_private.sales_chat_messages(recipient, seq desc);
create index sales_chat_sent on naturecare_private.sales_chat_messages(sender,created_at desc);
alter table naturecare_private.sales_chat_periods enable row level security;
alter table naturecare_private.sales_chat_messages enable row level security;
revoke all on naturecare_private.sales_chat_periods,naturecare_private.sales_chat_messages
  from public, anon, authenticated, service_role;
revoke all on sequence naturecare_private.sales_chat_messages_seq_seq from public, anon, authenticated, service_role;

-- Existing teams start in period team_id. A change of assignment or deactivation ends it.
-- Putting the same two people back on the team later must not reopen an earlier conversation.
create function naturecare_private.sales_chat_new_period() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into naturecare_private.sales_chat_periods(team_id) values (new.id)
  on conflict(team_id) do update set period_id = excluded.period_id;
  return new;
end $$;
revoke all on function naturecare_private.sales_chat_new_period() from public, anon, authenticated, service_role;
create trigger sales_chat_new_period after update on public.sales_teams for each row
  when ((old.active, old.supervisor_auth_id, old.manager_id, old.deputy_id)
    is distinct from (new.active, new.supervisor_auth_id, new.manager_id, new.deputy_id))
  execute function naturecare_private.sales_chat_new_period();

-- Only the supervisor, the team's assigned sales manager and that manager's appointed
-- general can participate. Each pair has its own thread, never a three-person group.
create function naturecare_private.sales_chat_peers(p_me uuid, p_only uuid default null)
returns table(team_id uuid, team_name text, epoch uuid, peer uuid, peer_name text, peer_role text)
language sql stable security definer set search_path = '' as $$
  with teams as (
    select t.team_id, t.team_name, t.supervisor_id, t.manager_id,
      case when m.general_id = a.deputy_id then m.general_id end as general_id, coalesce(e.period_id,t.team_id) as epoch
    from naturecare_private.sales_workspace_teams(p_me,naturecare_private.sales_workspace_role(p_me)) t
    join public.sales_teams a on a.id = t.team_id
    left join naturecare_private.sales_profiles m on m.user_id = t.manager_id
    left join naturecare_private.sales_chat_periods e on e.team_id = t.team_id
    where p_only is null or t.team_id = p_only
  ), candidates as materialized (
    select t.team_id, t.team_name, t.epoch, s.user_id, s.name,
      case when s.user_id = t.supervisor_id then 'supervisor'
        when title.general_id is null then 'general' else 'manager' end as role
    from teams t
    join naturecare_private.staff_accounts s on s.user_id in (t.supervisor_id,t.manager_id,t.general_id)
    left join naturecare_private.sales_profiles title on title.user_id = s.user_id
    where s.user_id <> p_me and (
      (s.user_id = t.supervisor_id and s.role = 'supervisor')
      or (s.role = 'manager' and title.user_id is not null
        and (s.user_id <> t.general_id or t.general_id is null or title.general_id is null)))
  ), allowed as materialized (
    select u.user_id from (select distinct c.user_id from candidates c) u
    where naturecare_private.leader_account_ok(u.user_id)
      and not exists (select 1 from public.subscription_owners o where o.user_id = u.user_id)
  )
  select c.team_id, c.team_name, c.epoch, c.user_id, c.name, c.role
  from candidates c join allowed a on a.user_id = c.user_id
$$;

create function naturecare_private.sales_chat_epoch(p_me uuid, p_team uuid, p_peer uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare result uuid;
begin
  if p_team is not null and p_peer is not null then
    select p.epoch into result from naturecare_private.sales_chat_peers(p_me,p_team) p where p.peer = p_peer;
  end if;
  if result is null then raise exception 'المحادثة غير متاحة' using errcode = '42501'; end if;
  return result;
end $$;

create function naturecare_private.sales_chat_message(m naturecare_private.sales_chat_messages, p_me uuid)
returns jsonb language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'mine', m.sender = p_me, 'at', m.created_at,
    'body', m.body, 'read', m.seen_at is not null)
$$;
revoke all on function naturecare_private.sales_chat_peers(uuid,uuid),
  naturecare_private.sales_chat_epoch(uuid,uuid,uuid),
  naturecare_private.sales_chat_message(naturecare_private.sales_chat_messages,uuid)
  from public, anon, authenticated, service_role;

create function public.sales_chat_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); answer jsonb;
begin
  with peers as materialized (
    select * from naturecare_private.sales_chat_peers(me)
  ), counts as (
    select m.team_id,m.period_id,m.sender,count(*) as n
    from naturecare_private.sales_chat_messages m where m.recipient = me and m.seen_at is null
    group by m.team_id,m.period_id,m.sender
  )
  select jsonb_build_object('unread',coalesce(sum(c.n),0),'threads',coalesce(jsonb_agg(
    jsonb_build_object('teamId',p.team_id,'teamName',p.team_name,'peerId',p.peer,
      'name',p.peer_name,'role',p.peer_role,'unread',coalesce(c.n,0),'last',x.message)
    order by x.seq desc nulls last, p.team_name,p.team_id,p.peer), '[]'::jsonb))
  into answer from peers p
  left join counts c on c.team_id = p.team_id and c.period_id = p.epoch and c.sender = p.peer
  left join lateral (
    select m.seq, naturecare_private.sales_chat_message(m,me) as message
    from naturecare_private.sales_chat_messages m
    where m.team_id = p.team_id and m.period_id = p.epoch
      and least(m.sender,m.recipient) = least(me,p.peer)
      and greatest(m.sender,m.recipient) = greatest(me,p.peer)
    order by m.seq desc limit 1
  ) x on true;
  return answer;
end $$;

create function public.sales_chat_thread(p_team uuid, p_peer uuid, p_before uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  epoch uuid := naturecare_private.sales_chat_epoch(me,p_team,p_peer);
  boundary bigint;
  answer jsonb;
begin
  if p_before is not null then
    select m.seq into boundary from naturecare_private.sales_chat_messages m
    where m.id=p_before and m.team_id=p_team and m.period_id=epoch
      and least(m.sender,m.recipient)=least(me,p_peer) and greatest(m.sender,m.recipient)=greatest(me,p_peer);
    if not found then raise exception 'حدّثي المحادثة أولاً'; end if;
  end if;
  with recent as materialized (
    select m.seq, m.id, naturecare_private.sales_chat_message(m,me) as message
    from naturecare_private.sales_chat_messages m
    where m.team_id=p_team and m.period_id=epoch
      and least(m.sender,m.recipient)=least(me,p_peer) and greatest(m.sender,m.recipient)=greatest(me,p_peer)
      and (boundary is null or m.seq < boundary) order by m.seq desc limit 41
  ), page as (select * from recent order by seq desc limit 40)
  select jsonb_build_object('period',epoch,'teamName',(select name from public.sales_teams where id=p_team),
    'rows',coalesce(jsonb_agg(message order by seq),'[]'::jsonb),
    'next',case when (select count(*) from recent)>40 then (array_agg(id order by seq))[1] end)
  into answer from page;
  return answer;
end $$;

create function public.sales_chat_send(p_team uuid, p_peer uuid, p_body text, p_request uuid, p_period uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  msg text := btrim(p_body,E' \r\n\t');
  epoch uuid;
  sent naturecare_private.sales_chat_messages;
begin
  if p_request is null or msg is null or length(msg) not between 1 and 1500 or msg !~ '[^[:space:]]'
    then raise exception 'أدخلي رسالة من ١ إلى ١٥٠٠ حرف'; end if;
  -- Lock the assignment against a simultaneous transfer, then recheck authorization in that period.
  perform 1 from public.sales_teams t where t.id=p_team and me in (t.supervisor_auth_id,t.manager_id,t.deputy_id)
    for share;
  if not found then raise exception 'المحادثة غير متاحة' using errcode = '42501'; end if;
  epoch := naturecare_private.sales_chat_epoch(me,p_team,p_peer);
  if p_period is not null and p_period <> epoch then raise exception 'تغيّر ارتباط الفريق، افتحي المحادثة من جديد' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(61640,hashtext(me::text));
  select * into sent from naturecare_private.sales_chat_messages m where m.sender=me and m.request_id=p_request;
  if found then
    if (sent.team_id,sent.period_id,sent.recipient,sent.body) is distinct from (p_team,epoch,p_peer,msg)
      then raise exception 'مفتاح إرسال مستخدم'; end if;
  else
    if (select count(*) from naturecare_private.sales_chat_messages m
      where m.sender=me and m.created_at > clock_timestamp() - interval '1 minute') >= 20
      then raise exception 'تمهّلي دقيقة قبل إرسال المزيد'; end if;
    -- Serialize both send directions so that a page watermark never skips a later commit.
    perform pg_advisory_xact_lock(61641,hashtext(epoch::text));
    insert into naturecare_private.sales_chat_messages(team_id,period_id,sender,recipient,request_id,body)
    values(p_team,epoch,me,p_peer,p_request,msg) returning * into sent;
  end if;
  return naturecare_private.sales_chat_message(sent,me);
end $$;

create function public.sales_chat_read(p_team uuid,p_peer uuid,p_through uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  epoch uuid;
  boundary bigint;
  n integer;
begin
  perform 1 from public.sales_teams t where t.id=p_team and me in (t.supervisor_auth_id,t.manager_id,t.deputy_id)
    for share;
  if not found then raise exception 'المحادثة غير متاحة' using errcode = '42501'; end if;
  epoch := naturecare_private.sales_chat_epoch(me,p_team,p_peer);
  select m.seq into boundary from naturecare_private.sales_chat_messages m
  where m.id=p_through and m.team_id=p_team and m.period_id=epoch
    and least(m.sender,m.recipient)=least(me,p_peer) and greatest(m.sender,m.recipient)=greatest(me,p_peer);
  if not found then raise exception 'حدّثي المحادثة أولاً'; end if;
  update naturecare_private.sales_chat_messages m set seen_at=clock_timestamp()
  where m.team_id=p_team and m.period_id=epoch and m.recipient=me and m.sender=p_peer
    and m.seq<=boundary and m.seen_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.sales_chat_inbox(), public.sales_chat_thread(uuid,uuid,uuid),
  public.sales_chat_send(uuid,uuid,text,uuid,uuid), public.sales_chat_read(uuid,uuid,uuid) from public, anon;
grant execute on function public.sales_chat_inbox(), public.sales_chat_thread(uuid,uuid,uuid),
  public.sales_chat_send(uuid,uuid,text,uuid,uuid), public.sales_chat_read(uuid,uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
