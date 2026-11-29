// The in-app logo can be replaced from the console (Settings → شعارات التطبيقات) without an app release, for
// example a logo for Eid or another occasion. The server returns at most one live logo for this app; the app keeps
// the last one it saw so the header does not flicker on every launch, and falls back to its bundled logo when no
// logo is live, the image fails to load, or the occasion has ended.
export const brandApp = "marketer";
export type BrandLogo = { id: string; url: string; endsAt: number | null };

const https = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^\s]*)?$/;

export function readBrandLogo(value: unknown): BrandLogo | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const url = typeof v.image_url === "string" ? v.image_url : "";
  if (url.length > 2048 || !https.test(url)) return null;
  const endsAt = v.ends_at == null ? null : Date.parse(String(v.ends_at));
  if (endsAt !== null && !Number.isFinite(endsAt)) return null;
  return { id: typeof v.id === "string" ? v.id : url, url, endsAt };
}

export function liveLogo(logo: BrandLogo | null | undefined, now = Date.now()): BrandLogo | null {
  return logo && (logo.endsAt === null || logo.endsAt > now) ? logo : null;
}

// What is cached is exactly what the server returned, so the same reader validates both.
export function cachedForm(logo: BrandLogo) {
  return JSON.stringify({ id: logo.id, image_url: logo.url, ends_at: logo.endsAt === null ? null : new Date(logo.endsAt).toISOString() });
}
