export const DEFAULT_BUSINESS_APP_ORIGIN = "https://naturecare-operations.netlify.app";
export const BUSINESS_APP_ORIGINS = Object.freeze([
  DEFAULT_BUSINESS_APP_ORIGIN,
  "https://dashboard.nature-care.net",
  // captain.nature-care.net belongs to another project (owner, 7 December 2026) and is not trusted here.
  "https://control.nature-care.net",
  // The marketer web (owner, 7 December 2026): the marketer app in the browser, for iPhone and Android.
  "https://web.nature-care.net",
]);

export function adminSetupOrigin(configuredOrigin?: string | null): string {
  const configured = normalizeAppOrigin(configuredOrigin);
  return BUSINESS_APP_ORIGINS.includes(configured) ? "https://dashboard.nature-care.net" : configured;
}

export function normalizeAppOrigin(value?: string | null): string {
  try {
    const url = new URL(value || DEFAULT_BUSINESS_APP_ORIGIN);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // Use the deployment default when APP_ORIGIN is absent or malformed.
  }
  return DEFAULT_BUSINESS_APP_ORIGIN;
}

export function businessRequestOrigin(requestOrigin?: string | null, configuredOrigin?: string | null): string | null {
  const configured = normalizeAppOrigin(configuredOrigin);
  if (!requestOrigin) return configured;
  const allowed = BUSINESS_APP_ORIGINS.includes(configured) ? BUSINESS_APP_ORIGINS : [configured];
  return allowed.includes(requestOrigin) ? requestOrigin : null;
}
