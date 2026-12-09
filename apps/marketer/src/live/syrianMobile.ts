// The app and Edge Functions execute the same pure parser. SQL parity is tested
// with the contract fixtures; no platform-specific normalization lives here.
export * from "../../../../supabase/functions/_shared/syrian-mobile.ts";
