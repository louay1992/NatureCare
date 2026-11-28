-- One-time reset of the isolated training directory. Keep production identities,
-- team definitions and order history. New accounts after the request are out of scope.
do $reset$
declare
  targets uuid[];
begin
  lock table practice_accounts, practice_teams, practice_orders,
    practice_challenges, practice_sessions in share row exclusive mode;
  select array_agg(id) into targets from practice_accounts
  where created_at <= timestamptz '2026-11-28 19:50:20+00'
     or id in ('e8869042-1bc9-450d-9b66-c84f3376b0ad','ffacc426-eeb3-46df-a635-d6277df9321b',
               '9adcd8fb-f44d-4cc9-bdb5-75c91150f921','879f3075-3bc8-4ca0-8ba9-82f061bf9c1c');
  if targets is null then return; end if;

  delete from practice_sessions where account_id=any(targets);
  delete from practice_challenges where account_id=any(targets);
  update practice_accounts set captain=null where captain=any(targets);
  update practice_accounts set supervisor=null where supervisor=any(targets);

  -- A team without a supervisor can be reassigned from team settings.
  alter table practice_teams alter column supervisor_id drop not null;
  update practice_teams set supervisor_id=null, active=false where supervisor_id=any(targets);
  update practice_teams set manager_id=null where manager_id=any(targets);
  update practice_teams set deputy_id=null where deputy_id=any(targets);
  alter table practice_teams add constraint practice_active_team_supervisor
    check (not active or supervisor_id is not null);

  if exists(select from practice_orders where marketer=any(targets) or captain=any(targets)) then
    alter table practice_orders alter column marketer drop not null, alter column captain drop not null;
    update practice_orders set marketer=null where marketer=any(targets);
    update practice_orders set captain=null where captain=any(targets);
    -- Existing detached rows retain their original quantity, date and status.
    -- All subsequent inserts must still belong to two accounts.
    alter table practice_orders add constraint practice_new_order_accounts
      check (marketer is not null and captain is not null) not valid;
  end if;

  delete from practice_accounts where id=any(targets);
  if exists(select from practice_accounts where id=any(targets)) then
    raise exception 'Training directory reset incomplete';
  end if;
end $reset$;
