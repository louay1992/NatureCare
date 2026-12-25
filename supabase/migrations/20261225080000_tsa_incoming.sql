-- One treasury for deposits, captain remittances and sales. Installation changes no live routing.
-- No dynamic string from a caller is used as SQL. No client can create an observation.
create table naturecare_private.tsa_settings (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 wallet text check(wallet ~ '^[A-Za-z0-9_-]{16,128}$'),
 auto_limit numeric(14,2) not null default 0 check(auto_limit>=0),
 last_ok timestamptz, next_at timestamptz, gap_since timestamptz, last_error text,
 previous_ids text[] not null default '{}', lease uuid, lease_until timestamptz,
 check(not enabled or wallet is not null)
);
insert into naturecare_private.tsa_settings default values;

create table naturecare_private.tsa_intents (
 id uuid primary key, actor uuid not null,
 kind text not null check(kind in ('deposit','captain','sale')),
 amount numeric(14,2) not null check(amount between 0.01 and 9999999999.99),
 scope text not null default 'delivery' check(scope in ('delivery','shipping')), order_id uuid,
 wallet text not null, code text not null unique, target jsonb not null,
 created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null default clock_timestamp()+interval '1 day',
 status text not null default 'pending' check(status in ('pending','review','paid','cancelled','expired')),
 reason text, claim text check(claim ~ '^[0-9]{1,32}$'), lookup_at timestamptz, attempts integer not null default 0,
 tx text, paid_at timestamptz, receipt jsonb,
 check((kind='sale')=(order_id is not null)),
 check((status='paid')=(tx is not null) and (status='paid')=(paid_at is not null)),
 unique(wallet,tx)
);
create unique index tsa_one_order on naturecare_private.tsa_intents(order_id) where status in ('pending','review','paid') and kind='sale';
create unique index tsa_one_request on naturecare_private.tsa_intents(actor,kind,scope) where status in ('pending','review') and kind<>'sale';
create index tsa_actor_history on naturecare_private.tsa_intents(actor,created_at desc);
create index tsa_pending on naturecare_private.tsa_intents(wallet,amount,expires_at) where status in ('pending','review');
create index tsa_queue on naturecare_private.tsa_intents(status,created_at desc);
create index tsa_claim on naturecare_private.tsa_intents(wallet,claim) where claim is not null;
create table naturecare_private.tsa_incoming (
 wallet text not null, tx text not null check(tx ~ '^[0-9]{1,32}$'),
 sender text not null, amount numeric(14,2) not null check(amount>0), currency text not null,
 note text not null, happened_at timestamptz not null, observed_at timestamptz not null default clock_timestamp(),
 used_by uuid unique references naturecare_private.tsa_intents(id), reason text,
 primary key(wallet,tx)
);
create index tsa_incoming_time on naturecare_private.tsa_incoming(observed_at desc);
create index tsa_incoming_code on naturecare_private.tsa_incoming(wallet,note);
create table naturecare_private.tsa_senders (
 kind text not null check(kind in ('captain','deposit')),subject uuid not null, sender text not null check(sender ~ '^[A-Za-z0-9_-]{16,128}$'),
 personal boolean not null check(personal), verified_by uuid not null, verified_at timestamptz not null default clock_timestamp(),
 primary key(kind,subject,sender)
);
create unique index tsa_one_identity on naturecare_private.tsa_senders(sender) where personal;
create unique index tsa_one_primary on naturecare_private.tsa_senders(kind,subject);
create unique index tsa_distinct_personal on naturecare_private.tsa_intents((target->>'personal_sender'),amount)
 where status in ('pending','review') and target ? 'personal_sender';
create table naturecare_private.tsa_links (
 captain uuid primary key references public.captains(id), actor uuid not null, sender text not null check(sender ~ '^[A-Za-z0-9_-]{16,128}$'),
 requested_at timestamptz not null default clock_timestamp(), request_id uuid unique not null default gen_random_uuid()
);
alter table naturecare_private.tsa_links enable row level security;
revoke all on naturecare_private.tsa_links from public,anon,authenticated,service_role;
create table naturecare_private.tsa_audit (
 seq bigint generated always as identity primary key, at timestamptz not null default clock_timestamp(),
 actor uuid, action text not null, details jsonb not null
);
alter table naturecare_private.tsa_settings enable row level security;
alter table naturecare_private.tsa_intents enable row level security;
alter table naturecare_private.tsa_incoming enable row level security;
alter table naturecare_private.tsa_senders enable row level security;
alter table naturecare_private.tsa_audit enable row level security;
revoke all on naturecare_private.tsa_settings,naturecare_private.tsa_intents,naturecare_private.tsa_incoming,
 naturecare_private.tsa_senders,naturecare_private.tsa_audit from public,anon,authenticated,service_role;

