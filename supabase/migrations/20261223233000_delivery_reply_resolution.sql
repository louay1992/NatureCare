-- Customer page feedback is optional, including legacy required=true contracts.
-- No data rewrite or synthetic customer confirmation. The event log keeps the
-- original complaint. A staff resolution is an independent, attributed action.
alter table naturecare_private.express_contract
 drop constraint express_contract_approval_check,
 add constraint express_contract_approval_check check (approval in ('pending','confirmed','dispute','unknown','resolved')) not valid;
alter table naturecare_private.express_contract validate constraint express_contract_approval_check;

create or replace function naturecare_private.express_reset_view() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.revision is distinct from old.revision then
   -- Changing the quote, products or link never silently closes a complaint.
   if old.approval in ('dispute','unknown') and new.approval='pending' then
     new.approval:=old.approval; new.dispute:=old.dispute; new.decision_at:=old.decision_at;
   end if;
   new.waiting_since:=clock_timestamp(); new.assistance:=null; new.contacted:=null; new.contact_by:=null;
   new.ready_seen:=null; new.readiness:=null; new.ready_at:=null; new.destination:=null; new.eta:=null; new.eta_sent:=null;
   new.at_door:=null; new.pin:=null; new.pin_tries:=0; new.pin_verified:=null;
   if new.ever_fast and not old.ever_fast then
     new.readiness:=old.readiness; new.ready_at:=old.ready_at; new.destination:=old.destination;
     new.first_opened:=coalesce(old.first_opened,now()); new.last_opened:=now();
   else new.first_opened:=null; new.last_opened:=null; new.share_token:=null; new.seller_token:=null; end if;
   delete from naturecare_private.express_views where sale=old.id;
 end if;
 return new;
end $$;

