-- «معرض الزبائن»: the customer showcase a marketer or supervisor runs in her own app (docs/customer-app-plan.ar.md
-- §5.2, phase 1). She edits a draft (identity, picks, collections, hidden products, order of sections and categories),
-- prices products as the customer will see them, and publishes. Publishing copies the identity onto her store and
-- freezes the profit of every product that has one inside its current ceiling; a product without a profit is not
-- published (owner's decision Q6, 14 December 2026) and she is told to add one. The customer's price is always her
-- current base price (administration price, plus her team's margin for a marketer) plus the frozen profit, so a new
-- administration price applies at once while a new saved profit waits for her next publish. A frozen profit above
-- the current ceiling withdraws the product until she reprices it.

-- 1. The published identity lives on the store (phase 0), next to its code.
alter table public.seller_stores
  add column welcome text not null default '' check (char_length(welcome) <= 300),
  add column cover text not null default 'leaf' check (cover in ('leaf', 'rose', 'sand', 'mint', 'night')),
  add column published_revision integer not null default 0 check (published_revision >= 0),
  add column published_at timestamptz;

-- 2. One draft per store, its published arrangement, and the frozen profit per SKU ({sku: profit}).
create table public.seller_showcases (
  store_id uuid primary key references public.seller_stores(id) on delete cascade,
  draft jsonb not null check (pg_catalog.jsonb_typeof(draft) = 'object'),
  draft_revision integer not null default 0 check (draft_revision >= 0),
  published jsonb check (published is null or pg_catalog.jsonb_typeof(published) = 'object'),
  prices jsonb not null default '{}' check (pg_catalog.jsonb_typeof(prices) = 'object'),
  updated_at timestamptz not null default now()
);
-- Every publish, with the summary she confirmed.
create table public.showcase_publications (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  revision integer not null check (revision > 0),
  summary jsonb not null check (pg_catalog.jsonb_typeof(summary) = 'object'),
  published_at timestamptz not null default now(),
  unique (store_id, revision)
);

alter table public.seller_showcases enable row level security;
alter table public.showcase_publications enable row level security;
revoke all on public.seller_showcases, public.showcase_publications from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['seller_showcases', 'showcase_publications'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated '
      'using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated '
      'using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- A marketer notice can open her showcase (widened from the constraint as it stands).
do $$
declare original text;
begin
  select pg_get_expr(conbin, conrelid) into strict original from pg_constraint
    where conname = 'marketer_notices_target_check' and conrelid = 'naturecare_private.marketer_notices'::regclass;
  execute format('alter table naturecare_private.marketer_notices drop constraint marketer_notices_target_check, '
    'add constraint marketer_notices_target_check check ((%s) or target = %L)', original, 'showcase');
end $$;

-- 3. The seller behind the session: an approved marketer, or a supervisor whose storefront is on.
create function naturecare_private.showcase_seller() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; r jsonb;
begin
  if member is not null then
    select pg_catalog.jsonb_build_object('auth', m.auth_user_id, 'role', 'marketer', 'member', m.id, 'name', m.name)
      into strict r from public.marketer_memberships m where m.id = member;
    return r;
  end if;
  me := naturecare_private.supervisor_storefront_user();
  if me is null then raise exception 'معرض الزبائن متاح للمسوّقة والمشرفة فقط'; end if;
  return pg_catalog.jsonb_build_object('auth', me, 'role', 'supervisor', 'member', null,
    'name', (select a.name from naturecare_private.staff_accounts a where a.user_id = me));
end $$;

-- Six characters without 0/O/1/I, at least one letter; public and stable, never the phone.
create function naturecare_private.showcase_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; candidate text;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    if candidate ~ '[A-Z]' and not exists (select 1 from public.seller_stores s where s.code = candidate) then return candidate; end if;
  end loop;
end $$;

create function naturecare_private.showcase_default_draft(s public.seller_stores) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'identity', pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours),
    'picks', '[]'::jsonb, 'hidden', '[]'::jsonb, 'collections', '[]'::jsonb, 'category_order', '[]'::jsonb,
    'sections', '["picks","collections","offers","categories"]'::jsonb)
$$;

-- Her store and showcase, created on first use.
create function naturecare_private.showcase_store(p_seller jsonb) returns public.seller_stores
language plpgsql volatile security definer set search_path = '' as $$
declare s public.seller_stores; seller uuid := (p_seller ->> 'auth')::uuid;
  title text := pg_catalog.btrim(coalesce(p_seller ->> 'name', ''));
begin
  select * into s from public.seller_stores where seller_auth_id = seller;
  if s.id is null then
    if char_length(title) not between 2 and 80 then title := 'معرضي'; end if;
    loop
      begin
        insert into public.seller_stores(seller_auth_id, code, display_name)
        values (seller, naturecare_private.showcase_new_code(), title)
        on conflict (seller_auth_id) do nothing;
        exit;
      exception when unique_violation then
        -- Two stores drew the same code at once; draw again.
      end;
    end loop;
    select * into strict s from public.seller_stores where seller_auth_id = seller;
  end if;
  insert into public.seller_showcases(store_id, draft) values (s.id, naturecare_private.showcase_default_draft(s))
  on conflict (store_id) do nothing;
  return s;
end $$;

-- 4. Validation of a draft against the catalogue she sells from.
create function naturecare_private.showcase_ids(p jsonb, p_allowed uuid[], p_max integer, p_label text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare out jsonb := '[]'; v jsonb;
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' then raise exception '%: صيغة غير صحيحة', p_label; end if;
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    if pg_catalog.jsonb_typeof(v) <> 'string'
      or v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or not ((v #>> '{}')::uuid = any(p_allowed)) then
      raise exception '%: منتج غير موجود في كتالوجكِ', p_label;
    end if;
    if not out @> pg_catalog.jsonb_build_array(v) then out := out || pg_catalog.jsonb_build_array(v); end if;
  end loop;
  if pg_catalog.jsonb_array_length(out) > p_max then raise exception '%: % على الأكثر', p_label, p_max; end if;
  return out;
end $$;

create function naturecare_private.showcase_clean(p jsonb, p_catalog jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare products uuid[]; categories uuid[]; idn jsonb; title text; bio text; welcome text; cover text; hours jsonb;
  cols jsonb := '[]'; col jsonb; col_name text; col_id text; seen text[] := '{}'; sections jsonb := '[]'; v jsonb;
begin
  if p is null or pg_catalog.jsonb_typeof(p) <> 'object' then raise exception 'صيغة المعرض غير صحيحة'; end if;
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into products from pg_catalog.jsonb_array_elements(p_catalog -> 'products') e;
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into categories from pg_catalog.jsonb_array_elements(p_catalog -> 'categories') e;

  idn := coalesce(p -> 'identity', '{}');
  if pg_catalog.jsonb_typeof(idn) <> 'object' then raise exception 'صيغة هوية المعرض غير صحيحة'; end if;
  title := pg_catalog.btrim(coalesce(idn ->> 'display_name', ''));
  if char_length(title) not between 2 and 80 then raise exception 'اكتبي اسم المعرض بين حرفين و80 حرفاً'; end if;
  bio := pg_catalog.btrim(coalesce(idn ->> 'bio', ''));
  if char_length(bio) > 500 then raise exception 'النبذة 500 حرف على الأكثر'; end if;
  welcome := pg_catalog.btrim(coalesce(idn ->> 'welcome', ''));
  if char_length(welcome) > 300 then raise exception 'رسالة الترحيب 300 حرف على الأكثر'; end if;
  cover := coalesce(idn ->> 'cover', 'leaf');
  if cover not in ('leaf', 'rose', 'sand', 'mint', 'night') then raise exception 'اختاري غلافاً من القائمة'; end if;
  hours := coalesce(idn -> 'reply_hours', '{}');
  if hours <> '{}'::jsonb and (pg_catalog.jsonb_typeof(hours) <> 'object'
      or (select count(*) from pg_catalog.jsonb_object_keys(hours) k where k not in ('from', 'to')) > 0
      or coalesce(hours ->> 'from', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(hours ->> 'to', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or hours ->> 'from' = hours ->> 'to') then
    raise exception 'ساعات الرد بصيغة 09:00 إلى 21:00';
  end if;

  if p -> 'collections' is not null and p -> 'collections' <> 'null'::jsonb then
    if pg_catalog.jsonb_typeof(p -> 'collections') <> 'array' then raise exception 'صيغة المجموعات غير صحيحة'; end if;
    if pg_catalog.jsonb_array_length(p -> 'collections') > 8 then raise exception 'ثماني مجموعات على الأكثر'; end if;
    for col in select value from pg_catalog.jsonb_array_elements(p -> 'collections') loop
      col_id := col ->> 'id';
      col_name := pg_catalog.btrim(coalesce(col ->> 'name', ''));
      if col_id is null or col_id !~ '^[a-z0-9-]{1,40}$' or col_id = any(seen) then
        raise exception 'معرّف المجموعة غير صحيح';
      end if;
      if char_length(col_name) not between 2 and 40 then raise exception 'اسم المجموعة بين حرفين و40 حرفاً'; end if;
      seen := seen || col_id;
      v := naturecare_private.showcase_ids(col -> 'product_ids', products, 30, 'المجموعة «' || col_name || '»');
      if pg_catalog.jsonb_array_length(v) = 0 then raise exception 'أضيفي منتجاً واحداً على الأقل إلى كل مجموعة'; end if;
      cols := cols || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', col_id, 'name', col_name, 'product_ids', v));
    end loop;
  end if;

  if p -> 'sections' is null or p -> 'sections' = 'null'::jsonb then
    sections := '["picks","collections","offers","categories"]';
  else
    if pg_catalog.jsonb_typeof(p -> 'sections') <> 'array' then raise exception 'رتّبي الأقسام دون تكرار'; end if;
    for v in select value from pg_catalog.jsonb_array_elements(p -> 'sections') loop
      if v #>> '{}' not in ('picks', 'collections', 'offers', 'categories') or sections @> pg_catalog.jsonb_build_array(v) then
        raise exception 'رتّبي الأقسام دون تكرار';
      end if;
      sections := sections || pg_catalog.jsonb_build_array(v);
    end loop;
  end if;

  return pg_catalog.jsonb_build_object(
    'identity', pg_catalog.jsonb_build_object('display_name', title, 'bio', bio, 'welcome', welcome, 'cover', cover,
      'reply_hours', hours),
    'picks', naturecare_private.showcase_ids(p -> 'picks', products, 12, 'مختاراتي'),
    'hidden', naturecare_private.showcase_ids(p -> 'hidden', products, 10000, 'المنتجات المخفية'),
    'collections', cols,
    'category_order', naturecare_private.showcase_ids(p -> 'category_order', categories, 10000, 'ترتيب التصنيفات'),
    'sections', sections);
end $$;

-- 5. Every product of her catalogue as it stands for her customers. A product's SKUs are its options, or itself.
-- status (draft): hidden | ready (every SKU priced) | partial | over_ceiling | no_profit.
-- live: on her published showcase right now (published, not hidden there, a frozen profit inside the ceiling).
create function naturecare_private.showcase_lines(p_catalog jsonb, p_saved jsonb, p_prices jsonb, p_hidden jsonb,
  p_live_hidden jsonb, p_published boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare card jsonb; sku jsonb; head jsonb; skus jsonb; rows jsonb; out jsonb := '[]';
  price numeric; ceiling numeric; saved numeric; frozen numeric; ok boolean; live boolean;
  oks integer; total integer; over integer; any_live boolean; status text;
begin
  for card in select value from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) loop
    skus := case when pg_catalog.jsonb_typeof(card -> 'options') = 'array' and pg_catalog.jsonb_array_length(card -> 'options') > 0
      then card -> 'options' else pg_catalog.jsonb_build_array(card) end;
    rows := '[]'; oks := 0; total := 0; over := 0; any_live := false; head := null;
    for sku in select value from pg_catalog.jsonb_array_elements(skus) loop
      price := (sku ->> 'price')::numeric;
      ceiling := (sku ->> 'max_profit')::numeric;
      saved := (p_saved ->> (sku ->> 'id'))::numeric;
      frozen := (p_prices ->> (sku ->> 'id'))::numeric;
      ok := coalesce(saved > 0 and saved <= ceiling, false);
      live := coalesce(p_published and frozen > 0 and frozen <= ceiling, false)
        and not coalesce(p_live_hidden @> pg_catalog.jsonb_build_array(card -> 'id'), false);
      total := total + 1;
      if ok then oks := oks + 1; end if;
      if saved > ceiling then over := over + 1; end if;
      any_live := any_live or live;
      sku := pg_catalog.jsonb_build_object('id', sku -> 'id', 'value', sku -> 'value', 'price', price, 'max_profit', ceiling,
        'profit', saved, 'customer_price', case when ok then price + saved end, 'published_profit', frozen,
        'live_price', case when live then price + frozen end, 'ok', ok, 'live', live);
      rows := rows || pg_catalog.jsonb_build_array(sku);
      if head is null or sku ->> 'id' = card ->> 'id' then head := sku; end if;
    end loop;
    status := case when coalesce(p_hidden @> pg_catalog.jsonb_build_array(card -> 'id'), false) then 'hidden'
      when oks = total then 'ready' when oks > 0 then 'partial' when over > 0 then 'over_ceiling' else 'no_profit' end;
    out := out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', card -> 'id', 'category_id', card -> 'category_id', 'status', status, 'live', any_live,
      'price', head -> 'price', 'max_profit', head -> 'max_profit', 'profit', head -> 'profit',
      'customer_price', head -> 'customer_price', 'published_profit', head -> 'published_profit',
      'live_price', head -> 'live_price', 'offer', card -> 'offer' is not null,
      'skus', case when total > 1 then rows else '[]'::jsonb end));
  end loop;
  return out;
end $$;

-- The profits a publish would freeze now: every priced SKU of every product she has not hidden.
create function naturecare_private.showcase_next_prices(p_lines jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(s.id, s.profit), '{}'::jsonb) from (
    select sku ->> 'id' id, (sku ->> 'profit')::numeric profit
    from pg_catalog.jsonb_array_elements(p_lines) l
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0 then l -> 'skus'
      else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', l -> 'id', 'profit', l -> 'profit',
        'ok', l ->> 'status' = 'ready')) end) sku
    where l ->> 'status' <> 'hidden' and (sku ->> 'ok')::boolean) s
$$;

-- What her next publish would change, in the words of the summary she confirms.
create function naturecare_private.showcase_changes(s public.seller_stores, sc public.seller_showcases, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare idn jsonb := sc.draft -> 'identity'; fields jsonb := '[]'; f text; published jsonb; prices jsonb; withdrawn jsonb;
  unpublished integer; arrangement boolean; pending boolean; n integer;
begin
  foreach f in array array['display_name', 'bio', 'welcome', 'cover', 'reply_hours'] loop
    if idn -> f is distinct from pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
        'cover', s.cover, 'reply_hours', s.reply_hours) -> f then
      fields := fields || pg_catalog.to_jsonb(f);
    end if;
  end loop;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'price', l -> 'customer_price')), '[]')
    into published
  from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('ready', 'partial') and not (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', l -> 'id', 'from', l -> 'live_price', 'to', l -> 'customer_price')), '[]')
    into prices from pg_catalog.jsonb_array_elements(p_lines) l
  where l ->> 'status' in ('ready', 'partial') and (l ->> 'live')::boolean and l -> 'live_price' is distinct from l -> 'customer_price';
  select coalesce(pg_catalog.jsonb_agg(l -> 'id'), '[]') into withdrawn from pg_catalog.jsonb_array_elements(p_lines) l
  where (l ->> 'live')::boolean and l ->> 'status' not in ('ready', 'partial');
  select count(*) into unpublished from pg_catalog.jsonb_array_elements(p_lines) l where l ->> 'status' in ('no_profit', 'over_ceiling');
  arrangement := (sc.draft - 'identity') is distinct from sc.published;
  pending := naturecare_private.showcase_next_prices(p_lines) is distinct from sc.prices;
  n := pg_catalog.jsonb_array_length(fields) + pg_catalog.jsonb_array_length(published) + pg_catalog.jsonb_array_length(prices)
    + pg_catalog.jsonb_array_length(withdrawn) + case when arrangement then 1 else 0 end;
  if n = 0 and pending then n := 1; end if;
  return pg_catalog.jsonb_build_object('identity', fields, 'published', published, 'prices', prices, 'withdrawn', withdrawn,
    'arrangement', arrangement, 'unpublished', unpublished, 'count', n);
end $$;

-- Her whole showcase, for the app. Names, photos and categories come from the catalogue the app already holds.
create function naturecare_private.showcase_state(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.seller_stores; sc public.seller_showcases; lines jsonb;
begin
  select * into strict s from public.seller_stores where id = p_store;
  select * into strict sc from public.seller_showcases where store_id = p_store;
  lines := naturecare_private.showcase_lines(naturecare_private.storefront_catalog(), public.marketer_profit_preferences(),
    sc.prices, sc.draft -> 'hidden', sc.published -> 'hidden', s.published_revision > 0);
  return pg_catalog.jsonb_build_object(
    'store', pg_catalog.jsonb_build_object('id', s.id, 'code', s.code, 'status', s.status, 'link', 'https://shop.nature-care.net/s/' || s.code,
      'published_revision', s.published_revision, 'published_at', s.published_at, 'display_name', s.display_name, 'bio', s.bio,
      'welcome', s.welcome, 'cover', s.cover, 'reply_hours', s.reply_hours),
    'draft', sc.draft, 'draft_revision', sc.draft_revision, 'published', sc.published, 'products', lines,
    'counts', (select pg_catalog.jsonb_build_object(
      'live', count(*) filter (where (l ->> 'live')::boolean),
      'ready', count(*) filter (where l ->> 'status' = 'ready'),
      'partial', count(*) filter (where l ->> 'status' = 'partial'),
      'no_profit', count(*) filter (where l ->> 'status' = 'no_profit'),
      'over_ceiling', count(*) filter (where l ->> 'status' = 'over_ceiling'),
      'hidden', count(*) filter (where l ->> 'status' = 'hidden')) from pg_catalog.jsonb_array_elements(lines) l),
    'changes', naturecare_private.showcase_changes(s, sc, lines));
end $$;

-- 6. Her functions.
create function public.showcase_open() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores;
begin
  -- Two statements: the stable state reads a snapshot taken after the store exists.
  s := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  return naturecare_private.showcase_state(s.id);
end $$;

create function public.showcase_save(p_draft jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  sc public.seller_showcases;
begin
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  update public.seller_showcases set draft = naturecare_private.showcase_clean(p_draft, naturecare_private.storefront_catalog()),
    draft_revision = draft_revision + 1, updated_at = now() where store_id = s.id;
  return naturecare_private.showcase_state(s.id);
end $$;

create function public.showcase_publish(p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare seller jsonb := naturecare_private.showcase_seller(); s public.seller_stores; sc public.seller_showcases;
  state jsonb; changes jsonb; summary jsonb; revision integer; n integer; idn jsonb; body text;
begin
  s := naturecare_private.showcase_store(seller);
  select * into strict s from public.seller_stores where id = s.id for update;
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  state := naturecare_private.showcase_state(s.id);
  changes := state -> 'changes';
  if s.published_revision > 0 and (changes ->> 'count')::integer = 0 then raise exception 'لا تغييرات لنشرها'; end if;

  revision := s.published_revision + 1;
  idn := sc.draft -> 'identity';
  update public.seller_showcases set published = sc.draft - 'identity',
    prices = naturecare_private.showcase_next_prices(state -> 'products'), updated_at = now() where store_id = s.id;
  update public.seller_stores set display_name = idn ->> 'display_name', bio = idn ->> 'bio', welcome = idn ->> 'welcome',
    cover = idn ->> 'cover', reply_hours = idn -> 'reply_hours', published_revision = revision, published_at = now(),
    status = case when status = 'draft' then 'active' else status end, updated_at = now()
  where id = s.id;
  summary := (changes - 'count') || pg_catalog.jsonb_build_object('revision', revision);
  insert into public.showcase_publications(store_id, revision, summary) values (s.id, revision, summary);

  n := (changes ->> 'unpublished')::integer;
  if n > 0 then
    body := case when n = 1 then '1 منتج' when n = 2 then 'منتجان' when n <= 10 then n || ' منتجات' else n || ' منتجاً' end
      || ' بلا ربح صالح لا يراه زبائنكِ. أضيفي ربحاً لنشره من «معرض الزبائن».';
    if seller ->> 'role' = 'marketer' then
      insert into naturecare_private.marketer_notices(member_id, kind, title, body, target)
      values ((seller ->> 'member')::uuid, 'system', 'منتجات لم تُنشر في معرضكِ', body, 'showcase');
    else
      insert into naturecare_private.leader_notices(user_id, kind, title, body, ref_id, dedupe_key)
      values (s.seller_auth_id, 'showcase', 'منتجات لم تُنشر في معرضكِ', body, s.id, 'showcase-unpublished:' || s.id || ':' || revision)
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('state', naturecare_private.showcase_state(s.id), 'summary', summary);
end $$;

create function public.showcase_set_status(p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller());
begin
  if p_status is null or p_status not in ('active', 'paused') then raise exception 'الحالة غير معروفة؛ اختاري نشطاً أو موقوفاً'; end if;
  if s.published_revision = 0 then raise exception 'انشري معرضكِ أولاً'; end if;
  update public.seller_stores set status = p_status, updated_at = now() where id = s.id;
  return naturecare_private.showcase_state(s.id);
end $$;

-- The supervisor's bell (naturecare_private.supervisor_notice_page, as last defined in 20261215021000) carries the target
-- of a showcase notice, as a marketer's notice row already does (marketer_notices.target).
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


revoke all on function naturecare_private.showcase_seller(), naturecare_private.showcase_new_code(),
  naturecare_private.showcase_default_draft(public.seller_stores), naturecare_private.showcase_store(jsonb),
  naturecare_private.showcase_ids(jsonb, uuid[], integer, text), naturecare_private.showcase_clean(jsonb, jsonb),
  naturecare_private.showcase_lines(jsonb, jsonb, jsonb, jsonb, jsonb, boolean), naturecare_private.showcase_next_prices(jsonb),
  naturecare_private.showcase_changes(public.seller_stores, public.seller_showcases, jsonb), naturecare_private.showcase_state(uuid)
  from public, anon, authenticated;
revoke all on function public.showcase_open(), public.showcase_save(jsonb, integer), public.showcase_publish(integer),
  public.showcase_set_status(text) from public, anon;
grant execute on function public.showcase_open(), public.showcase_save(jsonb, integer), public.showcase_publish(integer),
  public.showcase_set_status(text) to authenticated;
