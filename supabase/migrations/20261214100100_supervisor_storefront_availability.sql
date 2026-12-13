-- Shared availability and alert controls, with separate identities. A watch or inquiry
-- belongs to exactly one marketer membership OR one supervisor account, never the team.
-- The same stock events, last-piece checks and administrator replies serve both apps.
begin;
set local lock_timeout = '5s';

-- A product alert opens the same destination that the seller was following.
alter table naturecare_private.leader_notices add column province_id uuid;

alter table public.availability_watches
  alter column member_id drop not null,
  add column supervisor_auth_id uuid references auth.users(id) on delete cascade,
  add constraint availability_watch_seller check (num_nonnulls(member_id, supervisor_auth_id) = 1);
alter table public.availability_inquiries
  alter column member_id drop not null,
  add column supervisor_auth_id uuid references auth.users(id) on delete cascade,
  add constraint availability_inquiry_seller check (num_nonnulls(member_id, supervisor_auth_id) = 1);
create unique index availability_watches_supervisor_open
  on public.availability_watches(supervisor_auth_id, product_id, province_id)
  where supervisor_auth_id is not null and notified_at is null and cancelled_at is null;
create unique index availability_inquiries_supervisor_open
  on public.availability_inquiries(supervisor_auth_id, product_id, province_id)
  where supervisor_auth_id is not null and status = 'open';
create index availability_watches_supervisor_history
  on public.availability_watches(supervisor_auth_id, created_at desc)
  where supervisor_auth_id is not null and cancelled_at is null;
create index availability_inquiries_supervisor_history
  on public.availability_inquiries(supervisor_auth_id, product_id, province_id, created_at desc)
  where supervisor_auth_id is not null;

-- Catalogue, destination and province filters expose the same published data. No
-- membership is invented or accepted in a parameter. The controls still reject both
-- pending supervisors and callers without an active assignment.
create or replace function public.marketer_availability_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  return jsonb_build_object('checked_at', now(),
    'products', coalesce((select jsonb_object_agg(p.id, naturecare_private.availability_label(p.id))
      from public.products p join public.product_categories c on c.id = p.category_id and c.active
      where p.active and p.app_published and p.archived_at is null), '{}'::jsonb),
    'multi_provinces', coalesce((select jsonb_agg(distinct s.province_id) from naturecare_private.served_areas() s
      where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb));
end $$;

create or replace function public.marketer_availability_check(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); s public.commerce_settings; result jsonb := '[]'::jsonb; it record; province uuid := p_province;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active; end if;
  if province is null then raise exception 'اختاري محافظة الزبون'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
  select * into s from public.commerce_settings where id;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    if it.qty is null or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    result := result || jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)));
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', province, 'area_id', p_area,
    'province_name', (select name from public.delivery_provinces where id = province),
    'area_name', (select name from public.delivery_areas where id = p_area),
    'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours, 'items', result);
end $$;

create or replace function public.marketer_province_availability(p_province uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); line jsonb; result jsonb := '{}'::jsonb; p record;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if not exists (select 1 from public.delivery_provinces where id = p_province and active) then raise exception 'اختاري محافظة'; end if;
  for p in select x.id from public.products x join public.product_categories c on c.id = x.category_id and c.active
    where x.active and x.app_published and x.archived_at is null loop
    line := naturecare_private.availability_line(p.id, 1, p_province, null);
    if line ->> 'state' = 'immediate' then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'all'));
    elsif line ->> 'state' = 'needs_area' and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate') then
      result := result || jsonb_build_object(p.id::text, jsonb_build_object('scope', 'areas',
        'areas', (select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'name', x ->> 'name')) from jsonb_array_elements(line -> 'areas') x
          where x ->> 'state' = 'immediate')));
    end if;
  end loop;
  return jsonb_build_object('checked_at', now(), 'province_id', p_province,
    'province_name', (select name from public.delivery_provinces where id = p_province), 'products', result);
end $$;

