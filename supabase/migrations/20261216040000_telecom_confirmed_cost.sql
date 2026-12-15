-- A reservation and its quote never change. An accepted supplier receipt is
-- appended once, in the same transaction that consumes the dispatch lease.
create table naturecare_private.telecom_receipts(
  transfer_id uuid primary key references naturecare_private.telecom_transfers(id),
  currency text not null check(currency in ('USD','SYP')),
  currency_from_reply boolean not null,
  fx numeric not null check(fx>0 and fx<'Infinity'::numeric and (currency='USD' or fx=1)),
  expected numeric not null check(expected>0 and expected<'Infinity'::numeric),
  total numeric not null check(total>0 and total<'Infinity'::numeric),
  cost numeric not null check(cost=round(total*fx,2) and cost between 0.01 and 999999999999),
  recorded_at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.telecom_receipts enable row level security;
revoke all on naturecare_private.telecom_receipts from public,anon,authenticated,service_role;
create trigger telecom_receipt_immutable before update or delete on naturecare_private.telecom_receipts
 for each row execute function naturecare_private.ledger_immutable();

-- Keep supplier balances exact to a hundredth of a lira across debits, payments
-- and reversals. Customer sale prices and wallet amounts remain whole liras.
alter table naturecare_private.telecom_provider_entries
 drop constraint telecom_provider_entries_amount_check,
 alter column amount type numeric,
 alter column balance_before type numeric,
 alter column balance_after type numeric,
 add constraint telecom_amount_precision check(amount between 0.01 and 999999999999 and amount=round(amount,2));

create function naturecare_private.telecom_book_cost(t naturecare_private.telecom_transfers)
returns numeric language sql stable set search_path='' as $$
 select coalesce((select r.cost from naturecare_private.telecom_receipts r where r.transfer_id=t.id),t.cost)
$$;
revoke all on function naturecare_private.telecom_book_cost(naturecare_private.telecom_transfers) from public,anon,authenticated,service_role;

drop function naturecare_private.telecom_due(uuid);
drop function naturecare_private.telecom_payment(uuid,uuid,uuid,bigint,text);


create or replace function naturecare_private.telecom_due(p_provider uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select e.balance_after from naturecare_private.telecom_provider_entries e
      where e.provider_id=p.id order by e.entry_no desc limit 1),
      case p.mode when 'credit' then p.opening else -p.opening end)
 from naturecare_private.telecom_providers p where p.id=p_provider
$$;

create or replace function naturecare_private.telecom_payment(p_provider uuid,p_actor uuid,p_request uuid,p_amount numeric,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v naturecare_private.telecom_providers; e naturecare_private.telecom_provider_entries;
  prev numeric; memo text:=nullif(btrim(p_note),'');
begin
 if p_actor is null or p_request is null or coalesce(p_amount,0) not between 0.01 and 999999999999 or round(p_amount,2)<>p_amount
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

create or replace function naturecare_private.telecom_entry_guard() returns trigger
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
    and naturecare_private.telecom_book_cost(t)=new.amount and ((new.kind='charge' and t.status='accept')
      or (new.kind='credit' and t.status='refunded' and t.vendor_refunded))) then
    raise exception 'تعذر مطابقة الحركة بالتحويل';
 end if;
 return new;
end $$;

