-- Phase 2: recover a lost response. No call to a submit RPC, repricing, order creation or debit.
-- The caller sends the exact original RPC arguments (including gift/voucher markers inside p_items).
-- A null result is not a refusal. A request that has not reached its lock yet may still commit.
create function public.seller_submission_result(p_packet jsonb, p_supervisor boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  req uuid := (p_packet->>'p_request')::uuid;
  personal boolean := p_packet ? 'p_team';
  submission public.order_submissions;
  expected jsonb;
  customer jsonb := p_packet->'p_customer';
  original_phone text;
  selection jsonb;
begin
  if actor is null or p_supervisor is null or req is null or jsonb_typeof(p_packet) is distinct from 'object'
     or not coalesce(public.subscription_is_current() and public.owner_runtime_available(),false)
  then raise exception 'تعذّر التحقق من الإرسال السابق'; end if;

  -- Use the same auth and transaction lock as the corresponding writer. The SELECT after
  -- the lock gets a new READ COMMITTED snapshot even when the writer was still running.
  if personal then
    perform naturecare_private.personal_actor();
    perform pg_advisory_xact_lock(hashtextextended('personal-order:'||actor||':'||req,0));
  else
    if p_supervisor then
      if (naturecare_private.supervisor_sale_team()).supervisor_auth_id is distinct from actor
        then raise exception 'غير مسموح'; end if;
    elsif naturecare_private.member_id() is null then
      raise exception 'يتطلب عضوية فعالة';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('marketer-submit:'||actor||':'||req,0));
  end if;
  select s.* into submission from public.order_submissions s where s.actor_id=actor and s.request_id=req;
  if not found then return null; end if;
  if submission.order_id is null then raise exception 'الطلب السابق غير متاح بعد الاستعادة، راجعي الإدارة'; end if;

  -- Rebuild only the original immutable request. An order may have been edited since it was accepted.
  expected := jsonb_build_object('revision',p_packet->>'p_revision','area',(p_packet->>'p_area')::uuid,
    'customer',customer,'items',p_packet->'p_items');
  if personal then
    if p_packet ?| array['p_options','p_province','p_service'] then raise exception 'بيانات الإرسال مختلفة'; end if;
    expected := expected || jsonb_build_object('kind','personal_wallet','team',(p_packet->>'p_team')::uuid);
  else
    expected := expected || jsonb_build_object('kind',case when p_supervisor then 'supervisor_sale_v1'
        when p_packet ? 'p_options' then 'marketer_app_v2' else 'marketer_app' end,
      'province',(p_packet->>'p_province')::uuid,'customer',naturecare_private.mobile_customer_identity(customer));
    if p_supervisor or p_packet ? 'p_options' then
      expected := expected || jsonb_build_object('options',coalesce(p_packet->'p_options','{}'::jsonb));
    end if;
    select e.selection into selection from naturecare_private.express_contract e where e.id=submission.order_id;
    if selection is distinct from (p_packet->'p_service') then raise exception 'خيارات التوصيل مختلفة'; end if;
  end if;
  if submission.fingerprint is distinct from sha256(convert_to(expected::text,'UTF8')) then
    -- The marketer writer also recognises pre-normalisation phone representations.
    if personal or p_supervisor then raise exception 'بيانات الإرسال مختلفة'; end if;
    expected := expected || jsonb_build_object('customer',customer);
    if submission.fingerprint is distinct from sha256(convert_to(expected::text,'UTF8')) then
      select o.customer_phone into original_phone from public.orders o where o.id=submission.order_id
        and public.canonical_syrian_mobile(o.customer_phone,true,true)=public.canonical_syrian_mobile(customer->>'phone',true,true);
      if original_phone is null or submission.fingerprint is distinct from
        sha256(convert_to(jsonb_set(expected,'{customer,phone}',to_jsonb(original_phone))::text,'UTF8'))
      then raise exception 'بيانات الإرسال مختلفة'; end if;
    end if;
  end if;
  return submission.order_id;
end $$;

revoke all on function public.seller_submission_result(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.seller_submission_result(jsonb,boolean) to authenticated;
notify pgrst, 'reload schema';
