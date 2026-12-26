-- Customer chat notifications (docs/customer-chat-contract.md, "Notifications"), behind
-- customer_chat_settings.notify (default false, apart from `enabled`). Rollback: docs/verification/customer-chat-rollback.sql.
--
-- 1. The customer's web push (20261224050000) gets a kind `chat`: a row names a room instead of an order. A seller's
--    message queues one push per room (a newer one replaces the one still waiting), only while the customer push
--    feature is on and she has a browser that takes chat (`categories.chat`, false until she asks for it: her yes under
--    `orders-v1` names her orders only). The claim
--    checks it again when it is due: chat still on, the room still hers and open, something still unread; it goes out as
--    «NatureCare» / «لديك رسالة جديدة», opening /s/<code>/chat, with an opaque tag. No text, name or product.
-- 2. The seller's bell: one unread notice per room, never one per message, with no name, text or product. A marketer's
--    is a marketer notice (target customer_chat, customer_room set); a supervisor selling from her own store gets a
--    leader notice (kind customer_chat, ref_id the room; supervisor_notice_page gives it the same target), which the existing push_supervisor_notice trigger turns into
--    a phone push «لديكِ إشعار جديد» (only while notify is on, as nothing is queued otherwise).
-- 3. Reading settles both: her read mark drops the push still waiting; the seller's marks the room's notices read.
-- 4. Both run from triggers on the chat tables, after the write, and record any failure in customer_push_errors (its
--    SQLSTATE only) instead of failing the message.
--
-- Locks: the outbox and the marketer notices change shape (a nullable column, a constraint), taken together, each with a
-- wait so short that all three stay under deadlock_timeout (1 s), so a busy moment makes this migration give up with nothing changed, never a sale,
-- and it can simply be run again.

do $$
begin
  set local lock_timeout = '250ms';
  lock table naturecare_private.customer_push_outbox, naturecare_private.marketer_notices,
    naturecare_private.leader_notices in share row exclusive mode;
end $$;

alter table naturecare_private.customer_push_outbox
  alter column order_id drop not null,
  add column room_id uuid references naturecare_private.customer_chat_rooms(id) on delete cascade,
  drop constraint customer_push_outbox_kind_check,
  add constraint customer_push_outbox_kind_check
    check (kind in ('on_the_way', 'missed', 'note', 'appointment', 'delivered', 'cancelled', 'returned', 'chat')),
  add constraint customer_push_outbox_subject check (case when kind = 'chat' then order_id is null and room_id is not null
    else order_id is not null and room_id is null end);
create index customer_push_outbox_room on naturecare_private.customer_push_outbox(room_id) where room_id is not null;

alter table naturecare_private.marketer_notices
  add column customer_room uuid references naturecare_private.customer_chat_rooms(id) on delete cascade;
do $$
declare original text;
begin
  select pg_get_expr(conbin, conrelid) into strict original from pg_constraint
    where conname = 'marketer_notices_target_check' and conrelid = 'naturecare_private.marketer_notices'::regclass;
  execute format('alter table naturecare_private.marketer_notices drop constraint marketer_notices_target_check, '
    'add constraint marketer_notices_target_check check ((%s) or target = %L)', original, 'customer_chat');
end $$;
-- Every notice of a room, read or not: the bell's lookups and the cascade when a room is deleted.
create index marketer_notices_customer_room on naturecare_private.marketer_notices(customer_room, member_id)
  where customer_room is not null;
create index leader_notices_customer_chat on naturecare_private.leader_notices(ref_id, user_id)
  where kind = 'customer_chat' and read_at is null;

create function naturecare_private.customer_chat_notify_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled and notify from naturecare_private.customer_chat_settings), false)
$$;