create or replace function public.telecom_settle(p_transfer uuid,p_provider uuid,p_status text,p_order_id text,p_transfer_ref text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o naturecare_private.telecom_transfers; prev numeric; booked numeric; initial text;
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
   booked:=naturecare_private.telecom_book_cost(o);
   prev:=naturecare_private.telecom_due(p_provider);
   insert into naturecare_private.telecom_provider_entries(provider_id,transfer_id,kind,amount,balance_before,balance_after)
   values(p_provider,o.id,'charge',booked,prev,prev+booked);
 elsif initial='wait' and p_status='reject' then
   if not naturecare_private.ledger_add(o.user_id,o.role,'telecom_release',o.price,null,o.id,
      'تحرير حجز الاتصالات رقم '||o.transfer_no,null,'telecom:release:'||o.id)
      then raise exception 'تعذر تحرير الحجز'; end if;
 end if;
 return jsonb_build_object('status',o.status,'transfer_no',o.transfer_no);
end $$;

create or replace function naturecare_private.telecom_reverse(p_transfer uuid,p_actor uuid,p_vendor boolean)
returns void language plpgsql security definer set search_path='' as $$
declare o naturecare_private.telecom_transfers; prev numeric; booked numeric;
begin
 select * into o from naturecare_private.telecom_transfers where id=p_transfer for update;
 if not found or p_actor is null or p_vendor is null then raise exception 'تحقق من مرجع العملية'; end if;
 if p_vendor then
   if o.vendor_refunded then return; end if;
   if o.status<>'refunded' then raise exception 'تحتاج الحركة إلى قيد استرداد قبل مطابقة الكلفة'; end if;
   perform 1 from naturecare_private.telecom_providers where id=o.provider_id for update;
   booked:=naturecare_private.telecom_book_cost(o);
   prev:=naturecare_private.telecom_due(o.provider_id);
   update naturecare_private.telecom_transfers set vendor_refunded=true,updated_at=clock_timestamp() where id=o.id;
   insert into naturecare_private.telecom_provider_entries(provider_id,transfer_id,kind,amount,actor_id,balance_before,balance_after)
     values(o.provider_id,o.id,'credit',booked,p_actor,prev,prev-booked);
 else
   if o.status='refunded' then return; end if;
   if o.status<>'accept' then raise exception 'لا يمكن استرداد تحويل غير ناجح'; end if;
   if not naturecare_private.ledger_add(o.user_id,o.role,'telecom_refund',o.price,null,o.id,
     'استرداد الاتصالات رقم '||o.transfer_no,p_actor,'telecom:refund:'||o.id)
     then raise exception 'تعذر تسجيل الاسترداد'; end if;
   update naturecare_private.telecom_transfers set status='refunded',updated_at=clock_timestamp() where id=o.id;
 end if;
end $$;

create or replace function public.telecom_manage(p_provider uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_mode boolean:=naturecare_private.telecom_owner();
  actor uuid:=auth.uid();
  pid uuid:=p_provider; target uuid; prev jsonb; curr jsonb; response jsonb:='{"ok":true}';
  memo text:=nullif(btrim(p_data->>'note'),''); before_due numeric;
  m naturecare_private.telecom_members; p naturecare_private.telecom_providers;
  e naturecare_private.telecom_provider_entries; t naturecare_private.telecom_transfers;
  r naturecare_private.telecom_tariffs; expires timestamptz;
begin
  if not owner_mode then
    m:=naturecare_private.telecom_member(false);
    if m.id is null or pid is distinct from m.provider_id or p_action is null
      or not ((p_action='payment' and m.allow_payments) or (p_action='reveal' and m.allow_phone))
      then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(memo)>300
    or (p_action in ('reverse_payment','refund','match_credit') and memo is null)
    then raise exception 'TELECOM_INPUT'; end if;

  case p_action
  when 'reveal' then
    select * into t from naturecare_private.telecom_transfers where provider_id=pid and panel_key=(p_data->>'key')::uuid;
    if not found then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
    target:=t.panel_key;
    response:=jsonb_build_object('phone',t.phone);
  when 'payment' then
    curr:=naturecare_private.telecom_payment(pid,actor,(p_data->>'request_id')::uuid,(p_data->>'amount')::numeric,memo);
    target:=(curr->>'id')::uuid;
    response:=response||curr;
  when 'reverse_payment' then
    perform 1 from naturecare_private.telecom_providers where id=pid for update;
    select * into e from naturecare_private.telecom_provider_entries
      where id=(p_data->>'id')::uuid and provider_id=pid and kind='payment';
    if not found then raise exception 'TELECOM_PAYMENT'; end if;
    target:=e.id;
    if exists(select 1 from naturecare_private.telecom_provider_entries where reverses=target)
      then return response; end if;
    before_due:=naturecare_private.telecom_due(pid);
    insert into naturecare_private.telecom_provider_entries
      (provider_id,kind,amount,actor_id,request_id,note,reverses,balance_before,balance_after)
      values(pid,'payment_reversal',e.amount,actor,gen_random_uuid(),memo,target,before_due,before_due+e.amount);
    curr:=jsonb_build_object('amount',e.amount,'due',before_due+e.amount);
  when 'refund','match_credit' then
    select * into t from naturecare_private.telecom_transfers
      where provider_id=pid and panel_key=(p_data->>'key')::uuid for update;
    if not found then raise exception 'TELECOM_TRANSFER'; end if;
    target:=t.panel_key;
    perform naturecare_private.telecom_reverse(t.id,actor,p_action='match_credit');
    curr:=jsonb_build_object('reason',memo,'amount',case when p_action='refund' then t.price else naturecare_private.telecom_book_cost(t) end);
  when 'provider' then
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'TELECOM_INPUT'; end if;
    if pid is null then
      insert into naturecare_private.telecom_providers(name,mode,opening,enabled)
        values(btrim(p_data->>'name'),p_data->>'mode',(p_data->>'opening')::bigint,(p_data->>'enabled')::boolean)
        returning * into p;
      pid:=p.id;
    else
      select * into strict p from naturecare_private.telecom_providers where id=pid for update;
      if (p_data ? 'mode' and (p_data->>'mode') is distinct from p.mode)
        or (p_data ? 'opening' and (p_data->>'opening')::bigint is distinct from p.opening)
        then raise exception 'TELECOM_FIXED_ACCOUNT'; end if;
      prev:=to_jsonb(p);
      update naturecare_private.telecom_providers set name=btrim(p_data->>'name'),
        enabled=(p_data->>'enabled')::boolean where id=pid returning * into p;
    end if;
    target:=pid; curr:=to_jsonb(p); response:=response||jsonb_build_object('id',pid);
  when 'tariff' then
    perform pg_advisory_xact_lock(61373,386);
    if exists(select from naturecare_private.telecom_rules where service=p_data->>'service' and enabled)
      then raise exception 'أوقف التسعير التلقائي لهذه الخدمة أولاً'; end if;
    expires:=(p_data->>'expires_at')::timestamptz;
    if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or
      ((p_data->>'enabled')::boolean and expires<=clock_timestamp()) then raise exception 'TELECOM_TARIFF'; end if;
    perform 1 from naturecare_private.telecom_providers where id=pid;
    if not found then raise exception 'TELECOM_PROVIDER'; end if;
    select * into r from naturecare_private.telecom_tariffs where service=p_data->>'service'
      and amount=(p_data->>'amount')::bigint for update;
    if r.version is distinct from (p_data->>'version')::uuid then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
    if r.version is null then
      insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at)
        values(p_data->>'service',(p_data->>'amount')::bigint,pid,(p_data->>'cost')::bigint,
          (p_data->>'bps')::integer,(p_data->>'step')::integer,(p_data->>'enabled')::boolean,expires)
        returning * into r;
    else
      prev:=to_jsonb(r);
      update naturecare_private.telecom_tariffs set provider_id=pid,cost=(p_data->>'cost')::bigint,
        bps=(p_data->>'bps')::integer,step=(p_data->>'step')::integer,enabled=(p_data->>'enabled')::boolean,
        expires_at=expires where service=r.service and amount=r.amount returning * into r;
    end if;
    target:=r.version; curr:=to_jsonb(r);
    if (prev->>'provider_id')::uuid<>pid then
      insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
        values((prev->>'provider_id')::uuid,actor,'tariff',target,prev,curr);
    end if;
  when 'permissions','disable' then
    select * into m from naturecare_private.telecom_members
      where id=(p_data->>'id')::uuid and provider_id=pid for update;
    if not found or (p_data ? 'revision' and m.revision is distinct from (p_data->>'revision')::bigint)
      then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
    target:=m.id; prev:=naturecare_private.telecom_grants(m);
    if p_action='disable' then
      delete from naturecare_private.telecom_setup_sessions where invitation_id=m.invitation_id;
      update naturecare_private.telecom_members set status='disabled',allow_phone=false,allow_payments=false,
        send_token=null,revision=revision+1 where id=target returning * into m;
    else
      if (m.status<>'active' and (m.status<>'invited' or m.expires_at<=clock_timestamp()))
        or jsonb_typeof(p_data->'allow_phone') is distinct from 'boolean'
        or jsonb_typeof(p_data->'allow_payments') is distinct from 'boolean' then raise exception 'TELECOM_GRANTS'; end if;
      update naturecare_private.telecom_members set allow_payments=(p_data->>'allow_payments')::boolean,
        allow_phone=(p_data->>'allow_phone')::boolean,revision=revision+1 where id=target returning * into m;
    end if;
    curr:=naturecare_private.telecom_grants(m);
  else raise exception 'TELECOM_ACTION';
  end case;
  insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
    values(pid,actor,p_action,target,prev,curr) on conflict do nothing;
  return response;
end $$;

create or replace function public.telecom_panel(p_provider uuid default null,p_filters jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_mode boolean:=naturecare_private.telecom_owner();
  m naturecare_private.telecom_members;
  pid uuid:=p_provider; result jsonb; day_start timestamptz; day_end timestamptz;
  lim int; q text:=nullif(btrim(p_filters->>'q'),'');
begin
  if not owner_mode then
    m:=naturecare_private.telecom_member(false);
    if m.id is null or p_provider<>m.provider_id then raise sqlstate 'PT403' using message='TELECOM_SCOPE'; end if;
    pid:=m.provider_id;
  elsif pid is null then
    select id into pid from naturecare_private.telecom_providers order by created_at,id limit 1;
  elsif not exists(select 1 from naturecare_private.telecom_providers where id=pid) then
    raise exception 'TELECOM_PROVIDER';
  end if;
  day_start:=nullif(p_filters->>'from','')::date::timestamp at time zone 'Asia/Damascus';
  day_end:=(nullif(p_filters->>'to','')::date+1)::timestamp at time zone 'Asia/Damascus';
  if day_end<=day_start or length(q)>120 then raise exception 'TELECOM_FILTER'; end if;
  lim:=greatest(1,least(coalesce((p_filters->>'limit')::int,30),100));

  with filtered as (
    select t.id,t.transfer_no from naturecare_private.telecom_transfers t where t.provider_id=pid
      and (day_start is null or t.created_at>=day_start) and (day_end is null or t.created_at<day_end)
      and (nullif(p_filters->>'service','') is null or t.service=p_filters->>'service')
      and (nullif(p_filters->>'status','') is null or t.status=p_filters->>'status')
      and (q is null or right(t.phone,4)=q or t.transfer_ref=q or t.provider_order_id=q
        or (owner_mode and (strpos(t.full_name,q)>0 or t.transfer_no::text=q)))
  ), page as (
    select * from filtered order by transfer_no desc limit lim offset greatest(0,(p_filters->>'offset')::int)
  ), ledger as (
    select e.id,e.created_at from naturecare_private.telecom_provider_entries e where e.provider_id=pid
      and (day_start is null or e.created_at>=day_start) and (day_end is null or e.created_at<day_end)
      and (nullif(p_filters->>'kind','') is null or e.kind=p_filters->>'kind')
  ), entries_page as (
    select * from ledger order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'entries_offset')::int)
  )
  select jsonb_build_object(
    'owner',owner_mode,'allow_payments',owner_mode or m.allow_payments,'allow_phone',owner_mode or m.allow_phone,
    'revision',m.revision,'provider_id',pid,
    'providers',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'mode',p.mode,
        'opening',p.opening,'enabled',p.enabled) order by p.created_at,p.id)
       from naturecare_private.telecom_providers p where owner_mode or p.id=pid),'[]'),
    'summary',(select jsonb_build_object('due',coalesce(naturecare_private.telecom_due(pid),0),
      'charges',coalesce(sum(amount) filter(where kind='charge'),0),
      'credits',coalesce(sum(amount) filter(where kind='credit'),0),
      'payments',coalesce(sum(case kind when 'payment' then amount when 'payment_reversal' then -amount else 0 end),0),
      'pending_credit',(select coalesce(sum(naturecare_private.telecom_book_cost(x)),0) from naturecare_private.telecom_transfers x
        where provider_id=pid and status='refunded' and not vendor_refunded))
      from naturecare_private.telecom_provider_entries where provider_id=pid),
    'orders_total',(select count(*) from filtered),
    'orders',coalesce((select jsonb_agg(jsonb_build_object(
      'key',t.panel_key,'service',t.service,'amount',t.amount,'phone','••••••'||right(t.phone,4),
      'cost',coalesce(rc.cost,t.cost),'status',t.status,'created_at',t.created_at,'updated_at',t.updated_at,
      'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,'vendor_refunded',t.vendor_refunded)
      ||case when owner_mode then jsonb_build_object('transfer_no',t.transfer_no,'full_name',t.full_name,
         'balance_before',t.balance_before,'balance_after',t.balance_after,'price',t.price,
         'quoted_cost',t.cost,'cost_changed',coalesce(rc.total<>rc.expected,false),
         'vendor_total',trim_scale(rc.total)::text,'vendor_quote',trim_scale(rc.expected)::text,
         'vendor_currency',rc.currency,'cost_fx',rc.fx,'currency_from_reply',rc.currency_from_reply,
         'profit',case when t.status='accept' then t.price-coalesce(rc.cost,t.cost)
           when t.status='refunded' and not t.vendor_refunded then -coalesce(rc.cost,t.cost) else 0 end,'bps',t.bps,'step',t.step)
        else '{}'::jsonb end order by t.transfer_no desc)
      from page join naturecare_private.telecom_transfers t using(id) left join naturecare_private.telecom_receipts rc on rc.transfer_id=t.id where t.provider_id=pid),'[]'),
    'entries_total',(select count(*) from ledger),
    'entries',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'kind',e.kind,'amount',e.amount,'balance_before',e.balance_before,'balance_after',e.balance_after,
      'created_at',e.created_at,'transfer_ref',t.transfer_ref,'provider_order_id',t.provider_order_id,
      'reverses',e.reverses,'reversed',exists(select 1 from naturecare_private.telecom_provider_entries x
        where x.provider_id=pid and x.reverses=e.id),'note',case when e.actor_id=auth.uid() then e.note end)
      order by e.created_at desc,e.id desc)
      from entries_page join naturecare_private.telecom_provider_entries e using(id)
      left join naturecare_private.telecom_transfers t on t.id=e.transfer_id and t.provider_id=pid
      where e.provider_id=pid),'[]')
  ) into result;
  if not owner_mode then return result; end if;

  with tracked as (
    select a.id,a.created_at from naturecare_private.telecom_audit a where a.provider_id=pid
      and (day_start is null or a.created_at>=day_start) and (day_end is null or a.created_at<day_end)
  ), selected as (
    select * from tracked order by created_at desc,id desc limit lim offset greatest(0,(p_filters->>'audit_offset')::int)
  )
  select result||jsonb_build_object(
    'pricing',naturecare_private.telecom_pricing_panel(pid),
    'tariffs',coalesce((select jsonb_agg(jsonb_build_object('provider_id',r.provider_id,'service',r.service,
      'amount',r.amount,'auto',r.automatic,'cost',r.cost,'bps',r.bps,'step',r.step,'enabled',r.enabled,'version',r.version,
      'expires_at',r.expires_at,'price',naturecare_private.telecom_price(r.cost,r.bps,r.step),
      'ready',exists(select 1 from naturecare_private.telecom_providers p where p.id=r.provider_id and p.enabled)
        and naturecare_private.telecom_ready(r.provider_id,r.service,r.amount,r.cost)) order by r.service,r.amount)
      from naturecare_private.telecom_tariffs r),'[]'),
    'members',coalesce((select jsonb_agg(naturecare_private.telecom_grants(b)||jsonb_build_object(
      'id',b.id,'email',b.email,'name',b.name,'expires_at',b.expires_at,
      'status',case when b.status in ('invited','sending') and b.expires_at<=now() then 'expired' else b.status end)
      order by b.requested_at desc,b.id) from naturecare_private.telecom_members b where b.provider_id=pid),'[]'),
    'audit_total',(select count(*) from tracked),
    'audit',coalesce((select jsonb_agg(jsonb_build_object('actor_id',a.actor_id,'event',a.event,'created_at',a.created_at,
       'target_id',a.target_id,'before_data',a.before_data,'after_data',a.after_data) order by a.created_at desc,a.id desc)
       from selected join naturecare_private.telecom_audit a using(id)),'[]')
  ) into result;
  return result;
