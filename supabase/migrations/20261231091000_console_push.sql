-- The console's notices reach the phone (idea 2): one generic line for each kind of work, to every employee, in the sections
-- the account may open.
--
-- Why: a push to the administration carried the whole notice, with the customer's name, phone, address and amounts, to the
-- lock screens of full administrators only, and opened /admin.html, which is no more. The staff got nothing.
--
-- What:
-- 1. dispatch_order_push: for the administration it hands send-push the id of the notice and nothing else, and only when a
--    device is there and somebody has chosen that kind. The captain's part is untouched, word for word. push_to_admins, which
--    did the same and which nothing calls any more, keeps its name and sends nothing.
-- 2. console_push_targets(notice), for send-push alone: at the moment of sending, the devices the notice may reach and the
--    line each of them gets: «4 طلبات قرار بانتظارك», the kind, the count and the target. A device is asked for with the claims
--    of its own session, so console_can_access itself answers: a grant that was removed, a closed account, a signed-out device
--    or a restored backup ends it at once, with nothing to clean up. The map from a kind to its section is notice_kinds, of the
--    notification centre (20261231042000).
--    The kinds go into eleven lines (console_push_groups). A line counts what still waits, each record once; three of them
--    also carry news, which count while they are unread and less than a day old. Work that was settled before the push left
--    is not told. One item opens its record, several open their list, and items of two pages open the notice centre. The
--    search text of a target (a person's or a product's name) is left out.
-- 3. console_push_settings, by account and so the same on all its devices: the lines, five of them on from the start, and the
--    quiet hours by the clock of Damascus, also across midnight. What comes in the quiet hours stays in the centre and is not
--    sent later; a phone that was off is not woken by an older push either (ttl). admin_push_settings reads them and
--    admin_push_settings_save changes only what it names; both show and take only the lines of the account's own sections.
--    A choice left by a section that was taken away is kept for the day it is given back.
-- 4. save_admin_push_subscription: open to every account of the console, the owner without a row in admins and the staff
--    included, and it remembers the session that turned the device on (console_push_devices). A subscription saved before this
--    has no session and is silent until the console saves it again. A device whose session has ended can be taken by the next
--    account that signs in on it. remove_push_subscription is the way off and needed no change.
-- 5. earnings_request_withdrawal and marketer_edit_pickup: a pickup request that no captain takes, a new one or one that was
--    edited to an area without a captain, tells the administration, with its number in the title, by which the centre finds
--    the record. It told nobody.
-- web_push_targets and native_push_targets stay as they are: the captains use them, and the send-push of before.
--
-- Order: send-push is deployed first (it serves the database of before too), then this. The other way round nothing breaks,
-- but the administration gets no push until the function is there: the old one refuses the new message.
--
-- To go back: docs/verification/console-push-rollback.sql (a test runs it). The choices of the accounts are lost with it.

-- When a write is in the way it is this migration that gives up with nothing changed, never the write.
set local lock_timeout = '800ms';

-- A line of the settings: its name there, whether it is on from the start, and the noun it counts (one, two, 3 to 10, more).
create function naturecare_private.console_push_groups()
returns table(place integer, id text, label text, main boolean, one text, two text, few text, many text)
language sql immutable set search_path = '' as $$
  values (1, 'decision', 'طلب قرار من كابتن', true, 'طلب قرار', 'طلبا قرار', 'طلبات قرار', 'طلب قرار'),
    (2, 'escalated', 'متابعة تحتاج تدخل الإدارة', true, 'متابعة', 'متابعتان', 'متابعات', 'متابعة'),
    (3, 'payment', 'دفعة أو مصروف بانتظار التأكيد', true, 'طلب تأكيد من كابتن', 'طلبا تأكيد من الكباتن', 'طلبات تأكيد من الكباتن', 'طلب تأكيد من الكباتن'),
    (4, 'price', 'طلب تعديل سعر', true, 'طلب تعديل سعر', 'طلبا تعديل سعر', 'طلبات تعديل سعر', 'طلب تعديل سعر'),
    (5, 'withdrawal', 'طلب قبض بلا كابتن', true, 'طلب قبض', 'طلبا قبض', 'طلبات قبض', 'طلب قبض'),
    (6, 'status', 'حركة الطلبات', false, 'طلب', 'طلبان', 'طلبات', 'طلبًا'),
    (7, 'exchange', 'طلبات التبديل', false, 'طلب تبديل', 'طلبا تبديل', 'طلبات تبديل', 'طلب تبديل'),
    (8, 'round', 'جولات الكباتن', false, 'جولة', 'جولتان', 'جولات', 'جولة'),
    (9, 'supply', 'التزويد والتوفّر', false, 'عمل', 'عملان', 'أعمال', 'عملًا'),
    (10, 'teams', 'المشرفات والفرق', false, 'عمل', 'عملان', 'أعمال', 'عملًا'),
    (11, 'money', 'الأرصدة والاستثمار', false, 'عمل', 'عملان', 'أعمال', 'عملًا')
