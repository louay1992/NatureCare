-- Expand the service allowlist, preserving existing terms and the consent gates.
-- Never activate a new product or infer wallet units from its sibling.
set local lock_timeout = '5s';


-- Postpaid: round the marked-up SYP cost upward to the approved increment.
-- Other products retain their original price function and existing snapshots.
create function naturecare_private.telecom_sale(svc text,p_cost bigint,p_bps integer,p_step integer)
returns bigint language plpgsql immutable set search_path='' as $$
declare result numeric;
begin
 if svc not in ('syriatel_bill','mtn_bill') then
   return naturecare_private.telecom_price(p_cost,p_bps,p_step);
 end if;
 if coalesce(p_cost,0) not between 1 and 9999999999 or coalesce(p_bps,-1) not between 0 and 100000
   or coalesce(p_step,0) not between 1 and 100000 then raise exception 'تسعيرة الاتصالات غير صالحة'; end if;
 result:=div(p_cost::numeric*(10000+p_bps)+10000::numeric*p_step-1,10000::numeric*p_step)*p_step;
 if result<p_cost or result>9999999999 then raise exception 'تحقّق من تكلفة الخدمة ووحدة التقريب'; end if;
 return result::bigint;
end $$;
revoke all on function naturecare_private.telecom_sale(text,bigint,integer,integer) from public,anon,authenticated,service_role;

alter table naturecare_private.telecom_tariffs drop constraint telecom_tariffs_check,
 add constraint telecom_tariffs_check check (naturecare_private.telecom_sale(service,cost,bps,step)>=cost);
alter table naturecare_private.telecom_transfers drop constraint telecom_transfers_check,
 add constraint telecom_transfers_check check (price=naturecare_private.telecom_sale(service,cost,bps,step));

alter table naturecare_private.telecom_units
 drop constraint telecom_units_service_check,
 add constraint telecom_units_service_check check(service in
    ('syriatel','mtn','syriatel_cash','mtn_cash','syriatel_bill','mtn_bill'));

alter table naturecare_private.telecom_rules
 drop constraint telecom_rules_service_check,
 add constraint telecom_rules_service_check check(service in
    ('syriatel','mtn','syriatel_cash','mtn_cash','syriatel_bill','mtn_bill'));

alter table naturecare_private.telecom_contracts
 drop constraint telecom_contracts_service_check,
 add constraint telecom_contracts_service_check check(service in
    ('syriatel','mtn','syriatel_cash','mtn_cash','syriatel_bill','mtn_bill'));

alter table naturecare_private.telecom_tariffs
 drop constraint telecom_tariffs_service_check,
 add constraint telecom_tariffs_service_check check(service in
    ('syriatel','mtn','syriatel_cash','mtn_cash','syriatel_bill','mtn_bill'));

alter table naturecare_private.telecom_transfers
 drop constraint telecom_transfers_service_check,
 add constraint telecom_transfers_service_check check(service in
    ('syriatel','mtn','syriatel_cash','mtn_cash','syriatel_bill','mtn_bill'));

