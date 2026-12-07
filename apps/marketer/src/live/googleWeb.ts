// Google in the browser (web.nature-care.net): the page goes to Google and comes back to the same origin with a PKCE
// code (or an error) in its address. What she started (sign-in, or linking from registration or «حسابي») is kept in
// localStorage for the round trip, and the address is cleaned once read. Kept free of native imports for tests.

export type GoogleIntent =
  | { purpose: "signin" }
  | { purpose: "link"; account: string; from: "signup" | "account" };

export const INTENT_KEY = "nc-marketer-google-return";
/** A return later than this is not taken as hers: the code would be expired at Google and at the server anyway. */
export const INTENT_TTL = 15 * 60_000;
const RETURN_PARAMS = ["code", "error", "error_code", "error_description", "state"];

/** Where Google sends her back. The production web is served at the root of its own domain (owner's decision: the
 *  current origin + "/", allow-listed in Supabase Auth); any other web build returns to the page it left. */
export function redirectTarget(location: { origin: string; pathname: string }, marketerWeb: boolean) {
  return location.origin + (marketerWeb ? "/" : location.pathname);
}

export function encodeIntent(intent: GoogleIntent, now: number) {
  return JSON.stringify({ ...intent, at: now });
}

export function decodeIntent(raw: string | null, now: number): GoogleIntent | "expired" | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { purpose?: unknown; account?: unknown; from?: unknown; at?: unknown };
    if (typeof saved.at !== "number") return null;
    if (now - saved.at > INTENT_TTL || saved.at - now > 60_000) return "expired";
    if (saved.purpose === "signin") return { purpose: "signin" };
    if (saved.purpose === "link" && typeof saved.account === "string" && saved.account
      && (saved.from === "signup" || saved.from === "account"))
      return { purpose: "link", account: saved.account, from: saved.from };
    return null;
  } catch {
    return null;
  }
}

type IntentStorage = { getItem(name: string): string | null; removeItem(name: string): void };

/** Reads what she started and removes it (once). A browser that refuses storage (Safari's «Block All Cookies» throws
 *  on localStorage itself) never started a round trip from this page: nothing to finish, no message. */
export function takeIntent(storage: () => IntentStorage, now: number): GoogleIntent | "expired" | null {
  try {
    const place = storage();
    const intent = decodeIntent(place.getItem(INTENT_KEY), now);
    if (intent) place.removeItem(INTENT_KEY);
    return intent;
  } catch {
    return null;
  }
}

/** Whether Google is offered on this build. On the production web it waits for the owner's switch
 *  (NATURECARE_MARKETER_GOOGLE_WEB=1 at build), turned on once https://web.nature-care.net/ is in Supabase Auth's
 *  Redirect URLs: before that, GoTrue would send her to the Site URL and she would never come back to finish. */
export function googleWebOffered({ marketerWeb, redirectAllowed }: { marketerWeb: boolean; redirectAllowed: boolean }) {
  return !marketerWeb || redirectAllowed;
}

/** The code or the error Google's round trip left in the address (query, or hash for an error), if any. */
export function readReturn(href: string): { code?: string; error?: string } | null {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const pick = (name: string) => url.searchParams.get(name) || hash.get(name) || "";
  const error = pick("error_description") || pick("error");
  const code = url.searchParams.get("code") || "";
  if (error) return { error };
  if (code) return { code };
  return null;
}

/** The same address without the round trip's parameters; every other part (deep-link parameters, path) is kept. */
export function cleanReturn(href: string): string {
  const url = new URL(href);
  for (const name of RETURN_PARAMS) url.searchParams.delete(name);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  if (RETURN_PARAMS.some((name) => hash.has(name))) {
    for (const name of RETURN_PARAMS) hash.delete(name);
    url.hash = hash.toString();
  }
  const search = url.searchParams.toString();
  return url.pathname + (search ? "?" + search : "") + (url.hash && url.hash !== "#" ? url.hash : "");
}