$$;

-- The line of each kind sent to the administration, and whether it tells something when its record does not wait. A kind that is
-- not here is never pushed; a test holds the list to the kinds the functions write.
create function naturecare_private.console_push_kinds()
returns table(kind text, line text, news boolean) language sql immutable set search_path = '' as $$
  values ('decision_request', 'decision', false), ('followup_escalated', 'escalated', false), ('followup_cancel_request', 'escalated', false),
    ('payment_request', 'payment', false), ('price_request', 'price', false), ('withdrawal', 'withdrawal', false),
    ('status', 'status', true), ('staff_order', 'status', true), ('new_order', 'status', true), ('order_edit', 'status', false),
    ('order_return', 'status', true), ('captain_note', 'status', true), ('payment_method', 'status', true),
    ('order_exchange', 'exchange', false), ('round_closed', 'round', false),
    ('supply_request', 'supply', false), ('availability_inquiry', 'supply', false), ('availability_suggestion', 'supply', true),
    ('supervisor_application', 'teams', false), ('supervisor_escalation', 'teams', false), ('team_request', 'teams', false),
    ('invest_deposit', 'money', false), ('peer_transfer', 'money', true), ('negative_balance', 'money', true), ('info', 'money', true)
$$;

-- «طلب قبض بانتظارك», «3 طلبات بانتظارك و5 تحديثات: حركة الطلبات». The name of the line follows where the noun does not say it.
create function naturecare_private.console_push_words(p_line text, p_waiting integer, p_news integer)
returns text language sql immutable set search_path = '' as $$
  with said as (
    select g.label, g.one = 'عمل' or p_news > 0 named, (select case when n = 1 then g.one when n = 2 then g.two when n % 100 between 3 and 10 then n || ' ' || g.few
        when n % 100 > 10 then n || ' ' || g.many else n || ' ' || g.one end from (select p_waiting n) w where n > 0) work,
      (select case when n = 1 then 'تحديث' when n = 2 then 'تحديثان' when n % 100 between 3 and 10 then n || ' تحديثات'
        when n % 100 > 10 then n || ' تحديثًا' else n || ' تحديث' end from (select p_news n) w where n > 0) news,
      case when p_news = 2 then ' جديدان' when p_news % 100 between 3 and 10 then ' جديدة' when p_news % 100 > 10 then ' جديدًا' else ' جديد' end fresh
    from naturecare_private.console_push_groups() g where g.id = p_line)
  select case when work is null then news || fresh else work || ' بانتظارك' || coalesce(' و' || news, '') end || case when named then ': ' || label else '' end from said
$$;

-- What an account chose, for all its devices. A line that is not in kinds follows its own beginning.
create table naturecare_private.console_push_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kinds jsonb not null default '{}' check (jsonb_typeof(kinds) = 'object'),
  quiet boolean not null default true,
  quiet_from time not null default '22:00',
  quiet_to time not null default '08:00',
  updated_at timestamptz not null default now()
);
-- The session a browser was turned on in. No key to auth.sessions: a session that is gone must still be seen as ended.
create table naturecare_private.console_push_devices (
  subscription_id uuid primary key references public.push_subscriptions(id) on delete cascade,
  session_id uuid not null,
  saved_at timestamptz not null default now()
);
alter table naturecare_private.console_push_settings enable row level security;
alter table naturecare_private.console_push_devices enable row level security;
revoke all on naturecare_private.console_push_settings, naturecare_private.console_push_devices from public, anon, authenticated;

