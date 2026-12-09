-- One Syrian mobile identity in the app, Edge Functions and the database.
-- Allocation policy: Syrian regulator communication 17 June 2026, published by ITU:
-- https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000C90005PDFE.pdf
-- Local 090/093/094/095/096/098/099 + seven digits; 091/092/097 are currently unused.
-- Existing Auth aliases and immutable historical rows are retained. The international E.164 form is the
-- comparison key; local storage remains compatible with existing staff, OTP and order contracts.
begin;
set local lock_timeout = '5s';

-- Keep this allowlist and the validation result in parity with functions/_shared/syrian-mobile.ts.
-- We remove formatting only. Letters, extra plus signs and unknown symbols MUST NOT disappear into a valid phone.
create function public.normalize_syrian_mobile_input(p_value text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.translate(
    pg_catalog.translate(coalesce(p_value, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
    U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\002D\2010\2011\2012\2013\2014\2015\2212\FE63\FF0D\061C\200E\200F\202A\202B\202C\202D\202E\2066\2067\2068\2069', '')
$$;

create function public.syrian_mobile_result(p_value text, p_allow_legacy_prefix boolean default false,
  p_allow_legacy_format boolean default false) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  normalized text := public.normalize_syrian_mobile_input(p_value);
  checked text; head text; expected integer; international boolean;
  local_phone text; canonical text; problem text; message text;
begin
  checked := normalized;
  if normalized = '' then
    problem := 'required'; message := 'أدخلي رقم الموبايل.';
  elsif normalized ~ '[^0-9+]' then
    problem := 'characters'; message := 'رقم الموبايل يحتوي أحرفًا أو رموزًا غير مسموحة؛ راجعيه واستخدمي الأرقام فقط.';
  elsif normalized ~ '[+]' and normalized !~ '^[+][0-9]*$' then
    problem := 'direction'; message := 'راجعي ترتيب الرقم المنسوخ؛ يجب أن تكون علامة + في البداية. لن نعكس الأرقام تلقائيًا.';
  end if;
  if problem is null then
    if p_allow_legacy_format then
      if checked ~ '^009639[0-9]{8}$' then checked := '+' || pg_catalog.substr(checked, 3);
      elsif checked ~ '^9639[0-9]{8}$' then checked := '+' || checked;
      elsif checked ~ '^9[0-9]{8}$' then checked := '0' || checked;
      end if;
    end if;
    international := pg_catalog.left(checked, 1) = '+';
    head := case when international then '+9639' else '09' end;
    expected := case when international then 13 else 10 end;
    if length(checked) < length(head) and pg_catalog.left(head, length(checked)) = checked then
      problem := 'too_short'; message := 'رقم الموبايل ناقص؛ أكملي الرقم بصيغة 09 أو +963.';
    elsif pg_catalog.left(checked, length(head)) <> head then
      problem := 'prefix'; message := 'استخدمي رقم موبايل سوريًا يبدأ بـ 09 أو +9639، وراجعي ترتيب الرقم المنسوخ.';
    elsif length(checked) < expected then
      problem := 'too_short'; message := case when international then 'رقم الموبايل ناقص؛ أكملي 9 أرقام بعد +963.'
        else 'رقم الموبايل ناقص؛ يجب أن يتكوّن من 10 أرقام ويبدأ بـ 09.' end;
    elsif length(checked) > expected then
      problem := 'too_long'; message := case when international then 'رقم الموبايل يحتوي أرقامًا زائدة؛ المطلوب 9 أرقام بعد +963.'
        else 'رقم الموبايل يحتوي أرقامًا زائدة؛ المطلوب 10 أرقام تبدأ بـ 09.' end;
    else
      local_phone := case when international then '0' || pg_catalog.substr(checked, 5) else checked end;
      if not p_allow_legacy_prefix and local_phone !~ '^09[0345689][0-9]{7}$' then
        problem := 'prefix'; message := 'بادئة الموبايل غير معتمدة حاليًا؛ استخدمي 090 أو 093 أو 094 أو 095 أو 096 أو 098 أو 099.';
      end if;
    end if;
  end if;
  if problem is null then canonical := '+963' || pg_catalog.substr(local_phone, 2);
  else local_phone := null; end if;
  return pg_catalog.jsonb_build_object('valid', problem is null, 'normalized', normalized,
    'canonical', canonical, 'local', local_phone, 'error', problem, 'message', message);
end $$;

create function public.canonical_syrian_mobile(p_value text, p_allow_legacy_prefix boolean default false,
  p_allow_legacy_format boolean default false) returns text
language sql immutable set search_path = '' as $$
  select public.syrian_mobile_result(p_value, p_allow_legacy_prefix, p_allow_legacy_format)->>'canonical'
$$;

create function naturecare_private.require_syrian_mobile(p_value text) returns text
language plpgsql immutable set search_path = '' as $$
declare checked jsonb := public.syrian_mobile_result(p_value);
begin
  if not (checked->>'valid')::boolean then raise exception using errcode = '22023', message = checked->>'message'; end if;
  return checked->>'local';
end $$;

revoke all on function public.normalize_syrian_mobile_input(text), public.syrian_mobile_result(text,boolean,boolean),
  public.canonical_syrian_mobile(text,boolean,boolean) from public;
grant execute on function public.normalize_syrian_mobile_input(text), public.syrian_mobile_result(text,boolean,boolean),
  public.canonical_syrian_mobile(text,boolean,boolean) to anon, authenticated, service_role;
revoke all on function naturecare_private.require_syrian_mobile(text) from public, anon, authenticated;

-- Cover every marketer-order writer, including a direct write that bypasses a form or an older submit RPC.
-- Non-phone updates to a historical order must still work even if its old phone needs manual review.
create function naturecare_private.enforce_order_mobile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.order_source <> 'marketer_app' then return new; end if;
  if tg_op = 'UPDATE' and new.customer_phone is not distinct from old.customer_phone then return new; end if;
  new.customer_phone := naturecare_private.require_syrian_mobile(new.customer_phone);
  return new;
end $$;
revoke all on function naturecare_private.enforce_order_mobile() from public, anon, authenticated;
create trigger nc_syrian_mobile_order before insert or update of customer_phone on public.orders
for each row execute function naturecare_private.enforce_order_mobile();

-- Historical customer keys can contain local or international formatting. Reuse an unambiguous equivalent key
-- instead of inserting a second customer. We neither rewrite historical keys nor merge ambiguous records.
create index customers_syrian_mobile_identity_idx on public.customers(public.canonical_syrian_mobile(phone,true,true));
create or replace function public.trg_customer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(new.customer_phone); canonical text; existing text[];
begin
  if new.order_source = 'captain_sale' then return new; end if;
  canonical := public.canonical_syrian_mobile(new.customer_phone,true,true);
  if canonical is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('customer-mobile:' || canonical, 0));
    select pg_catalog.array_agg(c.phone order by c.phone) into existing from public.customers c
      where public.canonical_syrian_mobile(c.phone,true,true) = canonical;
    if coalesce(pg_catalog.cardinality(existing),0) > 1 then
      raise exception 'يوجد أكثر من سجل زبون لهذا الرقم. راجع الإدارة لتصحيح التكرار دون دمج تلقائي.';
    end if;
    if coalesce(pg_catalog.cardinality(existing),0) = 1 then ph := existing[1];
    else ph := '0' || pg_catalog.substr(canonical,5); end if;
  end if;
  if ph <> '' then
    insert into public.customers(phone,name,first_order_at,last_order_at) values(ph,new.customer_name,new.created_at,new.created_at)
    on conflict(phone) do update set name=excluded.name,
      first_order_at=least(customers.first_order_at,excluded.first_order_at), last_order_at=greatest(customers.last_order_at,excluded.last_order_at);
  end if;
  return new;
end $$;

-- Registration compares canonical identities while keeping the existing local Auth alias and rate limits.
create or replace function public.marketer_register_prepare(p_request uuid, p_code text, p_name text, p_phone text,
  p_province uuid, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  checked jsonb := public.syrian_mobile_result(p_phone);
  v_phone text := checked->>'local';
  canonical text := checked->>'canonical';
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  team public.sales_teams;
  live naturecare_private.self_registrations;
  fail text;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  perform pg_advisory_xact_lock(61372, 2);
  delete from naturecare_private.registration_attempts where created_at < now() - interval '2 days';
  delete from naturecare_private.self_registrations where expires_at <= now();

  -- An exact retry of a ticket still waiting for Auth gets the same answer (lost reply on the network).
  select * into live from naturecare_private.self_registrations where id = p_request;
  if found and live.phone = v_phone then
    return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
  end if;

  if (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '10 minutes') >= 20
  or (select count(*) from naturecare_private.registration_attempts where client_key = p_client and created_at > now() - interval '1 day') >= 60 then
    fail := 'محاولات كثيرة. انتظري قليلاً ثم أعيدي المحاولة.';
  elsif not (checked->>'valid')::boolean then fail := checked->>'message';
  elsif (select count(*) from naturecare_private.registration_attempts where public.canonical_syrian_mobile(phone,true,true) = canonical and created_at > now() - interval '1 day') >= 5 then
    fail := 'محاولات كثيرة لهذا الرقم اليوم. أعيدي المحاولة غداً أو تواصلي مع مشرفتك.';
  elsif length(v_name) not between 2 and 120 then fail := 'اكتبي الاسم الكامل.';
  elsif p_request is null then fail := 'طلب غير صالح.';
  elsif not public.subscription_is_current() or not public.owner_runtime_available() then fail := 'التسجيل غير متاح حالياً.';
  end if;

  if fail is null then
    select * into team from public.sales_teams where join_code = upper(btrim(coalesce(p_code, '')));
    if team.id is null then fail := 'كود الفريق غير صحيح. تأكدي منه مع مشرفتك.';
    elsif not team.active or team.supervisor_auth_id is null then fail := 'هذا الفريق لا يستقبل مسوّقات حالياً. تواصلي مع مشرفتك.';
    elsif not exists (select 1 from public.delivery_provinces where id = p_province and active) then fail := 'اختاري محافظة متاحة.';
    elsif exists (select 1 from naturecare_private.staff_accounts where public.canonical_syrian_mobile(phone,true,true) = canonical)
       or exists (select 1 from public.captains c where public.canonical_syrian_mobile(c.phone,true,true) = canonical or (pg_catalog.split_part(pg_catalog.lower(c.email),'@',2) = 'captain.local' and public.canonical_syrian_mobile(pg_catalog.split_part(c.email,'@',1),true,true) = canonical))
       or exists (select 1 from auth.users u where pg_catalog.split_part(pg_catalog.lower(u.email),'@',2) in ('sales.naturecare.local','captain.local') and public.canonical_syrian_mobile(pg_catalog.split_part(u.email,'@',1),true,true) = canonical) then
      fail := 'هذا الرقم مسجّل مسبقاً. سجّلي الدخول، أو اطلبي من الإدارة استعادة الوصول.';
    elsif exists (select 1 from naturecare_private.self_registrations where public.canonical_syrian_mobile(phone,true,true) = canonical) then
      fail := 'يوجد طلب تسجيل قيد الإنشاء لهذا الرقم. أعيدي المحاولة بعد دقائق.';
    elsif (select count(*) from naturecare_private.registration_attempts where outcome = 'ticket' and created_at > now() - interval '1 day') >= 200 then
      fail := 'التسجيل متوقف مؤقتاً. أعيدي المحاولة لاحقاً.';
    end if;
  end if;

  insert into naturecare_private.registration_attempts(client_key, phone, outcome)
  values (p_client, coalesce(v_phone,nullif(checked->>'normalized','')), case when fail is null then 'ticket' else left(fail, 60) end);
  if fail is not null then return jsonb_build_object('ok', false, 'error', fail); end if;

  insert into naturecare_private.self_registrations(id, phone, name, province_id, team_id)
  values (p_request, v_phone, v_name, p_province, team.id);
  return jsonb_build_object('ok', true, 'email', v_phone || '@sales.naturecare.local');
end $$;

-- Existing accounts retain access even if their historical prefix is no longer allocated for new registrations.
create or replace function public.marketer_otp_start(p_purpose text, p_phone text, p_user uuid, p_session uuid, p_client text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  checked jsonb := public.syrian_mobile_result(p_phone, p_purpose = 'reset');
  v_phone text := checked->>'local';
  canonical text := checked->>'canonical';
  v_user uuid;
  v_session uuid;
  code text;
  ch naturecare_private.otp_challenges;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  select * into cfg from naturecare_private.otp_settings where id;
  if p_purpose = 'login' then
    if not naturecare_private.otp_live_session(p_user, p_session) then
      return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth');
    end if;
    v_phone := naturecare_private.otp_sales_phone(p_user);
    if v_phone is null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
    v_user := p_user; v_session := p_session;
  elsif p_purpose in ('register', 'reset') then
    if not (checked->>'valid')::boolean then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid', 'error', checked->>'message'); end if;
    if p_purpose = 'register' then
      if exists (select 1 from naturecare_private.staff_accounts where public.canonical_syrian_mobile(phone,true,true) = canonical)
        or exists (select 1 from public.captains c where public.canonical_syrian_mobile(c.phone,true,true) = canonical or (pg_catalog.split_part(pg_catalog.lower(c.email),'@',2) = 'captain.local' and public.canonical_syrian_mobile(pg_catalog.split_part(c.email,'@',1),true,true) = canonical))
        or exists (select 1 from auth.users u where pg_catalog.split_part(pg_catalog.lower(u.email),'@',2) in ('sales.naturecare.local','captain.local') and public.canonical_syrian_mobile(pg_catalog.split_part(u.email,'@',1),true,true) = canonical)
      then return pg_catalog.jsonb_build_object('ok', false, 'code', 'registered'); end if;
    else
      select a.user_id into v_user from naturecare_private.staff_accounts a where a.phone = v_phone;
      if v_user is null or naturecare_private.otp_sales_phone(v_user) is null then
        return pg_catalog.jsonb_build_object('ok', false, 'code', 'unknown');
      end if;
    end if;
  else
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(61372, 9);
  delete from naturecare_private.otp_challenges where created_at < pg_catalog.now() - interval '2 days';
  if (select count(*) from naturecare_private.otp_challenges where phone = v_phone and created_at > pg_catalog.now() - interval '1 hour') >= cfg.phone_hourly
    or (select count(*) from naturecare_private.otp_challenges where client_key = p_client and created_at > pg_catalog.now() - interval '1 hour') >= cfg.client_hourly
  then return pg_catalog.jsonb_build_object('ok', false, 'code', 'limit'); end if;

  -- A new code closes the earlier open ones for the same phone and purpose.
  update naturecare_private.otp_challenges set expires_at = least(expires_at, pg_catalog.now())
  where phone = v_phone and purpose = p_purpose and verified_at is null and expires_at > pg_catalog.now();

  code := naturecare_private.otp_new_code(cfg);
  insert into naturecare_private.otp_challenges(purpose, phone, user_id, session_id, code_hash, channel, client_key, expires_at)
  values (p_purpose, v_phone, v_user, v_session, '', case when cfg.provider = 'whatsapp' then 'whatsapp' else 'sms' end,
    p_client, pg_catalog.now() + cfg.code_ttl)
  returning * into ch;
  update naturecare_private.otp_challenges set code_hash = naturecare_private.otp_hash(ch.id::text || code) where id = ch.id;
  return naturecare_private.otp_reply(ch, cfg, code);
end $$;

create or replace function public.marketer_otp_ticket_check(p_ticket text, p_purpose text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ch naturecare_private.otp_challenges;
begin
  select * into ch from naturecare_private.otp_challenges where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, ''));
  if not found or ch.purpose is distinct from p_purpose or ch.used_at is not null
    or (p_phone is not null and public.canonical_syrian_mobile(ch.phone,true) is distinct from public.canonical_syrian_mobile(p_phone,p_purpose = 'reset')) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if ch.ticket_expires_at <= pg_catalog.now() then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'challenge', ch.id, 'phone', ch.phone, 'user_id', ch.user_id);
end $$;

-- An identity-only projection for request fingerprints. Invalid new input is still rejected by require_syrian_mobile
-- before a write; retaining it here lets an exact pre-migration retry return its already-created order safely.
create function naturecare_private.mobile_customer_identity(p_customer jsonb, p_key text default 'phone') returns jsonb
language sql immutable set search_path = '' as $$
  select case when checked->>'local' is null then p_customer
    else pg_catalog.jsonb_set(p_customer,array[p_key],pg_catalog.to_jsonb(checked->>'local')) end
  from (select public.syrian_mobile_result(p_customer->>p_key,true) checked) identity
$$;
revoke all on function naturecare_private.mobile_customer_identity(jsonb,text) from public,anon,authenticated;

-- Patch the current function bodies rather than restoring an older order implementation: later offers, payment,
-- shipping, pricing and permission changes must remain intact. Each anchor must occur exactly once or the whole
-- migration rolls back. The temporary patch function is dropped before commit.
create function naturecare_private.mobile_patch(p_function regprocedure, p_old text, p_new text) returns void
language plpgsql set search_path = '' as $$
declare definition text := pg_catalog.pg_get_functiondef(p_function);
begin
  if (length(definition) - length(pg_catalog.replace(definition,p_old,''))) / length(p_old) <> 1 then
    raise exception 'Syrian mobile migration: expected exactly one anchor in %', p_function;
  end if;
  execute pg_catalog.replace(definition,p_old,p_new);
end $$;
revoke all on function naturecare_private.mobile_patch(regprocedure,text,text) from public,anon,authenticated;

-- Require the current allocation policy after a replay has been recognized and before any new order is stored.
select naturecare_private.mobile_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$ if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120$old$,
 $new$ p_customer := jsonb_set(p_customer,'{phone}',to_jsonb(naturecare_private.require_syrian_mobile(p_customer->>'phone')));
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120$new$);
select naturecare_private.mobile_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
 $old$  if coalesce(length(btrim(p_customer ->> 'name')), 0) not between 1 and 120$old$,
 $new$  p_customer := jsonb_set(p_customer,'{phone}',to_jsonb(naturecare_private.require_syrian_mobile(p_customer->>'phone')));
  if coalesce(length(btrim(p_customer ->> 'name')), 0) not between 1 and 120$new$);
select naturecare_private.mobile_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$ if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120$old$,
 $new$ p_customer := jsonb_set(p_customer,'{phone}',to_jsonb(naturecare_private.require_syrian_mobile(p_customer->>'phone')));
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120$new$);
select naturecare_private.mobile_patch('public.create_order(text,text,text,uuid,jsonb,text,text,uuid,text)'::regprocedure,
 $old$  if not has_perm('create_orders') then raise exception 'غير مسموح'; end if;$old$,
 $new$  if not has_perm('create_orders') then raise exception 'غير مسموح'; end if;
  p_phone := naturecare_private.require_syrian_mobile(p_phone);$new$);

