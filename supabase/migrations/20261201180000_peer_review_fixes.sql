-- Review fixes for the captain peer operations (#92/#94), on top of the unchanged imported peer migrations.
-- 1. A wallet-paid delivery fee is the captain's wage, not cash leaving the captain: it never consumes a peer hold.
-- 2. Receipt (captain or administrative) is not re-checked against the sender's custody; the hold was validated at
--    send and cash-outs are guarded. An administrative settlement no longer requires the original pairing.
-- 3. captain_balances includes peer cash for trusted server callers (service role, scheduled jobs, monitoring).
-- 4. Rebuilt reversal rows keep their reversal note; the custody log filters include peer rows.
-- 5. A count-only attention read for the console home.
begin;
set local lock_timeout='5s';

create or replace function naturecare_private.peer_payment_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare held numeric; available numeric;
begin
 if new.kind='wallet_fee' then return new; end if;
 -- Same captain lock as receipt, pickup delivery and peer submission. Updates restore their own old debit.
 perform 1 from public.captains where id in (new.captain_id,case when tg_op='UPDATE' then old.captain_id end) order by id for update;
 held:=naturecare_private.peer_reserved(new.captain_id);
 if held>0 then
  available:=naturecare_private.custody_balance(new.captain_id)-held;
  if tg_op='UPDATE' and old.captain_id=new.captain_id and old.kind<>'wallet_fee' then available:=available+old.amount; end if;
  if new.amount>available then raise exception 'المبلغ يتجاوز المتاح بعد حجز التحويلات إلى الكباتن؛ المتاح %',greatest(0,available); end if;
 end if;
 return new;
end $$;

create or replace function public.peer_transfer_action(p_id uuid,p_request uuid,p_revision integer,p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
<<peer_work>>
declare me uuid:=public.my_captain_id(); admin boolean:=public.is_admin(); actor uuid:=public.current_business_auth_id();
 actor_name text; t naturecare_private.peer_transfers; previous naturecare_private.peer_events; s naturecare_private.peer_settings;
 from_cap public.captains; to_cap public.captains; from_wh public.warehouses; to_wh public.warehouses;
 sender uuid; receiver uuid; kind text; amount numeric; currency text; memo text:=btrim(coalesce(p_payload->>'note',''));
 lines jsonb; line jsonb; product uuid; quantity numeric; ids uuid[]; before_sender numeric; before_receiver numeric;
 receipt jsonb; postings jsonb; result jsonb; next_status text; rec record; sign integer:=1; available numeric;
begin
 if actor is null or (me is null and not admin) then raise exception 'غير مسموح'; end if;
 if p_id is null or p_request is null or p_revision is null or p_revision<0 or jsonb_typeof(p_payload) is distinct from 'object'
  or length(memo)>500 or octet_length(p_payload::text)>100000 or p_action is null or p_action not in ('send','handover','accept','dispute','reject','cancel','correct','admin_return','admin_accept','reverse') then raise exception 'بيانات العملية غير صالحة'; end if;
 -- A transfer ID serializes creation/retries. Captain locks always precede the transfer row and stock locks.
 perform pg_advisory_xact_lock(hashtextextended('naturecare-peer:'||p_id,0));
 select * into t from naturecare_private.peer_transfers where id=p_id;
 if t.id is null then sender:=me;receiver:=(p_payload->>'receiver_id')::uuid;else sender:=t.sender_id;receiver:=t.receiver_id;end if;
 if p_action='send' and (sender is null or receiver is null or sender=receiver) then raise exception 'اختر كابتناً آخر مستلماً'; end if;
 perform 1 from public.captains where id in(sender,receiver) order by id for update;
 select * into t from naturecare_private.peer_transfers where id=p_id for update;
 if t.id is not null and not admin and not coalesce(me in(t.sender_id,t.receiver_id),false) then raise exception 'العملية غير متاحة لهذا الحساب';end if;
 select * into previous from naturecare_private.peer_events where transfer_id=p_id and request_id=p_request;
 if found then
  if previous.actor_id<>actor or previous.action<>p_action or previous.payload<>p_payload or previous.revision<>p_revision+1 then raise exception 'مفتاح الإرسال مستخدم لعملية أخرى';end if;
  -- The result contains no other party's balances and is stable even if a later revision has been recorded.
  return previous.result;
 end if;
 if (p_action='send' and(t.id is not null or p_revision<>0)) or(p_action<>'send' and(t.id is null or t.revision<>p_revision)) then
  raise exception 'تغيّرت العملية؛ افتح أحدث نسخة وراجع البيانات';end if;
 select * into s from naturecare_private.peer_settings where id;
 if p_action='send' then
  kind:=p_payload->>'kind';
  if kind not in('cash','stock') or kind is null then raise exception 'نوع العملية غير صالح';end if;
  if (kind='cash' and not s.cash_enabled) or(kind='stock' and not s.stock_enabled) then raise exception 'هذه الخدمة غير مفعلة من الإدارة';end if;
 else kind:=t.kind;end if;
 -- An administrative settlement records an already documented physical handover. It must stay possible after a
 -- captain is deactivated or moved, so only captain-initiated steps re-check the pairing.
 if p_action in('send','correct','accept') then
  select * into from_cap from public.captains where id=sender;
  select * into to_cap from public.captains where id=receiver;
  select * into from_wh from public.warehouses where id=from_cap.warehouse_id for share;
  select * into to_wh from public.warehouses where id=to_cap.warehouse_id for share;
  if not coalesce(from_cap.active and to_cap.active and from_wh.id<>to_wh.id and from_wh.province_id=to_wh.province_id,false)
   or not exists(select 1 from public.delivery_provinces where id=from_wh.province_id and active)
   or(t.id is not null and row(from_wh.id,to_wh.id,from_wh.province_id) is distinct from row(t.source_id,t.destination_id,t.province_id)) then
   raise exception 'تغيّر ربط الكابتن أو المستودع أو المحافظة؛ تحتاج العملية مراجعة الإدارة';
  end if;
 end if;
 actor_name:=coalesce((select name from public.captains where id=me),'الإدارة');
 if p_action in('send','correct') then
  if p_action='correct' and(me is distinct from sender or t.status not in('pending','disputed') or t.handed_over) then raise exception 'لا يمكن تعديل أصول سُلّمت؛ ارفع الاختلاف للإدارة';end if;
  if p_action='correct' and((p_payload?'receiver_id' and (p_payload->>'receiver_id')::uuid is distinct from receiver)
   or(p_payload?'kind' and p_payload->>'kind' is distinct from kind)) then
   raise exception 'التصحيح لا يغيّر المستلم أو نوع العملية؛ ألغها قبل التسليم وأنشئ عملية مستقلة';
  end if;
  amount:=null;currency:=null;
  if kind='cash' then
   if exists(select 1 from naturecare_private.custody_entries e where e.captain_id in(sender,receiver) and e.currency<>naturecare_private.currency_label() group by e.captain_id,e.currency having sum(e.amount)<>0) then raise exception 'عملة العهدة تحتاج مطابقة الإدارة قبل التحويل';end if;
   amount:=(p_payload->>'amount')::numeric;currency:=p_payload->>'currency';
   if amount is null or not(amount between 0.01 and 9999999999.99) or amount<>round(amount,2)
    or currency is distinct from naturecare_private.currency_label() or(s.max_amount is not null and amount>s.max_amount) then raise exception 'مبلغ التحويل أو العملة غير صالح أو يتجاوز حد الإدارة';end if;
   available:=naturecare_private.custody_balance(sender)-naturecare_private.peer_reserved(sender,p_id,currency);
   if amount>available then raise exception 'العهدة المتاحة لا تكفي للتحويل؛ المتاح %',greatest(0,available);end if;
  else
   lines:=p_payload->'items';
   if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 150 then raise exception 'أضف من منتج واحد إلى150منتجاً';end if;
   ids:=array(select (v->>'product_id')::uuid from jsonb_array_elements(lines)v);
   if(array(select distinct x from unnest(ids)x order by x)) is distinct from(array(select x from unnest(ids)x order by x)) or array_position(ids,null) is not null then raise exception 'لا تكرر المنتج في المناقلة';end if;
   perform public.lock_stock(array[from_wh.id],array(select distinct x from unnest(ids||coalesce(array(select product_id from naturecare_private.peer_items where transfer_id=p_id),'{}'::uuid[]))x order by x));
   for line in select * from jsonb_array_elements(lines) loop
    product:=(line->>'product_id')::uuid;quantity:=(line->>'qty')::numeric;
    if quantity is null or quantity<>trunc(quantity) or quantity not between 1 and 2147483647 or not exists(select 1 from public.products where id=product and active) then raise exception 'أدخل كمية صحيحة موجبة لمنتج فعال';end if;
    select st.qty-coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=st.warehouse_id and r.product_id=st.product_id and r.peer_transfer_id is distinct from p_id),0)
     into available from public.stock st where st.warehouse_id=from_wh.id and st.product_id=product;
    if available is null or quantity>available then raise exception 'الكمية المتاحة غير كافية للمنتج؛ راجع المحجوز والمتاح';end if;
   end loop;
  end if;
  if p_action='send' then
   insert into naturecare_private.peer_transfers(id,kind,sender_id,receiver_id,source_id,destination_id,province_id,sender_name,receiver_name,source_name,destination_name,status,revision,amount,currency,note)
    values(p_id,kind,sender,receiver,from_wh.id,to_wh.id,from_wh.province_id,from_cap.name,to_cap.name,from_wh.name,to_wh.name,'pending',1,amount,currency,memo) returning * into t;
  else
   delete from public.stock_reservations where peer_transfer_id=p_id;
   delete from naturecare_private.peer_items where transfer_id=p_id;
   update naturecare_private.peer_transfers set amount=peer_work.amount,currency=peer_work.currency,note=memo,status='pending',revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into t;
  end if;
  if kind='stock' then
   insert into naturecare_private.peer_items(transfer_id,product_id,name,image,qty,unit_cost)
   select p_id,p.id,p.name,(select coalesce(m.thumb_url,m.url) from public.product_media m where m.product_id=p.id and m.kind='image' order by (m.role='card') desc,m.position,m.id limit 1),(v->>'qty')::integer,p.cost
   from jsonb_array_elements(lines)v join public.products p on p.id=(v->>'product_id')::uuid;
   insert into public.stock_reservations(peer_transfer_id,warehouse_id,product_id,qty) select p_id,from_wh.id,product_id,qty from naturecare_private.peer_items where transfer_id=p_id;
  end if;
 elsif p_action in('accept','admin_accept','reverse') then
  if p_action='accept' and(me is distinct from receiver or t.status<>'pending') then raise exception 'التأكيد للمستلم وعلى أحدث عملية بانتظار الاستلام';end if;
  if p_action='admin_accept' and(not admin or t.status not in('pending','disputed') or memo='' or (p_payload->>'received')::boolean is distinct from true) then raise exception 'يلزم توثيق الاستلام الفعلي وسبب التسوية الإدارية';end if;
  if p_action='reverse' and(not admin or t.status<>'accepted' or memo='' or (p_payload->>'returned')::boolean is distinct from true) then raise exception 'العكس للإدارة بعد توثيق إعادة الأصول فعلياً';end if;
  if p_action='reverse' then sign:=-1;end if;
  if kind='cash' then
   if p_action<>'reverse' and(t.currency is distinct from naturecare_private.currency_label() or exists(select 1 from naturecare_private.custody_entries e where e.captain_id in(sender,receiver) and e.currency<>t.currency group by e.captain_id,e.currency having sum(e.amount)<>0)) then raise exception 'عملة العهدة تحتاج مطابقة الإدارة قبل التحويل';end if;
   before_sender:=naturecare_private.peer_balance(sender,t.currency);before_receiver:=naturecare_private.peer_balance(receiver,t.currency);
   -- The sender's hold was validated at send/correct and every cash-out is checked against holds by
   -- peer_payment_guard. A later non-cash change (a wallet-paid delivery fee, a collection correction) must not
   -- strand cash that has physically changed hands, so receipt is not re-checked. Reversal still needs the
   -- receiver's unreserved custody.
   if p_action='reverse' then
    available:=before_receiver-naturecare_private.peer_reserved(receiver,null,t.currency);
    if t.amount>available then raise exception 'العهدة المتاحة لا تكفي لعكس العملية؛ راجع الحجز أو الرصيد';end if;
   end if;
   if sender is null or receiver is null then raise exception 'حساب أحد الطرفين غير متاح للمطابقة';end if;
   receipt:=jsonb_build_object('sender',jsonb_build_object('before',before_sender,'after',before_sender-sign*t.amount),
    'receiver',jsonb_build_object('before',before_receiver,'after',before_receiver+sign*t.amount));
   postings:=jsonb_build_array(jsonb_build_object('captain_id',sender,'amount',-sign*t.amount,'kind',case when sign=1 then 'peer_out' else 'peer_reverse_in' end),
    jsonb_build_object('captain_id',receiver,'amount',sign*t.amount,'kind',case when sign=1 then 'peer_in' else 'peer_reverse_out' end));
   insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,note,peer_transfer_id,peer_request_id)
    select (v->>'captain_id')::uuid,clock_timestamp(),v->>'kind',(v->>'amount')::numeric,t.currency,
     case when sign=1 then 'تحويل عهدة بين الكباتن #' else 'عكس تحويل عهدة #' end||t.transfer_no,p_id,p_request from jsonb_array_elements(postings)v;
  else
   ids:=array(select product_id from naturecare_private.peer_items where transfer_id=p_id order by product_id);
   perform public.lock_stock(array[t.source_id,t.destination_id],ids);
   for rec in select * from naturecare_private.peer_items where transfer_id=p_id order by product_id loop
    select st.qty-coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=st.warehouse_id and r.product_id=st.product_id and r.peer_transfer_id is distinct from p_id),0)
     into available from public.stock st where st.warehouse_id=case when sign=1 then t.source_id else t.destination_id end and st.product_id=rec.product_id;
    if available is null or available<rec.qty then raise exception 'المخزون المتاح لا يكفي لاعتماد الكمية أو عكسها';end if;
   end loop;
   receipt:=jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'source_before',coalesce(a.qty,0),'source_after',coalesce(a.qty,0)-sign*i.qty,
    'destination_before',coalesce(b.qty,0),'destination_after',coalesce(b.qty,0)+sign*i.qty)) from naturecare_private.peer_items i
     left join public.stock a on a.warehouse_id=t.source_id and a.product_id=i.product_id left join public.stock b on b.warehouse_id=t.destination_id and b.product_id=i.product_id where i.transfer_id=p_id),'[]'::jsonb));
   delete from public.stock_reservations where peer_transfer_id=p_id;
   for rec in select * from naturecare_private.peer_items where transfer_id=p_id order by product_id loop
    update public.stock set qty=qty-rec.qty where warehouse_id=case when sign=1 then t.source_id else t.destination_id end and product_id=rec.product_id;
    insert into public.stock(warehouse_id,product_id,qty) values(case when sign=1 then t.destination_id else t.source_id end,rec.product_id,rec.qty)
     on conflict(warehouse_id,product_id) do update set qty=public.stock.qty+excluded.qty;
    insert into public.stock_movements(warehouse_id,product_id,qty,kind,note,peer_transfer_id,peer_request_id) values
     (t.source_id,rec.product_id,-sign*rec.qty,case when sign=1 then 'transfer_out' else 'transfer_in' end,'مناقلة بين الكباتن #'||t.transfer_no,p_id,p_request),
     (t.destination_id,rec.product_id,sign*rec.qty,case when sign=1 then 'transfer_in' else 'transfer_out' end,'مناقلة بين الكباتن #'||t.transfer_no,p_id,p_request);
   end loop;
  end if;
  update naturecare_private.peer_transfers set status=case when sign=1 then 'accepted' else 'reversed' end,revision=revision+1,
   handed_over=true,accepted_at=case when sign=1 then clock_timestamp() else accepted_at end,
   receipt=case when sign=1 then peer_work.receipt else peer_transfers.receipt end,updated_at=clock_timestamp() where id=p_id returning * into t;
 elsif p_action='handover' then
  if me is distinct from sender or t.status<>'pending' or t.handed_over then raise exception 'لا يمكن تسجيل التسليم لهذه العملية';end if;
  update naturecare_private.peer_transfers set handed_over=true,handed_over_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into t;
 elsif p_action='dispute' then
  if me is distinct from receiver or t.status not in('pending','disputed') or memo='' then raise exception 'سجّل سبب اختلاف الاستلام من حساب المستلم';end if;
  if kind='cash' and p_payload?'actual_amount' then
   amount:=(p_payload->>'actual_amount')::numeric;
   if amount is null or amount not between 0 and 9999999999.99 or amount<>round(amount,2) then raise exception 'أدخل المبلغ الفعلي بدقة صحيحة';end if;
  elsif kind='stock' and p_payload?'items' then
   lines:=p_payload->'items';
   if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 150 then raise exception 'كميات المطابقة غير صالحة';end if;
   ids:=array(select (v->>'product_id')::uuid from jsonb_array_elements(lines)v);
   if cardinality(ids)<>(select count(distinct x) from unnest(ids)x) then raise exception 'لا تكرر المنتج في محضر الاختلاف';end if;
   for line in select * from jsonb_array_elements(lines) loop
    quantity:=(line->>'qty')::numeric;
    if quantity is null or quantity not between 0 and 2147483647 or quantity<>trunc(quantity)
     or not exists(select 1 from naturecare_private.peer_items where transfer_id=p_id and product_id=(line->>'product_id')::uuid) then raise exception 'كميات المطابقة غير صالحة';end if;
   end loop;
  end if;
  update naturecare_private.peer_transfers set status='disputed',handed_over=true,revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into t;
 else
  if p_action='cancel' and(me is distinct from sender or t.status not in('pending','disputed') or t.handed_over) then raise exception 'لا يلغى حجز أصول سُلّمت؛ ارفعها للمطابقة';end if;
  if p_action='reject' and(me is distinct from receiver or t.status<>'pending' or t.handed_over or memo='' or (p_payload->>'not_received')::boolean is distinct from true) then raise exception 'الرفض بعد تأكيد عدم الاستلام فقط؛ خلاف ذلك سجّل اختلافاً';end if;
  if p_action='admin_return' and(not admin or t.status not in('pending','disputed') or memo='' or(p_payload->>'returned')::boolean is distinct from true) then raise exception 'يلزم توثيق عدم التسليم أو الإرجاع الفعلي من الإدارة';end if;
  if kind='stock' then perform public.lock_stock(array[t.source_id],array(select product_id from naturecare_private.peer_items where transfer_id=p_id));end if;
  delete from public.stock_reservations where peer_transfer_id=p_id;
  update naturecare_private.peer_transfers set status=case when p_action='reject' then 'rejected' else 'cancelled' end,revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into t;
 end if;
 result:=jsonb_build_object('id',t.id,'reference',case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no,'status',t.status,'revision',t.revision);
 insert into naturecare_private.peer_events(transfer_id,request_id,revision,action,payload,actor_id,actor_name,status,result,postings,snapshot)
  values(p_id,p_request,t.revision,p_action,p_payload,actor,actor_name,t.status,result,postings,
   (to_jsonb(t)-'receipt')||jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(i)-'unit_cost'-'transfer_id' order by i.product_id) from naturecare_private.peer_items i where transfer_id=p_id),'[]'::jsonb)));
 perform naturecare_private.peer_notify(p_id,case p_action when 'send' then 'عملية جديدة بانتظار تأكيد المستلم.' when 'accept' then 'تم تأكيد الاستلام وتحديث السجلات.'
  when 'handover' then 'سجّل المرسل التسليم الفعلي؛ راجع الوارد وأكّد ما استلمته.' when 'dispute' then 'يوجد اختلاف في الاستلام يحتاج المطابقة.' when 'correct' then 'عُدّلت العملية؛ راجع أحدث بياناتها قبل التأكيد.'
  when 'reverse' then 'سُجّل عكس موثق للعملية.' else 'حُدّثت العملية. راجع سجلها.' end,p_action in('dispute','admin_return','admin_accept','reverse'));
 return result;
