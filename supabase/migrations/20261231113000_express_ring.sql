-- A fast order rings on the captain's phone (owner, 29 December 2026): one full minute, also with the app closed and the
-- screen locked, until he accepts or declines.
--
-- The minute is the phone's: it rings for a minute, or for what is left when less is left, and then shows the offer quietly
-- until the time of the area (express_policy.reply) is over. Here is what the phone is told, and what it may say back.
--
-- Why: an offer reached the captain as one ordinary notice with one sound. He missed it, its minute ran out and the order went
-- to somebody else.
--
-- What:
-- 1. captain_enable_ring: the installed app says, signed in, that this phone can ring (the builds from this one on). The phone
--    is kept with its binding and its session (ring_devices), and it is asked for as itself: my_captain_id answers with the
--    claims of that session. So a phone that was signed out or handed to another account, a session that ended, a stopped
--    captain, maintenance and a restored backup all end it at once, with nothing to clean up. A phone he left for another one
--    without signing out stops as well: when he has opened the app on the other a week after he last opened it there.
-- 2. express_offer hands send-push the offer by its own name (kind express_offer). The notice in the app keeps its kind and its
--    words, and the push keeps every field of before, so an older send-push sends what it sent. The one deployed with this
--    lets the notice of a browser and of an older build live for the time that is left, no longer for a day.
-- 3. express_ring_reach(order, captain), for send-push alone: at the moment of sending, the phones that ring and what they are
--    told: the time left, the area, the fee, and how many orders he has now. Nothing of the customer is in it.
-- 4. express_ring_answer, for native-device alone: a phone says that it rang (express_rings), and accepts or declines for its
--    captain without opening the app. It shows its secret, its binding and a session that still lives; then express_captain is
--    asked as that session. The app and the phone have one rule, and the log of the order names the captain either way;
--    express_rings keeps that the answer came from the ring. An offer is named by its order and the end of its time, and an
--    answer that is sent twice, after a lost reply, is told how the first one ended.
-- 5. An offer that ends before its time (accepted, declined, withdrawn, or denied by the customer) is told to his other phones
--    that ring (kind express_offer_end), never to the one he answered from. At the end of the time each phone stops by itself.
--
-- Order: send-push and native-device are deployed first, then this. The other way round nothing breaks: the older send-push
-- sends the ordinary notice and refuses the word of the end, which only a phone that rings would wait for.
--
-- To go back: docs/verification/express-ring-rollback.sql (a test runs it). An offer is an ordinary notice again.

-- When a write is in the way it is this migration that gives up with nothing changed, never the write.
set local lock_timeout = '800ms';

-- No key to auth.sessions: a session that is gone must still be seen as ended.
create table naturecare_private.ring_devices (
  installation_id uuid primary key references public.native_push_devices(installation_id) on delete cascade,
  binding_id uuid not null,
  session_id uuid not null,
  said_at timestamptz not null default now()
);
-- When a phone rang for an offer: what tells an offer nobody heard from one nobody answered. And when it was answered from the
-- ring, which asks for no lock and no finger: the log of the order names the captain either way.
create table naturecare_private.express_rings (
  sale uuid not null references naturecare_private.express_contract(id) on delete cascade,
  offered_until timestamptz not null,
  installation_id uuid not null,
  captain_id uuid not null,
  rang_at timestamptz not null default clock_timestamp(),
  answered_at timestamptz,
  primary key (sale, offered_until, installation_id)
);
alter table naturecare_private.ring_devices enable row level security;
alter table naturecare_private.express_rings enable row level security;
revoke all on naturecare_private.ring_devices, naturecare_private.express_rings from public, anon, authenticated;

create function naturecare_private.epoch_ms(p_at timestamptz)
returns bigint language sql stable set search_path = '' as $$ select floor(extract(epoch from p_at) * 1000)::bigint $$;

