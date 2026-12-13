-- A lost response is resolved by reading the exact posted receipt, independently
-- of list filters and the recent-history limit. Never expose a different captain's row.
create function public.captain_pickup_receipt(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', w.id, 'revision', w.revision, 'request_no', w.request_no,
    'name', coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)),
    'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee,
    'custody_before', w.custody_before, 'custody_after', w.custody_after,
    'delivered_at', w.decided_at)
  from naturecare_private.withdrawals w
  where w.id = p_id and w.status = 'paid' and w.delivered_by_captain = public.my_captain_id()
$$;
revoke all on function public.captain_pickup_receipt(uuid) from public, anon, authenticated;
grant execute on function public.captain_pickup_receipt(uuid) to authenticated;

-- The status transition increments revision exactly once (nc_pickup_revision).
-- A replay is valid only for the snapshot that was actually settled.
create or replace function public.captain_confirm_pickup(p_id uuid, p_expected_net numeric, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.my_captain_id(); w naturecare_private.withdrawals;
begin
  if actor is null then raise exception 'غير مسموح'; end if;
  perform 1 from public.captains where id = actor for update;
  select * into w from naturecare_private.withdrawals where id = p_id for update;
  if w.id is null or (w.captain_id is distinct from actor and w.delivered_by_captain is distinct from actor) then
    raise exception 'طلب القبض ليس معك';
  end if;
  if w.status = 'paid' and w.delivered_by_captain = actor then
    if w.revision - 1 is distinct from p_revision or w.amount - w.fee is distinct from p_expected_net then
      raise exception 'تغيّرت بيانات طلب القبض. راجع الإيصال ولا تدفع مجدداً';
    end if;
    return public.captain_pickup_receipt(p_id);
  end if;
  if w.revision is distinct from p_revision then
    raise exception 'تغيّرت بيانات طلب القبض؛ حدّث القائمة وراجع المستلم والمبلغ قبل التسليم';
  end if;
  return naturecare_private.deliver_pickup(p_id, p_expected_net)
    || jsonb_build_object('id', p_id, 'revision', w.revision + 1);
end $$;