end $$;

create or replace function public.captain_peer_cash_net(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 -- Server callers without an end-user session (service role, scheduled jobs, monitoring) are trusted; anon cannot
 -- execute this function. Other end users get 0: row security already hides other captains' balance rows, and a
 -- definer function reading another captain under a captain's session keeps the previous value.
 select case when auth.uid() is null or public.is_admin() or public.my_captain_id()=p_captain then
  (select coalesce(sum(amount),0) from naturecare_private.custody_entries where captain_id=p_captain and peer_transfer_id is not null)
 else 0 end
$$;

create or replace function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from naturecare_private.custody_entries;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
  select o.captain_id, coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',
    naturecare_private.order_custody_value(o.owed_amount, o.items_total), naturecare_private.currency_label(), o.id,
    'تحصيل الطلب #' || o.order_no, 'backfill'
  from public.orders o
  where o.status = 'delivered' and o.captain_id is not null
    and naturecare_private.order_custody_value(o.owed_amount, o.items_total) <> 0;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, order_id, note, source)
  select p.captain_id, p.created_at, case p.kind when 'withdrawal' then 'pickup_payout' when 'wallet_fee' then 'wallet_delivery_fee' else 'admin_payment' end,
    -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.wallet_order_id, p.note, 'backfill'
  from public.captain_payments p;
  -- Peer events retain the immutable two-sided postings even when legacy restore rebuilds the base ledger.
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,note,source,peer_transfer_id,peer_request_id)
  select (v->>'captain_id')::uuid,e.occurred_at,v->>'kind',(v->>'amount')::numeric,t.currency,
    case when v->>'kind' in('peer_in','peer_out') then 'تحويل عهدة بين الكباتن #' else 'عكس تحويل عهدة #' end||t.transfer_no,'backfill',t.id,e.request_id
  from naturecare_private.peer_events e join naturecare_private.peer_transfers t on t.id=e.transfer_id
    cross join lateral jsonb_array_elements(coalesce(e.postings,'[]'))v
  where exists(select 1 from public.captains c where c.id=(v->>'captain_id')::uuid);
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;