create or replace function naturecare_private.express_transition() returns trigger language plpgsql security definer set search_path='' as $$
declare x naturecare_private.express_contract; changing boolean; amount numeric; ts timestamptz:=clock_timestamp();
begin
 select * into x from naturecare_private.express_contract where id=old.id for update;
 if not found then return new; end if;
 changing:=row(new.total,new.customer_phone,new.customer_address,new.area_id,new.delivery_mode,new.door_address,new.payment_method,new.items_total,new.membership_id)
  is distinct from row(old.total,old.customer_phone,old.customer_address,old.area_id,old.delivery_mode,old.door_address,old.payment_method,old.items_total,old.membership_id);
 if x.covered and changing and old.status not in ('delivered','returned') and row(new.items_total,new.total) is distinct from row(old.items_total,old.total)
   then raise exception 'سعر الاعتراض مثبّت. ألغِ الطلب قبل إعادة التسعير'; end if;
 if x.cover>0 and not x.covered then
   new.items_total:=old.items_total-x.cover; new.total:=old.total-x.cover;
   new.price_adjust:=coalesce(old.price_adjust,0)-x.cover;
   new.content_revision:=old.content_revision+1;
   update naturecare_private.express_contract set covered=true where id=x.id;
 end if;
 if x.payer<>'regular' and ((changing and old.status not in ('delivered','returned')) or (new.captain_id is distinct from old.captain_id and
  (x.phase<>'regular' or coalesce(current_setting('naturecare.order_override',true),'')<>'reassign:'||old.id))) then
  raise exception 'أوقف الاستعجال قبل تعديل الطلب'; end if;
 if (x.covered or x.payer<>'regular') and old.status='cancelled' and new.status<>old.status then raise exception 'يلزم طلب جديد للتوصيل السريع'; end if;
 if new.captain_id is distinct from old.captain_id then
   update naturecare_private.express_contract set share_token=null,ready_seen=null,at_door=null,pin=null,pin_verified=null,pin_tries=0,eta=null,eta_sent=null where id=old.id;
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
   if old.status in ('in_delivery','no_answer','closed','other','assigned') then
     new.content_revision:=greatest(new.content_revision,old.content_revision+1);
   end if;
   new.delivery_fee:=old.delivery_fee+amount;
   if x.payer='customer' then new.total:=old.total+amount;
   else new.delivery_discount:=old.delivery_discount+amount; end if;
   update naturecare_private.express_contract set applied=not applied where id=x.id;
 end if;
 if new.status=old.status then return new; end if;
 if new.status='delivered' and (x.policy->>'pin_required')::boolean and (x.pin_verified is null or x.pin_verified<ts-interval '30 minutes'
   or new.captain_id is distinct from old.captain_id) then raise exception 'تحقّق من رمز الاستلام أولاً'; end if;
 if new.status in ('cancelled','delivered','returned') then
   update naturecare_private.express_contract set destination=null,pin=null,eta=null where id=x.id;
 end if;
 if new.status in ('in_delivery','delivered') then
   if changing then raise exception 'تغيّرت تفاصيل الطلب. راجع المبلغ الجديد'; end if;
   if x.approval='unknown' then raise exception 'المستلم ينكر الطلب. راجع الإدارة'; end if;
   if x.approval='dispute' then raise exception 'تواصل مع الزبون وسجّل حل الاعتراض أولاً'; end if;
 end if;
 if new.status='in_delivery' and x.departed is null then
  if x.payer<>'regular' and (x.phase<>'accepted' or ts>x.start_by) then raise exception 'لم يُقبل طلب Express أو انتهت مهلة الانطلاق'; end if;
  update naturecare_private.express_contract set departed=ts,
    due=case when payer<>'regular' and policy->>'travel' is not null then least(due,ts+make_interval(mins=>(policy->>'travel')::int)) else due end,
    phase=case when payer='regular' then phase else 'moving' end where id=x.id;
  perform naturecare_private.express_log(x.id,'departed');
 elsif new.status='delivered' then
  if x.payer<>'regular' and (x.phase not in ('moving','late') or (ts>x.due and x.applied)) then
   raise exception 'راجع مبلغ التحصيل بعد انتهاء المهلة قبل تأكيد التسليم'; end if;
  update naturecare_private.express_contract set phase='completed',expires=greatest(expires,ts+interval '7 days') where id=x.id;
  perform naturecare_private.express_log(x.id,'rating',jsonb_build_object('total',new.total,'earned',x.applied));
 elsif new.status in ('cancelled','returned') then
  update naturecare_private.express_contract set phase=new.status where id=x.id;
  perform naturecare_private.express_log(x.id,new.status);
 end if;
 return new;
end $$;

create or replace function naturecare_private.express_log(oid uuid, kind text, info jsonb default '{}')
 returns void language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.express_events(sale,event,detail) values(oid,kind,info);
 if kind in ('confirmed','unknown','dispute','accepted','price','no_response','arrival') then
   perform naturecare_private.seller_order_update(oid,case kind
    when 'confirmed' then 'أكّد الزبون المنتجات والكميات والمبلغ'
    when 'unknown' then 'أفاد المستلم بأن الطلب لا يخصّه. راجعي الرقم مع الإدارة'
    when 'dispute' then case when info->>'agreed' is not null and jsonb_array_length(info->'issues')>0 then
      'اعترض الزبون على المنتجات والمبلغ. راجعي التفاصيل قبل التنفيذ'
      when info->>'agreed' is not null then
      'اعترض الزبون. المبلغ المتفق عليه بحسب الزبون '||public.fmt_money((info->>'agreed')::numeric)||'، والمبلغ المعروض '||public.fmt_money((info->>'shown')::numeric)
      else 'اعترض الزبون على المنتجات. راجعي التفاصيل قبل التنفيذ' end
    when 'accepted' then 'قبل الكابتن الطلب السريع'
    when 'price' then 'تغيّرت تفاصيل الطلب. راجعي المبلغ والموعد'
    when 'arrival' then 'وصل الكابتن ولم يتلقّ جواباً. يرجى متابعة الزبون'
    else 'لم يصل ردّ من صفحة الزبون. التأكيد اختياري' end);
 end if;
 insert into naturecare_private.express_outbox(sale,revision,event)
  select id,revision,kind from naturecare_private.express_contract where id=oid
    and (policy->>'messages')::boolean and (kind in ('registered','departed','price','cancelled') or kind='door' or policy->'events' ? kind)
    and kind in ('registered','departed','price','cancelled','accepted','reminder','rating','followup','nearby','door')
    and approval<>'unknown' on conflict do nothing;