-- A seller's message: one push waiting per room, for a customer who takes chat on a browser.
create function naturecare_private.customer_chat_push_queue(p_room uuid, p_account uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not coalesce((select enabled from naturecare_private.customer_push_settings), false) then return; end if;
  if not exists (select 1 from naturecare_private.customer_push_subscriptions
    where account_id = p_account and coalesce((categories ->> 'chat')::boolean, false)) then return; end if;
  update naturecare_private.customer_push_outbox set dropped = 'superseded'
    where room_id = p_room and sent_at is null and dropped is null and claimed_at is null;
  insert into naturecare_private.customer_push_outbox(room_id, account_id, kind, status, due_at)
    values (p_room, p_account, 'chat', 'chat', naturecare_private.customer_push_due('chat', pg_catalog.now()));
end $$;

-- A customer's message: one unread notice per room for whoever sells through the store now.
create function naturecare_private.customer_chat_bell(p_room naturecare_private.customer_chat_rooms) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare seller jsonb := naturecare_private.store_seller(p_room.seller_auth_id);
  title constant text := 'رسالة جديدة في معرضكِ';
  body constant text := 'لديكِ رسالة جديدة من زبون في المحادثات.';
begin
  if seller is null then return; end if;
  if seller ? 'member' then
    if not exists (select 1 from naturecare_private.marketer_notices where customer_room = p_room.id
        and member_id = (seller ->> 'member')::uuid and read_at is null) then
      insert into naturecare_private.marketer_notices(member_id, kind, title, body, target, customer_room)
        values ((seller ->> 'member')::uuid, 'system', title, body, 'customer_chat', p_room.id);
    end if;
  elsif not exists (select 1 from naturecare_private.leader_notices where kind = 'customer_chat' and ref_id = p_room.id
      and user_id = p_room.seller_auth_id and read_at is null) then
    insert into naturecare_private.leader_notices(user_id, kind, title, body, ref_id)
      values (p_room.seller_auth_id, 'customer_chat', title, body, p_room.id);
  end if;
end $$;

-- The supervisor's bell (last defined in 20261215170000) opens a chat notice in its conversation, as a marketer's does.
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
    'province_id',case when not n.sensitive and n.kind='product' then n.province_id end,
    -- Her showcase's notices (20261215170000) open «معرض الزبائن».
    'target',case when not n.sensitive and n.kind in ('showcase','customer_chat') then n.kind end,
    -- A customer's message in her store (this migration) opens that conversation.
    'customer_room',case when not n.sensitive and n.kind='customer_chat' then n.ref_id end
  ) order by n.created_at desc,n.id desc),'[]'::jsonb)
  from (select * from naturecare_private.leader_notices l where l.user_id=me
    and naturecare_private.supervisor_notice_visible(l,me)
    and (before_at is null or (l.created_at,l.id)<(before_at,before_id))
    order by l.created_at desc,l.id desc limit 100) n
    left join public.orders o on not n.sensitive and n.kind='order' and o.id=n.order_id
      and naturecare_private.supervisor_owns_sale(o,me)
$$;

create function naturecare_private.trg_customer_chat_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_rooms;
begin
  if not naturecare_private.customer_chat_notify_on() then return null; end if;
  select * into strict r from naturecare_private.customer_chat_rooms where id = new.room_id;
  if new.sender = 'seller' then
    perform naturecare_private.customer_chat_push_queue(r.id, r.customer_id);
  else
    perform naturecare_private.customer_chat_bell(r);
  end if;
  return null;
exception when others then
  begin
    insert into naturecare_private.customer_push_errors(context, code) values ('chat', sqlstate);
  exception when others then null;
  end;
  return null;
end $$;
create trigger customer_chat_notify after insert on naturecare_private.customer_chat_messages
  for each row execute function naturecare_private.trg_customer_chat_notify();

-- Reading settles: her mark drops the push still waiting; the seller's marks the room's notices read. Whether notify is
-- on or not, so nothing stays behind when it is turned off.
create function naturecare_private.trg_customer_chat_settle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_read > old.customer_read then
    update naturecare_private.customer_push_outbox set dropped = 'moved_on'
      where room_id = new.id and sent_at is null and dropped is null and claimed_at is null;
  end if;
  if new.seller_read > old.seller_read then
    update naturecare_private.marketer_notices set read_at = pg_catalog.now() where customer_room = new.id and read_at is null;
    update naturecare_private.leader_notices set read_at = pg_catalog.now()
      where kind = 'customer_chat' and ref_id = new.id and read_at is null;
  end if;
  return null;
exception when others then
  begin
    insert into naturecare_private.customer_push_errors(context, code) values ('chat_settle', sqlstate);
  exception when others then null;
  end;
  return null;
end $$;
create trigger customer_chat_settle after update of customer_read, seller_read on naturecare_private.customer_chat_rooms
  for each row when (new.customer_read > old.customer_read or new.seller_read > old.seller_read)
  execute function naturecare_private.trg_customer_chat_settle();

