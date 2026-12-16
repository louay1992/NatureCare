-- Opt-in only. A durable send marker spans all members, accounts and retries.
-- A coarse state is visible in the existing member/admin workspace JSON.
-- Credentials, reservation and the poll schedule stay on the private job.
alter table naturecare_private.ads_pages add column access_state text;
create table naturecare_private.ads_page_access (
  business text not null check (business ~ '^[0-9]{5,30}$'),
  meta_id text not null check (meta_id ~ '^[0-9]{5,30}$'),
  page_id uuid not null references naturecare_private.ads_pages(id),
  owner_id uuid not null,
  ad_account text not null,
  execution_version bigint not null,
  started timestamptz not null default now(),
  lease uuid not null,
  due timestamptz,
  attempts integer not null default 1,
  consent_lease boolean not null default true,
  sent boolean not null default false,
  last_check timestamptz,
  seen_pending boolean not null default false,
  outcome text not null default 'checking',
  primary key (business, meta_id)
);
alter table naturecare_private.ads_page_access enable row level security;
revoke all on naturecare_private.ads_page_access from public, anon, authenticated;
create index ads_page_access_due on naturecare_private.ads_page_access(due) where due is not null;

-- The worker receives only jobs created by explicit member consent.
create function public.ads_page_access_due(p_business text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(j)), '[]'::jsonb) from (
    select a.owner_id, a.page_id from naturecare_private.ads_page_access a
    join naturecare_private.ads_pages p on p.id=a.page_id and p.owner_id=a.owner_id
    join naturecare_private.ads_settings s on s.id and s.enabled and not s.simulation
      and s.execution_partner_account is null and s.primary_ad_account_id=a.ad_account
      and s.execution_version=a.execution_version
    where a.business=p_business and a.due<=now()
      and p.status in ('pending','verification','awaiting_meta') and not p.simulated
      and p.meta_discovered_id=a.meta_id and public.ads_meta_eligible(a.owner_id)
    order by a.due, a.page_id limit 5
  ) j
$$;