end $$;

create or replace function naturecare_private.express_reply(e naturecare_private.express_contract,stage text)
 returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('stage',stage,'approval',e.approval,'revision',e.revision,'required',false, 'can_settle',e.approval='dispute' and e.phase in ('regular','offered','accepted','moving','late') and stage in ('new','assigned','in_delivery','no_answer','closed','other'),
   'first_opened',e.first_opened,'last_opened',e.last_opened,'decision_at',case when e.approval<>'resolved' then e.decision_at end,
   'resolved_at',case when e.approval='resolved' then e.decision_at end,
   'can_correct',e.approval='dispute' and e.phase='regular' and e.payer='regular' and not e.covered and e.cover=0,
   'readiness',e.readiness,'ready_seen',e.ready_seen,'ready_at',e.ready_at,'eta',e.eta,'door',e.at_door,
   'pin_required',(e.policy->>'pin_required')::boolean,'verified',e.pin_verified is not null,'assistance',e.assistance,
   'risk',e.phase in ('offered','accepted','moving') and (case e.phase when 'offered' then e.offered_until when 'accepted' then e.start_by else e.due end)
     <= now()+make_interval(mins=>(e.policy->>'alert_minutes')::int),
   'contact_by',e.contact_by,'cool_until',e.contacted+make_interval(mins=>(e.policy->>'cooldown')::int),
   'timeline',(select jsonb_agg(jsonb_build_object('event',h.event,'at',h.at_time) || case when h.event='resolved' then jsonb_build_object('role',h.detail->>'role','reason',h.detail->>'reason') else '{}'::jsonb end order by h.id desc) from
     (select id,event,at_time,detail from naturecare_private.express_events where sale=e.id order by id desc limit 12) h),
   'review',e.phase='review','consent',e.whatsapp_consent,
   'can_share',e.approval='pending' and e.decision_at is null and stage in ('new','assigned') and e.departed is null
     and e.phase in ('offered','accepted','regular') and e.expires>now()
     and (e.phase='regular' or (e.start_by>now() and (e.phase<>'offered' or e.offered_until>now()))),
   'issue',case when e.approval='dispute' then case when e.dispute ? 'agreed'
     then case when jsonb_array_length(e.dispute->'issues')>0 then 'both' else 'price' end else 'items' end end)
$$;

create or replace function public.express_captain(p_action text default 'read',p_data jsonb default '{}')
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
    'stage',o.status,'destination',case when e.id=oid then e.destination end,'phase',e.phase,'response',naturecare_private.express_reply(e,o.status::text),'approval',e.approval,'required',false,'reply',e.offered_until,'start',e.start_by,'due',e.due,'arrived',e.arrived,
    'pieces',(select sum(i.qty) from public.order_items i where i.order_id=e.id)) order by e.due,case when e.readiness in ('now','waiting') or e.ready_at<=now() then 0 else 1 end,e.created),'[]')
    from naturecare_private.express_contract e join public.orders o on o.id=e.id join public.delivery_areas a on a.id=o.area_id
    where o.captain_id=cap and (p_action<>'read' or oid is null or e.id=oid) and e.phase not in ('completed','cancelled','returned')));
end $$;

