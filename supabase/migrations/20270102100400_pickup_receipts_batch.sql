-- Read-only recovery after a lost response. Match captain_pickup_receipt(uuid),
-- including person_name's fallback, without reading one receipt per request.
begin;
create function public.captain_pickup_receipts(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.my_captain_id();
begin
  if cardinality(p_ids) > 100 then
    raise sqlstate 'PT400' using message = 'اختر حتى 100 إيصال';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'revision', w.revision, 'request_no', w.request_no,
      'name', coalesce(w.recipient_name, a.name, nullif(u.raw_user_meta_data ->> 'name',''), u.email, 'مستخدم'),
      'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee,
      'custody_before', w.custody_before, 'custody_after', w.custody_after,
      'delivered_at', w.decided_at
    ) order by w.id), '[]'::jsonb)
    from naturecare_private.withdrawals w
    left join naturecare_private.staff_accounts a on a.user_id = w.user_id and w.recipient_name is null
    left join auth.users u on u.id = w.user_id and w.recipient_name is null and a.name is null
    where w.id = any(p_ids) and w.status = 'paid' and w.delivered_by_captain = actor
  );
end $$;
revoke all on function public.captain_pickup_receipts(uuid[]) from public, anon, authenticated;
grant execute on function public.captain_pickup_receipts(uuid[]) to authenticated;
commit;
