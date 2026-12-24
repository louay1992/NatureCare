-- Customer web push, phase 4.3a (docs/customer-app-plan.ar.md §4.4; plan confirmed 24 December 2026).
--
-- Her browser's push subscription, kept apart from the staff table push_subscriptions so nothing that exists changes:
-- no table, policy, grant or function of the staff push. It is saved only with her consent (the consent text's version
-- and time are kept), belongs to the last customer who signed in on that browser (saving an endpoint another customer
-- had moves it to her), and goes on sign-out. Only order updates exist as a category for now.
--
-- Off by default: customer_push_settings.enabled is false, so nothing is queued or sent until the owner turns it on.

create table naturecare_private.customer_push_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  quiet_from time not null default '22:00',
  quiet_to time not null default '08:00',
  zone text not null default 'Asia/Damascus' check (pg_catalog.now() at time zone zone is not null),
  -- Only a project's customer-push function: the shared push secret is sent to this address.
  function_url text check (function_url is null or function_url ~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/customer-push$'),
  updated_at timestamptz not null default pg_catalog.now()
);
insert into naturecare_private.customer_push_settings(singleton) values (true);
alter table naturecare_private.customer_push_settings enable row level security;
revoke all on naturecare_private.customer_push_settings from public, anon, authenticated;

create table naturecare_private.customer_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2048),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  consent_version text not null check (char_length(consent_version) between 1 and 40),
  consent_at timestamptz not null default pg_catalog.now(),
  categories jsonb not null default '{"orders": true}'::jsonb check (pg_catalog.jsonb_typeof(categories) = 'object'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
create index customer_push_subscriptions_account on naturecare_private.customer_push_subscriptions(account_id, updated_at desc);
alter table naturecare_private.customer_push_subscriptions enable row level security;
revoke all on naturecare_private.customer_push_subscriptions from public, anon, authenticated;

create function public.customer_save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_consent_version text)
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

create function public.customer_remove_push_subscription(p_endpoint text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); n integer;
begin
  if p_endpoint is null then raise exception 'PUSH_SUBSCRIPTION' using errcode = '22023', detail = 'لا يوجد اشتراك إشعارات في هذا المتصفح.'; end if;
  delete from naturecare_private.customer_push_subscriptions where account_id = me and endpoint = p_endpoint;
  get diagnostics n = row_count;
  return pg_catalog.jsonb_build_object('ok', true, 'removed', n);
end $$;

-- Whether this browser is subscribed for her. A browser with no subscription asks nothing (a null endpoint is refused).
create function public.customer_push_status(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); s naturecare_private.customer_push_subscriptions;
begin
  if p_endpoint is null then raise exception 'PUSH_SUBSCRIPTION' using errcode = '22023', detail = 'لا يوجد اشتراك إشعارات في هذا المتصفح.'; end if;
  select * into s from naturecare_private.customer_push_subscriptions where account_id = me and endpoint = p_endpoint;
  return pg_catalog.jsonb_build_object('subscribed', s.id is not null, 'categories', coalesce(s.categories, '{"orders": true}'::jsonb));
end $$;

