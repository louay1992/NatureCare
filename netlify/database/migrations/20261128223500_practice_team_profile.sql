alter table practice_accounts add column province_name text;
alter table practice_teams add column default_margin numeric(7,2)
  check (default_margin between 0 and 1000);
