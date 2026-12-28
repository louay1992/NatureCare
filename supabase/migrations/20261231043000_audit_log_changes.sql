-- The activity log says what changed (finding 50). admin_audit lists who changed a record and the names of the fields, in
-- English and without a value, and an entry opens nothing. The log has kept the whole row before and after since its first
-- day, so nothing new is stored: this only reads it.
--
-- admin_audit_changes(ids) returns, for the entries of one page, each changed field with its value before and after, ids
-- as names, and the record's name and target. admin_audit itself is unchanged, so the list stays as light as it was.
--
-- What may be shown is a list of fields (audit_fields). A field outside it is named as changed with hidden = true and no
-- value: phone numbers, sign-in ids, team join codes, voucher codes, the Sham Cash account, and any column added later
-- until somebody lists it. Phone numbers and e-mail addresses inside free text are covered too. An account with some
-- sections reads the kinds of its own sections, by the rule of admin_audit.
--
-- Entries without an old value: every access_recovery entry (an event, not a change), and a field the entry did not
-- record before (before_missing). A change of an order's marketer before 14 December 2026 has no team. A table joined the
-- log with its own migration (offers 7, product availability 13 December 2026), so earlier changes have no entry at all.
--
-- To go back (no other function and no data changes):
--   drop function public.admin_audit_changes(bigint[]), naturecare_private.audit_value(text, jsonb),
--     naturecare_private.audit_target(public.commerce_audit_log, text[]), naturecare_private.audit_ref(text, text),
--     naturecare_private.audit_fields();
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_audit_changes';

