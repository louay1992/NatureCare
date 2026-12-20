-- Team chat on Realtime (PR C1; spec C1.2, 1.2a, 1.3 and 1.9 with both review resolutions). Built on the shared signal
-- core (20261220100000). Rollback: docs/verification/team-chat-realtime-rollback.sql.
--
-- 1. Same rule, no race. team_conversation's eligibility statement stays the supervisor workspace's statement
--    (20261215021000) verbatim, `for share of t,m,mp,mk,a` included, whenever the call writes (a message or read marks),
--    so a concurrent transfer or revoke is still re-checked. A pure read runs the same text without the lock clause (no
--    shared-row lock churn for catch-ups). A test diffs the two texts against the original. The body moves to the private
--    naturecare_private.team_conversation_page (one extra argument, p_after); public.team_conversation keeps its
--    signature, grants and error texts and calls it.
-- 2. One sequence per room. naturecare_private.team_room_seq is bumped inside the send or read-mark transaction (after
--    the eligibility lock, N16); its row lock is held to commit, so the sequence follows commit order per room. Messages
--    carry seq (at insert) and read_seq (when a read mark changes them). The delta read (p_after = the client's last
--    room sequence) returns only messages with seq or read_seq above it, so a client repairs any gap with one read.
--    Every page returns the room sequence, the topic, and the caller's own client_key on her own messages.
-- 3. Signals, statement-level, through the outbox: team:<room> {message,id,seq} per new message, {read,id,read_seq} per
--    read mark (more than ten → one lane), and `access` to the OLD room whenever a membership, a period, a team, a
--    marketer or a supervisor's staff role changes in a way that moves or closes the room.
-- 4. The rule for Realtime joins: team_room_allowed (called only by public.live_topic_allowed and
--    public.live_presence_allowed) answers exactly what the RPC answers: the marketer's own room through team_room_of (the
--    non-locking twin of the RPC's statement), the supervisor's rooms through one set-based query. A manager acting as a
--    supervisor stays outside, as in the RPC (D6).
-- 5. team_chat gains p_after (dropped and re-created, grants re-applied; older apps call it by name without it) and the
--    per-family switch `live`; online is a 45-second lease, in team_chat and team_chat_leave alike.
-- 6. naturecare_private.team_member_left(membership, team) is a no-op hook point that the team-change triggers call, so the
--    team groups (C3) can remove a marketer who left her team in the same transaction.
begin;

-- The per-family switch (rev 4, N1): one private row; every read RPC returns it; off = clients of that family do not
-- join and poll at their fallback period, and its triggers send nothing. Captains are never switched here.
create table naturecare_private.live_switches (
  id boolean primary key default true check (id),
  team boolean not null default true,
  chat boolean not null default true,
  groups boolean not null default true,
  seller boolean not null default true
);
alter table naturecare_private.live_switches enable row level security;
revoke all on table naturecare_private.live_switches from public, anon, authenticated;
insert into naturecare_private.live_switches default values;

create function naturecare_private.live_on(p_family text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select case p_family when 'team' then s.team when 'chat' then s.chat when 'group' then s.groups
    when 'seller' then s.seller end from naturecare_private.live_switches s), true)
$$;
revoke all on function naturecare_private.live_on(text) from public, anon, authenticated;

create function naturecare_private.live_families() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('team', s.team, 'chat', s.chat, 'group', s.groups, 'seller', s.seller)
    from naturecare_private.live_switches s), '{"team":true,"chat":true,"group":true,"seller":true}'::jsonb)
$$;
revoke all on function naturecare_private.live_families() from public, anon, authenticated;

-- The room sequence. Named `thread` like team_messages.thread (the plpgsql bodies already use a `room` variable).
create table naturecare_private.team_room_seq (
  thread text primary key,
  seq bigint not null check (seq > 0)
);
alter table naturecare_private.team_room_seq enable row level security;
revoke all on table naturecare_private.team_room_seq from public, anon, authenticated;

