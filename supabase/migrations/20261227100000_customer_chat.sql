-- Customer chat (docs/customer-chat-contract.md): a person-to-person conversation between a customer and the seller
-- whose store she is linked to. Off until the owner turns it on (customer_chat_settings.enabled, default false); while
-- it is off every function answers {"ok":false,"code":"off"} and no chat topic can be joined.
-- Rollback: docs/verification/customer-chat-rollback.sql.
--
-- 1. Private tables, row-level security on and no policy: only the functions below read or write them.
--    - customer_chat_inboxes: one per auth user, a random topic id, a generation and the inbox sequence. The topic is
--      chat:<inbox id>:<generation>; the sequence is the `revision` of every signal on it.
--    - customer_chat_rooms: one per (customer, store, seller): a store that changes hands starts a new room.
--    - customer_chat_messages: a message and its product card are one row, unique per sender and key.
-- 2. Seven functions for the apps (customer_chat_sync, _page, _send, _read; seller_chat_inbox, _room, _send, _read), all
--    security definer and for `authenticated` only. Explained refusals are {"ok":false,"code":…}; a caller with no right
--    to what she names gets 42501, whether it exists or not.
-- 3. The `chat` branch of public.live_topic_allowed(): the caller's own current inbox and generation, chat on (the
--    setting and live_on('chat')), and still a customer session or a seller whose access is current. Every other family
--    keeps the body of 20261224040000 unchanged.
-- 4. Signals through live_enqueue in the sending transaction, {kind, id, revision} only: `message` and `read` name the
--    room, `access` names nothing (read again in full; the topic may have changed). A rolled-back write sends nothing.
-- 5. Cut-offs, by triggers: a link that ends, a store paused, closed or handed to another seller, a customer account
--    blocked, a seller's membership that ends. The side that loses the room hears `access` on its old topic and moves
--    to a new generation, so a channel joined before goes quiet; the other side hears `access` and reads again.
-- 6. Product cards come from the store's own published read (public.customer_store): its name, picture, option and the
--    price customers pay there. The ids a client sends are only looked up, and no company price or margin is ever read.
--
-- Locks. A send takes, in this order: the customer's active link row (share), the store row (share), the room row
-- (update), then the two inbox rows ordered by user id (update). A read mark takes the link and store rows the same way,
-- then the room, then the inboxes in the same order. A cut-off trigger holds the row that changed (link, store, account
-- or membership) and then takes every inbox row it touches in one statement, ordered by user id, never a room. The
-- tables the triggers and foreign keys hang on are taken first, each with a wait so short that all six together stay under
-- deadlock_timeout (1 s): when a sale is in the way it is this migration that gives up with nothing changed, and it can simply be run again.

do $$
begin
  set local lock_timeout = '130ms';
  lock table public.customer_accounts, public.seller_stores, public.customer_links, public.marketer_memberships,
    public.sales_teams, public.marketers in share row exclusive mode;
end $$;

create table naturecare_private.customer_chat_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  notify boolean not null default false,
  updated_at timestamptz not null default pg_catalog.now()
);
insert into naturecare_private.customer_chat_settings(singleton) values (true);

create table naturecare_private.customer_chat_inboxes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  generation bigint not null default 1 check (generation between 1 and 999999999999999999),
  seq bigint not null default 0 check (seq >= 0),
  -- The seq of the last access change: what was read before it is not brought up to date by a delta.
  access_seq bigint not null default 0 check (access_seq >= 0)
);

create table naturecare_private.customer_chat_rooms (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  seller_auth_id uuid not null references auth.users(id) on delete cascade,
  seq bigint not null default 0,
  customer_read bigint not null default 0,
  seller_read bigint not null default 0,
  -- The inbox sequence of the last change each side saw of this room, for the inbox deltas.
  customer_rev bigint not null default 0,
  seller_rev bigint not null default 0,
  last_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  unique (customer_id, store_id, seller_auth_id)
);
create index customer_chat_rooms_seller on naturecare_private.customer_chat_rooms(seller_auth_id, last_at desc, id desc);
create index customer_chat_rooms_store on naturecare_private.customer_chat_rooms(store_id);

create table naturecare_private.customer_chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references naturecare_private.customer_chat_rooms(id) on delete cascade,
  seq bigint not null,
  sender text not null check (sender in ('customer', 'seller')),
  sender_user uuid not null,
  key uuid not null,
  digest text not null,
  body text not null check (char_length(body) <= 1000),
  product jsonb check (product is null or pg_catalog.jsonb_typeof(product) = 'object'),
  reply_to uuid references naturecare_private.customer_chat_messages(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  unique (room_id, seq),
  unique (sender_user, key)
);
create index customer_chat_messages_sender on naturecare_private.customer_chat_messages(room_id, sender, seq);
create index customer_chat_messages_rate on naturecare_private.customer_chat_messages(room_id, sender_user, created_at);
create index customer_chat_messages_reply on naturecare_private.customer_chat_messages(reply_to) where reply_to is not null;

alter table naturecare_private.customer_chat_settings enable row level security;
alter table naturecare_private.customer_chat_inboxes enable row level security;
alter table naturecare_private.customer_chat_rooms enable row level security;
alter table naturecare_private.customer_chat_messages enable row level security;
revoke all on naturecare_private.customer_chat_settings, naturecare_private.customer_chat_inboxes,
  naturecare_private.customer_chat_rooms, naturecare_private.customer_chat_messages from public, anon, authenticated;

-- ------------------------------------------------------------------ helpers (none callable by clients)
create function naturecare_private.customer_chat_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from naturecare_private.customer_chat_settings), false)
$$;

-- Whether signals go out: the feature, the family switch and the transaction's own switch.
create function naturecare_private.customer_chat_live() returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.customer_chat_on() and naturecare_private.live_on('chat') and not naturecare_private.live_signals_off()
$$;

-- Her inbox, made on first use. The insert takes no lock on a row that already exists.
create function naturecare_private.customer_chat_inbox(p_user uuid) returns naturecare_private.customer_chat_inboxes
language plpgsql volatile security definer set search_path = '' as $$
declare b naturecare_private.customer_chat_inboxes;
begin
  insert into naturecare_private.customer_chat_inboxes(user_id) values (p_user) on conflict (user_id) do nothing;
  select * into strict b from naturecare_private.customer_chat_inboxes where user_id = p_user;
  return b;
end $$;

create function naturecare_private.customer_chat_topic(p_box naturecare_private.customer_chat_inboxes) returns text
language sql immutable set search_path = '' as $$
  select 'chat:' || p_box.id::text || ':' || p_box.generation::text
$$;

-- The store of the seller behind this session, when her access is current: an approved marketer, or a supervisor (or a
-- manager with a sales profile) whose storefront is on. Never an administrator, a captain or a subscription owner.
create function naturecare_private.customer_chat_seller_store() returns uuid
language sql stable security definer set search_path = '' as $$
  select st.id from public.seller_stores st
  where st.seller_auth_id = naturecare_private.sales_actor() and naturecare_private.store_seller(st.seller_auth_id) is not null
