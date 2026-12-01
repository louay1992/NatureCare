-- Captain peer operations: stock and cash remain the company's assets. A request holds assets;
-- only the recipient's confirmed receipt posts the two sides in the existing ledgers.
begin;
set local lock_timeout = '5s';

create table naturecare_private.peer_settings (
 id boolean primary key default true check(id), stock_enabled boolean not null default false,
 cash_enabled boolean not null default false, max_amount numeric(14,2), reminder_hours integer,
 escalation_hours integer, revision integer not null default 0,
 check(max_amount is null or (max_amount>0 and max_amount<=9999999999.99)),
 check(reminder_hours is null or reminder_hours between 1 and 720),
 check(escalation_hours is null or escalation_hours between 1 and 2160),
 check(reminder_hours is null or escalation_hours is null or escalation_hours>reminder_hours)
);
insert into naturecare_private.peer_settings(id) values(true);
create table naturecare_private.peer_transfers (
 id uuid primary key, transfer_no bigint generated always as identity unique,
 kind text not null check(kind in ('stock','cash')),
 sender_id uuid references public.captains(id) on delete set null,
 receiver_id uuid references public.captains(id) on delete set null,
 source_id uuid, destination_id uuid, province_id uuid,
 sender_name text not null, receiver_name text not null, source_name text, destination_name text,
 status text not null check(status in ('pending','disputed','accepted','rejected','cancelled','reversed')),
 revision integer not null check(revision>0), amount numeric(14,2), currency text,
 note text not null default '' check(length(note)<=500), handed_over boolean not null default false,
 handed_over_at timestamptz, accepted_at timestamptz, receipt jsonb,
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
 check(sender_id is null or receiver_id is null or sender_id<>receiver_id),
 check((kind='cash' and amount>0 and amount<=9999999999.99 and currency is not null) or (kind='stock' and amount is null))
);
create index peer_transfers_sender on naturecare_private.peer_transfers(sender_id,status,updated_at desc);
create index peer_transfers_receiver on naturecare_private.peer_transfers(receiver_id,status,updated_at desc);
create index peer_transfers_time on naturecare_private.peer_transfers(updated_at desc,id);
-- Names, image and cost are a historical snapshot. A removed catalogue product must not erase the receipt.
create table naturecare_private.peer_items (
 transfer_id uuid not null references naturecare_private.peer_transfers(id), product_id uuid not null,
 name text not null, image text, qty integer not null check(qty>0), unit_cost numeric,
 primary key(transfer_id,product_id)
);
create table naturecare_private.peer_events (
 transfer_id uuid not null references naturecare_private.peer_transfers(id), request_id uuid not null,
 revision integer not null, action text not null, payload jsonb not null,
 actor_id uuid not null, actor_name text not null, status text not null,
 result jsonb not null, postings jsonb, snapshot jsonb not null, occurred_at timestamptz not null default clock_timestamp(),
 primary key(transfer_id,request_id), unique(transfer_id,revision)
);
create table naturecare_private.peer_notice_keys (
 transfer_id uuid not null references naturecare_private.peer_transfers(id), kind text not null,
 created_at timestamptz not null default clock_timestamp(), primary key(transfer_id,kind)
);
do $$declare t text;begin
 foreach t in array array['peer_settings','peer_transfers','peer_items','peer_events','peer_notice_keys'] loop
  execute format('alter table naturecare_private.%I enable row level security',t);
  execute format('revoke all on naturecare_private.%I from public,anon,authenticated',t);
 end loop;
end $$;

do $$declare k text;begin
 for k in select conname from pg_constraint where conrelid='public.stock_reservations'::regclass
  and contype='c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop
  execute format('alter table public.stock_reservations drop constraint %I',k);
 end loop;
end $$;
alter table public.stock_reservations add column peer_transfer_id uuid,
 add foreign key(peer_transfer_id,product_id) references naturecare_private.peer_items(transfer_id,product_id),
 add unique(peer_transfer_id,product_id), add check(num_nonnulls(order_id,transfer_id,club_claim_id,peer_transfer_id)=1);
alter table public.stock_movements add column peer_transfer_id uuid,
 add column peer_request_id uuid,
 add foreign key(peer_transfer_id,peer_request_id) references naturecare_private.peer_events(transfer_id,request_id)
  match full deferrable initially deferred;
