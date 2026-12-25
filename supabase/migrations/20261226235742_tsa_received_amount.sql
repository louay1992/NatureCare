-- The intent keeps the original request for retries, receipts and audit. Only the
-- immutable incoming row funds a deposit or remittance. A sale remains exact.
-- CREATE OR REPLACE preserves the private functions' existing grants.
create or replace function naturecare_private.tsa_settle(i naturecare_private.tsa_intents, p_tx text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare entry bigint; cap uuid; room record; r naturecare_private.captain_payment_requests;
  payment uuid; o public.orders; line text; receipt jsonb; received numeric;
begin
  if i.status not in ('pending','review') or nullif(p_tx,'') is null then raise exception 'الدفعة غير متاحة'; end if;
  -- Read the locked evidence again. Never accept a client-supplied settlement amount.
  select b.amount into strict received from naturecare_private.tsa_incoming b
    where b.wallet=i.wallet and b.tx=p_tx and b.currency='SYP' and b.used_by is null
      and b.reason is distinct from 'conflict' for update;
  if received not between 0.01 and 9999999999.99 or (i.kind='sale' and received<>i.amount) then
    raise exception 'قيمة الحوالة غير صالحة لهذا الطلب';
  end if;
  receipt := jsonb_build_object('id',i.id,'requested_amount',i.amount,'amount',received,'currency','SYP','tx',p_tx,'kind',i.kind);
  if i.kind='deposit' then
    if naturecare_private.financial_deposit_target(i.actor,coalesce(i.target->>'role','marketer'),
         coalesce(i.target->>'staff_request',i.target->>'membership_id')::uuid) is distinct from i.target
      then raise exception 'تغيّرت أهلية الحساب للإيداع'; end if;
    if not naturecare_private.ledger_add(i.actor,coalesce(i.target->>'role','marketer'),'shamcash_deposit',received,null,i.id,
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
    -- Release only this reservation. Other pending transfers and expenses still reduce both caps.
    if received>least(room.total-(room.pending_all-r.amount),room.part-(room.pending_part-r.amount)) then
      raise exception 'تغيّرت العهدة المتاحة للتسديد. راجع الدفعات المعلّقة';
    end if;
    payment := gen_random_uuid();
    line := 'حوالة شام كاش للإدارة #'||r.request_no||' · العملية '||p_tx;
    perform set_config('naturecare.payment_request','on',true);
    insert into public.captain_payments(id,captain_id,amount,note,scope) values(payment,cap,received,line,i.scope);
    perform set_config('naturecare.payment_request','',true);
    perform set_config('naturecare.tsa_request',i.id::text,true);
    update naturecare_private.captain_payment_requests set status='approved',amount=received,payment_id=payment,
      decided_at=clock_timestamp(),note=line where id=i.id;
    perform set_config('naturecare.tsa_request','',true);
    perform public.notify('captain',cap,'payment','success','وصلت دفعتك إلى الإدارة',
      'سُدّد من عهدتك '||public.fmt_money(received)||' · إيصال #'||r.request_no,null);
    return receipt||jsonb_build_object('payment_id',payment,'request_no',r.request_no,'scope',i.scope,
      'balance',room.total-received,'scope_balance',room.part-received);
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

-- Serialize manual and automatic evidence consumption in the same order. No claim itself reserves a transfer.
create or replace function naturecare_private.tsa_match(p_wallet text,p_tx text,p_manual uuid default null,p_reason text default null)
 returns text language plpgsql security definer set search_path='' as $$
declare r naturecare_private.tsa_incoming; i naturecare_private.tsa_intents; s naturecare_private.tsa_settings;
 why text; slip jsonb; manual boolean:=p_manual is not null; candidates uuid[];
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
  -- Amount can no longer identify a scope. Only one pre-verified identity and
  -- one open request may match. Do not select a delivery/shipping account by order.
  select array_agg(t.id) into candidates from naturecare_private.tsa_intents t
   join naturecare_private.tsa_senders a on a.kind=t.kind and a.subject=(t.target->>'subject')::uuid and a.sender=r.sender
   where a.personal and a.verified_at<=t.created_at and t.wallet=r.wallet and t.status in ('pending','review')
   and ((t.kind='deposit' and t.claim=r.tx) or (t.kind='captain' and t.target->>'personal_sender'=r.sender))
   and r.happened_at between date_trunc('second',t.created_at) and t.expires_at;
  if cardinality(candidates)>1 then
   update naturecare_private.tsa_intents set status='review',reason='ambiguous'
    where id=any(candidates) and status='pending';
   update naturecare_private.tsa_incoming set reason='ambiguous' where wallet=p_wallet and tx=p_tx;
   return 'review';
  end if;
  select * into i from naturecare_private.tsa_intents where id=candidates[1] for update;
 end if;
 if i.id is null or i.status not in ('pending','review') then
  update naturecare_private.tsa_incoming set reason=case when i.id is not null then 'additional'
     when r.note='' then 'no_code' else 'unknown_code' end where wallet=p_wallet and tx=p_tx;
  return 'unmatched';
 end if;
 if r.currency<>'SYP' or r.amount>9999999999.99 or (i.kind='sale' and r.amount<>i.amount) then why:='amount';
 elsif i.kind<>'sale' and r.amount<>i.amount and i.claim is not null and i.claim<>r.tx then why:='other_tx';
 elsif i.kind<>'sale' and r.amount<>i.amount and r.note='' and
    (not exists(select from naturecare_private.tsa_senders a where a.kind=i.kind and a.personal
       and a.subject=(i.target->>'subject')::uuid and a.sender=r.sender and a.verified_at<=i.created_at)
     or (i.kind='captain' and i.target->>'personal_sender' is distinct from r.sender)) then why:='sender';
 elsif r.happened_at not between date_trunc('second',i.created_at) and i.expires_at or r.happened_at>clock_timestamp()+interval '1 minute' then why:='time';
 elsif i.kind='captain' and i.target->>'source'='personal' and
   (r.sender is distinct from i.target->>'personal_sender' or r.note<>'' or not exists(
     select from naturecare_private.tsa_senders a where a.kind=i.kind and a.subject=(i.target->>'subject')::uuid
     and a.sender=r.sender and a.personal and a.verified_at<=i.created_at)) then why:='sender';
 elsif not manual then
  if i.status='review' then why:=coalesce(i.reason,'review');
  elsif i.claim is not null and i.claim<>r.tx then why:='other_tx';
  elsif r.note='' and (select count(*) from naturecare_private.tsa_intents t where
    t.wallet=p_wallet and (t.amount=r.amount or t.amount=i.amount or t.claim=r.tx) and t.status in ('pending','review') and
    r.happened_at between date_trunc('second',t.created_at) and t.expires_at)>1 then why:='ambiguous';
  elsif r.note='' and exists(select from naturecare_private.tsa_intents t
    where t.wallet=p_wallet and t.claim=r.tx and t.id<>i.id and t.status in ('pending','review')) then why:='ambiguous';
  elsif not s.enabled or s.gap_since is not null or r.amount>s.auto_limit then why:='verify';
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
      jsonb_build_object('id',i.id,'tx',p_tx,'requested_amount',i.amount,'received_amount',r.amount,'reason',p_reason));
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

-- The collector used the requested amount to prefilter personal captain remittances.
-- Include the verified sender's window, even on a different amount. Quarantine multiple
-- blank transfers in a single window before inspecting any one of them.
do $patch$
declare part record; src text; fn regprocedure;
begin
 for part in select * from (values
 ('public.tsa_finish(uuid,jsonb)',
  $$ for e in select value from jsonb_array_elements(p_data->'rows') loop$$,
  $$ update naturecare_private.tsa_intents t set status='review',reason='ambiguous'
    where t.wallet=s.wallet and t.kind='captain' and t.status='pending' and t.target ? 'personal_sender'
      and (select count(distinct x->>'tx') from jsonb_array_elements(p_data->'rows') x
        where x->>'note'='' and x->>'sender'=t.target->>'personal_sender'
          and (x->>'at')::timestamptz between date_trunc('second',t.created_at) and t.expires_at
          and not exists(select from naturecare_private.tsa_incoming v where v.wallet=s.wallet
            and v.tx=x->>'tx' and v.used_by is not null))>1;
 for e in select value from jsonb_array_elements(p_data->'rows') loop$$),
 ('public.tsa_finish(uuid,jsonb)',
  $$and t.amount=(e->>'amount')::numeric$$,
  $$and (t.amount=(e->>'amount')::numeric or (e->>'note'='' and t.kind='captain'
     and t.target->>'personal_sender'=e->>'sender' and (e->>'at')::timestamptz<=t.expires_at))$$),
 ('public.owner_tsa(text,jsonb)',
  $$and b.amount=t.amount and b.happened_at$$,
  $$and b.happened_at$$),
 ('public.owner_tsa(text,jsonb)',
  $$select coalesce(sum(amount),0) from naturecare_private.tsa_intents$$,
  $$select coalesce(sum(coalesce((receipt->>'amount')::numeric,amount)),0) from naturecare_private.tsa_intents$$),
 ('public.tsa_payment(text,jsonb)',
  $$sender=i.target->>'personal_sender' and note='' and amount=i.amount and happened_at$$,
  $$sender=i.target->>'personal_sender' and note='' and used_by is null and happened_at$$)
 ) as edits(signature,needle,replacement) loop
  fn:=part.signature::regprocedure;
  src:=pg_get_functiondef(fn);
  if cardinality(string_to_array(src,part.needle)) is distinct from 2 then
   raise exception 'Missing or ambiguous amount rule in %',fn;
  end if;
  execute replace(src,part.needle,part.replacement);
 end loop;
end $patch$;
