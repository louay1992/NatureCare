-- Opt-in contracts on top of existing, idempotent commerce submissions.
-- A missing area policy leaves legacy checkout, payment and custody unchanged.
create table naturecare_private.express_policy (
 area uuid primary key references public.delivery_areas on delete cascade,
 weekdays int[] not null default '{0,1,2,3,4,5,6}' check(cardinality(weekdays)>0 and weekdays <@ array[0,1,2,3,4,5,6]),
 travel int check(travel>0), alert_minutes int not null default 30 check(alert_minutes>0),
 urgent_minutes int not null default 10 check(urgent_minutes>0 and urgent_minutes<alert_minutes),
 enabled boolean not null default false, rural boolean not null default false,
 starts int not null default 540 check(starts between 0 and 1439),
 closes int not null default 1260 check(closes between 1 and 1440),
 reply int not null default 10 check(reply>0),
 depart int not null default 30, duration int not null default 180,
 reminder int not null default 5 check(reminder>0), customer_wait int not null default 20 check(customer_wait>0),
 capacity int not null default 1 check(capacity between 1 and 20),
 factor numeric(4,2) not null default 2 check(factor between 1.01 and 5),
 backups uuid[] not null default '{}', blocked uuid[] not null default '{}',
 messages boolean not null default false, require_regular boolean not null default false,
 require_fast boolean not null default false,
 contact text not null default 'none' check(contact in ('none','support','captain','both')),
 support text check(support ~ '^[+0-9]{9,16}$'), events text[] not null default '{}',
 updated timestamptz not null default clock_timestamp(),
 check(reply<depart and depart<duration and starts+duration<=closes),
 check((not require_regular and not require_fast) or messages),
 check(not require_fast or customer_wait<depart)
);
create table naturecare_private.express_pause (
 paused boolean primary key check(paused)
);
revoke all on naturecare_private.express_pause from public,anon,authenticated;
create table naturecare_private.express_shift (
 captain uuid primary key references public.captains on delete cascade,
 areas uuid[] not null, until_at timestamptz not null
);
create table naturecare_private.express_contract (
 id uuid primary key references public.orders on delete cascade,
 seller uuid not null, policy jsonb not null, selection jsonb not null,
 payer text not null check(payer in ('regular','customer','profit')),
 extra numeric(12,2) not null check(extra>=0), original_total numeric(12,2) not null,
 base_fee numeric(12,2) not null, base_profit numeric(12,2) not null,
 phase text not null check(phase in ('regular','offered','accepted','moving','review','late','completed','cancelled','returned')),
 applied boolean not null default false, failed uuid[] not null default '{}',
 offered_until timestamptz, start_by timestamptz, due timestamptz,
 accepted timestamptz, departed timestamptz, arrived timestamptz, evidence jsonb,
 approval text not null default 'pending' check(approval in ('pending','confirmed','dispute','unknown')),
 products jsonb not null, dispute jsonb,
 required boolean not null, escalated boolean not null default false, decision_at timestamptz,
 revision int not null default 1, token uuid unique not null default gen_random_uuid(),
 whatsapp_consent boolean not null default false, share_token uuid unique, seller_token uuid unique, first_opened timestamptz, last_opened timestamptz,
 expires timestamptz not null default now()+interval '7 days', rating jsonb,
 created timestamptz not null default clock_timestamp()
);
create index express_active on naturecare_private.express_contract(phase,offered_until,start_by,due)
 where phase in ('offered','accepted','moving');
create index express_seller on naturecare_private.express_contract(seller,created desc);
create index express_recent on naturecare_private.express_contract(created desc);
create table naturecare_private.express_events (
 id bigint generated always as identity primary key, sale uuid references public.orders on delete cascade,
 event text not null, at_time timestamptz not null default clock_timestamp(),
 actor uuid default auth.uid(), detail jsonb not null default '{}'
);
create index express_history on naturecare_private.express_events(sale,id);
create table naturecare_private.express_outbox (
 id uuid primary key default gen_random_uuid(), sale uuid not null references naturecare_private.express_contract on delete cascade,
 revision int not null, event text not null, state text not null default 'queued',
 created timestamptz not null default clock_timestamp(), attempted timestamptz, receipt text, channel text,
 unique(sale,revision,event)
);
create index express_queue on naturecare_private.express_outbox(state,created);
revoke all on naturecare_private.express_policy,naturecare_private.express_shift,naturecare_private.express_contract,
 naturecare_private.express_events,naturecare_private.express_outbox from public,anon,authenticated;

create function naturecare_private.express_log(oid uuid, kind text, info jsonb default '{}')
 returns void language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.express_events(sale,event,detail) values(oid,kind,info);
 if kind in ('confirmed','unknown','dispute','accepted','price','no_response','arrival') then
   perform naturecare_private.seller_order_update(oid,case kind
    when 'confirmed' then 'أكّد الزبون المنتجات والكميات والمبلغ'
    when 'unknown' then 'أفاد المستلم بأن الطلب لا يخصّه. راجعي الرقم مع الإدارة'
    when 'dispute' then case when info->>'agreed' is not null then
      'اعترض الزبون. المبلغ المتفق عليه بحسب الزبون '||public.fmt_money((info->>'agreed')::numeric)||'، والمبلغ المعروض '||public.fmt_money((info->>'shown')::numeric)
      else 'اعترض الزبون على المنتجات. راجعي التفاصيل قبل التنفيذ' end
    when 'accepted' then 'قبل الكابتن الطلب السريع'
    when 'price' then 'تغيّرت تفاصيل الطلب. راجعي المبلغ والموعد'
    when 'arrival' then 'وصل الكابتن ولم يتلقّ جواباً. يرجى متابعة الزبون'
    else 'لم يصل تأكيد الزبون ضمن المهلة. يرجى المتابعة' end);
 end if;
 insert into naturecare_private.express_outbox(sale,revision,event)
  select id,revision,kind from naturecare_private.express_contract where id=oid
    and (policy->>'messages')::boolean and (kind in ('registered','departed','price','cancelled') or policy->'events' ? kind)
    and kind in ('registered','departed','price','cancelled','accepted','reminder','rating','followup')
    and approval<>'unknown' on conflict do nothing;
end $$;

create function naturecare_private.express_local_time() returns timestamp language sql stable set search_path='' as $$
 select now() at time zone 'Asia/Damascus'
$$;
revoke all on function naturecare_private.express_local_time() from public,anon,authenticated;

