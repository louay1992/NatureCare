-- Telecom accounting. No default tariff, provider or dispatch. Signed SYP prices only.
-- Available earnings already include holds, like personal-order reservations. A successful
-- reservation becomes final without a second wallet debit. Rejection/refund append a credit.
do $$
declare expr text;
begin
  select pg_get_expr(conbin,conrelid) into strict expr from pg_constraint
  where conrelid='naturecare_private.ledger_entries'::regclass and conname='ledger_entries_kind_check';
  alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
  execute format('alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check
    check ((%s) or kind in (''telecom_hold'',''telecom_release'',''telecom_refund''))',expr);
end $$;

create function naturecare_private.telecom_price(p_cost bigint,p_bps integer,p_step integer) returns bigint
language plpgsql immutable set search_path='' as $$
declare result numeric;
begin
  if coalesce(p_cost,0) not between 1 and 9999999999 or coalesce(p_bps,-1) not between 0 and 100000
    or coalesce(p_step,0) not between 1 and 100000 then raise exception 'تسعيرة الاتصالات غير صالحة'; end if;
  -- Integer basis points, ties rounded up exactly once at the final SYP increment.
  result:=div(p_cost::numeric*(10000+p_bps)+5000::numeric*p_step,10000::numeric*p_step)*p_step;
  if result<p_cost or result>9999999999 then raise exception 'تحقّق من تكلفة الخدمة ووحدة التقريب'; end if;
  return result::bigint;
end $$;

create table naturecare_private.telecom_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name=btrim(name) and length(name) between 1 and 120),
  mode text not null check(mode in ('credit','prepaid')),
  opening bigint not null default 0 check(opening between 0 and 999999999999),
  enabled boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create trigger telecom_fixed_account before update of id,mode,opening,created_at on naturecare_private.telecom_providers
for each row when ((old.id,old.mode,old.opening,old.created_at) is distinct from (new.id,new.mode,new.opening,new.created_at))
execute function naturecare_private.ledger_immutable();

create table naturecare_private.telecom_tariffs (
  service text not null check(service in ('syriatel','mtn','syriatel_cash','mtn_cash')),
  amount bigint not null check(amount between 1 and 9999999999),
  provider_id uuid not null references naturecare_private.telecom_providers(id),
  cost bigint not null,
  bps integer not null,
  step integer not null,
  enabled boolean not null default false,
  version uuid not null,
  expires_at timestamptz not null check(isfinite(expires_at)),
  updated_at timestamptz not null,
  automatic boolean not null default false,
  primary key(service,amount),
  check(naturecare_private.telecom_price(cost,bps,step)>=cost)
);
create index telecom_tariff_provider on naturecare_private.telecom_tariffs(provider_id);
create function naturecare_private.telecom_stamp_tariff() returns trigger
language plpgsql set search_path='' as $$
begin
  new.version:=gen_random_uuid();
  new.updated_at:=clock_timestamp();
  return new;
end $$;
create trigger telecom_stamp before insert or update on naturecare_private.telecom_tariffs
for each row execute function naturecare_private.telecom_stamp_tariff();

