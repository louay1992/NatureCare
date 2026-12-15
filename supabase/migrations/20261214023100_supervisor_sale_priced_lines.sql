-- «مشرفة NatureCare» after 20261214010000_availability_commitments: her own sale passes the same final availability
-- check as every other submitter. That release moved the check of the marketer, wallet and administration submitters
-- onto the priced lines (check_priced_lines) after their lock and quote; her sale still checked the cart before its
-- quote, so the free unit of a bundle offer or a box sold with its sachets could be promised without stock. The body is
-- that of 20261214001200 with the cart check replaced by the final check; the claims it returns are recorded as before.
-- Her review (supervisor_quote_sale, from 20261214001700) reads availability on the same priced lines (NC355-108): a gift
-- or the free units of an offer show on their own line marked extra, which no consent to wait covers, so the review says
-- what cannot be sent before she slides instead of the submit refusing it afterwards. Sachets that need the boxes the same
-- lines take (NC355-112) are named on their line with their box and the sachets left to open, by the expression the final
-- check refuses them with; that check stays for stock that changes after her review.

create or replace function public.supervisor_quote_sale(p_province uuid, p_area uuid, p_items jsonb, p_options jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_context(); q jsonb; s public.commerce_settings; lines jsonb := '[]'::jsonb;
  province uuid := p_province; it record; free bigint;
begin
  q := naturecare_private.quote_order_v2(null, p_province, p_area, p_items, coalesce(p_options, '{}'::jsonb));
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  select * into s from public.commerce_settings where id;
  -- Each product of the priced lines, as the final check reads them: extra when the quote sends more than she chose.
  for it in select f.product_id, f.qty, f.qty > coalesce(i.qty, 0) extra
    from (select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(q -> 'items') x(product_id uuid, qty numeric)
      where x.product_id is not null group by x.product_id) f
    left join (select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
      where x.product_id is not null group by x.product_id) i using (product_id)
    order by f.product_id loop
    lines := lines || jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)) || jsonb_build_object('extra', it.extra));
  end loop;
  -- A box and its sachets on the same lines share one stock, as check_priced_lines counts it.
  if coalesce(s.availability_gate, true) then
    for it in select x.product_id, x.qty, p.pack_of box, p.pack_size, b.qty boxes
      from jsonb_to_recordset(lines) x(product_id uuid, qty int) join public.products p on p.id = x.product_id
      join jsonb_to_recordset(lines) b(product_id uuid, qty int) on b.product_id = p.pack_of loop
      free := naturecare_private.warehouse_net(naturecare_private.area_warehouse(p_area), it.product_id) - it.boxes * it.pack_size;
      if free < it.qty then
        select jsonb_agg(case when l ->> 'product_id' = it.product_id::text
            then l || jsonb_build_object('shared_with', it.box, 'shared_free', greatest(free, 0)) else l end order by n)
          into lines from jsonb_array_elements(lines) with ordinality e(l, n);
      end if;
    end loop;
  end if;
  return naturecare_private.present_quote(q)
    || jsonb_build_object('team_id', t.id, 'team', t.name, 'revision', naturecare_private.supervisor_sale_revision(q, t.id),
      'availability', lines, 'availability_gate', coalesce(s.availability_gate, true),
      'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours);
end $$;

create or replace function public.supervisor_submit_sale(p_request uuid, p_revision text, p_province uuid, p_area uuid,
  p_customer jsonb, p_items jsonb, p_options jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_context(); v_actor uuid := t.supervisor_auth_id; q jsonb;
  previous public.order_submissions; oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea; choice jsonb; extra text := '';
  claims jsonb; shipping boolean := exists (select 1 from public.delivery_areas a where a.id = p_area and a.fulfillment_mode = 'shipping');
begin
  if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
  p_customer := naturecare_private.mobile_customer_identity(p_customer);
  payload := sha256(convert_to(jsonb_build_object('kind', 'supervisor_sale_v1', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('marketer-submit:' || v_actor::text || ':' || p_request::text, 0));
  select s.* into previous from public.order_submissions s where s.actor_id = v_actor and s.request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
    if previous.order_id is null then raise exception 'لم يعد الطلب السابق متاحًا بعد الاستعادة؛ راجع الإدارة'; end if;
    return previous.order_id;
  end if;
  insert into public.order_submissions(actor_id, request_id, fingerprint) values (v_actor, p_request, payload);
  p_customer := jsonb_set(p_customer, '{phone}', to_jsonb(naturecare_private.require_syrian_mobile(p_customer ->> 'phone')));
  if coalesce(length(btrim(p_customer ->> 'name')), 0) not between 1 and 120
  or coalesce(length(btrim(p_customer ->> 'phone')), 0) not between 7 and 24
  or (not shipping and coalesce(length(btrim(p_customer ->> 'address')), 0) not between 3 and 1000)
  or coalesce(length(btrim(p_customer ->> 'address')), 0) > 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
  choice := naturecare_private.checkout_choice(p_options);
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  -- NC355-39: her team is read again once the submit locks are held, and her teams are held until this commits. A
  -- submission that waited while her primary team was reassigned quotes on the new team, so the old revision fails.
  perform 1 from public.sales_teams where supervisor_auth_id = v_actor for share;
  t := naturecare_private.supervisor_sale_context();
  perform naturecare_private.reward_lock(p_items); q := naturecare_private.quote_order_v2(null, p_province, p_area, p_items, p_options);
  if p_revision is distinct from naturecare_private.supervisor_sale_revision(q, t.id) then
    raise exception 'تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد'; end if;
  -- The final availability check of every submitter (20261214010000): on the priced lines, so the free units of an
  -- offer and a box with its sachets are checked too, after her lock and quote and before anything is written.
  claims := naturecare_private.check_priced_lines(p_province, p_area, p_items, q -> 'items', 'sale');
  select c.id into cap from public.delivery_areas a join public.captains c on c.id = a.captain_id and c.active
    join public.warehouses w on w.id = c.warehouse_id where a.id = p_area for share of a, c;
  reason := case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
  insert into public.orders(customer_name, customer_phone, customer_address, note, marketer_id, governorate, captain_id, status, delivery_fee,
    order_source, membership_id, province_id, area_id, assignment_reason, delivery_mode, door_fee, door_address, payment_method, payment_status)
  select btrim(p_customer ->> 'name'), btrim(p_customer ->> 'phone'), coalesce(btrim(p_customer ->> 'address'), ''), nullif(p_customer ->> 'note', ''),
    null, p.name, cap, case when cap is null then 'new' else 'assigned' end, (q ->> 'delivery_fee')::numeric,
    'marketer_app', null, p_province, p_area, reason, q ->> 'delivery_mode', (q ->> 'door_fee')::numeric, nullif(choice -> 'door_address', 'null'::jsonb),
    q ->> 'payment_method', q ->> 'payment_status'
  from public.delivery_provinces p where p.id = p_province returning id into oid;
  for it in select value from jsonb_array_elements(q -> 'items') loop
    insert into public.order_items(order_id, product_id, qty, unit_price, list_price)
      values (oid, (it ->> 'product_id')::uuid, (it ->> 'qty')::int, (it ->> 'unit_price')::numeric, (it ->> 'unit_price')::numeric) returning id into line;
    perform naturecare_private.fix_line(line, null, it);
  end loop;
  update public.orders set items_total = (q ->> 'items_total')::numeric, list_total = (q ->> 'items_total')::numeric, total = (q ->> 'total')::numeric,
    discount = coalesce((q ->> 'discount')::numeric, 0), delivery_discount = coalesce((q ->> 'delivery_discount')::numeric, 0),
    offer = case when jsonb_typeof(q -> 'offer') = 'object' then q -> 'offer' end where id = oid;
  if q ->> 'delivery_mode' = 'door' then extra := extra || '؛ توصيل لباب المنزل (+' || (q ->> 'door_fee') || ')'; end if;
  if q ->> 'payment_method' <> 'cash' then extra := extra || '؛ الدفع: ' || naturecare_private.payment_label(q ->> 'payment_method'); end if;
  insert into public.order_events(order_id, status, note) values (oid, case when cap is null then 'new' else 'assigned' end,
    coalesce(reason, 'اعتماد تلقائي وإسناد حسب المنطقة') || '؛ بيع المشرفة' || extra);
  update public.order_submissions set order_id = oid where actor_id = v_actor and request_id = p_request;
  perform naturecare_private.reward_commit(oid, q);
  perform naturecare_private.record_supply_claims(oid, p_province, p_area, claims);
  return oid;
end $$;
