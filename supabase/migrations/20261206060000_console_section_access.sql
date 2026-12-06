begin;

-- Full administrators keep the existing NULL grants representation. Scoped accounts get
-- one explicit level per section. The invitation and the activated account use the same grants.
create function naturecare_private.console_sections() returns text[]
language sql immutable set search_path = '' as $$
 select array[
  'home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
  'finance','peer-cash','pickups','followups','decisions','rounds','versions','rewards','profitability',
  'goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training'
 ]
$$;

create function naturecare_private.console_valid_grants(p_grants text[]) returns boolean
language sql immutable set search_path = '' as $$
 select coalesce(
  pg_catalog.array_ndims(p_grants) = 1 and pg_catalog.cardinality(p_grants) > 0
  and not exists (
   select 1 from pg_catalog.unnest(p_grants) as g(token)
   where token is null or token !~ '^console:[a-z-]+:(read|write)$'
    or pg_catalog.split_part(token,':',2) <> all(naturecare_private.console_sections())
  ) and pg_catalog.cardinality(p_grants) = (
   select count(distinct pg_catalog.split_part(token,':',2)) from pg_catalog.unnest(p_grants) as g(token)
  ), false)
$$;

alter table public.subscription_admin_invites drop constraint subscription_admin_invites_permissions_check;
alter table public.subscription_admin_invites add constraint subscription_admin_invites_permissions_check check (
 permissions is null or permissions in (
  array['ads_operations'], array['ads_finance'], array['ads_operations','ads_finance']
 ) or naturecare_private.console_valid_grants(permissions)
);

