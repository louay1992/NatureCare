-- Keep the generic message and notification=1 for older apps. The only additional
-- field sent to the phone is the notice UUID, never the order or the team. This
-- replaces the existing trigger function and does not install a second trigger.
create or replace function naturecare_private.push_supervisor_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; sec text; sale uuid; pickup uuid; dest text := '/marketer.html?notification=1';
begin
  if not exists (select from public.supervisor_tracking_push_targets(new.user_id))
      or not naturecare_private.supervisor_notice_visible(new,new.user_id) then return null; end if;
  select value into u from public.push_config where key='fn_url';
  select value into sec from public.push_config where key='push_secret';
  if u is null or sec is null then return null; end if;
  if not new.sensitive then
    if new.kind='order' then
      select o.id into sale from public.orders o where o.id=new.order_id
        and naturecare_private.supervisor_owns_sale(o,new.user_id);
    elsif new.kind in ('follow_up','escalation_reply') and new.order_id is not null and new.team_id is not null then
      dest:=dest||'&team_notice='||new.id;
    elsif new.kind='pickup' then
      pickup:=new.ref_id;
    elsif new.kind='club_tier' then
      dest:=dest||'&club=goals'||coalesce((select '&celebrate='||u.tier_id
        from naturecare_private.supervisor_tier_ups u where u.user_id=new.user_id
          and new.dedupe_key='supervisor-tier:'||u.id),'');
    elsif new.kind='product' and new.ref_id is not null then
      dest:=dest||'&product='||new.ref_id||coalesce('&province='||new.province_id,'');
    end if;
  end if;
  perform net.http_post(url:=u,
    body:=jsonb_strip_nulls(jsonb_build_object('supervisor_user',new.user_id,'order_id',sale,
      'pickup_id',pickup,'tag','supervisor-'||coalesce(sale,pickup,new.id),'url',dest,
      'title','مشرفة NatureCare','body',case when sale is not null then 'تحديث على طلبكِ'
        when pickup is not null then 'تحديث على طلب القبض' else 'لديكِ إشعار جديد' end)),
    headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
  return null;
exception when others then
  -- Network failures must never roll back a sale, payout or membership.
  return null;
end $$;
revoke all on function naturecare_private.push_supervisor_notice() from public, anon, authenticated;

-- A tap is a request to resolve the current destination, not evidence of access.
-- Bind it to the signed-in supervisor, phone, current team and original order.
-- The detail screen independently reads supervisor_order_detail under my_team.
create function public.supervisor_follow_destination(p_notice uuid, p_installation uuid, p_binding uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('team',n.team_id,'record',o.id)
  from naturecare_private.leader_notices n
  join public.orders o on o.id=n.order_id and o.origin_team_id=n.team_id and o.seller_role='marketer'
  join public.native_push_devices d on d.user_id=n.user_id and d.app_scope='supervisor'
    and d.enabled and d.installation_id=p_installation and d.binding_id=p_binding
  where n.id=p_notice and not n.sensitive and n.kind in ('follow_up','escalation_reply')
    and n.user_id=auth.uid() and naturecare_private.supervisor_notice_visible(n,naturecare_private.supervisor_storefront_user())
$$;
revoke all on function public.supervisor_follow_destination(uuid,uuid,uuid) from public,anon;
grant execute on function public.supervisor_follow_destination(uuid,uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