-- Keep the existing per-membership locks. Prefix the supervisor key so even a
-- colliding UUID cannot give one account control over the other account's watch.
create or replace function public.marketer_watch_availability(p_product uuid, p_province uuid, p_area uuid default null, p_qty integer default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; province uuid := p_province; line jsonb; watch uuid; inquiry uuid;
  q integer := coalesce(p_qty, 1); pname text; prov_name text;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  if q not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
  if p_area is not null then
    select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active;
    if province is null or (p_province is not null and province <> p_province) then raise exception 'المنطقة لا تتبع المحافظة المختارة'; end if;
  end if;
  if not exists (select 1 from public.delivery_provinces where id = province and active) then raise exception 'اختاري محافظة'; end if;
  if not naturecare_private.marketer_visible_product(p_product) then raise exception 'المنتج غير متاح في الكتالوج'; end if;
  perform pg_advisory_xact_lock(hashtextextended('availability-watch:' || coalesce(member::text, 'supervisor:' || me) || ':' || p_product || ':' || province, 0));
  line := naturecare_private.availability_line(p_product, q, province, p_area);
  if line ->> 'state' = 'immediate' then
    return jsonb_build_object('state', 'immediate', 'line', naturecare_private.availability_public(line));
  end if;
  update public.availability_watches set area_id = p_area, qty = q, updated_at = now()
    where (member_id = member or supervisor_auth_id = me) and product_id = p_product and province_id = province and notified_at is null and cancelled_at is null
    returning id into watch;
  if watch is null then
    insert into public.availability_watches(member_id, supervisor_auth_id, product_id, province_id, area_id, qty)
      values (member, me, p_product, province, p_area, q)
      returning id into watch;
  end if;
  if line ->> 'state' in ('unavailable', 'blocked', 'no_coverage') then
    update public.availability_inquiries set area_id = p_area, qty = q, updated_at = now()
      where (member_id = member or supervisor_auth_id = me) and product_id = p_product and province_id = province and status = 'open' returning id into inquiry;
    if inquiry is null then
      insert into public.availability_inquiries(member_id, supervisor_auth_id, product_id, province_id, area_id, qty)
        values (member, me, p_product, province, p_area, q)
        returning id into inquiry;
      select name into pname from public.products where id = p_product;
      select name into prov_name from public.delivery_provinces where id = province;
      perform public.notify('admin', null, 'availability_inquiry', 'info', 'استعلام توفّر',
        pname || ' · ' || prov_name || ' · ' || q || ' قطعة', null);
    end if;
  end if;
  return jsonb_build_object('state', line ->> 'state', 'watch_id', watch, 'inquiry_id', inquiry,
    'line', naturecare_private.availability_public(line));
end $$;

create or replace function public.marketer_unwatch_availability(p_watch uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  update public.availability_watches set cancelled_at = now(), updated_at = now()
    where id = p_watch and (member_id = member or supervisor_auth_id = me) and notified_at is null and cancelled_at is null;
  return found;
end $$;

create or replace function public.marketer_availability_watches() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'product_id', w.product_id, 'product_name', p.name,
      'province_id', w.province_id, 'province_name', v.name, 'area_id', w.area_id, 'area_name', d.name, 'qty', w.qty,
      'created_at', w.created_at, 'notified_at', w.notified_at,
      'inquiry', (select jsonb_build_object('id', i.id, 'status', i.status, 'answer_kind', i.answer_kind, 'answer_text', i.answer_text,
          'answered_at', i.answered_at) from public.availability_inquiries i
        where (i.member_id = w.member_id or i.supervisor_auth_id = w.supervisor_auth_id)
          and i.product_id = w.product_id and i.province_id = w.province_id
        order by i.created_at desc limit 1))
      order by w.created_at desc)
    from public.availability_watches w join public.products p on p.id = w.product_id
    join public.delivery_provinces v on v.id = w.province_id left join public.delivery_areas d on d.id = w.area_id
    where (w.member_id = member or w.supervisor_auth_id = me)
      and w.cancelled_at is null and (w.notified_at is null or w.notified_at > now() - interval '30 days')), '[]'::jsonb);
end $$;

