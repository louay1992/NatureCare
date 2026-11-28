export const DEFAULT_BUSINESS_APP_ORIGIN = "https://naturecare-operations.netlify.app";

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
  return !requestOrigin || requestOrigin === configured ? configured : null;
}
