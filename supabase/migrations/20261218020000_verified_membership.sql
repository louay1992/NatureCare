begin;
-- Operator-only ledger. Authorization expires at transaction end, even on an
-- interrupted run. No client RPC, app flag, global limit change or reusable key.
create table naturecare_private.verified_membership_import (
 source_id bigint primary key check(source_id>0),
 source_team bigint not null references naturecare_private.transfer_teams(source_id),
 batch uuid not null, member_id uuid unique not null, account_id uuid unique not null,
 seller_id uuid unique not null, team_id uuid not null, supervisor_id uuid not null,
 province_source text not null,
 opened_at timestamptz not null default clock_timestamp(),
 transaction_id xid8 not null default pg_current_xact_id(),
 linked_at timestamptz
);
revoke all on naturecare_private.verified_membership_import from public, anon, authenticated, service_role;
create index verified_membership_batch on naturecare_private.verified_membership_import(batch);

create or replace function naturecare_private.team_capacity_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cap int; active_count int;
begin
 if new.status not in ('approved','pending') then return new; end if;
 if tg_op='UPDATE' and old.team_id=new.team_id and old.status=new.status then return new; end if;
 perform pg_advisory_xact_lock(61373,hashtext(new.team_id::text));
 select team_capacity into cap from public.commerce_settings where id;
 if tg_op='INSERT' and new.status='approved' then
   update naturecare_private.verified_membership_import v set linked_at=clock_timestamp()
   from naturecare_private.transfer_teams x
   join public.sales_teams t on t.id=x.team_id
   join naturecare_private.transfer_people p on p.supervisor_key=x.supervisor_key
   join naturecare_private.staff_accounts a on a.user_id=new.auth_user_id
   join public.marketers m on m.id=new.marketer_id
   where v.member_id=new.id and v.account_id=new.auth_user_id and v.seller_id=new.marketer_id
     and v.transaction_id=pg_current_xact_id() and v.linked_at is null
     and v.source_team=x.source_id and x.hold is null and t.active
     and v.team_id=t.id and v.team_id=new.team_id and v.supervisor_id=t.supervisor_auth_id
     and p.user_id=v.supervisor_id and a.role='marketer' and a.phone=new.phone
     and a.name=new.name and a.province_id=new.province_id and m.phone=new.phone and m.active and m.name=new.name;
   if found then return new; end if;
   if exists(select from naturecare_private.verified_membership_import where member_id=new.id) then
     raise exception 'Invalid or expired membership import';
   end if;
 end if;
 select count(*) into active_count from public.marketer_memberships m
 where m.team_id=new.team_id and m.status='approved' and m.id<>new.id;
 if active_count>=coalesce(cap,100) then
   raise exception 'الفريق مكتمل: % مسوّقة مفعّلة من %. لا يمكن تفعيل مسوّقة إضافية فيه.',active_count,coalesce(cap,100);
 end if;
 return new;
end $$;
revoke all on function naturecare_private.team_capacity_guard() from public,anon,authenticated,service_role;
commit;