$$;

create function naturecare_private.customer_chat_seller_required() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare s uuid := naturecare_private.customer_chat_seller_store();
begin
  if s is null then raise exception 'SELLER_REQUIRED' using errcode = '42501', detail = 'المحادثات لصاحبة المعرض فقط.'; end if;
  return s;
end $$;

create function naturecare_private.customer_chat_store_json(p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name, 'photo', s.photo_path,
    'reply_hours', s.reply_hours)
  from public.seller_stores s where s.id = p_store
$$;

-- Why a room cannot take a message now (null: it can). The same answer for both sides.
create function naturecare_private.customer_chat_why(p_room naturecare_private.customer_chat_rooms) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.customer_links l where l.customer_id = p_room.customer_id
        and l.store_id = p_room.store_id and l.ended_at is null)
      or st.seller_auth_id is distinct from p_room.seller_auth_id
      or a.status is distinct from 'active' then 'unlinked'
    when coalesce(naturecare_private.store_public(st.id) ->> 'status', 'closed') <> 'open' then 'store_closed'
  end
  from (select 1) one
  left join public.seller_stores st on st.id = p_room.store_id
  left join public.customer_accounts a on a.id = p_room.customer_id
$$;

-- Whether the seller still sees the room: her room, of her store as it is now, with the customer linked to it.
create function naturecare_private.customer_chat_seller_sees(p_room naturecare_private.customer_chat_rooms) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seller_stores st
      join public.customer_links l on l.store_id = st.id and l.customer_id = p_room.customer_id and l.ended_at is null
      join public.customer_accounts a on a.id = p_room.customer_id and a.status = 'active'
    where st.id = p_room.store_id and st.seller_auth_id = p_room.seller_auth_id)
    and naturecare_private.store_seller(p_room.seller_auth_id) is not null
$$;

-- Some cards of a store, read the way the store read (customer_store, 20261224024000) reads them all: its own status
-- answers (not_found, closed, paused) when it is not open, else {"status":"open","products":[the cards of p_ids it
-- shows],"offers":[its offers on them]}. The same catalogue function, price lines, cards and offer checks, for the
-- named cards and their families only, so a price or a visibility rule cannot differ from the store read and one card
-- does not cost the whole store. A gift offer whose gift is not among p_ids is left out of `offers`.
create function naturecare_private.store_products_of(p_code text, p_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.seller_stores; sc public.seller_showcases; seller jsonb; catalog jsonb; lines jsonb; hidden jsonb;
  products jsonb; ids jsonb; arrangement jsonb; offers jsonb; checks jsonb; hidden_offers jsonb;
  not_found constant jsonb := '{"status":"not_found"}';
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then return not_found; end if;
  select * into s from public.seller_stores where code = p_code;
  if s.id is null or s.published_revision = 0 then return not_found; end if;
  select * into sc from public.seller_showcases where store_id = s.id;
  if sc.store_id is null or sc.published is null then return not_found; end if;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return '{"status":"closed"}'; end if;
  if s.status = 'paused' then
    return pg_catalog.jsonb_build_object('status', 'paused', 'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name));
  end if;
  if s.status <> 'active' then return not_found; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return '{"status":"open","products":[],"offers":[]}'::jsonb; end if;

  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), (seller ->> 'member')::uuid, (seller ->> 'supervisor')::uuid);
  catalog := naturecare_private.storefront_catalog_of(array(select p.id from public.products p
    where sc.prices ? p.id::text and coalesce(p.family_id, p.id) = any(p_ids)));
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();

  arrangement := sc.published;
  hidden := coalesce(arrangement -> 'hidden', '[]'::jsonb);
  hidden_offers := coalesce(arrangement -> 'hidden_offers', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(catalog, sc.prices, sc.prices, hidden, hidden, true);
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.store_card(card, l, hidden_offers) order by n), '[]'::jsonb)
    into products
  from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'products', '[]'::jsonb)) with ordinality x(card, n)
  join pg_catalog.jsonb_array_elements(lines) l on l ->> 'id' = card ->> 'id'
  where (l ->> 'live')::boolean and (card ->> 'id')::uuid = any(p_ids);
  select coalesce(pg_catalog.jsonb_agg(p -> 'id'), '[]'::jsonb) into ids from pg_catalog.jsonb_array_elements(products) p;
  checks := naturecare_private.showcase_offer_checks(arrangement -> 'offers', lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind',
      'product_id', o -> 'product_id', 'discount_type', o -> 'discount_type', 'discount_value', o -> 'discount_value',
      'buy_qty', o -> 'buy_qty', 'gift_product_id', o -> 'gift_product_id', 'gift_qty', o -> 'gift_qty', 'ends_at', o -> 'ends_at',
      'offer_price', c -> 'offer_price', 'pieces', c -> 'pieces')) order by n), '[]'::jsonb) into offers
  from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'offers', '[]'::jsonb)) with ordinality x(o, n)
  join pg_catalog.jsonb_array_elements(checks) c on c ->> 'id' = o ->> 'id'
  where c ->> 'status' in ('ok', 'needs_order_profit') and ids @> pg_catalog.jsonb_build_array(o -> 'product_id')
    and (o ->> 'gift_product_id' is null or ids @> pg_catalog.jsonb_build_array(o -> 'gift_product_id'));
  return pg_catalog.jsonb_build_object('status', 'open', 'products', products, 'offers', offers);
end $$;