-- Recipients, titles and products are all derived from the triggering row. A
-- supervisor receives her own alert once, through her leader inbox, not a member's.
create function naturecare_private.storefront_product_notice(
  p_member uuid, p_supervisor uuid, p_key text, p_product uuid, p_province uuid, p_title text, p_body text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_member is not null then
    perform naturecare_private.product_notice(p_member, p_product, p_province, p_title, p_body);
  elsif naturecare_private.supervisor_storefront_enabled(p_supervisor) then
    insert into naturecare_private.leader_notices(user_id, kind, title, body, ref_id, dedupe_key, province_id)
    values (p_supervisor, 'product', left(p_title, 160), left(p_body, 600), p_product, p_key, p_province)
    on conflict (dedupe_key) do nothing;
  end if;
end $$;
revoke all on function naturecare_private.storefront_product_notice(uuid, uuid, text, uuid, uuid, text, text)
  from public, anon, authenticated;

create or replace function naturecare_private.refresh_product_availability(p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w record; line jsonb; ok boolean; pname text; where_name text; a public.product_availability; hash text;
begin
  if p_product is null then return; end if;
  select name into pname from public.products where id = p_product;
  for w in select * from public.availability_watches where product_id = p_product and notified_at is null and cancelled_at is null
    order by created_at for update skip locked loop
    line := naturecare_private.availability_line(p_product, w.qty, w.province_id, w.area_id);
    ok := line ->> 'state' = 'immediate' or (line ->> 'state' = 'needs_area'
      and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate'));
    if ok then
      select coalesce(d.name || '، ', '') || v.name into where_name from public.delivery_provinces v
        left join public.delivery_areas d on d.id = w.area_id where v.id = w.province_id;
      perform naturecare_private.storefront_product_notice(w.member_id, w.supervisor_auth_id,
        'product-watch:' || w.id, p_product, w.province_id, 'عاد ' || pname || ' للطلب',
        case when line ->> 'state' = 'needs_area' then 'متاح الآن في بعض مناطق ' || where_name || '. افتحي المنتج للتحقق من منطقة الزبون.'
          else 'متاح الآن للطلب في ' || where_name || '.' end);
      update public.availability_watches set notified_at = now(), updated_at = now() where id = w.id;
    end if;
  end loop;
  select * into a from public.product_availability where product_id = p_product for update skip locked;
  if a.product_id is not null and a.mode = 'manual' then
    hash := md5(naturecare_private.availability_auto_scope(p_product)::text);
    if a.suggestion_hash is distinct from hash then
      update public.product_availability set suggestion_hash = hash, suggestion_changed_at = now() where product_id = p_product;
      if a.suggestion_hash is not null then
        perform public.notify('admin', null, 'availability_suggestion', 'info', 'تغيّر اقتراح التوفّر',
          pname || ': تغيّرت الكميات في المستودعات. راجعي إدارة التوفّر.', null);
      end if;
    end if;
  end if;
end $$;

create or replace function public.admin_answer_availability_inquiry(p_ids uuid[], p_kind text, p_text text) returns integer
language plpgsql security definer set search_path = '' as $$
declare i record; n integer := 0; txt text := btrim(coalesce(p_text, ''));
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_kind not in ('not_before', 'within', 'available') then raise exception 'اختاري نوع الرد'; end if;
  if length(txt) not between 2 and 300 then raise exception 'اكتبي نص الرد'; end if;
  for i in select q.*, p.name pname, v.name vname from public.availability_inquiries q join public.products p on p.id = q.product_id
    join public.delivery_provinces v on v.id = q.province_id where q.id = any(p_ids) and q.status = 'open' for update of q loop
    update public.availability_inquiries set status = 'answered', answer_kind = p_kind, answer_text = txt, answered_by = auth.uid(),
      answered_at = now(), updated_at = now() where id = i.id;
    perform naturecare_private.storefront_product_notice(i.member_id, i.supervisor_auth_id,
      'product-answer:' || i.id, i.product_id, i.province_id,
      case p_kind when 'available' then i.pname || ' متوفر، أرسلي طلبك' else 'رد على استعلام توفّر ' || i.pname end,
      txt || ' (' || i.vname || ')');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.admin_availability_inquiries(p_status text DEFAULT 'open'::text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'status', i.status, 'product_id', i.product_id, 'product_name', p.name,
      'province_id', i.province_id, 'province_name', v.name, 'area_name', d.name, 'qty', i.qty, 'marketer',
      case when i.supervisor_auth_id is not null then 'المشرفة · ' || coalesce(a.name, 'حساب سابق') else mk.name end,
      'created_at', i.created_at, 'updated_at', i.updated_at, 'answer_kind', i.answer_kind, 'answer_text', i.answer_text, 'answered_at', i.answered_at)
      order by i.created_at)
    from public.availability_inquiries i join public.products p on p.id = i.product_id join public.delivery_provinces v on v.id = i.province_id
    left join public.delivery_areas d on d.id = i.area_id left join public.marketer_memberships m on m.id = i.member_id
    left join public.marketers mk on mk.id = m.marketer_id
    left join naturecare_private.staff_accounts a on a.user_id = i.supervisor_auth_id
    where p_status = 'all' or i.status = p_status), '[]'::jsonb);
