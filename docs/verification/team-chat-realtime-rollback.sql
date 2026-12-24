-- Rollback of the team chat Realtime migrations (PR C1): 20261220100000_live_signal_core.sql and the C1 migrations
-- after it. Run only on the owner's decision, through the normal md5-guarded path; tested on PGlite by
-- tests/chat/team-chat-realtime-rollback.test.cjs. Sections run newest migration first; each later C1 migration adds its
-- section above the signal core's.
--
-- After it, apps find no live channel rule and fall back to their earlier polling; the captain's Realtime is exactly as
-- its own migration (20261220090000) left it: its two restrictive policies are put back with their original text.
-- Nothing in the supabase_realtime publication is touched (C1 added nothing to it). The ledger rows of the four C1
-- versions are removed at the end. tests/chat/team-chat-rollback-calls.test.cjs runs it on a database with C1 data and
-- checks that the old calls still work. It also runs where only some of the four were applied (newest first, without a
-- gap), down to the signal core alone: every section only drops what exists or puts back the earlier text.
begin;

-- 20261224040000_console_live_signals.sql is built on this signal core: its triggers on the orders call live_enqueue, so
-- removing the core under them would stop every order write.
do $$
begin
  if exists (select 1 from pg_catalog.pg_trigger where tgname = 'console_rt_orders_upd' and not tgisinternal) then
    raise exception 'run docs/verification/console-realtime-rollback.sql first';
  end if;
end $$;

-- 20261220100300_express_areas_next_change.sql
-- express_areas back to the Express delivery migration (20261216190000) verbatim; grants are kept by create or replace.
create or replace function public.express_areas() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(p.area,jsonb_build_object('rural',p.rural,'minutes',p.duration,'factor',p.factor,
 'updated',p.updated,'messages',p.messages,'available',e.area_id is not null)),'{}')
 from naturecare_private.express_policy p join public.delivery_areas a on a.id=p.area and a.active and a.fulfillment_mode='delivery'
 left join (select distinct area_id from naturecare_private.express_available()) e on e.area_id=p.area
 where public.current_business_auth_id() is not null
$$;

-- 20261220100200_seller_live_express.sql
-- The seller triggers and their functions, then express_my_order back to the Express delivery migration verbatim.
drop trigger if exists seller_rt_express_contract_upd on naturecare_private.express_contract;
drop trigger if exists seller_rt_express_events_ins on naturecare_private.express_events;
drop trigger if exists seller_rt_orders_upd on public.orders;
drop function if exists naturecare_private.seller_rt_express_contract();
drop function if exists naturecare_private.seller_rt_express_events();
drop function if exists naturecare_private.seller_rt_orders();
create or replace function public.express_my_order(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'number',o.order_no,'response',naturecare_private.express_reply(x,o.status::text),'total',o.total,'fee',o.delivery_fee,'phase',x.phase,'due',x.due,'approval',x.approval,'dispute',x.dispute,'payer',x.payer,'extra',x.extra,'applied',x.applied,
    'cover',x.cover,'can_cover',o.payment_method='cash' and x.cover=0 and o.reward_voucher is null and x.departed is null
      and o.status in ('new','assigned') and x.phase in ('regular','offered','accepted') and x.approval='dispute' and jsonb_array_length(x.dispute->'issues')=0,
    'profit',case when x.phase in ('completed','returned') then
      (select coalesce(sum(e.amount),0) from naturecare_private.ledger_entries e where e.order_id=x.id and e.user_id=x.seller
       and e.role in ('marketer','supervisor_sale') and e.kind in ('order_profit','order_return'))
      else (select coalesce(sum(amount),0) from naturecare_private.order_share_participants(o.id) where user_id=x.seller and role in ('marketer','supervisor_sale')) end)
 from naturecare_private.express_contract x join public.orders o on o.id=x.id
 where x.id=p_order and x.seller=public.current_business_auth_id()
$$;