-- Whether a moment is in the quiet hours, by the clock of Damascus. The end is not in them.
create function naturecare_private.console_push_quiet(p_from time, p_to time, p_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select case when p_from <= p_to then clock >= p_from and clock < p_to else clock >= p_from or clock < p_to end
  from (select (p_at at time zone 'Asia/Damascus')::time clock) c
$$;

-- The sections this account may open now; none for anybody who is not of the console.
create function naturecare_private.console_open_sections()
returns text[] language sql stable security definer set search_path = '' as $$
  select array(select s from unnest(naturecare_private.console_sections()) s where public.console_can_access(s, false))
$$;

-- The lines that hold a kind of these sections. peer_transfer belongs to two, by what was transferred.
create function naturecare_private.console_push_lines(p_sections text[])
returns text[] language sql immutable set search_path = '' as $$
  select array(select distinct p.line from naturecare_private.console_push_kinds() p join naturecare_private.notice_kinds() k on k.kind = p.kind
    where k.section = any(p_sections) or k.also = any(p_sections) or (k.section is null and p_sections && array['peer-cash', 'peer-stock']))
$$;

create function public.admin_push_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mine text[] := naturecare_private.console_open_sections(); s naturecare_private.console_push_settings;
begin
  if cardinality(mine) = 0 then raise sqlstate 'PT403' using message = 'يلزم حساب إدارة'; end if;
  select * into s from naturecare_private.console_push_settings x where x.user_id = public.current_business_auth_id();
  return jsonb_build_object('kinds', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'label', g.label, 'main', g.main,
      'on', coalesce((s.kinds ->> g.id)::boolean, g.main)) order by g.place) from naturecare_private.console_push_groups() g
      where g.id = any(naturecare_private.console_push_lines(mine))), '[]'::jsonb),
    'quiet', jsonb_build_object('on', coalesce(s.quiet, true), 'from', to_char(coalesce(s.quiet_from, '22:00'), 'HH24:MI'),
      'to', to_char(coalesce(s.quiet_to, '08:00'), 'HH24:MI'), 'zone', 'Asia/Damascus'));
end $$;

