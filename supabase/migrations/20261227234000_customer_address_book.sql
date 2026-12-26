-- The book belongs to the customer, across stores. No details in the store's guest read, order links or device cache.
-- A single versioned row makes choosing a default atomic and detects concurrent edits on another device.
create table naturecare_private.customer_address_books (
  customer_id uuid primary key references public.customer_accounts(id) on delete cascade,
  revision integer not null default 0,
  entries jsonb not null default '[]'::jsonb check (jsonb_array_length(entries) <= 30)
);
alter table naturecare_private.customer_address_books enable row level security;
revoke all on naturecare_private.customer_address_books from public, anon, authenticated;

create function public.customer_address_book(p_user uuid, p_revision integer default null, p_entries jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  book naturecare_private.customer_address_books;
  x jsonb; province text; area text; ids uuid[] := '{}'; result jsonb := '[]'; uid uuid;
begin
  if auth.uid() is distinct from p_user or p_user is null then raise exception 'CUSTOMER_CHANGED' using errcode = '42501'; end if;
  if p_entries is null then
    select * into book from naturecare_private.customer_address_books where customer_id = me;
  else
    insert into naturecare_private.customer_address_books(customer_id) values (me) on conflict do nothing;
    select * into book from naturecare_private.customer_address_books where customer_id = me for update;
    if p_revision is distinct from book.revision then raise exception 'ADDRESS_REVISION' using errcode = 'P0001'; end if;
    if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 30 or octet_length(p_entries::text)>90000 then
      raise exception 'ADDRESS_LIMIT' using errcode = '22023';
    end if;
    -- The first entry is always the one default. Do not trap a person with a retired area: they can keep or delete it.
    for x in select value from jsonb_array_elements(p_entries) loop
      uid := (x->>'id')::uuid;
      if uid is null or uid = any(ids) then raise exception 'ADDRESS_ID' using errcode = '22023'; end if;
      ids := array_append(ids, uid);
      if book.entries @> jsonb_build_array(x) and exists(select from jsonb_array_elements(book.entries) e where e=x) then
        result := result || jsonb_build_array(x); continue;
      end if;
      if coalesce(x->>'kind','') not in ('home','work','other')
        or coalesce(length(btrim(x->>'label')),0) not between 1 and 40
        or coalesce(length(btrim(x->>'detail')),0) not between 3 and 300
        or length(x->>'building') > 40 or length(x->>'floor') > 24 or length(x->>'apartment') > 24 then
        raise exception 'INVALID_ADDRESS' using errcode = '22023';
      end if;
      select p.name, a.name into province, area from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id
        where a.id=(x->>'area')::uuid and p.id=(x->>'province')::uuid and p.active and a.active;
      if area is null then raise exception 'INVALID_AREA' using errcode = '22023'; end if;
      perform naturecare_private.customer_area_check((x->>'area')::uuid);
      result := result || jsonb_build_array(jsonb_build_object('id',uid,'kind',x->>'kind','label',btrim(x->>'label'),
        'detail',btrim(x->>'detail'),'province',(x->>'province')::uuid,'area',(x->>'area')::uuid,'provinceName',province,'areaName',area,
        'building',coalesce(btrim(x->>'building'),''),'floor',coalesce(btrim(x->>'floor'),''),'apartment',coalesce(btrim(x->>'apartment'),'')));
    end loop;
    update naturecare_private.customer_address_books set entries=result,revision=revision+1 where customer_id=me returning * into book;
  end if;
  return jsonb_build_object('revision',coalesce(book.revision,0),'entries',coalesce(book.entries,'[]'::jsonb));
end $$;
revoke all on function public.customer_address_book(uuid,integer,jsonb) from public, anon;
grant execute on function public.customer_address_book(uuid,integer,jsonb) to authenticated;

-- Existing catalogue restriction suffixes on the parent or the SKU. Unlabelled products still use the ordinary
-- per-warehouse, per-option availability checks. Both stages check current rules, after replay detection.
create function naturecare_private.customer_zone_allowed(p_name text, p_region text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  zone text; region text := regexp_replace(translate(p_region,'أإآة','اااه'),'^ال',''); found_here boolean;
  city constant text := '(?:دمشق|ريف دمشق|ريفها|حمص|حماه|حلب|ادلب|(?:ال)?لاذقيه|طرطوس|(?:ال)?ساحل|درعا|(?:ال)?سويداء|القنيطره|دير الزور|دير|الرقه|الحسكه|الجزيره|بانياس|مصياف|جميع المحافظات)';
begin
  zone := substring(translate(p_name,'أإآة','اااه') from '(?:[/|–-]\s*|(?=غير متوفر))((?:توصيل\s+|(?:غير\s+)?متوفر(?:\s+في|\s+ب)?\s*)?' ||
    city || '(?:[\s،,.]+و?\s*' || city || ')*(?:\s+فقط)?)\s*C?\s*$');
  if zone is null or region is null then return true; end if;
  found_here := zone like '%جميع المحافظات%' or
    strpos(case when region='دمشق' then replace(zone,'ريف دمشق','') else zone end,region)>0
    or (region='ريف دمشق' and zone like '%ريفها%') or (region in ('لاذقيه','طرطوس') and zone like '%ساحل%')
    or (region='دير الزور' and zone like '%دير%') or (region='طرطوس' and zone like '%بانياس%')
    or (region='حماه' and zone like '%مصياف%') or (region='حسكه' and zone like '%جزيره%');
  return case when zone like '%غير متوفر%' then not found_here else found_here end;
end $$;

create function naturecare_private.customer_zone_check(p_area uuid, p_items jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
declare region text;
begin
  perform naturecare_private.customer_area_check(p_area);
  select p.name into region from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.id=p_area;
  if region is null or exists (
    select from jsonb_to_recordset(p_items) as i(product_id uuid, option_id uuid)
    join public.products t on t.id in (i.product_id, i.option_id)
    where not naturecare_private.customer_zone_allowed(t.name,region)
  ) then raise exception 'AREA_UNSERVED' using errcode='55000', detail='إحدى القطع لا تصل إلى العنوان. غيّر العنوان أو عدّل السلة.'; end if;
end $$;
revoke all on function naturecare_private.customer_zone_allowed(text,text), naturecare_private.customer_zone_check(uuid,jsonb)
  from public, anon, authenticated;

do $$
declare
  def text; needle text; replacement text;
begin
  for def, needle, replacement in values
    (pg_get_functiondef('public.customer_quote_order(text,uuid,uuid,jsonb,jsonb)'::regprocedure),
      'perform naturecare_private.customer_area_check(p_area);',
      'perform naturecare_private.customer_zone_check(p_area, p_items);'),
    (pg_get_functiondef('public.customer_submit_order(uuid,uuid,jsonb)'::regprocedure),
      'seller := naturecare_private.customer_seller_begin(quote.store_id);',
      'perform naturecare_private.customer_zone_check(area, quote.request -> ''items'');' || chr(10) ||
      '  seller := naturecare_private.customer_seller_begin(quote.store_id);')
  loop
    if length(def)-length(replace(def,needle,'')) <> length(needle) then raise exception 'Customer coverage: unexpected function version'; end if;
    execute replace(def,needle,replacement);
  end loop;
end $$;
