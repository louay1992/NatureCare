// What the sign-in says when it fails (owner's auth brief, 7 December 2026). Supabase Auth answers in English; the
// marketer reads one of four Arabic sentences, and only the wrong-credentials one shakes the two fields. Pure, so the
// node tests can load it (tests/auth-errors.test.ts).

export const WRONG_CREDENTIALS = "رقم الموبايل أو كلمة المرور غير صحيحة.";
export const NO_CONNECTION = "تعذّر الاتصال. أعيدي المحاولة.";
export const TOO_MANY_ATTEMPTS = "محاولات كثيرة متتالية. انتظري دقيقة ثم أعيدي المحاولة.";

/** The Arabic sentence for a sign-in failure, from Supabase's message (and its HTTP status when it has one). */
export function loginError(message: string, status?: number): string {
  if (status === 429 || /rate limit|too many/i.test(message)) return TOO_MANY_ATTEMPTS;
  if (/invalid login|invalid credential/i.test(message)) return WRONG_CREDENTIALS;
  if (/fetch|network|timeout|timed out|aborted|offline/i.test(message)) return NO_CONNECTION;
  return message;
}

/** The two fields shake and take the error border only for wrong credentials, never for a connection problem. */
export const shakesFields = (error: string) => error === WRONG_CREDENTIALS;
