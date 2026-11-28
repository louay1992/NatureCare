alter table practice_accounts drop constraint practice_accounts_role_check,
  add constraint practice_accounts_role_check check(role in ('marketer','supervisor','manager','deputy','captain','admin'));
create table practice_teams(
  id uuid primary key, name text not null check(length(trim(name)) between 1 and 120),
  join_code text not null unique check(join_code ~ '^[A-Z0-9]{6,24}$'),
  supervisor_id uuid not null references practice_accounts(id),
  manager_id uuid references practice_accounts(id), deputy_id uuid references practice_accounts(id),
  active boolean not null default true
);
alter table practice_accounts add column team_id uuid references practice_teams(id);
create index practice_accounts_team on practice_accounts(team_id);
