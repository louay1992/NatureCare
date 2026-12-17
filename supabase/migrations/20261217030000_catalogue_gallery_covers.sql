-- A gallery derivative belongs to one source image. It never replaces detail / sharing assets.
alter table public.product_media add column gallery_cover jsonb;
create unique index product_media_one_gallery_cover on public.product_media(product_id)
 where gallery_cover is not null;
alter table public.product_media add constraint product_media_gallery_cover_format check (
 gallery_cover is null or (
   kind = 'image' and url is not null and jsonb_typeof(gallery_cover)='object'
   and gallery_cover ?& array['state','mode','scale','x','y','tolerance','v']
   and gallery_cover - array['state','mode','scale','x','y','tolerance','url','v']='{}'::jsonb
   and gallery_cover->'v'='1'::jsonb
   and jsonb_typeof(gallery_cover->'scale')='number' and (gallery_cover->>'scale')::numeric between 65 and 115
   and jsonb_typeof(gallery_cover->'x')='number' and abs((gallery_cover->>'x')::numeric)<=18
   and jsonb_typeof(gallery_cover->'y')='number' and abs((gallery_cover->>'y')::numeric)<=18
   and jsonb_typeof(gallery_cover->'tolerance')='number' and (gallery_cover->>'tolerance')::numeric between 6 and 52
   and ((gallery_cover->>'mode',gallery_cover->>'state') in
        (('auto','ready'),('manual','ready'),('auto','review'),('frame','frame'),('frame','review'),('original','original')))
   and case when gallery_cover->>'state' in ('ready','frame') then
     gallery_cover->>'url' ~ '^https://[a-z0-9]+[.]supabase[.]co/storage/v1/object/public/catalogue-media/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](webp|png)$'
     and (gallery_cover->>'url') <> url
   else not (gallery_cover ? 'url') end
 ) is true
);

-- commerce_save_product_before_options rebuilds product_media. Preserve the derivative on
-- the exact same image for legacy clients, even if the order changes. A different file
-- does not inherit it. All changes share the existing authenticated save transaction.
do $patch$
declare
  r record;
  src text;
begin
 for r in select * from (values
  ('public.commerce_save_product(uuid,boolean,jsonb)'::regprocedure,
   $old$title text;$old$,
   $new$title text; gallery_source text; gallery_settings jsonb; gallery_index int;$new$),
  ('public.commerce_save_product(uuid,boolean,jsonb)'::regprocedure,
   $old$  select * into pr from public.products where id = p_id;$old$,
   $new$  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61371,1);
  if p_data ? 'gallery_v1' then
    if p_data->'gallery_v1' is distinct from 'true'::jsonb then raise exception 'إعدادات الغلاف غير صالحة'; end if;
    if (select count(*) from jsonb_array_elements(p_data->'media') m where m ? 'gallery_cover') > 1 then
      raise exception 'اختر غلافاً واحداً للمعرض';
    end if;
    select m->>'url',m->'gallery_cover',pos-1 into gallery_source,gallery_settings,gallery_index
      from jsonb_array_elements(p_data->'media') with ordinality as x(m,pos) where m ? 'gallery_cover';
  else
    select m.url,m.gallery_cover into gallery_source,gallery_settings from public.product_media m
      where m.product_id=p_id and m.gallery_cover is not null;
  end if;
  select * into pr from public.products where id = p_id;$new$),
  ('public.commerce_save_product(uuid,boolean,jsonb)'::regprocedure,
   $old$  return result;$old$,
   $new$  if gallery_settings is not null then
    update public.product_media set gallery_cover=gallery_settings where id=(
      select m.id from public.product_media m where m.product_id=result and m.kind='image'
        and m.url=gallery_source and (gallery_index is null or m.position=gallery_index)
        order by m.position,m.id limit 1);
    if not found and gallery_index is not null then raise exception 'اختر صورة صالحة لغلاف المعرض'; end if;
  end if;
  return result;$new$),
  ('public.commerce_catalog_before_club()'::regprocedure,
   $old$'thumb',v.thumb_url,'width',v.width$old$,
   $new$'thumb',v.thumb_url,'gallery',case when v.gallery_cover is not null then coalesce(v.gallery_cover->>'url',v.thumb_url,v.url) end,'width',v.width$new$),
  ('public.supervisor_sale_catalog()'::regprocedure,
   $old$select coalesce(v.thumb_url, v.url) from public.product_media v$old$,
   $new$select coalesce(v.gallery_cover->>'url', v.thumb_url, v.url) from public.product_media v$new$),
  ('public.supervisor_sale_catalog()'::regprocedure,
   $old$order by (v.role = 'card') desc, v.position, v.id limit 1$old$,
   $new$order by (v.gallery_cover is not null) desc, (v.role = 'card') desc, v.position, v.id limit 1$new$)
 ) a(fn,needle,replacement)
 loop
   src:=pg_get_functiondef(r.fn);
   if array_length(string_to_array(src,r.needle),1) is distinct from 2 then
    raise exception 'Gallery patch expected a single match in %',r.fn;
   end if;
   execute replace(src,r.needle,r.replacement);
 end loop;
end $patch$;
notify pgrst,'reload schema';
