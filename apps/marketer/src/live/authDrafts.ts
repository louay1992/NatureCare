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

/** The sign-up form as RegisterScreen and registerProblems read it, with the phone taken from the shared field. */
export function registerFormOf(d: AuthDrafts): RegisterForm {
  const { name, province, password, confirm, code } = d.register;
  return { name, phone: d.phone, province, password, confirm, code };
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
