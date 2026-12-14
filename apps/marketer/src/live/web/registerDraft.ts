// Registration in the browser survives a reload (owner, 7 December 2026: the web app works like the phone app). On an
// iPhone she switches to WhatsApp to ask her supervisor for «كود الفريق», and Safari may discard the tab meanwhile:
// the address names the page (?auth=register), and the fields she typed that are not secret (name, phone, province,
// team code) wait in this tab's sessionStorage. The passwords are never stored. The draft is cleared once she is
// registered. Phones keep their own behaviour (the app stays in memory).
export const AUTH_PARAM = "auth";
export const REGISTER_DRAFT_KEY = "naturecare-register-draft";
type CommonDraft = { name: string; phone: string; province: string; code: string };
export type RegisterDraft = CommonDraft & { kind?: "supervisor"; teamName?: string; teamCode?: string };

export function readsRegister(search: string): boolean {
  try { return new URLSearchParams(search).get(AUTH_PARAM) === "register"; } catch { return false; }
}

/** The page's address with the registration named, or without it (the other parameters kept). */
export function authPageHref(href: string, register: boolean): string {
  const url = new URL(href);
  if (register) url.searchParams.set(AUTH_PARAM, "register");
  else url.searchParams.delete(AUTH_PARAM);
  const query = url.searchParams.toString();
  return url.pathname + (query ? "?" + query : "") + url.hash;
}

const LIMITS: Record<keyof CommonDraft, number> = { name: 120, phone: 24, province: 64, code: 24 };

/** Only the fields that are not secret, each a bounded string. */
export function draftOf(form: Partial<Record<string, unknown>>): RegisterDraft {
  const pick = (key: keyof CommonDraft) => (typeof form[key] === "string" ? (form[key] as string).slice(0, LIMITS[key]) : "");
  const base = { name: pick("name"), phone: pick("phone"), province: pick("province"), code: pick("code") };
  if (form.kind !== "supervisor") return base;
  return { ...base, kind: "supervisor",
    teamName: typeof form.teamName === "string" ? form.teamName.slice(0, 120) : "",
    teamCode: typeof form.teamCode === "string" ? form.teamCode.slice(0, 12) : "" };
}

export function readDraft(raw: string | null | undefined): RegisterDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return null;
    const draft = draftOf(value as Record<string, unknown>);
    return Object.values(draft).some(Boolean) ? draft : null;
  } catch { return null; }
}

/**
 * The auth pages' drafts (authDrafts.ts) seeded from a draft this tab kept: the phone is the one both pages share, the
 * rest belongs to sign-up. Passwords and the «pressed submit» state start empty, as on a first visit.
 */
export function withSavedDraft<T extends { phone: string; register: { name: string; province: string; code: string } }>(drafts: T, saved: RegisterDraft | null): T {
  if (!saved) return drafts;
  return { ...drafts, phone: saved.phone || drafts.phone,
    register: { ...drafts.register, name: saved.name, province: saved.province, code: saved.code,
      ...(saved.kind === "supervisor" ? { teamName: saved.teamName, teamCode: saved.teamCode } : {}) } };
}