-- Available primary captain or an explicitly authorised substitute. No phone numbers in the picker.
create function naturecare_private.express_available(p_area uuid default null)
 returns table(area_id uuid,cap_id uuid,wh uuid,priority integer) language sql stable security definer set search_path='' as $$
 select a.id,c.id,c.warehouse_id,case when a.captain_id=c.id then 0 else 1 end
 from naturecare_private.express_policy p join public.delivery_areas a on a.id=p.area and a.active
 join public.delivery_provinces g on g.id=a.province_id and g.active
 join naturecare_private.express_shift s on a.id=any(s.areas) and s.until_at>now()
 join public.captains c on c.id=s.captain and c.active and c.warehouse_id is not null
 where p.enabled and extract(dow from naturecare_private.express_local_time())::int=any(p.weekdays)
 and not exists(select from naturecare_private.express_pause)
 and (p_area is null or a.id=p_area) and a.fulfillment_mode='delivery'
 and (a.captain_id=c.id or c.id=any(p.backups)) and c.id<>all(p.blocked)
 and (naturecare_private.express_local_time()) between date_trunc('day',naturecare_private.express_local_time())+make_interval(mins=>p.starts)
 and date_trunc('day',naturecare_private.express_local_time())+make_interval(mins=>p.closes-p.duration)
 and (select count(*) from naturecare_private.express_contract x join public.orders o on o.id=x.id
      where o.captain_id=c.id and x.phase in ('offered','accepted','moving','late')) < p.capacity
$$;

create function public.express_areas() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(p.area,jsonb_build_object('rural',p.rural,'minutes',p.duration,'factor',p.factor,
 'updated',p.updated,'messages',p.messages,'available',e.area_id is not null)),'{}')
 from naturecare_private.express_policy p join public.delivery_areas a on a.id=p.area and a.active and a.fulfillment_mode='delivery'
 left join (select distinct area_id from naturecare_private.express_available()) e on e.area_id=p.area
 where public.current_business_auth_id() is not null
$$;

-- Reuse stock reservations and the existing reassignment guard. Never move a parcel already in custody.
create function naturecare_private.express_offer(oid uuid, excluded uuid[])
 returns boolean language plpgsql security definer set search_path='' as $$
declare o public.orders; x naturecare_private.express_contract; candidate record; products uuid[];
begin
 select * into o from public.orders where id=oid for update;
 select * into strict x from naturecare_private.express_contract where id=oid for update;
 if o.status<>'assigned' or o.fulfillment_warehouse_id is not null or exists(select from public.stock_reservations where order_id=oid)
   or clock_timestamp()>=x.start_by then return false; end if;
 select array_agg(distinct product_id order by product_id) into products from public.order_items where order_id=oid;
 for candidate in select * from naturecare_private.express_available(o.area_id) where cap_id<>all(excluded) order by priority,cap_id loop
  perform 1 from naturecare_private.express_shift where captain=candidate.cap_id for update;
  if not exists(select from naturecare_private.express_available(o.area_id) where cap_id=candidate.cap_id) then continue; end if;
  perform public.lock_stock(array[candidate.wh],products);
  if exists(select from public.order_items where order_id=oid group by product_id
    having sum(qty)>naturecare_private.allocatable_units(candidate.wh,product_id,oid)) then continue; end if;
  if o.captain_id<>candidate.cap_id then
   update naturecare_private.express_contract set phase='regular' where id=oid;
   perform set_config('naturecare.order_override','reassign:'||oid,true);
   update public.orders set captain_id=candidate.cap_id,assignment_reason='Express' where id=oid;
   perform set_config('naturecare.order_override','',true);
  end if;
  update naturecare_private.express_contract set failed=excluded,phase='offered',offered_until=least(start_by,
     clock_timestamp()+make_interval(mins=>(policy->>'reply')::int)) where id=oid;
  perform naturecare_private.express_log(oid,'offered',jsonb_build_object('captain',candidate.cap_id));
  perform public.notify('captain',candidate.cap_id,'new_order','info','⚡ Express · طلب مستعجل #'||o.order_no,
    'بانتظار قبولك · أجرتك عند الالتزام '||public.fmt_money(x.base_fee+x.extra),oid);
  return true;
 end loop;
 return false;
end $$;

-- Reuse the ledger and its normal reversal logic. Only the seller's direct share funds the supplement.
alter function naturecare_private.order_share_participants(uuid) rename to shares_before_express;
create function naturecare_private.order_share_participants(p_order uuid)
 returns table(user_id uuid,role text,amount numeric) language sql stable security definer set search_path='' as $$
 select s.user_id,s.role,case when x.payer='profit' and x.applied and s.user_id=x.seller and s.role in ('marketer','supervisor_sale')
  then greatest(0,s.amount-x.extra) else s.amount end
 from naturecare_private.shares_before_express(p_order) s left join naturecare_private.express_contract x on x.id=p_order
$$;
revoke all on function naturecare_private.order_share_participants(uuid) from public,anon,authenticated;

-- A private, frozen projection. Never send order lines, prices, margins or raw media records to a bearer link.
create function naturecare_private.express_items(oid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'line',md5(i.id::text||':'||i.product_id::text),'name',coalesce(s.product_name,p.name,'منتج'),
   'qty',i.qty,'image',photo.url,'thumb',photo.thumb_url,'gift',coalesce(i.offer->>'role'='free',false)
 ) order by i.id),'[]'::jsonb)
 from public.order_items i join public.products p on p.id=i.product_id
 left join public.order_price_snapshots s on s.item_id=i.id
 left join lateral (
   select m.url,case when m.thumb_url ~ '^https://[^[:space:]?#]+$' then m.thumb_url end thumb_url
   from public.product_media m where m.product_id=i.product_id and m.kind='image'
   and m.url ~ '^https://[^[:space:]?#]+$'
   order by (m.role='card') desc,m.position,m.id limit 1
 ) photo on true where i.order_id=oid
$$;

-- An equal-price substitution or a quantity-only edit must invalidate an old response too.
-- Evaluate the finished basket once all its lines and pricing snapshots have been written.
create function naturecare_private.express_lines_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare oid uuid; x naturecare_private.express_contract; items jsonb;
begin
 if tg_op='UPDATE' and row(new.order_id,new.product_id,new.qty) is not distinct from row(old.order_id,old.product_id,old.qty) then return null; end if;
 for oid in select distinct k from unnest(array[case when tg_op<>'INSERT' then old.order_id end,
   case when tg_op<>'DELETE' then new.order_id end]) k where k is not null order by k loop
  select * into x from naturecare_private.express_contract where id=oid and phase not in ('returned','completed','cancelled') for update;
  if not found then continue; end if;
  items:=naturecare_private.express_items(oid);
  if items=x.products then continue; end if;
  if x.payer<>'regular' then raise exception 'أوقف الاستعجال قبل تعديل المنتجات'; end if;
  update naturecare_private.express_contract set products=items,revision=revision+1,approval='pending',dispute=null,
    decision_at=null,escalated=false,required=true,token=gen_random_uuid(),expires=now()+interval '7 days' where id=oid;
  perform naturecare_private.express_log(oid,'price',jsonb_build_object('reason','items','revision',x.revision+1));
 end loop;
 return null;
end $$;
create constraint trigger express_lines_changed after insert or update of order_id,product_id,qty or delete on public.order_items
 deferrable initially deferred for each row execute function naturecare_private.express_lines_changed();
