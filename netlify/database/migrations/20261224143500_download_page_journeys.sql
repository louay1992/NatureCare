-- Extend only the editor's section allowlist. Keep saved versions, drafts and
-- publication revisions intact. CREATE OR REPLACE retains the original grants.
create or replace function download_page.validate(p jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare sections text[] := array['order','bloom','apps','tools','growth','voices','help'];
  screens constant text[] := array['ads','assist','basket','browse','catalog','finance','finish','gift','invite',
    'newgoal','orders','plus','price','protect','review','social','spf','switch','targets','team','test0','test1','wallet'];
  k text; v jsonb; s text; f record; mime text;
begin
  if octet_length(p::text) > 32768 then raise sqlstate 'PT400' using message = 'بيانات الصفحة كبيرة جداً'; end if;
  perform download_page.fields(p,'{
    "welcome":80,"headline":100,"cta":42,"closing":90,"tail":90,"features":-1,"theme":["light","dark"],
    "density":["normal","compact"],"lite":true,"motion":["full","reduced"],"flower":["3d","static"],
    "sound":true,"intro":true,"sections":-1,"hidden":-1,"distribution":0,"promo":0,"season":0,
    "screens":0,"founder":0,"stories":-1
  }');
  foreach k in array array['welcome','headline','cta','closing','tail'] loop
    if (p->>k) ~ '^[[:space:]]*$' then raise sqlstate 'PT400' using message = 'أكمل نصوص الصفحة الأساسية'; end if;
  end loop;
  if jsonb_array_length(p->'features') > 8 or jsonb_array_length(p->'stories') > 6 then
    raise sqlstate 'PT400' using message = 'الحد الأعلى ثماني ميزات وست قصص';
  end if;
  for v in select value from jsonb_array_elements(p->'features') loop
    perform download_page.fields(jsonb_build_object('line',v),'{"line":100}');
    if (v #>> '{}') ~ '^[[:space:]]*$' then raise sqlstate 'PT400' using message = 'اكتب وصف الميزة'; end if;
  end loop;
  -- A legacy draft may omit sections or contain exactly the original seven.
  -- Opting in requires the full eight, even when journeys is hidden.
  if (p->'sections') ? 'journeys' then
    sections := array_prepend('journeys',sections);
  end if;
  foreach k in array array['sections','hidden'] loop
    if (k = 'sections' and jsonb_array_length(p->k) <> cardinality(sections))
       or jsonb_array_length(p->k) <> (select count(distinct value) from jsonb_array_elements_text(p->k)
         where value = any(sections)) then
      raise sqlstate 'PT400' using message = 'راجِع ترتيب الأقسام وتكرارها';
    end if;
  end loop;
  perform download_page.fields(coalesce(p->'distribution','{}'),'{"marketer":0,"supervisor":0}');
  for v in select value from jsonb_each(p->'distribution') loop
    perform download_page.fields(v,'{"paused":true,"reason":160,"notes":500}');
    if v->'paused' = 'true' and coalesce(v->>'reason','') ~ '^[[:space:]]*$' then
      raise sqlstate 'PT400' using message = 'اشرح سبب الإيقاف المؤقت';
    end if;
  end loop;
  foreach k in array array['promo','season'] loop
    v := coalesce(p->k,'{}');
    if k = 'promo' then
      perform download_page.fields(v,jsonb_build_object('enabled',true,'title',80,'text',240,'action',sections,'start',16,'end',16));
      if v->'enabled' = 'true' and (coalesce(v->>'title','') ~ '^[[:space:]]*$' or (p->'hidden') ? coalesce(v->>'action','order')) then
        raise sqlstate 'PT400' using message = 'أضف عنوان الإعلان واختر قسماً ظاهراً';
      end if;
    else
      perform download_page.fields(v,'{"enabled":true,"name":60,"background":["orchard","neroli","dusk"],"music":["off","score","twilight","garden"],"start":16,"end":16}');
      if v->'enabled' = 'true' and coalesce(v->>'name','') ~ '^[[:space:]]*$' then
        raise sqlstate 'PT400' using message = 'أضف اسم المناسبة';
      end if;
    end if;
    foreach s in array array[v->>'start',v->>'end'] loop
      if nullif(s,'') is not null then
        begin
          if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
             or to_char(s::timestamp,'YYYY-MM-DD"T"HH24:MI') <> s then
            raise sqlstate 'PT400' using message = 'موعد غير صالح بتوقيت دمشق';
          end if;
        exception when data_exception then raise sqlstate 'PT400' using message = 'موعد غير صالح بتوقيت دمشق';
        end;
      end if;
    end loop;
    if nullif(v->>'start','') >= nullif(v->>'end','') then
      raise sqlstate 'PT400' using message = 'اختر نهاية تلي بداية الموعد';
    end if;
  end loop;
  for k,v in select key,value from jsonb_each(p->'screens') loop
    if k <> all(screens) or jsonb_typeof(v) <> 'string' then
      raise sqlstate 'PT400' using message = 'صورة شاشة غير معروفة';
    end if;
  end loop;
  v := coalesce(p->'founder','{}');
  perform download_page.fields(v,'{"title":80,"text":450,"id":41}');
  if nullif(v->>'id','') is not null and coalesce(v->>'title','') ~ '^[[:space:]]*$' then
    raise sqlstate 'PT400' using message = 'أضف عنوان فيديو الترحيب';
  end if;
  for v in select value from jsonb_array_elements(p->'stories') loop
    perform download_page.fields(v,'{"title":80,"text":450,"id":41,"consent":true}');
    if v->'consent' is distinct from 'true'::jsonb or coalesce(v->>'title','') ~ '^[[:space:]]*$' or coalesce(v->>'id','') = '' then
      raise sqlstate 'PT400' using message = 'أرفق فيديو مع عنوان وتأكيد موافقة صاحبة القصة';
    end if;
  end loop;
  for f in select * from download_page.files(p) loop
    mime := download_page.mime(f.filename);
    if mime is null or (mime = 'video/mp4') <> f.video then
      raise sqlstate 'PT400' using message = 'مرجع الوسائط غير صالح';
    end if;
  end loop;
end $$;
