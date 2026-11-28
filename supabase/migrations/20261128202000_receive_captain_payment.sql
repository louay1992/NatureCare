create function public.receive_captain_payment(p_id uuid, p_captain uuid, p_amount numeric, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  receipt public.captain_payments;
  outstanding numeric;
  memo text := nullif(btrim(p_note), '');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_id is null or p_amount is null or not (p_amount between 0.01 and 9999999999.99)
      or p_amount <> round(p_amount, 2) then raise exception 'مبلغ الدفعة غير صالح'; end if;

  -- Serialize receipts for this captain before reading the outstanding balance.
  perform 1 from public.captains where id=p_captain for update;
  if not found then raise exception 'حساب الكابتن غير موجود'; end if;
  select * into receipt from public.captain_payments where id=p_id;
  if found then
    if receipt.captain_id = p_captain and receipt.amount = p_amount and receipt.note is not distinct from memo then
      return receipt.id;
    end if;
    raise exception 'سُجّلت دفعة أخرى بهذا المرجع. راجع الكشف.';
  end if;
  select balance into strict outstanding from public.captain_balances where captain_id=p_captain;
  if p_amount > outstanding then raise exception 'الدفعة تتجاوز المبلغ المطلوب حالياً. حدّث الكشف.'; end if;
  insert into public.captain_payments(id,captain_id,amount,note) values (p_id,p_captain,p_amount,memo);
  return p_id;
end $$;
revoke all on function public.receive_captain_payment(uuid,uuid,numeric,text) from public, anon;
grant execute on function public.receive_captain_payment(uuid,uuid,numeric,text) to authenticated;
notify pgrst, 'reload schema';