alter table naturecare_private.team_messages add column seq bigint, add column read_seq bigint;
-- Backfill (development data only): existing messages numbered by (created_at, id) per room.
update naturecare_private.team_messages m set seq = x.n
  from (select id, row_number() over (partition by thread order by created_at, id) n from naturecare_private.team_messages) x
  where x.id = m.id;
insert into naturecare_private.team_room_seq(thread, seq)
  select thread, max(seq) from naturecare_private.team_messages group by thread;
alter table naturecare_private.team_messages alter column seq set not null;
create unique index team_message_seq on naturecare_private.team_messages(thread, seq);
create index team_message_read_seq on naturecare_private.team_messages(thread, read_seq) where read_seq is not null;

-- C3 hook point: a marketer left her team (transfer, revoke, deactivation). A no-op in C1.
create function naturecare_private.team_member_left(p_membership uuid, p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  null;
end $$;
revoke all on function naturecare_private.team_member_left(uuid, uuid) from public, anon, authenticated;

-- The conversation, read and written. The eligibility statement is 20261215021000's, verbatim; see note 1.
create function naturecare_private.team_conversation_page(p_team uuid, p_member uuid, p_thread text, p_before uuid,
  p_seen uuid[], p_body text, p_key uuid, p_after bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); mine uuid := naturecare_private.member_id();
  member uuid := coalesce(mine,p_member); peer text; room text; team uuid; leader uuid;
  sent naturecare_private.team_messages; cursor_at timestamptz; rows jsonb;
  msg text := btrim(p_body,E' \r\n\t'); s bigint; is_delta boolean := false; room_seq bigint; after_seq bigint := p_after;
begin
  if me is null or member is null or (mine is not null and (p_member is not null or p_team is not null)) then
    raise exception 'المحادثة غير متاحة'; end if;
  if cardinality(p_seen)>50 then raise exception 'حدّثي المحادثة'; end if;
  if p_body is not null or cardinality(p_seen)>0 then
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
  else
  select t.id,t.supervisor_auth_id,case when mine is null then m.name else a.name end,
    md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id))
  into team,leader,peer,room from public.marketer_memberships m
    join public.sales_teams t on t.id=m.team_id and t.active
    join public.marketers mk on mk.id=m.marketer_id and mk.active
    join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id and a.role='supervisor'
    join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
  where m.id=member and m.status='approved' and m.auth_user_id is not null
    and ((mine is null and t.supervisor_auth_id=me and t.id=p_team) or (mine=m.id and m.auth_user_id=me));
  end if;
  -- team_chat only (it sets naturecare.team_chat_follow for its own call): a read with a room she was in but no longer
  -- has (a transfer, a relink, a supervisor change; her presence row there proves she was in it) answers her current
  -- room in full, with its topic, so the client moves there (rev 4, N7; review C1-R2). Anyone else's room stays refused,
  -- and so does any send: a message never lands in a room the sender did not see. Read marks only ever touch messages
  -- of the current room. public.team_conversation and its callers (team_chat_orders) keep the strict equality.
  if room is null or not naturecare_private.supervisor_storefront_enabled(leader)
    or (p_thread is not null and p_thread<>room and (p_body is not null
      or coalesce(current_setting('naturecare.team_chat_follow', true),'')<>'on'
      or not exists(select 1 from naturecare_private.team_chat_presence pr where pr.thread=p_thread and pr.actor=me)))
  then raise exception 'المحادثة غير متاحة'; end if;
  if p_thread is not null and p_thread<>room then after_seq := null; end if;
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
      -- The room's sequence row, locked to commit: the sequence follows commit order in this room.
      insert into naturecare_private.team_room_seq as q(thread,seq) values(room,1)
        on conflict(thread) do update set seq=q.seq+1 returning q.seq into s;
      insert into naturecare_private.team_messages(thread,sender,client_key,body,seq) values(room,me,p_key,msg,s) returning * into sent;
      if mine is null then
        insert into naturecare_private.marketer_notices(id,member_id,kind,title,body,chat_thread)
          values(sent.id,member,'system','رسالة من مشرفة الفريق','افتحي المحادثة لقراءة الرسالة.',room);
      else
        insert into naturecare_private.leader_notices(id,user_id,kind,title,body,team_id,ref_id,chat_thread)
          values(sent.id,leader,'team_message','رسالة من مسوّقة في فريقكِ','افتحي المحادثة لقراءة الرسالة.',team,member,room);
      end if;
    end if;
  end if;
  -- A notification read is separate from the recipient actually seeing a message. A read mark that changes nothing
  -- takes no sequence number and sends no signal.
  if cardinality(p_seen)>0 then
    if exists(select 1 from naturecare_private.team_messages
      where thread=room and sender<>me and id=any(p_seen) and read_at is null) then
      insert into naturecare_private.team_room_seq as q(thread,seq) values(room,1)
        on conflict(thread) do update set seq=q.seq+1 returning q.seq into s;
      update naturecare_private.team_messages set read_at=clock_timestamp(),read_seq=s
        where thread=room and sender<>me and id=any(p_seen) and read_at is null;
    end if;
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
  -- The room sequence BEFORE the messages are read: each statement of this function takes a new snapshot, and a pure read
  -- holds no lock, so a send that commits between the two statements must not make the page claim a sequence whose
  -- message it does not hold (review C1-R1). A message and its sequence commit together, so the later message
  -- statement always covers this value; a writer holds the row lock and reads its own number.
  room_seq := coalesce((select q.seq from naturecare_private.team_room_seq q where q.thread=room),0);
  -- The delta read: what changed after the client's last room sequence. More than a page of changes → the full page.
  if after_seq is not null and p_before is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'mine',x.sender=me,'at',x.created_at,
      'read',x.read_at is not null,'body',x.body,'seq',x.seq,'key',case when x.sender=me then x.client_key end)
      order by x.created_at desc,x.id desc),'[]'::jsonb),count(*)<=50
    into rows,is_delta from (select * from naturecare_private.team_messages where thread=room
      and (seq>after_seq or read_seq>after_seq) order by seq desc limit 51) x;
  end if;
  if not is_delta then
    select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'mine',x.sender=me,'at',x.created_at,
      'read',x.read_at is not null,'body',x.body,'seq',x.seq,'key',case when x.sender=me then x.client_key end)
      order by x.created_at desc,x.id desc),'[]'::jsonb)
    into rows from (select * from naturecare_private.team_messages where thread=room
      and (p_before is null or (created_at,id)<(cursor_at,p_before)) order by created_at desc,id desc limit 50) x;
  end if;
  return jsonb_build_object('thread',room,'name',peer,'messages',rows,'topic','team:'||room,'delta',is_delta,
    'seq',room_seq);