create unique index peer_stock_post_once on public.stock_movements(peer_transfer_id,peer_request_id,warehouse_id,product_id)
 where peer_transfer_id is not null;
alter table public.notifications add column peer_transfer_id uuid references naturecare_private.peer_transfers(id);
alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check,
 add check(kind in ('collection','collection_reversal','collection_adjust','admin_payment','pickup_payout',
  'payment_reversal','peer_in','peer_out','peer_reverse_in','peer_reverse_out')),
 add column peer_transfer_id uuid references naturecare_private.peer_transfers(id), add column peer_request_id uuid;
create unique index peer_cash_post_once on naturecare_private.custody_entries(peer_transfer_id,peer_request_id,captain_id)
 where peer_transfer_id is not null;

create function naturecare_private.peer_balance(p_captain uuid,p_currency text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(amount),0) from naturecare_private.custody_entries where captain_id=p_captain and currency=p_currency
$$;
create function naturecare_private.peer_reserved(p_captain uuid,p_except uuid default null,p_currency text default null) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(amount),0) from naturecare_private.peer_transfers
 where sender_id=p_captain and kind='cash' and status in ('pending','disputed') and id is distinct from p_except and (p_currency is null or currency=p_currency)
$$;
-- The public view can call this narrow projection; other captains' net activity is never exposed through the RPC.
create function public.captain_peer_cash_net(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() or public.my_captain_id()=p_captain then
  (select coalesce(sum(amount),0) from naturecare_private.custody_entries where captain_id=p_captain and peer_transfer_id is not null)
 else 0 end
$$;
revoke all on function public.captain_peer_cash_net(uuid) from public,anon;
grant execute on function public.captain_peer_cash_net(uuid) to authenticated;
create or replace view public.captain_balances with(security_invoker=true) as
select c.id captain_id,c.name,
 coalesce((select sum(coalesce(o.owed_amount,o.items_total)) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) delivered_total,
 coalesce((select sum(o.delivery_fee) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) fees_total,
 coalesce((select count(*) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) delivered_count,
 coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=c.id),0) paid_total,
 coalesce((select sum(coalesce(o.owed_amount,o.items_total)) from public.orders o where o.captain_id=c.id and o.status='delivered'),0)
 -coalesce((select sum(p.amount) from public.captain_payments p where p.captain_id=c.id),0)+public.captain_peer_cash_net(c.id) balance,
 coalesce((select sum(o.items_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) sales_total,
 coalesce((select sum(o.list_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) list_total,
 coalesce((select sum(o.items_total-o.list_total) from public.orders o where o.captain_id=c.id and o.status='delivered'),0) variance,
 public.captain_peer_cash_net(c.id) peer_net
from public.captains c;

create or replace function naturecare_private.captain_custody(p_captain uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select naturecare_private.custody_balance(p_captain)
$$;
create function naturecare_private.peer_payment_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare held numeric; available numeric;
begin
 -- Same captain lock as receipt, pickup delivery and peer submission. Updates restore their own old debit.
 perform 1 from public.captains where id in (new.captain_id,case when tg_op='UPDATE' then old.captain_id end) order by id for update;
 held:=naturecare_private.peer_reserved(new.captain_id);
 if held>0 then
  available:=naturecare_private.custody_balance(new.captain_id)-held;
  if tg_op='UPDATE' and old.captain_id=new.captain_id then available:=available+old.amount; end if;
  if new.amount>available then raise exception 'المبلغ يتجاوز المتاح بعد حجز التحويلات إلى الكباتن؛ المتاح %',greatest(0,available); end if;
 end if;
 return new;
end $$;
create trigger peer_cash_holds before insert or update of amount,captain_id on public.captain_payments
 for each row execute function naturecare_private.peer_payment_guard();

create function public.peer_transfer_settings(p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s naturecare_private.peer_settings;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select * into s from naturecare_private.peer_settings where id for update;
 if p_settings is not null then
  if jsonb_typeof(p_settings)<>'object' then raise exception 'إعدادات العمليات غير صالحة'; end if;
  if p_settings ? 'revision' and (p_settings->>'revision')::integer<>s.revision then raise exception 'تغيّرت الإعدادات؛ حدّث الصفحة'; end if;
  update naturecare_private.peer_settings set stock_enabled=coalesce((p_settings->>'stock_enabled')::boolean,s.stock_enabled),
   cash_enabled=coalesce((p_settings->>'cash_enabled')::boolean,s.cash_enabled),
   max_amount=case when p_settings?'max_amount' then (p_settings->>'max_amount')::numeric else s.max_amount end,
   reminder_hours=case when p_settings?'reminder_hours' then (p_settings->>'reminder_hours')::integer else s.reminder_hours end,
   escalation_hours=case when p_settings?'escalation_hours' then (p_settings->>'escalation_hours')::integer else s.escalation_hours end,
   revision=revision+1 where id returning * into s;
 end if;
 return to_jsonb(s)-'id';
end $$;

create function naturecare_private.peer_actions(t naturecare_private.peer_transfers,p_me uuid,p_admin boolean) returns jsonb
language sql stable set search_path='' as $$
 select to_jsonb(array_remove(array[
  case when p_me=t.receiver_id and t.status='pending' then 'accept' end,
  case when p_me=t.receiver_id and t.status in ('pending','disputed') then 'dispute' end,
  case when p_me=t.receiver_id and t.status='pending' and not t.handed_over then 'reject' end,
  case when p_me=t.sender_id and t.status='pending' and not t.handed_over then 'handover' end,
  case when p_me=t.sender_id and t.status in ('pending','disputed') and not t.handed_over then 'cancel' end,
  case when p_me=t.sender_id and t.status in ('pending','disputed') and not t.handed_over then 'correct' end,
  case when p_admin and t.status in ('pending','disputed') then 'admin_accept' end,
  case when p_admin and t.status in ('pending','disputed') then 'admin_return' end,
  case when p_admin and t.status='accepted' then 'reverse' end
 ]::text[],null))
$$;
create function naturecare_private.peer_json(t naturecare_private.peer_transfers,p_me uuid,p_admin boolean) returns jsonb
language sql stable security definer set search_path='' as $$
 select (to_jsonb(t)-'receipt')||jsonb_build_object(
  'reference',case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no,
  'me_role',case when p_admin then 'admin' when p_me=t.sender_id then 'sender' else 'receiver' end,
  'is_sender',coalesce(p_me=t.sender_id,false),
  'overdue',coalesce(t.status in('pending','disputed') and t.updated_at<now()-make_interval(hours=>(select escalation_hours from naturecare_private.peer_settings where id)),false),'actions',naturecare_private.peer_actions(t,p_me,p_admin),
  'item_count',(select count(*) from naturecare_private.peer_items where transfer_id=t.id),
  'units',(select coalesce(sum(qty),0) from naturecare_private.peer_items where transfer_id=t.id),
  'own_balance_before',case when p_me=t.sender_id then t.receipt#>'{sender,before}' when p_me=t.receiver_id then t.receipt#>'{receiver,before}' end,
  'own_balance_after',case when p_me=t.sender_id then t.receipt#>'{sender,after}' when p_me=t.receiver_id then t.receipt#>'{receiver,after}' end,
  'receipt',case when p_admin then t.receipt else null end)
$$;
create function public.peer_transfer_context(p_kind text default 'cash',p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); c public.captains; w public.warehouses; province uuid; s naturecare_private.peer_settings;
 bal numeric; held numeric; mismatch boolean; query text:=left(btrim(coalesce(p_search,'')),120);
begin
 if me is null then raise exception 'غير مسموح'; end if;
 if p_kind not in ('cash','stock') then raise exception 'نوع العملية غير صالح'; end if;
 select * into c from public.captains where id=me;
 select * into w from public.warehouses where id=c.warehouse_id;
 province:=w.province_id;
 select * into s from naturecare_private.peer_settings where id;
 bal:=naturecare_private.peer_balance(me,naturecare_private.currency_label()); held:=naturecare_private.peer_reserved(me,null,naturecare_private.currency_label());
 mismatch:=exists(select 1 from naturecare_private.custody_entries where captain_id=me and currency<>naturecare_private.currency_label() group by currency having sum(amount)<>0);
 return jsonb_build_object('schema',1,'enabled',case when p_kind='cash' then s.cash_enabled else s.stock_enabled end,
  'currency',naturecare_private.currency_label(),'custody',bal,'reserved',held,'available',case when mismatch then 0 else greatest(0,bal-held) end,
  'cash',jsonb_build_object('balance',bal,'held',held,'available',case when mismatch then 0 else greatest(0,bal-held) end),
  'currency_mismatch',mismatch,'warning',case when mismatch then 'تحتاج عملة العهدة إلى مطابقة الإدارة' end,
  'max_amount',s.max_amount,'reminder_hours',s.reminder_hours,'escalation_hours',s.escalation_hours,
  'me',jsonb_build_object('id',me,'name',c.name,'warehouse_id',w.id,'warehouse_name',w.name,'province_id',province),
  'captains',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'warehouse_name',d.name) order by x.name,x.id)
   from public.captains x join public.warehouses d on d.id=x.warehouse_id
   where x.active and x.id<>me and d.id<>w.id and d.province_id=province and (query='' or position(lower(query) in lower(x.name))>0)),'[]'::jsonb),
  'products_total',(select count(*) from public.stock st join public.products p on p.id=st.product_id
   where st.warehouse_id=w.id and p.active and (query='' or position(lower(query) in lower(p.name))>0)),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
   'image',(select coalesce(m.thumb_url,m.url) from public.product_media m where m.product_id=p.id and m.kind='image' order by (m.role='card') desc,m.position,m.id limit 1),
   'on_hand',st.qty,'reserved',r.qty,'available',greatest(0,st.qty-r.qty)) order by p.name,p.id)
   from(select st.* from public.stock st join public.products p on p.id=st.product_id
    where st.warehouse_id=w.id and p.active and (query='' or position(lower(query) in lower(p.name))>0)
    order by p.name,p.id limit 50)st join public.products p on p.id=st.product_id cross join lateral
    (select coalesce(sum(qty),0) qty from public.stock_reservations where warehouse_id=w.id and product_id=p.id)r),'[]'::jsonb));
