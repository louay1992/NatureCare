-- A separate schema for the public page, reachable only through the server.
-- The gateway verifies admin and app sessions. Never store them in this DB.
create schema download_page;
revoke all on schema download_page from public;

-- Each publication is a new immutable snapshot. Snapshot zero points at the
-- shipped page. Reading the public API never loads a draft or its media.
create table download_page.snapshots (
  version integer primary key check (version >= 0),
  at timestamptz not null default now(),
  content jsonb not null check (jsonb_typeof(content) = 'object')
);
insert into download_page.snapshots(version, content) values (0, '{}');
create table download_page.state (
  id boolean primary key default true check (id),
  revision integer not null default 0,
  draft jsonb not null default '{}' check (jsonb_typeof(draft) = 'object'),
  edited_at timestamptz,
  version integer not null default 0 references download_page.snapshots
);
insert into download_page.state default values;

-- Counts only. No visitor, account, session, device identifier, referrer or IP.
create table download_page.counts (
  day date not null,
  event text not null check (event in ('visit','access','download')),
  device text not null check (device in ('android','ios','web')),
  role text not null check (case when event = 'download' then role in ('marketer','supervisor') else role = '' end),
  total bigint not null check (total > 0),
  primary key (day,event,device,role)
);
create table download_page.seen (
  day date not null,
  stamp bigint not null,
  primary key (day,stamp)
);
create function download_page.download_page_live() returns jsonb
language sql stable set search_path = '' as $$
  select v.content from download_page.state d
    join download_page.snapshots v using (version) where d.id
$$;
create function download_page.files(p jsonb) returns table(filename text,video boolean)
language sql immutable set search_path = '' as $$
  select value,false from jsonb_each_text(p->'screens')
  union all select p #>> '{founder,id}',true where p #>> '{founder,id}' <> ''
  union all select value->>'id',true from jsonb_array_elements(p->'stories')
$$;
create function download_page.published_files() returns text[]
language sql stable set search_path = '' as $$
  select array(select filename from download_page.files(download_page.download_page_live()))
$$;
create function download_page.mime(filename text) returns text
language sql immutable set search_path = '' as $$
  select case when filename ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.](webp|jpg|png|mp4)$'
    then case split_part(filename,'.',2)
      when 'webp' then 'image/webp' when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'mp4' then 'video/mp4'
    end end
