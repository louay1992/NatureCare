// Arabic text for what sign-in, session restore and sign-out answered. Kept free of native imports for tests.
// The browser words a lost connection in English and differently per engine: "Failed to fetch" (Chrome), "Load failed"
// (Safari and the iPhone home-screen app), "NetworkError when attempting to fetch resource." (Firefox). The type of the
// error is checked first, then those words; anything else that is not already Arabic gets a general Arabic sentence.

export const CONNECTION_MESSAGE = "تعذر الاتصال بالنظام. تحققي من الإنترنت.";
export const CREDENTIALS_MESSAGE = "رقم الموبايل أو كلمة المرور غير صحيحة.";
export const GENERAL_MESSAGE = "تعذّر تسجيل الدخول. أعيدي المحاولة.";

type Problem = { message?: unknown; name?: unknown; status?: unknown } | null | undefined;

const connectionWords = /fetch|network|timeout|timed out|load failed|offline|connection|aborted|ECONN|ENOTFOUND/i;

export function isConnectionProblem(problem: Problem) {
  if (!problem) return false;
  const name = String(problem.name ?? "");
  if (name === "AuthRetryableFetchError" || name === "TypeError" || name === "AbortError") return true;
  if (problem.status === 0) return true;
  return connectionWords.test(String(problem.message ?? ""));
}

/** The message for a sign-in or session problem: a string, an Error, or an auth error object. */
export function loginError(problem: string | Problem): string {
  const error = typeof problem === "string" ? { message: problem } : problem;
  const message = String(error?.message ?? "");
  if (/invalid login|invalid credential|invalid_grant/i.test(message)) return CREDENTIALS_MESSAGE;
  if (isConnectionProblem(error)) return CONNECTION_MESSAGE;
  // Our own messages (and the server's Arabic ones) are already written for her.
  if (/[؀-ۿ]/.test(message)) return message;
  return GENERAL_MESSAGE;
}

export const SESSION_ENDED_MESSAGE = "انتهت جلسة الدخول على هذا الجهاز. ادخلي مرة أخرى.";

/** The message when the saved session could not be restored at launch: a lost connection, or a session that ended. */
export function sessionError(problem: string | Problem): string {
  const error = typeof problem === "string" ? { message: problem } : problem;
  return isConnectionProblem(error) ? CONNECTION_MESSAGE : SESSION_ENDED_MESSAGE;
}
