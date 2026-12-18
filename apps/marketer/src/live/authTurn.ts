// The sign-in/registration page turn (AuthPages.tsx), kept free of native imports for tests.
/** Right to left like the rest of the app (development plan §8): going forward (to registration) the page leaves to
 *  the right (positive phase: translateX > 0) and the next one comes in from the left, the way the Shell's forward
 *  transition (SlideInLeft) and the register panel of AuthFrame move; going back is the mirror. */
export function turnPhases(forward: boolean) {
  return { leave: forward ? 1 : -1, enter: forward ? -1 : 1 };
}

/** The faces of the sign-in card: sign-in, sign-up and its code step, and the three steps of a forgotten password. */
export type AuthPage = "smart" | "transition-otp" | "choice" | "known" | "login" | "register" | "register-otp" | "forgot" | "forgot-otp" | "forgot-password";
const depth: Record<AuthPage, number> = { smart: 0, "transition-otp": 1, choice: 2, known: 2, login: 0, register: 1, "register-otp": 2, forgot: 1, "forgot-otp": 2, "forgot-password": 3 };
/** Deeper into a journey turns forward; back toward sign-in turns back. */
export function pageForward(from: AuthPage, to: AuthPage) {
  return depth[to] > depth[from];
}
/** The pages that keep the sign-up address on the web (?auth=register), so a reload reopens sign-up. */
export function registerPage(page: AuthPage) {
  return page === "register" || page === "register-otp";
}
