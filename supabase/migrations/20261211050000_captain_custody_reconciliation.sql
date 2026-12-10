begin;
set local lock_timeout='5s';

-- A report preserves evidence, never posts, repairs or settles custody.
create table naturecare_private.custody_audit_settings(
 id boolean primary key default true check(id), enabled_at timestamptz not null default clock_timestamp(),
 last_tick_at timestamptz
);
insert into naturecare_private.custody_audit_settings(id) values(true);
create table naturecare_private.custody_audit_runs(
 id uuid primary key default gen_random_uuid(), report_no bigint generated always as identity unique,
 trigger text not null check(trigger in('manual','scheduled')), requested_by uuid,
 requested_at timestamptz not null default clock_timestamp(), scheduled_for timestamptz,
 attempt integer not null default 1 check(attempt between 1 and 3),
 status text not null default 'queued' check(status in('queued','completed','failed')),
 completed_at timestamptz, payload jsonb, error_code text,
 check((trigger='manual' and requested_by is not null and scheduled_for is null) or
       (trigger='scheduled' and requested_by is null and scheduled_for is not null)),
 check((status='queued' and completed_at is null and payload is null and error_code is null) or
       (status='completed' and completed_at is not null and jsonb_typeof(payload)='object' and error_code is null) or
       (status='failed' and completed_at is not null and payload is null and error_code is not null)),
 unique(scheduled_for,attempt)
);
create unique index custody_audit_one_manual_queue on naturecare_private.custody_audit_runs((true))
 where trigger='manual' and status='queued';
create index custody_audit_archive on naturecare_private.custody_audit_runs(requested_at desc,report_no desc);
alter table naturecare_private.custody_audit_settings enable row level security;
alter table naturecare_private.custody_audit_runs enable row level security;
revoke all on naturecare_private.custody_audit_settings,naturecare_private.custody_audit_runs from public,anon,authenticated;

create or replace function naturecare_private.console_sections() returns text[]
language sql immutable set search_path='' as $$
 select array['home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
 'finance','financial-statements','custody-reconciliation','captain-requests','incentives','peer-cash','pickups','followups','decisions',
 'rounds','versions','rewards','profitability','goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training']
$$;