-- Editing an old order leaves an unchanged legacy phone alone. A changed phone uses the current allocation policy.
select naturecare_private.mobile_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
 $old$  o := naturecare_private.marketer_open_order(p_order, p_expected_status, member);$old$,
 $new$  o := naturecare_private.marketer_open_order(p_order, p_expected_status, member);
  -- Compare the original input before identity normalization. An unchanged historical number may use
  -- an international spelling, formatting or a formerly allocated prefix. Keep its saved bytes intact.
  if raw_phone is not distinct from o.customer_phone
    or (public.canonical_syrian_mobile(raw_phone,true,true) is not null
      and public.canonical_syrian_mobile(raw_phone,true,true) = public.canonical_syrian_mobile(o.customer_phone,true,true)) then
    v_phone := o.customer_phone;
  else
    v_phone := naturecare_private.require_syrian_mobile(raw_phone);
  end if;$new$);

-- Canonical identities also define an equivalent retry. The old raw fingerprint remains accepted, and a request
-- recorded before this migration can reconstruct only its phone spelling from the saved order. All other fields
-- must still match the original fingerprint; changing name, address, products, prices or options is still refused.
select naturecare_private.mobile_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$payload bytea;$old$,
 $new$payload bytea; raw_payload bytea; legacy_payload bytea;$new$);

