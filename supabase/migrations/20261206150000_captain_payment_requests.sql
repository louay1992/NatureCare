-- Captain payment requests (owner, 6 December 2026).
--
-- The delivery captain records, from his app, a payment he made towards what he owes the company. Two kinds:
-- * «تحويل للشركة» (transfer): the amount and how he paid it: cash (with a note: to whom and where), a postal transfer
--   (with a photo of its receipt) or Sham Cash (with a photo of its notice).
-- * «مصاريف عمل» (expense): something he bought or paid to get the work done (amount and details, an optional photo of
--   the invoice). An approved expense is deducted from his balance like a payment.
-- Nothing moves until the administration decides, from the new console section «تأكيد الدفعات والمصاريف»
-- (console section 'captain-requests', and «التحصيل» writers too):
-- * approved: one receipt in captain_payments against the balance the request names (kind 'payment', so his custody
--   ledger, statements and balances read it like any receipt), with the request number and method in its note;
-- * rejected: with the reason, which the captain reads in his list.
-- He can cancel a request still pending. While any request of his waits, receive_captain_payment refuses a new receipt
-- from him: the administration decides what he declared first, so the same money is never counted twice.
-- What he asks for at once is capped by what he owes, less his other pending requests; the approval re-checks the
-- balance at the time of the decision. Photos are private (bucket captain-payment-proofs): his own and the
-- administration's to read, immutable once uploaded.
begin;
set local lock_timeout = '5s';

-- 1) The console section --------------------------------------------------------------------------------------------
-- The section rides on the console section-access release (20261206060000-02). A database rehearsed without that
-- release (tests/migration-numbers.test.cjs) gets the requests themselves; their console reads stay closed there.
do $section$
begin
 if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
 execute $sql$
  create or replace function naturecare_private.console_sections() returns text[]
  language sql immutable set search_path = '' as $f$
   select array[
    'home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
    'finance','captain-requests','peer-cash','pickups','followups','decisions','rounds','versions','rewards','profitability',
    'goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training'
   ]
  $f$ $sql$;
 insert into naturecare_private.console_rpc_access(rpc,section,write_required) values
  ('admin_captain_payment_requests','captain-requests',false),('admin_captain_payment_request','captain-requests',false),
  ('admin_decide_captain_payment_request','captain-requests',true),
  ('admin_captain_payment_requests','finance',false),('admin_captain_payment_request','finance',false),
  ('admin_decide_captain_payment_request','finance',true);
end
$section$;

-- Read at call time (plpgsql), so it compiles where the section release is not installed and then answers no.
create function naturecare_private.captain_requests_access(p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
 if to_regprocedure('public.console_can_access(text,boolean)') is null then return false; end if;
 return public.console_can_access('captain-requests',p_write) or public.console_can_access('finance',p_write);
end
$$;

-- 2) Photos ----------------------------------------------------------------------------------------------------------
create table naturecare_private.captain_payment_proofs (
  id uuid primary key,
  captain_id uuid not null references public.captains(id) on delete cascade,
  actor_id uuid not null, request_id uuid not null,
  object_name text not null unique, file_name text not null check (char_length(file_name) between 1 and 120),
  mime_type text not null check (mime_type in ('image/jpeg','image/png')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default clock_timestamp(), confirmed_at timestamptz,
  unique (actor_id, request_id)
);
alter table naturecare_private.captain_payment_proofs enable row level security;
revoke all on naturecare_private.captain_payment_proofs from public, anon, authenticated;

-- 3) Requests --------------------------------------------------------------------------------------------------------
create table naturecare_private.captain_payment_requests (
  id uuid primary key,
  request_no bigint generated always as identity unique,
  captain_id uuid not null references public.captains(id) on delete cascade,
  actor_id uuid not null,
  kind text not null check (kind in ('transfer','expense')),
  method text check (method in ('cash','postal','shamcash')),
  amount numeric(14,2) not null check (amount between 0.01 and 9999999999.99),
  scope text not null default 'delivery' check (scope in ('delivery','shipping')),
  note text check (note is null or char_length(note) <= 500),
  proof_id uuid unique references naturecare_private.captain_payment_proofs(id),
  balance_at_submit numeric(14,2),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz, decided_by uuid,
  reason text check (reason is null or char_length(reason) <= 500),
  payment_id uuid unique,
  constraint captain_payment_requests_method check ((kind = 'transfer') = (method is not null)),
  constraint captain_payment_requests_decided check ((status = 'pending') = (decided_at is null)),
  constraint captain_payment_requests_paid check ((status = 'approved') = (payment_id is not null))
);
create index captain_payment_requests_captain on naturecare_private.captain_payment_requests (captain_id, status, created_at desc);
create index captain_payment_requests_status on naturecare_private.captain_payment_requests (status, created_at desc);
alter table naturecare_private.captain_payment_requests enable row level security;
revoke all on naturecare_private.captain_payment_requests from public, anon, authenticated;

