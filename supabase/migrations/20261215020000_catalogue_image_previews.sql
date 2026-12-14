-- Only public, immutable catalogue images on the production Storage origin support this renderer.
-- Existing uploaded thumbnails win. Never fetch arbitrary external URLs or touch other media.
create or replace function naturecare_private.catalogue_image_preview()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.kind = 'image' and nullif(btrim(new.thumb_url),'') is null and
     new.url ~ '^https://kppfaheorfkpifihjcpw[.]supabase[.]co/storage/v1/object/public/catalogue-media/[0-9a-fA-F-]{36}[.](webp|png|jpg|jpeg|avif)$' then
    new.thumb_url := replace(new.url, '/object/public/', '/render/image/public/')
      || '?width=480&height=480&resize=contain&quality=82';
  end if;
  return new;
end $$;
revoke all on function naturecare_private.catalogue_image_preview() from public, anon, authenticated;
create trigger catalogue_image_preview before insert or update of kind,url,thumb_url
on public.product_media for each row execute function naturecare_private.catalogue_image_preview();

-- Native cards also use the original dimensions to decide whether 480px is enough.
-- Hashes pin the two verified originals without including customer or object identifiers.
update public.product_media m set
  width=coalesce(m.width,p.w), height=coalesce(m.height,p.h), bytes=coalesce(m.bytes,p.size_bytes),
  mime=coalesce(m.mime,p.media_type), thumb_url=null
from (values
  ('62837d23d05c597c365dd724ba370d09dc1b5390722a8f4772d11f9cc3b8cfd4',1500,1500,171242,'image/webp'),
  ('01f4c09c0b71160591a8c39bd8621165ed2ff862f458831d003a5045047cadac',1024,1536,1680022,'image/png')
) p(url_hash,w,h,size_bytes,media_type)
where m.kind='image' and nullif(btrim(m.thumb_url),'') is null
and encode(sha256(convert_to(m.url,'UTF8')),'hex')=p.url_hash;
