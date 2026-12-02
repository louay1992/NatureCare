-- Shipping orders, part 7: the company's collection fee. A company does not charge a percentage: it charges a fixed fee by
-- amount band ("from 0 to 100,000 SYP: 1,500; from 100,001 to 250,000: 3,500; …"). The shipping officer keeps the bands of
-- each company he ships with in his settings, with an exception for any of his areas the company charges differently; the
-- console reads and edits the same bands. An order keeps a copy of the bands that applied when it was placed (or, if there
-- were none yet, when it was handed to the company), so a later change applies to new orders only. The company settlement
-- fills each order's fee from that copy.
begin;

create table naturecare_private.shipping_fee_schedules (
  id uuid primary key default gen_random_uuid(),
  captain_id uuid not null references public.captains(id),
  company_id uuid not null references public.shipping_companies(id),
  area_id uuid references public.delivery_areas(id),
  tiers jsonb not null check (jsonb_typeof(tiers) = 'array' and jsonb_array_length(tiers) between 1 and 20),
  updated_at timestamptz not null default now(),
  updated_by_admin boolean not null default false
);
create unique index shipping_fee_schedules_company on naturecare_private.shipping_fee_schedules (captain_id, company_id) where area_id is null;
create unique index shipping_fee_schedules_area on naturecare_private.shipping_fee_schedules (captain_id, company_id, area_id) where area_id is not null;
alter table naturecare_private.shipping_fee_schedules enable row level security;
revoke all on naturecare_private.shipping_fee_schedules from public, anon, authenticated;

-- The copy of the bands an order is charged by: {source: company|area, tiers, at}.
alter table public.orders add column carrier_fee_rule jsonb;

