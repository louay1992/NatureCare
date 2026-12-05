begin;

-- «إعلاناتي»: one press sends the request and approves the cap. The server prices the request from the owner's
-- published rates, the member approves the exact cap, and the request and the hold commit in one transaction.
-- A request whose identity still waits for authorization keeps the approval and holds once after verification,
-- or returns to the member when the terms or the balance changed. Earlier quotes keep their contracts.

alter table naturecare_private.ads_settings
  add column fee_rate numeric(6,4) not null default 0 check (fee_rate between 0 and 1),
  add column tax_rate numeric(6,4) not null default 0 check (tax_rate between 0 and 1),
  add column fx_rate numeric(18,6) check (fx_rate > 0),
  add column provider_currency text not null default 'USD' check (provider_currency ~ '^[A-Z]{3}$'),
  add column min_daily_budget numeric(12,2) not null default 1 check (min_daily_budget > 0),
  add column quote_minutes int not null default 30 check (quote_minutes between 5 and 1440),
  add column objectives text[] not null default '{messages,traffic,reach,engagement}',
  add column simulation boolean not null default false;

alter table naturecare_private.ads_pages add column simulated boolean not null default false;

alter table naturecare_private.ads_campaigns drop constraint ads_campaigns_objective_check;
alter table naturecare_private.ads_campaigns add constraint ads_campaigns_objective_check
  check (objective in ('messages','traffic','reach','engagement','leads','sales'));
alter table naturecare_private.ads_campaigns
  add column budget_type text not null default 'lifetime' check (budget_type in ('daily','lifetime')),
  add column provider_budget numeric(14,2) check (provider_budget > 0),
  add column objective_details jsonb not null default '{}' check (jsonb_typeof(objective_details) = 'object'),
  add column post jsonb check (post is null or jsonb_typeof(post) = 'object'),
  add column approval jsonb check (approval is null or jsonb_typeof(approval) = 'object'),
  add column hold_pending boolean not null default false;

alter table naturecare_private.ads_quotes
  add column auto boolean not null default false,
  add column approved_at timestamptz,
  add column approved_total numeric(12,2),
  add column pricing jsonb,
  add constraint ads_quotes_auto_approved check (not auto or (approved_at is not null and approved_total >= total));

-- Posts that a connected identity can promote. Filled by the Meta sync, or by the preview simulation.
create table naturecare_private.ads_page_posts (
  page_id uuid not null references naturecare_private.ads_pages(id),
  meta_post_id text not null check (length(meta_post_id) between 1 and 80),
  permalink text not null,
  caption text not null default '' check (length(caption) <= 2200),
  thumbnail_url text check (thumbnail_url is null or length(thumbnail_url) <= 1500),
  media_type text not null default 'image' check (media_type in ('image','video','text','carousel')),
  posted_at timestamptz not null,
  eligible boolean not null default true,
  reason text check (length(reason) <= 300),
  simulated boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (page_id, meta_post_id),
  check (eligible or reason is not null)
);
create index ads_page_posts_recent on naturecare_private.ads_page_posts(page_id, posted_at desc);
alter table naturecare_private.ads_page_posts enable row level security;
revoke all on naturecare_private.ads_page_posts from public, anon, authenticated, service_role;

-- Pricing ----------------------------------------------------------------------------------------------------------

create function naturecare_private.ads_pricing_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', s.fx_rate is not null and (a.account_id is null or a.currency = s.provider_currency),
    'reason', case when s.fx_rate is null then 'لم تحدد الإدارة سعر الصرف بعد'
      when a.account_id is not null and a.currency is distinct from s.provider_currency
        then 'عملة التسعير لا تطابق الحساب الإعلاني الرئيسي' end,
    'fee_rate', s.fee_rate, 'tax_rate', s.tax_rate, 'fx_rate', s.fx_rate, 'provider_currency', s.provider_currency,
    'wallet_currency', naturecare_private.currency_label(), 'min_daily_budget', s.min_daily_budget,
    'quote_minutes', s.quote_minutes,
    'version', md5(concat_ws('|', s.fee_rate, s.tax_rate, s.fx_rate, s.provider_currency,
      coalesce(s.primary_ad_account_id, ''), naturecare_private.currency_label())))
  from naturecare_private.ads_settings s
  left join naturecare_private.ads_ad_accounts a on a.account_id = s.primary_ad_account_id
  where s.id
$$;

