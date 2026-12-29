-- Launch 2. Keep only what the original rows cannot prove. No raw payload,
-- customer details, or note is copied into this private table. A manual receipt
-- cannot be claimed using a payment made by a different path (TSA, pickup, etc).
create table naturecare_private.dispatch_receipts (
  kind text not null check (kind in ('delivery','manual','carrier')),
  source_id uuid not null,
  actor_id uuid not null,
  payload_key bytea,
  answer jsonb,
  primary key(kind,source_id)
);
alter table naturecare_private.dispatch_receipts enable row level security;
revoke all on naturecare_private.dispatch_receipts from public, anon, authenticated, service_role;

-- The order is already the serialization point. Later partial returns reduce
-- owed_amount. A retry must NOT turn that reduced amount into the original receipt.
create or replace function public.captain_deliver_order(p_order uuid,p_expected_revision integer,p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; saved naturecare_private.dispatch_receipts; result jsonb;
  actor uuid := public.current_business_auth_id(); fingerprint bytea;
begin
  select * into o from public.orders where id = p_order for update;
  if actor is null or o.id is null or o.captain_id is null or o.captain_id is distinct from public.my_captain_id() then
    raise exception 'الطلب ليس معك'; end if;
  if o.content_revision is distinct from p_expected_revision then
    raise exception using message = 'تغيّر الطلب أثناء التأكيد؛ راجع البيانات الجديدة ثم أكّد التسليم',
      detail = jsonb_build_object('code', 'revision_changed', 'revision', o.content_revision, 'total', o.total)::text;
  end if;
  fingerprint := sha256(convert_to(jsonb_build_array(o.captain_id,p_expected_revision,nullif(btrim(p_note),''))::text,'UTF8'));
  select * into saved from naturecare_private.dispatch_receipts where kind='delivery' and source_id=o.id;
  if found then
    if saved.actor_id <> actor or saved.payload_key is distinct from fingerprint then
      raise exception 'سُجّل التسليم ببيانات مختلفة. راجع سجل الطلب'; end if;
    if o.status <> 'delivered' then raise exception 'تغيّرت حالة الطلب بعد التسليم. راجع سجله'; end if;
    return saved.answer;
  end if;
  -- A legacy delivery never stored the inputs. Never reconfirm it or
  -- manufacture a success for a different actor or a changed note.
  if o.status = 'delivered' then raise exception 'الطلب مسلّم مسبقاً. راجع سجله ولا تُعِد التحصيل'; end if;
  perform naturecare_private.apply_confirmed_delivery(p_order, p_note);
  select * into o from public.orders where id = p_order;
  result := jsonb_build_object('status',o.status,'revision',o.content_revision,'owed',o.owed_amount,
    'total',o.total,'delivered_at',o.delivered_at);
  insert into naturecare_private.dispatch_receipts(kind,source_id,actor_id,payload_key,answer)
    values ('delivery',o.id,actor,fingerprint,result);
  return result;
end $$;

-- Keep the answer and the account/key, not the two-day undo photos or the original
-- input. Deleting the key used to allow an already undone assignment to run again.
-- Only live rows ever participate in cleanup. Old entries already deleted before
-- this migration cannot be recovered.
create index console_order_steps_live_age on naturecare_private.console_order_steps(created_at)
  where jsonb_typeof(asked)='object';
create or replace function naturecare_private.order_step_begin(p_action text, p_request uuid, p_orders uuid[], p_asked jsonb)
returns naturecare_private.console_order_steps language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; me uuid := public.current_business_auth_id();
begin
  if p_request is null then raise sqlstate 'PT400' using message = 'معرف العملية مطلوب'; end if;
  if coalesce(cardinality(p_orders), 0) = 0 then raise sqlstate 'PT400' using message = 'لم يُحدَّد أي طلب'; end if;
  if cardinality(p_orders) > 50 then raise sqlstate 'PT400' using message = 'الحد 50 طلبًا في المرة الواحدة'; end if;
  if array_position(p_orders, null) is not null then raise sqlstate 'PT400' using message = 'قائمة الطلبات غير صالحة'; end if;
  if (select count(distinct x) from unnest(p_orders) x) < cardinality(p_orders) then
    raise sqlstate 'PT400' using message = 'تكرّر طلب في القائمة'; end if;
  with compact as (
    update naturecare_private.console_order_steps x set asked=to_jsonb(encode(sha256(convert_to(x.asked::text,'UTF8')),'hex'))
    where x.id in (select y.id from naturecare_private.console_order_steps y where jsonb_typeof(y.asked)='object'
      and y.created_at < now()-interval '2 days' order by y.created_at limit 100 for update skip locked)
    returning x.id
  )
  delete from naturecare_private.console_order_photos p using compact c where p.step_id=c.id;
  insert into naturecare_private.console_order_steps(actor, request_id, action, asked) values (me, p_request, p_action, p_asked)
    on conflict (actor, request_id) do nothing returning * into s;
  if s.id is null then
    select * into s from naturecare_private.console_order_steps where actor = me and request_id = p_request;
    if s.action is distinct from p_action or s.asked is distinct from
      (case when jsonb_typeof(s.asked)='string' then to_jsonb(encode(sha256(convert_to(p_asked::text,'UTF8')),'hex')) else p_asked end)
      then raise sqlstate 'PT409' using message = 'معرف العملية استُخدم لبيانات مختلفة'; end if;
  end if;
  return s;
end $$;

-- Patch just the replay branches and the proof written with each original
-- transaction. Require exactly one matching fragment; a divergent base must stop
-- the migration instead of replacing somebody else's accounting / permission code.
do $patch$
declare change record; body text;
begin
  for change in select * from (values
    ('public.captain_request_decision(uuid,text,text,uuid)',
     $old$select * into d from naturecare_private.order_decisions where request_id = p_request;
  if found then return naturecare_private.decision_json(d); end if;$old$,
     $new$if p_request is null or public.my_captain_id() is null then raise exception 'الطلب غير متاح لهذا الحساب'; end if;
    perform pg_advisory_xact_lock(hashtextextended('decision:'||p_request,0));
    select * into d from naturecare_private.order_decisions where request_id = p_request;
    if found then
      if d.captain_id is distinct from public.my_captain_id() or d.order_id is distinct from p_order then
        raise exception 'الطلب غير متاح لهذا الحساب'; end if;
      perform 1 from public.orders where id=p_order and captain_id=d.captain_id for share;
      if not found then raise exception 'الطلب غير متاح لهذا الحساب'; end if;
      if row(d.reason,d.note) is distinct from row(p_reason,n) then raise exception 'معرف القرار مستخدم لبيانات مختلفة'; end if;
      return naturecare_private.decision_json(d);
    end if;$new$),
    ('public.admin_answer_decision(uuid,text,boolean)',
     $old$update naturecare_private.order_decisions set answer = a,$old$,
     $new$select * into d from naturecare_private.order_decisions where id=p_id for update;
    if d.answered_by=actor and d.answer=a and d.status=(case when p_close then 'closed' else 'answered' end) then
      return naturecare_private.decision_json(d);
    end if;
    update naturecare_private.order_decisions set answer = a,$new$),
    ('public.admin_decide_inventory_invoice(uuid,boolean,text,jsonb)',
     $old$if invoice.status = (case when p_approve then 'approved' else 'rejected' end) then return invoice.status; end if;$old$,
     $new$if invoice.status = (case when p_approve then 'approved' else 'rejected' end) then
      if invoice.decided_by is distinct from public.current_business_auth_id()
        or (not p_approve and invoice.decision_note is distinct from reason)
        or (p_approve and (p_expected is null or p_expected is distinct from
          (select jsonb_object_agg(m.product_id::text,m.qty_before) from public.stock_movements m where m.inventory_invoice_id=p_id)))
        then raise exception 'سُجّل قرار الفاتورة ببيانات مختلفة. راجع سجل الفواتير'; end if;
      return invoice.status;
    end if;$new$),
    ('public.captain_payment_request_submit(uuid,text,text,numeric,text,uuid,text)',
     $old$if r.captain_id = me and r.kind = p_kind$old$,
     $new$if not r.tsa_managed and r.actor_id = actor and r.captain_id = me and r.kind = p_kind$new$),
    ('public.captain_payment_request_cancel(uuid)',
     $old$if r.status <> 'pending' then$old$,
     $new$if r.actor_id is distinct from public.current_business_auth_id() then raise exception 'الطلب غير متاح لهذا الحساب'; end if;
    if r.tsa_managed then raise exception 'تابع حوالة شام كاش من سجل المطابقة'; end if;
    if r.status = 'cancelled' then return naturecare_private.captain_request_json(r); end if;
    if r.status <> 'pending' then$new$),
    ('public.admin_decide_captain_payment_request(uuid,boolean,text)',
     $old$if (p_approve and r.status = 'approved') or (not p_approve and r.status = 'rejected' and r.reason is not distinct from why) then$old$,
     $new$if not r.tsa_managed and r.decided_by = public.current_business_auth_id() and r.reason is not distinct from why
      and ((p_approve and r.status = 'approved') or (not p_approve and r.status = 'rejected')) then$new$),
    ('public.receive_captain_payment(uuid,uuid,numeric,text,text)',
     $old$and receipt.scope = scope then$old$,
     $new$and receipt.scope = scope and exists(select from naturecare_private.dispatch_receipts d
        where d.kind='manual' and d.source_id=p_id and d.actor_id=public.current_business_auth_id()) then$new$),
    ('public.receive_captain_payment(uuid,uuid,numeric,text,text)',
     $old$return p_id;$old$,
     $new$insert into naturecare_private.dispatch_receipts(kind,source_id,actor_id)
      values('manual',p_id,public.current_business_auth_id());
    return p_id;$new$),
    ('public.captain_record_carrier_payment(uuid,uuid,date,numeric,jsonb,text)',
     $old$pno bigint;$old$,
     $new$pno bigint; item_key bytea;$new$),
    ('public.captain_record_carrier_payment(uuid,uuid,date,numeric,jsonb,text)',
     $old$select * into s from public.captain_carrier_payments where captain_id = me and request_id = p_request;$old$,
     $new$if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then
      raise exception 'اختر من طلب إلى 500 طلب'; end if;
    -- Preserve an omitted fee as omitted, even if the company's default changes later.
    select sha256(convert_to(jsonb_agg(jsonb_build_array((x->>'order_id')::uuid,trim_scale(nullif(x->>'fee','')::numeric))
      order by (x->>'order_id')::uuid)::text,'UTF8')) into item_key from jsonb_array_elements(p_items) x;
    select * into s from public.captain_carrier_payments where captain_id = me and request_id = p_request;$new$),
    ('public.captain_record_carrier_payment(uuid,uuid,date,numeric,jsonb,text)',
     $old$return naturecare_private.carrier_payment_json(s.id);$old$,
     $new$if row(s.company_id,s.received_on,s.received_amount,s.note) is distinct from row(p_company,p_received_on,p_received,n)
        or not exists(select from naturecare_private.dispatch_receipts d where d.kind='carrier' and d.source_id=s.id
          and d.actor_id=public.current_business_auth_id() and d.payload_key=item_key)
        then raise exception 'سُجّلت دفعة الشحن ببيانات مختلفة أو سابقة. راجع سجل الدفعات'; end if;
      return naturecare_private.carrier_payment_json(s.id);$new$),
    ('public.captain_record_carrier_payment(uuid,uuid,date,numeric,jsonb,text)',
     $old$return naturecare_private.carrier_payment_json(pid);$old$,
     $new$insert into naturecare_private.dispatch_receipts(kind,source_id,actor_id,payload_key)
      values('carrier',pid,public.current_business_auth_id(),item_key);
    return naturecare_private.carrier_payment_json(pid);$new$)
  ) as edits(signature,prior,replacement) loop
    body := pg_get_functiondef(change.signature::regprocedure);
    if length(body)-length(replace(body,change.prior,'')) <> length(change.prior) then
      raise exception 'Unexpected replay branch in %',change.signature;
    end if;
    execute replace(body,change.prior,change.replacement);
  end loop;
end $patch$;
