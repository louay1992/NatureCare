-- «معرض الزبائن», phase 2 of its rebuild (docs/customer-showcase-ideas.ar.md, «التثبيت» and «الهوية»): up to four
-- pinned products at the top of her showcase, each with a line in her own voice («أستعمله كل صباح»), and her own photo
-- and cover photo. Both are part of the draft and reach customers only when she publishes, like the rest of it.
-- The photos are JPEG files she uploads to her own folder of a private bucket under a new name each time
-- (<her id>/photo-<12 hex>.jpg, <her id>/cover-<12 hex>.jpg), so the published photo stays until she publishes another.

-- 1. The published cover photo lives on the store, next to the photo the store already has (20261215100000).
alter table public.seller_stores add column cover_path text;

-- 2. Drafts and published arrangements made before this migration gain the new keys, so nothing reads as changed.
update public.seller_showcases set
  draft = (draft || pg_catalog.jsonb_build_object('pins', coalesce(draft -> 'pins', '[]'::jsonb)))
    || pg_catalog.jsonb_build_object('identity', '{"photo": null, "cover_photo": null}'::jsonb || coalesce(draft -> 'identity', '{}'::jsonb)),
  published = case when published is null then null
    else published || pg_catalog.jsonb_build_object('pins', coalesce(published -> 'pins', '[]'::jsonb)) end;

create or replace function naturecare_private.showcase_default_draft(s public.seller_stores) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'identity', pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path),
    'picks', '[]'::jsonb, 'pins', '[]'::jsonb, 'hidden', '[]'::jsonb, 'collections', '[]'::jsonb, 'category_order', '[]'::jsonb,
    'sections', '["picks","collections","offers","categories"]'::jsonb)
$$;

-- 3. A photo named in a draft is one of hers, by its path alone.
create function naturecare_private.showcase_photo(p jsonb, p_seller uuid, p_kind text, p_label text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = 'null'::jsonb then return null; end if;
  if pg_catalog.jsonb_typeof(p) <> 'string' or p #>> '{}' !~ ('^' || p_seller::text || '/' || p_kind || '-[0-9a-f]{12}[.]jpg$') then
    raise exception '%: اختاري الصورة من جديد', p_label;
  end if;
  return p #>> '{}';
end $$;

-- Pins: at most four products of her catalogue, in her order, each with a note of up to 80 characters.
create function naturecare_private.showcase_pins(p jsonb, p_allowed uuid[]) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare out jsonb := '[]'; v jsonb; pid text; note text; seen text[] := '{}';
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' then raise exception 'المنتجات المثبّتة: صيغة غير صحيحة'; end if;
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    pid := case when pg_catalog.jsonb_typeof(v) = 'object' and pg_catalog.jsonb_typeof(v -> 'id') = 'string' then v ->> 'id' end;
    if pid is null or pid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not (pid::uuid = any(p_allowed))
      or (v -> 'note' is not null and pg_catalog.jsonb_typeof(v -> 'note') not in ('string', 'null')) then
      raise exception 'المنتجات المثبّتة: منتج غير موجود في كتالوجكِ';
    end if;
    note := pg_catalog.btrim(coalesce(v ->> 'note', ''));
    if char_length(note) > 80 then raise exception 'سطركِ تحت المنتج المثبّت 80 حرفاً على الأكثر'; end if;
    if not (pid = any(seen)) then
      seen := seen || pid;
      out := out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', pid, 'note', note));
    end if;
  end loop;
  if pg_catalog.jsonb_array_length(out) > 4 then raise exception 'أربعة منتجات مثبّتة على الأكثر'; end if;
  return out;
end $$;

-- 4. The draft as saved: the rules of 20261215170000, plus her pins and photos.
create function naturecare_private.showcase_clean(p jsonb, p_catalog jsonb, p_seller uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare products uuid[]; clean jsonb; idn jsonb;
begin
  clean := naturecare_private.showcase_clean(p, p_catalog);
  idn := p -> 'identity';
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into products from pg_catalog.jsonb_array_elements(p_catalog -> 'products') e;
  return clean || pg_catalog.jsonb_build_object(
    'pins', naturecare_private.showcase_pins(p -> 'pins', products),
    'identity', (clean -> 'identity') || pg_catalog.jsonb_build_object(
      'photo', naturecare_private.showcase_photo(idn -> 'photo', p_seller, 'photo', 'الصورة'),
      'cover_photo', naturecare_private.showcase_photo(idn -> 'cover_photo', p_seller, 'cover', 'صورة الغلاف')));
end $$;

create or replace function public.showcase_save(p_draft jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  sc public.seller_showcases;
begin
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  update public.seller_showcases
    set draft = naturecare_private.showcase_clean(p_draft, naturecare_private.storefront_catalog(), s.seller_auth_id),
    draft_revision = draft_revision + 1, updated_at = now() where store_id = s.id;
  return naturecare_private.showcase_state(s.id);
end $$;

-- 5. What a publish would change now counts her photos among the identity.
create or replace function naturecare_private.showcase_changes(s public.seller_stores, sc public.seller_showcases, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare idn jsonb := sc.draft -> 'identity'; fields jsonb := '[]'; f text; published jsonb; prices jsonb; withdrawn jsonb;
  unpublished integer; arrangement boolean; pending boolean; n integer;
  live jsonb := pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
    'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path);
begin
  foreach f in array array['display_name', 'bio', 'welcome', 'cover', 'reply_hours', 'photo', 'cover_photo'] loop
    if coalesce(idn -> f, 'null'::jsonb) is distinct from coalesce(live -> f, 'null'::jsonb) then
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

-- 6. Her state carries the published photos; the app signs their paths itself (her own folder).
create or replace function naturecare_private.showcase_state(p_store uuid) returns jsonb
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
      'welcome', s.welcome, 'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path),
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

-- 7. Publishing copies her photos onto the store with the rest of the identity.
create or replace function public.showcase_publish(p_revision integer) returns jsonb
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
    cover = idn ->> 'cover', reply_hours = idn -> 'reply_hours', photo_path = idn ->> 'photo', cover_path = idn ->> 'cover_photo',
    published_revision = revision, published_at = now(),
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

-- 8. Her photos: private JPEGs of up to 2 MB in her own folder, a new name each time; she reads and deletes her own,
-- the administration reads all (to take down a photo). Customers will be served signed links by the store (phase 2).
do $$
begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('showcase-photos', 'showcase-photos', false, 2097152, array['image/jpeg'])
    on conflict (id) do nothing;
    execute $policy$create policy seller_pictures_read on storage.objects for select to authenticated
      using (bucket_id = 'showcase-photos' and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.is_admin())))$policy$;
    execute $policy$create policy seller_pictures_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'showcase-photos'
        and name ~ ('^' || (select auth.uid())::text || '/(photo|cover)-[0-9a-f]{12}[.]jpg$'))$policy$;
    execute $policy$create policy seller_pictures_delete on storage.objects for delete to authenticated
      using (bucket_id = 'showcase-photos' and split_part(name, '/', 1) = (select auth.uid())::text)$policy$;
  end if;
end $$;

revoke all on function naturecare_private.showcase_photo(jsonb, uuid, text, text), naturecare_private.showcase_pins(jsonb, uuid[]),
  naturecare_private.showcase_clean(jsonb, jsonb, uuid) from public, anon, authenticated;
