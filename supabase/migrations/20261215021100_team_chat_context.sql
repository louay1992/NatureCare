-- A room belongs to exactly one membership period and supervisor. Keep the existing RPC
-- for older apps and use it to authenticate both sides before searching or publishing.
alter table naturecare_private.team_messages add column order_ref uuid references public.orders(id) on delete set null;
create index team_message_order_ref on naturecare_private.team_messages(order_ref) where order_ref is not null;

-- Presence is conversation-specific. One expiring lease per participant, no device
-- identifier or stream of historical visits. Losing power does not leave a green dot.
create table naturecare_private.team_chat_presence (
  thread text not null,
  actor uuid not null references auth.users(id) on delete cascade,
  visit uuid not null,
  seen_at timestamptz not null,
  active boolean not null,
  primary key(thread,actor)
);
alter table naturecare_private.team_chat_presence enable row level security;
revoke all on naturecare_private.team_chat_presence from public,anon,authenticated;

-- Only the pair authenticated and locked by team_conversation may use this selector.
-- Returning to a previous team must not bring old conversations/orders into a new room.
create view naturecare_private.team_chat_sales with (security_invoker = true) as
  select o.id,o.membership_id,o.order_no,o.customer_name,o.status,o.created_at from public.orders o
  join naturecare_private.membership_periods mp
    on mp.member_id=o.membership_id and mp.team_id=o.origin_team_id and mp.ended_at is null
  where o.seller_role='marketer' and o.created_at>=mp.started_at;
revoke all on naturecare_private.team_chat_sales from public,anon,authenticated;

-- Return only the order reference, the customer's name, product quantities and the state.
-- Never include the customer's phone, address, notes, prices or financial information.
create function public.team_chat_orders(p_team uuid,p_member uuid,p_thread text,p_query text,
  p_before uuid default null,p_order uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member uuid := coalesce(naturecare_private.member_id(),p_member);
  q text := lower(translate(btrim(coalesce(p_query,'')), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹#', '01234567890123456789'));
  cursor_at timestamptz; result jsonb;
begin
  if p_thread is null or length(q)>80 then raise exception 'حدّثي المحادثة ثم حاولي مجدداً'; end if;
  perform public.team_conversation(p_team,p_member,p_thread);
  if p_before is not null then
    select created_at into cursor_at from naturecare_private.team_chat_sales where membership_id=member and id=p_before;
    if not found then raise exception 'حدّثي قائمة الطلبات'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'no',o.order_no,'customer',o.customer_name,
    'status',o.status,'at',o.created_at,'items',(
      select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'qty',i.qty,'returned',i.wallet_returned_qty)
        order by p.name,i.id),'[]'::jsonb) from public.order_items i join public.products p on p.id=i.product_id
        where i.order_id=o.id)) order by o.created_at desc,o.id desc),'[]'::jsonb)
  into result from (
    select * from naturecare_private.team_chat_sales x
    where x.membership_id=member and (p_order is null or x.id=p_order)
      and (p_before is null or (x.created_at,x.id)<(cursor_at,p_before))
      and (q='' or case when q ~ '^[0-9]+$' then x.order_no::text=q else strpos(lower(x.customer_name),q)>0 end)
    order by x.created_at desc,x.id desc limit 15
  ) o;
  return result;
end $$;

create function public.team_chat(p_team uuid,p_member uuid,p_thread text,p_visit uuid,
  p_before uuid default null,p_seen uuid[] default null,p_body text default null,
  p_key uuid default null,p_order uuid default null,p_receipts uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); member uuid := coalesce(naturecare_private.member_id(),p_member);
  page jsonb; room text; peer_seen timestamptz; online boolean; messages jsonb;
  replay naturecare_private.team_messages;
begin
  if me is null or p_visit is null then raise exception 'المحادثة غير متاحة'; end if;
  if p_order is not null and p_body is null then raise exception 'راجعي الرسالة ثم أعيدي المحاولة'; end if;
  if p_body is not null then
    -- Share the original send lock, including retries from older clients.
    perform pg_advisory_xact_lock(61520,hashtext(me::text));
    select * into replay from naturecare_private.team_messages where sender=me and client_key=p_key;
    if found and replay.order_ref is distinct from p_order then raise exception 'مفتاح إرسال مستخدم'; end if;
  end if;
  page:=public.team_conversation(p_team,p_member,p_thread,p_before,p_seen,p_body,p_key);
  room:=page->>'thread';
  if p_order is not null and replay.id is null then
    -- Any refusal rolls back the message and its generic notice, too.
    if not exists(select 1 from naturecare_private.team_chat_sales where membership_id=member and id=p_order) then
      raise exception 'الطلب غير متاح في هذه المحادثة'; end if;
    update naturecare_private.team_messages set order_ref=p_order
      where sender=me and client_key=p_key and thread=room;
  end if;
  insert into naturecare_private.team_chat_presence as cur(thread,actor,visit,seen_at,active)
    values(room,me,p_visit,clock_timestamp(),true)
  on conflict(thread,actor) do update set visit=excluded.visit,seen_at=excluded.seen_at,active=true
    where not cur.active or cur.visit<>excluded.visit or cur.seen_at<excluded.seen_at-interval '4 seconds';
  select seen_at,active and seen_at>=clock_timestamp()-interval '20 seconds'
    into peer_seen,online from naturecare_private.team_chat_presence where thread=room and actor<>me;
  select coalesce(jsonb_agg(x.val || jsonb_build_object('readAt',m.read_at,'order',
    case when o.id is not null then jsonb_build_object('id',o.id,'no',o.order_no,'status',o.status,'customer',o.customer_name) end)
      order by x.pos),'[]'::jsonb) into messages
    from jsonb_array_elements(page->'messages') with ordinality x(val,pos)
    join naturecare_private.team_messages m on m.id=(x.val->>'id')::uuid and m.thread=room
    left join naturecare_private.team_chat_sales o on o.membership_id=member and o.id=m.order_ref;
  -- A person may be reading older pages. Refresh only outgoing bubbles visible
  -- there, without acknowledging anything on behalf of the other participant.
  return page||jsonb_build_object('messages',messages,'online',coalesce(online,false),'lastSeen',peer_seen,
    'receipts',(select jsonb_object_agg(id::text,read_at) from naturecare_private.team_messages
      where thread=room and sender=me and read_at is not null and id=any(p_receipts[1:50])));
end $$;

-- A delayed disconnect from an older sheet must not mark a newer visit offline.
create function public.team_chat_leave(p_thread text,p_visit uuid)
returns void language sql security definer set search_path = '' as $$
  update naturecare_private.team_chat_presence set active=false,seen_at=clock_timestamp()
  where thread=p_thread and actor=naturecare_private.sales_actor() and visit=p_visit and active
    and seen_at>=clock_timestamp()-interval '20 seconds'
$$;
revoke all on function public.team_chat_orders(uuid,uuid,text,text,uuid,uuid),
  public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[]),
  public.team_chat_leave(text,uuid) from public,anon;
grant execute on function public.team_chat_orders(uuid,uuid,text,text,uuid,uuid),
  public.team_chat(uuid,uuid,text,uuid,uuid,uuid[],text,uuid,uuid,uuid[]),
  public.team_chat_leave(text,uuid) to authenticated;
