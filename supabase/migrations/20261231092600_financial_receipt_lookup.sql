-- Both lookups must see a fresh statement snapshot after the writer's transaction.
-- VOLATILE is intentional. These functions never issue a debit, transfer, or pickup.
create or replace function public.invest_transfer_receipt(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.invest_actor(false); t naturecare_private.invest_transfers;
begin
  perform pg_advisory_xact_lock(61372,hashtext(a.user_id::text));
  select * into t from naturecare_private.invest_transfers where id = p_id and user_id = a.user_id;
  if not found then raise exception 'التحويل غير موجود'; end if;
  return naturecare_private.invest_transfer_json(t);
end $$;

-- The stored submission records the original amount even after subsequent edits.
-- Verify its contents before returning the owner's current account statement.
create function public.pickup_submission_result(p_packet jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  req uuid := (p_packet->>'id')::uuid;
  edit uuid := (p_packet#>>'{edit,operation}')::uuid;
  amount numeric := (p_packet->>'amount')::numeric;
  area uuid := (p_packet->>'area')::uuid;
  fee numeric := (p_packet->>'fee')::numeric;
  n text := nullif(btrim(p_packet#>>'{recipient,name}'),'');
  phone text := nullif(btrim(p_packet#>>'{recipient,phone}'),'');
  memo text := nullif(btrim(p_packet#>>'{recipient,note}'),'');
  recipient bytea;
  submitted naturecare_private.pickup_submissions;
  op naturecare_private.pickup_operations;
  w naturecare_private.withdrawals;
begin
  if actor is null or req is null or amount is null or not coalesce(public.subscription_is_current() and public.owner_runtime_available(),false)
    or (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null)
    then raise exception 'يتطلب حساب المسوّقة المفعّل'; end if;
  if p_packet ? 'edit' then
    if edit is null then raise exception 'محاولة غير صالحة'; end if;
    perform pg_advisory_xact_lock(61374,hashtext(edit::text));
    select * into op from naturecare_private.pickup_operations where id=edit;
    if not found then return null; end if;
    if row(op.actor,op.withdrawal_id,op.kind) is distinct from row(actor,req,'edit'::text)
      or not exists (select 1 from naturecare_private.withdrawals own where own.id=req and own.user_id=actor)
      then raise exception 'الطلب غير موجود'; end if;
    -- Before fingerprints the operation identifies the edit but cannot prove its contents.
    if op.request_fingerprint is null then
      return naturecare_private.statement_json(actor) || jsonb_build_object('pickup_legacy_review',
        jsonb_build_object('id',req,'kind','edit','operation',edit));
    end if;
    if op.request_fingerprint is distinct from sha256(convert_to(jsonb_build_array(
       (p_packet#>>'{edit,revision}')::int,trim_scale(amount),area,trim_scale(fee),n,phone,memo)::text,'UTF8'))
      then raise exception 'تختلف بيانات المحاولة عن التعديل المحفوظ'; end if;
  else
    perform pg_advisory_xact_lock(61373,hashtext(req::text));
    select * into w from naturecare_private.withdrawals where id=req;
    if not found then return null; end if;
    if w.user_id is distinct from actor then raise exception 'الطلب غير موجود'; end if;
    if p_packet ? 'recipient' then recipient:=sha256(convert_to(jsonb_build_array(n,phone,memo)::text,'UTF8')); end if;
    select * into submitted from naturecare_private.pickup_submissions where id=req;
    if found then
      if row(submitted.amount,submitted.area_id,submitted.recipient_key) is distinct from row(amount,area,recipient)
        or ((area is not null or recipient is not null) and fee is distinct from submitted.fee)
        then raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ'; end if;
    elsif w.delivery_snapshot_changed then
      -- An edit replaced the original values before submissions were recorded.
      return naturecare_private.statement_json(actor) || jsonb_build_object('pickup_legacy_review',
        jsonb_build_object('id',req,'kind','create'));
    elsif row(w.amount,w.area_id,w.recipient_name,w.recipient_phone,w.recipient_note)
        is distinct from row(amount,area,n,phone,memo) or (area is not null and fee is distinct from w.fee)
      then raise exception 'تختلف بيانات المحاولة عن الطلب المحفوظ'; end if;
  end if;
  return naturecare_private.statement_json(actor);
end $$;
revoke all on function public.pickup_submission_result(jsonb) from public,anon;
grant execute on function public.pickup_submission_result(jsonb) to authenticated;