create or replace function public.express_track(p_token uuid,p_action text default 'read',p_revision int default null,p_rating jsonb default null,p_review jsonb default null)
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
   if x.first_opened is null then perform naturecare_private.express_log(o.id,'opened'); end if;
   if x.last_opened is null or x.last_opened<now()-interval '10 seconds' then
     update naturecare_private.express_contract set first_opened=coalesce(first_opened,statement_timestamp()),last_opened=statement_timestamp() where id=o.id;
   end if;
   return '{}'::jsonb;
 end if;
 if p_action='receipt' and (x.policy->>'pin_required')::boolean and p_token<>x.token then
   raise exception 'أكّد الفاتورة من رسالة الشركة الخاصة'; end if;
 if p_action in ('receipt','upgrade','readiness','location') then
   perform naturecare_private.delivery_response(x,o,p_action,p_review);
   return public.express_track(case when p_action='upgrade' then x.token else p_token end);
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
 elsif p_action in ('confirmed','unknown','dispute') and (x.approval='pending' or
    (p_action='confirmed' and x.approval='dispute' and (x.dispute->>'revision')::int<x.revision))
    and x.phase not in ('completed','cancelled','returned','review') then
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
   -- A passive confirmation is visible in the order, never a captain task.
   if p_action<>'confirmed' then
     update naturecare_private.express_outbox set state='skipped' where sale=o.id and state='queued';
     perform public.notify('admin',null,'status','warn','اعتراض زبون #'||o.order_no,
       case when agreed is not null then 'بحسب الزبون اتفق على '||public.fmt_money(agreed)||' والمعروض '||public.fmt_money(shown)
         when p_action='dispute' then 'راجع اعتراض الزبون على المنتجات قبل التنفيذ' else 'راجع رقم المستلم وأوقف التنفيذ' end,o.id);
     if o.captain_id is not null then perform public.notify('captain',o.captain_id,'status','warn','توقف عن تحصيل الطلب #'||o.order_no,case
       when p_action='unknown' then 'المستلم ينكر الطلب. راجع الإدارة ولا تحصّل أي مبلغ.'
       when agreed is not null and issues<>'[]' then 'اعتراض على المنتجات والمبلغ. تواصل مع الزبون وسجّل حل الاعتراض قبل المتابعة.'
       when agreed is not null then 'اعتراض على المبلغ. تواصل مع الزبون وسجّل حل الاعتراض قبل المتابعة.'
       else 'اعتراض على المنتجات أو الكميات. تواصل مع الزبون وسجّل حل الاعتراض قبل المتابعة.' end,o.id); end if;
   end if;
 elsif p_action<>'read' then raise exception 'تغيّرت حالة الطلب، حدّث الصفحة'; end if;
 if x.policy->>'contact' in ('both','captain') and o.status='in_delivery' and x.approval not in ('unknown','dispute') then
  select c.phone into phone from public.captains c where c.id=o.captain_id;
 end if;
 return jsonb_build_object('ready',x.readiness,'ready_seen',x.ready_seen,'ready_at',x.ready_at,'eta',x.eta,'located',x.destination is not null,
  'pin',case when p_token=x.token and x.at_door>now()-interval '30 minutes' and x.pin_tries<5 then x.pin end,
  'needs_code',(x.policy->>'pin_required')::boolean and x.pin_verified is null,'door',x.at_door,'receipt',x.receipt,'company_link_only',(x.policy->>'pin_required')::boolean and p_token<>x.token,
  'upgrade',naturecare_private.upgrade_quote(x,o),'number',o.order_no,'amount',shown,'prepaid',o.payment_method='shamcash_prepaid','paid',o.payment_status='paid','products',x.products,'dispute',case when (x.dispute->>'revision')::int=x.revision then x.dispute-'note' end,
  'can_reconfirm',x.approval='dispute' and (x.dispute->>'revision')::int<x.revision,
  'status',o.status,'phase',x.phase,'due',case when x.applied then x.due end,'hours',case when (x.policy->>'rural')::boolean then 72 else 48 end,
  'revision',x.revision,'approval',x.approval,'rated',x.rating is not null,'captain',phone,
  'support',case when x.policy->>'contact' in ('both','support') then x.policy->>'support' end);
end $$;

create or replace function public.express_staff(p_order uuid,p_revision int,p_action text,p_data jsonb default '{}')
 returns jsonb language plpgsql security definer set search_path='' as $$