select naturecare_private.mobile_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$payload:=sha256(convert_to(jsonb_build_object('kind','marketer_app','province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));$old$,
 $new$raw_payload := sha256(convert_to(jsonb_build_object('kind','marketer_app','province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  payload := sha256(convert_to(jsonb_build_object('kind','marketer_app','province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));$new$);

select naturecare_private.mobile_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$if previous.fingerprint<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;$old$,
 $new$if previous.fingerprint <> payload and previous.fingerprint <> raw_payload then
    select sha256(convert_to(jsonb_build_object('kind','marketer_app','province',p_province,'area',p_area,'customer',jsonb_set(p_customer,'{phone}',to_jsonb(o.customer_phone)),'items',p_items,'revision',p_revision)::text,'UTF8')) into legacy_payload from public.orders o where o.id=previous.order_id
      and public.canonical_syrian_mobile(o.customer_phone,true,true) = public.canonical_syrian_mobile(p_customer->>'phone',true,true);
    if previous.fingerprint is distinct from legacy_payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  end if;$new$);

select naturecare_private.mobile_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
 $old$payload bytea;$old$,
 $new$payload bytea; raw_payload bytea; legacy_payload bytea;$new$);

select naturecare_private.mobile_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
 $old$payload := sha256(convert_to(jsonb_build_object('kind', 'marketer_app_v2', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));$old$,
 $new$raw_payload := sha256(convert_to(jsonb_build_object('kind', 'marketer_app_v2', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  payload := sha256(convert_to(jsonb_build_object('kind', 'marketer_app_v2', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));$new$);

select naturecare_private.mobile_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
 $old$if previous.fingerprint <> payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;$old$,
 $new$if previous.fingerprint <> payload and previous.fingerprint <> raw_payload then
    select sha256(convert_to(jsonb_build_object('kind', 'marketer_app_v2', 'province', p_province, 'area', p_area, 'customer', jsonb_set(p_customer,'{phone}',to_jsonb(o.customer_phone)),
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8')) into legacy_payload from public.orders o where o.id=previous.order_id
      and public.canonical_syrian_mobile(o.customer_phone,true,true) = public.canonical_syrian_mobile(p_customer->>'phone',true,true);
    if previous.fingerprint is distinct from legacy_payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  end if;$new$);

select naturecare_private.mobile_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$payload bytea;$old$,
 $new$payload bytea; raw_payload bytea; legacy_payload bytea;$new$);

select naturecare_private.mobile_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$payload:=sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));$old$,
 $new$raw_payload := sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  payload := sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));$new$);

select naturecare_private.mobile_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
 $old$if previous.fingerprint<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;$old$,
 $new$if previous.fingerprint <> payload and previous.fingerprint <> raw_payload then
    select sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',jsonb_set(p_customer,'{phone}',to_jsonb(o.customer_phone)),'items',p_items,'revision',p_revision)::text,'UTF8')) into legacy_payload from public.orders o where o.id=previous.order_id
      and public.canonical_syrian_mobile(o.customer_phone,true,true) = public.canonical_syrian_mobile(p_customer->>'phone',true,true);
    if previous.fingerprint is distinct from legacy_payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  end if;$new$);