create function naturecare_private.captain_request_label(p_kind text, p_method text) returns text
language sql immutable set search_path = '' as $$
 select case when p_kind = 'expense' then 'مصاريف عمل'
  else case p_method when 'cash' then 'دفعة نقدية' when 'postal' then 'حوالة بريدية' when 'shamcash' then 'تحويل شام كاش' end end
$$;

create function naturecare_private.captain_request_json(r naturecare_private.captain_payment_requests) returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('id', r.id, 'request_no', r.request_no, 'captain_id', r.captain_id,
  'captain', (select c.name from public.captains c where c.id = r.captain_id),
  'kind', r.kind, 'method', r.method, 'label', naturecare_private.captain_request_label(r.kind, r.method),
  'amount', r.amount, 'scope', r.scope, 'note', r.note, 'status', r.status, 'balance_at_submit', r.balance_at_submit,
  'created_at', r.created_at, 'decided_at', r.decided_at, 'reason', r.reason, 'payment_id', r.payment_id,
  'decided_by_name', (select coalesce(nullif(btrim(a.name), ''), a.email) from public.admins a where a.auth_user_id = r.decided_by limit 1),
  'proof', (select jsonb_build_object('id', p.id, 'bucket', 'captain-payment-proofs', 'path', p.object_name, 'mime_type', p.mime_type)
    from naturecare_private.captain_payment_proofs p where p.id = r.proof_id))
$$;

-- What the captain owes in total and on one balance (the same two caps receive_captain_payment applies).
create function naturecare_private.captain_request_room(p_captain uuid, p_scope text, out total numeric, out part numeric,
  out pending_all numeric, out pending_part numeric)
language sql stable security definer set search_path = '' as $$
 select coalesce((select b.balance from public.captain_balances b where b.captain_id = p_captain), 0),
  naturecare_private.custody_scope_balance(p_captain, p_scope),
  coalesce((select sum(r.amount) from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.status = 'pending'), 0),
  coalesce((select sum(r.amount) from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.status = 'pending' and r.scope = p_scope), 0)
$$;