end $$;

create function public.peer_transfer_page(p_filters jsonb default '{}',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); admin boolean:=public.is_admin(); query text:=left(btrim(coalesce(p_filters->>'search','')),120);
begin
 if not admin and me is null then raise exception 'غير مسموح'; end if;
 if jsonb_typeof(p_filters) is distinct from 'object' then raise exception 'الفلاتر غير صالحة'; end if;
 return(with visible as(
  select t.* from naturecare_private.peer_transfers t where admin or me in (t.sender_id,t.receiver_id)
 ),base as(
  select * from visible t where
   (coalesce(p_filters->>'kind','all')='all' or t.kind=p_filters->>'kind') and
   (nullif(p_filters->>'captain_id','') is null or (p_filters->>'captain_id')::uuid in (t.sender_id,t.receiver_id)) and
   (coalesce(p_filters->>'direction','all')='all' or
    (p_filters->>'direction'='incoming' and t.receiver_id=me and t.status in ('pending','disputed')) or
    (p_filters->>'direction'='outgoing' and t.sender_id=me and t.status in ('pending','disputed')) or
    (p_filters->>'direction'='history' and t.status not in ('pending','disputed'))) and
   (nullif(p_filters->>'from','') is null or t.created_at>=((p_filters->>'from')::date::timestamp at time zone 'Asia/Damascus')) and
   (nullif(p_filters->>'to','') is null or t.created_at<(((p_filters->>'to')::date+1)::timestamp at time zone 'Asia/Damascus')) and
   (query='' or position(lower(query) in lower(t.sender_name||' '||t.receiver_name||' '||t.transfer_no::text||' '||case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no))>0)
 ),matching as(select * from base t where
   (coalesce(p_filters->>'status','all')='all' or t.status=p_filters->>'status' or
    (p_filters->>'status'='open' and t.status in ('pending','disputed')) or
    (p_filters->>'status'='overdue' and t.status in ('pending','disputed') and t.updated_at<now()-make_interval(hours=>(select escalation_hours from naturecare_private.peer_settings where id))))
 ),page as(select * from matching order by updated_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(naturecare_private.peer_json(p,me,admin) order by updated_at desc,id desc) from page p),'[]'::jsonb),
  'total',(select count(*) from matching),'attention',(select count(*) from visible where receiver_id=me and status in ('pending','disputed')),
  'incoming_count',(select count(*) from visible where receiver_id=me and status in ('pending','disputed')),
  'stats',jsonb_build_object('pending',(select count(*) from base where status='pending'),
   'disputed',(select count(*) from base where status='disputed'),
   'overdue',(select count(*) from base where status in ('pending','disputed') and updated_at<now()-make_interval(hours=>(select escalation_hours from naturecare_private.peer_settings where id))))));