revoke all on function public.customer_save_push_subscription(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.customer_remove_push_subscription(text) from public, anon, authenticated, service_role;
revoke all on function public.customer_push_status(text) from public, anon, authenticated, service_role;
grant execute on function public.customer_save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.customer_remove_push_subscription(text) to authenticated;
grant execute on function public.customer_push_status(text) to authenticated;

-- ------------------------------------------------------------------ what is queued for her, and when
-- One row per push to send. A newer event for the same order replaces the older one still waiting (one push per order
-- on her screen, the newest). The order's status at queue time is kept, so the sender can drop a push the order has
-- moved past (customer_push_claim). Unsent rows are found through a partial index, so an empty minute costs one probe.
create table naturecare_private.customer_push_outbox (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  kind text not null check (kind in ('on_the_way', 'missed', 'note', 'appointment', 'delivered', 'cancelled', 'returned')),
  status text not null,
  created_at timestamptz not null default pg_catalog.now(),
  due_at timestamptz not null,
  claimed_at timestamptz,
  claim uuid,
  sent_at timestamptz,
  dropped text check (dropped in ('superseded', 'moved_on', 'recipient', 'unsubscribed', 'failed')),
  attempts integer not null default 0,
  last_error text
);
create index customer_push_outbox_due on naturecare_private.customer_push_outbox(due_at) where sent_at is null and dropped is null;
create index customer_push_outbox_order on naturecare_private.customer_push_outbox(order_id);
create index customer_push_outbox_account on naturecare_private.customer_push_outbox(account_id);
create index customer_push_outbox_created on naturecare_private.customer_push_outbox(created_at);
alter table naturecare_private.customer_push_outbox enable row level security;
revoke all on naturecare_private.customer_push_outbox from public, anon, authenticated;

-- What went wrong in the push path, kept instead of failing the order write that caused it: the SQLSTATE only, never
-- the message (it can carry row values: a phone, an address, a note or an endpoint). The tick keeps the newest 1000.
create table naturecare_private.customer_push_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default pg_catalog.now(),
  context text not null,
  order_id uuid,
  code text not null
);
alter table naturecare_private.customer_push_errors enable row level security;
revoke all on naturecare_private.customer_push_errors from public, anon, authenticated;

-- When a push of this kind may go: at once, or at the end of the quiet hours (a window that may wrap midnight).
-- «missed» (the captain could not reach her) always goes at once: she can answer now.
create function naturecare_private.customer_push_due(p_kind text, p_at timestamptz) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare s naturecare_private.customer_push_settings; local timestamp; t time; d date;
begin
  select * into s from naturecare_private.customer_push_settings;
  if p_kind = 'missed' or s.quiet_from = s.quiet_to then return p_at; end if;
  local := p_at at time zone s.zone; t := local::time; d := local::date;
  if s.quiet_from > s.quiet_to then
    if t >= s.quiet_from then return ((d + 1) + s.quiet_to) at time zone s.zone; end if;
    if t < s.quiet_to then return (d + s.quiet_to) at time zone s.zone; end if;
  elsif t >= s.quiet_from and t < s.quiet_to then
    return (d + s.quiet_to) at time zone s.zone;
  end if;
  return p_at;
end $$;

