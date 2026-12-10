begin;
set local lock_timeout='5s';

-- Operational casework only. No report payload, custody entry, payment or balance is modified.
create table naturecare_private.custody_audit_cases(
 id uuid primary key default gen_random_uuid(),captain_id uuid not null,currency text not null,issue_key text not null,
 captain_name text not null,initial_report_id uuid not null references naturecare_private.custody_audit_runs(id),
 basis_report_id uuid not null references naturecare_private.custody_audit_runs(id),basis_at timestamptz not null,basis jsonb not null,
 assigned_to uuid not null,assigned_name text not null,due_date date not null check(isfinite(due_date)),
 status text not null default'open' check(status in('open','in_progress','reviewed')),revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 reviewed_by uuid,reviewed_name text,reviewed_at timestamptz,
 unique(captain_id,currency,issue_key),check(jsonb_typeof(basis)='object'),
 check((status='reviewed')=(reviewed_by is not null and reviewed_at is not null and reviewed_name is not null))
);
create index custody_audit_cases_due on naturecare_private.custody_audit_cases(due_date,updated_at desc);
create index custody_audit_cases_assigned on naturecare_private.custody_audit_cases(assigned_to,status,due_date);
create table naturecare_private.custody_audit_case_events(
 seq bigint generated always as identity primary key,request_id uuid not null unique,
 case_id uuid not null references naturecare_private.custody_audit_cases(id),report_id uuid not null references naturecare_private.custody_audit_runs(id),
 actor_id uuid not null,actor_name text not null,at timestamptz not null default clock_timestamp(),
 action text not null check(action in('save','start','note','review','reopen')),note text not null,
 before_state jsonb,after_state jsonb not null,request_body jsonb not null,result jsonb not null
);
create index custody_audit_case_events_history on naturecare_private.custody_audit_case_events(case_id,seq desc);
alter table naturecare_private.custody_audit_cases enable row level security;
alter table naturecare_private.custody_audit_case_events enable row level security;
revoke all on naturecare_private.custody_audit_cases,naturecare_private.custody_audit_case_events from public,anon,authenticated;

create function naturecare_private.custody_followup_people() returns table(id uuid,name text)
language sql stable security definer set search_path='' as $$
 select u.id,coalesce(nullif(btrim(a.name),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),u.email,'إداري مخوّل')
 from auth.users u left join public.admins a on a.auth_user_id=u.id
 where u.email_confirmed_at is not null and(u.banned_until is null or u.banned_until<=now())
 and((a.auth_user_id is not null and(a.perms is null or'console:custody-reconciliation:write'=any(a.perms)))
  or exists(select 1 from public.subscription_owners o where o.user_id=u.id and o.active))
$$;
revoke all on function naturecare_private.custody_followup_people()from public,anon,authenticated;

-- Identifies exactly one discrepancy in a completed immutable capture, including a view-only gap.
create function naturecare_private.custody_followup_observation(p_report uuid,p_captain uuid,p_currency text,p_key text)returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r naturecare_private.custody_audit_runs;c jsonb;i jsonb;b jsonb;
begin
 select * into r from naturecare_private.custody_audit_runs where id=p_report and status='completed';if not found then return null;end if;
 select value into c from jsonb_array_elements(r.payload->'captains')where value->>'captain_id'=p_captain::text and value->>'currency'=p_currency;
 if c is null then return null;end if;
 if p_key='@operational' then
  if c->>'operational_total'is not null and coalesce((c->>'operational_gap')::numeric,0)=0 then return null;end if;
  i:=jsonb_build_object('key',p_key,'family','operational','ref','operational','reason',
   case when c->>'operational_total'is null then'operational_unavailable'else'operational_mismatch'end,
   'expected',c->>'ledger_total','actual',c->>'operational_total','gap',c->>'operational_gap','entry_count',0);
 else
  select value into i from jsonb_array_elements(c->'issues')where value->>'key'=p_key;
 end if;
 if i is null then return null;end if;
 b:=jsonb_build_object('reason',i->>'reason','expected',trim_scale((i->>'expected')::numeric)::text,
  'actual',trim_scale((i->>'actual')::numeric)::text,'gap',trim_scale((i->>'gap')::numeric)::text,
  'entry_count',i->'entry_count','first_seq',i->>'first_seq','last_seq',i->>'last_seq',
  'facts',coalesce(i->'facts','{}'::jsonb));
 return jsonb_build_object('report_id',r.id,'report_no',r.report_no,'as_of',r.payload->'as_of',
  'captain_id',p_captain,'name',c->>'name','currency',p_currency,'issue',i-'postings','basis',b);