select naturecare_private.mobile_patch('public.submit_order(uuid,text,jsonb)'::regprocedure,
 $old$request_hash bytea;$old$,
 $new$request_hash bytea; raw_request_hash bytea; legacy_request_hash bytea;$new$);

select naturecare_private.mobile_patch('public.submit_order(uuid,text,jsonb)'::regprocedure,
 $old$request_hash := sha256(convert_to(p_kind || ':' || p_details::text,'UTF8'));$old$,
 $new$raw_request_hash := sha256(convert_to(p_kind || ':' || p_details::text,'UTF8'));
  p_details := naturecare_private.mobile_customer_identity(p_details,'p_phone');
  request_hash := sha256(convert_to(p_kind || ':' || p_details::text,'UTF8'));$new$);

select naturecare_private.mobile_patch('public.submit_order(uuid,text,jsonb)'::regprocedure,
 $old$if submitted.fingerprint is distinct from request_hash then
      raise exception 'تغيّرت بيانات عملية إرسال سابقة. ابدأ طلبًا جديدًا';
    end if;$old$,
 $new$if submitted.fingerprint is distinct from request_hash and submitted.fingerprint is distinct from raw_request_hash then
      select sha256(convert_to(p_kind || ':' || jsonb_set(p_details,'{p_phone}',to_jsonb(o.customer_phone))::text,'UTF8'))
      into legacy_request_hash from public.orders o where o.id=submitted.order_id
        and public.canonical_syrian_mobile(o.customer_phone,true,true) = public.canonical_syrian_mobile(p_details->>'p_phone',true,true);
      if submitted.fingerprint is distinct from legacy_request_hash then
        raise exception 'تغيّرت بيانات عملية إرسال سابقة. ابدأ طلبًا جديدًا';
      end if;
    end if;$new$);

