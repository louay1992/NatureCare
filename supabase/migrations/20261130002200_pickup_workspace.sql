-- Complete the marketer pickup workspace while retaining the existing captain contract.
-- The amount is held in full. Fee ownership and the captain's full custody debit stay in the existing delivery path.
begin;
set local lock_timeout = '5s';
alter table naturecare_private.withdrawals
 add column recipient_name text check (recipient_name is null or length(recipient_name) between 2 and 100),
 add column recipient_phone text check (recipient_phone is null or recipient_phone ~ '^09[0-9]{8}$'),
 add column recipient_note text check (recipient_note is null or length(recipient_note)<=300),
 add column revision integer not null default 0,
 add column cancelled_by_owner boolean not null default false,
 add column delivery_snapshot_changed boolean not null default false;
create table naturecare_private.pickup_operations (
 id uuid primary key, withdrawal_id uuid not null references naturecare_private.withdrawals(id),
 actor uuid not null references auth.users(id), kind text not null check(kind in ('edit','cancel')),
 created_at timestamptz not null default now()
);
create table naturecare_private.pickup_events (
 id bigint generated always as identity primary key, withdrawal_id uuid not null references naturecare_private.withdrawals(id),
 actor uuid, kind text not null, detail text, created_at timestamptz not null default now()
);
revoke all on naturecare_private.pickup_operations,naturecare_private.pickup_events from public,anon,authenticated;
-- Only the existing scoped SECURITY DEFINER operations access these private tables.
alter table naturecare_private.pickup_operations enable row level security;
alter table naturecare_private.pickup_events enable row level security;
create function naturecare_private.pickup_revision() returns trigger language plpgsql set search_path='' as $$
begin
 if row(new.status,new.stage,new.captain_id,new.amount,new.fee,new.area_id) is distinct from row(old.status,old.stage,old.captain_id,old.amount,old.fee,old.area_id) then
  new.revision:=old.revision+1;
 end if;
 return new;
end $$;
create trigger nc_pickup_revision before update on naturecare_private.withdrawals for each row execute function naturecare_private.pickup_revision();
revoke all on function naturecare_private.pickup_revision() from public,anon,authenticated;
create function naturecare_private.pickup_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into naturecare_private.pickup_events(withdrawal_id,actor,kind,detail) values(new.id,public.current_business_auth_id(),
 case when TG_OP='INSERT' then 'created' when new.cancelled_by_owner and not old.cancelled_by_owner then 'cancelled'
 when new.status is distinct from old.status then new.status when new.stage is distinct from old.stage then coalesce(new.stage,'waiting')
 when new.captain_id is distinct from old.captain_id then 'assigned' else 'edited' end,
 coalesce(new.stage_note,new.note));
 return new;
end $$;
create trigger nc_pickup_events after insert or update of status,stage,captain_id,revision on naturecare_private.withdrawals
 for each row execute function naturecare_private.pickup_event();
revoke all on function naturecare_private.pickup_event() from public,anon,authenticated;