create function naturecare_private.tsa_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled and last_ok>now()-interval '3 minutes' and gap_since is null and last_error is null
 from naturecare_private.tsa_settings where id),false)
$$;

create function naturecare_private.tsa_view(i naturecare_private.tsa_intents) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',i.id,'kind',i.kind,'order_id',i.order_id,'scope',i.scope,'code',case when i.target ? 'personal_sender' then '' else i.code end,
 'source',i.target->>'source','amount',i.amount,
 'delayed',i.status='pending' and not naturecare_private.tsa_enabled(),'wallet',i.wallet,'currency','SYP','created_at',i.created_at,'expires_at',i.expires_at,'paid_at',i.paid_at,
 'status',i.status,'tx',i.tx,'receipt',i.receipt,'forgot',i.claim is not null)
$$;

create function naturecare_private.tsa_allowed(i naturecare_private.tsa_intents) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if i.kind='sale' then return coalesce(naturecare_private.tsa_sale_access(i.order_id),false); end if;
 return coalesce(i.actor=auth.uid() and
  case when i.kind='captain' then public.my_captain_id()=(i.target->>'subject')::uuid
   else naturecare_private.member_id()=(i.target->>'membership_id')::uuid end,false);
end $$;

create function public.tsa_payment(p_action text,p_input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); key_id uuid:=(p_input->>'id')::uuid; sale uuid:=(p_input->>'order_id')::uuid;
 k text:=p_input->>'kind'; sc text:=coalesce(p_input->>'scope','delivery'); value numeric; x text;
 s naturecare_private.tsa_settings; i naturecare_private.tsa_intents; items jsonb;
