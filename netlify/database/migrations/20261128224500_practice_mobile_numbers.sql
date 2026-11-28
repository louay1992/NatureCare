-- Keep previously issued training numbers valid alongside Syrian mobile numbers.
alter table practice_accounts drop constraint practice_accounts_phone_check,
  add constraint practice_accounts_phone_check
  check (phone ~ '^09[0-9]{8}$' or phone ~ '^000[0-9]{7}$');