-- The claim learns the chat kind: checked again when due, and sent with a text that names nothing. The body of
-- 20261224050000 is kept as it is; the chat branch runs before its order lookup, which a chat row has none of.
do $$
declare
  src text := pg_get_functiondef('public.customer_push_claim(integer)'::regprocedure);
  decl constant text := 'r naturecare_private.customer_push_outbox; o public.orders; targets jsonb; result jsonb := ''[]''::jsonb;';
  anchor constant text := '    select * into o from public.orders where id = r.order_id;';
  branch constant text := $b$    if r.kind = 'chat' then
      select * into cr from naturecare_private.customer_chat_rooms where id = r.room_id;
      if cr.id is null or cr.customer_id is distinct from r.account_id or naturecare_private.customer_chat_why(cr) is not null then
        update naturecare_private.customer_push_outbox set dropped = 'recipient' where id = r.id; continue;
      end if;
      if not naturecare_private.customer_chat_notify_on() or naturecare_private.customer_chat_unread(cr, 'customer') = 0 then
        update naturecare_private.customer_push_outbox set dropped = 'moved_on' where id = r.id; continue;
      end if;
      if exists (select 1 from naturecare_private.customer_push_outbox n where n.room_id = r.room_id and n.id > r.id
        and n.dropped is null) then
        update naturecare_private.customer_push_outbox set dropped = 'superseded' where id = r.id; continue;
      end if;
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
        order by s.created_at) into targets
      from naturecare_private.customer_push_subscriptions s
      where s.account_id = r.account_id and coalesce((s.categories ->> 'chat')::boolean, false);
      if targets is null then
        update naturecare_private.customer_push_outbox set dropped = 'unsubscribed' where id = r.id; continue;
      end if;
      update naturecare_private.customer_push_outbox set claimed_at = pg_catalog.now(), claim = k where id = r.id;
      result := result || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', r.id, 'claim', k, 'kind', r.kind,
        'title', 'NatureCare', 'body', 'لديك رسالة جديدة',
        'url', '/s/' || (select st.code from public.seller_stores st where st.id = cr.store_id) || '/chat',
        'tag', 'nc-' || pg_catalog.translate(pg_catalog.left(pg_catalog.md5('chat:' || r.room_id::text || ':' || r.account_id::text), 16),
          '0123456789', 'abcdefabcd'), 'targets', targets));
      continue;
    end if;
$b$;
begin
  if (length(src) - length(replace(src, decl, ''))) / length(decl) <> 1
    or (length(src) - length(replace(src, anchor, ''))) / length(anchor) <> 1 then
    raise exception 'customer_push_claim: its declarations or its order lookup are not found exactly once';
  end if;
  execute replace(replace(src, decl, decl || ' cr naturecare_private.customer_chat_rooms;'), anchor, branch || anchor);
end $$;

-- Her choice, per browser: order updates (on until she turns them off) and chat messages (off until she turns them on). No server function wrote
-- categories before (orders took its default), so this is the one that does, for both. Only known kinds, only booleans,
-- only her own browser.
create function public.customer_push_categories(p_endpoint text, p_categories jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); c jsonb;
begin
  if pg_catalog.jsonb_typeof(p_categories) is distinct from 'object' or exists (select 1 from pg_catalog.jsonb_each(p_categories) e
      where e.key not in ('orders', 'chat') or pg_catalog.jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'PUSH_CATEGORIES' using errcode = '22023', detail = 'اختيار غير صالح.';
  end if;
  update naturecare_private.customer_push_subscriptions
    set categories = '{"orders": true, "chat": false}'::jsonb || categories || p_categories, updated_at = pg_catalog.now()
    where endpoint = p_endpoint and account_id = me
    returning categories into c;
  if c is null then return '{"ok":false,"code":"not_subscribed"}'::jsonb; end if;
  return pg_catalog.jsonb_build_object('ok', true, 'categories', c);
end $$;
revoke all on function public.customer_push_categories(text, jsonb) from public, anon;
grant execute on function public.customer_push_categories(text, jsonb) to authenticated;

revoke all on function naturecare_private.customer_chat_notify_on(), naturecare_private.customer_chat_push_queue(uuid, uuid),
  naturecare_private.customer_chat_bell(naturecare_private.customer_chat_rooms), naturecare_private.trg_customer_chat_notify(),
  naturecare_private.trg_customer_chat_settle() from public, anon, authenticated;
