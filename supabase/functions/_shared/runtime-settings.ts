import { marketerRequestOrigin } from "./app-origins.ts";

// Public deployment identity, never a credential. Preview fails closed to its own origin: the preview console
// (scripts/build-preview-console.cjs), the only browser that calls the preview functions.
export const PREVIEW_BACKEND = "https://hhlxiiflagorbnodmhed.supabase.co";
export const PREVIEW_ORIGIN = "https://naturecare-preview-console.netlify.app";
export const SYRIAN_MOBILE_REVIEW_ORIGIN = "https://naturecare-syrian-mobile-review.louay-darweesh.chatgpt.site";
type Environment = {get(name:string):string|undefined};
export function runtimeSettings(env:Environment) {
  const preview = env.get("SUPABASE_URL")?.replace(/\/$/, "") === PREVIEW_BACKEND;
  return {preview, appOrigin:preview ? PREVIEW_ORIGIN : env.get("APP_ORIGIN")};
}

// Only marketer-register and marketer-otp opt into this exact review origin. Other Edge Functions keep the
// existing preview origin, and the production origin policy is unchanged. No wildcard or hostname suffix match.
export function marketerRequestOriginForAuth(requestOrigin: string, env: Environment): string | null {
  const runtime = runtimeSettings(env);
  if (runtime.preview && requestOrigin === SYRIAN_MOBILE_REVIEW_ORIGIN) return requestOrigin;
  return marketerRequestOrigin(requestOrigin, runtime.appOrigin);
}
