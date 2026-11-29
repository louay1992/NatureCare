-- User management for the console at scale (tens of thousands of marketers, dozens of captains).
-- One paginated, searchable list per kind of user, computed on the server, so the console never loads everyone:
--   captain    : warehouse, province, areas, amount due to the administration, delivered orders, phone, sign-in link.
--   marketer   : team (name and code), supervisor, province, membership state, balance and amount held.
--   supervisor / manager / deputy : teams, marketers in those teams, province, balance and amount held.
-- A details call returns everything about one person; an update call edits the fields the administration owns
-- (name and province; a captain's name). The phone stays the sign-in identity and is not edited here.

create index if not exists marketer_memberships_name on public.marketer_memberships (name, id);
create index if not exists staff_accounts_role on naturecare_private.staff_accounts (role);

create function naturecare_private.like_pattern(p_text text) returns text
language sql immutable set search_path = '' as $$
  select case when nullif(btrim(coalesce(p_text, '')), '') is null then null
    else '%' || replace(replace(replace(lower(btrim(p_text)), '\', '\\'), '%', '\%'), '_', '\_') || '%' end
$$;

create function naturecare_private.held_amount(p_user uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from naturecare_private.withdrawals where user_id = p_user and status = 'pending'
$$;

-- Sales leaders of one role: accounts created with that role, or people assigned to a team in that role.
create function naturecare_private.leader_ids(p_role text) returns table(id uuid)
language sql stable security definer set search_path = '' as $$
  select user_id from naturecare_private.staff_accounts where role = p_role
  union select supervisor_auth_id from public.sales_teams where p_role = 'supervisor' and supervisor_auth_id is not null
  union select manager_id from public.sales_teams where p_role = 'manager' and manager_id is not null
  union select deputy_id from public.sales_teams where p_role = 'deputy' and deputy_id is not null
$$;

create function naturecare_private.login_phone(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select phone from naturecare_private.staff_accounts where user_id = p_user),
    (select case when email ~ '^09[0-9]{8}@' then split_part(email, '@', 1) else coalesce(phone, email) end from auth.users where id = p_user))
$$;

create function naturecare_private.leader_teams(p_user uuid, p_role text) returns setof public.sales_teams
language sql stable security definer set search_path = '' as $$
  select * from public.sales_teams t
  where (p_role = 'supervisor' and t.supervisor_auth_id = p_user) or (p_role = 'manager' and t.manager_id = p_user)
     or (p_role = 'deputy' and t.deputy_id = p_user)
$$;

-- Marketers: every membership, plus accounts created as marketers that have no team yet (to be assigned).
create function naturecare_private.marketer_rows()
returns table(id uuid, user_id uuid, name text, phone text, status text, team_id uuid, province_id uuid, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.auth_user_id, m.name, m.phone, m.status, m.team_id, m.province_id, m.requested_at from public.marketer_memberships m
  union all
  select a.user_id, a.user_id, a.name, a.phone, 'no_team', null, a.province_id, null from naturecare_private.staff_accounts a
  where a.role = 'marketer' and not exists (select 1 from public.marketer_memberships m where m.auth_user_id = a.user_id)
$$;

revoke all on function naturecare_private.like_pattern(text), naturecare_private.held_amount(uuid), naturecare_private.leader_ids(text),
  naturecare_private.login_phone(uuid), naturecare_private.leader_teams(uuid, text) from public, anon, authenticated;
revoke all on function naturecare_private.marketer_rows() from public, anon, authenticated;

create function public.admin_user_directory(p_role text, p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pat text := naturecare_private.like_pattern(p_search);
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  total bigint; rows jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_role not in ('captain', 'marketer', 'supervisor', 'manager', 'deputy') then raise exception 'نوع المستخدم غير معروف'; end if;
  if p_role = 'captain' then
    select count(*) into total from public.captains c
    where pat is null or lower(c.name) like pat or coalesce(c.phone, '') like pat or lower(coalesce(c.email, '')) like pat;
    select coalesce(jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select c.id, c.auth_user_id user_id, c.name,
        coalesce(c.phone, case when c.email ~ '^09[0-9]{8}@' then split_part(c.email, '@', 1) end) phone,
        c.active, c.auth_user_id is not null linked, w.name warehouse, coalesce(p.name, w.governorate) province,
        (select count(*) from public.delivery_areas a where a.captain_id = c.id and a.active) areas,
        (select coalesce(sum(b.balance), 0) from public.captain_balances b where b.captain_id = c.id) due,
        (select coalesce(sum(b.delivered_count), 0) from public.captain_balances b where b.captain_id = c.id) delivered,
        null::numeric collections
      from public.captains c left join public.warehouses w on w.id = c.warehouse_id
      left join public.delivery_provinces p on p.id = w.province_id
      where pat is null or lower(c.name) like pat or coalesce(c.phone, '') like pat or lower(coalesce(c.email, '')) like pat
      order by c.name, c.id limit lim offset off) r;
  elsif p_role = 'marketer' then
    select count(*) into total from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
    where pat is null or lower(m.name) like pat or m.phone like pat or lower(coalesce(t.name, '')) like pat or lower(coalesce(t.join_code, '')) like pat;
    select coalesce(jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select m.id, m.user_id, m.name, m.phone, m.status, m.requested_at, t.id team_id, t.name team, t.join_code team_code,
        case when t.supervisor_auth_id is null then null else naturecare_private.person_name(t.supervisor_auth_id) end supervisor, p.name province,
        case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end balance,
        case when m.user_id is null then 0 else naturecare_private.held_amount(m.user_id) end held
      from (select m.* from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            where pat is null or lower(m.name) like pat or m.phone like pat or lower(coalesce(t.name, '')) like pat or lower(coalesce(t.join_code, '')) like pat
            order by m.name, m.id limit lim offset off) m
      left join public.sales_teams t on t.id = m.team_id left join public.delivery_provinces p on p.id = m.province_id) r;
  else
    select count(*) into total from naturecare_private.leader_ids(p_role) l
    where pat is null or lower(naturecare_private.person_name(l.id)) like pat or coalesce(naturecare_private.login_phone(l.id), '') like pat;
    select coalesce(jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select l.id, l.id user_id, l.name, l.phone, p.name province,
        (select string_agg(t.name || ' · ' || t.join_code, '، ' order by t.name) from naturecare_private.leader_teams(l.id, p_role) t) teams,
        (select count(*) from public.marketer_memberships m where m.status = 'approved'
           and m.team_id in (select t.id from naturecare_private.leader_teams(l.id, p_role) t)) marketers,
        naturecare_private.ledger_balance(l.id) balance, naturecare_private.held_amount(l.id) held,
        exists (select 1 from auth.users u where u.id = l.id and u.banned_until > now()) suspended
      from (select x.id, naturecare_private.person_name(x.id) name, naturecare_private.login_phone(x.id) phone
            from naturecare_private.leader_ids(p_role) x) l
      left join naturecare_private.staff_accounts a on a.user_id = l.id
      left join public.delivery_provinces p on p.id = a.province_id
      where pat is null or lower(l.name) like pat or coalesce(l.phone, '') like pat
      order by l.name, l.id limit lim offset off) r;
  end if;
  return jsonb_build_object('role', p_role, 'total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'counts', jsonb_build_object(
      'captain', (select count(*) from public.captains),
      'marketer', (select count(*) from naturecare_private.marketer_rows()),
      'supervisor', (select count(*) from naturecare_private.leader_ids('supervisor')),
      'manager', (select count(*) from naturecare_private.leader_ids('manager')),
      'deputy', (select count(*) from naturecare_private.leader_ids('deputy'))));
end $$;

-- Everything about one person. Captains and marketers are addressed by their record id; leaders by their user id.
create function public.admin_user_details(p_role text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.captains; m public.marketer_memberships; result jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_role = 'captain' then
    select * into c from public.captains where id = p_id;
    if not found then raise exception 'الكابتن غير موجود'; end if;
    return jsonb_build_object('role', 'captain', 'id', c.id, 'user_id', c.auth_user_id, 'name', c.name,
      'phone', coalesce(c.phone, case when c.email ~ '^09[0-9]{8}@' then split_part(c.email, '@', 1) end),
      'login', c.email, 'linked', c.auth_user_id is not null, 'active', c.active, 'created_at', c.created_at,
      'warehouse', (select jsonb_build_object('id', w.id, 'name', w.name, 'main', w.is_main, 'province', coalesce(p.name, w.governorate))
        from public.warehouses w left join public.delivery_provinces p on p.id = w.province_id where w.id = c.warehouse_id),
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'province', p.name, 'fee', a.delivery_fee, 'active', a.active)
        order by p.name, a.name) from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id where a.captain_id = c.id), '[]'::jsonb),
      'account', coalesce((select jsonb_build_object('delivered_total', b.delivered_total, 'fees_total', b.fees_total, 'paid_total', b.paid_total,
        'due', b.balance, 'delivered', b.delivered_count) from public.captain_balances b where b.captain_id = c.id),
        jsonb_build_object('delivered_total', 0, 'fees_total', 0, 'paid_total', 0, 'due', 0, 'delivered', 0)),
      'collections', null,
      'open_orders', (select count(*) from public.orders o where o.captain_id = c.id and o.status not in ('delivered', 'cancelled', 'returned')),
      'payments', coalesce((select jsonb_agg(x order by x.created_at desc) from (select pm.amount, pm.note, pm.created_at from public.captain_payments pm
        where pm.captain_id = c.id order by pm.created_at desc limit 10) x), '[]'::jsonb));
  elsif p_role = 'marketer' then
    select * into m from public.marketer_memberships where id = p_id;
    if not found then
      if not exists (select 1 from naturecare_private.staff_accounts where user_id = p_id and role = 'marketer') then raise exception 'المسوّقة غير موجودة'; end if;
      return (select jsonb_build_object('role', 'marketer', 'id', a.user_id, 'user_id', a.user_id, 'name', a.name, 'phone', a.phone,
        'status', 'no_team', 'province_id', a.province_id, 'province', p.name, 'team', null,
        'balance', naturecare_private.ledger_balance(a.user_id), 'held', naturecare_private.held_amount(a.user_id),
        'orders', jsonb_build_object('total', 0, 'open', 0, 'delivered', 0, 'returned', 0, 'cancelled', 0))
        from naturecare_private.staff_accounts a left join public.delivery_provinces p on p.id = a.province_id where a.user_id = p_id);
    end if;
    return jsonb_build_object('role', 'marketer', 'id', m.id, 'user_id', m.auth_user_id, 'name', m.name, 'phone', m.phone,
      'status', m.status, 'requested_at', m.requested_at, 'decided_at', m.decided_at, 'province_id', m.province_id,
      'province', (select name from public.delivery_provinces where id = m.province_id),
      'team', (select jsonb_build_object('id', t.id, 'name', t.name, 'code', t.join_code, 'active', t.active,
          'supervisor', naturecare_private.person_name(t.supervisor_auth_id), 'supervisor_phone', naturecare_private.login_phone(t.supervisor_auth_id),
          'manager', case when t.manager_id is null then null else naturecare_private.person_name(t.manager_id) end,
          'deputy', case when t.deputy_id is null then null else naturecare_private.person_name(t.deputy_id) end)
        from public.sales_teams t where t.id = m.team_id),
      'balance', case when m.auth_user_id is null then 0 else naturecare_private.ledger_balance(m.auth_user_id) end,
      'held', case when m.auth_user_id is null then 0 else naturecare_private.held_amount(m.auth_user_id) end,
      'orders', (select jsonb_build_object('total', count(*), 'open', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned')),
          'delivered', count(*) filter (where o.status = 'delivered'), 'returned', count(*) filter (where o.status = 'returned'),
          'cancelled', count(*) filter (where o.status = 'cancelled'))
        from public.orders o where o.membership_id = m.id));
  elsif p_role in ('supervisor', 'manager', 'deputy') then
    if not exists (select 1 from naturecare_private.leader_ids(p_role) l where l.id = p_id) then raise exception 'الحساب غير موجود'; end if;
    return jsonb_build_object('role', p_role, 'id', p_id, 'user_id', p_id, 'name', naturecare_private.person_name(p_id),
      'phone', naturecare_private.login_phone(p_id),
      'province_id', (select province_id from naturecare_private.staff_accounts where user_id = p_id),
      'province', (select p.name from naturecare_private.staff_accounts a join public.delivery_provinces p on p.id = a.province_id where a.user_id = p_id),
      'suspended', exists (select 1 from auth.users u where u.id = p_id and u.banned_until > now()),
      'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'code', t.join_code, 'active', t.active,
          'supervisor', naturecare_private.person_name(t.supervisor_auth_id),
          'marketers', (select count(*) from public.marketer_memberships x where x.team_id = t.id and x.status = 'approved'),
          'pending', (select count(*) from public.marketer_memberships x where x.team_id = t.id and x.status = 'pending')) order by t.name)
        from naturecare_private.leader_teams(p_id, p_role) t), '[]'::jsonb),
      'balance', naturecare_private.ledger_balance(p_id), 'held', naturecare_private.held_amount(p_id));
  end if;
  raise exception 'نوع المستخدم غير معروف';
