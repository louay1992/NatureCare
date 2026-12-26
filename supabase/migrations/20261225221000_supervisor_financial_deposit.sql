-- A financial deposit belongs to one signed-in person, never to a team or a selected seller.
-- Marketers keep their existing membership reference and exact JSON, including in-flight intents.
-- For supervisors use the staff registration, which is independent of the number of teams.
alter table naturecare_private.invest_deposits drop constraint financial_cash_only,
  add constraint financial_cash_only check (financial_member is null or
    (channel='captain_cash' and role in ('marketer','supervisor')));

create function naturecare_private.financial_deposit_target(p_actor uuid,p_role text,p_ref uuid)
returns jsonb language plpgsql set search_path='' as $$
declare a naturecare_private.staff_accounts;
begin
  if p_role='marketer' then
    return naturecare_private.tsa_deposit_target(p_actor,p_ref);
  end if;
  if p_role is distinct from 'supervisor' then raise exception 'راجعي الحساب'; end if;
  select s.* into a from naturecare_private.staff_accounts s
    join public.sales_teams t on t.supervisor_auth_id=s.user_id and t.active
    where s.user_id=p_actor and s.role='supervisor' and (p_ref is null or s.request_id=p_ref)
      and naturecare_private.leader_account_ok(s.user_id)
      and not exists(select from public.subscription_owners o where o.user_id=s.user_id)
    order by t.id limit 1 for share of s,t;
  if not found then raise exception 'الإيداع متاح لحساب المسوّقة أو المشرفة الفعّال فقط'; end if;
  return jsonb_build_object('role','supervisor','subject',a.user_id,'staff_request',a.request_id,'name',a.name);
end $$;
revoke all on function naturecare_private.financial_deposit_target(uuid,text,uuid)
  from public,anon,authenticated,service_role;

create or replace function naturecare_private.tsa_allowed(i naturecare_private.tsa_intents) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if i.kind='sale' then return coalesce(naturecare_private.tsa_sale_access(i.order_id),false); end if;
 return coalesce(i.actor=auth.uid() and
  case when i.kind='captain' then public.my_captain_id()=(i.target->>'subject')::uuid
   when i.kind='deposit' and i.target->>'role'='supervisor' then
      i.actor=naturecare_private.sales_actor() and exists(
       select from naturecare_private.staff_accounts a where a.user_id=i.actor and a.role='supervisor'
        and a.request_id=(i.target->>'staff_request')::uuid and naturecare_private.leader_account_ok(a.user_id)
        and exists(select from public.sales_teams t where t.supervisor_auth_id=a.user_id and t.active))
   else naturecare_private.member_id()=(i.target->>'membership_id')::uuid end,false);
end $$;

-- Retain the existing accounting, custody, locks, idempotency and owner MFA checks.
-- Fail atomically if any reviewed section has changed upstream.
do $patch$
declare part record; src text; fn regprocedure;
begin
  for part in select * from (values
    ('naturecare_private.tsa_reserve(naturecare_private.tsa_intents)',
     $$return naturecare_private.tsa_deposit_target(i.actor,naturecare_private.member_id());$$,
     $$if exists(select from naturecare_private.staff_accounts a where a.user_id=i.actor and a.role='supervisor') then
      return naturecare_private.financial_deposit_target(i.actor,'supervisor',null);
    end if;
    return naturecare_private.tsa_deposit_target(i.actor,naturecare_private.member_id());$$),
    ('naturecare_private.tsa_settle(naturecare_private.tsa_intents,text)',
     $$naturecare_private.tsa_deposit_target(i.actor,(i.target->>'membership_id')::uuid)$$,
     $$naturecare_private.financial_deposit_target(i.actor,coalesce(i.target->>'role','marketer'),
         coalesce(i.target->>'staff_request',i.target->>'membership_id')::uuid)$$),
    ('naturecare_private.tsa_settle(naturecare_private.tsa_intents,text)',
     $$'تغيّرت عضوية المسوّقة'$$,$$'تغيّرت أهلية الحساب للإيداع'$$),
    ('naturecare_private.tsa_settle(naturecare_private.tsa_intents,text)',
     $$ledger_add(i.actor,'marketer','shamcash_deposit'$$,
     $$ledger_add(i.actor,coalesce(i.target->>'role','marketer'),'shamcash_deposit'$$),
    ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)',
     $$perform naturecare_private.tsa_deposit_target(a.user_id,member);
  if a.role<>'marketer' or a.user_id is distinct from auth.uid() then raise exception 'راجعي الحساب'; end if;$$,
     $$if a.role not in ('marketer','supervisor') or a.user_id is distinct from auth.uid() then raise exception 'راجعي الحساب'; end if;
  if a.role='supervisor' then member:=a.request_id; end if;
  perform naturecare_private.financial_deposit_target(a.user_id,a.role,member);$$),
    ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)',
     $$t.user_id=a.user_id and t.financial_member=member$$,
     $$t.user_id=a.user_id and t.role=a.role and t.financial_member=member$$),
    ('public.financial_cash_deposit(uuid,numeric,uuid,text,text,text,integer)',
     $$d.user_id is distinct from a.user_id or d.financial_member is distinct from member$$,
     $$d.user_id is distinct from a.user_id or d.role is distinct from a.role or d.financial_member is distinct from member$$),
    ('public.captain_confirm_invest_deposit(uuid,integer,numeric,text)',
     $$naturecare_private.tsa_deposit_target(d.user_id,d.financial_member)$$,
     $$naturecare_private.financial_deposit_target(d.user_id,d.role,d.financial_member)$$),
    ('public.captain_confirm_invest_deposit(uuid,integer,numeric,text)',
     $$ledger_add(d.user_id,'marketer','courier_deposit'$$,$$ledger_add(d.user_id,d.role,'courier_deposit'$$),
    ('public.invest_admin_cash_deposit(uuid,uuid,integer,text,jsonb)',
     $$ledger_add(d.user_id,'marketer','courier_reversal'$$,$$ledger_add(d.user_id,d.role,'courier_reversal'$$),
    ('public.invest_home()', $$'role', a.role, 'currency', naturecare_private.currency_label()$$,
     $$'role', a.role, 'financial_deposit', r in ('marketer','supervisor'), 'currency', naturecare_private.currency_label()$$),
    ('public.owner_tsa(text,jsonb)',
     $$'party',t.target->>'name'$$,
     $$'deposit_role',case when t.kind='deposit' then coalesce(t.target->>'role','marketer') end,'party',t.target->>'name'$$)
  ) as edits(signature,needle,replacement) loop
    fn:=part.signature::regprocedure;
    src:=pg_get_functiondef(fn);
    if cardinality(string_to_array(src,part.needle)) is distinct from 2 then
      raise exception 'Missing or ambiguous financial deposit section in %',fn;
    end if;
    execute replace(src,part.needle,part.replacement);
  end loop;
end $patch$;

notify pgrst, 'reload schema';