-- Checks a band list and returns it clean: the first band starts at 0, each next one starts right after the previous end,
-- only the last may stay open ("and above"); whole pounds for the bounds, a fee of at most two decimals.
create function naturecare_private.shipping_fee_tiers(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare t record; n integer; f numeric; e numeric; fee numeric; prev numeric; result jsonb := '[]'::jsonb;
  num constant text := '^[0-9]{1,12}(\.[0-9]{1,2})?$';
begin
  if p is null or jsonb_typeof(p) <> 'array' then raise exception 'شرائح الرسوم غير صالحة'; end if;
  n := jsonb_array_length(p);
  if n > 20 then raise exception 'عشرين شريحة على الأكثر لكل شركة أو منطقة'; end if;
  for t in select value v, ordinality i from jsonb_array_elements(p) with ordinality order by ordinality loop
    if jsonb_typeof(t.v) <> 'object' then raise exception 'شرائح الرسوم غير صالحة'; end if;
    f := case when t.v->>'from' ~ '^[0-9]{1,12}$' then (t.v->>'from')::numeric end;
    e := case when t.v->>'to' ~ '^[0-9]{1,12}$' then (t.v->>'to')::numeric end;
    fee := case when t.v->>'fee' ~ num then (t.v->>'fee')::numeric end;
    if f is null then raise exception 'بداية الشريحة % يجب أن تكون مبلغاً صحيحاً', t.i; end if;
    if t.i = 1 and f <> 0 then raise exception 'الشريحة الأولى تبدأ من 0 ل.س'; end if;
    if t.i > 1 and f <> prev + 1 then raise exception 'الشريحة % تبدأ مباشرة بعد نهاية السابقة (من %)', t.i, prev + 1; end if;
    if t.v->>'to' is not null and e is null then raise exception 'نهاية الشريحة % يجب أن تكون مبلغاً صحيحاً', t.i; end if;
    if e is null and t.i < n then raise exception 'الشريحة الأخيرة فقط تبقى بلا نهاية'; end if;
    if e is not null and e < f then raise exception 'نهاية الشريحة % يجب ألا تقل عن بدايتها', t.i; end if;
    if fee is null then raise exception 'رسوم الشريحة % غير صالحة', t.i; end if;
    result := result || jsonb_build_array(jsonb_build_object('from', f, 'to', e, 'fee', fee));
    prev := e;
  end loop;
  return result;
end $$;

-- The fee of an amount by a band list; null when no band covers it.
create function naturecare_private.shipping_fee_for(p_tiers jsonb, p_amount numeric) returns numeric
language sql immutable set search_path = '' as $$
  select (t->>'fee')::numeric from jsonb_array_elements(coalesce(p_tiers, '[]'::jsonb)) t
  where p_amount >= (t->>'from')::numeric and (t->>'to' is null or p_amount < (t->>'to')::numeric + 1) limit 1
$$;

-- The bands that apply to an officer's order of a company in an area: the area's exception, else the company's bands.
create function naturecare_private.shipping_fee_rule(p_captain uuid, p_company uuid, p_area uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('source', case when s.area_id is null then 'company' else 'area' end, 'tiers', s.tiers, 'at', now())
  from naturecare_private.shipping_fee_schedules s
  where s.captain_id = p_captain and s.company_id = p_company and (s.area_id is null or s.area_id = p_area)
  order by s.area_id is null limit 1
$$;

-- The fee the company should deduct for an order: by the order's own copy, or by the current bands if it has none.
create function naturecare_private.shipping_expected_fee(p_order uuid) returns numeric
language plpgsql stable set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or o.fulfillment_type <> 'shipping' then return null; end if;
  return naturecare_private.shipping_fee_for(
    coalesce(o.carrier_fee_rule, naturecare_private.shipping_fee_rule(o.captain_id, o.shipping_company_id, o.area_id))->'tiers',
    coalesce(o.cod_amount, o.items_total + o.delivery_fee));
end $$;

create or replace function naturecare_private.trg_order_fulfillment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.delivery_areas;
begin
  if new.area_id is null then return new; end if;
  select * into a from public.delivery_areas where id = new.area_id;
  if a.id is not null and a.fulfillment_mode = 'shipping' then
    new.fulfillment_type := 'shipping';
    new.shipping_company_id := a.shipping_company_id;
    new.shipping_stage := 'awaiting_confirmation';
    new.officer_fee := a.officer_fee;
    new.carrier_fee_rule := naturecare_private.shipping_fee_rule(a.captain_id, a.shipping_company_id, a.id);
  end if;
  return new;
end $$;

-- An order placed before any band was saved takes the bands in force when it is handed to the company.
create function naturecare_private.trg_shipping_fee_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fulfillment_type = 'shipping' and new.carrier_fee_rule is null and new.shipping_stage = 'handed_to_carrier'
    and old.shipping_stage is distinct from 'handed_to_carrier' then
    new.carrier_fee_rule := naturecare_private.shipping_fee_rule(new.captain_id, new.shipping_company_id, new.area_id);
  end if;
  return new;
end $$;
create trigger nc_shipping_fee_rule before update of shipping_stage on public.orders
  for each row execute function naturecare_private.trg_shipping_fee_rule();

-- An officer's companies, each with its bands, its areas and the area exceptions.
create function naturecare_private.shipping_fee_view(p_captain uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('captain_id', p_captain, 'captain_name', cp.name, 'company_id', c.id, 'company', c.name,
      'tiers', coalesce(d.tiers, '[]'::jsonb), 'updated_at', d.updated_at, 'updated_by_admin', coalesce(d.updated_by_admin, false),
      'areas', (select jsonb_agg(jsonb_build_object('area_id', a.id, 'name', a.name, 'province', pr.name) order by pr.name, a.name)
        from public.delivery_areas a join public.delivery_provinces pr on pr.id = a.province_id
        where a.captain_id = p_captain and a.shipping_company_id = c.id and a.fulfillment_mode = 'shipping'),
      'exceptions', coalesce((select jsonb_agg(jsonb_build_object('area_id', s.area_id, 'name', a.name, 'province', pr.name, 'tiers', s.tiers,
          'updated_at', s.updated_at, 'updated_by_admin', s.updated_by_admin) order by pr.name, a.name)
        from naturecare_private.shipping_fee_schedules s join public.delivery_areas a on a.id = s.area_id
        join public.delivery_provinces pr on pr.id = a.province_id
        where s.captain_id = p_captain and s.company_id = c.id and a.captain_id = p_captain and a.shipping_company_id = c.id
          and a.fulfillment_mode = 'shipping'), '[]'::jsonb)) order by c.name), '[]'::jsonb)
  from (select distinct a.shipping_company_id company_id from public.delivery_areas a
        where a.captain_id = p_captain and a.fulfillment_mode = 'shipping' and a.shipping_company_id is not null) x
  join public.shipping_companies c on c.id = x.company_id
  join public.captains cp on cp.id = p_captain
  left join naturecare_private.shipping_fee_schedules d on d.captain_id = p_captain and d.company_id = c.id and d.area_id is null
$$;

-- Saves (or, with an empty list, removes) an officer's bands for a company, or for one of his areas of that company.
create function naturecare_private.shipping_fee_save(p_captain uuid, p_company uuid, p_area uuid, p_tiers jsonb, p_admin boolean) returns void
language plpgsql set search_path = '' as $$
declare t jsonb := naturecare_private.shipping_fee_tiers(coalesce(p_tiers, '[]'::jsonb));
begin
  if p_captain is null or p_company is null or not exists(select 1 from public.delivery_areas a where a.captain_id = p_captain
      and a.shipping_company_id = p_company and a.fulfillment_mode = 'shipping' and (p_area is null or a.id = p_area)) then
    raise exception 'هذه الشركة أو المنطقة ليست من مناطق شحن هذا الكابتن'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shipping-fees:' || p_captain::text || ':' || p_company::text, 0));
  if jsonb_array_length(t) = 0 then
    delete from naturecare_private.shipping_fee_schedules s
    where s.captain_id = p_captain and s.company_id = p_company and s.area_id is not distinct from p_area;
    return;
  end if;
  update naturecare_private.shipping_fee_schedules s set tiers = t, updated_at = now(), updated_by_admin = p_admin
  where s.captain_id = p_captain and s.company_id = p_company and s.area_id is not distinct from p_area;
  if not found then
    insert into naturecare_private.shipping_fee_schedules(captain_id, company_id, area_id, tiers, updated_by_admin)
    values (p_captain, p_company, p_area, t, p_admin);
  end if;
end $$;

create function public.captain_shipping_fees() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return naturecare_private.shipping_fee_view(me);
end $$;

create function public.captain_save_shipping_fees(p_company uuid, p_area uuid, p_tiers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  perform naturecare_private.shipping_fee_save(me, p_company, p_area, p_tiers, false);
  return naturecare_private.shipping_fee_view(me);
end $$;

create function public.admin_shipping_fees() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(e order by e->>'captain_name', e->>'company')
    from (select distinct a.captain_id from public.delivery_areas a where a.fulfillment_mode = 'shipping' and a.captain_id is not null) x,
    jsonb_array_elements(naturecare_private.shipping_fee_view(x.captain_id)) e), '[]'::jsonb);
