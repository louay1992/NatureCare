-- Server side accounting for incoming transfers. The incoming ledger owns the
-- wallet/transaction uniqueness constraint, evidence and immutable receipt.
-- Its locked intent and this posting must always commit in the same transaction.
-- No backfill: old transfers and orders retain their original recipient.
alter table public.orders
  add column tsa_managed boolean not null default false,
  add column tsa_review boolean not null default false;
create index tsa_unpaid_orders on public.orders(id)
  where tsa_managed and payment_status<>'paid' and status not in ('delivered','cancelled','returned');

create table naturecare_private.tsa_sale_targets (
  order_id uuid primary key references public.orders(id) on delete cascade,
  wallet text not null check (btrim(wallet) <> '')
);
alter table naturecare_private.tsa_sale_targets enable row level security;
revoke all on naturecare_private.tsa_sale_targets from public, anon, authenticated, service_role;

alter table naturecare_private.captain_payment_requests
  add column tsa_managed boolean not null default false,
  add constraint tsa_transfer_method check (not tsa_managed or
    (kind = 'transfer' and method = 'shamcash' and proof_id is null));

do $$
declare expr text;
begin
  select pg_get_expr(conbin,conrelid) into strict expr from pg_constraint
    where conrelid='naturecare_private.ledger_entries'::regclass and conname='ledger_entries_kind_check';
  alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
  execute format('alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check
    check ((%s) or kind in (''shamcash_deposit'',''courier_deposit'',''courier_reversal''))',expr);
end $$;

-- Selection of the designated recipient is independent of provider health.
-- Once enabled, a failed poll must never route a customer to a captain instead.
create function naturecare_private.tsa_configured() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from naturecare_private.tsa_settings where id and enabled)
$$;

create function naturecare_private.tsa_sale_access(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.orders o where o.id=p_order and o.tsa_managed
      and (o.captain_id=public.my_captain_id()
        or o.membership_id=naturecare_private.member_id()
        or naturecare_private.supervisor_owns_sale(o,naturecare_private.supervisor_storefront_user())))
$$;

-- Runs last, including after the traditional COD auto-confirmation and offers.
-- The old payment commands, an offline captain and the new receipt all meet at
-- this same row lock. While an intent is active only its owner RPC may release it.
create function naturecare_private.tsa_order_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare switching boolean := tg_op='INSERT'; in_flight boolean; paid boolean;
begin
  if tg_op='UPDATE' then
    switching := old.payment_method is distinct from new.payment_method;
    new.tsa_managed := old.tsa_managed;
    if old.tsa_managed then
      paid := old.payment_status='paid';
      if switching or row(old.total,old.content_revision,old.membership_id,old.seller_auth_id,
           old.fulfillment_type,old.order_source,old.delivery_fee)
          is distinct from row(new.total,new.content_revision,new.membership_id,new.seller_auth_id,
           new.fulfillment_type,new.order_source,new.delivery_fee)
          or new.status in ('cancelled','returned') and old.status is distinct from new.status then
        select exists(select from naturecare_private.tsa_intents t where t.order_id=old.id
          and t.kind='sale' and t.status in ('pending','review')) into in_flight;
        if in_flight then
          raise exception 'توجد حوالة قيد التحقق. راجع الدفع قبل تغيير الطلب أو تحصيل أي مبلغ';
        end if;
        if paid and (old.status not in ('delivered','returned') or switching
             or new.delivery_fee is distinct from old.delivery_fee
             or new.fulfillment_type is distinct from old.fulfillment_type) then
          raise exception 'دفع الطلب للإدارة مثبت. راجع التسوية قبل تعديل الطلب';
        end if;
      end if;
      if paid and (row(new.paid_by,new.payment_status,new.paid_at)
            is distinct from row(old.paid_by,old.payment_status,old.paid_at)
          or old.status in ('delivered','returned') and (new.captain_id is distinct from old.captain_id
            or new.status not in ('delivered','returned'))) then
        raise exception 'لا يمكن تعديل قيد الدفع المثبت';
      end if;
      if new.payment_status='paid' and not paid and
          (new.paid_by is distinct from 'tsa'
           or current_setting('naturecare.tsa_sale',true) is distinct from old.id::text) then
        raise exception 'بانتظار تحقق الإدارة من حوالة شام كاش، لا تحصّل المبلغ مرة أخرى';
      end if;
      if new.status='delivered' and not paid then
        raise exception 'يجب التحقق من حوالة الطلب قبل التسليم';
      end if;
    end if;
  end if;
  if switching then
    new.tsa_managed := new.payment_method in ('shamcash_prepaid','shamcash_cod')
      and new.order_source not in ('personal_wallet','captain_sale')
      and (coalesce(old.tsa_managed,false) or naturecare_private.tsa_configured());
    if new.tsa_managed and (new.payment_status='paid' or new.status='delivered') then
      raise exception 'يلزم التحقق من الحوالة أولاً';
    end if;
  end if;
  if tg_op='INSERT' or not new.tsa_managed then
    new.tsa_review := false;
  elsif old.tsa_review is distinct from new.tsa_review then
    new.tsa_review := exists(select from naturecare_private.tsa_intents t where t.order_id=new.id
      and t.kind='sale' and t.status='review');
  end if;
  if new.tsa_managed and new.payment_status='paid' and new.status='delivered' then
    -- The company received the entire bill. The delivery wage is due only
    -- on delivery. Shipping already posts the officer's fee separately.
    new.owed_amount := case when new.fulfillment_type='shipping' then 0 else -coalesce(new.delivery_fee,0) end;
  end if;
  return new;
