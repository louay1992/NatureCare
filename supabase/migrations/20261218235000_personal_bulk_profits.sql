-- One read of the seller's current catalogue, then compare-and-set the personal
-- preferences. Never accept a team, membership or user identifier from the UI.
create function public.marketer_save_profits_bulk(p_rows jsonb, p_replace boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member uuid := naturecare_private.member_id();
  me uuid;
  total integer;
  changed integer;
  added integer;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'راجعي قائمة الأرباح'; end if;
  total := jsonb_array_length(p_rows);
  if total not between 1 and 2000 or
     (select count(distinct id) from jsonb_to_recordset(p_rows) as r(id uuid)) <> total then
    raise exception 'راجعي عدد المنتجات أو تكرارها';
  end if;
  if (with catalogue as materialized (
      select (sku->>'id')::uuid as id, (sku->>'price')::numeric as price, (sku->>'max_profit')::numeric as cap
      from jsonb_array_elements(naturecare_private.seller_catalog()->'products') card
      cross join lateral jsonb_array_elements(coalesce(card->'options', jsonb_build_array(card))) sku
      where nullif(sku->'offer','null'::jsonb) is null and nullif(card->'offer','null'::jsonb) is null
        and coalesce(sku->>'available','true') not in ('false','0')
    )
    select count(*) from jsonb_to_recordset(p_rows) as r(id uuid, price numeric, cap numeric, amount numeric, previous numeric)
    join catalogue c on c.id=r.id and c.price=r.price and c.cap=r.cap
    where c.price > 0 and r.amount between 0 and c.cap and round(r.amount,2)=r.amount
      and r.amount::text not in ('NaN','Infinity','-Infinity')
      and (r.previous is null or p_replace is true)
  ) <> total then
    raise exception 'راجعي الأسعار وسقوف الربح وحماية المحفوظ ثم أعيدي المعاينة';
  end if;

  -- An existing preference must still have the reviewed amount (including zero).
  -- Inserts never overwrite a concurrent single-product save. Any mismatch rolls
  -- back the entire selection, including updates already matched.
  if me is not null then
    update naturecare_private.supervisor_saved_profits s set amount=r.amount
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric)
    where s.user_id=me and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.supervisor_saved_profits(user_id,product_id,amount)
    select me,id,amount from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric)
    where previous is null order by id on conflict (user_id,product_id) do nothing;
  else
    update naturecare_private.marketer_saved_profits s set amount=r.amount
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric)
    where s.membership_id=member and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount)
    select member,id,amount from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric)
    where previous is null order by id on conflict (membership_id,product_id) do nothing;
  end if;
  get diagnostics added = row_count;
  if added + changed <> total then raise exception 'تغيّر الربح المحفوظ، أعيدي المعاينة'; end if;
  return public.marketer_profit_preferences();
end $$;
revoke all on function public.marketer_save_profits_bulk(jsonb,boolean) from public, anon;
grant execute on function public.marketer_save_profits_bulk(jsonb,boolean) to authenticated;