create function naturecare_private.console_invite_grants(p_mode text,p_grants text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
begin
 if p_mode = 'full' and pg_catalog.cardinality(p_grants) = 0 then return null; end if;
 if p_mode is distinct from 'custom' or not naturecare_private.console_valid_grants(p_grants) then
  raise sqlstate 'PT400' using message = 'اختر مستوى وصول صالحاً وقائمة واحدة على الأقل للصلاحيات المخصّصة';
 end if;
 return array(select token from pg_catalog.unnest(p_grants) as g(token) order by token);
end $$;

create function public.reserve_console_admin_invite(p_owner uuid,p_email text,p_name text,p_mode text,p_permissions text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare em text := lower(btrim(p_email)); grants text[]; invitation public.subscription_admin_invites; reservation jsonb;
begin
 if not exists(select 1 from public.subscription_owners where user_id = p_owner and active)
  or not public.subscription_is_current()
  or not exists(select 1 from owner_private.runtime_state where id and not maintenance) then
  raise sqlstate 'PT403' using message = 'يتطلب إرسال الدعوة مالكاً نشطاً واشتراكاً سارياً';
 end if;
 grants := naturecare_private.console_invite_grants(p_mode,p_permissions);
 if em is null or char_length(em) > 254 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
  raise sqlstate 'PT400' using message = 'أدخل بريداً إلكترونياً صحيحاً';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-admin-accounts',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('subscription-admin-invite:' || em,0));
 if exists(select 1 from public.admins where lower(email) = em) then
  raise sqlstate 'PT409' using message = 'يوجد حساب إداري بهذا البريد. عدّل صلاحياته من قائمة الحسابات';
 end if;
 select * into invitation from public.subscription_admin_invites where email = em for update;
 if found and (invitation.replaces_email is not null or invitation.permissions is distinct from grants) then
  raise sqlstate 'PT409' using message = 'توجد دعوة سابقة لهذا البريد. عدّل صلاحياتها من قائمة الحسابات';
 end if;
 reservation := public.reserve_subscription_admin_invite(p_owner,em,p_name);
 update public.subscription_admin_invites set permissions = grants where email = em;
 return reservation || pg_catalog.jsonb_build_object('mode',p_mode,'permissions',coalesce(grants,'{}'::text[]));
end $$;
revoke all on function public.reserve_console_admin_invite(uuid,text,text,text,text[]) from public,anon,authenticated;
grant execute on function public.reserve_console_admin_invite(uuid,text,text,text,text[]) to service_role;

create function public.owner_save_console_permissions(p_email text,p_mode text,p_permissions text[],p_previous text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare em text; grants text[]; active_account public.admins; invitation public.subscription_admin_invites; previous text[];
begin
 perform owner_private.require_owner_mfa();
 if not public.subscription_is_current() or not public.owner_runtime_available() then
  raise sqlstate 'PT403' using message = 'الاشتراك غير متاح حالياً';
 end if;
 em := public.owner_assert_account_target(p_email);
 grants := naturecare_private.console_invite_grants(p_mode,p_permissions);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-admin-accounts',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('subscription-admin-invite:' || em,0));
 select * into active_account from public.admins where lower(email) = em for update;
 select * into invitation from public.subscription_admin_invites where email = em for update;
 if active_account.email is null and (
  invitation.email is null or invitation.replaces_email is not null or invitation.activated_at is not null
 ) then raise sqlstate 'PT404' using message = 'تعذّر العثور على دعوة أو حساب يمكن تعديل صلاحياته'; end if;
 previous := case when active_account.email is not null then active_account.perms else invitation.permissions end;
 if previous is distinct from p_previous then
  raise sqlstate 'PT409' using message = 'تغيّرت الصلاحيات. حدّث القائمة قبل الحفظ';
 end if;
 if grants is distinct from previous then
  update public.admins set perms = grants where lower(email) = em;
  update public.subscription_admin_invites set permissions = grants where email = em;
  insert into owner_private.admin_audit(actor_id,action,email,auth_user_id,old_value,new_value)
  values(auth.uid(),'console_permissions_changed',em,coalesce(active_account.auth_user_id,invitation.auth_user_id),
   jsonb_build_object('permissions',previous),jsonb_build_object('permissions',grants));
 end if;
 return jsonb_build_object('email',em,'mode',p_mode,'permissions',coalesce(grants,'{}'::text[]));
end $$;
revoke all on function public.owner_save_console_permissions(text,text,text[],text[]) from public,anon;
grant execute on function public.owner_save_console_permissions(text,text,text[],text[]) to authenticated;

create function naturecare_private.console_full_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select public.subscription_is_current() and public.owner_runtime_available() and (
  public.is_subscription_owner() or exists (
   select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and a.perms is null
  )
 )
$$;

create function public.console_can_access(p_section text,p_write boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
 select coalesce(p_section = any(naturecare_private.console_sections()) and p_write is not null
  and public.subscription_is_current() and public.owner_runtime_available() and (
   public.is_subscription_owner() or exists(
    select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id() and (
     a.perms is null or ('console:' || p_section || ':write') = any(a.perms)
     or (not p_write and ('console:' || p_section || ':read') = any(a.perms))
    )
   )
  ),false)
$$;
revoke all on function public.console_can_access(text,boolean) from public,anon;
grant execute on function public.console_can_access(text,boolean) to authenticated;

-- Existing SQL business routines retain their transaction and validation rules. Grant the
-- administrative predicate only within a named Data API RPC. Raw table requests, other
-- RPCs, Storage, and requests without the gateway context keep the original permissions.
create table naturecare_private.console_rpc_access(
 rpc text not null, section text not null, write_required boolean not null,
 primary key(rpc,section)
);
alter table naturecare_private.console_rpc_access enable row level security;
revoke all on naturecare_private.console_rpc_access from public,anon,authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required)
select name,section,write_required
from (values
 ('orders',false,array['admin_order_directory','admin_order_details','admin_order_trace','admin_order_revisions','admin_order_export']),
 ('orders',true,array['assign_order','commerce_admin_quote_order','commerce_admin_quote_direct_order','commerce_admin_submit_order','commerce_admin_submit_direct_order',
  'decide_price_request','admin_decide_order_edit','set_order_status','deliver_order','cancel_order','restore_order','return_order','set_order_note',
  'edit_order','admin_order_reassign','admin_order_change_marketer','personal_return_context','personal_return_submit',
  'order_return_context','order_return_preview','order_return_submit']),
 ('catalogue',false,array['admin_catalogue','admin_product_history']),
 ('catalogue',true,array['commerce_save_product','admin_products_bulk','admin_save_collection','admin_delete_collection']),
 ('teams',false,array['admin_team_directory','admin_team_filters','admin_team_details','team_directory']),
 ('teams',true,array['save_sales_team','staff_assign_marketer']),
 ('orders',false,array['admin_team_filters']),
 ('coverage',false,array['admin_area_coverage_options']),
 ('coverage',true,array['save_delivery_area','save_captain_areas','admin_save_area_coverage']),
 ('stock',false,array['admin_inventory_warehouses','admin_inventory_page','admin_inventory_movements','admin_low_stock_draft','admin_stock_attention']),
 ('stock',true,array['warehouse_inventory','import_warehouse_stock','create_console_warehouse','admin_supply_request_action','admin_save_stock_hold_settings']),
 ('invoices',false,array['inventory_invoice_page','inventory_invoice_details','admin_pending_inventory_invoices']),
 ('invoices',true,array['inventory_invoice_products','inventory_submit_invoice','admin_decide_inventory_invoice']),
 ('transfers',false,array['stock_transfer_page','stock_transfer_details','admin_inventory_page','admin_low_stock_draft']),
 ('transfers',true,array['stock_transfer_action']),
 ('shipping',false,array['admin_shipping_orders','admin_shipping_overview','admin_shipping_coverage','admin_shipping_fees','admin_shipping_settlements','admin_shipping_reassignments']),
 ('shipping',true,array['admin_save_shipping_company','admin_set_fulfillment','admin_record_carrier_settlement','admin_save_shipping_fees',
  'admin_write_off_shipping_order','admin_pay_officer_fees','admin_pay_return_reimbursements','captain_confirm_payment',
  'shipping_deliver','shipping_start_return','shipping_receive_return','shipping_progress']),
 ('finance',false,array['admin_payment_breakdown','admin_captain_payment_accounts']),
 ('finance',true,array['receive_captain_payment','admin_save_captain_payment_account']),
 ('pickups',false,array['earnings_admin_pickups']),
 ('pickups',true,array['earnings_admin_withdrawal','earnings_admin_assign_withdrawal']),
 ('followups',false,array['admin_followups']),
 ('decisions',false,array['admin_decisions','admin_decision_detail']),
 ('decisions',true,array['admin_answer_decision']),
 ('rounds',false,array['admin_rounds']),
 ('rounds',true,array['admin_ack_round']),
 ('versions',false,array['admin_captain_app_versions']),
 ('rewards',false,array['earnings_admin_overview','earnings_admin_statement']),
 ('rewards',true,array['earnings_admin_adjust','earnings_admin_withdrawal','earnings_save_settings']),
 ('profitability',false,array['commerce_sales_results']),
 ('goals',true,array['admin_goal_simulation']),
 ('my-goals',false,array['admin_goal_settings','admin_team_challenges']),
 ('my-goals',true,array['admin_goal_settings_save','admin_team_challenge_cancel','admin_team_challenge_share']),
 ('points',false,array['admin_marketer_programme','admin_club_members','admin_club_member','admin_club_vouchers']),
 ('points',true,array['club_reward_action','admin_club_issue_vouchers','admin_club_voucher_action','admin_club_adjust_points',
  'admin_club_reorder_rewards','admin_club_duplicate_reward','admin_club_archive_reward']),
 ('investments',false,array['invest_admin_overview','invest_admin_deposits','invest_admin_deposit','invest_admin_wallets','invest_admin_statement',
  'invest_admin_transfers','invest_admin_products','invest_admin_product','invest_admin_positions','invest_admin_position','invest_admin_campaigns',
  'invest_admin_campaign','invest_admin_baskets','invest_admin_sales','invest_admin_coverage','invest_admin_settlements','invest_admin_settlement_preview','invest_admin_log']),
 ('investments',true,array['invest_admin_shamcash_decide','invest_admin_cash_deposit','invest_admin_adjust','invest_admin_save_product_terms',
  'invest_admin_close_position','invest_admin_campaign_save','invest_admin_campaign_action','invest_admin_basket_save',
  'invest_admin_sale_attribution','invest_admin_run_settlement']),
 ('settings',false,array['admin_captain_payment_accounts']),
 ('settings',true,array['admin_save_checkout_settings','admin_save_payment_settings','save_captain_areas']),
 ('staff',false,array['admin_user_directory','admin_user_details','admin_captain_payment_accounts']),
 ('staff',true,array['team_directory','staff_prepare','admin_user_update','staff_assign_marketer','staff_recovery_begin','save_captain_areas','admin_save_captain_payment_account']),
 ('peer-stock',false,array['peer_stock_request_page','peer_stock_request_details']),
 ('diagnostics',false,array['diagnostics_directory','diagnostics_details']),
 ('diagnostics',true,array['diagnostics_update'])
) as routes(section,write_required,names) cross join lateral pg_catalog.unnest(names) as name;

create function naturecare_private.console_rpc_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (
  select 1 from naturecare_private.console_rpc_access a
  where pg_catalog.current_setting('request.path',true) = '/rpc/' || a.rpc
    and pg_catalog.current_setting('request.method',true) in ('GET','POST')
    and public.console_can_access(a.section,a.write_required)
 )
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select coalesce(naturecare_private.console_full_admin(),false) or naturecare_private.console_rpc_allowed()
$$;

revoke all on function naturecare_private.console_sections(), naturecare_private.console_valid_grants(text[]),
 naturecare_private.console_invite_grants(text,text[]), naturecare_private.console_full_admin(),
 naturecare_private.console_rpc_allowed() from public,anon,authenticated;

notify pgrst, 'reload schema';
commit;
