-- Isolated financial prototype. Not a production migration and not included in the release chain.
-- Intentionally refuses execution unless the caller explicitly marks a disposable test session.
do $$begin
 if current_setting('naturecare.withdrawal_lab',true) is distinct from 'enabled' then
  raise exception 'This proposal may run only in an explicitly enabled disposable withdrawal lab';
 end if;
end $$;

create table public.cash_withdrawal_requests (
 id uuid primary key, request_no bigint generated always as identity unique,
 membership_id uuid not null references public.marketer_memberships(id),
 marketer_id uuid not null references public.marketers(id),
 area_id uuid not null references public.delivery_areas(id),
 captain_id uuid references public.captains(id),
 amount numeric(12,2) not null check(amount>0 and amount<'Infinity'::numeric),
 currency text not null default 'SYP' check(currency='SYP'),
 status text not null check(status in ('pending','delivered','cancelled')),
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 settled_by uuid, settled_at timestamptz, cancelled_by uuid, cancelled_at timestamptz,
 check((status='delivered')=(settled_by is not null and settled_at is not null)),
 check((status='cancelled')=(cancelled_by is not null and cancelled_at is not null))
);
create index cash_withdrawal_member on public.cash_withdrawal_requests(marketer_id,status);
create index cash_withdrawal_captain on public.cash_withdrawal_requests(captain_id,status);
create index cash_withdrawal_membership on public.cash_withdrawal_requests(membership_id);
create index cash_withdrawal_area on public.cash_withdrawal_requests(area_id);
create table public.cash_withdrawal_receipts (
 request_id uuid primary key references public.cash_withdrawal_requests(id),
 captain_id uuid not null references public.captains(id),
 marketer_id uuid not null references public.marketers(id),
 amount numeric(12,2) not null check(amount>0 and amount<'Infinity'::numeric),
 currency text not null check(currency='SYP'),
 marketer_before numeric(14,2) not null, marketer_after numeric(14,2) not null,
 captain_before numeric(14,2) not null, captain_after numeric(14,2) not null,
 posted_by uuid not null, posted_at timestamptz not null default clock_timestamp(),
 check(marketer_after=marketer_before-amount),
 check(captain_after=captain_before-amount),
 check(marketer_after>=0 and captain_after>=0)
);
create index cash_receipt_marketer on public.cash_withdrawal_receipts(marketer_id,posted_at);
create index cash_receipt_captain on public.cash_withdrawal_receipts(captain_id,posted_at);

-- Read-through adapters: no invented opening balances and no automatic new-profit accrual.
-- These do NOT replace existing operational views. Compatibility/cutover is still required.
create function naturecare_private.cash_marketer_balance(p_marketer uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select balance from public.marketer_balances where marketer_id=p_marketer),0)
 -coalesce((select sum(amount) from public.cash_withdrawal_receipts where marketer_id=p_marketer),0)
$$;
create function naturecare_private.cash_captain_balance(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select balance from public.captain_balances where captain_id=p_captain),0)
 -coalesce((select sum(amount) from public.cash_withdrawal_receipts where captain_id=p_captain),0)