end $$;
revoke all on function naturecare_private.team_conversation_page(uuid,uuid,text,uuid,uuid[],text,uuid,bigint)
  from public, anon, authenticated;

create or replace function public.team_conversation(p_team uuid default null,p_member uuid default null,p_thread text default null,
  p_before uuid default null,p_seen uuid[] default null,p_body text default null,p_key uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return naturecare_private.team_conversation_page(p_team,p_member,p_thread,p_before,p_seen,p_body,p_key,null);
end $$;

-- The non-locking twin of the RPC's statement (same predicates), for the Realtime rule only. Null when no room.
create function naturecare_private.team_room_of(p_me uuid, p_mine uuid, p_team uuid, p_member uuid) returns text
language sql stable security definer set search_path = '' as $$
  select x.room from (
    select t.supervisor_auth_id leader, md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id)) room
    from public.marketer_memberships m
      join public.sales_teams t on t.id=m.team_id and t.active
      join public.marketers mk on mk.id=m.marketer_id and mk.active
      join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id and a.role='supervisor'
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
    where m.id=coalesce(p_mine,p_member) and m.status='approved' and m.auth_user_id is not null
      and ((p_mine is null and t.supervisor_auth_id=p_me and t.id=p_team) or (p_mine=m.id and m.auth_user_id=p_me))
  ) x where naturecare_private.supervisor_storefront_enabled(x.leader)