revoke all on function naturecare_private.express_items(uuid),naturecare_private.express_lines_changed() from public,anon,authenticated;

-- Views opened by staff are short-lived read-only capabilities, separate from customer links.
create table naturecare_private.express_views (
 sale uuid not null references naturecare_private.express_contract on delete cascade,
 viewer text not null check(viewer in ('seller','captain')), actor uuid not null,
 ticket uuid not null unique default gen_random_uuid(), until_at timestamptz not null,
 primary key(sale,viewer)
);
revoke all on naturecare_private.express_views from public,anon,authenticated;

create function naturecare_private.express_reset_view() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.revision is distinct from old.revision then
   new.first_opened:=null; new.last_opened:=null; new.share_token:=null; new.seller_token:=null;
   delete from naturecare_private.express_views where sale=old.id;
 end if;
 return new;
end $$;
create trigger express_reset_view before update of revision on naturecare_private.express_contract
 for each row execute function naturecare_private.express_reset_view();
revoke all on function naturecare_private.express_reset_view() from public,anon,authenticated;

-- Last BEFORE trigger after the existing frozen-price checks. Apply only the delta stored by a private contract.
-- The submitted update may not change financial columns to opt into this path.
create function naturecare_private.express_transition() returns trigger language plpgsql security definer set search_path='' as $$
declare x naturecare_private.express_contract; changing boolean; amount numeric; ts timestamptz:=clock_timestamp();
begin
 select * into x from naturecare_private.express_contract where id=old.id for update;
 if not found then return new; end if;
 changing:=row(new.total,new.customer_phone,new.customer_address,new.area_id,new.delivery_mode,new.door_address,new.payment_method,new.items_total,new.membership_id)
  is distinct from row(old.total,old.customer_phone,old.customer_address,old.area_id,old.delivery_mode,old.door_address,old.payment_method,old.items_total,old.membership_id);
 if x.payer<>'regular' and ((changing and old.status not in ('delivered','returned')) or (new.captain_id is distinct from old.captain_id and
  (x.phase<>'regular' or coalesce(current_setting('naturecare.order_override',true),'')<>'reassign:'||old.id))) then
  raise exception 'أوقف الاستعجال وأعد تأكيد السعر قبل تعديل الطلب'; end if;
 if x.payer<>'regular' and old.status='cancelled' and new.status<>old.status then raise exception 'يلزم طلب جديد للتوصيل السريع'; end if;
 if new.captain_id is distinct from old.captain_id then
   update naturecare_private.express_contract set share_token=null where id=old.id and share_token is not null;
   delete from naturecare_private.express_views where sale=old.id and viewer='captain';
 end if;
 if changing and old.status not in ('delivered','returned','cancelled') then
   update naturecare_private.express_contract set products=naturecare_private.express_items(old.id),revision=revision+1,approval='pending',dispute=null,decision_at=null,escalated=false,token=gen_random_uuid(),
    whatsapp_consent=whatsapp_consent and new.customer_phone is not distinct from old.customer_phone,
    expires=now()+interval '7 days',required=true where id=x.id;
   perform naturecare_private.express_log(x.id,'price',jsonb_build_object('before',old.total,'after',new.total));
 end if;
 if x.payer<>'regular' and (x.applied is distinct from (x.phase not in ('late','review','cancelled'))) and x.phase not in ('completed','returned','cancelled') then
   amount:=case when x.applied then -x.extra else x.extra end;
   if x.applied and old.status in ('in_delivery','no_answer','closed','other') then
     new.content_revision:=greatest(new.content_revision,old.content_revision+1);
   end if;
   new.delivery_fee:=old.delivery_fee+amount;
   if x.payer='customer' then new.total:=old.total+amount;
   else new.delivery_discount:=old.delivery_discount+amount; end if;
   update naturecare_private.express_contract set applied=not applied where id=x.id;
 end if;
 if new.status=old.status then return new; end if;
 if new.status in ('in_delivery','delivered') and (changing or x.approval in ('dispute','unknown') or (x.required and x.approval<>'confirmed')) then
  raise exception 'المبلغ بانتظار تأكيد الزبون أو مراجعة الاعتراض'; end if;
 if new.status='in_delivery' and x.departed is null then
  if x.payer<>'regular' and (x.phase<>'accepted' or ts>x.start_by) then raise exception 'لم يُقبل طلب Express أو انتهت مهلة الانطلاق'; end if;
  update naturecare_private.express_contract set departed=ts,
    due=case when payer<>'regular' and policy->>'travel' is not null then least(due,ts+make_interval(mins=>(policy->>'travel')::int)) else due end,
    phase=case when payer='regular' then phase else 'moving' end where id=x.id;
  perform naturecare_private.express_log(x.id,'departed');
 elsif new.status='delivered' then
  if x.payer<>'regular' and (x.phase not in ('moving','late') or (ts>x.due and x.applied)) then
   raise exception 'راجع مبلغ التحصيل بعد انتهاء المهلة قبل تأكيد التسليم'; end if;
  update naturecare_private.express_contract set phase='completed' where id=x.id;
  perform naturecare_private.express_log(x.id,'rating',jsonb_build_object('total',new.total,'earned',x.applied));
 elsif new.status in ('cancelled','returned') then
  update naturecare_private.express_contract set phase=new.status where id=x.id;
  perform naturecare_private.express_log(x.id,new.status);
 end if;
 return new;
end $$;
create trigger zz_express_transition before update on public.orders for each row
 when (old.order_source='marketer_app') execute function naturecare_private.express_transition();

create function public.express_submit(p_request uuid,p_revision text,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb,
 p_service jsonb,p_supervisor boolean,p_options jsonb default null) returns uuid language plpgsql security definer set search_path='' as $$
declare oid uuid; o public.orders; cfg naturecare_private.express_policy; actor_id uuid:=public.current_business_auth_id();
 source text:=p_service->>'payer'; delta numeric:=0; margin numeric; previous uuid; ts timestamptz;