end $$;
create function public.peer_transfer_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t naturecare_private.peer_transfers; me uuid:=public.my_captain_id(); admin boolean:=public.is_admin();
begin
 select * into t from naturecare_private.peer_transfers where id=p_id;
 if t.id is null or (not admin and not coalesce(me in (t.sender_id,t.receiver_id),false)) then raise exception 'العملية غير متاحة لهذا الحساب'; end if;
 return naturecare_private.peer_json(t,me,admin)||jsonb_build_object(
  'items',coalesce((select jsonb_agg((to_jsonb(i)-'unit_cost'-'transfer_id')||coalesce((select
   (case when admin then v when me=t.sender_id then v-'destination_before'-'destination_after' else v-'source_before'-'source_after' end)
   || jsonb_build_object('own_stock_before',case when me=t.sender_id then v->'source_before' when me=t.receiver_id then v->'destination_before' end,
    'own_stock_after',case when me=t.sender_id then v->'source_after' when me=t.receiver_id then v->'destination_after' end)
   from jsonb_array_elements(coalesce(t.receipt->'items','[]'))v where v->>'product_id'=i.product_id::text),'{}'::jsonb) order by i.name,i.product_id) from naturecare_private.peer_items i where transfer_id=t.id),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'actor',e.actor_name,'date',e.occurred_at,
   'note',e.payload->>'note','revision',e.revision,'payload',e.payload-'receipt') order by e.revision desc) from naturecare_private.peer_events e where transfer_id=t.id),'[]'::jsonb));