end $$;

-- Edits the fields the administration owns. Every edit is written to the audit log.
create function public.admin_user_update(p_role text, p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare new_name text := regexp_replace(btrim(coalesce(p_data ->> 'name', '')), '\s+', ' ', 'g');
  province uuid := nullif(p_data ->> 'province_id', '')::uuid; target uuid; before jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(new_name) not between 2 and 120 then raise exception 'اكتب الاسم (حرفان على الأقل)'; end if;
  if province is not null and not exists (select 1 from public.delivery_provinces where id = province and active) then raise exception 'اختر محافظة فعالة'; end if;
  if p_role = 'captain' then
    select to_jsonb(c) - 'email' into before from public.captains c where id = p_id;
    if before is null then raise exception 'الكابتن غير موجود'; end if;
    update public.captains set name = new_name where id = p_id returning auth_user_id into target;
  elsif p_role = 'marketer' then
    select to_jsonb(m) into before from public.marketer_memberships m where id = p_id;
    if before is null then
      select to_jsonb(a), a.user_id into before, target from naturecare_private.staff_accounts a where user_id = p_id and role = 'marketer';
      if before is null then raise exception 'المسوّقة غير موجودة'; end if;
    else
      update public.marketer_memberships set name = new_name, province_id = coalesce(province, province_id) where id = p_id returning auth_user_id into target;
    end if;
    update naturecare_private.staff_accounts set name = new_name, province_id = coalesce(province, province_id) where user_id = target;
  elsif p_role in ('supervisor', 'manager', 'deputy') then
    if not exists (select 1 from naturecare_private.leader_ids(p_role) l where l.id = p_id) then raise exception 'الحساب غير موجود'; end if;
    select to_jsonb(a) into before from naturecare_private.staff_accounts a where user_id = p_id;
    target := p_id;
    update naturecare_private.staff_accounts set name = new_name, province_id = coalesce(province, province_id) where user_id = p_id;
  else
    raise exception 'نوع المستخدم غير معروف';
  end if;
  -- Team pages read the sign-in profile name; keep it the same as the record.
  if target is not null then
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('name', new_name) where id = target;
  end if;
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'user_' || p_role, p_id::text, 'UPDATE', before,
    jsonb_build_object('name', new_name, 'province_id', province));
end $$;

revoke all on function public.admin_user_directory(text, text, integer, integer), public.admin_user_details(text, uuid),
  public.admin_user_update(text, uuid, jsonb) from public, anon;
grant execute on function public.admin_user_directory(text, text, integer, integer), public.admin_user_details(text, uuid),
  public.admin_user_update(text, uuid, jsonb) to authenticated;