create function public.ads_page_access_step(p_business text, p_owner uuid, p_page uuid,
  p_step text, p_lease uuid default null, p_outcome text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s naturecare_private.ads_settings;
  p naturecare_private.ads_pages;
  a naturecare_private.ads_page_access;
  result jsonb;
  next_due timestamptz;
begin
  if p_business is null or p_business !~ '^[0-9]{5,30}$' or not public.ads_meta_eligible(p_owner) then return null; end if;
  perform pg_advisory_xact_lock(61372,hashtext(p_owner::text));
  select * into s from naturecare_private.ads_settings where id and enabled and not simulation
    and execution_partner_account is null and primary_ad_account_id ~ '^[0-9]{5,30}$' for share;
  if not found or not public.ads_meta_eligible(p_owner) then return null; end if;
  select * into p from naturecare_private.ads_pages where id=p_page and owner_id=p_owner
    and platform='facebook' and not simulated and meta_discovered_id ~ '^[0-9]{5,30}$'
    and (meta_page_id is null or meta_page_id=meta_discovered_id)
    and status in ('pending','verification','awaiting_meta','verified') for update;
  if not found then return null; end if;
  if p.status='verified' then return jsonb_build_object('state','already_verified'); end if;
  -- Verifying can resume a submitted campaign. Keep that separate from this flow.
  if exists (select 1 from naturecare_private.ads_campaigns where page_id=p.id and status='submitted' and hold_pending)
    then
      update naturecare_private.ads_pages set access_state='funding' where id=p.id;
      update naturecare_private.ads_page_access set due=null where page_id=p.id and business=p_business;
      return jsonb_build_object('state','manual_review');
    end if;
  perform pg_advisory_xact_lock(61373,hashtext(p_business||':'||p.meta_discovered_id));
  select * into a from naturecare_private.ads_page_access where business=p_business and meta_id=p.meta_discovered_id for update;
  if not found then
    if p_step is distinct from 'consent' then return null; end if;
    insert into naturecare_private.ads_page_access(business,meta_id,page_id,owner_id,ad_account,execution_version,lease,due)
      values(p_business,p.meta_discovered_id,p.id,p_owner,s.primary_ad_account_id,s.execution_version,gen_random_uuid(),now()+interval '60 seconds')
      returning * into a;
    update naturecare_private.ads_pages set access_state='checking' where id=p.id;
  elsif a.page_id<>p.id or a.owner_id<>p_owner or a.ad_account<>s.primary_ad_account_id or a.execution_version<>s.execution_version
    or a.started<=now()-interval '48 hours' or (a.attempts>=16 and p_step in ('consent','refresh','resume') and a.due<=now()) then
    if a.page_id=p.id and a.owner_id=p_owner then
      update naturecare_private.ads_page_access set due=null, outcome='manual_review' where business=a.business and meta_id=a.meta_id;
    end if;
    update naturecare_private.ads_pages set access_state='manual_review' where id=p.id;
    return jsonb_build_object('state','manual_review');
  elsif p_step in ('consent','refresh','resume') then
    if a.attempts>=16 then return jsonb_build_object('state','manual_review'); end if;
    if (a.due is null and not (p_step='consent' and a.outcome in ('permissions','account','ineligible','retry')
        and not a.sent and not a.seen_pending)) or (a.due>now() and not
        (p_step='resume' and a.outcome='pending' and (a.last_check is null or a.last_check<=now()-interval '45 seconds'))) then return jsonb_build_object('state',a.outcome); end if;
    update naturecare_private.ads_page_access set lease=gen_random_uuid(),consent_lease=(p_step='consent'),attempts=attempts+1,last_check=now(),
      due=now()+interval '60 seconds',outcome='checking' where business=a.business and meta_id=a.meta_id returning * into a;
  elsif p_lease is distinct from a.lease or a.due is null or a.due<=now() or a.outcome<>'checking' then
    return null;
  elsif p_step='reserve' then
    if not a.consent_lease or a.sent or a.seen_pending or p.status<>'pending' then return null; end if;
    update naturecare_private.ads_page_access set sent=true where business=a.business and meta_id=a.meta_id;
    return jsonb_build_object('reserved',true);
  elsif p_step='finish' and p_outcome in ('verified','pending','unknown','retry','permissions','account','assignment','manual_review','ineligible') then
    if p_outcome='verified' then
      result:=public.ads_meta_apply_verification(p_owner,p_page);
      if result->>'status' is distinct from 'verified' then raise exception 'verification failed'; end if;
      update naturecare_private.ads_pages set access_state='verified' where id=p.id;
      perform naturecare_private.ads_member_notice(p_owner,'صفحتكِ جاهزة للإعلان','تستطيعين اختيارها عند إعداد حملة جديدة.');
    elsif p_outcome='pending' and (not a.seen_pending or p.status<>'awaiting_meta') then
      update naturecare_private.ads_pages set status='awaiting_meta', approval_url=null, updated_at=now(),
        note='أكّدت Meta وجود طلب وصول بانتظار الموافقة.' where id=p.id;
      if not a.seen_pending then
        insert into naturecare_private.ads_page_events(page_id,kind,actor_id) values(p.id,'meta_access_pending',p_owner);
        perform naturecare_private.ads_member_notice(p_owner,'بقيت موافقة مسؤول الصفحة','افتحي صفحاتي لمراجعة طلب الإعلان في Meta. نتابع التفعيل تلقائياً.');
      end if;
    elsif a.seen_pending and p_outcome in ('manual_review','assignment','ineligible') and p.status='awaiting_meta' then
      update naturecare_private.ads_pages set status='verification',approval_url=null,updated_at=now(),
        note='تحتاج صلاحية الإعلان إلى مراجعة فريق NatureCare.' where id=p.id;
    end if;
    if p_outcome in ('pending','unknown','retry','assignment') and a.attempts<16
      and not (p_outcome='retry' and not a.sent and not a.seen_pending) then
      next_due:=now()+make_interval(mins=>least(240, power(2,least(a.attempts-1,8))::integer));
    end if;
    -- A reservation isn't an acknowledgement. Expose pending only on proof from Meta.
    if p_outcome<>'verified' then
      update naturecare_private.ads_pages set access_state=case
        when a.attempts>=16 and p_outcome in ('pending','unknown','retry','assignment') then 'manual_review'
        when p_outcome in ('unknown','retry') and a.seen_pending and p.status='awaiting_meta' then 'pending'
        when p_outcome='retry' and not a.sent and not a.seen_pending then 'renew'
        else p_outcome end,
        updated_at=now() where id=p.id;
    end if;
    update naturecare_private.ads_page_access set outcome=p_outcome, due=next_due,
      seen_pending=seen_pending or p_outcome='pending' where business=a.business and meta_id=a.meta_id;
    return jsonb_build_object('state',p_outcome);
  else return null;
  end if;
  return jsonb_build_object('state','checking','lease',a.lease,'account',a.ad_account,'metaId',a.meta_id,
    'sent',a.sent,'seen',a.seen_pending,'canSend',p_step='consent' and p.status='pending' and not a.sent and not a.seen_pending);
end $$;

revoke all on function public.ads_page_access_due(text), public.ads_page_access_step(text,uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.ads_page_access_due(text), public.ads_page_access_step(text,uuid,uuid,text,uuid,text) to service_role;