end $$;

create or replace function naturecare_private.availability_demand(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'watchers', (select count(distinct (w.member_id, w.supervisor_auth_id)) from public.availability_watches w
      where w.product_id = p_product and w.notified_at is null and w.cancelled_at is null),
    'watchers_by_province', coalesce((select jsonb_agg(jsonb_build_object('province_id', x.province_id, 'name', p.name, 'marketers', x.n) order by x.n desc, p.name)
      from (select province_id, count(distinct (member_id, supervisor_auth_id)) n from public.availability_watches
        where product_id = p_product and notified_at is null and cancelled_at is null group by province_id) x
      join public.delivery_provinces p on p.id = x.province_id), '[]'::jsonb),
    'waiting_orders', (select count(distinct c.order_id) from public.order_supply_claims c where c.product_id = p_product and c.status = 'open'),
    'waiting_units', (select coalesce(sum(c.qty), 0) from public.order_supply_claims c where c.product_id = p_product and c.status = 'open'),
    'open_inquiries', (select count(*) from public.availability_inquiries i where i.product_id = p_product and i.status = 'open'))
$$;

-- Alternative products follow the same publication and margin rules as the catalogue.
-- Keep the warehouse stock fallback for earlier clients as well.

create or replace function public.marketer_product_alternatives(p_area uuid, p_product uuid, p_qty integer default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); team uuid; wh uuid; q integer := greatest(1, least(coalesce(p_qty, 1), 10000));
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_product is null then raise exception 'اختاري منتجاً'; end if;
  select team_id into team from public.marketer_memberships where id = member;
  wh := naturecare_private.area_warehouse(p_area);
  return (with visible as (
      select p.id, p.name from public.products p join public.product_categories c on c.id = p.category_id and c.active
        left join public.sales_teams t on t.id = team join public.commerce_settings s on s.id
        left join public.team_product_margins m on m.team_id = team and m.product_id = p.id
      where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
        and (member is null or coalesce(m.margin, t.default_margin) between s.supervisor_min and s.supervisor_max)
    ), chosen as (
      select p_product id, 'requested' role, -1 position
      union
      select x.id, 'alternative', min(x.position) from (
        select r.related_id id, r.position from public.product_relations r where r.product_id = p_product and r.kind = 'alternative'
        union all select r.product_id, r.position + 1000 from public.product_relations r where r.related_id = p_product and r.kind = 'alternative') x
      where x.id <> p_product group by x.id
    )
    select jsonb_build_object('covered', wh is not null, 'items', coalesce(jsonb_agg(
      jsonb_build_object('product_id', v.id, 'name', v.name, 'role', c.role)
      || case when wh is null then '{}'::jsonb else naturecare_private.product_availability(wh, v.id, q) - 'product_id' end
      order by c.position, v.name), '[]'::jsonb))
    from chosen c join visible v on v.id = c.id);
end $$;

create or replace function public.marketer_stock_check(p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); wh uuid; result jsonb := '[]'::jsonb; it record; s public.commerce_settings;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضيفي من منتج إلى 100 منتج'; end if;
  select * into s from public.commerce_settings where id;
  wh := naturecare_private.area_warehouse(p_area);
  if wh is null then
    return jsonb_build_object('covered', false, 'items', '[]'::jsonb, 'any_short', false,
      'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours);
  end if;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    if it.qty is null or it.qty not between 1 and 10000 then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    if not exists (select 1 from public.products p where p.id = it.product_id and p.active and p.archived_at is null
      and (member is not null or naturecare_private.marketer_visible_product(p.id))) then continue; end if;
    result := result || jsonb_build_array(naturecare_private.product_availability(wh, it.product_id, it.qty)
      || jsonb_build_object('name', (select name from public.products where id = it.product_id)));
  end loop;
  return jsonb_build_object('covered', true, 'items', result, 'any_short', exists (select 1 from jsonb_array_elements(result) x where (x->>'short')::int > 0),
    'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours, 'checked_at', now());
end $$;

commit;