$$;
revoke all on function naturecare_private.team_room_of(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- Replaces the signal core's placeholder. Only the two public wrappers call it, with the room parsed from the topic.
create or replace function naturecare_private.team_room_allowed(p_room text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); mine uuid;
begin
  if me is null or p_room is null then return false; end if;
  mine := naturecare_private.member_id();
  if mine is not null then
    return coalesce(naturecare_private.team_room_of(me, mine, null, null) = p_room, false);
  end if;
  -- A supervisor: one set-based query over her active teams and their approved members in open periods.
  return coalesce(naturecare_private.supervisor_storefront_enabled(me) and exists (
    select 1 from public.sales_teams t
      join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id and a.role='supervisor'
      join public.marketer_memberships m on m.team_id=t.id and m.status='approved' and m.auth_user_id is not null
      join public.marketers mk on mk.id=m.marketer_id and mk.active
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
    where t.supervisor_auth_id=me and t.active
      and md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id))=p_room), false);
end $$;
revoke all on function naturecare_private.team_room_allowed(text) from public, anon, authenticated;

-- Signals. Statement-level, transition tables, through the outbox only.
create function naturecare_private.team_rt_team_messages_ins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||n.thread, 'message', n.id, n.seq) from new_rows n;
  return null;
end $$;
create function naturecare_private.team_rt_team_messages_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||n.thread, 'read', n.id, n.read_seq)
    from new_rows n join old_rows o on o.id=n.id
    where n.read_seq is not null and n.read_seq is distinct from o.read_seq;
  return null;
end $$;

-- `access` to the OLD room (computed from the old row), revision 0: the client re-reads and learns whether it may stay.
create function naturecare_private.team_rt_memberships_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.team_member_left(o.id, o.team_id)
    from old_rows o join new_rows n on n.id=o.id
    where o.status='approved' and (n.status<>'approved' or n.team_id<>o.team_id);
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',t.id,t.supervisor_auth_id,o.id,o.auth_user_id,mp.id)),
      'access', null, 0)
    from old_rows o join new_rows n on n.id=o.id
      join public.sales_teams t on t.id=o.team_id
      -- A period ended earlier in this transaction (the transfer path ends it first) still names the old room.
      join naturecare_private.membership_periods mp on mp.member_id=o.id and mp.team_id=o.team_id
        and (mp.ended_at is null or mp.ended_at>=now())
    where o.status='approved' and o.auth_user_id is not null
      and (n.status<>'approved' or n.team_id<>o.team_id or n.auth_user_id is distinct from o.auth_user_id
        or n.marketer_id is distinct from o.marketer_id);
  return null;
end $$;

create function naturecare_private.team_rt_periods_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.team_member_left(o.member_id, o.team_id)
    from old_rows o join new_rows n on n.id=o.id
    where o.ended_at is null and (n.ended_at is not null or n.team_id<>o.team_id or n.member_id<>o.member_id);
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,o.id)),
      'access', null, 0)
    from old_rows o join new_rows n on n.id=o.id
      join public.marketer_memberships m on m.id=o.member_id and m.auth_user_id is not null
      join public.sales_teams t on t.id=o.team_id
    where o.ended_at is null and (n.ended_at is not null or n.team_id<>o.team_id or n.member_id<>o.member_id);
  return null;
end $$;

-- A new period: the member's periods that ended in this transaction lose their rooms (usually already signalled by the
-- period update; the outbox dedupes).
create function naturecare_private.team_rt_periods_ins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,p.id)),
      'access', null, 0)
    from new_rows n
      join naturecare_private.membership_periods p on p.member_id=n.member_id and p.id<>n.id and p.ended_at>=now()
      join public.marketer_memberships m on m.id=p.member_id and m.auth_user_id is not null
      join public.sales_teams t on t.id=p.team_id;
  return null;
