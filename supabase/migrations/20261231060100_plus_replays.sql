-- Preserve authenticated RPC signatures and the existing winner, ledger,
-- inventory and shipping paths. Both columns are metadata-only additions.
set local lock_timeout = '5s';
alter table naturecare_private.plus_draw_views add column legacy_batch boolean not null default false;
alter table naturecare_private.reward_vouchers add column claim_turn uuid;

-- Keep the existing private prize allocator. Check the original shipping
-- data under its winner lock, including replays after shipping/delivery.
do $patch$
declare src text; changed text;
begin
  src:=pg_get_functiondef('naturecare_private.plus_draw_claim(naturecare_private.plus_draws,uuid,uuid,jsonb)'::regprocedure);
  changed:=replace(src,$old$if w.stage<>'pending' then return; end if;$old$,
    $new$if w.stage<>'pending' then
    if w.recipient is not null and w.recipient is distinct from jsonb_build_object(
      'name',btrim(p_data->>'name'),'phone',btrim(p_data->>'phone'),'address',btrim(p_data->>'address')) then
      raise exception 'تختلف بيانات الاستلام عن الجائزة المحفوظة' using errcode='22023';
    end if;
    return;
  end if;$new$);
  if src=changed then raise exception 'Unexpected plus_draw_claim contract'; end if;
  execute changed;
end $patch$;

