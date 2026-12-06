// Public deployment identity, never a credential. Preview fails closed to its own origin: the preview console
// (scripts/build-preview-console.cjs), the only browser that calls the preview functions.
export const PREVIEW_BACKEND = "https://hhlxiiflagorbnodmhed.supabase.co";
export const PREVIEW_ORIGIN = "https://naturecare-preview-console.netlify.app";
type Environment = {get(name:string):string|undefined};
export function runtimeSettings(env:Environment) {
  const preview = env.get("SUPABASE_URL")?.replace(/\/$/, "") === PREVIEW_BACKEND;
  return {preview, appOrigin:preview ? PREVIEW_ORIGIN : env.get("APP_ORIGIN")};
}
