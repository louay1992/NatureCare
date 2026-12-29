-- The way back from supabase/migrations/20261231091000_console_push.sql: a push to the administration as it was before it, to
-- full administrators only and with the whole notice in it, and a pickup request without a captain that tells nobody. The
-- choices of the accounts and the sessions of their devices are lost; the subscriptions themselves stay. A screen that calls
-- admin_push_settings must go first. Leave the new send-push in place: it serves this database too, and it is what keeps the
-- words of the notice off the lock screens then. The one of before works again as well, and shows them.

-- The blocks of the migration with «old» and «new» exchanged, the last first.
do $migration$
declare src text := pg_get_functiondef('owner_private.save_verified_web_push(text,text,text,boolean)'::regprocedure);
  new text[] := array[$q$
    if public.is_admin() then select lower(email) into administrator from public.admins where auth_user_id = actor; end if;
$q$, $q$
  insert into public.push_subscriptions as subscription($q$, $q$
  if not found then raise exception 'اشتراك الإشعارات مرتبط بحساب أو جلسة أخرى'; end if;
$q$];
  old text[] := array[$q$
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

do $migration$
declare src text := pg_get_functiondef('public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text)'::regprocedure);
  new text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null); end if;
$q$;
  old text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null);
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
declare src text := pg_get_functiondef('public.earnings_request_withdrawal(uuid,numeric,uuid)'::regprocedure);
  new text := $q$
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
$q$;
  old text := $q$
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

do $migration$
declare src text := pg_get_functiondef('public.dispatch_order_push(text,uuid,text,text,text,uuid)'::regprocedure);
  new text := $q$
  if not exists(select 1 from push_subscriptions where admin_email is not null)
   and not exists(select 1 from native_push_devices where enabled and app_scope='admin') then return; end if;
  role_path:='/admin.html';
$q$;
  old text := $q$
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

CREATE OR REPLACE FUNCTION public.push_to_admins(p_title text, p_body text, p_tag text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare u text; sec text;
begin
  select value into u from push_config where key = 'fn_url';
  select value into sec from push_config where key = 'push_secret';
  if u is null or sec is null then return; end if;
  if not exists (select 1 from push_subscriptions where admin_email is not null)
    and not exists (select 1 from native_push_devices
      where enabled and app_scope = 'admin' and admin_email is not null) then return; end if;
  perform net.http_post(url := u,
    body := jsonb_build_object('admins', true, 'title', p_title, 'body', p_body, 'tag', p_tag, 'url', '/admin.html', 'icon', '/icons/admin-192.png'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', sec));
exception when others then null;
end $function$;
revoke all on function public.push_to_admins(text, text, text) from public, anon, authenticated, service_role;

drop function public.admin_push_settings(), public.admin_push_settings_save(jsonb, jsonb), public.console_push_targets(uuid),
  naturecare_private.console_push_wanted(uuid), naturecare_private.console_push_lines(text[]), naturecare_private.console_open_sections(),
  naturecare_private.console_push_quiet(time, time, timestamptz), naturecare_private.console_push_words(text, integer, integer),
  naturecare_private.console_push_kinds(), naturecare_private.console_push_groups();
drop table naturecare_private.console_push_devices, naturecare_private.console_push_settings;

notify pgrst, 'reload schema';