end $$;

create function public.admin_save_shipping_fees(p_captain uuid, p_company uuid, p_area uuid, p_tiers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform naturecare_private.shipping_fee_save(p_captain, p_company, p_area, p_tiers, true);
  return public.admin_shipping_fees();
end $$;

-- The settlement fills an empty fee from the order's bands; the old percentage applies only to a company that has one and an
-- order with no band at all. Nothing to go by: the fee must be typed.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_record_carrier_settlement(uuid,uuid,date,numeric,jsonb,text)'::regprocedure);
  n := replace(d, 'fee := coalesce(it.f, round(o.cod_amount * c.cod_fee_percent / 100 + c.cod_fee_flat, 2));',
    'fee := coalesce(it.f, naturecare_private.shipping_expected_fee(o.id),
      case when c.cod_fee_percent > 0 or c.cod_fee_flat > 0 then round(o.cod_amount * c.cod_fee_percent / 100 + c.cod_fee_flat, 2) end);
    if fee is null then raise exception ''اكتب رسوم تحصيل الطلب %: لا توجد شريحة رسوم تغطي مبلغه'', o.order_no; end if;');
  if n = d then raise exception 'admin_record_carrier_settlement shape changed'; end if;
  execute n;
  d := pg_get_functiondef('public.admin_shipping_orders(jsonb)'::regprocedure);
  n := replace(d, 'naturecare_private.shipping_due(o.id) due,', 'naturecare_private.shipping_due(o.id) due, naturecare_private.shipping_expected_fee(o.id) expected_fee,');
  if n = d then raise exception 'admin_shipping_orders shape changed'; end if;
  execute n;
end $$;

revoke all on function naturecare_private.shipping_fee_tiers(jsonb), naturecare_private.shipping_fee_for(jsonb, numeric),
  naturecare_private.shipping_fee_rule(uuid, uuid, uuid), naturecare_private.shipping_expected_fee(uuid),
  naturecare_private.trg_shipping_fee_rule(), naturecare_private.shipping_fee_view(uuid),
  naturecare_private.shipping_fee_save(uuid, uuid, uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.captain_shipping_fees(), public.captain_save_shipping_fees(uuid, uuid, jsonb),
  public.admin_shipping_fees(), public.admin_save_shipping_fees(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.captain_shipping_fees(), public.captain_save_shipping_fees(uuid, uuid, jsonb),
  public.admin_shipping_fees(), public.admin_save_shipping_fees(uuid, uuid, uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