create function public.captain_enable_ring(p_installation uuid, p_binding uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into naturecare_private.ring_devices as saved (installation_id, binding_id, session_id)
    select d.installation_id, d.binding_id, (auth.jwt() ->> 'session_id')::uuid from public.native_push_devices d
    where d.installation_id = p_installation and d.binding_id = p_binding and d.user_id = auth.uid()
      and d.app_scope = 'captain' and d.captain_id = public.my_captain_id() and d.enabled
  on conflict (installation_id) do update set binding_id = excluded.binding_id, session_id = excluded.session_id, said_at = excluded.said_at;
  return found;
end $$;

-- The claims a phone speaks with: its account, its session, and the moment it last showed that it was signed in (as in
-- console_push_targets); the app says so at every start. Null for a phone that does not ring, and for one he left a week ago
-- for another that is still signed in: whoever holds it can answer without unlocking it.
create function naturecare_private.ring_claims(p_installation uuid)
returns text language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sub', d.user_id, 'session_id', r.session_id, 'iat', extract(epoch from r.said_at), 'role', 'authenticated')::text
  from public.native_push_devices d join naturecare_private.ring_devices r on r.installation_id = d.installation_id and r.binding_id = d.binding_id
    join auth.users u on u.id = d.user_id and (u.banned_until is null or u.banned_until <= now())
  where d.installation_id = p_installation and d.app_scope = 'captain' and d.enabled
    and not exists (select from public.native_push_devices n join naturecare_private.ring_devices l on l.installation_id = n.installation_id and l.binding_id = n.binding_id
        join auth.sessions s on s.id = l.session_id
      where n.user_id = d.user_id and n.app_scope = 'captain' and n.enabled and l.said_at > r.said_at + interval '7 days')
$$;

-- The phones of a captain that ring now.
create function naturecare_private.ring_phones(p_captain uuid)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text)
language plpgsql security definer set search_path = '' as $$
declare caller text := current_setting('request.jwt.claims', true);
begin
  for installation_id, fcm_token, binding_id, app_scope in
    select d.installation_id, d.fcm_token, d.binding_id, d.app_scope from public.native_push_devices d
    where d.captain_id = p_captain and d.app_scope = 'captain' and d.enabled order by d.installation_id
  loop
    perform set_config('request.jwt.claims', coalesce(naturecare_private.ring_claims(installation_id), ''), true);
    if public.my_captain_id() = p_captain then return next; end if;
  end loop;
  perform set_config('request.jwt.claims', coalesce(caller, ''), true);
end $$;

-- A push that cannot be queued never stops the work it tells about (as in dispatch_order_push).
create function naturecare_private.queue_push(p_message jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare target text; secret text;
begin
  select value into target from public.push_config where key = 'fn_url';
  select value into secret from public.push_config where key = 'push_secret';
  if target is null or secret is null then return; end if;
  perform net.http_post(url := target, body := p_message, headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret));
exception when others then raise warning 'Push delivery could not be queued';
end $$;

