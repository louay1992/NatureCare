# Customer chat: the contract

A person-to-person conversation between a customer and the seller whose store she is linked to. The server, the customer
app and the seller's apps are built against this page. It is off until the owner turns it on
(`naturecare_private.customer_chat_settings.enabled`, default `false`); while it is off every function answers
`{"ok":false,"code":"off"}` and no app shows an entrance.

## Rules

1. **Who.** Exactly two people: the customer account (`customer_required()`) and the seller who owns the store
   (`seller_stores.seller_auth_id`). A supervisor sees only the rooms of her own personal store, as its seller. No
   supervisor, deputy, manager, administrator or assistant reads a message. Knowing a store code or a room id opens
   nothing.
2. **One room per relation.** `(customer_id, store_id, seller_auth_id)` is unique, so a store that changes hands starts a
   new room and its new owner never sees the old one. Two tabs opening at once get the same room.
3. **A room exists from the first message**, never from opening the screen. Before it, the customer's state says
   `room: null` and the seller's inbox shows nothing.
4. **The link decides.** Sending needs the active `customer_links` row of that store. When the customer moves to another
   seller, neither side can send; the customer still reads her own history (`can_send:false, why:"unlinked"`), the seller
   no longer sees the room, and no signal of it reaches her. Linking again reopens the same room. Nothing is moved to
   another seller, and a chat call never changes the link.
5. **Database first.** A message and its card are one row, written under the sender's unique key; the signal is queued in
   the same transaction through `live_enqueue` and carries only `{kind, id, revision}`.

## Channel

One private Broadcast topic per account, for the whole session: `chat:<inbox uuid>:<generation>`, event `changed`.

- The inbox uuid is random and belongs to one auth user. `live_topic_allowed()` gains the `chat` branch: the topic must
  be exactly the caller's own current inbox and generation, chat must be on, and the caller must still be a customer
  session or a seller whose access is current. All other families keep their answers byte for byte.
- `revision` is the inbox's own sequence, so the shared room logic runs in ordered mode and finds gaps.
- kinds: `message` (id = room), `read` (id = room), `access` (id null: read again in full, the topic may have changed).
- The generation goes up when an account's access ends or its rooms are cut off, so an old channel goes quiet.
- No Presence, no typing, no client broadcast.

## Functions (all `security definer`, `authenticated` only)

Refusals the app can explain come back as `{"ok":false,"code":…}`; a caller with no right gets an exception `42501`.

### Customer

`customer_chat_sync(p_code text, p_after bigint default null, p_room uuid default null, p_room_after bigint default null)`

```json
{"ok":true, "live":true, "topic":"chat:…:1", "seq":12, "unread":2,
 "store":{"code":"ROSE1","display_name":"…","photo":null,"reply_hours":{"from":"10:00","to":"22:00"}},
 "room":{"id":"…","seq":8,"unread":2,"peer_read":7,"my_read":6,"can_send":true,"why":null} ,
 "messages":[…], "delta":true, "more":false}
```

`store` is the linked store: the person who will receive the message. `room` is the room with that store or null. `p_after`
is the inbox sequence already applied; `p_room_after` the room sequence already applied. With `p_room` the answer carries
that room's messages (the changes after `p_room_after`, or the newest 40 when it is null or too far behind). When
`p_code` is another store than the linked one: `{"ok":false,"code":"linked_elsewhere","current":{store}}`; not linked yet:
`{"ok":false,"code":"not_linked"}`.

`customer_chat_page(p_room uuid, p_before bigint, p_limit integer default 40)` → `{"ok":true,"messages":[…],"more":true}`

`customer_chat_send(p_code text, p_key uuid, p_body text, p_product jsonb default null, p_reply uuid default null)`
→ `{"ok":true,"room":{…},"message":{…},"seq":13}`. `p_product` is `{"product_id":…,"option_id":…|null}`: ids only.
Refusals: `not_linked`, `linked_elsewhere`, `store_closed`, `product_gone`, `option_gone`, `too_long`, `empty`, `slow_down`,
`off`. The same key again returns the same message (`"again":true`), whatever happened to the first answer; the same key
with other content is `key_used`.