end $$;

-- All page reads made by this STABLE function share the calling statement's PostgreSQL snapshot.
-- A changing operational list cannot silently produce a financial export assembled from different moments.
create function public.peer_transfer_export(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare page jsonb; rows jsonb:='[]'::jsonb; total integer; cursor_offset integer:=0;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل لتصدير العمليات';end if;
 page:=public.peer_transfer_page(p_filters,0);total:=(page->>'total')::integer;
 if total>5000 then raise exception 'التصدير يتجاوز 5000 عملية؛ ضيّق الفترة أو فلاتر الكشف';end if;
 loop
  rows:=rows||(page->'rows');cursor_offset:=cursor_offset+50;
  exit when cursor_offset>=total;
  page:=public.peer_transfer_page(p_filters,cursor_offset);
 end loop;
 return jsonb_build_object('rows',rows,'total',total,'issued_at',statement_timestamp());
end $$;

create function naturecare_private.peer_notify(p_id uuid,p_body text,p_admin boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare t naturecare_private.peer_transfers; cap uuid; nid uuid; title text;
begin
 select * into t from naturecare_private.peer_transfers where id=p_id;
 title:=case when t.kind='cash' then 'تحويل عهدة #' else 'مناقلة بضائع #' end||t.transfer_no;
 for cap in select unnest(array[t.sender_id,t.receiver_id]) loop
  if cap is null then continue; end if;
  insert into public.notifications(audience,captain_id,kind,level,title,body,peer_transfer_id)
   values('captain',cap,'peer_transfer','info',title,p_body,p_id) returning id into nid;
  perform public.dispatch_order_push('captain',cap,title,p_body,'notification:'||nid,null);
 end loop;
 if p_admin then
  insert into public.notifications(audience,kind,level,title,body,peer_transfer_id)
   values('admin','peer_transfer','warn',title,p_body,p_id) returning id into nid;
  perform public.dispatch_order_push('admin',null,title,p_body,'notification:'||nid,null);
 end if;
end $$;

create function public.peer_transfer_action(p_id uuid,p_request uuid,p_revision integer,p_action text,p_payload jsonb default '{}') returns jsonb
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
 if p_action in('send','correct','accept','admin_accept') then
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
   if p_action='reverse' then available:=before_receiver-naturecare_private.peer_reserved(receiver,null,t.currency);
   else available:=before_sender-naturecare_private.peer_reserved(sender,p_id,t.currency);end if;
   if t.amount>available then raise exception 'العهدة المتاحة لا تكفي لاعتماد العملية؛ راجع الحجز أو الرصيد';end if;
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

create function public.process_peer_transfer_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare t naturecare_private.peer_transfers; s naturecare_private.peer_settings; n integer:=0; label text;
begin
 select * into s from naturecare_private.peer_settings where id;
 for t in select * from naturecare_private.peer_transfers where status in('pending','disputed') for update skip locked loop
  foreach label in array array['reminder','escalation'] loop
   if(label='reminder' and s.reminder_hours is not null and t.updated_at<now()-make_interval(hours=>s.reminder_hours)) or
     (label='escalation' and s.escalation_hours is not null and t.updated_at<now()-make_interval(hours=>s.escalation_hours)) then
    insert into naturecare_private.peer_notice_keys(transfer_id,kind) values(t.id,label) on conflict do nothing;
    if found then perform naturecare_private.peer_notify(t.id,'عملية معلّقة تحتاج مراجعة الاستلام؛ لم يتغيّر الرصيد أو الحجز.',label='escalation');n:=n+1;end if;
   end if;
  end loop;
 end loop;return n;
end $$;

-- Existing ledger consumers retain their signatures. Peer receipts add their own reference and party to each row.
create or replace function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path='' as $$
 select case p_kind when 'collection' then 'تحصيل طلب' when 'collection_reversal' then 'عكس تحصيل'
 when 'collection_adjust' then 'تصحيح تحصيل' when 'admin_payment' then 'تسديد للإدارة' when 'pickup_payout' then 'صرف طلب قبض'
 when 'payment_reversal' then 'إلغاء دفعة' when 'peer_in' then 'عهدة واردة من كابتن' when 'peer_out' then 'عهدة محوّلة لكابتن'
 when 'peer_reverse_in' then 'عكس عهدة صادرة' when 'peer_reverse_out' then 'عكس عهدة واردة' else p_kind end
$$;

create or replace function naturecare_private.custody_row_json(p_seq bigint, p_at timestamptz, p_kind text, p_amount numeric,
  p_currency text, p_order uuid, p_payment uuid, p_withdrawal uuid, p_note text, p_source text, p_after numeric)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('seq', p_seq, 'at', p_at, 'kind', p_kind, 'title', naturecare_private.custody_title(p_kind),
    'amount', p_amount, 'currency', p_currency, 'direction', case when p_amount > 0 then 'in' else 'out' end,
    'before', p_after - p_amount, 'after', p_after, 'note', p_note, 'source', p_source, 'status', 'posted',
    'order_id', p_order, 'order_no', (select order_no from public.orders where id = p_order),
    'party', coalesce((select customer_name from public.orders where id = p_order),
      (select coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)) from naturecare_private.withdrawals w where w.id = p_withdrawal),
      case when p_kind in ('admin_payment','payment_reversal') then 'الإدارة' end),
    'withdrawal_id', p_withdrawal,
    'request_no', (select request_no from naturecare_private.withdrawals where id = p_withdrawal),
    'fee', (select fee from naturecare_private.withdrawals where id = p_withdrawal),
    'net', (select amount - fee from naturecare_private.withdrawals where id = p_withdrawal),
    'payment_id', p_payment,
    'peer_transfer_id', (select peer_transfer_id from naturecare_private.custody_entries where seq=p_seq),
    'peer_reference', (select 'NC-CASH-'||t.transfer_no from naturecare_private.custody_entries e join naturecare_private.peer_transfers t on t.id=e.peer_transfer_id where e.seq=p_seq))
    || case when exists(select 1 from naturecare_private.custody_entries where seq=p_seq and peer_transfer_id is not null) then
     jsonb_build_object('party',(select case when e.captain_id=t.sender_id then t.receiver_name else t.sender_name end from naturecare_private.custody_entries e join naturecare_private.peer_transfers t on t.id=e.peer_transfer_id where e.seq=p_seq))
     else '{}'::jsonb end
