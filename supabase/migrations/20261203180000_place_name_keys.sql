-- Near-duplicate place names (owner, 3 December 2026). The apps' place sheet forgives how Arabic is typed, so «المزة»
-- and «المزّة» (or «إدلب» and «ادلب») read as one place there and showed as two identical rows. The existing unique
-- indexes ignore only letter case and outer spaces; this key also folds what the apps' search folds (packages/naturecare-ui/
-- src/place.ts, foldArabic): the hamza forms of alef, ta marbuta, alef maqsura, hamza on waw and ya, the Persian kaf and
-- ya, diacritics and the tatweel, Arabic-Indic digits, and runs of spaces. The article «ال» stays part of the name.

create or replace function public.place_name_key(p_name text) returns text
language sql immutable strict parallel safe set search_path = ''
as $$
  select lower(btrim(regexp_replace(
    translate(regexp_replace(p_name, '[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]', '', 'g'),
      'أإآٱةىؤئکی٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
      'ااااهيويكي01234567890123456789'),
    '\s+', ' ', 'g')))
$$;

-- The guard answers in words the console shows as they are (it shows a save error's message), naming the place that
-- exists. The unique indexes below stay the guarantee when two saves race.
create or replace function naturecare_private.guard_place_name() returns trigger
language plpgsql set search_path = ''
as $$
declare existing text;
begin
  if tg_table_name = 'delivery_areas' then
    select a.name into existing from public.delivery_areas a
     where a.province_id = new.province_id and a.id <> new.id and public.place_name_key(a.name) = public.place_name_key(new.name) limit 1;
    if found then
      raise exception using errcode = '23505', message = format('توجد في هذه المحافظة منطقة باسم «%s»، وهو الاسم نفسه بكتابة أخرى.', existing),
        hint = 'غيّر الاسم، أو عدّل المنطقة الموجودة.';
    end if;
  else
    select p.name into existing from public.delivery_provinces p
     where p.id <> new.id and public.place_name_key(p.name) = public.place_name_key(new.name) limit 1;
    if found then
      raise exception using errcode = '23505', message = format('توجد محافظة باسم «%s»، وهو الاسم نفسه بكتابة أخرى.', existing),
        hint = 'غيّر الاسم، أو عدّل المحافظة الموجودة.';
    end if;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.guard_place_name() from public, anon, authenticated;

create trigger delivery_areas_name_key before insert or update of name, province_id on public.delivery_areas
  for each row execute function naturecare_private.guard_place_name();
create trigger delivery_provinces_name_key before insert or update of name on public.delivery_provinces
  for each row execute function naturecare_private.guard_place_name();

create unique index delivery_provinces_name_key on public.delivery_provinces(public.place_name_key(name));
create unique index delivery_areas_name_key on public.delivery_areas(province_id, public.place_name_key(name));
