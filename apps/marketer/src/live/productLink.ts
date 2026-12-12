// A link to one product (skeleton loading brief, 7 December 2026: «اختبر فتح التفاصيل من رابط مباشر»). The web export
// reads `?product=<id>` or `/product/<id>`; the installed app reads `naturecare-marketer://product/<id>`. Only a product
// id (a UUID) is accepted: anything else opens the app as usual.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function productLink(url: string | null | undefined): string | null {
  if (!url) return null;
  const query = /[?&]product=([^&#]+)/.exec(url)?.[1];
  const path = /(?:^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#]*\/)*?|\/)product\/([^/?#]+)/i.exec(url)?.[1];
  const candidate = decodeURIComponent(query ?? path ?? "");
  return UUID.test(candidate) ? candidate.toLowerCase() : null;
}

/** The governorate a product notice's push was about (`&province=<id>`): the product page re-checks there. */
export function productLinkProvince(url: string | null | undefined): string | null {
  const candidate = url ? decodeURIComponent(/[?&]province=([^&#]+)/.exec(url)?.[1] ?? "") : "";
  return UUID.test(candidate) ? candidate.toLowerCase() : null;
}
