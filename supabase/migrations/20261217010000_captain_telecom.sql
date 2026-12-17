-- Captain purchases increase the amount owed to NatureCare. Never post to the earnings wallet.
begin;
set local lock_timeout='5s';
alter table naturecare_private.telecom_transfers
 add column captain_id uuid references public.captains(id),
 add column custody_currency text,
 add column reversed_at timestamptz,
 drop constraint telecom_transfers_role_check,
 drop constraint telecom_transfers_check3,
 add constraint telecom_book check (
   (role in ('marketer','supervisor') and captain_id is null and custody_currency is null and reversed_at is null
    and balance_after=balance_before-price and balance_after>=0)
   or (role='captain' and captain_id is not null and custody_currency is not null
    and custody_currency in ('ل.س','SYP','ليرة سورية','ل.س.')
    and balance_after=balance_before+price and (reversed_at is not null)=(status in ('reject','refunded'))));
create index telecom_captain_book on naturecare_private.telecom_transfers(captain_id,status) where captain_id is not null;
alter table naturecare_private.custody_entries add column telecom_id uuid references naturecare_private.telecom_transfers(id);
do $$
declare expr text;
begin
 select pg_get_expr(conbin,conrelid) into strict expr from pg_constraint where conrelid='naturecare_private.custody_entries'::regclass
 and conname='custody_entries_kind_check';
 alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check;
 execute format('alter table naturecare_private.custody_entries add constraint custody_entries_kind_check check
  (((%s) and telecom_id is null) or (kind=''telecom'' and telecom_id is not null))',expr);
end $$;
create unique index telecom_custody_once on naturecare_private.custody_entries(telecom_id,(amount>0)) where telecom_id is not null;

create function naturecare_private.telecom_custody() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if (old.captain_id,old.custody_currency,old.reversed_at) is distinct from
      (new.captain_id,new.custody_currency,new.reversed_at) then raise exception 'تغيّر مرجع العهدة'; end if;
   if new.role<>'captain' or new.status=old.status or new.status not in ('reject','refunded') then return new; end if;
   new.reversed_at:=clock_timestamp();
   insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,telecom_id,note)
    values(new.captain_id,new.reversed_at,'telecom',-new.price,new.custody_currency,new.id,
      case when new.status='reject' then 'إلغاء اتصالات #' else 'استرداد اتصالات #' end||new.transfer_no);
 elsif new.role='captain' then
   insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,telecom_id,note)
    values(new.captain_id,new.created_at,'telecom',new.price,new.custody_currency,new.id,'خدمات الاتصالات #'||new.transfer_no);
 end if;
 return new;
end $$;
revoke all on function naturecare_private.telecom_custody() from public,anon,authenticated,service_role;
create trigger telecom_custody_reverse before update on naturecare_private.telecom_transfers
 for each row execute function naturecare_private.telecom_custody();
create trigger telecom_custody_charge after insert on naturecare_private.telecom_transfers
 for each row execute function naturecare_private.telecom_custody();

-- Preserve provider reconciliation, wallet settlement and ACLs. Stop on any missing migration anchor.
create function naturecare_private.tc_patch(fn regprocedure,needle text,replacement text) returns void
language plpgsql set search_path='' as $$
declare src text:=pg_get_functiondef(fn);
begin
 if strpos(src,needle)=0 then raise exception 'Missing telecom migration anchor %: %',fn,needle; end if;
 execute replace(src,needle,replacement);
end $$;
do $patch$
declare f regprocedure;
begin
 foreach f in array array['public.telecom_settle(uuid,uuid,text,text,text)'::regprocedure,
 'naturecare_private.telecom_reverse(uuid,uuid,boolean)'::regprocedure] loop
   perform naturecare_private.tc_patch(f,'if not naturecare_private.ledger_add(o.user_id,',
     'if o.role<>''captain'' and not naturecare_private.ledger_add(o.user_id,');
 end loop;
 perform naturecare_private.tc_patch('public.telecom_panel(uuid,jsonb)', $$'full_name',t.full_name,$$,
   $$'full_name',t.full_name,'role',t.role,$$);
 perform naturecare_private.tc_patch('public.telecom_reserve(uuid,text,bigint,text,uuid,uuid)',
   $$if available<sale then raise exception 'الرصيد المتاح غير كافٍ'; end if;$$,
   $$if available<sale then raise exception 'الرصيد المتاح غير كافٍ'; end if;
 if exists(select from naturecare_private.telecom_transfers x where x.user_id=a.user_id and x.status='wait'
      and x.phone=p_phone and x.service=p_service and x.amount=p_amount) then raise exception 'طلب مطابق قيد المتابعة'; end if;$$);