-- Every aggregate below shares one SQL statement snapshot. Current sources and ledger references are independent.
-- Historical currencies lacking a source currency cannot be silently relabelled or added together.
create function naturecare_private.custody_audit_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
with settings as materialized(select naturecare_private.currency_label() currency),
expected_raw as materialized(
 select o.captain_id,'order'::text family,o.id::text ref,s.currency,
  naturecare_private.order_custody_value(o.owed_amount,o.items_total) amount,
  jsonb_build_object('order_no',o.order_no,'status',o.status,'scope',o.fulfillment_type) facts
 from public.orders o cross join settings s where o.status='delivered' and o.captain_id is not null
 union all
 select p.captain_id,'payment',p.id::text,s.currency,-p.amount,
  jsonb_build_object('kind',p.kind,'note',p.note,'withdrawal_id',p.withdrawal_id,'scope',p.scope)
 from public.captain_payments p cross join settings s
 union all
 select v.captain_id,'peer',t.id::text,t.currency,
  case when t.status='accepted' then v.sign*t.amount else 0 end,
  jsonb_build_object('transfer_no',t.transfer_no,'status',t.status)
 from naturecare_private.peer_transfers t
 cross join lateral(values(t.sender_id,-1),(t.receiver_id,1))v(captain_id,sign)
 where t.kind='cash' and t.status in('accepted','reversed')
 union all
 select d.captain_id,'investment',d.id::text,d.currency,
  case when d.reversed_at is null then d.confirmed_amount else 0 end,
  jsonb_build_object('deposit_no',d.deposit_no,'reversed',d.reversed_at is not null)
 from naturecare_private.invest_deposits d where d.channel='captain_cash' and d.status='confirmed'
 union all
 select f.captain_id,'reward',f.claim_id::text,f.delivery_currency,-f.delivery_fee,
  jsonb_build_object('reward_no',f.request_no,'reward',c.reward_name)
 from naturecare_private.marketer_reward_fulfilment f
 join naturecare_private.marketer_reward_claims c on c.id=f.claim_id
 where f.stage='fulfilled' and f.delivery_fee>0 and f.delivery_currency<>''

),
expected as materialized(
 select captain_id,family,ref,currency,sum(amount) amount,(jsonb_agg(facts))->0 facts
 from expected_raw where captain_id is not null group by captain_id,family,ref,currency
),
posted_raw as materialized(
 select e.*,
 case when kind in('collection','collection_adjust','collection_reversal') then 'order'
      when kind in('admin_payment','pickup_payout','wallet_delivery_fee','payment_reversal') then 'payment'
      when kind in('peer_in','peer_out','peer_reverse_in','peer_reverse_out') then 'peer'
      when kind in('invest_deposit','invest_deposit_reversal') then 'investment'
      when kind='reward_delivery_fee' then 'reward' else 'unknown' end family,
 case when kind in('collection','collection_adjust','collection_reversal') then order_id::text
      when kind in('admin_payment','pickup_payout','wallet_delivery_fee','payment_reversal') then payment_id::text
      when kind in('peer_in','peer_out','peer_reverse_in','peer_reverse_out') then peer_transfer_id::text
      when kind in('invest_deposit','invest_deposit_reversal') then invest_deposit_id::text
      when kind='reward_delivery_fee' then reward_claim_id::text end original_ref
 from naturecare_private.custody_entries e
),
posted as materialized(
 select captain_id,family,coalesce(original_ref,'entry:'||seq::text) ref,currency,sum(amount) amount,
  count(*)::integer entry_count,min(seq) first_seq,max(seq) last_seq,
  bool_or(original_ref is null) missing_ref
 from posted_raw group by captain_id,family,coalesce(original_ref,'entry:'||seq::text),currency
),
paired as materialized(
 select coalesce(e.captain_id,p.captain_id) captain_id,coalesce(e.family,p.family) family,
  coalesce(e.ref,p.ref) ref,coalesce(e.currency,p.currency) currency,
  coalesce(e.amount,0) expected,coalesce(p.amount,0) actual,p.amount is not null has_posting,e.amount is not null has_source,
  coalesce(p.entry_count,0) entry_count,p.first_seq,p.last_seq,coalesce(p.missing_ref,false) missing_ref,
  coalesce(e.facts,'{}'::jsonb) facts
 from expected e full join posted p using(captain_id,family,ref,currency)
),
accounts as materialized(
 select id captain_id,currency from public.captains cross join settings
 union select captain_id,currency from paired
),
currency_checks as materialized(
 select a.captain_id,count(distinct a.currency)::integer currencies,
  coalesce((select bool_or(p.currency<>s.currency) from posted_raw p cross join settings s
    where p.captain_id=a.captain_id and p.family in('order','payment')),false) legacy_currency_uncertain
 from accounts a group by a.captain_id
),
operational as materialized(select captain_id,balance from public.captain_balances),
figures as materialized(
 select a.captain_id,a.currency,coalesce(c.name,'حساب غير متاح') name,coalesce(c.active,false) active,
  coalesce((select sum(amount) from expected e where e.captain_id=a.captain_id and e.currency=a.currency),0) source_total,
  coalesce((select sum(amount) from posted p where p.captain_id=a.captain_id and p.currency=a.currency),0) ledger_total,
  o.balance operational_total,cc.currencies>1 or cc.legacy_currency_uncertain or a.currency<>s.currency currency_review,
  cc.legacy_currency_uncertain,
  coalesce((select sum(entry_count) from posted p where p.captain_id=a.captain_id and p.currency=a.currency),0)::integer entry_count
 from accounts a cross join settings s left join public.captains c on c.id=a.captain_id
 join currency_checks cc using(captain_id) left join operational o using(captain_id)
),
bad_pairs as materialized(
 select p.* from paired p join figures f using(captain_id,currency)
 where p.actual<>p.expected or p.family='unknown' or(p.missing_ref and p.actual<>0)
),
evidence as materialized(
 select b.captain_id,b.currency,b.family,b.ref,
  jsonb_agg(jsonb_build_object('seq',e.seq::text,'at',e.at,'kind',e.kind,'amount',e.amount::text,
   'currency',e.currency,'note',e.note,'source',e.source)order by e.seq)postings
 from posted_raw e join bad_pairs b on b.captain_id=e.captain_id and b.currency=e.currency and b.family=e.family
  and b.ref=coalesce(e.original_ref,'entry:'||e.seq::text)
 group by b.captain_id,b.currency,b.family,b.ref
),
issues as materialized(
 select p.captain_id,p.currency,p.family||':'||p.ref key,p.family,p.ref,
 case when p.family='unknown' then 'unclassified'
      when p.missing_ref then 'missing_reference'
      when f.legacy_currency_uncertain and p.family in('order','payment') then 'currency_review'
      when not p.has_posting then 'missing_posting'
      when not p.has_source then 'unexpected_posting' else 'amount_mismatch' end reason,
 case when f.legacy_currency_uncertain and p.family in('order','payment') then null else p.expected end expected,
 p.actual,case when f.legacy_currency_uncertain and p.family in('order','payment') then null else p.actual-p.expected end gap,
 p.entry_count,p.first_seq,p.last_seq,p.facts,coalesce(e.postings,'[]'::jsonb)postings
 from bad_pairs p join figures f using(captain_id,currency)left join evidence e using(captain_id,currency,family,ref)
 union all
 select f.captain_id,f.currency,'currency-review','currency','currency','currency_review',null,null,null,
  0,null,null,jsonb_build_object('current_currency',s.currency),'[]'::jsonb
 from figures f cross join settings s where f.currency_review
),
rows as materialized(
 select f.*,coalesce((select count(*) from issues i where i.captain_id=f.captain_id and i.currency=f.currency),0)::integer issue_count,
 coalesce((select jsonb_agg(jsonb_build_object('key',i.key,'family',i.family,'ref',i.ref,'reason',i.reason,
   'expected',i.expected::text,'actual',i.actual::text,'gap',i.gap::text,'entry_count',i.entry_count,
   'first_seq',i.first_seq::text,'last_seq',i.last_seq::text,'facts',i.facts,'postings',i.postings) order by i.family,i.ref)
  from issues i where i.captain_id=f.captain_id and i.currency=f.currency),'[]'::jsonb) issues,
 coalesce((select jsonb_agg(jsonb_build_object('family',x.family,'expected',x.expected::text,'actual',x.actual::text,'sources',x.sources,'entries',x.entries) order by x.family)
  from(select p.family,sum(p.expected) expected,sum(p.actual) actual,count(*)::integer sources,sum(p.entry_count)::integer entries
    from paired p where p.captain_id=f.captain_id and p.currency=f.currency group by p.family)x),'[]'::jsonb) sources
 from figures f
),
final_rows as materialized(
 select r.*,case when currency_review or operational_total is null then 'review'
  when source_total<>ledger_total or operational_total is distinct from ledger_total or issue_count>0 then 'difference' else 'matched' end state
 from rows r
)
select jsonb_build_object('version',1,'as_of',clock_timestamp(),'snapshot',pg_current_snapshot()::text,'timezone','Asia/Damascus',
 'summary',jsonb_build_object('accounts',(select count(*) from final_rows),'captains',(select count(distinct captain_id) from final_rows),
  'matched',(select count(distinct r.captain_id) from final_rows r where not exists(select 1 from final_rows x where x.captain_id=r.captain_id and x.state<>'matched')),
  'difference',(select count(distinct captain_id) from final_rows where state='difference'),
  'review',(select count(distinct r.captain_id) from final_rows r where r.state='review' and not exists(select 1 from final_rows x where x.captain_id=r.captain_id and x.state='difference')),'issues',(select coalesce(sum(issue_count),0) from final_rows)),
 'captains',coalesce((select jsonb_agg(jsonb_build_object('captain_id',captain_id,'name',name,'active',active,'currency',currency,
   'state',state,'source_total',case when legacy_currency_uncertain then null else source_total::text end,
   'ledger_total',ledger_total::text,'operational_total',case when currency_review then null else operational_total::text end,
   'ledger_gap',case when legacy_currency_uncertain then null else (ledger_total-source_total)::text end,
   'operational_gap',case when currency_review then null else (operational_total-ledger_total)::text end,
   'entry_count',entry_count,'issue_count',issue_count,'sources',case when legacy_currency_uncertain then '[]'::jsonb else sources end,'issues',issues)
   order by case state when 'difference' then 0 when 'review' then 1 else 2 end,name,captain_id,currency) from final_rows),'[]'::jsonb))