create table naturecare_private.telecom_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_no bigint generated always as identity unique,
  request_id uuid not null,
  user_id uuid not null references auth.users(id),
  role text not null check(role in ('marketer','supervisor')),
  full_name text not null,
  service text not null check(service in ('syriatel','mtn','syriatel_cash','mtn_cash')),
  provider_id uuid not null references naturecare_private.telecom_providers(id),
  amount bigint not null check(amount between 1 and 9999999999),
  phone text not null check(phone ~ '^09[0345689][0-9]{7}$'),
  cost bigint not null,
  bps integer not null,
  step integer not null,
  price bigint not null check(price=naturecare_private.telecom_price(cost,bps,step)),
  version uuid not null,
  status text not null default 'wait' check(status in ('wait','accept','reject','refunded')),
  provider_order_id text check(provider_order_id ~ '^[a-zA-Z0-9_.:/-]{1,120}$' and provider_order_id<>phone),
  transfer_ref text check(transfer_ref ~ '^[a-zA-Z0-9_.:/-]{1,120}$' and transfer_ref<>phone),
  vendor_refunded boolean not null default false,
  balance_before numeric not null,
  balance_after numeric not null check(balance_after=balance_before-price and balance_after>=0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(user_id,request_id), unique(provider_id,id),
  unique(provider_id,provider_order_id), unique(provider_id,transfer_ref),
  check(status not in ('accept','refunded') or provider_order_id is not null),
  check(transfer_ref is null or status in ('accept','refunded')),
  check(not vendor_refunded or status='refunded')
);
create index telecom_mine on naturecare_private.telecom_transfers(user_id,transfer_no desc);
create index telecom_vendor_records on naturecare_private.telecom_transfers(provider_id,transfer_no desc);
create index telecom_pending_cost on naturecare_private.telecom_transfers(provider_id) include(cost) where status='wait';
create trigger telecom_no_delete before delete on naturecare_private.telecom_transfers
for each row execute function naturecare_private.ledger_immutable();
create function naturecare_private.telecom_protect_transfer() returns trigger
language plpgsql set search_path='' as $$
begin
  if (old.id,old.transfer_no,old.user_id,old.role,old.full_name,old.request_id,old.service,old.phone,
      old.amount,old.provider_id,old.cost,old.price,old.bps,old.step,old.version,old.balance_before,old.balance_after,old.created_at)
      is distinct from
     (new.id,new.transfer_no,new.user_id,new.role,new.full_name,new.request_id,new.service,new.phone,
      new.amount,new.provider_id,new.cost,new.price,new.bps,new.step,new.version,new.balance_before,new.balance_after,new.created_at)
    or (old.provider_order_id is not null and new.provider_order_id is distinct from old.provider_order_id)
    or (old.transfer_ref is not null and new.transfer_ref is distinct from old.transfer_ref)
    or (old.vendor_refunded and not new.vendor_refunded)
    or (new.status<>old.status and not ((old.status='wait' and new.status in ('accept','reject')) or
        (old.status='accept' and new.status='refunded'))) then
    raise exception 'لا يمكن تغيير بيانات عملية الاتصالات المثبتة';
  end if;
  return new;
end $$;
create trigger telecom_protect before update on naturecare_private.telecom_transfers
for each row execute function naturecare_private.telecom_protect_transfer();

create table naturecare_private.telecom_provider_entries (
  entry_no bigint generated always as identity,
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references naturecare_private.telecom_providers(id),
  transfer_id uuid,
  kind text not null check(kind in ('charge','credit','payment','payment_reversal')),
  amount bigint not null check(amount between 1 and 999999999999),
  actor_id uuid references auth.users(id), request_id uuid, note text check(length(note)<=300),
  reverses uuid unique references naturecare_private.telecom_provider_entries(id),
  balance_before bigint not null, balance_after bigint not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key(provider_id,transfer_id) references naturecare_private.telecom_transfers(provider_id,id),
  unique(provider_id,actor_id,request_id), unique(transfer_id,kind),
  check((kind in ('charge','credit') and transfer_id is not null and request_id is null)
    or (kind in ('payment','payment_reversal') and transfer_id is null and request_id is not null and actor_id is not null)),
  check((kind='payment_reversal')=(reverses is not null)),
  check(balance_after=balance_before+case when kind in ('charge','payment_reversal') then amount else -amount end)
);
-- The immutable running balance follows entry_no, independent of clock changes.
-- Each writer takes the provider lock before INSERT. Validate the snapshot again inside the trigger.
create unique index telecom_provider_last on naturecare_private.telecom_provider_entries(provider_id,entry_no desc)
 include(balance_after);
create index telecom_provider_book on naturecare_private.telecom_provider_entries(provider_id,created_at desc,id);
create trigger telecom_book_immutable before update or delete on naturecare_private.telecom_provider_entries
for each row execute function naturecare_private.ledger_immutable();