end $patch$;

-- Active captain, active subscription and current business session. No staff role impersonation.
create function naturecare_private.telecom_driver() returns public.captains
language plpgsql stable security definer set search_path='' as $$
declare c public.captains;
begin
 select * into c from public.captains where id=public.my_captain_id() and active
  and auth_user_id=public.current_business_auth_id();
 if not found then raise exception 'حساب الكابتن غير متاح'; end if;
 return c;
end $$;
revoke all on function naturecare_private.telecom_driver() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.captain_telecom_home_v2()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.captains:=naturecare_private.telecom_driver();
begin
 return jsonb_build_object('available',naturecare_private.custody_balance(a.id),
   'held',(select coalesce(sum(price),0) from naturecare_private.telecom_transfers where captain_id=a.id and user_id=a.auth_user_id and status='wait'),
   'tariffs',coalesce((select jsonb_agg(jsonb_build_object('service',t.service,'amount',t.amount,
      'price',naturecare_private.telecom_sale(t.service,t.cost,t.bps,t.step),'version',t.version,'expires_at',t.expires_at)
      order by t.service,t.amount) from naturecare_private.telecom_tariffs t
      join naturecare_private.telecom_providers v on v.id=t.provider_id
      where naturecare_private.currency_label() in ('ل.س','SYP','ليرة سورية','ل.س.') and t.enabled and v.enabled and t.expires_at>statement_timestamp()
        and naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost)),'[]'::jsonb));
end $function$;