$$;
revoke all on function naturecare_private.custody_audit_snapshot() from public,anon,authenticated,service_role;

create function naturecare_private.custody_audit_run_json(r naturecare_private.custody_audit_runs) returns jsonb
language sql stable set search_path='' as $$
 select (to_jsonb(r)-'payload'-'requested_by')||jsonb_build_object('as_of',r.payload->'as_of','summary',r.payload->'summary','version',r.payload->'version')
$$;
revoke all on function naturecare_private.custody_audit_run_json(naturecare_private.custody_audit_runs) from public,anon,authenticated;

create function naturecare_private.custody_audit_scheduler() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare configured boolean:=false;last_tick timestamptz;enabled_at timestamptz;local_now timestamp:=clock_timestamp()at time zone'Asia/Damascus';next_at timestamptz;due_at timestamptz;daily jsonb;latest naturecare_private.custody_audit_runs;
begin
 if to_regclass('cron.job') is not null then
  execute 'select exists(select 1 from cron.job where jobname=$1 and active and command=$2)'
  into configured using 'naturecare-custody-audit','set statement_timeout=''55s''; select naturecare_private.custody_audit_tick()';
 end if;
 select s.last_tick_at,s.enabled_at into last_tick,enabled_at from naturecare_private.custody_audit_settings s where id;
 next_at:=((local_now::date+case when local_now::time>=time'04:00' then 1 else 0 end)+time'04:00') at time zone'Asia/Damascus';
 due_at:=((local_now::date-case when local_now::time<time'04:00' then 1 else 0 end)+time'04:00') at time zone'Asia/Damascus';
 if due_at>=enabled_at then
  select * into latest from naturecare_private.custody_audit_runs where scheduled_for=due_at order by attempt desc limit 1;
  daily:=jsonb_build_object('scheduled_for',due_at,'status',coalesce(latest.status,'not_started'),'attempt',latest.attempt,
   'completed_at',latest.completed_at,'late',coalesce(latest.status,'queued')='queued' and clock_timestamp()-due_at>interval'3 minutes');
 end if;
 return jsonb_build_object('daily',daily,'configured',configured,'timezone','Asia/Damascus','time','04:00','next_at',next_at,
  'last_tick_at',last_tick,'delayed',configured and clock_timestamp()-coalesce(last_tick,enabled_at)>interval'3 minutes');