alter table naturecare_private.telecom_providers enable row level security;
alter table naturecare_private.telecom_tariffs enable row level security;
alter table naturecare_private.telecom_transfers enable row level security;
alter table naturecare_private.telecom_provider_entries enable row level security;
revoke all on naturecare_private.telecom_providers,naturecare_private.telecom_tariffs,
 naturecare_private.telecom_transfers,naturecare_private.telecom_provider_entries from public,anon,authenticated,service_role;
revoke all on sequence naturecare_private.telecom_provider_entries_entry_no_seq,
 naturecare_private.telecom_transfers_transfer_no_seq from public,anon,authenticated,service_role;

-- Signed liability: positive = we owe the vendor, negative = unused credit.
create function naturecare_private.telecom_due(p_provider uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce((select e.balance_after from naturecare_private.telecom_provider_entries e
      where e.provider_id=p.id order by e.entry_no desc limit 1),
      case p.mode when 'credit' then p.opening else -p.opening end)
 from naturecare_private.telecom_providers p where p.id=p_provider
$$;

-- All changes to a provider's balance, including reversals, use the very same row lock.
create function naturecare_private.telecom_entry_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare v naturecare_private.telecom_providers; pending numeric;
begin
 select * into strict v from naturecare_private.telecom_providers where id=new.provider_id for update;
 if exists(select 1 from naturecare_private.telecom_provider_entries e
       where e.provider_id=v.id and e.entry_no>=new.entry_no)
   or new.balance_before is distinct from naturecare_private.telecom_due(v.id) then raise exception 'تغيّر رصيد الوسيط'; end if;
 if new.kind='payment' and v.mode='credit' and new.balance_after<0 then raise exception 'الدفعة تتجاوز المستحق للوسيط'; end if;
 if new.kind='payment_reversal' then
   if not exists(select 1 from naturecare_private.telecom_provider_entries e
     where e.id=new.reverses and e.provider_id=v.id and e.kind='payment' and e.amount=new.amount)
     then raise exception 'تحقق من الدفعة الأصلية'; end if;
   if v.mode='prepaid' then
     select coalesce(sum(cost),0) into pending from naturecare_private.telecom_transfers
       where provider_id=v.id and status='wait';
     if new.balance_after+pending>0 then raise exception 'رصيد الوسيط محجوز أو مستخدم'; end if;
   end if;
 elsif new.kind in ('charge','credit') and not exists(
    select 1 from naturecare_private.telecom_transfers t where t.id=new.transfer_id and t.provider_id=v.id
    and t.cost=new.amount and ((new.kind='charge' and t.status='accept')
      or (new.kind='credit' and t.status='refunded' and t.vendor_refunded))) then
    raise exception 'تعذر مطابقة الحركة بالتحويل';
 end if;
 return new;
end $$;
create trigger telecom_entry_guard before insert on naturecare_private.telecom_provider_entries
for each row execute function naturecare_private.telecom_entry_guard();

create function naturecare_private.telecom_payment(p_provider uuid,p_actor uuid,p_request uuid,p_amount bigint,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v naturecare_private.telecom_providers; e naturecare_private.telecom_provider_entries;
  prev bigint; memo text:=nullif(btrim(p_note),'');
begin
 if p_actor is null or p_request is null or coalesce(p_amount,0) not between 1 and 999999999999
   or length(memo)>300 then raise exception 'تحقق من مبلغ الدفعة وملاحظتها'; end if;
 select * into strict v from naturecare_private.telecom_providers where id=p_provider for update;
 select * into e from naturecare_private.telecom_provider_entries
   where provider_id=v.id and actor_id=p_actor and request_id=p_request;
 if found then
   if e.kind<>'payment' or (e.amount,e.note) is distinct from (p_amount,memo) then raise exception 'مرجع دفعة مستخدم لبيانات مختلفة'; end if;
 else
   prev:=naturecare_private.telecom_due(v.id);
   insert into naturecare_private.telecom_provider_entries(provider_id,kind,amount,actor_id,request_id,note,balance_before,balance_after)
   values(v.id,'payment',p_amount,p_actor,p_request,memo,prev,prev-p_amount) returning * into e;
 end if;
 return jsonb_build_object('id',e.id,'amount',e.amount,'created_at',e.created_at,'balance_before',e.balance_before,'balance_after',e.balance_after);
end $$;

create function naturecare_private.telecom_actor() returns naturecare_private.staff_accounts
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.personal_actor();
begin
 if a.role not in ('marketer','supervisor') or
    (a.role='supervisor' and (public.supervisor_session()->>'state') is distinct from 'active')
 then raise exception 'خدمات الاتصالات متاحة لحساب المسوّقة والمشرفة الفعّال فقط'; end if;
 return a;
end $$;
create function naturecare_private.telecom_customer(o naturecare_private.telecom_transfers) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object('request_id',o.request_id,'transfer_no',o.transfer_no,'service',o.service,
   'amount',o.amount,'phone','09••••'||right(o.phone,4),'price',o.price,'status',o.status,'created_at',o.created_at,
   'updated_at',o.updated_at,'provider_order_id',o.provider_order_id,'transfer_ref',o.transfer_ref,
   'balance_before',o.balance_before,'balance_after',o.balance_after)
$$;
-- The dispatch migration binds this gate to a real provider/service/product agreement.
-- This migration alone deliberately cannot accept any new reservations.
create function naturecare_private.telecom_ready(p_provider uuid,p_service text,p_amount bigint,p_cost bigint)
returns boolean language sql stable security definer set search_path='' as $$select false$$;

create function naturecare_private.telecom_available(p_user uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare r text;
begin
 if p_user is null or p_user is distinct from public.current_business_auth_id() then return false; end if;
 if not exists(select 1 from naturecare_private.telecom_transfers where user_id=p_user)
   and not exists(select 1 from naturecare_private.telecom_tariffs t
     join naturecare_private.telecom_providers v on t.provider_id=v.id
     where v.enabled and t.enabled and t.expires_at>statement_timestamp()
       and naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost)) then return false; end if;
 select role into r from naturecare_private.staff_accounts where user_id=p_user;
 if r is null or r not in ('marketer','supervisor') or not public.subscription_is_current()
   or not public.owner_runtime_available() then return false; end if;
 if r='marketer' then return naturecare_private.member_id() is not null; end if;
 return coalesce(public.supervisor_session()->>'state'='active',false);
end $$;

create function public.telecom_home() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return jsonb_build_object('available',naturecare_private.ledger_balance(a.user_id),
   'held',(select coalesce(sum(price),0) from naturecare_private.telecom_transfers where user_id=a.user_id and status='wait'),
   'tariffs',coalesce((select jsonb_agg(jsonb_build_object('service',t.service,'amount',t.amount,
      'price',naturecare_private.telecom_price(t.cost,t.bps,t.step),'version',t.version,'expires_at',t.expires_at)
      order by t.service,t.amount) from naturecare_private.telecom_tariffs t
      join naturecare_private.telecom_providers v on v.id=t.provider_id
      where t.enabled and v.enabled and t.expires_at>statement_timestamp()
        and naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost)),'[]'::jsonb));
end $$;

create function public.telecom_history(p_before bigint default null,p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return (select coalesce(jsonb_agg(naturecare_private.telecom_customer(x) order by x.transfer_no desc),'[]'::jsonb)
   from (select * from naturecare_private.telecom_transfers where user_id=a.user_id
     and (p_before is null or transfer_no<p_before) order by transfer_no desc limit least(100,greatest(1,p_limit))) x);
end $$;
create function public.telecom_status(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return (select naturecare_private.telecom_customer(x) from naturecare_private.telecom_transfers x
    where user_id=a.user_id and request_id=p_request);
end $$;

create function public.telecom_reserve(p_request uuid,p_service text,p_amount bigint,p_phone text,p_version uuid,p_owner uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor(); o naturecare_private.telecom_transfers;
 t naturecare_private.telecom_tariffs; v naturecare_private.telecom_providers; available numeric; pending numeric; sale bigint;
begin
 if p_owner is distinct from a.user_id then raise exception 'تغيّر الحساب، أعيدي مراجعة الطلب'; end if;
 p_phone:=naturecare_private.require_syrian_mobile(p_phone);
 if p_request is null or p_version is null or coalesce(p_phone,'') !~ '^09[0345689][0-9]{7}$'
   then raise exception 'تحققي من الرقم وأعيدي مراجعة الطلب'; end if;
 -- Same per-user lock as withdrawals, orders and all earnings writers. Re-read after waiting.
 perform pg_advisory_xact_lock(61372,hashtext(a.user_id::text));
 select * into o from naturecare_private.telecom_transfers where user_id=a.user_id and request_id=p_request;
 if found then
   if (o.service,o.amount,o.phone,o.version) is distinct from (p_service,p_amount,p_phone,p_version)
     then raise exception 'مرجع العملية مستخدم لبيانات مختلفة'; end if;
   return naturecare_private.telecom_customer(o);
 end if;
 perform pg_advisory_xact_lock_shared(61373,386);
 select * into t from naturecare_private.telecom_tariffs where service=p_service and amount=p_amount for share;
 if not found or not t.enabled or t.version<>p_version then raise exception 'تغيّر العرض، راجعي السعر قبل التأكيد'; end if;
 select * into v from naturecare_private.telecom_providers where id=t.provider_id for update;
 if not found or not v.enabled or t.expires_at<=clock_timestamp()
   or naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost) is not true then raise exception 'الخدمة غير متاحة أو انتهى السعر، حدّثي العروض'; end if;
 sale:=naturecare_private.telecom_price(t.cost,t.bps,t.step);
 available:=naturecare_private.ledger_balance(a.user_id);
 if available<sale then raise exception 'الرصيد المتاح غير كافٍ'; end if;
 if v.mode='prepaid' then
   select coalesce(sum(cost),0) into pending from naturecare_private.telecom_transfers
     where provider_id=v.id and status='wait';
   if pending+t.cost > -naturecare_private.telecom_due(v.id) then raise exception 'الخدمة غير متاحة حالياً'; end if;
 end if;
 insert into naturecare_private.telecom_transfers(request_id,user_id,role,full_name,service,provider_id,amount,phone,
   cost,bps,step,price,version,balance_before,balance_after)
 values(p_request,a.user_id,a.role,a.name,t.service,v.id,t.amount,p_phone,t.cost,t.bps,t.step,sale,t.version,available,available-sale)
 returning * into o;
 if not naturecare_private.ledger_add(a.user_id,a.role,'telecom_hold',-sale,null,o.id,
   'خدمات الاتصالات رقم '||o.transfer_no,a.user_id,'telecom:hold:'||o.id)
   then raise exception 'تعذر حجز الرصيد'; end if;
 return naturecare_private.telecom_customer(o);
end $$;

create function public.telecom_settle(p_transfer uuid,p_provider uuid,p_status text,p_order_id text,p_transfer_ref text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o naturecare_private.telecom_transfers; prev bigint; initial text;
begin
 select * into o from naturecare_private.telecom_transfers where id=p_transfer and provider_id=p_provider for update;
 if not found or p_status is null or p_status not in ('wait','accept','reject')
   or (p_status='accept' and coalesce(o.provider_order_id,p_order_id) is null)
   or (p_order_id is not null and o.provider_order_id is not null and p_order_id<>o.provider_order_id)
   or (p_transfer_ref is not null and (p_status<>'accept' or (o.transfer_ref is not null and p_transfer_ref<>o.transfer_ref)))
   or (o.status<>'wait' and p_status<>'wait' and o.status<>p_status and not(o.status='refunded' and p_status='accept'))
 then raise exception 'تحتاج نتيجة التحويل إلى مطابقة'; end if;
 initial:=o.status;
 -- Ignore late wait responses and exact replays. Allow the confirmed transfer reference to arrive later.
 if initial<>'wait' and (p_status='wait' or ((o.transfer_ref is not null or p_transfer_ref is null) and
     (o.provider_order_id is not null or p_order_id is null))) then
   return jsonb_build_object('status',o.status,'transfer_no',o.transfer_no);
 end if;
 if initial='wait' and p_status in ('accept','reject') then
   perform pg_advisory_xact_lock(61372,hashtext(o.user_id::text));
   perform 1 from naturecare_private.telecom_providers where id=p_provider for update;
 end if;
 update naturecare_private.telecom_transfers set
   provider_order_id=coalesce(provider_order_id,p_order_id),transfer_ref=coalesce(transfer_ref,p_transfer_ref),
   status=case when initial='wait' then p_status else initial end,updated_at=clock_timestamp()
 where id=o.id returning * into o;
 if initial='wait' and p_status='accept' then
   prev:=naturecare_private.telecom_due(p_provider);
   insert into naturecare_private.telecom_provider_entries(provider_id,transfer_id,kind,amount,balance_before,balance_after)
   values(p_provider,o.id,'charge',o.cost,prev,prev+o.cost);
 elsif initial='wait' and p_status='reject' then
   if not naturecare_private.ledger_add(o.user_id,o.role,'telecom_release',o.price,null,o.id,
      'تحرير حجز الاتصالات رقم '||o.transfer_no,null,'telecom:release:'||o.id)
      then raise exception 'تعذر تحرير الحجز'; end if;
 end if;
 return jsonb_build_object('status',o.status,'transfer_no',o.transfer_no);
end $$;

create function naturecare_private.telecom_reverse(p_transfer uuid,p_actor uuid,p_vendor boolean)
returns void language plpgsql security definer set search_path='' as $$
declare o naturecare_private.telecom_transfers; prev bigint;
begin
 select * into o from naturecare_private.telecom_transfers where id=p_transfer for update;
 if not found or p_actor is null or p_vendor is null then raise exception 'تحقق من مرجع العملية'; end if;
 if p_vendor then
   if o.vendor_refunded then return; end if;
   if o.status<>'refunded' then raise exception 'تحتاج الحركة إلى قيد استرداد قبل مطابقة الكلفة'; end if;
   perform 1 from naturecare_private.telecom_providers where id=o.provider_id for update;
   prev:=naturecare_private.telecom_due(o.provider_id);
   update naturecare_private.telecom_transfers set vendor_refunded=true,updated_at=clock_timestamp() where id=o.id;
   insert into naturecare_private.telecom_provider_entries(provider_id,transfer_id,kind,amount,actor_id,balance_before,balance_after)
     values(o.provider_id,o.id,'credit',o.cost,p_actor,prev,prev-o.cost);
 else
   if o.status='refunded' then return; end if;
   if o.status<>'accept' then raise exception 'لا يمكن استرداد تحويل غير ناجح'; end if;
   if not naturecare_private.ledger_add(o.user_id,o.role,'telecom_refund',o.price,null,o.id,
     'استرداد الاتصالات رقم '||o.transfer_no,p_actor,'telecom:refund:'||o.id)
     then raise exception 'تعذر تسجيل الاسترداد'; end if;
   update naturecare_private.telecom_transfers set status='refunded',updated_at=clock_timestamp() where id=o.id;
 end if;
end $$;

revoke all on function naturecare_private.telecom_available(uuid),naturecare_private.telecom_ready(uuid,text,bigint,bigint),
 naturecare_private.telecom_price(bigint,integer,integer),naturecare_private.telecom_stamp_tariff(),
 naturecare_private.telecom_protect_transfer(),naturecare_private.telecom_entry_guard(),
 naturecare_private.telecom_due(uuid),naturecare_private.telecom_payment(uuid,uuid,uuid,bigint,text),
 naturecare_private.telecom_actor(),naturecare_private.telecom_customer(naturecare_private.telecom_transfers),
 naturecare_private.telecom_reverse(uuid,uuid,boolean)
 from public,anon,authenticated,service_role;
revoke all on function public.telecom_home(),public.telecom_history(bigint,integer),public.telecom_status(uuid),
 public.telecom_reserve(uuid,text,bigint,text,uuid,uuid),public.telecom_settle(uuid,uuid,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.telecom_home(),public.telecom_history(bigint,integer),public.telecom_status(uuid),
 public.telecom_reserve(uuid,text,bigint,text,uuid,uuid) to authenticated;
grant execute on function public.telecom_settle(uuid,uuid,text,text,text) to service_role;
