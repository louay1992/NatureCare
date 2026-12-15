-- Keep the existing directory's filter, totals and paging. Only derive a tier
-- for the page returned by the ownership-checked read, never for applicants.
alter function public.supervisor_members(uuid,text,text,integer,integer,integer)
  rename to supervisor_members_before_level;
alter function public.supervisor_members_before_level(uuid,text,text,integer,integer,integer)
  set schema naturecare_private;
revoke all on function naturecare_private.supervisor_members_before_level(uuid,text,text,integer,integer,integer)
  from public,anon,authenticated;

create function public.supervisor_members(p_team uuid,p_filter text default 'all',p_search text default null,
  p_days integer default 30,p_limit integer default 30,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare page jsonb := naturecare_private.supervisor_members_before_level(p_team,p_filter,p_search,p_days,p_limit,p_offset);
begin
  return page || jsonb_build_object('rows',coalesce((
    select jsonb_agg(r.body || jsonb_build_object('club_tier',
      case when r.body->>'status' in ('approved','suspended') then
        coalesce(naturecare_private.club_member_level((r.body->>'id')::uuid)#>>'{tier,title}',
          (select t.title from public.marketer_club_tiers t order by t.threshold,t.id limit 1))
      end) order by r.pos)
    from jsonb_array_elements(page->'rows') with ordinality r(body,pos)
  ),'[]'::jsonb));
end $$;

-- Distinguish the rolling achievement window (مستواي) from the redeemable
-- balance. A level has no monetary privileges. Keep the point ledger private.
alter function public.supervisor_member_profile(uuid) rename to supervisor_member_profile_before_level;
alter function public.supervisor_member_profile_before_level(uuid) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_member_profile_before_level(uuid) from public,anon,authenticated;

create function public.supervisor_member_profile(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare profile jsonb := naturecare_private.supervisor_member_profile_before_level(p_member);
  summary jsonb;
begin
  if profile->>'status' in ('approved','suspended') then
    summary := naturecare_private.club_member_summary(p_member);
    return profile || jsonb_build_object(
      'last_order',(select max(o.created_at) from public.orders o where o.membership_id=p_member
        and o.origin_team_id=(profile->>'team_id')::uuid and o.seller_role='marketer'),
      'club',jsonb_build_object('level_days',summary->'level_days','level_points',summary->'level_points',
        'available',summary->'available','tiers',coalesce((select jsonb_agg(jsonb_build_object(
          'id',t.id,'title',t.title,'threshold',t.threshold) order by t.threshold,t.id)
          from public.marketer_club_tiers t),'[]'::jsonb)));
  end if;
  return profile;
end $$;

-- Read-only counterpart of طلباتي for one membership. Check the team on each
-- page, including owner changes and transfer between a supervisor's own teams.
-- Neither the marketer's profit nor customer contact/address are exposed here.
create function public.supervisor_member_orders(p_team uuid,p_member uuid,p_group text default 'all',
  p_search text default '',p_before timestamptz default null,p_before_id uuid default null,
  p_days integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team);
  q text := lower(translate(btrim(coalesce(p_search,'')),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'));
  doc jsonb;
begin
  if not exists(select 1 from public.marketer_memberships m where m.id=p_member
    and m.team_id=t.id and m.status in ('approved','suspended')) then
    raise exception 'طلبات هذه العضوية غير متاحة في الفريق';
  end if;
  if p_group is null or p_group not in ('all','follow','stock','active','done','cancelled','returned')
    or p_days is null or p_days not in (0,7,30,90) or length(q)>100
    or (p_before is null)<>(p_before_id is null) then
    raise exception 'راجعي خيارات البحث والتصفية';
  end if;
  with base as materialized (
    select o.id,o.created_at,
      case when o.status in ('new','no_answer','closed','other') then 'follow'
           when o.status in ('assigned','in_delivery') then 'active'
           when o.status='delivered' then 'done'
           when o.status='cancelled' then 'cancelled'
           when o.status='returned' then 'returned' end bucket,
      (o.status in ('new','assigned') and exists(
        select 1 from naturecare_private.stock_holds_open h where h.order_id=o.id)) waiting
    from public.orders o
    where o.origin_team_id=t.id and o.membership_id=p_member and o.seller_role='marketer'
      and (p_days=0 or o.created_at >= statement_timestamp()-make_interval(days=>p_days))
      and (q='' or strpos(lower(o.customer_name),q)>0 or strpos(o.customer_phone,q)>0
        or strpos(o.order_no::text,q)>0)
  ), filtered as (
    select * from base b where p_group='all' or b.bucket=p_group or (p_group='stock' and b.waiting)
  ), page as (
    select * from filtered where p_before is null or (created_at,id)<(p_before,p_before_id)
    order by created_at desc,id desc limit 31
  )
  select jsonb_build_object(
    'count',(select count(*) from filtered),
    'counts',(select jsonb_build_object('all',count(*),'follow',count(*) filter(where bucket='follow'),
      'stock',count(*) filter(where waiting),'active',count(*) filter(where bucket='active'),
      'done',count(*) filter(where bucket='done'),'returned',count(*) filter(where bucket='returned'),
      'cancelled',count(*) filter(where bucket='cancelled')) from base),
    'more',(select count(*)>30 from page),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
        'id',o.id,'order_no',o.order_no,'customer',o.customer_name,'status',o.status,
        'total',o.total,'items_total',o.items_total,'created_at',o.created_at,'status_at',o.status_at,
        'delivered_at',o.delivered_at,'province',v.name,'area',d.name,'waiting',p.waiting,
        'shipping',case when o.fulfillment_type='shipping' then jsonb_build_object(
          'stage',o.shipping_stage,'returned_unclaimed',o.shipping_stage='return_received',
          'reassigned',o.shipping_stage='reassigned') end,
        'items',coalesce((select jsonb_agg(jsonb_build_object('name',prod.name,'qty',i.qty,'returned',i.wallet_returned_qty)
            order by prod.name,i.id) from public.order_items i join public.products prod on prod.id=i.product_id
            where i.order_id=o.id),'[]'::jsonb))
        order by o.created_at desc,o.id desc)
      from (select * from page order by created_at desc,id desc limit 30) p
      join public.orders o on o.id=p.id
      left join public.delivery_provinces v on v.id=o.province_id
      left join public.delivery_areas d on d.id=o.area_id),'[]'::jsonb)
  ) into doc;
  return doc;
end $$;

revoke all on function public.supervisor_member_profile(uuid),
  public.supervisor_members(uuid,text,text,integer,integer,integer),
  public.supervisor_member_orders(uuid,uuid,text,text,timestamptz,uuid,integer) from public,anon;
grant execute on function public.supervisor_member_profile(uuid),
  public.supervisor_members(uuid,text,text,integer,integer,integer),
  public.supervisor_member_orders(uuid,uuid,text,text,timestamptz,uuid,integer) to authenticated;
notify pgrst,'reload schema';