declare resolved_by text; result_text text; o public.orders; x naturecare_private.express_contract; actor uuid:=public.current_business_auth_id();
 cap uuid:=public.my_captain_id(); mins int; diff numeric; margin numeric; tid uuid; sup uuid; ts timestamptz:=clock_timestamp();
begin
 if p_action in ('settle','correct_items','request_discount') then
   -- Lock in the same order as edits, customer responses and delivery.
   select * into strict o from public.orders where id=p_order and (
     captain_id=cap or seller_auth_id=actor or naturecare_private.console_full_admin() is true or
     (seller_role='marketer' and exists(select from public.sales_teams t
       where t.id=orders.origin_team_id and t.active and t.supervisor_auth_id=actor))
   ) for update;
   select * into strict x from naturecare_private.express_contract where id=o.id for update;
   resolved_by:=case
     when o.captain_id=cap then 'captain'
     when o.seller_auth_id=actor and x.seller=actor then 'seller'
     when naturecare_private.console_full_admin() is true then 'admin'
     when o.seller_role='marketer' and o.origin_team_id is not null
       and (naturecare_private.my_team(o.origin_team_id)).supervisor_auth_id=actor then 'supervisor' end;
   if resolved_by is null or auth.uid() is null or x.approval<>'dispute'
     or x.phase not in ('regular','offered','accepted','moving','late')
     or o.status not in ('new','assigned','in_delivery','no_answer','closed','other')
     or x.revision is distinct from p_revision or p_data->'total' is distinct from to_jsonb(o.total)
     then raise exception 'تغيّرت حالة الطلب أو المبلغ. حدّث الطلب وراجع الاعتراض'; end if;
   if exists(select from public.price_requests where order_id=o.id and status='pending')
     or exists(select from naturecare_private.order_edit_requests where order_id=o.id and status='pending')
     then raise exception 'يوجد تعديل بانتظار الموافقة. راجع الطلب بعد البتّ فيه'; end if;
   -- Delegate corrections to the existing RPCs with the same signed-in
   -- identity. They never close the dispute, including on immediate success.
   if p_action<>'settle' then
     if resolved_by<>'captain' or x.phase<>'regular' or x.payer<>'regular'
       or x.covered or x.cover<>0 or o.payment_status='paid' or o.order_source not in ('marketer_app','operations')
       then raise exception 'التعديل غير متاح على هذا الطلب'; end if;
     if p_action='correct_items' then
       if jsonb_typeof(p_data->'items') is distinct from 'array' or pg_column_size(p_data)>32768
        then raise exception 'راجع المنتجات والكميات'; end if;
       return public.captain_edit_order(o.id,p_data->'items','تصحيح منتجات بعد التواصل مع الزبون',false);
     end if;
     if not (x.dispute ? 'agreed') or jsonb_typeof(p_data->'amount') is distinct from 'number'
       or (p_data->>'amount') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
       or (p_data->>'amount')::numeric>=o.total or length(btrim(coalesce(p_data->>'note',''))) not between 1 and 500
       then raise exception 'راجع الإجمالي المخفّض وسبب طلب التعديل'; end if;
     return jsonb_build_object('request',public.request_price_change(o.id,(p_data->>'amount')::numeric,p_data->>'note'));
   end if;
   if p_data->'contacted' is distinct from 'true'::jsonb or
      coalesce(p_data->>'reason','') not in ('clarified','price','items','both','mistake','other')
     then raise exception 'أكّد التواصل مع الزبون وحدّد سبب الحل'; end if;
   -- No write to the order, inventory, PIN, amount, profit or payment state.
   update naturecare_private.express_contract set approval='resolved',dispute=null,
     decision_at=clock_timestamp(),assistance=null,escalated=false where id=o.id;
   perform naturecare_private.express_log(o.id,'resolved',jsonb_build_object(
     'role',resolved_by,'reason',p_data->>'reason','contacted',true,'revision',x.revision,
     'dispute_revision',x.dispute->'revision','amount',o.total));
   result_text:='تم حل الاعتراض بعد التواصل مع الزبون من قبل '||case resolved_by
     when 'captain' then 'الكابتن' when 'seller' then 'البائعة' when 'supervisor' then 'المشرفة' else 'الإدارة' end;
   perform naturecare_private.seller_order_update(o.id,result_text);
   if o.captain_id is not null then
     perform public.notify('captain',o.captain_id,'status','info','تم حل الاعتراض #'||o.order_no,result_text,o.id);
   end if;
   return jsonb_build_object('ok',true);
 end if;
 select * into strict o from public.orders where id=p_order and (captain_id=cap or seller_auth_id=actor) for update;
 select * into strict x from naturecare_private.express_contract where id=p_order for update;
 if x.revision is distinct from p_revision or x.phase in ('completed','cancelled','returned') then raise exception 'تغيّرت حالة الطلب'; end if;
 if p_action='ack' and o.captain_id=cap and x.approval='confirmed' and x.ready_seen is null
   and x.readiness in ('call','schedule','hour') and p_data->>'choice'=x.readiness
   and (p_data->>'at')::timestamptz is not distinct from x.ready_at then
   update naturecare_private.express_contract set ready_seen=ts where id=p_order;
   perform naturecare_private.express_log(o.id,'ack',jsonb_build_object('choice',x.readiness,'at',x.ready_at));
 elsif p_action in ('eta','door','verify') and o.captain_id=cap and o.status='in_delivery'
   and x.approval not in ('dispute','unknown') then
   if p_action='eta' then
     mins:=(p_data->>'minutes')::int;
     if mins is null or mins not in (5,10,15,30) or x.at_door is not null
      or x.eta_sent>ts-interval '2 minutes' then raise exception 'راجع وقت الوصول أو انتظر دقيقتين'; end if;
     update naturecare_private.express_contract set eta=ts+make_interval(mins=>mins),eta_sent=ts where id=p_order;
     perform naturecare_private.express_log(p_order,'nearby',jsonb_build_object('minutes',mins));
   elsif p_action='door' and (x.policy->>'pin_required')::boolean and x.at_door is null then
     update naturecare_private.express_contract set at_door=ts,expires=greatest(expires,ts+interval '1 day'),
      pin=lpad((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int%10000)::text,4,'0') where id=p_order;
     perform naturecare_private.express_log(p_order,'door');
   elsif p_action='verify' and x.pin is not null and x.pin_verified is null and x.pin_tries<5 and x.at_door>ts-interval '30 minutes' then
     if p_data->>'pin' is distinct from x.pin then
       update naturecare_private.express_contract set pin_tries=pin_tries+1 where id=p_order;
       if x.pin_tries=4 then perform public.notify('admin',null,'status','warn','تحقق من التسليم #'||o.order_no,'استنفد الكابتن محاولات الرمز',o.id); end if;
       return jsonb_build_object('remaining',4-x.pin_tries);
     end if;
     update naturecare_private.express_contract set pin_verified=ts,pin=null where id=p_order;
     perform naturecare_private.express_log(p_order,'verified');
   else raise exception 'راجع حالة الرمز مع الإدارة'; end if;
 elsif x.seller=actor and o.seller_auth_id=actor and x.approval='dispute' and o.status in ('assigned','new') and x.departed is null then
   if p_action='cover' and o.payment_method='cash' and x.phase in ('regular','accepted','offered')
      and jsonb_array_length(x.dispute->'issues')=0 and x.cover=0 and o.reward_voucher is null
      and not exists(select from public.price_requests where order_id=o.id and status='pending') then
     diff:=o.total-(x.dispute->>'agreed')::numeric;
     select coalesce(sum(amount),0) into margin from naturecare_private.order_share_participants(o.id)
      where user_id=actor and role in ('marketer','supervisor_sale');
     if diff is null or diff<=0 or diff>margin or diff>o.items_total or p_data->'difference' is distinct from to_jsonb(diff)
       or p_data->'profit' is distinct from to_jsonb(margin) or p_data->'total' is distinct from to_jsonb(o.total)
       then raise exception 'راجعي الفرق والربح المتاح'; end if;
     update naturecare_private.express_contract set cover=diff,revision=revision+1,dispute=null,approval='pending',required=true,
       escalated=false,decision_at=null,token=gen_random_uuid(),expires=ts+interval '7 days' where id=o.id;
     update public.orders set total=total where id=o.id;
     perform naturecare_private.express_log(o.id,'price',jsonb_build_object('before',o.total,'after',o.total-diff,'covered',diff));
   elsif p_action='release' and x.phase in ('accepted','offered') then
     perform naturecare_private.express_expire(o.id,'dispute');
     update naturecare_private.express_contract set phase='regular',payer='regular',due=null,start_by=null,offered_until=null,
       required=true,approval='dispute',dispute=dispute||jsonb_build_object('shown',case when x.payer='customer' then o.total-x.extra else o.total end,
       'difference',case when x.payer='customer' then o.total-x.extra else o.total end-(dispute->>'agreed')::numeric) where id=o.id;
     perform naturecare_private.express_log(o.id,'release');
     perform public.notify('captain',o.captain_id,'status','warn','إيقاف الاستعجال #'||o.order_no,'تواصل مع الزبون وسجّل حل الاعتراض قبل الانطلاق.',o.id);
   elsif p_action in ('supervisor','admin') and x.assistance is distinct from p_action then
     select t.id,t.supervisor_auth_id into tid,sup from public.sales_teams t join public.marketer_memberships m on m.team_id=t.id where m.id=o.membership_id and t.active;
     if p_action='supervisor' then
       if sup is null or sup=actor then raise exception 'تواصلي مع الإدارة مباشرة'; end if;
       perform naturecare_private.leader_notify(sup,'order_dispute','اعتراض على الطلب #'||o.order_no,'راجعي تفاصيل الطلب مع المسوّقة',tid,o.id,o.id,'complaint:'||o.id||':'||x.revision);
     else perform public.notify('admin',null,'status','warn','تصعيد اعتراض #'||o.order_no,'طلبت المسوّقة مساعدة الإدارة',o.id); end if;
     update naturecare_private.express_contract set assistance=p_action where id=o.id;
     perform naturecare_private.express_log(o.id,'help_'||p_action);
   else raise exception 'راجع تفاصيل الاعتراض'; end if;
 else raise exception 'لا يمكن تنفيذ الإجراء'; end if;
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.express_worker(p_action text,p_data jsonb default '{}') returns jsonb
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
    and ts>e.waiting_since+make_interval(mins=>(e.policy->>'customer_wait')::int) order by created limit 50 for update skip locked loop
   update naturecare_private.express_contract set escalated=true where id=x.id;
   perform naturecare_private.express_log(x.id,'no_response');
   perform public.notify('admin',null,'status','warn','متابعة تأكيد المنتجات والمبلغ','لم يردّ الزبون عبر الصفحة. يمكن متابعة التوصيل.',x.id);
  end loop;
  insert into naturecare_private.express_outbox(sale,revision,event)
   select id,revision,'reminder' from naturecare_private.express_contract e where approval='pending' and departed is null and not escalated and phase in ('regular','offered','accepted')
    and (policy->>'messages')::boolean and policy->'events' ? 'reminder'
    and ts between waiting_since+make_interval(mins=>(policy->>'reminder')::int) and waiting_since+make_interval(mins=>(policy->>'customer_wait')::int)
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
  for job in select * from naturecare_private.express_outbox where state='queued' and created<=ts order by created limit 20 for update skip locked loop
   select * into x from naturecare_private.express_contract where id=job.sale for update skip locked;
   if not found then continue; end if;
   select * into o from public.orders where id=job.sale;
   if job.event='registered' and x.approval='pending' and x.contacted+make_interval(mins=>(x.policy->>'cooldown')::int)>ts then
     update naturecare_private.express_outbox set created=x.contacted+make_interval(mins=>(x.policy->>'cooldown')::int) where id=job.id;
     continue;
   end if;
   if job.revision<>x.revision or x.expires<=now() or x.approval in ('unknown','dispute')
     or (job.event in ('registered','accepted','reminder') and (x.departed is not null or x.phase='review'))
     or (job.event='registered' and x.approval='confirmed')
     or (job.event='reminder' and (x.approval<>'pending' or x.escalated))
     or (job.event='reminder' and x.contacted+make_interval(mins=>(x.policy->>'cooldown')::int)>ts)
     or (job.event='nearby' and (o.status<>'in_delivery' or x.at_door is not null or x.eta is null or x.eta<=ts))
     or (job.event='door' and (o.status<>'in_delivery' or x.pin is null or x.at_door<ts-interval '30 minutes'))
     or (job.event='rating' and x.phase<>'completed')
     or (job.event='departed' and o.status<>'in_delivery')
     or (o.status in ('cancelled','delivered','returned') and job.event not in ('cancelled','rating')) then
    update naturecare_private.express_outbox set state='skipped' where id=job.id;
    continue;
   end if;
   update naturecare_private.express_outbox set state='sending',attempted=ts where id=job.id;
   update naturecare_private.express_contract set contacted=ts,contact_by='system' where id=x.id;
   perform naturecare_private.express_log(x.id,'auto_'||job.event);
   return jsonb_build_object('eta_minutes',ceil(extract(epoch from x.eta-ts)/60),'id',job.id,'event',job.event,'number',o.order_no,'phone',o.customer_phone,'token',x.token,
     'whatsapp',x.whatsapp_consent,'amount',o.total,'prepaid',o.payment_method='shamcash_prepaid','paid',o.payment_status='paid','phase',x.phase,'due',x.due,'hours',case when (x.policy->>'rural')::boolean then 72 else 48 end);
  end loop;
 end if;
 return null;