$$;

create or replace function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today());
  d2 date := coalesce(p_to, p_from, naturecare_private.today()); t1 timestamptz; t2 timestamptz; result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  t1 := naturecare_private.day_start(d1); t2 := naturecare_private.day_start(d2 + 1);
  with r as (select * from naturecare_private.custody_rows(me)),
  p as (select * from r where at >= t1 and at < t2)
  select jsonb_build_object(
    'currency', naturecare_private.currency_label(),
    'balance', naturecare_private.custody_balance(me),
    'as_of', now(), 'from', d1, 'to', d2,
    'opening', naturecare_private.custody_balance(me, t1),
    'closing', naturecare_private.custody_balance(me, t2),
    'flow', jsonb_build_object('count', (select count(*) from p),
      'in', coalesce((select sum(amount) from p where amount > 0), 0),
      'out', coalesce((select -sum(amount) from p where amount < 0), 0),
      'net', coalesce((select sum(amount) from p), 0)),
    'orders', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(o.total), 0),
        'collected', coalesce(sum(naturecare_private.order_custody_value(o.owed_amount, o.items_total)), 0))
      from public.orders o where o.captain_id = me and o.status = 'delivered' and o.delivered_at >= t1 and o.delivered_at < t2),
    'pickups', (select jsonb_build_object('count', count(*), 'deducted', coalesce(sum(w.amount), 0),
        'net', coalesce(sum(w.amount - w.fee), 0), 'fees', coalesce(sum(w.fee), 0))
      from naturecare_private.withdrawals w where w.delivered_by_captain = me and w.status = 'paid'
        and w.decided_at >= t1 and w.decided_at < t2),
    'payments', (select jsonb_build_object('count', count(*), 'total', coalesce(-sum(amount), 0)) from p where kind = 'admin_payment'),
    'wages', jsonb_build_object(
      'delivery', (select coalesce(sum(o.delivery_fee), 0) from public.orders o where o.captain_id = me and o.status = 'delivered'
        and o.delivered_at >= t1 and o.delivered_at < t2),
      'pickup', (select coalesce(sum(w.fee), 0) from naturecare_private.withdrawals w where w.delivered_by_captain = me
        and w.status = 'paid' and w.decided_at >= t1 and w.decided_at < t2),
      'paid', null),
    'adjustments', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0)) from p
      where kind in ('collection_reversal','collection_adjust','payment_reversal','peer_reverse_in','peer_reverse_out')),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date,
        'delivered', (select count(*) from public.orders o where o.captain_id = me and o.status = 'delivered'
          and o.delivered_at >= naturecare_private.day_start(g::date) and o.delivered_at < naturecare_private.day_start(g::date + 1)))
        order by g), '[]'::jsonb) from generate_series(greatest(d1, d2 - 6), d2, interval '1 day') g),
    'recent', (select coalesce(jsonb_agg(naturecare_private.custody_row_json(seq, at, kind, amount, currency, order_id, payment_id,
        withdrawal_id, note, source, balance_after) order by at desc, seq desc), '[]'::jsonb)
      from (select * from r order by at desc, seq desc limit 5) x),
    'backfilled_until', (select max(at) from r where source = 'backfill')
  ) into result;
  return result||jsonb_build_object('peer_reserved',naturecare_private.peer_reserved(me,null,naturecare_private.currency_label()),
   'peer_available',greatest(0,naturecare_private.peer_balance(me,naturecare_private.currency_label())-naturecare_private.peer_reserved(me,null,naturecare_private.currency_label())),
   'peer_in',(select coalesce(sum(amount),0) from naturecare_private.custody_entries where captain_id=me and at>=t1 and at<t2 and kind='peer_in'),
   'peer_out',(select coalesce(-sum(amount),0) from naturecare_private.custody_entries where captain_id=me and at>=t1 and at<t2 and kind='peer_out'));
