import { canonicalSyrianMobile } from "../_shared/syrian-mobile.ts";
// Delivery of the marketer one-time codes through Rasel (raselsms.com, owner's choice of 9 December 2026): SMS and
// WhatsApp. The code is still made, hashed, counted and checked by the database (marketer_otp_*); Rasel only carries
// it, as an `otp` message on POST /api/v2/messages/send. Sales clients can use an approved SMS template. Only an explicit refusal,
// or a 5xx answer on WhatsApp, can
// trigger automatic failover for those clients. Unversioned callers retain legacy WhatsApp fallback.
//
// The key lives in the Edge Function secret RASEL_API_KEY, never in the repository, the app or a request body.
// The Rasel channel names are those GET /api/v2/messages/policies lists for the key (checked 9 December 2026):
// sms_syria (MTN, Syriatel) and whatsapp_user_session (the WhatsApp number NatureCare linked in Rasel, plain text;
// whatsapp_web is Rasel's own system session, which this account does not have). They can be overridden with
// RASEL_SMS_CHANNEL and RASEL_WHATSAPP_CHANNEL.

export type RaselMessage = { surface?: "marketer" | "supervisor" | "web"; fallback?: "whatsapp" | "none"; phoneNumber: string; code: string; channel: "sms" | "whatsapp"; challenge?: string };
export type RaselOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  smsChannel?: string;
  whatsappChannel?: string;
  timeoutMs?: number;
};

const endpoint = "https://raselsms.com/api/v2/messages/send";

/** «0933000111» as Rasel wants it: «+963933000111». Null for anything that is not a Syrian mobile number. */
export function raselNumber(phone: string): string | null {
  // Login/reset may address an existing historical allocation. Registration was already checked strictly.
  return canonicalSyrianMobile(phone, { allowLegacyPrefix: true });
}

async function idempotencyKey(secret: string, parts: string[]): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(parts.join("|")));
  return "nc-otp-" + [...new Uint8Array(bytes)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

/** A sender for the marketer-otp handler: the channel that carried the code, or false when none could. */
export function raselSender(options: RaselOptions) {
  const call = options.fetch ?? fetch;
  const channels = { sms: options.smsChannel || "sms_syria", whatsapp: options.whatsappChannel || "whatsapp_user_session" };
  const timeout = options.timeoutMs ?? 10000;

  const deliver = async (to: string, message: RaselMessage, via: "sms" | "whatsapp") => {
    try {
      const response = await call(endpoint, {
        method: "POST", redirect: "error",
        headers: {
          "X-API-Key": options.apiKey,
          "Content-Type": "application/json",
          // One key per code and channel: a retry of the same send is not billed twice, a new code is a new send.
          "Idempotency-Key": await idempotencyKey(options.apiKey, [message.challenge || to, message.code, via]),
        },
        // Both fields are needed: the provider masks OTP content and renders {{1}} from the indexed variable.
        body: JSON.stringify({ to, channel: channels[via], messageType: "otp", content: { otpCode: message.code },
          ...(via === "sms" && message.surface ? { template: { key: "nc_otp_" + message.surface, variablesIndexed: [message.code] } } : {}) }),
        signal: AbortSignal.timeout(timeout),
      });
      const answer = await response.json().catch(() => null) as { success?: boolean; status?: string; trial?: unknown } | null;
      if (response.ok && response.status !== 207 && answer?.success === true && !answer.trial &&
          (!answer.status || ["sent","queued"].includes(answer.status))) return "ok";
      // Do not log provider errors (even failure bodies can include OTPs). Do not fail over on an ambiguous send.
      console.warn("rasel", via, response.status);
      if (response.status >= 500) return "down";
      return answer?.success === false && ![207,408,409,429].includes(response.status) ? "refused" : "unknown";
    } catch {
      console.warn("rasel", via, "transport");
      return "unknown";
    }
  };

  return async (message: RaselMessage): Promise<"sms" | "whatsapp" | false> => {
    const to = raselNumber(message.phoneNumber);
    if (!options.apiKey || !to || !/^\d{6}$/.test(message.code)) return false;
    const first = await deliver(to, message, message.channel);
    if (first === "ok") return message.channel;
    // A 5xx answer from WhatsApp means its session is down, not that the message is on its way: the same code goes by
    // SMS, because a second copy of it is harmless and none at all locks the person out. SMS never fails over that way.
    const uncertain = first === "unknown" || (first === "down" && message.channel === "sms");
    if (message.fallback === "none" || (uncertain && message.surface)) return false;
    if (message.channel === "whatsapp") return await deliver(to, message, "sms") === "ok" ? "sms" : false;
    if (message.fallback === "whatsapp" && first === "refused")
      return await deliver(to, message, "whatsapp") === "ok" ? "whatsapp" : false;
    return false;
  };
}