CREATE OR REPLACE FUNCTION public.marketer_plus_draw(p_action text DEFAULT 'view'::text, p_campaign uuid DEFAULT NULL::uuid, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who uuid:=naturecare_private.sales_actor(); member uuid:=naturecare_private.member_id();
  c naturecare_private.plus_draws; campaign uuid:=p_campaign; stamp timestamptz;
  metrics jsonb; targets uuid[]; legacy boolean; watch integer; all_tickets boolean; view_done boolean;
begin
  if who is null or not (
    (member is not null and exists(select from public.marketer_memberships where id=member and auth_user_id=who))
    or (member is null and who is not distinct from naturecare_private.supervisor_storefront_user()))
    then raise exception 'يلزم حساب مبيعات فعّال' using errcode='42501'; end if;
  if p_action is null or p_action not in ('view','deposit','replay','claim') or (campaign is null and p_action<>'view')
    then raise exception 'اختاري القرعة والإجراء'; end if;
  if campaign is null then
    select id into campaign from naturecare_private.plus_draws where state<>'draft'
      order by case when state='active' and announced_at is null and starts_at<=clock_timestamp() then 1
        when state='active' and announced_at is null then 2 when announced_at is not null then 3 else 4 end,
        case when announced_at is null then starts_at end asc,announced_at desc limit 1;
    if campaign is null then return naturecare_private.plus_draw_response(c,who,member,null); end if;
  end if;
  -- A rejected claim or deposit cannot roll back a freshly selected result.
  -- The scheduler or a read advances the draw in its own successful action.
  if p_action='view' and exists(select from naturecare_private.plus_draws where id=campaign and state='active' and announced_at is null
      and draws_at<=clock_timestamp()) then perform naturecare_private.plus_draw_advance(campaign); end if;
  select * into c from naturecare_private.plus_draws where id=campaign and state<>'draft' for share;
  if not found then raise exception 'هذه القرعة غير متاحة'; end if;
  perform pg_advisory_xact_lock(hashtextextended('plus-draw:'||campaign||':'||who,0));
  stamp:=clock_timestamp();
  if c.state='active' and stamp>=c.starts_at and stamp<c.closes_at then
    metrics:=naturecare_private.plus_draw_sync(c,who,true);
  end if;
  if p_action='view' and metrics is not null then
    -- Older apps send only {all:true}. A later explicit view is required to
    -- select new rights from those apps. Modern requests name every ticket.
    update naturecare_private.plus_draw_views set legacy_batch=false
      where campaign_id=c.id and seller=who and legacy_batch and exists(
        select from naturecare_private.plus_draw_tickets where campaign_id=c.id and seller=who
          and member_id is not distinct from member and eligible and deposited_at is null);
  elsif p_action='deposit' then
    all_tickets:=coalesce(p_data->'all'='true'::jsonb,false);
    legacy:=all_tickets and not (p_data ? 'uids');
    if all_tickets=(p_data->>'uid' is not null) or (not all_tickets and p_data ? 'uids')
      then raise exception 'اختاري كوبوناً واحداً أو إيداع الكل'; end if;
    if legacy then
      if exists(select from naturecare_private.plus_draw_views where campaign_id=c.id and seller=who and legacy_batch)
          and metrics is not null then
        return naturecare_private.plus_draw_response(c,who,member,metrics);
      end if;
    else
      if all_tickets then
        if jsonb_typeof(p_data->'uids') is distinct from 'array' then raise exception 'راجعي الكوبونات المختارة'; end if;
        targets:=array(select value::uuid from jsonb_array_elements_text(p_data->'uids'));
      else
        targets:=array[(p_data->>'uid')::uuid];
      end if;
      -- A ticket is its own operation key. Counting matching rows also rejects
      -- nulls, duplicates and mixed-account batches before writing anything.
      if cardinality(targets)=0 or cardinality(targets)<>(select count(*) from naturecare_private.plus_draw_tickets
        where campaign_id=c.id and seller=who and member_id is not distinct from member and eligible and id=any(targets))
        then raise exception 'راجعي الكوبونات المستحقّة لهذا الحساب'; end if;
    end if;
    stamp:=clock_timestamp();
    if c.state<>'active' or stamp<c.starts_at or stamp>=c.closes_at then
      if (select count(*) from naturecare_private.plus_draw_tickets where campaign_id=c.id and seller=who
        and member_id is not distinct from member and eligible and deposited_at is not null and (legacy or id=any(targets)))
        < coalesce(cardinality(targets),1) then raise exception 'الإيداع غير متاح الآن'; end if;
    else
      with deposited as (
        update naturecare_private.plus_draw_tickets set deposited_at=stamp where campaign_id=c.id and seller=who
          and member_id is not distinct from member and eligible and deposited_at is null and (legacy or id=any(targets))
          returning id
      )
      insert into naturecare_private.plus_draw_events(campaign_id,action,actor,ticket_id)
        select c.id,'deposit',who,id from deposited;
      if legacy then
        insert into naturecare_private.plus_draw_views(campaign_id,seller,watch_at,played,legacy_batch)
          values(c.id,who,0,false,true) on conflict(campaign_id,seller) do update set legacy_batch=true;
      end if;
    end if;
  elsif p_action='replay' then
    if c.announced_at is null then raise exception 'لم تُعلن النتائج بعد'; end if;
    watch:=coalesce((p_data->>'watchAt')::integer,0);
    view_done:=coalesce((p_data->>'played')::boolean,false);
    if watch not between 0 and 86400000 then raise exception 'موضع العرض غير صالح'; end if;
    insert into naturecare_private.plus_draw_views as v(campaign_id,seller,watch_at,played)
      values(c.id,who,watch,view_done) on conflict(campaign_id,seller)
      do update set watch_at=greatest(v.watch_at,excluded.watch_at),played=v.played or excluded.played;
  elsif p_action='claim' then
    perform naturecare_private.plus_draw_claim(c,who,member,p_data);
  end if;
  return naturecare_private.plus_draw_response(c,who,member,metrics);
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.reward_claim_release()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if old.state='pending' and new.state='rejected' and new.wheel_voucher_id is not null then
  update naturecare_private.reward_vouchers set claim_id=null,used_at=null,claim_turn=new.id where id=new.wheel_voucher_id and claim_id=new.id;
 end if;return null;
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.reward_voucher_json(v naturecare_private.reward_vouchers)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('source',case when v.monthly_entry_id is not null then 'monthly' when v.store_claim_id is not null then 'store' else 'wheel' end,'id',v.id,'kind',v.kind,'title',v.title,'value',v.value,'terms',v.terms,'issued_at',v.issued_at,'expires_at',v.expires_at,
 'order_id',v.order_id,'claim_id',v.claim_id,'state',case when v.used_at is not null then 'used' when v.expires_at<=clock_timestamp() then 'expired' else 'active' end,
 'product_name',(select name from public.products where id=nullif(v.terms->>'product_id','')::uuid))
   || case when v.kind='product_delivery' then jsonb_build_object('claim_turn',coalesce(v.claim_turn,v.id)) else '{}'::jsonb end
$function$;

CREATE OR REPLACE FUNCTION public.marketer_reward_product_claim(p_voucher uuid, p_recipient jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid:=naturecare_private.member_id(); me uuid:=naturecare_private.supervisor_storefront_user();
  v naturecare_private.reward_vouchers; f naturecare_private.marketer_reward_fulfilment; claim uuid;
begin
  if member is null and me is null then perform naturecare_private.reward_wheel_staff(); end if;
  perform pg_advisory_xact_lock(61374,hashtext(coalesce(member,me)::text));
  select * into v from naturecare_private.reward_vouchers where id=p_voucher
    and (member_id=member or supervisor_auth_id=me) for update;
  if v.id is null or v.kind<>'product_delivery' then raise exception 'جائزة منتج غير صالحة لحسابك'; end if;
  -- An administrative return restores the right for a fresh selection.
  -- A stale form must not book a second delivery after that release.
  if p_recipient ? 'claim_turn' and (p_recipient->>'claim_turn')::uuid is distinct from coalesce(v.claim_turn,v.id) then
    raise exception 'تغيّرت حالة القسيمة. افتحي قسائمي مرة أخرى.' using errcode='22023';
  end if;
  if v.claim_id is not null then
    select * into strict f from naturecare_private.marketer_reward_fulfilment where claim_id=v.claim_id;
    -- {} is the historical read-only lookup for an already submitted claim.
    if p_recipient is distinct from '{}'::jsonb and
      row(f.recipient_name,f.phone,f.address,f.province_id,f.area_id,coalesce(f.recipient_note,'')) is distinct from
      row(btrim(p_recipient->>'name'),p_recipient->>'phone',btrim(p_recipient->>'address'),
        (p_recipient->>'province_id')::uuid,(p_recipient->>'area_id')::uuid,btrim(coalesce(p_recipient->>'note',''))) then
      raise exception 'تختلف بيانات الاستلام عن الطلب المحفوظ. راجعي استبدالاتي.' using errcode='22023';
    end if;
    return naturecare_private.club_fulfilment_public(f);
  end if;
  if v.used_at is not null or v.expires_at<=clock_timestamp() then raise exception 'جائزة المنتج مستخدمة أو منتهية الصلاحية'; end if;
  perform naturecare_private.club_validate_recipient(p_recipient);
  if not(v.terms->'provinces' ? (p_recipient->>'province_id')) then raise exception 'الوجهة خارج تغطية جائزة المنتج'; end if;
  insert into naturecare_private.marketer_reward_claims(
    id,member_id,leader_auth_id,reward_id,wheel_voucher_id,reward_name,kind,cost,state)
  values(gen_random_uuid(),v.member_id,v.supervisor_auth_id,null,v.id,
    v.title||' · '||(select name from public.products where id=(v.terms->>'product_id')::uuid)||' × '||(v.terms->>'units'),
    'product',0,'pending') returning id into claim;
  update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(p_recipient->>'name'),
    phone=p_recipient->>'phone',address=btrim(p_recipient->>'address') where claim_id=claim;
  perform naturecare_private.route_reward_delivery(claim,p_recipient);
  update naturecare_private.reward_vouchers set claim_id=claim,used_at=clock_timestamp() where id=v.id;
  select * into strict f from naturecare_private.marketer_reward_fulfilment where claim_id=claim;
  return naturecare_private.club_fulfilment_public(f);
end $function$;

-- Compare the immutable sale terms and destination already stored in the
-- reward receipt. Never use today's price or member details for replay.
create function naturecare_private.plus_check_claim(p_claim uuid, p_cost integer, p_recipient jsonb)
returns void language plpgsql set search_path='' as $$
declare
  c naturecare_private.marketer_reward_claims;
  f naturecare_private.marketer_reward_fulfilment;
  phone text:=translate(p_recipient->>'phone','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789');
begin
  select * into strict c from naturecare_private.marketer_reward_claims where id=p_claim;
  select * into strict f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim;
  if c.cost is distinct from p_cost
    or (c.kind='voucher' and c.reward_spec is distinct from p_recipient->'expected_voucher')
    or (p_recipient ? 'expected_cash' and f.cash is distinct from (p_recipient->>'expected_cash')::numeric)
    or (p_recipient ? 'expected_terms' and f.terms is distinct from p_recipient->>'expected_terms')
    or (p_recipient ? 'expected_delivery' and f.delivery_method is distinct from p_recipient->>'expected_delivery')
    or (c.kind in ('product','gift') and row(f.recipient_name,f.phone,f.address) is distinct from
      row(btrim(p_recipient->>'name'),phone,btrim(p_recipient->>'address')))
    or (f.area_id is not null and row(f.province_id,f.area_id,coalesce(f.recipient_note,'')) is distinct from
      row((p_recipient->>'province_id')::uuid,(p_recipient->>'area_id')::uuid,btrim(coalesce(p_recipient->>'note',''))))
    then raise exception 'تختلف بيانات المحاولة عن طلب الجائزة المحفوظ' using errcode='22023';
  end if;
end $$;
revoke all on function naturecare_private.plus_check_claim(uuid,integer,jsonb) from public,anon,authenticated,service_role;

-- Insert the checks inside the existing critical sections, after the
-- membership and source checks, before returning the saved result.
do $patch$
declare src text; changed text; item record;
begin
  for item in select * from (values
    ('naturecare_private.marketer_redeem_before_delivery(uuid,uuid,integer)',
      $old$prior.member_id<>member or prior.reward_id<>p_reward$old$,
      $new$prior.cost<=0 or prior.member_id is distinct from member or prior.reward_id is distinct from p_reward or prior.cost is distinct from p_expected$new$),
    ('naturecare_private.marketer_club_redeem_before_delivery(uuid,uuid,integer,jsonb)',
      $old$if c.member_id<>member or c.reward_id<>p_reward then raise exception 'مرجع استبدال غير صالح';end if;return public.marketer_programme();$old$,
      $new$if c.cost<=0 or c.member_id is distinct from member or c.reward_id is distinct from p_reward then raise exception 'مرجع استبدال غير صالح';end if;
  perform naturecare_private.plus_check_claim(p_claim,p_expected,p_recipient);
  return public.marketer_programme();$new$),
    ('public.supervisor_club_redeem(uuid,uuid,integer,jsonb)',
      $old$if c.leader_auth_id is distinct from me or c.reward_id is distinct from p_reward then raise exception 'مرجع استبدال غير صالح'; end if;$old$,
      $new$if c.cost<=0 or c.leader_auth_id is distinct from me or c.reward_id is distinct from p_reward then raise exception 'مرجع استبدال غير صالح'; end if;
    perform naturecare_private.plus_check_claim(p_claim,p_expected,v_recipient);$new$),
    ('naturecare_private.claim_company_goal(uuid,uuid,jsonb,boolean)',
      $old$if prior is not null then return public.marketer_programme(); end if;$old$,
      $new$if prior is not null then
   perform naturecare_private.plus_check_claim(prior,0,recipient);
   return public.marketer_programme();
 end if;$new$)
    ) as guards(signature,needle,replacement)
  loop
    src:=pg_get_functiondef(item.signature::regprocedure);
    changed:=replace(src,item.needle,item.replacement);
    if src=changed then raise exception 'Unexpected claim contract: %',item.signature; end if;
    execute changed;
  end loop;
end $patch$;

-- Opening a supervisor's points screen must never submit a previously
-- unreceived redemption. Wait for an in-flight writer using its lock order.
-- Null means unknown, so the device must keep the original request.
create function public.supervisor_redemption_result(p_claim uuid,p_reward uuid,p_expected integer,p_recipient jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  me uuid:=naturecare_private.points_supervisor();
  c naturecare_private.marketer_reward_claims;
begin
  if me is null then raise exception 'غير مسموح' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(61372,hashtext(me::text));
  perform pg_advisory_xact_lock(61374,hashtext(me::text));
  select * into c from naturecare_private.marketer_reward_claims where id=p_claim and leader_auth_id=me;
  if not found then return null; end if;
  if c.cost<=0 or c.reward_id is distinct from p_reward then
    raise exception 'مرجع استبدال غير صالح' using errcode='22023';
  end if;
  perform naturecare_private.plus_check_claim(p_claim,p_expected,p_recipient);
  return public.supervisor_points();
end $$;
revoke all on function public.supervisor_redemption_result(uuid,uuid,integer,jsonb) from public,anon;
grant execute on function public.supervisor_redemption_result(uuid,uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
