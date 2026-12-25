-- Customer web push, the gate (phase 4.3b, after 20261224050000_customer_push.sql).
--
-- Until the owner turns the feature on, the store must not promise notifications that nothing will send. "Available"
-- means customer_push_settings.enabled and its function_url set (the minute tick has somewhere to call):
--   - customer_push_status(p_endpoint) now accepts a null endpoint (the store asks before it has a subscription) and
--     answers {available, subscribed}, with `categories` only for an endpoint, and `key` (push_config's 'vapid_public',
--     the browser subscribes with it) only when available. Nothing else of push_config is ever returned. Off and with a
--     null endpoint it answers false values only.
--   - customer_save_push_subscription refuses with PUSH_OFF while not available; the rest of its body is unchanged.
--   - customer_remove_push_subscription is unchanged: removing (her switch, sign-out) keeps working while off.
-- Same signatures, same grants (create or replace keeps them).
--
-- Rollback: docs/verification/20261224050500-rollback.sql re-creates both functions exactly as 20261224050000 defined
-- them (tests/customer-push-available-rollback.test.cjs).

create or replace function public.customer_save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_consent_version text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required();
begin
  -- Nothing would send it: not saved, and the store says notifications are not on now.
  if not exists (select 1 from naturecare_private.customer_push_settings where enabled and function_url is not null) then
    raise exception 'PUSH_OFF' using errcode = '22023', detail = 'الإشعارات غير مفعّلة الآن.';
  end if;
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

-- Whether notifications are on now, and whether this browser is subscribed for her. A null endpoint (no subscription
-- yet) asks only whether they are on, and the key to subscribe with when they are.
create or replace function public.customer_push_status(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  s naturecare_private.customer_push_subscriptions;
  on_now boolean := exists (select 1 from naturecare_private.customer_push_settings where enabled and function_url is not null);
  answer jsonb;
begin
  if p_endpoint is not null then
    select * into s from naturecare_private.customer_push_subscriptions where account_id = me and endpoint = p_endpoint;
  end if;
  answer := pg_catalog.jsonb_build_object('available', on_now, 'subscribed', s.id is not null);
  if p_endpoint is not null then
    answer := answer || pg_catalog.jsonb_build_object('categories', coalesce(s.categories, '{"orders": true}'::jsonb));
  end if;
  if on_now then
    answer := answer || pg_catalog.jsonb_build_object('key', (select value from public.push_config where key = 'vapid_public'));
  end if;
  return answer;
end $$;
