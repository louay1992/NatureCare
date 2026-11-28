-- Dedicated training database. No production Auth identities, orders, or payment tables.
create table practice_accounts (
  id uuid primary key,
  role text not null check(role in ('marketer','supervisor','manager','captain','admin')),
  phone text not null unique check(phone ~ '^000[0-9]{7}$'),
  name text not null,
  password_hash text not null,
  supervisor uuid references practice_accounts(id),
  captain uuid references practice_accounts(id),
  approved boolean not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table practice_challenges (
  digest text primary key, account_id uuid not null references practice_accounts(id),
  expires_at timestamptz not null, attempts int not null default 0, issued_at timestamptz not null default now()
);
create index practice_challenges_account on practice_challenges(account_id);
create table practice_sessions (
  digest text primary key, account_id uuid not null references practice_accounts(id), expires_at timestamptz not null
);
create index practice_sessions_account on practice_sessions(account_id);
create table practice_orders (
  id uuid primary key, request_id uuid not null, marketer uuid not null references practice_accounts(id),
  captain uuid not null references practice_accounts(id), quantity int not null check(quantity between 1 and 20),
  status text not null check(status in ('assigned','in_delivery','delivered')), created_at timestamptz not null default now(),
  unique(marketer,request_id)
);
