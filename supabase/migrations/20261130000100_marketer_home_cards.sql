create table public.marketer_home_cards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 72),
  description text not null default '' check (char_length(description) <= 140),
  image_url text not null check (
    char_length(image_url) <= 2048 and
    image_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$'
  ),
  target_type text not null default 'none',
  target_value text not null default '',
  position integer not null default 0 check (position between 0 and 999),
  published boolean not null default false,
  constraint marketer_home_card_destination check (
    (target_type = 'none' and target_value = '') or
    (target_type = 'section' and target_value in ('products','orders','account','cart')) or
    (target_type in ('product','category') and target_value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') or
    (target_type = 'web' and char_length(target_value) <= 2048 and
      target_value ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$')
  )
);
alter table public.marketer_home_cards enable row level security;
revoke all on table public.marketer_home_cards from public, anon, authenticated;
grant select, insert, update on table public.marketer_home_cards to authenticated;

create policy marketer_home_cards_admin on public.marketer_home_cards
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy subscription_required on public.marketer_home_cards
  as restrictive for all to authenticated
  using ((select public.subscription_is_current()))
  with check ((select public.subscription_is_current()));

create policy owner_runtime_required on public.marketer_home_cards
  as restrictive for all to authenticated
  using ((select public.owner_runtime_available()))
  with check ((select public.owner_runtime_available()));

create index marketer_home_cards_published_order on public.marketer_home_cards(position, id) where published;
create trigger commerce_audit after insert or update on public.marketer_home_cards
  for each row execute function naturecare_private.audit_commerce_change();

create function public.marketer_home_card_feed()
returns table (id uuid, name text, description text, image_url text, target_type text, target_value text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.description, c.image_url, c.target_type, c.target_value
  from public.marketer_home_cards c
  where c.published and (select naturecare_private.member_id()) is not null
  order by c.position, c.id
  limit 12
$$;
revoke all on function public.marketer_home_card_feed() from public, anon;
grant execute on function public.marketer_home_card_feed() to authenticated;
