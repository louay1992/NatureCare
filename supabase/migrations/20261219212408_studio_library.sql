-- Each immutable revision carries its own audience. Missing scope always means a pilot.
-- No update, seed, publication or expansion of previous campaigns.
create function naturecare_private.design_photo(p_product uuid) returns table(image text,cutout boolean)
language sql stable security definer set search_path='' as $$
 select case when m.gallery_cover->>'state'='ready' then m.gallery_cover->>'url' else coalesce(m.url,m.frames->>0) end,
   coalesce(m.gallery_cover->>'state'='ready',false)
 from public.product_media m where m.product_id=p_product and m.kind in ('image','spin360')
 order by (m.gallery_cover->>'state'='ready') desc nulls last, (m.kind='image') desc, (m.role='card') desc nulls last,m.position,m.id limit 1
$$;

create or replace function public.admin_design_studio() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.is_admin() and public.console_can_access('catalogue'),false) then raise exception 'غير مسموح' using errcode='42501'; end if;
 return jsonb_build_object('edit', public.console_can_access('catalogue',true),
  'approve',public.is_subscription_owner(),
  -- One example per category. Do not include an entire catalogue or a roster of sellers.
  'samples',coalesce((select jsonb_agg(jsonb_build_object(
     'id',c.id,'name',c.name,'product',sample.id,'title',sample.name,'image',sample.image,
     'cutout',sample.cutout,'total',coalesce(sample.total,0),'ready',coalesce(sample.ready,0)) order by c.position,c.id)
    from public.product_categories c left join lateral (
      select p.id,p.name,m.image,m.cutout,count(*) over() total,count(*) filter(where m.cutout) over() ready
        from public.products p left join lateral naturecare_private.design_photo(p.id) m on true
        where p.category_id=c.id and p.app_published and p.active and p.archived_at is null
        order by m.cutout desc nulls last,m.image is null,length(p.name),p.id limit 1
    ) sample on true where c.active),'[]'::jsonb),
  'offers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind) order by title,id) from public.product_offers
    where active and (ends_at is null or ends_at>now()) and kind in ('bundle','discount','gift','combo','multibuy') and 'customer'=any(channels)), '[]'::jsonb),
  'campaigns',coalesce((
   select jsonb_agg(jsonb_build_object('id',c.id,'serial',c.serial_no,'live',c.live,'versions',(
    select jsonb_agg(jsonb_build_object('revision',v.revision,'spec',v.spec,'created',v.created_at,
     'members',(select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name) order by m.name,m.id)
       from public.marketer_memberships m where m.id=any(v.audience))) order by v.revision desc)
    from naturecare_private.design_versions v where v.campaign=c.id)) order by d.created_at desc)
    from naturecare_private.design_campaigns c join naturecare_private.design_versions d on d.campaign=c.id and d.revision=c.version
  ),'[]'::jsonb));
end $$;

