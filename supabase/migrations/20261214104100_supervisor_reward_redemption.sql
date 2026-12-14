-- Prize drawer and redemption for the real owner (wheel, monthly and store).
-- The wheel ID is a draw key only. Every actual voucher and claim belongs to
-- the typed seller, including when both women belong to the same team.
begin;
set local lock_timeout = '5s';

create or replace function public.marketer_reward_vouchers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user();
begin
  if member is null and me is null then perform naturecare_private.reward_wheel_staff(); end if;
  return coalesce((select jsonb_agg(naturecare_private.reward_voucher_json(v) order by v.issued_at desc,v.id)
    from naturecare_private.reward_vouchers v where v.member_id=member or v.supervisor_auth_id=me),'[]'::jsonb);
end $$;

create or replace function naturecare_private.reward_lock_before_svoucher(p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid := naturecare_private.reward_selection(p_items);
begin
  if v is not null then
    perform 1 from naturecare_private.reward_vouchers where id=v
      and (member_id=naturecare_private.member_id() or supervisor_auth_id=naturecare_private.supervisor_storefront_user())
      for update;
  end if;
end $$;

-- Retain all validators, delivery and gift stock checks, anti-stacking rules, cents
-- allocation and single-use commit logic. Only extend their owner predicates.
do $patch$
declare fn regprocedure; src text; changed text;
begin
  foreach fn in array array[
    'naturecare_private.reward_apply(jsonb,uuid,text)'::regprocedure,
    'naturecare_private.reward_commit_before_svoucher(uuid,jsonb)'::regprocedure,
    'naturecare_private.wheel_customer_reward(jsonb,jsonb)'::regprocedure
  ] loop
    src:=pg_get_functiondef(fn);
    changed:=replace(src,'and member_id=naturecare_private.member_id()',
      'and (member_id=naturecare_private.member_id() or supervisor_auth_id=naturecare_private.supervisor_storefront_user())');
    if changed=src then raise exception 'Missing reward owner check in %',fn; end if;
    if fn='naturecare_private.wheel_customer_reward(jsonb,jsonb)'::regprocedure then
      src:=changed;
      changed:=replace(src,'d.id=v.id and d.member_id=v.member_id',
        'd.id=v.id and (d.member_id=v.member_id or exists(select 1 from naturecare_private.supervisor_wheel_accounts w
           where w.user_id=v.supervisor_auth_id and w.wheel_id=d.member_id))');
      if changed=src then raise exception 'Missing draw owner check in %',fn; end if;
    end if;
    execute changed;
  end loop;

  src:=pg_get_functiondef('naturecare_private.club_claim_snapshot()'::regprocedure);
  changed:=replace(src,'id = new.wheel_voucher_id and member_id = new.member_id',
    'id = new.wheel_voucher_id and member_id is not distinct from new.member_id
      and supervisor_auth_id is not distinct from new.leader_auth_id');
  if changed=src then raise exception 'Missing claim voucher owner check'; end if;
  execute changed;
end $patch$;

-- Reuse the same advice thresholds and checks. A supervisor preview must price
-- the basket in the same seller context as supervisor_quote_sale. When the UI
-- supplies no team for a personal order, use her current primary team.
do $patch$
declare src text; changed text;
begin
  src:=pg_get_functiondef('public.marketer_reward_advice(text,jsonb,uuid,uuid,uuid,uuid)'::regprocedure);
  if strpos(src,'m uuid := naturecare_private.reward_wheel_staff();')=0
     or strpos(src,'v.member_id=m and v.used_at')=0
     or strpos(src,'q:=naturecare_private.quote_order(m,area.province_id,area.id,p_items);')=0
     or strpos(src,'coalesce(p_team,(select team_id from public.marketer_memberships where id=m))')=0
  then raise exception 'Unexpected reward advice contract'; end if;
  changed:=replace(src,'m uuid := naturecare_private.reward_wheel_staff();',
    'm uuid := naturecare_private.reward_wheel_staff();
     me uuid := naturecare_private.supervisor_storefront_user();
     previous_seller text := current_setting(''naturecare.seller'',true);');
  changed:=replace(changed,'v.member_id=m and v.used_at',
    '((me is null and v.member_id=m) or v.supervisor_auth_id=me) and v.used_at');
  changed:=replace(changed,'coalesce(p_team,(select team_id from public.marketer_memberships where id=m))',
    'coalesce(p_team,case when me is null then (select team_id from public.marketer_memberships where id=m)
      else (naturecare_private.supervisor_sale_team()).id end)');
  changed:=replace(changed,'q:=naturecare_private.quote_order(m,area.province_id,area.id,p_items);',
    'if me is not null then
       perform naturecare_private.supervisor_sale_context();
       q:=naturecare_private.quote_order(null,area.province_id,area.id,p_items);
       perform set_config(''naturecare.seller'',coalesce(previous_seller,''''),true);
     else
       q:=naturecare_private.quote_order(m,area.province_id,area.id,p_items);
     end if;');
  execute changed;
end $patch$;

create or replace function public.marketer_reward_product_claim(p_voucher uuid, p_recipient jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid:=naturecare_private.supervisor_storefront_user();
  v naturecare_private.reward_vouchers; f naturecare_private.marketer_reward_fulfilment; claim uuid;
begin
  if member is null and me is null then perform naturecare_private.reward_wheel_staff(); end if;
  perform pg_advisory_xact_lock(61374,hashtext(coalesce(member,me)::text));
  select * into v from naturecare_private.reward_vouchers where id=p_voucher
    and (member_id=member or supervisor_auth_id=me) for update;
  if v.id is null or v.kind<>'product_delivery' then raise exception 'جائزة منتج غير صالحة لحسابك'; end if;
  if v.claim_id is not null then
    select * into strict f from naturecare_private.marketer_reward_fulfilment where claim_id=v.claim_id;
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
end $$;

commit;