-- The fields whose values the console may show, and how to read them.
create function naturecare_private.audit_fields()
returns table(kind text, field text, type text) language sql immutable set search_path = '' as $$
  select v.kind, f.field, v.type from (values
    ('products', 'text', 'name description summary usage ingredients warnings sales_unit family_name option_name option_value option_swatch tags'),
    ('products', 'code', 'barcode'), ('products', 'money', 'price cost price_usd cost_usd'), ('products', 'number', 'marketer_profit_cap max_order_qty marketer_points supervisor_points option_position pack_size'),
    ('products', 'bool', 'active app_published manual_prices'), ('products', 'time', 'archived_at published_at'), ('products', 'category', 'category_id'), ('products', 'product', 'pack_of'),
    ('product_categories', 'text', 'name description'), ('product_categories', 'image', 'image_url'), ('product_categories', 'number', 'position'), ('product_categories', 'bool', 'active'),
    ('product_media', 'product', 'product_id'), ('product_media', 'choice', 'kind role'), ('product_media', 'text', 'alt'), ('product_media', 'image', 'url thumb_url'), ('product_media', 'number', 'position width height bytes'),
    ('product_collections', 'text', 'name description'), ('product_collections', 'choice', 'kind'), ('product_collections', 'image', 'cover_url'), ('product_collections', 'number', 'position'), ('product_collections', 'bool', 'active'), ('product_collections', 'time', 'starts_at ends_at'),
    ('product_collection_items', 'collection', 'collection_id'), ('product_collection_items', 'product', 'product_id'), ('product_collection_items', 'number', 'position'),
    ('product_relations', 'product', 'product_id related_id'), ('product_relations', 'choice', 'kind'), ('product_relations', 'number', 'position'),
    ('product_offers', 'text', 'title description'), ('product_offers', 'choice', 'kind scope discount_type channels style'), ('product_offers', 'product', 'product_ids gift_product_id'), ('product_offers', 'category', 'category_id'),
    ('product_offers', 'collection', 'collection_id'), ('product_offers', 'province', 'province_ids'), ('product_offers', 'time', 'starts_at ends_at'), ('product_offers', 'bool', 'active free_delivery everywhere customer_app'),
    ('product_offers', 'number', 'discount_value max_per_order total_limit position buy_qty get_qty min_qty queue_position'), ('product_offers', 'money', 'min_total bundle_price'),
    ('product_offer_gifts', 'offer', 'offer_id'), ('product_offer_gifts', 'product', 'product_id'), ('product_offer_gifts', 'number', 'position'),
    ('product_availability', 'product', 'product_id'), ('product_availability', 'choice', 'mode state blocked_visibility eta_source'), ('product_availability', 'text', 'label_text internal_note'), ('product_availability', 'bool', 'soon_line'), ('product_availability', 'date', 'eta_date'),
    ('sales_teams', 'text', 'name'), ('sales_teams', 'number', 'default_margin team_no'), ('sales_teams', 'bool', 'active dual_leadership leader_shares_swapped'), ('sales_teams', 'person', 'supervisor_auth_id manager_id deputy_id'),
    ('team_product_margins', 'team', 'team_id'), ('team_product_margins', 'product', 'product_id'), ('team_product_margins', 'number', 'margin'), ('team_product_margins', 'bool', 'pin_blocked'),
    ('marketer_memberships', 'text', 'name'), ('marketer_memberships', 'team', 'team_id'), ('marketer_memberships', 'province', 'province_id'), ('marketer_memberships', 'choice', 'status'), ('marketer_memberships', 'time', 'requested_at decided_at'), ('marketer_memberships', 'person', 'decided_by'),
    ('delivery_provinces', 'text', 'name'), ('delivery_provinces', 'bool', 'active'),
    ('delivery_areas', 'text', 'name'), ('delivery_areas', 'province', 'province_id'), ('delivery_areas', 'captain', 'captain_id'), ('delivery_areas', 'money', 'delivery_fee officer_fee'), ('delivery_areas', 'bool', 'active'),
    ('delivery_areas', 'choice', 'fulfillment_mode'), ('delivery_areas', 'company', 'shipping_company_id'), ('delivery_areas', 'data', 'collection_tiers'),
    ('commerce_settings', 'number', 'supervisor_min supervisor_max manager_rate deputy_rate stock_lead_days stock_transit_hours new_days new_count popular_days popular_count direct_supply_hours team_capacity team_capacity_warn customer_rise_warn'),
    ('commerce_settings', 'money', 'withdrawal_min withdrawal_fee door_delivery_fee'), ('commerce_settings', 'bool', 'withdrawals_enabled personal_orders_enabled door_delivery_enabled shamcash_enabled availability_gate'), ('commerce_settings', 'text', 'withdrawal_note'),
    ('commerce_settings', 'choice', 'delivery_payment_methods shipping_payment_methods'), ('commerce_settings', 'province', 'direct_supply_provinces'), ('commerce_settings', 'data', 'personal_offers supervisor_price_presets'),
    ('app_brand_logos', 'text', 'name'), ('app_brand_logos', 'choice', 'app launcher_icon'), ('app_brand_logos', 'image', 'image_url'), ('app_brand_logos', 'time', 'starts_at ends_at'), ('app_brand_logos', 'bool', 'published'),
    ('order_marketer', 'membership', 'membership_id'), ('order_marketer', 'team', 'origin_team_id'), ('order_captain', 'captain', 'captain_id'), ('order_captain', 'choice', 'status'),
    ('user_captain', 'text', 'name'), ('user_marketer', 'text', 'name'), ('user_supervisor', 'text', 'name'), ('user_manager', 'text', 'name'), ('user_deputy', 'text', 'name'),
    ('user_marketer', 'province', 'province_id'), ('user_supervisor', 'province', 'province_id'), ('user_manager', 'province', 'province_id'), ('user_deputy', 'province', 'province_id'),
    ('access_recovery', 'choice', 'event role'), ('access_recovery', 'number', 'sessions_revoked'), ('access_recovery', 'person', 'user_id'),
    ('marketer_club_tiers', 'text', 'title benefits'), ('marketer_club_tiers', 'number', 'threshold'), ('marketer_programme_settings', 'number', 'validity_days level_days'),
    ('marketer_home_cards', 'text', 'name description'), ('marketer_home_cards', 'image', 'image_url'), ('marketer_home_cards', 'choice', 'target_type'), ('marketer_home_cards', 'number', 'position'), ('marketer_home_cards', 'bool', 'published'),
    ('marketer_home_cards', 'time', 'starts_at ends_at'), ('marketer_home_cards', 'team', 'team_id'), ('marketer_home_cards', 'province', 'province_id'),
    ('marketer_point_campaigns', 'text', 'title'), ('marketer_point_campaigns', 'product', 'product_id'), ('marketer_point_campaigns', 'collection', 'collection_id'), ('marketer_point_campaigns', 'team', 'team_id'), ('marketer_point_campaigns', 'number', 'extra_points'),
    ('marketer_point_campaigns', 'time', 'starts_at ends_at'), ('marketer_point_campaigns', 'bool', 'active'),
    ('marketer_rewards', 'text', 'name description terms badge'), ('marketer_rewards', 'choice', 'kind category delivery_method voucher_kind'), ('marketer_rewards', 'number', 'points quantity sort_order voucher_value'), ('marketer_rewards', 'money', 'cash company_cost'),
    ('marketer_rewards', 'product', 'product_id'), ('marketer_rewards', 'time', 'starts_at ends_at archived_at'), ('marketer_rewards', 'bool', 'active'), ('marketer_rewards', 'image', 'image_url'), ('marketer_rewards', 'data', 'voucher_terms'),
    ('marketer_sales_goals', 'text', 'title reward'), ('marketer_sales_goals', 'team', 'team_id'), ('marketer_sales_goals', 'product', 'product_id'), ('marketer_sales_goals', 'collection', 'collection_id'), ('marketer_sales_goals', 'reward', 'reward_id'), ('marketer_sales_goals', 'choice', 'metric voucher_kind'),
    ('marketer_sales_goals', 'number', 'target minimum_contribution voucher_value voucher_days max_winners'), ('marketer_sales_goals', 'money', 'voucher_cap'), ('marketer_sales_goals', 'time', 'starts_at ends_at'), ('marketer_sales_goals', 'bool', 'active'),
    ('goal_settings', 'bool', 'personal_goals_enabled team_challenges_enabled challenge_funding_enabled'), ('goal_settings', 'choice', 'challenge_close_policy challenge_value_basis'), ('goal_settings', 'number', 'challenge_settle_hours challenge_max_days'), ('goal_settings', 'money', 'challenge_max_prize'),
    ('marketer_point_adjustments', 'membership', 'member_id'), ('marketer_point_adjustments', 'number', 'points applied debt_added'), ('marketer_point_adjustments', 'text', 'reason'), ('marketer_point_adjustments', 'time', 'expires_at'),
    ('marketer_goal_vouchers', 'membership', 'member_id'), ('marketer_goal_vouchers', 'text', 'title reason cancel_reason'), ('marketer_goal_vouchers', 'choice', 'kind state source'), ('marketer_goal_vouchers', 'number', 'value order_no'), ('marketer_goal_vouchers', 'money', 'cap amount min_order'),
    ('marketer_goal_vouchers', 'time', 'issued_at expires_at used_at cancelled_at'), ('marketer_goal_vouchers', 'person', 'issued_by cancelled_by'),
    ('club_admin_operations', 'choice', 'kind'), ('club_admin_operations', 'membership', 'member_id'), ('club_admin_operations', 'text', 'reason')
  ) v(kind, type, fields) cross join lateral pg_catalog.string_to_table(v.fields, ' ') f(field)