create or replace function public.captain_custody_log(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_kind text DEFAULT NULL::text, p_direction text DEFAULT NULL::text, p_search text DEFAULT ''::text, p_desc boolean DEFAULT false, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today());
  d2 date := coalesce(p_to, p_from, naturecare_private.today()); t1 timestamptz; t2 timestamptz;
  q text := lower(btrim(coalesce(p_search, ''))); lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  if p_direction is not null and p_direction not in ('in','out') then raise exception 'اتجاه غير صالح'; end if;
  t1 := naturecare_private.day_start(d1); t2 := naturecare_private.day_start(d2 + 1);
  with r as (select * from naturecare_private.custody_rows(me) where at >= t1 and at < t2),
  f as (select r.* from r left join public.orders o on o.id = r.order_id
    left join naturecare_private.withdrawals w on w.id = r.withdrawal_id
    where (p_kind is null or r.kind = p_kind or (p_kind = 'adjustment' and r.kind in ('collection_reversal','collection_adjust','payment_reversal','peer_reverse_in','peer_reverse_out'))
      or (p_kind = 'peer' and r.kind in ('peer_in','peer_out','peer_reverse_in','peer_reverse_out')))
      and (p_direction is null or (p_direction = 'in' and r.amount > 0) or (p_direction = 'out' and r.amount < 0))
      and (q = '' or r.seq::text = ltrim(q, '#') or o.order_no::text = ltrim(q, '#') or w.request_no::text = ltrim(q, '#')
        or strpos(lower(coalesce(o.customer_name, '')), q) > 0 or strpos(lower(coalesce(r.note, '')), q) > 0
        or strpos(lower(coalesce(w.recipient_name, naturecare_private.person_name(w.user_id), '')), q) > 0))
  select jsonb_build_object(
    'currency', naturecare_private.currency_label(), 'from', d1, 'to', d2, 'as_of', now(),
    'current', d2 >= naturecare_private.today(),
    'opening', naturecare_private.custody_balance(me, t1),
    'closing', naturecare_private.custody_balance(me, t2),
    'day', jsonb_build_object('count', (select count(*) from r), 'in', coalesce((select sum(amount) from r where amount > 0), 0),
      'out', coalesce((select -sum(amount) from r where amount < 0), 0), 'net', coalesce((select sum(amount) from r), 0)),
    'filtered', jsonb_build_object('count', (select count(*) from f), 'in', coalesce((select sum(amount) from f where amount > 0), 0),
      'out', coalesce((select -sum(amount) from f where amount < 0), 0), 'net', coalesce((select sum(amount) from f), 0)),
    'rows', coalesce((select jsonb_agg(naturecare_private.custody_row_json(x.seq, x.at, x.kind, x.amount, x.currency, x.order_id,
        x.payment_id, x.withdrawal_id, x.note, x.source, x.balance_after) order by x.rn)
      from (select f.*, row_number() over (order by case when p_desc then f.at end desc, case when p_desc then f.seq end desc,
          f.at, f.seq) rn from f) x
      where x.rn > greatest(coalesce(p_offset, 0), 0) and x.rn <= greatest(coalesce(p_offset, 0), 0) + lim), '[]'::jsonb)
  ) into result;
  return result;
end $function$;

create function public.peer_transfer_attention() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare hours integer;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select escalation_hours into hours from naturecare_private.peer_settings where id;
 return (select jsonb_build_object('pending',count(*) filter(where status='pending'),'disputed',count(*) filter(where status='disputed'),
  'overdue',count(*) filter(where hours is not null and updated_at<now()-make_interval(hours=>hours)))
  from naturecare_private.peer_transfers where status in('pending','disputed'));
end $$;

revoke all on function naturecare_private.peer_payment_guard(),naturecare_private.rebuild_custody() from public,anon,authenticated;
revoke all on function public.peer_transfer_action(uuid,uuid,integer,text,jsonb),public.captain_peer_cash_net(uuid),
 public.captain_custody_log(date,date,text,text,text,boolean,integer,integer),public.peer_transfer_attention() from public,anon;
grant execute on function public.peer_transfer_action(uuid,uuid,integer,text,jsonb),public.captain_peer_cash_net(uuid),
 public.captain_custody_log(date,date,text,text,text,boolean,integer,integer),public.peer_transfer_attention() to authenticated;
notify pgrst,'reload schema';
commit;