begin
 if p_service is null or jsonb_typeof(p_service)<>'object' or pg_column_size(p_service)>2048 or
    (p_service ? 'whatsapp' and jsonb_typeof(p_service->'whatsapp')<>'boolean') or actor_id is null or p_request is null or source is null or source not in ('regular','profit','customer')
    or p_service->>'method' is distinct from 'seller' then raise exception 'أكّدي السعر النهائي مع الزبون'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketer-submit:'||actor_id::text||':'||p_request::text,0));
 select s.order_id into previous from public.order_submissions s where s.actor_id=public.current_business_auth_id() and s.request_id=p_request;
 -- The original RPC also compares the cart/customer fingerprint on retry.
 if p_supervisor then
  oid:=public.supervisor_submit_sale(p_request,p_revision,p_province,p_area,p_customer,p_items,coalesce(p_options,'{}'));
 elsif p_options is null then
  oid:=public.commerce_submit_order(p_request,p_revision,p_province,p_area,p_customer,p_items);
 else
  oid:=public.commerce_submit_order_v2(p_request,p_revision,p_province,p_area,p_customer,p_items,p_options);
 end if;
 if previous is not null then
  if not exists(select from naturecare_private.express_contract where id=oid and selection=p_service) then raise exception 'راجع الطلب السابق قبل تغيير التوصيل'; end if;
  return oid;
 end if;
 select * into strict o from public.orders where id=oid for update;
 select * into cfg from naturecare_private.express_policy where area=p_area for share;
 if cfg.area is null or o.fulfillment_type='shipping' or o.seller_auth_id is distinct from actor_id
    or cfg.updated is distinct from (p_service->>'updated')::timestamptz then raise exception 'تغيّرت خيارات المنطقة، راجعي السعر مجدداً'; end if;
 select coalesce(sum(amount),0) into margin from naturecare_private.order_share_participants(oid)
  where user_id=actor_id and role in ('marketer','supervisor_sale');
 ts:=clock_timestamp();
 if source<>'regular' then
  if not cfg.enabled or o.status<>'assigned' or o.payment_method<>'cash' or o.delivery_fee<=0 or o.delivery_discount<>0
   or o.reward_voucher is not null or exists(select from public.order_supply_claims where order_id=oid and status='open')
   then raise exception 'التوصيل السريع غير متاح لهذا الطلب'; end if;
  delta:=ceil(o.delivery_fee*(cfg.factor-1));
  if source='profit' and margin<delta then raise exception 'ربح الطلب لا يكفي لفرق الاستعجال'; end if;
 end if;
 if (p_service->>'total')::numeric is distinct from o.total+(case when source='customer' then delta else 0 end)
    or (p_service->>'extra')::numeric is distinct from delta then raise exception 'تغيّر المبلغ، أكّدي السعر مجدداً'; end if;
 insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,required,start_by,due,created,products,whatsapp_consent)
 values(oid,actor_id,to_jsonb(cfg),p_service,source,delta,o.total,o.delivery_fee,margin,
  'regular',case when delta>0 then cfg.require_fast else cfg.require_regular end,
  case when delta>0 then ts+make_interval(mins=>cfg.depart) end,case when delta>0 then ts+make_interval(mins=>cfg.duration) end,ts,naturecare_private.express_items(oid),coalesce(p_service->'whatsapp'='true'::jsonb,false));
 if delta>0 then
   if not naturecare_private.express_offer(oid,'{}') then raise exception 'لا يوجد كابتن جاهز أو مخزون كافٍ، راجعي التوصيل'; end if;
   update public.orders set total=total where id=oid;
 end if;
 perform naturecare_private.express_log(oid,'registered',jsonb_build_object('payer',source,'extra',delta,'total',(p_service->>'total')::numeric,'whatsapp',p_service->'whatsapp','method','seller'));
 return oid;
end $$;

create function naturecare_private.express_expire(oid uuid,why text) returns void language plpgsql security definer set search_path='' as $$
declare x naturecare_private.express_contract; o public.orders; next_phase text;
begin
 select * into o from public.orders where id=oid for update;
 select * into strict x from naturecare_private.express_contract where id=oid for update;
 if x.phase not in ('offered','accepted','moving') then return; end if;
 if x.approval not in ('unknown','dispute') and x.phase='offered' and why in ('decline','timeout') and naturecare_private.express_offer(oid,array_append(x.failed,o.captain_id)) then return; end if;
 next_phase:=case when x.phase='moving' then 'late' else 'review' end;
 update naturecare_private.express_contract set phase=next_phase, revision=revision+1,
  approval=case when (next_phase='review' or payer='customer') and approval='confirmed' then 'pending' else approval end,
  decision_at=case when (next_phase='review' or payer='customer') and approval='confirmed' then null else decision_at end where id=oid;
 update public.orders set total=total where id=oid;
 perform naturecare_private.express_log(oid,'price',jsonb_build_object('reason',why,'source',x.payer,'reversed',x.extra));
 perform public.notify('admin',null,'status','warn','مراجعة Express #'||o.order_no,
   case when next_phase='review' then 'تعذر الاستعجال. اعرض العادي بموافقة الزبون أو ألغِ الطلب.'
   else 'انتهت مهلة التسليم. راجع إثبات الوصول وأجرة الكابتن.' end,oid);
end $$;

-- This summary is safe for order lists. No contact details, tokens or dispute text.
create function naturecare_private.express_reply(e naturecare_private.express_contract,stage text)
 returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('approval',e.approval,'revision',e.revision,'required',e.required,
   'first_opened',e.first_opened,'last_opened',e.last_opened,'decision_at',e.decision_at,
   'review',e.phase='review','consent',e.whatsapp_consent,
   'can_share',e.approval='pending' and e.decision_at is null and stage in ('new','assigned') and e.departed is null
     and e.phase in ('offered','accepted','regular') and e.expires>now()
     and (e.phase='regular' or (e.start_by>now() and (e.phase<>'offered' or e.offered_until>now()))),
   'issue',case when e.approval='dispute' then case when e.dispute ? 'agreed'
     then case when jsonb_array_length(e.dispute->'issues')>0 then 'both' else 'price' end else 'items' end end)
$$;
revoke all on function naturecare_private.express_reply(naturecare_private.express_contract,text) from public,anon,authenticated;

create function public.express_replies(p_captain boolean default false) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=case when p_captain then public.my_captain_id() else public.current_business_auth_id() end;
begin
 if actor is null then raise exception 'يلزم حساب فعّال'; end if;
 return (select coalesce(jsonb_object_agg(e.id,naturecare_private.express_reply(e,o.status::text)),'{}')
   from naturecare_private.express_contract e join public.orders o on o.id=e.id
   where e.phase not in ('completed','cancelled','returned') and
     case when p_captain then o.captain_id=actor else e.seller=actor end);
end $$;

-- Only issue a link on demand. Preparing a draft is neither sending nor opening nor approving it.
create function public.express_order_link(p_order uuid,p_revision int,p_mode text,p_consent boolean default false)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders; x naturecare_private.express_contract; cap uuid:=public.my_captain_id();
 actor uuid:=public.current_business_auth_id(); ticket_id uuid; recipient text; message text;
 seller_link boolean:=p_mode in ('seller','seller_whatsapp');