-- 4) The captain: photo, request, cancel, list ---------------------------------------------------------------------
create function public.captain_payment_proof_intent(p_request uuid, p_name text, p_mime text, p_size integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id();
  r naturecare_private.captain_payment_proofs; name text := btrim(p_name); pid uuid;
begin
  if me is null or actor is null then raise exception 'رفع الإيصالات غير متاح لهذا الحساب'; end if;
  if p_request is null or name is null or char_length(name) not between 1 and 120 or name ~ '[[:cntrl:]]'
    or p_mime is null or p_mime not in ('image/jpeg','image/png') or p_size is null or p_size not between 1 and 10485760 then
    raise exception 'صوّر الإيصال بصيغة JPEG أو PNG حتى 10MB'; end if;
  perform pg_advisory_xact_lock(hashtextextended('naturecare-captain-payment-proof:' || actor || ':' || p_request, 0));
  select * into r from naturecare_private.captain_payment_proofs where actor_id = actor and request_id = p_request;
  if found then
    if r.captain_id <> me or r.file_name <> name or r.mime_type <> p_mime or r.size_bytes <> p_size then
      raise exception 'مرجع الصورة مستخدم لملف آخر'; end if;
  else
    if (select count(*) from naturecare_private.captain_payment_proofs
        where captain_id = me and created_at > now() - interval '1 day') >= 40 then
      raise exception 'بلغت حد الصور اليومي. حاول غداً أو تواصل مع الإدارة'; end if;
    pid := gen_random_uuid();
    insert into naturecare_private.captain_payment_proofs(id, captain_id, actor_id, request_id, object_name, file_name, mime_type, size_bytes)
    values (pid, me, actor, p_request, me::text || '/' || pid::text, name, p_mime, p_size) returning * into r;
  end if;
  return jsonb_build_object('id', r.id, 'bucket', 'captain-payment-proofs', 'path', r.object_name, 'confirmed', r.confirmed_at is not null);
end $$;

create function public.captain_payment_proof_storage_access(p_path text, p_write boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from naturecare_private.captain_payment_proofs p where p.object_name = p_path
    and case when p_write then p.actor_id = public.current_business_auth_id() and p.captain_id = public.my_captain_id()
        and p.confirmed_at is null and p.created_at > now() - interval '24 hours'
      else coalesce(p.captain_id = public.my_captain_id(), false) or naturecare_private.captain_requests_access(false) end)
$$;

create function public.captain_payment_proof_confirm(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.captain_payment_proofs; stored boolean;
begin
  select * into r from naturecare_private.captain_payment_proofs where id = p_id for update;
  if r.id is null or r.actor_id is distinct from public.current_business_auth_id() or r.captain_id is distinct from public.my_captain_id() then
    raise exception 'الصورة غير متاحة لهذا الحساب'; end if;
  if r.confirmed_at is null then
    if to_regclass('storage.objects') is null then raise exception 'خدمة المرفقات غير متاحة في هذه البيئة'; end if;
    execute 'select exists(select 1 from storage.objects where bucket_id=$1 and name=$2 and (metadata->>''size'')::bigint=$3 and metadata->>''mimetype''=$4)'
      into stored using 'captain-payment-proofs', r.object_name, r.size_bytes, r.mime_type;
    if not stored then raise exception 'لم يكتمل رفع الصورة؛ أعد المحاولة بالصورة نفسها'; end if;
    update naturecare_private.captain_payment_proofs set confirmed_at = clock_timestamp() where id = p_id returning * into r;
  end if;
  return jsonb_build_object('id', r.id, 'bucket', 'captain-payment-proofs', 'path', r.object_name, 'mime_type', r.mime_type, 'created_at', r.confirmed_at);
end $$;

create function public.captain_payment_request_submit(p_id uuid, p_kind text, p_method text, p_amount numeric, p_note text,
  p_proof uuid default null, p_scope text default 'delivery') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id();
  memo text := nullif(btrim(coalesce(p_note, '')), ''); scope text := coalesce(p_scope, 'delivery');
  method text := case when p_kind = 'transfer' then p_method end;
  r naturecare_private.captain_payment_requests; pf naturecare_private.captain_payment_proofs; room record; who text;
begin
  if me is null or actor is null then raise exception 'تسجيل الدفعات غير متاح لهذا الحساب'; end if;
  if p_id is null then raise exception 'مرجع الطلب مطلوب'; end if;
  if p_kind is null or p_kind not in ('transfer','expense') then raise exception 'اختر نوع الطلب: تحويل للشركة أو مصاريف عمل'; end if;
  if p_kind = 'transfer' and (method is null or method not in ('cash','postal','shamcash')) then
    raise exception 'اختر نوع العملية: نقدي أو حوالة بريدية أو شام كاش'; end if;
  if scope not in ('delivery','shipping') then raise exception 'اختر الرصيد: التوصيل أو الشحن'; end if;
  if p_amount is null or not (p_amount between 0.01 and 9999999999.99) or p_amount <> round(p_amount, 2) then
    raise exception 'المبلغ غير صالح'; end if;
  if memo is not null and char_length(memo) > 500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
  if method = 'cash' and (memo is null or char_length(memo) < 3) then
    raise exception 'اكتب ملاحظة عن الدفعة النقدية: لمن سلّمتها وأين'; end if;
  if method = 'postal' and p_proof is null then raise exception 'ارفع صورة إيصال الحوالة البريدية'; end if;
  if method = 'shamcash' and p_proof is null then raise exception 'ارفع صورة إشعار التحويل من شام كاش'; end if;
  if p_kind = 'expense' and (memo is null or char_length(memo) < 3) then
    raise exception 'اكتب تفاصيل المصروف: ماذا اشتريت أو دفعت ولماذا'; end if;

  -- One request at a time per captain, ahead of reading what he still owes.
  perform 1 from public.captains where id = me for update;
  select * into r from naturecare_private.captain_payment_requests where id = p_id;
  if found then
    if r.captain_id = me and r.kind = p_kind and r.method is not distinct from method and r.amount = p_amount
      and r.note is not distinct from memo and r.proof_id is not distinct from p_proof and r.scope = scope then
      return naturecare_private.captain_request_json(r); end if;
    raise exception 'سُجّل طلب آخر بهذا المرجع. حدّث القائمة.';
  end if;
  if p_proof is not null then
    select * into pf from naturecare_private.captain_payment_proofs where id = p_proof for update;
    if pf.id is null or pf.captain_id <> me or pf.confirmed_at is null then
      raise exception 'الصورة غير متاحة أو لم يكتمل رفعها؛ أعد رفعها'; end if;
    if exists(select 1 from naturecare_private.captain_payment_requests where proof_id = p_proof) then
      raise exception 'هذه الصورة مرفقة بطلب آخر؛ صوّر الإيصال من جديد'; end if;
  end if;
  room := naturecare_private.captain_request_room(me, scope);
  if p_amount > least(room.total, room.part) then
    raise exception 'المبلغ يتجاوز رصيدك المطلوب حالياً (%)', public.fmt_money(greatest(least(room.total, room.part), 0)); end if;
  if p_amount + room.pending_all > room.total or p_amount + room.pending_part > room.part then
    raise exception 'المبلغ يتجاوز ما بقي عليك بعد الطلبات قيد التأكيد (%)',
      public.fmt_money(greatest(least(room.total - room.pending_all, room.part - room.pending_part), 0)); end if;
  insert into naturecare_private.captain_payment_requests(id, captain_id, actor_id, kind, method, amount, scope, note, proof_id, balance_at_submit)
  values (p_id, me, actor, p_kind, method, p_amount, scope, memo, p_proof, room.total) returning * into r;
  select c.name into who from public.captains c where c.id = me;
  perform public.notify('admin', null, 'payment_request', 'info',
    'طلب تأكيد ' || naturecare_private.captain_request_label(p_kind, method) || ' من ' || coalesce(who, 'كابتن'),
    'المبلغ: ' || public.fmt_money(p_amount) || coalesce(E'\n' || memo, '') || E'\nراجعه من «تأكيد الدفعات والمصاريف».', null);
  return naturecare_private.captain_request_json(r);
end $$;

create function public.captain_payment_request_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); r naturecare_private.captain_payment_requests;
begin
  select * into r from naturecare_private.captain_payment_requests where id = p_id for update;
  if me is null or r.id is null or r.captain_id <> me then raise exception 'الطلب غير متاح لهذا الحساب'; end if;
  if r.status <> 'pending' then raise exception 'لا يُلغى إلا طلب قيد التأكيد'; end if;
  update naturecare_private.captain_payment_requests set status = 'cancelled', decided_at = clock_timestamp()
  where id = p_id returning * into r;
  return naturecare_private.captain_request_json(r);
end $$;

create function public.captain_payment_requests(p_status text default null, p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); total numeric; shipping numeric;
begin
  if me is null then raise exception 'تسجيل الدفعات غير متاح لهذا الحساب'; end if;
  total := coalesce((select b.balance from public.captain_balances b where b.captain_id = me), 0);
  shipping := naturecare_private.custody_scope_balance(me, 'shipping');
  return jsonb_build_object(
    'balance', jsonb_build_object('total', total, 'shipping', shipping, 'delivery', total - shipping,
      'pending', coalesce((select sum(amount) from naturecare_private.captain_payment_requests where captain_id = me and status = 'pending'), 0)),
    'rows', coalesce((select jsonb_agg(naturecare_private.captain_request_json(r) order by r.created_at desc) from (
      select * from naturecare_private.captain_payment_requests where captain_id = me and (p_status is null or status = p_status)
      order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) r), '[]'::jsonb));
end $$;

-- 5) The administration: list, record, decide ----------------------------------------------------------------------
create function public.admin_captain_payment_requests(p_filter jsonb default '{}', p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filter, '{}'); st text := coalesce(nullif(f->>'status', ''), 'pending');
  k text := nullif(f->>'kind', ''); m text := nullif(f->>'method', ''); cap uuid := nullif(f->>'captain', '')::uuid;
  q text := nullif(btrim(coalesce(f->>'q', '')), ''); lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  off integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not naturecare_private.captain_requests_access(false) then
    raise sqlstate 'PT403' using message = 'هذا القسم خارج صلاحيات الحساب'; end if;
  if st not in ('pending','approved','rejected','cancelled','all') then raise exception 'حالة غير معروفة'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(naturecare_private.captain_request_json(r) order by
        case when st = 'pending' then extract(epoch from r.created_at) else -extract(epoch from r.created_at) end, r.request_no) from (
      select r.* from naturecare_private.captain_payment_requests r join public.captains c on c.id = r.captain_id
      where (st = 'all' or r.status = st) and (k is null or r.kind = k) and (m is null or r.method = m)
        and (cap is null or r.captain_id = cap)
        and (q is null or c.name ilike '%' || q || '%' or coalesce(r.note, '') ilike '%' || q || '%' or r.request_no::text = ltrim(q, '#'))
      order by case when st = 'pending' then extract(epoch from r.created_at) else -extract(epoch from r.created_at) end, r.request_no
      limit lim offset off) r), '[]'::jsonb),
    'counts', (select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'), 'approved', count(*) filter (where status = 'approved'),
        'rejected', count(*) filter (where status = 'rejected'), 'cancelled', count(*) filter (where status = 'cancelled'),
        'all', count(*))
      from naturecare_private.captain_payment_requests r
      where (k is null or r.kind = k) and (m is null or r.method = m) and (cap is null or r.captain_id = cap)),
    'pending_total', coalesce((select sum(amount) from naturecare_private.captain_payment_requests where status = 'pending'), 0),
    'pending_by_captain', coalesce((select jsonb_object_agg(captain_id, jsonb_build_object('count', n, 'total', t)) from (
      select captain_id, count(*) n, sum(amount) t from naturecare_private.captain_payment_requests where status = 'pending' group by captain_id) x), '{}'::jsonb),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name) from public.captains c
      where exists(select 1 from naturecare_private.captain_payment_requests r where r.captain_id = c.id)), '[]'::jsonb),
    'can_decide', naturecare_private.captain_requests_access(true));
