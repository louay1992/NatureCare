// The order's saved destination: coordinates taken from the saved map link, or the link itself when its format and
// host are known. Zero is a valid coordinate. A text-only address is copied in full, never shown as a pin.
export interface Destination { kind: "coords"; lat: number; lng: number; url: string; fallback: string }
export interface LinkDestination { kind: "link"; url: string }

const hosts = /^(?:www\.)?(?:google\.[a-z.]+|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl|waze\.com|ul\.waze\.com|openstreetmap\.org|www\.openstreetmap\.org)$/i;

function coords(lat: number, lng: number): Destination | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { kind: "coords", lat, lng, url: `geo:${lat},${lng}?q=${lat},${lng}`, fallback: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` };
}
const pair = /(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/;

export function destination(mapUrl?: string | null, lat?: number | null, lng?: number | null): Destination | LinkDestination | null {
  if (typeof lat === "number" && typeof lng === "number") { const c = coords(lat, lng); if (c) return c; }
  const raw = String(mapUrl || "").trim();
  if (!raw) return null;
  if (/^geo:/i.test(raw)) { const m = pair.exec(raw.slice(4)); return m ? coords(Number(m[1]), Number(m[2])) : null; }
  let url: URL;
  try { url = new URL(raw); } catch { const m = pair.exec(raw); return m && /^\s*-?\d/.test(raw) ? coords(Number(m[1]), Number(m[2])) : null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!hosts.test(url.hostname)) return null;
  for (const key of ["q", "query", "ll", "destination", "daddr"]) {
    const m = pair.exec(url.searchParams.get(key) || "");
    if (m) { const c = coords(Number(m[1]), Number(m[2])); if (c) return c; }
  }
  const at = /@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(url.pathname);
  if (at) { const c = coords(Number(at[1]), Number(at[2])); if (c) return c; }
  return { kind: "link", url: url.toString() };
}

/** The address as one line for copying: province and area (when saved apart) and the address text. */
export function fullAddress(o: { customer_address?: string | null; governorate?: string | null }, area?: string | null, province?: string | null) {
  const parts = [province || o.governorate, area, o.customer_address].map((p) => String(p || "").trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) if (!out.some((x) => x === p || x.includes(p))) out.push(p);
  return out.join("، ");
}

/** The address as it is shown: one line, its parts joined by «، », without a part said twice («Dubai\nDubai» → «Dubai»).
 *  Typed addresses often carry a line break or the city twice, which made the card cut it («Dubai…») or repeat it. */
export function cleanAddress(text?: string | null) {
  const parts = String(text || "")
    .split(/[\n\r]+|[،,]\s*/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((p) => {
      // «dubai Dubai»: a part that is the same words twice keeps them once.
      const w = p.split(" ");
      if (w.length % 2 === 0) {
        const half = w.length / 2;
        if (w.slice(0, half).join(" ").toLowerCase() === w.slice(half).join(" ").toLowerCase()) return w.slice(0, half).join(" ");
      }
      return p;
    });
  const out: string[] = [];
  for (const p of parts) if (!out.some((x) => x.toLowerCase() === p.toLowerCase())) out.push(p);
  return out.join("، ");
}