end $$;

-- A supervisor change or a stopped team: every room of the team under its OLD supervisor. Above the outbox's caps the
-- rest of the rooms simply go silent (their hash changed); clients learn on their next safety read.
create function naturecare_private.team_rt_teams_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',o.id,o.supervisor_auth_id,m.id,m.auth_user_id,mp.id)),
      'access', null, 0)
    from old_rows o join new_rows n on n.id=o.id
      join public.marketer_memberships m on m.team_id=o.id and m.status='approved' and m.auth_user_id is not null
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=o.id and mp.ended_at is null
    where n.supervisor_auth_id is distinct from o.supervisor_auth_id or (o.active and not n.active);
  return null;
end $$;

create function naturecare_private.team_rt_marketers_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.team_member_left(m.id, m.team_id)
    from old_rows o join new_rows n on n.id=o.id
      join public.marketer_memberships m on m.marketer_id=o.id and m.status='approved'
    where o.active and not n.active;
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id)),
      'access', null, 0)
    from old_rows o join new_rows n on n.id=o.id
      join public.marketer_memberships m on m.marketer_id=o.id and m.status='approved' and m.auth_user_id is not null
      join public.sales_teams t on t.id=m.team_id
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
    where o.active and not n.active;
  return null;
end $$;

create function naturecare_private.team_rt_staff_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('team') then return null; end if;
  perform naturecare_private.live_enqueue('team:'||md5(concat_ws('/',t.id,t.supervisor_auth_id,m.id,m.auth_user_id,mp.id)),
      'access', null, 0)
    from old_rows o join new_rows n on n.user_id=o.user_id
      join public.sales_teams t on t.supervisor_auth_id=o.user_id
      join public.marketer_memberships m on m.team_id=t.id and m.status='approved' and m.auth_user_id is not null
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
    where o.role='supervisor' and n.role<>'supervisor';
  return null;
end $$;

revoke all on function naturecare_private.team_rt_team_messages_ins(), naturecare_private.team_rt_team_messages_upd(),
  naturecare_private.team_rt_memberships_upd(), naturecare_private.team_rt_periods_upd(),
  naturecare_private.team_rt_periods_ins(), naturecare_private.team_rt_teams_upd(),
  naturecare_private.team_rt_marketers_upd(), naturecare_private.team_rt_staff_upd() from public, anon, authenticated;

create trigger team_rt_team_messages_ins after insert on naturecare_private.team_messages
  referencing new table as new_rows for each statement execute function naturecare_private.team_rt_team_messages_ins();
create trigger team_rt_team_messages_upd after update on naturecare_private.team_messages
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_team_messages_upd();
create trigger team_rt_memberships_upd after update on public.marketer_memberships
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_memberships_upd();
create trigger team_rt_periods_upd after update on naturecare_private.membership_periods
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_periods_upd();
create trigger team_rt_periods_ins after insert on naturecare_private.membership_periods
  referencing new table as new_rows for each statement execute function naturecare_private.team_rt_periods_ins();
create trigger team_rt_teams_upd after update on public.sales_teams
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_teams_upd();
create trigger team_rt_marketers_upd after update on public.marketers
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_marketers_upd();
create trigger team_rt_staff_upd after update on naturecare_private.staff_accounts
  referencing old table as old_rows new table as new_rows for each statement
  execute function naturecare_private.team_rt_staff_upd();

-- team_chat with the delta read (p_after) and the per-family switch; online is a 45-second lease. Otherwise the chat
-- context's (20261215021100) body unchanged.
drop function public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[]);
create function public.team_chat(p_team uuid,p_member uuid,p_thread text,p_visit uuid,
  p_before uuid default null,p_seen uuid[] default null,p_body text default null,
  p_key uuid default null,p_order uuid default null,p_receipts uuid[] default null,p_after bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); member uuid := coalesce(naturecare_private.member_id(),p_member);
  page jsonb; room text; peer_seen timestamptz; online boolean; messages jsonb;
  replay naturecare_private.team_messages;