-- Changes what is named and leaves the rest, so two devices that save at once lose nothing. Answers as admin_push_settings.
create function public.admin_push_settings_save(p_kinds jsonb default '{}', p_quiet jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare mine text[] := naturecare_private.console_open_sections(); s naturecare_private.console_push_settings; hour constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  picked jsonb := coalesce(p_kinds, '{}'); night jsonb := coalesce(p_quiet, '{}');
begin
  if cardinality(mine) = 0 then raise sqlstate 'PT403' using message = 'يلزم حساب إدارة'; end if;
  if jsonb_typeof(picked) <> 'object' then raise sqlstate 'PT400' using message = 'اختيار الأنواع غير صالح'; end if;
  if exists (select from jsonb_object_keys(picked) k where k not in (select g.id from naturecare_private.console_push_groups() g)) then
    raise sqlstate 'PT400' using message = 'نوع إشعار غير معروف'; end if;
  if exists (select from jsonb_each(picked) e where jsonb_typeof(e.value) <> 'boolean') then raise sqlstate 'PT400' using message = 'اختيار الأنواع غير صالح'; end if;
  if not array(select jsonb_object_keys(picked)) <@ naturecare_private.console_push_lines(mine) then
    raise sqlstate 'PT403' using message = 'هذا النوع خارج أقسام حسابك'; end if;
  if jsonb_typeof(night) <> 'object' then raise sqlstate 'PT400' using message = 'وقت ساعات الهدوء غير صالح'; end if;
  if exists (select from jsonb_object_keys(night) k where k not in ('on', 'from', 'to')) or jsonb_typeof(night -> 'on') <> 'boolean'
    or night ->> 'from' !~ hour or night ->> 'to' !~ hour then raise sqlstate 'PT400' using message = 'وقت ساعات الهدوء غير صالح'; end if;
  insert into naturecare_private.console_push_settings as saved (user_id, kinds, quiet, quiet_from, quiet_to)
  values (public.current_business_auth_id(), picked, coalesce((night ->> 'on')::boolean, true), coalesce((night ->> 'from')::time, '22:00'), coalesce((night ->> 'to')::time, '08:00'))
  on conflict (user_id) do update set kinds = saved.kinds || picked, quiet = coalesce((night ->> 'on')::boolean, saved.quiet),
    quiet_from = coalesce((night ->> 'from')::time, saved.quiet_from), quiet_to = coalesce((night ->> 'to')::time, saved.quiet_to), updated_at = now()
  returning * into s;
  if s.quiet and s.quiet_from = s.quiet_to then raise sqlstate 'PT400' using message = 'بداية ساعات الهدوء ونهايتها متساويتان'; end if;
  return public.admin_push_settings();
end $$;

-- Whether a notice is worth a call to send-push: a device is there and its line is on for somebody. It runs in the transaction
-- of the captain or the customer who caused the notice, so it looks at nothing else; console_push_targets decides.
create function naturecare_private.console_push_wanted(p_notice uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (exists (select from naturecare_private.console_push_devices) or exists (select from public.native_push_devices d where d.enabled and d.app_scope = 'admin'))
    and exists (select from public.notifications n join naturecare_private.console_push_kinds() k on k.kind = n.kind join naturecare_private.console_push_groups() g on g.id = k.line
      where n.id = p_notice and n.audience = 'admin'
        and (g.main or exists (select from naturecare_private.console_push_settings s where s.kinds @> jsonb_build_object(g.id, true))))
$$;

create function public.console_push_targets(p_notice uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller text := current_setting('request.jwt.claims', true); n public.notifications; g record; d record; told uuid; found_waiting jsonb;
  sections text[]; mine text[]; full_admin boolean; waits integer; news integer; pages integer; listed boolean; target jsonb; message jsonb; ttl integer; reached jsonb := '[]';
begin
  select x.* into n from public.notifications x where x.id = p_notice and x.audience = 'admin';
  select v.* into g from naturecare_private.console_push_kinds() k join naturecare_private.console_push_groups() v on v.id = k.line where k.kind = n.kind;
  if g.id is null or not owner_private.push_delivery_allowed() then return reached; end if;
  sections := array(select distinct s from naturecare_private.console_push_kinds() p join naturecare_private.notice_kinds() k on k.kind = p.kind
    cross join lateral unnest(case when k.section is null then array['peer-cash', 'peer-stock'] else array[k.section, k.also] end) s where p.line = g.id and s is not null);

  for d in
    select u.id, lower(u.email) email, x.session_id, x.signed_at, x.web, x.native, coalesce(c.quiet, true) quiet, coalesce(c.quiet_from, '22:00') quiet_from
    from (
      select s.auth_user_id user_id, v.session_id, v.saved_at signed_at, jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) web, null::jsonb native
        from naturecare_private.console_push_devices v join public.push_subscriptions s on s.id = v.subscription_id
        where s.app_scope = 'admin' and owner_private.web_push_endpoint_allowed(s.endpoint)
      union all
      -- The installed administrator app says when it signs out (enabled) but not in which session it was signed in, so one of those
      -- the account had then must still be there: a later sign-in is not of this phone. The moment is the one of its preference,
      -- which a sign-in on the phone alone writes; the device's own moves with every new address, for which nobody signs in.
      select m.user_id, (select o.id from auth.sessions o where o.user_id = m.user_id and o.created_at <= least(m.updated_at, b.updated_at)
            and (o.not_after is null or o.not_after > now()) order by o.created_at desc limit 1),
          least(m.updated_at, b.updated_at), null, jsonb_build_object('installation_id', m.installation_id, 'fcm_token', m.fcm_token, 'binding_id', m.binding_id, 'app_scope', m.app_scope)
        from public.native_push_devices m join public.native_push_preferences b on b.user_id = m.user_id and b.app_scope = m.app_scope
        where m.enabled and m.app_scope = 'admin') x
      join auth.users u on u.id = x.user_id and (u.banned_until is null or u.banned_until <= now())
      left join naturecare_private.console_push_settings c on c.user_id = u.id
    where coalesce((c.kinds ->> g.id)::boolean, g.main)
      and not (coalesce(c.quiet, true) and naturecare_private.console_push_quiet(coalesce(c.quiet_from, '22:00'), coalesce(c.quiet_to, '08:00'), now()))
    order by u.id
  loop
    -- The device speaks for itself: its account, its session, and the moment it last showed that it was signed in.
    perform set_config('request.jwt.claims', jsonb_build_object('sub', d.id, 'email', d.email, 'session_id', d.session_id,
      'iat', extract(epoch from d.signed_at), 'role', 'authenticated')::text, true);
    mine := array(select s from unnest(sections) s where public.console_can_access(s, false));
    if cardinality(mine) = 0 then continue; end if;

    if d.id is distinct from told then
      told := d.id; message := null; full_admin := coalesce(naturecare_private.console_full_admin(), false);
      -- What still waits in this line, once for all the accounts, found as the notification centre finds it.
      if found_waiting is null then
        select coalesce(jsonb_agg(jsonb_build_object('notice', w.id, 'kind', w.kind, 'record', r.record_id, 'peer', (select 'peer-' || t.kind from naturecare_private.peer_transfers t where t.id = w.peer_transfer_id))), '[]')
          into found_waiting from public.notifications w cross join lateral naturecare_private.notice_record(w) r
          where w.audience = 'admin' and w.kind in (select p.kind from naturecare_private.console_push_kinds() p where p.line = g.id)
            and w.id in (select naturecare_private.notices_to_check()) and r.waiting;
      end if;
      with waiting as (
        -- «status» waits when it is about a fast delivery, which only a full administrator can settle: news for everybody else.
        select w.notice, w.kind, w.record, w.peer from jsonb_to_recordset(found_waiting) w(notice uuid, kind text, record uuid, peer text) where full_admin or w.kind <> 'status'
      ), items as (
        select w.notice, w.kind, w.record, w.peer, true work from waiting w
        union all
        select x.id, x.kind, null, (select 'peer-' || t.kind from naturecare_private.peer_transfers t where t.id = x.peer_transfer_id), false from public.notifications x
          where x.audience = 'admin' and x.kind = any(array(select p.kind from naturecare_private.console_push_kinds() p where p.line = g.id and p.news))
            and x.created_at > now() - interval '1 day' and not d.email = any(x.read_by) and x.id not in (select w.notice from waiting w)
      ), open as (
        select i.*, jsonb_strip_nulls(jsonb_build_object('route', o.route, 'page', k.page)) page from items i join naturecare_private.notice_kinds() k on k.kind = i.kind
          cross join lateral (select case when k.section = any(mine) then k.section when k.also = any(mine) then k.also when i.peer = any(mine) then i.peer end route) o
          where o.route is not null
      )
      select count(distinct i.record) filter (where i.work), count(*) filter (where not i.work), count(distinct i.page), min(i.page::text)::jsonb, coalesce(bool_or(i.notice = n.id), false)
        into waits, news, pages, target, listed from open i;
      -- Settled, or read, before the push left.
      if listed then
        if waits + news = 1 then
          -- The search text of a target is a name: it stays here.
          target := coalesce(nullif(naturecare_private.notice_json(n, d.email, mine, array[]::text[]) -> 'target', 'null') - 'search', target);
        elsif pages > 1 then target := '{"route": "notifications"}'; end if;
        message := jsonb_build_object('title', 'NatureCare', 'body', naturecare_private.console_push_words(g.id, waits, news), 'tag', 'console:' || g.id,
          'kind', g.id, 'count', waits + news, 'target', target, 'icon', '/icons/admin-192.png',
          'url', '/console?open=' || (target ->> 'route') || coalesce((select string_agg('&' || e.key || '=' || e.value, '' order by e.key) from jsonb_each_text(target) e where e.key <> 'route'), ''));
      end if;
    end if;
    if message is null then continue; end if;
    -- A phone that is off gets it later, but not once the quiet hours have begun.
    ttl := case when d.quiet then ceil(extract(epoch from d.quiet_from - (now() at time zone 'Asia/Damascus')::time)) else 0 end;
    if ttl <= 0 then ttl := ttl + 86400; end if;
    reached := reached || jsonb_build_object('message', message, 'ttl', ttl, 'web', d.web, 'native', d.native);
  end loop;
  perform set_config('request.jwt.claims', coalesce(caller, ''), true);

  return coalesce((select jsonb_agg(x) from (
    select r -> 'message' message, (r ->> 'ttl')::integer ttl, coalesce(jsonb_agg(r -> 'web') filter (where r -> 'web' <> 'null'), '[]') web,
      coalesce(jsonb_agg(r -> 'native') filter (where r -> 'native' <> 'null'), '[]') native
    from jsonb_array_elements(reached) r group by 1, 2) x), '[]');
end $$;

do $migration$
declare src text := pg_get_functiondef('public.dispatch_order_push(text,uuid,text,text,text,uuid)'::regprocedure);
  old text := $q$
  if not exists(select 1 from push_subscriptions where admin_email is not null)
   and not exists(select 1 from native_push_devices where enabled and app_scope='admin') then return; end if;
  role_path:='/admin.html';
$q$;
  new text := $q$
  -- Nothing of the notice leaves, only its id: send-push asks console_push_targets for the devices and their line.
  if not naturecare_private.console_push_wanted(substring(p_tag from '^notification:([0-9a-f-]{36})$')::uuid) then return; end if;
  perform net.http_post(url:=u,body:=jsonb_build_object('kind','console_notice','notice',substring(p_tag from 14)),
   headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
  return;
$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of dispatch_order_push'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('public.earnings_request_withdrawal(uuid,numeric,uuid)'::regprocedure);
  old text := $q$
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
$q$;
  new text := $q$
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  else
    perform public.notify('admin', null, 'withdrawal', 'warn', 'طلب قبض بلا كابتن #' || w.request_no,
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || trim_scale(w.amount - w.fee)::text || ' ل.س', null);
  end if;
$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of earnings_request_withdrawal'; end if;
  execute replace(src, old, new);
end $migration$;

-- An edit asks for the captain of the area again. When the request had one and has none now, it waits for the administration
-- from this moment on; one that waited there before the edit is no news.
do $migration$
declare src text := pg_get_functiondef('public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text)'::regprocedure);
  old text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null); end if;
$q$;
  new text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null);
 elsif w.captain_id is not null then
  perform public.notify('admin',null,'withdrawal','warn','طلب قبض بلا كابتن #'||w.request_no,
   naturecare_private.person_name(actor)||' · المستحق للدفع '||trim_scale(p_amount-p_fee)::text||' ل.س',null);
 end if;
$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of marketer_edit_pickup'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('owner_private.save_verified_web_push(text,text,text,boolean)'::regprocedure);
  old text[] := array[$q$
    if public.is_admin() then select lower(email) into administrator from public.admins where auth_user_id = actor; end if;
$q$, $q$
  insert into public.push_subscriptions as subscription($q$, $q$
  if not found then raise exception 'اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى'; end if;
$q$];
  new text[] := array[$q$
    if cardinality(naturecare_private.console_open_sections()) > 0 then select lower(coalesce(a.email, u.email)) into administrator
      from auth.users u left join public.admins a on a.auth_user_id = u.id where u.id = actor; end if;
$q$, $q$
  -- What was turned on in a session that has ended holds nothing: this browser, and the older ones of this account.
  if p_admin then
    delete from public.push_subscriptions s using naturecare_private.console_push_devices v where v.subscription_id = s.id and (s.endpoint = p_endpoint or s.auth_user_id = actor)
      and not exists (select from auth.sessions o where o.id = v.session_id and o.user_id = s.auth_user_id and (o.not_after is null or o.not_after > pg_catalog.now()));
  end if;
  insert into public.push_subscriptions as subscription($q$, $q$
  if not found then raise exception 'اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى'; end if;
  if p_admin then
    insert into naturecare_private.console_push_devices(subscription_id, session_id) select s.id, (auth.jwt() ->> 'session_id')::uuid from public.push_subscriptions s where s.endpoint = p_endpoint
    on conflict (subscription_id) do update set session_id = excluded.session_id, saved_at = excluded.saved_at;
  end if;
$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of save_verified_web_push (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $migration$;

-- A public function keeps its name (tests/catalogue-sync-compat.test.cjs), but a text without a notice has no kind, no section and
-- no quiet hours to be held to, so it reaches nobody.
do $$
begin
  if exists (select from pg_proc p where p.prosrc ~ 'push_to_admins') then raise exception 'push_to_admins is still called'; end if;
end $$;
create or replace function public.push_to_admins(p_title text, p_body text, p_tag text)
returns void language sql security definer set search_path = '' as $$ select $$;

revoke all on function naturecare_private.console_push_groups(), naturecare_private.console_push_kinds(), naturecare_private.console_push_words(text, integer, integer),
  naturecare_private.console_push_quiet(time, time, timestamptz), naturecare_private.console_open_sections(), naturecare_private.console_push_lines(text[]),
  naturecare_private.console_push_wanted(uuid) from public, anon, authenticated;
revoke all on function public.admin_push_settings(), public.admin_push_settings_save(jsonb, jsonb) from public, anon;
grant execute on function public.admin_push_settings(), public.admin_push_settings_save(jsonb, jsonb) to authenticated;
revoke all on function public.console_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.console_push_targets(uuid) to service_role;
-- The two for the console check each section themselves, so neither is registered under one.

notify pgrst, 'reload schema';