end $$;

revoke all on function naturecare_private.telecom_payment(uuid,uuid,uuid,numeric,text),
 naturecare_private.telecom_due(uuid) from public,anon,authenticated,service_role;

-- Called only after the worker verified the order, recipient, product and
-- quantity in the provider's status lookup. The accepted total is not a unit price.
create function public.telecom_confirm_cost(p_id uuid,p_lease uuid,p_order text,p_ref text,p_total text,p_currency text)
returns void language plpgsql security definer set search_path='' as $$
declare
 job naturecare_private.telecom_dispatch;
 t naturecare_private.telecom_transfers;
 expected numeric; actual numeric; currency_code text; rate numeric; booked numeric;
begin
 select * into strict job from naturecare_private.telecom_dispatch where id=p_id for update;
 -- Another worker already committed, or the lease was reclaimed while polling.
 if job.lease is null or job.lease is distinct from p_lease or job.started_at is null then return; end if;
 select * into strict t from naturecare_private.telecom_transfers where id=p_id for update;
 if t.status<>'wait' then return; end if;
 if nullif(btrim(p_order),'') is null or (t.provider_order_id is not null and t.provider_order_id<>p_order)
    or coalesce(p_total,'') !~ '^[0-9]{1,12}([.][0-9]{1,12})?$' then
    perform public.telecom_complete(p_id,p_lease,'mismatch'); return;
 end if;
 expected:=job.unit_price*job.quantity;
 actual:=p_total::numeric;
 if job.terms is null and job.alias<>'PRIMARY' then
    -- Fixed legacy contracts have no currency evidence. Keep their strict check.
    if actual<>expected then perform public.telecom_complete(p_id,p_lease,'mismatch'); return; end if;
 else
    currency_code:=job.terms->>'currency';
    rate:=(job.terms->>'fx')::numeric;
    booked:=round(actual*rate,2);
    if coalesce(currency_code,'') not in ('USD','SYP') or (p_currency is not null and currency_code<>p_currency)
       or coalesce(rate,0)<=0 or (currency_code='SYP' and rate<>1)
       or coalesce(booked,0) not between 0.01 and 999999999999 then
       perform public.telecom_complete(p_id,p_lease,'mismatch'); return;
    end if;
    insert into naturecare_private.telecom_receipts(transfer_id,currency,currency_from_reply,fx,expected,total,cost)
      values(t.id,currency_code,p_currency is not null,rate,expected,actual,booked);
 end if;
 perform public.telecom_complete(p_id,p_lease,'accept',p_order,p_ref);
end $$;
revoke all on function public.telecom_confirm_cost(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.telecom_confirm_cost(uuid,uuid,text,text,text,text) to service_role;
notify pgrst,'reload schema';
