begin;

-- Seasonal ambience on the NatureCare Plus membership card of the marketer app (owner's brief, 6 December 2026).
-- Fifteen scenes: two kinds of weather (snow, heavy rain) and thirteen occasions, the last of which is each marketer's
-- own join anniversary. The art ships with the app; the console («الكتالوج ← واجهة التطبيقات ← الأجواء الموسمية»)
-- chooses what shows and when, and the server decides for each marketer:
--   1. the global pause beats everything (the feature starts paused);
--   2. a timed manual activation («تفعيل الآن» until a given time), the latest first;
--   3. a public occasion whose window is open, in the order the administration sets;
--   4. the marketer's join anniversary, to her account only, after each full year;
--   5. the weather.
-- Windows are Asia/Damascus wall time, start included and end excluded, optionally yearly (fixed Gregorian dates);
-- Hijri occasions and Easter take their dates per year (Easter may have an Eastern and a Western window).
-- Drafts stay in the console. Reading needs the catalogue section, writing needs it with edit rights; every change is
-- recorded with who made it. The console simulates the same decision in console-ambience-core.js, and the test
-- tests/seasonal-ambience.test.cjs compares both on the same states and instants.

create table naturecare_private.ambience_settings(
 id boolean primary key default true check(id),
 paused boolean not null default true,
 founded_on date,
 version int not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid
);
insert into naturecare_private.ambience_settings default values;

create table naturecare_private.ambience_scenes(
 scene text primary key,
 kind text not null check(kind in ('weather','occasion','membership')),
 rank int not null,
 enabled boolean not null default false,
 config jsonb not null default '{}',
 draft jsonb,
 manual_since timestamptz,
 manual_until timestamptz,
 version int not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid,
 constraint ambience_manual_pair check((manual_since is null)=(manual_until is null)),
 constraint ambience_manual_window check(manual_until is null or manual_until>manual_since)
);
insert into naturecare_private.ambience_scenes(scene,kind,rank) values
 ('snow','weather',10),('rain','weather',20),
 ('eid_fitr','occasion',10),('eid_adha','occasion',20),('liberation_day','occasion',30),('ramadan','occasion',40),
 ('mawlid','occasion',50),('christmas','occasion',60),('easter','occasion',70),('hijri_new_year','occasion',80),
 ('new_year','occasion',90),('mothers_day','occasion',100),('founding','occasion',110),('spring','occasion',120),
 ('membership','membership',0);

create table naturecare_private.ambience_audit(
 id bigint generated always as identity primary key,
 at timestamptz not null default now(),
 actor uuid,
 action text not null,
 scene text,
 before_data jsonb,
 after_data jsonb
);
create index ambience_audit_recent on naturecare_private.ambience_audit(at desc,id desc);

do $$declare t text;begin foreach t in array array['ambience_settings','ambience_scenes','ambience_audit'] loop
 execute format('alter table naturecare_private.%I enable row level security',t);
 execute format('revoke all on naturecare_private.%I from public,anon,authenticated',t);
end loop;end $$;

-- A stored text: trimmed, no control characters, at most p_max characters. Empty means "use the app's default".
create function naturecare_private.ambience_text(p_value jsonb,p_name text,p_max int) returns text
language plpgsql immutable set search_path='' as $$
declare t text;
begin
 if p_value is null or jsonb_typeof(p_value)='null' then return null; end if;
 if jsonb_typeof(p_value)<>'string' then raise sqlstate 'PT400' using message='النص «'||p_name||'» غير صالح'; end if;
 t:=btrim(p_value #>> '{}');
 if t ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='النص «'||p_name||'» يحتوي رموزاً غير مسموحة'; end if;
 if char_length(t)>p_max then raise sqlstate 'PT400' using message='النص «'||p_name||'» أطول من '||p_max||' حرفاً'; end if;
 return nullif(t,'');
end $$;

create function naturecare_private.ambience_int(p_value jsonb,p_low int,p_high int,p_message text) returns int
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(p_value)<>'number' or (p_value #>> '{}') !~ '^[0-9]+$' or (p_value #>> '{}')::numeric not between p_low and p_high then
  raise sqlstate 'PT400' using message=p_message;
 end if;
 return (p_value #>> '{}')::int;
end $$;

-- The settings of one scene, checked and normalised. Unknown keys and out-of-range values are refused.
create function naturecare_private.ambience_clean(p_scene text,p_config jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare kind text:=case when p_scene in ('snow','rain') then 'weather' when p_scene='membership' then 'membership' else 'occasion' end;
 allowed text[]:=array['title','greeting','subtitle'];k text;result jsonb:='{}';w jsonb;windows jsonb:='[]';item jsonb;story jsonb:='[]';
 t text;s timestamp;e timestamp;n int;url text;
begin
 if p_config is null then return null; end if;
 if jsonb_typeof(p_config)<>'object' then raise sqlstate 'PT400' using message='إعدادات المشهد غير صالحة'; end if;
 if kind='weather' then allowed:=allowed||array['intensity','windows'];
 elsif kind='membership' then allowed:=allowed||array['days'];
 else allowed:=allowed||array['windows']; end if;
 if p_scene='founding' then allowed:=allowed||array['story']; end if;
 for k in select jsonb_object_keys(p_config) loop
  if not k=any(allowed) then raise sqlstate 'PT400' using message='إعداد غير معروف لهذا المشهد: '||k; end if;
 end loop;
 t:=naturecare_private.ambience_text(p_config->'title','العنوان',40);if t is not null then result:=result||jsonb_build_object('title',t);end if;
 t:=naturecare_private.ambience_text(p_config->'greeting','التهنئة',160);if t is not null then result:=result||jsonb_build_object('greeting',t);end if;
 t:=naturecare_private.ambience_text(p_config->'subtitle','السطر الثاني',60);if t is not null then result:=result||jsonb_build_object('subtitle',t);end if;
 if p_config ? 'intensity' then
  result:=result||jsonb_build_object('intensity',naturecare_private.ambience_int(p_config->'intensity',1,3,'الشدة من 1 إلى 3'));
 end if;
 if p_config ? 'days' then
  result:=result||jsonb_build_object('days',naturecare_private.ambience_int(p_config->'days',1,14,'مدة الذكرى من يوم إلى 14 يوماً'));
 end if;
 if p_config ? 'windows' then
  if jsonb_typeof(p_config->'windows')<>'array' or jsonb_array_length(p_config->'windows')>12 then
   raise sqlstate 'PT400' using message='المواعيد قائمة من 12 موعداً على الأكثر';
  end if;
  for w in select value from jsonb_array_elements(p_config->'windows') loop
   if jsonb_typeof(w)<>'object' or exists(select 1 from jsonb_object_keys(w) x where x not in ('start','end','yearly','label','year')) then
    raise sqlstate 'PT400' using message='موعد غير صالح';
   end if;
   if coalesce(w->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' or coalesce(w->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' then
    raise sqlstate 'PT400' using message='اكتبي البداية والنهاية بتاريخ ووقت دمشق';
   end if;
   begin s:=(w->>'start')::timestamp;e:=(w->>'end')::timestamp;
   exception when others then raise sqlstate 'PT400' using message='تاريخ غير صحيح في المواعيد'; end;
   if e<=s then raise sqlstate 'PT400' using message='النهاية بعد البداية في كل موعد'; end if;
   if e-s>interval '62 days' then raise sqlstate 'PT400' using message='الموعد الواحد 62 يوماً على الأكثر'; end if;
   if extract(year from s) not between 2000 and 2200 then raise sqlstate 'PT400' using message='سنة الموعد خارج المدى'; end if;
   item:=jsonb_build_object('start',w->>'start','end',w->>'end','yearly',false);
   if w ? 'yearly' and jsonb_typeof(w->'yearly')<>'null' then
    if jsonb_typeof(w->'yearly')<>'boolean' then raise sqlstate 'PT400' using message='التكرار السنوي نعم أو لا'; end if;
    item:=item||jsonb_build_object('yearly',(w->>'yearly')::boolean);
   end if;
   t:=naturecare_private.ambience_text(w->'label','اسم الموعد',30);if t is not null then item:=item||jsonb_build_object('label',t);end if;
   if w ? 'year' and jsonb_typeof(w->'year')<>'null' then
    n:=naturecare_private.ambience_int(w->'year',1,9999,'سنة المناسبة غير صالحة');
    if p_scene='hijri_new_year' and n not between 1400 and 1600 then raise sqlstate 'PT400' using message='السنة الهجرية بين 1400 و1600'; end if;
    item:=item||jsonb_build_object('year',n);
   elsif p_scene='hijri_new_year' then
    raise sqlstate 'PT400' using message='أدخلي السنة الهجرية لكل موعد من مواعيد رأس السنة الهجرية';
   end if;
   if p_scene='hijri_new_year' and (item->>'yearly')::boolean then
    raise sqlstate 'PT400' using message='مواعيد المناسبات الهجرية تُحدَّد لكل سنة، لا تتكرر بالتقويم الميلادي';
   end if;
   windows:=windows||jsonb_build_array(item);
  end loop;
  result:=result||jsonb_build_object('windows',windows);
 end if;
 if p_config ? 'story' then
  if jsonb_typeof(p_config->'story')<>'array' or jsonb_array_length(p_config->'story')>3 then
   raise sqlstate 'PT400' using message='«حكايتنا» ثلاث محطات على الأكثر';
  end if;
  for w in select value from jsonb_array_elements(p_config->'story') loop
   if jsonb_typeof(w)<>'object' or exists(select 1 from jsonb_object_keys(w) x where x not in ('title','body','image_url')) then
    raise sqlstate 'PT400' using message='محطة غير صالحة في «حكايتنا»';
   end if;
   item:=jsonb_build_object('title',coalesce(naturecare_private.ambience_text(w->'title','عنوان المحطة',40),''),
    'body',coalesce(naturecare_private.ambience_text(w->'body','نص المحطة',240),''));
   url:=naturecare_private.ambience_text(w->'image_url','رابط الصورة',2048);
   if url is not null then
    if url !~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$' then
     raise sqlstate 'PT400' using message='رابط صورة المحطة يبدأ بـ https://';
    end if;
    item:=item||jsonb_build_object('image_url',url);
   end if;
   story:=story||jsonb_build_array(item);
  end loop;
  result:=result||jsonb_build_object('story',story);
 end if;
 return result;
end $$;

-- The one decision, as a pure function of a state, an instant and an optional member, so the console's simulation can
-- be compared with it. p_state: {paused, founded_on, scenes: [{scene, kind, rank, enabled, config, manual_since,
-- manual_until}]}; p_member: {joined_at, first_name} or null. Returns the winning scene, its layer, its cycle (what the
-- app plays once), when it ends (`until`), the next instant at which the decision may change (`next_check`), and for
-- some scenes the year shown, the years counted and the window's label.
create function naturecare_private.ambience_decide(p_state jsonb,p_at timestamptz,p_member jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare zone constant text:='Asia/Damascus';local_at timestamp:=p_at at time zone zone;y int:=extract(year from local_at)::int;
 s jsonb;cfg jsonb;scene text;kind text;windows jsonb;w jsonb;win jsonb;
 ms timestamptz;mu timestamptz;founded date:=(p_state->>'founded_on')::date;joined date;
 s0 timestamp;e0 timestamp;s1 timestamp;e1 timestamp;st timestamptz;en timestamptz;off int;k int;yrs int;yr int;days int;
 best jsonb;cand jsonb;next timestamptz;key numeric[];best_key numeric[];
begin
 if coalesce((p_state->>'paused')::boolean,false) then
  return jsonb_build_object('scene',null,'layer',null,'reason','paused','cycle',null,'until',null,'next_check',null,'year',null,'years',null,'label',null);
 end if;
 if p_member is not null and p_member->>'joined_at' is not null then joined:=((p_member->>'joined_at')::timestamptz at time zone zone)::date; end if;
 for s in select value from jsonb_array_elements(coalesce(p_state->'scenes','[]')) loop
  scene:=s->>'scene';kind:=s->>'kind';cfg:=coalesce(s->'config','{}');
  ms:=(s->>'manual_since')::timestamptz;mu:=(s->>'manual_until')::timestamptz;
  -- A manual activation, whatever the schedule.
  if ms is not null and mu is not null then
   if ms>p_at and (next is null or ms<next) then next:=ms; end if;
   if mu>p_at and (next is null or mu<next) then next:=mu; end if;
   if ms<=p_at and p_at<mu then
    yrs:=null;yr:=null;
    if scene='membership' then
     yrs:=case when joined is null then 0 else extract(year from age(local_at::date,joined))::int end;
    elsif scene='founding' and founded is not null then
     yrs:=extract(year from age(local_at::date,founded))::int;
    elsif scene='new_year' then
     yr:=y+case when extract(month from local_at)=12 then 1 else 0 end;
    end if;
    if scene<>'membership' or yrs>=1 then
     cand:=jsonb_build_object('scene',scene,'layer','manual','reason','manual','cycle',scene||'@manual:'||floor(extract(epoch from ms)*1000)::bigint,
      'until',mu,'year',yr,'years',yrs,'label',null);
     key:=array[0,-extract(epoch from ms),0];
     if best is null or key<best_key or (key=best_key and scene<(best->>'scene')) then best:=cand;best_key:=key; end if;
    end if;
   end if;
  end if;
  if not coalesce((s->>'enabled')::boolean,false) then continue; end if;
  windows:=case when jsonb_typeof(cfg->'windows')='array' then cfg->'windows' else '[]'::jsonb end;
  if scene='membership' then
   if joined is null then continue; end if;
   days:=coalesce((cfg->>'days')::int,3);
   for k in y-1..y loop
    yrs:=k-extract(year from joined)::int;
    if yrs<1 then continue; end if;
    s1:=(joined+make_interval(years=>yrs))::timestamp;e1:=s1+make_interval(days=>days);
    st:=s1 at time zone zone;en:=e1 at time zone zone;
    if st>p_at and (next is null or st<next) then next:=st; end if;
    if en>p_at and (next is null or en<next) then next:=en; end if;
    if st<=p_at and p_at<en then
     cand:=jsonb_build_object('scene',scene,'layer','membership','reason','membership','cycle','membership@'||k,'until',en,'year',null,'years',yrs,'label',null);
     key:=array[2,0,-extract(epoch from st)];
     if best is null or key<best_key or (key=best_key and scene<(best->>'scene')) then best:=cand;best_key:=key; end if;
    end if;
   end loop;
   -- The next anniversary, a year ahead, so the app asks again on the day.
   yrs:=y+1-extract(year from joined)::int;
   if yrs>=1 then
    st:=(joined+make_interval(years=>yrs))::timestamp at time zone zone;
    if st>p_at and (next is null or st<next) then next:=st; end if;
   end if;
   continue;
  end if;
  if kind='weather' and jsonb_array_length(windows)=0 then
   cand:=jsonb_build_object('scene',scene,'layer','weather','reason','weather','cycle',scene||'@always','until',null,'year',null,'years',null,'label',null);
   key:=array[3,(s->>'rank')::numeric,0];
   if best is null or key<best_key or (key=best_key and scene<(best->>'scene')) then best:=cand;best_key:=key; end if;
   continue;
  end if;
  if scene='founding' and jsonb_array_length(windows)=0 and founded is not null then
   windows:=jsonb_build_array(jsonb_build_object('start',to_char(founded::timestamp,'YYYY-MM-DD"T"HH24:MI'),
    'end',to_char(founded::timestamp+interval '1 day','YYYY-MM-DD"T"HH24:MI'),'yearly',true));
  end if;
  for win in select value from jsonb_array_elements(windows) loop
   s0:=(win->>'start')::timestamp;e0:=(win->>'end')::timestamp;
   for off in select x from unnest(case when coalesce((win->>'yearly')::boolean,false)
     then array[y-1-extract(year from s0)::int,y-extract(year from s0)::int,y+1-extract(year from s0)::int] else array[0] end) x loop
    s1:=s0+make_interval(years=>off);e1:=e0+make_interval(years=>off);
    st:=s1 at time zone zone;en:=e1 at time zone zone;
    if st>p_at and (next is null or st<next) then next:=st; end if;
    if en>p_at and (next is null or en<next) then next:=en; end if;
    if st<=p_at and p_at<en then
     yr:=null;yrs:=null;
     if scene='new_year' then yr:=coalesce((win->>'year')::int,extract(year from s1)::int+case when extract(month from s1)=12 then 1 else 0 end);
     elsif scene='hijri_new_year' then yr:=(win->>'year')::int;
     elsif scene='founding' and founded is not null then yrs:=extract(year from s1)::int-extract(year from founded)::int;
     end if;
     cand:=jsonb_build_object('scene',scene,'layer',case when kind='weather' then 'weather' else 'occasion' end,
      'reason',case when kind='weather' then 'weather' else 'occasion' end,'cycle',scene||'@'||to_char(s1,'YYYY-MM-DD"T"HH24:MI'),
      'until',en,'year',yr,'years',yrs,'label',win->>'label');
     key:=array[case when kind='weather' then 3 else 1 end,(s->>'rank')::numeric,-extract(epoch from st)];
     if best is null or key<best_key or (key=best_key and scene<(best->>'scene')) then best:=cand;best_key:=key; end if;
    end if;
   end loop;
  end loop;
 end loop;
 if best is null then
  return jsonb_build_object('scene',null,'layer',null,'reason','none','cycle',null,'until',null,'next_check',next,'year',null,'years',null,'label',null);
 end if;
 return best||jsonb_build_object('next_check',next);
end $$;

-- The published state (never the drafts).
create function naturecare_private.ambience_state() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('paused',st.paused,'founded_on',st.founded_on,'scenes',coalesce((
  select jsonb_agg(jsonb_build_object('scene',a.scene,'kind',a.kind,'rank',a.rank,'enabled',a.enabled,'config',a.config,
   'manual_since',a.manual_since,'manual_until',a.manual_until) order by a.scene) from naturecare_private.ambience_scenes a),'[]'::jsonb))
 from naturecare_private.ambience_settings st where st.id
$$;

-- What the app draws for one member at one instant: the decision with the published texts of the winning scene.
create function naturecare_private.ambience_for(p_member uuid,p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member jsonb;d jsonb;cfg jsonb;first text;
begin
 select jsonb_build_object('joined_at',coalesce(m.decided_at,m.requested_at),'first_name',split_part(btrim(m.name),' ',1))
  into member from public.marketer_memberships m where m.id=p_member and m.status='approved';
 d:=naturecare_private.ambience_decide(naturecare_private.ambience_state(),p_at,member);
 first:=nullif(member->>'first_name','');
 if d->>'scene' is not null then
  select a.config into cfg from naturecare_private.ambience_scenes a where a.scene=d->>'scene';
  d:=d||jsonb_build_object('title',cfg->'title','greeting',cfg->'greeting','subtitle',cfg->'subtitle',
   'intensity',case when d->>'scene' in ('snow','rain') then coalesce(cfg->'intensity','2'::jsonb) else null end,
   'story',case when d->>'scene'='founding' then coalesce(cfg->'story','[]'::jsonb) else null end);
 end if;
 return d||jsonb_build_object('v',1,'first_name',first,'now',p_at);
end $$;

create function public.marketer_ambience() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();
begin
 if member is null then
  return jsonb_build_object('v',1,'scene',null,'reason','none','until',null,'next_check',null,'now',now());
 end if;
 return naturecare_private.ambience_for(member,now());
end $$;

create function naturecare_private.ambience_actor_name(p_actor uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((select u.email from auth.users u where u.id=p_actor),case when p_actor is null then null else 'حساب محذوف' end)
$$;

create function naturecare_private.ambience_scene_json(a naturecare_private.ambience_scenes) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('scene',a.scene,'kind',a.kind,'rank',a.rank,'enabled',a.enabled,'config',a.config,'draft',a.draft,
  'manual_since',a.manual_since,'manual_until',a.manual_until,'version',a.version,'updated_at',a.updated_at,
  'updated_by',naturecare_private.ambience_actor_name(a.updated_by))
$$;

create function public.admin_ambience() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare st naturecare_private.ambience_settings;
begin
 if not public.console_can_access('catalogue',false) then
  raise sqlstate 'PT403' using message='«الأجواء الموسمية» تحتاج صلاحية الكتالوج';
 end if;
 select * into st from naturecare_private.ambience_settings where id;
 return jsonb_build_object(
  'settings',jsonb_build_object('paused',st.paused,'founded_on',st.founded_on,'version',st.version,'updated_at',st.updated_at,
   'updated_by',naturecare_private.ambience_actor_name(st.updated_by)),
  'scenes',coalesce((select jsonb_agg(naturecare_private.ambience_scene_json(a) order by a.kind,a.rank,a.scene) from naturecare_private.ambience_scenes a),'[]'::jsonb),
  'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'at',x.at,'actor',naturecare_private.ambience_actor_name(x.actor),'action',x.action,
    'scene',x.scene,'before',x.before_data,'after',x.after_data) order by x.at desc,x.id desc)
   from (select * from naturecare_private.ambience_audit order by at desc,id desc limit 40) x),'[]'::jsonb),
  'can_edit',public.console_can_access('catalogue',true),
  'now',now());
end $$;

create function public.admin_ambience_save(p_scene text,p_action text,p_config jsonb default null,p_until timestamptz default null,p_version int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a naturecare_private.ambience_scenes;before jsonb;cfg jsonb;actor uuid:=public.current_business_auth_id();founded date;
begin
 if not public.console_can_access('catalogue',true) then
  raise sqlstate 'PT403' using message='تعديل «الأجواء الموسمية» للمالك أو لمن يملك صلاحية تعديل الكتالوج';
 end if;
 select * into a from naturecare_private.ambience_scenes where scene=p_scene for update;
 if not found then raise sqlstate 'PT404' using message='مشهد غير معروف'; end if;
 if p_version is null or p_version<>a.version then
  raise sqlstate 'PT409' using message='تغيّر هذا المشهد من جهاز آخر. حدّثي الصفحة ثم أعيدي المحاولة';
 end if;
 before:=naturecare_private.ambience_scene_json(a);
 cfg:=naturecare_private.ambience_clean(p_scene,p_config);
 if p_action='draft' then
  if cfg is null then raise sqlstate 'PT400' using message='لا تغييرات لحفظها في المسودة'; end if;
  a.draft:=cfg;
 elsif p_action='discard' then
  a.draft:=null;
 elsif p_action in ('schedule','activate') then
  cfg:=coalesce(cfg,a.draft,a.config);
  if p_action='schedule' then
   select s.founded_on into founded from naturecare_private.ambience_settings s where s.id;
   if p_scene='founding' and founded is null and coalesce(jsonb_array_length(cfg->'windows'),0)=0 then
    raise sqlstate 'PT400' using message='حدّدي تاريخ التأسيس في الإعدادات العامة، أو أضيفي موعداً للمشهد';
   elsif a.kind='occasion' and p_scene<>'founding' and coalesce(jsonb_array_length(cfg->'windows'),0)=0 then
    raise sqlstate 'PT400' using message='أضيفي موعداً واحداً على الأقل قبل الجدولة';
   end if;
   a.enabled:=true;
  else
   if p_until is null or p_until<=now() then raise sqlstate 'PT400' using message='اختاري موعد انتهاء للتفعيل بعد الآن'; end if;
   if p_until>now()+interval '30 days' then raise sqlstate 'PT400' using message='التفعيل اليدوي 30 يوماً على الأكثر. للمدد الأطول استعملي الجدولة'; end if;
   a.manual_since:=now();a.manual_until:=p_until;
  end if;
  a.config:=cfg;a.draft:=null;
 elsif p_action='stop' then
  a.enabled:=false;a.manual_since:=null;a.manual_until:=null;
 else
  raise sqlstate 'PT400' using message='إجراء غير معروف';
 end if;
 update naturecare_private.ambience_scenes set enabled=a.enabled,config=a.config,draft=a.draft,manual_since=a.manual_since,
  manual_until=a.manual_until,version=a.version+1,updated_at=now(),updated_by=actor
 where scene=p_scene returning * into a;
 insert into naturecare_private.ambience_audit(actor,action,scene,before_data,after_data)
 values(actor,p_action,p_scene,before,naturecare_private.ambience_scene_json(a));
 return jsonb_build_object('scene',naturecare_private.ambience_scene_json(a));
end $$;

create function naturecare_private.ambience_settings_json(st naturecare_private.ambience_settings) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('paused',st.paused,'founded_on',st.founded_on,'version',st.version,'updated_at',st.updated_at,
  'updated_by',naturecare_private.ambience_actor_name(st.updated_by))
$$;

create function public.admin_ambience_pause(p_paused boolean,p_version int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare st naturecare_private.ambience_settings;before jsonb;actor uuid:=public.current_business_auth_id();
begin
 if not public.console_can_access('catalogue',true) then
  raise sqlstate 'PT403' using message='إيقاف الأجواء واستئنافها للمالك أو لمن يملك صلاحية تعديل الكتالوج';
 end if;
 select * into st from naturecare_private.ambience_settings where id for update;
 if p_paused is null then raise sqlstate 'PT400' using message='اختاري الإيقاف أو الاستئناف'; end if;
 if p_version is null or p_version<>st.version then
  raise sqlstate 'PT409' using message='تغيّرت الإعدادات العامة من جهاز آخر. حدّثي الصفحة ثم أعيدي المحاولة';
 end if;
 before:=naturecare_private.ambience_settings_json(st);
 update naturecare_private.ambience_settings set paused=p_paused,version=version+1,updated_at=now(),updated_by=actor where id returning * into st;
 insert into naturecare_private.ambience_audit(actor,action,scene,before_data,after_data)
 values(actor,case when p_paused then 'pause' else 'resume' end,null,before,naturecare_private.ambience_settings_json(st));
 return jsonb_build_object('settings',naturecare_private.ambience_settings_json(st));
end $$;

-- The founding date (the trusted source of the founding anniversary) and the order of the public occasions.
create function public.admin_ambience_setup(p_founded_on date,p_order text[],p_version int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare st naturecare_private.ambience_settings;before jsonb;actor uuid:=public.current_business_auth_id();occasions text[];
begin
 if not public.console_can_access('catalogue',true) then
  raise sqlstate 'PT403' using message='تعديل الإعدادات العامة للأجواء للمالك أو لمن يملك صلاحية تعديل الكتالوج';
 end if;
 select * into st from naturecare_private.ambience_settings where id for update;
 if p_version is null or p_version<>st.version then
  raise sqlstate 'PT409' using message='تغيّرت الإعدادات العامة من جهاز آخر. حدّثي الصفحة ثم أعيدي المحاولة';
 end if;
 before:=naturecare_private.ambience_settings_json(st)||jsonb_build_object('order',(select jsonb_agg(scene order by rank,scene)
  from naturecare_private.ambience_scenes where kind='occasion'));
 if p_founded_on is not null then
  if p_founded_on<date '2000-01-01' or p_founded_on>(now() at time zone 'Asia/Damascus')::date then
   raise sqlstate 'PT400' using message='تاريخ التأسيس بين 2000 واليوم';
  end if;
  update naturecare_private.ambience_settings set founded_on=p_founded_on where id;
 end if;
 if p_order is not null then
  select array_agg(scene order by scene) into occasions from naturecare_private.ambience_scenes where kind='occasion';
  if pg_catalog.cardinality(p_order)<>pg_catalog.cardinality(occasions)
   or (select array_agg(x order by x) from (select distinct unnest(p_order) x) d) is distinct from occasions then
   raise sqlstate 'PT400' using message='رتّبي كل المناسبات العامة، كل مناسبة مرة واحدة';
  end if;
  update naturecare_private.ambience_scenes a set rank=o.n*10,version=a.version+1,updated_at=now(),updated_by=actor
  from unnest(p_order) with ordinality o(scene,n) where a.scene=o.scene and a.rank<>o.n*10;
 end if;
 update naturecare_private.ambience_settings set version=version+1,updated_at=now(),updated_by=actor where id returning * into st;
 insert into naturecare_private.ambience_audit(actor,action,scene,before_data,after_data)
 values(actor,'setup',null,before,naturecare_private.ambience_settings_json(st)||jsonb_build_object('order',(select jsonb_agg(scene order by rank,scene)
  from naturecare_private.ambience_scenes where kind='occasion')));
 return jsonb_build_object('settings',naturecare_private.ambience_settings_json(st));
end $$;

revoke all on function naturecare_private.ambience_text(jsonb,text,int),naturecare_private.ambience_int(jsonb,int,int,text),
 naturecare_private.ambience_clean(text,jsonb),naturecare_private.ambience_decide(jsonb,timestamptz,jsonb),naturecare_private.ambience_state(),
 naturecare_private.ambience_for(uuid,timestamptz),naturecare_private.ambience_actor_name(uuid),
 naturecare_private.ambience_scene_json(naturecare_private.ambience_scenes),naturecare_private.ambience_settings_json(naturecare_private.ambience_settings)
 from public,anon,authenticated;
revoke all on function public.marketer_ambience(),public.admin_ambience(),public.admin_ambience_save(text,text,jsonb,timestamptz,int),
 public.admin_ambience_pause(boolean,int),public.admin_ambience_setup(date,text[],int) from public,anon;
grant execute on function public.marketer_ambience(),public.admin_ambience(),public.admin_ambience_save(text,text,jsonb,timestamptz,int),
 public.admin_ambience_pause(boolean,int),public.admin_ambience_setup(date,text[],int) to authenticated;

notify pgrst, 'reload schema';
commit;
