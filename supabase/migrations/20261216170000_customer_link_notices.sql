-- The customer app, phase 3: a new customer from the seller's link is announced (owner, 16 December 2026:
-- «لازم يصل إشعار للمشرفة وللمسوقة بأنه زبون جديد من الرابط»).
--
-- When a customer links herself to a store she was never linked to before, the seller hears of it once: a marketer in
-- her notices (it opens her showcase), and her team's supervisor in the leader notices. A supervisor selling from her
-- own store hears of it once, as the seller. Linking again to the same store, or coming back to it after a switch,
-- announces nothing.

create function naturecare_private.customer_link_notify(p_customer uuid, p_store uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  link public.customer_links; s public.seller_stores; seller jsonb; who text; m public.marketer_memberships; sup uuid;
begin
  select * into link from public.customer_links where customer_id = p_customer and store_id = p_store and ended_at is null;
  if link.id is null or exists (select 1 from public.customer_links where customer_id = p_customer and store_id = p_store
    and id <> link.id) then return; end if;
  select * into s from public.seller_stores where id = p_store;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return; end if;
  select coalesce(nullif(pg_catalog.btrim(a.name), ''), 'زبون') into who from public.customer_accounts a where a.id = p_customer;
  if seller ? 'member' then
    select * into m from public.marketer_memberships where id = (seller ->> 'member')::uuid;
    insert into naturecare_private.marketer_notices(member_id, kind, title, body, target)
    values (m.id, 'system', 'زبون جديد في معرضكِ', who || ' انضم إلى معرضكِ من رابطكِ.', 'showcase');
    select t.supervisor_auth_id into sup from public.sales_teams t where t.id = m.team_id and t.active;
    perform naturecare_private.leader_notify(sup, 'customer_joined', 'زبون جديد في فريقكِ',
      who || ' انضم إلى معرض المسوّقة ' || m.name || ' من رابطها.', m.team_id, link.id, null, 'customer-joined:' || link.id);
  else
    perform naturecare_private.leader_notify(s.seller_auth_id, 'customer_joined', 'زبون جديد في معرضكِ',
      who || ' انضم إلى معرضكِ من رابطكِ.', null, link.id, null, 'customer-joined:' || link.id);
  end if;
end $$;
revoke all on function naturecare_private.customer_link_notify(uuid, uuid) from public, anon, authenticated;

do $$
declare
  src text := pg_get_functiondef('public.customer_link(text, boolean)'::regprocedure);
  anchor constant text := 'insert into public.customer_links(customer_id, store_id) values (me, target);';
begin
  if (length(src) - length(replace(src, anchor, ''))) / length(anchor) <> 1 then
    raise exception 'customer_link: the link insert is not found exactly once';
  end if;
  execute replace(src, anchor, anchor || E'\n  perform naturecare_private.customer_link_notify(me, target);');
end $$;