`customer_chat_read(p_room uuid, p_upto bigint)` → `{"ok":true,"seq":13,"my_read":8}`. Never moves back.

### Seller

`seller_chat_inbox(p_after bigint default null, p_query text default null, p_unread boolean default false, p_before timestamptz default null, p_limit integer default 30)`

```json
{"ok":true,"live":true,"topic":"chat:…:1","seq":40,"unread":3,"rooms":[
  {"id":"…","name":"ليلى","seq":8,"unread":2,"at":"…","last":{"mine":false,"body":"هل متوفر هاللون؟","product":"اسم المنتج"},"can_send":true}],
 "more":false,"delta":false}
```

A `p_after` from before the last change of access (a customer who linked again or was blocked, a store closed or reopened)
is answered in full, `delta:false`, even when the `access` signal never arrived.

`unread` is the number of rooms with something unread. The customer's name only; her phone is not part of the chat.

`seller_chat_room(p_room uuid, p_after bigint default null, p_before bigint default null, p_limit integer default 40)`
→ `{"ok":true,"room":{… as above, plus "name"},"messages":[…],"delta":…,"more":…}`

`seller_chat_send(p_room uuid, p_key uuid, p_body text, p_product jsonb default null, p_reply uuid default null)` as the
customer's; the product must be published in her own store. A card may go without words.

`seller_chat_read(p_room uuid, p_upto bigint)`

### A message

```json
{"id":"…","seq":8,"mine":true,"at":"2026-12-25T10:00:00Z","body":"هل متوفر هاللون؟","key":"… (mine only)",
 "reply":{"id":"…","mine":false,"body":"first 120 characters","product":"اسم المنتج"},
 "product":{"product_id":"…","option_id":"…","name":"…","option":"وردي","image":"https://…","price":1180,"from":false,
            "now":{"state":"available|sold_out|hidden","price":1250}}}
```

- `product` is a snapshot the server took when the message was sent: published name, small picture, option and the price a
  customer pays in that store then (`from` true when no option was named and its options differ in price; `price` null when
  the store had none). `now` is worked out on every read, for the same product and option. `hidden` never names why.
- The message is read when `room.peer_read >= seq`. There is no «delivered» state: nothing on the server proves it.
- Never in any answer: the company price, a margin, a phone, a customer id, the other side's account id.

## Limits

Body 1 to 1000 characters after trimming; 20 messages a minute and 300 a day per sender and room; a read mark is written
only when it moves forward.

## Notifications

`customer_chat_settings.notify` (default `false`) is separate from `enabled`. When on: the customer's existing web push
queue gets a kind `chat` (title «NatureCare», body «لديك رسالة جديدة», opening `/s/<code>/chat`), and the seller's bell gets
one unread notice per room, not one per message, with no name, text or product. Reading the room settles both. A chat push
goes only to a browser where she turned chat on (`customer_push_categories`): her yes to notifications names her orders only.

## The notification centre

Every customer has a list of her own (`customer_notices`, 20261227105000), whether or not a browser of hers takes push: her
order leaving, a missed attempt, the captain's note, an appointment, delivered, cancelled, returned, and one line per
conversation. The server keeps the event and its facts; the app writes the words (`apps/customer/src/notices.ts`).

- `customer_notices(p_stamp)` → `{same, stamp, unread}` when nothing moved, else `{stamp, unread, notices}` (50 newest).
- `customer_notices_older(p_before, p_id)` → the 50 before that one.
- `customer_read_notices(p_notice | p_order | p_until)`, exactly one → `{ok, unread}`. Reading the conversation settles its
  line; a line stays unread while a seller message is unread. The captain's note is shown only while the order still carries it.
- Read lines older than 180 days are deleted. An app without the functions on its server draws no bell.

## Clients

- Read marks are sent only for messages actually on screen, in the open conversation, with the page visible and focused.
- A draft is kept per account and store. After signing in the account and the store are checked again before it is offered,
  and it is sent only by an explicit press.
- Sign-out, a changed account or an `access` signal leaves the channel and clears messages and drafts from memory.