-- Queue a push for her, only when the feature is on and she has a subscription that takes order updates. Called only
-- from the two triggers below, which record any error and let the order write go on (one exception block per row).
create function naturecare_private.customer_push_queue(p_order uuid, p_account uuid, p_kind text, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare urgent timestamptz;
begin
  if p_account is null or not coalesce((select enabled from naturecare_private.customer_push_settings), false) then return; end if;
  if not exists (select 1 from naturecare_private.customer_push_subscriptions
    where account_id = p_account and coalesce((categories ->> 'orders')::boolean, true)) then return; end if;
  -- The newest replaces what is still waiting. When what it replaces is an unsent «missed» that is still true (the
  -- order kept that status: the captain saved his note right after the attempt), the new push keeps its earlier time,
  -- so she is still told at once that he could not reach her. A status change that ends the attempt replaces it as now.
  with replaced as (
    update naturecare_private.customer_push_outbox set dropped = 'superseded'
    where order_id = p_order and sent_at is null and dropped is null and claimed_at is null
    returning kind, status, due_at
  )
  select min(due_at) into urgent from replaced where kind = 'missed' and status = p_status;
  insert into naturecare_private.customer_push_outbox(order_id, account_id, kind, status, due_at)
    values (p_order, p_account, p_kind, p_status,
      least(naturecare_private.customer_push_due(p_kind, pg_catalog.now()), coalesce(urgent, 'infinity'::timestamptz)));
end $$;

create function naturecare_private.trg_customer_push_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  if new.status is distinct from old.status then
    kind := case new.status when 'in_delivery' then 'on_the_way' when 'no_answer' then 'missed' when 'closed' then 'missed'
      when 'delivered' then 'delivered' when 'cancelled' then 'cancelled' when 'returned' then 'returned' end;
  elsif new.public_note is distinct from old.public_note and coalesce(pg_catalog.btrim(new.public_note), '') <> '' then
    kind := 'note';
  end if;
  if kind is not null then perform naturecare_private.customer_push_queue(new.id, new.customer_account_id, kind, new.status); end if;
  return null;
exception when others then
  begin
    insert into naturecare_private.customer_push_errors(context, order_id, code) values ('queue', new.id, sqlstate);
  exception when others then null;
  end;
  return null;
end $$;
create trigger customer_push_order after update of status, public_note on public.orders
  for each row when (new.entry_channel = 'customer' and new.customer_account_id is not null
    and (new.status is distinct from old.status or new.public_note is distinct from old.public_note))
  execute function naturecare_private.trg_customer_push_order();

-- An appointment the captain proposes, confirms or moves.
create function naturecare_private.trg_customer_push_followup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if new.kind <> 'postpone' or new.status <> 'open' then return null; end if;
  if tg_op = 'UPDATE' and old.status = new.status and old.confirmed is not distinct from new.confirmed
    and old.deliver_from is not distinct from new.deliver_from and old.deliver_to is not distinct from new.deliver_to then
    return null;
  end if;
  select * into o from public.orders where id = new.order_id;
  if o.entry_channel = 'customer' and o.customer_account_id is not null then
    perform naturecare_private.customer_push_queue(o.id, o.customer_account_id, 'appointment', o.status);
  end if;
  return null;
exception when others then
  begin
    insert into naturecare_private.customer_push_errors(context, order_id, code) values ('queue', new.order_id, sqlstate);
  exception when others then null;
  end;
  return null;
end $$;
-- Only an open postponement runs it; every other follow-up write pays nothing.
create trigger customer_push_followup_insert after insert on naturecare_private.order_followups
  for each row when (new.kind = 'postpone' and new.status = 'open')
  execute function naturecare_private.trg_customer_push_followup();
create trigger customer_push_followup_update after update on naturecare_private.order_followups
  for each row when (new.kind = 'postpone' and new.status = 'open' and (old.status is distinct from new.status
    or old.confirmed is distinct from new.confirmed or old.deliver_from is distinct from new.deliver_from
    or old.deliver_to is distinct from new.deliver_to))
  execute function naturecare_private.trg_customer_push_followup();

revoke all on function naturecare_private.customer_push_due(text, timestamptz) from public, anon, authenticated;
revoke all on function naturecare_private.customer_push_queue(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function naturecare_private.trg_customer_push_order() from public, anon, authenticated;
revoke all on function naturecare_private.trg_customer_push_followup() from public, anon, authenticated;

-- ------------------------------------------------------------------ the sender's side (customer-push function)
-- Hands the due pushes to the function, each once: rows are locked with skip locked and claimed before anything is
-- sent, so two overlapping runs never take the same row (a claim older than five minutes is free again). Each row is
-- checked again now: the order must still be hers and on her app, and not past what the push says (a status push whose
-- status changed, or anything but the final word once the order is delivered, cancelled or returned), and she must still
-- have a browser; otherwise the row is dropped with its reason. The lock-screen text names no order, and the tag is an
-- opaque value; the order travels only in the URL, inside the encrypted message.
create function public.customer_push_claim(p_limit integer default 50) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  k uuid := gen_random_uuid(); n integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  r naturecare_private.customer_push_outbox; o public.orders; targets jsonb; result jsonb := '[]'::jsonb;
begin
  if not coalesce((select enabled from naturecare_private.customer_push_settings), false) then return result; end if;
  for r in select x.* from naturecare_private.customer_push_outbox x
    where x.sent_at is null and x.dropped is null and x.due_at <= pg_catalog.now()
      and (x.claimed_at is null or x.claimed_at < pg_catalog.now() - interval '5 minutes')
    order by x.due_at, x.id limit n for update skip locked
  loop
    -- A lease that lapsed (the function stopped before reporting) counts as an attempt, so nothing repeats for ever.
    if r.claimed_at is not null then
      r.attempts := r.attempts + 1;
      update naturecare_private.customer_push_outbox set attempts = r.attempts, claimed_at = null, claim = null,
        dropped = case when r.attempts >= 5 then 'failed' end, last_error = 'LEASE_LAPSED' where id = r.id;
      if r.attempts >= 5 then continue; end if;
    end if;
    -- Older than 12 hours: the browser would drop it (TTL), and it is no longer news.
    if r.created_at < pg_catalog.now() - interval '12 hours' then
      update naturecare_private.customer_push_outbox set dropped = 'moved_on' where id = r.id; continue;
    end if;
    select * into o from public.orders where id = r.order_id;
    if o.id is null or o.customer_account_id is distinct from r.account_id or o.entry_channel is distinct from 'customer' then
      update naturecare_private.customer_push_outbox set dropped = 'recipient' where id = r.id; continue;
    end if;
    if exists (select 1 from naturecare_private.customer_push_outbox n where n.order_id = r.order_id and n.id > r.id
      and n.dropped is null) then
      update naturecare_private.customer_push_outbox set dropped = 'superseded' where id = r.id; continue;
    end if;
    if (r.kind in ('on_the_way', 'missed', 'delivered', 'cancelled', 'returned') and o.status <> r.status)
      or (r.kind not in ('delivered', 'cancelled', 'returned') and o.status in ('delivered', 'cancelled', 'returned')) then
      update naturecare_private.customer_push_outbox set dropped = 'moved_on' where id = r.id; continue;
    end if;
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
      order by s.created_at) into targets
    from naturecare_private.customer_push_subscriptions s
    where s.account_id = r.account_id and coalesce((s.categories ->> 'orders')::boolean, true);
    if targets is null then
      update naturecare_private.customer_push_outbox set dropped = 'unsubscribed' where id = r.id; continue;
    end if;
    update naturecare_private.customer_push_outbox set claimed_at = pg_catalog.now(), claim = k where id = r.id;
    result := result || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', r.id, 'claim', k, 'kind', r.kind,
      'title', 'NatureCare', 'body', 'تحديث على طلبك', 'url', '/orders/' || r.order_id,
      -- Letters only (the digest's digits mapped onto a to f), so the tag can never spell an order number.
      'tag', 'nc-' || pg_catalog.translate(pg_catalog.left(pg_catalog.md5(r.order_id::text || ':' || r.account_id::text), 16),
        '0123456789', 'abcdefabcd'), 'targets', targets));
  end loop;
  return result;
