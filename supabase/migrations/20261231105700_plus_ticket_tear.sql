-- One physical ticket throughout the welcome, drawer and receipt. Its existing
-- eligibility, monetary basis, number and deposit event remain authoritative.
set local lock_timeout = '5s';

-- Fast constant default on existing rows only. Installing this feature neither
-- replays old tickets on launch nor sends old notices a second time.
alter table naturecare_private.plus_draw_tickets
  add column presented_at timestamptz default statement_timestamp(),
  add column torn_at timestamptz;
alter table naturecare_private.plus_draw_tickets alter column presented_at drop default;
create index plus_draw_pending_presentation on naturecare_private.plus_draw_tickets (seller, campaign_id, code)
  where eligible and deposited_at is null and presented_at is null;

alter table naturecare_private.marketer_notices add column plus_ticket uuid;
alter table naturecare_private.leader_notices add column plus_ticket uuid;

-- The seller inbox serializes its own columns. Its supervisor counterpart
-- intentionally projects selected fields for both current and older pages.
do $migration$
declare
  src text := pg_get_functiondef('naturecare_private.supervisor_notice_page(uuid,timestamptz,uuid)'::regprocedure);
  old text := $q$'plus_campaign',n.plus_campaign$q$;
begin
  if length(src)-length(replace(src,old,''))<>length(old) then raise exception 'Unexpected supervisor inbox'; end if;
  execute replace(src,old,old||$q$,'plus_ticket',case when not n.sensitive then n.plus_ticket end$q$);
end $migration$;