end $$;

create function public.admin_captain_payment_request(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r naturecare_private.captain_payment_requests; total numeric; shipping numeric;
begin
  if not naturecare_private.captain_requests_access(false) then
    raise sqlstate 'PT403' using message = 'هذا القسم خارج صلاحيات الحساب'; end if;
  select * into r from naturecare_private.captain_payment_requests where id = p_id;
  if r.id is null then raise exception 'الطلب غير موجود'; end if;
  total := coalesce((select b.balance from public.captain_balances b where b.captain_id = r.captain_id), 0);
  shipping := naturecare_private.custody_scope_balance(r.captain_id, 'shipping');
  return naturecare_private.captain_request_json(r) || jsonb_build_object(
    'captain_balance', total, 'captain_shipping', shipping, 'captain_delivery', total - shipping,
    'can_decide', naturecare_private.captain_requests_access(true),
    'others', coalesce((select jsonb_agg(naturecare_private.captain_request_json(o) order by o.created_at) from naturecare_private.captain_payment_requests o
      where o.captain_id = r.captain_id and o.status = 'pending' and o.id <> r.id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(naturecare_private.captain_request_json(o) order by o.decided_at desc) from (
      select * from naturecare_private.captain_payment_requests o where o.captain_id = r.captain_id and o.status in ('approved','rejected')
        and o.id <> r.id order by o.decided_at desc limit 5) o), '[]'::jsonb));
end $$;

create function public.admin_decide_captain_payment_request(p_id uuid, p_approve boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.captain_payment_requests; cap uuid; why text := nullif(btrim(coalesce(p_reason, '')), '');
  room record; pid uuid; label text; memo text; bal numeric;
begin
  if not naturecare_private.captain_requests_access(true) then
    raise sqlstate 'PT403' using message = 'تأكيد الدفعات والمصاريف خارج صلاحيات الحساب'; end if;
  if p_id is null or p_approve is null then raise exception 'اختر الموافقة أو الرفض'; end if;
  if why is not null and char_length(why) > 500 then raise exception 'السبب أطول من 500 حرف'; end if;
  select captain_id into cap from naturecare_private.captain_payment_requests where id = p_id;
  if cap is null then raise exception 'الطلب غير موجود'; end if;
  perform 1 from public.captains where id = cap for update;
  select * into r from naturecare_private.captain_payment_requests where id = p_id for update;
  label := naturecare_private.captain_request_label(r.kind, r.method);
  if r.status <> 'pending' then
    if (p_approve and r.status = 'approved') or (not p_approve and r.status = 'rejected' and r.reason is not distinct from why) then
      return naturecare_private.captain_request_json(r); end if;
    if r.status = 'cancelled' then raise exception 'ألغى الكابتن هذا الطلب'; end if;
    raise exception 'قُرّر هذا الطلب من قبل (%)', case r.status when 'approved' then 'اعتُمد' else 'رُفض' end;
  end if;

  if not p_approve then
    if why is null or char_length(why) < 3 then raise exception 'اكتب سبب الرفض ليصل للكابتن'; end if;
    update naturecare_private.captain_payment_requests set status = 'rejected', reason = why, decided_at = clock_timestamp(),
      decided_by = public.current_business_auth_id() where id = p_id returning * into r;
    perform public.notify('captain', r.captain_id, 'payment', 'warning', 'رُفض طلب ' || label || ' ' || public.fmt_money(r.amount),
      'السبب: ' || why || E'\nلم يتغيّر رصيدك. صحّح الطلب وسجّله من جديد إن لزم.', null);
    return naturecare_private.captain_request_json(r);
  end if;

  room := naturecare_private.captain_request_room(r.captain_id, r.scope);
  if r.amount > room.total or r.amount > room.part then
    raise exception 'المبلغ يتجاوز رصيد الكابتن الحالي (%). ارفض الطلب مع السبب أو حدّث الكشف.',
      public.fmt_money(greatest(least(room.total, room.part), 0)); end if;
  pid := gen_random_uuid();
  memo := left(label || ' #' || r.request_no || coalesce(' · ' || r.note, ''), 500);
  -- The decision sends its own notice to the captain; the generic «payment received» one stays quiet.
  perform set_config('naturecare.payment_request', 'on', true);
  insert into public.captain_payments(id, captain_id, amount, note, scope) values (pid, r.captain_id, r.amount, memo, r.scope);
  perform set_config('naturecare.payment_request', '', true);
  update naturecare_private.captain_payment_requests set status = 'approved', payment_id = pid, reason = why,
    decided_at = clock_timestamp(), decided_by = public.current_business_auth_id() where id = p_id returning * into r;
  select b.balance into bal from public.captain_balances b where b.captain_id = r.captain_id;
  perform public.notify('captain', r.captain_id, 'payment', 'success', 'اعتُمد طلب ' || label || ' ' || public.fmt_money(r.amount),
    'خُصم المبلغ من رصيدك.' || coalesce(E'\nملاحظة الإدارة: ' || why, '') || E'\nالمتبقي عليك للإدارة: ' || public.fmt_money(coalesce(bal, 0)), null);
  return naturecare_private.captain_request_json(r);
end $$;

-- 6) A receipt from a captain waits for his pending requests -------------------------------------------------------
create or replace function public.receive_captain_payment(p_id uuid, p_captain uuid, p_amount numeric, p_note text, p_scope text default 'delivery')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  receipt public.captain_payments;
  outstanding numeric;
  memo text := nullif(btrim(p_note), '');
  scope text := coalesce(p_scope, 'delivery');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if scope not in ('delivery','shipping') then raise exception 'اختر الرصيد: التوصيل أو الشحن'; end if;
  if p_id is null or p_amount is null or not (p_amount between 0.01 and 9999999999.99)
      or p_amount <> round(p_amount, 2) then raise exception 'مبلغ الدفعة غير صالح'; end if;

  -- Serialize receipts for this captain before reading the outstanding balance.
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'حساب الكابتن غير موجود'; end if;
  select * into receipt from public.captain_payments where id = p_id;
  if found then
    if receipt.captain_id = p_captain and receipt.amount = p_amount and receipt.note is not distinct from memo
      and receipt.scope = scope then
      return receipt.id;
    end if;
    raise exception 'سُجّلت دفعة أخرى بهذا المرجع. راجع الكشف.';
  end if;
  if exists(select 1 from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.status = 'pending') then
    raise exception 'لدى الكابتن دفعات أو مصاريف قيد التأكيد. وافق عليها أو ارفضها من «تأكيد الدفعات والمصاريف» قبل تسجيل دفعة جديدة.';
  end if;
  select balance into strict outstanding from public.captain_balances where captain_id = p_captain;
  if p_amount > outstanding then raise exception 'الدفعة تتجاوز المبلغ المطلوب حالياً. حدّث الكشف.'; end if;
  if p_amount > naturecare_private.custody_scope_balance(p_captain, scope) then
    raise exception 'الدفعة تتجاوز رصيد % الحالي. حدّث الكشف.', case scope when 'shipping' then 'الشحن' else 'التوصيل' end; end if;
  insert into public.captain_payments(id, captain_id, amount, note, scope) values (p_id, p_captain, p_amount, memo, scope);
  return p_id;
end $$;

create or replace function public.trg_pay_push() returns trigger
language plpgsql security definer set search_path='public' as $$
declare bal numeric;
begin
 if new.kind='withdrawal' then return new; end if;
 if coalesce(current_setting('naturecare.payment_request',true),'')='on' then return new; end if;
 select balance into bal from captain_balances where captain_id=new.captain_id;
 if new.kind='wallet_fee' then
  perform notify('captain',new.captain_id,'payment','success','أجرة توصيل طلب مدفوع من الرصيد',
   'احتُسبت أجرتك '||fmt_money(new.amount)||' وخصمت من مستحق الشركة؛ لا مبلغ مطلوب من المستلمة.'||E'\nمستحق الشركة بعد التسوية: '||fmt_money(bal),new.wallet_order_id);
  return new;
 end if;
 perform notify('captain',new.captain_id,'payment','success','💰 تم تسجيل دفعة '||fmt_money(new.amount),
  'المبلغ المسجَّل: '||fmt_money(new.amount)||coalesce(E'\nالملاحظة: '||nullif(new.note,''),'')||E'\nالمتبقي عليك للإدارة بعد الدفعة: '||fmt_money(bal),null);
 return new;
end $$;

-- 7) Private storage for the photos -------------------------------------------------------------------------------
do $$begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    execute $q$insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('captain-payment-proofs','captain-payment-proofs',false,10485760,array['image/jpeg','image/png'])
      on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types$q$;
    execute $q$create policy nc_captain_payment_proof_read on storage.objects for select to authenticated
      using(bucket_id='captain-payment-proofs' and public.captain_payment_proof_storage_access(name,false))$q$;
    execute $q$create policy nc_captain_payment_proof_insert on storage.objects for insert to authenticated
      with check(bucket_id='captain-payment-proofs' and public.captain_payment_proof_storage_access(name,true))$q$;
    execute $q$create policy nc_captain_payment_proof_read_guard on storage.objects as restrictive for select to authenticated
      using(bucket_id<>'captain-payment-proofs' or public.captain_payment_proof_storage_access(name,false))$q$;
    execute $q$create policy nc_captain_payment_proof_insert_guard on storage.objects as restrictive for insert to authenticated
      with check(bucket_id<>'captain-payment-proofs' or public.captain_payment_proof_storage_access(name,true))$q$;
    execute $q$create policy nc_captain_payment_proof_update_guard on storage.objects as restrictive for update to authenticated
      using(bucket_id<>'captain-payment-proofs') with check(bucket_id<>'captain-payment-proofs')$q$;
    execute $q$create policy nc_captain_payment_proof_delete_guard on storage.objects as restrictive for delete to authenticated
      using(bucket_id<>'captain-payment-proofs')$q$;
    execute $q$create policy nc_captain_payment_proof_anon_guard on storage.objects as restrictive for all to anon
      using(bucket_id<>'captain-payment-proofs') with check(bucket_id<>'captain-payment-proofs')$q$;
  end if;
