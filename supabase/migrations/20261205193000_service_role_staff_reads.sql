begin;
-- Edge functions read staff identities with the service role: admin-set-password reads admins and captains, and
-- native-device reads captains. Production already allows these reads through a grant no migration made, so preview
-- and any database built from the migrations refused them. This records production's grant exactly: select only.
grant select on public.admins, public.captains to service_role;
commit;