begin
 if actor is null or p_mode is null or p_mode not in ('captain','seller','whatsapp','seller_whatsapp') then raise exception 'راجع حسابك'; end if;
 select * into o from public.orders where id=p_order and (case when seller_link then seller_auth_id=actor else captain_id=cap end) for update;
 if not found then raise exception 'الطلب غير متاح لهذا الحساب'; end if;
 select * into x from naturecare_private.express_contract where id=p_order and revision=p_revision for update;
 if not found or (seller_link and x.seller is distinct from actor) then raise exception 'تغيّر الطلب. حدّث الصفحة'; end if;
 if p_mode in ('whatsapp','seller_whatsapp') then
   if naturecare_private.express_reply(x,o.status::text)->>'can_share' is distinct from 'true'
      then raise exception 'انتهت مهلة التأكيد أو تغيّرت الحالة'; end if;
   if not x.whatsapp_consent and p_consent is not true then raise exception 'تحقّق من موافقة الزبون على واتساب'; end if;
   recipient:=regexp_replace(translate(o.customer_phone,'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[[:space:]()-]','','g');
   recipient:=regexp_replace(recipient,'^(0|00963|[+]963|963)(9[0-9]{8})$','963\2');
   if recipient is null or recipient !~ '^9639[0-9]{8}$' then raise exception 'راجِع رقم الزبون'; end if;
   -- A handover invalidates the former captain's manual link only.
   if seller_link and x.seller_token is null then
     update naturecare_private.express_contract set seller_token=gen_random_uuid() where id=o.id returning * into x;
     perform naturecare_private.express_log(o.id,'seller_whatsapp_draft',jsonb_build_object('revision',x.revision,'consent','seller'));
   elsif not seller_link and x.share_token is null then
     update naturecare_private.express_contract set share_token=gen_random_uuid() where id=o.id returning * into x;
     perform naturecare_private.express_log(o.id,'whatsapp_draft',jsonb_build_object('revision',x.revision,
       'consent',case when x.whatsapp_consent then 'seller' else 'captain' end));
   end if;
   message:=case when seller_link then 'مرحباً، تم إنشاء طلبك رقم '||o.order_no||' لدى NatureCare.'
       else 'مرحباً، معك كابتن توصيل NatureCare.'||chr(10)||'طلبك رقم '||o.order_no||'.' end||
     chr(10)||'إجمالي الفاتورة '||regexp_replace(to_char(o.total,'FM999,999,999,990.00'),'[.]00$','')||' ل.س شامل التوصيل.'||
     case when o.payment_status='paid' then ' تم الدفع مسبقاً. لا تدفع عند الاستلام.' else '' end||
     case when seller_link then chr(10)||'طلبك بانتظار تأكيدك عبر صفحتك الخاصة.' else '' end||
     chr(10)||'راجع صور المنتجات والكميات وأكّد الإجمالي، أو أخبرنا بأي اختلاف عبر الرابط الخاص بطلبك.'||
     chr(10)||'https://order.nature-care.net/#'||case when seller_link then x.seller_token else x.share_token end;
   return jsonb_build_object('phone',recipient,'message',message);
 end if;
 insert into naturecare_private.express_views as v(sale,viewer,actor,until_at)
 values(o.id,p_mode,actor,clock_timestamp()+interval '30 minutes')
 on conflict(sale,viewer) do update set
   actor=excluded.actor,
   ticket=case when v.actor=excluded.actor and v.until_at>now()+interval '2 minutes' then v.ticket else gen_random_uuid() end,
   until_at=case when v.actor=excluded.actor and v.until_at>now()+interval '2 minutes' then v.until_at else excluded.until_at end
 returning ticket into ticket_id;
 return jsonb_build_object('ticket',ticket_id);
end $$;

create function public.express_watch(p_ticket uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 select naturecare_private.express_reply(e,o.status::text)||jsonb_build_object('number',o.order_no,
    'amount',o.total,'paid',o.payment_status='paid','prepaid',o.payment_method='shamcash_prepaid',
    'products',e.products,'status',o.status,'phase',e.phase,'until_at',v.until_at,'readonly',true)
 into result from naturecare_private.express_views v join naturecare_private.express_contract e on e.id=v.sale
 join public.orders o on o.id=e.id
 where v.ticket=p_ticket and v.until_at>now() and
  ((v.viewer='seller' and e.seller=v.actor and o.seller_auth_id=v.actor) or
   (v.viewer='captain' and exists(select from public.captains c where c.id=o.captain_id and c.active and c.auth_user_id=v.actor)));
 if result is null then raise exception 'انتهت جلسة المتابعة. افتحها من تفاصيل الطلب'; end if;
 return result-'can_share'-'consent';
end $$;
revoke all on function public.express_watch(uuid),public.express_order_link(uuid,int,text,boolean),public.express_replies(boolean) from public,anon,authenticated;
grant execute on function public.express_watch(uuid) to anon,authenticated;
grant execute on function public.express_order_link(uuid,int,text,boolean),public.express_replies(boolean) to authenticated;

create function public.express_captain(p_action text default 'read',p_data jsonb default '{}')
 returns jsonb language plpgsql security definer set search_path='' as $$
declare cap uuid:=public.my_captain_id(); oid uuid:=(p_data->>'order')::uuid; x naturecare_private.express_contract;
 selected uuid[]; minutes int; areas jsonb; ts timestamptz;
begin
 if cap is null then raise exception 'يلزم حساب كابتن فعّال'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'close',p.closes) order by a.name),'[]') into areas
 from public.delivery_areas a join naturecare_private.express_policy p on p.area=a.id
 where a.active and p.enabled and a.fulfillment_mode='delivery' and cap<>all(p.blocked) and (a.captain_id=cap or cap=any(p.backups));
 if p_action='shift' then
  select coalesce(array_agg(distinct v::uuid),'{}') into selected from jsonb_array_elements_text(p_data->'areas') v;
  minutes:=(p_data->>'minutes')::int;
  if minutes is null or minutes not between 1 and 1440 or exists(select from unnest(selected) t
   where not exists(select from jsonb_array_elements(areas) a where a->>'id'=t::text)) then raise exception 'راجِع المناطق ومدة الجاهزية'; end if;
  insert into naturecare_private.express_shift values(cap,selected,least(now()+make_interval(mins=>minutes),
    (date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day') at time zone 'Asia/Damascus'))
   on conflict(captain) do update set areas=excluded.areas,until_at=excluded.until_at;
 elsif p_action<>'read' then
  perform 1 from public.orders where id=oid and captain_id=cap for update;
  if not found then raise exception 'تغير إسناد الطلب'; end if;
  select * into strict x from naturecare_private.express_contract where id=oid for update;
  ts:=clock_timestamp();
  if p_action='accept' and x.phase='offered' and ts<=x.offered_until and x.approval not in ('unknown','dispute') then
    update naturecare_private.express_contract set phase='accepted',accepted=ts where id=oid;
    perform naturecare_private.express_log(oid,'accepted');
  elsif p_action='decline' and x.phase='offered' then
    perform naturecare_private.express_log(oid,'declined');
    perform naturecare_private.express_expire(oid,'decline');
  elsif p_action='arrive' and x.approval not in ('dispute','unknown') and x.phase='moving' and x.arrived is null and ts<=x.due then
    update naturecare_private.express_contract set arrived=ts,evidence=jsonb_build_object('note',left(p_data->>'note',240),
       'lat',(p_data->>'lat')::numeric,'lng',(p_data->>'lng')::numeric) where id=oid;
    perform naturecare_private.express_log(oid,'arrival');
  elsif p_action='refresh' and x.phase='moving' and ts>x.due then
    perform naturecare_private.express_expire(oid,'late');
  else raise exception 'انتهت المهلة أو تغيّرت الحالة، حدّث الطلب'; end if;
 end if;
 return jsonb_build_object('areas',areas,'now',clock_timestamp(),'shift',(select to_jsonb(s) from naturecare_private.express_shift s where s.captain=cap and s.until_at>now()),
 'earned',(select coalesce(sum(extra),0) from naturecare_private.express_contract e join public.orders o on o.id=e.id
   where o.captain_id=cap and e.applied and e.phase='completed' and (o.delivered_at at time zone 'Asia/Damascus')::date=(now() at time zone 'Asia/Damascus')::date),
 'jobs',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'number',o.order_no,'area',a.name,'total',o.total,'prepaid',o.payment_method='shamcash_prepaid','paid',o.payment_status='paid','fee',o.delivery_fee,'base',e.base_fee,'factor',e.policy->'factor',
    'alert',e.policy->'alert_minutes','urgent',e.policy->'urgent_minutes','travel',e.policy->'travel',
    'phase',e.phase,'response',naturecare_private.express_reply(e,o.status::text),'approval',e.approval,'required',e.required,'reply',e.offered_until,'start',e.start_by,'due',e.due,'arrived',e.arrived,
    'pieces',(select sum(i.qty) from public.order_items i where i.order_id=e.id)) order by e.due),'[]')
    from naturecare_private.express_contract e join public.orders o on o.id=e.id join public.delivery_areas a on a.id=o.area_id
    where o.captain_id=cap and e.phase not in ('completed','cancelled','returned') and (e.id=oid or e.phase<>'regular' or e.required or e.approval in ('dispute','unknown'))));