-- The products of a store as its customers see them now, or null when it is not open. Each price is what she pays:
-- after the seller's live discount on that product (the first of her offers of kind discount that has not ended, as the
-- app picks it), cut as naturecare_private.showcase_cut cuts it and never below 0, on the product and on each option.
create function naturecare_private.customer_chat_products(p_store uuid, p_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb;
begin
  r := naturecare_private.store_products_of((select code from public.seller_stores where id = p_store), p_ids);
  if r ->> 'status' is distinct from 'open' then return null; end if;
  return coalesce((select pg_catalog.jsonb_agg(case when d.o is null then p else p
        || pg_catalog.jsonb_build_object('price', naturecare_private.customer_chat_after(d.o, p -> 'price'),
          'options', coalesce((select pg_catalog.jsonb_agg(x || pg_catalog.jsonb_build_object('price',
              naturecare_private.customer_chat_after(d.o, x -> 'price')) order by k)
            from pg_catalog.jsonb_array_elements(coalesce(p -> 'options', '[]'::jsonb)) with ordinality y(x, k)), '[]'::jsonb))
      end order by n)
    from pg_catalog.jsonb_array_elements(coalesce(r -> 'products', '[]'::jsonb)) with ordinality z(p, n)
    left join lateral (select o from pg_catalog.jsonb_array_elements(coalesce(r -> 'offers', '[]'::jsonb)) with ordinality w(o, m)
      where o ->> 'product_id' = p ->> 'id' and o ->> 'kind' = 'discount'
        and (o ->> 'ends_at' is null or (o ->> 'ends_at')::timestamptz > pg_catalog.now())
      order by m limit 1) d on true), '[]'::jsonb);
end $$;

-- A price after one discount offer, as the store cuts it; null stays null.
create function naturecare_private.customer_chat_after(p_offer jsonb, p_price jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_price is null or p_price = 'null'::jsonb then p_price
    else pg_catalog.to_jsonb(greatest(0, (p_price #>> '{}')::numeric
      - naturecare_private.showcase_cut(p_offer, (p_price #>> '{}')::numeric))) end
$$;

-- One product (and option) in a store's products: {name, option, image, price, from, available}; {"option_missing":
-- true} when the option is not shown there; null when the product is not.
create function naturecare_private.customer_chat_card(p_products jsonb, p_product text, p_option text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare p jsonb; o jsonb;
begin
  if p_products is null or p_product is null then return null; end if;
  select x into p from pg_catalog.jsonb_array_elements(p_products) x where x ->> 'id' = p_product limit 1;
  if p is null then return null; end if;
  if p_option is not null then
    select y into o from pg_catalog.jsonb_array_elements(coalesce(p -> 'options', '[]'::jsonb)) y where y ->> 'id' = p_option limit 1;
    if o is null then return '{"option_missing":true}'::jsonb; end if;
  end if;
  return pg_catalog.jsonb_build_object('name', p ->> 'name', 'option', o ->> 'value',
    'image', coalesce(o -> 'media' -> 0 ->> 'url', p -> 'media' -> 0 ->> 'url'),
    'price', coalesce((o ->> 'price')::numeric, (p ->> 'price')::numeric),
    'from', o is null and (select count(distinct y ->> 'price') from pg_catalog.jsonb_array_elements(coalesce(p -> 'options', '[]'::jsonb)) y) > 1,
    'available', coalesce(((coalesce(o, p)) ->> 'available')::boolean, true));
end $$;

-- What the sender means by p_product: {"product_id", "option_id"}, ids only. 'gone' / 'option' for a refusal.
create function naturecare_private.customer_chat_snapshot(p_products jsonb, p_product jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  id_text constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  pid text; oid text; card jsonb;
begin
  if p_product is null or p_product = 'null'::jsonb then return null; end if;
  if pg_catalog.jsonb_typeof(p_product) <> 'object' then return '{"refused":"product_gone"}'::jsonb; end if;
  pid := p_product ->> 'product_id';
  oid := case when p_product -> 'option_id' is null or p_product -> 'option_id' = 'null'::jsonb then null else p_product ->> 'option_id' end;
  if coalesce(pid, '') !~ id_text or (oid is not null and oid !~ id_text) then return '{"refused":"product_gone"}'::jsonb; end if;
  card := naturecare_private.customer_chat_card(p_products, pid, oid);
  if card is null then return '{"refused":"product_gone"}'::jsonb; end if;
  if card ? 'option_missing' then return '{"refused":"option_gone"}'::jsonb; end if;
  return pg_catalog.jsonb_build_object('product_id', pid, 'option_id', oid, 'name', card -> 'name', 'option', card -> 'option',
    'image', card -> 'image', 'price', card -> 'price', 'from', card -> 'from');
end $$;

-- A message as one side reads it. `now` is worked out from the store's products of this moment.
create function naturecare_private.customer_chat_message_json(p_m naturecare_private.customer_chat_messages, p_side text,
  p_products jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_messages; card jsonb; now_state jsonb; reply jsonb;
begin
  if p_m.reply_to is not null then
    select * into r from naturecare_private.customer_chat_messages where id = p_m.reply_to and room_id = p_m.room_id;
    if r.id is not null then
      reply := pg_catalog.jsonb_build_object('id', r.id, 'mine', r.sender = p_side, 'body', pg_catalog.left(r.body, 120),
        'product', r.product ->> 'name');
    end if;
  end if;
  if p_m.product is not null then
    card := naturecare_private.customer_chat_card(p_products, p_m.product ->> 'product_id', p_m.product ->> 'option_id');
    now_state := case when card is null or card ? 'option_missing' then '{"state":"hidden","price":null}'::jsonb
      else pg_catalog.jsonb_build_object('state', case when (card ->> 'available')::boolean then 'available' else 'sold_out' end,
        'price', card -> 'price') end;
  end if;
  return pg_catalog.jsonb_build_object('id', p_m.id, 'seq', p_m.seq, 'mine', p_m.sender = p_side, 'at', p_m.created_at,
      'body', p_m.body, 'reply', reply,
      'product', case when p_m.product is null then null else p_m.product || pg_catalog.jsonb_build_object('now', now_state) end)
    || case when p_m.sender = p_side then pg_catalog.jsonb_build_object('key', p_m.key) else '{}'::jsonb end;
end $$;

-- What one side has not read: the other side's messages after her mark.
create function naturecare_private.customer_chat_unread(p_room naturecare_private.customer_chat_rooms, p_side text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from naturecare_private.customer_chat_messages m
  where m.room_id = p_room.id and m.sender <> p_side
    and m.seq > case p_side when 'customer' then p_room.customer_read else p_room.seller_read end
$$;

create function naturecare_private.customer_chat_room_json(p_room naturecare_private.customer_chat_rooms, p_side text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare why text := naturecare_private.customer_chat_why(p_room); last naturecare_private.customer_chat_messages; r jsonb;
begin
  r := pg_catalog.jsonb_build_object('id', p_room.id, 'seq', p_room.seq,
    'unread', naturecare_private.customer_chat_unread(p_room, p_side),
    'peer_read', case p_side when 'customer' then p_room.seller_read else p_room.customer_read end,
    'my_read', case p_side when 'customer' then p_room.customer_read else p_room.seller_read end,
    'can_send', why is null, 'why', why);
  if p_side = 'seller' then
    select * into last from naturecare_private.customer_chat_messages where room_id = p_room.id order by seq desc limit 1;
    r := r || pg_catalog.jsonb_build_object('name', (select a.name from public.customer_accounts a where a.id = p_room.customer_id),
      'at', p_room.last_at,
      'last', case when last.id is null then null else pg_catalog.jsonb_build_object('mine', last.sender = 'seller',
        'body', pg_catalog.left(last.body, 120), 'product', last.product ->> 'name') end);
  end if;
  return r;
end $$;

-- A room's messages for one side: the changes after p_after (delta), a page before p_before, or the newest p_limit.
-- The room's sequence is read first and no message above it is returned, so the answer never claims a newer room than
-- the messages it carries.
create function naturecare_private.customer_chat_list(p_room naturecare_private.customer_chat_rooms, p_side text,
  p_after bigint, p_before bigint, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  top bigint := p_room.seq; delta boolean := false; rows naturecare_private.customer_chat_messages[]; products jsonb;
  out jsonb := '[]'::jsonb; m naturecare_private.customer_chat_messages; more boolean;
begin
  if p_after is not null and p_after >= 0 and p_after <= top and top - p_after <= 200 then
    delta := true;
    select coalesce(array_agg(x order by x.seq), '{}') into rows from naturecare_private.customer_chat_messages x
      where x.room_id = p_room.id and x.seq > p_after and x.seq <= top;
    more := false;
  else
    select coalesce(array_agg(x order by x.seq), '{}') into rows from (select * from naturecare_private.customer_chat_messages y
        where y.room_id = p_room.id and y.seq <= top and (p_before is null or y.seq < p_before)
        order by y.seq desc limit n) x;
    more := exists (select 1 from naturecare_private.customer_chat_messages y where y.room_id = p_room.id
      and y.seq < coalesce((select min(r.seq) from unnest(rows) r), least(coalesce(p_before, top + 1), top + 1)));
  end if;
  if exists (select 1 from unnest(rows) r where r.product is not null) then
    products := naturecare_private.customer_chat_products(p_room.store_id,
      array(select distinct (r.product ->> 'product_id')::uuid from unnest(rows) r where r.product is not null));
  end if;
  foreach m in array rows loop
    out := out || pg_catalog.jsonb_build_array(naturecare_private.customer_chat_message_json(m, p_side, products));
  end loop;
  return pg_catalog.jsonb_build_object('messages', out, 'delta', delta, 'more', more);
end $$;

-- One more step in an account's inbox, with its signal. The inbox row must already be locked by the caller.
create function naturecare_private.customer_chat_step(p_user uuid, p_kind text, p_room uuid) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare b naturecare_private.customer_chat_inboxes;
begin
  update naturecare_private.customer_chat_inboxes set seq = seq + 1 where user_id = p_user returning * into b;
  if b.user_id is null then return null; end if;
  if naturecare_private.customer_chat_live() then
    perform naturecare_private.live_enqueue(naturecare_private.customer_chat_topic(b), p_kind, p_room, b.seq);
  end if;
  return b.seq;
end $$;

-- A change of a locked room, told to both sides (the seller only while she still sees it). Inbox rows are taken in
-- user id order. Returns the customer's new inbox sequence.
create function naturecare_private.customer_chat_tell(p_room naturecare_private.customer_chat_rooms, p_kind text) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare cu uuid; seller boolean := naturecare_private.customer_chat_seller_sees(p_room); c_seq bigint; s_seq bigint;
begin
  select user_id into strict cu from public.customer_accounts where id = p_room.customer_id;
  perform 1 from naturecare_private.customer_chat_inboxes where user_id in (cu, p_room.seller_auth_id)
    order by user_id for update;
  c_seq := naturecare_private.customer_chat_step(cu, p_kind, p_room.id);
  if seller then s_seq := naturecare_private.customer_chat_step(p_room.seller_auth_id, p_kind, p_room.id); end if;
  update naturecare_private.customer_chat_rooms set customer_rev = coalesce(c_seq, customer_rev),
    seller_rev = coalesce(s_seq, seller_rev) where id = p_room.id;
  return c_seq;
end $$;

-- The checks every send makes, after its locks. Returns a refusal code or null.
create function naturecare_private.customer_chat_limits(p_room uuid, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (select count(*) from naturecare_private.customer_chat_messages m where m.room_id = p_room and m.sender_user = p_user
      and m.created_at > pg_catalog.now() - interval '1 minute') >= 20 then 'slow_down'
    when (select count(*) from naturecare_private.customer_chat_messages m where m.room_id = p_room and m.sender_user = p_user
      and m.created_at > pg_catalog.now() - interval '1 day') >= 300 then 'slow_down'
  end
$$;

create function naturecare_private.customer_chat_digest(p_body text, p_product jsonb, p_reply uuid) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.md5(pg_catalog.jsonb_build_array(p_body,
    case when pg_catalog.jsonb_typeof(p_product) = 'object' then p_product ->> 'product_id' end,
    case when pg_catalog.jsonb_typeof(p_product) = 'object' then p_product ->> 'option_id' end, p_reply)::text)
$$;

-- The write both sends share, once the caller has checked the sender's right and taken the link and store locks.
create function naturecare_private.customer_chat_write(p_customer uuid, p_store uuid, p_seller uuid, p_side text,
  p_user uuid, p_key uuid, p_body text, p_product jsonb, p_reply uuid, p_digest text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r naturecare_private.customer_chat_rooms; m naturecare_private.customer_chat_messages; snap jsonb; products jsonb;
  refusal text; cu uuid; box naturecare_private.customer_chat_inboxes;
begin
  if char_length(p_body) > 1000 then return '{"ok":false,"code":"too_long"}'::jsonb; end if;
  if p_body = '' and (p_product is null or p_product = 'null'::jsonb) then return '{"ok":false,"code":"empty"}'::jsonb; end if;
  -- The store's products are read only for a card: words alone need the store open, nothing more.
  if p_product is null or p_product = 'null'::jsonb then
    if coalesce(naturecare_private.store_public(p_store) ->> 'status', 'closed') <> 'open' then
      return '{"ok":false,"code":"store_closed"}'::jsonb;
    end if;
  else
    products := naturecare_private.customer_chat_products(p_store, case when pg_catalog.jsonb_typeof(p_product) = 'object'
      and coalesce(p_product ->> 'product_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then array[(p_product ->> 'product_id')::uuid] end);
    if products is null then return '{"ok":false,"code":"store_closed"}'::jsonb; end if;
    snap := naturecare_private.customer_chat_snapshot(products, p_product);
    if snap ? 'refused' then return pg_catalog.jsonb_build_object('ok', false, 'code', snap ->> 'refused'); end if;
  end if;
  select user_id into strict cu from public.customer_accounts where id = p_customer;
  perform naturecare_private.customer_chat_inbox(cu);
  perform naturecare_private.customer_chat_inbox(p_seller);
  insert into naturecare_private.customer_chat_rooms(customer_id, store_id, seller_auth_id)
    values (p_customer, p_store, p_seller) on conflict (customer_id, store_id, seller_auth_id) do nothing;
  select * into strict r from naturecare_private.customer_chat_rooms
    where customer_id = p_customer and store_id = p_store and seller_auth_id = p_seller for update;
  -- Another tab with the same key may have written while this one waited for the room.
  select * into m from naturecare_private.customer_chat_messages where sender_user = p_user and key = p_key;
  if m.id is not null then return null; end if;
  if p_reply is not null and not exists (select 1 from naturecare_private.customer_chat_messages
      where id = p_reply and room_id = r.id) then
    raise exception 'CHAT_REPLY' using errcode = '22023', detail = 'الرسالة المردود عليها ليست في هذه المحادثة.';
  end if;
  refusal := naturecare_private.customer_chat_limits(r.id, p_user);
  if refusal is not null then return pg_catalog.jsonb_build_object('ok', false, 'code', refusal); end if;
  insert into naturecare_private.customer_chat_messages(room_id, seq, sender, sender_user, key, digest, body, product, reply_to)
    values (r.id, r.seq + 1, p_side, p_user, p_key, p_digest, p_body, snap, p_reply) returning * into m;
  -- Her own message moves no read mark: a mark counts only the other side's messages.
  update naturecare_private.customer_chat_rooms set seq = m.seq, last_at = m.created_at
    where id = r.id returning * into r;
  perform naturecare_private.customer_chat_tell(r, 'message');
  select * into r from naturecare_private.customer_chat_rooms where id = r.id;
  select * into box from naturecare_private.customer_chat_inboxes where user_id = p_user;
  return pg_catalog.jsonb_build_object('ok', true, 'room', naturecare_private.customer_chat_room_json(r, p_side),
    'message', naturecare_private.customer_chat_message_json(m, p_side, products), 'seq', box.seq);
end $$;

-- The same key again: the message it wrote, whatever happened to the first answer; other content under it is refused.
-- The key answers only where it was written: the seller's in the room she names, the customer's in the store she names.
create function naturecare_private.customer_chat_again(p_user uuid, p_key uuid, p_digest text, p_side text, p_room uuid,
  p_store uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m naturecare_private.customer_chat_messages; r naturecare_private.customer_chat_rooms; box naturecare_private.customer_chat_inboxes;
begin
  select * into m from naturecare_private.customer_chat_messages where sender_user = p_user and key = p_key;
  if m.id is null then return null; end if;
  select * into strict r from naturecare_private.customer_chat_rooms where id = m.room_id;
  if m.digest <> p_digest or (p_side = 'seller' and r.id is distinct from p_room)
    or (p_side = 'customer' and r.store_id is distinct from p_store) then
    return '{"ok":false,"code":"key_used"}'::jsonb;
  end if;
  box := naturecare_private.customer_chat_inbox(p_user);
  return pg_catalog.jsonb_build_object('ok', true, 'again', true, 'room', naturecare_private.customer_chat_room_json(r, p_side),
    'message', naturecare_private.customer_chat_message_json(m, p_side,
      case when m.product is not null then naturecare_private.customer_chat_products(r.store_id,
        array[(m.product ->> 'product_id')::uuid]) end),
    'seq', box.seq);
end $$;

-- A read mark: up to the other side's newest message at or below p_upto, and only forward.
create function naturecare_private.customer_chat_mark(p_room uuid, p_side text, p_upto bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_rooms; target bigint; mine bigint; me uuid; box naturecare_private.customer_chat_inboxes;
begin
  -- In line behind a link or store change, as a send is: link and store rows first, then the room.
  select * into strict r from naturecare_private.customer_chat_rooms where id = p_room;
  perform 1 from public.customer_links where customer_id = r.customer_id and ended_at is null for share;
  perform 1 from public.seller_stores where id = r.store_id for share;
  select * into strict r from naturecare_private.customer_chat_rooms where id = p_room for update;
  mine := case p_side when 'customer' then r.customer_read else r.seller_read end;
  select max(m.seq) into target from naturecare_private.customer_chat_messages m
    where m.room_id = r.id and m.sender <> p_side and m.seq <= least(coalesce(p_upto, 0), r.seq);
  if target > mine then
    update naturecare_private.customer_chat_rooms set
      customer_read = case when p_side = 'customer' then target else customer_read end,
      seller_read = case when p_side = 'seller' then target else seller_read end
      where id = r.id returning * into r;
    perform naturecare_private.customer_chat_tell(r, 'read');
    mine := target;
  end if;
  me := case p_side when 'customer' then (select user_id from public.customer_accounts where id = r.customer_id) else r.seller_auth_id end;
  box := naturecare_private.customer_chat_inbox(me);
  return pg_catalog.jsonb_build_object('ok', true, 'seq', box.seq, 'my_read', mine);
end $$;

-- ------------------------------------------------------------------ the customer's functions
create function public.customer_chat_sync(p_code text, p_after bigint default null, p_room uuid default null,
  p_room_after bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid; box naturecare_private.customer_chat_inboxes; linked uuid; target uuid; st public.seller_stores;
  r naturecare_private.customer_chat_rooms; asked naturecare_private.customer_chat_rooms; old naturecare_private.customer_chat_rooms;
  answer jsonb; list jsonb;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  me := naturecare_private.customer_required();
  box := naturecare_private.customer_chat_inbox(auth.uid());
  linked := naturecare_private.customer_link_store(me);
  target := naturecare_private.store_by_code(p_code);
  if linked is null or target is distinct from linked then
    -- Her history with the store she named stays hers to read (customer_chat_page), never to write in.
    select * into old from naturecare_private.customer_chat_rooms where customer_id = me and store_id = target
      order by last_at desc nulls last limit 1;
    answer := pg_catalog.jsonb_build_object('ok', false, 'code', case when linked is null then 'not_linked' else 'linked_elsewhere' end,
      'room', case when old.id is null then null else naturecare_private.customer_chat_room_json(old, 'customer') end);
    if linked is not null then answer := answer || pg_catalog.jsonb_build_object('current', naturecare_private.customer_chat_store_json(linked)); end if;
    return answer;
  end if;
  select * into strict st from public.seller_stores where id = linked;
  select * into r from naturecare_private.customer_chat_rooms where customer_id = me and store_id = st.id and seller_auth_id = st.seller_auth_id;
  answer := pg_catalog.jsonb_build_object('ok', true, 'live', naturecare_private.customer_chat_live(),
    'topic', naturecare_private.customer_chat_topic(box), 'seq', box.seq,
    'unread', case when r.id is null then 0 else naturecare_private.customer_chat_unread(r, 'customer') end,
    'store', naturecare_private.customer_chat_store_json(st.id),
    'room', case when r.id is null then null else naturecare_private.customer_chat_room_json(r, 'customer') end,
    'messages', '[]'::jsonb, 'delta', false, 'more', false);
  if p_room is not null then
    select * into asked from naturecare_private.customer_chat_rooms where id = p_room and customer_id = me;
    if asked.id is null then raise exception 'CHAT_ROOM' using errcode = '42501', detail = 'هذه المحادثة ليست لكِ.'; end if;
    list := naturecare_private.customer_chat_list(asked, 'customer', p_room_after, null, 40);
    answer := answer || list;
  end if;
  return answer;
end $$;

create function public.customer_chat_page(p_room uuid, p_before bigint, p_limit integer default 40) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid; r naturecare_private.customer_chat_rooms; list jsonb;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  me := naturecare_private.customer_required();
  select * into r from naturecare_private.customer_chat_rooms where id = p_room and customer_id = me;
  if r.id is null then raise exception 'CHAT_ROOM' using errcode = '42501', detail = 'هذه المحادثة ليست لكِ.'; end if;
  list := naturecare_private.customer_chat_list(r, 'customer', null, p_before, p_limit);
  return pg_catalog.jsonb_build_object('ok', true, 'messages', list -> 'messages', 'more', list -> 'more');
end $$;

create function public.customer_chat_send(p_code text, p_key uuid, p_body text, p_product jsonb default null,
  p_reply uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid; body text := pg_catalog.btrim(coalesce(p_body, '')); digest text; again jsonb; linked uuid; target uuid;
  st public.seller_stores; result jsonb;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  me := naturecare_private.customer_required();
  if p_key is null then raise exception 'CHAT_KEY' using errcode = '22023', detail = 'مفتاح الرسالة مطلوب.'; end if;
  digest := naturecare_private.customer_chat_digest(body, p_product, p_reply);
  target := naturecare_private.store_by_code(p_code);
  again := naturecare_private.customer_chat_again(auth.uid(), p_key, digest, 'customer', null, target);
  if again is not null then return again; end if;
  -- Her account before her link, as customer_link takes them (the room's foreign key needs the account).
  perform 1 from public.customer_accounts where id = me for key share;
  perform 1 from public.customer_links where customer_id = me and ended_at is null for share;
  linked := naturecare_private.customer_link_store(me);
  if linked is null then return '{"ok":false,"code":"not_linked"}'::jsonb; end if;
  if target is distinct from linked then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'linked_elsewhere', 'current', naturecare_private.customer_chat_store_json(linked));
  end if;
  select * into strict st from public.seller_stores where id = linked for share;
  result := naturecare_private.customer_chat_write(me, st.id, st.seller_auth_id, 'customer', auth.uid(), p_key, body,
    p_product, p_reply, digest);
  return coalesce(result, naturecare_private.customer_chat_again(auth.uid(), p_key, digest, 'customer', null, target));
end $$;

create function public.customer_chat_read(p_room uuid, p_upto bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  me := naturecare_private.customer_required();
  if not exists (select 1 from naturecare_private.customer_chat_rooms where id = p_room and customer_id = me) then
    raise exception 'CHAT_ROOM' using errcode = '42501', detail = 'هذه المحادثة ليست لكِ.';
  end if;
  return naturecare_private.customer_chat_mark(p_room, 'customer', p_upto);
end $$;

-- ------------------------------------------------------------------ the seller's functions
-- A room she sees: hers, of her store as it is now, with its customer still linked to it. Anything else is 42501.
create function naturecare_private.customer_chat_seller_room(p_room uuid) returns naturecare_private.customer_chat_rooms
language plpgsql stable security definer set search_path = '' as $$
declare store uuid := naturecare_private.customer_chat_seller_required(); r naturecare_private.customer_chat_rooms;
begin
  select * into r from naturecare_private.customer_chat_rooms where id = p_room and store_id = store
    and seller_auth_id = naturecare_private.sales_actor();
  if r.id is null or not naturecare_private.customer_chat_seller_sees(r) then
    raise exception 'CHAT_ROOM' using errcode = '42501', detail = 'هذه المحادثة ليست لكِ.';
  end if;
  return r;
end $$;

create function public.seller_chat_inbox(p_after bigint default null, p_query text default null, p_unread boolean default false,
  p_before timestamptz default null, p_limit integer default 30) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  store uuid; me uuid; box naturecare_private.customer_chat_inboxes; n integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  q text := nullif(pg_catalog.btrim(coalesce(p_query, '')), ''); delta boolean; rooms jsonb; more boolean; unread integer;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  store := naturecare_private.customer_chat_seller_required();
  me := naturecare_private.sales_actor();
  box := naturecare_private.customer_chat_inbox(me);
  -- The rooms she sees, with what she has not read, once; then the page of them this call asks for.
  with seen as materialized (
    select r.id, r.last_at, r.seller_rev rev, naturecare_private.customer_chat_unread(r, 'seller') unread, a.name
    from naturecare_private.customer_chat_rooms r
    join public.customer_links l on l.customer_id = r.customer_id and l.store_id = r.store_id and l.ended_at is null
    join public.customer_accounts a on a.id = r.customer_id and a.status = 'active'
    where r.seller_auth_id = me and r.store_id = store),
  d as (
    select count(*) filter (where s.unread > 0) u,
      p_after is not null and p_after >= box.access_seq and p_after <= box.seq and q is null and not coalesce(p_unread, false)
        and p_before is null and count(*) filter (where s.rev > p_after) <= n delta
    from seen s),
  pick as (
    select s.* from seen s, d
    where (not d.delta or s.rev > p_after)
      and (q is null or pg_catalog.strpos(pg_catalog.lower(s.name), pg_catalog.lower(q)) > 0)
      and (not coalesce(p_unread, false) or s.unread > 0)
      and (p_before is null or s.last_at < p_before)
    order by s.last_at desc nulls last, s.id desc limit n + 1)
  select d.u, d.delta,
    coalesce(pg_catalog.jsonb_agg(naturecare_private.customer_chat_room_json(r, 'seller') order by p.last_at desc nulls last, p.id desc)
      filter (where r.id is not null), '[]'::jsonb),
    count(r.id) > n
    into unread, delta, rooms, more
  from d left join pick p on true left join naturecare_private.customer_chat_rooms r on r.id = p.id
  group by d.u, d.delta;
  if more then rooms := rooms - n; end if;
  return pg_catalog.jsonb_build_object('ok', true, 'live', naturecare_private.customer_chat_live(),
    'topic', naturecare_private.customer_chat_topic(box), 'seq', box.seq, 'unread', unread, 'rooms', rooms,
    'more', more, 'delta', delta);
end $$;

create function public.seller_chat_room(p_room uuid, p_after bigint default null, p_before bigint default null,
  p_limit integer default 40) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_rooms;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  r := naturecare_private.customer_chat_seller_room(p_room);
  return pg_catalog.jsonb_build_object('ok', true, 'room', naturecare_private.customer_chat_room_json(r, 'seller'))
    || naturecare_private.customer_chat_list(r, 'seller', p_after, p_before, p_limit);
end $$;

create function public.seller_chat_send(p_room uuid, p_key uuid, p_body text, p_product jsonb default null,
  p_reply uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  store uuid; me uuid; body text := pg_catalog.btrim(coalesce(p_body, '')); digest text; again jsonb;
  r naturecare_private.customer_chat_rooms; result jsonb;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  store := naturecare_private.customer_chat_seller_required();
  me := naturecare_private.sales_actor();
  if p_key is null then raise exception 'CHAT_KEY' using errcode = '22023', detail = 'مفتاح الرسالة مطلوب.'; end if;
  digest := naturecare_private.customer_chat_digest(body, p_product, p_reply);
  -- The room first, then the key: a key she used before never answers with a room she no longer sees.
  select * into r from naturecare_private.customer_chat_rooms where id = p_room and store_id = store and seller_auth_id = me;
  if r.id is null then raise exception 'CHAT_ROOM' using errcode = '42501', detail = 'هذه المحادثة ليست لكِ.'; end if;
  perform 1 from public.customer_accounts where id = r.customer_id for key share;
  perform 1 from public.customer_links where customer_id = r.customer_id and store_id = store and ended_at is null for share;
  if not found or not naturecare_private.customer_chat_seller_sees(r) then
    return '{"ok":false,"code":"unlinked"}'::jsonb;
  end if;
  again := naturecare_private.customer_chat_again(me, p_key, digest, 'seller', r.id, null);
  if again is not null then return again; end if;
  perform 1 from public.seller_stores where id = store for share;
  result := naturecare_private.customer_chat_write(r.customer_id, store, me, 'seller', me, p_key, body, p_product, p_reply, digest);
  return coalesce(result, naturecare_private.customer_chat_again(me, p_key, digest, 'seller', r.id, null));
end $$;

create function public.seller_chat_read(p_room uuid, p_upto bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r naturecare_private.customer_chat_rooms;
begin
  if not naturecare_private.customer_chat_on() then return '{"ok":false,"code":"off"}'::jsonb; end if;
  r := naturecare_private.customer_chat_seller_room(p_room);
  return naturecare_private.customer_chat_mark(r.id, 'seller', p_upto);
end $$;

-- ------------------------------------------------------------------ cut-offs
-- Accounts told to read again in full (`access` on the topic each has now); those in p_lose lost something and move to a
-- new generation, so a channel they joined before goes quiet. access_seq keeps the step, so a list asked for from before
-- it is answered in full even when the signal never arrived (seller_chat_inbox). The inbox rows are taken in one
-- statement, in user id order, the order every send and read mark takes them in, so a cut-off and a message never wait
-- for each other in a circle. Only the 50 signals that live_flush_commit sends are queued, those who lose something
-- first: every signal queued is parsed again with the next, and a store may have thousands of rooms.
create function naturecare_private.customer_chat_cut_all(p_users uuid[], p_lose uuid[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b naturecare_private.customer_chat_inboxes;
begin
  if p_users is null or not naturecare_private.customer_chat_on() then return; end if;
  perform 1 from naturecare_private.customer_chat_inboxes where user_id = any(p_users) order by user_id for update;
  if naturecare_private.customer_chat_live() then
    for b in select i.* from naturecare_private.customer_chat_inboxes i where i.user_id = any(p_users)
      order by coalesce(i.user_id = any(p_lose), false) desc, i.user_id limit 50 loop
      perform naturecare_private.live_enqueue(naturecare_private.customer_chat_topic(b), 'access', null, b.seq + 1);
    end loop;
  end if;
  update naturecare_private.customer_chat_inboxes set seq = seq + 1, access_seq = seq + 1,
    generation = generation + case when user_id = any(p_lose) then 1 else 0 end where user_id = any(p_users);
end $$;

-- A link that ends cuts the seller off that room; a link made (again) reopens it. Both sides read again.
create function naturecare_private.trg_customer_chat_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sellers uuid[]; cu uuid;
begin
  if not naturecare_private.customer_chat_on() then return null; end if;
  select user_id into cu from public.customer_accounts where id = new.customer_id;
  -- A move ends one link and makes another in one transaction. The first of its two triggers takes the inboxes of every
  -- seller she has a room with, and hers, in one ordered statement, so the second needs nothing more and two customers
  -- moving between the same sellers at once wait for each other instead of deadlocking.
  perform 1 from naturecare_private.customer_chat_inboxes where user_id = any(array[cu] || coalesce((select
      array_agg(distinct r.seller_auth_id) from naturecare_private.customer_chat_rooms r where r.customer_id = new.customer_id),
    '{}'::uuid[])) order by user_id for update;
  select array_agg(distinct r.seller_auth_id) into sellers from naturecare_private.customer_chat_rooms r
    where r.customer_id = new.customer_id and r.store_id = new.store_id;
  if sellers is null then return null; end if;
  perform naturecare_private.customer_chat_cut_all(sellers || cu, case when tg_op = 'UPDATE' then sellers end);
  return null;
end $$;
create trigger customer_chat_link_ended after update of ended_at on public.customer_links
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function naturecare_private.trg_customer_chat_link();
create trigger customer_chat_link_made after insert on public.customer_links
  for each row when (new.ended_at is null)
  execute function naturecare_private.trg_customer_chat_link();

-- A store paused, closed or reopened, or handed to another seller: the seller who loses it moves to a new generation,
-- and every customer with a room in it reads again.
create function naturecare_private.trg_customer_chat_store() returns trigger
language plpgsql security definer set search_path = '' as $$
declare loses boolean := old.seller_auth_id is distinct from new.seller_auth_id or (old.status = 'active' and new.status <> 'active');
begin
  if not naturecare_private.customer_chat_on() then return null; end if;
  perform naturecare_private.customer_chat_cut_all(
    array[old.seller_auth_id, new.seller_auth_id] || coalesce((select array_agg(distinct a.user_id)
      from naturecare_private.customer_chat_rooms r join public.customer_accounts a on a.id = r.customer_id
      where r.store_id = new.id), '{}'::uuid[]),
    case when loses then array[old.seller_auth_id] end);
  return null;
end $$;
create trigger customer_chat_store after update of status, seller_auth_id on public.seller_stores
  for each row when (old.status is distinct from new.status or old.seller_auth_id is distinct from new.seller_auth_id)
  execute function naturecare_private.trg_customer_chat_store();

-- A customer account blocked or restored: she moves to a new generation when blocked; her sellers read again.
create function naturecare_private.trg_customer_chat_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.customer_chat_on() then return null; end if;
  perform naturecare_private.customer_chat_cut_all(
    array[new.user_id] || coalesce((select array_agg(distinct r.seller_auth_id) from naturecare_private.customer_chat_rooms r
      where r.customer_id = new.id), '{}'::uuid[]),
    case when old.status = 'active' then array[new.user_id] end);
  return null;
end $$;
create trigger customer_chat_account after update of status on public.customer_accounts
  for each row when (old.status is distinct from new.status)
  execute function naturecare_private.trg_customer_chat_account();

-- A marketer whose membership stops being approved (or is approved again): her store closes or opens for chat.
create function naturecare_private.trg_customer_chat_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.customer_chat_on() or new.auth_user_id is null then return null; end if;
  perform naturecare_private.customer_chat_cut_all(
    array[new.auth_user_id] || coalesce((select array_agg(distinct a.user_id)
      from naturecare_private.customer_chat_rooms r join public.customer_accounts a on a.id = r.customer_id
      where r.seller_auth_id = new.auth_user_id), '{}'::uuid[]),
    case when old.status = 'approved' then array[new.auth_user_id] end);
  return null;
end $$;
create trigger customer_chat_member after update of status on public.marketer_memberships
  for each row when ((old.status = 'approved') is distinct from (new.status = 'approved'))
  execute function naturecare_private.trg_customer_chat_member();

-- Sellers whose access ends (or comes back) all at once, and every customer of their rooms.
create function naturecare_private.customer_chat_cut_sellers(p_sellers uuid[], p_lose boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_sellers is null or cardinality(p_sellers) = 0 then return; end if;
  perform naturecare_private.customer_chat_cut_all(
    p_sellers || coalesce((select array_agg(distinct a.user_id) from naturecare_private.customer_chat_rooms r
      join public.customer_accounts a on a.id = r.customer_id where r.seller_auth_id = any(p_sellers)), '{}'::uuid[]),
    case when p_lose then p_sellers end);
end $$;

-- A team switched off or on (as 20261220093000 watches it): its approved marketers, and its supervisor's own store.
create function naturecare_private.trg_customer_chat_team() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.customer_chat_on() then return null; end if;
  perform naturecare_private.customer_chat_cut_sellers(array_remove(array(select m.auth_user_id
      from public.marketer_memberships m where m.team_id = new.id and m.status = 'approved') || new.supervisor_auth_id, null),
    old.active and not new.active);
  return null;
end $$;
create trigger customer_chat_team after update of active on public.sales_teams
  for each row when (old.active is distinct from new.active)
  execute function naturecare_private.trg_customer_chat_team();

-- A marketer record switched off or on: every approved membership of hers.
create function naturecare_private.trg_customer_chat_marketer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.customer_chat_on() then return null; end if;
  perform naturecare_private.customer_chat_cut_sellers(array_remove(array(select m.auth_user_id
      from public.marketer_memberships m where m.marketer_id = new.id and m.status = 'approved'), null),
    old.active and not new.active);
  return null;
end $$;
create trigger customer_chat_marketer after update of active on public.marketers
  for each row when (old.active is distinct from new.active)
  execute function naturecare_private.trg_customer_chat_marketer();

-- ------------------------------------------------------------------ the chat topic
-- Who may join chat:<inbox>:<generation>: the owner of that inbox, at its current generation, with chat on, while she is
-- still a customer session or a seller whose access is current. Realtime skips the API's subscription and runtime gate,
-- so the rule checks them itself, as for `seller:`. Read by public.live_topic_allowed() only.
create function naturecare_private.customer_chat_topic_allowed(p_inbox uuid, p_generation bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.customer_chat_on() and naturecare_private.live_on('chat')
    and coalesce(public.subscription_is_current() and public.owner_runtime_available(), false)
    and exists (select 1 from naturecare_private.customer_chat_inboxes b
      where b.user_id = auth.uid() and b.id = p_inbox and b.generation = p_generation)
    and (naturecare_private.customer_actor() is not null or naturecare_private.customer_chat_seller_store() is not null)
$$;

-- 20261224040000's dispatcher with the chat branch. Grants are kept by create or replace.
create or replace function public.live_topic_allowed() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  t text;
begin
  if to_regprocedure('realtime.topic()') is null then return false; end if;
  t := realtime.topic();
  if t is null then return false; end if;
  case split_part(t, ':', 1)
    when 'team' then
      if t !~ '^team:[0-9a-f]{32}$' then return false; end if;
      return coalesce(naturecare_private.team_room_allowed(substr(t, 6)), false);
    when 'seller' then
      if t !~ '^seller:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
      -- Realtime skips the API's subscription and runtime gate, so the rule checks them itself.
      if t is distinct from 'seller:' || naturecare_private.sales_actor()::text then return false; end if;
      return coalesce(public.subscription_is_current() and public.owner_runtime_available(), false);
    when 'console' then
      return naturecare_private.console_topic_allowed(substr(t, 9));
    when 'chat' then
      if t !~ '^chat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9][0-9]{0,17}$' then return false; end if;
      return coalesce(naturecare_private.customer_chat_topic_allowed(split_part(t, ':', 2)::uuid, split_part(t, ':', 3)::bigint), false);
    else
      return false;
  end case;
end $$;

-- ------------------------------------------------------------------ rights
revoke all on function naturecare_private.customer_chat_on(), naturecare_private.customer_chat_live(),
  naturecare_private.customer_chat_inbox(uuid), naturecare_private.customer_chat_topic(naturecare_private.customer_chat_inboxes),
  naturecare_private.customer_chat_seller_store(), naturecare_private.customer_chat_seller_required(),
  naturecare_private.customer_chat_store_json(uuid), naturecare_private.customer_chat_why(naturecare_private.customer_chat_rooms),
  naturecare_private.customer_chat_seller_sees(naturecare_private.customer_chat_rooms),
  naturecare_private.store_products_of(text, uuid[]), naturecare_private.customer_chat_products(uuid, uuid[]),
  naturecare_private.customer_chat_after(jsonb, jsonb),
  naturecare_private.customer_chat_card(jsonb, text, text),
  naturecare_private.customer_chat_snapshot(jsonb, jsonb),
  naturecare_private.customer_chat_message_json(naturecare_private.customer_chat_messages, text, jsonb),
  naturecare_private.customer_chat_unread(naturecare_private.customer_chat_rooms, text),
  naturecare_private.customer_chat_room_json(naturecare_private.customer_chat_rooms, text),
  naturecare_private.customer_chat_list(naturecare_private.customer_chat_rooms, text, bigint, bigint, integer),
  naturecare_private.customer_chat_step(uuid, text, uuid),
  naturecare_private.customer_chat_tell(naturecare_private.customer_chat_rooms, text),
  naturecare_private.customer_chat_cut_all(uuid[], uuid[]),
  naturecare_private.customer_chat_limits(uuid, uuid),
  naturecare_private.customer_chat_digest(text, jsonb, uuid),
  naturecare_private.customer_chat_write(uuid, uuid, uuid, text, uuid, uuid, text, jsonb, uuid, text),
  naturecare_private.customer_chat_again(uuid, uuid, text, text, uuid, uuid), naturecare_private.customer_chat_mark(uuid, text, bigint),
  naturecare_private.customer_chat_seller_room(uuid), naturecare_private.trg_customer_chat_link(),
  naturecare_private.trg_customer_chat_store(), naturecare_private.trg_customer_chat_account(),
  naturecare_private.trg_customer_chat_member(), naturecare_private.customer_chat_cut_sellers(uuid[], boolean),
  naturecare_private.trg_customer_chat_team(), naturecare_private.trg_customer_chat_marketer(),
  naturecare_private.customer_chat_topic_allowed(uuid, bigint)
  from public, anon, authenticated;
revoke all on function public.customer_chat_sync(text, bigint, uuid, bigint), public.customer_chat_page(uuid, bigint, integer),
  public.customer_chat_send(text, uuid, text, jsonb, uuid), public.customer_chat_read(uuid, bigint),
  public.seller_chat_inbox(bigint, text, boolean, timestamptz, integer), public.seller_chat_room(uuid, bigint, bigint, integer),
  public.seller_chat_send(uuid, uuid, text, jsonb, uuid), public.seller_chat_read(uuid, bigint) from public, anon;
grant execute on function public.customer_chat_sync(text, bigint, uuid, bigint), public.customer_chat_page(uuid, bigint, integer),
  public.customer_chat_send(text, uuid, text, jsonb, uuid), public.customer_chat_read(uuid, bigint),
  public.seller_chat_inbox(bigint, text, boolean, timestamptz, integer), public.seller_chat_room(uuid, bigint, bigint, integer),
  public.seller_chat_send(uuid, uuid, text, jsonb, uuid), public.seller_chat_read(uuid, bigint) to authenticated;

notify pgrst, 'reload schema';