end $$;

create trigger zzzz_tsa_order_guard before insert or update on public.orders
  for each row execute function naturecare_private.tsa_order_guard();

create function naturecare_private.tsa_pin_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
declare destination text;
begin
  if new.tsa_managed and not coalesce(old.tsa_managed,false) then
    select s.wallet into destination from naturecare_private.tsa_settings s where s.id and s.enabled for share;
    if nullif(btrim(destination),'') is null then raise exception 'تعذّر تثبيت وجهة حوالة شام كاش'; end if;
    insert into naturecare_private.tsa_sale_targets(order_id,wallet) values (new.id,destination)
      on conflict (order_id) do update set wallet=excluded.wallet;
  end if;
  return null;
end $$;

create trigger tsa_pin_wallet after insert or update of payment_method on public.orders
  for each row execute function naturecare_private.tsa_pin_wallet();

create function naturecare_private.tsa_review_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if new.kind='sale' and (new.status='review') is distinct from coalesce(old.status='review',false) then
    update public.orders set tsa_review=(new.status='review')
      where id=new.order_id and tsa_managed and tsa_review is distinct from (new.status='review') returning * into o;
    if new.status='review' and o.captain_id is not null then
      perform public.notify('captain',o.captain_id,'payment','warning','حوالة الطلب #'||o.order_no||' قيد المراجعة',
        'لا تحصّل المبلغ مجدداً. انتظر نتيجة المطابقة قبل التسليم.',o.id);
    end if;
  end if;
  return null;
end $$;

create trigger tsa_review_changed after insert or update of status on naturecare_private.tsa_intents
  for each row execute function naturecare_private.tsa_review_changed();

-- Returned deliveries keep the wage exactly as in the custody and audit readers.
create or replace function naturecare_private.order_return_wage(o public.orders) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when o.status='returned' and o.captain_id is not null and o.delivered_at is not null
      and o.fulfillment_type is distinct from 'shipping' and o.order_source is distinct from 'personal_wallet'
    then case when o.tsa_managed and o.payment_status='paid' then coalesce(o.delivery_fee,0)
      else greatest(coalesce(o.delivery_discount,0),0) end
    else 0 end
$$;

-- The captain's reservation is a pending request, counted by all existing
-- receipt and expense caps. Neither the old photo endpoint nor an admin action
-- may move a reserved amount outside the verified intent.
create function naturecare_private.tsa_captain_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.method='shamcash' and not new.tsa_managed and naturecare_private.tsa_configured()
      and (tg_op='INSERT' or new.status='approved') then
    raise exception 'استخدم رمز الدفع للتحويل عبر شام كاش. الصورة لا تُثبت وصول الحوالة';
  end if;
  if (new.tsa_managed or coalesce(old.tsa_managed,false))
      and current_setting('naturecare.tsa_request',true) is distinct from new.id::text then
    raise exception 'تابع حوالة شام كاش من سجل المطابقة';
  end if;
  return new;
end $$;
create trigger tsa_captain_guard before insert or update on naturecare_private.captain_payment_requests
  for each row execute function naturecare_private.tsa_captain_guard();

