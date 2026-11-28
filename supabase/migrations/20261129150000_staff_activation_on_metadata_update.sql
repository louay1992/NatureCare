-- Supabase Auth creates a user with only its own provider metadata and then writes app_metadata in a separate
-- UPDATE inside the same transaction. The activation trigger watched INSERT only, so an account created by the
-- staff-create function existed in Auth but never received its staff account, team or membership, and the
-- request ticket stayed unused. Watch the update that first adds the ticket as well. A row inserted with the
-- ticket already present keeps working through the existing insert trigger, and an unrelated update does nothing.
create trigger nc_staff_after_auth_update after update of raw_app_meta_data on auth.users for each row
 when (new.raw_app_meta_data ? 'nc_staff_request' and not (old.raw_app_meta_data ? 'nc_staff_request'))
 execute function naturecare_private.activate_staff();
