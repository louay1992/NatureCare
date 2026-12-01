// A minimal Storage schema for SQL/RLS acceptance only. Binary HTTP handling belongs to the local preview host.
async function installPeerStorageFixture(db) {
 await db.exec(`create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text not null,name text not null,metadata jsonb not null,primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated,anon;
  grant select,insert,update,delete on storage.objects to authenticated,anon;
  -- Deliberately broad legacy policy: the peer bucket must remain private for both JWT roles.
  create policy fixture_other_bucket_allow on storage.objects for all to public using(true) with check(true);`);
}
module.exports={installPeerStorageFixture};