begin
  if me is null or p_visit is null then raise exception 'المحادثة غير متاحة'; end if;
  if p_order is not null and p_body is null then raise exception 'راجعي الرسالة ثم أعيدي المحاولة'; end if;
  if p_body is not null then
    -- Share the original send lock, including retries from older clients.
    perform pg_advisory_xact_lock(61520,hashtext(me::text));
    select * into replay from naturecare_private.team_messages where sender=me and client_key=p_key;
    if found and replay.order_ref is distinct from p_order then raise exception 'مفتاح إرسال مستخدم'; end if;
  end if;
  -- Only this call may follow her to her current room (review C1-R2); the setting is cleared right after it.
  perform set_config('naturecare.team_chat_follow','on',true);
  page:=naturecare_private.team_conversation_page(p_team,p_member,p_thread,p_before,p_seen,p_body,p_key,p_after);
  perform set_config('naturecare.team_chat_follow','',true);
  room:=page->>'thread';
  if p_order is not null and replay.id is null then
    -- Any refusal rolls back the message and its generic notice, too.
    if not exists(select 1 from naturecare_private.team_chat_sales where membership_id=member and id=p_order) then
      raise exception 'الطلب غير متاح في هذه المحادثة'; end if;
    update naturecare_private.team_messages set order_ref=p_order
      where sender=me and client_key=p_key and thread=room;
  end if;
  insert into naturecare_private.team_chat_presence as cur(thread,actor,visit,seen_at,active)
    values(room,me,p_visit,clock_timestamp(),true)
  on conflict(thread,actor) do update set visit=excluded.visit,seen_at=excluded.seen_at,active=true
    where not cur.active or cur.visit<>excluded.visit or cur.seen_at<excluded.seen_at-interval '4 seconds';
  select seen_at,active and seen_at>=clock_timestamp()-interval '45 seconds'
    into peer_seen,online from naturecare_private.team_chat_presence where thread=room and actor<>me;
  select coalesce(jsonb_agg(x.val || jsonb_build_object('readAt',m.read_at,'order',
    case when o.id is not null then jsonb_build_object('id',o.id,'no',o.order_no,'status',o.status,'customer',o.customer_name) end)
      order by x.pos),'[]'::jsonb) into messages
    from jsonb_array_elements(page->'messages') with ordinality x(val,pos)
    join naturecare_private.team_messages m on m.id=(x.val->>'id')::uuid and m.thread=room
    left join naturecare_private.team_chat_sales o on o.membership_id=member and o.id=m.order_ref;
  -- A person may be reading older pages. Refresh only outgoing bubbles visible
  -- there, without acknowledging anything on behalf of the other participant.
  return page||jsonb_build_object('messages',messages,'online',coalesce(online,false),'lastSeen',peer_seen,
    'live',naturecare_private.live_families(),
    'receipts',(select jsonb_object_agg(id::text,read_at) from naturecare_private.team_messages
      where thread=room and sender=me and read_at is not null and id=any(p_receipts[1:50])));
end $$;
revoke all on function public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[],bigint) from public,anon;
grant execute on function public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[],bigint) to authenticated;

-- A delayed disconnect from an older sheet must not mark a newer visit offline. Aligned to the 45-second lease.
create or replace function public.team_chat_leave(p_thread text,p_visit uuid)
returns void language sql security definer set search_path = '' as $$
  update naturecare_private.team_chat_presence set active=false,seen_at=clock_timestamp()
  where thread=p_thread and actor=naturecare_private.sales_actor() and visit=p_visit and active
    and seen_at>=clock_timestamp()-interval '45 seconds'
$$;

notify pgrst, 'reload schema';
commit;
