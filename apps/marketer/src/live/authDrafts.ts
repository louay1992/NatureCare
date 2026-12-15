import type { RegisterForm } from "./model";

/*
 * What the marketer has typed on the two public auth pages, held by AuthPages rather than by each page.
 *
 * AuthPages turns between sign-in and sign-up by rendering one page or the other, so the page she leaves is
 * unmounted. When each page kept its own useState, «مسوّقة جديدة؟» and back wiped her phone, name, province and
 * team code, and a sign-up retry after a lost reply got a fresh request id. AuthPages lives exactly as long as the
 * public auth flow (App renders it only while there is no session and no biometric gate), so its state is the right
 * home: it survives a page turn and disappears with the flow.
 *
 * The phone is the one field both pages ask for, so it is stored once: a marketer who typed her number on sign-in
 * and then taps «مسوّقة جديدة؟» finds it already filled, and the other way round. Everything else belongs to one page.
 *
 * Passwords: every value here, passwords included, lives only in React memory while the auth pages are open. Nothing
 * in this module is ever written to AsyncStorage, SecureStore or the draft store, and it must not be imported by any
 * storage or draft-persistence code. Unmounting AuthPages (a session opens, the biometric gate shows) drops it all,
 * which is the same lifetime the screens gave a password before; withoutPasswords is the explicit way to clear them
 * sooner.
 *
 * Pure, with no React or React Native import, so the node tests can load it (tests/auth-drafts.test.ts).
 */
export type AuthDrafts = {
  phone: string;
  loginPassword: string;
  register: Omit<RegisterForm, "phone"> & { touched: boolean };
};

export function emptyAuthDrafts(): AuthDrafts {
  return { phone: "", loginPassword: "", register: { name: "", province: "", password: "", confirm: "", code: "", touched: false } };
}

export function changeRegistrationKind(d: AuthDrafts): AuthDrafts {
  const { name, province, password, confirm } = d.register;
  return { ...d, register: { name, province, password, confirm, code: "", touched: false } };
}

/** The sign-up form as RegisterScreen and registerProblems read it, with the phone taken from the shared field. */
export function registerFormOf(d: AuthDrafts): RegisterForm {
  const { name, province, password, confirm, code, teamName, teamCode } = d.register;
  // The supervisor's team fields exist only once she typed them, so the marketer's form keeps its exact shape.
  return { name, phone: d.phone, province, password, confirm, code,
    ...(teamName !== undefined ? { teamName } : {}), ...(teamCode !== undefined ? { teamCode } : {}) };
}

/** One sign-up field; "phone" writes the shared phone so the sign-in page sees the same number. */
export function withRegisterField(d: AuthDrafts, key: keyof RegisterForm, value: string): AuthDrafts {
  if (key === "phone") return { ...d, phone: value };
  return { ...d, register: { ...d.register, [key]: value } };
}

/** She pressed «إنشاء الحساب» once: from then on the sign-up page shows its field errors, also after a page turn. */
export function withRegisterTouched(d: AuthDrafts): AuthDrafts {
  return { ...d, register: { ...d.register, touched: true } };
}

export function withLoginPhone(d: AuthDrafts, phone: string): AuthDrafts {
  return { ...d, phone };
}

export function withLoginPassword(d: AuthDrafts, loginPassword: string): AuthDrafts {
  return { ...d, loginPassword };
}

/** Clears both pages' passwords and keeps everything else, the single explicit way to drop them before unmount. */
export function withoutPasswords(d: AuthDrafts): AuthDrafts {
  return { ...d, loginPassword: "", register: { ...d.register, password: "", confirm: "" } };
}

/**
 * Which field problems to show now. Before the first submit a field speaks only once she has left it (blur) with something
 * typed: never while she is still typing in it, and never for a field she merely passed through empty (the province chips
 * have no blur, so theirs waits for the submit). After «إنشاء الحساب» every problem shows, as before. A field she fixes
 * drops its line at once, because the problems are worked out again from what is typed.
 */
export function visibleProblems<K extends string>(problems: Partial<Record<K, string>>, values: Partial<Record<K, string>>,
  left: readonly K[], submitted: boolean): Partial<Record<K, string>> {
  if (submitted) return problems;
  const shown: Partial<Record<K, string>> = {};
  for (const key of left) if (problems[key] && values[key]?.trim()) shown[key] = problems[key];
  return shown;
}

/** What a sign-up attempt sent, as far as its request id is concerned. */
export type RegisterSent = { code: string; name: string; phone: string; province: string; password: string; withGoogle: boolean; teamName?: string; teamCode?: string };
/** A sign-up request id and the details it was first sent with (memory only, like every value in this module). */
export type RegisterRequest = { id: string; sent: string };

/**
 * The request id for this submit. A retry after a lost reply must reuse the id, because the server answers «created»
 * for an id it already handled before it looks at the payload (marketer_register_status). That is right only for the
 * same details: once the id is held across a turn to sign-in and back, she may correct the shared phone (or anything
 * else) and submit again, and the old id would then report «created» for the account of the old phone while the app
 * signs in with the new one. So the id is kept only while the details are the same, and corrected details are a new
 * request.
 */
export function registerRequestFor(held: RegisterRequest | null, details: RegisterSent, mint: () => string): RegisterRequest {
  const sent = JSON.stringify([details.code, details.name, details.phone, details.province, details.password, details.withGoogle,
    ...(details.teamName !== undefined || details.teamCode !== undefined ? [details.teamName, details.teamCode] : [])]);
  return held && held.sent === sent ? held : { id: mint(), sent };
}
