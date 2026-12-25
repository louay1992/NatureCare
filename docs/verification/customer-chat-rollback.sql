-- Rollback of the customer chat and the light store read: 20261226203000_customer_chat_notify.sql,
-- 20261226202000_customer_store_light.sql, 20261226201000_customer_guest_places.sql and 20261226200000_customer_chat.sql,
-- all in one transaction (the light read and the places first, then the notifications, then the chat itself). It
-- leaves the chain as it was before them
-- (tests/customer-chat-rollback.test.cjs): live_topic_allowed(), customer_push_claim() and supervisor_notice_page() with the
-- bodies of 20261224040000, 20261224050000 and 20261215170000, the push outbox and the marketer notices with their earlier columns and
-- constraints, and no chat table, function or trigger.
--
-- 20261226204000_customer_cart_revision.sql is not rolled back here, and need not be: it is not part of the chat. It
-- gives customer_cart_save (20261216120000) its stale-revision refusal with SQLSTATE P0001 instead of 40001, which
-- PostgREST retried without end; going back would bring that back. Its test is tests/customer-cart-revision.test.cjs,
-- and this rollback touches neither that function nor its grants.
--
-- What it deletes: every chat room and message, the chat pushes still in the outbox (kind chat) and the chat bell notices
-- (marketer notices with a customer room, leader notices of kind customer_chat). Every order push and every other
-- notice stays. The apps then get "function not found" from the chat calls and show no chat entrance, as before.
-- Apply it only with the owner's yes, as for any change to production or the preview.

begin;
-- Every table whose triggers, columns or rows change, taken at once and before anything else, each with a wait so short
-- that all of them stay under deadlock_timeout (1 s): when a sale is in the way it is this rollback that gives up, with
-- nothing changed, and it can simply be run again.
set local lock_timeout = '80ms';
lock table public.customer_accounts, public.seller_stores, public.customer_links, public.marketer_memberships,
  public.sales_teams, public.marketers, naturecare_private.customer_push_outbox, naturecare_private.marketer_notices,
  naturecare_private.leader_notices, naturecare_private.customer_chat_rooms, naturecare_private.customer_chat_messages
  in access exclusive mode;

-- 20261226202000
drop function public.customer_store_light(text, text);
drop function public.customer_product(text, uuid);
drop function naturecare_private.store_light_product(jsonb);
drop function naturecare_private.store_light_media(jsonb);

-- 20261226201000
drop function public.customer_store_places(text);
drop function naturecare_private.store_places();

-- 20261226203000: the claim without its chat branch, then the triggers, the rows and the columns.
do $rb$
declare
  src text := pg_get_functiondef('public.customer_push_claim(integer)'::regprocedure);
  decl constant text := 'r naturecare_private.customer_push_outbox; o public.orders; targets jsonb; result jsonb := ''[]''::jsonb;';
  added constant text := ' cr naturecare_private.customer_chat_rooms;';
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
  if (length(src) - length(replace(src, decl || added, ''))) / length(decl || added) <> 1
    or (length(src) - length(replace(src, branch, ''))) / length(branch) <> 1 then
    raise exception 'customer_push_claim: the chat branch is not found exactly once; nothing was changed';
  end if;
  execute replace(replace(src, decl || added, decl), branch, '');
end $rb$;

drop trigger customer_chat_notify on naturecare_private.customer_chat_messages;
drop trigger customer_chat_settle on naturecare_private.customer_chat_rooms;
drop function naturecare_private.trg_customer_chat_notify();
drop function naturecare_private.trg_customer_chat_settle();
drop function naturecare_private.customer_chat_bell(naturecare_private.customer_chat_rooms);
drop function naturecare_private.customer_chat_push_queue(uuid, uuid);
drop function naturecare_private.customer_chat_notify_on();
drop function public.customer_push_categories(text, jsonb);

delete from naturecare_private.customer_push_outbox where kind = 'chat';
alter table naturecare_private.customer_push_outbox
  drop constraint customer_push_outbox_subject,
  drop constraint customer_push_outbox_kind_check,
  add constraint customer_push_outbox_kind_check
    check (kind in ('on_the_way', 'missed', 'note', 'appointment', 'delivered', 'cancelled', 'returned')),
  alter column order_id set not null,
  drop column room_id;

delete from naturecare_private.marketer_notices where customer_room is not null or target = 'customer_chat';
delete from naturecare_private.leader_notices where kind = 'customer_chat';
-- The supervisor's bell as 20261215170000 left it.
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
    'target',case when not n.sensitive and n.kind='showcase' then 'showcase' end
  ) order by n.created_at desc,n.id desc),'[]'::jsonb)
  from (select * from naturecare_private.leader_notices l where l.user_id=me
    and naturecare_private.supervisor_notice_visible(l,me)
    and (before_at is null or (l.created_at,l.id)<(before_at,before_id))
    order by l.created_at desc,l.id desc limit 100) n
    left join public.orders o on not n.sensitive and n.kind='order' and o.id=n.order_id
      and naturecare_private.supervisor_owns_sale(o,me)