create function public.captain_telecom_status(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.captains:=naturecare_private.telecom_driver();
begin
 return (select naturecare_private.telecom_customer(t) from naturecare_private.telecom_transfers t
   where t.captain_id=a.id and t.user_id=a.auth_user_id and t.request_id=p_request);
end $$;
create function public.captain_telecom_history_v2(p_before bigint default null,p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.captains:=naturecare_private.telecom_driver();
begin
 return (select coalesce(jsonb_agg(naturecare_private.telecom_customer(x) order by x.transfer_no desc),'[]'::jsonb)
   from (select * from naturecare_private.telecom_transfers where captain_id=a.id and user_id=a.auth_user_id
     and (p_before is null or transfer_no<p_before) order by transfer_no desc limit least(100,greatest(1,p_limit))) x);
end $$;
CREATE OR REPLACE FUNCTION public.captain_telecom_refresh_status(p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.captains:=naturecare_private.telecom_driver(); target uuid;
begin
 select d.id into target from naturecare_private.telecom_dispatch d
  join naturecare_private.telecom_transfers t using(id)
  where t.captain_id=a.id and t.user_id=a.auth_user_id and t.request_id=p_request and t.status='wait'
    and d.started_at is not null and d.next_at is not null and d.lease is null
    and (d.refresh_at is null or d.refresh_at<=clock_timestamp()-interval '5 seconds')
  for update of d skip locked;
 if found then
   update naturecare_private.telecom_dispatch set next_at=clock_timestamp(),refresh_at=clock_timestamp() where id=target;
   perform naturecare_private.telecom_wake();
 end if;
 return public.captain_telecom_status(p_request);
end $function$;

CREATE OR REPLACE FUNCTION public.captain_telecom_reserve(p_request uuid, p_service text, p_amount bigint, p_phone text, p_version uuid, p_owner uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.captains:=naturecare_private.telecom_driver(); o naturecare_private.telecom_transfers;
 t naturecare_private.telecom_tariffs; v naturecare_private.telecom_providers; available numeric; pending numeric; sale bigint;
begin
 if p_owner is distinct from a.auth_user_id then raise exception 'تغيّر الحساب، أعيدي مراجعة الطلب'; end if;
 p_phone:=naturecare_private.require_syrian_mobile(p_phone);
 if p_request is null or p_version is null or coalesce(p_phone,'') !~ '^09[0345689][0-9]{7}$'
   then raise exception 'تحققي من الرقم وأعيدي مراجعة الطلب'; end if;

 perform pg_advisory_xact_lock(61372,hashtext(a.auth_user_id::text));
 select * into o from naturecare_private.telecom_transfers where captain_id=a.id and user_id=a.auth_user_id and request_id=p_request;
 if found then
   if (o.service,o.amount,o.phone,o.version) is distinct from (p_service,p_amount,p_phone,p_version)
     then raise exception 'مرجع العملية مستخدم لبيانات مختلفة'; end if;
   return naturecare_private.telecom_customer(o);
 end if;
 if exists(select from naturecare_private.telecom_transfers x where x.user_id=a.auth_user_id and x.status='wait'
      and x.phone=p_phone and x.service=p_service and x.amount=p_amount) then raise exception 'طلب مطابق قيد المتابعة'; end if;
 perform pg_advisory_xact_lock_shared(61373,386);
 select * into t from naturecare_private.telecom_tariffs where service=p_service and amount=p_amount for share;
 if not found or not t.enabled or t.version<>p_version then raise exception 'تغيّر العرض، راجعي السعر قبل التأكيد'; end if;
 select * into v from naturecare_private.telecom_providers where id=t.provider_id for update;
 if not found or not v.enabled or t.expires_at<=clock_timestamp()
   or naturecare_private.telecom_ready(v.id,t.service,t.amount,t.cost) is not true then raise exception 'الخدمة غير متاحة أو انتهى السعر، حدّثي العروض'; end if;
 sale:=naturecare_private.telecom_sale(t.service,t.cost,t.bps,t.step);
 perform 1 from public.captains where id=a.id and active and auth_user_id=p_owner for update;
 if not found or naturecare_private.currency_label() not in ('ل.س','SYP','ليرة سورية','ل.س.') then
   raise exception 'الخدمة غير متاحة حالياً'; end if;
 available:=naturecare_private.custody_balance(a.id);

 if v.mode='prepaid' then
   select coalesce(sum(cost),0) into pending from naturecare_private.telecom_transfers
     where provider_id=v.id and status='wait';
   if pending+t.cost > -naturecare_private.telecom_due(v.id) then raise exception 'الخدمة غير متاحة حالياً'; end if;
 end if;
 insert into naturecare_private.telecom_transfers(request_id,user_id,role,full_name,service,provider_id,amount,phone,
   cost,bps,step,price,version,balance_before,balance_after,captain_id,custody_currency)
 values(p_request,a.auth_user_id,'captain',a.name,t.service,v.id,t.amount,p_phone,t.cost,t.bps,t.step,sale,t.version,available,available+sale,a.id,naturecare_private.currency_label())
 returning * into o;
 return naturecare_private.telecom_customer(o);
end $function$;


revoke all on function public.captain_telecom_home_v2(),public.captain_telecom_history_v2(bigint,integer),
 public.captain_telecom_status(uuid),public.captain_telecom_refresh_status(uuid),
 public.captain_telecom_reserve(uuid,text,bigint,text,uuid,uuid) from public,anon,service_role;
grant execute on function public.captain_telecom_home_v2(),public.captain_telecom_history_v2(bigint,integer),
 public.captain_telecom_status(uuid),public.captain_telecom_refresh_status(uuid),
 public.captain_telecom_reserve(uuid,text,bigint,text,uuid,uuid) to authenticated;

-- The operational balance is derived independently of the cash log.
create function public.captain_telecom_due(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() or public.my_captain_id()=p_captain or current_setting('role',true)='service_role'
   or (session_user in ('postgres','supabase_admin') and current_setting('role',true)='none') then
   (select coalesce(sum(t.price),0) from naturecare_private.telecom_transfers t
      where t.captain_id=p_captain and t.status in ('wait','accept')) else 0 end
$$;
revoke all on function public.captain_telecom_due(uuid) from public,anon;
grant execute on function public.captain_telecom_due(uuid) to authenticated,service_role;
do $patch$
declare src text:=pg_get_viewdef('public.captain_balances'::regclass,true); f regprocedure;
begin
 if strpos(src,' AS balance')=0 then raise exception 'Missing captain balance'; end if;
 execute 'create or replace view public.captain_balances with (security_invoker=true) as '||
   replace(src,' AS balance',' + public.captain_telecom_due(id) AS balance');
 f:='naturecare_private.custody_audit_snapshot()'::regprocedure;
 perform naturecare_private.tc_patch(f,$$),
expected as materialized($$, $$ union all
 select t.captain_id,'telecom',t.id::text,t.custody_currency,t.price,jsonb_build_object('transfer_no',t.transfer_no)
 from naturecare_private.telecom_transfers t where t.captain_id is not null
 union all
 select t.captain_id,'telecom_reverse',t.id::text,t.custody_currency,-t.price,jsonb_build_object('transfer_no',t.transfer_no)
 from naturecare_private.telecom_transfers t where t.captain_id is not null and t.reversed_at is not null
),
expected as materialized($$);
 perform naturecare_private.tc_patch(f,$$when kind='incentive_offset' then 'incentive'$$,
  $$when kind='telecom' then case when amount>0 then 'telecom' else 'telecom_reverse' end when kind='incentive_offset' then 'incentive'$$);
 perform naturecare_private.tc_patch(f,$$when kind='incentive_offset' then incentive_entry_id::text$$,
  $$when kind='telecom' then telecom_id::text when kind='incentive_offset' then incentive_entry_id::text$$);
 perform naturecare_private.tc_patch('public.captain_custody_entry(bigint)', $$elsif result->>'kind'='incentive_offset' then$$,
  $$elsif result->>'kind'='telecom' then
    result:=result||jsonb_build_object('why',result->>'note');
    elsif result->>'kind'='incentive_offset' then$$);
 perform naturecare_private.tc_patch('public.captain_account_overview(date,date)', $$'reward_delivery_fees', fees,$$,
   $$'telecom',coalesce((select sum(amount) from e where kind='telecom'),0),'reward_delivery_fees', fees,$$);
 perform naturecare_private.tc_patch('naturecare_private.rebuild_custody()', 'return (select count(*)::integer from naturecare_private.custody_entries);',
  $$insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,telecom_id,note,source)
    select captain_id,created_at,'telecom',price,custody_currency,id,'خدمات الاتصالات #'||transfer_no,'backfill'
     from naturecare_private.telecom_transfers where captain_id is not null
    union all
    select captain_id,reversed_at,'telecom',-price,custody_currency,id,
     case when status='reject' then 'إلغاء اتصالات #' else 'استرداد اتصالات #' end||transfer_no,'backfill'
     from naturecare_private.telecom_transfers where reversed_at is not null;
    return (select count(*)::integer from naturecare_private.custody_entries);$$);
end $patch$;
drop function naturecare_private.tc_patch(regprocedure,text,text);
alter function naturecare_private.custody_title(text) rename to custody_title_before_telecom;
create function naturecare_private.custody_title(p_kind text) returns text language sql immutable set search_path='' as $$
 select case when p_kind='telecom' then 'خدمات الاتصالات' else naturecare_private.custody_title_before_telecom(p_kind) end
$$;
revoke all on function naturecare_private.custody_title(text) from public,anon,authenticated;
alter function naturecare_private.round_summary(uuid,timestamptz,timestamptz) rename to round_summary_before_telecom;
create function naturecare_private.round_summary(p_captain uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_set(naturecare_private.round_summary_before_telecom(p_captain,p_from,p_to),'{money,telecom}',
   to_jsonb(coalesce((select sum(amount) from naturecare_private.custody_entries
    where captain_id=p_captain and at>=p_from and at<p_to and kind='telecom'),0)))
$$;
revoke all on function naturecare_private.round_summary(uuid,timestamptz,timestamptz) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
