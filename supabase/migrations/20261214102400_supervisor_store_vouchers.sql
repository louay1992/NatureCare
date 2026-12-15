create or replace function public.supervisor_club_redeem(p_claim uuid, p_reward uuid, p_expected integer, p_recipient jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.points_supervisor(); r public.marketer_rewards; c naturecare_private.marketer_reward_claims;
  v_recipient jsonb := coalesce(p_recipient, '{}'::jsonb); v_available bigint; v_used bigint;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_claim is null or p_reward is null then raise exception 'مرجع استبدال غير صالح'; end if;
  -- A recipient number in Arabic-Indic or Eastern Arabic-Indic digits is the same number (review NC355-124).
  if jsonb_typeof(v_recipient -> 'phone') = 'string' then
    v_recipient := jsonb_set(v_recipient, '{phone}', to_jsonb(translate(v_recipient ->> 'phone', '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')));
  end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  perform pg_advisory_xact_lock(61374, hashtext(me::text));
  select * into c from naturecare_private.marketer_reward_claims where id = p_claim;
  if found then
    if c.leader_auth_id is distinct from me or c.reward_id is distinct from p_reward then raise exception 'مرجع استبدال غير صالح'; end if;
    return public.supervisor_points();
  end if;
  if not naturecare_private.points_redeem_open() then
    raise exception 'الاستبدال متاح ما دمتِ تشرفين على فريق فعّال';
  end if;
  select * into r from public.marketer_rewards where id = p_reward for update;
  if not found or not r.active or r.archived_at is not null or r.quantity <= 0 or r.starts_at > now() or r.ends_at <= now() then
    raise exception 'العرض غير متاح حالياً';
  end if;
  -- A voucher is issued only from the reviewed specification, after the
  -- same approval step as a marketer's store redemption.
  if r.kind='voucher' and (v_recipient->'expected_voucher') is distinct from
      jsonb_build_object('kind',r.voucher_kind,'value',r.voucher_value,'terms',r.voucher_terms) then
    raise exception 'تغيّرت شروط القسيمة؛ راجعيها مجدداً';
  end if;
  if r.points is distinct from p_expected then raise exception 'تغيّرت تكلفة العرض؛ راجعي النقاط من جديد'; end if;
  if v_recipient ->> 'expected_revision' is distinct from naturecare_private.club_reward_revision(r) then
    raise exception 'تغيّر العرض بعد أن فتحتِه؛ راجعيه ثم أكّدي من جديد';
  end if;
  if (v_recipient ? 'expected_cash' and (v_recipient ->> 'expected_cash')::numeric is distinct from r.cash)
    or (v_recipient ? 'expected_terms' and v_recipient ->> 'expected_terms' is distinct from r.terms)
    or (v_recipient ? 'expected_delivery' and v_recipient ->> 'expected_delivery' is distinct from r.delivery_method) then
    raise exception 'تغيّرت شروط الجائزة؛ راجعيها مجدداً';
  end if;
  if r.kind not in ('cash','voucher') then perform naturecare_private.club_validate_recipient(v_recipient); end if;
  perform naturecare_private.supervisor_point_settle(me);
  select b.available into v_available from naturecare_private.supervisor_point_balance(me) b;
  if v_available < r.points then raise exception 'النقاط المتاحة لا تكفي'; end if;
  insert into naturecare_private.marketer_reward_claims(id, member_id, leader_auth_id, reward_id, reward_name, kind, cost, state, decided_at)
  values (p_claim, null, me, r.id, r.name, r.kind, r.points, case when r.kind = 'cash' then 'fulfilled' else 'pending' end,
    case when r.kind = 'cash' then now() end);
  v_used:=naturecare_private.supervisor_point_take(me,p_claim,r.points);
  if v_used<>r.points then raise exception 'النقاط المتاحة لا تكفي'; end if;
  update public.marketer_rewards set quantity = quantity - 1 where id = r.id;
  if r.kind = 'cash' then
    perform naturecare_private.ledger_add(me, 'supervisor', 'admin_reward', r.cash, null, null, 'استبدال نقاط · ' || r.name, me,
      'supervisor-redemption:' || p_claim);
    perform naturecare_private.leader_notify(me, 'club_reward', 'استبدال النقاط', 'أُضيف مبلغ الجائزة إلى رصيدكِ: ' || r.name,
      null, p_claim, null, 'club-reward:' || p_claim || ':created');
  elsif r.kind='voucher' then
    perform naturecare_private.leader_notify(me,'club_reward','طلب قسيمة',
      'سُجّل طلب القسيمة للمراجعة.',null,p_claim,null,'club-reward:'||p_claim||':created');
  else
    update naturecare_private.marketer_reward_fulfilment set recipient_name = btrim(v_recipient ->> 'name'), phone = v_recipient ->> 'phone',
      address = btrim(v_recipient ->> 'address') where claim_id = p_claim;
    if r.kind = 'product' then
      perform naturecare_private.route_reward_delivery(p_claim, v_recipient);
    else
      perform naturecare_private.leader_notify(me, 'club_reward', 'استبدال النقاط', 'سُجّل طلب الجائزة للمتابعة: ' || r.name,
        null, p_claim, null, 'club-reward:' || p_claim || ':created');
    end if;
  end if;
  return public.supervisor_points();
end $$;

-- The pending claim captures immutable reward_spec. Fulfilment issues one
-- voucher, to the same owner, with its own deadline starting on approval.
create or replace function naturecare_private.store_voucher_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind='voucher' and old.state='pending' and new.state='fulfilled' then
    if new.reward_spec is null then raise exception 'بيانات القسيمة غير مكتملة'; end if;
    insert into naturecare_private.reward_vouchers(id,member_id,supervisor_auth_id,kind,title,value,terms,expires_at,store_claim_id)
    values(new.id,new.member_id,new.leader_auth_id,new.reward_spec->>'kind',new.reward_name,
      (new.reward_spec->>'value')::numeric,new.reward_spec->'terms',
      clock_timestamp()+make_interval(days=>(new.reward_spec->'terms'->>'valid_days')::integer),new.id);
    if new.member_id is not null then
      insert into naturecare_private.marketer_notices(member_id,kind,title,body)
      values(new.member_id,'points','قسيمتك جاهزة','تم اعتماد استبدال النقاط. القسيمة متاحة في Plus ← قسائمي.');
    end if;
    -- The leader_reward_stage trigger already informs the supervisor.
  end if;
  return null;
end $$;
