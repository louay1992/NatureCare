-- Rollback of 20261224050500_customer_push_available.sql: customer_save_push_subscription and customer_push_status
-- exactly as 20261224050000_customer_push.sql defined them (no PUSH_OFF gate; a null endpoint refused by the status), with
-- their grants unchanged (tests/customer-push-available-rollback.test.cjs). customer_remove_push_subscription was not
-- touched. Run in one transaction. The store's client reads a missing `available` as not available, so after this
-- rollback it shows neither the consent card nor the «الإشعارات» row until the gate is applied again.

create or replace function public.customer_save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_consent_version text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required();
begin
  -- Only an endpoint of a push service the sender calls (the staff guard, mirrored by web-push-delivery.ts).
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 2048
    or not coalesce(owner_private.web_push_endpoint_allowed(p_endpoint), false)
    or coalesce(char_length(p_p256dh), 0) not between 20 and 200 or coalesce(char_length(p_auth), 0) not between 8 and 100 then
    raise exception 'PUSH_SUBSCRIPTION' using errcode = '22023', detail = 'تعذّر تفعيل الإشعارات في هذا المتصفح. أعد المحاولة.';
  end if;
  if coalesce(char_length(p_consent_version), 0) not between 1 and 40 then
    raise exception 'PUSH_CONSENT' using errcode = '22023', detail = 'وافق على الإشعارات أولاً.';
  end if;
  -- One browser, one customer: the endpoint moves to whoever signed in last on it.
  insert into naturecare_private.customer_push_subscriptions(account_id, endpoint, p256dh, auth, consent_version)
  values (me, p_endpoint, p_p256dh, p_auth, p_consent_version)
  on conflict (endpoint) do update set account_id = excluded.account_id, p256dh = excluded.p256dh, auth = excluded.auth,
    consent_version = excluded.consent_version,
    consent_at = case when naturecare_private.customer_push_subscriptions.account_id = excluded.account_id
      and naturecare_private.customer_push_subscriptions.consent_version = excluded.consent_version
      then naturecare_private.customer_push_subscriptions.consent_at else pg_catalog.now() end,
    categories = case when naturecare_private.customer_push_subscriptions.account_id = excluded.account_id
      then naturecare_private.customer_push_subscriptions.categories else '{"orders": true}'::jsonb end,
    updated_at = pg_catalog.now();
  -- Her 10 newest browsers stay; older ones go.
  delete from naturecare_private.customer_push_subscriptions where account_id = me and id not in (
    select id from naturecare_private.customer_push_subscriptions where account_id = me order by updated_at desc, id desc limit 10);
  return pg_catalog.jsonb_build_object('ok', true);
end $$;

create or replace function public.customer_push_status(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); s naturecare_private.customer_push_subscriptions;
begin
  if p_endpoint is null then raise exception 'PUSH_SUBSCRIPTION' using errcode = '22023', detail = 'لا يوجد اشتراك إشعارات في هذا المتصفح.'; end if;
  select * into s from naturecare_private.customer_push_subscriptions where account_id = me and endpoint = p_endpoint;
  return pg_catalog.jsonb_build_object('subscribed', s.id is not null, 'categories', coalesce(s.categories, '{"orders": true}'::jsonb));
end $$;