select naturecare_private.mobile_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
 $old$t numeric; result jsonb;$old$,
 $new$t numeric; result jsonb; raw_payload bytea; legacy_payload bytea; raw_phone text;$new$);

select naturecare_private.mobile_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
 $old$if p_request is null then raise exception 'معرف العملية مطلوب'; end if;$old$,
 $new$if p_request is null then raise exception 'معرف العملية مطلوب'; end if;
  raw_payload := payload;
  raw_phone := p_customer->>'phone';
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  v_phone := btrim(coalesce(p_customer->>'phone',''));
  payload := sha256(convert_to(jsonb_build_object('kind', 'edit', 'order', p_order, 'expected', p_expected_status,
    'items', p_items, 'customer', p_customer)::text, 'UTF8'));$new$);

select naturecare_private.mobile_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
 $old$if previous.fingerprint <> payload then raise exception 'معرف العملية استُخدم لبيانات مختلفة'; end if;$old$,
 $new$if previous.fingerprint <> payload and previous.fingerprint <> raw_payload then
    select sha256(convert_to(jsonb_build_object('kind', 'edit', 'order', p_order, 'expected', p_expected_status,
    'items', p_items, 'customer', jsonb_set(p_customer,'{phone}',to_jsonb(saved.customer_phone)))::text, 'UTF8')) into legacy_payload from public.orders saved where saved.id=previous.order_id
      and public.canonical_syrian_mobile(saved.customer_phone,true,true) = public.canonical_syrian_mobile(p_customer->>'phone',true,true);
    if previous.fingerprint is distinct from legacy_payload then raise exception 'معرف العملية استُخدم لبيانات مختلفة'; end if;
  end if;$new$);

drop function naturecare_private.mobile_patch(regprocedure,text,text);
commit;
