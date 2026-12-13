-- Store redemptions, monthly awards and prize draws share one voucher table. Each
-- entitlement has one owner. A supervisor's auth ID cannot be a membership ID.
begin;
set local lock_timeout = '5s';

alter table naturecare_private.reward_vouchers
  alter column member_id drop not null,
  add column supervisor_auth_id uuid references auth.users(id),
  add constraint reward_voucher_owner check (num_nonnulls(member_id, supervisor_auth_id) = 1);
create index reward_vouchers_supervisor
  on naturecare_private.reward_vouchers(supervisor_auth_id, issued_at desc, id)
  where supervisor_auth_id is not null;

commit;