create or replace function public.admin_design_change(p_action text,p_id uuid,p_serial integer,p_revision integer default null,
 p_data jsonb default null,p_members uuid[] default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare audience_scope text:=coalesce(p_data->>'scope','pilot'); collection text:=coalesce(p_data->>'collection','classic');
 c naturecare_private.design_campaigns; actor uuid:=public.current_business_auth_id(); s jsonb:=p_data;
 v naturecare_private.design_versions; k text; prod uuid; cat uuid; deal uuid; start_at timestamptz; end_at timestamptz;
begin
 if actor is null or not coalesce(public.is_admin() and public.console_can_access('catalogue',true),false) then
  raise exception 'يتطلب صلاحية تعديل المعرض' using errcode='42501'; end if;
 if p_id is null and p_action='save' then insert into naturecare_private.design_campaigns default values returning * into c;
 else select * into c from naturecare_private.design_campaigns where id=p_id for update; end if;
 if c.id is null or c.serial_no is distinct from p_serial then raise exception 'تغيّر القالب، حدّث القائمة قبل المتابعة'; end if;
 if p_action='save' then
  if audience_scope not in ('pilot','marketers','supervisors','all') or collection not in ('classic','library') then
    raise exception 'راجعي المكتبة والجمهور'; end if;
  if audience_scope <> 'pilot' then
    if coalesce(cardinality(p_members),0) <> 0 then raise exception 'لا تجمعي بين الجمهور العام وأسماء المجموعة التجريبية'; end if;
    p_members := '{}'::uuid[];
  elsif coalesce(cardinality(p_members),0) not between 1 and 200 or
    cardinality(p_members)<>(select count(*) from public.marketer_memberships m where m.id=any(p_members) and m.status='approved') then
    raise exception 'اختر مجموعة تجريبية من مسوّقة واحدة إلى 200 مسوّقة معتمدة'; end if;
  if jsonb_typeof(s) is distinct from 'object' or length(s::text)>12000 or
   length(btrim(coalesce(s->>'title',''))) not between 2 and 50 or length(coalesce(s->>'badge',''))>24
   or jsonb_typeof(s->'phrases') is distinct from 'array' or jsonb_array_length(s->'phrases')>100 or
   exists(select 1 from jsonb_array_elements(s->'phrases') t where jsonb_typeof(t)<>'string' or length(btrim(t#>>'{}')) not between 2 and 44)
   or coalesce(s->>'layout','') !~ '^[0-9]$' or coalesce(s->>'theme','') !~ '^([0-9]|[12][0-9])$'
   or coalesce(s->>'font','') !~ '^[0-4]$' then raise exception 'راجع اسم القالب والعبارات وخيارات التصميم'; end if;
  foreach k in array array['background','photo'] loop
   if coalesce(s->>k,'')<>'' and (s->>k) !~ '^https://[a-z0-9.-]+/storage/v1/object/public/catalogue-media/[a-f0-9-]{36}[.](webp|jpg|png)$'
     then raise exception 'ارفع الصور من مكتبة المعرض'; end if;
  end loop;
  prod:=nullif(s->>'product','')::uuid; cat:=nullif(s->>'category','')::uuid;
  if (prod is not null and (cat is not null or not exists(select 1 from public.products where id=prod)))
    or (cat is not null and not exists(select 1 from public.product_categories where id=cat))
    or (prod is null and coalesce(s->>'photo','')<>'') then raise exception 'حدّد منتجاً واحداً لصورة العبوة أو اختر تصنيفاً فقط'; end if;
  deal:=nullif(s->>'offer','')::uuid;
  if deal is not null and not exists(select 1 from public.product_offers where id=deal and active and
    (ends_at is null or ends_at>now()) and kind in ('bundle','discount','gift','combo','multibuy') and 'customer'=any(channels))
   then raise exception 'اختر عرضاً صالحاً لطلبات الزبائن'; end if;
  start_at:=nullif(s->>'start','')::timestamptz; end_at:=nullif(s->>'end','')::timestamptz;
  if end_at<=coalesce(start_at,now()) or end_at<=now() then raise exception 'راجع موعد انتهاء الحملة'; end if;
  s:=jsonb_build_object('scope',audience_scope,'collection',collection,'title',btrim(s->>'title'),'product',prod,'category',cat,'offer',deal,'start',start_at,'end',end_at,
    'theme',(s->>'theme')::int,'layout',(s->>'layout')::int,'font',(s->>'font')::int,'gallery',s->>'gallery'='true',
    'badge',coalesce(s->>'badge',''),'phrases',s->'phrases','background',nullif(s->>'background',''),'photo',nullif(s->>'photo',''));
  insert into naturecare_private.design_versions(campaign,revision,spec,audience,editor) values(c.id,c.version+1,s,p_members,actor);
  update naturecare_private.design_campaigns set version=version+1,serial_no=serial_no+1 where id=c.id;
 elsif p_action in ('publish','disable') then
  if not coalesce(public.is_subscription_owner(),false) then raise exception 'الاعتماد والإيقاف لمالك النظام فقط' using errcode='42501'; end if;
  select * into v from naturecare_private.design_versions where campaign=c.id and revision=p_revision;
  if not found or (p_action='disable' and c.live is distinct from p_revision) then raise exception 'راجع الإصدار'; end if;
  if p_action='publish' and (v.spec->>'end')::timestamptz<=now() then raise exception 'انتهت مدة الحملة'; end if;
  -- Older consoles only understand the pilot. Bind explicit review to the saved audience.
  if p_action='publish' and coalesce(v.spec->>'scope','pilot')<>'pilot' and
    (p_data->>'reviewed_scope' is distinct from v.spec->>'scope' or p_data->'reviewed' is distinct from 'true'::jsonb)
    then raise exception 'راجع الإعلان والجمهور قبل الاعتماد العام'; end if;
  insert into naturecare_private.design_decisions values(c.id,p_revision,actor,p_action,now());
  update naturecare_private.design_campaigns set live=case when p_action='publish' then p_revision end,serial_no=serial_no+1 where id=c.id;
 else raise exception 'إجراء غير صالح'; end if;
 return c.id;
end $$;

create function naturecare_private.design_list(p_supervisor boolean, p_campaign uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with viewer as materialized (
   select case when not p_supervisor then naturecare_private.member_id() end as member,
     case when p_supervisor then naturecare_private.supervisor_storefront_enabled(naturecare_private.sales_actor()) end as supervisor
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'revision',v.revision,'spec',v.spec - 'scope') order by v.created_at desc),'[]'::jsonb)
 from naturecare_private.design_campaigns c join naturecare_private.design_versions v on v.campaign=c.id and v.revision=c.live
 cross join viewer u
 where (p_campaign is null or c.id=p_campaign) and (
   (u.supervisor and v.spec->>'scope' in ('supervisors','all'))
   or (u.member is not null and exists (select 1 from public.marketer_memberships m
      where m.id=u.member and m.auth_user_id=naturecare_private.sales_actor())
     and (v.spec->>'scope' in ('marketers','all') or (coalesce(v.spec->>'scope','pilot')='pilot' and u.member=any(v.audience))))
 )
 and ((v.spec->>'offer') is null or exists(select 1 from public.product_offers o where o.id=(v.spec->>'offer')::uuid
  and o.active and o.starts_at<=now() and (o.ends_at is null or o.ends_at>now())))
 and coalesce((v.spec->>'start')::timestamptz,'-infinity')<=now()
 and coalesce((v.spec->>'end')::timestamptz,'infinity')>now()
$$;

-- The same read-only quote as checkout. Recheck availability AFTER expanding
-- bundles and gifts. No basket mutations, reservations, customer or signature.
create function naturecare_private.design_quote(p_supervisor boolean,p_id uuid,p_revision integer,p_items jsonb,p_offer uuid default null,p_delivery numeric default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s jsonb; q jsonb; a jsonb; lines jsonb; packet jsonb; expiry timestamptz;
 route record; floor_fee numeric; included numeric; goods numeric; waived boolean;
begin
 select x->'spec' into s from jsonb_array_elements(naturecare_private.design_list(p_supervisor,p_id)) x
 where x->>'id'=p_id::text and (x->>'revision')::int=p_revision;
 if s is null then raise exception 'توقّف القالب أو تغيّر إصداره. أعيدي فتح تصاميمي'; end if;
 if s->>'offer' is not null and p_offer is distinct from (s->>'offer')::uuid then raise exception 'القالب مخصّص لعرض آخر'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 12
  then raise exception 'راجعي منتجات الإعلان'; end if;
 select jsonb_agg(jsonb_build_object('product_id',x.product_id,'qty',x.qty,'profit',x.profit))
 into packet from jsonb_to_recordset(p_items) x(product_id uuid,qty numeric,profit numeric);
 if exists(select 1 from jsonb_to_recordset(packet) x(product_id uuid) left join public.products p on p.id=x.product_id
   where p.id is null or p.id<>(s->>'product')::uuid or ((s->>'category') is not null and p.category_id is distinct from (s->>'category')::uuid))
   then raise exception 'القالب غير مخصّص لهذه المنتجات'; end if;
 -- Standard delivery only. The first served tariff with every paid and gift
 -- unit in stock is the floor. Never take a shipping or inactive area as a proxy.
 -- Equivalent routes share a warehouse, province, rate and manual area restrictions.
 if p_delivery is not null and (p_delivery < 0 or p_delivery > 9999999999.99 or p_delivery <> round(p_delivery,2))
 then raise exception 'أدخلي أجرة توصيل صالحة'; end if;
 for route in
  select distinct on (d.delivery_fee,sa.province_id,sa.warehouse_id,restrictions.allowed)
   sa.area_id,sa.province_id,d.delivery_fee
  from naturecare_private.served_areas() sa join public.delivery_areas d on d.id=sa.area_id
  left join lateral (select array_agg(x.product_id order by x.product_id) allowed
    from public.product_availability_areas x where x.area_id=d.id) restrictions on true
  where d.fulfillment_mode='delivery' and d.delivery_fee >= 0
    and 'cash'=any(naturecare_private.checkout_methods(d.id))
  order by d.delivery_fee,sa.province_id,sa.warehouse_id,restrictions.allowed,sa.area_id
 loop
  if p_supervisor then
    q:=public.supervisor_quote_sale(route.province_id,route.area_id,packet,'{}'::jsonb);
    a:=jsonb_build_object('province_id',route.province_id,'items',q->'availability');
  else
    q:=public.commerce_quote_order_v2(route.province_id,route.area_id,packet,'{}'::jsonb);
    a:=public.marketer_availability_check(route.province_id,route.area_id,q->'items');
  end if;
  if p_offer is not null and not exists(select 1 from jsonb_array_elements(q->'items') x where x#>>'{offer,id}'=p_offer::text)
   then raise exception 'العرض لم يعد سارياً لهذه الكمية. حدّثي المعرض'; end if;
  if (a->>'province_id')::uuid is distinct from route.province_id or coalesce(jsonb_array_length(a->'items'),0)=0
    or exists(select 1 from jsonb_array_elements(a->'items') x where x->>'state' is distinct from 'immediate' or (x->>'shared_free')::numeric < (x->>'qty')::numeric)
   then continue; end if;
  goods:=(q->>'items_total')::numeric-coalesce((q->>'discount')::numeric,0);
  floor_fee:=(q->>'delivery_fee')::numeric-coalesce((q->>'delivery_discount')::numeric,0);
  waived:=coalesce((q#>>'{offer,free_delivery}')::boolean,false) or coalesce((q->>'delivery_discount')::numeric,0)>0;
  if floor_fee is null or floor_fee<0 or (goods+floor_fee) is distinct from (q->>'total')::numeric
    then raise exception 'تعذّر مطابقة السعر مع السلة'; end if;
  exit;
 end loop;
 if floor_fee is null then raise exception 'لا توجد أجرة توصيل متاحة للكمية مع هداياها حالياً'; end if;
 if p_delivery < floor_fee then raise exception 'الحد الأدنى لأجرة التوصيل % ل.س. استخدمي الأجرة التلقائية أو زيدي المبلغ', floor_fee; end if;
 if waived and p_delivery>0 then raise exception 'التوصيل مجاني في هذا العرض. استخدمي الأجرة التلقائية'; end if;
 included:=coalesce(p_delivery,floor_fee);
 select jsonb_agg(jsonb_build_object('product_id',x->'product_id','name',x->'name','qty',x->'qty','unit_price',x->'unit_price',
    'image',coalesce(case when x->>'product_id'=s->>'product' then s->>'photo' end,photo.image),
    'cutout',case when x->>'product_id'=s->>'product' and s->>'photo' is not null then true else coalesce(photo.cutout,false) end,
    'offer',jsonb_strip_nulls(jsonb_build_object('id',x#>'{offer,id}','kind',x#>'{offer,kind}','role',x#>'{offer,role}',
     'regular_unit_price',x#>'{offer,regular_unit_price}')) ) order by n),
    min((x#>>'{offer,ends_at}')::timestamptz) into lines,expiry from jsonb_array_elements(q->'items') with ordinality t(x,n)
   left join lateral naturecare_private.design_photo((x->>'product_id')::uuid) photo on true;
 return jsonb_build_object('items',lines,'amount',goods+included,'goods',goods,
  'minimum_delivery',floor_fee,'included_delivery',included,'free_delivery',waived,
  'discount',coalesce((q->>'discount')::numeric,0),
  'expires',least(expiry,(s->>'end')::timestamptz,(q#>>'{offer,ends_at}')::timestamptz,
    (select min(ends_at) from public.product_offers where id in (p_offer,(q#>>'{offer,id}')::uuid,(q#>>'{offer,delivery_offer,id}')::uuid))));
end $$;

revoke all on function naturecare_private.design_photo(uuid), naturecare_private.design_list(boolean,uuid),
 naturecare_private.design_quote(boolean,uuid,integer,jsonb,uuid,numeric) from public,anon,authenticated;

create or replace function public.marketer_design_studio() returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.design_list(false)
$$;
create or replace function public.marketer_design_quote(p_id uuid,p_revision integer,p_items jsonb,p_offer uuid default null,p_delivery numeric default null)
returns jsonb language sql security definer set search_path='' as $$
 select naturecare_private.design_quote(false,p_id,p_revision,p_items,p_offer,p_delivery)
$$;
revoke all on function public.marketer_design_studio(), public.marketer_design_quote(uuid,integer,jsonb,uuid,numeric) from public,anon;
grant execute on function public.marketer_design_studio(), public.marketer_design_quote(uuid,integer,jsonb,uuid,numeric) to authenticated;

create or replace function public.supervisor_design_studio() returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.design_list(true)
$$;
create or replace function public.supervisor_design_quote(p_id uuid,p_revision integer,p_items jsonb,p_offer uuid default null,p_delivery numeric default null)
returns jsonb language sql security definer set search_path='' as $$
 select naturecare_private.design_quote(true,p_id,p_revision,p_items,p_offer,p_delivery)
$$;
revoke all on function public.supervisor_design_studio(), public.supervisor_design_quote(uuid,integer,jsonb,uuid,numeric) from public,anon;
grant execute on function public.supervisor_design_studio(), public.supervisor_design_quote(uuid,integer,jsonb,uuid,numeric) to authenticated;
