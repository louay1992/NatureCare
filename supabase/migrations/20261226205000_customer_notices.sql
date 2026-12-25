-- The customer's notification centre (docs/customer-chat-contract.md, "The notification centre"): the same place the
-- marketer and the supervisor have, for her orders and her conversation. Rollback: docs/verification/20261226205000-rollback.sql.
--
-- 1. customer_notices keeps what happened to her orders (the seven events the web push knows: 20261224050000) and one
--    line per conversation while a seller's message waits for her. It is written whether the push is on or off: the push
--    only knocks, this is what she comes back to. The newest event of a kind replaces the same one she has not read yet.
-- 2. Rows carry the event and its facts (the captain's public note, the appointment's hours), never a sentence: the app
--    words them. No message text, no name, no amount.
-- 3. Written by triggers of their own, after the order, follow-up or message write; a failure is recorded in
--    customer_push_errors (its SQLSTATE only) and never fails that write. The conversation's line follows
--    customer_chat_settings (enabled and notify), as the seller's bell does.
-- 4. Three calls for the app, hers only: customer_notices (the newest 50 and how many she has not read; the stamp she
--    already holds is answered with «same»), customer_notices_older (the 50 before one), customer_read_notices (one, an
--    order's, or all up to a moment).
--
-- Locks: the tables that get a trigger or are referenced, taken together, each with a wait so short that all five stay
-- under deadlock_timeout (1 s): a busy moment makes this migration give up with nothing changed, and it can be run again.
do $$
begin
  set local lock_timeout = '150ms';
  lock table public.customer_accounts, public.orders, naturecare_private.order_followups,
    naturecare_private.customer_chat_rooms, naturecare_private.customer_chat_messages in share row exclusive mode;
end $$;

create table naturecare_private.customer_notices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  event text not null check (event in ('on_the_way', 'missed', 'note', 'appointment', 'delivered', 'cancelled', 'returned', 'message')),
  order_id uuid references public.orders(id) on delete cascade,
  room_id uuid references naturecare_private.customer_chat_rooms(id) on delete cascade,
  detail jsonb check (detail is null or pg_catalog.jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  read_at timestamptz,
  constraint customer_notices_subject check (case when event = 'message' then order_id is null and room_id is not null
    else order_id is not null and room_id is null end)
);
create index customer_notices_account on naturecare_private.customer_notices(account_id, created_at desc, id desc);
create index customer_notices_unread on naturecare_private.customer_notices(account_id) where read_at is null;
create index customer_notices_order on naturecare_private.customer_notices(order_id) where order_id is not null;
create index customer_notices_room on naturecare_private.customer_notices(room_id) where room_id is not null;
alter table naturecare_private.customer_notices enable row level security;
revoke all on naturecare_private.customer_notices from public, anon, authenticated;

-- ------------------------------------------------------------------ what writes them
create function naturecare_private.customer_notice_add(p_account uuid, p_event text, p_order uuid, p_room uuid, p_detail jsonb default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from naturecare_private.customer_notices where (order_id = p_order or room_id = p_room)
    and account_id = p_account and event = p_event and read_at is null;
  -- What she read half a year ago is not kept.
  -- (Two of her orders moving at once do not wait for each other here: what one is deleting the other passes over.)
  delete from naturecare_private.customer_notices where id in (select n.id from naturecare_private.customer_notices n
    where n.account_id = p_account and n.read_at < pg_catalog.now() - interval '180 days' for update skip locked);
  insert into naturecare_private.customer_notices(account_id, event, order_id, room_id, detail)
    values (p_account, p_event, p_order, p_room, p_detail);
end $$;

create function naturecare_private.customer_notice_failed(p_context text, p_order uuid, p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into naturecare_private.customer_push_errors(context, order_id, code) values (p_context, p_order, p_code);
exception when others then null;
end $$;

-- Her order moved, or her captain wrote her a note: the events of trg_customer_push_order.
create function naturecare_private.trg_customer_notice_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_event text; v_note text := pg_catalog.btrim(coalesce(new.public_note, ''));
begin
  if new.status is distinct from old.status then
    v_event := case new.status when 'in_delivery' then 'on_the_way' when 'no_answer' then 'missed' when 'closed' then 'missed'
      when 'delivered' then 'delivered' when 'cancelled' then 'cancelled' when 'returned' then 'returned' end;
    if v_event is not null then
      perform naturecare_private.customer_notice_add(new.customer_account_id, v_event, new.id, null);
    end if;
  end if;
  if new.public_note is distinct from old.public_note and v_note <> '' then
    perform naturecare_private.customer_notice_add(new.customer_account_id, 'note', new.id, null,
      pg_catalog.jsonb_build_object('note', v_note));
  end if;
  return null;
exception when others then
  perform naturecare_private.customer_notice_failed('notice', new.id, sqlstate);
  return null;
end $$;
create trigger customer_notice_order after update of status, public_note on public.orders
  for each row when (new.entry_channel = 'customer' and new.customer_account_id is not null
    and (new.status is distinct from old.status or new.public_note is distinct from old.public_note))
  execute function naturecare_private.trg_customer_notice_order();

-- An appointment her captain proposes, confirms or moves.
create function naturecare_private.trg_customer_notice_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_account uuid;
begin
  select o.customer_account_id into v_account from public.orders o where o.id = new.order_id and o.entry_channel = 'customer';
  if v_account is not null then
    perform naturecare_private.customer_notice_add(v_account, 'appointment', new.order_id, null, pg_catalog.jsonb_build_object(
      'kind', case when new.confirmed then 'confirmed' else 'proposed' end, 'from', new.deliver_from, 'to', new.deliver_to));
  end if;
  return null;
exception when others then
  perform naturecare_private.customer_notice_failed('notice', new.order_id, sqlstate);
  return null;
end $$;
create trigger customer_notice_followup_insert after insert on naturecare_private.order_followups
  for each row when (new.kind = 'postpone' and new.status = 'open')
  execute function naturecare_private.trg_customer_notice_followup();
create trigger customer_notice_followup_update after update on naturecare_private.order_followups
  for each row when (new.kind = 'postpone' and new.status = 'open' and (old.status is distinct from new.status
    or old.confirmed is distinct from new.confirmed or old.deliver_from is distinct from new.deliver_from
    or old.deliver_to is distinct from new.deliver_to))
  execute function naturecare_private.trg_customer_notice_followup();

-- The conversation: one waiting line however many messages came; reading it there settles it here.
create function naturecare_private.trg_customer_notice_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_account uuid;
begin
  if not naturecare_private.customer_chat_notify_on() then return null; end if;
  select r.customer_id into v_account from naturecare_private.customer_chat_rooms r where r.id = new.room_id;
  if v_account is not null then
    perform naturecare_private.customer_notice_add(v_account, 'message', null, new.room_id);
  end if;
  return null;
exception when others then
  perform naturecare_private.customer_notice_failed('notice', null, sqlstate);
  return null;
end $$;
create trigger customer_notice_message after insert on naturecare_private.customer_chat_messages
  for each row when (new.sender = 'seller') execute function naturecare_private.trg_customer_notice_message();

create function naturecare_private.trg_customer_notice_heard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A message that came while she was reading the one before it still waits for her.
  update naturecare_private.customer_notices set read_at = pg_catalog.now() where room_id = new.id and read_at is null
    and not exists (select 1 from naturecare_private.customer_chat_messages m
      where m.room_id = new.id and m.sender = 'seller' and m.seq > new.customer_read);
  return null;
exception when others then
  perform naturecare_private.customer_notice_failed('notice', null, sqlstate);
  return null;
end $$;
create trigger customer_notice_heard after update of customer_read on naturecare_private.customer_chat_rooms
  for each row when (new.customer_read > old.customer_read) execute function naturecare_private.trg_customer_notice_heard();

-- ------------------------------------------------------------------ what she reads
-- An order that is no longer on her account takes its notices out of her sight with it. A captain's note is shown only
-- while the order still carries it, as on the order's own page: one he took back, one of a captain the order has left
-- (20261223235000), and any note of an order that is over, are not read here either.
create function naturecare_private.customer_notice_page(p_account uuid, p_before timestamptz, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'event', x.event, 'created_at', x.created_at,
      'read_at', x.read_at, 'detail', x.detail, 'order_id', x.order_id, 'order_no', x.order_no, 'code', x.code, 'store', x.store)
      order by x.created_at desc, x.id desc), '[]'::jsonb)
  from (
    select n.id, n.event, n.created_at, n.read_at,
      case when n.event <> 'note' or (n.detail->>'note' = pg_catalog.btrim(o.public_note)
        and o.status not in ('delivered', 'cancelled', 'returned')) then n.detail end detail, n.order_id, o.order_no, s.code, s.display_name store
    from naturecare_private.customer_notices n
      left join public.orders o on o.id = n.order_id
      left join naturecare_private.customer_chat_rooms r on r.id = n.room_id
      left join public.seller_stores s on s.id = r.store_id
    where n.account_id = p_account and (n.order_id is null or o.customer_account_id = p_account)
      and (p_before is null or (n.created_at, n.id) < (p_before, p_id))
    order by n.created_at desc, n.id desc limit 50) x
$$;

create function naturecare_private.customer_notices_unread(p_account uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from naturecare_private.customer_notices n
  where n.account_id = p_account and n.read_at is null and (n.order_id is null
    or exists (select 1 from public.orders o where o.id = n.order_id and o.customer_account_id = p_account))
$$;

create function public.customer_notices(p_stamp text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); v_unread integer; v_page jsonb; v_stamp text;
begin
  v_unread := naturecare_private.customer_notices_unread(me);
  v_page := naturecare_private.customer_notice_page(me, null, null);
  -- Of the page itself: a note taken back or an order gone from her account changes it without a new notice.
  v_stamp := v_unread || ':' || pg_catalog.md5(v_page::text);
  if p_stamp = v_stamp then return pg_catalog.jsonb_build_object('same', true, 'stamp', v_stamp, 'unread', v_unread); end if;
  return pg_catalog.jsonb_build_object('stamp', v_stamp, 'unread', v_unread,
    'notices', v_page);
end $$;

create function public.customer_notices_older(p_before timestamptz, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required();
begin
  if p_before is null or p_id is null then
    raise exception 'NOTICES_PAGE' using errcode = '22023', detail = 'تعذّر تحميل الإشعارات الأقدم.';
  end if;
  return naturecare_private.customer_notice_page(me, p_before, p_id);
end $$;

-- Exactly one of the three: this notice, everything about this order, or all up to the newest she can see (one that
-- arrives meanwhile stays unread).
create function public.customer_read_notices(p_notice uuid default null, p_order uuid default null, p_until timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required();
begin
  if pg_catalog.num_nonnulls(p_notice, p_order, p_until) <> 1 then
    raise exception 'NOTICES_READ' using errcode = '22023', detail = 'حدّد ما قرأته.';
  end if;
  update naturecare_private.customer_notices set read_at = pg_catalog.now()
    where account_id = me and read_at is null
      and (id = p_notice or order_id = p_order or created_at <= p_until);
  return pg_catalog.jsonb_build_object('ok', true, 'unread', naturecare_private.customer_notices_unread(me));
end $$;

revoke all on function naturecare_private.customer_notice_add(uuid, text, uuid, uuid, jsonb),
  naturecare_private.customer_notice_failed(text, uuid, text), naturecare_private.trg_customer_notice_order(),
  naturecare_private.trg_customer_notice_followup(), naturecare_private.trg_customer_notice_message(),
  naturecare_private.trg_customer_notice_heard(), naturecare_private.customer_notice_page(uuid, timestamptz, uuid),
  naturecare_private.customer_notices_unread(uuid) from public, anon, authenticated;
revoke all on function public.customer_notices(text), public.customer_notices_older(timestamptz, uuid),
  public.customer_read_notices(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.customer_notices(text), public.customer_notices_older(timestamptz, uuid),
  public.customer_read_notices(uuid, uuid, timestamptz) to authenticated;
