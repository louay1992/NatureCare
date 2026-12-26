-- Rollback of 20261227105000_customer_notices.sql: the customer's notification centre. It leaves the chain as it was before it
-- (tests/customer-notices-rollback.test.cjs). It deletes every kept notice; orders, messages and the web push are not
-- touched, and the app then finds no such call and shows no bell. Run it before customer-chat-rollback.sql, whose tables
-- this one refers to. Apply it only with the owner's yes, as for any change to production or the preview.
begin;
set local lock_timeout = '150ms';
lock table public.customer_accounts, public.orders, naturecare_private.order_followups, naturecare_private.customer_chat_rooms,
  naturecare_private.customer_chat_messages, naturecare_private.customer_notices in access exclusive mode;
drop trigger customer_notice_order on public.orders;
drop trigger customer_notice_followup_insert on naturecare_private.order_followups;
drop trigger customer_notice_followup_update on naturecare_private.order_followups;
drop trigger customer_notice_message on naturecare_private.customer_chat_messages;
drop trigger customer_notice_heard on naturecare_private.customer_chat_rooms;
drop function public.customer_notices(text);
drop function public.customer_notices_older(timestamptz, uuid);
drop function public.customer_read_notices(uuid, uuid, timestamptz);
drop function naturecare_private.customer_notice_page(uuid, timestamptz, uuid);
drop function naturecare_private.customer_notices_unread(uuid);
drop function naturecare_private.trg_customer_notice_order();
drop function naturecare_private.trg_customer_notice_followup();
drop function naturecare_private.trg_customer_notice_message();
drop function naturecare_private.trg_customer_notice_heard();
drop function naturecare_private.customer_notice_add(uuid, text, uuid, uuid, jsonb);
drop function naturecare_private.customer_notice_failed(text, uuid, text);
drop table naturecare_private.customer_notices;
commit;