end $$;

-- Same team scope, no customer notes, links or contact information.
create or replace function public.supervisor_order_detail(p_team uuid,p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); result jsonb;
begin
  select jsonb_build_object('id',o.id,'order_no',o.order_no,'status',o.status,'marketer',m.name,
    'created_at',o.created_at,'delivered_at',o.delivered_at,'items_total',o.items_total,'total',o.total,
    'objection',(select jsonb_build_object('revision',x.revision,'issue',r->>'issue','can_settle',r->'can_settle')
      from naturecare_private.express_contract x
      cross join lateral naturecare_private.express_reply(x,o.status::text) as r
      where x.id=o.id and x.approval='dispute'),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'qty',i.qty,'returned',i.wallet_returned_qty)
      order by p.name,i.id),'[]'::jsonb) from public.order_items i join public.products p on p.id=i.product_id where i.order_id=o.id))
  into result from public.orders o left join public.marketer_memberships m on m.id=o.membership_id
  where o.id=p_order and o.origin_team_id=t.id and o.seller_role='marketer';
  if result is null then raise exception 'الطلب غير متاح لهذا الفريق'; end if;
  return result;
end $$;

create or replace function public.express_order_link(p_order uuid,p_revision int,p_mode text,p_consent boolean default false,p_reason text default null)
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
   if x.contacted+make_interval(mins=>(x.policy->>'cooldown')::int)>clock_timestamp()
     and x.contact_by is distinct from p_mode then
     if length(btrim(coalesce(p_reason,''))) not between 4 and 160 then raise exception 'سبقت متابعة الطلب. انتظر أو اذكر سبب التذكير'; end if;
     perform naturecare_private.express_log(o.id,'override',jsonb_build_object('reason',p_reason,'mode',p_mode));
   end if;
   if (seller_link and x.seller_token is not null) or (not seller_link and x.share_token is not null) then
     perform naturecare_private.express_log(o.id,p_mode||'_draft');
   end if;
   update naturecare_private.express_contract set contacted=clock_timestamp(),contact_by=p_mode where id=o.id;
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
     chr(10)||'يمكنك مراجعة المنتجات والكميات والإجمالي وإبلاغنا بأي اختلاف عبر رابط طلبك. التأكيد اختياري.'||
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