end $$;
revoke all on function naturecare_private.custody_followup_observation(uuid,uuid,text,text)from public,anon,authenticated;

create function naturecare_private.custody_followup_json(c naturecare_private.custody_audit_cases,o jsonb default null)returns jsonb
language sql stable security definer set search_path='' as $$
 select to_jsonb(c)||jsonb_build_object('issue',coalesce(o->'issue',naturecare_private.custody_followup_observation(c.basis_report_id,c.captain_id,c.currency,c.issue_key)->'issue'),'report_no',(select report_no from naturecare_private.custody_audit_runs where id=c.basis_report_id),
  'assignee_available',exists(select 1 from naturecare_private.custody_followup_people()p where p.id=c.assigned_to),
  'basis_matches',o is not null and o->'basis'=c.basis,'not_in_observation',o is null,
  'evidence_changed',o is not null and o->'basis'<>c.basis,
  'effective_status',case when c.status='reviewed'and o is not null and o->'basis'<>c.basis then'needs_review'else c.status end,
  'overdue',(c.status<>'reviewed'or(o is not null and o->'basis'<>c.basis))and c.due_date<naturecare_private.today())
$$;
revoke all on function naturecare_private.custody_followup_json(naturecare_private.custody_audit_cases,jsonb)from public,anon,authenticated;

create function public.admin_custody_followup_assignees(p_search text default null)returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare pat text:=naturecare_private.like_pattern(left(nullif(btrim(p_search),''),120));
begin
 if not public.console_can_access('custody-reconciliation',true)then raise sqlstate'PT403'using message='يتطلب اختيار المسؤول صلاحية تعديل مطابقة العهدة';end if;
 if pat is null then return jsonb_build_object('rows','[]'::jsonb);end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(p))from(select * from naturecare_private.custody_followup_people()where lower(name)like pat order by name,id limit 20)p),'[]'::jsonb));
end $$;

create function public.admin_custody_followup(p_report uuid,p_captain uuid,p_currency text,p_key text,p_offset integer default 0)returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o jsonb;c naturecare_private.custody_audit_cases;latest uuid;
begin
 if not public.console_can_access('custody-reconciliation',false)then raise sqlstate'PT403'using message='يتطلب سجل المتابعة صلاحية قراءة مطابقة العهدة';end if;
 o:=naturecare_private.custody_followup_observation(p_report,p_captain,p_currency,p_key);if o is null then raise exception'الفرق غير موجود في هذه اللقطة المكتملة';end if;
 select * into c from naturecare_private.custody_audit_cases where captain_id=p_captain and currency=p_currency and issue_key=p_key;
 select id into latest from naturecare_private.custody_audit_runs where status='completed'order by completed_at desc,report_no desc limit 1;
 return jsonb_build_object('observation',o,'case',case when c.id is null then null else naturecare_private.custody_followup_json(c,o)end,
  'latest_observation',naturecare_private.custody_followup_observation(latest,p_captain,p_currency,p_key),
  'has_more',(select count(*)>20 from(select 1 from naturecare_private.custody_audit_case_events where case_id=c.id order by seq desc limit 21 offset greatest(coalesce(p_offset,0),0))s),
  'events',coalesce((select jsonb_agg(to_jsonb(e)-'request_body'-'result'order by seq desc)from(select * from naturecare_private.custody_audit_case_events where case_id=c.id order by seq desc limit 20 offset greatest(coalesce(p_offset,0),0))e),'[]'::jsonb));
end $$;