end $$;

-- 8) Grants ------------------------------------------------------------------------------------------------------
revoke all on function public.captain_payment_proof_intent(uuid,text,text,integer), public.captain_payment_proof_storage_access(text,boolean),
  public.captain_payment_proof_confirm(uuid), public.captain_payment_request_submit(uuid,text,text,numeric,text,uuid,text),
  public.captain_payment_request_cancel(uuid), public.captain_payment_requests(text,integer),
  public.admin_captain_payment_requests(jsonb,integer,integer), public.admin_captain_payment_request(uuid),
  public.admin_decide_captain_payment_request(uuid,boolean,text) from public, anon;
grant execute on function public.captain_payment_proof_intent(uuid,text,text,integer), public.captain_payment_proof_storage_access(text,boolean),
  public.captain_payment_proof_confirm(uuid), public.captain_payment_request_submit(uuid,text,text,numeric,text,uuid,text),
  public.captain_payment_request_cancel(uuid), public.captain_payment_requests(text,integer),
  public.admin_captain_payment_requests(jsonb,integer,integer), public.admin_captain_payment_request(uuid),
  public.admin_decide_captain_payment_request(uuid,boolean,text) to authenticated;
revoke all on function naturecare_private.captain_requests_access(boolean), naturecare_private.captain_request_label(text,text),
  naturecare_private.captain_request_json(naturecare_private.captain_payment_requests),
  naturecare_private.captain_request_room(uuid,text) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