$$;
drop index naturecare_private.leader_notices_customer_chat;
alter table naturecare_private.marketer_notices drop column customer_room;
do $rb$
declare current text; wider constant text := ' OR (target = ''customer_chat''::text))';
begin
  select pg_get_constraintdef(oid) into strict current from pg_constraint
    where conname = 'marketer_notices_target_check' and conrelid = 'naturecare_private.marketer_notices'::regclass;
  -- CHECK ((<earlier> OR (target = 'customer_chat'::text))): the earlier expression is put back as it was.
  if left(current, 8) <> 'CHECK ((' or right(current, length(wider) + 1) <> wider || ')' then
    raise exception 'marketer_notices_target_check is not the one 20261226203000 left: %', current;
  end if;
  execute 'alter table naturecare_private.marketer_notices drop constraint marketer_notices_target_check, add constraint '
    || 'marketer_notices_target_check check (' || substr(current, 9, length(current) - 8 - length(wider) - 1) || ')';
end $rb$;

-- 20261226200000: the dispatcher of 20261224040000, then the triggers, the functions and the tables.
create or replace function public.live_topic_allowed() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  t text;
begin
  if to_regprocedure('realtime.topic()') is null then return false; end if;
  t := realtime.topic();
  if t is null then return false; end if;
  case split_part(t, ':', 1)
    when 'team' then
      if t !~ '^team:[0-9a-f]{32}$' then return false; end if;
      return coalesce(naturecare_private.team_room_allowed(substr(t, 6)), false);
    when 'seller' then
      if t !~ '^seller:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
      -- Realtime skips the API's subscription and runtime gate, so the rule checks them itself.
      if t is distinct from 'seller:' || naturecare_private.sales_actor()::text then return false; end if;
      return coalesce(public.subscription_is_current() and public.owner_runtime_available(), false);
    when 'console' then
      return naturecare_private.console_topic_allowed(substr(t, 9));
    else
      return false;
  end case;
end $$;


drop trigger customer_chat_link_ended on public.customer_links;
drop trigger customer_chat_link_made on public.customer_links;
drop trigger customer_chat_store on public.seller_stores;
drop trigger customer_chat_account on public.customer_accounts;
drop trigger customer_chat_member on public.marketer_memberships;
drop trigger customer_chat_team on public.sales_teams;
drop trigger customer_chat_marketer on public.marketers;

drop function public.customer_chat_sync(text, bigint, uuid, bigint);
drop function public.customer_chat_page(uuid, bigint, integer);
drop function public.customer_chat_send(text, uuid, text, jsonb, uuid);
drop function public.customer_chat_read(uuid, bigint);
drop function public.seller_chat_inbox(bigint, text, boolean, timestamptz, integer);
drop function public.seller_chat_room(uuid, bigint, bigint, integer);
drop function public.seller_chat_send(uuid, uuid, text, jsonb, uuid);
drop function public.seller_chat_read(uuid, bigint);
drop function naturecare_private.trg_customer_chat_link();
drop function naturecare_private.trg_customer_chat_store();
drop function naturecare_private.trg_customer_chat_account();
drop function naturecare_private.trg_customer_chat_member();
drop function naturecare_private.trg_customer_chat_team();
drop function naturecare_private.trg_customer_chat_marketer();
drop function naturecare_private.customer_chat_cut_sellers(uuid[], boolean);
drop function naturecare_private.customer_chat_topic_allowed(uuid, bigint);
drop function naturecare_private.customer_chat_seller_room(uuid);
drop function naturecare_private.customer_chat_mark(uuid, text, bigint);
drop function naturecare_private.customer_chat_again(uuid, uuid, text, text, uuid, uuid);
drop function naturecare_private.customer_chat_write(uuid, uuid, uuid, text, uuid, uuid, text, jsonb, uuid, text);
drop function naturecare_private.customer_chat_digest(text, jsonb, uuid);
drop function naturecare_private.customer_chat_limits(uuid, uuid);
drop function naturecare_private.customer_chat_cut_all(uuid[], uuid[]);
drop function naturecare_private.customer_chat_tell(naturecare_private.customer_chat_rooms, text);
drop function naturecare_private.customer_chat_step(uuid, text, uuid);
drop function naturecare_private.customer_chat_list(naturecare_private.customer_chat_rooms, text, bigint, bigint, integer);
drop function naturecare_private.customer_chat_room_json(naturecare_private.customer_chat_rooms, text);
drop function naturecare_private.customer_chat_unread(naturecare_private.customer_chat_rooms, text);
drop function naturecare_private.customer_chat_message_json(naturecare_private.customer_chat_messages, text, jsonb);
drop function naturecare_private.customer_chat_snapshot(jsonb, jsonb);
drop function naturecare_private.customer_chat_card(jsonb, text, text);
drop function naturecare_private.customer_chat_products(uuid, uuid[]);
drop function naturecare_private.store_products_of(text, uuid[]);
drop function naturecare_private.customer_chat_after(jsonb, jsonb);
drop function naturecare_private.customer_chat_seller_sees(naturecare_private.customer_chat_rooms);
drop function naturecare_private.customer_chat_why(naturecare_private.customer_chat_rooms);
drop function naturecare_private.customer_chat_store_json(uuid);
drop function naturecare_private.customer_chat_seller_required();
drop function naturecare_private.customer_chat_seller_store();
drop function naturecare_private.customer_chat_topic(naturecare_private.customer_chat_inboxes);
drop function naturecare_private.customer_chat_inbox(uuid);
drop function naturecare_private.customer_chat_live();
drop function naturecare_private.customer_chat_on();

drop table naturecare_private.customer_chat_messages;
drop table naturecare_private.customer_chat_rooms;
drop table naturecare_private.customer_chat_inboxes;
drop table naturecare_private.customer_chat_settings;

notify pgrst, 'reload schema';
commit;
