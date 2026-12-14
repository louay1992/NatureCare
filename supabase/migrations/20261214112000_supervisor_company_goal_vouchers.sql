-- Company-goal vouchers share one code namespace, one issuing pool and
-- one ledger. A supervisor owns her award by staff identity. A manual
-- voucher still requires a genuine marketer membership.
begin;
set local lock_timeout = '5s';

alter table naturecare_private.marketer_goal_vouchers
  alter column member_id drop not null,
  add column supervisor_auth_id uuid references auth.users(id),
  add constraint goal_voucher_identity check (
    num_nonnulls(member_id,supervisor_auth_id)=1 and (supervisor_auth_id is null or source='goal')),
  add constraint goal_voucher_supervisor_once unique(goal_id,supervisor_auth_id);
create index goal_voucher_supervisor_history
  on naturecare_private.marketer_goal_vouchers(supervisor_auth_id,issued_at desc,id)
  where supervisor_auth_id is not null;

create or replace function naturecare_private.goal_voucher_public(v naturecare_private.marketer_goal_vouchers)
returns jsonb language sql stable set search_path = '' as $$
  select (to_jsonb(v)-array['member_id','supervisor_auth_id','issued_by','cancelled_by','operation_id'])
    ||jsonb_build_object('status',naturecare_private.club_voucher_status(v))
    ||case when v.supervisor_auth_id is not null then '{"seller_role":"supervisor"}'::jsonb else '{}'::jsonb end
$$;

-- An exchanged piece carries its new sale basis. Use the retained quantity
-- and the recorded seller price, before personal profit, excluding offers
-- that do not earn awards. Never infer a historical price from the catalogue.
create function naturecare_private.supervisor_goal_voucher_base(p_order uuid)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum((i.qty-i.wallet_returned_qty)*i.marketer_price),0)::numeric(14,2)
  from naturecare_private.exchange_sale_lines i
  where i.order_id=p_order and i.qty>i.wallet_returned_qty and naturecare_private.offer_counts(i.offer)
$$;

create function naturecare_private.supervisor_goal_vouchers(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since_at timestamptz; team uuid;
begin
  if p_user is null or p_user is distinct from naturecare_private.supervisor_storefront_user() then
    raise exception 'غير مسموح';
  end if;
  team:=(naturecare_private.my_primary_team(p_user)).id;
  select min(v.issued_at) into since_at from naturecare_private.marketer_goal_vouchers v
    where v.supervisor_auth_id=p_user and v.state='active' and v.kind='percent' and v.expires_at>now();
  return jsonb_build_object('voucher_schema',1,
    'vouchers',coalesce((select jsonb_agg(naturecare_private.goal_voucher_public(v) order by v.issued_at desc,v.id)
      from (select * from naturecare_private.marketer_goal_vouchers
            where supervisor_auth_id=p_user order by issued_at desc,id limit 100) v),'[]'::jsonb),
    'voucher_orders',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'order_no',x.order_no,
        'created_at',x.created_at,'delivered_at',x.delivered_at,
        'base',naturecare_private.supervisor_goal_voucher_base(x.id)) order by x.delivered_at desc,x.id)
      from (select o.* from public.orders o where since_at is not null and o.seller_auth_id=p_user
        and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,p_user)
        and o.status='delivered' and o.created_at>=since_at
        and not exists(select from naturecare_private.marketer_goal_vouchers v where v.order_id=o.id)
        order by o.delivered_at desc,o.id limit 30) x),'[]'::jsonb));
end $$;
revoke all on function naturecare_private.supervisor_goal_voucher_base(uuid),
  naturecare_private.supervisor_goal_vouchers(uuid) from public, anon, authenticated, service_role;

-- Protect the existing contract as soon as the membership FK is made
-- nullable. The full shared redemption contract follows the goal locks.
do $$
declare src text:=pg_get_functiondef('public.marketer_redeem_goal_voucher(uuid,uuid)'::regprocedure); patched text;
begin
  patched:=replace(src,'v.member_id<>member','v.member_id is distinct from member');
  if patched=src then raise exception 'Unexpected voucher ownership gate'; end if;
  execute patched;
end $$;

-- Restore repair must not discard every legitimate non-member voucher.
-- Preserve used amounts, order numbers and ledger references after recovery.
create or replace function naturecare_private.goal_voucher_restore_repair() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from naturecare_private.marketer_goal_vouchers v
    where (v.member_id is not null and not exists(select from public.marketer_memberships m where m.id=v.member_id))
       or (v.supervisor_auth_id is not null and not exists(select from auth.users u where u.id=v.supervisor_auth_id));
  update naturecare_private.marketer_goal_vouchers v set order_id=null
    where order_id is not null and not exists(select from public.orders o where o.id=v.order_id);
end $$;
commit;