-- The cap in the wallet currency. Media is converted at the published rate and rounded up to the smallest unit so
-- the hold always covers the media; the fee and the tax round half up on top of it.
create function naturecare_private.ads_price(p_owner uuid, p_budget_type text, p_provider_budget numeric, p_days int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.ads_settings; p jsonb := naturecare_private.ads_pricing_json();
  provider_total numeric; media numeric; fee numeric; tax numeric; total numeric; balance numeric;
begin
  select * into strict s from naturecare_private.ads_settings where id;
  if not (p->>'available')::boolean then raise exception 'التسعير غير متاح حاليًا: %', p->>'reason'; end if;
  if p_budget_type is null or p_budget_type not in ('daily','lifetime') then raise exception 'اختاري ميزانية يومية أو إجمالية'; end if;
  if p_days is null or p_days not between 1 and s.max_duration_days then
    raise exception 'اختاري مدة من يوم إلى % يومًا', s.max_duration_days;
  end if;
  if p_provider_budget is null or p_provider_budget <= 0 or round(p_provider_budget, 2) <> p_provider_budget then
    raise exception 'أدخلي ميزانية صحيحة';
  end if;
  provider_total := case when p_budget_type = 'daily' then p_provider_budget * p_days else p_provider_budget end;
  if provider_total < s.min_daily_budget * p_days then
    raise exception 'الحد الأدنى % % يوميًا', s.min_daily_budget, s.provider_currency;
  end if;
  media := ceil(provider_total * s.fx_rate * 100) / 100;
  if media not between s.min_budget and s.max_budget then
    raise exception 'الميزانية خارج الحدود المتاحة لحسابكِ';
  end if;
  fee := round(media * s.fee_rate, 2);
  tax := round((media + fee) * s.tax_rate, 2);
  total := media + fee + tax;
  balance := naturecare_private.ledger_balance(p_owner);
  return jsonb_build_object('available', true, 'budget_type', p_budget_type, 'daily_budget',
      case when p_budget_type = 'daily' then p_provider_budget end, 'duration_days', p_days,
    'provider_budget', provider_total, 'provider_currency', s.provider_currency, 'fx_rate', s.fx_rate,
    'media_budget', media, 'fee_rate', s.fee_rate, 'fee', fee, 'tax_rate', s.tax_rate, 'tax', tax, 'total', total,
    'wallet_currency', p->>'wallet_currency', 'balance', balance, 'after_hold', balance - total,
    'shortfall', greatest(total - balance, 0), 'pricing_version', p->>'version',
    'account_id', s.primary_ad_account_id, 'expires_at', now() + make_interval(mins => s.quote_minutes),
    'rounding', 'media_up_fee_tax_half_up');
end $$;

create function public.ads_member_price(p_payload jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id();
begin
  if naturecare_private.ads_member_role(me) is null then raise exception 'يتطلب حساب مسوّقة أو مشرفة مفعّلًا'; end if;
  if not coalesce(naturecare_private.ads_is_enabled(), false) then raise exception 'قسم تمويل الإعلانات غير مفعّل حاليًا'; end if;
  if jsonb_typeof(coalesce(p_payload, 'null'::jsonb)) is distinct from 'object' then raise exception 'بيانات الميزانية غير صالحة'; end if;
  return naturecare_private.ads_price(me, p_payload->>'budget_type', naturecare_private.ads_money(p_payload->>'provider_budget'),
    nullif(p_payload->>'duration_days', '')::int);
end $$;

create or replace function naturecare_private.ads_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(s) - 'id' - 'enabled' - 'primary_ad_account_id' - 'fee_rate' - 'tax_rate' - 'fx_rate'
      - 'provider_currency' - 'min_daily_budget' - 'quote_minutes')
    || jsonb_build_object('currency', naturecare_private.currency_label(), 'pricing', naturecare_private.ads_pricing_json())
    || case when naturecare_private.ads_can_operate() or naturecare_private.ads_can_configure() then
      jsonb_build_object('meta_ad_account', (select jsonb_build_object('account_id', a.account_id,
        'name', a.name, 'currency', a.currency, 'timezone_name', a.timezone_name, 'status', a.status)
        from naturecare_private.ads_ad_accounts a where a.account_id = s.primary_ad_account_id))
      else '{}'::jsonb end
  from naturecare_private.ads_settings s where s.id
$$;

-- Validation ---------------------------------------------------------------------------------------------------------

-- Everything a request needs, apart from the identity's verification, which a pending request may still wait for.
create function naturecare_private.ads_check_request(p_campaign naturecare_private.ads_campaigns,
  p_page naturecare_private.ads_pages, p_settings naturecare_private.ads_settings
) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_page.status not in ('pending','awaiting_meta','verification','verified') then
    raise exception 'جدّدي تفويض الصفحة قبل الإرسال';
  end if;
  if p_campaign.budget not between p_settings.min_budget and p_settings.max_budget
    or p_campaign.duration_days not between 1 and p_settings.max_duration_days or p_campaign.region = ''
    or (p_campaign.objective in ('messages','traffic') and p_campaign.destination = '') then
    raise exception 'راجعي المنطقة والوجهة والميزانية والمدة ضمن الحدود المتاحة';
  end if;
  if p_campaign.objective = 'traffic' and not naturecare_private.ads_https(p_campaign.destination) then
    raise exception 'أضيفي رابط وجهة صالحًا يبدأ بـ HTTPS';
  end if;
  if p_campaign.start_at is not null and p_campaign.start_at <= now() then
    raise exception 'تاريخ جدولة الحملة أصبح في الماضي';
  end if;
  perform naturecare_private.ads_validate_product(p_campaign.product_id);
  perform naturecare_private.ads_validate_creative(p_campaign, p_page);
end $$;

create or replace function naturecare_private.ads_check_campaign(p_campaign naturecare_private.ads_campaigns,
  p_page naturecare_private.ads_pages, p_settings naturecare_private.ads_settings
) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_page.status is distinct from 'verified' or p_page.meta_page_id is null then
    raise exception 'الصفحة غير جاهزة للإعلان';
  end if;
  perform naturecare_private.ads_check_request(p_campaign, p_page, p_settings);
end $$;

-- Holding ------------------------------------------------------------------------------------------------------------

create function naturecare_private.ads_auto_hold(p_campaign naturecare_private.ads_campaigns,
  p_page naturecare_private.ads_pages, p_price jsonb, p_approval jsonb, p_role text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare quote_id uuid;
begin
  insert into naturecare_private.ads_quotes(campaign_id, version, meta_identity_id, wallet_currency, media_budget, fee, tax,
    currency, fx_rate, expires_at, note, actor_id, auto, approved_at, approved_total, pricing)
  values (p_campaign.id, (select coalesce(max(version), 0) + 1 from naturecare_private.ads_quotes q where q.campaign_id = p_campaign.id),
    p_page.meta_page_id, naturecare_private.currency_label(), (p_price->>'media_budget')::numeric, (p_price->>'fee')::numeric,
    (p_price->>'tax')::numeric, p_price->>'provider_currency', (p_price->>'fx_rate')::numeric,
    greatest((p_price->>'expires_at')::timestamptz, now() + interval '5 minutes'),
    'تسعير تلقائي بموافقة صاحبة الإعلان', p_campaign.owner_id, true, (p_approval->>'approved_at')::timestamptz,
    (p_approval->>'approved_total')::numeric, p_price)
  returning id into quote_id;
  if not naturecare_private.ledger_add(p_campaign.owner_id, p_role, 'ad_campaign_hold', -(p_price->>'total')::numeric, null,
    p_campaign.id, 'حجز تمويل إعلان: ' || left(p_campaign.title, 180), p_campaign.owner_id, 'ads:hold:' || p_campaign.id) then
    raise exception 'تعذر حجز المبلغ';
  end if;
  update naturecare_private.ads_campaigns set status = 'funded', current_quote_id = quote_id, accepted_quote_id = quote_id,
    hold_pending = false, note = null, updated_at = now() where id = p_campaign.id;
  return quote_id;
end $$;

-- After an identity is verified, each request that waits on it holds once, or returns to the member with the reason.
create function naturecare_private.ads_resume_holds(p_page uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.ads_campaigns; page naturecare_private.ads_pages; config naturecare_private.ads_settings;
  price jsonb; problem text; actor uuid;
begin
  select * into strict page from naturecare_private.ads_pages where id = p_page;
  perform pg_advisory_xact_lock(61372, hashtext(page.owner_id::text));
  select * into strict config from naturecare_private.ads_settings where id;
  actor := coalesce(public.current_business_auth_id(), page.owner_id);
  for c in select * from naturecare_private.ads_campaigns where page_id = p_page and status = 'submitted' and hold_pending
      order by submitted_at, id for update loop
    problem := null;
    if page.status <> 'verified' then
      problem := 'تعذّر تفويض الهوية الإعلانية. اختاري هوية جاهزة ثم أرسلي الطلب من جديد';
    else
      begin
        price := naturecare_private.ads_price(c.owner_id, c.budget_type, c.provider_budget, c.duration_days);
        if price->>'pricing_version' is distinct from c.approval->>'pricing_version'
          or (price->>'total')::numeric > (c.approval->>'approved_total')::numeric then
          problem := 'تغيّرت شروط التسعير بعد اكتمال التفويض. راجعي الطلب المحدّث ووافقي من جديد';
        elsif (price->>'shortfall')::numeric > 0 then
          problem := 'الرصيد المتاح لا يكفي للحجز بعد اكتمال التفويض. عدّلي الميزانية أو أضيفي رصيدًا';
        else
          perform naturecare_private.ads_check_campaign(c, page, config);
        end if;
      exception when raise_exception then
        problem := 'تحتاج الحملة مراجعة قبل الحجز: ' || sqlerrm;
      end;
    end if;
    if problem is null then
      perform naturecare_private.ads_auto_hold(c, page, price, c.approval, naturecare_private.ads_member_role(c.owner_id));
      insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
        values (c.id, 'funded_after_authorization', 'حُجز المبلغ بعد اكتمال تفويض الهوية', actor);
      perform naturecare_private.ads_member_notice(c.owner_id, 'حُجز تمويل إعلانكِ', 'اكتمل تفويض الهوية وحُجز المبلغ الذي وافقتِ عليه.');
    else
      update naturecare_private.ads_campaigns set status = 'changes_needed', hold_pending = false, note = problem,
        updated_at = now() where id = c.id;
      insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
        values (c.id, 'approval_returned', problem, actor);
      perform naturecare_private.ads_member_notice(c.owner_id, 'إعلانكِ يحتاج موافقة جديدة', problem);
    end if;
  end loop;
end $$;

create function naturecare_private.ads_page_resume_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status in ('verified','rejected','revoked') then
    perform naturecare_private.ads_resume_holds(new.id);
  end if;
  return new;
end $$;
create trigger ads_page_resume_holds after update of status on naturecare_private.ads_pages
  for each row execute function naturecare_private.ads_page_resume_trigger();

create function naturecare_private.ads_clear_hold_pending() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> 'submitted' then new.hold_pending := false; end if;
  return new;
end $$;
create trigger ads_campaign_clear_hold_pending before update of status on naturecare_private.ads_campaigns
  for each row execute function naturecare_private.ads_clear_hold_pending();

-- Simulation (preview only) ------------------------------------------------------------------------------------------

create function naturecare_private.ads_simulated_posts(p_page naturecare_private.ads_pages) returns void
language plpgsql security definer set search_path = '' as $$
declare captions text[] := array[
  'زيت الورد الطبيعي من NatureCare: ترطيب يدوم طوال اليوم.',
  'عرض الأسبوع: عبوة العناية الكاملة بسعر خاص للتوصيل داخل المدينة.',
  'تجارب زبوناتنا مع كريم الليل بعد أسبوعين من الاستخدام.',
  'فيديو قصير: طريقة استخدام سيروم البشرة خطوة بخطوة.',
  'منشور خاص بالمتابعات المقربات.',
  'أغنية رائجة في الخلفية مع صور المنتجات.',
  'وصلت الدفعة الجديدة من صابون الأعشاب المصنوع يدويًا.',
  'سؤال اليوم: شو روتينك المسائي للعناية بالبشرة؟',
  'توصيل مجاني للطلبات فوق 300 ألف ل.س هذا الأسبوع.'];
  types text[] := array['image','image','carousel','video','image','video','image','text','image'];
  i int; base text := regexp_replace(p_page.url, '/+$', '');
begin
  for i in 1..array_length(captions, 1) loop
    insert into naturecare_private.ads_page_posts(page_id, meta_post_id, permalink, caption, media_type, posted_at,
      eligible, reason, simulated)
    values (p_page.id, 'sim' || substr(md5(p_page.id::text || i), 1, 12),
      base || case when p_page.platform = 'facebook' then '/posts/' else '/p/' end || 'sim' || substr(md5(p_page.id::text || i), 1, 12),
      captions[i], types[i], now() - make_interval(days => i - 1, hours => i * 3),
      i not in (5, 6), case i when 5 then 'منشور غير عام: لا يمكن ترويجه' when 6 then 'يحتوي موسيقى غير مرخّصة للإعلان' end, true)
    on conflict do nothing;
  end loop;
end $$;

create function naturecare_private.ads_simulate_connect(p_owner uuid, p_request uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare platform text := p_payload->>'platform'; scenario text := p_payload->>'scenario';
  page naturecare_private.ads_pages; slug text := substr(md5(p_request::text), 1, 10);
  meta_id text := '99' || lpad(abs(hashtext(p_request::text)::bigint)::text, 12, '0');
begin
  if not coalesce((select simulation from naturecare_private.ads_settings where id), false) then
    raise exception 'المحاكاة غير مفعّلة في هذه البيئة';
  end if;
  if platform is null or platform not in ('facebook','instagram') then raise exception 'اختاري فيسبوك أو إنستغرام'; end if;
  if scenario is null or scenario not in ('ready','checking','needs_approval','no_assets','expired') then
    raise exception 'حالة المحاكاة غير معروفة';
  end if;
  if scenario = 'no_assets' then return jsonb_build_object('simulation_result', 'no_assets'); end if;
  insert into naturecare_private.ads_pages(id, owner_id, platform, url, label, meta_discovered_id, simulated, note, status,
    meta_page_id, verified_at)
  values (p_request, p_owner, platform,
    case when platform = 'facebook' then 'https://www.facebook.com/naturecare.sim.' else 'https://www.instagram.com/naturecare.sim.' end || slug,
    case when platform = 'facebook' then 'صفحة تجريبية · ' else 'حساب مهني تجريبي · ' end || coalesce(naturecare_private.person_name(p_owner), 'NatureCare'),
    meta_id, true,
    case scenario when 'ready' then 'محاكاة: جاهزة للإعلان بحساب التشغيل'
      when 'checking' then 'محاكاة: نتحقق من صلاحية الإعلان'
      when 'needs_approval' then 'محاكاة: بانتظار موافقة مدير الصفحة'
      else 'محاكاة: انتهت صلاحية التفويض' end,
    case scenario when 'ready' then 'verified' when 'checking' then 'verification' when 'needs_approval' then 'awaiting_meta'
      else 'verified' end,
    case when scenario in ('ready','expired') then meta_id end,
    case when scenario in ('ready','expired') then now() end)
  returning * into page;
  insert into naturecare_private.ads_page_events(page_id, kind, note, actor_id) values (page.id, 'simulated_' || scenario, page.note, p_owner);
  perform naturecare_private.ads_simulated_posts(page);
  if scenario = 'expired' then
    perform naturecare_private.ads_revoke_page(page.id, p_owner, 'محاكاة: انتهت صلاحية التفويض. أعيدي الربط');
  end if;
  return jsonb_build_object('simulation_result', scenario, 'selected_id', page.id);
end $$;

create function public.ads_member_posts(p_page uuid, p_offset int default 0, p_limit int default 12) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); lim int := least(greatest(coalesce(p_limit, 12), 1), 30);
  off int := greatest(coalesce(p_offset, 0), 0); rows jsonb; total int;
begin
  if naturecare_private.ads_member_role(me) is null then raise exception 'يتطلب حساب مسوّقة أو مشرفة مفعّلًا'; end if;
  if not exists (select 1 from naturecare_private.ads_pages where id = p_page and owner_id = me) then
    raise exception 'الصفحة غير موجودة';
  end if;
  select count(*) into total from naturecare_private.ads_page_posts where page_id = p_page;
  select coalesce(jsonb_agg(to_jsonb(x) - 'page_id' order by x.posted_at desc, x.meta_post_id), '[]'::jsonb) into rows
    from (select * from naturecare_private.ads_page_posts where page_id = p_page
      order by posted_at desc, meta_post_id offset off limit lim) x;
  return jsonb_build_object('posts', rows, 'next_offset', case when off + lim < total then off + lim end,
    'synced_at', (select max(synced_at) from naturecare_private.ads_page_posts where page_id = p_page));
end $$;

-- Member actions ------------------------------------------------------------------------------------------------------

alter function public.ads_member_action(text,uuid,jsonb,uuid) set schema naturecare_private;
alter function naturecare_private.ads_member_action(text,uuid,jsonb,uuid) rename to ads_member_action_before_instant;
revoke all on function naturecare_private.ads_member_action_before_instant(text,uuid,jsonb,uuid)
  from public, anon, authenticated, service_role;

create function public.ads_member_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
<<member_args>>
declare
  me uuid := public.current_business_auth_id();
  member_role text := naturecare_private.ads_member_role(me);
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
  config naturecare_private.ads_settings;
  page naturecare_private.ads_pages;
  campaign naturecare_private.ads_campaigns;
  record_id uuid := coalesce(p_id, p_request_id);
  result jsonb;
  label text;
  url text;
  creative_type text;
  objective text;
  details jsonb;
  post jsonb;
  placements text[];
  product_id uuid;
  budget_type text;
  provider_budget numeric;
  days int;
  price jsonb;
  approval jsonb;
begin
  -- The legacy contract (a submit without an approval waits for the operator's quote) stays with the earlier function.
  if coalesce(p_action, '') not in ('simulate_connect','save_draft') and not (p_action = 'submit' and payload ? 'approved_total') then
    return naturecare_private.ads_member_action_before_instant(p_action, p_id, p_payload, p_request_id);
  end if;
  if member_role is null then raise exception 'يتطلب حساب مسوّقة أو مشرفة مفعّلًا'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or length(payload::text) > 16000 then
    raise exception 'بيانات الإعلان غير صالحة';
  end if;
  if p_request_id is null and (p_action = 'simulate_connect' or (p_action = 'save_draft' and p_id is null)) then
    raise exception 'يلزم معرّف العملية';
  end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  if not naturecare_private.ads_request_once(me, p_request_id, 'member:' || p_action, p_id, payload) then
    return public.ads_member_workspace() || jsonb_build_object('selected_id', record_id);
  end if;
  select * into config from naturecare_private.ads_settings where id for share;
  if not config.enabled then raise exception 'قسم تمويل الإعلانات غير مفعّل حاليًا'; end if;

  if p_action = 'simulate_connect' then
    result := naturecare_private.ads_simulate_connect(me, p_request_id, payload);
    return public.ads_member_workspace() || result;
  end if;

  if p_action = 'submit' and p_id is null then raise exception 'معرّف الحملة مطلوب'; end if;
  if p_id is not null then
    select * into campaign from naturecare_private.ads_campaigns where id = p_id and owner_id = me for update;
    if not found then raise exception 'الحملة غير موجودة'; end if;
    if campaign.status not in ('draft','changes_needed') then
      raise exception '%', case when p_action = 'submit' then 'الحملة غير قابلة للإرسال' else 'الحملة لا تقبل تعديل المسودة' end;
    end if;
  end if;

  if p_action = 'save_draft' then
    select * into page from naturecare_private.ads_pages
      where id = nullif(payload->>'page_id','')::uuid and owner_id = me
        and status in ('pending','awaiting_meta','verification','verified');
    if not found then raise exception 'اختاري صفحتك المفوّضة'; end if;
    label := btrim(coalesce(payload->>'title',''));
    creative_type := coalesce(payload->>'creative_type','post');
    url := btrim(coalesce(payload->>'creative_url',''));
    objective := coalesce(payload->>'objective','messages');
    if length(label) not between 2 and 160 or creative_type not in ('post','image','video')
      or coalesce(payload->>'mode','quick') not in ('quick','advanced') then
      raise exception 'راجعي اسم الإعلان ونوعه وهدفه';
    end if;
    if objective not in ('messages','traffic','reach','engagement','leads','sales')
      or not (objective = any(config.objectives) or coalesce(objective = campaign.objective, false)) then
      raise exception 'الهدف غير متاح لحسابكِ حاليًا';
    end if;
    if length(coalesce(payload->>'body','')) > 3500 or length(coalesce(payload->>'headline','')) > 180
      or length(coalesce(payload->>'destination','')) > 1000 or length(coalesce(payload->>'region','')) > 220
      or length(coalesce(payload->>'audience','')) > 600 then raise exception 'حقول الإعلان أطول من المسموح'; end if;
    details := coalesce(payload->'objective_details', '{}'::jsonb);
    if jsonb_typeof(details) <> 'object' or length(details::text) > 2000
      or exists (select 1 from jsonb_object_keys(details) k where k not in
        ('message_destination','welcome_message','quick_replies','utm','form_id','privacy_url','pixel_event'))
      or coalesce(details->>'message_destination','messenger') not in ('messenger','whatsapp','instagram_direct') then
      raise exception 'تفاصيل الهدف غير صالحة';
    end if;
    post := nullif(payload->'post', 'null'::jsonb);
    if post is not null then
      select jsonb_build_object('meta_post_id', x.meta_post_id, 'permalink', x.permalink, 'caption', left(x.caption, 280),
          'thumbnail_url', x.thumbnail_url, 'media_type', x.media_type, 'posted_at', x.posted_at, 'simulated', x.simulated)
        into post from naturecare_private.ads_page_posts x
        where jsonb_typeof(post) = 'object' and x.page_id = page.id and x.meta_post_id = post->>'meta_post_id' and x.eligible;
      if post is null then raise exception 'المنشور غير متاح للترويج من هذه الهوية'; end if;
      creative_type := 'post';
      url := post->>'permalink';
    end if;
    if url <> '' and not (case when creative_type = 'post' then naturecare_private.ads_platform_url(url, page.platform)
         else naturecare_private.ads_storage_creative(me, url, creative_type) end) then
      raise exception 'راجعي رابط المنشور أو ارفعي مادة الإعلان من حسابك';
    end if;
    if jsonb_typeof(coalesce(payload->'placements','[]'::jsonb)) <> 'array' then raise exception 'مواضع الإعلان غير صالحة'; end if;
    select coalesce(array_agg(distinct placement order by placement), '{}') into placements
      from jsonb_array_elements_text(coalesce(payload->'placements','[]'::jsonb)) as v(placement);
    if cardinality(placements) > 3 or exists (select 1 from unnest(placements) as pl(code)
        where code is null or code not in (page.platform || '_feed', page.platform || '_stories', page.platform || '_reels')) then
      raise exception 'اختاري مواضع من المنصّة المحددة';
    end if;
    product_id := nullif(payload->>'product_id','')::uuid;
    perform naturecare_private.ads_validate_product(product_id);
    budget_type := coalesce(nullif(payload->>'budget_type',''), 'lifetime');
    if budget_type not in ('daily','lifetime') then raise exception 'اختاري ميزانية يومية أو إجمالية'; end if;
    provider_budget := nullif(naturecare_private.ads_money(payload->>'provider_budget', 0), 0);
    days := coalesce(nullif(payload->>'duration_days','')::int, 1);
    insert into naturecare_private.ads_campaigns(id, owner_id, page_id, title, creative_url, creative_type, body, headline,
      objective, destination, region, budget, duration_days, mode, placements, start_at, audience, product_id,
      budget_type, provider_budget, objective_details, post)
    values (record_id, me, page.id, label, url, creative_type, btrim(coalesce(payload->>'body','')),
      btrim(coalesce(payload->>'headline','')), objective, btrim(coalesce(payload->>'destination','')),
      btrim(coalesce(payload->>'region','')), naturecare_private.ads_money(payload->>'budget', 0), days,
      coalesce(payload->>'mode','quick'), placements, nullif(payload->>'start_at','')::timestamptz,
      btrim(coalesce(payload->>'audience','')), product_id, budget_type, provider_budget, details, post)
    on conflict (id) do update set page_id = excluded.page_id, title = excluded.title, creative_url = excluded.creative_url,
      creative_type = excluded.creative_type, body = excluded.body, headline = excluded.headline, objective = excluded.objective,
      destination = excluded.destination, region = excluded.region, budget = excluded.budget, duration_days = excluded.duration_days,
      mode = excluded.mode, placements = excluded.placements, start_at = excluded.start_at, audience = excluded.audience,
      product_id = excluded.product_id, budget_type = excluded.budget_type, provider_budget = excluded.provider_budget,
      objective_details = excluded.objective_details, post = excluded.post, approval = null, hold_pending = false,
      current_quote_id = null, submitted_at = null, updated_at = now()
      where p_id is not null and ads_campaigns.owner_id = me and ads_campaigns.status in ('draft','changes_needed')
    returning * into campaign;
    if not found then raise exception 'معرّف الحملة مستخدم مسبقًا'; end if;
    insert into naturecare_private.ads_campaign_events(campaign_id, kind, actor_id) values (campaign.id, 'draft_saved', me);
    return public.ads_member_workspace() || jsonb_build_object('selected_id', campaign.id);
  end if;

  -- submit with the member's approval of the cap
  select * into strict page from naturecare_private.ads_pages where id = campaign.page_id and owner_id = me;
  if campaign.provider_budget is null then raise exception 'حدّدي الميزانية قبل الإرسال'; end if;
  price := naturecare_private.ads_price(me, campaign.budget_type, campaign.provider_budget, campaign.duration_days);
  if price->>'pricing_version' is distinct from payload->>'pricing_version' then
    raise exception 'تغيّر التسعير. راجعي الطلب المحدّث قبل الإرسال';
  end if;
  if coalesce(payload->>'approved_total','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
    or (price->>'total')::numeric > (payload->>'approved_total')::numeric then
    raise exception 'ارتفع سقف الخصم عن الموافقة. راجعي الطلب المحدّث';
  end if;
  if (price->>'shortfall')::numeric > 0 then
    raise exception 'الرصيد المتاح لا يكفي للحجز. ينقصكِ % %', price->>'shortfall', price->>'wallet_currency';
  end if;
  update naturecare_private.ads_campaigns set budget = (price->>'media_budget')::numeric where id = campaign.id
    returning * into campaign;
  perform naturecare_private.ads_check_request(campaign, page, config);
  approval := jsonb_build_object('approved_total', (payload->>'approved_total')::numeric, 'pricing_version', price->>'pricing_version',
    'approved_at', now(), 'total', (price->>'total')::numeric, 'provider_currency', price->>'provider_currency',
    'fx_rate', (price->>'fx_rate')::numeric, 'account_id', price->>'account_id', 'identity_id', page.meta_page_id,
    'fields', md5(concat_ws('|', page.id, campaign.creative_url, campaign.objective, campaign.destination, campaign.region,
      campaign.budget_type, campaign.provider_budget, campaign.duration_days, array_to_string(campaign.placements, ','))));
  update naturecare_private.ads_campaigns set status = 'submitted', approval = member_args.approval, note = null,
    submitted_at = now(), updated_at = now() where id = campaign.id returning * into campaign;
  if page.status = 'verified' and page.meta_page_id is not null then
    perform naturecare_private.ads_auto_hold(campaign, page, price, approval, member_role);
    insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
      values (campaign.id, 'submitted_funded', 'أُرسل الطلب وحُجز السقف الذي وافقت عليه صاحبة الإعلان', me);
  else
    update naturecare_private.ads_campaigns set hold_pending = true where id = campaign.id;
    insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
      values (campaign.id, 'submitted_awaiting_authorization', 'الحجز بعد اكتمال تفويض الهوية', me);
  end if;
  return public.ads_member_workspace() || jsonb_build_object('selected_id', campaign.id);
end $$;

-- Admin settings and the manual quote guard ------------------------------------------------------------------------

create or replace function public.ads_admin_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare expected_id text; payload jsonb := coalesce(p_payload, '{}'::jsonb); list text[];
begin
  if p_action = 'update_settings' and jsonb_typeof(payload) = 'object' and naturecare_private.ads_can_configure() then
    if payload ? 'fee_rate' or payload ? 'tax_rate' then
      if coalesce(payload->>'fee_rate', '0') !~ '^(0([.][0-9]{1,4})?|1([.]0{1,4})?)$' then raise exception 'نسبة الرسوم بين 0 و1'; end if;
      if coalesce(payload->>'tax_rate', '0') !~ '^(0([.][0-9]{1,4})?|1([.]0{1,4})?)$' then raise exception 'نسبة الضريبة بين 0 و1'; end if;
    end if;
    if payload ? 'fx_rate' and payload->>'fx_rate' is not null then
      if payload->>'fx_rate' !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' or (payload->>'fx_rate')::numeric <= 0 then
        raise exception 'سعر الصرف يجب أن يكون رقمًا موجبًا';
      end if;
    end if;
    if payload ? 'provider_currency' and coalesce(payload->>'provider_currency', '') !~ '^[A-Z]{3}$' then
      raise exception 'رمز عملة الإعلان من ثلاثة أحرف لاتينية';
    end if;
    if payload ? 'objectives' then
      if jsonb_typeof(payload->'objectives') <> 'array' then raise exception 'قائمة الأهداف غير صالحة'; end if;
      select coalesce(array_agg(distinct v order by v), '{}') into list from jsonb_array_elements_text(payload->'objectives') v;
      if cardinality(list) = 0 or exists (select 1 from unnest(list) o where o not in
          ('messages','traffic','reach','engagement','leads','sales')) then
        raise exception 'قائمة الأهداف تحتوي قيمة غير معروفة';
      end if;
      select array_agg(o order by array_position(array['messages','traffic','reach','engagement','leads','sales'], o)) into list
        from unnest(list) o;
    end if;
    update naturecare_private.ads_settings set
      fee_rate = coalesce((payload->>'fee_rate')::numeric, fee_rate),
      tax_rate = coalesce((payload->>'tax_rate')::numeric, tax_rate),
      fx_rate = case when payload ? 'fx_rate' then (payload->>'fx_rate')::numeric else fx_rate end,
      provider_currency = coalesce(payload->>'provider_currency', provider_currency),
      min_daily_budget = naturecare_private.ads_money(payload->>'min_daily_budget', min_daily_budget),
      quote_minutes = coalesce(nullif(payload->>'quote_minutes','')::int, quote_minutes),
      objectives = coalesce(list, objectives),
      simulation = coalesce((payload->>'simulation')::boolean, simulation)
      where id;
  end if;
  if p_action = 'quote' then
    if exists (select 1 from naturecare_private.ads_campaigns where id = p_id and hold_pending) then
      raise exception 'الطلب يحمل موافقة صاحبته وينتظر اكتمال التفويض';
    end if;
    if payload ? 'expected_meta_ad_account_id' then
      expected_id := coalesce(payload->>'expected_meta_ad_account_id', 'none');
    end if;
    perform set_config('naturecare.ads_quote_expected_account', coalesce(expected_id, ''), true);
  end if;
  return naturecare_private.ads_admin_action_before_accounts(p_action, p_id, p_payload, p_request_id);
end $$;

revoke all on function naturecare_private.ads_pricing_json(), naturecare_private.ads_price(uuid,text,numeric,int),
  naturecare_private.ads_check_request(naturecare_private.ads_campaigns,naturecare_private.ads_pages,naturecare_private.ads_settings),
  naturecare_private.ads_auto_hold(naturecare_private.ads_campaigns,naturecare_private.ads_pages,jsonb,jsonb,text),
  naturecare_private.ads_resume_holds(uuid), naturecare_private.ads_page_resume_trigger(),
  naturecare_private.ads_clear_hold_pending(), naturecare_private.ads_simulated_posts(naturecare_private.ads_pages),
  naturecare_private.ads_simulate_connect(uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.ads_member_price(jsonb), public.ads_member_posts(uuid,int,int),
  public.ads_member_action(text,uuid,jsonb,uuid) from public, anon, authenticated, service_role;
grant execute on function public.ads_member_price(jsonb), public.ads_member_posts(uuid,int,int),
  public.ads_member_action(text,uuid,jsonb,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
