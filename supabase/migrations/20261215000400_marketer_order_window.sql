-- Reuse the canonical, permission-checked order projection and its (created_at,id) cursor.
-- At most three 100-row pages. Stop earlier for large payloads; a full last page needs no empty round trip.
create function public.marketer_order_window(p_before timestamptz default null,p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  member uuid := naturecare_private.member_id();
  own_seller uuid := case when member is null then naturecare_private.supervisor_storefront_user() end;
  rows_out jsonb := '[]'::jsonb;
  page jsonb;
  has_more boolean := false;
begin
  if member is null and own_seller is null then raise exception 'يتطلب عضوية فعالة'; end if;
  for n in 1..3 loop
    page := public.marketer_order_history(p_before,p_id);
    rows_out := rows_out || page;
    has_more := false;
    exit when jsonb_array_length(page)<100;
    p_before := (page->-1->>'created_at')::timestamptz;
    p_id := (page->-1->>'id')::uuid;
    has_more := exists(select 1 from public.orders o where (o.membership_id=member or (o.seller_auth_id=own_seller and naturecare_private.supervisor_owns_sale(o,own_seller)))
      and (o.created_at,o.id)<(p_before,p_id));
    exit when not has_more or pg_column_size(rows_out)>=524288;
  end loop;
  return jsonb_build_object('rows',rows_out,'has_more',has_more);
end $$;
revoke all on function public.marketer_order_window(timestamptz,uuid) from public,anon;
grant execute on function public.marketer_order_window(timestamptz,uuid) to authenticated;