-- Include a cheap signal with the app's existing inbox read. No new request on
-- launch for accounts without a new ticket. This hint does not consume one.
do $migration$
declare
  src text := pg_get_functiondef('public.marketer_activity()'::regprocedure);
  old text := $q$return jsonb_build_object($q$;
  flag text := $q$
    'plus_ticket_pending',exists(
      select from naturecare_private.plus_draw_tickets t
        join naturecare_private.plus_draws d on d.id=t.campaign_id
      where t.seller=coalesce(me,auth.uid()) and t.member_id is not distinct from member
        and t.eligible and t.deposited_at is null and t.presented_at is null
        and d.state='active' and d.frozen_at is null
        and d.starts_at<=statement_timestamp() and statement_timestamp()<d.closes_at),$q$;
begin
  if length(src)-length(replace(src,old,''))<>2*length(old) then raise exception 'Unexpected seller inbox'; end if;
  execute replace(src,old,old||flag);
end $migration$;

-- Keep one notice per seller per mint batch, including a multiplied sale. The
-- notice resolves to the first ticket in the same order the drawer presents.
do $migration$
declare
  src text := pg_get_functiondef('naturecare_private.plus_draw_sync(naturecare_private.plus_draws,uuid,boolean)'::regprocedure);
  ret text := 'returning seller,member_id,id';
  token text := 'min(id::text) token';
begin
  if length(src)-length(replace(src,ret,''))<>length(ret)
    or length(src)-length(replace(src,token,''))<>length(token) then raise exception 'Unexpected draw mint'; end if;
  execute replace(replace(src,ret,ret||',code'),token,'(array_agg(id order by code))[1]::text token');
end $migration$;

-- One supervisor notice already reaches her bound phones and browser.
-- Keep its visibility gates, generic lock-screen copy and undo behaviour.
do $migration$
declare
  src text := pg_get_functiondef('naturecare_private.push_supervisor_notice()'::regprocedure);
  old text := $q$    if new.kind='order' then$q$;
  replacement text := $q$    if new.plus_activity='draw' and new.plus_campaign is not null and new.plus_ticket is not null then
      dest:=dest||'&plus_campaign='||new.plus_campaign||'&plus_ticket='||new.plus_ticket;
    elsif new.kind='order' then$q$;
begin
  if length(src)-length(replace(src,old,''))<>length(old) then raise exception 'Unexpected supervisor push'; end if;
  execute replace(src,old,replacement);
end $migration$;

create or replace function naturecare_private.plus_notice(activity_key text, campaign uuid, seller_id uuid, member uuid,
  why text, headline text, message text) returns void language plpgsql set search_path='' as $$
declare ticket uuid; u text; sec text;
begin
  insert into naturecare_private.plus_activity_notified(activity,campaign_id,seller,reason)
    values(activity_key,campaign,seller_id,why) on conflict do nothing;
  if not found then return; end if;
  if activity_key='draw' and why like 'earned:%' then
    ticket:=substr(why,8)::uuid;
  end if;
  if member is null then
    insert into naturecare_private.leader_notices(user_id,kind,title,body,plus_activity,plus_campaign,plus_ticket)
      values(seller_id,'points',headline,message,activity_key,campaign,ticket);
    return;
  end if;
  insert into naturecare_private.marketer_notices(member_id,kind,title,body,plus_activity,plus_campaign,plus_ticket)
    values(member,'points',headline,message,activity_key,campaign,ticket);
  if ticket is null then return; end if;
  -- Unlike the supervisor inbox, the marketer inbox has event-specific
  -- senders. No order number, amount, name or prize leaves the signed-in UI.
  begin
    if not naturecare_private.marketer_has_push_target(seller_id) then return; end if;
    select value into u from public.push_config where key='fn_url';
    select value into sec from public.push_config where key='push_secret';
    if u is null or sec is null then return; end if;
    perform net.http_post(url:=u,
      body:=jsonb_build_object('marketer_user',seller_id,'tag','plus-draw-'||ticket,
        'title','NatureCare Plus','body','وصلكِ كوبون قرعة جديد!',
        'url','/marketer.html?notification=1&plus_campaign='||campaign||'&plus_ticket='||ticket),
      headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
  exception when others then
    -- Network failures must never roll back a ticket or its inbox entry.
    return;
  end;
end $$;

-- next claims a welcome once. open always resolves an exact notice. tear is
-- idempotent, persisting even if she closes immediately after the gesture.
-- None of these commands deposits a ticket. Both UIs keep using the original
-- marketer_plus_draw deposit, including its per-seller lock and eligibility check.
create function public.marketer_plus_tear(p_action text default 'next', p_campaign uuid default null,
    p_ticket uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=naturecare_private.sales_actor();
  member uuid:=naturecare_private.member_id();
  campaign naturecare_private.plus_draws;
  ticket naturecare_private.plus_draw_tickets;
  stamp timestamptz;
  delivered timestamptz;
  seller_name text;
  deposited integer;
  waiting integer;
  unseen integer;
begin
  if who is null or not (
    (member is not null and exists(select from public.marketer_memberships where id=member and auth_user_id=who))
    or (member is null and who is not distinct from naturecare_private.supervisor_storefront_user()))
    then raise exception 'يلزم حساب مبيعات فعّال' using errcode='42501'; end if;
  if p_action is null or p_action not in ('next','open','tear')
    or (p_action='next' and num_nonnulls(p_campaign,p_ticket)<>0)
    or (p_action<>'next' and num_nonnulls(p_campaign,p_ticket)<>2)
    then raise exception 'تحقّقي من القرعة والكوبون' using errcode='22023'; end if;

  if p_action='next' then
    select * into campaign from naturecare_private.plus_draws d
      where d.state='active' and d.frozen_at is null
        and d.starts_at<=clock_timestamp() and clock_timestamp()<d.closes_at
      order by d.starts_at,d.id limit 1 for share;
  else
    select * into campaign from naturecare_private.plus_draws d
      where d.id=p_campaign and d.state<>'draft'
        and exists(select from naturecare_private.plus_draw_tickets t
          where t.id=p_ticket and t.campaign_id=d.id and t.seller=who and t.member_id is not distinct from member)
      for share;
  end if;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('plus-draw:'||campaign.id||':'||who,0));
  if naturecare_private.plus_draw_phase(campaign,clock_timestamp()) in ('open','grace') then
    perform naturecare_private.plus_draw_sync(campaign,who,true);
  end if;

  select * into ticket from naturecare_private.plus_draw_tickets t
    where t.campaign_id=campaign.id and t.seller=who and t.member_id is not distinct from member and t.eligible
      and (case when p_action='next' then t.presented_at is null and t.deposited_at is null else t.id=p_ticket end)
    order by t.code limit 1;
  if not found then return null; end if;
  stamp:=clock_timestamp();
  if ticket.deposited_at is null then
    if naturecare_private.plus_draw_phase(campaign,stamp) not in ('open','grace') then return null; end if;
    if ticket.presented_at is null or (p_action='tear' and ticket.torn_at is null) then
      update naturecare_private.plus_draw_tickets set presented_at=coalesce(presented_at,stamp),
        torn_at=case when p_action='tear' then coalesce(torn_at,stamp) else torn_at end
        where id=ticket.id returning * into ticket;
    end if;
  end if;
  select count(*) filter(where t.deposited_at is not null),
         count(*) filter(where t.deposited_at is null),
         count(*) filter(where t.deposited_at is null and t.presented_at is null)
    into deposited,waiting,unseen from naturecare_private.plus_draw_tickets t
    where t.campaign_id=campaign.id and t.seller=who and t.member_id is not distinct from member and t.eligible;
  if member is null then
    select s.name into seller_name from naturecare_private.staff_accounts s where s.user_id=who and s.role='supervisor';
  else
    select m.name into seller_name from public.marketer_memberships m where m.id=member and m.auth_user_id=who;
  end if;
  if ticket.order_no is not null then
    select o.delivered_at into delivered from public.orders o where o.id=ticket.source_id and o.order_no=ticket.order_no;
  end if;
  return jsonb_build_object('id',campaign.id,'uid',ticket.id,'code',ticket.code::text,
    'firstName',nullif(split_part(btrim(seller_name),' ',1),''),
    'orderNo',ticket.order_no::text,'amount',ticket.amount,'deliveredAt',delivered,
    'rule',campaign.config->>'rule','min',(campaign.config->>'min')::numeric,'seq',ticket.ordinal,
    'name',campaign.config->>'name','close',campaign.closes_at,'count',deposited,'waiting',waiting,'unseen',unseen,
    'status',case when ticket.deposited_at is not null then 'deposited'
                  when ticket.torn_at is not null then 'saved' else 'attached' end);
end $$;

revoke all on function public.marketer_plus_tear(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.marketer_plus_tear(text,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