-- Derive the financial target twice, at reservation and again at posting.
-- A captain reassignment is intentionally absent from a sale's identity.
create function naturecare_private.tsa_sale_target(i naturecare_private.tsa_intents, p_reserve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id=i.order_id for update;
  if not found or not o.tsa_managed or (p_reserve and not naturecare_private.tsa_sale_access(o.id)) then
    raise exception 'الطلب غير متاح للدفع';
  end if;
  if o.total is distinct from i.amount or o.status in ('cancelled','returned','delivered')
      or not ((o.payment_method='shamcash_cod' and o.payment_status='due')
               or (o.payment_method='shamcash_prepaid' and o.payment_status='awaiting'))
      or (o.fulfillment_type='shipping' and (o.payment_method<>'shamcash_prepaid'
           or coalesce(o.shipping_stage,'') not in ('awaiting_confirmation','awaiting_handoff')))
      or exists(select from public.price_requests where order_id=o.id and status='pending')
      or not exists(select from naturecare_private.tsa_sale_targets where order_id=o.id and wallet=i.wallet)
    then raise exception 'تغيّرت حالة الطلب أو قيمته أو وجهة الدفع. راجع الإدارة قبل التحويل'; end if;
  return jsonb_build_object('subject',o.id,'revision',o.content_revision,'order_no',o.order_no,'name',o.customer_name,
    'method',o.payment_method,'fulfillment',o.fulfillment_type,'membership_id',o.membership_id,
    'seller',o.seller_auth_id,'total',o.total);
end $$;

create function naturecare_private.tsa_deposit_target(p_actor uuid, p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare person text;
begin
  select m.name into person from public.marketer_memberships m
    join public.sales_teams t on t.id=m.team_id and t.active
    join public.marketers mk on mk.id=m.marketer_id and mk.active
    where m.id=p_member and m.auth_user_id=p_actor and m.status='approved'
    for share of m,t,mk;
  if not found then raise exception 'الإيداع متاح لحساب المسوّقة الفعّال فقط'; end if;
  return jsonb_build_object('subject',p_actor,'membership_id',p_member,'name',person);
end $$;

create function naturecare_private.tsa_reserve(i naturecare_private.tsa_intents) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid; room record; number bigint; person text;
begin
  if i.actor is null or i.actor is distinct from auth.uid() or i.actor is distinct from public.current_business_auth_id()
    then raise exception 'الطلب غير متاح'; end if;
  if i.kind='sale' then return naturecare_private.tsa_sale_target(i,true); end if;
  if i.kind='deposit' then
    return naturecare_private.tsa_deposit_target(i.actor,naturecare_private.member_id());
  end if;
  if i.kind is distinct from 'captain' or coalesce(i.scope,'') not in ('delivery','shipping') then
    raise exception 'راجع نطاق الدفعة';
  end if;
  select c.id,c.name into cap,person from public.captains c
    where c.id=public.my_captain_id() and c.active and c.auth_user_id=i.actor for update;
  if not found then raise exception 'تسجيل الدفعات غير متاح لهذا الحساب'; end if;
  room := naturecare_private.captain_request_room(cap,i.scope);
  if i.amount>least(room.total-room.pending_all,room.part-room.pending_part) then
    raise exception 'المبلغ يتجاوز المتاح لتسديد العهدة بعد الدفعات المعلّقة';
  end if;
  perform set_config('naturecare.tsa_request',i.id::text,true);
  insert into naturecare_private.captain_payment_requests
    (id,captain_id,actor_id,kind,method,amount,scope,note,balance_at_submit,tsa_managed)
    values(i.id,cap,i.actor,'transfer','shamcash',i.amount,i.scope,'بانتظار مطابقة حوالة شام كاش',room.total,true)
    returning request_no into number;
  perform set_config('naturecare.tsa_request','',true);
  return jsonb_build_object('subject',cap,'request_no',number,'scope',i.scope,'name',person);
end $$;

create function naturecare_private.tsa_release(i naturecare_private.tsa_intents) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if i.kind='captain' then
    perform 1 from public.captains where id=(i.target->>'subject')::uuid for update;
    perform set_config('naturecare.tsa_request',i.id::text,true);
    update naturecare_private.captain_payment_requests set status='cancelled',decided_at=clock_timestamp(),
      note='أُغلق طلب الحوالة دون تسوية'
      where id=i.id and tsa_managed and actor_id=i.actor and status='pending';
    if not found then raise exception 'لم يُعثر على حجز الدفعة المعلّق'; end if;
    perform set_config('naturecare.tsa_request','',true);
  end if;
end $$;

create function naturecare_private.tsa_settle(i naturecare_private.tsa_intents, p_tx text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare entry bigint; cap uuid; room record; r naturecare_private.captain_payment_requests;
  payment uuid; o public.orders; line text; receipt jsonb;
begin
  if i.status not in ('pending','review') or nullif(p_tx,'') is null then raise exception 'الدفعة غير متاحة'; end if;
  receipt := jsonb_build_object('id',i.id,'amount',i.amount,'currency','SYP','tx',p_tx,'kind',i.kind);
  if i.kind='deposit' then
    if naturecare_private.tsa_deposit_target(i.actor,(i.target->>'membership_id')::uuid) is distinct from i.target
      then raise exception 'تغيّرت عضوية المسوّقة'; end if;
    if not naturecare_private.ledger_add(i.actor,'marketer','shamcash_deposit',i.amount,null,i.id,
      'إيداع عبر شام كاش',null,'tsa:deposit:'||i.id) then raise exception 'الإيداع مسجّل مسبقاً'; end if;
    select id into strict entry from naturecare_private.ledger_entries where dedupe_key='tsa:deposit:'||i.id;
    return receipt||jsonb_build_object('entry_id',entry,'balance',naturecare_private.ledger_balance(i.actor));
  elsif i.kind='captain' then
    cap := (i.target->>'subject')::uuid;
    perform 1 from public.captains c where c.id=cap and c.active and c.auth_user_id=i.actor for update;
    if not found then raise exception 'تغيّر حساب الكابتن'; end if;
    select * into r from naturecare_private.captain_payment_requests where id=i.id and captain_id=cap
      and actor_id=i.actor and scope=i.scope and amount=i.amount and tsa_managed and status='pending' for update;
    if not found then raise exception 'حجز الدفعة غير متاح'; end if;
    room := naturecare_private.captain_request_room(cap,i.scope);
    -- This reservation already contributes i.amount to both pending totals.
    if room.pending_all>room.total or room.pending_part>room.part then
      raise exception 'تغيّرت العهدة المتاحة للتسديد. راجع الدفعات المعلّقة';
    end if;
    payment := gen_random_uuid();
    line := 'حوالة شام كاش للإدارة #'||r.request_no||' · العملية '||p_tx;
    perform set_config('naturecare.payment_request','on',true);
    insert into public.captain_payments(id,captain_id,amount,note,scope) values(payment,cap,i.amount,line,i.scope);
    perform set_config('naturecare.payment_request','',true);
    perform set_config('naturecare.tsa_request',i.id::text,true);
    update naturecare_private.captain_payment_requests set status='approved',payment_id=payment,
      decided_at=clock_timestamp(),note=line where id=i.id;
    perform set_config('naturecare.tsa_request','',true);
    perform public.notify('captain',cap,'payment','success','وصلت دفعتك إلى الإدارة',
      'سُدّد من عهدتك '||public.fmt_money(i.amount)||' · إيصال #'||r.request_no,null);
    return receipt||jsonb_build_object('payment_id',payment,'request_no',r.request_no,'scope',i.scope,
      'balance',room.total-i.amount,'scope_balance',room.part-i.amount);
  elsif i.kind='sale' then
    if naturecare_private.tsa_sale_target(i,false) is distinct from i.target then
      raise exception 'تغيّرت نسخة الطلب. راجع الإدارة قبل تثبيت الدفعة';
    end if;
    select * into strict o from public.orders where id=i.order_id;
    perform set_config('naturecare.tsa_sale',o.id::text,true);
    perform naturecare_private.set_order_payment(o.id,o.payment_method,'paid','tsa');
    perform set_config('naturecare.tsa_sale','',true);
    line := 'مدفوع للإدارة عبر شام كاش · المطلوب تحصيله صفر';
    insert into public.order_events(order_id,status,note) values(o.id,o.status,line);
    perform naturecare_private.tell_marketer_payment(o,line);
    if o.captain_id is not null then
      perform public.notify('captain',o.captain_id,'payment','success','ثُبّت دفع الطلب #'||o.order_no,line,o.id);
    end if;
    return receipt||jsonb_build_object('order_id',o.id,'order_no',o.order_no,'revision',o.content_revision,
      'payee','administration','collection_due',0);
  end if;
  raise exception 'الدفعة غير متاحة';
end $$;

revoke all on function naturecare_private.tsa_configured(), naturecare_private.tsa_sale_access(uuid),
  naturecare_private.tsa_order_guard(), naturecare_private.tsa_pin_wallet(), naturecare_private.tsa_review_changed(),
  naturecare_private.tsa_captain_guard(), naturecare_private.tsa_sale_target(naturecare_private.tsa_intents,boolean),
  naturecare_private.tsa_deposit_target(uuid,uuid), naturecare_private.tsa_reserve(naturecare_private.tsa_intents),
  naturecare_private.tsa_release(naturecare_private.tsa_intents),
  naturecare_private.tsa_settle(naturecare_private.tsa_intents,text)
  from public, anon, authenticated, service_role;

-- The legacy prepaid code remains available only for legacy orders. For the
-- managed path the address and note come together in tsa_payment after create.
create or replace function public.commerce_order_payment_code(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; o public.orders; code text; label text; is_open boolean;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  select x.* into o from public.orders x where x.id=p_order
    and (x.membership_id=member or naturecare_private.supervisor_owns_sale(x,me));
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if o.payment_method<>'shamcash_prepaid' then raise exception 'هذا الطلب لا يُدفع مسبقاً بشام كاش'; end if;
  is_open := o.payment_status='awaiting' and o.status not in ('delivered','cancelled','returned');
  if o.tsa_managed then
    label := 'إدارة NatureCare';
    select t.wallet into code from naturecare_private.tsa_sale_targets t
      join naturecare_private.tsa_settings s on s.id and s.wallet=t.wallet and s.enabled
      where t.order_id=o.id;
  elsif o.fulfillment_type='shipping' then
    select s.shipping_shamcash_code,s.shipping_shamcash_name into code,label from public.commerce_settings s where s.id;
  else
    select p.shamcash_code,p.account_name into code,label from naturecare_private.captain_payment_accounts p where p.captain_id=o.captain_id;
  end if;
  return jsonb_build_object('order_id',o.id,'order_no',o.order_no,'total',o.total,'customer_name',o.customer_name,
    'customer_phone',o.customer_phone,'status',o.payment_status,'paid_at',o.paid_at,'order_status',o.status,
    'available',is_open and code is not null,
    'payee',case when o.tsa_managed or o.fulfillment_type='shipping' then 'administration' else 'captain' end,
    'code',case when is_open and not o.tsa_managed then code end,'account_name',case when is_open then label end)
    || case when o.tsa_managed then jsonb_build_object('tsa_managed',true,'tsa_review',o.tsa_review,'amount',o.total)
      else '{}'::jsonb end;
end $$;

create or replace function naturecare_private.prepaid_ready_for(p_area uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when naturecare_private.tsa_configured() then naturecare_private.tsa_enabled()
    when a.fulfillment_mode='shipping'
      then exists (select from public.commerce_settings s where s.id and s.shipping_shamcash_code is not null)
    else naturecare_private.area_prepaid_ready(p_area) end
  from public.delivery_areas a where a.id=p_area
$$;

-- Keep the existing RPCs, access checks and grants. Require each anchor to
-- exist once, so an incompatible database fails the migration atomically.
create function naturecare_private.tsa_patch(fn regprocedure, needle text, replacement text) returns void
language plpgsql set search_path = '' as $$
declare src text := pg_get_functiondef(fn);
begin
  if array_length(string_to_array(src,needle),1)<>2 then raise exception 'Missing or ambiguous TSA anchor %: %',fn,needle; end if;
  execute replace(src,needle,replacement);
end $$;

do $patch$
begin
  perform naturecare_private.tsa_patch('naturecare_private.order_payment_guard()'::regprocedure,
    $$if new.payment_method = 'shamcash_prepaid' and new.payment_status <> 'paid' then$$,
    $$if old.tsa_managed and old.payment_status <> 'paid' then
      raise exception 'بانتظار التحقق من حوالة شام كاش للإدارة. لا تحصّل المبلغ مرة أخرى';
    end if;
    if new.payment_method = 'shamcash_prepaid' and new.payment_status <> 'paid' then$$);
  perform naturecare_private.tsa_patch('public.captain_change_payment_method(uuid,text,text,uuid)'::regprocedure,
    $$if p_method = 'shamcash_prepaid' and o.payment_method <> 'shamcash_prepaid' then$$,
    $$if p_method = 'shamcash_prepaid' and o.payment_method <> 'shamcash_prepaid'
        and not o.tsa_managed and not naturecare_private.tsa_configured() then$$);
  perform naturecare_private.tsa_patch('naturecare_private.order_payment_json(uuid)'::regprocedure,
    $$'changed_at', o.payment_changed_at)$$,
    $$'changed_at', o.payment_changed_at)
    || case when o.tsa_managed then jsonb_build_object('tsa_managed',true,'tsa_review',o.tsa_review,
       'payee','administration','collection_due',0,
       'remaining_to_admin',case when o.payment_status='paid' then 0 else o.total end)
       else '{}'::jsonb end$$);
  perform naturecare_private.tsa_patch('naturecare_private.captain_request_json(naturecare_private.captain_payment_requests)'::regprocedure,
    $$'id', r.id, 'request_no', r.request_no,$$,
    $$'id', r.id, 'request_no', r.request_no,'tsa_managed',r.tsa_managed,
      'tsa_review',r.tsa_managed and exists(select from naturecare_private.tsa_intents i where i.id=r.id and i.status='review'),$$);
  perform naturecare_private.tsa_patch('public.captain_payment_requests(text,integer)'::regprocedure,
    $$'balance', jsonb_build_object('total', total,$$,
    $$'tsa_enabled',naturecare_private.tsa_configured(),'tsa_online',naturecare_private.tsa_enabled(),
      'tsa_primary',(select a.sender from naturecare_private.tsa_senders a where a.kind='captain' and a.subject=me and a.personal),
      'tsa_link',(select a.sender from naturecare_private.tsa_links a where a.captain=me and a.actor=auth.uid()),
      'balance', jsonb_build_object('total', total,
      'pending_delivery',coalesce((select sum(amount) from naturecare_private.captain_payment_requests where captain_id=me and status='pending' and scope='delivery'),0),
      'pending_shipping',coalesce((select sum(amount) from naturecare_private.captain_payment_requests where captain_id=me and status='pending' and scope='shipping'),0),$$);
  perform naturecare_private.tsa_patch('public.captain_payment_request_submit(uuid,text,text,numeric,text,uuid,text)'::regprocedure,
    $$if method = 'shamcash' and p_proof is null then$$,
    $$if method='shamcash' and naturecare_private.tsa_configured() then
      raise exception 'استخدم رمز الدفع للتحويل عبر شام كاش. الصورة لا تُثبت وصول الحوالة';
    end if;
    if method = 'shamcash' and p_proof is null then$$);
  perform naturecare_private.tsa_patch('public.admin_captain_payment_request(uuid)'::regprocedure,
    $$'can_decide', naturecare_private.captain_requests_access(true)$$,
    $$'can_decide', not r.tsa_managed and naturecare_private.captain_requests_access(true)$$);
  perform naturecare_private.tsa_patch('public.admin_shipping_orders(jsonb)'::regprocedure,
    $$o.payment_method, o.payment_status, o.paid_at,$$,
    $$o.payment_method, o.payment_status, o.paid_at, o.tsa_managed, o.tsa_review,$$);
  perform naturecare_private.tsa_patch('public.admin_save_payment_settings(text[],text[],text,text)'::regprocedure,
    $$if shipping = array['shamcash_prepaid'] and code is null then$$,
    $$if shipping = array['shamcash_prepaid'] and code is null and not naturecare_private.tsa_enabled() then$$);
  perform naturecare_private.tsa_patch('naturecare_private.payment_breakdown(uuid,date,date)'::regprocedure,
    $$case when o.order_source = 'personal_wallet' then 0 else o.total end paid_by_customer$$,
    $$case when o.order_source = 'personal_wallet' or o.tsa_managed then 0 else o.total end paid_by_customer,
      case when o.tsa_managed then o.total else 0 end paid_to_admin$$);
  perform naturecare_private.tsa_patch('naturecare_private.payment_breakdown(uuid,date,date)'::regprocedure,
    $$'received', (select coalesce(sum(paid_by_customer), 0) from d where d.payment_method = m.k)$$,
    $$'received', (select coalesce(sum(paid_by_customer), 0) from d where d.payment_method = m.k),
       'received_admin',(select coalesce(sum(paid_to_admin),0) from d where d.payment_method=m.k)$$);
  perform naturecare_private.tsa_patch('naturecare_private.payment_breakdown(uuid,date,date)'::regprocedure,
    $$'received', (select coalesce(sum(paid_by_customer), 0) from d),$$,
    $$'received', (select coalesce(sum(paid_by_customer), 0) from d),
      'received_admin',(select coalesce(sum(paid_to_admin),0) from d),$$);
  perform naturecare_private.tsa_patch('public.trg_orders_push()'::regprocedure,
    $$E'\nالمطلوب من الزبون: '||fmt_money(new.total)$$,
    $$case when new.tsa_managed and new.payment_status='paid' then E'\nمدفوع للإدارة · المطلوب تحصيله صفر'
      when new.tsa_review then E'\nالحوالة قيد المراجعة. لا تحصّل المبلغ مرة أخرى'
      when new.tsa_managed then E'\nتحويل إلى الإدارة عبر شام كاش بمبلغ '||fmt_money(new.total)
      else E'\nالمطلوب من الزبون: '||fmt_money(new.total) end$$);
  perform naturecare_private.tsa_patch('public.trg_orders_push_admin()'::regprocedure,
    $$case when new.status='delivered' then E'\nالمبلغ المستحق للإدارة: '$$,
    $$case when new.status='delivered' and new.tsa_managed then E'\nمدفوع للإدارة · المطلوب تحصيله صفر'
      when new.status='delivered' then E'\nالمبلغ المستحق للإدارة: '$$);
  perform naturecare_private.tsa_patch('naturecare_private.trg_custody_order()'::regprocedure,
    $$case when old_c is null then 'collection' else 'collection_adjust' end$$,
    $$case when old_c is null and not new.tsa_managed then 'collection' else 'collection_adjust' end$$);
  perform naturecare_private.tsa_patch('naturecare_private.trg_custody_order()'::regprocedure,
    $$case when old_c is null then 'تحصيل الطلب '$$,
    $$case when new.tsa_managed then 'أجر توصيل طلب مدفوع للإدارة عبر شام كاش ' when old_c is null then 'تحصيل الطلب '$$);
  -- Restoring a backup must not reclassify wages as customer collections.
  perform naturecare_private.tsa_patch('naturecare_private.rebuild_custody_before_invest()'::regprocedure,
    $$coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',$$,
    $$coalesce(o.delivered_at, o.status_at, o.created_at),
       case when o.tsa_managed then 'collection_adjust' else 'collection' end,$$);
  perform naturecare_private.tsa_patch('naturecare_private.rebuild_custody_before_invest()'::regprocedure,
    $$'تحصيل الطلب #' || o.order_no, 'backfill'$$,
    $$case when o.tsa_managed then 'أجر توصيل طلب مدفوع للإدارة عبر شام كاش #'
      else 'تحصيل الطلب #' end || o.order_no, 'backfill'$$);
end $patch$;
-- Keep one dispatch queue. The original submit RPC remains unchanged for existing installations.
-- New marketer clients pin the financial destination before the dispatch is ever visible.
alter table naturecare_private.invest_deposits add column financial_member uuid,
  add constraint financial_cash_only check (financial_member is null or (channel='captain_cash' and role='marketer'));

create function public.financial_cash_deposit(p_id uuid,p_amount numeric,p_area uuid,p_name text,p_phone text,
  p_note text default null,p_revision integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.invest_actor(true);
  member uuid:=naturecare_private.member_id(); d naturecare_private.invest_deposits;
  s naturecare_private.invest_settings; cap uuid; memo text:=nullif(btrim(p_note),'');
begin
  perform naturecare_private.tsa_deposit_target(a.user_id,member);
  if a.role<>'marketer' or a.user_id is distinct from auth.uid() then raise exception 'راجعي الحساب'; end if;
  perform pg_advisory_xact_lock(61372,hashtext(a.user_id::text));
  select * into d from naturecare_private.invest_deposits where id=p_id for update;
  if not found and p_revision is null then
    -- Parallel entry points have distinct request ids. Reuse an identical open dispatch under the same user lock.
    select * into d from naturecare_private.invest_deposits t where t.user_id=a.user_id and t.financial_member=member
      and t.status='pending' and t.channel='captain_cash' and row(t.amount,t.area_id,t.contact_name,t.contact_phone,t.note)
      is not distinct from row(p_amount,p_area,btrim(p_name),btrim(p_phone),memo) for update;
    if found then return naturecare_private.invest_deposit_json(d.id); end if;
    perform public.invest_cash_deposit_submit(p_id,p_amount,p_area,p_name,p_phone,memo);
    update naturecare_private.invest_deposits set financial_member=member where id=p_id and user_id=a.user_id
      and status='pending' and channel='captain_cash' returning * into strict d;
  elsif d.user_id is distinct from a.user_id or d.financial_member is distinct from member then
    raise exception 'راجعي طلب الإيداع';
  elsif row(d.amount,d.area_id,d.contact_name,d.contact_phone,d.note) is not distinct from
    row(p_amount,p_area,btrim(p_name),btrim(p_phone),memo) then
    return naturecare_private.invest_deposit_json(p_id);
  elsif p_revision is null or d.revision<>p_revision or d.status<>'pending' then
    raise exception using errcode='NC409', message='تغيّر الطلب. راجعي حالته قبل التعديل';
  else
    select * into strict s from naturecare_private.invest_settings where id;
    if not s.cash_deposit_enabled then raise exception 'الإيداع متوقف حالياً'; end if;
    perform naturecare_private.invest_deposit_limits(naturecare_private.invest_amount(p_amount),s.cash_deposit_min,s.cash_deposit_max);
    if coalesce(length(btrim(p_name)),0) not between 2 and 100 or coalesce(btrim(p_phone),'') !~ '^09[0-9]{8}$'
      or length(memo)>300 then raise exception 'راجعي بيانات التسليم'; end if;
    cap:=case when d.area_id=p_area then d.captain_id else naturecare_private.area_captain(p_area) end;
    if cap is null then raise exception 'لا يوجد مندوب متاح في المنطقة'; end if;
    if cap<>d.captain_id then
      perform naturecare_private.notify_captain(d.captain_id,'invest_deposit','info','تغيّر إسناد إيداع NC-DEP-'||d.deposit_no,'لم يعد الطلب ضمن مهامك.');
    end if;
    update naturecare_private.invest_deposits set amount=p_amount,area_id=p_area,captain_id=cap,contact_name=btrim(p_name),
      contact_phone=btrim(p_phone),note=memo,revision=revision+1,updated_at=now() where id=p_id returning * into strict d;
    perform naturecare_private.invest_log('investor','deposit',p_id,'edited',null,jsonb_build_object('amount',d.amount,'revision',d.revision));
    perform naturecare_private.notify_captain(cap,'invest_deposit','info','تعديل إيداع NC-DEP-'||d.deposit_no,'راجع المبلغ وبيانات التسليم قبل الاستلام.');
  end if;
  return naturecare_private.invest_deposit_json(d.id);
end $$;
revoke all on function public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer) from public,anon,service_role;
grant execute on function public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer) to authenticated;

do $cash$
declare confirm_fn regprocedure:='public.captain_confirm_invest_deposit(uuid,integer,numeric,text)';
 reverse_fn regprocedure:='public.invest_admin_cash_deposit(uuid,uuid,integer,text,jsonb)';
begin
  perform naturecare_private.tsa_patch('naturecare_private.invest_deposit_json(uuid,boolean)'::regprocedure,
    $$'updated_at', d.updated_at, 'entry_id', d.entry_id,$$,
    $$'updated_at', d.updated_at, 'entry_id', d.entry_id, 'financial',d.financial_member is not null,$$);
  perform naturecare_private.tsa_patch('naturecare_private.invest_wallet_json(uuid)'::regprocedure,
    $$where user_id = p_user and status in ('pending','awaiting_transfer'$$,
    $$where user_id = p_user and financial_member is null and status in ('pending','awaiting_transfer'$$);
  perform naturecare_private.tsa_patch(confirm_fn,
    $$eid := naturecare_private.invest_add(d.user_id, 'cash_deposit', got, 'deposit', d.id,
    'إيداع نقدي عبر الكابتن NC-DEP-' || d.deposit_no, 'invdep:' || d.id);$$,
    $$if d.financial_member is not null then
      perform naturecare_private.tsa_deposit_target(d.user_id,d.financial_member);
      eid:=gen_random_uuid();
      if not naturecare_private.ledger_add(d.user_id,'marketer','courier_deposit',got,null,eid,
        'إيداع نقدي في الرصيد المالي NC-DEP-'||d.deposit_no,auth.uid(),'cash:deposit:'||d.id)
        then raise exception 'الإيداع مسجّل مسبقاً'; end if;
    else
      eid := naturecare_private.invest_add(d.user_id, 'cash_deposit', got, 'deposit', d.id,
        'إيداع نقدي عبر الكابتن NC-DEP-' || d.deposit_no, 'invdep:' || d.id);
    end if;$$);
  perform naturecare_private.tsa_patch(confirm_fn,$$' إلى محفظة استثماراتك. المرجع NC-DEP-'$$,
    $$case when d.financial_member is not null then ' إلى رصيدك المالي. المرجع NC-DEP-' else ' إلى محفظة استثماراتك. المرجع NC-DEP-' end$$);
  perform naturecare_private.tsa_patch(reverse_fn,$$if naturecare_private.invest_balance(d.user_id) < d.confirmed_amount then
      raise exception 'المتاح في محفظة صاحبة الإيداع أقل من مبلغه. لا يُصحَّح الإيداع بما ينشئ ديناً.';
    end if;
    eid := naturecare_private.invest_add(d.user_id, 'deposit_reversal', -d.confirmed_amount, 'deposit', d.id,
      'تصحيح إيداع NC-DEP-' || d.deposit_no, 'invdep-rev:' || d.id);
    if eid is null then raise exception 'صُحّح هذا الإيداع من قبل'; end if;$$,
    $$if d.financial_member is not null then
      if naturecare_private.ledger_balance(d.user_id)<d.confirmed_amount then raise exception 'الرصيد المالي غير كافٍ للتصحيح'; end if;
      eid:=gen_random_uuid();
      if not naturecare_private.ledger_add(d.user_id,'marketer','courier_reversal',-d.confirmed_amount,null,eid,
        'تصحيح إيداع نقدي NC-DEP-'||d.deposit_no,auth.uid(),'cash:reverse:'||d.id) then raise exception 'التصحيح مسجّل'; end if;
    else
    if naturecare_private.invest_balance(d.user_id) < d.confirmed_amount then
      raise exception 'المتاح في محفظة صاحبة الإيداع أقل من مبلغه. لا يُصحَّح الإيداع بما ينشئ ديناً.';
    end if;
    eid := naturecare_private.invest_add(d.user_id, 'deposit_reversal', -d.confirmed_amount, 'deposit', d.id,
      'تصحيح إيداع NC-DEP-' || d.deposit_no, 'invdep-rev:' || d.id);
    if eid is null then raise exception 'صُحّح هذا الإيداع من قبل'; end if;
    end if;$$);
  perform naturecare_private.tsa_patch(reverse_fn,$$' من محفظة استثماراتك للطلب NC-DEP-'$$,
    $$case when d.financial_member is not null then ' من رصيدك المالي للطلب NC-DEP-' else ' من محفظة استثماراتك للطلب NC-DEP-' end$$);
end $cash$;

drop function naturecare_private.tsa_patch(regprocedure,text,text);

notify pgrst, 'reload schema';