-- 20261220100100_team_chat_realtime.sql
-- Triggers and their functions first, then the RPCs back to the supervisor workspace (20261215021000) and the chat
-- context (20261215021100) verbatim, then the sequence and the switches. team_room_allowed goes back to the signal core's
-- placeholder (the core's own section below drops it).
drop trigger if exists team_rt_team_messages_ins on naturecare_private.team_messages;
drop trigger if exists team_rt_team_messages_upd on naturecare_private.team_messages;
drop trigger if exists team_rt_memberships_upd on public.marketer_memberships;
drop trigger if exists team_rt_periods_upd on naturecare_private.membership_periods;
drop trigger if exists team_rt_periods_ins on naturecare_private.membership_periods;
drop trigger if exists team_rt_teams_upd on public.sales_teams;
drop trigger if exists team_rt_marketers_upd on public.marketers;
drop trigger if exists team_rt_staff_upd on naturecare_private.staff_accounts;
drop function if exists naturecare_private.team_rt_team_messages_ins();
drop function if exists naturecare_private.team_rt_team_messages_upd();
drop function if exists naturecare_private.team_rt_memberships_upd();
drop function if exists naturecare_private.team_rt_periods_upd();
drop function if exists naturecare_private.team_rt_periods_ins();
drop function if exists naturecare_private.team_rt_teams_upd();
drop function if exists naturecare_private.team_rt_marketers_upd();
drop function if exists naturecare_private.team_rt_staff_upd();

create or replace function public.team_conversation(p_team uuid default null,p_member uuid default null,p_thread text default null,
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

drop function if exists public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[],bigint);
-- create or replace: where 20261220100100 never ran (an apply that stopped after the signal core), the ten-argument
-- team_chat of the chat context is still there with this same text, and this leaves it as it is.
create or replace function public.team_chat(p_team uuid,p_member uuid,p_thread text,p_visit uuid,
  p_before uuid default null,p_seen uuid[] default null,p_body text default null,
  p_key uuid default null,p_order uuid default null,p_receipts uuid[] default null)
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
  page:=public.team_conversation(p_team,p_member,p_thread,p_before,p_seen,p_body,p_key);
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
  select seen_at,active and seen_at>=clock_timestamp()-interval '20 seconds'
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
    'receipts',(select jsonb_object_agg(id::text,read_at) from naturecare_private.team_messages
      where thread=room and sender=me and read_at is not null and id=any(p_receipts[1:50])));
end $$;
revoke all on function public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[]) from public,anon;
grant execute on function public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[]) to authenticated;

create or replace function public.team_chat_leave(p_thread text,p_visit uuid)
returns void language sql security definer set search_path = '' as $$
  update naturecare_private.team_chat_presence set active=false,seen_at=clock_timestamp()
  where thread=p_thread and actor=naturecare_private.sales_actor() and visit=p_visit and active
    and seen_at>=clock_timestamp()-interval '20 seconds'
$$;

drop function if exists naturecare_private.team_conversation_page(uuid,uuid,text,uuid,uuid[],text,uuid,bigint);
drop function if exists naturecare_private.team_member_left(uuid, uuid);
drop function if exists naturecare_private.team_room_of(uuid, uuid, uuid, uuid);
create or replace function naturecare_private.team_room_allowed(p_room text) returns boolean
language sql stable security definer set search_path = '' as $$ select false $$;
revoke all on function naturecare_private.team_room_allowed(text) from public, anon, authenticated;
drop index if exists naturecare_private.team_message_seq;
drop index if exists naturecare_private.team_message_read_seq;
alter table naturecare_private.team_messages drop column if exists seq, drop column if exists read_seq;
drop table if exists naturecare_private.team_room_seq;
drop function if exists naturecare_private.live_families();
drop function if exists naturecare_private.live_on(text);
drop table if exists naturecare_private.live_switches;

-- 20261220100000_live_signal_core.sql
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists nc_live_presence on realtime.messages';
    execute 'drop policy if exists nc_live_receive on realtime.messages';
    execute 'drop policy if exists live_receive_only_allowed on realtime.messages';
    execute 'drop policy if exists live_no_client_broadcast on realtime.messages';
    -- The captain's restrictive policies, as 20261220090000 created them, only while its receive policy is there.
    if exists (select 1 from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages'
        and policyname = 'captain_live_receive') then
      execute 'drop policy if exists captain_live_receive_only_own on realtime.messages';
      execute $p$create policy captain_live_receive_only_own on realtime.messages as restrictive for select to anon, authenticated
    using ((select realtime.topic()) not like 'captain:%'
      or (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
      execute 'drop policy if exists captain_live_no_client_send on realtime.messages';
      execute $p$create policy captain_live_no_client_send on realtime.messages as restrictive for insert to anon, authenticated
    with check ((select realtime.topic()) not like 'captain:%')$p$;
    end if;
  end if;
end $$;

drop function if exists public.live_presence_allowed();
drop function if exists public.live_topic_allowed();
drop function if exists naturecare_private.team_room_allowed(text);
drop trigger if exists live_flush_commit on naturecare_private.live_flush;
drop function if exists naturecare_private.live_flush_commit();
drop function if exists naturecare_private.live_enqueue(text, text, uuid, bigint);
drop table if exists naturecare_private.live_flush;
drop function if exists naturecare_private.live_signals_off();

-- The migration ledger: the four C1 versions leave it in the same transaction, so the md5-guarded apply path sees the
-- database exactly as before C1 and can apply the migrations again later. Older versions are not touched. Skipped where
-- the ledger does not exist (PGlite).
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations
      where version in ('20261220100000', '20261220100100', '20261220100200', '20261220100300');
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