end $$;
revoke all on function naturecare_private.custody_audit_scheduler() from public,anon,authenticated;

create function public.admin_custody_audit_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.console_can_access('custody-reconciliation',false) then raise sqlstate'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';end if;
 return naturecare_private.custody_audit_scheduler();
end $$;

create function public.admin_custody_audit_request(p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r naturecare_private.custody_audit_runs;
begin
 if not public.console_can_access('custody-reconciliation',true) then raise sqlstate'PT403' using message='يتطلب التشغيل صلاحية تعديل مطابقة العهدة';end if;
 if p_request is null then raise exception'معرّف الطلب مطلوب';end if;
 perform pg_advisory_xact_lock(hashtext('naturecare-custody-audit-request'));
 select * into r from naturecare_private.custody_audit_runs where id=p_request;
 if found then
  if r.trigger<>'manual' or r.requested_by is distinct from auth.uid() then raise exception'مرجع طلب غير صالح';end if;
  return naturecare_private.custody_audit_run_json(r);
 end if;
 if not coalesce((naturecare_private.custody_audit_scheduler()->>'configured')::boolean,false) then
  raise sqlstate'PT503' using message='الجدولة غير متاحة؛ يجب تفعيل مهمة مطابقة العهدة أولًا';
 end if;
 if exists(select 1 from naturecare_private.custody_audit_runs where trigger='manual' and status='queued') then
  raise sqlstate'PT409' using message='يوجد تقرير يدوي قيد الانتظار؛ افتحيه من الأرشيف';
 end if;
 insert into naturecare_private.custody_audit_runs(id,trigger,requested_by) values(p_request,'manual',auth.uid()) returning * into r;
 return naturecare_private.custody_audit_run_json(r);
end $$;

create function public.admin_custody_audit_runs(p_from date default null,p_to date default null,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.console_can_access('custody-reconciliation',false) then raise sqlstate'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';end if;
 if p_from is not null and p_to is not null and(p_to<p_from or p_to-p_from>730) then raise exception'اختر فترة صحيحة لا تتجاوز سنتين';end if;
 return(with page as materialized(select * from naturecare_private.custody_audit_runs r
  where(p_from is null or r.requested_at>=naturecare_private.day_start(p_from))
   and(p_to is null or r.requested_at<naturecare_private.day_start(p_to+1))
  order by r.requested_at desc,r.report_no desc limit 21 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('has_more',(select count(*)>20 from page),'rows',coalesce((select jsonb_agg(naturecare_private.custody_audit_run_json(r)order by requested_at desc,report_no desc)
 from(select * from page order by requested_at desc,report_no desc limit 20)r),'[]'::jsonb)));
end $$;

create function public.admin_custody_audit_report(p_report uuid,p_search text default null,p_state text default null,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r naturecare_private.custody_audit_runs;pat text:=naturecare_private.like_pattern(left(p_search,120));
begin
 if not public.console_can_access('custody-reconciliation',false) then raise sqlstate'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';end if;
 if p_state is not null and p_state not in('matched','difference','review') then raise exception'حالة التقرير غير صالحة';end if;
 select * into r from naturecare_private.custody_audit_runs where id=p_report;
 if not found then raise exception'التقرير غير موجود';end if;
 return(with filtered as materialized(select value,ordinality from jsonb_array_elements(coalesce(r.payload->'captains','[]'))with ordinality
  where(pat is null or lower(value->>'name')like pat)and(p_state is null or value->>'state'=p_state)),
 page as materialized(select * from filtered order by ordinality limit 31 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('run',naturecare_private.custody_audit_run_json(r),'total',(select count(*)from filtered),
  'has_more',(select count(*)>30 from page),'rows',coalesce((select jsonb_agg(value-'issues' order by ordinality)
   from(select * from page order by ordinality limit 30)x),'[]'::jsonb)));
end $$;

create function public.admin_custody_audit_issues(p_report uuid,p_captain uuid,p_currency text,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare body jsonb;person jsonb;
begin
 if not public.console_can_access('custody-reconciliation',false) then raise sqlstate'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';end if;
 select payload into body from naturecare_private.custody_audit_runs where id=p_report and status='completed';
 if not found then raise exception'التقرير المكتمل غير موجود';end if;
 select value into person from jsonb_array_elements(body->'captains')where value->>'captain_id'=p_captain::text and value->>'currency'=p_currency;
 if person is null then raise exception'حساب المطابقة غير موجود';end if;
 return(with page as materialized(select value,ordinality from jsonb_array_elements(person->'issues')with ordinality
  order by ordinality limit 31 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('person',person-'issues','has_more',(select count(*)>30 from page),
  'rows',coalesce((select jsonb_agg(value-'postings'order by ordinality)from(select * from page order by ordinality limit 30)x),'[]'::jsonb)));
end $$;

create function public.admin_custody_audit_evidence(p_report uuid,p_captain uuid,p_currency text,p_key text,p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare item jsonb;
begin
 if not public.console_can_access('custody-reconciliation',false) then raise sqlstate'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';end if;
 select i.value into item from naturecare_private.custody_audit_runs r
 cross join lateral jsonb_array_elements(r.payload->'captains')c
 cross join lateral jsonb_array_elements(c.value->'issues')i
 where r.id=p_report and r.status='completed' and c.value->>'captain_id'=p_captain::text
  and c.value->>'currency'=p_currency and i.value->>'key'=p_key;
 if item is null then raise exception'دليل المطابقة غير موجود';end if;
 return(with page as materialized(select value,ordinality from jsonb_array_elements(item->'postings')with ordinality
  order by ordinality limit 41 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('issue',item-'postings','has_more',(select count(*)>40 from page),
  'postings',coalesce((select jsonb_agg(value order by ordinality)from(select * from page order by ordinality limit 40)x),'[]'::jsonb)));
end $$;

-- Owner/service execution only. HTTP users can queue work but cannot spoof the trusted balance-view context.
create function naturecare_private.custody_audit_tick(p_now timestamptz default clock_timestamp()) returns integer
language plpgsql security definer set search_path='' as $$
declare local_now timestamp:=p_now at time zone'Asia/Damascus';slot timestamptz;last_run naturecare_private.custody_audit_runs;
 job naturecare_private.custody_audit_runs;data jsonb;enable_time timestamptz;done integer:=0;
begin
 if not(current_setting('role',true)='service_role' or(session_user in('postgres','supabase_admin')and current_setting('role',true)='none'))then
  raise sqlstate'PT403' using message='تشغيل التقارير متاح لمهمة الخادم فقط';end if;
 if not pg_try_advisory_xact_lock(hashtext('naturecare-custody-audit-worker'))then return 0;end if;
 perform set_config('request.jwt.claims','{}',true);
 update naturecare_private.custody_audit_settings set last_tick_at=p_now where id returning enabled_at into enable_time;
 slot:=((local_now::date-case when local_now::time<time'04:00' then 1 else 0 end)+time'04:00')at time zone'Asia/Damascus';
 if slot>=enable_time then
  select * into last_run from naturecare_private.custody_audit_runs where scheduled_for=slot order by attempt desc limit 1;
  if last_run.id is null then
   insert into naturecare_private.custody_audit_runs(trigger,scheduled_for)values('scheduled',slot);
  elsif last_run.status='failed' and last_run.attempt<3 and p_now-last_run.completed_at>=interval'5 minutes' then
   insert into naturecare_private.custody_audit_runs(trigger,scheduled_for,attempt)values('scheduled',slot,last_run.attempt+1)on conflict do nothing;
  end if;
 end if;
 select * into job from naturecare_private.custody_audit_runs where status='queued'
 order by case trigger when'scheduled'then 0 else 1 end,requested_at,report_no limit 1 for update skip locked;
 if not found then return 0;end if;
 begin
  select naturecare_private.custody_audit_snapshot()into data;
  update naturecare_private.custody_audit_runs set status='completed',payload=data,completed_at=clock_timestamp()where id=job.id;
  done:=1;
 exception when query_canceled then
  update naturecare_private.custody_audit_runs set status='failed',error_code='57014',completed_at=clock_timestamp()where id=job.id;
 when others then
  update naturecare_private.custody_audit_runs set status='failed',error_code=sqlstate,completed_at=clock_timestamp()where id=job.id;
 end;
 return done;
end $$;
revoke all on function naturecare_private.custody_audit_tick(timestamptz)from public,anon,authenticated;
grant execute on function naturecare_private.custody_audit_tick(timestamptz)to service_role;

do $$declare f record;begin
 for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname like 'admin_custody_audit_%'loop
  execute format('revoke all on function %s from public,anon',f.sig);
  execute format('grant execute on function %s to authenticated',f.sig);
 end loop;
end $$;

-- Check the Damascus clock inside the worker. cron.timezone remains untouched, including future timezone changes.
do $$begin
 if exists(select 1 from pg_available_extensions where name='pg_cron')then
  create extension if not exists pg_cron;
  perform cron.schedule('naturecare-custody-audit','* * * * *','set statement_timeout=''55s''; select naturecare_private.custody_audit_tick()');
 end if;
exception when others then raise notice'Custody report scheduler unavailable; status RPC reports it as unconfigured';end $$;
notify pgrst,'reload schema';
commit;