create or replace function public.telecom_save_units(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare svc text:=p_data->>'service'; prior naturecare_private.telecom_units; saved naturecare_private.telecom_units;
 item jsonb; until timestamptz; proof text:=btrim(coalesce(p_data->>'evidence',''));
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if coalesce(svc,'') not in ('mtn','syriatel','mtn_cash','syriatel_cash','mtn_bill','syriatel_bill')
  or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'TELECOM_INPUT'; end if;
 if (p_data->>'enabled')::boolean then
  if coalesce(p_data->>'currency','') not in ('USD','SYP')
   or jsonb_typeof(p_data->'face_per_unit') is distinct from 'number'
   or p_data->>'face_per_unit' !~ '^[1-9][0-9]{0,6}$' or (p_data->>'face_per_unit')::int>1000000
   or length(proof) not between 8 and 500 then raise exception 'TELECOM_INPUT'; end if;
  begin
   until:=(p_data->>'valid_until')::timestamptz;
  exception when others then raise exception 'TELECOM_INPUT';
  end;
  if until is null or not isfinite(until) or until<=clock_timestamp() or until>clock_timestamp()+interval '366 days'
   then raise exception 'TELECOM_INPUT'; end if;
 end if;
 perform pg_advisory_xact_lock(61373,386);
 select * into prior from naturecare_private.telecom_units where provider_id=p_provider and service=svc for update;
 if (p_data->>'enabled')::boolean then
  select catalog->svc into item from naturecare_private.telecom_connectors
   where provider_id=p_provider and checked_at>clock_timestamp()-interval '4 minutes';
  if item is null or item->>'name' is distinct from p_data->>'product_name'
   then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
  insert into naturecare_private.telecom_units(provider_id,service,product_name,currency,face_per_unit,evidence,valid_until)
  values(p_provider,svc,item->>'name',p_data->>'currency',(p_data->>'face_per_unit')::int,proof,until)
  on conflict(provider_id,service) do update set product_name=excluded.product_name,currency=excluded.currency,
   face_per_unit=excluded.face_per_unit,evidence=excluded.evidence,valid_until=excluded.valid_until
  returning * into saved;
 else
  delete from naturecare_private.telecom_units where provider_id=p_provider and service=svc;
 end if;
 perform naturecare_private.telecom_reprice(p_provider,svc);
 insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
 values(p_provider,auth.uid(),'units',p_provider,to_jsonb(prior),to_jsonb(saved));
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.telecom_save_pricing(p_provider uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare svc text:=p_data->>'service'; prior naturecare_private.telecom_rules; saved naturecare_private.telecom_rules;
 item jsonb; proof jsonb; qs int[]; rate numeric; margin int; increment_syp int; q int;
begin
 if not naturecare_private.telecom_owner() then raise sqlstate 'PT403' using message='OWNER_MFA_REQUIRED'; end if;
 if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or
    coalesce(svc,'') not in ('mtn','syriatel','mtn_cash','syriatel_cash','mtn_bill','syriatel_bill') then raise exception 'TELECOM_INPUT'; end if;
 perform pg_advisory_xact_lock(61373,386);
 select * into prior from naturecare_private.telecom_rules where provider_id=p_provider and service=svc;
 if prior.version is distinct from (p_data->>'version')::uuid then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
 if not (p_data->>'enabled')::boolean then
   update naturecare_private.telecom_rules set enabled=false,version=gen_random_uuid(),approved_terms=null
    where provider_id=p_provider and service=svc returning * into strict saved;
 else
   select catalog->svc into item from naturecare_private.telecom_connectors
    where provider_id=p_provider and checked_at>clock_timestamp()-interval '4 minutes';
   if item is null or item->>'price' is distinct from p_data->>'expected_price'
    then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
   proof:=naturecare_private.telecom_terms(p_provider,svc,item->>'name');
   if (proof->>'currency',proof->>'face_per_unit') is distinct from (p_data->>'currency',p_data->>'face_per_unit')
     then raise sqlstate 'PT409' using message='TELECOM_STALE'; end if;
   if exists(select from naturecare_private.telecom_rules where service=svc and enabled and provider_id<>p_provider)
    or exists(select from naturecare_private.telecom_tariffs where service=svc and not automatic and enabled)
    then raise exception 'أوقف التسعيرة النشطة لهذه الخدمة أولاً'; end if;
   if coalesce(p_data->>'fx','') !~ '^[0-9]{1,8}([.][0-9]{1,6})?$'
    or coalesce(p_data->>'bps','') !~ '^[0-9]{1,6}$' or coalesce(p_data->>'step','') !~ '^[0-9]{1,6}$'
    or jsonb_typeof(p_data->'quantities') is distinct from 'array'
    or jsonb_array_length(p_data->'quantities') not between 1 and 30 then raise exception 'TELECOM_INPUT'; end if;
   rate:=(p_data->>'fx')::numeric; margin:=(p_data->>'bps')::int; increment_syp:=(p_data->>'step')::int;
   if proof->>'currency'='SYP' and rate<>1 then raise exception 'TELECOM_CURRENCY'; end if;
   select array_agg(distinct v::int order by v::int) into qs from jsonb_array_elements_text(p_data->'quantities') j(v)
    where v ~ '^[1-9][0-9]{0,3}$' and v::int between (item->>'min')::int and (item->>'max')::int;
   if cardinality(qs) is distinct from jsonb_array_length(p_data->'quantities') then raise exception 'TELECOM_QUANTITY'; end if;
   foreach q in array qs loop
     perform naturecare_private.telecom_sale(svc,round((item->>'price')::numeric*q*rate)::bigint,margin,increment_syp);
   end loop;
   insert into naturecare_private.telecom_rules(provider_id,service,fx,bps,step,quantities,enabled,approved_terms)
    values(p_provider,svc,rate,margin,increment_syp,qs,true,proof)
   on conflict(provider_id,service) do update set fx=excluded.fx,bps=excluded.bps,step=excluded.step,
    quantities=excluded.quantities,enabled=true,approved_terms=excluded.approved_terms,version=gen_random_uuid()
    returning * into saved;
 end if;
 perform naturecare_private.telecom_reprice(p_provider,svc);
 insert into naturecare_private.telecom_audit(provider_id,actor_id,event,target_id,before_data,after_data)
 values(p_provider,auth.uid(),'pricing',saved.version,to_jsonb(prior),to_jsonb(saved));
 return jsonb_build_object('ok',true,'version',saved.version);
end $$;

create or replace function naturecare_private.telecom_statement_detail(t naturecare_private.telecom_transfers, p_kind text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'ref', '#' || t.transfer_no, 'phone', '09••••' || right(t.phone,4),
    'service', t.service, 'face', t.amount, 'price', t.price, 'status', t.status,
    'title', case t.service when 'syriatel' then 'شحن رصيد سيريتل' when 'mtn' then 'شحن رصيد MTN'
      when 'syriatel_bill' then 'تسديد فاتورة سيرياتيل' when 'mtn_bill' then 'تسديد فاتورة MTN'
      when 'syriatel_cash' then 'تعبئة سيريتل كاش' when 'mtn_cash' then 'تعبئة MTN Cash' end,
    'state', case t.status when 'wait' then 'معلّقة' when 'accept' then 'ناجحة'
      when 'reject' then 'مرفوضة' when 'refunded' then 'مستردّة' end,
    'movement', case when p_kind = 'telecom_release' then 'فك الحجز'
      when p_kind = 'telecom_refund' then 'استرداد'
      when t.status in ('accept','refunded') then 'خصم' else 'حجز' end
  )
$$;

-- Keep only an allowlisted reason. A release and its reason commit together.
alter table naturecare_private.telecom_dispatch add column issue text
 check(issue in ('line','amount','unavailable','verification','unsent'));

create or replace function public.telecom_complete(p_id uuid,p_lease uuid,p_event text,p_order text default null,p_ref text default null)
returns void language plpgsql security definer set search_path='' as $$
declare job naturecare_private.telecom_dispatch; t naturecare_private.telecom_transfers; finished boolean;
 reason text:=case p_event when 'reject_line' then 'line' when 'reject_amount' then 'amount'
   when 'reject_unavailable' then 'unavailable' when 'unsent' then 'unsent'
   when 'mismatch' then 'verification' end;
begin
 select * into strict job from naturecare_private.telecom_dispatch where id=p_id and lease=p_lease for update;
 select * into strict t from naturecare_private.telecom_transfers where id=p_id for update;
 if p_event in ('reject_line','reject_amount','reject_unavailable') then p_event:='reject'; end if;
 if p_event is null or p_event not in ('unsent','reject','accept','wait','uncertain','mismatch')
  or ((job.started_at is null) is distinct from (p_event='unsent'))
  or (p_event='accept' and p_order is null)
 then raise exception 'تعذّرت مطابقة الطلب'; end if;
 finished:=p_event in ('unsent','accept','reject');
 if p_event in ('unsent','accept','reject','wait') then
  perform public.telecom_settle(p_id,t.provider_id,case when p_event='unsent' then 'reject' else p_event end,p_order,p_ref);
 end if;
 update naturecare_private.telecom_dispatch set lease=null,last_event=p_event,issue=reason,
  next_at=case when not finished then clock_timestamp()+make_interval(secs=>least(900,10*(1<<least(job.attempts-1,7)))) end
 where id=p_id;
end $$;

create or replace function naturecare_private.telecom_customer(o naturecare_private.telecom_transfers) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('request_id',o.request_id,'transfer_no',o.transfer_no,'service',o.service,
   'amount',o.amount,'phone','09••••'||right(o.phone,4),'price',o.price,'status',o.status,'created_at',o.created_at,
   'updated_at',o.updated_at,'provider_order_id',o.provider_order_id,'transfer_ref',o.transfer_ref,
   'issue',(select case when d.last_event='stale' then 'unsent' else d.issue end
       from naturecare_private.telecom_dispatch d where d.id=o.id),
   'balance_before',o.balance_before,'balance_after',o.balance_after)
$$;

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
         'issue',(select case when d.last_event='stale' then 'unsent' else d.issue end
            from naturecare_private.telecom_dispatch d where d.id=t.id),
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
      'expires_at',r.expires_at,'price',naturecare_private.telecom_sale(r.service,r.cost,r.bps,r.step),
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

-- Installed older clients strictly reject a whole list with an unknown service.
-- Preserve their original four-service views and keep the held total global.


create or replace function public.telecom_home_v2() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return jsonb_build_object('available',naturecare_private.ledger_balance(a.user_id),
   'held',(select coalesce(sum(price),0) from naturecare_private.telecom_transfers where user_id=a.user_id and status='wait'),
   'tariffs',coalesce((select jsonb_agg(jsonb_build_object('service',t.service,'amount',t.amount,
      'price',naturecare_private.telecom_sale(t.service,t.cost,t.bps,t.step),'version',t.version,'expires_at',t.expires_at)
      order by t.service,t.amount) from naturecare_private.telecom_tariffs t
      join naturecare_private.telecom_providers v on v.id=t.provider_id
      where t.enabled and v.enabled and t.expires_at>statement_timestamp()
        and naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost)),'[]'::jsonb));
end $$;

create or replace function public.telecom_history_v2(p_before bigint default null,p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return (select coalesce(jsonb_agg(naturecare_private.telecom_customer(x) order by x.transfer_no desc),'[]'::jsonb)
   from (select * from naturecare_private.telecom_transfers where user_id=a.user_id
     and (p_before is null or transfer_no<p_before) order by transfer_no desc limit least(100,greatest(1,p_limit))) x);
end $$;

create or replace function public.telecom_home() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return jsonb_build_object('available',naturecare_private.ledger_balance(a.user_id),
   'held',(select coalesce(sum(price),0) from naturecare_private.telecom_transfers where user_id=a.user_id and status='wait'),
   'tariffs',coalesce((select jsonb_agg(jsonb_build_object('service',t.service,'amount',t.amount,
      'price',naturecare_private.telecom_sale(t.service,t.cost,t.bps,t.step),'version',t.version,'expires_at',t.expires_at)
      order by t.service,t.amount) from naturecare_private.telecom_tariffs t
      join naturecare_private.telecom_providers v on v.id=t.provider_id
      where t.service not in ('syriatel_bill','mtn_bill') and t.enabled and v.enabled and t.expires_at>statement_timestamp()
        and naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost)),'[]'::jsonb));
end $$;

create or replace function public.telecom_history(p_before bigint default null,p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor();
begin
 return (select coalesce(jsonb_agg(naturecare_private.telecom_customer(x) order by x.transfer_no desc),'[]'::jsonb)
   from (select * from naturecare_private.telecom_transfers where user_id=a.user_id
     and service not in ('syriatel_bill','mtn_bill')
     and (p_before is null or transfer_no<p_before) order by transfer_no desc limit least(100,greatest(1,p_limit))) x);
end $$;

create or replace function public.telecom_reserve(p_request uuid,p_service text,p_amount bigint,p_phone text,p_version uuid,p_owner uuid)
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
 sale:=naturecare_private.telecom_sale(t.service,t.cost,t.bps,t.step);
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

revoke all on function public.telecom_home(),public.telecom_history(bigint,integer),
 public.telecom_home_v2(),public.telecom_history_v2(bigint,integer) from public,anon,authenticated,service_role;
grant execute on function public.telecom_home(),public.telecom_history(bigint,integer),
 public.telecom_home_v2(),public.telecom_history_v2(bigint,integer) to authenticated;
notify pgrst, 'reload schema';
