// The in-app logo and the phone's launcher icon can be changed from the console (الكتالوج → واجهة التطبيقات →
// شعارات التطبيقات) without an app release, for example for Eid or another occasion.
// - The in-app logo is any HTTPS image; the app keeps the last one it saw so the header does not flicker, and
//   falls back to its bundled logo when none is live, the image fails, or the occasion has ended.
// - The launcher icon can only be one of the icons shipped in the APK (occasion-icons.ts); the console picks
//   one and the app switches to it when it goes to the background.
import { occasionIcons } from "./occasion-icons.ts";

export const brandApp = "marketer";
export const iconNames: readonly string[] = occasionIcons.map((icon) => icon.id);
export type BrandLogo = { id: string; url: string; endsAt: number | null };
export type BrandIcon = { name: string; endsAt: number | null };
export type Branding = { logo: BrandLogo | null; icon: BrandIcon | null };

const https = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^\s]*)?$/;
const time = (value: unknown) => (value == null ? null : Date.parse(String(value)));

export function readBranding(value: unknown): Branding {
  if (!value || typeof value !== "object") return { logo: null, icon: null };
  const v = value as Record<string, unknown>;
  const url = typeof v.image_url === "string" ? v.image_url : "";
  const endsAt = time(v.ends_at), iconEndsAt = time(v.icon_ends_at);
  const logo = url.length <= 2048 && https.test(url) && (endsAt === null || Number.isFinite(endsAt))
    ? { id: typeof v.id === "string" ? v.id : url, url, endsAt } : null;
  const icon = typeof v.icon === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(v.icon) && (iconEndsAt === null || Number.isFinite(iconEndsAt))
    ? { name: v.icon, endsAt: iconEndsAt } : null;
  return { logo, icon };
}

export function liveLogo(logo: BrandLogo | null | undefined, now = Date.now()): BrandLogo | null {
  return logo && (logo.endsAt === null || logo.endsAt > now) ? logo : null;
}

// The icon to show now: an icon this APK ships and whose occasion is still open, otherwise the regular one.
export function wantedIcon(icon: BrandIcon | null | undefined, now = Date.now(), shipped = iconNames): string {
  return icon && shipped.includes(icon.name) && (icon.endsAt === null || icon.endsAt > now) ? icon.name : "default";
}

// What is cached is what the server returned, so the same reader validates both.
export function cachedForm({ logo, icon }: Branding) {
  const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
  return JSON.stringify({ id: logo?.id ?? null, image_url: logo?.url ?? null, ends_at: iso(logo?.endsAt ?? null),
    icon: icon?.name ?? null, icon_ends_at: iso(icon?.endsAt ?? null) });
}