$$;

-- The readable name of a record by its id, as it is now. Null when it is gone. An account without a name is stored under
-- its sign-in address, which holds a phone number, so an address is never returned, and a number written in a name is covered.
create function naturecare_private.audit_ref(p_type text, p_id text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare k uuid; found_name text;
begin
  if p_id is null or p_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return null; end if;
  k := p_id::uuid;
  found_name := case p_type
    when 'product' then (select x.name from public.products x where x.id = k) when 'category' then (select x.name from public.product_categories x where x.id = k)
    when 'collection' then (select x.name from public.product_collections x where x.id = k) when 'offer' then (select x.title from public.product_offers x where x.id = k)
    when 'team' then (select x.name from public.sales_teams x where x.id = k) when 'membership' then (select x.name from public.marketer_memberships x where x.id = k)
    when 'province' then (select x.name from public.delivery_provinces x where x.id = k) when 'area' then (select x.name from public.delivery_areas x where x.id = k)
    when 'captain' then (select x.name from public.captains x where x.id = k) when 'company' then (select x.name from public.shipping_companies x where x.id = k)
    when 'reward' then (select x.name from public.marketer_rewards x where x.id = k) when 'goal' then (select x.title from public.marketer_sales_goals x where x.id = k)
    when 'campaign' then (select x.title from public.marketer_point_campaigns x where x.id = k) when 'card' then (select x.name from public.marketer_home_cards x where x.id = k)
    when 'logo' then (select x.name from public.app_brand_logos x where x.id = k) when 'order' then (select 'طلب #' || x.order_no from public.orders x where x.id = k)
    when 'person' then (select naturecare_private.person_name(x.id) from auth.users x where x.id = k) end;
  return case when found_name like '%@%' then 'مستخدم' else naturecare_private.audit_value('text', to_jsonb(found_name)) #>> '{}' end;
end $$;

-- One value as it may be shown: an id as a name, a picture without its query, a text without phone numbers and addresses.
-- A phone number begins with +, 00, 963 or 0, or is a mobile written without its zero, in any digits (D) and with up to
-- five signs (S, T) between them. A date, a price, a weight or a barcode is none of these and stays readable.
create function naturecare_private.audit_value(p_type text, p_value jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare word text;
  -- S: what stands between the digits of a number: spaces, dashes, dots, brackets, and the marks of direction a copied number brings.
  -- T: these, and a line, a comma, a colon, «_» or «*», which also part lists, times and prices: only between the groups of a whole mobile.
  between constant text := ' \t\u00A0\u061C\u2000-\u2015\u202A-\u202F\u2060-\u2069\u2212\uFEFF./()';
  phone constant text := replace(replace(replace('(?<!D)(?!D{1,2}[./-]D{1,2}[./-]D{4}(?!D))((\+|[0٠۰]{2})(SD){8,14}|[9٩۹][6٦۶][3٣۳](SD){8,9}|[0٠۰](SD){8,9}|[9٩۹](?![0٠۰])D{2}SD{3}SD{3}(?!D)'
      || '|((\+|[0٠۰]{2})?[9٩۹][6٦۶][3٣۳]T|[0٠۰])[9٩۹]D{2}TD{3}TD{3}(?!D))D*',
    'D', '[0-9٠-٩۰-۹]'), 'S', '[' || between || '-]{0,5}'), 'T', '[' || between || '\n\r_,،:*-]{0,5}');
begin
  if p_value is null or p_value = 'null'::jsonb then return null; end if;
  if jsonb_typeof(p_value) = 'array' and p_type <> 'data' then
    return (select coalesce(jsonb_agg(naturecare_private.audit_value(p_type, e.v) order by e.n), '[]'::jsonb) from jsonb_array_elements(p_value) with ordinality e(v, n) where e.n <= 50);
  end if;
  word := p_value #>> '{}';
  if p_type in ('money', 'number', 'bool', 'time', 'date', 'data') then return p_value;
  elsif p_type in ('choice', 'code') then return to_jsonb(left(word, 80));
  elsif p_type = 'image' then return to_jsonb(split_part(split_part(word, '?', 1), '#', 1));
  elsif p_type = 'text' then
    word := regexp_replace(regexp_replace(word, phone, '•••', 'g'), '[^\s@]+@[^\s@]+', '•••', 'g');
    return to_jsonb(case when length(word) > 600 then left(word, 600) || '…' else word end);
  end if;
  return to_jsonb(coalesce(naturecare_private.audit_ref(p_type, word), 'سجل محذوف'));
end $$;

-- The record an entry belongs to: its name now (or the one written in the entry), and where the console opens it. No
-- target when it is gone or the account may not open its section.
create function naturecare_private.audit_target(a public.commerce_audit_log, p_sections text[], out label text, out target jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare d jsonb := coalesce(a.after_data, a.before_data, '{}'::jsonb); route text; page text; ref text; key text; staff_id text;
begin
  select v.route, v.page, v.ref, v.key into route, page, ref, key from (values
    ('products', 'catalogue', 'products', 'product', a.entity_id), ('product_media', 'catalogue', 'products', 'product', d ->> 'product_id'), ('product_relations', 'catalogue', 'products', 'product', d ->> 'product_id'),
    ('product_availability', 'catalogue', 'availability', 'product', d ->> 'product_id'), ('product_categories', 'catalogue', 'categories', 'category', a.entity_id),
    ('product_collections', 'catalogue', 'collections', 'collection', a.entity_id), ('product_collection_items', 'catalogue', 'collections', 'collection', d ->> 'collection_id'),
    ('product_offers', 'catalogue', 'offers', 'offer', a.entity_id), ('product_offer_gifts', 'catalogue', 'offers', 'offer', d ->> 'offer_id'),
    ('sales_teams', 'teams', null, 'team', a.entity_id), ('team_product_margins', 'teams', null, 'team', d ->> 'team_id'), ('marketer_memberships', 'staff', 'marketer', 'membership', a.entity_id),
    ('delivery_provinces', 'coverage', 'provinces', 'province', a.entity_id), ('delivery_areas', 'coverage', 'areas', 'area', a.entity_id),
    ('commerce_settings', 'settings', null, null, null), ('app_brand_logos', 'settings', 'branding', 'logo', a.entity_id),
    ('order_marketer', 'orders', null, 'order', a.entity_id), ('order_captain', 'orders', null, 'order', a.entity_id),
    ('user_captain', 'staff', 'captain', 'captain', a.entity_id), ('user_marketer', 'staff', 'marketer', 'membership', a.entity_id), ('user_supervisor', 'staff', 'supervisor', 'person', a.entity_id),
    ('user_manager', 'staff', 'manager', 'person', a.entity_id), ('user_deputy', 'staff', 'deputy', 'person', a.entity_id), ('access_recovery', 'staff', 'recovery', 'person', d ->> 'user_id'),
    ('marketer_club_tiers', 'points', 'tiers', null, null), ('marketer_programme_settings', 'points', 'settings', null, null), ('marketer_rewards', 'points', 'rewards', 'reward', a.entity_id),
    ('marketer_point_campaigns', 'points', 'campaigns', 'campaign', a.entity_id), ('marketer_home_cards', 'points', 'cards', 'card', a.entity_id), ('marketer_point_adjustments', 'points', 'members', 'membership', d ->> 'member_id'),
    ('marketer_goal_vouchers', 'points', 'vouchers', 'membership', d ->> 'member_id'), ('club_admin_operations', 'points', 'members', 'membership', d ->> 'member_id'),
    ('marketer_sales_goals', 'goals', null, 'goal', a.entity_id), ('goal_settings', 'my-goals', null, null, null)
  ) v(kind, route, page, ref, key) where v.kind = a.entity_kind;
  label := naturecare_private.audit_ref(ref, key);
  -- A marketer without a membership is listed under her sign-in id.
  if label is null and a.entity_kind = 'user_marketer' then label := naturecare_private.audit_ref('person', key); end if;
  if route = any(p_sections) and (ref is null or label is not null) then
    target := jsonb_strip_nulls(jsonb_build_object('route', route, 'page', page, 'id', key));
  elsif a.entity_kind = 'marketer_memberships' and 'teams' = any(p_sections) and naturecare_private.audit_ref('team', d ->> 'team_id') is not null then
    target := jsonb_build_object('route', 'teams', 'id', d ->> 'team_id');
  end if;
  label := coalesce(label, naturecare_private.audit_value('text', coalesce(d -> 'name', d -> 'title')) #>> '{}', '');
end $$;

create function public.admin_audit_changes(p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
-- Everybody but a full administrator reads only the entries of the sections they have. console_scoped() would not do: it is
-- false for a permission list that still names a section which was removed, and that account would then read everything.
declare scoped boolean := naturecare_private.console_full_admin() is not true; mine text[];
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'لا صلاحية لقراءة سجل العمليات'; end if;
  if coalesce(cardinality(p_ids), 0) > 100 then raise sqlstate 'PT400' using message = 'اختر حتى 100 سجل في المرة'; end if;
  mine := array(select s from unnest(naturecare_private.console_sections()) s where public.console_can_access(s, false));
  return jsonb_build_object('rows', coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.entity_kind, 'action', a.action, 'at', a.created_at, 'entity_id', a.entity_id, 'name', t.label, 'target', t.target,
        'no_before', a.action = 'UPDATE' and a.before_data is null, 'changes', c.list,
        'reason', case when a.entity_kind in ('order_marketer', 'order_captain', 'access_recovery') then naturecare_private.audit_value('text', a.after_data -> 'reason') end)
      order by a.created_at desc, a.id desc)
    from public.commerce_audit_log a cross join lateral naturecare_private.audit_target(a, mine) t
      cross join lateral (
        select coalesce(jsonb_agg(case when f.type is null then jsonb_build_object('field', k.field, 'hidden', true)
            else jsonb_strip_nulls(jsonb_build_object('field', k.field, 'type', f.type, 'before_missing', case when a.action = 'UPDATE' and not coalesce(a.before_data ? k.field, false) then true end))
              || case when a.action = 'INSERT' then '{}'::jsonb else jsonb_build_object('before', naturecare_private.audit_value(f.type, a.before_data -> k.field)) end
              || case when a.action = 'DELETE' then '{}'::jsonb else jsonb_build_object('after', naturecare_private.audit_value(f.type, a.after_data -> k.field)) end end order by k.field), '[]'::jsonb) list
        from jsonb_object_keys(coalesce(a.after_data, a.before_data, '{}'::jsonb)) k(field) left join naturecare_private.audit_fields() f on f.kind = a.entity_kind and f.field = k.field
        where k.field not in ('updated_at', 'status_at', 'created_at', 'id') and case a.action
            when 'UPDATE' then a.before_data -> k.field is distinct from a.after_data -> k.field
              and not (k.field = 'reason' and a.entity_kind in ('order_marketer', 'order_captain', 'access_recovery'))
              -- The user card writes a province only when one was chosen; empty means it stayed.
              and not (k.field = 'province_id' and a.entity_kind like 'user\_%' and (a.after_data -> k.field = 'null'::jsonb or not a.before_data ? k.field))
            -- An added or removed record: the fields it was given, without the empty ones and without a mention of hidden ones.
            else f.type is not null and coalesce(a.after_data, a.before_data) -> k.field not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb) end) c
    where a.id = any(p_ids) and (not scoped or public.console_can_access(naturecare_private.console_audit_section(a.entity_kind)))), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.audit_fields(), naturecare_private.audit_ref(text, text), naturecare_private.audit_value(text, jsonb),
  naturecare_private.audit_target(public.commerce_audit_log, text[]) from public, anon, authenticated;
revoke all on function public.admin_audit_changes(bigint[]) from public, anon;
grant execute on function public.admin_audit_changes(bigint[]) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_audit_changes', 'activity', false);