end $$;

create or replace function naturecare_private.round_summary(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (select * from naturecare_private.custody_entries where captain_id = p_captain and at >= p_from and at < p_to)
  select jsonb_build_object('captain', (select name from public.captains where id = p_captain), 'from', p_from, 'to', p_to,
    'currency', naturecare_private.currency_label(),
    'last_seq', (select max(seq) from naturecare_private.custody_entries where captain_id = p_captain and at < p_to),
    'delivered', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'amount', naturecare_private.order_custody_value(o.owed_amount, o.items_total), 'at', o.delivered_at) order by o.delivered_at)
      from public.orders o where o.captain_id = p_captain and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to), '[]'::jsonb),
    'postponed', coalesce((select jsonb_agg(jsonb_build_object('order_id', f.order_id, 'order_no', o.order_no, 'customer', o.customer_name,
        'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed) order by f.deliver_from)
      from naturecare_private.order_followups f join public.orders o on o.id = f.order_id
      where f.captain_id = p_captain and f.kind = 'postpone' and f.status = 'open'), '[]'::jsonb),
    -- Parcels to hand back: orders that went out with this captain and were cancelled or returned in the period.
    'returns', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'status', o.status, 'at', o.status_at, 'pieces', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id))
        order by o.status_at)
      from public.orders o where o.captain_id = p_captain and o.status in ('cancelled','returned') and o.status_at >= p_from
        and o.status_at < p_to and exists (select 1 from public.order_events v where v.order_id = o.id and v.status = 'in_delivery')), '[]'::jsonb),
    'pendingPeer',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'reference',case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no,
      'kind',t.kind,'status',t.status,'amount',t.amount,'currency',t.currency,'direction',case when t.sender_id=p_captain then 'out' else 'in' end,
      'party',case when t.sender_id=p_captain then t.receiver_name else t.sender_name end)) from naturecare_private.peer_transfers t
      where p_captain in(t.sender_id,t.receiver_id) and t.status in('pending','disputed')),'[]'::jsonb),
    'money', jsonb_build_object(
      'peer_in',coalesce((select sum(amount) from e where kind='peer_in'),0),
      'peer_out',coalesce((select -sum(amount) from e where kind='peer_out'),0),
      'opening', naturecare_private.custody_balance(p_captain, p_from),
      'collections', coalesce((select sum(amount) from e where kind = 'collection'), 0),
      'pickups', coalesce((select -sum(amount) from e where kind = 'pickup_payout'), 0),
      'payments', coalesce((select -sum(amount) from e where kind = 'admin_payment'), 0),
      'adjustments', coalesce((select sum(amount) from e where kind in ('collection_reversal','collection_adjust','payment_reversal','peer_reverse_in','peer_reverse_out')), 0),
      'closing', naturecare_private.custody_balance(p_captain, p_to)))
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
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, note, source)
  select p.captain_id, p.created_at, case when p.kind = 'withdrawal' then 'pickup_payout' else 'admin_payment' end,
    -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.note, 'backfill'
  from public.captain_payments p;
  -- Peer events retain the immutable two-sided postings even when legacy restore rebuilds the base ledger.
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,note,source,peer_transfer_id,peer_request_id)
  select (v->>'captain_id')::uuid,e.occurred_at,v->>'kind',(v->>'amount')::numeric,t.currency,
    'تحويل عهدة بين الكباتن #'||t.transfer_no,'backfill',t.id,e.request_id
  from naturecare_private.peer_events e join naturecare_private.peer_transfers t on t.id=e.transfer_id
    cross join lateral jsonb_array_elements(coalesce(e.postings,'[]'))v
  where exists(select 1 from public.captains c where c.id=(v->>'captain_id')::uuid);
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;