-- What public.notify writes and sends for a captain, with the name of the offer on the push.
create function naturecare_private.express_offer_notice(p_captain uuid, p_title text, p_body text, p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare notice uuid;
begin
  insert into public.notifications(audience, captain_id, kind, level, title, body, order_id)
  values ('captain', p_captain, 'new_order', 'info', p_title, p_body, p_order) returning id into notice;
  if exists (select from public.push_subscriptions s where s.captain_id = p_captain)
    or exists (select from public.native_push_devices d where d.enabled and d.app_scope = 'captain' and d.captain_id = p_captain) then
    perform naturecare_private.queue_push(jsonb_build_object('kind', 'express_offer', 'admins', false, 'captain_id', p_captain,
      'title', p_title, 'body', p_body, 'tag', 'notification:' || notice, 'order_id', p_order,
      'url', '/captain.html?order=' || p_order, 'icon', '/icons/captain-192.png'));
  end if;
end $$;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.express_offer(uuid,uuid[])'::regprocedure);
  old text := $q$perform public.notify('captain',candidate.cap_id,'new_order','info','⚡ Express$q$;
  new text := $q$perform naturecare_private.express_offer_notice(candidate.cap_id,'⚡ Express$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of express_offer'; end if;
  execute replace(src, old, new);
end $migration$;

-- How an offer stands for the captain it was made to, by the rule of express_captain: «open» can be accepted, «held» is denied by
-- its customer, «accepted» and «declined» are his own answers, «over» ran out of time, «gone» was taken back.
create function naturecare_private.express_offer_state(p_order uuid, p_until bigint, p_captain uuid, p_user uuid)
returns text language sql volatile security definer set search_path = '' as $$
  select coalesce((
    select case
      when his and x.phase = 'offered' then case when clock_timestamp() > x.offered_until then 'over' when x.approval in ('unknown', 'dispute') then 'held' else 'open' end
      when his and x.phase in ('accepted', 'moving', 'late', 'completed') then 'accepted'
      when exists (select from naturecare_private.express_events e where e.sale = x.id and e.event = 'declined' and e.actor = p_user
        and e.at_time >= to_timestamp(p_until / 1000.0) - make_interval(mins => (x.policy ->> 'reply')::int)) then 'declined'
    end
    from naturecare_private.express_contract x join public.orders o on o.id = x.id
      cross join lateral (select o.captain_id = p_captain and naturecare_private.epoch_ms(x.offered_until) = p_until his) h
    where x.id = p_order), case when naturecare_private.epoch_ms(clock_timestamp()) > p_until then 'over' else 'gone' end)
$$;

create function public.express_ring_reach(p_order uuid, p_captain uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare moment timestamptz := clock_timestamp(); told jsonb;
begin
  select jsonb_build_object('now', naturecare_private.epoch_ms(moment), 'until', naturecare_private.epoch_ms(x.offered_until),
      'start', naturecare_private.epoch_ms(x.start_by), 'number', o.order_no, 'area', a.name,
      'base', x.base_fee, 'fee', x.base_fee + x.extra, 'factor', x.policy -> 'factor', 'near', w.near, 'active', w.active)
    into told
    from public.orders o join naturecare_private.express_contract x on x.id = o.id join public.delivery_areas a on a.id = o.area_id
      -- What he is out with now: not an offer that waits for his answer, nor an order postponed to another time.
      cross join lateral (select count(*) filter (where b.area_id = o.area_id) near, count(*) active from public.orders b
        where b.captain_id = p_captain and b.id <> o.id and b.fulfillment_type <> 'shipping' and b.status <> all (array['delivered', 'returned', 'cancelled'])
          and not exists (select from naturecare_private.express_contract e where e.id = b.id and e.phase = 'offered')
          and not exists (select from naturecare_private.order_followups f where f.order_id = b.id and f.kind = 'postpone' and f.status = 'open' and f.deliver_from > moment)) w
    where o.id = p_order and o.captain_id = p_captain and x.phase = 'offered' and x.offered_until > moment and x.approval not in ('unknown', 'dispute');
  if told is null then return null; end if;
  return told || jsonb_build_object('devices', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from naturecare_private.ring_phones(p_captain) p));
end $$;

create function public.express_ring_devices(p_captain uuid, p_except uuid default null)
returns table(installation_id uuid, fcm_token text, binding_id uuid, app_scope text)
language sql security definer set search_path = '' as $$
  select p.* from naturecare_private.ring_phones(p_captain) p where p.installation_id is distinct from p_except
$$;

create function public.express_ring_answer(p_installation uuid, p_secret_hash text, p_binding uuid, p_order uuid, p_until bigint, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller text := current_setting('request.jwt.claims', true); captain uuid; o public.orders; x naturecare_private.express_contract; stands text;
begin
  if p_action is null or p_action not in ('ring', 'accept', 'decline') then raise exception 'Unknown ring action'; end if;
  select d.captain_id into captain from public.native_push_devices d
    where d.installation_id = p_installation and d.secret_hash = p_secret_hash and d.binding_id = p_binding and d.app_scope = 'captain' and d.enabled;
  perform set_config('request.jwt.claims', case when captain is null then '' else coalesce(naturecare_private.ring_claims(p_installation), '') end, true);
  if public.my_captain_id() is distinct from captain or captain is null then
    perform set_config('request.jwt.claims', coalesce(caller, ''), true);
    return '{"state": "refused"}';
  end if;

  -- The order, then its contract, as express_captain locks them. The order first with a lock that lets a row refer to it:
  -- express_worker('next') holds the contract while it writes such a row, and a full lock here made each wait for the other.
  -- Only an order of his own is held, whatever number the phone sends.
  select b.* into o from public.orders b where b.id = p_order and b.captain_id = captain for no key update;
  select e.* into x from naturecare_private.express_contract e where e.id = o.id for update;
  stands := naturecare_private.express_offer_state(p_order, p_until, captain, auth.uid());
  if x.phase = 'offered' and naturecare_private.epoch_ms(x.offered_until) = p_until then
    insert into naturecare_private.express_rings(sale, offered_until, installation_id, captain_id)
    values (x.id, x.offered_until, p_installation, captain) on conflict do nothing;
    -- He may still put down what he can no longer accept, and the order goes on sooner.
    if p_action = 'decline' or p_action = 'accept' and stands = 'open' then
      perform public.express_captain(p_action, jsonb_build_object('order', p_order));
      update naturecare_private.express_rings r set answered_at = clock_timestamp()
        where r.sale = x.id and r.offered_until = x.offered_until and r.installation_id = p_installation;
      stands := naturecare_private.express_offer_state(p_order, p_until, captain, auth.uid());
    end if;
  end if;
  perform set_config('request.jwt.claims', coalesce(caller, ''), true);
  return jsonb_strip_nulls(jsonb_build_object('state', stands, 'now', naturecare_private.epoch_ms(clock_timestamp()), 'until', p_until,
    'number', o.order_no, 'start', naturecare_private.epoch_ms(x.start_by),
    -- To whom it went when he declined it: another captain, or the administration when none was left.
    'next', case when stands = 'declined' then (select case when b.captain_id = captain then 'office' else 'captain' end from public.orders b where b.id = p_order) end));
end $$;

create function naturecare_private.express_offer_ended()
returns trigger language plpgsql security definer set search_path = '' as $$
declare captain uuid; mine boolean; answered_on uuid;
begin
  if clock_timestamp() > old.offered_until then return null; end if;
  select o.captain_id, o.captain_id = public.my_captain_id() into captain, mine from public.orders o where o.id = old.id;
  if mine then select r.installation_id into answered_on from naturecare_private.ring_devices r where r.session_id::text = auth.jwt() ->> 'session_id'; end if;
  if exists (select from public.express_ring_devices(captain, answered_on)) then
    perform naturecare_private.queue_push(jsonb_build_object('kind', 'express_offer_end', 'order_id', old.id, 'captain_id', captain,
      'until', naturecare_private.epoch_ms(old.offered_until), 'except', answered_on, 'why', case when new.phase = 'offered' then 'held'
        when new.phase = 'accepted' then 'accepted' when mine and new.phase in ('regular', 'review') then 'declined' else 'withdrawn' end));
  end if;
  return null;
exception when others then raise warning 'The end of a fast offer could not be told'; return null;
end $$;
create trigger nc_express_offer_ended after update on naturecare_private.express_contract for each row
  when (old.phase = 'offered' and (new.phase <> 'offered' or new.approval in ('unknown', 'dispute') and old.approval not in ('unknown', 'dispute')))
  execute function naturecare_private.express_offer_ended();

revoke all on function naturecare_private.epoch_ms(timestamptz), naturecare_private.ring_claims(uuid), naturecare_private.ring_phones(uuid),
  naturecare_private.queue_push(jsonb), naturecare_private.express_offer_notice(uuid, text, text, uuid),
  naturecare_private.express_offer_state(uuid, bigint, uuid, uuid), naturecare_private.express_offer_ended() from public, anon, authenticated;
revoke all on function public.captain_enable_ring(uuid, uuid) from public, anon;
grant execute on function public.captain_enable_ring(uuid, uuid) to authenticated;
revoke all on function public.express_ring_reach(uuid, uuid), public.express_ring_devices(uuid, uuid),
  public.express_ring_answer(uuid, text, uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.express_ring_reach(uuid, uuid), public.express_ring_devices(uuid, uuid),
  public.express_ring_answer(uuid, text, uuid, uuid, bigint, text) to service_role;

notify pgrst, 'reload schema';
