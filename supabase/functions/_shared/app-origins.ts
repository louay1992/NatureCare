export const DEFAULT_BUSINESS_APP_ORIGIN = "https://naturecare-operations.netlify.app";
export const BUSINESS_APP_ORIGINS = Object.freeze([
  DEFAULT_BUSINESS_APP_ORIGIN,
  "https://dashboard.nature-care.net",
  // captain.nature-care.net belongs to another project (owner, 7 December 2026) and is not trusted here.
  "https://control.nature-care.net",
]);

// The marketer web (owner, 7 December 2026): the marketer app in the browser, for iPhone and Android. It is trusted
// only by the functions the marketer app calls (marketerRequestOrigin), never by admin or owner functions.
export const MARKETER_WEB_ORIGIN = "https://web.nature-care.net";
export const MARKETER_APP_ORIGINS = Object.freeze([MARKETER_WEB_ORIGIN]);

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

export function isMarketerWebOrigin(requestOrigin?: string | null): boolean {
  return !!requestOrigin && MARKETER_APP_ORIGINS.includes(requestOrigin);
}

// For marketer-facing functions only: the administrative origins, plus the marketer web on a production deployment.
// A preview deployment keeps trusting only its own origin, where its marketer web is also served.
export function marketerRequestOrigin(requestOrigin?: string | null, configuredOrigin?: string | null): string | null {
  const business = businessRequestOrigin(requestOrigin, configuredOrigin);
  if (business) return business;
  const production = BUSINESS_APP_ORIGINS.includes(normalizeAppOrigin(configuredOrigin));
  return production && isMarketerWebOrigin(requestOrigin) ? requestOrigin as string : null;
}