create or replace function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'balance', naturecare_private.ledger_balance(p_user),
    'held', coalesce((select sum(amount) from naturecare_private.withdrawals where user_id = p_user and status = 'pending'), 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'role', e.role, 'amount', e.amount,
        'order_no', o.order_no, 'reason', e.reason, 'at', e.created_at) order by e.created_at desc, e.id desc)
      from (select * from naturecare_private.ledger_entries where user_id = p_user order by created_at desc, id desc limit 300) e
      left join public.orders o on o.id = e.order_id), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'amount', w.amount, 'fee', w.fee,
        'net', w.amount - w.fee, 'status', w.status, 'stage', w.stage, 'area_id', w.area_id, 'area', a.name, 'captain', c.name,
        'requested_at', w.requested_at, 'decided_at', w.decided_at, 'note', w.note, 'recipient_name', w.recipient_name, 'recipient_phone', w.recipient_phone, 'recipient_note', w.recipient_note, 'revision', w.revision, 'cancelled_by_owner', w.cancelled_by_owner, 'stage_note', w.stage_note, 'stage_at', w.stage_at, 'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'note',e.detail,'at',e.created_at) order by e.id) from naturecare_private.pickup_events e where e.withdrawal_id=w.id),'[]'::jsonb)) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals where user_id = p_user order by requested_at desc limit 50) w
      left join public.delivery_areas a on a.id = w.area_id left join public.captains c on c.id = coalesce(w.delivered_by_captain, w.captain_id)), '[]'::jsonb),
    'recipient', (select jsonb_build_object('name',name,'phone',phone) from naturecare_private.staff_accounts where user_id=p_user),
    'last_area', (select jsonb_build_object('id', a.id, 'name', a.name, 'province_id', a.province_id)
      from naturecare_private.withdrawals w join public.delivery_areas a on a.id = w.area_id and a.active
      where w.user_id = p_user order by w.requested_at desc limit 1),
    'settings', (select jsonb_build_object('pickup_version',2,'enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'fee', coalesce(s.withdrawal_fee, 0)) from (select 1) x left join public.commerce_settings s on s.id))
$$;

create function public.marketer_submit_pickup(p_id uuid,p_amount numeric,p_area uuid,p_fee numeric,p_name text,p_phone text,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals;
 n text:=nullif(btrim(p_name),''); phone text:=nullif(btrim(p_phone),''); memo text:=nullif(btrim(p_note),'');
begin
 if naturecare_private.member_id() is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_id is null or n is null or length(n)<2 or length(n)>100 or phone is null or phone !~ '^09[0-9]{8}$' or length(coalesce(memo,''))>300 then raise exception 'راجعي اسم المستلم ورقم الموبايل والملاحظة'; end if;
 perform pg_advisory_xact_lock(61373,hashtext(p_id::text));
 select * into w from naturecare_private.withdrawals where id=p_id;
 if found then
  if w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
  if row(w.amount,w.area_id,w.fee,w.recipient_name,w.recipient_phone,w.recipient_note) is distinct from row(p_amount,p_area,p_fee,n,phone,memo) then raise exception 'تختلف بيانات هذه المحاولة عن الطلب المحفوظ؛ افتحي سجله'; end if;
  return naturecare_private.statement_json(actor);
 end if;
 perform public.marketer_request_pickup(p_id,p_amount,p_area,p_fee);
 update naturecare_private.withdrawals set recipient_name=n,recipient_phone=phone,recipient_note=memo where id=p_id;
 return naturecare_private.statement_json(actor);
end $$;

create function public.marketer_edit_pickup(p_id uuid,p_operation uuid,p_revision integer,p_amount numeric,p_area uuid,p_fee numeric,p_name text,p_phone text,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals; op naturecare_private.pickup_operations;
 n text:=nullif(btrim(p_name),''); phone text:=nullif(btrim(p_phone),''); memo text:=nullif(btrim(p_note),'');
 s public.commerce_settings; change numeric; cap uuid; required_fee numeric;
begin
 if naturecare_private.member_id() is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_operation is null then raise exception 'محاولة غير صالحة'; end if;
 perform pg_advisory_xact_lock(61374,hashtext(p_operation::text));
 select * into op from naturecare_private.pickup_operations where id=p_operation;
 if found then
  if op.actor<>actor or op.withdrawal_id<>p_id or op.kind<>'edit' then raise exception 'محاولة غير صالحة'; end if;
  return naturecare_private.statement_json(actor);
 end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if not found or w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
 if w.status<>'pending' or w.stage is not null then raise exception 'يمكن تعديل الطلب خلال الانتظار قبل بدء التنفيذ فقط'; end if;
 if w.revision is distinct from p_revision then raise exception 'تغيّر الطلب؛ حدّثي السجل ثم راجعي التعديل'; end if;
 if n is null or length(n)<2 or length(n)>100 or phone is null or phone !~ '^09[0-9]{8}$' or length(coalesce(memo,''))>300 then raise exception 'راجعي اسم المستلم ورقم الموبايل والملاحظة'; end if;
 select * into s from public.commerce_settings where id for share;
 required_fee:=case when p_area is not distinct from w.area_id then w.fee else coalesce(s.withdrawal_fee,0) end;
 if p_fee is distinct from required_fee then raise exception 'تغيّرت أجرة التوصيل. راجعي الصافي ثم أكّدي المبلغ.'; end if;
 if p_amount is null or p_amount<=p_fee or round(p_amount,2)<>p_amount or (p_amount<>w.amount and p_amount<coalesce(s.withdrawal_min,0)) or p_amount>=10000000000 then raise exception 'المبلغ لا يطابق الأجرة والحد الأدنى'; end if;
 if not exists(select 1 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.id=p_area and a.active) then raise exception 'المنطقة غير متاحة'; end if;
 perform pg_advisory_xact_lock(61372,hashtext(actor::text));
 change:=p_amount-w.amount;
 if change>0 and change>naturecare_private.ledger_balance(actor) then raise exception 'المبلغ أكبر من الرصيد المتاح بعد تسوية الحجز'; end if;
 cap:=naturecare_private.area_captain(p_area);
 if change<>0 then
  perform naturecare_private.ledger_add(actor,null,case when change>0 then 'withdrawal' else 'withdrawal_release' end,-change,null,p_id,'تعديل مبلغ طلب القبض',actor,'pickup-edit:'||p_operation);
 end if;
 update naturecare_private.withdrawals set amount=p_amount,fee=p_fee,area_id=p_area,captain_id=cap,
 assigned_at=case when cap is null then null else now() end,stage_note=null,stage_at=null,
 recipient_name=n,recipient_phone=phone,recipient_note=memo,delivery_snapshot_changed=true,revision=revision+1 where id=p_id;
 insert into naturecare_private.pickup_operations(id,withdrawal_id,actor,kind) values(p_operation,p_id,actor,'edit');
 if cap is not null then perform public.notify('captain',cap,'withdrawal','info','تحديث طلب القبض #'||w.request_no,'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null); end if;
 return naturecare_private.statement_json(actor);
end $$;

create function public.marketer_cancel_pickup(p_id uuid,p_operation uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); w naturecare_private.withdrawals; op naturecare_private.pickup_operations;
begin
 if naturecare_private.member_id() is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
 if p_operation is null then raise exception 'محاولة غير صالحة'; end if;
 perform pg_advisory_xact_lock(61374,hashtext(p_operation::text));
 select * into op from naturecare_private.pickup_operations where id=p_operation;
 if found then
  if op.actor<>actor or op.withdrawal_id<>p_id or op.kind<>'cancel' then raise exception 'محاولة غير صالحة'; end if;
  return naturecare_private.statement_json(actor);
 end if;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if not found or w.user_id<>actor then raise exception 'الطلب غير موجود'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض؛ حدّثي السجل'; end if;
 if w.stage is not null then raise exception 'بدأ تنفيذ طلب القبض؛ تواصلي مع الكابتن أو الإدارة لإلغائه'; end if;
 if w.revision is distinct from p_revision then raise exception 'تغيّر الطلب؛ حدّثي السجل'; end if;
 update naturecare_private.withdrawals set status='rejected',cancelled_by_owner=true,decided_at=now(),decided_by=actor,
 note='ألغي بطلب المسوّقة قبل الصرف',revision=revision+1 where id=p_id;
 perform naturecare_private.ledger_add(actor,null,'withdrawal_release',w.amount,null,p_id,'إلغاء طلب القبض قبل الصرف',actor,'withdraw-release:'||p_id);
 insert into naturecare_private.pickup_operations(id,withdrawal_id,actor,kind) values(p_operation,p_id,actor,'cancel');
 if w.captain_id is not null then perform public.notify('captain',w.captain_id,'withdrawal','info','ألغي طلب القبض #'||w.request_no,'ألغته المسوّقة قبل الصرف',null); end if;
 return naturecare_private.statement_json(actor);
end $$;

create function public.earnings_admin_pickups() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 return jsonb_build_object('requests',coalesce((select jsonb_agg(jsonb_build_object(
 'id',w.id,'request_no',w.request_no,'user_id',w.user_id,'name',naturecare_private.person_name(w.user_id),
 'phone',(select phone from naturecare_private.staff_accounts where user_id=w.user_id),
 'recipient_name',w.recipient_name,'recipient_phone',w.recipient_phone,'recipient_note',w.recipient_note,
 'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'status',w.status,'cancelled_by_owner',w.cancelled_by_owner,
 'area_id',w.area_id,'area',a.name,'province_id',a.province_id,'province',p.name,'captain_id',coalesce(w.delivered_by_captain,w.captain_id),
 'captain',c.name,'stage',w.stage,'stage_note',nullif(concat_ws(' · ',nullif(w.stage_note,''),case when w.recipient_note is not null then 'ملاحظة التسليم '||w.recipient_note end),''),'requested_at',w.requested_at,'decided_at',w.decided_at,
 'note',w.note,'custody_before',w.custody_before,'custody_after',w.custody_after,
 'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'note',e.detail,'at',e.created_at) order by e.id) from naturecare_private.pickup_events e where e.withdrawal_id=w.id),'[]'::jsonb)) order by w.requested_at desc)
 from (select * from naturecare_private.withdrawals order by requested_at desc limit 300) w
 left join public.delivery_areas a on a.id=w.area_id left join public.delivery_provinces p on p.id=a.province_id
 left join public.captains c on c.id=coalesce(w.delivered_by_captain,w.captain_id)),'[]'::jsonb),
 'captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.captains c join public.warehouses wh on wh.id=c.warehouse_id where c.active),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.delivery_provinces),'[]'::jsonb),
 'settings',(public.earnings_admin_overview()->'settings'));
end $$;

create or replace function public.captain_withdrawals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id();
begin
 if me is null then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('custody',naturecare_private.captain_custody(me),
  'fees_total',coalesce((select sum(fee) from naturecare_private.withdrawals where delivered_by_captain=me and status='paid'),0),
  'open',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'revision',w.revision,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),
    'phone',coalesce(w.recipient_phone,(select phone from naturecare_private.staff_accounts where user_id=w.user_id)),'recipient_note',w.recipient_note,'area',a.name,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
    'stage',w.stage,'stage_note',nullif(concat_ws(' · ',nullif(w.stage_note,''),case when w.recipient_note is not null then 'ملاحظة التسليم '||w.recipient_note end),''),'requested_at',w.requested_at,'assigned_at',w.assigned_at) order by w.requested_at)
   from naturecare_private.withdrawals w left join public.delivery_areas a on a.id=w.area_id
   where w.captain_id=me and w.status='pending'),'[]'::jsonb),
  'done',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'request_no',w.request_no,'revision',w.revision,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'area',a.name,
    'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'delivered_at',w.decided_at,'custody_before',w.custody_before,'custody_after',w.custody_after) order by w.decided_at desc)
   from (select * from naturecare_private.withdrawals where delivered_by_captain=me and status='paid' order by decided_at desc limit 30) w
   left join public.delivery_areas a on a.id=w.area_id),'[]'::jsonb));
