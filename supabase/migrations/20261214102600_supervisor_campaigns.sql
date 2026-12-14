-- The catalogue uses the active primary team chosen by checkout. Revalidate
-- the order's actual origin team when the capital snapshot is written. Never
-- union campaigns across teams or recalculate an old line at delivery.
create function naturecare_private.club_campaigns_for_team(p_product uuid,p_team uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,
    'extra_points',c.extra_points,'ends_at',c.ends_at) order by c.id),'[]'::jsonb)
  from public.marketer_point_campaigns c
  where p_team is not null and c.active and c.starts_at<=now() and c.ends_at>now()
    and (c.team_id is null or c.team_id=p_team)
    and (c.product_id=p_product or exists(select from public.product_collection_items i
      where i.collection_id=c.collection_id and i.product_id=p_product))
$$;
revoke all on function naturecare_private.club_campaigns_for_team(uuid,uuid) from public, anon, authenticated;

create or replace function naturecare_private.club_campaigns(p_product uuid,p_member uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select naturecare_private.club_campaigns_for_team(p_product,
    (select team_id from public.marketer_memberships where id=p_member))
$$;

create or replace function public.commerce_catalog_before_rankings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb:=public.commerce_catalog_before_club(); member uuid:=naturecare_private.member_id(); team uuid;
begin
  if member is null then
    team:=(naturecare_private.supervisor_sale_team()).id;
  else
    select m.team_id into team from public.marketer_memberships m where m.id=member;
  end if;
  return doc||jsonb_build_object('products',coalesce((select jsonb_agg(p||jsonb_build_object(
    'point_campaigns',naturecare_private.club_campaigns_for_team((p->>'id')::uuid,team)))
    from jsonb_array_elements(doc->'products') p),'[]'));
end $$;

create or replace function naturecare_private.club_snapshot_campaigns() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid; sale public.orders;
begin
  select i.product_id into pid from public.order_items i where i.id=new.item_id;
  select o.* into sale from public.orders o join public.order_items i on o.id=i.order_id where i.id=new.item_id;
  if sale.membership_id is not null then
    new.club_campaigns:=naturecare_private.club_campaigns(pid,sale.membership_id);
  elsif naturecare_private.supervisor_owns_sale(sale,sale.seller_auth_id) then
    new.club_campaigns:=naturecare_private.club_campaigns_for_team(pid,sale.origin_team_id);
  else return new; end if;
  select coalesce(sum((x->>'extra_points')::int),0) into new.club_bonus_points
    from jsonb_array_elements(new.club_campaigns) x;
  new.marketer_points:=new.marketer_points+new.club_bonus_points;
  return new;
end $$;

-- Existing aggregate opens/clicks include the storefront variant. Neither
-- the device nor the client-supplied owner may select a different account.
alter table naturecare_private.marketer_card_events
  alter column member_id drop not null,
  add column supervisor_auth_id uuid references auth.users(id) on delete cascade,
  add constraint marketer_card_event_owner check (num_nonnulls(member_id,supervisor_auth_id)=1);

create or replace function public.marketer_card_event(p_id uuid,p_card uuid,p_kind text,p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid;
begin
  if p_id is null or p_owner is distinct from public.current_business_auth_id()
    or p_kind is null or p_kind not in ('open','click') then return; end if;
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then return; end if;
  end if;
  if not exists(select 1 from naturecare_private.marketer_live_cards() where id=p_card) then return; end if;
  insert into naturecare_private.marketer_card_events(id,member_id,supervisor_auth_id,card_id,kind)
    values(p_id,member,me,p_card,p_kind) on conflict(id) do nothing;
end $$;
notify pgrst, 'reload schema';
