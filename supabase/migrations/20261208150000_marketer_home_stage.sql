-- The home stage: one fixed-size card that turns through the marketer's chosen panels.
-- Fifteen panels can be chosen, in order, and «الأهم أولاً» (smart_order) lets an urgent panel lead.
begin;
alter table naturecare_private.marketer_home_preferences drop constraint marketer_home_preferences_cards_check;
alter table naturecare_private.marketer_home_preferences add constraint marketer_home_preferences_cards_check
  check (cardinality(cards)<=15 and cards <@ array['tracking','orders','sales','goal','balance','points','rewards',
    'campaigns','deals','pickup','bestseller','repeat','occasion','invest','arrivals']::text[]);
alter table naturecare_private.marketer_home_preferences add column smart_order boolean not null default true;

-- Development stage (no live marketers yet): saved layouts gain the new panels after the ones already chosen.
update naturecare_private.marketer_home_preferences p set cards = p.cards || array(
  select k from unnest(array['points','rewards','campaigns','deals','pickup','bestseller','repeat','occasion',
    'invest','arrivals']::text[]) with ordinality as n(k,i) where not (k = any(p.cards)) order by i);

create or replace function public.marketer_home_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  return coalesce((select jsonb_build_object('cards',cards,'goal',monthly_deliveries,'smart',smart_order)
    from naturecare_private.marketer_home_preferences where membership_id=member),
    jsonb_build_object('cards',array['tracking','orders','sales','balance','points','rewards','campaigns','deals',
      'pickup','bestseller','repeat','occasion','invest','arrivals'],'goal',null,'smart',true));
end $$;

create function public.marketer_save_home_layout(p_cards text[], p_goal integer, p_smart boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_cards is null or array_position(p_cards, null) is not null
    or cardinality(p_cards) <> (select count(distinct k) from unnest(p_cards) k)
  then raise exception 'راجعي اختيار البطاقات'; end if;
  insert into naturecare_private.marketer_home_preferences(membership_id,cards,monthly_deliveries,smart_order)
  values(member,p_cards,p_goal,coalesce(p_smart,true))
  on conflict (membership_id) do update set cards=excluded.cards, monthly_deliveries=excluded.monthly_deliveries,
    smart_order=excluded.smart_order;
end $$;

revoke all on function public.marketer_save_home_layout(text[],integer,boolean) from public, anon;
grant execute on function public.marketer_save_home_layout(text[],integer,boolean) to authenticated;
commit;
