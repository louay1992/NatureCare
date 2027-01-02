-- Receipt lookup only. The existing award and single receipt functions stay untouched.
begin;
set local lock_timeout = '5s';

-- The same checks as plus_check_claim, applied to two joined records rather
-- than selecting the claim and fulfilment again for every candidate.
create function naturecare_private.plus_matches_receipt(
  c naturecare_private.marketer_reward_claims, f naturecare_private.marketer_reward_fulfilment,
  p_cost integer, p_recipient jsonb
) returns boolean language plpgsql immutable set search_path='' as $$
declare
  phone text:=translate(p_recipient->>'phone','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789');
begin
  if c.cost is distinct from p_cost
    or (c.kind='voucher' and c.reward_spec is distinct from p_recipient->'expected_voucher')
    or (p_recipient ? 'expected_cash' and f.cash is distinct from (p_recipient->>'expected_cash')::numeric)
    or (p_recipient ? 'expected_terms' and f.terms is distinct from p_recipient->>'expected_terms')
    or (p_recipient ? 'expected_delivery' and f.delivery_method is distinct from p_recipient->>'expected_delivery')
    or (c.kind in ('product','gift') and row(f.recipient_name,f.phone,f.address) is distinct from
      row(btrim(p_recipient->>'name'),phone,btrim(p_recipient->>'address')))
    or (f.area_id is not null and row(f.province_id,f.area_id,coalesce(f.recipient_note,'')) is distinct from
      row((p_recipient->>'province_id')::uuid,(p_recipient->>'area_id')::uuid,btrim(coalesce(p_recipient->>'note',''))))
    then return false;
  end if;
  return true;
exception when data_exception then return false;
end $$;
revoke all on function naturecare_private.plus_matches_receipt(naturecare_private.marketer_reward_claims,
  naturecare_private.marketer_reward_fulfilment, integer, jsonb) from public, anon, authenticated, service_role;

-- Fail the migration if the source validator changed. Strip only local record
-- declarations, individual selects and the exception/return plumbing.
do $guard$
declare original text; actual text;
begin
  select prosrc into strict original from pg_proc where oid='naturecare_private.plus_check_claim(uuid,integer,jsonb)'::regprocedure;
  select prosrc into strict actual from pg_proc where oid='naturecare_private.plus_matches_receipt(naturecare_private.marketer_reward_claims,naturecare_private.marketer_reward_fulfilment,integer,jsonb)'::regprocedure;
  original := replace(original, $a$  c naturecare_private.marketer_reward_claims;
  f naturecare_private.marketer_reward_fulfilment;
$a$, '');
  original := replace(original, $a$  select * into strict c from naturecare_private.marketer_reward_claims where id=p_claim;
  select * into strict f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim;
$a$, '');
  original := replace(original, $a$    then raise exception 'تختلف بيانات المحاولة عن طلب الجائزة المحفوظ' using errcode='22023';
$a$, $a$    then return false;
$a$);
  original := replace(original, $a$  end if;
end $a$, $a$  end if;
  return true;
exception when data_exception then return false;
end $a$);
  if btrim(original) is distinct from btrim(actual) then raise exception 'plus_check_claim changed'; end if;
end $guard$;

create function public.supervisor_redemption_results(p_owner uuid, p_claims jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid := naturecare_private.points_supervisor(); matches uuid[];
begin
  if me is null or me is distinct from p_owner then raise exception 'غير مسموح' using errcode='42501'; end if;
  if jsonb_typeof(p_claims) is distinct from 'array' or jsonb_array_length(p_claims) > 100 then
    raise exception 'اختاري حتى 100 طلب' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(61372,hashtext(me::text));
  perform pg_advisory_xact_lock(61374,hashtext(me::text));
  with wanted as materialized (
    select n, x->'recipient' recipient,
      case when pg_input_is_valid(x->>'id','uuid') then (x->>'id')::uuid end id,
      case when pg_input_is_valid(x->>'reward','uuid') then (x->>'reward')::uuid end reward,
      case when pg_input_is_valid(x->>'cost','integer') then (x->>'cost')::integer end cost
    from jsonb_array_elements(p_claims) with ordinality as item(x,n)
  )
  select coalesce(array_agg(case when c.id is not null and f.claim_id is not null
      and jsonb_typeof(w.recipient)='object'
      and naturecare_private.plus_matches_receipt(c,f,w.cost,w.recipient)
    then c.id end order by w.n), '{}'::uuid[]) into matches
    from wanted w
    left join naturecare_private.marketer_reward_claims c
      on c.id=w.id and c.leader_auth_id=me and c.cost>0 and c.reward_id=w.reward
    left join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id;
  return jsonb_build_object('owner', me, 'matched', matches, 'points',
    case when cardinality(array_remove(matches,null)) > 0 then public.supervisor_points() end);
end $$;
revoke all on function public.supervisor_redemption_results(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.supervisor_redemption_results(uuid,jsonb) to authenticated;
commit;
