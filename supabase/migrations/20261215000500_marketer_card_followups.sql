-- One lookup for a group of mounted cards. Only the fields used for the shared postponement are exposed.
-- An absent key means the order is inaccessible. A present null means no public postponement.
create function public.marketer_card_followups(p_orders uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
  own_seller uuid := case when member is null then naturecare_private.supervisor_storefront_user() end;
begin
  if member is null and own_seller is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if cardinality(p_orders)>40 then raise exception 'عدد طلبات غير صالح'; end if;
  return coalesce((select jsonb_object_agg(o.id::text,case when f.order_id is not null then
    jsonb_build_object('postponed',true,'deliver_from',f.deliver_from,'deliver_to',f.deliver_to,
      'confirmed',f.confirmed,'shared_note',f.shared_note,'call_at',c.due_at) end)
    from public.orders o
    left join naturecare_private.order_followups f on f.order_id=o.id and f.kind='postpone' and f.status='open'
    left join naturecare_private.order_followups c on c.order_id=o.id and c.kind='call' and c.status='open'
    where (o.membership_id=member or (o.seller_auth_id=own_seller and naturecare_private.supervisor_owns_sale(o,own_seller))) and o.id=any(p_orders)),'{}'::jsonb);
end $$;
revoke all on function public.marketer_card_followups(uuid[]) from public,anon;
grant execute on function public.marketer_card_followups(uuid[]) to authenticated;