create function public.admin_custody_followup_list(p_search text default null,p_status text default null,p_mine boolean default false,p_overdue boolean default false,p_offset integer default 0)returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare latest uuid;pat text:=naturecare_private.like_pattern(left(nullif(btrim(p_search),''),120));
begin
 if not public.console_can_access('custody-reconciliation',false)then raise sqlstate'PT403'using message='يتطلب سجل المتابعة صلاحية قراءة مطابقة العهدة';end if;
 if p_status is not null and p_status not in('open','in_progress','reviewed','needs_review')then raise exception'حالة متابعة غير صالحة';end if;
 select id into latest from naturecare_private.custody_audit_runs where status='completed'order by completed_at desc,report_no desc limit 1;
 return(with all_cases as materialized(select naturecare_private.custody_followup_json(c,naturecare_private.custody_followup_observation(latest,c.captain_id,c.currency,c.issue_key))j from naturecare_private.custody_audit_cases c),
 filtered as materialized(select j from all_cases where(pat is null or lower(j->>'captain_name')like pat)
  and(p_status is null or j->>'effective_status'=p_status)and(not coalesce(p_mine,false)or j->>'assigned_to'=auth.uid()::text)
  and(not coalesce(p_overdue,false)or(j->>'overdue')::boolean)),
 page as materialized(select j from filtered order by(j->>'overdue')::boolean desc,j->>'due_date',j->>'updated_at'desc,j->>'id'limit 21 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('as_of',clock_timestamp(),'latest_report_id',latest,'total',(select count(*)from filtered),'has_more',(select count(*)>20 from page),
  'rows',coalesce((select jsonb_agg(j order by(j->>'overdue')::boolean desc,j->>'due_date',j->>'updated_at'desc,j->>'id')from(select * from page limit 20)x),'[]'::jsonb)));
end $$;

create function public.admin_custody_followup_save(p_request uuid,p_report uuid,p_captain uuid,p_currency text,p_key text,p_action text,p_revision integer default 0,p_assignee uuid default null,p_due date default null,p_note text default null)returns jsonb
language plpgsql security definer set search_path='' as $$
declare o jsonb;c naturecare_private.custody_audit_cases;e naturecare_private.custody_audit_case_events;
 actor uuid:=auth.uid();actor_name text;person_name text;latest_observation jsonb;memo text:=btrim(coalesce(p_note,''));body jsonb;prior jsonb;answer jsonb;event_seq bigint;
begin
 if not public.console_can_access('custody-reconciliation',true)then raise sqlstate'PT403'using message='يتطلب تعديل المتابعة صلاحية تعديل مطابقة العهدة';end if;
 if p_request is null or p_action is null or p_action not in('save','start','note','review','reopen')or p_revision is null or p_revision<0 or length(memo)>2000 then raise exception'بيانات المتابعة غير صالحة';end if;
 if p_action in('note','review','reopen')and length(memo)<3 then raise exception'اكتب ملاحظة واضحة من ثلاثة أحرف على الأقل';end if;
 body:=jsonb_build_object('report',p_report,'captain',p_captain,'currency',p_currency,'key',p_key,'action',p_action,'revision',p_revision,'assignee',p_assignee,'due',p_due,'note',memo);
 perform pg_advisory_xact_lock(hashtextextended('custody-case-request:'||p_request,0));
 select * into e from naturecare_private.custody_audit_case_events where request_id=p_request;
 if found then
  if e.actor_id is distinct from actor or e.request_body is distinct from body then raise exception'معرّف الطلب مستخدم لعملية مختلفة';end if;
  return e.result;
 end if;
 o:=naturecare_private.custody_followup_observation(p_report,p_captain,p_currency,p_key);if o is null then raise exception'الفرق غير موجود في هذه اللقطة المكتملة';end if;
 perform pg_advisory_xact_lock(hashtextextended('custody-case:'||p_captain||':'||p_currency||':'||p_key,0));
 select * into c from naturecare_private.custody_audit_cases where captain_id=p_captain and currency=p_currency and issue_key=p_key for update;
 if coalesce(c.revision,0)<>p_revision then raise sqlstate'PT409'using message='تغيّرت المتابعة لدى إداري آخر؛ حدّث السجل قبل إعادة الإرسال';end if;
 prior:=case when c.id is null then null else to_jsonb(c)end;
 select name into actor_name from naturecare_private.custody_followup_people()where id=actor;
 if actor_name is null then raise sqlstate'PT403'using message='الحساب الإداري غير متاح للمتابعة';end if;
 if p_action='save'then
  select name into person_name from naturecare_private.custody_followup_people()where id=p_assignee;
  if person_name is null then raise exception'اختر مسؤولًا مخوّلًا ومتاحًا لمتابعة العهدة';end if;
  if p_due is null or not isfinite(p_due)or(p_due<naturecare_private.today()and(c.id is null or p_due is distinct from c.due_date))then raise exception'اختر موعدًا صالحًا اليوم أو بعده بتوقيت دمشق';end if;
  if c.status='reviewed'then raise exception'أعد فتح المتابعة قبل تعديل التكليف المعتمد';end if;
  if c.id is null then
   insert into naturecare_private.custody_audit_cases(captain_id,currency,issue_key,captain_name,initial_report_id,basis_report_id,basis_at,basis,assigned_to,assigned_name,due_date)
   values(p_captain,p_currency,p_key,o->>'name',p_report,p_report,(o->>'as_of')::timestamptz,o->'basis',p_assignee,person_name,p_due)returning * into c;
  else
   if o->'basis'<>c.basis and(o->>'as_of')::timestamptz<c.basis_at then raise exception'لا يمكن استبدال دليل أحدث بلقطة أقدم';end if;
   update naturecare_private.custody_audit_cases set assigned_to=p_assignee,assigned_name=person_name,due_date=p_due,
    basis_report_id=case when(o->>'as_of')::timestamptz>=basis_at then p_report else basis_report_id end,
    basis_at=greatest(basis_at,(o->>'as_of')::timestamptz),basis=o->'basis',status=case when basis is distinct from o->'basis'then'open'else status end,
    revision=revision+1,updated_at=clock_timestamp()where id=c.id returning * into c;
  end if;
 else
  if c.id is null then raise exception'عيّن المسؤول والموعد أولًا';end if;
  if p_action<>'note'and p_action<>'reopen'and c.basis is distinct from o->'basis'then raise exception'تغيّر الدليل؛ أعد فتح المتابعة من اللقطة الأحدث قبل اعتماد المراجعة';end if;
  if p_action='start'and c.status='reviewed'then raise exception'أعد فتح المتابعة قبل بدء العمل';end if;
  if p_action='review'then
   select naturecare_private.custody_followup_observation(id,p_captain,p_currency,p_key)into latest_observation
    from naturecare_private.custody_audit_runs where status='completed'order by completed_at desc,report_no desc limit 1;
   if latest_observation is not null and latest_observation->'basis'<>c.basis then raise exception'ظهر دليل أحدث؛ أعد فتح المتابعة من اللقطة الأحدث قبل إقرار المراجعة';end if;
  end if;
  if p_action='review'and c.status='reviewed'then raise exception'المراجعة موثقة بالفعل';end if;
  if p_action='review'and not exists(select 1 from naturecare_private.custody_followup_people()where id=c.assigned_to)then raise exception'المسؤول السابق لم يعد مخوّلًا؛ أعد تعيين التكليف قبل المراجعة';end if;
  if p_action='reopen'and(o->>'as_of')::timestamptz<c.basis_at then raise exception'أعد الفتح من اللقطة الأحدث المعتمدة';end if;
  update naturecare_private.custody_audit_cases set
   status=case p_action when'start'then'in_progress'when'review'then'reviewed'when'reopen'then'open'else status end,
   basis_report_id=case when p_action='reopen'then p_report else basis_report_id end,
   basis_at=case when p_action='reopen'then(o->>'as_of')::timestamptz else basis_at end,basis=case when p_action='reopen'then o->'basis'else basis end,
   reviewed_by=case when p_action='review'then actor when p_action='reopen'then null else reviewed_by end,
   reviewed_name=case when p_action='review'then actor_name when p_action='reopen'then null else reviewed_name end,
   reviewed_at=case when p_action='review'then clock_timestamp()when p_action='reopen'then null else reviewed_at end,
   revision=revision+1,updated_at=clock_timestamp()where id=c.id returning * into c;
 end if;
 insert into naturecare_private.custody_audit_case_events(request_id,case_id,report_id,actor_id,actor_name,action,note,before_state,after_state,request_body,result)
 values(p_request,c.id,p_report,actor,actor_name,p_action,memo,prior,to_jsonb(c),body,'{}')returning seq into event_seq;
 answer:=jsonb_build_object('case',naturecare_private.custody_followup_json(c,o),'request_id',p_request,'event_seq',event_seq::text);
 update naturecare_private.custody_audit_case_events set result=answer where seq=event_seq;
 return answer;
end $$;

do $$declare f record;begin
 for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname like'admin_custody_followup%'loop
  execute format('revoke all on function %s from public,anon',f.sig);execute format('grant execute on function %s to authenticated',f.sig);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