end $$;

create function naturecare_private.deliver_pickup(p_id uuid, p_expected_net numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; before numeric; after numeric; cap text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 perform 1 from public.captains where id=me for update;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null then raise exception 'طلب القبض غير موجود'; end if;
 if w.status='paid' and w.delivered_by_captain=me then
  return jsonb_build_object('request_no',w.request_no,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
   'custody_before',w.custody_before,'custody_after',w.custody_after,'delivered_at',w.decided_at); -- the same delivery again (lost reply)
 end if;
 if w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
 if p_expected_net is distinct from (w.amount-w.fee) then raise exception 'تغيّر المبلغ المستحق؛ حدّث الطلب وراجعه'; end if;
 before := naturecare_private.captain_custody(me);
 if before < w.amount then
  raise exception 'عهدتك % ل.س أقل من المبلغ الكامل % ل.س؛ ينقصك % ل.س. سلّم الطلب بعد تحصيل المزيد أو أرجعه للإدارة',
   to_char(before,'FM999999999990.##'), to_char(w.amount,'FM999999999990.##'), to_char(w.amount-before,'FM999999999990.##');
 end if;
 insert into public.captain_payments(captain_id,amount,note,kind,withdrawal_id)
  values(me,w.amount,'صرف طلب القبض #'||w.request_no||': دُفع '||to_char(w.amount-w.fee,'FM999999999990.##')||' وأجرة '||to_char(w.fee,'FM999999999990.##'),'withdrawal',w.id);
 after := naturecare_private.captain_custody(me);
 update naturecare_private.withdrawals set status='paid', decided_at=now(), decided_by=public.current_business_auth_id(), delivered_by_captain=me,
  custody_before=before, custody_after=after, note=coalesce(note,'سلّمه الكابتن') where id=p_id returning * into w;
 select name into cap from public.captains where id=me;
 perform naturecare_private.push_withdrawal(w.user_id,w.request_no,'تم تسليمك مبلغ القبض');
 return jsonb_build_object('request_no',w.request_no,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'captain',cap,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
  'custody_before',before,'custody_after',after,'delivered_at',w.decided_at);
end $$;

revoke all on function naturecare_private.deliver_pickup(uuid,numeric) from public,anon,authenticated;

-- The shipped Captain 3.0.0 confirms only the net. It can still settle unchanged requests.
-- A changed recipient/area requires the new revision-aware confirmation before any custody entry.
create or replace function public.captain_deliver_withdrawal(p_id uuid,p_expected_net numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.my_captain_id(); w naturecare_private.withdrawals;
begin
 if actor is null then raise exception 'غير مسموح'; end if;
 perform 1 from public.captains where id=actor for update;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null or (w.captain_id is distinct from actor and w.delivered_by_captain is distinct from actor) then raise exception 'طلب القبض ليس معك'; end if;
 if w.delivery_snapshot_changed then raise exception 'تغيّرت بيانات طلب القبض؛ حدّث تطبيق الكابتن ثم افتح الطلب من جديد قبل التسليم'; end if;
 return naturecare_private.deliver_pickup(p_id,p_expected_net);
end $$;

create function public.captain_confirm_pickup(p_id uuid,p_expected_net numeric,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.my_captain_id(); w naturecare_private.withdrawals;
begin
 if actor is null then raise exception 'غير مسموح'; end if;
 perform 1 from public.captains where id=actor for update;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null or (w.captain_id is distinct from actor and w.delivered_by_captain is distinct from actor) then raise exception 'طلب القبض ليس معك'; end if;
 if not(w.status='paid' and w.delivered_by_captain=actor) and w.revision is distinct from p_revision then
  raise exception 'تغيّرت بيانات طلب القبض؛ حدّث القائمة وراجع المستلم والمبلغ قبل التسليم';
 end if;
 return naturecare_private.deliver_pickup(p_id,p_expected_net);
end $$;

create or replace function naturecare_private.push_withdrawal(p_user uuid, p_no bigint, p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare u text; sec text; pickup uuid;
begin
 if p_user is null or not exists (select 1 from public.native_push_devices d where d.enabled and d.app_scope='marketer' and d.user_id=p_user) then return; end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return; end if;
 select id into pickup from naturecare_private.withdrawals where user_id=p_user and request_no=p_no;
 begin
  perform net.http_post(url := u,
   body := jsonb_build_object('marketer_user',p_user,'tag','w'||p_no,'title','طلب القبض رقم '||p_no,'body',p_body,'pickup_id',pickup,'url','/marketer.html?pickup='||pickup),
   headers := jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null;
 end;
end $$;

revoke all on function public.marketer_submit_pickup(uuid,numeric,uuid,numeric,text,text,text),
 public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text),public.marketer_cancel_pickup(uuid,uuid,integer),public.earnings_admin_pickups(),public.captain_confirm_pickup(uuid,numeric,integer) from public,anon;
grant execute on function public.marketer_submit_pickup(uuid,numeric,uuid,numeric,text,text,text),
 public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text),public.marketer_cancel_pickup(uuid,uuid,integer),public.earnings_admin_pickups(),public.captain_confirm_pickup(uuid,numeric,integer) to authenticated;
notify pgrst,'reload schema';
commit;