create function naturecare_private.peer_restore_guard() returns void
language plpgsql security definer set search_path='' as $$
begin
 -- Older owner snapshots do not contain this private journal. Refuse before destructive restore begins.
 if exists(select 1 from naturecare_private.peer_transfers) then
  raise exception 'توجد عمليات بين الكباتن؛ الاستعادة تحتاج نسخة تشمل سجلها وحجوزاتها قبل استبدال الأرصدة والمخزون';
 end if;
end $$;
create function naturecare_private.peer_captain_delete_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from naturecare_private.peer_transfers where old.id in(sender_id,receiver_id) and status in('pending','disputed'))
  or exists(select 1 from naturecare_private.custody_entries where captain_id=old.id and peer_transfer_id is not null group by currency having sum(amount)<>0) then
  raise exception 'لا يمكن حذف كابتن له عهدة أو عمليات معلّقة بين الكباتن؛ طابق السجل أولاً';
 end if;
 return old;
end $$;
create trigger peer_captain_delete_guard before delete on public.captains for each row execute function naturecare_private.peer_captain_delete_guard();


do $$declare r record;begin
 for r in select oid::regprocedure signature from pg_proc where pronamespace='naturecare_private'::regnamespace and proname like 'peer_%' loop
  execute format('revoke all on function %s from public,anon,authenticated',r.signature);
 end loop;
end $$;
revoke all on function public.peer_transfer_settings(jsonb),public.peer_transfer_context(text,text),public.peer_transfer_page(jsonb,integer),
 public.peer_transfer_details(uuid),public.peer_transfer_export(jsonb),public.peer_transfer_action(uuid,uuid,integer,text,jsonb),public.process_peer_transfer_reminders() from public,anon;
revoke all on function public.process_peer_transfer_reminders() from authenticated;
grant execute on function public.peer_transfer_settings(jsonb),public.peer_transfer_context(text,text),public.peer_transfer_page(jsonb,integer),
 public.peer_transfer_details(uuid),public.peer_transfer_export(jsonb),public.peer_transfer_action(uuid,uuid,integer,text,jsonb) to authenticated;
grant execute on function public.process_peer_transfer_reminders() to service_role;
notify pgrst,'reload schema';
commit;