end $$;

create function public.express_track(p_token uuid,p_action text default 'read',p_revision int default null,p_rating jsonb default null,p_review jsonb default null)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare x naturecare_private.express_contract; o public.orders; phone text; oid uuid; key text; snapshot record;
 shown numeric; agreed numeric; note text; issue jsonb; item jsonb; issues jsonb:='[]'; complaint jsonb;
begin
 select id into oid from naturecare_private.express_contract where (token=p_token or share_token=p_token or seller_token=p_token) and expires>now();
 if oid is null then raise exception 'الرابط غير صالح أو انتهت صلاحيته'; end if;
 if p_action='read' then
   select e as contract,b as sale into strict snapshot from naturecare_private.express_contract e join public.orders b on b.id=e.id
    where e.id=oid and (e.token=p_token or e.share_token=p_token or e.seller_token=p_token) and e.expires>now();
   x:=snapshot.contract; o:=snapshot.sale;
 else
   select * into strict o from public.orders where id=oid for update;
   select * into strict x from naturecare_private.express_contract where id=o.id and (token=p_token or share_token=p_token or seller_token=p_token) and expires>now() for update;
 end if;
 if p_action<>'read' and x.revision is distinct from p_revision then raise exception 'تغير الطلب، راجع المبلغ الجديد'; end if;
 if p_action='opened' then
   if x.last_opened is null or x.last_opened<now()-interval '10 seconds' then
     update naturecare_private.express_contract set first_opened=coalesce(first_opened,statement_timestamp()),last_opened=statement_timestamp() where id=o.id;
   end if;
   return '{}'::jsonb;
 end if;
 shown:=o.total;
 if p_action in ('confirmed','dispute') and (jsonb_typeof(p_review) is distinct from 'object'
   or pg_column_size(p_review)>16384 or p_review->'shown' is distinct from to_jsonb(shown)) then
   raise exception 'راجع المنتجات والمبلغ المعروض مجدداً'; end if;
 if p_action='rate' and x.phase='completed' and x.rating is null then
   foreach key in array array['captain','products','seller'] loop
    if coalesce(p_rating->>key,'') !~ '^[1-5]$' then raise exception 'اختر تقييماً من ١ إلى ٥'; end if;
   end loop;
   update naturecare_private.express_contract set rating=jsonb_build_array((p_rating->>'captain')::int,(p_rating->>'products')::int,(p_rating->>'seller')::int)
     where id=o.id returning * into x;
   perform naturecare_private.express_log(o.id,'rated');
 elsif p_action in ('confirmed','unknown','dispute') and x.approval='pending' and x.phase not in ('completed','cancelled','returned','review') then
   if p_action='confirmed' then
     if jsonb_array_length(x.products)=0 or p_review->'products_confirmed' is distinct from 'true'::jsonb
       or p_review->'amount_confirmed' is distinct from 'true'::jsonb then raise exception 'أكّد المنتجات والكميات والمبلغ معاً'; end if;
   elsif p_action='dispute' then
     if p_review ? 'agreed' then
       if jsonb_typeof(p_review->'agreed')<>'number' or (p_review->>'agreed') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
         then raise exception 'أدخل مبلغاً صحيحاً بالليرة السورية'; end if;
       agreed:=(p_review->>'agreed')::numeric;
       if agreed=shown then raise exception 'المبلغ يطابق المعروض'; end if;
     end if;
     note:=nullif(btrim(regexp_replace(p_review->>'note','[[:cntrl:]]+',' ','g')),'');
     if (p_review ? 'note' and jsonb_typeof(p_review->'note')<>'string') or char_length(note)>240 then raise exception 'راجع ملاحظة الاعتراض'; end if;
     if jsonb_typeof(coalesce(p_review->'issues','[]'))<>'array' then raise exception 'راجع المنتجات المعترض عليها'; end if;
     for issue in select value from jsonb_array_elements(p_review->'issues') loop
       select v into item from jsonb_array_elements(x.products) v where v->>'line'=issue->>'line';
       if item is null or coalesce(issue->>'reason','') not in ('wrong','unrequested','quantity')
         or exists(select from jsonb_array_elements(issues) v where v->>'line'=item->>'line') then
         raise exception 'راجع المنتجات المعترض عليها'; end if;
       issues:=issues||jsonb_build_array(jsonb_build_object('name',item->'name','line',item->'line','qty',item->'qty','reason',issue->>'reason'));
     end loop;
     if agreed is null and issues='[]' then raise exception 'حدّد المبلغ المتفق عليه أو المنتج المختلف'; end if;
     complaint:=jsonb_strip_nulls(jsonb_build_object('shown',shown,'agreed',agreed,'difference',shown-agreed,
       'issues',issues,'note',note,'revision',x.revision));
   end if;
   update naturecare_private.express_contract set approval=p_action,dispute=complaint,decision_at=clock_timestamp(),
     first_opened=coalesce(first_opened,statement_timestamp()),last_opened=coalesce(last_opened,statement_timestamp()) where id=o.id returning * into x;
   perform naturecare_private.express_log(o.id,p_action,coalesce(complaint,jsonb_build_object('amount',shown,'revision',x.revision)
     ||case when p_action='confirmed' then jsonb_build_object('products_confirmed',true,'amount_confirmed',true,'products',x.products) else '{}'::jsonb end));
   if p_action='confirmed' then
     if o.captain_id is not null then
       perform public.notify('captain',o.captain_id,'status','info','تأكيد الطلب #'||o.order_no,
         'أكّد الزبون المنتجات والكميات والمبلغ الإجمالي.',o.id);
     end if;
   else
     update naturecare_private.express_outbox set state='skipped' where sale=o.id and state='queued';
     perform public.notify('admin',null,'status','warn','اعتراض زبون #'||o.order_no,
       case when agreed is not null then 'بحسب الزبون اتفق على '||public.fmt_money(agreed)||' والمعروض '||public.fmt_money(shown)
         when p_action='dispute' then 'راجع اعتراض الزبون على المنتجات قبل التنفيذ' else 'راجع رقم المستلم وأوقف التنفيذ' end,o.id);
     if o.captain_id is not null then perform public.notify('captain',o.captain_id,'status','warn','توقف عن تحصيل الطلب #'||o.order_no,'اعتراض قيد المراجعة. لا تنطلق ولا تحصّل أي مبلغ.',o.id); end if;
   end if;
 elsif p_action<>'read' then raise exception 'تغيّرت حالة الطلب، حدّث الصفحة'; end if;
 if x.policy->>'contact' in ('both','captain') and o.status='in_delivery' and x.approval not in ('unknown','dispute') then
  select c.phone into phone from public.captains c where c.id=o.captain_id;
 end if;
 return jsonb_build_object('number',o.order_no,'amount',shown,'prepaid',o.payment_method='shamcash_prepaid','paid',o.payment_status='paid','products',x.products,'dispute',x.dispute-'note',
  'status',o.status,'phase',x.phase,'due',case when x.applied then x.due end,'hours',case when (x.policy->>'rural')::boolean then 72 else 48 end,
  'revision',x.revision,'approval',x.approval,'rated',x.rating is not null,'captain',phone,
  'support',case when x.policy->>'contact' in ('both','support') then x.policy->>'support' end);