end $$;

-- What the function did: sent rows are marked; a failed row waits 2, 4, 8 then 16 minutes and is dropped at the fifth
-- failure; a browser the push service no longer knows is removed only while its endpoint and keys are unchanged (she may
-- have saved fresh keys meanwhile). Only rows of the given claim are touched.
create function public.customer_push_settle(p_report jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  c uuid := nullif(p_report ->> 'claim', '')::uuid; e jsonb; n integer; d text;
  sent integer := 0; retry integer := 0; failed integer := 0; removed integer := 0;
begin
  for e in select * from pg_catalog.jsonb_array_elements(coalesce(p_report -> 'results', '[]'::jsonb)) loop
    if coalesce((e ->> 'sent')::boolean, false) then
      update naturecare_private.customer_push_outbox set sent_at = pg_catalog.now(), last_error = null
        where id = (e ->> 'id')::bigint and claim = c and sent_at is null and dropped is null;
      get diagnostics n = row_count; sent := sent + n;
    else
      update naturecare_private.customer_push_outbox set attempts = attempts + 1, claimed_at = null, claim = null,
          last_error = pg_catalog.left(coalesce(e ->> 'error', 'failed'), 200),
          dropped = case when exists (select 1 from naturecare_private.customer_push_outbox n
              where n.order_id = customer_push_outbox.order_id and n.id > customer_push_outbox.id and n.dropped is null)
            then 'superseded' when attempts + 1 >= 5 then 'failed' end,
          due_at = case when attempts + 1 >= 5 then due_at
            else pg_catalog.now() + pg_catalog.make_interval(mins => (2 ^ (attempts + 1))::integer) end
        where id = (e ->> 'id')::bigint and claim = c and sent_at is null and dropped is null
        returning dropped into d;
      if found then if d is null then retry := retry + 1; elsif d = 'failed' then failed := failed + 1; end if; end if;
    end if;
  end loop;
  for e in select * from pg_catalog.jsonb_array_elements(coalesce(p_report -> 'expired', '[]'::jsonb)) loop
    delete from naturecare_private.customer_push_subscriptions
      where id = (e ->> 'id')::uuid and endpoint = e ->> 'endpoint' and p256dh = e ->> 'p256dh' and auth = e ->> 'auth';
    get diagnostics n = row_count; removed := removed + n;
  end loop;
  return pg_catalog.jsonb_build_object('sent', sent, 'retry', retry, 'failed', failed, 'removed', removed);
end $$;

revoke all on function public.customer_push_claim(integer) from public, anon, authenticated, service_role;
revoke all on function public.customer_push_settle(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.customer_push_claim(integer) to service_role;
grant execute on function public.customer_push_settle(jsonb) to service_role;

-- The minute tick: asks the customer-push function to send only when the feature is on, its address is set and a push
-- is due; an empty minute is one probe of the partial index and no call. Never raises.
create function naturecare_private.customer_push_tick() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare s naturecare_private.customer_push_settings; secret text;
begin
  -- Once an hour: settled rows older than 30 days go, and the errors keep their newest 1000.
  if extract(minute from pg_catalog.now()) = 7 then
    delete from naturecare_private.customer_push_outbox
      where created_at < pg_catalog.now() - interval '30 days' and (sent_at is not null or dropped is not null);
    delete from naturecare_private.customer_push_errors where id < (
      select min(id) from (select id from naturecare_private.customer_push_errors order by id desc limit 1000) newest);
  end if;
  select * into s from naturecare_private.customer_push_settings;
  if not coalesce(s.enabled, false) or s.function_url is null then return 'off'; end if;
  if not exists (select 1 from naturecare_private.customer_push_outbox x
    where x.sent_at is null and x.dropped is null and x.due_at <= pg_catalog.now()
      and (x.claimed_at is null or x.claimed_at < pg_catalog.now() - interval '5 minutes')) then
    return 'idle';
  end if;
  select value into secret from public.push_config where key = 'push_secret';
  if secret is null then return 'off'; end if;
  perform net.http_post(url := s.function_url, body := '{"drain": true}'::jsonb,
    headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret));
  return 'called';
exception when others then
  begin
    insert into naturecare_private.customer_push_errors(context, code) values ('tick', sqlstate);
  exception when others then null;
  end;
  return 'error';
end $$;

-- Turns the minute job on or off. The migration never calls it: the owner does, with the feature (handoff entry).
create function naturecare_private.customer_push_schedule(p_on boolean) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron is not available';
  end if;
  if p_on then
    perform cron.schedule('naturecare-customer-push', '* * * * *', 'select naturecare_private.customer_push_tick()');
    return 'scheduled';
  end if;
  if exists (select 1 from cron.job where jobname = 'naturecare-customer-push') then
    perform cron.unschedule('naturecare-customer-push');
  end if;
  return 'unscheduled';
end $$;

revoke all on function naturecare_private.customer_push_tick() from public, anon, authenticated;
revoke all on function naturecare_private.customer_push_schedule(boolean) from public, anon, authenticated;