begin
 if me is null or public.current_business_auth_id() is distinct from me or not coalesce(public.subscription_is_current() and public.owner_runtime_available(),false)
 then raise exception 'سجّل الدخول للمتابعة'; end if;
 if p_action='link' then
  x:=btrim(p_input->>'sender');
  if x is null or x !~ '^[A-Za-z0-9_-]{16,128}$' or exists(select from naturecare_private.tsa_settings where wallet=x)
    then raise exception 'راجِع عنوان محفظتك الشخصية'; end if;
  insert into naturecare_private.tsa_links(captain,actor,sender)
   select c.id,me,x from public.captains c where c.id=public.my_captain_id() and c.auth_user_id=me and c.active
   on conflict(captain) do update set sender=excluded.sender,actor=excluded.actor,
    requested_at=clock_timestamp(),request_id=gen_random_uuid();
  if not found then raise exception 'هذا الطلب للكابتن فقط'; end if;
  return jsonb_build_object('requested',true);
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(naturecare_private.tsa_view(v)), '[]') into items from (
    select t.* from naturecare_private.tsa_intents t where t.actor=me and naturecare_private.tsa_allowed(t)
    order by (t.status in ('pending','review')) desc,t.created_at desc limit 30) v;
  return jsonb_build_object('enabled',naturecare_private.tsa_enabled(),'items',items,
    'courier_open',exists(select from naturecare_private.invest_deposits d where d.user_id=me
      and d.channel='captain_cash' and d.status='pending' and d.financial_member is not null));
 end if;
 if p_action='get' then
  select t.* into i from naturecare_private.tsa_intents t
   where (case when key_id is not null then t.id=key_id else t.order_id=sale end)
     and naturecare_private.tsa_allowed(t) order by t.created_at desc limit 1;
  if not found then return null; end if;
  return naturecare_private.tsa_view(i);
 end if;
 if key_id is null then raise exception 'مرجع الطلب مطلوب'; end if;
 if p_action='create' then
  value:=(p_input->>'amount')::numeric;
  if k is null or k not in ('deposit','captain','sale') or (k='sale')<>(sale is not null)
    or value is null or value not between 0.01 and 9999999999.99 or value<>round(value,2)
    or sc not in ('delivery','shipping') or (k<>'captain' and sc<>'delivery')
   then raise exception 'راجع بيانات الدفعة والمبلغ'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tsa:'||coalesce(sale::text,me::text||k||sc),0));
  select * into i from naturecare_private.tsa_intents t where t.id=key_id
    or (k='sale' and t.order_id=sale and t.status in ('pending','review','paid'))
    or (k<>'sale' and t.actor=me and t.kind=k and t.scope=sc and t.status in ('pending','review'))
    order by (t.id=key_id) desc limit 1;
  if found then
   if naturecare_private.tsa_allowed(i) is not true or i.kind<>k or i.scope<>sc or i.order_id is distinct from sale or i.amount<>value or (k='captain' and i.target->>'source' is distinct from coalesce(p_input->>'source','personal'))
   then raise exception 'راجع الطلب السابق قبل إنشاء دفعة جديدة'; end if;
   return naturecare_private.tsa_view(i);
  end if;
  select * into strict s from naturecare_private.tsa_settings where id for share;
  if not naturecare_private.tsa_enabled() then raise exception 'استقبال حوالات شام كاش متوقف مؤقتاً'; end if;
  i.id:=key_id; i.actor:=me; i.kind:=k; i.amount:=value; i.scope:=sc; i.order_id:=sale; i.wallet:=s.wallet;
  i.code:='NC-'||upper(left(replace(gen_random_uuid()::text,'-',''),16));
  i.status:='pending'; i.created_at:=clock_timestamp(); i.expires_at:=i.created_at+interval '1 day'; i.attempts:=0;
  i.target:=naturecare_private.tsa_reserve(i);
  if k='captain' then
   select sender into x from naturecare_private.tsa_senders
    where kind=k and subject=(i.target->>'subject')::uuid and personal for share;
   if x is null or x=s.wallet then raise exception 'وثّق محفظتك الشخصية أولاً'; end if;
   if coalesce(p_input->>'source','personal')='personal' then
    if exists(select from naturecare_private.tsa_intents t where t.target->>'personal_sender'=x
      and t.amount=value and t.status in ('pending','review')) then raise exception 'لديك دفعة شخصية بالقيمة نفسها'; end if;
    i.target:=i.target||jsonb_build_object('source','personal','personal_sender',x);
   elsif p_input->>'source'='other' then
    i.target:=i.target||jsonb_build_object('source','other');
   else raise exception 'حدّد محفظة التحويل'; end if;
  end if;
  insert into naturecare_private.tsa_intents select i.*;
  return naturecare_private.tsa_view(i);
 end if;
 select * into i from naturecare_private.tsa_intents where id=key_id for update;
 if not found or naturecare_private.tsa_allowed(i) is not true then raise exception 'الطلب غير متاح'; end if;
 if i.status<>'pending' then return naturecare_private.tsa_view(i); end if;
 if p_action='forgot' then
  if i.target ? 'personal_sender' then raise exception 'تُطابق الدفعة الشخصية تلقائياً'; end if;
  x:=translate(btrim(p_input->>'tx'),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789');
  if x is null or x !~ '^[0-9]{1,32}$' then raise exception 'تحقّق من رقم العملية'; end if;
  if i.claim is not null and i.claim<>x then raise exception 'رقم العملية قيد التحقق. راجع الإدارة لتصحيحه'; end if;
  if i.claim is null then
   update naturecare_private.tsa_intents set claim=x,lookup_at=clock_timestamp() where id=i.id returning * into i;
  end if;
 elsif p_action='cancel' then
  if i.claim is not null or exists(select from naturecare_private.tsa_incoming where wallet=i.wallet and (note=i.code or
   (sender=i.target->>'personal_sender' and note='' and amount=i.amount and happened_at between date_trunc('second',i.created_at) and i.expires_at)))
   then raise exception 'الدفعة قيد التحقق، لا تُعد التحويل'; end if;
  perform naturecare_private.tsa_release(i);
  update naturecare_private.tsa_intents set status='cancelled' where id=i.id returning * into i;
 else raise exception 'إجراء غير متاح'; end if;
 return naturecare_private.tsa_view(i);
end $$;

-- Serialize manual and automatic evidence consumption in the same order. No claim itself reserves a transfer.
create function naturecare_private.tsa_match(p_wallet text,p_tx text,p_manual uuid default null,p_reason text default null)
 returns text language plpgsql security definer set search_path='' as $$
declare r naturecare_private.tsa_incoming; i naturecare_private.tsa_intents; s naturecare_private.tsa_settings;
 why text; slip jsonb; manual boolean:=p_manual is not null; qualified boolean:=false;
begin
 select * into strict s from naturecare_private.tsa_settings where id for share;
 select * into strict r from naturecare_private.tsa_incoming where wallet=p_wallet and tx=p_tx for update;
 if r.used_by is not null then
  if manual and p_manual<>r.used_by then raise exception 'اعتُمدت الحوالة لطلب آخر'; end if;
  return 'paid';
 end if;
 if s.wallet is distinct from r.wallet or r.reason='conflict' then raise exception 'راجع سجل الحوالة في شام كاش'; end if;
 if manual then
  perform owner_private.require_owner_mfa();
  if coalesce(length(btrim(p_reason)),0) not between 8 and 350 then raise exception 'دوّن دليل التحقق المستقل'; end if;
  select * into i from naturecare_private.tsa_intents where id=p_manual and wallet=r.wallet for update;
  if not found or i.status not in ('pending','review') or
   (r.note<>i.code and not (r.note='' and (i.claim is not distinct from r.tx or coalesce(i.target->>'personal_sender'=r.sender,false))))
   then raise exception 'لا يطابق المرجع هذا الطلب'; end if;
 elsif r.note<>'' then
  select * into i from naturecare_private.tsa_intents where wallet=r.wallet and code=r.note for update;
 else
  -- Only a previously verified address with a claim or a specific personal remittance can match an empty note.
  select t.* into i from naturecare_private.tsa_intents t
   join naturecare_private.tsa_senders a on a.kind=t.kind and a.subject=(t.target->>'subject')::uuid and a.sender=r.sender
   where a.personal and a.verified_at<=t.created_at and t.wallet=r.wallet and t.status='pending'
   and ((t.kind='deposit' and t.claim=r.tx) or (t.kind='captain' and t.target->>'personal_sender'=r.sender))
   and t.amount=r.amount and r.happened_at between date_trunc('second',t.created_at) and t.expires_at
   limit 1 for update of t;
 end if;
 if i.id is null or i.status not in ('pending','review') then
  update naturecare_private.tsa_incoming set reason=case when i.id is not null then 'additional'
     when r.note='' then 'no_code' else 'unknown_code' end where wallet=p_wallet and tx=p_tx;
  return 'unmatched';
 end if;
 if r.currency<>'SYP' or r.amount<>i.amount then why:='amount';
 elsif r.happened_at not between date_trunc('second',i.created_at) and i.expires_at or r.happened_at>clock_timestamp()+interval '1 minute' then why:='time';
 elsif i.kind='captain' and i.target->>'source'='personal' and
   (r.sender is distinct from i.target->>'personal_sender' or r.note<>'' or not exists(
     select from naturecare_private.tsa_senders a where a.kind=i.kind and a.subject=(i.target->>'subject')::uuid
     and a.sender=r.sender and a.personal and a.verified_at<=i.created_at)) then why:='sender';
 elsif not manual then
  if i.status='review' then why:=coalesce(i.reason,'review');
  elsif i.claim is not null and i.claim<>r.tx then why:='other_tx';
  elsif r.note='' and (select count(*) from naturecare_private.tsa_intents t where
    t.wallet=p_wallet and t.amount=r.amount and t.status in ('pending','review') and
    r.happened_at between date_trunc('second',t.created_at) and t.expires_at)>1 then why:='ambiguous';
  elsif not s.enabled or s.gap_since is not null or i.amount>s.auto_limit then why:='verify';
  end if;
 end if;
 if why is null then
  begin
   slip:=naturecare_private.tsa_settle(i,r.tx);
   if slip is null then raise exception 'missing receipt'; end if;
   update naturecare_private.tsa_intents set status='paid',tx=r.tx,paid_at=clock_timestamp(),receipt=slip,reason=null where id=i.id;
   update naturecare_private.tsa_incoming set used_by=i.id,reason=null where wallet=p_wallet and tx=p_tx;
   insert into naturecare_private.tsa_audit(actor,action,details)
    values(case when manual then auth.uid() end,case when manual then 'approve' else 'match' end,
      jsonb_build_object('id',i.id,'tx',p_tx,'reason',p_reason));
   return 'paid';
  exception when others then
   -- Roll the entire settlement subtransaction back before recording a review.
   why:='target';
  end;
 end if;
 if manual then raise exception 'تعارضت الحوالة أو حالة الطلب مع شروط التسوية. لم تُعتمد'; end if;
 update naturecare_private.tsa_intents set status='review',reason=why where id=i.id;
 update naturecare_private.tsa_incoming set reason=why where wallet=p_wallet and tx=p_tx;
 return 'review';
end $$;

create function naturecare_private.tsa_observe(p_wallet text,p_row jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare r naturecare_private.tsa_incoming; x text:=p_row->>'tx'; a numeric:=(p_row->>'amount')::numeric;
begin
 perform 1 from naturecare_private.tsa_settings where id for share;
 if a is null or a not between 0.01 and 999999999999.99 or a<>round(a,2)
  or length(p_row->>'note')>256 or length(p_row->>'sender')>128 or length(p_row->>'currency')>12
  or not isfinite((p_row->>'at')::timestamptz)
  then raise exception 'invalid observation'; end if;
 insert into naturecare_private.tsa_incoming(wallet,tx,sender,amount,currency,note,happened_at)
  values(p_wallet,x,p_row->>'sender',a,p_row->>'currency',p_row->>'note',(p_row->>'at')::timestamptz)
  on conflict(wallet,tx) do nothing;
 select * into strict r from naturecare_private.tsa_incoming where wallet=p_wallet and tx=x for update;
 if (r.amount,r.note,r.sender,r.currency,r.happened_at) is distinct from
    (a,p_row->>'note',p_row->>'sender',p_row->>'currency',(p_row->>'at')::timestamptz) then
  update naturecare_private.tsa_incoming set reason='conflict' where wallet=p_wallet and tx=x;
  update naturecare_private.tsa_settings set gap_since=coalesce(gap_since,clock_timestamp()) where id;
  return 'conflict';
 end if;
 if r.reason='conflict' then return 'conflict'; end if;
 return naturecare_private.tsa_match(p_wallet,x);
end $$;

-- Nonces never reach the apps. pg_net delivers them after commit and the worker redeems each once.
alter table naturecare_private.tsa_settings add column nonce uuid, add column nonce_until timestamptz;
create function naturecare_private.tsa_tick() returns boolean language plpgsql security definer set search_path='' as $$
declare endpoint text; ticket uuid:=gen_random_uuid();
begin
 if not exists(select from naturecare_private.tsa_settings where enabled and coalesce(next_at,'-infinity')<=now()
    and coalesce(lease_until,'-infinity')<=now() and coalesce(nonce_until,'-infinity')<=now()) then return false; end if;
 if to_regclass('vault.decrypted_secrets') is null then return false; end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict endpoint using 'tsa_project_url';
 if coalesce(endpoint,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' then return false; end if;
 update naturecare_private.tsa_settings set nonce=ticket,nonce_until=clock_timestamp()+interval '27 seconds'
  where id and enabled and coalesce(nonce_until,'-infinity')<=clock_timestamp();
 if not found then return false; end if;
 perform net.http_post(url:=endpoint||'/functions/v1/tsa-incoming',body:='{}'::jsonb,
   headers:=jsonb_build_object('Content-Type','application/json','x-tsa-ticket',ticket),timeout_milliseconds:=45000);
 return true;
exception when others then return false;
end $$;

create function public.tsa_take(p_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s naturecare_private.tsa_settings; jobs jsonb;
begin
 update naturecare_private.tsa_settings set nonce=null,nonce_until=null,lease=gen_random_uuid(),
   lease_until=clock_timestamp()+interval '55 seconds',next_at=clock_timestamp()+interval '30 seconds'
  where id and enabled and nonce=p_ticket and nonce_until>=clock_timestamp()
  and coalesce(next_at,'-infinity')<=clock_timestamp() and coalesce(lease_until,'-infinity')<=clock_timestamp() returning * into s;
 if not found then return null; end if;
 select coalesce(jsonb_agg(q.claim),'[]') into jobs from (
   select distinct claim from naturecare_private.tsa_intents where wallet=s.wallet and status='pending'
    and claim is not null and lookup_at<=clock_timestamp() order by claim limit 5) q;
 return jsonb_build_object('wallet',s.wallet,'lease',s.lease,'claims',jobs);
end $$;

create function public.tsa_finish(p_lease uuid,p_data jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare s naturecare_private.tsa_settings; e jsonb; ids text[]; i naturecare_private.tsa_intents;
begin
 select * into s from naturecare_private.tsa_settings where id and enabled and lease=p_lease and lease_until>clock_timestamp() for update;
 if not found then return false; end if;
 update naturecare_private.tsa_settings set lease=null,lease_until=null where id;
 if p_data->>'error' is not null then
  update naturecare_private.tsa_settings set last_error=case when p_data->>'error' in ('config','provider','limited','shape','timeout')
    then p_data->>'error' else 'provider' end,
   next_at=greatest(next_at,clock_timestamp()+make_interval(secs=>least(86400,greatest(30,(p_data->>'retry')::int)))) where id;
  return true;
 end if;
 if p_data->>'wallet' is distinct from s.wallet or jsonb_typeof(p_data->'rows') is distinct from 'array' then raise exception 'wrong wallet'; end if;
 select coalesce(array_agg(x->>'tx'),'{}') into ids from jsonb_array_elements(p_data->'rows') x;
 -- A full page without overlap, or disappearing history: quarantine before any posting in this batch.
 if (cardinality(s.previous_ids)>0 and not (s.previous_ids && ids))
    or (cardinality(s.previous_ids)=0 and cardinality(ids)>=50 and exists(select from naturecare_private.tsa_intents where status='pending')) then
  update naturecare_private.tsa_settings set gap_since=coalesce(gap_since,s.last_ok,clock_timestamp()) where id;
 end if;
 update naturecare_private.tsa_settings set previous_ids=ids,last_ok=clock_timestamp(),last_error=null where id;
 for e in select value from jsonb_array_elements(p_data->'rows') loop
  -- A blank note needs a completed find_tx, never just a matching amount.
  if e->>'note'='' and exists(select from naturecare_private.tsa_intents t
       where t.wallet=s.wallet and t.claim=e->>'tx' and t.status='pending') then continue; end if;
  -- Multiple inbound transaction IDs for one code are not an automatic choice.
  if e->>'note'<>'' and exists(select from jsonb_array_elements(p_data->'rows') x
      where x->>'note'=e->>'note' and x->>'tx'<>e->>'tx') then
    update naturecare_private.tsa_intents set status='review',reason='ambiguous'
      where wallet=s.wallet and code=e->>'note' and status='pending';
  end if;
  -- Do not import older personal history into the console on connection.
  if exists(select from naturecare_private.tsa_intents t where t.wallet=s.wallet and
    (t.code=e->>'note' or t.claim=e->>'tx' or (t.status in ('pending','review') and
       (e->>'at')::timestamptz>=date_trunc('second',t.created_at) and t.amount=(e->>'amount')::numeric))) then
   perform naturecare_private.tsa_observe(s.wallet,e);
  end if;
 end loop;
 for e in select value from jsonb_array_elements(p_data->'lookups') loop
  if e->'row' is not null and jsonb_typeof(e->'row')='object' and e->'row'->>'tx'=e->>'tx' then
   perform naturecare_private.tsa_observe(s.wallet,e->'row');
  end if;
  update naturecare_private.tsa_intents set attempts=attempts+1,
   status=case when e->'row'->>'tx' is not null or attempts>=9 then 'review' else 'pending' end,
   reason=case when e->'row'->>'tx' is not null then 'no_code' when attempts>=9 then 'not_found' end,
   lookup_at=clock_timestamp()+interval '60 seconds'
   where wallet=s.wallet and claim=e->>'tx' and status='pending';
 end loop;
 -- Expire only with a fresh, continuous history and a grace window. Never release a disputed reservation.
 if not exists(select from naturecare_private.tsa_settings where gap_since is not null) then
  for i in select * from naturecare_private.tsa_intents where wallet=s.wallet and status='pending'
    and claim is null and expires_at<clock_timestamp()-interval '1 hour' limit 30 for update skip locked loop
   perform naturecare_private.tsa_release(i);
   update naturecare_private.tsa_intents set status='expired' where id=i.id;
  end loop;
 end if;
 return true;
end $$;

create function public.owner_tsa(p_action text default 'list',p_input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare s naturecare_private.tsa_settings; i naturecare_private.tsa_intents; reason text:=btrim(p_input->>'reason');
 page_num int:=greatest(0,least(10000,(coalesce(p_input->>'page','0'))::int)); rows_json jsonb; v text;
begin
 perform owner_private.require_owner_mfa();
 select * into strict s from naturecare_private.tsa_settings where id for update;
 if p_action='configure' then
  -- The settlement wallet is provisioned server-side and cannot be replaced from the web.
  if s.wallet is null then raise exception 'اربط محفظة الاستلام المخصصة من إعدادات الخادم أولاً'; end if;
  if (p_input->>'auto_limit')::numeric not between 0 and 9999999999.99 then raise exception 'راجع حد المراجعة'; end if;
  if not (p_input->>'enabled')::boolean and (exists(select from naturecare_private.tsa_intents where status in ('pending','review'))
     or exists(select from public.orders where tsa_managed and payment_status<>'paid' and status not in ('delivered','cancelled','returned')))
    then raise exception 'راجع الدفعات المفتوحة قبل إيقاف المتابعة'; end if;
  update naturecare_private.tsa_settings set enabled=(p_input->>'enabled')::boolean,auto_limit=(p_input->>'auto_limit')::numeric
    where id returning * into s;
 elsif p_action='refresh' then
  if not naturecare_private.tsa_tick() then raise exception 'انتظر الموعد التالي أو تحقق من إعدادات الربط'; end if;
 elsif p_action='reconcile' then
  if s.gap_since is null or coalesce(length(reason),0) not between 8 and 350 or s.last_ok is null or s.last_ok<s.gap_since
    then raise exception 'انتظر قراءة سليمة ودوّن مرجع كشف الفترة'; end if;
  update naturecare_private.tsa_settings set gap_since=null where id;
 elsif p_action in ('verify_wallet','decline_wallet') then
  if coalesce(length(reason),0) not between 8 and 350 then raise exception 'دوّن دليل التحقق من ملكية المحفظة'; end if;
  delete from naturecare_private.tsa_links l where l.request_id=(p_input->>'link')::uuid and exists(
   select from public.captains c where c.id=l.captain and c.active and c.auth_user_id=l.actor)
   returning sender,captain into strict v,i.id;
  if p_action='verify_wallet' then
   if v=s.wallet or exists(select from naturecare_private.tsa_intents t where t.kind='captain' and
     t.target->>'subject'=i.id::text and t.status in ('pending','review')) then raise exception 'راجع المحفظة والدفعات المفتوحة أولاً'; end if;
   delete from naturecare_private.tsa_senders where kind='captain' and subject=i.id;
   insert into naturecare_private.tsa_senders(kind,subject,sender,personal,verified_by)
      values('captain',i.id,v,true,auth.uid());
  end if;
 elsif p_action in ('sender','revoke','approve','reject') then
  select * into strict i from naturecare_private.tsa_intents where id=(p_input->>'id')::uuid for update;
  if coalesce(length(reason),0) not between 8 and 350 then raise exception 'دوّن سبب القرار والتحقق المستقل'; end if;
  if p_action='approve' then
   perform naturecare_private.tsa_match(i.wallet,p_input->>'tx',i.id,reason);
  elsif p_action='reject' then
   if i.status not in ('pending','review') then raise exception 'انتهت المعالجة'; end if;
   perform naturecare_private.tsa_release(i);
   update naturecare_private.tsa_intents set status='cancelled',reason='rejected' where id=i.id;
  else
   v:=btrim(p_input->>'sender');
   if i.kind='sale' or (p_action='sender' and (i.kind='captain' or (p_input->>'personal')::boolean is not true or v=s.wallet))
      then raise exception 'هذه المحفظة لا تقبل هذا الربط'; end if;
   delete from naturecare_private.tsa_senders where kind=i.kind and subject=(i.target->>'subject')::uuid and sender=v;
   if p_action='sender' then
    insert into naturecare_private.tsa_senders(kind,subject,sender,personal,verified_by)
      values(i.kind,(i.target->>'subject')::uuid,v,(p_input->>'personal')::boolean,auth.uid());
   end if;
  end if;
 elsif p_action is distinct from 'list' then raise exception 'إجراء غير متاح'; end if;
 if p_action not in ('list','refresh','approve') then
  insert into naturecare_private.tsa_audit(actor,action,details) values(auth.uid(),p_action,
    jsonb_build_object('reason',reason,'id',i.id,'wallet',s.wallet,'sender',v,'personal',p_input->'personal','limit',s.auto_limit,'enabled',s.enabled));
 end if;
 select * into strict s from naturecare_private.tsa_settings where id;
 select coalesce(jsonb_agg(q.item),'[]') into rows_json from (
   select naturecare_private.tsa_view(t)||jsonb_build_object('reason',t.reason,'claim',t.claim,'subject',t.target->>'subject',
    'party',t.target->>'name','ref',coalesce(t.target->>'order_no',t.target->>'request_no'),
    'senders',(select coalesce(jsonb_agg(jsonb_build_object('sender',a.sender,'personal',a.personal)),'[]')
       from naturecare_private.tsa_senders a where a.kind=t.kind and a.subject=(t.target->>'subject')::uuid),
    'matches',(select coalesce(jsonb_agg(to_jsonb(m)),'[]') from (
      select b.tx,b.amount,b.sender,b.currency,b.happened_at,b.reason,b.used_by is not null as used,b.note=t.code as exact,b.note='' as blank
       from naturecare_private.tsa_incoming b where b.wallet=t.wallet and (b.note=t.code or b.tx=t.claim or (b.note='' and b.sender=t.target->>'personal_sender'
        and b.amount=t.amount and b.happened_at between date_trunc('second',t.created_at) and t.expires_at))
       order by b.happened_at desc limit 10) m)) item
   from naturecare_private.tsa_intents t where (nullif(p_input->>'status','') is null or t.status=p_input->>'status')
    and (nullif(p_input->>'kind','') is null or t.kind=p_input->>'kind')
    and (nullif(p_input->>'search','') is null or p_input->>'search' in (t.tx,t.code,t.claim,t.id::text,t.order_id::text,t.target->>'order_no',t.target->>'request_no')
      or exists(select from naturecare_private.tsa_incoming b where b.wallet=t.wallet and b.tx=p_input->>'search' and b.note=t.code))
   order by (t.status='review') desc,t.created_at desc,t.id limit 21 offset page_num*20) q;
 return jsonb_build_object('items',rows_json,
  'links',(select coalesce(jsonb_agg(to_jsonb(l)),'[]') from (select x.request_id,x.sender,c.name,x.requested_at
    from naturecare_private.tsa_links x join public.captains c on c.id=x.captain and c.auth_user_id=x.actor
    where c.active order by x.requested_at limit 50) l),'enabled',s.enabled,'ready',naturecare_private.tsa_enabled(),
  'last_ok',s.last_ok,'gap',s.gap_since,'error',s.last_error,'wallet',s.wallet,'auto_limit',s.auto_limit,
  'pending',(select count(*) from naturecare_private.tsa_intents where status='pending'),
  'review',(select count(*) from naturecare_private.tsa_intents where status='review'),
  'paid',(select coalesce(sum(amount),0) from naturecare_private.tsa_intents where status='paid' and paid_at>=date_trunc('day',now(),'Asia/Damascus')),
  'unmatched',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select tx,amount,currency,happened_at,b.reason from naturecare_private.tsa_incoming b
     where b.reason in ('conflict','unknown_code','additional','no_code') order by observed_at desc limit 25) a));
end $$;

revoke all on function naturecare_private.tsa_enabled(),naturecare_private.tsa_allowed(naturecare_private.tsa_intents),
 naturecare_private.tsa_view(naturecare_private.tsa_intents),naturecare_private.tsa_match(text,text,uuid,text),
 naturecare_private.tsa_observe(text,jsonb),naturecare_private.tsa_tick(),public.tsa_payment(text,jsonb),
 public.tsa_take(uuid),public.tsa_finish(uuid,jsonb),public.owner_tsa(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.tsa_take(uuid),public.tsa_finish(uuid,jsonb) to service_role;
grant execute on function public.tsa_payment(text,jsonb),public.owner_tsa(text,jsonb) to authenticated;
