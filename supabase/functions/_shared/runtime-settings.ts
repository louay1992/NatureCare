// Public deployment identity, never a credential. Preview fails closed to its own origin.
export const PREVIEW_BACKEND = "https://hhlxiiflagorbnodmhed.supabase.co";
export const PREVIEW_ORIGIN = "https://naturecare-quick-preview.louay-darweesh.chatgpt.site";
type Environment = {get(name:string):string|undefined};
export function runtimeSettings(env:Environment) {
  const preview = env.get("SUPABASE_URL")?.replace(/\/$/, "") === PREVIEW_BACKEND;
  return {preview, appOrigin:preview ? PREVIEW_ORIGIN : env.get("APP_ORIGIN")};
}
