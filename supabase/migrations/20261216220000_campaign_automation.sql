-- Member budgets are in wallet units. Keep the old contract for installed Android clients.
alter table naturecare_private.ads_campaigns add column wallet_budget numeric(14,2);
create function naturecare_private.ads_wallet_input(p jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s naturecare_private.ads_settings; amount numeric; units numeric;
begin
  if not (p ? 'wallet_budget') then return p; end if;
  if p ? 'provider_budget' then raise exception 'حددي الميزانية بعملة التطبيق فقط'; end if;
  if p->>'wallet_budget' is null then return p; end if;
  select * into strict s from naturecare_private.ads_settings where id;
  if s.fx_rate is null or s.fx_rate <= 0 then raise exception 'التسعير غير متاح حالياً'; end if;
  amount := naturecare_private.ads_money(p->>'wallet_budget');
  -- Never round up the buying power. Reject a non-representable amount rather than increase the cap.
  units := trunc(amount / s.fx_rate,2);
  if units <= 0 or ceil(units*s.fx_rate*100)/100 <> amount then
    raise exception 'اختاري ميزانية قابلة للتنفيذ. أقرب مبلغ أعلى % ل.س',ceil((units+0.01)*s.fx_rate*100)/100;
  end if;
  return p || jsonb_build_object('provider_budget',units);
end $$;
revoke all on function naturecare_private.ads_wallet_input(jsonb) from public,anon,authenticated,service_role;

create or replace function public.ads_member_price(p_payload jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.current_business_auth_id(); p jsonb; price jsonb;
begin
  if naturecare_private.ads_member_role(me) is null then raise exception 'يتطلب حساب مسوّقة أو مشرفة مفعّلًا'; end if;
  if not coalesce(naturecare_private.ads_is_enabled(),false) then raise exception 'قسم تمويل الإعلانات غير مفعّل حاليًا'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'بيانات الميزانية غير صالحة'; end if;
  p := naturecare_private.ads_wallet_input(p_payload);
  if p ? 'wallet_budget' and (p->>'provider_budget')::numeric <
     (select min_daily_budget from naturecare_private.ads_settings where id) *
       (case when p->>'budget_type'='daily' then 1 else (p->>'duration_days')::int end)
    then raise exception 'الميزانية أقل من الحد اليومي المسموح'; end if;
  price := naturecare_private.ads_price(me,p->>'budget_type',naturecare_private.ads_money(p->>'provider_budget'),
    nullif(p->>'duration_days','')::int);
  if p ? 'wallet_budget' then
    return (price - array['provider_budget','provider_currency','fx_rate','account_id','daily_budget']) ||
      jsonb_build_object('wallet_budget',(p->>'wallet_budget')::numeric);
  end if;
  return price;
end $$;

create or replace function public.ads_member_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_action='save_draft' and p_payload ? 'wallet_budget' then
    perform 1 from naturecare_private.ads_settings where id for share;
    p_payload := naturecare_private.ads_wallet_input(p_payload);
  end if;
  if p_action='submit' and p_payload ? 'approved_total' then
    perform 1 from naturecare_private.ads_settings where id for share;
    if exists(select from naturecare_private.ads_campaigns c cross join naturecare_private.ads_settings s
      where c.id=p_id and s.id and c.owner_id=public.current_business_auth_id() and c.status='draft' and c.wallet_budget is not null
        and ceil(c.provider_budget*s.fx_rate*100)/100 is distinct from c.wallet_budget) then
      raise exception 'تغيّر التسعير. أعيدي حفظ الميزانية وراجعي الملخص';
    end if;
  end if;
  result := naturecare_private.ads_member_action_instant(p_action, p_id, p_payload, p_request_id);
  if p_action='save_draft' then
    update naturecare_private.ads_campaigns set wallet_budget=(p_payload->>'wallet_budget')::numeric
      where id=coalesce(p_id,p_request_id) and owner_id=public.current_business_auth_id() and status='draft'
      and provider_budget is not distinct from nullif((p_payload->>'provider_budget')::numeric,0);
    if found then result:= public.ads_member_workspace() || jsonb_build_object('selected_id',coalesce(p_id,p_request_id)); end if;
  end if;
  if p_action = 'duplicate' and p_id is not null and p_request_id is not null then
    update naturecare_private.ads_campaigns copy set budget_type = source.budget_type,
      wallet_budget = source.wallet_budget, provider_budget = source.provider_budget, objective_details = source.objective_details, post = source.post,
      updated_at = now()
    from naturecare_private.ads_campaigns source
    where copy.id = p_request_id and source.id = p_id and copy.owner_id = source.owner_id
      and copy.owner_id = public.current_business_auth_id() and copy.status = 'draft';
    if found then result := public.ads_member_workspace() || jsonb_build_object('selected_id', p_request_id); end if;
  end if;
  return result;
end $$;

-- The scheduler cannot select arbitrary funded campaigns. Only an owner-reviewed, pinned quote can enter this queue.
create table naturecare_private.campaign_runs (
  campaign uuid primary key references naturecare_private.ads_campaigns(id),
  quote_id uuid unique not null references naturecare_private.ads_quotes(id),
  reviewer uuid not null references auth.users(id),
  phase text not null check(phase in ('queued','building','monitor','review','done')),
  approved_at timestamptz not null default now(), lease uuid, next_at timestamptz not null default now(),
  external_id text unique, adset_id text unique, ad_id text unique, creative_id text,
  ends_at timestamptz, stop_requested boolean not null default false, stopped_at timestamptz,
  spend numeric(16,6), unchanged_since timestamptz, issue text
);
alter table naturecare_private.campaign_runs enable row level security;
revoke all on naturecare_private.campaign_runs from public, anon, authenticated, service_role;
create index campaign_runs_due on naturecare_private.campaign_runs(next_at) where phase in ('queued','monitor','building');

create function naturecare_private.campaign_ready(c naturecare_private.ads_campaigns)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from naturecare_private.ads_quotes q
    join naturecare_private.ads_pages p on p.id=c.page_id
    join naturecare_private.ads_ad_accounts a on a.account_id=q.meta_ad_account_id
    join naturecare_private.ads_settings s on s.id and s.primary_ad_account_id=a.account_id
    where q.id=c.accepted_quote_id and q.campaign_id=c.id and q.auto and q.approved_total>=q.total
      and q.meta_identity_id=p.meta_page_id and p.status='verified' and p.platform='facebook' and not p.simulated
      and a.status='verified' and a.currency=q.currency and q.currency in ('AED','USD')
      and s.enabled and not s.simulation and s.execution_partner_account is null and q.funding_partner_id is null
      and q.execution_version=s.execution_version and not c.hold_pending
      and exists(select 1 from naturecare_private.ledger_entries l where l.ref_id=c.id and l.user_id=c.owner_id
          and l.kind='ad_campaign_hold' and l.amount=-q.total)
      and not exists(select 1 from naturecare_private.ads_receipts r where r.campaign_id=c.id))
$$;
revoke all on function naturecare_private.campaign_ready(naturecare_private.ads_campaigns) from public,anon,authenticated,service_role;

create function public.campaign_approve(p_campaign uuid,p_quote uuid,p_stop boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=public.current_business_auth_id(); c naturecare_private.ads_campaigns;
begin
  if me is null or (naturecare_private.ads_can_configure() and naturecare_private.ads_can_operate()
      and naturecare_private.ads_can_finance()) is not true then raise exception 'يتطلب صلاحية المالك والتشغيل والمحاسبة'; end if;
  select * into strict c from naturecare_private.ads_campaigns where id=p_campaign for update;
  if c.accepted_quote_id is distinct from p_quote then raise exception 'تغيّر عرض التمويل'; end if;
  if p_stop then
    update naturecare_private.campaign_runs set stop_requested=true,
      next_at=case when lease is null then now() else next_at end where campaign=c.id and phase in ('queued','building','monitor');
    if not found then raise exception 'لا توجد متابعة آلية لهذا الطلب'; end if;
  else
    if c.status<>'funded' or c.meta_campaign_id is not null or not naturecare_private.campaign_ready(c) then
      raise exception 'راجعي الحجز والهوية والحساب المعتمد';
    end if;
    perform naturecare_private.ads_validate_product(c.product_id);
    perform naturecare_private.ads_validate_creative(c,(select p from naturecare_private.ads_pages p where id=c.page_id));
    insert into naturecare_private.campaign_runs(campaign,quote_id,reviewer,phase) values(c.id,p_quote,me,'queued')
      on conflict(campaign) do nothing;
    if not found then raise exception 'سُجلت موافقة سابقة. راجعي سجل الحملة'; end if;
  end if;
  insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
    values(c.id,case when p_stop then 'automation_stop' else 'automation_approved' end,
      case when p_stop then 'طلبت الإدارة إيقاف الإعلان' else 'اعتمدت الإدارة تشغيل الإعلان ضمن سقف الحجز' end,me);
  return public.ads_admin_workspace();
end $$;
revoke all on function public.campaign_approve(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.campaign_approve(uuid,uuid,boolean) to authenticated;

-- Never retry a create with an unknown outcome. Reconcile an interrupted build while the parent is still PAUSED.
create function public.campaign_claim(p_launch boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j naturecare_private.campaign_runs; c naturecare_private.ads_campaigns; q naturecare_private.ads_quotes;
  ready boolean;
begin
  select * into j from naturecare_private.campaign_runs where phase in ('queued','building','monitor')
    and next_at<=now() order by next_at for update skip locked limit 1;
  if not found then return null; end if;
  select * into strict c from naturecare_private.ads_campaigns where id=j.campaign for update;
  select * into strict q from naturecare_private.ads_quotes where id=j.quote_id;
  ready:=naturecare_private.campaign_ready(c) and c.accepted_quote_id=j.quote_id;
  if j.phase='building' or (j.phase='queued' and (not ready or j.stop_requested or p_launch is not true
     or c.status<>'funded' or c.meta_campaign_id is not null or j.approved_at<now()-interval '10 minutes')) then
    update naturecare_private.campaign_runs set phase='review',lease=null,issue='review' where campaign=c.id;
    insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
      values(c.id,'automation_review','لم يكتمل التجهيز. راجعي الحالة قبل أي إعادة محاولة',j.reviewer);
    return null;
  end if;
  update naturecare_private.campaign_runs set phase=case when phase='queued' then 'building' else phase end,
    lease=gen_random_uuid(),next_at=now()+interval '3 minutes' where campaign=c.id returning * into j;
  return jsonb_build_object('job',to_jsonb(j),'account',q.meta_ad_account_id,'page',q.meta_identity_id,'currency',q.currency,
    'minor',((q.pricing->>'provider_budget')::numeric*100),'days',c.duration_days,'region',c.region,
    'objective',c.objective,'details',c.objective_details,'destination',c.destination,'audience',c.audience,
    'placements',c.placements,'start',c.start_at,'post',c.post->>'meta_post_id','type',c.creative_type,
    'path',c.creative_url,'body',c.body,'headline',c.headline,'status',c.status,
    'stop',j.stop_requested or not ready or c.status in ('paused','pause_requested','stopped') or j.ends_at<=now());
end $$;
revoke all on function public.campaign_claim(boolean) from public,anon,authenticated;
grant execute on function public.campaign_claim(boolean) to service_role;

-- Keep the manual path for unmanaged campaigns, but don't race an automatic charge or release.
alter function public.ads_admin_action(text,uuid,jsonb,uuid) set schema naturecare_private;
alter function naturecare_private.ads_admin_action(text,uuid,jsonb,uuid) rename to campaign_manual;
revoke all on function naturecare_private.campaign_manual(text,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
create function public.ads_admin_action(p_action text,p_id uuid default null,p_payload jsonb default '{}',p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_action in ('meta_review','activate','reject','stop_confirm','pause_confirm','report','settle','settle_overrun') then
    perform 1 from naturecare_private.ads_campaigns where id=p_id for update;
    if exists(select 1 from naturecare_private.campaign_runs where campaign=p_id and phase in ('queued','building','monitor')) then
      raise exception 'هذه الحملة قيد المتابعة الآلية';
    end if;
  end if;
  return naturecare_private.campaign_manual(p_action,p_id,p_payload,p_request_id);
end $$;
revoke all on function public.ads_admin_action(text,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ads_admin_action(text,uuid,jsonb,uuid) to authenticated;
-- A lease is consumed only after a durable step. The remote campaign stays paused until its ID is committed.
create function public.campaign_record(p_campaign uuid,p_lease uuid,p_step text,p_data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare j naturecare_private.campaign_runs; c naturecare_private.ads_campaigns; q naturecare_private.ads_quotes;
  external text:=p_data->>'campaign'; finish timestamptz; amount numeric; media numeric; fee numeric; tax numeric;
  final_read boolean; evidence text; next_status text; note_text text; result boolean:=true;
begin
  select * into strict j from naturecare_private.campaign_runs where campaign=p_campaign and lease=p_lease
    and next_at>now() and phase in ('building','monitor') for update;
  select * into strict c from naturecare_private.ads_campaigns where id=j.campaign for update;
  select * into strict q from naturecare_private.ads_quotes where id=j.quote_id;
  perform set_config('naturecare.ads_notice_subject','campaign:'||c.id,true);
  if p_step='error' then
    update naturecare_private.campaign_runs set phase=case when phase='building' then 'review' else phase end,
      issue='check',lease=null,next_at=now()+interval '2 minutes' where campaign=c.id;
    if j.issue is null then
      insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
        values(c.id,'automation_review','تعذّر تأكيد استجابة Meta. لم تُسوَّ الحملة',j.reviewer);
    end if;
    return false;
  end if;
  if c.accepted_quote_id is distinct from q.id or c.status not in ('funded','active','meta_review','pause_requested','paused','stopped')
    then raise exception 'Campaign changed'; end if;
  if p_step='link' and j.phase='building' then
    finish:=(p_data->>'end')::timestamptz;
    if c.status<>'funded' or c.meta_campaign_id is not null or j.stop_requested or not naturecare_private.campaign_ready(c)
       or finish is null or finish<=now() or finish>greatest(now(),c.start_at)+make_interval(days=>c.duration_days)+interval '15 minutes'
       or exists(select from unnest(array['campaign','adset','creative','ad']) k where coalesce(p_data->>k,'')!~'^[0-9]{5,30}$')
       or not public.ads_store_launch_verification(q.id,external) then raise exception 'Invalid paused campaign'; end if;
    perform naturecare_private.ads_validate_product(c.product_id);
    update naturecare_private.ads_campaigns set status='meta_review',meta_campaign_id=external,
      meta_identity_id=q.meta_identity_id,updated_at=now() where id=c.id;
    update naturecare_private.campaign_runs set phase='monitor',external_id=external,adset_id=p_data->>'adset',
      creative_id=p_data->>'creative',ad_id=p_data->>'ad',ends_at=finish where campaign=c.id;
    insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
      values(c.id,'meta_review','تم ربط الحملة المتوقفة والتحقق من الهوية',j.reviewer);
    return true;
  end if;
  if j.phase<>'monitor' or j.external_id is distinct from external or c.meta_campaign_id is distinct from external then
    raise exception 'Unmatched campaign';
  end if;
  if p_step='allow' then
    perform naturecare_private.ads_validate_product(c.product_id);
    return not j.stop_requested and c.status='meta_review' and naturecare_private.campaign_ready(c) and j.ends_at>now()
      and now()<j.approved_at+interval '10 minutes';
  end if;
  if p_step='launched' then
    update naturecare_private.campaign_runs set lease=null,next_at=now() where campaign=c.id;
    return true;
  end if;
  if p_step<>'report' or p_step is null or p_data->>'currency' is distinct from q.currency
    or coalesce(p_data->>'provider_spent','')!~'^[0-9]{1,10}([.][0-9]{1,2})?$'
    or exists(select from unnest(array['impressions','clicks','messages']) k where coalesce(p_data->>k,'')!~'^[0-9]{1,10}$')
    then raise exception 'Incomplete report'; end if;
  select r.spent,r.provider_spent into media,amount from naturecare_private.ads_report_spend(p_data,q) r;
  evidence:='https://adsmanager.facebook.com/adsmanager/manage/campaigns?act='||q.meta_ad_account_id||'&selected_campaign_ids='||external;
  final_read:=p_data->'paused'='true'::jsonb and p_data->'complete'='true'::jsonb;
  if p_data->'complete'='true'::jsonb and (amount<j.spend or media>q.media_budget or amount>(q.pricing->>'provider_budget')::numeric) then
    update naturecare_private.campaign_runs set stop_requested=true,lease=null,issue='discrepancy',
      phase=case when p_data->'paused'='true'::jsonb then 'review' else 'monitor' end,next_at=now() where campaign=c.id;
    insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
      values(c.id,'automation_review','يلزم تدقيق فرق المصروف قبل التسوية',j.reviewer);
    return false;
  end if;
  if p_data->'paused'='true'::jsonb then
    if c.status='stopped' or now()>=j.ends_at or j.stop_requested or p_data->'terminal'='true'::jsonb then
      next_status:='stopped'; note_text:='توقف العرض. نطابق المصروف النهائي قبل التسوية';
    else
      next_status:='paused'; note_text:='تم تأكيد الإيقاف المؤقت من Meta';
    end if;
  elsif p_data->'delivering'='true'::jsonb and c.status='meta_review' and naturecare_private.campaign_ready(c) then
    if not public.ads_store_launch_verification(q.id,external) then raise exception 'Missing identity'; end if;
    next_status:='active'; note_text:='تأكد تشغيل الإعلان في Meta';
  end if;
  if next_status is not null and next_status<>c.status and c.status<>'stopped' then
    update naturecare_private.ads_campaigns set status=next_status,updated_at=now() where id=c.id;
    insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id) values(c.id,next_status,note_text,j.reviewer);
    perform naturecare_private.ads_member_notice(c.owner_id,'تحديث إعلانكِ',note_text);
  end if;
  if p_data->'complete'='true'::jsonb then
    insert into naturecare_private.ads_reports(campaign_id,spent,impressions,clicks,messages,note,evidence_url,actor_id,provider_spent,provider_currency)
      select c.id,media,(p_data->>'impressions')::int,(p_data->>'clicks')::int,(p_data->>'messages')::int,
        'تقرير تراكمي من Meta',evidence,j.reviewer,amount,q.currency
      where not exists(select 1 from (select * from naturecare_private.ads_reports where campaign_id=c.id order by id desc limit 1) last
        where (last.provider_spent,last.impressions,last.clicks,last.messages)=(amount,(p_data->>'impressions')::int,
          (p_data->>'clicks')::int,(p_data->>'messages')::int));
    if found then update naturecare_private.ads_campaigns set updated_at=now() where id=c.id; end if;
  end if;
  -- A missing Insights row is never proof of zero spend. Wait for repeated stable post-stop totals.
  if final_read and c.status='stopped' and j.stopped_at<=now()-interval '72 hours' and j.spend=amount
     and j.unchanged_since<=now()-interval '24 hours' then
    fee:=round(media*(q.pricing->>'fee_rate')::numeric,2);
    tax:=round((media+fee)*(q.pricing->>'tax_rate')::numeric,2);
    if fee is null or tax is null then raise exception 'Missing price policy'; end if;
    perform naturecare_private.ads_settlement(c,j.reviewer,media,fee,tax,'مطابقة تلقائية لمصروف Meta',evidence,amount);
    update naturecare_private.ads_campaigns set status='settled',updated_at=now() where id=c.id;
    update naturecare_private.campaign_runs set phase='done',lease=null,issue=null where campaign=c.id;
    insert into naturecare_private.ads_campaign_events(campaign_id,kind,note,actor_id)
      values(c.id,'settle','تمت مطابقة المصروف وإعادة الفرق للرصيد',j.reviewer);
    perform naturecare_private.ads_member_notice(c.owner_id,'إيصال تسوية الإعلان جاهز','راجعي تفاصيل المصروف والفرق العائد للرصيد.');
  else
    update naturecare_private.campaign_runs set lease=null,issue=case when final_read is not true and next_status='stopped' then 'incomplete' end,
      next_at=now()+case when next_status='stopped' then interval '1 hour' else interval '2 minutes' end,
      stopped_at=case when next_status='stopped' then coalesce(stopped_at,now()) end,
      unchanged_since=case when final_read and next_status='stopped' then case when amount=spend then coalesce(unchanged_since,now()) else now() end end,
      spend=case when p_data->'complete'='true'::jsonb then amount else spend end where campaign=c.id;
  end if;
  return result;
end $$;
revoke all on function public.campaign_record(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.campaign_record(uuid,uuid,text,jsonb) to service_role;
create or replace function naturecare_private.ads_campaign_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.ads_campaign_json_before_attribution(c.id) || jsonb_build_object(
    'automation', (select jsonb_build_object('phase',j.phase,'stop',j.stop_requested,'issue',j.issue)
      from naturecare_private.campaign_runs j where j.campaign=c.id),
    'tracking_code', case when c.meta_campaign_id is not null then 'ADS-' || upper(c.id::text) end,
    'delivered_orders', case when counts.n > 0 then counts.n end,
    'cost_per_delivered_order', case when counts.n > 0 and r.total is not null
      then round(r.total / counts.n, 2) end
  )
  from naturecare_private.ads_campaigns c
  left join naturecare_private.ads_receipts r on r.campaign_id = c.id
  cross join lateral (
    select count(*) as n
    from naturecare_private.ads_order_attribution a
    join public.orders o on o.id = a.order_id and o.status = 'delivered'
    where a.campaign_id = c.id and a.verified_at is not null
  ) counts
  where c.id = p_id
$$;

notify pgrst,'reload schema';
