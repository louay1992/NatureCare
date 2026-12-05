begin;

-- Instant ad funding corrections.
-- Instant pricing is offered only while the primary ad account is verified: a failed account withdraws it with the
-- reason, instead of approvals that the quote pin would refuse at hold time.
-- Verifying an identity never fails because one of its waiting requests cannot be held: the hold runs with the
-- checks, and any refusal returns that request to its member with the reason while the verification commits.

create or replace function naturecare_private.ads_pricing_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', s.fx_rate is not null
      and (a.account_id is null or (a.status = 'verified' and a.currency = s.provider_currency)),
    'reason', case when s.fx_rate is null then 'لم تحدد الإدارة سعر الصرف بعد'
      when a.account_id is not null and a.status <> 'verified' then 'الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق'
      when a.account_id is not null and a.currency is distinct from s.provider_currency
        then 'عملة التسعير لا تطابق الحساب الإعلاني الرئيسي' end,
    'fee_rate', s.fee_rate, 'tax_rate', s.tax_rate, 'fx_rate', s.fx_rate, 'provider_currency', s.provider_currency,
    'wallet_currency', naturecare_private.currency_label(), 'min_daily_budget', s.min_daily_budget,
    'quote_minutes', s.quote_minutes,
    'version', md5(concat_ws('|', s.fee_rate, s.tax_rate, s.fx_rate, s.provider_currency,
      coalesce(s.primary_ad_account_id, ''), naturecare_private.currency_label())))
  from naturecare_private.ads_settings s
  left join naturecare_private.ads_ad_accounts a on a.account_id = s.primary_ad_account_id
  where s.id
$$;

create or replace function naturecare_private.ads_resume_holds(p_page uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.ads_campaigns; page naturecare_private.ads_pages; config naturecare_private.ads_settings;
  price jsonb; problem text; actor uuid;
begin
  select * into strict page from naturecare_private.ads_pages where id = p_page;
  perform pg_advisory_xact_lock(61372, hashtext(page.owner_id::text));
  select * into strict config from naturecare_private.ads_settings where id;
  actor := coalesce(public.current_business_auth_id(), page.owner_id);
  for c in select * from naturecare_private.ads_campaigns where page_id = p_page and status = 'submitted' and hold_pending
      order by submitted_at, id for update loop
    problem := null;
    if page.status <> 'verified' then
      problem := 'تعذّر تفويض الهوية الإعلانية. اختاري هوية جاهزة ثم أرسلي الطلب من جديد';
    else
      begin
        price := naturecare_private.ads_price(c.owner_id, c.budget_type, c.provider_budget, c.duration_days);
        if price->>'pricing_version' is distinct from c.approval->>'pricing_version'
          or (price->>'total')::numeric > (c.approval->>'approved_total')::numeric then
          problem := 'تغيّرت شروط التسعير بعد اكتمال التفويض. راجعي الطلب المحدّث ووافقي من جديد';
        elsif (price->>'shortfall')::numeric > 0 then
          problem := 'الرصيد المتاح لا يكفي للحجز بعد اكتمال التفويض. عدّلي الميزانية أو أضيفي رصيدًا';
        else
          perform naturecare_private.ads_check_campaign(c, page, config);
          perform naturecare_private.ads_auto_hold(c, page, price, c.approval, naturecare_private.ads_member_role(c.owner_id));
        end if;
      exception when raise_exception then
        problem := 'تحتاج الحملة مراجعة قبل الحجز: ' || sqlerrm;
      end;
    end if;
    if problem is null then
      insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
        values (c.id, 'funded_after_authorization', 'حُجز المبلغ بعد اكتمال تفويض الهوية', actor);
      perform naturecare_private.ads_member_notice(c.owner_id, 'حُجز تمويل إعلانكِ', 'اكتمل تفويض الهوية وحُجز المبلغ الذي وافقتِ عليه.');
    else
      update naturecare_private.ads_campaigns set status = 'changes_needed', hold_pending = false, note = problem,
        updated_at = now() where id = c.id;
      insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
        values (c.id, 'approval_returned', problem, actor);
      perform naturecare_private.ads_member_notice(c.owner_id, 'إعلانكِ يحتاج موافقة جديدة', problem);
    end if;
  end loop;
end $$;

-- A copy of an instant request keeps the instant terms the earlier copy action does not know about: the Meta budget and
-- its type, the objective details and the promoted post. The member approves the copy's cap again when she sends it.
alter function public.ads_member_action(text,uuid,jsonb,uuid) set schema naturecare_private;
alter function naturecare_private.ads_member_action(text,uuid,jsonb,uuid) rename to ads_member_action_instant;
revoke all on function naturecare_private.ads_member_action_instant(text,uuid,jsonb,uuid)
  from public, anon, authenticated, service_role;

create function public.ads_member_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  result := naturecare_private.ads_member_action_instant(p_action, p_id, p_payload, p_request_id);
  if p_action = 'duplicate' and p_id is not null and p_request_id is not null then
    update naturecare_private.ads_campaigns copy set budget_type = source.budget_type,
      provider_budget = source.provider_budget, objective_details = source.objective_details, post = source.post,
      updated_at = now()
    from naturecare_private.ads_campaigns source
    where copy.id = p_request_id and source.id = p_id and copy.owner_id = source.owner_id
      and copy.owner_id = public.current_business_auth_id() and copy.status = 'draft';
    if found then result := public.ads_member_workspace() || jsonb_build_object('selected_id', p_request_id); end if;
  end if;
  return result;
end $$;

revoke all on function naturecare_private.ads_pricing_json(), naturecare_private.ads_resume_holds(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.ads_member_action(text,uuid,jsonb,uuid) from public, anon, authenticated, service_role;
grant execute on function public.ads_member_action(text,uuid,jsonb,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
