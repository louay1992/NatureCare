-- «معرض الزبائن», «روتيني» (docs/customer-app-plan.ar.md §5.2.1, docs/customer-showcase-ideas.ar.md): her routines.
--
-- A routine is a short list of numbered steps, each a product of her catalogue with a word of hers («غسول», «تونر»,
-- «كريم»), that a customer adds to the basket whole with «أضيفي الروتين كاملاً». Routines live in her draft and reach
-- customers when she publishes, like the rest of it:
--   id     ^[a-z0-9-]{1,40}$, unique among her routines
--   name   2–40 characters («روتين الصباح»)
--   note   at most 140 characters (who it is for), may be empty
--   steps  2–6, each {product_id, label}: a product of her catalogue at most once per routine, a label of at most 24
--          characters (empty: the product's own name is shown)
-- At most three routines. «روتيني» is a section she orders with the others (`sections`); a list without it keeps it right
-- after «مختاراتي», so a draft saved by an older app never loses it. Prices are never stored: the customer app prices each
-- step from her published lines, and a step whose product her customers do not see leaves the routine (a routine with
-- fewer than two steps left is not shown).

-- 1. «روتيني» placed right after «مختاراتي» in a list of sections that lacks it.
create function naturecare_private.showcase_with_routines(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p is null or pg_catalog.jsonb_typeof(p) <> 'array' then p
    when p @> '["routines"]' then p
    when p @> '["picks"]' then (
      select pg_catalog.jsonb_agg(s order by n, k)
      from (select v as s, n, 0 as k from pg_catalog.jsonb_array_elements(p) with ordinality x(v, n)
            union all
            select '"routines"'::jsonb, n, 1 from pg_catalog.jsonb_array_elements(p) with ordinality x(v, n) where v = '"picks"') q)
    else '["routines"]'::jsonb || p
  end
$$;

-- 2. Drafts and published arrangements made before this migration gain their routines, so nothing reads as changed.
update public.seller_showcases set
  draft = draft || pg_catalog.jsonb_build_object('routines', coalesce(draft -> 'routines', '[]'::jsonb),
    'sections', naturecare_private.showcase_with_routines(coalesce(draft -> 'sections', '["picks","collections","offers","categories"]'))),
  published = case when published is null then null
    else published || pg_catalog.jsonb_build_object('routines', coalesce(published -> 'routines', '[]'::jsonb),
      'sections', naturecare_private.showcase_with_routines(coalesce(published -> 'sections', '["picks","collections","offers","categories"]'))) end;

create or replace function naturecare_private.showcase_default_draft(s public.seller_stores) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'identity', pg_catalog.jsonb_build_object('display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path),
    'picks', '[]'::jsonb, 'pins', '[]'::jsonb, 'hidden', '[]'::jsonb, 'collections', '[]'::jsonb, 'category_order', '[]'::jsonb,
    'sections', '["picks","routines","collections","offers","categories"]'::jsonb, 'offers', '[]'::jsonb,
    'hidden_offers', '[]'::jsonb, 'routines', '[]'::jsonb)
$$;

-- 3. Her routines, as she wrote them, trimmed.
create function naturecare_private.showcase_routines(p jsonb, p_allowed uuid[]) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare out jsonb := '[]'; r jsonb; st jsonb; rid text; rname text; note text; label text; pid text; steps jsonb;
  seen text[] := '{}'; used text[];
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' then raise exception 'صيغة الروتين غير صحيحة'; end if;
  if pg_catalog.jsonb_array_length(p) > 3 then raise exception 'ثلاثة روتينات على الأكثر'; end if;
  for r in select value from pg_catalog.jsonb_array_elements(p) loop
    if pg_catalog.jsonb_typeof(r) <> 'object' then raise exception 'صيغة الروتين غير صحيحة'; end if;
    rid := case when pg_catalog.jsonb_typeof(r -> 'id') = 'string' then r ->> 'id' end;
    if rid is null or rid !~ '^[a-z0-9-]{1,40}$' or rid = any(seen) then raise exception 'معرّف الروتين غير صحيح'; end if;
    seen := seen || rid;
    if (r -> 'name' is not null and pg_catalog.jsonb_typeof(r -> 'name') not in ('string', 'null'))
      or (r -> 'note' is not null and pg_catalog.jsonb_typeof(r -> 'note') not in ('string', 'null')) then
      raise exception 'صيغة الروتين غير صحيحة';
    end if;
    rname := pg_catalog.btrim(coalesce(r ->> 'name', ''));
    if char_length(rname) not between 2 and 40 then raise exception 'اسم الروتين بين حرفين و40 حرفاً'; end if;
    note := pg_catalog.btrim(coalesce(r ->> 'note', ''));
    if char_length(note) > 140 then raise exception 'وصف الروتين 140 حرفاً على الأكثر'; end if;
    if pg_catalog.jsonb_typeof(r -> 'steps') is distinct from 'array'
      or pg_catalog.jsonb_array_length(r -> 'steps') not between 2 and 6 then
      raise exception 'الروتين «%» من خطوتين إلى ست خطوات', rname;
    end if;
    steps := '[]'; used := '{}';
    for st in select value from pg_catalog.jsonb_array_elements(r -> 'steps') loop
      pid := case when pg_catalog.jsonb_typeof(st) = 'object' and pg_catalog.jsonb_typeof(st -> 'product_id') = 'string'
        then st ->> 'product_id' end;
      if pid is null or pid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not (pid::uuid = any(p_allowed))
        or (st -> 'label' is not null and pg_catalog.jsonb_typeof(st -> 'label') not in ('string', 'null')) then
        raise exception 'الروتين «%»: منتج غير موجود في كتالوجكِ', rname;
      end if;
      if pid = any(used) then raise exception 'الروتين «%»: كل منتج مرة واحدة', rname; end if;
      used := used || pid;
      label := pg_catalog.btrim(coalesce(st ->> 'label', ''));
      if char_length(label) > 24 then raise exception 'اسم الخطوة 24 حرفاً على الأكثر'; end if;
      steps := steps || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product_id', pid, 'label', label));
    end loop;
    out := out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', rid, 'name', rname, 'note', note, 'steps', steps));
  end loop;
  return out;
end $$;

-- 4. The draft as saved: the rules of 20261216000000, plus her routines and their place among the sections.
create or replace function naturecare_private.showcase_clean(p jsonb, p_catalog jsonb, p_seller uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare products uuid[]; clean jsonb; idn jsonb; given jsonb; seen jsonb := '[]'; v jsonb;
begin
  if p is null or pg_catalog.jsonb_typeof(p) <> 'object' then raise exception 'صيغة المعرض غير صحيحة'; end if;
  given := p -> 'sections';
  if given is not null and given <> 'null'::jsonb then
    if pg_catalog.jsonb_typeof(given) <> 'array' then raise exception 'رتّبي الأقسام دون تكرار'; end if;
    for v in select value from pg_catalog.jsonb_array_elements(given) loop
      if pg_catalog.jsonb_typeof(v) <> 'string' or v #>> '{}' not in ('picks', 'routines', 'collections', 'offers', 'categories')
        or seen @> pg_catalog.jsonb_build_array(v) then
        raise exception 'رتّبي الأقسام دون تكرار';
      end if;
      seen := seen || pg_catalog.jsonb_build_array(v);
    end loop;
    -- The rules of 20261215170000 know the other four sections only.
    p := p || pg_catalog.jsonb_build_object('sections', seen - 'routines');
  else
    seen := null;
  end if;
  clean := naturecare_private.showcase_clean(p, p_catalog);
  idn := p -> 'identity';
  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into products from pg_catalog.jsonb_array_elements(p_catalog -> 'products') e;
  return clean || pg_catalog.jsonb_build_object(
    'sections', naturecare_private.showcase_with_routines(coalesce(seen, clean -> 'sections')),
    'routines', naturecare_private.showcase_routines(p -> 'routines', products),
    'pins', naturecare_private.showcase_pins(p -> 'pins', products),
    'offers', naturecare_private.showcase_offers(p -> 'offers', p_catalog),
    'hidden_offers', naturecare_private.showcase_hidden_offers(p -> 'hidden_offers'),
    'identity', (clean -> 'identity') || pg_catalog.jsonb_build_object(
      'photo', naturecare_private.showcase_photo(idn -> 'photo', p_seller, 'photo', 'الصورة'),
      'cover_photo', naturecare_private.showcase_photo(idn -> 'cover_photo', p_seller, 'cover', 'صورة الغلاف')));
end $$;

revoke all on function naturecare_private.showcase_with_routines(jsonb), naturecare_private.showcase_routines(jsonb, uuid[])
  from public, anon, authenticated;