$$;
create function naturecare_private.cash_visible(p_member uuid,p_captain uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.subscription_is_current() and public.owner_runtime_available()
 and (public.is_admin() or p_member=naturecare_private.member_id() or p_captain=public.my_captain_id())
$$;

do $$declare t text;begin
 foreach t in array array['cash_withdrawal_requests','cash_withdrawal_receipts'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('create policy active_subscription on public.%I as restrictive for select to authenticated using((select public.subscription_is_current()))',t);
  execute format('create policy available_runtime on public.%I as restrictive for select to authenticated using((select public.owner_runtime_available()))',t);
 end loop;
end $$;
grant select on public.cash_withdrawal_requests to authenticated;
create policy cash_request_read on public.cash_withdrawal_requests for select to authenticated
 using(naturecare_private.cash_visible(membership_id,captain_id));
create policy cash_receipt_read on public.cash_withdrawal_receipts for select to authenticated
 using(exists(select 1 from public.cash_withdrawal_requests r where r.id=request_id));

-- Physical cash receipts are append-only, even for an administrator through ordinary APIs.
create function naturecare_private.cash_receipt_immutable() returns trigger
language plpgsql set search_path='' as $$begin
 raise exception 'لا تعدل إيصال تسليم نقدي؛ يلزم مسار تسوية مستقل يحفظ الأصل';
end $$;
create trigger cash_receipt_immutable before update or delete on public.cash_withdrawal_receipts
 for each row execute function naturecare_private.cash_receipt_immutable();

create function public.cash_request_withdrawal(p_id uuid,p_area uuid,p_amount numeric) returns uuid
language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships; existing public.cash_withdrawal_requests;
 a public.delivery_areas; cap uuid; available numeric; held numeric;
begin
 if naturecare_private.member_id() is null then raise exception 'يلزم حساب مسوقة بعضوية فعالة'; end if;
 if p_id is null or p_amount is null or p_amount<=0 or p_amount>9999999999.99
  or p_amount<>round(p_amount,2) then raise exception 'أدخل مبلغ سحب صالحاً بدقة العملة'; end if;
 -- Serializes this prototype's request, settlement and cancellation operations.
 -- Production MUST also coordinate every pre-existing ledger writer before activation.
 perform pg_advisory_xact_lock(61375,1);
 select * into m from public.marketer_memberships where id=naturecare_private.member_id();
 select * into existing from public.cash_withdrawal_requests where id=p_id;
 if existing.id is not null then
  if existing.membership_id is distinct from m.id or existing.area_id is distinct from p_area or existing.amount is distinct from p_amount then
   raise exception 'معرف الطلب مستخدم ببيانات أخرى';
  end if;
  return existing.id;
 end if;
 select a1.* into a from public.delivery_areas a1 join public.delivery_provinces p on p.id=a1.province_id
 where a1.id=p_area and a1.active and p.active;
 if a.id is null then raise exception 'اختر منطقة سحب فعالة'; end if;
 select c.id into cap from public.captains c join public.warehouses w on w.id=c.warehouse_id
 where c.id=a.captain_id and c.active;
 available:=naturecare_private.cash_marketer_balance(m.marketer_id);
 select coalesce(sum(amount),0) into held from public.cash_withdrawal_requests
 where marketer_id=m.marketer_id and status='pending';
 if p_amount>available-held then raise exception 'الرصيد المتاح للسحب غير كاف'; end if;
 insert into public.cash_withdrawal_requests(id,membership_id,marketer_id,area_id,captain_id,amount,status,created_by)
 values(p_id,m.id,m.marketer_id,p_area,cap,p_amount,'pending',public.current_business_auth_id());
 return p_id;
end $$;

create function public.cash_deliver_withdrawal(p_id uuid,p_expected_amount numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.cash_withdrawal_requests; receipt public.cash_withdrawal_receipts;
 actor uuid:=public.current_business_auth_id(); cap uuid:=public.my_captain_id();
 mb numeric; cb numeric; other_holds numeric;
begin
 if actor is null or cap is null or not public.subscription_is_current() or not public.owner_runtime_available()
 then raise exception 'يلزم كابتن فعال بجلسة صالحة'; end if;
 perform pg_advisory_xact_lock(61375,1);
 select * into r from public.cash_withdrawal_requests where id=p_id for update;
 if r.id is null or r.captain_id is distinct from cap then raise exception 'طلب القبض غير مسند لك'; end if;
 if p_expected_amount is distinct from r.amount then raise exception 'تغير مبلغ طلب القبض؛ راجع قيمته قبل التسليم'; end if;
 if r.status='delivered' then
  select * into receipt from public.cash_withdrawal_receipts where request_id=r.id;
  if receipt.request_id is null or receipt.amount<>r.amount or receipt.captain_id<>cap
   or receipt.marketer_id<>r.marketer_id then raise exception 'تعارض في إيصال طلب القبض؛ يلزم تدخل الإدارة'; end if;
  return to_jsonb(receipt)-'marketer_before'-'marketer_after';
 end if;
 if r.status<>'pending' then raise exception 'طلب القبض ليس بانتظار التسليم'; end if;
 if not exists(select 1 from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id
  join public.marketers mk on mk.id=m.marketer_id where m.id=r.membership_id
  and m.marketer_id=r.marketer_id and m.status='approved' and t.active and mk.active)
 then raise exception 'عضوية المسوقة غير فعالة'; end if;
 mb:=naturecare_private.cash_marketer_balance(r.marketer_id);
 cb:=naturecare_private.cash_captain_balance(cap);
 select coalesce(sum(amount),0) into other_holds from public.cash_withdrawal_requests
 where marketer_id=r.marketer_id and status='pending' and id<>r.id;
 if mb-r.amount<other_holds then raise exception 'رصيد المسوقة لم يعد يغطي الطلب والحجوزات الأخرى'; end if;
 if cb<r.amount then raise exception 'عهدة الكابتن غير كافية لتسليم هذا الطلب'; end if;
 -- One receipt represents BOTH equal debits. All writes roll back together on any failure.
 insert into public.cash_withdrawal_receipts(request_id,captain_id,marketer_id,amount,currency,
  marketer_before,marketer_after,captain_before,captain_after,posted_by)
 values(r.id,cap,r.marketer_id,r.amount,r.currency,mb,mb-r.amount,cb,cb-r.amount,actor)
 returning * into receipt;
 update public.cash_withdrawal_requests set status='delivered',settled_by=actor,settled_at=receipt.posted_at where id=r.id;
 if naturecare_private.cash_marketer_balance(r.marketer_id)<>receipt.marketer_after
  or naturecare_private.cash_captain_balance(cap)<>receipt.captain_after
 then raise exception 'لم تتطابق الأرصدة؛ ألغيت العملية كاملة'; end if;
 return to_jsonb(receipt)-'marketer_before'-'marketer_after';
end $$;

create function public.cash_assign_withdrawal(p_id uuid,p_captain uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.cash_withdrawal_requests;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 perform pg_advisory_xact_lock(61375,1);
 select * into r from public.cash_withdrawal_requests where id=p_id for update;
 if r.id is null or r.status<>'pending' then raise exception 'طلب القبض ليس بانتظار التسليم'; end if;
 if not exists(select 1 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id
  join public.captains c on c.id=a.captain_id join public.warehouses w on w.id=c.warehouse_id
  where a.id=r.area_id and a.active and p.active and c.active and c.id=p_captain)
 then raise exception 'اربط كابتن المنطقة الفعال ومستودعه أولاً'; end if;
 update public.cash_withdrawal_requests set captain_id=p_captain where id=p_id;
end $$;

create function public.cash_my_wallet() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.marketer_memberships; balance numeric; held numeric;
begin
 select * into m from public.marketer_memberships where id=naturecare_private.member_id();
 if m.id is null then raise exception 'يلزم حساب مسوقة بعضوية فعالة'; end if;
 balance:=naturecare_private.cash_marketer_balance(m.marketer_id);
 select coalesce(sum(amount),0) into held from public.cash_withdrawal_requests
 where marketer_id=m.marketer_id and status='pending';
 return jsonb_build_object('schema',1,'currency','SYP','balance',balance,'reserved',held,'available',balance-held);
end $$;

create function public.cash_requests(p_before bigint default null,p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=public.is_admin(); member uuid:=naturecare_private.member_id(); cap uuid:=public.my_captain_id();
begin
 if not public.subscription_is_current() or not public.owner_runtime_available()
  or not(admin or member is not null or cap is not null) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(v.payload order by v.request_no desc) from (
  select r.request_no,to_jsonb(r)||jsonb_build_object('marketer_name',m.name,
  'marketer_phone',case when admin or cap is not null then m.phone else null end,
  'receipt',case when admin then to_jsonb(p) when cap is not null then to_jsonb(p)-'marketer_before'-'marketer_after'
    else to_jsonb(p)-'captain_before'-'captain_after' end) payload
  from public.cash_withdrawal_requests r join public.marketer_memberships m on m.id=r.membership_id
  left join public.cash_withdrawal_receipts p on p.request_id=r.id
  where (admin or r.membership_id=member or r.captain_id=cap)
   and (p_before is null or r.request_no<p_before)
  order by r.request_no desc limit greatest(1,least(coalesce(p_limit,50),200)))v),'[]'::jsonb);
end $$;

create function public.cash_cancel_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.cash_withdrawal_requests; actor uuid:=public.current_business_auth_id();
begin
 if actor is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'جلسة غير صالحة'; end if;
 perform pg_advisory_xact_lock(61375,1);
 select * into r from public.cash_withdrawal_requests where id=p_id for update;
 if r.id is null or not(public.is_admin() or r.membership_id=naturecare_private.member_id())
 then raise exception 'غير مسموح'; end if;
 if r.status='cancelled' then return; end if;
 if r.status='delivered' then raise exception 'لا يلغى تسليم نقدي؛ يلزم مسار تسوية مستقل'; end if;
 update public.cash_withdrawal_requests set status='cancelled',cancelled_by=actor,cancelled_at=clock_timestamp() where id=r.id;
end $$;

create function public.cash_withdrawal_reconciliation(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r public.cash_withdrawal_requests; p public.cash_withdrawal_receipts; problems text[]:=array[]::text[];
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into r from public.cash_withdrawal_requests where id=p_id;
 if r.id is null then return jsonb_build_object('matched',false,'issues',array['missing_request']); end if;
 select * into p from public.cash_withdrawal_receipts where request_id=p_id;
 if r.status='delivered' and p.request_id is null then problems:=array_append(problems,'missing_receipt'); end if;
 if r.status<>'delivered' and p.request_id is not null then problems:=array_append(problems,'unexpected_receipt'); end if;
 if p.request_id is not null then
  if p.amount<>r.amount or p.currency<>r.currency then problems:=array_append(problems,'amount_or_currency_mismatch'); end if;
  if p.captain_id is distinct from r.captain_id or p.marketer_id<>r.marketer_id then problems:=array_append(problems,'party_mismatch'); end if;
  if p.marketer_after<>p.marketer_before-p.amount or p.captain_after<>p.captain_before-p.amount then problems:=array_append(problems,'balance_mismatch'); end if;
  if p.posted_by is distinct from r.settled_by or p.posted_at is distinct from r.settled_at then problems:=array_append(problems,'posting_reference_mismatch'); end if;
 end if;
 return jsonb_build_object('request_id',r.id,'request_no',r.request_no,'amount',r.amount,
  'currency',r.currency,'status',r.status,'matched',cardinality(problems)=0,
  'issues',problems,'receipt',case when p.request_id is not null then to_jsonb(p) else null end);
end $$;

revoke all on function naturecare_private.cash_marketer_balance(uuid),naturecare_private.cash_captain_balance(uuid),
 naturecare_private.cash_visible(uuid,uuid),naturecare_private.cash_receipt_immutable()
 from public,anon,authenticated;
-- Only the RLS policy helper is callable, without granting direct private-schema access.
grant execute on function naturecare_private.cash_visible(uuid,uuid) to authenticated;
revoke all on function public.cash_request_withdrawal(uuid,uuid,numeric),public.cash_deliver_withdrawal(uuid,numeric),
 public.cash_cancel_withdrawal(uuid),public.cash_withdrawal_reconciliation(uuid),public.cash_assign_withdrawal(uuid,uuid),
 public.cash_my_wallet(),public.cash_requests(bigint,integer) from public,anon;
grant execute on function public.cash_request_withdrawal(uuid,uuid,numeric),public.cash_deliver_withdrawal(uuid,numeric),
 public.cash_cancel_withdrawal(uuid),public.cash_withdrawal_reconciliation(uuid),public.cash_assign_withdrawal(uuid,uuid),
 public.cash_my_wallet(),public.cash_requests(bigint,integer) to authenticated;