end $$;

create function public.express_admin(p_action text default 'read',p_data jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare a uuid:=(p_data->>'area')::uuid; oid uuid:=(p_data->>'order')::uuid; cfg naturecare_private.express_policy;
 contract naturecare_private.express_contract; fallback boolean; sale_row public.orders;
begin
 if naturecare_private.console_full_admin() is not true then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if p_action in ('pause','resume') then
   if p_action='pause' then insert into naturecare_private.express_pause values(true) on conflict do nothing;
   else delete from naturecare_private.express_pause; end if;
   insert into naturecare_private.express_events(event) values(p_action);
 elsif p_action='save' then
   perform 1 from public.delivery_areas where id=a and fulfillment_mode='delivery' and active for share;
   if not found then raise exception 'اختر منطقة توصيل فعالة'; end if;
   insert into naturecare_private.express_policy(area) values(a) on conflict do nothing;
   select * into cfg from naturecare_private.express_policy where area=a for update;
   if p_data ? 'updated' and cfg.updated is distinct from (p_data->>'updated')::timestamptz then raise exception 'تغيرت الإعدادات. أعد فتحها'; end if;
   cfg:=jsonb_populate_record(cfg,p_data);
   if cfg.messages and not exists(select from naturecare_private.express_transport where ready) then
    raise exception 'اختبر قناة الإرسال وفعّلها على الخادم أولاً'; end if;
   if exists(select from unnest(cfg.backups) b where not exists(select from public.captains where id=b and active and warehouse_id is not null))
    then raise exception 'اختر بديلاً مرتبطاً بمستودع'; end if;
   update naturecare_private.express_policy set weekdays=cfg.weekdays,travel=cfg.travel,
    alert_minutes=cfg.alert_minutes,urgent_minutes=cfg.urgent_minutes,enabled=cfg.enabled,rural=cfg.rural,starts=cfg.starts,closes=cfg.closes,reply=cfg.reply,
    depart=cfg.depart,duration=cfg.duration,capacity=cfg.capacity,factor=cfg.factor,backups=cfg.backups,blocked=cfg.blocked,
    messages=cfg.messages,contact=cfg.contact,support=nullif(cfg.support,''),require_regular=cfg.require_regular,require_fast=cfg.require_fast,
    reminder=cfg.reminder,customer_wait=cfg.customer_wait,events=cfg.events,updated=clock_timestamp() where area=a;
   insert into naturecare_private.express_events(event,detail) values('settings',to_jsonb(cfg));
 elsif p_action='history' then
   return jsonb_build_object('events',(select jsonb_agg(to_jsonb(e) order by id desc) from naturecare_private.express_events e where sale=oid),
    'messages',(select jsonb_agg(to_jsonb(m) order by created desc) from naturecare_private.express_outbox m where sale=oid),
    'evidence',(select evidence from naturecare_private.express_contract where id=oid));
 elsif p_action in ('ordinary','reconfirm','phone') then
   select * into strict sale_row from public.orders where id=oid and (status in ('new','assigned') or (p_action in ('phone','reconfirm') and status in ('in_delivery','no_answer','closed','other'))) for update;
   select * into strict contract from naturecare_private.express_contract where id=oid for update;
   if p_action='phone' then
     if contract.approval<>'pending' or not contract.required or (contract.policy->>'messages')::boolean or
        contract.phase<>'regular' or jsonb_array_length(contract.products)=0 or p_data->'products_confirmed' is distinct from 'true'::jsonb
        or p_data->'amount_confirmed' is distinct from 'true'::jsonb or (p_data->>'revision')::int is distinct from contract.revision or
        (p_data->>'amount')::numeric is distinct from sale_row.total then raise exception 'يلزم تأكيد المنتجات والمبلغ الحالي'; end if;
     update naturecare_private.express_contract set required=false,decision_at=clock_timestamp() where id=oid;
     perform naturecare_private.express_log(oid,'phone',jsonb_build_object('amount',sale_row.total,'revision',contract.revision,'products',contract.products,'products_confirmed',true,'amount_confirmed',true));
   else
   fallback:=p_action='ordinary' and contract.phase='review';
   if not fallback and not (p_action='reconfirm' and contract.phase<>'review' and contract.approval='dispute') or contract.approval='unknown' then raise exception 'راجع الحالة ورقم الزبون'; end if;
   update naturecare_private.express_contract set phase=case when fallback then 'regular' else phase end,
    payer=case when fallback then 'regular' else payer end, due=case when fallback then null else due end,
    approval='pending',dispute=null,required=true,decision_at=null,escalated=false,revision=revision+1,token=gen_random_uuid(),expires=now()+interval '7 days'
    where id=oid;
   perform naturecare_private.express_log(oid,'price',jsonb_build_object('action',p_action,'amount',sale_row.total));
   end if;
 elsif p_action<>'read' then raise exception 'طلب غير صالح'; end if;
 return jsonb_build_object('paused',exists(select from naturecare_private.express_pause),'policies',(select coalesce(jsonb_object_agg(area,to_jsonb(p)),'{}') from naturecare_private.express_policy p),
  'transport',exists(select from naturecare_private.express_transport where ready),
  'orders',(select coalesce(jsonb_agg(to_jsonb(v) order by v.created desc),'[]') from
    (select o.order_no,o.area_id,c.name captain,o.total,x.id,x.phase,x.payer,x.approval,x.required,x.escalated,x.policy->'messages' as messaging,x.base_profit,x.extra,x.applied,x.created,x.accepted,x.departed,x.arrived,x.due,x.offered_until,x.start_by,
      x.dispute,x.decision_at,x.revision,x.rating,o.delivered_at,(select m.state from naturecare_private.express_outbox m where m.sale=x.id order by m.created desc limit 1) message
     from naturecare_private.express_contract x join public.orders o on o.id=x.id left join public.captains c on c.id=o.captain_id
     where (a is null or o.area_id=a) order by x.created desc limit 250) v));
end $$;

create function public.express_my_order(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'number',o.order_no,'response',naturecare_private.express_reply(x,o.status::text),'total',o.total,'fee',o.delivery_fee,'phase',x.phase,'due',x.due,'approval',x.approval,'dispute',x.dispute,'payer',x.payer,'extra',x.extra,'applied',x.applied,
    'profit',case when x.phase in ('completed','returned') then
      (select coalesce(sum(e.amount),0) from naturecare_private.ledger_entries e where e.order_id=x.id and e.user_id=x.seller
       and e.role in ('marketer','supervisor_sale') and e.kind in ('order_profit','order_return'))
      else x.base_profit-case when x.applied and x.payer='profit' then x.extra else 0 end end)
 from naturecare_private.express_contract x join public.orders o on o.id=x.id
 where x.id=p_order and x.seller=public.current_business_auth_id()
$$;

-- Service-role-only heartbeat and queue. A lost provider response is never retried blindly.
create table naturecare_private.express_transport(ready boolean primary key check(ready));
revoke all on naturecare_private.express_transport from public,anon,authenticated;
create function public.express_worker(p_action text,p_data jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare x naturecare_private.express_contract; job naturecare_private.express_outbox; o public.orders; ts timestamptz:=clock_timestamp();
begin
 if p_action='tick' then
  for x in select e.* from naturecare_private.express_contract e join public.orders b on b.id=e.id
    where (phase='offered' and offered_until<ts) or (phase='accepted' and start_by<ts) or (phase='moving' and due<ts)
    order by e.created limit 50 for update of b,e skip locked loop
   perform naturecare_private.express_expire(x.id,case when x.phase='offered' then 'timeout' else 'late' end);
  end loop;
  for x in select * from naturecare_private.express_contract e where not e.escalated and e.approval='pending'
    and (e.policy->>'messages')::boolean and e.phase in ('regular','offered','accepted') and e.departed is null
    and ts>e.created+make_interval(mins=>(e.policy->>'customer_wait')::int) order by created limit 50 for update skip locked loop
   update naturecare_private.express_contract set escalated=true where id=x.id;
   perform naturecare_private.express_log(x.id,'no_response');
   perform public.notify('admin',null,'status','warn','متابعة تأكيد المنتجات والمبلغ','انتهت مهلة رد الزبون. راجع الطلب قبل التحصيل.',x.id);
  end loop;
  insert into naturecare_private.express_outbox(sale,revision,event)
   select id,revision,'reminder' from naturecare_private.express_contract e where approval='pending' and departed is null and not escalated and phase in ('regular','offered','accepted')
    and (policy->>'messages')::boolean and policy->'events' ? 'reminder'
    and ts between created+make_interval(mins=>(policy->>'reminder')::int) and created+make_interval(mins=>(policy->>'customer_wait')::int)
    on conflict do nothing;
  update naturecare_private.express_outbox set state='uncertain' where state='sending' and attempted<ts-interval '5 minutes';
  return '{}';
 elsif p_action='finish' then
  if p_data->>'state' not in ('accepted','failed','uncertain','delivered') then raise exception 'Invalid delivery result'; end if;
  update naturecare_private.express_outbox set state=p_data->>'state',receipt=left(p_data->>'receipt',120),channel=p_data->>'channel'
    where id=(p_data->>'id')::uuid and state in ('sending','uncertain','accepted') and state<>p_data->>'state' returning * into job;
  if found and job.state in ('failed','uncertain') then
    perform public.notify('admin',null,'status','warn','متابعة رسالة طلب','تعذر تأكيد الإرسال. راجع النتيجة لدى المزوّد.',job.sale);
  end if;
  return '{}';
 elsif p_action='next' and exists(select from naturecare_private.express_transport where ready) then
  for job in select * from naturecare_private.express_outbox where state='queued' order by created limit 20 for update skip locked loop
   select * into x from naturecare_private.express_contract where id=job.sale;
   select * into o from public.orders where id=job.sale;
   if job.revision<>x.revision or x.expires<=now() or x.approval in ('unknown','dispute')
     or (job.event in ('registered','accepted','reminder') and (x.departed is not null or x.phase='review'))
     or (job.event='reminder' and (x.approval<>'pending' or x.escalated))
     or (job.event='rating' and x.phase<>'completed')
     or (job.event='departed' and o.status<>'in_delivery')
     or (o.status in ('cancelled','delivered','returned') and job.event not in ('cancelled','rating')) then
    update naturecare_private.express_outbox set state='skipped' where id=job.id;
    continue;
   end if;
   update naturecare_private.express_outbox set state='sending',attempted=ts where id=job.id;
   return jsonb_build_object('id',job.id,'event',job.event,'number',o.order_no,'phone',o.customer_phone,'token',x.token,
     'whatsapp',x.whatsapp_consent,'amount',o.total,'prepaid',o.payment_method='shamcash_prepaid','paid',o.payment_status='paid','phase',x.phase,'due',x.due,'hours',case when (x.policy->>'rural')::boolean then 72 else 48 end);
  end loop;
 end if;
 return null;
end $$;

revoke all on function naturecare_private.express_offer(uuid,uuid[]),naturecare_private.express_available(uuid),naturecare_private.express_log(uuid,text,jsonb),
 naturecare_private.express_transition(),naturecare_private.express_expire(uuid,text),
 public.express_worker(text,jsonb),public.express_track(uuid,text,int,jsonb,jsonb),public.express_admin(text,jsonb),public.express_my_order(uuid),
 public.express_areas(),public.express_captain(text,jsonb),public.express_submit(uuid,text,uuid,uuid,jsonb,jsonb,jsonb,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.express_worker(text,jsonb) to service_role;
grant execute on function public.express_track(uuid,text,int,jsonb,jsonb) to anon,authenticated;
grant execute on function public.express_areas(),public.express_captain(text,jsonb),public.express_admin(text,jsonb),public.express_my_order(uuid),
 public.express_submit(uuid,text,uuid,uuid,jsonb,jsonb,jsonb,boolean,jsonb) to authenticated;
