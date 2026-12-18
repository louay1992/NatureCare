// The marketer-otp Edge Function (owner's request of 9 December 2026): one code at the end of sign-up, at every sign-in
// (two-factor) and before a new password. The function keeps the challenge; the app only sends what she typed. Until an
// SMS or WhatsApp provider is linked the server answers with `demo_code` (always 123456) and the screen shows it as an
// incoming message she can fill from.
import { testParameters } from "./otpPairing";
import { client, rpc, ServerError } from "./api";

export type OtpPurpose = "register" | "login" | "reset" | "transition";
export type OtpChallenge = {
  challenge: string;
  /** Masked by the server: «09•• ••• 111». */
  phone: string;
  channel: "sms" | "whatsapp" | string;
  expires_in: number;
  resend_in: number;
  /** Only while no provider is linked. */
  demo_code?: string;
};
/** A refusal from the server, with its code (mismatch, expired, locked, wait, limit, registered, unknown, auth). */
export class OtpError extends Error {
  constructor(message: string, public code: string, public left?: number, public resendIn?: number, public connection = false) {
    super(message);
  }
}

const OFFLINE = "تعذّر الاتصال. تحققي من الإنترنت وأعيدي المحاولة.";

async function call<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  let result: { data: unknown; error: unknown };
  try {
    result = await client.functions.invoke("marketer-otp", { body, signal, timeout: 15_000 });
  } catch {
    throw new OtpError(OFFLINE, "connection", undefined, undefined, true);
  }
  const { data, error } = result as { data: T | null; error: { context?: Response } | null };
  if (!error && data) return data;
  const response = error?.context;
  if (response && typeof response.json === "function") {
    const payload = await response.json().catch(() => null) as { error?: string; code?: string; left?: number; resend_in?: number } | null;
    if (payload?.error) throw new OtpError(payload.error, payload.code ?? "invalid", payload.left, payload.resend_in, response.status >= 500);
    if (response.status >= 500) throw new OtpError(OFFLINE, "connection", undefined, undefined, true);
  }
  throw new OtpError(OFFLINE, "connection", undefined, undefined, true);
}

export type TransitionRoute = { step: "new" | "activate" | "password" | "sent" | "other" | "help"; name?: string; team?: string; role?: string };
export const otp = {
  transition: (phone: string, channel: string, device?: string) =>
    call<OtpChallenge>({ action: "transition", phone, channel, device }),
  route: (ticket: string, help = false) => call<TransitionRoute>({ action: help ? "help" : "route", ticket }),
  /** Sign-up and reset are asked for a phone; sign-in sends the code to her account's phone (the session's). */
  start: (purpose: OtpPurpose, phone?: string) => call<OtpChallenge>({ action: "start", purpose, ...(purpose === "login" ? {} : { phone }), ...testParameters(purpose) }),
  /** A new code; `channel: "sms"` asks for SMS when the code went by WhatsApp. */
  resend: (challenge: string, channel?: "sms") => call<OtpChallenge>(channel ? { action: "resend", challenge, channel } : { action: "resend", challenge }),
  verify: (challenge: string, code: string) => call<{ verified: true; ticket?: string }>({ action: "verify", challenge, code }),
  /** The new password after a verified reset; every other session of hers is signed out. */
  reset: (ticket: string, password: string) => call<{ reset: true }>({ action: "reset", ticket, password }),
  /** Right after sign-up or a reset: the session she then signs in with counts as verified by that same code. */
  claim: (ticket: string, signal?: AbortSignal, transition = false) => call<{ claimed: true }>({ action: "claim", ticket, ...(transition ? { transition } : {}) }, signal),
  /** «تذكّري هذا الجهاز»: a verified session gets a token that verifies her later sign-ins on this device. */
  remember: () => call<{ token: string; days: number }>({ action: "remember" }),
  /** A remembered device signing in again: its token verifies this session without a code. */
  trust: (token: string, signal?: AbortSignal) => call<{ verified: true }>({ action: "trust", token }, signal),
};

/** Where this device keeps its remembered-device token for an account (the app's encrypted vault). */
export const trustKey = (user: string) => "otp-trust." + user;

/** Whether this session still needs its sign-in code. An older server without the check reads as "no", and so does an
 *  empty answer: the server refuses an unverified session's every read on its own, so this only picks the screen. */
export async function sessionCheck(signal?: AbortSignal): Promise<{ otp_required: boolean; phone: string | null }> {
  try {
    const answer = await rpc<{ otp_required?: boolean; phone?: string | null } | null>("marketer_session_check", {}, signal);
    return { otp_required: answer?.otp_required === true, phone: answer?.phone ?? null };
  } catch (problem) {
    if (problem instanceof ServerError && (problem.code === "PGRST202" || problem.status === 404)) return { otp_required: false, phone: null };
    throw problem;
  }
}