$$;
-- A positive integer denotes bounded plain text, 0 an object, -1 an array,
-- true a boolean, and an explicit list an enum. Reject unknown and null fields.
create function download_page.fields(p jsonb, rules jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; rule jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise sqlstate 'PT400' using message = 'بيانات الصفحة غير صالحة';
  end if;
  for k,v in select key,value from jsonb_each(p) loop
    rule := rules->k;
    if not coalesce(case
      when rule = 'true' then jsonb_typeof(v) = 'boolean'
      when rule = '0' then jsonb_typeof(v) = 'object'
      when rule = '-1' then jsonb_typeof(v) = 'array'
      when jsonb_typeof(rule) = 'array' then jsonb_typeof(v) = 'string' and rule ? (p->>k)
      when jsonb_typeof(rule) = 'number' then jsonb_typeof(v) = 'string' and char_length(p->>k) <= rule::int
        and (p->>k) !~* '([<>]|://|www[.]|javascript:|data:|mailto:|tel:|//)'
      else false end,false) then
      raise sqlstate 'PT400' using message = 'راجِع نوع الحقل وطوله واكتب النص من دون روابط أو تنسيق برمجي';
    end if;
  end loop;
end $$;

create function download_page.validate(p jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare sections constant text[] := array['order','bloom','apps','tools','growth','voices','help'];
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
      perform download_page.fields(v,'{"enabled":true,"title":80,"text":240,"action":["order","bloom","apps","tools","growth","voices","help"],"start":16,"end":16}');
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

-- Row lock plus the expected revision covers saves, restores and publishes
-- from different console tabs. Publishing never takes content from a request.
create function download_page.download_page_manage(
  p_action text, p_expected integer default null, p_content jsonb default null, p_version integer default null
) returns jsonb language plpgsql set search_path = '' as $$
declare
  state download_page.state;
  next_content jsonb;
  today date := (now() at time zone 'Asia/Damascus')::date;
begin
  if p_action is null or p_action not in ('read','save','restore','publish')
    or (p_action = 'save') <> (p_content is not null)
    or (p_action = 'restore') <> (p_version is not null) then
    raise sqlstate 'PT400' using message = 'طلب إدارة الصفحة غير صالح';
  end if;
  if p_action = 'read' then
    select * into strict state from download_page.state where id;
  else
    select * into strict state from download_page.state where id for update;
    if p_expected is distinct from state.revision then
      raise sqlstate 'PT409' using message = 'تغيّرت الصفحة في نافذة أخرى. حدّث البيانات قبل المتابعة';
    end if;
    if p_action = 'restore' then
      select content into next_content from download_page.snapshots where version = p_version;
      if not found then raise sqlstate 'PT404' using message = 'لم نعثر على هذه النسخة'; end if;
    elsif p_action = 'publish' then
      next_content := state.draft;
    else
      next_content := p_content;
    end if;
    perform download_page.validate(next_content);
    if p_action = 'publish' then
      if next_content = (select content from download_page.snapshots s where s.version = state.version) then
        raise sqlstate 'PT409' using message = 'المسودة المنشورة مطابقة للمحتوى الحالي';
      end if;
      state.version := state.version + 1;
      insert into download_page.snapshots(version,content) values(state.version,next_content);
    end if;
    update download_page.state as d set revision = d.revision + 1, draft = next_content,
      edited_at = now(), version = state.version where d.id returning d.* into state;
  end if;
  return jsonb_build_object(
    'revision',state.revision, 'draft',state.draft, 'live',s.content,
    'publishedAt',case when s.version > 0 then s.at end,
    'history',coalesce((select jsonb_agg(jsonb_build_object('version',h.version,'at',h.at) order by h.version desc)
        from download_page.snapshots h where state.version > 0 and h.version <= state.version),'[]'::jsonb),
    'stats',coalesce((select jsonb_agg(jsonb_build_object('day',day,'event',event,'device',device,'role',role,'count',total)
        order by day desc,event,device,role) from download_page.counts where day between today - 29 and today),'[]'::jsonb)
  ) from download_page.snapshots s where s.version = state.version;
end $$;

-- The gateway supplies an opaque, per-view or per-handoff ID. Short-lived
-- stamps suppress retries without retaining IPs or a cross-page user ID.
create function download_page.download_page_event(p_event text,p_device text,p_role text,p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Damascus')::date;
  stamp_key bigint;
begin
  if p_id is null or p_event is null or p_device is null or p_role is null
    or p_device not in ('android','ios','web')
    or not ((p_event in ('visit','access') and p_role = '') or
      (p_event = 'download' and p_role in ('marketer','supervisor') and p_device = 'android')) then
    raise sqlstate 'PT400' using message = 'نوع الإحصائية أو الجهاز غير صالح';
  end if;
  if p_event = 'download' and download_page.download_page_live()->'distribution'->p_role->'paused' = 'true' then
    return false;
  end if;
  stamp_key := hashtextextended(p_event || ':' || p_id::text, 0);
  insert into download_page.seen(day,stamp) values (today,stamp_key) on conflict do nothing;
  if not found then return false; end if;
  insert into download_page.counts as c(day,event,device,role,total)
    values (today,p_event,p_device,p_role,1)
    on conflict (day,event,device,role) do update set total = c.total + 1;
  -- Bounded clean-up avoids a daily bulk deletion in the middle of a visit.
  delete from download_page.seen where (day,stamp) in
    (select day,stamp from download_page.seen where day < today order by day,stamp limit 64 for update skip locked);
  delete from download_page.counts where day < today - 29;
  return true;
end $$;
-- No PUBLIC access, even for the server-side entry points. The same managed
-- database owner (and any role inheriting it) retains its own privileges.
revoke all on all tables in schema download_page from public;
revoke all on all functions in schema download_page from public;
